"""Offline desktop smoke test. Use CHROMIUM to override the browser path."""
from os import getenv
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright

url = (Path(__file__).resolve().parents[1] / 'dist/index.html').as_uri()
compact, expanded = '[data-view="compact"]', '[data-view="expanded"]'
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=getenv("CHROMIUM") or which('chromium'))
    page = browser.new_page(viewport={"width":1440, "height":900}, locale='el-GR',
                            reduced_motion="reduce", offline=True)
    page.set_default_timeout(12000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(url)

    def compare():
        assert not errors, errors
        page.evaluate('window.before = JSON.stringify(window.__rtgapModel)')
        for control in (expanded, compact):
            page.click(control)
            assert page.evaluate('window.before === JSON.stringify(window.__rtgapModel)')
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            assert page.locator(control).get_attribute('aria-pressed') == 'true'
            assert not errors, errors

    assert page.locator(compact).get_attribute('aria-pressed') == 'true'
    compare()
    page.select_option('#ex', 'hn_70')
    assert page.locator('.schedule-impact .kpi').count() == 2
    assert page.locator('.schedule-impact dd').count() == 4
    if getenv('RTG_QA_SCREEN'):
        page.screenshot(path=str(Path(getenv('RTG_QA_SCREEN')) / 'summary-el.png'))
    page.click('[data-fold="proposalDetail"] summary')
    assert page.locator('#decision [data-ref="PUTORA"]').is_visible()
    page.click('[data-tab="opts"]')
    selected = page.evaluate('window.__rtgapModel.sel.key')
    page.locator(f'button[data-schedule]:not([data-opt="{selected}"])').first.click()
    assert page.locator('#decision .distinct').is_visible()
    compare()
    page.evaluate("window.dispatchEvent(new Event('beforeprint'))")
    assert not page.locator(compact).count()
    assert page.locator('#decision [data-ref="PUTORA"]').is_visible()
    assert page.locator('#results > .kpis .kpi').count() == 4
    page.evaluate("window.dispatchEvent(new Event('afterprint'))")
    assert page.locator('.schedule-impact .kpi').count() == 2
    page.click('[data-lang="en"]')
    page.set_viewport_size({"width":1366,"height":768})
    assert page.locator(compact).inner_text() == 'Compact'
    compare()
    examples = page.locator('#ex option').evaluate_all('opts=>opts.map(o=>o.value).filter(Boolean)')
    for key in examples:
        page.select_option('#ex', key)
        compare()
        assert page.locator('.schedule-impact .kpi').count() >= 1, key
        print(key, 'passed')
    page.click(expanded)
    page.reload()
    assert page.locator(expanded).get_attribute('aria-pressed') == 'true'
    assert not errors, errors
    browser.close()
