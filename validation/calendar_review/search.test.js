'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const rt=require('../../web/engine.js'), cr=require('./search.js');
rt.setSites(require('../../web/sites.json'));

const feb=d=>'2026-02-'+String(d).padStart(2,'0');
const p=(missed=[13],constraints={},other={})=>rt.plannerFromCase({
  site:'hn_scc', prescription:{start:'2026-01-05',n_fractions:35,dose_per_fraction:2},
  gap:{missed_dates:missed.map(feb)}, constraints,...other
});
function run(planner){
  const search=cr.search(planner);
  let r;
  do { r=search.next(); } while(!r.done);
  return r.value;
}
const weekdayOnly={allow_saturday:false,allow_sunday:false};
const fullWeek=[9,10,11,12,13];
const probe=(ab,h)=>({name:'point',alpha_beta:ab,dose_ratio:1,repair_half_time_h:h});

test('One missed Friday, four previously missed settings',()=>{
  const cases=[
    [weekdayOnly,[16],true,4], [{allow_saturday:false},[],false,1],
    [{allow_saturday:false},[16],true,5],[{allow_saturday:false},[16,17,18,19,20],true,1]
  ];
  for(const [w,chemo,bid,total] of cases){
    const res=run(p([13],{...w,allow_bid:bid,chemo_dates:chemo.map(feb)}));
    assert.equal(res.autoKeys.size,0);
    assert.equal(res.rows.length,total);
    for(const row of res.rows){
      assert(!row.picked && !row.automatic);
      assert.equal(row.v.reduce((a,b)=>a+b),6);
      for(const d of chemo)assert.equal(row.v[d-14],1);
    }
  }
});

test('RCR Appendix B Example 2, chronology and independent effect calculation',()=>{
  for(const h of [null,2.2,4.4,8.8]){
    const input=p(fullWeek,{bid_interval_h:6},{oars:[probe(3,h),probe(2,h)]});
    const result=run(input);
    assert.equal(result.rows.length,21);
    assert.equal(result.picked,'0022222');
    for(const [key,n,run] of [['0022222',5,5],['1121212',3,1]]){
      const o=result.rows.find(x=>x.key===key);
      assert.equal(o.nBid,n);
      assert.equal(o.run,run);
      assert.equal(o.T,46);
      assert.equal(o.end,rt.parseDate(feb(20)));
      assert(o.automatic && Math.abs(o.tumour.delta)<1e-8);
      for(const [j,ab] of [3,2].entries()){
        const expected=h?100*n*8*2**(-6/h)/(70*(ab+2)):0;
        assert(Math.abs(o.oars[j].deltaPct-expected)<1e-8);
      }
    }
  }
});

test('Consecutive BID limit, weekly cap, rolling peak and blocked dates are distinct',()=>{
  const noRun=run(p(fullWeek,{allow_consecutive_bid:false}));
  assert.deepEqual(noRun.rows.map(o=>o.key),['1121212']);
  const cap=run(p(fullWeek,{max_fractions_per_week:7}));
  assert(!cap.rows.length && cap.rejected.x_week);
  const iso=run(p([13],{max_fractions_per_week:5}));
  assert.deepEqual(iso.rows.map(o=>o.key),['0111111','1011111']);
  const rolling=run(p([13],{max_weekly_increase_pct:19.99}));
  assert(!rolling.rows.length && rolling.rejected.x_weekly);
  const unavailable=run(p([13],{}, {gap:{missed_dates:[feb(13)],unavailable_dates:[feb(18),feb(14)]}}));
  assert(unavailable.rows.length>0 && unavailable.rows.every(o=>o.v[4]===0 && o.v[0]===0));
});

test('Hard EQD2 constraint stays in force after date enumeration',()=>{
  const t={...probe(3,4.4),max_eqd2:72};
  const r=run(p(fullWeek,{}, {oars:[t]}));
  assert(r.rows.length>0 && r.rejected.x_limit);
  assert(r.rows.every(o=>o.nBid===3 && o.oars[0].eqd2<=72));
  assert(!r.rows.some(o=>o.key==='0022222'));
});

