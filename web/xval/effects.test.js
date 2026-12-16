'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const RT = require('../engine.js');
const effects = require('../effects.js');
RT.setSites(require('../sites.json'));

function options() {
  const p = RT.plannerFromCase({
    site:'hn_scc', prescription:{ start:'2026-01-05',n_fractions:35,dose_per_fraction:2 },
    gap:{ missed_dates:['2026-02-13'] },
    constraints:{ allow_saturday:true,allow_sunday:false,allow_bid:true,bid_interval_h:6 }
  });
  const d = RT.decide(p);
  const get = key => d.feasible.find(o => o.key === key);
  return { p, sat:get('sat'), bid:get('bid'), base:get('none') };
}
const close = (x,y) => assert.ok(Math.abs(x-y)<1e-9, x+' versus '+y);
test('Missed Friday: the original plan remains the reference in either order', () => {
  const {p,sat,base} = options();
  const before = JSON.stringify([sat,base]);
  const a = effects.chartData(p,base,sat);
  const b = effects.chartData(p,sat,base);
  // Three extra days after kick-off, K=0.9 Gy BED/day and alpha/beta=10 Gy.
  close(a.rows[0].delta[0], -3*0.9/1.2);
  close(a.rows[0].delta[1],0);
  assert.equal(a.limit,b.limit);
  a.rows.forEach((r,i)=>{
    assert.deepEqual(r.delta.slice().reverse(),b.rows[i].delta);
    assert.ok(r.delta.every(d=>Math.abs(d)<=a.limit));
  });
  assert.equal(before, JSON.stringify([sat,base]));
});
test('A common end date can coexist with different OAR values',()=>{
  const {p,sat,bid}=options();
  assert.equal(sat.end,bid.end);
  const {rows}=effects.chartData(p,sat,bid);
  assert.equal(rows.length,p.tumours.length+p.oars.length);
  for(const [i,t] of p.oars.entries()){
    const row=rows[p.tumours.length+i];
    close(row.delta[0],0);
    close(row.delta[1],RT.tissueEqd2(t,bid.course,6)-p.plannedOars[i]);
  }
});
const value=(delta, name='test')=>({name,planned:10,eqd2:10+delta,delta});
test('Multiple targets, duplicate OAR labels, sub-centigray changes and zero span',()=>{
  const p={tumours:[{},{}],oars:[{},{}]};
  const a={tumour:value(0),levels:[value(0)],oars:[value(0),value(0)]};
  const b={tumour:value(-1e-13),levels:[value(-2)],oars:[value(0.002),value(1.5)]};
  const data=effects.chartData(p,a,b);
  assert.deepEqual(data.rows.map(r=>r.delta[1]),[0,-2,0.002,1.5]);
  assert.deepEqual(data.rows.map(r=>r.target),[true,true,false,false]);
  assert.ok(effects.chartData(p,a,a).limit>0);
  b.oars[0].planned=9;
  assert.equal(effects.chartData(p,a,b),null);
  b.oars[0]=value(NaN);
  assert.equal(effects.chartData(p,a,b),null);
  b.oars.pop();
  assert.equal(effects.chartData(p,a,b),null);
});
test('No organs configured and tiny changes remain distinct from zero',()=>{
  const p={remaining:1,tumours:[{}],oars:[],rx:{multilevel:false}};
  const o={tumour:value(-0.002),levels:[],oars:[]};
  const tr={t:s=>s,optTitle:()=>''};
  const html=effects.render({p},o,o,false,{lang:'en',tr,esc:s=>s,hasTime:()=>false});
  assert.match(html,/No OARs specified/);
  assert.match(html,/−0\.002/);
  assert.equal(effects.render({p:{...p,remaining:0}},o,o,false,{lang:'en',tr}),'');
});
