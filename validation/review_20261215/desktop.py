"""Desktop regression test of the built HTML, with synthetic inputs and real PDF downloads.

Run after python web/build.py with Playwright, Chromium and PyMuPDF available.
"""
import json
from datetime import date, timedelta
from os import getenv
from pathlib import Path
from shutil import which

import fitz
from playwright.sync_api import sync_playwright

URL = (Path(__file__).resolve().parents[2] / "dist/index.html").as_uri()
START = date(2026, 1, 5)
RX = dict(start=str(START), n_fractions=35, dose_per_fraction=2)
WORK = dict(allow_saturday=False, allow_sunday=False)
W6 = [f"2026-02-{i:02d}" for i in range(9, 14)]
DATES = [START + timedelta(days=i) for i in range(39)]
HISTORY = [dict(date=str(d), dose=2) for d in DATES if d.weekday() < 5 or d == date(2026, 2, 7)]
assert len(HISTORY) == 30


def report_tab(page):
    page.evaluate("""() => {
      const t = document.querySelector('[data-tab="rep"]');
      if (t.closest('details')) t.closest('details').open = true;
      t.click();
    }""")


def load(page, cfg, expect_error=False, protocol=None):
    report_tab(page)
    page.evaluate("document.querySelectorAll('.toast').forEach(t => t.remove())")
    page.evaluate("window.beforeImport = window.__rtgapModel")
    page.set_input_files('#imp', dict(name="test.json", mimeType="application/json",
                                      buffer=json.dumps({"case": cfg, "protocol": protocol or {}}).encode()))
    if expect_error:
        page.wait_for_function("document.querySelector('.toast')")
        assert page.evaluate('window.beforeImport === window.__rtgapModel')
        return
    page.wait_for_function("window.beforeImport !== window.__rtgapModel")
    assert page.evaluate('window.__rtgapModel.error') is None


def pdf(page, which_pdf="pdf"):
    report_tab(page)
    if page.is_visible("#export-context[role=alert] [data-opt]"):
        assert page.is_disabled('[data-act=pdf]') and page.is_disabled('[data-act=sheet]')
        page.click("#export-context[role=alert] [data-opt]")
        report_tab(page)
    page.evaluate("window.printed = []")
    assert page.is_enabled(f'[data-act="{which_pdf}"]')
    with page.expect_download(timeout=20000) as download:
        page.click(f'[data-act="{which_pdf}"]')
    with fitz.open(download.value.path(), filetype="pdf") as doc:
        assert len(doc) and doc.embfile_count() == 1
        data = json.loads(doc.embfile_get("rtgap-input.json"))
    assert data["case"] == page.evaluate("window.__rtgapModel.cfg")
    text = page.evaluate("window.printed.join(' ')")
    return text


def fingerprint(page):
    return page.evaluate("""() => {
      const {p,dec} = window.__rtgapModel;
      return [p.delivered, p.remaining, dec.status, dec.recommended?.key, p.rules.max,
        [p.tumour,...p.oars].map(t=>RT.tissueBed(t,p.delivered,p.c.bid_interval_h))];
    }""")


def inputs(page):
    page.evaluate("document.querySelectorAll('#inputs details').forEach(e => e.open=true)")


