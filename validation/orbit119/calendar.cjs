const fs=require('fs'), assert=require('node:assert/strict');
const R=require('./engine.cjs'), cr=require('../calendar_review/search.js');
const cases=JSON.parse(fs.readFileSync(0,'utf-8'));
const totals={};
for(const [id,cfg,cells] of cases){
  const p=R.plannerFromCase(cfg), job=cr.search(p);
  let step; do{step=job.next()}while(!step.done);
  const x=step.value;
  const label=x.reason || (x.compact?'grouped':'direct');
  totals[label]=(totals[label]||0)+1;
  if(x.reason){
    assert.equal(x.reason,'review');
    assert.equal(cfg.constraints.bid_interval_h,5.99);
    continue;
  }
  for(const [b,peak,count] of cells){
    const hits=x.rows.filter(r=>r.nBid===b && Math.abs(r.weekly-peak)<1e-7);
    assert.equal(hits.reduce((n,r)=>n+r.ways,0),count,'group size '+id);
    for(const r of hits){
      assert.ok(r.oars[0].deltaPct<=(cfg.constraints.max_late_increase_pct??Infinity)+1e-8);
      assert.equal(r.end,p.plannedEnd);
    }
  }
}
console.log('Fixed-dose calendar replay',totals);
assert.deepEqual(totals,{direct:124,grouped:184,review:34});
