"""Test the local landing page and its links in an isolated offline Chromium context."""
from os import getenv
from pathlib import Path
from shutil import which

from playwright.sync_api import sync_playwright

url = (Path(__file__).resolve().parents[1] / 'dist/welcome.html').as_uri()
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=getenv("CHROMIUM") or which('chromium'))
    page = browser.new_page(offline=True, locale='el-GR')
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    for lang, width, height in [('el',1366,768), ('en',1440,900)]:
        page.set_viewport_size(dict(width=width, height=height))
        page.goto(url)
        page.click(f'[data-l="{lang}"]')
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth && document.querySelector('.purpose').getBoundingClientRect().bottom < innerHeight")
        assert 'EQD2' in page.inner_text('.lead')
        assert page.locator('html').get_attribute('lang') == lang
        if getenv('RTG_QA_SCREEN'):
            page.screenshot(path=str(Path(getenv('RTG_QA_SCREEN')) / f'entry-{lang}.png'))
    page.click('.hero .pri')
    page.wait_for_url('**/index.html?lang=en')
    page.wait_for_function('window.__rtgap?.state.lang==="en"')
    page.goto(url)
    page.click('[data-l="el"]')
    page.click('.hero .btn:not(.pri)')
    page.wait_for_selector('#tour .tour-card')
    assert page.evaluate('window.__rtgap.state.lang') == 'el'
    assert not errors, errors
    browser.close()
    print('Desktop entry, EN application and EL guided tour passed')