test('Reject unsupported workflows and input warnings without a partial list',()=>{
  const examples=[
    [p([13],{}, {gap:{missed_dates:[feb(13)],cause:'toxicity'}}),'policy'],
    [p([13],{}, {rules:{no_acceleration:true}}),'policy'],
    [p([13],{}, {guidance:'rcr5_draft'}),'policy'],
    [p([13],{}, {gap:{missed_dates:[feb(13)],dose_errors:[{date:feb(12),dose:1}]}}),'complex'],
    [p([13],{}, {gap:{missed_dates:[feb(13)],extra_delivered:[feb(12)]}}),'complex'],
    [p([13],{}, {brachy:{fractions:[{date:feb(18),dose:3}]}}),'complex'],
    [p([13],{}, {prescription:{start:'2026-01-05',phases:[{n_fractions:35,levels:{a:2,b:1}}]}}),'complex'],
    [p([13],{bid_interval_h:5.99}),'review'],
    [{...p([5]),resume:rt.parseDate('2026-01-05')},'long'],
    [p([]),'window']
  ];
  for(const [input,reason] of examples)assert.deepEqual(run(input),{reason});
});

test('Day 14, no-dose-change rules, and a cross-year calendar',()=>{
  const long=run(p([5,6],{allow_dose_change:false,allow_extra_fractions:false}));
  assert.equal(long.days.length,14);
  assert.equal(long.rows.length,91);
  assert(long.rows.every(x=>x.v.reduce((a,b)=>a+b)===12));
  const cross=run(p([],{max_fractions_per_week:6},{
    prescription:{start:'2026-11-23',n_fractions:35,dose_per_fraction:2},
    gap:{missed_dates:['2026-12-24','2026-12-29']}
  }));
  assert(cross.rows.length && cross.days.length===10);
  // Monday 28 Dec was delivered. Tuesday 29 Dec was missed. The ISO week ends on 3 Jan.
  const first=o=>o.v.slice(0,5).reduce((a,b)=>a+b,0);
  assert(cross.rows.some(o=>first(o)===5));
  assert(cross.rows.every(o=>1+first(o)<=6 && o.v.slice(5).reduce((a,b)=>a+b,0)<=6));
});

test('Counterexample, a regular day must be left vacant to meet the rolling limit',()=>{
  const plan=p([],{...weekdayOnly,max_weekly_increase_pct:20},{
    gap:{missed_dates:['2026-01-26','2026-01-27','2026-02-09']}
  });
  const first=run(plan);
  assert.equal(first.rows.length,0);
  assert.equal(first.tested,84);
  const it=cr.search(plan,true);
  let result;
  do {result=it.next();} while(!result.done);
  const rows=result.value.rows;
  assert.equal(rows.length,40);
  assert.deepEqual([1,2,3].map(n=>rows.filter(r=>r.vacant.length===n).length),[20,14,6]);
  assert(rows.every(r=>r.weekly<=20+1e-8 && r.v.reduce((a,b)=>a+b)===12));
});

test('Retry only moves a conflicting second slot and preserves the remaining days',()=>{
  const plan=p([13],{...weekdayOnly,chemo_dates:[feb(16)]});
  const result=run(plan);
  assert.equal(result.rows.length,4);
  for(const row of result.rows){
    assert.equal(row.retry.prior,'0021111');
    assert.equal(row.retry.from,rt.parseDate(feb(16)));
    assert.equal(row.retry.to,rt.parseDate(feb(14+row.v.indexOf(2))));
    assert(!row.picked && !row.automatic);
  }
  const ordinary=run(p([13],{chemo_dates:[feb(16)]}));
  assert(ordinary.autoKeys.size>0);
  assert(ordinary.rows.every(row=>!row.retry));
  const twoClashes=run(p([12,13],{...weekdayOnly,chemo_dates:[feb(16),feb(18)]}));
  assert(twoClashes.rows.length>0 && twoClashes.rows.every(row=>!row.retry));
  const denied=run(p([13],{...weekdayOnly,chemo_dates:[feb(16)],max_weekly_increase_pct:19.99}));
  assert.equal(denied.rows.length,0);
});

