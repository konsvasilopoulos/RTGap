"""Orbit 1.18 synthetic report identity, criteria and selection regression."""
import json
from os import getenv
from shutil import which

import fitz
from playwright.sync_api import sync_playwright

from validation.review_20261215.desktop import URL, report_tab
from validation.selection_test import CAPTURE


def exercise(browser, lang):
    ctx = browser.new_context(offline=True, reduced_motion="reduce",
                              viewport={"width": 1366, "height": 768})
    ctx.add_init_script(CAPTURE)
    page = ctx.new_page()
    page.set_default_timeout(8000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL + "?lang=" + lang)
    page.select_option("#ex", "hn_70")
    marker = "4,30% > 3,00%" if lang == "el" else "4.30% > 3.00%"

    def export(action):
        report_tab(page)
        page.evaluate("window.printed=[]")
        with page.expect_download() as download:
            page.click(f'[data-act="{action}"]')
        file = download.value
        if action == "json":
            data = json.loads(file.path().read_bytes())
        else:
            with fitz.open(file.path(), filetype="pdf") as doc:
                data = json.loads(doc.embfile_get("rtgap-input.json"))
                text = page.evaluate("printed.join(' ')")
                assert text.count(data["report"]["id"][:16]) >= len(doc)
                if data["report"]["role"] == "selected":
                    assert marker in text
        assert data["report"]["id"][:16] in file.suggested_filename
        return data

    original = export("pdf")
    assert original["report"]["role"] == "suggested"
    page.click('[data-tab="opts"]')
    row = page.locator('button[data-opt="extended_tumour"][data-schedule]')
    assert marker in row.locator("xpath=ancestor::tr").inner_text()
    row.click()
    assert marker in page.inner_text("#impact")
    assert page.evaluate("""() => {
      const m=__rtgapModel, g=m.displayGrid, [lo,hi]=g.oarPctRanges['Spinal cord'];
      return g.option===m.sel && g.n===81 && g.sameFraction===m.sens.sameFraction &&
        m.sens.option===m.dec.recommended && m.sel.nNew===14 && m.sens.option.nNew===11 &&
        lo<4.30 && hi>4.30 && m.sens.oarPctRanges['Spinal cord'][1]<4.30;
    }""")
    selected = export("pdf")
    assert selected == export("sheet") == export("json")
    assert original["report"]["input"] == selected["report"]["input"]
    assert original["report"]["id"] != selected["report"]["id"]

    def restore(data):
        page.select_option("#ex", "desk_gap")
        report_tab(page)
        page.set_input_files("#imp", {"name": "case.json", "mimeType": "application/json",
                                      "buffer": json.dumps(data).encode()})
        page.wait_for_function("__rtgapModel.sel?.key==='extended_tumour'")

    restore(selected)
    assert page.evaluate("__rtgapModel.explicit && __rtgapModel.report.id") == selected["report"]["id"]
    selected["report"]["id"] = "0" * 64
    restore(selected)
    assert page.evaluate("!__rtgapModel.explicit && __rtgapModel.report.role==='preview'")
    report_tab(page)
    for act in ("pdf", "sheet"):
        assert page.is_disabled(f'[data-act="{act}"]')
    assert not errors, errors
    ctx.close()
    print(lang, "criteria, joint grid, report, sheet, JSON and mismatch passed")


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=getenv("CHROMIUM") or which("google-chrome"))
        for language in ("el", "en"):
            exercise(browser, language)
        browser.close()
