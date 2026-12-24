"""Exercise the synthetic reference cases on the actual built page, offline."""
from pathlib import Path
import json
import os
import fitz
from playwright.sync_api import sync_playwright
from validation.review_20261215.desktop import URL, report_tab
from validation.selection_test import CAPTURE

root = Path(__file__).resolve().parent


def test_browser(browser, lang):
    ctx = browser.new_context(offline=True, viewport={'width':1366,'height':900})
    ctx.add_init_script(CAPTURE)
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.set_default_timeout(8000)
    page.goto(URL + '?lang=' + lang)

    def case(name):
        cfg = json.loads((root / ('long.json' if name == 'long' else f'fixtures/{name}.json')).read_text())
        page.evaluate('cfg=>__rtgap.loadState(__rtgap.fromCase(cfg))', cfg)
        assert not page.evaluate('!!__rtgapModel.error')
        return cfg

    def export(action):
        report_tab(page)
        with page.expect_download() as downloaded:
            page.click(f'[data-act="{action}"]')
        with fitz.open(downloaded.value.path(), filetype='pdf') as pdf:
            return json.loads(pdf.embfile_get('rtgap-input.json'))

    case('custom')
    assert page.evaluate("""() => {
        const m=__rtgapModel;
        return m.dec.status==='clinical_decision' && !m.dec.recommended && !m.given.recommended &&
          m.report.role==='preview' && m.sens.sameFraction===45/81;
    }""")
    report_tab(page)
    assert page.is_disabled('[data-act=pdf]')
    page.click('[data-tab=opts]')
    page.locator('button[data-opt=custom][data-schedule]').click()
    assert page.evaluate("__rtgapModel.displayGrid.option===__rtgapModel.given")
    saved=export('pdf')
    assert saved==export('sheet')
    report=saved['report']
    assert report['role']=='selected' and report['key']=='custom' and report['suggestion'] is None
    for legacy in (False, True):
        if legacy:
            saved['rtgap']='1.18.0'
            report.update(role='suggested',suggestion='custom')
        case('exact')
        report_tab(page)
        page.set_input_files('#imp',{'name':'restore.json','mimeType':'application/json','buffer':json.dumps(saved).encode()})
        page.wait_for_function("__rtgapModel.sel?.key==='custom'")
        assert page.evaluate('__rtgapModel.report.role')==('preview' if legacy else 'selected')
        report_tab(page)
        assert page.is_disabled('[data-act=pdf]') == legacy

    case('percentage_41')
    marker='Ενημερωτικό' if lang=='el' else 'Informational'
    assert marker in page.inner_text('#impact')
    page.evaluate('window.printed=[]')
    export('pdf')
    assert marker in page.evaluate("printed.join(' ')")
    for name in ('long','alternative_653'):
        case(name)
        before=page.evaluate('__rtgapModel.report')
        if name=='alternative_653':
            page.click('[data-tab=an]')
            page.click('#fixed-dose-check')
        else:
            page.locator('#cr-open').evaluate('e=>e.click()')
        page.wait_for_selector('#cr-count')
        assert page.locator('#cr-output .cr-calendar').count()==1
        assert 'undefined' not in page.inner_text('#cr-output') and 'NaN' not in page.inner_text('#cr-output')
        if name=='long':
            assert page.locator('.cr-calendar thead th').count()==17
            assert page.locator('#cr-row-0 option').count()>=2
            assert page.evaluate("document.querySelector('.cr-wrap').scrollWidth > document.querySelector('.cr-wrap').clientWidth")
            page.evaluate("document.querySelector('.cr-wrap').scrollLeft=50")
            page.select_option('#cr-row-0',index=1)
            assert page.evaluate("document.querySelector('.cr-wrap').scrollLeft")>0
            if os.getenv('SHOT'):page.screenshot(path='/tmp/long119-'+lang+'.png')
        page.click('#cr-close')
        assert page.evaluate('__rtgapModel.report')==before
    assert not errors,errors
    print(lang,'independent comparison, PDF, sheet, restoration, warnings and calendar passed')
    ctx.close()


if __name__=='__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or None)
        for language in ['el','en']:
            test_browser(browser,language)
        browser.close()