def calendar_dose_suite(page, lang):
    """Report rendering and file import across both display languages."""
    el = lang == 'el'
    base = dict(site="hn_scc", prescription=RX, gap=dict(missed_dates=["2026-02-18"]))
    days = ["2026-02-19", "2026-02-20", "2026-02-23"]
    allowed = dict(base, custom_options=[dict(dates=days, dose=2, strategy="dose")])
    blocked = dict(allowed, gap=dict(base["gap"], unavailable_dates=days[:1]))
    load(page, blocked)
    reason = "Μη διαθέσιμη ημέρα" if el else "Unavailable treatment day"
    assert reason in page.inner_text('#given-excluded')
    assert page.evaluate('window.__rtgapModel.sel?.key !== "custom"')
    page.click('[data-tab="opts"]')
    assert not page.locator('[data-opt="custom"]').count()
    assert reason in pdf(page)
    load(page, dict(base, constraints=dict(allow_extra_fractions=False), custom_options=[
        dict(dates=days+["2026-02-24"], dose=2, strategy="dose")]))
    assert page.is_visible('#given-excluded')
    assert page.evaluate("window.__rtgapModel.given.rejected.some(r=>r.code==='x_extra')")
    load(page, allowed)
    assert not page.locator('#given-excluded').count()
    assert page.evaluate('window.__rtgapModel.dec.feasible.includes(window.__rtgapModel.given)')
    print(f'{lang} · R04 blocked, extra, accepted and PDF OK')

    load(page, dict(base, tumour=dict(k_bed_per_day=.9, dprolif_eqd2_per_day=.75)), True)
    alert = page.inner_text('#import-error')
    assert 'K' in alert and 'Dprolif' in alert
    for tumour in (dict(k_bed_per_day=.9), dict(dprolif_eqd2_per_day=.75)):
        load(page, dict(base, tumour=tumour))
        assert not page.locator('#import-error').count()
        assert abs(page.evaluate('window.__rtgapModel.p.plannedTumour')-56.5) < 1e-8
    for invalid in [dict(gap=dict(missed_dates=["2026-02-30"])),
                    dict(custom_options=[dict(dates=["2026-02-30"], dose=2)]),
                    dict(prescription=dict(RX, start="2026-02-30"))]:
        load(page, {**base, **invalid}, True)
        assert '2026-02-30' in page.inner_text('#import-error')
    protocol = dict(sites=dict(hn_scc=dict(tumour=dict(dprolif_eqd2_per_day=.5))))
    load(page, base, protocol=protocol)
    assert abs(page.evaluate('window.__rtgapModel.p.plannedTumour')-61) < 1e-8
    assert page.evaluate("localStorage.getItem('rtgap.protocol')") is None
    load(page, dict(base, tumour=dict(k_bed_per_day=.9)), protocol=protocol)
    assert abs(page.evaluate('window.__rtgapModel.p.plannedTumour')-56.5) < 1e-8
    protocol['sites']['hn_scc']['tumour']['k_bed_per_day'] = .9
    load(page, base, True, protocol)
    assert 'Dprolif' in page.inner_text('#import-error')
    leap = dict(base, prescription=dict(RX, start="2024-02-29"), gap=dict(missed_dates=["2024-03-01"]))
    load(page, leap)
    assert page.evaluate("window.__rtgapModel.cfg.prescription.start") == "2024-02-29"
    print(f'{lang} · R05 and R12 clear rejection, previous case retained and leap day OK')

    for dose, change in [(4, '+2.67'), (1, '−1.08'), (2, None)]:
        load(page, dict(base, gap=dict(dose_errors=[dict(date="2026-02-20", dose=dose)])))
        if change is None:
            assert page.evaluate('window.__rtgapModel.dec.status') == "no_gap"
            continue
        assert page.evaluate('window.__rtgapModel.dec.status') == "completed_deviation"
        decision = page.inner_text('#decision')
        change = change.replace('.', ',') if el else change
        assert change in decision and 'EQD2' in decision, decision
        assert 'απόκλιση' in decision.lower() if el else 'review' in decision.lower()
        assert not page.locator('[data-act="sheet"], #preflight, #given-excluded').count()
        assert page.evaluate('window.__rtgapMakeSheet()') is None
        page.click('[data-tab="plan"]')
        assert str(dose) + ' Gy' in page.inner_text('#completed-errors')
        if dose == 4:
            inputs(page)
            page.fill('#i-errors-0-date', '')
            assert page.evaluate('window.__rtgapMakePdf()') is None
            page.fill('#i-errors-0-date', '2026-02-20')
            assert page.evaluate('window.__rtgapModel.dec.status') == 'completed_deviation'
        content = pdf(page)
        assert change in content and ('απόκλιση' if el else 'review') in content.lower()
        assert ('τίποτα προς αντιστάθμιση' if el else 'nothing to compensate') not in content.lower()
        assert ('επανέναρξη ' if el else 'resume ') not in content.lower()
    print(f'{lang} · R06 higher, lower and unchanged final fractions, reports and sheet guard OK')


