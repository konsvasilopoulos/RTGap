"""Read-only parameter search, presentation states and synthetic welcome example."""
import json
from os import getenv
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright

root = (Path(__file__).resolve().parents[1] / "dist").as_uri()


def check(browser, lang, width, height, theme, reduced):
    ctx = browser.new_context(offline=True, reduced_motion=reduced, color_scheme=theme,
                              viewport=dict(width=width, height=height), locale=lang)
    page = ctx.new_page()
    page.set_default_timeout(6500)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(root + "/welcome.html")
    page.click("[data-l=" + lang + "]")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert "23" in page.inner_text(".sample-end div:last-of-type")
    page.click(".switcher button:last-child")
    assert "20" in page.inner_text(".sample-end div:last-of-type")
    assert page.locator(".demo.sat").count() == 1
    if reduced == "reduce":
        assert page.evaluate("document.getAnimations().length") == 0
    page.click(".explore a")
    page.wait_for_selector("#atlas[open]")
    assert page.evaluate("document.activeElement.id") == "atlas-query"
    assert page.locator(".atlas-list article").count() == 13
    page.click(".atlas-form button")
    assert page.locator(".atlas-list article").count() == 88
    page.keyboard.press("Escape")
    page.select_option("#ex", "desk_gap")
    assert page.evaluate("__rtgapModel.sel.end === RT.parseDate('2026-02-20') && __rtgapModel.base.end === RT.parseDate('2026-02-23')")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert page.evaluate("__rtgapModel.sel.newFx.some(f=>f.day===RT.parseDate('2026-02-14'))")
    page.click("[data-cause=toxicity]")
    preview = "Προεπισκόπηση" if lang == "el" else "Preview"
    assert preview in page.inner_text("#detail h2")
    assert page.is_visible("#impact .preview-note")
    fingerprint = "JSON.stringify([__rtgap.state,__rtgapModel,localStorage.getItem('rtgap.state')])"
    before = page.evaluate(fingerprint)
    requests = []
    page.on("request", lambda r: requests.append(r.url))
    page.keyboard.press("Control+k")
    page.wait_for_selector("#atlas[open]")
    assert page.evaluate("document.querySelector('#atlas').scrollWidth <= document.querySelector('#atlas').clientWidth+1")
    assert page.evaluate("document.querySelector('#atlas').scrollHeight <= document.querySelector('#atlas').clientHeight+1")
    assert page.locator(".atlas-list article").count() == 13
    page.click(".atlas-form button")
    assert page.locator(".atlas-list article").count() == 88
    # Review changes to identities, scopes, numerical inputs and source mappings
    # alongside the prose, even when counts and link structure are unchanged.
    evidence = page.evaluate("""() => ({
      sites:Object.fromEntries(Object.entries(window.RTGAP_SITES).map(([id,s])=>
        [id,[s.tumour,s.published_time_factors||[],s.sources||[]]])),
      tissues:window.__rtgap.oarReferences.map(a=>[a.name,a.ab,a.ci,a.repair,a.ref,a.sites])
    })""")
    lock = Path(__file__).with_name("orbit_evidence.json")
    assert evidence == json.loads(lock.read_text(encoding="utf-8"))
    proofs = page.locator(".atlas-proof")
    assert proofs.count() == 55
    assert proofs.locator("section").count() == 73
    assert proofs.locator("section a").count() == 73
    assert proofs.evaluate_all("""ps=>ps.every(p=>p.querySelector("section") &&
      !/undefined|NaN/.test(p.textContent) && [...p.querySelectorAll("a")].every(a=>
      a.href.startsWith("https://") && a.rel.includes("noreferrer") &&
      [...p.parentNode.querySelectorAll("details:not(.atlas-proof) a")].some(b=>b.href===a.href)))""")
    assert proofs.filter(has_text="Μεταφορά από" if lang=="el" else "Extrapolated from").count() == 17
    assert proofs.filter(has_text="Εκκρεμεί επαλήθευση" if lang=="el" else "Verification pending").count() == 1
    assert proofs.filter(has_text="Tₖ = 0").count() == 2
    assert proofs.filter(has_text="T½").count() == 4
    assert "undefined" not in page.inner_text(".atlas-list")
    page.click(".atlas-tabs button:last-child")
    assert page.locator(".atlas-list article").count() == 33
    assert page.locator(".atlas-list article a").count() == 33
    assert page.locator(".atlas-list article a").evaluate_all("aa=>aa.every(a=>a.href.startsWith('https://') && a.rel.includes('noreferrer'))")
    page.click(".atlas-tabs button:first-child")
    query = page.locator("#atlas-query")
    page.click(".time-toggle")
    controls = page.locator(".time-controls select")
    rows = page.locator(".time-body tbody tr")
    assert rows.count() == 3
    for i, url in enumerate(["rcr.ac.uk", "PMC12228546", "PMC3691085"]):
        assert url in rows.nth(i).locator("a").get_attribute("href")
    assert page.locator(".ab-study").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    for start in [18,21,25,28,35,46]:
        controls.first.select_option(str(start))
        for extension in range(11):
            controls.last.select_option(str(extension))
            cells = rows.evaluate_all("rs=>rs.map(r=>Array.from(r.cells,c=>c.innerText))")
            for row, (tk, k) in zip(cells, [(28,.9),(21,.6601401719618527),(21,.396)]):
                # Enumerate elapsed calendar days rather than using the UI formula.
                days = sum(d>tk for d in range(start+1,start+extension+1))
                assert int(row[2]) == tk and int(row[3]) == days
                assert abs(float(row[1].replace(",","."))-k) < .000051
                assert abs(float(row[4].replace(",","."))-k*days) <= .005001
    page.click(".ab-toggle")
    for term, estimate, interval in [("sphincter", "3.1", "1.4–9.1"),
                                     ("dysuria","2","1.2–3.2"),
                                     ("haematuria G2","0.6","0.1–1.7")]:
        query.fill(term)
        found = page.locator(".atlas-list article").filter(has=page.locator(".atlas-values"))
        assert found.count() == 1
        values = found.locator(".atlas-values").inner_text().replace(",",".")
        assert "α/β "+estimate+" Gy" in values and interval in values
    query.fill("synthetic-query-xyz")
    links = page.locator(".atlas-discover a")
    assert links.count() == 4
    assert links.evaluate_all("""aa=>aa.every(a=>a.href.startsWith("https://pubmed.ncbi.nlm.nih.gov/?term=")
        && a.rel.includes("noreferrer") && !a.href.includes("synthetic-query"))""")
    query.fill("HYPORT")
    page.click(".time-entry")
    page.click(".ab-toggle")
    assert query.input_value()=="HYPORT"
    query.fill("")
    # Independent equation, with the three published FAST-Forward EQD2 checks.
    def check_comparison(site_index, ratios, examples, sources):
        page.locator(".ab-controls button").nth(site_index).click()
        rows = page.locator(".ab-body tbody tr")
        assert rows.count() == 3
        assert page.locator("#ab-schedule option").count() == len(examples)
        for i, source in enumerate(sources):
            assert source in rows.nth(i).locator("a").get_attribute("href")
        for index, (total, n) in enumerate(examples):
            page.select_option("#ab-schedule", index=index)
            assert page.locator("#ab-schedule option:checked").inner_text() == f"{total} Gy / {n} fx"
            values = [total * (total/n + a)/(2+a) for a in ratios]
            read = lambda x: float(x.replace(",", ".").split()[0])
            eq = list(map(read, page.locator(".ab-eqd").all_inner_texts()))
            delta = list(map(read, page.locator(".ab-delta").all_inner_texts()[1:]))
            assert all(abs(x-y) <= .00501 for x,y in zip(values, eq))
            assert all(abs(x-values[0]-y) <= .00501 for x,y in zip(values[1:],delta))
            spread = read(page.inner_text(".ab-result strong"))
            assert abs(spread-(max(values)-min(values))) <= .00501
            if total == 2*n:
                assert eq == [total]*3 and spread == 0
            elif site_index == 0:
                assert round(eq[2],1) == {40:44.7, 27:43.1, 26:40.6}[total]
            assert page.locator(".ab-study").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    query.fill("Miralbell")
    page.click(".ab-entry")
    assert page.locator(".ab-controls button").nth(1).get_attribute("aria-pressed") == "true"
    check_comparison(1,[1.6,1.4,1.8],[(60,20),(57,19),(74,37)],["2020.01.010","21324610","PMC4961874"])
    check_comparison(0,[3.5,4,3.7],[(40,15),(26,5),(27,5),(50,25)],["24055415","16750496","PMC7262592"])
    page.click(".ab-toggle")
    assert query.input_value() == "Miralbell"
    query.fill("")
    for term in ("προστατης α/β", "prostate alpha/beta", "spinal cord", "CHHiP", "μαστού", "T_k cervix", "NSCLC"):
        query.fill(term)
        assert page.locator(".atlas-list article").count(), term
    query.fill("dprolif 0,31")
    assert page.locator(".atlas-list article").count() == 1
    assert "EQD2" in page.inner_text(".atlas-values")
    page.click(".atlas-proof summary")
    assert page.locator(".atlas-proof a").is_visible()
    assert "PMC3556929" in page.locator(".atlas-proof a").get_attribute("href")
    assert "Tₖ = 0" in page.inner_text(".atlas-proof")
    page.click(".atlas-list details:not(.atlas-proof) summary")
    assert page.locator(".atlas-list details:not(.atlas-proof) a").is_visible()
    query.fill("999999.111")
    assert not page.locator(".atlas-list article").count()
    query.fill("")
    page.click(".atlas-form button")
    page.click(".atlas-tabs button:nth-child(2)")
    assert page.locator(".atlas-list article").count() == 1
    assert "BED" in page.inner_text(".atlas-values")
    page.keyboard.press("Escape")
    page.wait_for_selector("#atlas", state="hidden")
    assert page.evaluate(fingerprint) == before
    assert not requests, requests
    assert not errors, errors
    print(lang, width, theme, reduced, "OK")
    ctx.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=getenv("CHROMIUM") or which("chromium"))
        for settings in [("el", 1152, 720, "light", "reduce"),
                         ("en", 1366, 768, "dark", "no-preference"),
                         ("el", 1440, 900, "dark", "no-preference"),
                         ("en", 1920, 1080, "light", "reduce")]:
            check(browser, *settings)
        browser.close()
