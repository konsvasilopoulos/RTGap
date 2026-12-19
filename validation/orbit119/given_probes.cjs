const R=require('./engine.cjs'),fs=require('fs');
const start=R.parseDate('2026-01-05'),days=Array.from({length:35},(_,i)=>R.iso(start+Math.floor(i/5)*7+i%5));
let tested=0;
for(const gap of [3,4,5,6,7,8,10])for(const left of [1,2,3,4,5,6,7,8,9,10,12,15,20])for(const late of [1,2,3,4,5])for(const tumour of [1,2,3]){
 const cfg={site:'hn_scc',prescription:{start:days[0],n_fractions:35,dose_per_fraction:2},gap:{missed_dates:days.slice(35-left-gap,35-left)},oars:[{name:'Late',alpha_beta:3,dose_ratio:1,repair_half_time_h:4.4},{name:'Cord',alpha_beta:2,dose_ratio:.6,repair_half_time_h:4.4}],constraints:{allow_saturday:false,allow_sunday:false,allow_bid:false,max_tumour_deficit_pct:tumour,max_late_increase_pct:late}};
 const p=R.plannerFromCase(cfg),auto=R.decide(p);
 for(const n of [left,left+1,left+2]){
  const slots=R.customSlots(p,n,false,false,0);
  const x=R.customTumourMatch(p,slots);if(!x)continue;
  const opts=R.options(p);
  for(const down of [0,.01,.02,.03,.04,.05]){
  const dose=+(x.d-down).toFixed(2);
  const entered=R.customOption(p,slots,dose),dec=R.decide(p,opts.concat(entered));tested++;
  const signature=d=>JSON.stringify([d.status,d.recommended?.key,d.candidates.map(o=>o.key)]);
  if(dec.recommended===entered || signature(dec)!==signature(auto))throw Error('Entered schedule affected the decision');
 }
}}
if(tested!==24570) throw Error('Unexpected cohort');
console.log(tested,'comparisons, no changes to suggestions or candidates');
