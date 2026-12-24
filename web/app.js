/* rtgap web application: state, inputs, results. */
(function () {
  'use strict';
  const RT = window.RT, I = window.I18N;
  RT.setSites(window.RTGAP_SITES);
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v) => { if (v === '' || v == null) return null; const x = parseFloat(String(v).replace(',', '.')); return isFinite(x) ? x : null; };

  // ------------------------------------------------------------------ department protocol (same schema as the Python package)
  const CONTACT = 'kostasvasilopoulosgr@yahoo.com';   // e-mail shown in the footer and in "About"; empty = not shown
  const PKEY = 'rtgap.protocol', SITE_RULE_KEYS = ['ideal_extension_days', 'max_extension_days', 'max_overall_time_days'];
  function normProto(p, ignored) {
    ignored = ignored || [];
    if (!p || typeof p !== 'object' || Array.isArray(p)) throw new Error('not a protocol');
    const out = { name: String(p.name || '').slice(0, 120), constraints: {}, sites: {}, guidance: p.guidance === 'rcr5_draft' ? 'rcr5_draft' : 'rcr2019' };
    if (p.guidance && !['rcr2019', 'rcr5_draft'].includes(p.guidance)) ignored.push('guidance');
    for (const k of Object.keys(p.constraints || {})) {
      if (k === 'chemo_dates') { ignored.push('constraints.chemo_dates'); continue; }
      if (!(k in RT.CONSTRAINT_DEFAULTS)) { ignored.push('constraints.' + k); continue; }
      const v = p.constraints[k], d0 = RT.CONSTRAINT_DEFAULTS[k];
      if (typeof d0 === 'boolean' ? typeof v !== 'boolean' : !(v === null || isFinite(+v))) { ignored.push('constraints.' + k); continue; }
      out.constraints[k] = typeof d0 === 'boolean' || v === null ? v : +v;
    }
    for (const id of Object.keys(p.sites || {})) {
      if (!RT.SITES[id]) { ignored.push('sites.' + id); continue; }
      const x = p.sites[id] || {}, o = {};
      if (x.tumour && typeof x.tumour === 'object') o.tumour = RT.mergeTumour({}, x.tumour);
      if (Array.isArray(x.oars) && x.oars.length) o.oars = x.oars.filter((q) => q && q.name && isFinite(+q.alpha_beta));
      for (const k of SITE_RULE_KEYS) if (x[k] != null && isFinite(+x[k])) o[k] = +x[k];
      for (const k of Object.keys(x)) if (!['tumour', 'oars', 'notes', 'name', 'category', 'sources'].concat(SITE_RULE_KEYS).includes(k)) ignored.push('sites.' + id + '.' + k);
      if (Object.keys(o).length) out.sites[id] = o;
    }
    return out;
  }
  let proto = null;
  try { const r = localStorage.getItem(PKEY); if (r) proto = normProto(JSON.parse(r)); } catch (e) { proto = null; }
  const saveProto = () => { try { if (proto) localStorage.setItem(PKEY, JSON.stringify(proto)); else localStorage.removeItem(PKEY); } catch (e) { /* ignore */ } };
  const protoSite = (id) => (proto && proto.sites[id]) || null;

  // ------------------------------------------------------------------ state
  function siteDefaults(id, useProtocol = true) {
    const s = RT.SITES[id] || RT.SITES.generic, ov = useProtocol && protoSite(id), t = RT.mergeTumour(s.tumour || {}, (ov && ov.tumour) || {});
    return {
      tumour: { ab: t.alpha_beta == null ? 10 : +t.alpha_beta, mode: t.dprolif_eqd2_per_day != null ? 'dp' : 'k',
        rate: t.k_bed_per_day != null ? +t.k_bed_per_day : (t.dprolif_eqd2_per_day != null ? +t.dprolif_eqd2_per_day : 0), tk: t.kickoff_days == null ? null : +t.kickoff_days },
      oars: ((ov && ov.oars) || s.oars || [{ name: 'Late (α/β 3)', alpha_beta: 3 }]).map((o) => ({ name: o.name, ab: +o.alpha_beta, ratio: o.dose_ratio == null ? 1 : (Array.isArray(o.dose_ratio) ? o.dose_ratio.join('/') : o.dose_ratio),
        limit: o.max_eqd2 == null ? null : o.max_eqd2, repair: 'repair_half_time_h' in o ? o.repair_half_time_h : 4.4, bt: o.brachy_ratio == null ? 1 : o.brachy_ratio })),
    };
  }
  const C0 = () => Object.assign({}, RT.CONSTRAINT_DEFAULTS, proto ? proto.constraints : {}, { chemo_dates: [] });
  /** The protocol entry for a site, built from the current inputs (same tumour keys as the library). */
  function siteEntryFromState(s) {
    const lib = (RT.SITES[s.site] || {}).tumour || {}, t = s.tumour, ab = t.ab;
    const tum = { alpha_beta: ab, kickoff_days: t.tk };
    let rate = t.rate || 0, mode = t.mode;
    const want = lib.k_bed_per_day != null ? 'k' : (lib.dprolif_eqd2_per_day != null ? 'dp' : mode);
    const dt = s.model === 'lql' ? s.lqlF * ab : null;
    if (want !== mode && rate) rate = want === 'k' ? RT.kFromDprolif(rate, ab, dt) : RT.dprolifFromK(rate, ab, dt);
    tum[want === 'k' ? 'k_bed_per_day' : 'dprolif_eqd2_per_day'] = +(+rate).toFixed(6);
    return { tumour: tum, oars: s.oars.map((o) => { const r = { name: o.name || 'OAR', alpha_beta: o.ab, dose_ratio: parseRatio(o.ratio), repair_half_time_h: o.repair || null }; if (o.limit != null) r.max_eqd2 = o.limit; return r; }) };
  }
  function constraintsDiff(c, base) {
    const out = [];
    for (const k of Object.keys(RT.CONSTRAINT_DEFAULTS)) { if (k === 'chemo_dates') continue; const a = c[k] == null ? null : c[k], b = base[k] == null ? null : base[k]; if (a !== b) out.push(k); }
    return out;
  }
  function baseState(over) {
    const s = Object.assign({ v: 3, lang: 'el', pdfLang: null, title: '', caseRef: '', calcBy: '', checkedBy: '', site: 'hn_scc', category: 'auto',
      start: '2026-10-05', multi: false, n: 35, d: 2, phases: [{ name: 'SIB', n: 35, levels: [{ name: 'PTV70', d: 2 }, { name: 'PTV63', d: 1.8 }, { name: 'PTV56', d: 1.6 }] }], primary: '',
      weekdays: [0, 1, 2, 3, 4], holidays: true, closed: [], missed: [], unavailable: [], resume: '', cause: '', brachy: { on: false, fx: [] }, guidance: proto ? proto.guidance : 'rcr2019', model: 'lq', lqlF: 2, extra: [], errors: [], pc: { on: false, from: '', n: null, d: null }, given: { on: false, n: null, d: null, sat: false, sun: false, bid: 0, dates: null, bidDates: null }, scen: false, scenDays: 10, mark: 'missed', c: C0(), sel: null }, over || {});
    const d = siteDefaults(s.site);
    if (!s.tumour) s.tumour = d.tumour;
    if (!s.oars) s.oars = d.oars;
    return s;
  }
  const EXAMPLES = {
    desk_gap: () => baseState({site:'hn_scc', n:35, d:2, start:'2026-01-05',
      holidays:false, missed:['2026-02-13'], guidance:'rcr2019',
      c:Object.assign({}, RT.CONSTRAINT_DEFAULTS, {allow_bid:true, bid_interval_h:6,
        allow_saturday:true,allow_sunday:false,chemo_dates:[]})}),
    hn_sib: () => baseState({ site: 'hn_scc', multi: true, start: '2026-10-05', missed: ['2026-11-04', '2026-11-05', '2026-11-06'], resume: '2026-11-09', scen: true, cause: 'machine',
      oars: [{ name: 'Late (α/β 3)', ab: 3, ratio: 1, limit: null }, { name: 'Spinal cord', ab: 2, ratio: 0.65, limit: 50 }] }),
    hn_70: () => baseState({ site: 'hn_scc', n: 35, d: 2, start: '2026-10-05', missed: ['2026-11-04', '2026-11-05', '2026-11-06'],
      c: Object.assign(C0(), { allow_saturday: false, allow_sunday: false, allow_bid: false, max_tumour_deficit_pct: 1, max_late_increase_pct: 3 }) }),
    rectum: () => baseState({ site: 'rectum', n: 5, d: 5, start: '2026-11-09', missed: ['2026-11-11'], holidays: false,
      oars: [{ name: 'Bowel (late)', ab: 4, ratio: 1, limit: null }, { name: 'Fibrosis', ab: 1.7, ratio: 1, limit: null }], c: Object.assign(C0(), { dose_rounding: 0.1 }) }),
    cervix: () => baseState({ site: 'cervix_scc_brachy', n: 25, d: 1.8, start: '2026-09-07', missed: ['2026-09-21', '2026-09-22', '2026-09-23'], cause: 'machine',
      brachy: { on: true, fx: [{ date: '2026-10-06', dose: 7 }, { date: '2026-10-13', dose: 7 }, { date: '2026-10-20', dose: 7 }, { date: '2026-10-27', dose: 7 }] },
      oars: [{ name: 'Rectum', ab: 3, ratio: 1, limit: 75, repair: 4.4, bt: 0.65 }, { name: 'Bladder', ab: 3, ratio: 1, limit: 90, repair: 4.4, bt: 0.75 }] }),
    nsclc: () => baseState({ site: 'nsclc', n: 20, d: 2.75, start: '2026-10-12', missed: ['2026-10-26', '2026-10-27', '2026-10-29'], c: Object.assign(C0(), { allow_saturday: false, allow_sunday: false }) }),
    prostate: () => baseState({ site: 'prostate', n: 20, d: 3, start: '2026-10-05', missed: ['2026-10-19', '2026-10-20'] }),
    breast: () => baseState({ site: 'breast', n: 15, d: 2.67, start: '2026-10-05', missed: ['2026-10-12', '2026-10-13', '2026-10-14'], c: Object.assign(C0(), { allow_saturday: false, allow_sunday: false, allow_bid: false }) }),
    hn_hist: () => baseState({ site: 'hn_scc', n: 35, d: 2, start: '2026-10-05', missed: ['2026-10-14', '2026-10-15', '2026-11-04', '2026-11-05'], extra: ['2026-10-17'],
      errors: [{ date: '2026-10-30', dose: 2.6 }], cause: 'machine', ui: { hist: true }, c: Object.assign(C0(), { allow_sunday: false }) }),
    palliative: () => baseState({ site: 'palliative', n: 10, d: 3, start: '2026-10-05', missed: ['2026-10-07', '2026-10-08', '2026-10-09'] }),
  };
  const EX_NAMES = { el: { desk_gap:'Ημερολόγιο · Χαμένη Παρασκευή', hn_sib: 'Κεφαλή-τράχηλος SIB 70/63/56, βλάβη με άγνωστη επισκευή', hn_hist: 'Κεφαλή-τράχηλος 70/35: δύο διακοπές και ένα λάθος δόσης', hn_70: 'Κεφαλή-τράχηλος 70/35, τμήμα μόνο καθημερινές', rectum: 'Ορθό 5 × 5 Gy, χάθηκε η Τετάρτη (βιβλίο, Παράδ. 5)', cervix: 'Τράχηλος μήτρας 45/25 + βραχυθεραπεία 4 × 7 Gy', nsclc: 'NSCLC 55/20, χωρίς Σαββατοκύριακα', prostate: 'Προστάτης 60/20', breast: 'Μαστός 40/15', palliative: 'Παρηγορική 30/10' },
    en: { desk_gap:'Calendar · Missed Friday', hn_sib: 'Head & neck SIB 70/63/56, outage with unknown repair date', hn_hist: 'Head & neck 70/35: two interruptions and a dose error', hn_70: 'Head & neck 70/35, weekdays-only department', rectum: 'Rectum 5 × 5 Gy, Wednesday missed (textbook Ex. 5)', cervix: 'Cervix 45/25 + brachytherapy 4 × 7 Gy', nsclc: 'NSCLC 55/20, no weekends', prostate: 'Prostate 60/20', breast: 'Breast 40/15', palliative: 'Palliative 30/10' } };

  const parseRatio = (v) => { if (typeof v === 'number') return v; const parts = String(v == null ? '' : v).split('/').map((x) => num(x)).filter((x) => x != null); return parts.length > 1 ? parts : (parts.length ? parts[0] : 1); };
  const fixOar = (o) => { if (o.repair === undefined) o.repair = 4.4; if (o.bt == null) o.bt = 1; return o; };
  const newCase = () => {
    const now = new Date();
    const start = [now.getFullYear(), String(now.getMonth()+1).padStart(2,'0'), String(now.getDate()).padStart(2,'0')].join('-');
    const s = baseState({ start });
    if (!proto) s.c.allow_bid = false;
    return s;
  };
  let invalid = {}; // raw input that failed validation and was not applied to state
  let state = newCase();
  try { const raw = localStorage.getItem('rtgap.state'); if (raw) { const s = JSON.parse(raw); if (s && s.v === 3) { state = Object.assign(baseState(), s); state.oars.forEach(fixOar); if (!state.given) state.given = baseState().given; if (!state.brachy) state.brachy = { on: false, fx: [] }; if (!state.ui) state.ui = {}; if (!state.extra) state.extra = []; if (!state.errors) state.errors = []; if (!state.pc) state.pc = { on: false, from: '', n: null, d: null }; if (!state.guidance) state.guidance = proto ? proto.guidance : 'rcr2019'; if (!state.model) { state.model = 'lq'; state.lqlF = 2; } } } } catch (e) { /* storage unavailable */ }
  let linkError = null;
  try { const mh = /[#&]c=([\w\-]+)/.exec(location.hash || ''); if (mh) { const lang0 = state.lang; state = fromCase(JSON.parse(b64dEarly(mh[1]))); state.lang = lang0; history.replaceState(null, '', location.pathname + location.search); } } catch (e) { linkError = e; }
  // The landing page carries only the chosen UI language across navigation.
  const entryLang = location.search && new URLSearchParams(location.search).get('lang');
  if (entryLang === 'en' || entryLang === 'el') state.lang = entryLang;
  let tr = I.make(state.lang), model = null;
  function b64dEarly(str) { return decodeURIComponent(escape(atob(str.replace(/-/g, '+').replace(/_/g, '/')))); }
  // ---- undo / redo: snapshots of the inputs, taken whenever they are saved
  const hist = [], fut = []; let lastSnap = null, lastPush = 0;
  const undoBtn = () => { const u = document.getElementById('undo'), r = document.getElementById('redo'); if (u) u.disabled = !hist.length; if (r) r.disabled = !fut.length; };
  const persist = () => {
    const cur = JSON.stringify(state);
    if (cur !== lastSnap) {
      const now = Date.now();
      if (lastSnap != null && now - lastPush > 700) { hist.push(lastSnap); if (hist.length > 60) hist.shift(); lastPush = now; }
      if (lastSnap != null) fut.length = 0;
      lastSnap = cur; undoBtn();
    }
    try { localStorage.setItem('rtgap.state', cur); } catch (e) { /* ignore */ }
  };
  function timeTravel(from, to) {
    if (!from.length) return;
    to.push(lastSnap); const snap = from.pop(), lang = state.lang;
    state = JSON.parse(snap); state.lang = lang; invalid = {}; lastSnap = JSON.stringify(state); lastPush = 0;
    tr = I.make(state.lang); refresh(true); undoBtn();
  }
  let HOSTED = false; try { HOSTED = /^https?:$/.test(location.protocol) && window.top === window; } catch (e) { HOSTED = false; }
  let installEvt = null;

  // ------------------------------------------------------------------ state → case (same schema as the Python package)
  function toCase(s) {
    const wd = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const rx = { start: s.start, treatment_weekdays: s.weekdays.map((i) => wd[i]) };
    if (s.holidays) rx.holidays = 'GR';
    if (s.closed.length) rx.closed_dates = s.closed.slice().sort();
    if (s.multi) {
      rx.phases = s.phases.map((ph, i) => {
        const levels = {};
        ph.levels.forEach((lv, j) => { let nm = (lv.name || ('L' + (j + 1))).trim(); while (nm in levels) nm += "'"; levels[nm] = lv.d == null ? 0 : lv.d; });
        return { name: ph.name || '', n_fractions: ph.n, levels };
      });
      if (s.primary) rx.primary_level = s.primary;
    } else { rx.n_fractions = s.n; rx.dose_per_fraction = s.d; }
    const t = { alpha_beta: s.tumour.ab, kickoff_days: s.tumour.tk };
    if (s.tumour.mode === 'dp') t.dprolif_eqd2_per_day = s.tumour.rate || 0; else t.k_bed_per_day = s.tumour.rate || 0;
    const c = {};
    for (const k of Object.keys(RT.CONSTRAINT_DEFAULTS)) {
      const v = s.c[k], d0 = RT.CONSTRAINT_DEFAULTS[k];
      if (k === 'chemo_dates') { if (v && v.length) c[k] = v.slice().sort(); } else if (v !== d0 && v !== undefined) c[k] = v;
    }
    const out = { title: s.title || '', site: s.site, prescription: rx, tumour: t,
      oars: s.oars.map((o) => { fixOar(o); const r = { name: o.name || 'OAR', alpha_beta: o.ab, dose_ratio: parseRatio(o.ratio), repair_half_time_h: o.repair || null }; if (o.limit != null) r.max_eqd2 = o.limit; if (s.brachy.on) r.brachy_ratio = o.bt; return r; }),
      gap: { missed_dates: s.missed.slice().sort() }, constraints: c };
    if (s.brachy.on && s.brachy.fx.length) out.brachy = { fractions: s.brachy.fx.filter((f) => f.date && f.dose > 0).map((f) => ({ date: f.date, dose: f.dose })) };
    if (s.given && s.given.on && s.given._dates && s.given._dates.length) out.custom_options = [{ name: 'given', ...(s.given.autoDose ? { strategy: 'match_tumour' } : { strategy: 'dose', dose: s.given.d }), dates: s.given._dates, bid_dates: s.given._bid || [] }];
    if (s.resume) out.gap.resume_date = s.resume;
    if (s.cause) out.gap.cause = s.cause;
    if (s.unavailable.length) out.gap.unavailable_dates = s.unavailable.slice().sort();
    if (Array.isArray(s.delivered)) out.gap.delivered = s.delivered.map(f => ({ ...f }));
    if (s.extra && s.extra.length) out.gap.extra_delivered = s.extra.slice().sort();
    const errs = (s.errors || []).filter((e) => e.date && e.dose != null).map((e) => ({ date: e.date, dose: e.dose, ...(e.slot != null ? { slot: e.slot } : {}) }));
    if (errs.length) out.gap.dose_errors = errs.sort((a, b) => (a.date < b.date ? -1 : 1));
    if (s.pc && s.pc.on && s.pc.from && s.pc.n > 0 && s.pc.d > 0) out.gap.plan_change = { from: s.pc.from, n_fractions: s.pc.n, dose_per_fraction: s.pc.d };
    if (s.category !== 'auto') out.rules = { category: s.category === 'none' ? null : +s.category };
    else if (!s.caseRules) { const ov = protoSite(s.site); if (ov) { const r = {}; for (const k of SITE_RULE_KEYS) if (ov[k] != null) r[k] = ov[k]; if (Object.keys(r).length) out.rules = r; } }
    if (s.caseRules && Object.keys(s.caseRules).length) out.rules = { ...out.rules, ...s.caseRules };
    if (proto && !s.caseRules) out.audit = { protocol: proto.name || '–' };
    if (s.guidance === 'rcr5_draft') out.guidance = 'rcr5_draft';
    if (s.model === 'lql') { out.model = 'lql'; out.lql_dt_factor = s.lqlF > 0 ? s.lqlF : 2; }
    if (s.scen && s.missed.length) out.scenarios = { days: s.scenDays || 10 };
    return out;
  }
  function fromCase(cfg, embedded = {}) {
    if (!cfg || !cfg.prescription) throw new Error('not a case');
    // Validate before replacing the open case. Explicit [] means zero deliveries.
    const imported = RT.plannerFromCase(cfg, embedded);
    const hasProtocol = Object.keys(embedded).length > 0;
    if (hasProtocol) {
      // Flatten only the embedded case settings. Never install a protocol from a case file.
      const site = (embedded.sites || {})[cfg.site] || {};
      const rules = {};
      for (const k of ['category', ...SITE_RULE_KEYS, 'no_acceleration']) if (k in site) rules[k] = site[k];
      if ('category' in cfg) rules.category = cfg.category;
      cfg = { ...cfg, rules: { ...rules, ...cfg.rules },
        tumour: RT.mergeTumour(site.tumour || {}, cfg.tumour || {}),
        oars: cfg.oars?.length ? cfg.oars : site.oars,
        constraints: { ...embedded.constraints, ...(cfg.constraints || cfg.options) },
        guidance: cfg.guidance || embedded.guidance,
        model: cfg.model || embedded.model, lql_dt_factor: cfg.lql_dt_factor || embedded.lql_dt_factor };
    }
    const rx = cfg.prescription, wd = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
    const s = baseState({ lang: state.lang, site: cfg.site && RT.SITES[cfg.site] ? cfg.site : 'generic', title: cfg.title || '' });
    if (hasProtocol || (cfg.gap && cfg.gap.delivered)) {
      // Do not overlay a local department's site defaults on an imported history.
      Object.assign(s, siteDefaults(s.site, false));
      s.caseRules = {};
    }
    s.start = String(rx.start).slice(0, 10);
    s.holidays = !!rx.holidays; s.closed = (rx.closed_dates || []).map((d) => String(d).slice(0, 10));
    if (rx.treatment_weekdays) s.weekdays = rx.treatment_weekdays.map((v) => (typeof v === 'number' ? v : wd.indexOf(String(v).toLowerCase().slice(0, 3)))).filter((i) => i >= 0);
    if (rx.phases && rx.phases.length) { s.multi = true; s.phases = rx.phases.map((p) => ({ name: p.name || '', n: p.n_fractions, levels: Object.keys(p.levels).map((k) => ({ name: k, d: p.levels[k] })) })); s.primary = rx.primary_level || ''; }
    else { s.multi = false; s.n = rx.n_fractions; s.d = rx.dose_per_fraction; }
    const t = cfg.tumour || {};
    if (t.alpha_beta != null) s.tumour.ab = t.alpha_beta;
    if (t.dprolif_eqd2_per_day != null) { s.tumour.mode = 'dp'; s.tumour.rate = t.dprolif_eqd2_per_day; } else if (t.k_bed_per_day != null) { s.tumour.mode = 'k'; s.tumour.rate = t.k_bed_per_day; }
    if ('kickoff_days' in t) s.tumour.tk = t.kickoff_days;
    if (cfg.oars && cfg.oars.length) s.oars = cfg.oars.map((o) => ({ name: o.name, ab: o.alpha_beta, ratio: Array.isArray(o.dose_ratio) ? o.dose_ratio.join('/') : (o.dose_ratio == null ? 1 : o.dose_ratio), limit: o.max_eqd2 == null ? null : o.max_eqd2, repair: ('repair_half_time_h' in o) ? o.repair_half_time_h : 4.4, bt: o.brachy_ratio == null ? 1 : o.brachy_ratio }));
    if (cfg.brachy && cfg.brachy.fractions && cfg.brachy.fractions.length) s.brachy = { on: true, fx: cfg.brachy.fractions.map((f) => ({ date: String(f.date).slice(0, 10), dose: f.dose })) };
    const g = cfg.gap || {};
    s.missed = imported.missed.map(RT.iso); s.resume = g.resume_date ? String(g.resume_date).slice(0, 10) : '';
    s.cause = g.cause || '';
    s.unavailable = (g.unavailable_dates || []).map((d) => String(d).slice(0, 10));
    s.extra = (g.extra_delivered || []).map((d) => String(d).slice(0, 10));
    s.errors = (g.dose_errors || []).map((e) => ({ date: String(e.date).slice(0, 10), dose: e.dose, ...(e.slot != null ? { slot: e.slot } : {}) }));
    if (g.plan_change) s.pc = { on: true, from: String(g.plan_change.from).slice(0, 10), n: g.plan_change.n_fractions, d: g.plan_change.dose_per_fraction };
    // Keep the original dose, before applying any separate dose correction.
    if (g.delivered) s.delivered = g.delivered.map(f => ({
      date: RT.iso(RT.parseDate(f.date)), dose: f.dose, slot: f.slot ?? 0, phase: f.phase ?? 0
    }));
    if (cfg.rules) {
      const explicit = {};
      for (const k of [...SITE_RULE_KEYS, 'no_acceleration']) if (k in cfg.rules) explicit[k] = cfg.rules[k];
      if (Object.keys(explicit).length) s.caseRules = explicit;
    }
    const c = cfg.constraints || cfg.options || {};
    s.c = Object.assign({}, RT.CONSTRAINT_DEFAULTS, { chemo_dates: [] });     // a case file is self-contained
    s.guidance = cfg.guidance === 'rcr5_draft' ? 'rcr5_draft' : 'rcr2019';
    s.model = cfg.model === 'lql' ? 'lql' : 'lq'; s.lqlF = cfg.lql_dt_factor || 2;
    for (const k of Object.keys(c)) if (k in RT.CONSTRAINT_DEFAULTS) s.c[k] = k === 'chemo_dates' ? c[k].map((d) => String(d).slice(0, 10)) : c[k];
    const cat = cfg.rules && 'category' in cfg.rules ? cfg.rules.category : ('category' in cfg ? cfg.category : undefined);
    if (cat !== undefined) s.category = cat == null ? 'none' : String(cat);
    const co = (cfg.custom_options || [])[0];
    if (co && Array.isArray(co.dates) && !co.dates.length)
      throw { validation: true, errors: [{ code: 'e_given_count' }] };
    if (co && co.dates && co.dates.length && (co.dose || co.strategy === 'match_tumour')) s.given = { on: true, n: co.dates.length + (co.bid_dates || []).length, autoDose: co.strategy === 'match_tumour', d: co.dose || null, sat: false, sun: false, bid: 0, dates: co.dates.map((d) => String(d).slice(0, 10)), bidDates: (co.bid_dates || []).map((d) => String(d).slice(0, 10)) };
    if (cfg.scenarios) { s.scen = true; s.scenDays = cfg.scenarios.days || 10; }
    if (s.delivered || hasProtocol) {
      // Refuse a lossy conversion, e.g. unsupported tumour parameters or rule overrides.
      const supported = ['category', ...SITE_RULE_KEYS, 'no_acceleration'];
      const projected = RT.plannerFromCase(toCase(s));
      const signature = p => JSON.stringify([p.delivered, p.doseErrors, p.resume, p.remaining,
        p.planned, p.missed, p.rules, p.tumours, p.oars, p.fixed]);
      if (Object.keys(cfg.rules || {}).some(k => !supported.includes(k)) ||
          signature(imported) !== signature(projected))
        throw { validation: true, errors: [{ code: 'e_history_loss' }] };
    }
    return s;
  }

  // ------------------------------------------------------------------ compute
  // A candidate can be viewed without being selected. Bind a choice to its actual course.
  function selectionId(m,o){
    return RT.checksum({key:o.key, status:m.dec.status, suggested:m.dec.recommended?.key || null,
      cause:m.cfg.gap.cause || '', resume:m.p.resume, delivered:m.p.delivered, course:o.course,
      start:m.p.rx.start, site:m.p.siteId, model:m.cfg.model || null, planned:m.p.planned,
      phases:o.phaseDoses || {}, fixed:m.p.fixed});
  }
  function needsChoice(m){
    return !!(m?.p?.remaining && m.sel && !m.explicit && (state.sel || !m.dec.recommended));
  }
  function compute() {
    if (state.given) { delete state.given._dates; delete state.given._bid; }
    const cfg = toCase(state), m = { cfg, error: null };
    try {
      if (!state.start) throw { validation: true, errors: [{ code: 'e_generic', p: { msg: 'start date' } }] };
      m.p = RT.plannerFromCase(cfg, {});
      m.given = null;
      const fail = code => { throw { validation: true, errors: [{ code }] }; };
      if (state.c.allow_bid && invalid['c.bid_interval_h']) fail('e_bid_hours');
      // Block output while a refused value is still visible, even if state holds the previous value.
      if (invalid.start || invalid.resume || (state.pc.on && invalid['pc.from']) ||
          state.errors.some((e,i) => !e.date || invalid['errors.' + i + '.date']) ||
          (state.brachy.on && state.brachy.fx.some((f,i) => !f.date || invalid['brachy.fx.' + i + '.date'])))
        fail('e_incomplete_date');
      if (state.errors.some((e,i) => e.dose == null || invalid['errors.' + i + '.dose'])) fail('e_history_record');
      if (invalid['tumour.rate']) fail('e_rate');
      let opts = RT.options(m.p);
      const gv = state.given;
      if (gv && gv.on && m.p.remaining) {
        if (!gv.autoDose && (invalid['given.d'] || !(gv.d > 0))) fail('e_given_dose');
        let slots;
        if (gv.dates) {
          const one = new Set(gv.dates), two = new Set(gv.bidDates || []);
          if (!one.size || one.size !== gv.dates.length || two.size !== (gv.bidDates || []).length ||
              [...two].some(d => !one.has(d))) fail('e_given_count');
          slots = [...one].map(d => ({ day: RT.parseDate(d), slot: 0 }))
            .concat([...two].map(d => ({ day: RT.parseDate(d), slot: 1 })));
        } else {
          if (invalid['given.n'] || invalid['given.bid']) fail('e_given_count');
          slots = RT.customSlots(m.p, gv.n, gv.sat, gv.sun, gv.bid ?? 0);
          if (!slots.length || slots.length !== gv.n || slots.filter(x => x.slot).length !== (gv.bid ?? 0))
            fail('e_given_count');
        }
        m.given = gv.autoDose ? RT.customTumourMatch(m.p, slots) : RT.customOption(m.p, slots, gv.d);
        if (!m.given) fail('e_given_match');
        opts = opts.concat([m.given]);
        gv._dates = slots.filter(x => !x.slot).map(x => RT.iso(x.day));
        gv._bid = slots.filter(x => x.slot).map(x => RT.iso(x.day));
        m.cfg = toCase(state);
      }
      m.dec = RT.decide(m.p, opts);
      m.rec0 = RT.recoverable(m.p, m.dec, 0.5); m.rec5 = RT.recoverable(m.p, m.dec, 5);

      m.scen = null;
      if (cfg.scenarios && m.p.missed.length && m.p.remaining) {
        const os = RT.currentOutageStart(m.p);
        m.outage = os; m.scen = RT.resumeScenarios(m.p, os, RT.candidateResumeDates(m.p, os, cfg.scenarios.days));
      }
      const all = m.dec.feasible.concat(m.dec.rejected);
      m.base = all.find((o) => o.family === 'baseline') || null;
      const want = all.find((o) => o.key === state.sel && !o.rejected.length);
      m.sel = want || m.dec.recommended || m.dec.candidates[0] || m.dec.feasible[0] || null;
      m.explicit = !!(want && state.selectionId && state.selectionId === selectionId(m,want));
      if(state.selectionId && !m.explicit) delete state.selectionId;
      m.checksum = RT.checksum({ case: m.cfg, engine: RT.VERSION });
      // Fixed-course ranges follow the screen. Recommendation stability always
      // compares automatic decisions, including the absence of a recommendation.
      m.sens = m.p.remaining ? RT.sensitivity(m.p,m.dec) : null;
      m.displayGrid = m.sel && m.sens && m.sel !== m.sens.option
        ? RT.sensitivity(m.p,m.dec,m.sens.grid,m.sel) : m.sens;
      if(m.sel && m.p.remaining){
        const role=needsChoice(m)?'preview':m.explicit?'selected':'suggested';
        const id=RT.checksum({input:m.checksum,course:selectionId(m,m.sel),role});
        m.report={id,role,key:m.sel.key,input:m.checksum,suggestion:m.dec.recommended?.key||null};
      }
    } catch (e) {
      m.error = e.validation ? e.errors : [{ code: 'e_generic', p: { msg: e.message || String(e) } }];
    }
    model = m; window.__rtgapModel = m;
    return m;
  }

  // ------------------------------------------------------------------ small render helpers
  const refs = (ids) => (ids || []).map((id) => I.REF_NUM[id] ? `<button type="button" class="ref" data-ref="${id}" aria-label="${esc(tr.t('refs'))} ${I.REF_NUM[id]}">[${I.REF_NUM[id]}]</button>` : '').join('');
  const dcell = (x, goodPos) => { const z = Math.abs(x) < 0.05; return `<td class="n ${z ? 'zero' : ((x > 0) === goodPos ? 'pos' : 'neg')}">${tr.sg(x)}</td>`; };
  // Field help (?) and input checks. Help texts and messages live in i18n.js (HELP, VMSG), keyed by
  // the bind path with indices replaced by * (oars.0.ab -> oars.*.ab).
  const hkey = (b) => b.replace(/\.\d+(?=\.|$)/g, '.*');
  const fid = (b) => 'i-' + b.replace(/\W+/g, '-');
  const helpEntry = (k) => tr.help(k) || (tr.t('gloss') || {})[k] || null;
  const hbtn = (k) => { const h = helpEntry(k); return h ? `<button type="button" class="help" data-gl="${k}" aria-label="${esc(tr.vm('help') + ': ' + h[0])}">?</button>` : ''; };
  const flab = (label, id, k) => `<span class="fl"><label for="${id}">${esc(label)}</label>${hbtn(k)}</span>`;
  const fld = (label, bind, val, attrs) => { const id = fid(bind), raw = bind in invalid ? invalid[bind].raw : val; return `<div class="f">${flab(label, id, hkey(bind))}<input data-bind="${bind}" id="${id}" value="${esc(raw == null ? '' : raw)}" ${attrs || 'type="number" step="any" inputmode="decimal"'}></div>`; };
  const sel = (label, bind, opts, extra, style) => { const id = fid(bind); return `<div class="f"${style ? ` style="${style}"` : ''}>${flab(label, id, hkey(bind))}<select data-bind="${bind}" id="${id}" ${extra || ''}>${opts}</select></div>`; };
  const chk = (label, bind, val, extra) => `<div class="chkw"><label class="chk"><input type="checkbox" data-bind="${bind}" id="${fid(bind)}" ${val ? 'checked' : ''}><span>${esc(label)}${extra || ''}</span></label>${hbtn(hkey(bind))}</div>`;
  const getPath = (path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), state);
  const VE = (k, q) => ({ lvl: 'err', msg: tr.vm(k, q) }), VW = (k, q) => ({ lvl: 'warn', msg: tr.vm(k, q) });
  // req: required · int · gt/min/max: hard limits (value refused) · lo/hi: typical range (warning only)
  const VR = {
    n: { req: 1, int: 1, min: 1, max: 100, hi: 45 },
    d: { req: 1, gt: 0, max: 30, lo: 1, hi: 25, u: 'gy' },
    'phases.*.n': { req: 1, int: 1, min: 1, max: 100, hi: 45 },
    'phases.*.levels.*.d': { req: 1, min: 0, max: 30, hi: 25, u: 'gy' },
    'brachy.fx.*.dose': { req: 1, gt: 0, max: 30, lo: 2, hi: 15, u: 'gy' },
    'errors.*.dose': { req: 1, min: 0, max: 50, u: 'gy', fn: (v) => { const dr = model && model.p && model.p.dRef; return dr && v > 2.5 * dr ? VW('err_big', { a: tr.f2(dr) }) : null; } },
    'pc.n': { req: 1, int: 1, min: 1, max: 100, hi: 45 },
    'pc.d': { req: 1, gt: 0, max: 30, lo: 1, hi: 25, u: 'gy' },
    'tumour.ab': { req: 1, gt: 0, max: 50, lo: 0.5, hi: 30, u: 'gy' },
    'tumour.rate': { min: 0, max: 10, fn: (v) => { const hi = state.tumour.mode === 'dp' ? 1.2 : 1.5; return v > hi ? VW('hi', { b: hi + (state.lang === 'el' ? ' Gy/ημέρα' : ' Gy/day') }) : null; } },
    'tumour.tk': { min: 0, max: 120, hi: 42, u: 'd' },
    lqlF: { req: 1, gt: 0, max: 20, lo: 1, hi: 4 },
    'oars.*.ab': { req: 1, gt: 0, max: 50, lo: 0.5, hi: 15, u: 'gy' },
    'oars.*.ratio': { ratio: 1 },
    'oars.*.bt': { req: 1, min: 0, max: 5, hi: 1.5 },
    'oars.*.repair': { gt: 0, max: 48, lo: 0.25, hi: 8, u: 'h' },
    'oars.*.limit': { gt: 0, max: 300, hi: 150, u: 'gy' },
    'c.bid_interval_h': { req: 1, gt: 0, fn: v => v >= 24 ? VE('bid24') : null, lo6: 1, u: 'h' },
    'c.bid_max_dose': { req: 1, gt: 0, max: 10, lo: 1, hi: 3, u: 'gy' },
    'c.max_dose_per_fraction': { gt: 0, max: 30, lo: 1, u: 'gy' },
    'c.max_fractions_per_week': { int: 1, min: 1, max: 21, lo: 5, hi: 12 },
    'c.dose_rounding': { req: 1, min: 0, max: 1, hi: 0.1, u: 'gy' },
    'c.max_weekly_increase_pct': { min: 0, max: 500, hi: 50, u: 'pct' },
    'c.max_tumour_deficit_pct': { min: 0, max: 100, hi: 10, u: 'pct' },
    'c.max_late_increase_pct': { min: 0, max: 100, hi: 10, u: 'pct' },
    'given.n': { req: 1, int: 1, min: 1, max: 100 },
    'given.d': { req: 1, gt: 0, max: 30, lo: 1, hi: 25, u: 'gy' },
    'given.bid': { int: 1, min: 0, max: 100, fn: (v) => (state.given.n != null && v > state.given.n ? VW('bid_n') : null) },
    start: { req: 1, date: 1 }, resume: { date: 1, after: 1 }, 'pc.from': { date: 1, after: 1 },
    'errors.*.date': { req: 1, date: 1, after: 1 }, 'brachy.fx.*.date': { req: 1, date: 1 },
  };
  const NUM_RE = /^[-+]?(\d+([.,]\d*)?|[.,]\d+)(e[-+]?\d+)?$/i;
  function vcheck(b, raw) {
    const r = VR[hkey(b)]; if (!r) return null;
    raw = raw == null ? '' : String(raw).trim();
    if (raw === '') return r.req ? VE('req') : null;
    if (r.date) {
      try { RT.parseDate(raw); } catch (_) { return VE('invalidDate'); }
      const m = /^(\d{4,})-\d\d-\d\d$/.exec(raw); if (!m || +m[1] < 2000 || +m[1] > 2100) return VE('year');
      if (r.after && /^\d{4}-\d\d-\d\d$/.test(state.start || '') && b !== 'start' && raw < state.start) return VE('before_start', { a: tr.date(RT.parseDate(state.start)) });
      return null;
    }
    if (r.ratio) {
      const parts = raw.split('/').map((x) => x.trim());
      if (parts.some((x) => !NUM_RE.test(x) || num(x) < 0)) return VE('ratio');
      const xs = parts.map(num);
      if (xs.some((x) => x > 5)) return VE('max', { a: 5 });
      return xs.some((x) => x > 1.2) ? VW('hi', { b: 1.2 }) : null;
    }
    if (!NUM_RE.test(raw)) return VE('nan');
    const v = num(raw), u = r.u || '';
    if (r.int && Math.abs(v - Math.round(v)) > 1e-9) return VE('int');
    if (r.gt != null && !(v > r.gt)) return VE('gt', { a: r.gt, u });
    if (r.min != null && v < r.min) return VE('min', { a: r.min, u });
    if (r.max != null && v > r.max) return VE('max', { a: r.max, u });
    if (r.fn) { const x = r.fn(v); if (x) return x; }
    if (r.lo6 && v < RT.MIN_BID_HOURS) return VW('bid6');
    if (r.lo != null && r.hi != null && (v < r.lo || v > r.hi)) return VW('typ', { a: r.lo, b: r.hi, u });
    if (r.hi != null && v > r.hi) return VW('hi', { b: r.hi, u });
    if (r.lo != null && v < r.lo) return VW('lo', { a: r.lo, u });
    return null;
  }
  function showV(inp, res) {
    const box = inp.closest('.f'); if (!box) return;
    let m = box.querySelector('.vmsg');
    box.classList.toggle('v-err', !!res && res.lvl === 'err'); box.classList.toggle('v-warn', !!res && res.lvl === 'warn');
    if (!res) { if (m) m.remove(); inp.removeAttribute('aria-invalid'); inp.removeAttribute('aria-describedby'); return; }
    if (!m) { m = document.createElement('span'); m.className = 'vmsg'; m.id = 'vm-' + inp.id; box.appendChild(m); }
    m.textContent = (res.lvl === 'err' ? '✕ ' : '⚠ ') + res.msg + (res.kept ? ' ' + res.kept : '');
    inp.setAttribute('aria-describedby', m.id);
    if (res.lvl === 'err') inp.setAttribute('aria-invalid', 'true'); else inp.removeAttribute('aria-invalid');
  }
  const keptMsg = (b) => { const v = getPath(b); return tr.vm('kept', { a: v == null || v === '' ? '—' : v }); };
  function checkField(inp) {
    const b = inp.dataset.bind;
    let res;
    if (b in invalid) {
      res = invalid[b].bad ? VE('nan') : vcheck(b, invalid[b].raw);
      if (res && res.lvl === 'err') res.kept = keptMsg(b); else { delete invalid[b]; res = vcheck(b, inp.value); }
    } else res = vcheck(b, inp.value);
    showV(inp, res);
  }
  function validateAll() {
    const seen = {};
    document.querySelectorAll('#inputs [data-bind]').forEach((inp) => { const b = inp.dataset.bind; if (inp.type === 'checkbox' || !VR[hkey(b)]) return; seen[b] = 1; checkField(inp); });
    for (const b of Object.keys(invalid)) if (!seen[b]) delete invalid[b];
    renderVBar();
  }
  function vbarInner() {
    const ks = Object.keys(invalid); if (!ks.length) return '';
    const name = (b) => { const l = document.querySelector('label[for="' + fid(b) + '"]'); return l ? l.textContent : b; };
    return `<div class="card vbar" role="alert"><b>${esc(ks.length === 1 ? tr.vm('bar1') : tr.vm('barN', { n: ks.length }))}</b> ${ks.map((b) => `<button type="button" class="linkbtn" data-act="vfocus" data-b="${esc(b)}">${esc(name(b))}</button>`).join(' · ')}</div>`;
  }
  function renderVBar() { const el = $('#vbar'), h = vbarInner(); if (el && el.innerHTML !== h) el.innerHTML = h; } // unchanged → keep the nodes, so a click on them still lands

  function dayLabel(k) {
    if(k==='delivered' && !state.delivered)
      return state.lang==='el'?'θεωρείται χορηγημένη':'assumed delivered';
    return tr.t('lg_' + k);
  }
  function calendarHtml(p, opt, interactive) {
    const s = state, first0 = Math.min(p.rx.start, p.missed.length ? p.missed[0] : p.rx.start);
    let last0 = p.plannedEnd;
    if (model && model.dec) for (const o of model.dec.feasible) if (o.end > last0) last0 = o.end;
    if (opt && opt.end > last0) last0 = opt.end;
    if (interactive) last0 += 7;
    let first = first0 - RT.weekday(first0);
    if (!interactive && opt) { const fe = (p.missed.length ? p.missed[0] : p.resume); const f2 = fe - RT.weekday(fe) - 7; if (f2 > first) first = f2; }
    const last = last0 + (6 - RT.weekday(last0));
    const delivered = new Set(interactive && planningOnly(p) ? [] : p.delivered.map((f) => f.day)), missed = new Set(p.missed), planned = new Set(p.planned.map((f) => f.day));
    const nDel = new Map(); for (const f of p.delivered) nDel.set(f.day, (nDel.get(f.day) || 0) + 1);
    const errMap = new Map(p.doseErrors.map((e) => [e.day, e])), xtra = new Set(p.extraDates);
    const bt = new Map(p.fixed.map((f) => [f.day, f.dose]));
    const nw = opt ? RT.groupByDay(opt.newFx) : new Map(), chemo = new Set(p.c.chemo_dates), unav = new Set((s.unavailable || []).map(RT.parseDate));
    let h = '<div class="cal" role="grid"><div class="wl"></div>' + tr.wd2.map((w) => `<div class="hd">${w}</div>`).join('');
    for (let mon = first; mon <= last; mon += 7) {
      const q = RT.ymd(mon);
      h += `<div class="wl">${q.d}/${q.m}</div>`;
      for (let d = mon; d < mon + 7; d++) {
        const cls = ['c']; let txt = String(RT.ymd(d).d), title = tr.date(d);
        if (RT.weekday(d) >= 5) cls.push('wk');
        if (bt.has(d)) { cls.push('bt'); txt = 'BT'; title += ' · ' + tr.t('lg_bt') + ' ' + bt.get(d) + ' Gy'; }
        else if (p.rx.closed.has(d)) { cls.push('closed'); const hn = p.rx.holidayNames.get(d); if (hn) title += ' · ' + tr.hol(hn); }
        if (unav.has(d)) cls.push('unavail');
        if (chemo.has(d)) cls.push('chemo');
        if (missed.has(d)) cls.push('missed');
        else if (delivered.has(d)) {
          cls.push('delivered');
          if (nDel.get(d) > 1) txt += '<small>×2</small>';
          if (xtra.has(d)) { cls.push('xtra'); title += ' · ' + tr.t('lg_extra'); }
        }
        if (errMap.has(d)) { const e = errMap.get(d); cls.push('errd'); title += ' · ' + tr.t('lg_err') + ': ' + tr.f2(e.actual) + ' Gy (' + tr.t('planned_c').toLowerCase() + ' ' + tr.f2(e.intended) + ')'; }
        else if (!opt && planned.has(d)) cls.push('planned');
        if (nw.has(d)) { const n = nw.get(d).length; cls.push(n > 1 ? 'bid' : 'new'); if (n > 1) txt += '<small>×2</small>'; }
        if (d === p.plannedEnd) cls.push('endmark');
        if (d < p.rx.start) cls.push('out');
        const words = cls.filter((k) => ({ delivered: 1, missed: 1, planned: 1, closed: 1, unavail: 1, chemo: 1 })[k] && !(k === 'planned' && cls.includes('missed'))).map((k) => dayLabel(k === 'closed' ? 'holiday' : k)).join(', ');
        const lab = title + (words ? ' · ' + words : '');
        const pressed = interactive && { missed: missed.has(d), unavail: unav.has(d), chemo: chemo.has(d),
          closed: s.closed.includes(RT.iso(d)), extra: xtra.has(d), err: s.errors.some(e => e.date === RT.iso(d) && !e.slot) };
        h += interactive ? `<button type="button" class="${cls.join(' ')}" data-day="${RT.iso(d)}" title="${esc(title)}" aria-label="${esc(lab)}" aria-pressed="${!!pressed[s.mark]}">${txt}</button>` : `<div class="${cls.join(' ')}" title="${esc(title)}">${txt}</div>`;
      }
    }
    return h + '</div>';
  }
  const legend = (keys) => '<div class="legend">' + keys.map((k) => {
    const st = { delivered: 'background:#33415f', missed: 'border:2px solid var(--bad)', planned: 'background:var(--accent-soft)', new: 'background:var(--accent)', bid: 'background:#0d3a99',
      holiday: 'background:repeating-linear-gradient(45deg,var(--panel),var(--panel) 3px,var(--line) 3px,var(--line) 5px)', bt: 'background:var(--bt)', unavail: 'border:2px dashed var(--warn)', chemo: 'background:var(--warn);border-radius:50%', end: 'box-shadow:0 0 0 2px var(--ink)', extra: 'background:#5a3fa0', err: 'box-shadow:inset 0 0 0 2px var(--warn)' }[k];
    return `<span><i style="${st}"></i>${esc(dayLabel(k))}</span>`; }).join('') + '</div>';

  // ------------------------------------------------------------------ inputs
  const fold = (k) => (state.ui && state.ui[k]) ? 'open' : '';
  const gl = (k) => { const h = helpEntry(k); return `<button type="button" class="help" data-gl="${k}" aria-label="${esc(tr.vm('help') + (h ? ': ' + h[0] : ''))}">?</button>`; };
  function bioSum() {
    const s = state, L = tr.t, t = s.tumour;
    const rate = t.rate ? (t.mode === 'dp' ? 'D_prolif ' : 'K ') + tr.loc(t.rate) + (t.tk != null && t.tk !== '' ? ' · T_k ' + t.tk : '') : L('sum_notime');
    const defaults = siteDefaults(s.site).tumour;
    const edited = ['ab', 'mode', 'rate', 'tk'].some(k => t[k] !== defaults[k]) || s.oars.some(o => o.edited);
    return (edited ? L('edited') + ' · ' : '') + (s.model === 'lql' ? 'LQ-L · ' : '') + L('tumour') + ' α/β ' + t.ab + ' · ' + rate + ' · ' + s.oars.length + ' ' + L('sum_oars');
  }
  function deptSum() {
    const c = state.c, L = tr.t, y = (b) => (b ? '✓' : '✗');
    let s = (proto ? (proto.name || L('proto_unnamed')) + (constraintsDiff(c, C0()).length || state.guidance !== proto.guidance ? ' *' : '') + ' · ' : '') + (state.guidance === 'rcr5_draft' ? L('guid_short5') : 'RCR 2019') + ' · ' + tr.wd2[5] + ' ' + y(c.allow_saturday) + ' · ' + tr.wd2[6] + ' ' + y(c.allow_sunday) + ' · BID ' + y(c.allow_bid && !invalid['c.bid_interval_h'] && c.bid_interval_h >= RT.MIN_BID_HOURS) + ' · ' + L('sum_dose') + ' ' + y(c.allow_dose_change);
    s += ' · ' + (c.max_tumour_deficit_pct != null && c.max_late_increase_pct != null ? L('sum_tol') + ' ' + c.max_tumour_deficit_pct + '%\u00a0/\u00a0' + c.max_late_increase_pct + '%' : L('sum_notol'));
    return s;
  }
  function protoStatus() {
    const L = tr.t, diff = proto ? constraintsDiff(state.c, C0()).concat(state.guidance !== proto.guidance ? ['guidance'] : []) : [];
    const status = !proto ? L('proto_none_hint') : (diff.length ? L('proto_differs') + ' (' + diff.length + ')' : L('proto_matches'));
    return esc(status) + (proto && diff.length ? ` <button type="button" class="linkbtn" data-act="proto-apply">${esc(L('proto_apply'))}</button>` : '');
  }
  function protoBox() {
    const L = tr.t;
    return `<div class="proto"><div class="proto-head"><b>${esc(L('proto_title'))}</b>${gl('proto')}<span class="pill ${proto ? 'c3' : 'plain'}">${esc(proto ? (proto.name || L('proto_unnamed')) : L('proto_none'))}</span></div>
      <p class="small" style="margin:4px 0 8px" id="proto-status">${protoStatus()}</p>
      <div class="fields"><label class="f"><span>${esc(L('proto_name'))}</span><input id="proto-name" type="text" value="${esc(proto ? proto.name : '')}" placeholder="${esc(L('proto_name_ph'))}"></label></div>
      <div class="rowbtn" style="margin-top:8px"><button type="button" class="btn sm pri" data-act="proto-save">${esc(L(proto ? 'proto_update' : 'proto_save'))}</button>${proto ? `<button type="button" class="btn sm" data-act="proto-export">${esc(L('proto_export'))}</button>` : ''}<label class="btn sm" style="position:relative;overflow:hidden">${esc(L('proto_import'))}<input type="file" id="proto-imp" accept=".json,application/json" style="position:absolute;inset:0;opacity:0;cursor:pointer"></label>${proto ? `<button type="button" class="btn sm" data-act="proto-rm">${esc(L('proto_rm'))}</button>` : ''}</div></div>`;
  }
  function prescriptionSummary() {
    const s = state, L = tr.t;
    const format = new Intl.NumberFormat(s.lang, { maximumFractionDigits: 3 });
    const n = s.multi ? s.phases.reduce((sum, phase) => sum + phase.n, 0) : s.n;
    const dose = s.multi ? L('levels_mode') : format.format(s.n * s.d) + ' Gy';
    return dose + ' · ' + format.format(n) + ' ' + L(n === 1 ? 'fraction_one' : 'fractions').toLocaleLowerCase(s.lang) + (s.brachy.on ? ' + BT' : '');
  }
  // Names are stable in case exports. A source is a reference for this endpoint's α/β only.
  const oarReferences = [
    { name: 'Late (α/β 3)', el: 'Όψιμη αντίδραση · γενικός ιστός', en: 'Generic late tissue reaction', ab: 3, ref: 'RCR19' },
    { name: 'Spinal cord', el: 'Νωτιαίος μυελός · όψιμη μυελοπάθεια', en: 'Spinal cord · late myelopathy', ab: 2, ref: 'RCR19', sites: ['hn_scc', 'tongue_scc_brachy', 'nsclc', 'sclc_chemort', 'oesophagus_scc', 'oesophagus_adeno', 'medulloblastoma', 'ependymoma_intracranial'] },
    { name: 'Bowel (late, α/β 4)', el: 'Έντερο · όψιμη βλάβη (BCR, παράδειγμα 5)', en: 'Bowel · late injury (BCR, example 5)', ab: 4, ref: 'BCR', sites: ['rectum'] },
    { name: 'Rectum (late, α/β 3)', el: 'Ορθό · γενική όψιμη αντίδραση', en: 'Rectum · generic late effect', ab: 3, ref: 'RCR19', sites: ['prostate'] },
    { name: 'Breast · palpable induration', el: 'Μαστός · ψηλαφητή σκλήρυνση', en: 'Breast · palpable induration', ab: 3.1, ci: '1.8–4.4', ref: 'YARNOLD05', sites: ['breast'] },
    { name: 'Rectum · late bleeding G1+', el: 'Ορθό · όψιμη αιμορραγία G1+', en: 'Rectum · late bleeding G1+', ab: 1.6, ci: '0.9–2.5', ref: 'CHHIPGI', sites: ['prostate'] },
    { name: 'Bladder · late haematuria G1+', el: 'Κύστη · όψιμη αιματουρία G1+', en: 'Bladder · late haematuria G1+', ab: 0.9, ci: '0.1–2.2', ref: 'CHHIPGU', sites: ['prostate'] },
    ...[
      ['Parotid', 'Παρωτίδα', ['hn_scc', 'tongue_scc_brachy']],
      ['Bladder', 'Ουροδόχος κύστη', ['anus_scc', 'anus_scc_brachy', 'rectum', 'vulva_vagina_scc', 'vulva_vagina_scc_brachy', 'cervix_scc']],
      ['Small bowel', 'Λεπτό έντερο', ['anus_scc', 'anus_scc_brachy', 'bladder', 'bladder_rcr2019', 'rectum', 'vulva_vagina_scc', 'vulva_vagina_scc_brachy', 'cervix_scc']],
      ['Rectum', 'Ορθό', ['bladder', 'bladder_rcr2019', 'cervix_scc']],
    ].map(([en, el, sites]) => ({ name: en + ' · generic late effect', en: en + ' · generic late effect', el: el + ' · γενική όψιμη αντίδραση', ab: 3, ref: 'RCR19', sites })),
    ...[['Bladder', 'Κύστη'], ['Rectum', 'Ορθό'], ['Sigmoid', 'Σιγμοειδές'], ['Bowel', 'Έντερο']].map(([en, el]) => ({
      name: en + ' · D2cm³', en: en + ' · D2cm³', el: el + ' · D2cm³', ab: 3, ref: 'EMBRACEII', repair: 1.5, sites: ['cervix_scc_brachy']
    })),
  ];
  const siteReferences = () => oarReferences.filter(r => !r.sites || r.sites.includes(state.site));
  function referenceLine(r) {
    if (!r) return esc(tr.t('case_value'));
    const source = I.REFS.find(x => x.id === r.ref);
    return esc(tr.t('reference_ab') + ' ' + tr.loc(r.ab) + ' Gy' + (r.ci ? ' (95% CI ' + tr.loc(r.ci) + ' Gy)' : '') + ' · ' + source.short) + refs([r.ref]) + (r.repair ? ' · T½ ' + tr.loc(r.repair) + ' h' : '');
  }
  function oarSummary(o, i) {
    const r = oarReferences.find(x => x.name === o.name);
    return esc([r ? r[state.lang] : tr.tissue(o.name), 'α/β ' + tr.loc(o.ab) + ' Gy', i === 0 ? tr.t('ref_tissue') : '', o.edited || (r && r.ab !== +o.ab) ? tr.t('edited') : ''].filter(Boolean).join(' · '));
  }
  function oarPicker() {
    const L = tr.t;
    return `<details class="sub" data-fold="oarPicker" ${fold('oarPicker')}><summary>${esc(L('oar_picker'))}</summary>
      <label class="f"><span>${esc(L('choose_endpoint'))}</span><select id="oar-choice"><option value="">—</option>${siteReferences().map(r => `<option value="${esc(r.name)}" ${state.oars.some(o => o.name === r.name) ? 'disabled' : ''}>${esc(r[state.lang])} · ${tr.loc(r.ab)} Gy</option>`).join('')}</select></label>
      <div id="oar-choice-inputs" hidden><p class="small" id="oar-choice-ref"></p><p class="hint">${esc(L('plan_ratio_note'))}</p>
      <div class="fields"><label class="f"><span>${esc(L('plan_ratio'))}</span><input type="text" inputmode="decimal" id="oar-plan-ratio"></label>
      ${state.brachy.on ? `<label class="f"><span>${esc(L('bt_ratio'))}</span><input type="number" step="any" min="0" max="5" id="oar-bt-ratio"></label>` : ''}</div>
      <p class="small">${esc(L('preset_note'))}</p><button class="btn sm" type="button" data-act="add-reference">${esc(L('add_oar'))}</button></div></details>`;
  }

  function givenResult() {
    const o = model && model.given;
    return o ? tr.t('given_result') + ' ' + o.d.toLocaleString(tr.lang, { maximumFractionDigits: 6 }) + ' Gy' : tr.t('given_no_solution');
  }
  function givenSum() {
    const g = state.given; if (!g || !g.on) return tr.t('sum_none');
    const o = model && model.given;
    return o ? o.nNew + ' × ' + o.d.toLocaleString(tr.lang, { maximumFractionDigits: 6 }) + ' Gy' : tr.t('given_no_solution');
  }
  // One cause applies to the whole case. Keep the five original export values.
  const secondaryCauses = ['holiday', 'patient', 'other'];
  function gapControls(s) {
    const L = tr.t;
    const tools = ['unavail','closed','extra','err','chemo'].filter(k => k !== 'extra' || !s.delivered);
    const option = k => `<option value="${k}" ${k === s.mark ? 'selected' : ''}>${esc(L('m_' + k))}</option>`;
    const quick = k => `<button type="button" class="cause-key" data-act="gap-cause" data-cause="${k}"
      title="${esc(L('cause_'+k))}" aria-pressed="${s.cause === k}">${esc(L('short_'+k))}</button>`;
    return `<div class="gap-head">
        <h2><span class="step">3</span>${esc(L('s_gap'))}</h2>
        <select id="calendar-action" aria-label="${esc(L('calendar_action'))}">
          ${option('missed')}<optgroup label="${esc(L('other_events'))}">${tools.map(option).join('')}</optgroup>
        </select>
      </div>
      <p class="hint gap-hint"><span id="gap-instruction"></span>${hbtn('mark')}
        <button type="button" data-act="gap-default" class="linkbtn">${esc(L('back_missed'))}</button>
      </p>
      <div class="gap-rules" role="group" aria-label="${esc(L('s_dept'))}">
        ${['holidays','c.allow_saturday','c.allow_sunday','c.allow_bid'].map((key,i)=>
          '<button type="button" data-act="gap-rule" data-rule="'+key+'" title="'+esc(L(['gr_holidays','c_sat','c_sun','c_bid'][i]))+'"></button>').join('')}
      </div>
      <div id="gapcal"></div>
      <section id="gap-cause" aria-labelledby="gap-cause-title">
        <div class="cause-top"><strong id="gap-cause-title">${esc(L('cause'))}</strong>${hbtn('cause')}
          <span id="cause-current"></span>
          <button type="button" data-act="clear-cause" class="linkbtn">${esc(L('clear_cause'))}</button>
        </div>
        <div class="cause-keys">
          ${quick('machine')}${quick('toxicity')}
          <select id="i-cause" aria-label="${esc(L('other_cause'))}">
            <option value="" disabled>${esc(L('other_cause'))}</option>
            ${secondaryCauses.map(k => `<option value="${k}">${esc(L('short_'+k))}</option>`).join('')}
          </select>
        </div>
        <p id="cause-note" class="small" role="status"></p>
      </section>
      <details class="sub" id="resume-options" data-fold="resumeOptions" ${fold('resumeOptions')}>
        <summary><span>${esc(L('resume_from'))}</span> <span id="resume-summary"></span></summary>
        ${fld(L('resume'), 'resume', s.resume, 'type="date"')}
        <p class="small">${esc(L('resume_auto'))}</p>
        ${chk(L('scen'), 'scen', s.scen)}
      </details>`;
  }

  // The planner may start on any day after the gap. Show the first one on which this department treats.
  function firstOpenDay(p) {
    const open = (d) => { const w = RT.weekday(d); return !p.unavailable.has(d) && (p.rx.weekdays.includes(w) || (w === 5 && p.c.allow_saturday) || (w === 6 && p.c.allow_sunday)); };
    for (let d = p.resume; d < p.resume + 60; d++) if (open(d)) return d;
    return p.resume;
  }
  // A native date field follows the browser's language. The words below it cannot be misread.
  function dateWords(root) {
    root.querySelectorAll('input[type="date"]').forEach((input) => {
      let note = input.parentNode.querySelector('.date-words');
      if (!note) { note = document.createElement('small'); note.className = 'date-words'; input.after(note); }
      note.textContent = tr.longDate(input.value);
    });
  }
  document.addEventListener('input', (e) => { if (e.target.type === 'date' && e.target.closest('#inputs')) dateWords(e.target.parentNode); });

  function showGapSettings() {
    const s = state, L = tr.t, p = model && !model.error && model.p;
    const missed = s.mark === 'missed';
    const labels = [choiceText('Αργίες GR','GR holidays'),tr.wd2[5],tr.wd2[6],'BID'];
    document.querySelectorAll('.gap-rules button').forEach((btn,i)=>{
      const on=!!getPath(btn.dataset.rule);
      btn.setAttribute('aria-pressed',String(on));
      btn.textContent=labels[i]+' '+(on?'✓':'–')+(i===3&&on?' '+(invalid['c.bid_interval_h']?'?':s.c.bid_interval_h)+' h':'');
    });
    $('#sec-3').classList.toggle('event-entry', !missed);
    $('#gap-instruction').textContent = L(missed ? 'gap_hint' : s.mark === 'unavail' ? 'unavailable_hint' : 'event_hint');
    $('[data-act="gap-default"]').hidden = missed;
    $('#gap-cause').hidden = !(s.missed.length || s.cause);
    $('#cause-current').textContent = s.cause ? '' : L('cause_');
    $('[data-act="clear-cause"]').hidden = !s.cause;
    for (const btn of document.querySelectorAll('#gap-cause [data-cause]')) {
      btn.setAttribute('aria-pressed',String(btn.dataset.cause === s.cause));
    }
    const other = $('#i-cause');
    other.value = secondaryCauses.includes(s.cause) ? s.cause : '';
    other.classList.toggle('selected', !!other.value);
    const notes = [];
    if (!s.missed.length && s.cause) notes.push(L('cause_retained'));
    if (s.cause === 'toxicity') notes.push(L('tox_note'));
    if (s.cause === 'machine') notes.push(L('machine_note'));
    if (other.value) notes.push(L('cause_'+s.cause));
    $('#cause-note').textContent = notes.join(' ');
    const automatic = p && (p.missed.length || p.extraDates.length || p.doseErrors.length);
    const date = s.resume ? (p ? tr.date(p.resume) : s.resume) :
      automatic ? tr.date(firstOpenDay(p)) + ' · ' + L('auto_resume') : L('auto_resume');
    $('#resume-summary').textContent = date + (s.scen ? ' · ' + L('resume_compare') : '');
  }

  function removeMissed(iso) {
    const i = state.missed.indexOf(iso);
    if (i < 0) return;
    state.missed.splice(i,1);
    focusDay = iso;
    refresh(false);
  }

  function chooseCause(cause) {
    state.cause = cause;
    clearTimeout(timer);
    refresh(false);
  }

  function renderInputs() {
    const s = state, L = tr.t, site = RT.SITES[s.site] || {}, el = $('#inputs');
    const groups = { 1: [], 2: [], 3: [], x: [] };
    for (const id of Object.keys(RT.SITES)) (groups[RT.SITES[id].category] || groups.x).push(id);
    const og = (label, ids) => `<optgroup label="${esc(label)}">${ids.map((id) => `<option value="${id}" ${id === s.site ? 'selected' : ''}>${esc(tr.siteName(id, RT.SITES[id]))}</option>`).join('')}</optgroup>`;
    const p = model && model.p, rules = p ? p.rules : null;
    const catPill = rules ? (rules.category ? `<span class="pill c${rules.category}">${esc(L('cat'))} ${rules.category}</span>` : `<span class="pill plain">${esc(L('cat'))}: ${esc(L('cat_none'))}</span>`) : '';
    const allow = rules && rules.max != null ? `<span class="pill plain">${esc(L('allowance'))}: ${esc(L('ideal'))} ≤ ${rules.ideal} · ${esc(L('max'))} ≤ ${rules.max} ${esc(L('days'))}</span>` : '';
    const ott = rules && rules.maxOTT ? `<span class="pill plain">${esc(L('ott_cap'))} ≤ ${rules.maxOTT} ${esc(L('days'))}</span>` : '';
    const noacc = (rules && rules.noAccel ? `<span class="pill c2">${esc(L('no_accel'))}</span>` : '') + (rules && rules.guidance === 'rcr5_draft' ? `<span class="pill c2">${esc(L('guid_short5'))}</span>` : '') + (rules && rules.noDoseComp ? `<span class="pill c2">${esc(L('no_dose_comp'))}</span>` : '') + (rules && rules.targetOTT ? `<span class="pill plain">${esc(L('ott_target'))} ≤ ${rules.targetOTT} ${esc(L('days'))}</span>` : '');
    const srcMap = { RCR19: 'RCR19', RCR5d: 'RCR5d', START: 'START', VB20: 'VB20' };
    const srcRefs = refs((site.sources || []).map((x) => srcMap[x]).filter(Boolean));
    const notes = tr.siteNotes(s.site, site);

    let rxHtml;
    if (!s.multi) {
      rxHtml = `<div class="fields">${fld(L('fractions'), 'n', s.n, 'type="number" min="1" step="1" inputmode="numeric"')}${fld(L('dpf'), 'd', s.d)}
        <div class="f"><span>${esc(L('total'))}</span><div class="inp num" id="rx-total">${tr.f2((s.n || 0) * (s.d || 0))} Gy</div></div></div>`;
    } else {
      const names = [];
      s.phases.forEach((ph) => ph.levels.forEach((lv) => { if (lv.name && !names.includes(lv.name)) names.push(lv.name); }));
      rxHtml = s.phases.map((ph, i) => `<div class="phase"><div class="fields">${fld(L('phase') + ' ' + (i + 1) + ' · ' + L('phase_name'), `phases.${i}.name`, ph.name, 'type="text"')}${fld(L('fractions'), `phases.${i}.n`, ph.n, 'type="number" min="1" step="1" inputmode="numeric"')}</div>
        ${ph.levels.map((lv, j) => `<div class="lvl">${fld(L('level'), `phases.${i}.levels.${j}.name`, lv.name, 'type="text"')}${fld(L('dpf'), `phases.${i}.levels.${j}.d`, lv.d)}<button type="button" class="btn x" data-act="rm-level" data-i="${i}" data-j="${j}" aria-label="${esc(L('remove'))}" ${ph.levels.length < 2 ? 'disabled' : ''}>✕</button></div>`).join('')}
        <div class="rowbtn" style="margin-top:0"><button type="button" class="btn sm" data-act="add-level" data-i="${i}">+ ${esc(L('add_level'))}</button>${s.phases.length > 1 ? `<button type="button" class="btn sm" data-act="rm-phase" data-i="${i}">${esc(L('remove'))}</button>` : ''}</div></div>`).join('') +
        `<div class="rowbtn" style="margin-top:0"><button type="button" class="btn sm" data-act="add-phase">+ ${esc(L('add_phase'))}</button></div>
        ${sel(L('primary'), 'primary', `<option value="">auto</option>${names.map((n) => `<option ${n === s.primary ? 'selected' : ''}>${esc(n)}</option>`).join('')}`, '', 'margin-top:10px')}`;
    }
    const c = s.c;
    el.innerHTML = `
    <nav class="steps" aria-label="${esc(L('nav_label'))}">${L('nav').map((x, i) => `<button type="button" data-act="nav" data-i="${i + 1}"><b>${i + 1}</b>${esc(x)}</button>`).join('')}</nav>
<div class="setup">    <div class="card" tabindex="-1" id="sec-1"><h2><span class="step">1</span>${esc(L('case_step'))}</h2>
      ${sel(L('s_site'), 'site', og('RCR ' + L('cat') + ' 1', groups[1]) + og('RCR ' + L('cat') + ' 2', groups[2]) + og('RCR ' + L('cat') + ' 3', groups[3]) + og('—', groups.x), 'data-struct="1"')}
      <div class="meta" id="site-meta">${catPill}${allow}${ott}${noacc}</div>
      <details class="sub" data-fold="siteRules" ${fold('siteRules')}><summary>${esc(L('site_rules'))}${s.category !== 'auto' ? ' · ' + esc(L('edited')) : ''}</summary>
      ${srcRefs}
      ${notes.length ? `<ul class="notes">${notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
      ${sel(L('cat'), 'category', [['auto', L('cat_auto')], ['1', L('cat1')], ['2', L('cat2')], ['3', L('cat3')], ['none', L('cat_none')]].map(([v, t2]) => `<option value="${v}" ${s.category === v ? 'selected' : ''}>${esc(t2)}</option>`).join(''), 'data-struct="1"', 'margin-top:10px')}
      </details>
    </div>
    <details class="card fold" tabindex="-1" id="sec-2" data-fold="rx" ${s.ui && s.ui.rx === false ? '' : 'open'}><summary><h2><span class="step">2</span>${esc(L('s_rx'))}</h2><span class="fold-sum" id="rx-summary">${esc(prescriptionSummary())}</span></summary>
      <div class="fields" style="margin-bottom:10px">${fld(L('start'), 'start', s.start, 'type="date"')}</div>
      <div style="margin-top:8px">${rxHtml}</div>
      <details class="sub" data-fold="rxCalendar" ${fold('rxCalendar')}><summary>${esc(L('treat_days'))} · ${esc(s.weekdays.slice().sort().map(i => tr.wd2[i]).join(' '))}</summary>
      <div class="f" style="margin-top:10px"><span class="fl"><span id="lbl-wd">${esc(L('treat_days'))}</span>${hbtn('weekdays')}</span><div class="wdays" role="group" aria-labelledby="lbl-wd">${tr.wd2.map((w, i) => `<button type="button" data-act="wd" data-i="${i}" aria-pressed="${s.weekdays.includes(i)}">${w}</button>`).join('')}</div></div>
      <div style="margin-top:8px">${chk(L('gr_holidays'), 'holidays', s.holidays)}</div>
      </details>
      <details class="sub" data-fold="rxModes" ${fold('rxModes') || (s.multi || s.brachy.on ? 'open' : '')}><summary>${esc(L('rx_modes'))}</summary>
      ${chk(L('levels_mode'), 'multi', s.multi)}
      <div style="margin-top:4px">${chk(L('brachy'), 'brachy.on', s.brachy.on)}</div>
      ${s.brachy.on ? `<p class="hint" style="margin-top:6px">${esc(L('brachy_hint'))}</p>${s.brachy.fx.map((f, i) => `<div class="lvl">${fld(L('bt_date'), `brachy.fx.${i}.date`, f.date, 'type="date"')}${fld(L('bt_dose'), `brachy.fx.${i}.dose`, f.dose)}<button type="button" class="btn x" data-act="rm-bt" data-i="${i}" aria-label="${esc(L('remove'))}">✕</button></div>`).join('')}<div class="rowbtn" style="margin-top:6px"><button type="button" class="btn sm" data-act="add-bt">+ ${esc(L('add_bt'))}</button></div>` : ''}
      </details>
    </details>
    <details class="card fold" id="sec-5" data-fold="dept" ${fold('dept')}><summary><h2>${esc(L('s_dept'))}</h2><span class="fold-sum" id="dept-sum">${esc(deptSum())}</span></summary>${protoBox()}
      <div class="f"><span class="fl"><label for="i-guidance">${esc(L('guid_label'))}</label>${gl('guidance')}</span><select data-bind="guidance" id="i-guidance" data-struct="1">${['rcr2019', 'rcr5_draft'].map((g) => `<option value="${g}" ${s.guidance === g ? 'selected' : ''}>${esc(L('guid_' + g))}</option>`).join('')}</select></div>
      ${s.guidance === 'rcr5_draft' ? `<p class="small warnnote" style="margin:6px 0 10px">${esc(L('guid_draft_note'))} ${refs(['RCR5d'])}</p>` : `<p class="small" style="margin:6px 0 10px">${esc(L('guid_19_note'))} ${refs(['RCR19'])}</p>`}<p class="hint">${esc(L('dept_hint'))}</p>
      <div class="sw">${chk(L('c_sat'), 'c.allow_saturday', c.allow_saturday)}${chk(L('c_sun'), 'c.allow_sunday', c.allow_sunday)}</div>
      <div class="bid-capability">${chk(L('c_bid'), 'c.allow_bid', c.allow_bid, refs(['RCR19']))}
        ${c.allow_bid ? `<div class="bid-settings"><p class="small">${esc(L('bid_timing_note'))}</p><div class="fields">${fld(L('c_bid_h'), 'c.bid_interval_h', c.bid_interval_h)}${fld(L('c_bid_max'), 'c.bid_max_dose', c.bid_max_dose)}</div>${chk(L('c_consec'), 'c.allow_consecutive_bid', c.allow_consecutive_bid)}</div>` : ''}
      </div>
      <div class="sw">${chk(L('c_dose'), 'c.allow_dose_change', c.allow_dose_change)}${chk(L('c_extra'), 'c.allow_extra_fractions', c.allow_extra_fractions)}${chk(L('c_chemo_daily'), 'c.chemo_daily', c.chemo_daily, refs(['RCR5d']))}</div>
      <div class="fields">${fld(L('c_maxd'), 'c.max_dose_per_fraction', c.max_dose_per_fraction, `type="number" step="any" inputmode="decimal" placeholder="${esc(L('none_opt'))}"`)}${fld(L('c_week'), 'c.max_fractions_per_week', c.max_fractions_per_week, `type="number" step="1" inputmode="numeric" placeholder="${esc(L('none_opt'))}"`)}${fld(L('c_round'), 'c.dose_rounding', c.dose_rounding)}${fld(L('c_weekly'), 'c.max_weekly_increase_pct', c.max_weekly_increase_pct, `type="number" step="any" inputmode="decimal" placeholder="${esc(L('none_opt'))}"`)}</div>
      <div class="fields" style="margin-top:12px">${fld(L('c_tolT'), 'c.max_tumour_deficit_pct', c.max_tumour_deficit_pct, `type="number" step="any" inputmode="decimal" placeholder="${esc(L('not_set'))}"`)}${fld(L('c_tolL'), 'c.max_late_increase_pct', c.max_late_increase_pct, `type="number" step="any" inputmode="decimal" placeholder="${esc(L('not_set'))}"`)}</div>
      <p class="small" style="margin:6px 0 0">${esc(L('tol_hint'))}</p>
    </details>
    <details class="card fold" id="sec-4" data-fold="bio" ${fold('bio')}><summary><h2>${esc(L('s_bio'))}</h2><span class="fold-sum" id="bio-sum">${esc(bioSum())}</span></summary>
      <h3 class="mini">${esc(L('tumour_timing'))}</h3>
      <div class="fields">${fld(L('tumour') + ' ' + L('ab'), 'tumour.ab', s.tumour.ab)}
        ${sel(L('rate'), 'tumour.mode', `<option value="k" ${s.tumour.mode === 'k' ? 'selected' : ''}>${esc(L('rate_k'))}</option><option value="dp" ${s.tumour.mode === 'dp' ? 'selected' : ''}>${esc(L('rate_dp'))}</option>`)}
        ${fld(L('rate'), 'tumour.rate', s.tumour.rate)}${fld(L('tk'), 'tumour.tk', s.tumour.tk)}</div>
      <p class="small gl-row"><span>${esc(L('gl_what'))}</span><span>${gl('ab')} α/β</span><span>${gl('k')} K / D<sub>prolif</sub></span><span>${gl('tk')} T<sub>k</sub></span><span>${gl('repair')} T½</span><span>${gl('eqd2')} EQD2</span></p>
      <div class="fields" style="margin-top:10px"><div class="f"><span class="fl"><label for="i-model">${esc(L('model_label'))}</label>${gl('lql')}</span><select data-bind="model" id="i-model" data-struct="1"><option value="lq" ${s.model !== 'lql' ? 'selected' : ''}>${esc(L('model_lq'))}</option><option value="lql" ${s.model === 'lql' ? 'selected' : ''}>${esc(L('model_lql'))}</option></select></div>${s.model === 'lql' ? fld(L('model_f'), 'lqlF', s.lqlF) : ''}</div>
      ${s.model === 'lql' ? `<p class="small" style="margin:6px 0 0">${esc(L('model_note'))} ${refs(['ASTRAHAN'])}</p>` : ''}
      <p class="small" style="margin:6px 0 12px" id="bio-note"></p><div id="planned-thresholds"></div>
      ${ptfHtml(site)}
      <h3 style="font:600 0.95rem var(--f-body);margin-bottom:4px">${esc(L('oars'))}</h3><p class="hint">${esc(L('oar_hint'))}</p>
      ${s.oars.map((o, i) => `<details class="sub oar-entry" data-fold="oar-${i}" ${fold('oar-' + i)}><summary id="oar-title-${i}">${oarSummary(o, i)}</summary><p class="small" id="oar-ref-${i}">${referenceLine(oarReferences.find(r => r.name === o.name))}</p><div class="lvl" style="grid-template-columns:minmax(0,1fr) auto">${fld(L('name'), `oars.${i}.name`, o.name, 'type="text"')}<button type="button" class="btn x" data-act="rm-oar" data-i="${i}" aria-label="${esc(L('remove'))}" ${s.oars.length < 2 ? 'disabled' : ''}>✕</button></div>
        <div class="fields" style="grid-template-columns:repeat(auto-fit,minmax(96px,1fr))">${fld(L('ab'), `oars.${i}.ab`, o.ab)}${fld(L('ratio'), `oars.${i}.ratio`, o.ratio, 'type="text" inputmode="decimal"')}${s.brachy.on ? fld(L('bt_ratio'), `oars.${i}.bt`, o.bt) : ''}${fld(L('repair'), `oars.${i}.repair`, o.repair, `type="number" step="any" inputmode="decimal" placeholder="—"`)}${fld(L('limit'), `oars.${i}.limit`, o.limit)}</div></details>`).join('')}
      ${oarPicker()}
      <p class="small" style="margin:0 0 4px">${esc(L('ratio_hint'))} ${refs(['BENTZEN99', 'THAMES'])}</p>
      <div class="rowbtn"><button type="button" class="btn sm" data-act="add-oar">+ ${esc(L('add_oar'))}</button><button type="button" class="btn sm" data-act="site-defaults">${esc(L(protoSite(s.site) ? 'site_defaults_dept' : 'site_defaults'))}</button><button type="button" class="btn sm" data-act="proto-site">${esc(L('proto_site_save'))}</button>${protoSite(s.site) ? `<button type="button" class="btn sm" data-act="proto-site-rm">${esc(L('proto_site_rm'))}</button>` : ''}</div>
      ${protoSite(s.site) ? `<p class="small" style="margin:6px 0 0">${esc(L('proto_site_note'))}</p>` : ''}
    </details>
    <details class="card fold" id="sec-6" data-fold="given" ${fold('given')}><summary><h2>${esc(L('given'))}</h2><span class="fold-sum">${esc(givenSum())}</span></summary><p class="hint">${esc(L('given_hint'))}</p>
      <label class="f"><span>${esc(L('given_mode'))}</span><select id="given-mode">
        <option value="off" ${!s.given.on ? 'selected' : ''}>${esc(L('sum_none'))}</option>
        <option value="manual" ${s.given.on && !s.given.autoDose ? 'selected' : ''}>${esc(L('given_enable'))}</option>
        <option value="auto" ${s.given.on && s.given.autoDose ? 'selected' : ''}>${esc(L('given_auto'))}</option>
      </select></label>
      ${s.given.on && s.given.autoDose ? `<p class="hint" aria-live="polite" id="given-result">${esc(givenResult())}</p>` : ''}
      ${s.given.on ? (s.given.dates ? `<div class="fields" style="margin-top:8px">${s.given.autoDose ? '' : fld(L('given_d'), 'given.d', s.given.d)}</div><div id="gbuild">${builderHtml()}</div>`
        : `<div class="fields" style="margin-top:8px">${fld(L('given_n'), 'given.n', s.given.n, 'type="number" min="1" step="1" inputmode="numeric"')}${s.given.autoDose ? '' : fld(L('given_d'), 'given.d', s.given.d)}${fld(L('given_bid'), 'given.bid', s.given.bid, 'type="number" min="0" step="1" inputmode="numeric"')}</div><div class="sw" style="margin-top:8px">${chk(L('given_sat'), 'given.sat', s.given.sat)}${chk(L('given_sun'), 'given.sun', s.given.sun)}</div><div class="rowbtn"><button type="button" class="btn sm pri" data-act="given-cal">${esc(L('gb_open'))}</button>${hbtn('gbuild')}</div>`) : ''}
    </details></div>
    <div class="card" tabindex="-1" id="sec-3">
      ${gapControls(s)}
      <details class="sub" data-fold="hist" ${fold('hist') || ((s.errors.length || s.extra.length || s.pc.on) ? 'open' : '')}><summary>${esc(L('hist_title'))}${gl('hist')}</summary>
        <p class="hint" style="margin-top:6px">${esc(L(s.delivered ? 'history_note' : 'hist_hint'))}</p>
        <h3 class="mini">${esc(L('err_title'))}</h3>
        ${s.errors.map((e, i) => `<div class="lvl">${fld(L('err_date') + (e.slot === 1 ? ' · BID 2' : ''), `errors.${i}.date`, e.date, 'type="date"')}${fld(L('err_dose'), `errors.${i}.dose`, e.dose)}<button type="button" class="btn x" data-act="rm-err" data-i="${i}" aria-label="${esc(L('remove'))}">✕</button></div>`).join('') || `<p class="small" style="margin:0 0 6px">${esc(L('err_none'))}</p>`}
        <div class="rowbtn" style="margin-top:4px"><button type="button" class="btn sm" data-act="add-err">+ ${esc(L('err_add'))}</button></div>
        <h3 class="mini" ${s.delivered ? 'hidden' : ''}>${esc(L('pc_title'))}</h3>
        ${s.delivered ? '' : chk(L('pc_on'), 'pc.on', s.pc.on)}
        ${s.pc.on ? `<div class="fields" style="margin-top:8px">${fld(L('pc_from'), 'pc.from', s.pc.from, 'type="date"')}${fld(L('pc_n'), 'pc.n', s.pc.n, 'type="number" min="1" step="1" inputmode="numeric"')}${fld(L('pc_d'), 'pc.d', s.pc.d)}</div><p class="small" style="margin:6px 0 0">${esc(L('pc_hint'))}</p>` : ''}
      </details>
      <div class="rowbtn"><a class="btn pri" href="#review">${esc(L('view_results'))}</a></div>
    </div>
`;
    renderGapCal(); renderBioNote(); dateWords(el); validateAll();
  }
  // Own schedule picked day by day: a tap cycles none -> one fraction -> two fractions (BID) -> none.
  function builderHtml() {
    const g = state.given, L = tr.t; if (!model || !model.p) return '';
    const p = model.p, one = new Set(g.dates || []), two = new Set(g.bidDates || []);
    let last0 = Math.max(p.resume, p.plannedEnd); for (const d of one) last0 = Math.max(last0, RT.parseDate(d));
    if (model.dec) for (const o of model.dec.feasible) if (o.family !== 'custom' && o.end > last0) last0 = o.end;
    last0 += 7;
    const first = p.resume - RT.weekday(p.resume), last = last0 + (6 - RT.weekday(last0));
    const delivered = new Set(p.delivered.map((f) => f.day)), bt = new Set(p.fixed.map((f) => f.day)), chemo = new Set(p.c.chemo_dates);
    let h = '<div class="cal bcal" role="grid"><div class="wl"></div>' + tr.wd2.map((w) => `<div class="hd">${w}</div>`).join('');
    for (let mon = first; mon <= last; mon += 7) {
      const q = RT.ymd(mon); h += `<div class="wl">${q.d}/${q.m}</div>`;
      for (let d = mon; d < mon + 7; d++) {
        const iso = RT.iso(d), cls = ['c'], dn = RT.ymd(d).d; let txt = String(dn), lab = tr.date(d);
        if (RT.weekday(d) >= 5) cls.push('wk');
        if (p.rx.closed.has(d)) { cls.push('closed'); const hn = p.rx.holidayNames.get(d); if (hn) lab += ' · ' + tr.hol(hn); }
        if (chemo.has(d)) cls.push('chemo');
        if (d === p.plannedEnd) cls.push('endmark');
        if (bt.has(d)) { h += `<div class="c bt" title="${esc(lab)}">BT</div>`; continue; }
        if (d < p.resume) { h += `<div class="c out ${delivered.has(d) ? 'delivered' : ''}" title="${esc(lab)}">${txt}</div>`; continue; }
        const k = two.has(iso) ? 2 : one.has(iso) ? 1 : 0;
        if (k === 2) { cls.push('bid'); txt = dn + '<small>×2</small>'; } else if (k === 1) cls.push('new');
        lab += ' · ' + L('gb_k' + k);
        h += `<button type="button" class="${cls.join(' ')}" data-act="bday" data-d="${iso}" title="${esc(lab)}" aria-label="${esc(lab)}">${txt}</button>`;
      }
    }
    h += '</div>';
    const n = one.size + two.size, o = model.given;
    let sum = `<b>${n}</b> ${esc(L('fx'))} · ${esc(L('gb_left'))} <b>${p.remaining}</b>`;
    if (o) sum += ` · ${esc(L('col_end'))} <b>${esc(tr.dshort(o.end))}</b> (${tr.sgi(o.ext)} ${esc(L('days'))})` + (o.nBid ? ` · BID ×${o.nBid}` : '') + `<br>Δ ${esc(L('col_t'))} <b class="${o.tumour.delta < -0.05 ? 'neg' : 'pos'}">${tr.sg(o.tumour.delta)} Gy</b>` + (o.oars[0] ? ` · Δ ${esc(o.oars[0].name)} <b class="${o.oars[0].delta > 0.05 ? 'neg' : 'pos'}">${tr.sg(o.oars[0].deltaPct)} %</b>` : '');
    const warn = o && o.rejected.length ? '<ul class="err">' +
      o.rejected.map(r => '<li>' + esc(tr.reason(r)) + '</li>').join('') + '</ul>' : '';
    return `<p class="hint" style="margin:10px 0 0">${esc(L('gb_hint'))}${hbtn('gbuild')}</p>${h}
      <div class="legend"><span><i class="lg-new"></i>${esc(L('gb_k1'))}</span><span><i class="lg-bid"></i>${esc(L('gb_k2'))}</span><span><i class="lg-end"></i>${esc(L('lg_end'))}</span></div>
      <p class="small gb-sum" aria-live="polite">${n ? sum : esc(L('gb_empty'))}</p>${warn}
      <div class="rowbtn"><button type="button" class="btn sm" data-act="given-copy">${esc(L('gb_copy'))}</button><button type="button" class="btn sm" data-act="given-clear">${esc(L('gb_clear'))}</button><button type="button" class="btn sm" data-act="given-quick">${esc(L('gb_quick'))}</button><button type="button" class="btn sm" data-act="given-reset">${esc(L('remove'))}</button></div>`;
  }
  function builderRefresh(focusIso) {
    refresh(false);
    if (focusIso) { const x = document.querySelector('#gbuild [data-d="' + focusIso + '"]'); if (x) x.focus({ preventScroll: true }); }
  }
  function slotsToGiven(newFx) {
    const g = state.given, seen = new Set(); g.dates = []; g.bidDates = [];
    for (const f of newFx) { const iso = RT.iso(f.day); if (seen.has(iso)) { if (!g.bidDates.includes(iso)) g.bidDates.push(iso); } else { seen.add(iso); g.dates.push(iso); } }
  }
  function planningOnly(p) {
    return !state.delivered && !p.missed.length && !p.extraDates.length &&
      !p.hasDoseError && !p.planChange && !state.resume && !p.fixed.length;
  }
  function renderGapCal() {
    const box = $('#gapcal'); if (!box) return;
    showGapSettings();
    const scroll = box.querySelector('.cal')?.scrollTop || 0;
    if (!model || !model.p) { box.innerHTML = ''; return; }
    const p = model.p, L = tr.t;
    const keys = ['delivered', 'missed', 'planned', 'holiday', 'unavail', 'chemo', 'end'].concat(p.fixed.length ? ['bt'] : [], p.extraDates.length ? ['extra'] : [], p.doseErrors.length ? ['err'] : []);
    const count = p.interruptions.reduce((total, interruption) => total + interruption[2], 0);
    const planned = new Set(p.planned.map(f => f.day));
    const dates = p.missed.map(d => {
      const label = tr.date(d);
      const note = planned.has(d) ? '' : ' · '+L('outside_plan');
      return `<button type="button" class="missed-chip" data-act="unmark" data-iso="${RT.iso(d)}"
        aria-label="${esc(L('unmark')+' '+label+note)}" title="${esc(label+note)}">${esc(tr.dshort(d)+note)} <span aria-hidden="true">×</span></button>`;
    });
    const summary = dates.length ? `<div class="intr" role="group" aria-label="${esc(L('m_missed'))}">
      <strong>${count} ${esc(L(count === 1 ? 'miss_one' : 'miss_many'))}</strong>${dates.join('')}</div>` : '';
    const history = state.delivered ? '<details class="sub" id="delivery-history"><summary>' + esc(L('delivery_history')) +
      ' · ' + p.delivered.length + '</summary><p class="small">' + esc(L('history_note')) + '</p><ol>' +
      p.delivered.map(f => '<li>' + esc(tr.date(f.day)) + ' · #' + (f.slot + 1) + ' · ' + esc(f.dose) + ' Gy · ' +
        esc(L('history_phase')) + ' ' + (f.phase + 1) + '</li>').join('') + '</ol></details>' : '';
    const shown=keys.filter(k=>k==='planned'||k==='end'||k==='missed'||
      (k==='delivered'?!planningOnly(p):k==='unavail'?state.unavailable.length:
       k==='chemo'?p.c.chemo_dates.length:k==='holiday'?p.rx.closed.size:true));
    box.innerHTML = calendarHtml(p, null, true) + summary + legend(shown) + history;
    box.querySelector('.cal').scrollTop = scroll;
  }
  function thresholdDetails(p, course, label) {
    const L = tr.t;
    const tissues = p.tumours.concat(p.oars);
    return p.tumour.lql ? '<details class="sub" data-fold="' + label + '" ' + fold(label) + '><summary>'  + esc(L(label)) + '</summary><ul>' + tissues.map(t => {
      const dt = RT.lqlDt(t);
      const largest = Math.max(0, ...course.map(f => f.dose * RT.tRatio(t, f.phase)));
      return '<li>' + esc(tr.tissue(t.name)) + ' · d<sub>T</sub> ' + tr.f2(dt) + ' Gy · ' + esc(L('maximum_fraction')) + ' ' + tr.f2(largest) + ' Gy · ' + esc(L(largest > dt ? 'linear_used' : 'lq_only')) + '</li>';
    }).join('') + '</ul></details>' : '';
  }
  function renderBioNote() {
    const n = $('#bio-note'); if (!n || !model || !model.p) return;
    $('#planned-thresholds').innerHTML = thresholdDetails(model.p, model.p.plannedCourse, 'planned_thresholds');
    const t = model.p.tumour;
    const gen = model.p.site && model.p.site.category === 1 && model.p.siteId !== 'hn_scc' && RT.hasTime(t) && Math.abs(RT.kFromDprolif(t.dprolif, t.ab, RT.lqlDt(t)) - 0.9) < 1e-6 && t.tk === 28 ? '<br>' + esc(tr.t('generic_note')) : '';
    const L = tr.t, site = model.p.siteId;
    const evidence = { breast: ['breast_estimate', 'START'], prostate: ['prostate_estimate', 'VB20'], cervix_scc: ['cervix_estimate', 'HUANG12'], cervix_scc_brachy: ['cervix_estimate', 'HUANG12'] }[site];
    n.innerHTML = (RT.hasTime(t) ? `K = ${tr.f2(RT.kFromDprolif(t.dprolif, t.ab, RT.lqlDt(t)))} Gy<sub>${t.ab}</sub>/${state.lang === 'el' ? 'ημέρα' : 'day'} ≡ D<sub>prolif</sub> = ${tr.f2(t.dprolif)} Gy EQD2/${state.lang === 'el' ? 'ημέρα' : 'day'}, T<sub>k</sub> = ${t.tk} ${refs(['RCR19', 'DALE', 'BCR'])}` : (state.lang === 'el' ? 'Χωρίς παράγοντα χρόνου: η παράταση δεν μειώνει τη δόση του όγκου στο μοντέλο.' : 'No time factor: prolongation does not reduce the tumour dose in the model.')) + gen + (evidence ? '<br>' + esc(L(evidence[0])) + refs([evidence[1]]) : '');
  }

  // ------------------------------------------------------------------ results
  function criterionHtml(m,o){
    if(!o || !m.p.remaining)return '';
    return tr.criteria(m.p,o).map(msg=>'<div class="criterion">'+esc(msg)+'</div>').join('');
  }
  function optionRow(o, i, excluded) {
    const p = model.p, late = o.oars[0];
    const tags = (o.recommended ? `<span class="tag rec">★</span>` : '') + (o.nSat ? `<span class="tag">${tr.wd2[5]} ×${o.nSat}</span>` : '') + (o.nSun ? `<span class="tag">${tr.wd2[6]} ×${o.nSun}</span>` : '') + (o.nBid ? `<span class="tag">BID ×${o.nBid}</span>` : '');
    const why = excluded ? `<div class="why">${o.rejected.map((w) => '✕ ' + esc(tr.reason(w)) + refs(w.refs)).join('<br>')}</div>` : '';
    const sel = !excluded && model.explicit && model.sel === o;
    return `<tr class="${excluded ? '' : 'pick'} ${sel ? 'sel' : ''}" ${excluded ? '' : `data-opt="${o.key}" tabindex="0" role="button" aria-pressed="${sel}"`}><td class="t">${excluded ? '' : `<span class="tag">${i + 1}</span>`}${esc(tr.optTitle(o))}<br>${tags}${why}${excluded?'':criterionHtml(model,o)}</td><td class="n">${tr.f2(o.d)}</td>${dcell(o.tumour.delta, true)}${late ? dcell(late.delta, false) : ''}<td class="n ${o.weeklyInc > 10 ? 'neg' : 'zero'}">${o.weeklyInc > 0.5 ? '+' + o.weeklyInc.toFixed(0) + ' %' : '±0'}</td><td class="n">${o.nNew}</td><td class="n">${esc(tr.dshort(o.end))}</td><td class="n">${tr.sgi(o.ext)}</td></tr>`;
  }
  function scheduleRow(o, excluded) {
    const L = tr.t, p = model.p, needs = [];
    if (o.nSat) needs.push(tr.wd2[5] + ' ×' + o.nSat);
    if (o.nSun) needs.push(tr.wd2[6] + ' ×' + o.nSun);
    if (o.nBid) needs.push('BID ×' + o.nBid);
    if (Math.abs(o.scale - p.s0) > 0.00001) needs.push(L('dose_adjust'));
    if (o.nNew > p.remaining) needs.push(L('extra_fx') + ' +' + (o.nNew - p.remaining));
    const flags = excluded ? o.rejected.concat(o.warnings) : o.warnings;
    const title = esc(tr.optTitle(o));
    return `<tr class="${model.explicit&&model.sel===o?'chosen-row':''}"><td>${excluded ? title : `<button type="button" class="linkbtn" data-opt="${esc(o.key)}" data-schedule="1">${title}</button>`}${o.recommended ? ' ★' : ''}${model.sel===o?'<small class="row-marker">'+viewLabel(model)+'</small>':''}</td>
      <td>${esc(tr.date(o.end))}</td><td class="n">${o.ext ? tr.sgi(o.ext) : '0'}</td>
      <td>${esc(needs.length ? needs.join(' · ') : L('usual_schedule'))}</td>
      <td>${excluded?'':criterionHtml(model,o)}${flags.length ? `<details><summary class="schedule-flags">${esc(L('schedule_checks'))} (${flags.length})</summary><ul>${flags.map(w => `<li>${esc(tr.reason(w))}${refs(w.refs)}</li>`).join('')}</ul></details>` : (!excluded && criterionHtml(model,o)?'':'—')}</td></tr>`;
  }
  function scheduleTable(list, excluded) {
    const L = tr.t;
    return `<div class="scroll"><table class="schedule-table"><thead><tr>${['col_option', 'ebrt_end', 'calendar_shift', 'needs_dept', 'schedule_checks'].map(k => `<th scope="col">${esc(L(k))}</th>`).join('')}</tr></thead>
      <tbody>${list.map(o => scheduleRow(o, excluded)).join('')}</tbody></table></div>`;
  }
  function optHead() {
    const p = model.p, L = tr.t;
    return `<thead><tr><th>${esc(L('col_option'))}</th><th>${esc(L('col_d'))}</th><th>Δ ${esc(p.rx.multilevel ? tr.tissue(p.tumour.name) : L('col_t'))}</th>${p.oars.length ? `<th>Δ ${esc(tr.tissue(p.oars[0].name))}</th>` : ''}<th>${esc(L('col_wk'))}</th><th>${esc(L('col_n'))}</th><th>${esc(L('col_end'))}</th><th>${esc(L('col_ext'))}</th></tr></thead>`;
  }
  function detailHtml(o) {
    const p = model.p, L = tr.t, m = tr.optMethod(o);
    let rem;
    if (p.rx.multilevel) rem = Object.keys(o.phaseCounts).sort().map((ph) => `${esc(p.rx.phases[ph].name || (L('phase') + ' ' + (+ph + 1)))}: ${o.phaseCounts[ph]} × (${Object.entries(o.phaseDoses[ph]).map(([k, v]) => esc(k) + ' ' + tr.f2(v)).join(', ')}) Gy`).join('<br>') + `<br><span class="small">${esc(L('scale'))}: ${tr.nf(o.scale, 3)}</span>`;
    else rem = `${o.nNew} × ${tr.f2(o.d)} Gy = ${tr.f2(o.nNew * o.d)} Gy` + (o.exact != null && Math.abs(o.exact - o.d) > 1e-4 ? ` <span class="small">(${esc(L('exact'))} ${tr.nf(o.exact, 3)} Gy)</span>` : '');
    const row = (r, tum) => `<tr><td>${esc(tr.tissue(r.name))}${tum && RT.hasTime(p.tumour) ? ' <span class="small">' + esc(L('eq_time')) + '</span>' : ''}</td><td class="n">${tr.f1(r.planned)}</td><td class="n">${tr.f1(r.eqd2)}</td>${dcell(r.delta, tum)}<td class="n">${tr.sg(r.deltaPct)} %</td></tr>`;
    const thresholds = thresholdDetails(p, o.course, 'thresholds');
    const byDay = [...RT.groupByDay(o.newFx).entries()].sort((a, b) => a[0] - b[0]);
    return `<div class="card" id="detail"><h2>${esc(viewLabel(model))} · ${esc(printing ? tr.optTitle(o) : choiceText('ημέρα προς ημέρα','day by day'))}</h2><p class="hint">${esc(m.text)}${refs(m.refs)}</p>
      <div class="split"><div>${calendarHtml(p, o, false)}${legend(['delivered', 'missed', 'new', 'bid', 'holiday', 'end'].concat(p.fixed.length ? ['bt'] : []))}</div>
      <div class="grow"><dl class="kv"><dt>${esc(L('remaining'))}</dt><dd>${rem}</dd><dt>${esc(L('ends'))}</dt><dd>${esc(tr.date(o.end))} · ${esc(L('ot'))} ${o.T} ${esc(L('days'))} (${tr.sgi(o.ext)} ${esc(L('vs_plan'))})</dd>${lcHtml(o)}</dl>${thresholds}
      <details data-fold="tissueTable" ${printing ? 'open' : fold('tissueTable')}><summary>${esc(L('tissues'))} · EQD2</summary><div class="scroll" style="margin-top:10px"><table><thead><tr><th>${esc(L('tissues'))}</th><th>${esc(L('planned_c'))}</th><th>${esc(L('eqd2'))}</th><th>Δ Gy</th><th>Δ %</th></tr></thead><tbody>${row(o.tumour, true)}${o.levels.map((r) => row(r, true)).join('')}${o.oars.map((r) => row(r, false)).join('')}<tr><td>${esc(L('acute_row'))}</td><td class="n">${tr.f1(o.weeklyPlanned)}</td><td class="n">${tr.f1(o.weeklyPeak)}</td>${dcell(o.weeklyPeak - o.weeklyPlanned, false)}<td class="n">${tr.sg(o.weeklyInc)} %</td></tr></tbody></table></div></details><p class="small" style="margin:6px 0 0">${esc(L('acute_hint'))}</p></div></div>
      ${o.warnings.length && (printing || needsChoice(model)) ? `<ul class="warn">${o.warnings.map((w) => `<li>${esc(tr.reason(w))}${refs(w.refs)}</li>`).join('')}</ul>` : ''}
      <details style="margin-top:10px"><summary class="small">${esc(L('hand'))}</summary><p class="small">${esc(L('hand_hint'))}</p>${[p.tumour].concat(p.oars.slice(0, 1)).map((t) => `<div class="out" style="margin-top:6px">${esc(handText(p, o, t))}</div>`).join('')}</details>
      <details style="margin-top:10px"><summary class="small">${esc(L('dates'))}</summary><p class="small">${byDay.map(([d, fx]) => esc(tr.dshort(d)) + (fx.length > 1 ? ' ×2' : '')).join(', ')}</p></details></div>`;
  }
  function lcText(o) {
    const r = RT.lcLoss(model.p, o); if (!r) return null;
    if (r[1] < 0.05) return tr.t('lc_none');
    const a = tr.f1(r[0]), b = tr.f1(r[1]);
    return a === b ? choiceText('περίπου', 'about') + ' −' + a + ' %' : tr.t('lc_txt').replace('{a}', a).replace('{b}', b);
  }
  window.__rtgapLc = lcText;
  const lcHtml = (o) => { const x = lcText(o); return x ? `<dt>${esc(tr.t('lc'))}</dt><dd>${esc(x)} ${refs(['RCR19'])}<div class="small">${esc(tr.t('lc_hint'))}</div></dd>` : ''; };
  function handText(p, o, t) {
    const w = RT.worksheet(p, o.course, t), L = tr.t; if (!w) return '–';
    const lines = [tr.tissue(t.name) + '  (α/β = ' + t.ab + ' Gy)'];
    for (const x of w.terms) {
      if (x.mixed) lines.push(x.n + ' × [' + x.m + ' fx]  → ' + x.bed.toFixed(2));
      else if (x.lql && x.m === 1) lines.push(x.n + ' × ' + x.d.toFixed(2) + ' Gy (LQ-L, d > dT = ' + (+w.dt.toFixed(2)) + '): ' + x.n + '·[' + (+w.dt.toFixed(2)) + '·(1 + ' + (+w.dt.toFixed(2)) + '/' + t.ab + ') + (1 + 2·' + (+w.dt.toFixed(2)) + '/' + t.ab + ')·(' + x.d.toFixed(2) + ' − ' + (+w.dt.toFixed(2)) + ')] = ' + x.bed.toFixed(2));
      else if (x.lql) lines.push(x.n + ' × (' + x.m + ' × ' + x.d.toFixed(2) + ' Gy, LQ-L)  → ' + x.bed.toFixed(2));
      else if (x.m > 1 && !x.theta) lines.push(x.n + ' × (' + x.m + ' × ' + x.d.toFixed(2) + ' Gy, ' + L('hand_bid') + '): ' + (x.n * x.m) + '·' + x.d.toFixed(2) + '·(1 + ' + x.d.toFixed(2) + '/' + t.ab + ') = ' + x.bed.toFixed(2));
      else if (x.m > 1) lines.push(x.n + ' × (' + x.m + ' × ' + x.d.toFixed(2) + ' Gy, ' + L('hand_bid') + '): ' + x.n + '·' + x.m + '·' + x.d.toFixed(2) + '·(1 + ' + x.d.toFixed(2) + '·(1 + ' + x.theta.toFixed(3) + ')/' + t.ab + ') = ' + x.bed.toFixed(2));
      else lines.push(x.n + ' × ' + x.d.toFixed(2) + ' Gy: ' + x.n + '·' + x.d.toFixed(2) + '·(1 + ' + x.d.toFixed(2) + '/' + t.ab + ') = ' + x.bed.toFixed(2));
    }
    if (w.loss > 0 || w.K > 0) lines.push('− ' + L('hand_rep') + ': K·(T − Tk) = ' + w.K.toFixed(2) + '·(' + w.T + ' − ' + w.tk + ') = ' + w.loss.toFixed(2));
    lines.push('BED = ' + w.bed.toFixed(2) + ' Gy' + t.ab + '   →   ' + (RT.hasTime(t) ? L('eq_time') : 'EQD2') + ' = BED / ' + RT.referenceFactor(t.ab, w.dt).toFixed(4) + ' = ' + w.eqd2.toFixed(2) + ' Gy');
    if (w.terms.some((x) => x.m > 1 && x.theta)) lines.push('θ = exp(−ln2 · ' + w.bidH + ' h / ' + t.repairH + ' h) = ' + w.theta.toFixed(3));
    return tr.loc(lines.join('\n'));
  }
  window.__rtgapHand = handText;
  // Display preference is independent of case data, exports and calculation state.
  let compact = true;
  try { compact = localStorage.getItem('rtgap.resultsView') !== 'expanded'; } catch (e) { /* session only */ }
  // Vary one tissue parameter at a time for the displayed fixed course.
  // Never reuse the recommendation grid as if it were the user's chosen course.
  function parameterView(m){
    const p=m.p,o=m.sel;
    if(!o||!m.base||!p.remaining||!o.course||!p.plannedCourse)return '';
    const g=m.sens?.grid||RT.DEFAULT_GRID, bi=p.c.bid_interval_h;
    const series=[];
    const row=(title,levels,variant,unit)=>{
      const samples=levels.map(level=>{
        const v=variant(level);
        return {level,delta:RT.tissueEqd2(v,o.course,bi)-RT.tissueEqd2(v,p.plannedCourse,bi)};
      });
      if(samples.length===3&&samples.every(v=>Number.isFinite(v.delta)))series.push({title,unit,samples});
    };
    const t=p.tumours[0];
    const ab=(v,label,levels)=>row(label+' · α/β',levels,z=>({...v,ab:v.ab*z}),'×');
    ab(t,p.rx.multilevel?t.name:choiceText('Όγκος','Tumour'),g.tumour_alpha_beta);
    if(RT.hasTime(t)){
      row(choiceText('Επαναπληθυσμός (Dprolif)','Repopulation (Dprolif)'),g.repopulation,z=>({...t,dprolif:t.dprolif*z}),'×');
      row('Tₖ',g.kickoff_shift_days,z=>({...t,tk:Math.max(0,t.tk+z)}),choiceText(' ημ.',' d'));
    }
    p.oars.forEach((v,i)=>ab(v,(i+1)+'. '+tr.tissue(v.name),g.late_alpha_beta));
    if(!series.length)return '';
    const scale=Math.max(.001,...series.flatMap(r=>r.samples.map(v=>Math.abs(v.delta))));
    const render=({title,unit,samples})=>{
      const lo=Math.min(...samples.map(v=>v.delta)),hi=Math.max(...samples.map(v=>v.delta));
      const pos=x=>50+49*x/scale;
      const cells=samples.map(({level,delta})=>{
        const label=unit==='×'?'×'+String(level).replace('.',state.lang==='el'?',':'.'):(level>0?'+':'')+level+unit;
        return '<td><small>'+esc(label)+'</small>'+esc(tr.sg(delta,2).replace('±','').replace('.',state.lang==='el'?',':'.'))+'</td>';
      }).join('');
      return '<tr><th scope="row">'+esc(title)+'</th>'+cells+'<td><div aria-hidden="true" class="range-track"><i style="left:'+pos(lo)+'%;width:'+(pos(hi)-pos(lo))+'%"></i><b style="left:'+pos(samples[1].delta)+'%"></b></div></td></tr>';
    };
    return '<section id="parameter-view" class="card" tabindex="-1"><h2>'+choiceText('Ευαισθησία του σχήματος','Schedule sensitivity')+'</h2><p class="pv-name">'+esc(viewLabel(m))+' · '+esc(tr.optTitle(o))+'</p>'+
      '<p class="hint">'+choiceText('Δ EQD2 σε Gy έναντι του αρχικού πλάνου. Αλλάζει μία παράμετρος κάθε φορά και στα δύο σχήματα.','Δ EQD2 in Gy versus the original plan. One parameter changes at a time in both courses.')+'</p>'+
      '<div class="scroll"><table><thead><tr>'+[choiceText('Παράμετρος','Parameter'),choiceText('Κάτω','Lower'),choiceText('Τρέχουσα','Current'),choiceText('Άνω','Higher'),choiceText('Εύρος γύρω από το 0','Range around 0')].map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+series.map(render).join('')+'</tbody></table></div>'+
      '<p class="hint">'+choiceText('Η τελεία δείχνει την τρέχουσα διαφορά και η γραμμή το εύρος των τριών δοκιμών σε κοινή κλίμακα. Δεν είναι διάστημα εμπιστοσύνης.','The dot marks the current difference. The bar spans the three tests on a shared scale. This is not a confidence interval.')+'</p>'+
      '<details><summary>'+choiceText('Παραδοχές','Assumptions')+'</summary><p>'+choiceText('Ίδιες δόσεις και ημερομηνίες σε κάθε δοκιμή. Η μεταβολή α/β κρατά σταθερό το Dprolif σε EQD2 ανά ημέρα, όχι απαραίτητα το K. Το Tₖ περιορίζεται στο μηδέν αν η μετατόπιση δώσει αρνητική τιμή. Εμφανίζεται το κύριο επίπεδο όγκου. Η χωριστή ανάλυση πλέγματος ακολουθεί το δικό της σχήμα αναφοράς.','Each test holds doses and dates fixed. Varying α/β holds Dprolif in EQD2/day fixed, so K can vary. Tₖ shifts are floored at zero. The primary tumour level is shown. The separate grid analysis uses its own reference schedule.')+'</p></details></section>';
  }
  function scheduleImpact(m) {
    const p = m.p, L = tr.t;
    const shortcut = !printing && m.base && m.sel && p.remaining ?
      '<button type="button" class="ef-jump" data-review="effect">'+
      choiceText('EQD2 ανά ιστό','Tissue EQD2')+'</button>' : '';
    const heading = `<h2>${esc(L('schedule_title'))}</h2>`;
    const title = printing ? heading : `<div class="schedule-head">${heading}
      <div class="seg lite" role="group" aria-label="${esc(L('layout'))}">
      ${['compact', 'expanded'].map(k => `<button type="button" data-act="results-view" data-view="${k}" aria-pressed="${compact === (k === 'compact')}">${esc(L(k))}</button>`).join('')}</div></div>`;
    if (compact && !printing && p.remaining && m.base) {
      const { base, sel } = m;
      const datum = (label, value, note, cls = '') => `<div class="${cls}"><dt>${esc(label==='sel_end'?viewLabel(m):L(label))}</dt><dd>${esc(value)}</dd><small>${esc(note)}</small></div>`;
      const end = o => o && o.end != null ? tr.date(o.end) : '–';
      const shift = o => o && o.end != null ? tr.sgi(o.ext) + ' ' + L('days') : '';
      const missed = p.interruptions.reduce((sum, gap) => sum + gap[2], 0);
      const left = p.remaining + ' ' + L('plan_left') + (p.doseErrors.length ? ' · ' + p.doseErrors.length + ' ' + L('lg_err') : '');
      const target = p.rules.max == null ? '' : L('cat_target') + ' ≤ ' + p.rules.max + ' ' + L('days');
      return `<section class="card schedule-impact condensed">${title}${needsChoice(m)?'<p class="preview-note">'+esc(pendingText(m))+'</p>':''}<dl>
        ${datum('orig_end', tr.date(p.plannedEnd), target)}
        ${datum('no_comp', end(base), shift(base))}
        ${datum('sel_end', end(sel), shift(sel), 'chosen ' + (sel ? extensionClass(p, sel) : ''))}
        ${datum('missed_fractions', missed + ' ' + L('fx'), left, missed || p.doseErrors.length ? 'warn' : '')}
      </dl>${kpiHtml(m, true)}${criterionHtml(m,m.sel)}<div class="summary-actions">${shortcut}</div></section>`;
    }
    const item = (key, value) => `<div><dt>${esc(L(key))}</dt><dd>${esc(value)}</dd></div>`;
    const metrics = [item('end_plan', tr.date(p.plannedEnd))];
    if (m.base && m.base.end != null) {
      const missed = p.interruptions.reduce((sum, gap) => sum + gap[2], 0);
      metrics.push(item('end_base', tr.date(m.base.end)), item('calendar_shift', m.base.ext ? tr.sgi(m.base.ext) : '0'), item('missed_fractions', String(missed)));
    }
    return `<section class="card schedule-impact">${title}<dl>${metrics.join('')}</dl>${criterionHtml(m,m.sel)}
      ${!p.missed.length && !m.base && !p.hasDoseError ? `<p class="hint">${esc(L('pick_missed'))}</p>` : ''}${shortcut}</section>`;
  }

  // Review the selected schedule without altering planner decisions.
  function choiceText(el,en){return state.lang==='el'?el:en;}
  function choiceSummary(m,o){
    return m.p.rx.multilevel
      ? o.nNew+' '+tr.t('fx')+' · '+tr.date(o.end)
      : tr.optShort(o);
  }
  function viewLabel(m){
    if(needsChoice(m))return choiceText('Προεπισκόπηση','Preview');
    return m.explicit ? choiceText('Επιλεγμένο σχήμα','Selected schedule') : choiceText('Πρόταση RTGap','RTGap suggestion');
  }
  function pendingText(m){
    if(!m.dec.recommended)return choiceText('Χωρίς αυτόματη πρόταση. Επιλέξτε σχήμα για την αναφορά.','No automatic suggestion. Choose a schedule for the report.');
    return choiceText('Η προηγούμενη επιλογή χρειάζεται νέο έλεγχο.','Review the previous choice again.');
  }
  function selectOption(key){
    const option=model?.dec?.feasible.find(o=>o.key===key);
    if(!option || model.error || document.body.classList.contains('updating-case') || Object.keys(invalid).length)return false;
    state.sel=key;
    state.selectionId=selectionId(model,option);
    return true;
  }
  function choicePanel(m,tab){
    if(!m.p.remaining||!m.sel)return '';
    const pick=m.sel, rec=m.dec.recommended, same=pick===rec;
    const stale=needsChoice(m);
    const label=viewLabel(m);
    const status=stale?pendingText(m):
      !rec?choiceText('Χωρίς αυτόματη πρόταση','No automatic suggestion'):
      same&&!m.explicit?choiceText('Αυτόματη πρόταση','Model suggestion'):
      same?choiceText('Συμπίπτει με την πρόταση','Matches suggestion'):
      choiceText('Διαφέρει από την πρόταση','Differs from suggestion');
    const review = stale
      ? '<button type="button" class="btn sm" data-opt="'+esc(pick.key)+'">'+choiceText('Επιλογή για αναφορά','Choose for report')+'</button>'
      : rec&&!same
      ? '<button type="button" class="btn sm" data-opt="'+esc(rec.key)+'">'+choiceText('Επιλογή πρότασης','Select suggestion')+'</button>':'';
    const actions=tab==='rep'?'':'<button type="button" class="btn sm" data-review="report">'+choiceText('Στην αναφορά','Open report')+'</button>';
    const compare=m.dec.feasible.length+m.dec.rejected.length>1
      ? '<button type="button" class="btn sm" data-review="compare">'+choiceText('Σύγκριση','Compare')+'</button>':'';
    const buttons='<div class="choice-actions">'+review+compare+actions+'</div>';
    // The suggestion is already on screen. Its title comes back only when something else is selected.
    if(same&&!stale)return '<section id="choice" class="plain" aria-label="'+label+'"><span role="status">'+status+'</span>'+buttons+'</section>';
    return '<section id="choice" class="card alternative" aria-label="'+label+'">'+
      '<div class="choice-body"><div class="choice-title">'+label+'<span role="status">'+status+'</span></div>'+
      '<b>'+esc(tr.optTitle(pick))+'</b><small>'+esc(choiceSummary(m,pick))+'</small></div>'+buttons+'</section>';
  }
  // ---- the card that is read first: what happened, what is suggested, what it costs, what has to be done
  const dayList=(days,max=4)=>days.slice(0,max).map(tr.dshort).join(', ')+(days.length>max?' +'+(days.length-max):'');
  const doseChanged=(p,o)=>Math.abs(o.scale-p.s0)>1e-5;
  function verdict(m){
    const p=m.p,o=m.dec.recommended,max=p.rules.max;
    if(!o)return m.dec.status==='no_gap'?['ok','']:['bad',''];
    if(max!=null&&o.ext>max)return ['bad',choiceText('Παράταση πάνω από το επιτρεπτό όριο','Prolongation beyond the allowance')];
    const notes=[doseChanged(p,o)?choiceText('Αλλάζει η δόση ανά κλάσμα','Dose per fraction changes'):choiceText('Ίδια δόση ανά κλάσμα','Same dose per fraction')];
    const longer=o.ext>(p.rules.ideal||0);
    if(max!=null)notes.push(longer?choiceText('παράταση πάνω από το ιδανικό, μέσα στο μέγιστο','prolongation above the ideal, within the maximum'):choiceText('παράταση μέσα στο ιδανικό όριο','prolongation within the ideal limit'));
    else if(longer)notes.push(choiceText('χωρίς όριο παράτασης για αυτόν τον εντοπισμό','no prolongation limit for this site'));
    return [doseChanged(p,o)||longer?'warn':'ok',notes.join(' · ')];
  }
  function whatHappened(m){
    const p=m.p,parts=[],n=p.interruptions.reduce((a,x)=>a+x[2],0);
    if(n)parts.push((n===1?choiceText('Χάθηκε 1 κλάσμα','1 fraction missed'):choiceText('Χάθηκαν '+n+' κλάσματα',n+' fractions missed'))+' ('+
      p.interruptions.map(x=>tr.dshort(x[0])+(x[1]!==x[0]?'–'+tr.dshort(x[1]):'')).join(', ')+')');
    if(p.doseErrors.length)parts.push(choiceText('λάθος δόσης στις ','dose error on ')+dayList(p.doseErrors.map(e=>e.day)));
    let text=parts.join(' · ');
    text=text.charAt(0).toUpperCase()+text.slice(1);
    if(m.base&&m.base.end!=null&&m.base.ext>0)text+='. '+choiceText('Χωρίς αντιστάθμιση η θεραπεία τελειώνει ','Without compensation the course ends ')+tr.dshort(m.base.end)+' ('+tr.sgi(m.base.ext)+' '+tr.t('days')+')';
    return text&&text+'.';
  }
  function whatItCosts(m){
    const p=m.p,rec=m.dec.recommended,o=rec||m.base,b=m.base;
    if(!o||!p.remaining)return '';
    const tum=p.rx.multilevel?tr.tissue(p.tumour.name):choiceText('Όγκος','Tumour');
    const late=o.oars.length?o.oars.reduce((a,r)=>r.deltaPct>a.deltaPct?r:a):null;
    const row=(name,r,ref)=>'<span class="cost">'+esc(name)+' <b>'+tr.sg(r.delta)+' Gy</b>'+(ref&&tr.sg(ref.delta)!==tr.sg(r.delta)?' <small>'+choiceText('αντί ','instead of ')+tr.sg(ref.delta)+'</small>':'')+'</span>';
    return (rec?'':'<span class="cost">'+choiceText('Αν δεν γίνει τίποτα:','If nothing is done:')+'</span>')+
      row(tum,o.tumour,rec&&b!==o?b.tumour:null)+(late?row(tr.tissue(late.name),late,rec&&b!==o?b.oars[o.oars.indexOf(late)]:null):'')+
      '<small class="unit">'+choiceText('EQD2 σε σχέση με το αρχικό πλάνο','EQD2 against the original plan')+(RT.hasTime(p.tumour)?'':choiceText('. Χωρίς παράγοντα χρόνου για τον όγκο','. No time factor for the tumour'))+'</small>';
  }
  function todoHtml(m){
    const p=m.p,rec=m.dec.recommended,own=m.explicit&&m.sel&&!needsChoice(m)?m.sel:null,o=own||rec;
    if(printing||!p.remaining||m.dec.status==='no_gap')return '';
    const T=choiceText,items=[],go=(k,label)=>' <button type="button" class="linkbtn" data-review="'+k+'">'+label+'</button>';
    if(!o){
      items.push(esc(T('Ο θεράπων ιατρός και ο φυσικός επιλέγουν σχήμα.','The treating clinician and the physicist choose a schedule.'))+go('compare',T('Σύγκριση επιλογών','Compare options')));
      items.push(esc(T('Μετά την επιλογή εμφανίζονται εδώ τα βήματα για το συγκεκριμένο σχήμα.','Once a schedule is chosen, its steps appear here.')));
    }else{
      const days=f=>[...new Set(o.newFx.filter(f).map(x=>x.day))],count=new Map();
      o.newFx.forEach(f=>count.set(f.day,(count.get(f.day)||0)+1));
      const wk=days(f=>RT.weekday(f.day)>4),bid=[...count].filter(x=>x[1]>1).map(x=>x[0]);
      items.push(esc(T('Ο θεράπων ιατρός εγκρίνει το σχήμα.','The treating clinician approves the schedule.')));
      if(doseChanged(p,o))items.push(esc(p.rx.multilevel?T('Νέο πλάνο στο TPS με τις νέες δόσεις ανά κλάσμα: MU, κανονικοποίηση, όρια OAR.','New TPS plan with the new doses per fraction: MU, normalisation, OAR limits.')
        :T('Νέο πλάνο στο TPS για '+tr.f2(o.d)+' Gy ανά κλάσμα: MU, κανονικοποίηση, όρια OAR.','New TPS plan for '+tr.f2(o.d)+' Gy per fraction: MU, normalisation, OAR limits.')));
      if(wk.length)items.push(esc(T('Επιβεβαίωση ότι το τμήμα λειτουργεί: ','Confirm that the department is open: ')+dayList(wk)+'.'));
      if(bid.length)items.push(esc(T('Τουλάχιστον '+tr.loc(Math.max(6,p.c.bid_interval_h))+' ώρες ανάμεσα στα δύο κλάσματα: ','At least '+Math.max(6,p.c.bid_interval_h)+' h between the two fractions: ')+dayList(bid)+'.'));
      if(o.family==='baseline')items.push(esc(T('Συνέχιση της θεραπείας όπως σχεδιάστηκε, με νέα λήξη ','Continue as planned, with a new end date of ')+tr.date(o.end)+'.'));
      else items.push(esc(T('Ανεξάρτητος έλεγχος από δεύτερο φυσικό.','Independent check by a second physicist.')));
      if(o.family!=='baseline')items.push(esc(T('Φύλλο συνεδριών για τους τεχνολόγους.','Treatment sheet for the radiographers.'))+go('report',T('Αναφορά και φύλλο','Report and sheet')));
    }
    const notes=o?o.warnings.filter(w=>w.code!=='w_replan'):[];
    return '<section class="todo" aria-labelledby="todo-title"><h3 id="todo-title">'+T('Τι πρέπει να γίνει','What has to be done')+(own&&own!==rec?' <small>'+T('για το σχήμα που επιλέξατε','for the schedule you selected')+'</small>':'')+'</h3><ol>'+
      items.map(x=>'<li>'+x+'</li>').join('')+'</ol>'+(notes.length?'<ul class="warn cautions">'+notes.map(w=>'<li>'+esc(tr.reason(w))+refs(w.refs)+'</li>').join('')+'</ul>':'')+'</section>';
  }
  function exportContext(m){
    const rec=m.dec.recommended, pick=m.sel;
    if(!m.p.remaining||!pick)return '';
    if(needsChoice(m))return '<div id="export-context" role="alert">'+
      pendingText(m)+
      '<p><button type="button" class="btn sm" data-opt="'+esc(pick.key)+'">'+
      choiceText('Επιλογή για αναφορά','Choose for report')+' · '+esc(tr.optTitle(pick))+'</button></p></div>';
    const note=!rec ? choiceText('Επιλογή για αναφορά χωρίς αυτόματη πρόταση. Δεν αποτελεί κλινική έγκριση.','Chosen for reporting without an automatic suggestion. This does not constitute clinical approval.') : rec&&rec!==pick
      ? choiceText('Το PDF περιλαμβάνει και την πρόταση του RTGap. Το φύλλο συνεδριών ακολουθεί μόνο την επιλογή σας.',
                   'The PDF also includes the RTGap suggestion. The treatment sheet follows only your selection.')
      : choiceText('Το ημερολόγιο της αναφοράς και το φύλλο συνεδριών ακολουθούν αυτό το σχήμα.',
                   'The report calendar and the treatment sheet follow this schedule.');
    return '<div id="export-context"><b>'+esc(viewLabel(m))+' · '+esc(tr.optTitle(pick))+'</b> · '+esc(choiceSummary(m,pick))+
      criterionHtml(m,pick)+'<p>'+note+'</p><small>Report ID · '+m.report.id.slice(0,16)+'</small></div>';
  }
  function changeTable(m,A,B){
    const make=o=>{
      const days=new Map();
      for(const f of o.newFx){
        const list=days.get(f.day)||[];
        list.push(f);
        days.set(f.day,list);
      }
      return days;
    };
    const a=make(A),b=make(B);
    const dates=[...new Set([...a.keys(),...b.keys()])].sort((x,y)=>x-y);
    const fmt=v=>v.toLocaleString(state.lang==='el'?'el-GR':'en-GB',{maximumFractionDigits:6});
    const content=(map,o,d)=>(map.get(d)||[]).map(f=>{
      if(!m.p.rx.multilevel)return fmt(f.dose)+' Gy';
      const levels=o.phaseDoses[f.phase];
      return choiceText('Φάση ','Phase ')+(f.phase+1)+' · '+
        Object.entries(levels).map(([k,v])=>k+' '+fmt(v)+' Gy').join(' / ');
    }).join(' + ')||'—';
    const diff=dates.map(d=>[d,content(a,A,d),content(b,B,d)]).filter(row=>row[1]!==row[2]);
    const count=diff.length;
    const label=choiceText('Ημέρες με διαφορά','Days with differences')+' · '+count;
    if(!count)return '<p class="diff-empty">'+choiceText('Ίδιες ημερομηνίες και δόσεις EBRT στην εμφανιζόμενη ακρίβεια.','Same EBRT dates and doses at the precision shown.')+'</p>';
    const head=choiceText('Ημερομηνία','Date');
    return '<details id="day-diff" data-fold="dateChanges" '+(state.ui?.dateChanges===undefined&&count<=5?'open':fold('dateChanges'))+'><summary>'+label+'</summary>'+
      '<table><thead><tr><th>'+head+'</th><th>A</th><th>B</th></tr></thead><tbody>'+
      diff.map(([d,x,y])=>'<tr><th scope="row">'+esc(tr.date(d))+'</th><td>'+esc(x)+'</td><td>'+esc(y)+'</td></tr>').join('')+
      '</tbody></table><small>'+choiceText('Μόνο τα υπόλοιπα κλάσματα EBRT. Η παύλα σημαίνει καμία συνεδρία. Το + χωρίζει τις συνεδρίες της ημέρας.',
      'Remaining EBRT fractions only. A dash means no session. A plus separates sessions on the same day.')+'</small></details>';
  }
  function compareRole(m,o){
    const labels=[];
    if(o.rejected.length)labels.push(choiceText('Αποκλεισμένο','Excluded'));
    if(m.sel===o && (m.explicit||needsChoice(m)))labels.push(viewLabel(m));
    if(m.dec.recommended===o)labels.push(choiceText('Πρόταση','Suggestion'));
    return '<span class="compare-role'+(o.rejected.length?' neg':'')+'">'+esc(labels.join(' · ')||choiceText('Εναλλακτικό','Alternative'))+'</span>';
  }

  function renderResults() {
    const out = $('#results'), L = tr.t, m = model;
    if (m.error) {
      out.innerHTML = `<div id="impact" tabindex="-1"><div id="vbar">${vbarInner()}</div><div class="card decision error"><div class="status">${esc(L('st_error'))}</div><div class="headline">${esc(L('errors'))}</div><ul class="err">${m.error.map((e) => `<li>${esc(tr.issue(e))}</li>`).join('')}</ul></div></div>`;
      updateDock(); return;
    }
    const p = m.p, dec = m.dec, rec = dec.recommended;
    const B = { chart: '', opts: '', map: '', det: '', sens: '', scen: '', rep: '' };
    const empty = !p.missed.length && !m.base && dec.status === 'no_gap';
    const completed = dec.status === 'completed_deviation';
    if (completed) {
      const deliveries = p.doseErrors.map(e => '<tr><td>' + esc(tr.date(e.day)) + ' · #' + (e.slot + 1) +
        '</td><td>' + esc(e.intended) + ' Gy</td><td>' + esc(e.actual) + ' Gy</td></tr>').join('');
      B.det = '<div class="card" id="completed-errors"><h2>' + esc(L('err_title')) + '</h2><table><thead><tr><th>' +
        esc(L('dates')) + '</th><th>' + esc(L('planned_c')) + '</th><th>' + esc(L('actual_dose')) +
        '</th></tr></thead><tbody>' + deliveries + '</tbody></table></div>';
    }
    const brief = compact && !printing && p.remaining && m.base;
    const hasSensitivity = m.sens && rec && rec.family !== 'baseline';
    const pill = hasSensitivity ? `<span class="pill ${m.sens.sameFraction >= 0.9 ? 'c3' : 'c2'}">${esc(L(m.sens.sameFraction >= 0.9 ? 'robust_yes' : 'robust_no'))}</span>` : '';
    const [tone, toneText] = verdict(m), differs = rec && m.sel && rec.key !== m.sel.key;
    const line = (el, en, body) => body ? `<div><dt>${choiceText(el, en)}</dt><dd>${body}</dd></div>` : '';
    let h = `<div id="vbar">${vbarInner()}</div>`;
    if (!empty || printing) h += `<div class="card decision ${dec.status} tone-${tone}" id="decision">
      ${differs ? `<a class="distinct" id="different-choice" href="#choice">${esc(m.explicit ? choiceText('Έχετε επιλέξει άλλο σχήμα','You selected another schedule') : choiceText('Η προεπισκόπηση δείχνει άλλο σχήμα','The preview shows another schedule'))} · ${esc(tr.optTitle(m.sel))}</a>` : ''}
      <div class="status"><i aria-hidden="true">${tone === 'ok' ? '✓' : '!'}</i>${esc(L('st_' + dec.status))}</div>
      <dl class="verdict">
      ${line('Τι έγινε', 'What happened', esc(whatHappened(m)))}
      ${line(rec ? 'Τι προτείνεται' : 'Απόφαση', rec ? 'What is suggested' : 'Decision', `<span class="headline">${esc(tr.head(dec.head))}</span>${rec ? `<span class="subline">${esc(tr.optShort(rec))}</span>` : ''}${toneText ? `<span class="tone">${esc(toneText)}</span>` : ''}${dec.candidates.length ? `<span class="small weigh">${esc(L('weigh'))}:${dec.candidates.map((o) => `<a href="#detail" data-opt="${o.key}">${esc(tr.optTitle(o))}</a>`).join('')}</span>` : ''}`)}
      ${line('Τι κοστίζει', 'What it costs', whatItCosts(m))}
      </dl>
      ${todoHtml(m)}
      ${hasSensitivity || m.rec0 != null ? `<details data-fold="proposalDetail" ${printing ? 'open' : fold('proposalDetail')}><summary class="small">${choiceText('Λεπτομέρειες για τον φυσικό','Details for the physicist')}</summary>
      ${hasSensitivity ? `<p class="small">${pill} ${esc(L('unc'))} (${m.sens.n}): Δ ${esc(p.tumour.name === p.rx.primary || !p.rx.multilevel ? L('col_t').toLowerCase() : tr.tissue(p.tumour.name))} ${tr.sg(m.sens.tumourPctRange[0])} … ${tr.sg(m.sens.tumourPctRange[1])} %${p.oars.length ? `, Δ ${esc(tr.tissue(p.oars[0].name))} ${tr.sg(m.sens.oarPctRanges[p.oars[0].name][0])} … ${tr.sg(m.sens.oarPctRanges[p.oars[0].name][1])} %` : ''}; ${esc(L(brief ? 'method_same' : 'unc_same'))} ${Math.round(100 * m.sens.sameFraction)} %.</p>` : ''}
      ${m.rec0 != null ? `<p class="small">${esc(L('rec_line'))} ${refs(['PUTORA'])}: <b>${Math.round(100 * m.rec0)} %</b> ${esc(L('rec_fixed'))}${m.rec5 != null && m.rec5 > m.rec0 + 0.005 ? `, <b>${Math.round(100 * m.rec5)} %</b> ${esc(L('rec_5'))}` : ''}.${m.base && lcText(m.base) ? ` ${esc(choiceText('Χωρίς αντιστάθμιση','Without compensation'))}: ${esc(L('lc').toLowerCase())} ${esc(lcText(m.base))}.` : ''}</p>` : ''}</details>` : ''}
      <details data-fold="why" ${completed ? 'open' : fold('why')}><summary class="small">${esc(L('why'))} (${dec.trace.length})</summary><ol class="trace">${dec.trace.map((s) => `<li>${esc(tr.trace(s))}${refs(s.refs)}</li>`).join('')}</ol></details>
      ${rec && rec.family !== 'baseline' ? `<p class="small dec-note">${esc(L('dec_note'))}</p>` : ''}</div>`;
    h += scheduleImpact(m);
    // With nothing marked yet, "everything counts as delivered" is an instruction and not a warning.
    const inputWarnings = p.inputWarnings.filter((w) => !(empty && w.code === 'v_all_delivered'));
    if (inputWarnings.length) h += `<div class="card"><h2>${esc(L('input_checks'))}</h2><ul class="warn" style="margin-top:0">${inputWarnings.map((w) => `<li>${esc(tr.issue(w))}</li>`).join('')}</ul></div>`;
    if (m.given && m.given.rejected.length) {
      h += '<div class="card decision error" id="given-excluded" role="status"><div class="status">' +
        esc(L('given_excluded')) + '</div><ul class="err">' +
        m.given.rejected.map(r => '<li>' + esc(tr.reason(r)) + '</li>').join('') + '</ul></div>';
    }
    const splitAt = h.length;
    if (!brief) h += kpiHtml(m);
    if (p.remaining && m.base) {
      B.chart += `<div class="card"><h2>${esc(L('chart_title'))} ${refs(['BCR', 'FOWLER'])}</h2><p class="hint">${esc(L('chart_sub'))}</p><div class="chartbox"><canvas id="chart" role="img" aria-label="${esc(L('chart_title'))}"></canvas></div>
        <div class="legend"><span><i style="background:var(--muted);height:3px;border:0;vertical-align:3px"></i>${esc(L('ch_planned'))}</span><span><i style="background:var(--bad);height:3px;border:0;vertical-align:3px"></i>${esc(L('ch_uncomp'))}</span>${m.sel && m.sel !== m.base ? `<span><i style="background:var(--accent);height:3px;border:0;vertical-align:3px"></i>${esc(viewLabel(m))}</span>` : ''}<span><i style="background:var(--bad-soft)"></i>${esc(L('s_gap').toLowerCase())}</span></div></div>`;
      B.opts += `<div class="card"><h2>${esc(L('options'))}</h2><p class="hint">${esc(L('schedule_overview'))}</p>
        ${scheduleTable(dec.feasible, false)}
        ${dec.rejected.length ? `<details class="sub" data-fold="excluded" ${fold('excluded')}><summary>${esc(L('excluded'))} (${dec.rejected.length})</summary>${scheduleTable(dec.rejected, true)}</details>` : ''}
        <details class="sub" data-fold="numericOptions" ${printing ? 'open' : fold('numericOptions')}><summary>${esc(L('numeric_comparison'))}</summary>
        <p class="hint">${esc(L('col_delta'))}. ${esc(L('acute_hint'))}${gl('peak7')}</p><div class="scroll"><table>${optHead()}<tbody>${dec.feasible.map((o, i) => optionRow(o, i, false)).join('')}</tbody></table></div>
        ${dec.rejected.length ? `<details><summary>${esc(L('excluded'))}</summary><div class="scroll"><table>${optHead()}<tbody>${dec.rejected.map((o, i) => optionRow(o, i, true)).join('')}</tbody></table></div></details>` : ''}</details></div>`;
      B.opts += compareHtml(m);
      if (p.oars.length) B.map += `<div class="card"><h2>${esc(L('map_title'))} ${refs(['PUTORA'])}</h2><p class="hint">${esc(L('map_sub'))}</p><div class="chartbox" style="height:280px"><canvas id="map" role="img" aria-label="${esc(L('map_title'))}"></canvas></div>
        <div class="legend"><span><i style="background:var(--accent);border-radius:50%"></i>${esc(L('map_feas'))}</span><span><i style="border:1.5px solid var(--muted);border-radius:50%;background:transparent"></i>${esc(L('map_excl'))}</span>${m.given ? `<span><i style="background:var(--warn);transform:rotate(45deg)"></i>${esc(L('map_given'))}</span>` : ''}<span><i style="background:var(--ink);border-radius:50%"></i>${esc(L('ch_planned'))}</span></div></div>`;
      if (m.sel) B.det += detailHtml(m.sel);
      if (m.displayGrid) {
        const s = m.displayGrid, g = s.grid;
        B.sens += `<div class="card"><h2>${esc(L('robust'))}</h2><p class="hint">${s.n} ${esc(L('rob_grid'))}: ${esc(L('g_ab'))} ${tr.loc(g.tumour_alpha_beta.join(' · '))}; ${esc(L('g_rep'))} ${tr.loc(g.repopulation.join(' · '))}; ${esc(L('g_tk'))} ${g.kickoff_shift_days.join(' · ')}; ${esc(L('g_late'))} ${tr.loc(g.late_alpha_beta.join(' · '))}.</p>
          <p style="margin:0 0 8px">${esc(L('rob_line'))} <b>${esc(viewLabel(m))} · ${esc(tr.optTitle(s.option))}</b></p>
          <div class="scroll"><table><thead><tr><th>${esc(L('tissues'))}</th><th>Δ EQD2 (Gy)</th><th>Δ %</th></tr></thead><tbody>
          <tr><td>${esc(tr.tissue(p.tumour.name))}</td><td class="n">${tr.sg(s.tumourRange[0])} … ${tr.sg(s.tumourRange[1])}</td><td class="n">${tr.sg(s.tumourPctRange[0])} … ${tr.sg(s.tumourPctRange[1])}</td></tr>
          ${Object.keys(s.oarRanges).map((k) => `<tr><td>${esc(tr.tissue(k))}</td><td class="n">${tr.sg(s.oarRanges[k][0])} … ${tr.sg(s.oarRanges[k][1])}</td><td class="n">${tr.sg(s.oarPctRanges[k][0])} … ${tr.sg(s.oarPctRanges[k][1])}</td></tr>`).join('')}</tbody></table></div>
          <p style="margin:12px 0 6px">${esc(choiceText('Αυτόματη απόφαση RTGap','Automatic RTGap decision'))} · ${esc(L('rob_same'))} <b>${Math.round(100 * s.sameFraction)} %</b>.</p>
          <div class="scroll"><table><thead><tr><th>${esc(L('rob_dec'))}</th><th>${esc(L('rob_cases'))}</th><th>${esc(L('rob_drange'))}</th></tr></thead><tbody>${s.decisions.map((d) => `<tr><td>${esc(d.o ? tr.optTitle(d.o) : L('st_clinical_decision'))}</td><td class="n">${d.count} / ${s.n}</td><td class="n">${d.o ? tr.f2(d.dRange[0]) + '–' + tr.f2(d.dRange[1]) : '–'}</td></tr>`).join('')}</tbody></table></div></div>`;
      }
      if (m.scen && m.scen.length) {
        B.scen += `<div class="card"><h2>${esc(L('scen_title'))}</h2><p class="hint">${esc(L('scen_hint'))}</p><div class="scroll"><table><thead><tr><th>${esc(L('scen_resume'))}</th><th>${esc(L('scen_uncomp'))}</th><th>Δ ${esc(L('col_t'))}</th><th style="text-align:left">${esc(L('scen_dec'))}</th></tr></thead><tbody>
          ${m.scen.map((r) => `<tr><td class="n" style="text-align:left">${esc(tr.dshort(r.resume))}</td><td class="n">${r.nMissed} ${esc(L('fx'))} · ${tr.sgi(r.baseExt)} ${esc(L('days'))}</td>${dcell(r.baseDelta, true)}<td style="text-align:left"><span class="pill ${r.status === 'clinical_decision' ? 'c2' : r.status === 'no_action' ? 'c3' : ''}">${esc(L('st_' + r.status))}</span>${r.option && r.option.family !== 'baseline' ? `<div class="small">${esc(tr.optTitle(r.option))} · ${r.option.nNew} × ${tr.f2(r.option.d)} Gy</div>` : ''}</td></tr>`).join('')}</tbody></table></div></div>`;
      }
    }
    const repLang = state.pdfLang || state.lang;
    B.rep += `<div class="card" id="report"><h2>${esc(L('record'))}</h2>${exportContext(m)}
      <div class="fields">${fld(L('case_ref'), 'caseRef', state.caseRef, 'type="text" autocomplete="off"')}${fld(L('calc_by'), 'calcBy', state.calcBy, 'type="text"')}${fld(L('checked_by'), 'checkedBy', state.checkedBy, 'type="text"')}
        <label class="f"><span>${esc(L('pdf_lang'))}</span><select data-bind="pdfLang" id="i-pdfLang"><option value="el" ${repLang === 'el' ? 'selected' : ''}>Ελληνικά</option><option value="en" ${repLang === 'en' ? 'selected' : ''}>English</option></select></label></div>
      <div class="rowbtn"><button type="button" class="btn pri" data-act="pdf" ${needsChoice(m)?'disabled':''}>${esc(L('pdf'))}</button><button type="button" class="btn" data-act="print" ${needsChoice(m)?'disabled':''}>${esc(L('print'))}</button>${model.sel && model.p.remaining ? `<button type="button" class="btn" data-act="sheet" ${needsChoice(m)?'disabled':''}>${esc(L('sheet_btn'))}</button>` : ''}<button type="button" class="btn" data-act="json">${esc(L('json'))}</button><button type="button" class="btn" data-act="copysum" ${needsChoice(m)?'disabled':''}>${esc(L('copy_sum'))}</button><button type="button" class="btn" data-act="copy">${esc(L('copy_json'))}</button>
        <label class="btn" style="position:relative;overflow:hidden">${esc(L('import'))}<input type="file" id="imp" accept=".json,application/json" style="position:absolute;inset:0;opacity:0;cursor:pointer"></label></div>
      <p class="small" style="margin:10px 0 0">${esc(L('checksum'))}: <span class="num" style="word-break:break-all">${m.checksum}</span> · RTGap ${RT.VERSION}</p></div>`;
    B.rep += shareHtml() + savedHtml();
    const onAn = (state.ui && state.ui.tab) === 'an';
    const work = !!(B.det || B.chart || B.opts);
    const researchNote = `<div class="card research-note"><p>${choiceText('Εργαλεία για έρευνα και διερεύνηση του μοντέλου. Δεν αλλάζουν την πρόταση και δεν χρειάζονται για την απόφαση.','Tools for research and for exploring the model. They do not change the suggestion and are not needed for the decision.')}</p></div>`;
    const panes = { plan: effects(m, m.base, m.sel) + B.det + B.chart + (work ? '' : preflightHtml()), opts: B.opts + B.scen + B.map, rep: B.rep,
      an: completed || !work ? '' : !onAn ? ' ' : researchNote + '<div id="fixed-dose-card"></div>' + parameterView(m) + B.sens + (p.remaining && m.base ? mcHtml(m) : '') + preflightHtml() };
    const avail = ['plan', 'opts', 'rep', 'an'].filter((k) => panes[k]);
    let tab = (state.ui && state.ui.tab) || 'plan'; if (!avail.includes(tab)) tab = avail[0];
    if(printing&&(needsChoice(m)||document.body.classList.contains('updating-case')||Object.keys(invalid).length)){
      out.textContent=choiceText('Ελέγξτε τα στοιχεία και επιβεβαιώστε το σχήμα πριν από την εκτύπωση.',
                                 'Check inputs and confirm the schedule before printing.');
      return;
    }
    if (printing) { out.innerHTML = `<pre class="printsum">${esc(summaryText())}</pre>` + h + avail.map((k) => `<h2 class="printh">${esc(L('tab_' + k))}</h2>` + (k === 'an' ? B.sens + preflightHtml() : panes[k])).join(''); out.querySelectorAll('details[data-fold="why"]').forEach((d) => { d.open = true; }); drawChart(); drawMap(); return; }
    if (empty) h += `<details class="card" data-fold="caseTools" ${fold('caseTools')}><summary>${esc(L('case_tools'))}</summary>`;
    if (avail.length > 1) h += `<div class="tabs" role="tablist" id="tabs">${avail.map((k) => `<button type="button" role="tab" data-act="tab" data-tab="${k}"${k === 'an' ? ' class="research-tab"' : ''} aria-selected="${k === tab}">${esc(L('tab_' + k))}${k === 'opts' ? ` <span class="cnt">${dec.feasible.length}</span>` : ''}</button>`).join('')}</div>`;
    h += `<div class="pane" role="tabpanel">${panes[tab]}</div>`;
    if (empty) h += '</details>';
    out.innerHTML = '<div id="impact" tabindex="-1">'+h.slice(0,splitAt)+'</div><div id="review" tabindex="-1"><a class="return-link" href="#sec-3">'+(state.lang==='el'?'Επιστροφή στο ημερολόγιο':'Back to calendar')+'</a>'+choicePanel(m,tab)+h.slice(splitAt)+'</div>';
    drawChart(); drawMap(); updateDock();
  }
  // ---- published estimates of the time factor for the chosen site (never applied by default)
  const dpNow = () => { const t = state.tumour; if (t.rate == null || !(t.ab > 0)) return null; return t.mode === 'dp' ? t.rate : RT.dprolifFromK(t.rate, t.ab, state.model === 'lql' ? state.lqlF * t.ab : null); };
  function ptfApplied(site) {
    const dp = dpNow(), tk = state.tumour.tk == null ? 0 : state.tumour.tk;
    return (site.published_time_factors || []).find((o) => o.kickoff_days === tk && (o.dprolif_eqd2_per_day == null || (dp != null && Math.abs(o.dprolif_eqd2_per_day - dp) < 5e-4))) || null;
  }
  const axisNum = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + tr.loc(Math.abs(v));
  function ptfHtml(site) {
    const L = tr.t, list = site.published_time_factors || [], day = state.lang === 'el' ? 'ημέρα' : 'day', on = ptfApplied(site);
    if (!list.length) return site.category === 1 ? `<p class="small" style="margin:-4px 0 12px">${esc(L('ptf_none'))}</p>` : '';
    const rng = (a) => { const two = a.some((x) => Math.abs(x * 10 - Math.round(x * 10)) > 1e-9); return a.map((x) => (two ? tr.f2(x) : tr.loc(x))).join('–'); };
    const row = (o, i) => {
      const v = o.dprolif_eqd2_per_day != null ? `<b>${tr.loc(o.dprolif_eqd2_per_day)} Gy/${day}</b>${o.ci ? ` (95 % CI ${rng(o.ci)})` : ''}, ` : '';
      const k = `T<sub>k</sub> <b>${o.kickoff_days}</b> ${esc(L('days'))}${o.kickoff_ci ? ` (95 % CI ${rng(o.kickoff_ci)})` : o.kickoff_range ? ` (${rng(o.kickoff_range)})` : ''}`;
      return `<li${o === on ? ' class="on"' : ''}><span>${v}${k}${refs([o.source])}<br><span class="small">${esc(L('ptf_scope')[o.scope] || '')}</span></span><button type="button" class="btn sm" data-act="tf" data-i="${i}"${o === on ? ' disabled' : ''}>${esc(L(o === on ? 'ptf_on' : o.dprolif_eqd2_per_day != null ? 'ptf_apply' : 'ptf_apply_tk'))}</button></li>`;
    };
    return `<div class="ptf"><div class="ptf-h">${esc(L('ptf_title'))}${hbtn('ptf')}</div><ul>${list.map(row).join('')}</ul><p class="small">${esc(L('ptf_caveat'))}</p></div>`;
  }
  // ---- probabilistic analysis (Monte Carlo over the radiobiological parameters)
  let mcCache = { key: null, r: null };
  const MC_N = 2000;
  // widths of the repopulation rate and of T_k come from the published confidence interval when the applied value has one
  function mcOwn() {
    const o = ptfApplied(RT.SITES[state.site] || {}), own = {}, src = {};
    if (o && o.ci && o.ci[0] > 0) { own.repopulation = Math.log(o.ci[1] / o.ci[0]) / 3.92; src.rep = o.source; }
    if (o && o.kickoff_ci) { own.kickoff_days = (o.kickoff_ci[1] - o.kickoff_ci[0]) / 3.92; src.tk = o.source; }
    return { own, src };
  }
  function mcOptions(m) {
    const d = m.dec, list = [], add = (o, role) => { if (o && !list.some((x) => x.o === o)) list.push({ o, role }); };
    add(d.recommended || d.candidates[0], 'rec'); add(m.sel, 'sel');
    if (m.given && !m.given.rejected.length) add(m.given, 'given');
    add(m.base, 'base');
    return list;
  }
  const mcSpread = () => (state.ui && state.ui.mcSpread) || 1;
  const mcKey = (m) => m.checksum + '|' + mcSpread() + '|' + JSON.stringify(mcOwn().own) + '|' + mcOptions(m).map((x) => x.o.key + ':' + x.o.d + ':' + x.o.nNew + ':' + x.o.end).join(',');
  function mcRun() {
    const m = model; if (!m || m.error || !m.p || !m.p.remaining) return;
    const key = mcKey(m); if (mcCache.key === key) return;
    const list = mcOptions(m);
    const lit = mcOwn();
    try { mcCache = { key, r: RT.monteCarlo(m.p, list.map((x) => x.o), MC_N, 20261116, mcSpread(), lit.own), list, src: lit.src }; } catch (e) { mcCache = { key, r: null, list }; }
    const box = $('#mcbox'); if (box) box.innerHTML = mcInner(m);
  }
  function mcInner(m) {
    const L = tr.t, c = mcCache;
    if (c.key !== mcKey(m)) { setTimeout(mcRun, 40); return `<p class="small">${esc(L('mc_wait'))}</p>`; }
    if (!c.r) return `<p class="small">—</p>`;
    const r = c.r, p = m.p, res = r.res, cc = p.c;
    const tolT = cc.max_tumour_deficit_pct != null ? cc.max_tumour_deficit_pct : 1, tolL = cc.max_late_increase_pct != null ? cc.max_late_increase_pct : 3;
    const qt = (a, f) => { const s2 = Float64Array.from(a).sort(), x = f * (s2.length - 1), k = Math.floor(x); return s2[k] + (x - k) * (s2[Math.min(k + 1, s2.length - 1)] - s2[k]); };
    const frac = (fn) => { let k = 0; for (let i = 0; i < r.n; i++) if (fn(i)) k++; return k / r.n; };
    const pc = (x) => (x > 0.995 ? '> 99' : x < 0.005 ? '< 1' : String(Math.round(100 * x))) + ' %';
    const name = (x) => tr.optTitle(x.o), role = (x) => {
      if(x.o === m.sel && (m.explicit || needsChoice(m)))return viewLabel(m);
      if(x.role==='rec' && !m.dec.recommended)return choiceText('Υποψήφιο','Candidate');
      return L('mc_role_' + x.role);
    };
    // interval plot: one row per schedule, median dot, 25–75 % bar, 5–95 % whisker
    const plot = (get, unit, title, goodHigh) => {
      const rows = res.map((x, i) => { const a = get(x); return { x: c.list[i], q: [qt(a, 0.05), qt(a, 0.25), qt(a, 0.5), qt(a, 0.75), qt(a, 0.95)] }; });
      let lo = Math.min(0, ...rows.map((w) => w.q[0])), hi = Math.max(0, ...rows.map((w) => w.q[4]));
      if (hi - lo < 1e-6) { lo -= 1; hi += 1; }
      const pad = 0.08 * (hi - lo); lo -= pad; hi += pad;
      const W = 600, LW = 215, RH = 30, H = rows.length * RH + 34, X = (v) => LW + (v - lo) / (hi - lo) * (W - LW - 14);
      const step = (() => { const raw = (hi - lo) / 5, e = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / e; return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * e; })();
      let g = '';
      for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) { const vv = Math.abs(v) < 1e-9 ? 0 : v; g += `<line x1="${X(vv).toFixed(1)}" x2="${X(vv).toFixed(1)}" y1="4" y2="${H - 26}" class="${vv === 0 ? 'mc-zero' : 'mc-grid'}"/><text x="${X(vv).toFixed(1)}" y="${H - 12}" class="mc-tick" text-anchor="middle">${axisNum(+vv.toFixed(2))}</text>`; }
      rows.forEach((w, i) => {
        const y = 4 + i * RH + RH / 2, lab = name(w.x), short = lab.length > 34 ? lab.slice(0, 33) + '…' : lab;
        const tip = `${lab}: ${L('mc_median')} ${tr.sg(w.q[2])}${unit}, 5–95 % ${tr.sg(w.q[0])} … ${tr.sg(w.q[4])}${unit}`;
        g += `<g class="mc-row${w.x.role === 'sel' || (w.x.o === m.sel) ? ' on' : ''}"><title>${esc(tip)}</title><rect x="0" y="${y - RH / 2}" width="${W}" height="${RH}" fill="transparent"/>
          <text x="${LW - 10}" y="${y - 2}" text-anchor="end" class="mc-lab">${esc(short)}</text><text x="${LW - 10}" y="${y + 10}" text-anchor="end" class="mc-sub">${esc(role(w.x))}</text>
          <line x1="${X(w.q[0]).toFixed(1)}" x2="${X(w.q[4]).toFixed(1)}" y1="${y}" y2="${y}" class="mc-wh"/><rect x="${X(w.q[1]).toFixed(1)}" y="${y - 5}" width="${Math.max(2, X(w.q[3]) - X(w.q[1])).toFixed(1)}" height="10" rx="4" class="mc-box"/>
          <circle cx="${X(w.q[2]).toFixed(1)}" cy="${y}" r="5" class="mc-dot"/></g>`;
      });
      return `<figure class="mc-fig"><figcaption>${esc(title)} <span class="small">· ${esc(L(goodHigh ? 'mc_right' : 'mc_left'))}</span></figcaption><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}">${g}</svg></figure>`;
    };
    let h = plot((x) => x.tumour, ' Gy', 'Δ ' + (p.rx.multilevel ? p.tumour.name : L('col_t')) + ' (Gy EQD2)', true);
    if (r.hasOar) h += plot((x) => x.late, ' %', L('mc_late') + ' (%)', false);
    h += `<div class="legend" style="margin:2px 0 10px"><span><svg width="34" height="12" aria-hidden="true"><line x1="1" x2="33" y1="6" y2="6" class="mc-wh"/><rect x="9" y="1" width="16" height="10" rx="4" class="mc-box"/><circle cx="17" cy="6" r="4" class="mc-dot"/></svg> ${esc(L('mc_legend'))}</span></div>`;
    h += `<div class="scroll"><table><thead><tr><th>${esc(L('col_option'))}</th><th>Δ ${esc(L('col_t'))} (Gy)</th><th>${esc(L('mc_pT').replace('{x}', tolT))}</th>${r.hasOar ? `<th>${esc(L('mc_late'))} (%)</th><th>${esc(L('mc_pL').replace('{x}', tolL))}</th><th>${esc(L('mc_both'))}</th>` : ''}</tr></thead><tbody>` +
      res.map((x, i) => `<tr${c.list[i].o === m.sel ? ' class="sel"' : ''}><td class="t">${esc(name(c.list[i]))}<br><span class="small">${esc(role(c.list[i]))}</span></td><td class="n">${tr.sg(x.tq[1])} <span class="small">[${tr.sg(x.tq[0])} … ${tr.sg(x.tq[2])}]</span></td><td class="n">${pc(frac((k) => x.tumourPct[k] >= -tolT))}</td>${r.hasOar ? `<td class="n">${tr.sg(x.lq[1])} <span class="small">[${tr.sg(x.lq[0])} … ${tr.sg(x.lq[2])}]</span></td><td class="n">${pc(frac((k) => x.late[k] <= tolL))}</td><td class="n"><b>${pc(frac((k) => x.tumourPct[k] >= -tolT && x.late[k] <= tolL))}</b></td>` : ''}</tr>`).join('') + '</tbody></table></div>';
    // pairwise: the selected schedule against the suggestion, or against no compensation
    const iS = c.list.findIndex((x) => x.o === m.sel), iR = c.list.findIndex((x, k) => k !== iS && (x.role === 'rec' || x.role === 'given')), iB = c.list.findIndex((x) => x.role === 'base');
    const pair = (a, b) => { const A = res[a], Bq = res[b]; return `<li>${esc(L('mc_pair').replace('{a}', name(c.list[a])).replace('{b}', name(c.list[b])))}: ${esc(L('mc_pair_t'))} <b>${pc(frac((k) => A.tumour[k] > Bq.tumour[k] + 1e-9))}</b>${r.hasOar ? `, ${esc(L('mc_pair_l'))} <b>${pc(frac((k) => A.late[k] < Bq.late[k] - 1e-9))}</b>` : ''}.</li>`; };
    const same = (a, b) => { for (let k = 0; k < r.n; k++) if (Math.abs(res[a].tumour[k] - res[b].tumour[k]) > 1e-3 || Math.abs(res[a].late[k] - res[b].late[k]) > 1e-3) return false; return true; };
    const pairs = []; if (iS >= 0 && iR >= 0 && !same(iS, iR)) pairs.push(pair(iS, iR)); if (iS >= 0 && iB >= 0 && iB !== iS) pairs.push(pair(iS, iB));
    if (pairs.length) h += `<ul class="mc-pairs">${pairs.join('')}</ul>`;
    const sd = r.sd, sp = r.spread, f = (v) => '×/÷ ' + tr.f2(Math.exp(1.645 * v * sp)), src = c.src || {};
    const tag = (id) => (id ? ` <span class="mc-lit">${esc(L('mc_pub'))}${refs([id])}</span>` : ` <span class="mc-asm">${esc(L('mc_asm'))}</span>`);
    const pm = Math.round(100 * 1.96 * 0.5 / Math.sqrt(r.n));
    h += `<p class="small" style="margin:8px 0 0">${esc(L('mc_assume'))}</p><ul class="mc-widths small"><li>α/β ${esc(L('col_t'))} ${f(sd.tumour_alpha_beta)}${tag(null)}</li>${r.time ? `<li>${esc(L('mc_rep'))} ${f(sd.repopulation)}${tag(src.rep)}</li><li>T<sub>k</sub> ± ${(1.645 * sd.kickoff_days * sp).toFixed(0)} ${esc(L('days'))}${tag(src.tk)}</li>` : ''}<li>α/β ${esc(L('mc_late_s'))} ${f(sd.late_alpha_beta)}${tag(null)}</li></ul>
      <p class="small" style="margin:6px 0 0">${esc(L('mc_90n'))} ${esc(L('mc_why'))}${refs(['VANL18'])} ${esc(L('mc_prec').replace('{n}', r.n).replace('{x}', pm))} ${esc(L('mc_caveat'))}</p>`;
    return h;
  }
  function mcHtml(m) {
    if (!m.p.remaining || !m.dec || !mcOptions(m).length) return '';
    const L = tr.t, sp = mcSpread();
    return `<div class="card" id="mc"><h2>${esc(L('mc_title'))}${hbtn('mc')}</h2><p class="hint">${esc(L('mc_sub').replace('{n}', MC_N))}</p>
      <div class="mc-ctl"><span class="small">${esc(L('mc_spread'))}</span><div class="seg lite" role="group" aria-label="${esc(L('mc_spread'))}">${[[0.5, 'mc_s1'], [1, 'mc_s2'], [1.5, 'mc_s3']].map(([v, k]) => `<button type="button" data-act="mc-spread" data-v="${v}" aria-pressed="${sp === v}">${esc(L(k))}</button>`).join('')}</div></div>
      <div id="mcbox">${mcInner(m)}</div></div>`;
  }
  // ---- before the start: closed days inside the course, and what another start day would change
  function preflight() {
    const L0 = toCase(state), rows = [];
    const mk = (start, ideal) => {
      const c = JSON.parse(JSON.stringify(L0)); c.prescription.start = start; c.gap = {}; delete c.custom_options; delete c.scenarios;
      if (ideal) { c.prescription.holidays = false; delete c.prescription.closed_dates; }
      return RT.plannerFromCase(c, {});
    };
    let d = RT.parseDate(state.start), guard = 0;
    const p00 = mk(state.start, false);
    while (rows.length < 8 && guard++ < 40) {
      if (RT.isRegular(p00, d) || d === RT.parseDate(state.start)) {
        try {
          const p = mk(RT.iso(d), false), q = mk(RT.iso(d), true), closed = [];
          for (let x = p.rx.start; x <= p.plannedEnd; x++) if (p.rx.closed.has(x) && q.rx.weekdays.includes(RT.weekday(x)) && !p.fixed.some((f) => f.day === x)) closed.push(x);
          rows.push({ start: d, end: p.plannedEnd, T: p.plannedEnd - p.rx.start, ext: (p.plannedEnd - p.rx.start) - (q.plannedEnd - q.rx.start), closed, names: p.rx.holidayNames || new Map(), dT: p.plannedTumour - q.plannedTumour, rules: p.rules, hasTime: RT.hasTime(p.tumour) });
        } catch (e) { /* skip a start day that cannot be planned */ }
      }
      d++;
    }
    if (!rows.length) return null;
    const best = rows.reduce((a, r) => (r.ext < a.ext ? r : a), rows[0]), cur = rows[0];
    let comp = null;
    if (cur.closed.length) {
      try {
        const c = JSON.parse(JSON.stringify(L0)); c.gap = { missed_dates: cur.closed.map(RT.iso), unavailable_dates: cur.closed.map(RT.iso), cause: 'holiday' };
        c.prescription.holidays = false; delete c.prescription.closed_dates; delete c.custom_options; delete c.scenarios;
        const p = RT.plannerFromCase(c, {}); comp = { p, dec: RT.decide(p) };
      } catch (e) { comp = null; }
    }
    return { rows, best, cur, comp };
  }
  function preflightHtml() {
    const L = tr.t; let r;
    try { r = preflight(); } catch (e) { r = null; }
    if (!r) return '';
    const { rows, best, cur, comp } = r, mx = cur.rules.max != null ? cur.rules.max : 0;
    const nm = (x, row) => tr.dshort(x) + (row.names.get(x) ? ' ' + tr.hol(row.names.get(x)) : '');
    let h = `<div class="card" id="preflight"><h2>${esc(L('pre_title'))} ${refs(['RCR19'])}</h2><p class="hint">${esc(L('pre_hint'))}</p>`;
    h += cur.closed.length ? `<div class="warnbox"><b>${cur.closed.length} ${esc(L(cur.closed.length === 1 ? 'pre_closed1' : 'pre_closed'))}</b>: ${esc(cur.closed.map((x) => nm(x, cur)).join(' · '))}. ${esc(L(cur.closed.length === 1 ? 'pre_cost1' : 'pre_cost'))} <b>${tr.sgi(cur.ext)} ${esc(L('days'))}</b>${cur.hasTime ? `, ${esc(L('col_t'))} <b>${tr.sg(cur.dT)} Gy</b> EQD2` : ''}.${cur.rules.category === 1 && cur.ext > mx ? ' ' + esc(L('pre_cat1')) : ''}</div>` : `<p><b>${esc(L('pre_clear'))}</b></p>`;
    if (comp) h += `<p style="margin:8px 0"><span class="small">${esc(L('pre_comp'))}</span><br><b>${esc(tr.head(comp.dec.head))}</b>${comp.dec.recommended && comp.dec.recommended.family !== 'baseline' ? `<br><span class="small num">${esc(tr.optShort(comp.dec.recommended))}</span>` : ''}</p>`;
    h += `<div class="scroll"><table><thead><tr><th style="text-align:left">${esc(L('pre_start'))}</th><th>${esc(L('ends'))}</th><th>T</th><th>${esc(L('pre_ncl'))}</th><th>${esc(L('kpi_ext'))}</th><th>Δ ${esc(L('col_t'))}</th><th></th></tr></thead><tbody>` +
      rows.map((x, i) => `<tr class="${x === best && best.ext < cur.ext ? 'best' : ''}"><td style="text-align:left">${esc(tr.date(x.start))}${i === 0 ? ` <span class="pill plain">${esc(L('pre_now'))}</span>` : ''}${x === best && best.ext < cur.ext ? ` <span class="pill c3">${esc(L('pre_best'))}</span>` : ''}</td><td class="n">${esc(tr.dshort(x.end))}</td><td class="n">${x.T}</td><td class="n" title="${esc(x.closed.map((y) => nm(y, x)).join(', '))}">${x.closed.length}</td><td class="n ${x.ext > mx ? 'neg' : ''}">${tr.sgi(x.ext)}</td>${x.hasTime ? dcell(x.dT) : '<td class="n">–</td>'}<td>${i ? `<button type="button" class="btn sm" data-act="pre-start" data-d="${RT.iso(x.start)}">${esc(L('pre_use'))}</button>` : ''}</td></tr>`).join('') + `</tbody></table></div><p class="small" style="margin:8px 0 0">${esc(L('pre_note'))}</p></div>`;
    return h;
  }
  // ---- two schedules side by side
  function effects(m, a, b, pair = false) {
    return window.RTEffects.render(m, a, b, pair, { lang: state.lang, tr: {...tr,t:k=>k==='sel_end'?viewLabel(m):tr.t(k)}, title: pair || printing, esc, hasTime: RT.hasTime });
  }
  function compareHtml(m) {
    const L = tr.t, p = m.p, dec = m.dec, all = dec.feasible.concat(dec.rejected); if (all.length < 2) return '';
    const ui = state.ui || {}, base = all.find((o) => o.family === 'baseline');
    let A = all.find((o) => o.key === ui.cmpA) || m.sel || dec.feasible[0] || all[0];
    let B = all.find((o) => o.key === ui.cmpB) || (base && base !== A ? base : all.find((o) => o !== A));
    if (B === A) B = all.find((o) => o !== A);
    const excl = (o) => dec.rejected.includes(o);
    const sel = (id, cur) => `<select id="${id}" aria-label="${id === 'cmp-a' ? 'A' : 'B'}">${all.map((o) => `<option value="${esc(o.key)}" ${o === cur ? 'selected' : ''}>${excl(o) ? '✗ ' : ''}${esc(tr.optTitle(o))}</option>`).join('')}</select>`;
    // Highlight differences without ranking tissues.
    const rows = [
      [L('remaining'), o => p.rx.multilevel ? o.nNew+' '+L('fx') : o.nNew+' × '+tr.f2(o.d)+' Gy'],
      [L('ends'), o => tr.dshort(o.end)],
      [L('kpi_ext')+' ('+L('days')+')', o => tr.sgi(o.ext)],
      [L('cmp_wkend'), o => String(o.nSat + o.nSun)],
      [L('cmp_bid'), o => String(o.nBid)],
      [(p.rx.multilevel ? p.tumour.name : L('col_t'))+' · Δ EQD2 (Gy)', o => tr.sg(o.tumour.delta)],
      ...A.levels.map((r,i) => [tr.tissue(r.name)+' · Δ EQD2 (Gy)', o => tr.sg(o.levels[i].delta)]),
      ...A.oars.map((r,i) => [tr.tissue(r.name)+' · Δ %', o => tr.sg(o.oars[i].deltaPct)]),
      [L('acute_row')+' · Δ %', o => tr.sg(o.weeklyInc)],
      [L('cmp_warn'), o => String(o.warnings.length + o.rejected.length)]
    ];
    const body=rows.map(([lab,txt])=>{
      const a=txt(A),b=txt(B);
      return `<tr class="${a!==b?'diff-value':''}"><td>${esc(lab)}</td><td class="n">${esc(a)}</td><td class="n">${esc(b)}</td></tr>`;
    }).join('');
    const col = (o, tag) => `<div class="cmpcol"><div class="cmphead"><span class="cmptag ${tag === 'A' ? 'a' : 'b'}">${tag}</span><b>${esc(tr.optTitle(o))}</b></div>
      <p class="small" style="margin:2px 0 6px">${esc(choiceSummary(m,o))}${excl(o) ? ` · <span class="neg">${esc(L('cmp_excl'))}: ${esc(o.rejected.map((w) => tr.reason(w)).join('; '))}</span>` : ''}</p>
      ${calendarHtml(p, o, false)}
      ${excl(o) ? '' : `<button type="button" class="btn sm ${m.sel === o ? '' : 'pri'}" data-opt="${esc(o.key)}">${esc(m.explicit && m.sel === o ? L('cmp_selected') : L('cmp_use'))}</button>`}</div>`;
    return `<details class="card" id="compare" data-fold="compare" ${printing ? 'open' : fold('compare')}><summary>${esc(L('cmp_title'))}</summary><p class="hint">${choiceText('Η σύγκριση δεν αλλάζει το επιλεγμένο σχήμα. Με χρώμα φαίνονται οι διαφορές.','Comparing leaves your selection unchanged. Shading indicates differences.')}</p>
      <div class="cmppick"><label><span class="cmptag a">A</span>${sel('cmp-a', A)}${compareRole(m,A)}</label><button type="button" class="btn sm" data-act="cmp-swap" aria-label="${choiceText('Εναλλαγή Α και Β','Swap A and B')}">⇄</button><label><span class="cmptag b">B</span>${sel('cmp-b', B)}${compareRole(m,B)}</label></div>${effects(m,A,B,true)}${changeTable(m,A,B)}
      <div class="scroll"><table class="cmptable"><thead><tr><th></th><th><span class="cmptag a">A</span></th><th><span class="cmptag b">B</span></th></tr></thead><tbody>${body}</tbody></table></div>
      <div class="cmpgrid">${col(A, 'A')}${col(B, 'B')}</div></details>`;
  }
  function extensionClass(p, option) {
    return option.ext > (p.rules.max ?? 0) ? 'bad' : (option.ext > (p.rules.ideal || 0) ? 'warn' : 'ok');
  }
  function kpiHtml(m, brief = false) {
    const p = m.p, L = tr.t, b = m.base, o = m.sel;
    if (!b || !p.remaining) return '';
    const nMiss = p.interruptions.reduce((a, x) => a + x[2], 0), same = !o || o === b;
    const cls = (bad) => (bad ? 'bad' : 'ok');
    const pair = (x0, x1, fmt, unit) => same ? `<b>${fmt(x0)}</b> ${unit}` : `<s>${fmt(x0)}</s> <span class="arr">→</span> <b>${fmt(x1)}</b> ${unit}`;
    const mx = p.rules.max != null ? p.rules.max : 0, cur = o || b;
    const late = cur.oars.length ? cur.oars.reduce((a, r) => r.deltaPct > a.deltaPct ? r : a) : null;
    const factor = RT.referenceFactor(p.tumour.ab, RT.lqlDt(p.tumour));
    const tiles = [
      [L('delta_tum_bed'), pair(b.tumour.delta * factor, cur.tumour.delta * factor, tr.sg, 'Gy<sub>' + esc(p.tumour.ab) + '</sub>'), tr.sg(cur.tumour.delta) + ' Gy · ' + (RT.hasTime(p.tumour) ? L('eq_time') : 'EQD2'), cls(cur.tumour.deltaPct < -1)],
      [L('kpi_missed'), `<b>${nMiss}</b> ${esc(L('fx'))}`, p.remaining + ' ' + L('kpi_left') + (p.doseErrors.length ? ' · ' + p.doseErrors.length + ' ' + L('lg_err') : ''), nMiss || p.doseErrors.length ? 'warn' : 'ok'],
      [L('kpi_ext'), pair(b.ext, cur.ext, tr.sgi, esc(L('days'))), L('allowance') + ' ≤ ' + mx + ' ' + L('days'), extensionClass(p, cur)],
    ];
    if (late) tiles.push([L('kpi_late'), `<b>${tr.sg(late.deltaPct)}</b> %`, tr.tissue(late.name) + ' · ' + tr.sg(late.delta) + ' Gy', late.deltaPct > 5 ? 'bad' : (late.deltaPct > 1 ? 'warn' : 'ok')]);
    if(brief){
      const fmt=n=>tr.sg(n,2).replace('±','').replace('.',state.lang==='el'?',':'.');
      const cell=(before,after)=> (same?'':'<span>'+fmt(before)+'</span>')+'<b>'+fmt(after)+'</b>';
      const label=choiceText('Δ από πλάνο','Δ from plan');
      const heading='<div class="strip-line basis"><strong>'+label+'</strong>'+(same?'':'<span>'+esc(L('no_comp'))+'</span>')+'<b>'+esc(same?L('no_comp'):viewLabel(m))+'</b></div>';
      const metric=(title,x,y)=>'<div class="strip-line"><span>'+esc(title)+'</span>'+cell(x,y)+'</div>';
      const tumour='<div class="kpi '+tiles[0][3]+'"><strong>'+esc(p.rx.multilevel?p.tumour.name:choiceText('Όγκος','Tumour'))+'</strong>'+
        metric('BED (Gy)',b.tumour.delta*factor,cur.tumour.delta*factor)+
        metric((RT.hasTime(p.tumour)?L('eq_time'):'EQD2')+' (Gy)',b.tumour.delta,cur.tumour.delta)+'</div>';
      let tissue='';
      if(late){
        const prev=b.oars[cur.oars.indexOf(late)];
        tissue='<div class="kpi '+tiles[3][3]+'"><strong>'+esc(L('kpi_late'))+' · '+esc(tr.tissue(late.name))+'</strong>'+
          metric('EQD2 (Gy)',prev.delta,late.delta)+metric('EQD2 (%)',prev.deltaPct,late.deltaPct)+'</div>';
      }
      return '<div class="result-strip'+(same?' single':'')+'">'+heading+'<div class="kpis">'+tumour+tissue+'</div></div>';
    }
    return `<div class="kpis">${tiles.map(([k,v,sub,c])=>`<div class="kpi ${c}"><span class="k">${esc(k)}</span><span class="v">${v}</span><span class="s">${esc(sub)}</span></div>`).join('')}</div>`;

  }
  // ---- share link and cases saved on this device
  const CKEY = 'rtgap.cases';
  const loadCases = () => { try { const a = JSON.parse(localStorage.getItem(CKEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
  const storeCases = (a) => { try { localStorage.setItem(CKEY, JSON.stringify(a.slice(0, 400))); return true; } catch (e) { return false; } };
  const b64e = (str) => btoa(unescape(encodeURIComponent(str))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const b64d = (str) => decodeURIComponent(escape(atob(str.replace(/-/g, '+').replace(/_/g, '/'))));
  function shareUrl() {
    const c = toCase(state); delete c.title; delete c.audit;       // no free text that could identify a patient
    let base = 'https://konsvasilopoulos.github.io/RTGap/';
    try { if (/github\.io$|^localhost$|^127\./.test(location.hostname) || location.protocol === 'file:') base = location.href.split('#')[0]; } catch (e) { /* keep canonical */ }
    return base + '#c=' + b64e(JSON.stringify(c));
  }
  function shareHtml() {
    const L = tr.t;
    return `<div class="card"><h2>${esc(L('share_title'))}</h2><p class="hint">${esc(L('share_hint'))}</p><div class="rowbtn" style="margin-top:0"><button type="button" class="btn" data-act="share">${esc(L('share_btn'))}</button></div></div>`;
  }
  function writeCase(label, keepBoth) {
    if (Object.keys(invalid).length || (model && model.error)) return { error: 'save_invalid' };
    const base = (label.trim() || (tr.siteName(state.site, RT.SITES[state.site]) + ' ' + state.start)).slice(0, 80);
    try {
      const list = JSON.parse(localStorage.getItem(CKEY) || '[]');
      if (!Array.isArray(list)) return { error: 'save_storage' };
      let name = base;
      if (keepBoth) {
        for (let i = 2; list.some(c => c.name === name); i++) {
          const suffix = ' (' + i + ')';
          name = base.slice(0, 80 - suffix.length) + suffix;
        }
      }
      const rest = list.filter(c => c.name !== name);
      if (rest.length >= 400) return { error: 'save_storage' };
      rest.unshift({ name, when: new Date().toISOString().slice(0, 10), sum: tr.siteName(state.site, RT.SITES[state.site]), state });
      return storeCases(rest) ? { name } : { error: 'save_storage' };
    } catch (e) { return { error: 'save_storage' }; }
  }
  function openCaseDialog(reset) {
    const dlg = $('#case-dialog'), L = tr.t;
    dlg.dataset.reset = reset ? '1' : '0';
    const list = reset ? [] : loadCases();
    dlg.innerHTML = `<h2 id="case-dialog-title">${esc(L(reset ? 'reset_prompt' : 'case_files'))}</h2>
      <p>${esc(L('case_use'))}</p><label class="f"><span>${esc(L('saved_name'))}</span><input id="dialog-case-name" maxlength="80" autocomplete="off" value="${esc(($('#save-name') && $('#save-name').value) || state.caseRef || '')}"></label>
      <p id="case-save-error" role="alert"></p><div class="rowbtn"><button class="btn pri" type="button" data-act="dialog-save">${esc(L(reset ? 'save_new' : 'save_local'))}</button>
      ${reset ? `<button class="btn" type="button" data-act="discard-case">${esc(L('discard_new'))}</button>` : ''}
      <button class="btn" type="button" data-act="cancel-case">${esc(L('cancel_case'))}</button></div>
      ${reset ? '' : `<h3>${esc(L('saved_title'))}</h3>${list.length ? `<ul class="saved">${list.map((c,i) => `<li><button class="linkbtn" type="button" data-act="case-load" data-i="${i}">${esc(c.name)}</button><span>${esc(c.when)}</span></li>`).join('')}</ul>` : esc(L('saved_none'))}`}`;
    dlg.showModal(); $('#dialog-case-name').focus();
  }
  function savedHtml() {
    const L = tr.t, list = loadCases();
    return `<div class="card"><h2>${esc(L('saved_title'))}</h2><p class="hint">${esc(L('saved_hint'))}</p>
      <div class="rowbtn" style="margin:0 0 10px"><button type="button" class="btn sm" data-act="backup">${esc(L('bk_save'))}</button><label class="btn sm" style="position:relative;overflow:hidden">${esc(L('bk_load'))}<input type="file" id="bk-imp" accept=".json,application/json" style="position:absolute;inset:0;opacity:0;cursor:pointer"></label></div>
      <div class="savebar"><input type="text" id="save-name" placeholder="${esc(L('saved_name'))}" value="${esc(state.caseRef || '')}" autocomplete="off"><button type="button" class="btn pri" data-act="case-save">${esc(L('saved_save'))}</button></div>
      ${list.length ? `<ul class="saved">${list.map((c, i) => `<li><button type="button" class="linkbtn" data-act="case-load" data-i="${i}">${esc(c.name)}</button><span class="small">${esc(c.when)} · ${esc(c.sum || '')}</span><button type="button" class="btn x" data-act="case-del" data-i="${i}" aria-label="${esc(L('remove'))}">✕</button></li>`).join('')}</ul>` : `<p class="small" style="margin:10px 0 0">${esc(L('saved_none'))}</p>`}</div>`;
  }
  function summaryText() {
    const m = model, p = m.p, L = tr.t, o = m.sel, lines = [];
    lines.push('RTGap ' + RT.VERSION + ' — ' + L('rep_title') + (state.caseRef ? ' — ' + state.caseRef : ''));
    lines.push(L('s_site') + ': ' + tr.siteName(p.siteId, p.site) + (p.rules.category ? ' (RCR ' + p.rules.category + ')' : ''));
    lines.push(L('missed_n') + ': ' + (p.missed.length ? p.missed.map(tr.dshort).join(', ') : '–') + (p.rules.gapCause ? ' · ' + L('cause_' + p.rules.gapCause) : ''));
    if (p.doseErrors.length) lines.push(L('err_title') + ': ' + p.doseErrors.map((e) => tr.dshort(e.day) + (e.slot === 1 ? ' · BID 2' : '') + ' ' + tr.f2(e.actual) + ' Gy (' + L('planned_c').toLowerCase() + ' ' + tr.f2(e.intended) + ')').join(', '));
    if (p.planChange) lines.push(L('pc_title') + ': ' + tr.dshort(p.planChange.from) + ', ' + p.planChange.n + ' × ' + p.planChange.d + ' Gy');
    lines.push(L('guid_label') + ': ' + L('guid_' + (p.rules.guidance || 'rcr2019')));
    lines.push(L('st_' + m.dec.status) + ': ' + tr.head(m.dec.head));
    if (m.dec.status === 'completed_deviation') lines.push(...m.dec.trace.map(tr.trace));
    if (m.given && m.given.rejected.length) lines.push(L('given_excluded'), ...m.given.rejected.map(tr.reason));
    if (o && p.remaining) {
      lines.push(viewLabel(m)+' · '+tr.optTitle(o),...tr.criteria(p,o),'Report ID · '+m.report.id.slice(0,16));
      if(needsChoice(m))lines.push(choiceText('Εκκρεμεί επιβεβαίωση σχήματος','Schedule confirmation pending'));
      if(m.dec.recommended && o!==m.dec.recommended)lines.push(choiceText('Πρόταση RTGap','RTGap suggestion')+' · '+tr.optTitle(m.dec.recommended));
      lines.push(L('remaining') + ': ' + choiceSummary(m,o));
      lines.push('Δ EQD2: ' + [o.tumour].concat(o.levels, o.oars).map((r) => tr.tissue(r.name) + ' ' + tr.sg(r.delta) + ' Gy').join(', ') + ' · ' + L('acute_row') + ' ' + tr.sg(o.weeklyInc) + ' %');
      for (const w of o.warnings) lines.push('• ' + tr.reason(w));
    }
    lines.push(L('checksum') + ' ' + m.checksum.slice(0, 16) + '…');
    return lines.join('\n');
  }
  function updateDock() {
    const d = $('#dock'); if (!d) return;
    const m = model;
    d.innerHTML = m.error ? `<b>${esc(tr.t('st_error'))}</b><span>${esc(tr.issue(m.error[0]))}</span>` : `<b>${esc(tr.t('st_' + m.dec.status))}</b><span>↑ ${esc(choiceText('Πίσω στην πρόταση','Back to the suggestion'))}</span>`;
  }

  // ------------------------------------------------------------------ chart
  function drawChart() {
    const cv = $('#chart'); if (!cv || !model || model.error) return;
    const m = model, p = m.p, css = getComputedStyle(document.documentElement), col = (n) => css.getPropertyValue(n).trim();
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const plannedTL = RT.timeline(p, p.plannedCourse), baseTL = RT.timeline(p, m.base.course), selTL = m.sel && m.sel !== m.base ? RT.timeline(p, m.sel.course) : null;
    const gapStart = p.missed.length ? p.missed[0] : p.resume, x0 = Math.max(p.rx.start, gapStart - 12);
    let x1 = Math.max(p.plannedEnd, m.base.end, m.sel ? m.sel.end : 0) + 1;
    const vis = (tl) => tl.filter((q) => q.day >= x0);
    const allY = vis(plannedTL).concat(vis(baseTL), selTL ? vis(selTL) : []).map((q) => q.y);
    let y0 = Math.min(...allY), y1 = Math.max(...allY); const pad = Math.max(1, (y1 - y0) * 0.12); y0 = Math.floor(y0 - pad); y1 = Math.ceil(y1 + pad);
    const ml = 44, mr = 54, mt = 14, mb = 30, X = (d) => ml + (d - x0) / (x1 - x0) * (W - ml - mr), Y = (v) => mt + (1 - (v - y0) / (y1 - y0)) * (H - mt - mb);
    g.font = '11px ' + col('--f-num'); g.textBaseline = 'middle';
    // gap shading
    g.fillStyle = col('--bad-soft');
    for (const [a0, b0] of p.interruptions) {
      const nxt = p.delivered.find((f) => f.day > b0), e0 = nxt ? nxt.day : p.resume, xa = X(Math.max(x0, a0 - 0.5)), xb = X(Math.max(x0, e0 - 0.5));
      if (xb > xa) g.fillRect(xa, mt, xb - xa, H - mt - mb);
    }
    // grid
    const step = (y1 - y0) > 30 ? 10 : (y1 - y0) > 12 ? 5 : 2;
    g.strokeStyle = col('--line'); g.fillStyle = col('--muted'); g.lineWidth = 1; g.textAlign = 'right';
    for (let v = Math.ceil(y0 / step) * step; v <= y1; v += step) { g.beginPath(); g.moveTo(ml, Y(v)); g.lineTo(W - mr, Y(v)); g.stroke(); g.fillText(v, ml - 6, Y(v)); }
    g.textAlign = 'center';
    for (let d = x0; d <= x1; d++) if (RT.weekday(d) === 0) { const q = RT.ymd(d); g.fillText(q.d + '/' + q.m, X(d), H - mb + 12); g.beginPath(); g.moveTo(X(d), H - mb); g.lineTo(X(d), H - mb + 4); g.stroke(); }
    g.save(); g.translate(12, mt + (H - mt - mb) / 2); g.rotate(-Math.PI / 2); g.fillText(tr.t('ch_gy'), 0, 0); g.restore();
    // kick-off
    if (RT.hasTime(p.tumour)) { const tk = p.rx.start + p.tumour.tk; if (tk > x0 && tk < x1) { g.setLineDash([4, 4]); g.strokeStyle = col('--muted'); g.beginPath(); g.moveTo(X(tk), mt); g.lineTo(X(tk), H - mb); g.stroke(); g.setLineDash([]); g.textAlign = 'left'; g.fillText('Tk', X(tk) + 4, H - mb - 8); } }
    const line = (tl, color, width, dash) => {
      const v = vis(tl); if (!v.length) return;
      g.strokeStyle = color; g.lineWidth = width; g.setLineDash(dash || []); g.beginPath();
      v.forEach((q, i) => { if (i === 0) g.moveTo(X(q.day), Y(q.y)); else g.lineTo(X(q.day), Y(q.y)); });
      g.stroke(); g.setLineDash([]);
      const e = v[v.length - 1]; g.fillStyle = color; g.beginPath(); g.arc(X(e.day), Y(e.y), 3.5, 0, 6.3); g.fill();
      return e;
    };
    const ends = [];
    ends.push([line(plannedTL, col('--muted'), 1.5, [5, 4]), col('--muted')]);
    ends.push([line(baseTL, col('--bad'), 2), col('--bad')]);
    if (selTL) ends.push([line(selTL, col('--accent'), 2.5), col('--accent')]);
    // end labels, spread vertically
    g.textAlign = 'left'; const used = [];
    ends.filter((e) => e[0]).sort((a, b) => a[0].y - b[0].y).forEach(([e, c]) => { let yy = Y(e.y); for (const u of used) if (Math.abs(u - yy) < 12) yy = u - 12; used.push(yy); g.fillStyle = c; g.fillText(tr.f1(e.y), Math.min(X(e.day) + 7, W - mr + 6), yy); });
  }

  let mapPts = [];
  function drawMap() {
    const cv = $('#map'); mapPts = []; if (!cv || !model || model.error) return;
    const m = model, css = getComputedStyle(document.documentElement), col = (n) => css.getPropertyValue(n).trim();
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const all = m.dec.feasible.map((o, i) => ({ o, i: i + 1, f: true })).concat(m.dec.rejected.map((o) => ({ o, f: false })));
    const xs = all.map((q) => q.o.oars[0].deltaPct), ys = all.map((q) => q.o.tumour.deltaPct);
    const xmin = Math.min(0, ...xs), xmax = Math.max(1, ...xs), ymin = Math.min(-1, ...ys), ymax = Math.max(0.5, ...ys);
    const px = (xmax - xmin) * 0.1, py = (ymax - ymin) * 0.12, x0 = xmin - px, x1 = xmax + px, y0 = ymin - py, y1 = ymax + py;
    const ml = 46, mr = 14, mt = 12, mb = 34, X = (v) => ml + (v - x0) / (x1 - x0) * (W - ml - mr), Y = (v) => mt + (1 - (v - y0) / (y1 - y0)) * (H - mt - mb);
    g.font = '11px ' + col('--f-num'); g.textBaseline = 'middle';
    const c = m.p.c;
    if (c.max_tumour_deficit_pct != null && c.max_late_increase_pct != null) { g.fillStyle = col('--good-soft'); const xa = X(Math.max(x0, xmin - px)), xb = X(Math.min(x1, c.max_late_increase_pct)), ya = Y(Math.max(y0, -c.max_tumour_deficit_pct)), yb = Y(y1); g.fillRect(xa, yb, xb - xa, ya - yb); }
    const tick = (lo, hi) => { const span = hi - lo, st = span > 20 ? 5 : span > 8 ? 2 : span > 4 ? 1 : 0.5, out = []; for (let v = Math.ceil(lo / st) * st; v <= hi; v += st) out.push(Math.round(v * 10) / 10); return out; };
    g.strokeStyle = col('--line'); g.fillStyle = col('--muted'); g.lineWidth = 1;
    g.textAlign = 'right'; for (const v of tick(y0, y1)) { g.beginPath(); g.moveTo(ml, Y(v)); g.lineTo(W - mr, Y(v)); g.stroke(); g.fillText(axisNum(v), ml - 6, Y(v)); }
    g.textAlign = 'center'; for (const v of tick(x0, x1)) { g.beginPath(); g.moveTo(X(v), mt); g.lineTo(X(v), H - mb); g.stroke(); g.fillText(axisNum(v), X(v), H - mb + 11); }
    g.fillText(tr.t('map_x'), ml + (W - ml - mr) / 2, H - 8);
    g.save(); g.translate(11, mt + (H - mt - mb) / 2); g.rotate(-Math.PI / 2); g.fillText(tr.t('map_y'), 0, 0); g.restore();
    g.strokeStyle = col('--muted'); g.lineWidth = 1.2; g.beginPath(); g.moveTo(X(0), mt); g.lineTo(X(0), H - mb); g.moveTo(ml, Y(0)); g.lineTo(W - mr, Y(0)); g.stroke();
    g.fillStyle = col('--ink'); g.beginPath(); g.arc(X(0), Y(0), 4, 0, 6.3); g.fill();
    const seen = [];
    for (const q of all) {
      const o = q.o, x = X(o.oars[0].deltaPct), y = Y(o.tumour.deltaPct), given = o.family === 'custom', sel = o === m.sel;
      if (given) { g.fillStyle = col('--warn'); g.save(); g.translate(x, y); g.rotate(Math.PI / 4); g.fillRect(-5, -5, 10, 10); g.restore(); }
      else if (q.f) { g.fillStyle = col('--accent'); g.beginPath(); g.arc(x, y, o.recommended ? 6.5 : 5, 0, 6.3); g.fill(); }
      else { g.strokeStyle = col('--muted'); g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, 4.5, 0, 6.3); g.stroke(); }
      if (sel) { g.strokeStyle = col('--ink'); g.lineWidth = 2; g.beginPath(); g.arc(x, y, 10, 0, 6.3); g.stroke(); }
      if (q.f) { let n = seen.filter((s) => Math.abs(s[0] - x) < 9 && Math.abs(s[1] - y) < 9).length; seen.push([x, y]); g.fillStyle = col('--ink'); g.textAlign = 'left'; g.fillText(String(q.i), x + 9 + n * 13, y - 9); mapPts.push({ x, y, key: o.key }); }
    }
  }
  document.addEventListener('click', (ev) => {
    if (ev.target.id !== 'map' || !mapPts.length) return;
    const r = ev.target.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
    let best = null, bd = 30 * 30; for (const q of mapPts) { const d2 = (q.x - x) * (q.x - x) + (q.y - y) * (q.y - y); if (d2 < bd) { bd = d2; best = q; } }
    if (best && selectOption(best.key)) { compute(); persist(); renderResults(); }
  });

  /* Header art: cell survival on a semi-log plot. Single-dose LQ curves for α/β = 10 and 3 Gy, and the
     same late tissue given in 2-Gy fractions (the repeated shoulders that make fractionation work). */
  let heroT0 = null, heroDone = false;
  function drawHero(now) {
    const cv = $('#hero'); if (!cv) return;
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t = performance.now();
    if (heroT0 == null) heroT0 = t;
    const prog = (reduce || now === 'full') ? 1 : Math.max(0, Math.min(1, (t - heroT0) / 1600)), ease = 1 - Math.pow(1 - prog, 3);
    if (prog >= 1) heroDone = true;
    const wide = window.matchMedia('(min-width: 901px)').matches;
    const x0 = wide ? 32 : W * 0.06, x1 = wide ? W - 77 : W - 14;
    const y0 = wide ? 13 : 20, y1 = H - 20, Dmax = 14, decades = 5;
    g.globalAlpha = wide ? 1 : 0.4;
    const X = (D) => x0 + (D / Dmax) * (x1 - x0), Y = (lg) => y0 + (-lg / decades) * (y1 - y0);
    g.lineWidth = 1; g.strokeStyle = 'rgba(159,176,207,0.10)';
    for (let k = 0; k <= decades; k++) { g.beginPath(); g.moveTo(x0, Y(-k)); g.lineTo(x1, Y(-k)); g.stroke(); }
    for (let D = 0; D <= Dmax; D += 2) { g.beginPath(); g.moveTo(X(D), y0); g.lineTo(X(D), y1); g.stroke(); }
    g.font = '10px ' + getComputedStyle(document.documentElement).getPropertyValue('--f-num'); g.fillStyle = 'rgba(169,184,214,0.45)';
    g.textAlign = 'right'; g.textBaseline = 'middle';
    if (wide) for (let k = 0; k <= decades; k += 1) g.fillText(k === 0 ? '1' : '10⁻' + '¹²³⁴⁵'[k - 1], x0 - 5, Y(-k));
    const legendItems = [];
    const lgS = (D, a, ab) => -(a * D + (a / ab) * D * D) / Math.LN10;
    const curve = (fn, color, width, glow, label) => {
      g.save(); g.strokeStyle = color; g.lineWidth = width; g.shadowColor = color; g.shadowBlur = glow; g.beginPath();
      const Dend = Dmax * ease; let last = null;
      for (let D = 0; D <= Dend + 1e-9; D += 0.05) { const y = Math.max(-decades, fn(D)); const p = [X(D), Y(y)]; if (last == null) g.moveTo(p[0], p[1]); else g.lineTo(p[0], p[1]); last = [p, y]; if (y <= -decades) break; }
      g.stroke(); g.restore();
      if (label) legendItems.push([color, label]);
    };
    curve((D) => lgS(D, 0.35, 10), 'rgba(127,178,255,0.8)', 1.6, 12, 'α/β = 10');
    curve((D) => lgS(D, 0.25, 3), 'rgba(234,240,251,0.4)', 1.3, 0, 'α/β = 3');
    curve((D) => { const n = Math.floor(D / 2), r = D - 2 * n; return n * lgS(2, 0.25, 3) + lgS(r, 0.25, 3); }, 'rgba(243,180,90,0.9)', 1.8, 10, '2 Gy × n');
    if (wide) { let ly = y0 + 4; g.textAlign = 'left'; for (const [c2, lab] of legendItems) { g.fillStyle = c2; g.fillRect(x1 + 4, ly - 1, 14, 2); g.fillStyle = 'rgba(214,224,242,0.75)'; g.fillText(lab, x1 + 21, ly); ly += 14; } }
    g.fillStyle = 'rgba(169,184,214,0.5)'; g.textAlign = 'center'; g.fillText('D (Gy)', x1 - 14, y1 + 13); g.textAlign = 'left'; if (wide) g.fillText('S', x0 + 4, y0 - 8);
    g.globalAlpha = 1;
    if (prog < 1 && now !== 'full') requestAnimationFrame(drawHero);
  }

  // ------------------------------------------------------------------ tools, references
  const SELF = RT.selfTest();
  const toolState = { P: 70, p: 2, E: 8, e: 4, n: 33, d: 2, ab: 10, T: 38, dp: 0.7, tk: 21 };
  function renderStatic() {
    const L = tr.t;
    $('#tagline').textContent = L('tagline');
    $('#herochips').innerHTML = L('chips').map((c) => `<span>${esc(c)}</span>`).join('');
    $('#foot-ver').textContent = 'v' + RT.VERSION + ' · Orbit';
    $('#foot-dev').innerHTML = esc(L('dev')) + ': <b>Konstantinos Vasilopoulos, PhD Candidate</b>';
    $('#foot-contact').innerHTML = CONTACT ? esc(L('contact')) + ': <a href="mailto:' + esc(CONTACT) + '">' + esc(CONTACT) + '</a>' : '';
    $('#foot-lic').innerHTML = esc(L('lic')) + ' <a href="https://github.com/konsvasilopoulos/RTGap" target="_blank" rel="noopener">' + esc(L('src')) + '</a>';
    document.documentElement.lang = state.lang;
    document.querySelectorAll('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.lang === state.lang));
    $('#ex').innerHTML = `<option value="">${esc(L('ex_pick'))}</option>` + Object.keys(EXAMPLES).map((k) => `<option value="${k}">${esc(EX_NAMES[state.lang][k])}</option>`).join('');
    $('#ex').setAttribute('aria-label', L('examples')); $('#reset').textContent = L('reset'); $('#case-files').textContent = L('case_files');
    const tf = (k, lab) => `<label class="f"><span>${esc(lab)}</span><input type="number" step="any" inputmode="decimal" data-tool="${k}" id="t-${k}" value="${toolState[k]}"></label>`;
    const picker = $('#tool-picker'), selectedTool = picker.value;
    picker.setAttribute('aria-label', L('tool_menu'));
    picker.innerHTML = ['', 'calculators', 'triage', 'audit'].map((value, i) =>
      `<option value="${value}">${esc(L(['tool_menu', 'tools', 'outage_tool', 'audit_tool'][i]))}</option>`).join('');
    picker.value = selectedTool;
    $('#below').innerHTML = `
      <div class="card" id="calculators"><h2>${esc(L('tools'))}</h2><div class="tools">
        <div><h3 style="font:600 1rem var(--f-display)">${esc(L('joiner_t'))} ${refs(['JOINER', 'BCR'])}</h3><p class="hint">${esc(L('joiner_h'))}</p><div class="fields">${tf('P', L('j_P'))}${tf('p', L('j_p'))}${tf('E', L('j_E'))}${tf('e', L('j_e'))}</div><div class="out" id="j-out"></div></div>
        <div><h3 style="font:600 1rem var(--f-display)">${esc(L('eq_t'))} ${refs(['FOWLER', 'BCR'])}</h3><p class="hint">EQD2<sub>T</sub> = EQD2 − D<sub>prolif</sub> · (T − T<sub>k</sub>)</p><div class="fields">${tf('n', L('eq_n'))}${tf('d', L('eq_d'))}${tf('ab', L('eq_ab'))}${tf('T', L('eq_T'))}${tf('dp', L('eq_dp'))}${tf('tk', L('eq_tk'))}</div><div class="out" id="e-out"></div></div>
      </div></div>
      <div class="card" id="triage"></div>
      <div class="card" id="audit"></div>`;
    showTool(selectedTool);
    docsParts = { guide: `<p class="hint">${esc(L('guide_hint'))}</p><div class="rowbtn" style="margin:0 0 12px"><button type="button" class="btn pri sm" data-act="tour">${esc(L('tour_btn'))}</button>${HOSTED ? `<a class="btn sm" href="validation.html">${esc(L('val_link'))}</a>` : ''}</div>` + L('guide').map((gq, i) => `<details class="sub" ${i === 0 ? 'open' : ''}><summary>${i + 1}. ${esc(gq.t)}</summary><ol class="gsteps">${gq.s.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>${gq.ex ? `<div class="rowbtn" style="margin:4px 0 6px"><button type="button" class="btn sm pri" data-act="guide-open" data-ex="${gq.ex}">${esc(L('guide_open'))}</button></div>` : ''}</details>`).join(''), method: `<p style="max-width:92ch;margin:0 0 8px">${esc(L('method_text'))} ${refs(['BCR', 'FOWLER', 'RCR19', 'THAMES'])}</p><p class="small" style="max-width:92ch;margin:0 0 10px">${esc(L('xval'))}</p><p class="small">${esc(L('doc_more'))} <a href="https://github.com/konsvasilopoulos/RTGap/blob/main/docs/REFERENCE.md" target="_blank" rel="noopener">docs/REFERENCE.md</a> · <a href="https://github.com/konsvasilopoulos/RTGap/blob/main/docs/INTENDED_USE.md" target="_blank" rel="noopener">docs/INTENDED_USE.md</a></p>`,
      refs: `<p class="hint">${esc(L('refs_hint'))}</p><ol class="reflist">${I.REFS.map((r) => `<li id="ref-${r.id}">${esc(r.text)}${r.url ? ` <a href="${r.url}" target="_blank" rel="noopener">link</a>` : ''}<span class="use">${esc(r.use[state.lang])}</span></li>`).join('')}</ol>`,
      test: `<p>${esc(L('selftest'))}: <b>${SELF.filter((x) => x.ok).length}/${SELF.length}</b> ${esc(L('st_pass'))}</p><div class="scroll"><table><thead><tr><th>Test</th><th>${esc(L('st_exp'))}</th><th>${esc(L('st_got'))}</th><th></th></tr></thead><tbody>${SELF.map((x) => `<tr><td>${esc(x.id)} ${refs([x.src])}</td><td class="n">${x.expected}</td><td class="n">${isFinite(x.got) ? x.got.toFixed(3) : '–'}</td><td class="n ${x.ok ? 'pos' : 'neg'}">${x.ok ? '✓' : '✕'}</td></tr>`).join('')}</tbody></table></div>` };
    $('#docsbtn').textContent = L('docs_btn'); renderDocs(); renderTriage(); renderAudit();
    $('#disc').textContent = L('disclaimer');
    $('#skip').textContent = L('skip'); $('#about').setAttribute('aria-label', L('about_btn')); $('#docs').setAttribute('aria-label', L('docs_btn'));
    $('#aboutbtn').textContent = L('about_btn'); $('#undo').title = L('undo'); $('#undo').setAttribute('aria-label', L('undo')); $('#redo').title = L('redo'); $('#redo').setAttribute('aria-label', L('redo')); undoBtn();
    $('#foot-site').innerHTML = HOSTED ? '<a href="welcome.html">' + esc(L('welcome_link')) + '</a> · <a href="validation.html">' + esc(L('val_link')) + '</a>' : ''; setTheme(theme());
    $('#about').innerHTML = `<div class="modal-in" role="document"><button type="button" class="btn sm close" data-act="about-close" aria-label="close">✕</button>
      <div class="about-head"><h2>RT<i>Gap</i> <span>v${RT.VERSION} · Orbit</span></h2><p>${esc(L('about_lead'))}</p></div>
      <div class="feats">${L('feats').map(([a, b]) => `<div><b>${esc(a)}</b><span>${esc(b)}</span></div>`).join('')}</div>
      <div id="install-slot"></div>
      <h3>${esc(L('about_valid_t'))}</h3><p>${esc(L('about_valid').replace('{a}', SELF.filter((x) => x.ok).length + '/' + SELF.length))}</p>
      <h3>${esc(L('about_use_t'))}</h3><p>${esc(L('disclaimer'))}</p>
      <h3>${esc(L('about_cite_t'))}</h3><p class="cite">Vasilopoulos K. RTGap: compensation of unscheduled radiotherapy interruptions. Version ${RT.VERSION}, 2026. https://github.com/konsvasilopoulos/RTGap</p>
      <p class="small">${esc(L('dev'))}: Konstantinos Vasilopoulos, PhD Candidate · ${esc(L('lic'))} <a href="https://github.com/konsvasilopoulos/RTGap" target="_blank" rel="noopener">${esc(L('src'))}</a></p></div>`;
    fillInstall();
    let seen = false; try { seen = localStorage.getItem('rtgap.intro') === '1'; } catch (e) { /* ignore */ }
    $('#intro').hidden = seen;
    $('#intro').innerHTML = `<div class="intro-in">
      <div class="rowbtn" style="margin:0"><button type="button" class="btn pri sm" data-act="tour">${esc(L('tour_btn'))}</button><button type="button" class="btn sm" data-act="intro-try">${esc(L('intro_try'))}</button><button type="button" class="btn sm" data-act="about">${esc(L('about_btn'))}</button><button type="button" class="btn sm" data-act="intro-hide">${esc(L('intro_hide'))}</button></div></div>`;
    renderTools();
  }
  function fillInstall() {
    const el = $('#install-slot'); if (!el) return; const L = tr.t;
    let standalone = false; try { standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone; } catch (e) { /* ignore */ }
    el.innerHTML = !HOSTED || standalone ? '' : `<h3>${esc(L('inst_t'))}</h3><p>${esc(L('inst_text'))}</p>${installEvt ? `<div class="rowbtn" style="margin:4px 0 8px"><button type="button" class="btn pri sm" data-act="install">${esc(L('inst_btn'))}</button></div>` : `<p class="small">${esc(L('inst_how'))}</p>`}`;
  }
  let docsParts = {}, docTab = 'guide';
  function renderDocs() {
    const L = tr.t;
    $('#docs').innerHTML = `<div class="modal-in" role="document"><button type="button" class="btn sm close" data-act="docs-close" aria-label="close">✕</button>
      <div class="about-head"><h2>${esc(L('docs_btn'))}</h2></div>
      <div class="tabs flat" role="tablist">${['guide', 'method', 'refs', 'test'].map((k) => `<button type="button" role="tab" data-act="docs" data-tab="${k}" aria-selected="${k === docTab}">${esc(L('doc_' + k))}</button>`).join('')}</div>
      <div class="docbody">${docsParts[docTab] || ''}</div></div>`;
  }
  // ---- machine outage: every saved case at once, in order of priority (RCR: category 1 first)
  const tri = { from: '', to: '' };
  function triageRows() {
    if (!tri.from || !tri.to || tri.to < tri.from) return null;
    const a = RT.parseDate(tri.from), b = RT.parseDate(tri.to), rows = [];
    loadCases().forEach((c, idx) => {
      const row = { name: c.name, idx };
      try {
        const s2 = Object.assign(baseState(), JSON.parse(JSON.stringify(c.state))); s2.oars.forEach(fixOar);
        s2.given = baseState().given; s2.scen = false; s2.resume = '';
        const p0 = RT.plannerFromCase(toCase(s2), {}), b0 = p0.remaining ? RT.options(p0).find((o) => o.family === 'baseline') : null;
        const lastDay = b0 ? b0.end : p0.plannedEnd, add = [];
        for (let d = Math.max(a, p0.rx.start); d <= Math.min(b, lastDay); d++) if (RT.isRegular(p0, d) && !p0.missed.includes(d)) add.push(RT.iso(d));
        row.site = tr.siteName(p0.siteId, p0.site); row.cat = p0.rules.category;
        if (!add.length) { row.none = true; rows.push(row); return; }
        s2.missed = s2.missed.concat(add); s2.cause = 'machine'; row.state = s2;
        const p = RT.plannerFromCase(toCase(s2), {}), dec = RT.decide(p), base = dec.feasible.concat(dec.rejected).find((o) => o.family === 'baseline');
        Object.assign(row, { n: add.length, ext: base.ext, dT: base.tumour.deltaPct, status: dec.status, rec: dec.recommended, head: dec.head, max: p.rules.max != null ? p.rules.max : 0 });
      } catch (e) { row.err = true; }
      rows.push(row);
    });
    const key = (r) => [r.err || r.none ? 1 : 0, r.cat == null ? 4 : r.cat, r.dT == null ? 0 : r.dT, -(r.ext || 0)];
    rows.sort((x, y) => { const kx = key(x), ky = key(y); for (let i = 0; i < kx.length; i++) if (kx[i] !== ky[i]) return kx[i] < ky[i] ? -1 : 1; return 0; });
    return rows;
  }
  // ---- many patients at once: CSV import into the cases saved on this device
  const CSV_HEAD = 'name,site,start,n_fractions,dose_per_fraction,missed_dates';
  const importBar = () => `<div class="rowbtn" style="margin:0 0 10px"><label class="btn sm" style="position:relative;overflow:hidden">${esc(tr.t('csv_import'))}<input type="file" id="csv-imp" accept=".csv,text/csv,text/plain" style="position:absolute;inset:0;opacity:0;cursor:pointer"></label><button type="button" class="btn sm" data-act="csv-template">${esc(tr.t('csv_template'))}</button></div>`;
  function csvDate(x) {
    x = String(x || '').trim(); let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(x);
    if (m) return m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0');
    m = /^(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})$/.exec(x);
    return m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : null;
  }
  function importCsv(txt) {
    const lines = txt.replace(/^\ufeff/, '').split(/\r?\n/).filter((l) => l.trim()); if (lines.length < 2) throw new Error('empty');
    const sep = (lines[0].split(';').length > lines[0].split(',').length) ? ';' : ',';
    const cut = (l) => { const out = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === sep && !q) { out.push(cur.trim()); cur = ''; } else cur += ch; } out.push(cur.trim()); return out; };
    const head = cut(lines[0]).map((x) => x.toLowerCase()), col = (k) => head.indexOf(k);
    for (const k of ['name', 'site', 'start', 'n_fractions', 'dose_per_fraction']) if (col(k) < 0) throw new Error('header');
    const list = loadCases(), bad = []; let ok = 0; const today = new Date().toISOString().slice(0, 10);
    const names = Object.keys(RT.SITES).map((id) => [id, tr.siteName(id, RT.SITES[id]).toLowerCase(), String(RT.SITES[id].name || '').toLowerCase()]);
    lines.slice(1).forEach((l, i) => {
      const c = cut(l), name = c[col('name')], sraw = (c[col('site')] || '').toLowerCase(), start = csvDate(c[col('start')]), n = Math.round(+c[col('n_fractions')]), d = +String(c[col('dose_per_fraction')]).replace(',', '.');
      const hit = names.find((x) => x[0] === sraw || x[1] === sraw || x[2] === sraw);
      const missed = col('missed_dates') >= 0 && c[col('missed_dates')] ? c[col('missed_dates')].split(/[ |]+/).map(csvDate) : [];
      if (!name || !hit || !start || !(n >= 1) || !(d > 0) || missed.includes(null)) { bad.push(i + 2); return; }
      try {
        const s2 = baseState({ site: hit[0], start, n, d, missed, caseRef: name, lang: state.lang }); RT.plannerFromCase(toCase(s2), {});
        const k = list.findIndex((x) => x.name === name); if (k >= 0) list.splice(k, 1);
        list.unshift({ name: name.slice(0, 80), when: today, sum: tr.siteName(hit[0], RT.SITES[hit[0]]), state: s2 }); ok++;
      } catch (e) { bad.push(i + 2); }
    });
    storeCases(list); return { ok, bad };
  }
  // ---- audit of the saved cases (RCR asks departments to audit interruptions regularly)
  function auditRows() {
    return loadCases().map((c) => {
      const row = { name: c.name };
      try {
        const s2 = Object.assign(baseState(), JSON.parse(JSON.stringify(c.state))); s2.oars.forEach(fixOar); s2.scen = false;
        const p = RT.plannerFromCase(toCase(s2), {}), dec = RT.decide(p), all = dec.feasible.concat(dec.rejected);
        const base = all.find((o) => o.family === 'baseline'), ch = all.find((o) => o.key === s2.sel) || dec.recommended || base;
        Object.assign(row, { site: tr.siteName(p.siteId, p.site), cat: p.rules.category, nI: p.interruptions.length, nF: p.interruptions.reduce((a, x) => a + x[2], 0), cause: s2.cause || '',
          ext0: base ? base.ext : 0, ext: ch ? ch.ext : 0, max: p.rules.max, dT: ch ? ch.tumour.deltaPct : 0, sched: ch && ch !== base ? tr.optTitle(ch) : '' });
        row.within = row.max == null ? null : row.ext <= row.max;
      } catch (e) { row.err = true; }
      return row;
    });
  }
  function renderAudit() {
    const box = $('#audit'); if (!box) return;
    const L = tr.t, rows = auditRows().filter((r) => !r.err);
    let h = `<h2>${esc(L('aud_title'))} ${refs(['RCR19'])}</h2><p class="hint">${esc(L('aud_hint'))}</p>`;
    if (!rows.length) { box.innerHTML = h + `<p class="small">${esc(L('tri_none'))}</p>`; return; }
    const cats = [1, 2, 3, null].map((k) => { const rs = rows.filter((r) => (r.cat == null ? null : r.cat) === k), it = rs.filter((r) => r.nI > 0), wi = rs.filter((r) => r.within !== false); return { k, n: rs.length, it: it.length, days: it.reduce((a, r) => a + r.nF, 0), wi: wi.length, pct: rs.length ? Math.round(100 * wi.length / rs.length) : null }; }).filter((x) => x.n);
    h += `<div class="kpis" style="margin-bottom:12px">${cats.map((x) => `<div class="kpi ${x.k === 1 && x.pct < 95 ? 'bad' : (x.pct < 95 ? 'warn' : 'ok')}"><span class="k">${esc(x.k ? L('cat') + ' ' + x.k : L('aud_nocat'))}</span><span class="v"><b>${x.pct}</b> %</span><span class="s">${x.wi}/${x.n} ${esc(L('aud_within'))} · ${x.it} ${esc(L('aud_int'))}</span></div>`).join('')}</div>`;
    h += `<details class="sub"><summary>${esc(L('aud_list'))} (${rows.length})</summary><div class="scroll"><table><thead><tr><th style="text-align:left">${esc(L('rep_case'))}</th><th>${esc(L('cat'))}</th><th>${esc(L('intr_n'))}</th><th>${esc(L('missed_n'))}</th><th>${esc(L('aud_ext0'))}</th><th>${esc(L('aud_ext'))}</th><th>${esc(L('aud_ok'))}</th></tr></thead><tbody>` +
      rows.map((r) => `<tr><td style="text-align:left">${esc(r.name)}<br><span class="small">${esc(r.site)}${r.sched ? ' · ' + esc(r.sched) : ''}</span></td><td class="n">${r.cat || '–'}</td><td class="n">${r.nI}</td><td class="n">${r.nF}</td><td class="n">${tr.sgi(r.ext0)}</td><td class="n">${tr.sgi(r.ext)}</td><td class="n ${r.within === false ? 'neg' : ''}">${r.within == null ? '–' : (r.within ? '✓' : '✗')}</td></tr>`).join('') + `</tbody></table></div></details>
      <div class="rowbtn"><button type="button" class="btn" data-act="aud-csv">${esc(L('aud_csv'))}</button></div><p class="small" style="margin:8px 0 0">${esc(L('aud_note'))}</p>`;
    box.innerHTML = h; box._rows = rows;
  }
  function renderTriage() {
    const box = $('#triage'); if (!box) return;
    const L = tr.t, n = loadCases().length, rows = n ? triageRows() : null;
    let h = `<h2>${esc(L('tri_title'))} ${refs(['RCR19'])}</h2><p class="hint">${esc(L('tri_hint'))}</p>`;
    h += importBar();
    if (!n) h += `<p class="small">${esc(L('tri_none'))}</p>`;
    else {
      h += `<div class="fields" style="max-width:520px"><label class="f"><span>${esc(L('tri_from'))}</span><input type="date" id="tri-from" value="${esc(tri.from)}"></label><label class="f"><span>${esc(L('tri_to'))}</span><input type="date" id="tri-to" value="${esc(tri.to)}"></label></div><p class="small" style="margin:6px 0 10px">${n} ${esc(L('tri_n'))}</p>`;
      if (rows) {
        const hit = rows.filter((r) => !r.none && !r.err), load = new Map();
        for (const r of hit) if (r.rec) { for (const f of r.rec.newFx) if (RT.weekday(f.day) >= 5) { const k = 'w' + f.day; load.set(k, (load.get(k) || 0) + 1); } for (const d of r.rec.bidDays) { const k = 'b' + d; load.set(k, (load.get(k) || 0) + 1); } }
        h += `<div class="scroll"><table><thead><tr><th>#</th><th style="text-align:left">${esc(L('rep_case'))}</th><th>${esc(L('cat'))}</th><th>${esc(L('missed_n'))}</th><th>${esc(L('kpi_ext'))}</th><th>Δ ${esc(L('col_t'))} %</th><th style="text-align:left">${esc(L('scen_dec'))}</th></tr></thead><tbody>` +
          rows.map((r, i) => r.err ? `<tr><td class="n">–</td><td>${esc(r.name)}</td><td colspan="5" class="small">${esc(L('tri_err'))}</td></tr>`
            : r.none ? `<tr class="dim"><td class="n">–</td><td style="text-align:left">${esc(r.name)}<br><span class="small">${esc(r.site)}</span></td><td class="n">${r.cat || '–'}</td><td colspan="4" class="small" style="text-align:left">${esc(L('tri_unaff'))}</td></tr>`
            : `<tr class="pick" data-act="tri-open" data-i="${i}" tabindex="0" role="button"><td class="n">${i + 1}</td><td style="text-align:left"><b>${esc(r.name)}</b><br><span class="small">${esc(r.site)}</span></td><td class="n">${r.cat ? `<span class="pill c${r.cat}">${r.cat}</span>` : '–'}</td><td class="n">${r.n} ${esc(L('fx'))}</td><td class="n ${r.ext > r.max ? 'neg' : ''}">${tr.sgi(r.ext)} ${esc(L('days'))}</td>${dcell(r.dT, true)}<td style="white-space:normal;min-width:220px;text-align:left"><span class="small">${esc(L('st_' + r.status))}</span><br>${esc(tr.head(r.head))}${r.rec && r.rec.family !== 'baseline' ? `<br><span class="small num">${esc(tr.optShort(r.rec))}</span>` : ''}</td></tr>`).join('') + '</tbody></table></div>';
        const wl = [...load.entries()].sort((x, y) => (+x[0].slice(1)) - (+y[0].slice(1)) || (x[0] < y[0] ? -1 : 1));
        const wlTxt = wl.map(([k, v]) => tr.dshort(+k.slice(1)) + (k[0] === 'b' ? ' BID' : '') + ' × ' + v).join(' · '); box._load = wlTxt;
        if (wl.length) h += `<p class="small" style="margin:10px 0 0"><b>${esc(L('tri_load'))}:</b> ${esc(wlTxt)}</p>`;
        h += `<div class="rowbtn"><button type="button" class="btn" data-act="tri-pdf">${esc(L('tri_pdf'))}</button><button type="button" class="btn" data-act="tri-csv">${esc(L('tri_csv'))}</button></div>`;
        h += `<p class="small" style="margin:8px 0 0">${esc(L('tri_note'))}</p>`;
        box._rows = rows;
      }
    }
    box.innerHTML = h;
  }
  function renderTools() {
    const L = tr.t, s = toolState, el = state.lang === 'el';
    try { const j = RT.joiner(s.P, s.p, s.E, s.e); $('#j-out').textContent = tr.loc(`D = P − E = ${j.D.toFixed(2)} Gy\nd = (P·p − E·e) / (P − E) = ${j.d.toFixed(3)} Gy\n${L('j_res')}: ${j.nExact.toFixed(2)} → ${j.n} × ${j.practical.toFixed(2)} Gy`); }
    catch (e) { $('#j-out').textContent = L('j_bad'); }
    if (s.n > 0 && s.d > 0 && s.ab > 0) {
      const b = RT.bed(s.n, s.d, s.ab), e2 = RT.eqd2FromBed(b, s.ab), loss = (s.dp > 0 && s.tk != null && s.T != null) ? s.dp * Math.max(0, s.T - s.tk) : 0;
      $('#e-out').textContent = tr.loc(`${s.n} × ${s.d} Gy = ${(s.n * s.d).toFixed(2)} Gy\nBED = ${b.toFixed(2)} Gy${s.ab}\nEQD2 = ${e2.toFixed(2)} Gy` + (loss ? `\nEQD2_T = ${(e2 - loss).toFixed(2)} Gy (−${loss.toFixed(2)} Gy ${el ? 'επαναπληθυσμός' : 'repopulation'})` : ''));
    } else $('#e-out').textContent = '–';
  }
  function showRef(id) {
    const r = I.REFS.find((x) => x.id === id), pop = $('#refpop'); if (!r) return;
    pop.innerHTML = `<button type="button" class="btn sm close" data-act="close-ref" aria-label="close">✕</button><div class="n">[${I.REF_NUM[id]}] ${esc(r.short)}</div><p style="margin:6px 0">${esc(r.text)}${r.url ? ` <a href="${r.url}" target="_blank" rel="noopener">link</a>` : ''}</p><p class="small" style="margin:0">${esc(r.use[state.lang])}</p><p class="small" style="margin:6px 0 0"><button type="button" class="linkbtn" data-act="docs" data-tab="refs">${esc(tr.t('refs_all'))}</button></p>`;
    pop.hidden = false;
  }
  function toast(msg) { const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 2200); }

  // ------------------------------------------------------------------ saving
  let dl = null;
  if (window.claude && window.claude.use) window.claude.use('downloads').then((d) => { dl = d; }).catch(() => {});
  async function saveFile(filename, data, mime) {
    if (dl) { try { await dl.save({ filename, data }); toast(tr.t('saved')); return true; } catch (e) { if (e && e.code === 'declined') return false; } }
    try {
      const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      if (window.claude && window.claude.use && !dl) toast(tr.t('save_fail'));
      return true;
    } catch (e) { toast(tr.t('save_fail')); return false; }
  }
  const exportJson = () => JSON.stringify({ rtgap: RT.VERSION, software: 'RTGap', case: model.cfg, protocol: {}, report: model.report }, null, 1);
  const fileStem = () => 'RTGap-' + (state.caseRef ? state.caseRef.replace(/[^\w\-]+/g, '_').slice(0, 40) + '-' : '') + (model.checksum || '').slice(0, 8) + (model.report ? '-' + model.report.id.slice(0,16) : '');
  async function makeSheet() {
    if (needsChoice(model)) return null;
    if (Object.keys(invalid).length || document.body.classList.contains('updating-case')) return null;
    if (!model || model.error || !model.sel) return null;
    const lang = state.pdfLang || state.lang;
    return window.RTPDF.buildSheet({ model, tr: I.make(lang), lang, meta: { caseRef: state.caseRef, title: state.title }, inputJson: exportJson() });
  }
  async function makePdf() {
    if (needsChoice(model)) return null;
    if (Object.keys(invalid).length || document.body.classList.contains('updating-case')) return null;
    if (!model || model.error) return null;
    const lang = state.pdfLang || state.lang;
    return window.RTPDF.build({ firstDay: state.resume ? null : firstOpenDay(model.p), model, tr: I.make(lang), lang, meta: { caseRef: state.caseRef, calcBy: state.calcBy, checkedBy: state.checkedBy, title: state.title }, inputJson: exportJson(), lc: (oo) => { const keep = tr; tr = I.make(lang); try { return lcText(oo); } finally { tr = keep; } }, hand: (pp, oo, tt) => { const keep = tr; tr = I.make(lang); try { return handText(pp, oo, tt); } finally { tr = keep; } } });
  }
  window.__rtgapMakePdf = makePdf; window.__rtgapMakeSheet = makeSheet;

  // ------------------------------------------------------------------ events
  function setPath(path, value) {
    const ks = path.split('.'); let o = state;
    for (let i = 0; i < ks.length - 1; i++) o = o[ks[i]];
    o[ks[ks.length - 1]] = value;
  }
  let timer = null;
  let focusDay = null, printing = false;
  function announce() {
    const el = $('#sr-status'); if (!el || !model) return;
    el.textContent = (Object.keys(invalid).length || model.error) ? tr.t('st_error') : tr.t('st_' + model.dec.status) + ': ' + tr.head(model.dec.head);
    if (focusDay) { const b = document.querySelector('#gapcal [data-day="' + focusDay + '"]'); if (b) b.focus({ preventScroll: true }); focusDay = null; }
  }
  function refresh(full) {
    const gapScroll = full && focusDay && $('#gapcal .cal')?.scrollTop;
    compute(); document.body.classList.remove('updating-case'); persist(); setTimeout(announce, 0);
    if (full) { renderStatic(); renderInputs(); } else { renderGapCal(); renderBioNote(); const ps = $('#proto-status'); if (ps) ps.innerHTML = protoStatus(); const ds = $('#dept-sum'); if (ds) ds.textContent = deptSum(); const bs = $('#bio-sum'); if (bs) bs.textContent = bioSum(); $('#rx-summary').textContent = prescriptionSummary(); const tt = $('#rx-total'); if (tt) tt.textContent = tr.f2((state.n || 0) * (state.d || 0)) + ' Gy'; refreshSiteMeta(); }
    if (gapScroll && $('#gapcal .cal')) $('#gapcal .cal').scrollTop = gapScroll;
    const builder = $('#gbuild');
    if (!full && builder) builder.innerHTML = builderHtml();
    const summary = document.querySelector('#sec-6 .fold-sum');
    if (summary) summary.textContent = givenSum();
    const result = $('#given-result');
    if (result) result.textContent = givenResult();
    renderResults();
  }
  function refreshSiteMeta() { /* category pills depend on the planner; cheap to rebuild only on structural changes */ }
  const TEXT_BINDS = /(^guidance$|^model$|^title$|^caseRef$|^calcBy$|^checkedBy$|name$|^start$|^resume$|^site$|^category$|^primary$|^pdfLang$|^cause$|mode$|ratio$|date$|^pc\.from$)/;
  function showTool(id) {
    const panel = $('#below');
    panel.hidden = !id;
    for (const tool of panel.children) tool.hidden = tool.id !== id;
  }
  function onInput(ev) {
    const t = ev.target;
    if (t.id === 'given-mode') {
      if (ev.type !== 'change') return;
      const g = state.given;
      g.on = t.value !== 'off';
      g.autoDose = t.value === 'auto';
      if (g.on && model && model.p) {
        if (!g.dates && !g.n) g.n = model.p.remaining;
        if (!g.d) g.d = model.p.dRef;
      }
      refresh(true);
      $('#given-mode').focus({ preventScroll: true });
      return;
    }
    if (t.id === 'i-cause') {
      if (ev.type === 'change' && secondaryCauses.includes(t.value)) chooseCause(t.value);
      return;
    }
    if (t.id === 'calendar-action') {
      if (ev.type !== 'change') return;
      state.mark = t.value;
      renderGapCal();
      persist();
      return;
    }
    if (t.id === 'oar-choice') {
      if (ev.type !== 'change') return;
      const r = siteReferences().find(x => x.name === t.value);
      $('#oar-choice-inputs').hidden = !r;
      $('#oar-choice-ref').innerHTML = r ? referenceLine(r) : '';
      $('#oar-plan-ratio').value = '';
      if ($('#oar-bt-ratio')) $('#oar-bt-ratio').value = '';
      return;
    }
    if (t.id === 'tool-picker') { showTool(t.value); return; }
    if (t.dataset.tool) { toolState[t.dataset.tool] = num(t.value); renderTools(); return; }
    const b = t.dataset.bind; if (!b) return;
    const immediate = t.type === 'date' || b.startsWith('errors.') ||
      ['c.bid_interval_h', 'given.n', 'given.bid', 'given.d', 'tumour.rate'].includes(b);
    let v;
    if (t.type === 'checkbox') v = t.checked; else if (TEXT_BINDS.test(b)) v = t.value; else v = num(t.value);
    if (t.type !== 'checkbox' && VR[hkey(b)]) {
      const bad = !!(t.validity && t.validity.badInput), res = bad ? VE('nan') : vcheck(b, t.value);
      if (res && res.lvl === 'err') { invalid[b] = { raw: t.value, bad }; res.kept = keptMsg(b); showV(t, res); renderVBar(); if (immediate) { clearTimeout(timer); refresh(false); } return; }
      const had = b in invalid; delete invalid[b]; showV(t, res); if (had) renderVBar();
    }
    if ((b === 'n' || /\.n$/.test(b)) && v != null) v = Math.round(v);
    const changed = getPath(b) !== v;
    setPath(b, v);
    // A native details toggle can arrive after a fast date edit rebuilds the form.
    if (b === 'resume' || b === 'scen') {
      state.ui = state.ui || {};
      state.ui.resumeOptions = $('#resume-options').open;
    }
    if (changed && b.startsWith('oars.')) {
      const i = Number(b.split('.')[1]), o = state.oars[i];
      o.edited = true;
      $('#oar-title-' + i).innerHTML = oarSummary(o, i);
      if (b.endsWith('.name')) $('#oar-ref-' + i).innerHTML = referenceLine(oarReferences.find(r => r.name === o.name));
    }
    if (b === 'pc.on' && v && model && model.p && !state.pc.from) { state.pc.from = state.resume || (model.p.missed.length ? RT.iso(model.p.resume) : ''); state.pc.n = model.p.remaining; state.pc.d = +model.p.dCur.toFixed(3); }

    if (b === 'brachy.on' && v && !state.brachy.fx.length && model && model.p) state.brachy.fx = [0, 7, 14, 21].map((k) => ({ date: RT.iso(model.p.plannedEnd + 3 + k), dose: 7 }));
    if (b === 'site') { const d = siteDefaults(v); state.tumour = d.tumour; state.oars = d.oars; state.category = 'auto'; delete state.caseRules; }
    if (['caseRef', 'calcBy', 'checkedBy', 'pdfLang'].includes(b)) { persist(); return; }
    if (b === 'model') {
      state.ui = state.ui || {};
      state.ui.bio = true;
    }
    const struct = t.dataset.struct || t.type === 'checkbox' && (b === 'c.allow_bid' || b === 'multi' || b === 'brachy.on' || b === 'pc.on') || b === 'tumour.mode' || /levels\.\d+\.name$/.test(b) && ev.type === 'change';
    clearTimeout(timer);
    if (immediate || struct || ev.type === 'change' && (t.type === 'checkbox' || t.tagName === 'SELECT' || t.type === 'date')) refresh(!!struct || b === 'holidays' || b === 'scen' || (t.type === 'date' && ev.type === 'change'));
    else {
      document.body.classList.add('updating-case');
      timer = setTimeout(() => refresh(false), 160);
    }
    if (b === 'c.allow_bid') document.getElementById(fid(b)).focus({ preventScroll: true });
  }
  function toggle(arr, v) { const i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); else arr.push(v); }
  function onClick(ev) {
    const move=ev.target.closest('[data-review]');
    if(move){
      const sensitivity=move.dataset.review==='sensitivity',comparing=move.dataset.review==='compare', visual=move.dataset.review==='effect';
      state.ui=state.ui||{};
      state.ui.tab=sensitivity?'an':comparing?'opts':visual?'plan':'rep';
      if(comparing){
        state.ui.compare=true;
        const m=model;
        state.ui.cmpA=m.sel.key;
        state.ui.cmpB=[m.dec.recommended,m.base,...m.dec.feasible,...m.dec.rejected]
          .find(x=>x&&x!==m.sel)?.key;
      }
      persist();renderResults();
      const dest=$(sensitivity?'#parameter-view':comparing?'#compare':visual?'#tissue-effect':'#report');
      if(dest){dest.tabIndex=-1;dest.focus({preventScroll:true});dest.scrollIntoView({block:'start'});}
      return;
    }
    if (ev.target.classList && ev.target.classList.contains('modal')) { ev.target.hidden = true; return; }
    const t = ev.target.closest('[data-ref],[data-gl],[data-act],[data-day],[data-opt],[data-lang]'); if (!t) { if (!ev.target.closest('#refpop')) $('#refpop').hidden = true; return; }
    if (t.dataset.ref) { ev.preventDefault(); showRef(t.dataset.ref); return; }
    if (t.dataset.gl) { ev.preventDefault(); hideTip(); const gg = helpEntry(t.dataset.gl); if (!gg) return; const pop = $('#refpop'); pop.innerHTML = `<button type="button" class="btn sm close" data-act="close-ref" aria-label="close">✕</button><div class="n">${esc(gg[0])}</div><p style="margin:6px 0 0">${esc(gg[1])}</p>${gg[2] && gg[2].length ? `<p class="small" style="margin:6px 0 0">${esc(tr.t('refs'))}: ${refs(gg[2])}</p>` : ''}`; pop.hidden = false; return; }
    if (t.dataset.lang) { state.lang = t.dataset.lang; tr = I.make(state.lang); refresh(true); return; }
    if(t.dataset.act==='gap-rule'){
      const key=t.dataset.rule;
      const control=document.getElementById(fid(key));
      if(!control||control.disabled)return;
      const offset=$('#gapcal .cal')?.scrollTop;
      control.click();
      if(offset && $('#gapcal .cal')) $('#gapcal .cal').scrollTop=offset;
      if(key==='c.allow_bid' && state.c.allow_bid){
        $('#sec-5').open=true;
        document.getElementById(fid('c.bid_interval_h')).focus();
      }else document.querySelector('.gap-rules [data-rule="'+key+'"]')?.focus({preventScroll:true});
      return;
    }
    if (t.dataset.act === 'gap-default') {
      state.mark = 'missed';
      $('#calendar-action').value = 'missed';
      renderGapCal(); persist(); $('#calendar-action').focus({preventScroll:true}); return;
    }
    if (t.dataset.act === 'gap-cause' || t.dataset.act === 'clear-cause') {
      const key = t.dataset.cause || '';
      chooseCause(state.cause === key ? '' : key);
      if (!key) ($('#gap-cause').hidden ? $('#calendar-action') : $('.cause-key')).focus({preventScroll:true});
      return;
    }
    if (t.dataset.act === 'unmark') {
      removeMissed(t.dataset.iso); return;
    }
    if (t.dataset.day) {
      const d = t.dataset.day, m = state.mark, p0 = model && model.p, dd = RT.parseDate(d);
      if (state.delivered && (m === 'extra' || (m === 'missed' && state.delivered.some(f => f.date === d)))) {
        toast(tr.t('history_note')); return;
      }
      if (m === 'missed' && !state.missed.includes(d) && p0) {
        if (dd < p0.rx.start) { toast(tr.t('before_start')); return; }
        const replacing = state.extra.includes(d) || state.errors.some(e => e.date === d);
        const promptKey = replacing ? 'replace_confirm' : !p0.planned.some(f => f.day === dd) ? 'unplanned_confirm' : '';
        if (promptKey && !window.confirm(tr.date(dd)+' · '+tr.t(promptKey))) return;
      }
      focusDay = d;
      if (m === 'err') {
        const i = state.errors.findIndex((e) => e.date === d && !e.slot);
        if (i >= 0) state.errors.splice(i, 1);
        else {
          const f = p0 && p0.delivered.find((x) => x.day === dd && x.slot === 0);
          if (!f) { focusDay = null; toast(tr.t('err_need_delivered')); return; }
          state.errors.push({ date: d, dose: +f.dose.toFixed(3) }); state.ui = state.ui || {}; state.ui.hist = true;
        }
        refresh(true); return;
      }
      if (m === 'extra') {
        if (state.missed.includes(d)) { focusDay = null; toast(tr.t('extra_missed')); return; }
        toggle(state.extra, d); refresh(false); return;
      }
      if (m === 'missed') {
        if (state.missed.includes(d)) { removeMissed(d); return; }
        state.missed.push(d);
        state.extra = state.extra.filter(day => day !== d);
        const previous = state.errors.length;
        state.errors = state.errors.filter(e => e.date !== d);
        const reset = state.resume && state.resume <= d;
        if (reset) state.resume = '';
        refresh(previous !== state.errors.length);
        if (reset) {
          $('#i-resume').value = '';
          toast(tr.t('reset_resume'));
        }
        return;
      }
      if (m === 'unavail') toggle(state.unavailable, d);
      else if (m === 'chemo') toggle(state.c.chemo_dates, d);
      else toggle(state.closed, d);
      refresh(false); return;
    }
    if (t.dataset.opt) { ev.preventDefault(); if(!selectOption(t.dataset.opt))return; state.ui = state.ui || {}; state.ui.tab = 'plan'; if (t.dataset.schedule) state.ui.tissueTable = true; compute(); persist(); renderResults(); if ($('#choice')) {
      const current=$('#choice'); current.tabIndex=-1;
      current.focus({preventScroll:true});current.scrollIntoView({block:'start'});return;
    } if (t.dataset.schedule && $('#detail')) { const d = $('#detail'); d.tabIndex = -1; d.focus({ preventScroll: true }); d.scrollIntoView({ block: 'start' }); return; } { const tb = $('#tabs'); if (tb && t.tagName !== 'A') tb.scrollIntoView({ behavior: 'smooth', block: 'start' }); } if (t.tagName === 'A') { const d = $('#detail'); if (d) d.scrollIntoView({ behavior: 'smooth', block: 'start' }); } return; }
    const a = t.dataset.act, i = +t.dataset.i, j = +t.dataset.j;
    if (a === 'results-view') {
      compact = t.dataset.view === 'compact';
      try { localStorage.setItem('rtgap.resultsView', t.dataset.view); } catch (e) { /* session only */ }
      renderResults();
      const active = $('#results [data-view][aria-pressed="true"]');
      if (active) active.focus({ preventScroll: true });
      return;
    }
    if (a === 'close-ref') { $('#refpop').hidden = true; return; }
    if (a === 'vfocus') { const inp = document.getElementById(fid(t.dataset.b)); if (inp) { for (let d = inp.closest('details'); d; d = d.parentElement.closest('details')) d.open = true; inp.scrollIntoView({ block: 'center', behavior: 'smooth' }); inp.focus({ preventScroll: true }); } return; }
    if (a === 'wd') { toggle(state.weekdays, i); state.weekdays.sort(); if (!state.weekdays.length) state.weekdays = [0, 1, 2, 3, 4]; refresh(true); return; }
    if (a === 'add-level') { state.phases[i].levels.push({ name: 'PTV' + (state.phases[i].levels.length + 1), d: 1.8 }); refresh(true); return; }
    if (a === 'rm-level') { state.phases[i].levels.splice(j, 1); refresh(true); return; }
    if (a === 'add-phase') { const last = state.phases[state.phases.length - 1]; state.phases.push({ name: 'Boost', n: 5, levels: [{ name: last.levels[0].name, d: last.levels[0].d }] }); refresh(true); return; }
    if (a === 'rm-phase') { state.phases.splice(i, 1); refresh(true); return; }
    if (a === 'add-oar' || a === 'add-reference') {
      const o = { name: 'OAR ' + (state.oars.length + 1), ab: 3, ratio: 1, limit: null, repair: 4.4, bt: 1 };
      if (a === 'add-reference') {
        const r = siteReferences().find(x => x.name === $('#oar-choice').value);
        if (!r || state.oars.some(x => x.name === r.name)) return;
        const field = $('#oar-plan-ratio'), ratio = field.value.trim(), parts = ratio.split('/');
        const err = vcheck('oars.0.ratio', ratio);
        if (!ratio || err && err.lvl === 'err' || (parts.length !== 1 && parts.length !== (state.multi ? state.phases.length : 1))) {
          field.focus(); toast(tr.t('ratio_required')); return;
        }
        const bt = $('#oar-bt-ratio');
        if (bt && (!bt.value || !bt.checkValidity())) { bt.focus(); toast(tr.t('ratio_required')); return; }
        Object.assign(o, { name: r.name, ab: r.ab, ratio, repair: r.repair ?? o.repair, bt: bt ? +bt.value : 1 });
      }
      const index = state.oars.length;
      state.ui = state.ui || {}; state.ui['oar-' + index] = true;
      state.oars.push(o); refresh(true);
      $('#oar-title-' + index).focus();
      return;
    }
    if (a === 'add-bt') { const last = state.brachy.fx[state.brachy.fx.length - 1]; state.brachy.fx.push({ date: last && last.date ? RT.iso(RT.parseDate(last.date) + 7) : (model && model.p ? RT.iso(model.p.plannedEnd + 3) : ''), dose: last ? last.dose : 7 }); refresh(true); return; }
    if (a === 'bday') {
      const g = state.given, d = t.dataset.d; g.dates = g.dates || []; g.bidDates = g.bidDates || [];
      if (!g.dates.includes(d)) g.dates.push(d); else if (!g.bidDates.includes(d)) g.bidDates.push(d); else { g.dates = g.dates.filter((x) => x !== d); g.bidDates = g.bidDates.filter((x) => x !== d); }
      g.dates.sort(); g.bidDates.sort(); builderRefresh(d); return;
    }
    if (a === 'given-cal' || a === 'given-copy') {
      const g = state.given, m = model;
      let src = m && m.given;
      if (a === 'given-copy') {
        if (!m || !m.p || invalid['c.bid_interval_h']) return;
        const dec = RT.decide(m.p);
        src = dec.recommended || dec.candidates[0] || dec.feasible[0];
        if (!src) { toast(tr.t('given_no_solution')); return; }
      }
      if (src) { slotsToGiven(src.newFx); if (a === 'given-copy' || !(g.d > 0)) g.d = Math.round(src.d * 1000) / 1000; } else { g.dates = []; g.bidDates = []; }
      if (!(g.d > 0) && m && m.p) g.d = m.p.dRef;
      refresh(true); return;
    }
    if (a === 'tour') { tourStart(); return; }
    if (a === 'tour-next') { tour.i++; tourShow(); return; }
    if (a === 'tour-prev') { tour.i--; tourShow(); return; }
    if (a === 'tour-end') { tourEnd(); return; }
    if (a === 'mc-spread') { state.ui = state.ui || {}; state.ui.mcSpread = +t.dataset.v; persist(); renderResults(); const b = document.querySelector('[data-act="mc-spread"][data-v="' + t.dataset.v + '"]'); if (b) b.focus({ preventScroll: true }); return; }
    if (a === 'given-clear') { state.given.dates = []; state.given.bidDates = []; builderRefresh(); return; }
    if (a === 'given-quick') { const g = state.given; g.n = (g.dates || []).length + (g.bidDates || []).length || null; g.bid = (g.bidDates || []).length; g.dates = null; g.bidDates = null; refresh(true); return; }
    if (a === 'given-reset') { state.given = { on: false, n: null, d: null, sat: false, sun: false, bid: 0, dates: null, bidDates: null }; refresh(true); return; }
    if (a === 'rm-bt') { state.brachy.fx.splice(i, 1); refresh(true); return; }
    if (a === 'rm-oar') {
      state.oars.splice(i, 1);
      const drafts = Object.entries(invalid).filter(([path]) => path.startsWith('oars.'));
      for (const [path] of drafts) delete invalid[path];
      for (const [path, draft] of drafts) {
        const [, index, key] = path.split('.');
        if (+index !== i) invalid['oars.' + (+index > i ? +index - 1 : index) + '.' + key] = draft;
      }
      refresh(true); return;
    }
    if (a === 'tf') { const o = (RT.SITES[state.site].published_time_factors || [])[+t.dataset.i]; if (!o) return; if (o.dprolif_eqd2_per_day != null) { state.tumour.mode = 'dp'; state.tumour.rate = o.dprolif_eqd2_per_day; } state.tumour.tk = o.kickoff_days; refresh(true); return; }
    if (a === 'proto-save') {
      const nm = ($('#proto-name') && $('#proto-name').value.trim()) || (proto && proto.name) || tr.t('proto_unnamed');
      const cons = {}; for (const k of constraintsDiff(state.c, RT.CONSTRAINT_DEFAULTS)) cons[k] = state.c[k];
      proto = { name: nm, constraints: cons, sites: proto ? proto.sites : {}, guidance: state.guidance || 'rcr2019' }; saveProto(); toast(tr.t('proto_saved')); refresh(true); return;
    }
    if (a === 'proto-apply') { if (proto) { state.c = Object.assign(C0(), { chemo_dates: state.c.chemo_dates || [] }); state.guidance = proto.guidance; delete state.caseRules; refresh(true); } return; }
    if (a === 'proto-export') {
      if (!proto) return;
      const out = { name: proto.name, generator: 'RTGap ' + RT.VERSION, saved: new Date().toISOString().slice(0, 10), guidance: proto.guidance, constraints: proto.constraints, sites: proto.sites };
      saveFile('RTGap-protocol-' + (proto.name || 'department').replace(/[^\w\-]+/g, '_').slice(0, 40) + '.json', JSON.stringify(out, null, 1), 'application/json'); return;
    }
    if (a === 'proto-rm') { proto = null; saveProto(); toast(tr.t('proto_removed')); refresh(true); return; }
    if (a === 'proto-site') {
      const nm = (proto && proto.name) || tr.t('proto_unnamed');
      if (!proto) proto = { name: nm, constraints: {}, sites: {}, guidance: state.guidance || 'rcr2019' };
      proto.sites[state.site] = Object.assign({}, proto.sites[state.site] || {}, siteEntryFromState(state)); saveProto(); toast(tr.t('proto_site_saved')); refresh(true); return;
    }
    if (a === 'proto-site-rm') { if (proto) { delete proto.sites[state.site]; saveProto(); } refresh(true); return; }
    if (a === 'site-defaults') { const d = siteDefaults(state.site); state.tumour = d.tumour; state.oars = d.oars; refresh(true); return; }
    if (a === 'json') { saveFile(fileStem() + '.json', exportJson(), 'application/json'); return; }
    if (a === 'tab') { state.ui = state.ui || {}; state.ui.tab = t.dataset.tab; persist(); renderResults(); return; }
    if (a === 'nav') { const el2 = $('#sec-' + t.dataset.i); if (el2) { if (t.dataset.i === '2') el2.open = true; el2.focus({ preventScroll: true }); el2.scrollIntoView({ behavior: 'smooth', block: 'start' }); } return; }
    if (a === 'theme') { const order = ['auto', 'light', 'dark'], cur = theme(); setTheme(order[(order.indexOf(cur) + 1) % 3]); return; }
    if (a === 'about') { $('#about').hidden = false; return; }
    if (a === 'docs') { if (t.dataset.tab) docTab = t.dataset.tab; renderDocs(); $('#docs').hidden = false; $('#refpop').hidden = true; return; }
    if (a === 'print') { window.print(); return; }
    if (a === 'undo') { timeTravel(hist, fut); return; }
    if (a === 'redo') { timeTravel(fut, hist); return; }
    if (a === 'cmp-swap') { const x = $('#cmp-a').value; state.ui = state.ui || {}; state.ui.cmpA = $('#cmp-b').value; state.ui.cmpB = x; persist(); renderResults();
      $('#compare [data-act="cmp-swap"]')?.focus({preventScroll:true}); return; }
    if (a === 'install') { if (installEvt) { installEvt.prompt(); installEvt = null; fillInstall(); } return; }
    if (a === 'backup') {
      const out = { app: 'RTGap', kind: 'backup', version: RT.VERSION, saved: new Date().toISOString(), cases: loadCases(), protocol: proto, current: JSON.parse(JSON.stringify(state)) };
      saveFile('RTGap-backup-' + out.saved.slice(0, 10) + '.json', JSON.stringify(out), 'application/json'); return;
    }
    if (a === 'guide-open') { $('#docs').hidden = true; if (EXAMPLES[t.dataset.ex]) { const s2 = EXAMPLES[t.dataset.ex](); s2.lang = state.lang; loadState(s2); } window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    if (a === 'csv-template') { saveFile('RTGap-patients-template.csv', '\ufeff' + CSV_HEAD + '\r\nRT-001,hn_scc,2026-10-05,35,2,\r\nRT-002,prostate,2026-10-12,20,3,2026-10-20 2026-10-21\r\n', 'text/csv'); return; }
    if (a === 'aud-csv') {
      const L = tr.t, q = (x) => '"' + String(x == null ? '' : x).replace(/"/g, '""') + '"', rows = $('#audit')._rows || [];
      const head = [L('rep_case'), L('s_site'), L('cat'), L('intr_n'), L('missed_n'), L('cause'), L('aud_ext0'), L('aud_ext'), L('allowance'), L('aud_ok'), 'Δ ' + L('col_t') + ' %', L('remaining')];
      saveFile('RTGap-audit-' + new Date().toISOString().slice(0, 10) + '.csv', '\ufeff' + [head].concat(rows.map((r) => [r.name, r.site, r.cat || '', r.nI, r.nF, r.cause ? L('cause_' + r.cause) : '', r.ext0, r.ext, r.max == null ? '' : r.max, r.within == null ? '' : (r.within ? 1 : 0), r.dT.toFixed(1), r.sched])).map((r) => r.map(q).join(',')).join('\r\n'), 'text/csv'); return;
    }
    if (a === 'docs-close') { $('#docs').hidden = true; return; }
    if (a === 'pre-start') { state.start = t.dataset.d; refresh(true); return; }
    if (a === 'tri-csv' || a === 'tri-pdf') {
      const rows = ($('#triage')._rows || []), L = tr.t, q = (x) => '"' + String(x == null ? '' : x).replace(/"/g, '""') + '"';
      const cells = (r, i) => r.err ? [i + 1, r.name, '', '', '', '', '', L('tri_err'), ''] : r.none ? ['', r.name, r.site, r.cat || '', 0, '', '', L('tri_unaff'), ''] : [i + 1, r.name, r.site, r.cat || '', r.n, r.ext, r.dT.toFixed(1), L('st_' + r.status) + ': ' + tr.head(r.head), r.rec && r.rec.family !== 'baseline' ? tr.optShort(r.rec) : ''];
      const head = ['#', L('rep_case'), L('s_site'), L('cat'), L('missed_n'), L('kpi_ext') + ' (' + L('days') + ')', 'Δ ' + L('col_t') + ' %', L('scen_dec'), L('remaining')];
      const stem = 'RTGap-outage-' + tri.from + '_' + tri.to;
      if (a === 'tri-csv') { saveFile(stem + '.csv', '\ufeff' + [head].concat(rows.map(cells)).map((r) => r.map(q).join(',')).join('\r\n'), 'text/csv'); return; }
      const wl = $('#triage')._load || '';
      window.RTPDF.buildList({ tr, title: L('tri_pdf_title'), kv: [[L('tri_from'), tr.date(RT.parseDate(tri.from))], [L('tri_to'), tr.date(RT.parseDate(tri.to))], [L('tri_n').replace(/^./, (c) => c.toUpperCase()), String(rows.length)]].concat(wl ? [[L('tri_load'), wl]] : []),
        cols: [{ label: '#', w: 0.05 }, { label: head[1], w: 0.25 }, { label: L('cat'), w: 0.08 }, { label: L('missed_n'), w: 0.09 }, { label: L('kpi_ext'), w: 0.09 }, { label: head[6], w: 0.09 }, { label: head[7], w: 0.35 }],
        rows: rows.map((r, i) => { const c = cells(r, i); return [{ t: String(c[0]), mono: true }, { t: c[1] + (c[2] ? ' · ' + c[2] : '') }, { t: String(c[3]), mono: true }, { t: String(c[4] || '–'), mono: true }, { t: c[5] === '' ? '–' : tr.sgi(c[5]), mono: true }, { t: c[6] === '' ? '–' : c[6], mono: true }, { t: c[7] + (c[8] ? ' · ' + c[8] : '') }]; }),
        notes: [L('tri_note'), L('disclaimer')] }).then((blob) => saveFile(stem + '.pdf', blob, 'application/pdf')).catch(() => toast(L('save_fail')));
      return;
    }
    if (a === 'tri-open') { const r = ($('#triage')._rows || [])[+t.dataset.i]; if (r && r.state) { loadState(JSON.parse(JSON.stringify(r.state))); toast(r.name); window.scrollTo({ top: 0, behavior: 'smooth' }); } return; }
    if (a === 'about-close') { $('#about').hidden = true; return; }
    if (a === 'intro-hide') { try { localStorage.setItem('rtgap.intro', '1'); } catch (e) { /* ignore */ } $('#intro').hidden = true; return; }
    if (a === 'intro-try') { loadState(EXAMPLES.hn_70()); const r0 = $('#results'); if (r0 && window.innerWidth <= 900) r0.scrollIntoView({ behavior: 'smooth' }); return; }
    if (a === 'share') { const u = shareUrl(); try { navigator.clipboard.writeText(u).then(() => toast(tr.t('share_ok')), () => window.prompt(tr.t('share_btn'), u)); } catch (e) { toast(tr.t('save_fail')); } return; }
    if (a === 'case-files') { openCaseDialog(false); return; }
    if (a === 'cancel-case') { $('#case-dialog').close(); return; }
    if (a === 'discard-case') { $('#case-dialog').close(); loadState(newCase()); return; }
    if (a === 'dialog-save' || a === 'case-save') {
      const dialog = a === 'dialog-save', dlg = $('#case-dialog');
      const result = writeCase($(dialog ? '#dialog-case-name' : '#save-name').value, dialog);
      if (result.error) {
        if (dialog) $('#case-save-error').textContent = tr.t(result.error);
        else toast(tr.t(result.error));
        return;
      }
      if (dialog) dlg.close();
      if (dialog && dlg.dataset.reset === '1') loadState(newCase());
      else { renderResults(); renderTriage(); renderAudit(); }
      toast(tr.t('saved_as') + ' ' + result.name);
      return;
    }
    if (a === 'case-load') { const c = loadCases()[+t.dataset.i]; if (c && c.state) { if ($('#case-dialog').open) $('#case-dialog').close(); const s2 = Object.assign(baseState(), c.state); s2.oars.forEach(fixOar); loadState(s2); toast(c.name); } return; }
    if (a === 'case-del') { const list = loadCases(); list.splice(+t.dataset.i, 1); storeCases(list); renderResults(); renderTriage(); renderAudit(); return; }
    if (a === 'add-err') { const p0 = model && model.p, f = p0 && p0.delivered.length ? p0.delivered[p0.delivered.length - 1] : null; state.errors.push({ date: f ? RT.iso(f.day) : '', dose: f ? +f.dose.toFixed(3) : null, slot: f ? f.slot : 0 }); refresh(true); return; }
    if (a === 'rm-err') {
      const row = +t.dataset.i;
      state.errors.splice(row, 1);
      const old = invalid; invalid = {};
      for (const [bind, value] of Object.entries(old)) {
        const match = /^errors\.(\d+)\.(.+)$/.exec(bind);
        if (!match || +match[1] < row) invalid[bind] = value;
        else if (+match[1] > row) invalid['errors.' + (+match[1] - 1) + '.' + match[2]] = value;
      }
      refresh(true); return;
    }
    if (a === 'copysum') { if(needsChoice(model))return; try { navigator.clipboard.writeText(summaryText()).then(() => toast(tr.t('copied')), () => toast(tr.t('save_fail'))); } catch (e) { toast(tr.t('save_fail')); } return; }
    if (a === 'copy') { try { navigator.clipboard.writeText(exportJson()).then(() => toast(tr.t('copied')), () => toast(tr.t('save_fail'))); } catch (e) { toast(tr.t('save_fail')); } return; }
    if (a === 'sheet') { const stem=fileStem(), old = t.textContent; t.textContent = tr.t('busy'); t.disabled = true; makeSheet().then((blob) => blob && saveFile(stem + '-sheet.pdf', blob, 'application/pdf')).catch(() => toast(tr.t('save_fail'))).then(() => { t.textContent = old; t.disabled = false; }); return; }
    if (a === 'pdf') { const stem=fileStem(), old = t.textContent; t.textContent = tr.t('busy'); t.disabled = true; makePdf().then((blob) => blob && saveFile(stem + '.pdf', blob, 'application/pdf')).catch(() => toast(tr.t('save_fail'))).then(() => { t.textContent = old; t.disabled = false; }); return; }
    if (a === 'dock') { const d = $('#decision') || $('#results'); d.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  }
  const theme = () => { try { return localStorage.getItem('rtgap.theme') || 'auto'; } catch (e) { return 'auto'; } };
  function setTheme(v) {
    try { localStorage.setItem('rtgap.theme', v); } catch (e) { /* ignore */ }
    if (v === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', v);
    const b = $('#theme'); if (b) { b.innerHTML = '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><circle cx="10" cy="10" r="7" fill="' + (v === 'dark' ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="1.8"/>' + (v === 'auto' ? '<path d="M10 3a7 7 0 0 1 0 14z" fill="currentColor"/>' : '') + '</svg>'; b.title = tr.t('theme_' + v); b.setAttribute('aria-label', tr.t('theme_' + v)); }
  }
  function importReport(j){
    const s=fromCase(j.case || j,j.case && j.protocol || {});
    const r=j.report;
    if(!r)return loadState(s);
    // Reconstruct from the inputs, never trust imported doses or decision flags.
    // An older custom suggestion must be reviewed as the entered course.
    const suggested=r.role==='suggested' && r.key!=='custom';
    s.sel=suggested?null:(typeof r.key==='string' && r.key || '__review');
    loadState(s);
    if(model.error || !model.report)return;
    const o=model.sel;
    const id=RT.checksum({input:model.checksum,course:selectionId(model,o),role:r.role});
    if(['suggested','selected'].includes(r.role) && j.rtgap===RT.VERSION && r.input===model.checksum && id===r.id && r.key===o.key &&
       r.suggestion===(model.dec.recommended?.key||null)){
      if(r.role==='selected' && selectOption(o.key)){ refresh(true); return; }
      if(suggested && o===model.dec.recommended)return;
    }
    state.sel=o.key;
    delete state.selectionId;
    refresh(true);
    toast(choiceText('Ελέγξτε ξανά το σχήμα πριν από την εξαγωγή.','Review the schedule again before export.'));
  }
  function loadState(s) { const notice = $('#import-error'); if (notice) notice.remove(); s.lang = state.lang; state = s; invalid = {}; tr = I.make(state.lang); refresh(true); }
  // ------------------------------------------------------------------ guided tour
  // Walks through the page on a ready example. The case that was open is put back when the tour closes.
  const TOUR = [
    { sel: '#sec-1' }, { sel: '#sec-2' }, { sel: '#sec-3' },
    { sel: '#decision' }, { sel: '#impact .schedule-impact', tab: 'plan' },
    { sel: '#detail', tab: 'plan' }, { sel: '#results .pane .card', tab: 'opts' },
    { sel: '#mc', tab: 'an' }, { sel: '#sec-6', open: 'sec-6' }, { sel: '#report', tab: 'rep' }, { sel: '#more summary' },
  ];
  let tour = null;
  function tourStart() {
    if (tour) return;
    $('#about').hidden = true; $('#docs').hidden = true; $('#refpop').hidden = true; hideTip();
    const hadCase = !!(model && model.p && model.p.missed && model.p.missed.length);
    tour = { i: 0, snap: hadCase ? JSON.stringify(state) : null, back: document.activeElement };
    const ex = EXAMPLES.hn_70(); ex.ui = { tab: 'plan' }; loadState(ex);
    const root = document.createElement('div'); root.id = 'tour';
    root.innerHTML = '<div class="tour-block"></div><div class="tour-hole"></div><div class="tour-card" role="dialog" aria-modal="true" aria-labelledby="tour-t"></div>';
    document.body.appendChild(root); document.body.classList.add('touring');
    tourShow();
  }
  function tourShow() {
    const st = TOUR[tour.i], txt = tr.t('tour')[tour.i], L = tr.t;
    if (st.tab && (!state.ui || state.ui.tab !== st.tab)) { state.ui = state.ui || {}; state.ui.tab = st.tab; renderResults(); }
    if (st.open) { const d = document.getElementById(st.open); if (d && !d.open) d.open = true; }
    const card = $('#tour .tour-card'), last = tour.i === TOUR.length - 1;
    card.innerHTML = `<div class="tour-n">${tour.i + 1} / ${TOUR.length}</div><h3 id="tour-t">${esc(txt[0])}</h3><p>${esc(txt[1])}</p>
      <div class="rowbtn"><button type="button" class="btn sm" data-act="tour-end">${esc(L('tour_close'))}</button><span style="flex:1"></span>${tour.i ? `<button type="button" class="btn sm" data-act="tour-prev">${esc(L('tour_prev'))}</button>` : ''}<button type="button" class="btn sm pri" data-act="${last ? 'tour-end' : 'tour-next'}" id="tour-go">${esc(L(last ? 'tour_done' : 'tour_next'))}</button></div>`;
    const go = () => {
      const el = document.querySelector(st.sel); tour.el = el;
      if (el) { const r = el.getBoundingClientRect(), vh = window.innerHeight; el.scrollIntoView({ block: r.height > vh * 0.6 ? 'start' : 'center', behavior: 'auto' }); if (r.height > vh * 0.6) window.scrollBy(0, -70); }
      tourPlace(); const b = $('#tour-go'); if (b) b.focus({ preventScroll: true });
    };
    go(); if (st.sel === '#mc') { setTimeout(() => { if (tour && TOUR[tour.i] === st) go(); }, 700); }
  }
  function tourPlace() {
    if (!tour) return;
    const hole = $('#tour .tour-hole'), card = $('#tour .tour-card'), el = tour.el, vw = document.documentElement.clientWidth, vh = window.innerHeight, small = vw < 700;
    let r = el ? el.getBoundingClientRect() : null;
    if (!r || !r.width) { hole.style.cssText = 'left:50%;top:50%;width:0;height:0'; card.style.cssText = 'left:50%;top:50%;transform:translate(-50%,-50%)'; return; }
    const pad = 6, x = Math.max(4, r.left - pad), y = Math.max(4, r.top - pad), x2 = Math.min(vw - 4, r.right + pad), y2 = Math.min(vh - 4, r.bottom + pad);
    hole.style.cssText = `left:${x}px;top:${y}px;width:${Math.max(0, x2 - x)}px;height:${Math.max(0, y2 - y)}px`;
    card.style.cssText = '';
    if (small) { const top = (y + y2) / 2 > vh / 2; card.style.cssText = `left:8px;right:8px;${top ? 'top:8px' : 'bottom:8px'}`; return; }
    const cw = card.offsetWidth, ch = card.offsetHeight;
    let cx, cy;
    if (x2 + 14 + cw <= vw - 8) { cx = x2 + 14; cy = Math.min(Math.max(8, y), vh - ch - 8); }
    else if (x - 14 - cw >= 8) { cx = x - 14 - cw; cy = Math.min(Math.max(8, y), vh - ch - 8); }
    else if (y2 + 12 + ch <= vh - 8) { cx = Math.min(Math.max(8, x), vw - cw - 8); cy = y2 + 12; }
    else if (y - 12 - ch >= 8) { cx = Math.min(Math.max(8, x), vw - cw - 8); cy = y - 12 - ch; }
    else { cx = vw - cw - 16; cy = vh - ch - 16; }
    card.style.cssText = `left:${cx}px;top:${cy}px`;
  }
  function tourEnd() {
    if (!tour) return; const t0 = tour; tour = null;
    const root = $('#tour'); if (root) root.remove(); document.body.classList.remove('touring');
    if (t0.snap) { try { loadState(JSON.parse(t0.snap)); } catch (e) { /* keep the example */ } }
    window.scrollTo({ top: 0 }); if (t0.back && t0.back.focus && document.contains(t0.back)) t0.back.focus({ preventScroll: true });
  }
  window.addEventListener('scroll', () => { if (tour) tourPlace(); }, { passive: true, capture: true });
  window.addEventListener('resize', () => { if (tour) tourPlace(); });
  document.addEventListener('keydown', (ev) => {
    if (!tour) return;
    if (ev.key === 'Escape') { ev.preventDefault(); tourEnd(); }
    else if (ev.key === 'ArrowRight' && tour.i < TOUR.length - 1) { ev.preventDefault(); tour.i++; tourShow(); }
    else if (ev.key === 'ArrowLeft' && tour.i > 0) { ev.preventDefault(); tour.i--; tourShow(); }
    else if (ev.key === 'Tab') { const f = [...document.querySelectorAll('#tour .tour-card button')]; if (!f.length) return; const i = f.indexOf(document.activeElement); ev.preventDefault(); f[(i + (ev.shiftKey ? -1 : 1) + f.length) % f.length].focus(); }
  }, true);
  if (/[#&]tour\b/.test(location.hash || '')) { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* ignore */ } setTimeout(tourStart, 350); }
  // hover / focus tooltip for the (?) buttons; a click opens the full note with references
  const tip = document.createElement('div'); tip.id = 'tip'; tip.setAttribute('role', 'tooltip'); tip.hidden = true; document.body.appendChild(tip);
  let tipFor = null, tipBy = '';
  function showTip(btn, by) {
    tipBy = by;
    const h = helpEntry(btn.dataset.gl); if (!h) return;
    tip.innerHTML = `<b>${esc(h[0])}</b>${esc(h[1])}${h[2] && h[2].length ? `<span class="tip-more">${esc(tr.vm('tip_more'))}</span>` : ''}`; tip.hidden = false;
    if (tipFor && tipFor !== btn) tipFor.removeAttribute('aria-describedby');
    tipFor = btn; btn.setAttribute('aria-describedby', 'tip'); placeTip();
  }
  function placeTip() {
    if (!tipFor) return;
    const r = tipFor.getBoundingClientRect(), w = tip.offsetWidth, ht = tip.offsetHeight, vw = document.documentElement.clientWidth, vh = window.innerHeight;
    if (r.bottom < 0 || r.top > vh || !r.width) { hideTip(); return; }
    const x = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), vw - w - 8);
    let y = r.bottom + 8; if (y + ht > vh - 8) y = Math.max(8, r.top - ht - 8);
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  }
  function hideTip() { if (tipFor) tipFor.removeAttribute('aria-describedby'); tipFor = null; tip.hidden = true; }
  const isHelp = (el) => el && el.closest && el.closest('.help[data-gl]');
  document.addEventListener('mouseover', (ev) => { const b = isHelp(ev.target); if (b) { if (b !== tipFor) showTip(b, 'hover'); } else if (tipFor && tipBy === 'hover') hideTip(); });
  document.addEventListener('focusin', (ev) => { const b = isHelp(ev.target); if (b) { if (b.matches(':focus-visible')) showTip(b, 'focus'); } else if (tipFor) hideTip(); });
  window.addEventListener('scroll', () => { if (tipFor) placeTip(); }, { passive: true, capture: true });
  window.addEventListener('resize', () => { if (tipFor) placeTip(); });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && tipFor) hideTip(); });
  document.addEventListener('input', onInput);
  document.addEventListener('change', (ev) => {
    const t = ev.target;
    if (t.id === 'ex') { if (t.value) loadState(EXAMPLES[t.value]()); t.value = ''; return; }
    if (t.id === 'tri-from' || t.id === 'tri-to') { tri[t.id === 'tri-from' ? 'from' : 'to'] = t.value; if (t.id === 'tri-from' && (!tri.to || tri.to < tri.from)) tri.to = tri.from; renderTriage(); return; }
    if (t.id === 'proto-imp') {
      const f = t.files && t.files[0]; if (!f) return;
      f.text().then((txt) => {
        const ign = []; proto = normProto(JSON.parse(txt), ign); saveProto();
        const notice = $('#import-error'); if (notice) notice.remove();
        state.c = Object.assign(C0(), { chemo_dates: state.c.chemo_dates || [] }); state.guidance = proto.guidance;
        refresh(true); toast(tr.t('proto_loaded') + (ign.length ? ' ' + tr.t('proto_ignored') + ': ' + ign.slice(0, 4).join(', ') + (ign.length > 4 ? '…' : '') : ''));
      }).catch(e => e.validation ? explainImportError(e) : toast(tr.t('proto_fail'))); return;
    }
    if (t.id === 'cmp-a' || t.id === 'cmp-b') { state.ui = state.ui || {}; state.ui[t.id === 'cmp-a' ? 'cmpA' : 'cmpB'] = t.value; persist(); renderResults();
      document.getElementById(t.id)?.focus({preventScroll:true}); return; }
    if (t.id === 'bk-imp') {
      const f = t.files && t.files[0]; if (!f) return;
      f.text().then((txt) => {
        const j = JSON.parse(txt); if (j.app !== 'RTGap' || !Array.isArray(j.cases)) throw new Error('not a backup');
        const backupProtocol = j.protocol && normProto(j.protocol);
        const list = loadCases(); let n = 0;
        for (const c of j.cases.slice().reverse()) { if (!c || !c.name || !c.state) continue; const k = list.findIndex((x) => x.name === c.name); if (k >= 0) list.splice(k, 1); list.unshift(c); n++; }
        storeCases(list);
        if (backupProtocol) { proto = backupProtocol; saveProto(); }
        refresh(true); renderTriage(); renderAudit(); toast(n + ' ' + tr.t('bk_done') + (j.protocol ? ' · ' + tr.t('proto_title') : ''));
      }).catch(() => toast(tr.t('bk_fail'))); return;
    }
    if (t.id === 'csv-imp') { const f = t.files && t.files[0]; if (!f) return; f.text().then((txt) => { const r = importCsv(txt); renderResults(); renderTriage(); renderAudit(); toast(r.ok + ' ' + tr.t('csv_ok') + (r.bad.length ? ' · ' + tr.t('csv_bad') + ' ' + r.bad.slice(0, 8).join(', ') : '')); }).catch(() => toast(tr.t('csv_fail'))); return; }
    if (t.id === 'imp') { const f = t.files && t.files[0]; if (!f) return; t.value = ''; f.text().then((txt) => { const j = JSON.parse(txt); importReport(j); }).catch(explainImportError); return; }
    onInput(ev);
  });
  document.addEventListener('click', onClick);
  document.addEventListener('toggle', (ev) => { const d = ev.target; if (d && d.dataset && d.dataset.fold) { state.ui = state.ui || {}; if (!!state.ui[d.dataset.fold] !== d.open) { state.ui[d.dataset.fold] = d.open; persist(); } } }, true);
  document.addEventListener('keydown', (ev) => { if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches && ev.target.matches('tr[data-opt]')) { ev.preventDefault(); ev.target.click(); } if (ev.key === 'Escape') { $('#refpop').hidden = true; $('#about').hidden = true; $('#docs').hidden = true; } });
  // keyboard: arrows in the calendar and between tabs; focus stays inside an open dialog
  document.addEventListener('keydown', (ev) => {
    const tg = ev.target, k = ev.key; if (!tg || !tg.matches) return;
    if (tg.matches('#gbuild button[data-d]') && /^Arrow/.test(k)) {
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[k], nx = document.querySelector('#gbuild [data-d="' + RT.iso(RT.parseDate(tg.dataset.d) + step) + '"]');
      if (nx) { ev.preventDefault(); nx.focus(); } return;
    }
    if (tg.matches('#gapcal button[data-day]') && /^Arrow/.test(k)) {
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[k], nx = document.querySelector('#gapcal [data-day="' + RT.iso(RT.parseDate(tg.dataset.day) + step) + '"]');
      if (nx) { ev.preventDefault(); nx.focus(); } return;
    }
    if (tg.matches('[role="tab"]') && (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'Home' || k === 'End')) {
      const tabs = [...tg.parentElement.querySelectorAll('[role="tab"]')], i = tabs.indexOf(tg), j = k === 'Home' ? 0 : k === 'End' ? tabs.length - 1 : (i + (k === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      ev.preventDefault(); const sel = '[role="tab"][data-act="' + tabs[j].dataset.act + '"][data-tab="' + tabs[j].dataset.tab + '"]'; tabs[j].click(); const nb = document.querySelector(sel); if (nb) nb.focus(); return;
    }
    if (k === 'Tab') {
      const dlg = [...document.querySelectorAll('.modal')].find((x) => !x.hidden); if (!dlg) return;
      const f = [...dlg.querySelectorAll('button, a[href], input, select, summary')].filter((x) => x.offsetParent !== null); if (!f.length) return;
      if (ev.shiftKey && (document.activeElement === f[0] || !dlg.contains(document.activeElement))) { ev.preventDefault(); f[f.length - 1].focus(); }
      else if (!ev.shiftKey && (document.activeElement === f[f.length - 1] || !dlg.contains(document.activeElement))) { ev.preventDefault(); f[0].focus(); }
    }
  });
  let opener = null;
  new MutationObserver((ms) => { for (const m of ms) { const el = m.target; if (!el.classList || !el.classList.contains('modal')) continue; if (!el.hidden) { if (!el.contains(document.activeElement)) { opener = document.activeElement; const c = el.querySelector('.close'); if (c) c.focus(); } } else if (opener && document.body.contains(opener)) { opener.focus(); opener = null; } } }).observe(document.body, { attributes: true, attributeFilter: ['hidden'], subtree: true });
  let themeBefore = null;
  window.addEventListener('beforeprint', () => { themeBefore = document.documentElement.getAttribute('data-theme'); document.documentElement.setAttribute('data-theme', 'light'); printing = true; renderResults(); });
  window.addEventListener('afterprint', () => { printing = false; if (themeBefore) document.documentElement.setAttribute('data-theme', themeBefore); else document.documentElement.removeAttribute('data-theme'); renderResults(); });
  document.addEventListener('keydown', (ev) => {
    if (!(ev.ctrlKey || ev.metaKey) || ev.altKey || (ev.key !== 'z' && ev.key !== 'Z' && ev.key !== 'y')) return;
    const tg = ev.target; if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.tagName === 'SELECT')) return;
    ev.preventDefault(); if (ev.key === 'y' || ev.shiftKey) timeTravel(fut, hist); else timeTravel(hist, fut);
  });
  if (HOSTED) {
    try {
      const lk = document.createElement('link'); lk.rel = 'manifest'; lk.href = 'manifest.webmanifest'; document.head.appendChild(lk);
      const ic = document.createElement('link'); ic.rel = 'apple-touch-icon'; ic.href = 'icon-192.png'; document.head.appendChild(ic);
      if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { /* offline install not available */ });
      window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; fillInstall(); });
    } catch (e) { /* ignore */ }
  }
  $('#reset').addEventListener('click', () => openCaseDialog(true));
  window.addEventListener('resize', () => { drawChart(); drawMap(); drawHero(heroDone ? 'full' : undefined); });
  const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  if (mq && mq.addEventListener) mq.addEventListener('change', () => { drawChart(); drawMap(); });
  new MutationObserver(() => { drawChart(); drawMap(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { drawChart(); drawMap(); });

  const hot = window.claude && window.claude.hot;
  const start = (data) => { if (data && data.v === 3) state = Object.assign(baseState(), data); tr = I.make(state.lang); refresh(true); };
  requestAnimationFrame(drawHero);
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => { for (const e of es) $('#dock').classList.toggle('show', !e.isIntersecting); }, { threshold: 0 });
    const watch = () => { io.disconnect(); const d = $('#decision'); if (d) io.observe(d); else $('#dock').classList.remove('show'); };
    new MutationObserver(watch).observe($('#results'), { childList: true }); watch();
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (heroDone) drawHero('full'); });
  function explainImportError(e) {
    const why = e && e.validation && e.errors.length ? tr.issue(e.errors[0]) : '';
    const old = $('#import-error');
    if (old) old.remove();
    const box = document.createElement('div');
    box.id = 'import-error';
    box.className = 'toast';
    box.setAttribute('role','alert');
    box.textContent = tr.t('import_unchanged') + ' ' + (why || tr.t('import_fail')) + ' ';
    const close = document.createElement('button');
    close.type = 'button'; close.className = 'linkbtn'; close.textContent = tr.t('tour_close');
    close.onclick = () => box.remove(); box.appendChild(close);
    document.body.appendChild(box);

  }
  if (hot && hot.snapshot) hot.snapshot(() => state);
  if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || null);
  if (linkError) explainImportError(linkError);
  window.__rtgap = { oarReferences, fromCase, toCase, loadState, shareUrl, get state() { return state; }, model: () => model };
})();
