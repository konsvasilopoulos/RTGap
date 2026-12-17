"""Interruption entry regression. Run python -m validation.calendar_entry after building.
Optional RTG_BASE is a path to the previous distribution's index.html.
"""
from os import getenv
from pathlib import Path
from shutil import which

from playwright.sync_api import sync_playwright

from validation.review_20261215.desktop import HISTORY, RX, URL, pdf, load
from validation.selection_test import CAPTURE


def cases(browser, url, lang):
    page = browser.new_page(offline=True, reduced_motion="reduce")
    page.goto(url + "?lang=" + lang)
    result = {}
    for value in page.locator('#ex option').evaluate_all("os=>os.map(o=>o.value).filter(Boolean)"):
        page.select_option("#ex", value)
        assert not page.evaluate("__rtgapModel.error"), value
        result[value] = page.evaluate("""() => {
          const {cfg,p,dec,sel,scen}=__rtgapModel;
          return JSON.stringify([cfg,p.planned,p.delivered,p.remaining,p.missed,p.resume,
            p.inputWarnings,dec,sel,scen]);
        }""")
    page.close()
    return result


def exercise(browser, lang, width):
    ctx = browser.new_context(offline=True, reduced_motion="reduce",
                              viewport={"width": width, "height": 800})
    ctx.add_init_script(CAPTURE)
    page = ctx.new_page()
    page.set_default_timeout(5000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL + "?lang=" + lang)
    page.select_option("#ex", "desk_gap")
    gap = "__rtgapModel.cfg.gap"
    friday = '#gapcal [data-day="2026-02-13"]'
    chip = '.missed-chip[data-iso="2026-02-13"]'
    assert page.input_value("#calendar-action") == "missed"
    assert page.is_hidden("#i-resume")
    assert "14/2" in page.inner_text("#resume-summary")
    assert page.evaluate(gap) == {"missed_dates": ["2026-02-13"]}
    page.click(chip)
    assert page.is_hidden("#gap-cause")
    assert page.evaluate(gap + ".missed_dates") == []
    page.focus(friday)
    for pressed in ("true", "false", "true"):
        page.keyboard.press("Space")
        page.wait_for_function("s=>document.activeElement.dataset.day===s", arg="2026-02-13")
        assert page.get_attribute(friday, "aria-pressed") == pressed
    assert page.is_visible("#gap-cause")
    for cause in ("machine", "toxicity", "holiday", "patient", "other"):
        if cause in ("machine", "toxicity"):
            page.click(f"[data-cause={cause}]")
            assert page.get_attribute(f"[data-cause={cause}]", "aria-pressed") == "true"
            assert page.input_value("#i-cause") == ""
            trace = page.evaluate("__rtgapModel.dec.trace.map(x=>x.code)")
            assert ("t_transfer" if cause == "machine" else "t_tox") in trace, trace
            if cause == "toxicity":
                assert page.evaluate("__rtgapModel.dec.status") == "clinical_decision"
        else:
            page.select_option("#i-cause", cause)
            assert page.locator('.cause-key[aria-pressed=true]').count() == 0
        assert page.evaluate(gap + ".cause") == cause
        assert page.evaluate("__rtgapModel.p.rules.gapCause") == cause
        assert page.evaluate("""() => ['#sec-3','#gapcal','.cause-keys','#resume-options'].every(
          s=>{const el=document.querySelector(s);return el.scrollWidth<=el.clientWidth+1;})""")
        cfg = page.evaluate("__rtgapModel.cfg")
        report = pdf(page)
        assert page.evaluate(gap + ".cause") == cause
        if cause == "toxicity":
            assert ("Οξεία τοξικότητα" if lang == "el" else "Acute toxicity") in report
        load(page, cfg)
        assert page.evaluate(gap + ".cause") == cause
        if cause in ("machine", "toxicity"):
            assert page.get_attribute(f"[data-cause={cause}]", "aria-pressed") == "true"
        else:
            assert page.input_value("#i-cause") == cause
    page.click(friday)
    assert page.is_visible("#gap-cause") and page.inner_text("#cause-note")
    page.click("[data-act=clear-cause]")
    assert page.is_hidden("#gap-cause") and "cause" not in page.evaluate(gap)
    page.click(friday)
    page.click("#resume-options summary")
    page.fill("#i-resume", "2026-02-16")
    page.wait_for_function(gap + ".resume_date==='2026-02-16'")
    page.check("#i-scen")
    page.wait_for_function("!!__rtgapModel.scen")
    page.click('#gapcal [data-day="2026-02-16"]')
    assert "resume_date" not in page.evaluate(gap) and not page.input_value("#i-resume")
    for kind in ("unavail", "closed", "extra", "err", "chemo"):
        page.select_option("#calendar-action",kind)
        assert page.is_visible("[data-act=gap-default]")
        page.click("[data-act=gap-default]")
        assert page.input_value("#calendar-action") == "missed"
    page.select_option("#calendar-action", "unavail")
    saturday = '#gapcal [data-day="2026-02-14"]'
    page.click(saturday)
    assert page.get_attribute(saturday, "aria-pressed") == "true"
    page.click("[data-act=gap-default]")
    assert page.get_attribute(saturday, "aria-pressed") == "false"
    dialogs = []

    def cancel(dialog):
        dialogs.append(dialog.message)
        dialog.dismiss()

    page.on("dialog", cancel)
    before = page.evaluate(gap)
    page.click(saturday)
    assert len(dialogs) == 1 and page.evaluate(gap) == before
    page.select_option("#ex","hn_hist")
    before = page.evaluate(gap)
    for i, day in enumerate(("2026-10-17","2026-10-30"), start=2):
        page.click(f'#gapcal [data-day="{day}"]')
        assert len(dialogs) == i and page.evaluate(gap) == before
    page.remove_listener("dialog", cancel)
    page.once("dialog", lambda dialog: dialog.accept())
    page.click('#gapcal [data-day="2026-10-17"]')
    assert "2026-10-17" in page.evaluate(gap + ".missed_dates")
    assert not page.evaluate(gap + ".extra_delivered")
    assert page.evaluate(gap + ".dose_errors") == before["dose_errors"]

    load(page, dict(site="hn_scc", prescription=RX,
                    gap=dict(missed_dates=["2026-02-13"], resume_date="2026-02-16",
                             delivered=HISTORY)))
    assert not page.locator('#calendar-action option[value=extra]').count()
    before = page.evaluate(gap)
    page.click('#gapcal [data-day="2026-02-12"]')
    assert page.evaluate(gap) == before
    page.click(chip)
    assert page.evaluate(gap + ".delivered") == before["delivered"]
    assert not errors, errors
    ctx.close()
    print(lang, width, "calendar, all five causes, PDFs, JSON and history checks passed")


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=getenv("CHROMIUM") or which("chromium"))
        for lang, width in (("el", 1152), ("en", 1440)):
            exercise(browser, lang, width)
            if getenv("RTG_BASE"):
                old = cases(browser, Path(getenv("RTG_BASE")).resolve().as_uri(), lang)
                new = cases(browser, URL, lang)
                assert new == old, [k for k in old if new.get(k) != old[k]]
                print(lang, len(old), "examples unchanged")
        browser.close()
