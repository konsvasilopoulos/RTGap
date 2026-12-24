"""Offline regression for the workspace selection, comparison and exported reports."""
from os import getenv
from shutil import which


CAPTURE = """
window.printed=[];
const draw=CanvasRenderingContext2D.prototype.fillText;
CanvasRenderingContext2D.prototype.fillText=function(...args){
    if (!this.canvas.isConnected) window.printed.push(String(args[0]));
    return draw.apply(this,args);
};
"""


def exercise(browser, lang):
    # This optional desktop runner requires PyMuPDF and Playwright only when executed.
    from validation.review_20261215.desktop import URL as WORK, pdf

    ctx = browser.new_context(offline=True, reduced_motion="reduce",
                              viewport={"width":1366,"height":768})
    ctx.add_init_script(CAPTURE)
    page = ctx.new_page()
    page.set_default_timeout(6000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(WORK+"?lang="+lang)
    page.click("#quick-example")
    page.click("#impact .ef-jump")
    assert page.is_visible("#tissue-effect")
    assert page.locator("#tissue-effect .ef-delta").first.inner_text() == ("−2,25" if lang=="el" else "−2.25")
    page.click("#tissue-effect details summary")
    assert page.is_visible("#tissue-effect details table")
    pair = "[__rtgapModel.sel.key, __rtgapModel.dec.recommended.key]"
    assert page.evaluate(pair) == ["sat", "sat"]
    page.click("#choice [data-review=compare]")
    assert page.input_value("#cmp-a") == "sat"
    assert page.input_value("#cmp-b") == "none"
    rows = page.locator("#day-diff tbody tr")
    assert rows.count() == 2
    assert "14/2" in rows.first.inner_text() and "23/2" in rows.last.inner_text()
    page.select_option("#cmp-b", "bid")
    assert rows.count() == 2
    assert "16/2" in rows.last.inner_text()
    assert rows.last.locator("td").all_inner_texts() == ["2 Gy","2 Gy + 2 Gy"]
    assert page.evaluate(pair) == ["sat", "sat"]
    values = page.locator("#tissue-pair .ef-delta").all_inner_texts()
    assert len(values)==6 and float(values[-1].replace(",",".")) > 0
    assert page.evaluate("document.activeElement.id")=="cmp-b"
    page.click("[data-act=cmp-swap]")
    flipped = page.locator("#tissue-pair .ef-delta").all_inner_texts()
    assert flipped[::2]==values[1::2] and flipped[1::2]==values[::2]
    page.click("[data-act=cmp-swap]")
    assert page.evaluate(pair) == ["sat", "sat"]
    page.click("#compare [data-opt=bid]")
    assert page.evaluate(pair) == ["bid", "sat"]
    assert page.is_visible("#choice.alternative") and "BID" in page.inner_text("#different-choice")
    page.click("#choice [data-review=report]")
    assert "BID" in page.inner_text("#export-context")
    for language in ("el","en"):
        page.select_option("#i-pdfLang", language)
        warning = "Η επιλογή διαφέρει" if language=="el" else "The selection differs"
        for kind in ("pdf","sheet"):
            text = pdf(page, kind)
            assert warning in text and "BID" in text, (kind, text[:400])
    page.click("#choice [data-opt=sat]")
    assert page.evaluate(pair) == ["sat","sat"]
    assert not page.locator("#choice.alternative").count()
    assert "The selection differs" not in pdf(page, "sheet")

    page.click("#choice [data-review=compare]")
    page.select_option("#cmp-b", "bid")
    page.click("#compare [data-opt=bid]")
    page.click("#choice [data-review=report]")
    page.click("#sec-5>summary")
    page.uncheck('[data-bind="c.allow_bid"]')
    page.wait_for_selector("#export-context[role=alert]")
    assert page.evaluate(pair) == ["sat","sat"]
    for action in ("sheet","pdf","copysum","print"):
        assert page.is_disabled(f'[data-act={action}]')
    assert page.evaluate("async()=> (await __rtgapMakeSheet())===null && (await __rtgapMakePdf())===null")
    page.evaluate("window.dispatchEvent(new Event('beforeprint'))")
    assert not page.locator("#decision").count()
    assert ("επιβεβαιώστε" if lang=="el" else "confirm") in page.inner_text("#results")
    page.evaluate("window.dispatchEvent(new Event('afterprint'))")
    page.click("#export-context [data-opt=sat]")
    page.click("#choice [data-review=report]")
    assert page.is_enabled('[data-act=pdf]')
    assert not page.locator("#export-context[role=alert]").count()
    page.click('[data-day="2026-02-13"]')
    page.wait_for_selector("#choice",state="detached")
    page.reload()
    assert not page.locator("#quick-example").count()
    checked = rejected = 0
    for key in page.locator("#ex option").evaluate_all("opts=>opts.map(o=>o.value).filter(Boolean)"):
        page.select_option("#ex", key)
        if not page.locator("#choice [data-review=compare]").count():
            continue
        page.click("#choice [data-review=compare]")
        page.wait_for_selector("#compare")
        if key == "hn_sib":
            # The fixed-dose browser sits in the Research tab and states why it does not apply here.
            page.click('[data-tab="an"]')
            assert not page.locator("#fixed-dose-check").count() and not page.is_visible("#cr-open")
            scope = page.inner_text("#scope-detail")
            assert ("δοκιμή" if lang=="el" else "preview") in scope or ("φάση" if lang=="el" else "phase") in scope
            page.click("#choice [data-review=compare]")
        assert page.locator("#tissue-pair > table tbody tr").count() == page.evaluate(
            "__rtgapModel.p.tumours.length + __rtgapModel.p.oars.length")
        assert "NaN" not in page.inner_text("#tissue-pair")
        checked += 1
        excluded = page.evaluate("__rtgapModel.dec.rejected.map(o=>o.key)")
        if excluded:
            page.select_option("#cmp-b", excluded[0])
            assert page.locator("#compare .compare-role.neg").count()
            assert not page.locator('#compare [data-opt="'+excluded[0]+'"]').count()
            rejected += 1
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert not errors,errors
    assert checked >= 5 and rejected, (checked, rejected)
    print(lang, checked, "comparisons,", rejected, "with exclusions. Selection, PDFs and fallback passed.")
    ctx.close()


if __name__ == "__main__":
    from playwright.sync_api import sync_playwright

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=getenv("CHROMIUM") or which("chromium"))
        try:
            for language in ("el","en"):
                exercise(browser, language)
        finally:
            browser.close()
