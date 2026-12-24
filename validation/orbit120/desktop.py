"""Desktop reading order, wording and number format of 1.20. Offline, Greek and English."""
from os import getenv
from pathlib import Path
from shutil import which
import re
from playwright.sync_api import sync_playwright

URL = (Path(__file__).resolve().parents[2] / "dist/index.html").as_uri()
ENGLISH = ("Spinal cord", "Late (α/β", "Brainstem", "Rectum (late", "Bowel (late", "Squamous", "carcinoma")


def check(browser, lang):
    el = lang == "el"
    # An English browser on purpose: its date fields read month/day/year.
    ctx = browser.new_context(offline=True, locale="en-US", reduced_motion="reduce",
                              viewport={"width": 1366, "height": 680})
    page = ctx.new_page()
    page.set_default_timeout(8000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL + "?lang=" + lang)
    page.wait_for_selector("#week-profile")
    assert not page.locator("#impact ul.warn, #impact .cautions").count()   # nothing entered, nothing to warn about

    for key in page.locator("#ex option").evaluate_all("o=>o.map(x=>x.value).filter(Boolean)"):
        page.select_option("#ex", key)
        page.wait_for_selector("#decision")
        page.evaluate("scrollTo(0,0)")
        order = page.evaluate("[...document.querySelector('#impact').children].filter(e=>e.offsetHeight).map(e=>e.id||e.className)")
        assert order[0] == "decision", (key, order)
        remaining = page.evaluate("__rtgapModel.p.remaining")
        if remaining:
            assert page.locator("#decision .verdict > div").count() == 3, key
            assert page.locator("#decision .todo ol li").count() >= 2, key
            assert page.locator("#decision .headline").bounding_box()["y"] < 420, key
        rec = page.evaluate("""()=>{const r=__rtgapModel.dec.recommended,p=__rtgapModel.p;
          return r&&{d:r.d,changed:Math.abs(r.scale-p.s0)>1e-5,warn:r.warnings.filter(w=>w.code!=='w_replan').length}}""")
        todo = page.locator("#decision .todo")
        if rec and remaining:
            assert ("TPS" in todo.inner_text()) == rec["changed"], key
            assert todo.locator(".cautions li").count() == rec["warn"], key     # open, never folded
            title = page.inner_text("#decision .headline")
            assert page.locator("#impact").inner_text().count(title) == 1, key
        words = page.locator("#i-start ~ .date-words").inner_text()
        assert re.search(r"\d{4}$", words) and (el == any("α" <= c <= "ω" for c in words)), words
        tabs = page.locator("#tabs [role=tab]").evaluate_all("t=>t.map(x=>x.dataset.tab)")
        assert tabs[-1] == "an" or "an" not in tabs, tabs
        for tab in tabs:
            page.click(f'[data-tab="{tab}"]')
            text = page.inner_text("#results")
            assert not re.search(r"undefined|NaN|\[object", text), (key, tab)
            if el:
                assert not [w for w in ENGLISH if w in text], (key, tab, [w for w in ENGLISH if w in text])
                values = re.sub(r"εξ\. [\d.–]+|RTGap [\d.]+", "", text)            # equation and version numbers stay
                left = re.findall(r"(?<![\d./])\d+\.\d+(?![\d.])", values)
                assert not left, (key, tab, left)
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"), (key, tab)
            assert (page.locator("#parameter-view, #mc, #fixed-dose-card").count() > 0) == (tab == "an")

    # A weekday-only department never sees a Saturday as its restart day.
    page.select_option("#ex", "hn_70")
    summary = page.inner_text("#resume-summary")
    assert ("Δευ 9/11" if el else "Mon 9/11") in summary, summary

    # Every step of the tour points at something visible.
    page.goto("about:blank")
    page.goto(URL + "?lang=" + lang + "#tour")
    for step in range(11):
        page.wait_for_function("n=>document.querySelector('.tour-n')?.textContent.startsWith(n+' /')", arg=step + 1)
        page.wait_for_timeout(750 if step == 7 else 50)
        hole = page.locator(".tour-hole").bounding_box()
        assert hole and hole["width"] > 20 and hole["height"] > 20, (step + 1, hole)
        page.click("#tour-go")
    assert not page.locator("#tour").count()
    assert not errors, errors
    ctx.close()
    print(lang, "order, steps, dates, decimals, names, research tab and tour passed")


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=getenv("CHROMIUM") or which("chromium"))
        for language in ("el", "en"):
            check(browser, language)
        browser.close()