test('Calendar weeks and rolling windows can diverge at the same weekly count',()=>{
  const plan=p([10,11],{...weekdayOnly,max_weekly_increase_pct:20});
  const result=run(plan);
  assert.equal(result.autoKeys.size,0);
  assert.equal(result.rows.length,3);
  const x=cr.explain(plan,result,result.rows.find(r=>r.key==='210011112'));
  assert.equal(x.distance,1);
  assert.deepEqual(x.issues.map(w=>w.code),['x_weekly']);
  assert.deepEqual(x.prior,[2,1,0,0,2,1,1,1,1]);
  assert.deepEqual([x.previous.count,x.current.count],[6,6]);
  assert.deepEqual([x.previous.peak,x.current.peak],[14,12]);
  assert.deepEqual([x.previous.end,x.current.end].map(rt.iso),[feb(18),feb(20)]);
  assert.equal(run(p([10,11],{...weekdayOnly,max_weekly_increase_pct:19.99})).rows.length,0);
  const relaxed=p([10,11],weekdayOnly);
  const original=run(relaxed);
  assert(original.autoKeys.size>0);
  assert.equal(cr.explain(relaxed,original,original.rows[0]),null);
});

test('A Sunday can be the sole extra slot and two clashes can require two transfers',()=>{
  const sunday=p([13],{allow_saturday:false,allow_sunday:true,allow_bid:false});
  const res=run(sunday);
  const x=cr.explain(sunday,res,res.rows[0]);
  assert.deepEqual(x.issues.map(w=>w.code),['x_sat']);
  assert.equal(x.prior.join(''),'1011111');
  assert.equal(res.rows[0].key,'0111111');
  const two=p([5,6],{...weekdayOnly,chemo_dates:[feb(9),feb(11)],max_fractions_per_week:6});
  const rr=run(two);
  assert.equal(rr.autoKeys.size,0);
  assert.equal(rr.rows.length,15);
  assert.equal(Math.min(...rr.rows.map(r=>cr.explain(two,rr,r).distance)),2);
});

test('Grouped windows retain the two independent tradeoffs and respect hard caps',()=>{
  const input=require('../orbit119/long.json');
  function review(changes, extra={}){
    const plan=rt.plannerFromCase({...input,...extra,constraints:{...input.constraints,...changes}});
    return run(plan);
  }
  const ordinary=review({});
  assert.equal(ordinary.days.length,16);
  assert(ordinary.compact);
  const counts=(r,b,peak)=>r.rows.filter(o=>o.nBid===b && Math.abs(o.weekly-peak)<1e-7).reduce((n,o)=>n+o.ways,0);
  assert.equal(counts(ordinary,1,40),7);
  assert.equal(counts(ordinary,3,20),4);
  const restricted=review({max_weekly_increase_pct:20});
  assert.equal(counts(restricted,1,40),0);
  assert.equal(counts(restricted,3,20),4);
  assert(restricted.rows.every(o=>o.weekly<=20+1e-7));
  const holiday=review({chemo_dates:['2026-02-09']},{gap:{...input.gap,unavailable_dates:['2026-02-06']}});
  assert(holiday.rows.length>0 && holiday.rows.every(o=>o.v[4]===1 && o.v[1]===0));
  const limit=review({}, {oars:[{name:'Late',alpha_beta:3,max_eqd2:70.01,repair_half_time_h:4.4}]});
  assert.equal(limit.rows.length,0);
  assert(limit.rejected.x_limit);
  assert.equal(review({bid_interval_h:5.99}).reason,'review');
  assert.equal(review({}, {gap:{missed_dates:Array.from({length:7},(_,i)=>rt.iso(rt.parseDate('2026-01-19')+[0,1,2,3,4,7,8][i]))}}).reason,'large');
});

test('Comparison-only options cannot become recommendations or grid baselines',()=>{
  const cfg=require('../orbit119/fixtures/custom.json'), plan=rt.plannerFromCase(cfg), g=cfg.custom_options[0];
  const slots=g.dates.map(x=>({day:rt.parseDate(x),slot:0}));
  const custom=rt.customOption(plan,slots,g.dose);
  const d=rt.decide(plan,rt.options(plan).concat(custom));
  assert.equal(d.status,'clinical_decision');
  assert.equal(d.recommended,null);
  assert(d.feasible.includes(custom) && !d.candidates.includes(custom));
  const s=rt.sensitivity(plan,d,{},custom);
  assert.equal(s.sameFraction,45/81);
  assert.equal(s.option,custom);
  const central=rt.sensitivity(plan,d,{tumour_alpha_beta:[1],repopulation:[1],late_alpha_beta:[1],kickoff_shift_days:[0]});
  assert.equal(central.sameFraction,1);
});
