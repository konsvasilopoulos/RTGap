"""Build the single-file web app: dist/index.html (no build tools needed)."""
import json, pathlib, yaml
here = pathlib.Path(__file__).parent
sites = yaml.safe_load((here.parent / "rtgap/data/sites.yaml").read_text("utf-8"))["sites"]
(here / "sites.json").write_text(json.dumps(sites, ensure_ascii=False), "utf-8")
summ = json.loads((here / "xval" / "summary.json").read_text("utf-8"))


def with_counts(text):
    counts = {"__CASES__": summ["cases"], "__COMPARED__": summ["compared"],
              "__REJECTED__": summ["cases"] - summ["compared"], "__OPTIONS__": summ["options"],
              "__MISMATCH__": summ["mismatches"], "__PYTEST__": summ["pytest"], "__DATE__": summ["date"]}
    for key, value in counts.items():
        text = text.replace(key, str(value))
    return text


html = (here / "index.tpl.html").read_text("utf-8")
rep = {"/*__CSS__*/": "style.css", "/*__ENGINE__*/": "engine.js", "/*__I18N__*/": "i18n.js", "/*__PDF__*/": "pdf.js", "/*__APP__*/": "app.js"}
rep.update({"/*__ORBIT__*/":"orbit.css", "/*__ATLAS__*/":"atlas.js","/*__DESKCSS__*/": "workspace.css", "/*__WORKSPACE__*/": "workspace.js",
            "/*__EFFECTS__*/": "effects.js", "/*__EFFECTCSS__*/": "effects.css"})
for token, name in (("SEARCH", "search.js"), ("CALENDAR", "preview.js"), ("CALCSS", "preview.css")):
    rep["/*__" + token + "__*/"] = "../validation/calendar_review/" + name
for k, f in rep.items():
    assert html.count(k) == 1, k
    src = (here / f).read_text("utf-8")
    assert "</script" not in src
    html = html.replace(k, src)
html = html.replace("/*__SITES__*/", json.dumps(sites, ensure_ascii=False).replace("</", "<\\/"))
out = here.parent / "dist"; out.mkdir(exist_ok=True)
(out / "index.html").write_text(with_counts(html), "utf-8")
import re, shutil
ver = re.search(r"const VERSION = '([^']+)'", (here / "engine.js").read_text("utf-8")).group(1)
for f in (here / "pwa").iterdir():
    if f.suffix in (".html", ".js", ".webmanifest"):
        (out / f.name).write_text(with_counts(f.read_text("utf-8").replace("__VERSION__", ver)), "utf-8")
    else:
        shutil.copy(f, out / f.name)
shutil.copy(here.parent / "docs" / "screenshot.png", out / "screenshot.png")
# validation page: the engine inlined, numbers from the last cross-validation run, other programs' values from validation/
other = json.loads((here.parent / "validation" / "lql_equiv.json").read_text("utf-8"))
val = (here / "validation.tpl.html").read_text("utf-8").replace("/*__ENGINE__*/", (here / "engine.js").read_text("utf-8")).replace("/*__LQLEQUIV__*/{}", json.dumps(other["rows"]))
(out / "validation.html").write_text(with_counts(val.replace("__VERSION__", ver)), "utf-8")
print("dist/index.html", len(html) // 1024, "KiB")
