"""First visit, manual case and comparison. Synthetic data only.
Run python validation/first_visit.py with Playwright and Chrome.
"""
import json
from datetime import datetime, timezone
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright


def exercise(browser, url, lang, width):
    ctx = browser.new_context(locale=lang, timezone_id="Europe/Athens",
                              viewport=dict(width=width, height=768), reduced_motion="reduce")
    page = ctx.new_page()
    page.set_default_timeout(5000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    # 01:15 in Athens on 17 December, before the UTC date rolls over.
    page.clock.set_fixed_time(datetime(2026, 12, 16, 23, 15, tzinfo=timezone.utc))
    page.goto(url)
    page.click(".hero .pri")
    page.wait_for_selector("#i-start")
    print("VISIT", lang, width, "Athens 2026-12-17", page.input_value("#i-start"),
          page.evaluate("document.documentElement.lang"), flush=True)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert page.input_value("#i-n") == "35" and float(page.input_value("#i-d")) == 2
    assert not page.is_checked("#i-c-allow_bid")
    actions = []

    def click(selector):
        actions.append(selector)
        page.click(selector)

    actions.append("start")
    page.fill("#i-start", "2026-01-05")
    click("[data-fold=rxCalendar]>summary")
    if page.is_checked("#i-holidays"):
        click("#i-holidays")
    click("#sec-5>summary")
    if not page.is_checked("#i-c-allow_saturday"):
        click("#i-c-allow_saturday")
    if page.is_checked("#i-c-allow_sunday"):
        click("#i-c-allow_sunday")
    assert not page.is_checked("#i-c-allow_bid")
    click('#gapcal [data-day="2026-02-13"]')
    print("MANUAL", page.inner_text("#resume-summary"), page.inner_text("#choice")[:320],
          page.evaluate("!!document.querySelector('#quick-example')"), flush=True)
    assert page.evaluate("__rtgapModel.cfg.gap.missed_dates") == ["2026-02-13"]
    assert page.evaluate("__rtgapModel.p.delivered.length") == 29
    assert page.evaluate("__rtgapModel.p.remaining") == 6
    click('#sec-3 a[href="#review"]')
    before = page.evaluate("__rtgapModel.sel.key")
    click("#choice [data-review=compare]")
    rows = page.locator("#day-diff tbody tr")
    print("COMPARE", len(actions), json.dumps(actions), before, rows.all_inner_texts(), flush=True)
    assert rows.count() == 2
    assert "14/2" in rows.first.inner_text() and "23/2" in rows.last.inner_text()
    assert page.evaluate("__rtgapModel.sel.key") == before
    page.reload()
    page.wait_for_selector("#i-start")
    assert page.locator(".missed-chip").count() == 1
    assert not page.is_visible("#quick-example")
    click("[data-cause=toxicity]")
    assert page.evaluate("__rtgapModel.dec.status") == "clinical_decision"
    print("TOXICITY", page.inner_text("#choice")[:240], flush=True)
    assert not errors, errors
    ctx.close()


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[1] / "dist"
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=str(root))) as srv:
        Thread(target=srv.serve_forever, daemon=True).start()
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel="chrome")
            for locale, width in [("el-GR", 1366), ("en-US", 1440)]:
                exercise(browser, f"http://127.0.0.1:{srv.server_port}/", locale, width)
            browser.close()
        srv.shutdown()
