"""Offline checks for source retrieval, BED lines and the actual displayed course."""
from os import getenv
from pathlib import Path
from shutil import which
from math import log
from playwright.sync_api import sync_playwright

url = (Path(__file__).resolve().parents[1] / "dist/index.html").as_uri()


def check(browser, lang):
    ctx = browser.new_context(offline=True, locale=lang,
                              color_scheme="dark" if lang == "en" else "light",
                              viewport={"width": 1152, "height": 720})
    page = ctx.new_page()
    page.set_default_timeout(9000)
    errors, requests = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(url + "?lang=" + lang + "#guide")
    page.wait_for_selector(".guide-fields")
    page.on("request", lambda r: requests.append(r.url))
    original = "JSON.stringify([__rtgap.state,__rtgapModel,localStorage.getItem('rtgap.state')])"
    before = page.evaluate(original)
    fields = page.locator(".guide-fields select")
    answers = page.locator(".guide-results section")
    sites = fields.first.locator("option").evaluate_all("opts=>opts.map(o=>o.value)")
    assert len(sites) == 26
    for site in sites:
        fields.first.select_option(site)
        for topic in ("ab", "time", "late"):
            fields.last.select_option(topic)
            assert page.locator(".ab-study").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
            assert answers.evaluate_all("""rows=>rows.every(r=>{
              const a=r.querySelector('a');
              return a.href.startsWith('https://') && a.rel.includes('noreferrer') &&
                !/undefined|NaN/.test(r.textContent) && r.querySelector('strong').innerText.length>0;
            })""")
            if topic == "ab":
                assert answers.count() == (3 if site in ("breast","prostate") else 1)
            elif topic == "late":
                assert answers.count()
            elif site == "generic":
                assert not answers.count() and page.inner_text(".guide-status")
            elif site == "hn_scc":
                assert page.locator(".guide-units").is_visible()
                assert answers.count() == 5
                assert answers.filter(has_text="Dprolif").count()==2
    fields.first.select_option("prostate")
    fields.last.select_option("ab")
    assert "2020.01.010" in answers.first.locator("a").get_attribute("href")
    page.click(".guide-status button")
    assert page.locator(".ab-controls button").nth(1).get_attribute("aria-pressed") == "true"
    page.click(".ab-toggle")
    page.click(".time-toggle")
    graph = page.locator(".loss-plot svg")
    controls = page.locator(".time-controls select")
    for start in [18,21,25,28,35,46]:
        controls.first.select_option(str(start))
        lines = graph.locator("polyline").evaluate_all("ls=>ls.map(l=>Array.from(l.points,p=>[p.x,p.y]))")
        assert len(lines) == 3
        for line,(k,tk) in zip(lines,[(.9,28),(log(2)/1.05,21),(.396,21)]):
            assert len(line)==11
            for day,(x,y) in enumerate(line):
                count=sum(d>tk for d in range(start+1,start+day+1))
                assert x==42+68*day and abs((138-y)/13-count*k)<1e-5
    width=graph.bounding_box()["width"]
    graph.click(position={"x":width*(42+68*4)/750,"y":38})
    assert controls.last.input_value()=="4"
    assert graph.locator("circle").first.get_attribute("cx")=="314"
    controls.last.press("ArrowDown")
    assert controls.last.input_value()=="5"
    page.keyboard.press("Escape")
    assert before==page.evaluate(original)
    assert not requests
    page.select_option("#ex","hn_70")

    def verify():
        result = "JSON.stringify([__rtgapModel.sel,__rtgapModel.dec,__rtgapModel.p.plannedCourse])"
        current = page.evaluate(result)
        page.click("#impact [data-review=sensitivity]")
        page.wait_for_selector("#parameter-view")
        assert page.evaluate(result) == current
        expected = page.evaluate("""()=>{
          const {sel,p}=__rtgapModel;
          return [...Array(RT.hasTime(p.tumour)?3:1).fill(sel.tumour.delta),...sel.oars.map(o=>o.delta)];
        }""")
        cells=page.locator("#parameter-view tbody tr td:nth-child(3)").evaluate_all("xs=>xs.map(x=>x.lastChild.textContent)")
        assert len(cells)==len(expected)
        for value,text in zip(expected,cells):
            assert abs(float(text.replace("−","-").replace(",","."))-value)<.00501
        assert page.locator("#parameter-view .range-track").count()==len(expected)
        # Independent LQ calculation for this single-level, no-BID fixture.
        base,course=page.evaluate("[__rtgapModel.p.plannedCourse,__rtgapModel.sel.course]")
        def change(ab,rate=0,tk=0):
            def eq(fx):
                days=[f["day"] for f in fx]
                assert len(set(days))==len(days)
                return sum(f["dose"]*(ab+f["dose"])/(ab+2) for f in fx)-rate*max(0,max(days)-min(days)-tk)
            return eq(course)-eq(base)
        factors=(.67,1,1.33)
        independent=[[change(a,.75,28) for a in (6,10,16)],
                     [change(10,.75*z,28) for z in factors],
                     [change(10,.75,k) for k in (21,28,35)],
                     [change(3*z) for z in factors],[change(2*z) for z in factors]]
        numbers=page.locator("#parameter-view tbody tr").evaluate_all(
            "rs=>rs.map(r=>Array.from(r.cells).slice(1,4).map(x=>x.lastChild.textContent))")
        assert len(numbers)==5
        for observed,predicted in zip(numbers,independent):
            assert len(observed)==3
            for value,text in zip(predicted,observed):
                assert abs(float(text.replace("−","-").replace(",","."))-value)<.00501
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    verify()
    page.click('[data-tab="opts"]')
    selected=page.evaluate("__rtgapModel.sel.key")
    page.locator(f'button[data-schedule]:not([data-opt="{selected}"])').first.click()
    assert page.evaluate("__rtgapModel.sel.key") != selected
    verify()
    assert ("Επιλεγμένο" if lang=="el" else "Selected") in page.inner_text(".pv-name")
    assert not errors,errors
    ctx.close()
    print(lang,"guide, time plot, fixed schedule and alternate selection passed")


if __name__=="__main__":
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=getenv("CHROMIUM") or which("chromium"))
        for lang in ("el","en"):
            check(browser,lang)
        browser.close()
