/* Read-only calendar experiment. The RTGap planner and its automatic ranking are unchanged. */
(function (root) {
  'use strict';
  const RT = typeof module === 'object' ? require('../../web/engine.js') : root.RT;
  // The published v1.11.1 exposes a warning at 6 h but no exported constant.
  // Keep the experiment's stricter gate in both builds. Fail closed on unknown APIs.
  const minInterval=RT.VERSION==='1.11.1'?6:RT.MIN_BID_HOURS;
  const daysOf = p => Array.from({length:p.plannedEnd - p.resume + 1}, (_,i) => p.resume + i);
  const counts = (p, o) => {
    const byDay = RT.groupByDay(o.newFx);
    return daysOf(p).map(d => byDay.get(d)?.length || 0);
  };
  function scope(p) {
    if (!Number.isFinite(minInterval) || minInterval<=0) return 'review';
    if (!p || !p.remaining || p.resume > p.plannedEnd) return 'window';
    if (p.plannedEnd - p.resume >= 42) return 'long';
    if (p.rx.multilevel || p.fixed.length || p.planChange || p.hasDoseError ||
        p.rx.weekdays.slice().sort().join() !== '0,1,2,3,4' ||
        p.delivered.some(f => f.slot !== 0 || Math.abs(f.dose - p.dCur) > 1e-9)) return 'complex';
    if (p.rules.noAccel || p.rules.gapCause === 'toxicity' || p.rules.guidance !== 'rcr2019') return 'policy';
    if (!p.delivered.length || p.missed.some(d => d >= p.resume) || p.inputWarnings?.length) return 'review';
    const c=p.c;
    if (![c.allow_saturday,c.allow_sunday,c.allow_bid,c.allow_consecutive_bid].every(v=>typeof v==='boolean') ||
        ![p.dCur,c.bid_max_dose,c.bid_interval_h].every(v=>Number.isFinite(v) && v>0) ||
        [c.max_fractions_per_week,c.max_dose_per_fraction,c.max_weekly_increase_pct].some(v=>v!=null && (!Number.isFinite(v)||v<0)) ||
        (c.max_fractions_per_week!=null && !Number.isInteger(c.max_fractions_per_week))) return 'review';
    if(p.plannedEnd-p.resume>=14){
      if(!RT.isRegular(p,p.plannedEnd) || p.delivered.some(f=>f.day>=p.resume) ||
         new Set(p.delivered.map(f=>f.day)).size!==p.delivered.length)return 'complex';
      if(p.remaining-daysOf(p).filter(d=>RT.isRegular(p,d)).length>6)return 'large';
    }
    return null;
  }

  // At most one extra slot per day. Only the original regular positions are mandatory.
  function* placements(days, regular, pool, need, c) {
    const extra = new Set();
    function* choose(start, left) {
      if (!left) {
        const slots=[];
        for (const day of days) {
          if (regular.has(day)) slots.push({day,slot:0});
          if (extra.has(day)) slots.push({day,slot:regular.has(day)?1:0});
        }
        yield slots;
        return;
      }
      for(let i=start;i<=pool.length-left;i++){
        const d=pool[i];
        if(!c.allow_consecutive_bid && regular.has(d) && regular.has(d-1) && extra.has(d-1)) continue;
        extra.add(d);
        yield* choose(i+1,left-1);
        extra.delete(d);
      }
    }
    yield* choose(0,need);
  }
  function longest(v) {
    let n=0, best=0;
    for(const x of v){ n=x===2?n+1:0; best=Math.max(best,n); }
    return best;
  }
  // Optional diagnostic for an empty first pass. Opening a weekday is a change to
  // the schedule, so it must never be treated as an ordinary catch-up position.
  // Weekly checks only prune branches. The final RTGap constraints always run.
  function* movedPlacements(p,days,regular,pool) {
    const slots=[], weeks=new Map(), extra=new Set(pool);
    const cap=days.map(d=>Number(regular.has(d))+Number(extra.has(d)));
    const week=d=>d-RT.weekday(d);
    for(const f of p.delivered)weeks.set(week(f.day),(weeks.get(week(f.day))||0)+1);
    const c=p.c;
    // Keep exact per-day EQD2 in chronological order. Six history positions
    // precede the search window. Each branch overwrites its own position.
    const rolling=c.max_weekly_increase_pct!=null && p.plannedWeekly>0;
    const daily=new Float64Array(6+days.length);
    const perCount=[0];
    if(rolling){
      for(let j=0;j<6;j++){
        const d=days[0]-6+j;
        daily[j]=RT.weeklyPeak(p,p.delivered.filter(f=>f.day===d));
      }
      const fx={day:days[0],phase:0,dose:p.dCur};
      perCount.push(RT.weeklyPeak(p,[fx]),RT.weeklyPeak(p,[fx,{...fx,slot:1}]));
    }
    const capacity=new Array(cap.length+1).fill(0);
    for(let i=cap.length-1;i>=0;i--)capacity[i]=capacity[i+1]+cap[i];
    let visits=0;
    function* place(i,left,lastDouble,skipped){
      // Also yield when pruning prevents any complete candidate reaching search().
      if(++visits%8192===0)yield null;
      if(i===days.length){
        if(!left && skipped)yield slots.slice();
        return;
      }
      if(left>capacity[i])return;
      const day=days[i],w=week(day),prior=weeks.get(w)||0;
      for(let n=Math.min(left,cap[i]);n>=0;n--){
        if(lastDouble && n===2 && !c.allow_consecutive_bid)continue;
        if(c.max_fractions_per_week!=null && prior+n>c.max_fractions_per_week)continue;
        for(let slot=0;slot<n;slot++)slots.push({day,slot});
        weeks.set(w,prior+n);
        let ok=true;
        if(rolling){
          daily[i+6]=perCount[n];
          if(n){
            let sum=0;
            for(let j=i;j<=i+6;j++)sum+=daily[j];
            ok=100*(sum/p.plannedWeekly-1)<=c.max_weekly_increase_pct+1e-9;
          }
        }
        if(ok)yield* place(i+1,left-n,n===2,skipped || (!n && regular.has(day)));
        slots.length-=n;
        weeks.set(w,prior);
      }
    }
    yield* place(0,p.remaining,false,false);
  }
  // Targeted retry. Keep each occupied date and move just one second slot.
  // Never reuse a rejected option as a result or add any entry to the decision.
  function retryBid(p, original, days, base) {
    const found=new Map(), c=p.c;
    if (!c.allow_bid || p.dCur>c.bid_max_dose+1e-9 || c.bid_interval_h<minInterval) return found;
    for(const o of original.rejected){
      if(o.nNew!==p.remaining || o.end>p.plannedEnd || !o.nBid ||
         !o.newFx.every(f=>Math.abs(f.dose-p.dCur)<1e-9) ||
         !o.rejected.length || !o.rejected.every(r=>r.code==='x_bid_chemo19'))continue;
      const v=counts(p,o);
      const clashes=days.filter((d,i)=>v[i]===2 && c.chemo_dates.includes(d));
      if(clashes.length!==1 || v.some((n,i)=>n>2 || (n===2 && !RT.isRegular(p,days[i])) ||
         (!n && RT.isRegular(p,days[i]))))continue;
      const from=clashes[0];
      for(const [j,to] of days.entries()){
        if(v[j]!==1 || !RT.isRegular(p,to) || c.chemo_dates.includes(to))continue;
        const alt=v.slice();
        alt[days.indexOf(from)]=1;
        alt[j]=2;
        const slots=days.flatMap((day,i)=>Array.from({length:alt[i]},(_,slot)=>({day,slot})));
        if(slots.length!==p.remaining)continue;
        const option=RT.customOption(p,slots,p.dCur);
        RT.decide(p,[{...base,warnings:base.warnings.slice()},option]);
        if(option.rejected.length)continue;
        const key=alt.join('');
        if(!found.has(key))found.set(key,{from,to,prior:v.join('')});
      }
    }
    return found;
  }

  // On longer windows keep one example per (BID count, rolling peak).
  // For a fixed, single dose the last six counts determine the next peak
  // and Monday-based week. Keep the longest BID run as a separate warning.
  function* grouped(p, days, regular, pool, need) {
    const allowed=new Set(pool), history=new Set(p.delivered.map(f=>f.day));
    let tail='', peak=0;
    for(let d=Math.min(p.delivered[0].day,p.resume-6);d<p.resume;d++){
      const n=Number(history.has(d));
      tail+=n;
      peak=Math.max(peak,[...tail].reduce((s,c)=>s+Number(c),0));
      tail=tail.slice(-6);
    }
    const cap=p.c.max_fractions_per_week ?? Infinity;
    let states=new Map([[0,{tail,peak,extra:0,bid:0,path:'',ways:1}]]);
    let visits=0;
    for(const [j,day] of days.entries()){
      const next=new Map(), weekday=RT.weekday(day);
      const base=Number(regular.has(day)), avail=Number(allowed.has(day));
      for(const row of states.values()){
        if(++visits>250000)return null;
        if(visits%2048===0)yield visits;
        let last=0, week=0;
        for(let i=1;i<=6;i++){
          const v=Number(row.tail.at(-i));
          last+=v;if(i<=weekday)week+=v;
        }
        for(let k=0;k<=avail;k++){
          const n=base+k, extra=row.extra+k;
          if(extra>need || extra+days.length-j-1<need || week+n>cap)continue;
          if(n===2 && !p.c.allow_consecutive_bid && row.tail.endsWith('2'))continue;
          const tail=row.tail.slice(1)+n, peak=Math.max(row.peak,last+n);
          const bid=row.bid+Number(n===2), key=[tail,peak,extra,bid].join('/'), path=row.path+n;
          const prior=next.get(key);
          if(!prior)next.set(key,{tail,peak,extra,bid,path,ways:row.ways});
          else{
            prior.ways+=row.ways;
            if(path<prior.path)prior.path=path;
          }
        }
      }
      states=next;
    }
    const cells=new Map();
    for(const row of states.values()){
      if(row.extra!==need)continue;
      const key=row.bid+'/'+row.peak, prior=cells.get(key);
      if(!prior)cells.set(key,row);
      else{
        prior.ways+=row.ways;
        if(row.path<prior.path)prior.path=row.path;
      }
    }
    return [...cells.values()].map(({path,ways})=>({
      slots:days.flatMap((day,i)=>Array.from({length:Number(path[i])},(_,slot)=>({day,slot}))),
      ways
    }));
  }

  function* search(p,moved=false) {
    const reason=scope(p);
    if(reason) return {reason};
    const c=p.c, days=daysOf(p);
    const regular=new Set(days.filter(d=>RT.isRegular(p,d)));
    const need=p.remaining-regular.size, compact=days.length>14;
    if(compact && moved)return {reason:'large'};
    if(need<=0) return {reason:'enough'};
    const pool=days.filter(d=>{
      if(p.unavailable.has(d))return false;
      if(regular.has(d))return c.allow_bid && c.bid_interval_h>=minInterval &&
        p.dCur<=c.bid_max_dose+1e-9 && !c.chemo_dates.includes(d);
      return RT.weekday(d)===5 ? c.allow_saturday : c.allow_sunday;
    });
    // Work on new options only. Never pass a live decision, selected option or department schedule.
    const options=RT.options(p), base=options.find(o=>o.family==='baseline');
    const original=RT.decide(p,options);
    const matches=o=>o.nNew===p.remaining && o.end<=p.plannedEnd &&
      o.newFx.every(f=>Math.abs(f.dose-p.dCur)<1e-9);
    const automatic=original.feasible.filter(matches);
    const autoKeys=new Set(automatic.map(o=>counts(p,o).join('')));
    const pick=original.recommended;
    const picked=automatic.includes(pick)?counts(p,pick).join(''):null;
    const result={days, need, moved, compact, positions:pool.length, tested:0, rows:[], rejected:{}, autoKeys, picked};
    if(!compact && !moved && !autoKeys.size) result.excluded=original.rejected.filter(matches);
    if(need>pool.length) return result;
    const groups=compact ? yield* grouped(p,days,regular,pool,need) : null;
    if(compact && groups===null)return {reason:'states'};
    const candidates=compact?groups:moved?movedPlacements(p,days,regular,pool):placements(days,regular,pool,need,c);
    for(const entry of candidates) {
      const slots=compact?entry.slots:entry;
      if(slots===null){yield result.tested;continue;}
      // Avoid showing a biased subset as a complete list.
      if(result.tested>=4096)return {reason:'budget'};
      if(slots.length!==p.remaining) throw Error('Invalid slot count');
      const o=RT.customOption(p,slots,p.dCur);
      RT.decide(p,[{...base,warnings:base.warnings.slice()},o]);
      result.tested++;
      if(o.rejected.length) {
        for (const issue of o.rejected) result.rejected[issue.code]=issue;
      } else {
        const v=counts(p,o), key=v.join('');
        if(o.end>p.plannedEnd || o.nNew!==p.remaining || ![o.tumour,...o.oars].every(t=>Number.isFinite(t.eqd2)&&Number.isFinite(t.deltaPct)) ||
            !Number.isFinite(o.weeklyInc) || !o.newFx.every(f=>Math.abs(f.dose-p.dCur)<1e-9))
          throw Error('Inconsistent comparison');
        // Keep only the values displayed. No personal metadata or copy of the input case.
        const vacant=days.filter((d,i)=>regular.has(d)&&v[i]===0);
        result.rows.push({v,key,vacant,family:'custom',ways:compact?entry.ways:1,automatic:autoKeys.has(key),picked:key===picked,run:longest(v),
          nBid:o.nBid,weekend:o.nSat+o.nSun,weekly:o.weeklyInc,end:o.end,T:o.T,
          tumour:o.tumour,oars:o.oars,warnings:o.warnings});
      }
      if(result.tested%32===0) yield result.tested;
    }
    // Calendar order for browsing. No clinical score or new recommendation.
    result.rows.sort((a,b)=>a.vacant.length-b.vacant.length || (a.key<b.key?-1:a.key>b.key?1:0));
    if(!compact && !moved && !autoKeys.size && c.chemo_dates.length){
      const retries=retryBid(p,original,days,base);
      const byKey=new Map(result.rows.map(row=>[row.key,row]));
      for(const [key,trace] of retries){
        if(!byKey.has(key))throw Error('Retry disagrees with calendar search');
        byKey.get(key).retry=trace;
      }
    }
    return result;
  }

  // Diagnostic only. Dates in the decision and the course are never rewritten.
  // The rejection is an example close to the displayed row, not a clinical ranking.
  function explain(p,result,row) {
    if(!row || result.moved || result.autoKeys.size || !result.excluded?.length)return null;
    const {days}=result;
    const options=result.excluded.map(o=>{
      const v=counts(p,o);
      const distance=v.reduce((n,x,i)=>n+Math.max(0,x-row.v[i]),0);
      return {o,v,distance};
    }).sort((a,b)=>a.distance-b.distance || a.o.rejected.length-b.o.rejected.length ||
      Math.abs(a.o.nBid-row.nBid)-Math.abs(b.o.nBid-row.nBid) ||
      a.v.join('').localeCompare(b.v.join('')));
    const {o,v,distance}=options[0];
    const slots=days.flatMap((day,i)=>Array.from({length:row.v[i]},(_,slot)=>({day,slot})));
    const derived=RT.customOption(p,slots,p.dCur);
    function stats(option) {
      const fx=option.course;
      const weeks=new Map();
      for(const f of fx){
        const mon=f.day-RT.weekday(f.day);
        weeks.set(mon,(weeks.get(mon)||0)+1);
      }
      const [monday,count]=[...weeks].sort((a,b)=>b[1]-a[1]||b[0]-a[0])[0];
      // There may be multiple maxima. Use the latest end day with a fraction.
      let end=null;
      for(const d of [...new Set(fx.map(f=>f.day))].sort((a,b)=>b-a)){
        const window=fx.filter(f=>d-6<=f.day && f.day<=d);
        if(Math.abs(RT.weeklyPeak(p,window)-option.weeklyPeak)<1e-8){end=d;break;}
      }
      if(end==null)throw Error('Missing seven-day peak');
      return {monday,count,end,peak:option.weeklyPeak,increase:option.weeklyInc};
    }
    return {prior:v,issues:o.rejected,distance,previous:stats(o),current:stats(derived)};
  }

  const api={search,scope,counts,explain};
  if(typeof module==='object') module.exports=api;
  else root.CalendarReview=api;
})(typeof window==='object'?window:globalThis);
