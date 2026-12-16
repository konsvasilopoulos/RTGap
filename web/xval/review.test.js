// Test the production state converters and compute path in isolation, using Node's built-ins.
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');
const RT = require('../engine.js');
const window = {RT, RTGAP_SITES:require('../sites.json')};
const source = name => fs.readFileSync(__dirname + '/../' + name + '.js', 'utf8');
vm.runInNewContext(source('i18n'), {window});
const app = source('app');
const cut = app.indexOf('// ------------------------------------------------------------------ small render helpers');
assert.ok(cut > 0);
vm.runInNewContext(app.slice(0, cut) + `
  window.check = (cfg, changes) => {
    state = Object.assign(fromCase(cfg), changes);
    return compute();
  };
})();`, {window, location:{hash:''}, localStorage:{getItem:()=>null}});
const {check} = window;
const day = i => '2026-02-' + String(i).padStart(2, '0');
const cfg = (n=35, gap={missed_dates:[day(13)]}, constraints={}) => ({
  site:'hn_scc', prescription:{start:'2026-01-05',n_fractions:n,dose_per_fraction:2}, gap, constraints
});
const wk6 = {missed_dates:[9,10,11,12,13].map(day)};
test('R01 – BID eligibility, defaults and explanatory text', () => {
  for(const hours of [4,5.99,6,6.01]){
    const m=check(cfg(35,wk6,{allow_saturday:false,allow_sunday:false,bid_interval_h:hours}));
    assert.equal(m.error,null);
    assert.equal(m.dec.feasible.some(o=>o.nBid),hours>=6);
    if(hours<6) {
      assert.ok(!m.dec.recommended?.nBid);
      const why=m.dec.rejected.find(o=>o.key==='bid').rejected.find(r=>r.code==='x_bid_interval');
      for(const lang of ['el','en']) assert.match(window.I18N.make(lang).reason(why),/6/);
    }
  }
  assert.equal(check(cfg()).p.c.bid_interval_h,6);
  assert.ok(!check(cfg(35,wk6,{allow_bid:false})).dec.feasible.some(o=>o.nBid));
  const history=check(cfg(35,{...wk6,extra_delivered:['2026-01-06']},{bid_interval_h:4}));
  assert.equal(history.p.delivered.length,26);
  assert.ok(history.p.inputWarnings.some(w=>w.code==='v_bid_interval'));
});
test('R01 – explicitly invalid intervals cannot silently default',()=>{
  for(const bid_interval_h of [null,'',NaN,0,-1,24])
    assert.throws(()=>RT.plannerFromCase(cfg(35,wk6,{bid_interval_h})));
});
test('R02 – actual Saturday, calendar scenarios and case rules survive reload',()=>{
  const first=RT.parseDate('2026-01-05');
  const delivered=Array.from({length:39},(_,i)=>first+i)
    .filter(x=>RT.weekday(x)<5||RT.iso(x)===day(7)).map(x=>({date:RT.iso(x),dose:2}));
  const c=cfg(35,{delivered,missed_dates:[day(13)],resume_date:day(16)},{allow_bid:false,allow_saturday:false,allow_sunday:false});
  c.rules={max_extension_days:1,ideal_extension_days:0,no_acceleration:false};
  c.scenarios={days:5};
  const direct=RT.plannerFromCase(c);
  assert.equal(direct.delivered.length,30);
  const a=check(c);
  for(const m of [a,check(JSON.parse(JSON.stringify(a.cfg)))]){
    assert.equal(m.error,null);
    assert.deepEqual(m.p.delivered,direct.delivered);
    assert.equal(m.p.remaining,5);
    assert.equal(m.p.rules.max,1);
    assert.equal(m.dec.status,RT.decide(direct).status);
    assert.equal(m.scen.find(r=>r.resume===direct.resume).baseExt,m.base.ext);
  }
});
test('R02 – explicit slot, dose, phase and second-fraction error',()=>{
  const c=cfg(35,{delivered:[{date:'2026-01-05',dose:2},{date:'2026-01-06',dose:1.75,phase:1},
    {date:'2026-01-06',slot:1,dose:1.75,phase:1}],missed_dates:['2026-01-07'],
    dose_errors:[{date:'2026-01-06',slot:1,dose:1.8}]});
  c.prescription={start:'2026-01-05',phases:[{n_fractions:1,levels:{PTV:2}},{n_fractions:34,levels:{PTV:1.75}}]};
  const a=check(c), b=check(JSON.parse(JSON.stringify(a.cfg)));
  for(const m of [a,b]){
    assert.equal(m.error,null);
    assert.deepEqual(m.p.delivered,RT.plannerFromCase(c).delivered);
    assert.equal(m.p.doseErrors[0].slot,1);
    assert.equal(m.p.delivered[2].dose,1.8);
    assert.equal(m.p.delivered[2].phase,1);
  }
});
test('R02 – reject conflicting records, preserve an explicit empty history',()=>{
  const f={date:'2026-01-06',dose:2};
  for(const delivered of [[f,f],[{...f,slot:1}],[{...f,dose:-1}],[{...f,phase:1}]])
    assert.throws(()=>RT.plannerFromCase(cfg(35,{...wk6,delivered})));
  assert.equal(check(cfg(35,{...wk6,delivered:[]})).p.delivered.length,0);
});
for(const autoDose of [false,true]) test('R03 – exact count or no result, autoDose='+autoDose,()=>{
  const given={on:true,autoDose,n:4,d:2,bid:2,sat:true,sun:true};
  const m=check(cfg(33),{given});
  assert.equal(m.p.remaining,4);
  assert.equal(m.given,null);
  assert.ok(m.error?.some(e=>e.code==='e_given_count'));
  assert.ok(!m.cfg.custom_options);
  const b=check(cfg(33),{given:{...given,sat:false,sun:false}});
  assert.equal(b.error,null);
  assert.equal(b.given.nNew,4);
  assert.equal(b.given.nBid,2);
  assert.equal(check(JSON.parse(JSON.stringify(b.cfg))).given.nNew,4);
  assert.ok(check(cfg(33),{given:{...given,bid:3}}).error);
});
test('R02 – reject unsupported parameters, impossible dates and duplicate corrections',()=>{
  const f={date:'2026-01-05',dose:2};
  const c=cfg(35,{...wk6,delivered:[f]});
  for(const bad of [{...c,rules:{no_dose_compensation:true}}, {...c,tumour:{repair_half_time_h:1}},
      {...c,gap:{...c.gap,delivered:[{date:'2026-01-32',dose:2}]}},
      {...c,gap:{...c.gap,dose_errors:[f,f]}}])
    assert.throws(()=>check(bad),e=>e.validation && ['e_history_loss','e_history_record','e_duplicate_correction'].includes(e.errors[0].code));
});
test('R03 – reject nonintegral requests and repeated or orphan BID dates',()=>{
  const given={on:true,autoDose:false,n:4,d:2,bid:2,sat:false,sun:false};
  for(const input of [{n:4.1},{bid:-1},{bid:1.2},{dates:[]},{dates:[day(16),day(16)]},
      {dates:[day(16)],bidDates:[day(17)]},{dates:[day(16)],bidDates:[day(16),day(16)]}]){
    const m=check(cfg(33),{given:{...given,...input}});
    assert.equal(m.given,null);
    assert.ok(m.error?.some(e=>e.code==='e_given_count'));
    assert.ok(!m.cfg.custom_options);
  }
});
test('R01 – manual BID below threshold is explicitly excluded, not selected',()=>{
  const given={on:true,n:4,d:2,bid:2};
  const m=check(cfg(33,{missed_dates:[day(13)]},{bid_interval_h:5.99}),{given});
  assert.ok(m.given.rejected.some(r=>r.code==='x_bid_interval'));
  assert.ok(!m.sel?.nBid);
});
test('R04 – final slots respect unavailability, history, BT and extra limits',()=>{
  const base=cfg(35,{missed_dates:[day(18)]});
  for (const [changes,first,n,why] of [
    [{gap:{...base.gap,unavailable_dates:[day(19)]}},19,3,'x_unavailable'],
    [{prescription:{...base.prescription,closed_dates:[day(19)]}},19,3,'x_unavailable'],
    [{brachy:{fractions:[{date:day(19),dose:5}]}},19,3,'x_brachy'],
    [{},17,3,'x_delivered'],[{},18,3,'x_before_resume'],
    [{constraints:{allow_extra_fractions:false}},19,4,'x_extra'],
    [{constraints:{max_extra_fractions:1}},19,5,'x_extra_cap'],
    [{constraints:{max_extra_fractions:1}},19,4,null],
    [{constraints:{allow_extra_fractions:false}},19,3,null]
  ]) {
    const dates=Array.from({length:n},(_,i)=>day(first+i));
    const m=check({...base,...changes,custom_options:[{dates,dose:2,strategy:'dose'}]});
    assert.equal(m.error,null);
    if(!why){ assert.ok(m.dec.feasible.includes(m.given)); continue; }
    assert.ok(m.dec.rejected.includes(m.given));
    assert.notEqual(m.sel,m.given);
    const reason=m.given.rejected.find(r=>r.code===why);
    assert.ok(reason,why);
    for(const lang of ['en','el']) assert.notEqual(window.I18N.make(lang).reason(reason),why);
  }
});
test('R05 – contradictory rates fail before merging, including zero and protocols',()=>{
  for(const [k,d] of [[.9,.75],[.9,.3],[0,0]]) {
    const tumour={k_bed_per_day:k,dprolif_eqd2_per_day:d};
    const invalid=e=>e.validation && e.errors[0].code==='e_dual_rate';
    assert.throws(()=>check({...cfg(),tumour}),invalid);
    assert.throws(()=>RT.plannerFromCase(cfg(),{sites:{hn_scc:{tumour}}}),invalid);
  }
});
test('R05 – rate precedence, zero, no kickoff and single-rate calibration',()=>{
  for(const [tumour,eq] of [[{k_bed_per_day:.9},56.5],[{dprolif_eqd2_per_day:.75},56.5],
      [{k_bed_per_day:0},70],[{dprolif_eqd2_per_day:0},70],[{k_bed_per_day:.9,kickoff_days:null},70]]) {
    const m=check({...cfg(),tumour});
    assert.ok(Math.abs(m.p.plannedTumour-eq)<1e-8);
    if('kickoff_days' in tumour) assert.ok(m.p.inputWarnings.some(w=>w.code==='v_no_tk'));
  }
  const protocol={sites:{hn_scc:{tumour:{dprolif_eqd2_per_day:.5}}}};
  assert.equal(RT.plannerFromCase(cfg(),protocol).plannedTumour.toFixed(2),'61.00');
  assert.equal(RT.plannerFromCase({...cfg(),tumour:{k_bed_per_day:.9}},protocol).plannedTumour.toFixed(2),'56.50');
});
test('R06 – completed dose deviations have no proposed dose or schedule',()=>{
  for(const [dose,delta] of [[4,8/3],[1,-13/12],[2,0]]) {
    const m=check(cfg(35,{dose_errors:[{date:day(20),dose}]}));
    assert.equal(m.p.remaining,0);
    assert.equal(m.dec.status,delta?'completed_deviation':'no_gap');
    assert.equal(m.sel,null);
    assert.equal(m.dec.recommended,null);
    assert.ok(Math.abs(RT.errorEffect(m.p,m.p.tumour)-delta)<1e-8);
    if(delta){
      assert.ok(m.dec.trace.length);
      assert.ok(!m.p.inputWarnings.some(w=>w.code==='v_all_delivered'));
      for(const lang of ['el','en']){
        const i=window.I18N.make(lang);
        assert.notEqual(i.head(m.dec.head),m.dec.head.code);
        assert.ok(i.trace(m.dec.trace[0]).includes('EQD2'));
      }
    }
  }
});
test('R12 – strict case dates, leap years and year-end',()=>{
  for(const valid of ['2024-02-29','2026-12-31','2027-01-01'])
    assert.equal(RT.iso(RT.parseDate(valid)),valid);
  for (const bad of [day(30),'2025-02-29','2026-04-31','2026-13-01',day(10)+'extra',day(10)+'T12:00','20260210',20260210]){
    assert.throws(()=>RT.parseDate(bad));
    assert.throws(()=>check(cfg(35,{missed_dates:[bad]})));
  }
  const bad=day(30);
  for(const part of [{prescription:{...cfg().prescription,start:bad}},{prescription:{...cfg().prescription,closed_dates:[bad]}},
    {gap:{resume_date:bad}},{gap:{unavailable_dates:[bad]}},{brachy:{fractions:[{date:bad,dose:5}]}},
    {constraints:{chemo_dates:[bad]}},{custom_options:[{dates:[bad],dose:2}]},{scenarios:{outage_start:bad}},
    {scenarios:{resume_dates:[bad]}}])
    assert.throws(()=>check({...cfg(),...part}),e=>e.validation && e.errors[0].code==='e_date');
});
test('R05 – invalid single rate cannot inherit a site value or silently become zero',()=>{
  for (const rate of [null,'',-1,true,Infinity]) {
    assert.throws(()=>check({...cfg(),tumour:{dprolif_eqd2_per_day:rate}}),
      e=>e.validation && e.errors[0].code==='e_rate');
  }
});
