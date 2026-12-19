// Expose only calculator outputs. The independent checker reconstructs eligibility.
const R=require('./engine.cjs'), readline=require('readline');
const origin=R.parseDate('2026-01-05');
const signature=d=>[d.status,d.recommended?.key||null];
const rx=readline.createInterface({input:process.stdin});
rx.on('line',line=>{
 const cfg=JSON.parse(line),p=R.plannerFromCase(cfg),opts=R.options(p),d=R.decide(p,opts);
 const brief=o=>[o.key,o.family,o.strategy,o.d,o.newFx.map(f=>f.day-origin),o.tumour.deltaPct,o.maxLateIncPct,o.rejected.map(r=>r.code),o.weeklyInc];
 const data={result:signature(d),all:opts.map(brief),resume:p.resume-origin};
 data.reverse=signature(R.decide(p,opts.slice().reverse()));
 console.log(JSON.stringify(data));
});
