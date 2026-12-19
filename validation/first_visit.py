"""First visit, manual case and comparison. Synthetic data only.
Run python validation/first_visit.py with Playwright and Chrome.
"""
import json
import os
from datetime import datetime, timezone
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright


def exercise(browser, url, lang, width):
    ctx = browser.new_context(locale=lang, timezone_id="Europe/Athens",
                              viewport=dict(width=width, height=768), reduced_motion="reduce")
    ctx.add_init_script("""
        window.printed=[];
        const draw=CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText=function(...args){
            if (!this.canvas.isConnected) window.printed.push(String(args[0]));
            return draw.apply(this,args);
        };
    """)
    page = ctx.new_page()
    page.set_default_timeout(10000)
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
    click('[data-rule="holidays"]')
    click('[data-rule="c.allow_sunday"]')
    assert not page.is_checked("#i-holidays")
    assert not page.is_checked("#i-c-allow_sunday")
    assert page.is_checked("#i-c-allow_saturday")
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
    assert len(actions) == 6
    assert rows.count() == 2
    assert "14/2" in rows.first.inner_text() and "23/2" in rows.last.inner_text()
    assert page.evaluate("__rtgapModel.sel.key") == before
    page.reload()
    page.wait_for_selector("#i-start")
    assert page.input_value("#i-start") == "2026-01-05"
    assert page.locator(".missed-chip").count() == 1
    assert not page.is_visible("#quick-example")
    click("[data-cause=toxicity]")
    assert page.evaluate("__rtgapModel.dec.status") == "clinical_decision"
    print("TOXICITY", page.inner_text("#choice")[:240], flush=True)
    click("#choice [data-review=report]")
    print("REPORT", page.inner_text("#export-context")[:330], flush=True)
    assert ("Προεπισκόπηση" if lang == "el-GR" else "Preview") in page.inner_text("#choice")
    for action in ("sheet", "pdf", "print", "copysum"):
        assert page.is_disabled(f'[data-act={action}]')
    assert page.evaluate("async()=> (await __rtgapMakeSheet())===null && (await __rtgapMakePdf())===null")
    click("#export-context [data-opt=sat]")
    click("#choice [data-review=report]")
    assert page.evaluate("__rtgapModel.explicit")
    for action in ("pdf", "sheet"):
        page.evaluate("window.printed=[]")
        with page.expect_download() as save:
            click(f'[data-act={action}]')
        assert save.value.path().stat().st_size > 1000
        lines = page.evaluate("window.printed.join(' ')").lower()
        assert ("τοξικ" in lines or "toxic" in lines) if action == "pdf" else (
            "χωρίς αυτόματη" in lines or "no automatic" in lines)
    click('#gapcal [data-day="2026-02-12"]')
    assert page.evaluate("__rtgapModel.sel.key") == "sat"
    assert page.is_disabled('[data-act=pdf]')
    click('[data-rule="c.allow_bid"]')
    assert page.is_visible("#i-c-bid_interval_h")
    assert page.is_checked("#i-c-allow_bid")
    click('[data-rule="c.allow_bid"]')
    assert not page.is_checked("#i-c-allow_bid")
    assert not errors, errors
    ctx.close()


def date_probe(browser, url, root):
    for tz, instant, local in [
            ("Europe/Athens", "2026-12-16T23:15:00+00:00", "2026-12-17"),
            ("Europe/Athens", "2026-07-12T21:15:00+00:00", "2026-07-13"),
            ("America/New_York", "2026-01-01T01:15:00+00:00", "2025-12-31")]:
        ctx = browser.new_context(timezone_id=tz, service_workers="block")
        page = ctx.new_page()
        page.set_default_timeout(10000)
        page.clock.set_fixed_time(datetime.fromisoformat(instant))
        page.goto(url + "welcome.html")
        page.click(".hero .pri")
        actual = page.input_value("#i-start")
        print("DATE_CHECK", tz, instant, actual, local, flush=True)
        assert actual == local
        ctx.close()


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[1] / "dist"
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=str(root))) as srv:
        Thread(target=srv.serve_forever, daemon=True).start()
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.environ["CHROMIUM"]) if os.getenv("CHROMIUM") else pw.chromium.launch(channel="chrome")
            for locale, width in [("el-GR", 1366), ("en-US", 1440)]:
                exercise(browser, f"http://127.0.0.1:{srv.server_port}/", locale, width)
            date_probe(browser, f"http://127.0.0.1:{srv.server_port}/", root)
            browser.close()
        srv.shutdown()