def run(browser, errors):
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
    ctx.on("weberror", lambda e: errors.append(str(e.error)))
    # PDF pages are rasterised. Inspect the canvas text and the actual embedded case separately.
    ctx.add_init_script("""window.printed = [];
        const draw = CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText = function(...args) {
          if (!this.canvas.isConnected) window.printed.push(String(args[0]));
          return draw.apply(this,args);
        };""")
    page = ctx.new_page()
    page.set_default_timeout(5000)
    page.goto(URL)
    page.click('[data-lang="en"]')
    load(page, dict(site="hn_scc", prescription=RX, gap=dict(missed_dates=W6),
                    constraints=dict(WORK, bid_interval_h=4)))
    for h in ["4", "5.99", "6", "6.01", "", "24", "4"]:
        inputs(page)
        page.fill('#i-c-bid_interval_h', h)
        if h in ("", "24"):
            assert page.evaluate("window.__rtgapModel.error[0].code") == 'e_bid_hours'
            assert page.evaluate("window.__rtgapMakePdf()") is None
        else:
            assert page.evaluate("window.__rtgapModel.dec.feasible.some(o => o.nBid)") == (float(h) >= 6)
    report = pdf(page)
    assert 'bid: no' in report.lower() and '4 h' in report and '6 h' in report, report[report.find('BID:')-50:report.find('BID:')+90]
    print('R01 · BID boundaries, cleared field and report OK')

    case = dict(site="hn_scc", prescription=RX, constraints=dict(WORK, allow_bid=False),
                gap=dict(missed_dates=[W6[-1]], resume_date="2026-02-16", delivered=HISTORY),
                rules=dict(max_extension_days=1, ideal_extension_days=0), scenarios=dict(days=5))
    load(page, case)
    expected = fingerprint(page)
    assert len(expected[0]) == 30 and expected[1:3] == [5, "no_action"] and expected[4] == 1
    assert page.locator('#delivery-history li').count() == 30
    assert page.evaluate("window.__rtgapModel.scen.length > 0")
    load(page, dict(case, gap=dict(case["gap"], delivered=HISTORY + HISTORY[:1])), True)
    assert fingerprint(page) == expected
    report_tab(page)
    page.fill('#save-name', 'HISTORY')
    page.click('[data-act="case-save"]')
    url = page.evaluate('window.__rtgap.shareUrl()')
    page.reload()
    assert fingerprint(page) == expected
    # Change state first to detect a silently ignored file or link.
    simple = dict(site="hn_scc", prescription=dict(RX, n_fractions=33), gap=dict(missed_dates=[W6[-1]]))
    load(page, simple)
    report_tab(page)
    page.click('[data-act="case-load"]')
    assert fingerprint(page) == expected
    report = pdf(page)
    assert '30 ' in report and '5 ' in report
    load(page, simple)
    other = ctx.new_page()
    other.goto(url)
    assert fingerprint(other) == expected
    other.close()
    print('R02 · 30 delivered, 5 remaining, decision, BED, reload, named save, link and PDF OK')

    for mode in ('manual', 'auto'):
        load(page, simple)
        inputs(page)
        page.select_option('#given-mode', mode)
        inputs(page)
        page.fill('#i-given-bid', '2')
        page.check('#i-given-sat')
        page.check('#i-given-sun')
        assert page.evaluate("window.__rtgapModel.error[0].code") == 'e_given_count'
        assert page.is_visible('#results .error') and '4 ×' not in page.inner_text('#sec-6 .fold-sum')
        assert page.evaluate("window.__rtgapMakePdf()") is None
        assert page.evaluate("window.__rtgapMakeSheet()") is None
        page.uncheck('#i-given-sat')
        page.uncheck('#i-given-sun')
        assert '4 ×' in page.inner_text('#sec-6 .fold-sum')
        assert page.evaluate("window.__rtgapModel.given.newFx.length") == 4
        assert page.evaluate("window.__rtgapModel.given.nBid") == 2
        page.click('[data-tab="opts"]')
        page.locator('[data-opt="custom"]').first.click()
        assert page.evaluate("window.__rtgapModel.sel.key") == "custom"
        assert '4 ×' in pdf(page)
        assert '4 ' in pdf(page, 'sheet')
        inputs(page)
        page.click('[data-act="given-cal"]')
        assert page.evaluate("window.__rtgap.state.given.bidDates.length") == 2
        assert page.evaluate("window.__rtgap.state.given.dates.length") == 2
        print(f'R03 · {mode}, exact count, blocked invalid export, calendar, report and sheet OK')
    # Verify a second fraction and its correction in the Greek interface and output.
    page.click('[data-lang="el"]')
    event = dict(date="2026-01-06", dose=2)
    gap = dict(missed_dates=["2026-01-07"], delivered=[dict(date="2026-01-05", dose=2),
               event, dict(event, slot=1)], dose_errors=[dict(event, slot=1, dose=1.8)])
    load(page, dict(site="hn_scc", prescription=RX, gap=gap, constraints=dict(WORK, bid_interval_h=4)))
    assert 'Χορηγήσεις' in page.inner_text('#delivery-history summary')
    assert '#2' in page.locator('#delivery-history li').last.text_content()
    assert '1.8 Gy' in page.locator('#delivery-history li').last.text_content()
    assert page.evaluate("window.__rtgapModel.p.doseErrors[0].slot") == 1
    assert page.evaluate("window.__rtgapModel.p.remaining") == 32
    report = pdf(page)
    assert 'BID 2' in report and 'ώρες' in report, report[:450]
    load(page, dict(case, rules=dict(no_dose_compensation=True)), True)
    assert 'κανόνες' in page.locator('.toast').last.text_content()
    load(page, simple)
    inputs(page)
    page.select_option('#given-mode', 'manual')
    inputs(page)
    page.fill('#i-given-bid', '3')
    assert 'κλασμάτων' in page.inner_text('#results .error')
    page.click('[data-act="given-cal"]')
    assert page.evaluate('window.__rtgap.state.given.dates') == []
    inputs(page)
    page.click('[data-act="given-copy"]')
    assert page.evaluate("window.__rtgapModel.given.nNew") == 4
    print('EL · second-slot dose, Greek PDF, unsupported rule, empty and copied calendar OK')
    for lang in ['en', 'el']:
        page.click(f'[data-lang="{lang}"]')
        calendar_dose_suite(page, lang)
        examples = page.locator('#ex option').evaluate_all("opts => opts.map(o => o.value).filter(Boolean)")
        assert len(examples) >= 9
        for key in examples:
            page.select_option('#ex', key)
            assert page.evaluate('window.__rtgapModel.error') is None, (lang, key)
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), (lang, key)
        print(f'{lang} · {len(examples)} examples OK')
    ctx.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=getenv('CHROMIUM') or which('chromium'))
        issues = []
        try:
            run(browser, issues)
        finally:
            browser.close()
            assert not issues, issues
