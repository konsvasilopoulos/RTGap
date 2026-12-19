/* Separate comparison view. Synthetic cases and the current planner are read-only. */
(() => {
  'use strict';
  const RT=window.RT, review=window.CalendarReview, dialog=document.querySelector('#cr');
  const opener=document.querySelector('#cr-open'), $=id=>dialog.querySelector('#cr-'+id);
  const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const source='https://www.rcr.ac.uk/media/z5jgmrhd/rcr-publications_the-timely-delivery-of-radical-radiotherapy-guidelines-for-the-management-of-unscheduled-treatment-interruptions-4th-edition_january-2019.pdf#page=27';
  let lang, demo, config, plan, data, selection, serial=0;
  const L=(el,en)=>lang==='el'?el:en;
  const tr=()=>window.I18N.make(lang);
  const format=(n,k=2)=>Number(n).toLocaleString(lang==='el'?'el-GR':'en-GB',{minimumFractionDigits:k,maximumFractionDigits:k});
  const signed=(n,k=2)=>(n>=0.5*10**(-k)?'+':'')+format(Math.abs(n)<0.5*10**(-k)?0:n,k);
  const date=d=>RT.iso(d).split('-').reverse().join('/');
  const options=(xs,val)=>xs.map(([k,label])=>`<option value="${esc(k)}" ${String(k)===String(val)?'selected':''}>${esc(label)}</option>`).join('');
  const fixtures={
    spring:{start:'2026-03-16',n:20,missed:['2026-04-02','2026-04-07'],chemo:'2026-04-08',blocked:'2026-04-09',off:['2026-03-25','2026-04-10','2026-04-12','2026-04-13']},
    august:{start:'2026-08-03',n:15,missed:['2026-08-13'],chemo:'2026-08-14',blocked:'2026-08-17',off:['2026-08-15']}
  };
  const weekCase=k=>k==='rolling'||k==='iso';
  const choices=()=>[
    ['rolling',L('Δύο απώλειες · Κυλιόμενο επταήμερο','Two missed days · Rolling seven days')],
    ['iso',L('Δύο εβδομάδες · Όριο Δευτέρα–Κυριακή','Two weeks · Monday–Sunday cap')],
    ['spring',L('Απρίλιος · Αργίες και ΧΜΘ','April · Holidays and chemotherapy')],
    ['august',L('Αύγουστος · Κλειστό Σάββατο και ΧΜΘ','August · Saturday closure and chemotherapy')],
    ['rcr',L('RCR 2019 · Παράδειγμα 2','RCR 2019 · Example 2')],
    ['chemo',L('Χημειοθεραπεία τη Δευτέρα','Chemotherapy on Monday')],
    ['sunday',L('Μόνο Κυριακή διαθέσιμη','Sunday opening only')],
    ['closures',L('Δύο απώλειες και κλειστή Τετάρτη','Two missed days and a Wednesday closure')],
    ['boundary',L('Τρεις απώλειες · Όριο 7ημέρου +20%','Three missed days · 7-day cap +20%')],
    ['current',L('Ανοιχτό περιστατικό του RTGap','Current RTGap case')]
  ];
  const initial=k=>weekCase(k)?{sat:false,sun:false,bid:true,consecutive:true,cap:k==='iso'?'6':'',rolling:k==='rolling'?'20':'',two:false,half:'4.4'}:fixtures[k]?{dose:'2',mode:'GR',chemo:true,consecutive:true}:({sat:k==='rcr'||k==='closures',sun:k!=='chemo'&&k!=='boundary',bid:k!=='sunday',consecutive:k!=='closures',cap:'',half:'4.4'});
  const feb=i=>'2026-02-'+String(i).padStart(2,'0');
  const isCurrent=()=>demo==='current';
  function sample() {
    if(fixtures[demo]){
      const f=fixtures[demo];
      return RT.plannerFromCase({
        site:'hn_scc',
        prescription:{start:f.start,n_fractions:f.n,dose_per_fraction:Number(config.dose),
          ...(config.mode==='GR'?{holidays:'GR'}:{closed_dates:f.off})},
        gap:{missed_dates:f.missed,unavailable_dates:[f.blocked]},
        constraints:{allow_saturday:true,allow_sunday:true,allow_bid:true,allow_consecutive_bid:config.consecutive,
          bid_max_dose:2.2,bid_interval_h:6,chemo_dates:config.chemo?[f.chemo]:[],
          max_fractions_per_week:6,max_weekly_increase_pct:20}
      });
    }
    const lost={rolling:[10,11],iso:[5,6],rcr:[9,10,11,12,13],chemo:[13],sunday:[13],closures:[12,13],boundary:[9]}[demo], c=config;
    return RT.plannerFromCase({
      site:'hn_scc',prescription:{start:'2026-01-05',n_fractions:35,dose_per_fraction:2},
      gap:{missed_dates:demo==='boundary'?['2026-01-26','2026-01-27',feb(9)]:lost.map(feb),unavailable_dates:demo==='closures'?[feb(18)]:[]},
      tumour:{alpha_beta:10,k_bed_per_day:0.9,kickoff_days:28},
      oars:[3,2].map(ab=>({name:'α/β '+ab+' Gy',alpha_beta:ab,dose_ratio:1,repair_half_time_h:Number(c.half)||null})),
      constraints:{allow_saturday:c.sat,allow_sunday:c.sun,allow_bid:c.bid,allow_consecutive_bid:c.consecutive,
        bid_interval_h:6,max_weekly_increase_pct:demo==='boundary'?20:Number(c.rolling)||null,
        chemo_dates:demo==='chemo'?[feb(16)]:c.two?[feb(9),feb(11)]:[], max_fractions_per_week:Number(c.cap)||null}
    });
  }
  function controls(){
    if(isCurrent()) return `<span class="cr-fixed">${L('Μόνο ανάγνωση · Ισχύουν οι ρυθμίσεις του περιστατικού.','Read only · Using the current case settings.')}</span>`;
    const toggle=(key,label)=>`<label class="cr-toggle"><input type="checkbox" data-setting="${key}" ${config[key]?'checked':''} ${key==='consecutive'&&!config.bid?'disabled':''}>${label}</label>`;
    if(fixtures[demo])return `<label>${L('Κλειστές ημέρες','Closures')}
      <select data-setting="mode">${options([['GR',L('Ελληνικές αργίες','Greek holidays')],['manual',L('Χειροκίνητα','Manual dates')]],config.mode)}</select></label>
      <label>${L('Gy ανά κλάσμα','Gy per fraction')} <select data-setting="dose">${options(['1.8','2','2.2','2.21'].map(x=>[x,format(+x)]),config.dose)}</select></label>
      ${toggle('chemo',L('ΧΜΘ','Chemo')+' '+date(RT.parseDate(fixtures[demo].chemo)).slice(0,5))}
      <label><input type="checkbox" data-setting="consecutive" ${config.consecutive?'checked':''}>${L('Διαδοχικά BID','Consecutive BID')}</label>
      <button id="cr-reset">${L('Επαναφορά','Reset')}</button>`;
    if(weekCase(demo))return toggle('sat',L('Σάββατο','Saturday'))+toggle('sun',L('Κυριακή','Sunday'))+
      `<label>${L('Κλάσματα Δε–Κυ','Fractions Mon–Sun')} <select data-setting="cap">${options([['',L('Χωρίς όριο','No cap')],...[5,6,7,8].map(n=>[n,'≤ '+n])],config.cap)}</select></label>
       <label>${L('Αιχμή 7ημέρου','7-day peak')} <select data-setting="rolling">${options([['',L('Χωρίς όριο','No cap')],...[19.99,20,40,60].map(n=>[n,'≤ +'+format(n,n===19.99?2:0)+'%'])],config.rolling)}</select></label>
       ${demo==='iso'?toggle('two',L('ΧΜΘ 09 και 11/02','Chemo 09 and 11/02')):''}
       <button id="cr-reset">${L('Επαναφορά','Reset')}</button>`;
    return toggle('sat',L('Σάββατο','Saturday'))+toggle('sun',L('Κυριακή','Sunday'))+toggle('bid','BID · 6 h')+
      toggle('consecutive',L('Διαδοχικά BID','Consecutive BID'))+
      `<label>${L('Κλάσματα / εβδομάδα','Fractions / week')} <select data-setting="cap">${options([['',L('Χωρίς όριο','No cap')],...[5,6,7,8,9,10].map(n=>[n,'≤ '+n])],config.cap)}</select></label>
       <label>T½ <select aria-label="${L('Χρόνος ημιεπιδιόρθωσης σημείων αναφοράς','Repair half-time for reference points')}" data-setting="half">${options([['0',L('Πλήρης επιδιόρθωση','Full repair')],...[2.2,4.4,8.8].map(n=>[n,format(n,1)+' h'])],config.half)}</select></label>
       <button id="cr-reset">${L('Επαναφορά','Reset')}</button>`;
  }
  function frame(keep=false) {
    dialog.lang=lang;
    dialog.innerHTML=`<header>
      <div class="cr-sign"><svg width="35" height="35" viewBox="0 0 40 40" fill="none" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path stroke="#8ebfff" d="M3 8C16 9 21 29 37 33"/><path stroke="#ffca77" d="M3 8Q9 11 14 16V10Q21 15 24 22V15Q29 19 37 29"/></svg>RT<i>Gap</i></div>
      <span class="cr-kicker">${L('Ερευνητική προεπισκόπηση','Research preview')}</span>
      <button id="cr-lang" lang="${L('en','el')}">${L('English','Ελληνικά')}</button>
      <button id="cr-close">${L('Στο RTGap','Open RTGap')} <span>↗</span></button></header>
      <div class="cr-body"><div class="cr-heading"><div><h2 id="cr-title">${L('Σύγκριση ημερολογίων','Compare calendars')}</h2>
      <div id="cr-sub"></div></div>
      <label class="cr-choice">${L('Περιστατικό','Case')}<select id="cr-case">${options(choices(),demo)}</select></label></div>
      <div class="cr-controls" id="cr-controls">${controls()}</div>
      ${fixtures[demo]?`<p class="cr-limits">${L('Όρια δοκιμής · BID με διάστημα 6 ωρών και έως 2,20 Gy ανά κλάσμα · έως 6 κλάσματα Δε–Κυ · αύξηση αιχμής επταημέρου έως 20%','Test limits · BID interval 6 h, up to 2.20 Gy per fraction for BID · up to 6 fractions Mon–Sun · seven-day peak increase up to 20%')}</p>`:''}
      ${weekCase(demo)?`<p class="cr-limits">${L('Δοκιμή με σταθερή δόση · BID με διάστημα 6 ωρών · Το πρώτο όριο μετρά κλάσματα ανά εβδομάδα. Το δεύτερο συγκρίνει την αιχμή EQD2 σε επτά συνεχόμενες ημέρες με το αρχικό πλάνο.','Fixed dose · BID interval 6 h · The first cap counts fractions per calendar week. The second compares the peak EQD2 in any seven consecutive days with the original plan.')}</p>`:''}
      <div id="cr-output" aria-live="polite"></div>
      <footer>${L('Για έρευνα και εκπαίδευση. Δεν αλλάζει η απόφαση του RTGap.','Research and education only. The RTGap decision stays unchanged.')} <span>RTGap ${esc(RT.VERSION)} · ${L('Υπολογιστής','Desktop')}</span></footer></div>`;
    if(keep && data?.rows.length){subtitle();visualize();}else calculate(!!(keep && data?.moved));
  }
  function subtitle(){
    $('sub').textContent=(isCurrent()?L('Τρέχον περιστατικό','Current case'):L('Παράδειγμα δοκιμής','Synthetic example'))+
          '  ·  '+plan.remaining+' × '+format(plan.dCur,2)+' Gy  ·  '+L('Λήξη έως ','End by ')+date(plan.plannedEnd)+
          (fixtures[demo]?' · '+L('Απώλειες ','Missed ')+plan.missed.map(d=>date(d).slice(0,5)).join(', '):isCurrent()?'':demo==='boundary'?L(' · Απώλειες 26–27/01 και 09/02',' · Missed 26–27/01 and 09/02'):'  ·  '+L('Απώλεια ','Missed ')+date(plan.missed[0]).slice(0,2)+
            (plan.missed.length>1?'–'+date(plan.missed.at(-1)).slice(0,2):'')+'/02');
  }
  window.workspaceScopeNote=reason;
  function reason(code,language=lang){
    const L=(el,en)=>language==='el'?el:en;
    return ({
      window:L('Δεν απομένουν κλάσματα ή η επανέναρξη είναι μετά την αρχική λήξη.','No fractions remain or resumption falls after the initial end.'),
      large:L('Η ομαδοποιημένη σύγκριση 15–42 ημερών καλύπτει έως έξι πρόσθετες θέσεις με διατήρηση των καθημερινών.','The grouped 15–42 day comparison supports up to six extra slots and retains available weekdays.'),
      states:L('Η ομαδοποίηση ξεπέρασε το όριο αναζήτησης. Δεν εμφανίζονται μερικά αποτελέσματα.','Grouped search exceeded its limit. No partial results shown.'),
      long:L('Η δοκιμή καλύπτει διάστημα έως 42 ημερολογιακών ημερών από την επανέναρξη έως την αρχική λήξη.','The preview covers up to 42 calendar days from resumption through the original end.'),
      complex:L('Η σύγκριση υποστηρίζει μία φάση, ένα επίπεδο δόσης και σταθερό σχήμα Δευτέρα έως Παρασκευή, χωρίς βραχυθεραπεία, αλλαγή πλάνου, αποκλίσεις δόσης ή προηγούμενα BID.','Use a single phase, one dose level and a constant Monday–Friday schedule without brachytherapy, replanning, dose deviations or historical BID.'),
      policy:L('Εκτός πεδίου της δοκιμής. Απαιτείται πλαίσιο RCR 2019, δυνατότητα επιτάχυνσης και διακοπή που δεν οφείλεται σε τοξικότητα.','Outside the preview scope. Requires RCR 2019 mode, permitted acceleration and an interruption unrelated to toxicity.'),
      review:L('Έλεγξε πρώτα την εισαγωγή, το ιστορικό και τις προειδοποιήσεις στο RTGap. Η σύγκριση δεν εκτελέστηκε.','Check the input, history and warnings in RTGap first. Comparison was not run.'),
      budget:L('Υπέρβαση ορίου 4.096 τελικών ελέγχων. Η αναζήτηση έμεινε ημιτελής. Κανένα μερικό αποτέλεσμα δεν εμφανίζεται.','Limit of 4,096 final checks exceeded. Search incomplete. No partial results shown.'),
      failure:L('Ο έλεγχος δεν ολοκληρώθηκε. Δεν εμφανίζονται μερικά αποτελέσματα.','The check could not finish. No partial results are shown.')
    })[code];
  }
  function message(head,desc){
    $('output').innerHTML=`<section class="cr-empty" role="status"><h3>${esc(head)}</h3><p>${esc(desc)}</p></section>`;
  }
  function present(result){
    if(result.reason){message(L('Δεν έγινε αναζήτηση','Search not run'),reason(result.reason));return;}
    data=result;subtitle();
    const rows=data.rows;
    if(data.compact && !rows.length){
      message(L('Χωρίς διαθέσιμο παράδειγμα','No example available'),
        L('Ελέγχθηκαν οι διαθέσιμες θέσεις με διατήρηση των καθημερινών, της δόσης και της λήξης. Δεν δοκιμάστηκε μετακίνηση των τακτικών κλασμάτων.','Available slots were checked with fixed weekdays, dose and end date. No redistribution of regular fractions was tested.'));
      return;
    }
    if(data.moved && !rows.length){
      message(L('Χωρίς αντιστοίχιση εντός των ορίων της δοκιμής','No match within the tested scope'),
        L('Ελέγχθηκαν και κατανομές που αφήνουν κενές εργάσιμες. Η δόση, το πλήθος και η προθεσμία έμειναν σταθερά.','The check included patterns leaving regular weekdays vacant. Dose, count and deadline were fixed.'));
      return;
    }
    if(!rows.length){
      const issues=Object.values(data.rejected).map(w=>tr().reason(w));
      const explanation=fixtures[demo] && plan.dCur>plan.c.bid_max_dose?
        L('Η δόση υπερβαίνει το όριο BID της δοκιμής. Οι διαθέσιμες μονές θέσεις δεν επαρκούν.','Dose exceeds the test BID limit. The remaining single slots are insufficient.'):
        data.positions<data.need?
        L('Πρόσθετες θέσεις που απαιτούνται','Extra slots needed')+' '+data.need+' · '+L('Διαθέσιμες','Available')+' '+data.positions:
        (issues.length?L('Ενδεικτικοί λόγοι αποκλεισμού ανά κατανομή. ','Example exclusions. ')+issues.join(' '): L('Ο περιορισμός διαδοχικών BID αποκλείει τις διαθέσιμες κατανομές.','The consecutive BID constraint rules out the available placements.'));
      message(L('Δεν βρέθηκε κατανομή με διατήρηση των εργάσιμων ημερών','No match with regular weekday slots preserved'),
        explanation+' '+L('Δεν εξετάστηκαν μετακινήσεις των τακτικών κλασμάτων, αλλαγές δόσης ή παράταση.','Shifting regular fractions, changing dose or extending the schedule were outside the search.'));
      if(data.positions>data.need){
        $('output').querySelector('section').insertAdjacentHTML('beforeend',`<button id="cr-move">${L('Έλεγχος με μετακίνηση τακτικών κλασμάτων','Check redistribution of regular fractions')} →</button>`);
      }
      return;
    }
    const index=key=>rows.findIndex(r=>r.key===key);
    const retry=rows.findIndex(r=>r.retry);
    // Fixed teaching examples, selected by date vector, without ranking outcomes.
    const demoIndex=demo==='rolling'?index('210011112'):demo==='iso'?index('00211110011112'):-1;
    const first=index(data.picked)>=0?index(data.picked):retry>=0?retry:demoIndex>=0?demoIndex:0;
    let second=demo==='rcr'?index('1121212'):-1;
    if(fixtures[demo] && retry>=0)second=rows.findIndex((r,i)=>i!==first&&r.retry&&r.weekend!==rows[first].weekend);
    if(second<0 || second===first)second=rows.findIndex((r,i)=>i!==first&&!r.automatic);
    if(second<0)second=rows.findIndex((r,i)=>i!==first);
    selection=second<0?[first]:[first,second];
    visualize();
  }
  function calculate(moved=false){
    const token=++serial;
    data=null; selection=[]; plan=null;
    $('sub').textContent='';
    $('output').textContent=L('Έλεγχος διαθέσιμων θέσεων…','Checking available slots…');
    try{
      if(isCurrent()){
        const m=window.__rtgapModel;
        if(!m || m.error || document.querySelector('#import-error') || document.querySelector('#inputs [aria-invalid=true]')){
          message(L('Χρειάζεται έλεγχος','Review required'),reason('review'));return;
        }
        plan=m.p;
      }else plan=sample();
      const iter=review.search(plan,moved);
      const tick=()=>{
        if(token!==serial || !dialog.open)return;
        try{
          const step=iter.next();
          if(!step.done){$('output').textContent=L('Ελέγχθηκαν θέσεις','Placements checked')+' · '+step.value;setTimeout(tick,0);return;}
          present(step.value);
        }catch(e){fail(e);}
      };
      tick();
    }catch(e){fail(e);}
  }
  function fail(e){data=null;selection=[];message(L('Αδυναμία σύγκρισης','Comparison unavailable'),reason('failure'));console.error(e);}
  function whyCalendar(p,row) {
    const x=review.explain(p,data,row);
    if(!x)return '';
    const short=d=>date(d).slice(0,5);
    const interval=d=>short(d)+'–'+short(d+6);
    const changed=data.days.flatMap((d,i)=>x.prior[i]===row.v[i]?[]:
      [`<span>${short(d)} <b>${x.prior[i]} → ${row.v[i]}</b></span>`]).join('');
    const issue=w=>{
      if(w.code==='x_weekly')return L('Αύξηση αιχμής επταημέρου','Seven-day peak increase')+' '+signed(w.p.inc,2)+'% > '+signed(w.p.max,2)+'%';
      return tr().reason(w);
    };
    const cells=[x.previous,x.current];
    const line=(name,value,period)=>`<tr><th scope="row">${name}</th>${cells.map(s=>`<td><b>${value(s)}</b><small>${interval(period(s))}</small></td>`).join('')}</tr>`;
    return `<details class="cr-why" ${['rolling','iso','sunday'].includes(demo)?'open':''}>
      <summary>${L('Σύγκριση του Α με μία απορριφθείσα κατανομή','How A differs from a rejected pattern')}</summary>
      <p class="cr-rule">${esc(x.issues.map(issue).join(' · '))}</p>
      <div class="cr-changes">${changed}</div>
      <table class="cr-peaks"><thead><tr><th>${L('Μέγιστο','Maximum')}</th><th>${L('Απορρίφθηκε','Rejected')}</th><th>${L('Ημερολόγιο Α','Calendar A')}</th></tr></thead><tbody>
      ${line(L('Κλάσματα Δε–Κυ','Fractions Mon–Sun'),s=>s.count,s=>s.monday)}
      ${line(L('EQD2 επταημέρου','Seven-day EQD2'),s=>format(s.peak,2)+' Gy',s=>s.end-6)}
      </tbody></table>
      <small>${L('Αρχική αιχμή','Planned peak')} ${format(p.plannedWeekly,2)} Gy · ${L('Περιλαμβάνεται το ιστορικό.','Includes delivered history.')}</small></details>`;
  }
  function visualize(){
    const p=plan, {rows,days}=data, shown=selection.map(i=>rows[i]), t=tr();
    const letter=i=>i?'B':'A';
    const mark=i=>`<span class="cr-mark" data-i="${i}">${letter(i)}</span>`;
    const auto=rows.filter(r=>r.automatic).length;
    const add=rows.length-auto;
    function caption(r){
      if(data.moved)return L('Κενό · ','Vacant · ')+r.vacant.map(d=>date(d).slice(0,5)).join(', ');
      if(r.picked&&!isCurrent())return L('Επιλογή RTGap','RTGap selection');
      if(r.automatic)return L('Στη λίστα RTGap','In RTGap list');
      return L('Πρόσθετη κατανομή','Additional pattern');
    }
    const weekday=d=>t.wdn[RT.weekday(d)];
    const years=[...new Set(days.map(d=>RT.iso(d).slice(0,4)))].join('–');
    function control(r,i){
      const label=L('Ημερολόγιο ','Calendar ')+letter(i);
      if(rows.length===1)return `<strong>${label}</strong>`;
      const labels=rows.map((row,j)=>[j,data.compact?(j+1)+' · '+row.nBid+' BID · '+signed(row.weekly,1)+'%':`${String(j+1).padStart(2,'0')} · ${row.nBid} BID · ${row.weekend} ${L('ΣΚ','WE')}`]);
      const arrow=(direction,icon,text)=>`<button type="button" class="cr-step" data-which="${i}" data-step="${direction}" aria-label="${text} · ${label}">${icon}</button>`;
      return `<div class="cr-picker">${arrow(-1,'‹',L('Προηγούμενο','Previous'))}<select id="cr-row-${i}" aria-label="${label}" data-row="${i}">${options(labels,selection[i])}</select>${arrow(1,'›',L('Επόμενο','Next'))}</div>`;
    }
    const dateHeader=d=>`<th scope="col" class="${RT.weekday(d)>=5?'cr-we':''}">${esc(weekday(d))}
      <span>${date(d).slice(0,5)}</span>${p.c.chemo_dates.includes(d)?'<b class="cr-chemo">'+L('ΧΜΘ','Chemo')+'</b>':''}</th>`;
    const dayCell=(r,j)=>{
      const x=r.v[j],d=days[j];
      const weekendOff=RT.weekday(d)===5&&!p.c.allow_saturday || RT.weekday(d)===6&&!p.c.allow_sunday;
      const off=p.unavailable.has(d)||weekendOff;
      const note=off?(p.rx.closed.has(d)?L('Κλειστό','Closed'):p.unavailable.has(d)?L('Κώλυμα','Blocked'):L('Εκτός','Off')):r.vacant.includes(d)?L('Κενό','Vacant'):'';
      const desc=off?note:x===0?L('Χωρίς κλάσμα','No fraction'):x===2?'BID · '+p.c.bid_interval_h+' h':L('Ένα κλάσμα','One fraction');
      return `<td><div class="cr-slot cr-n${x} ${r.vacant.includes(d)?'cr-vacant':''} ${off?'cr-blocked':''}" title="${esc(date(d)+' · '+desc)}">
        <b>${off?'×':x||'–'}</b><span>${note||(x===2?'BID':x===1?L('κλ.','fx'):'')}</span></div></td>`;
    };
    const grid=shown.map((r,i)=>`<tr><th scope="row"><div>${mark(i)}${control(r,i)}</div><small>${caption(r)}</small></th>${r.v.map((_,j)=>dayCell(r,j)).join('')}</tr>`).join('');
    const number=(name,fn,units='')=>`<tr><th scope="row">${esc(name)}</th>${shown.map(r=>`<td>${esc(fn(r))}${units?' <small>'+esc(units)+'</small>':''}</td>`).join('')}</tr>`;
    const riskRows=p.oars.map((o,i)=>p.plannedOars[i]===0
      ? number('ΔEQD2 · '+o.name,r=>signed(r.oars[i].delta),'Gy')
      : number('ΔEQD2 · '+o.name,r=>signed(r.oars[i].deltaPct),'%')).join('');
    const trial=data.moved?L('Μετακίνηση τακτικών κλασμάτων · Μόνο για έλεγχο','Redistributed weekday slots · Review only'):L('Ίδια δόση ανά κλάσμα','Unchanged fraction dose');
    const warnings=new Map();
    for(const [i,r] of shown.entries()){
      for(const msg of t.criteria(p,r)){
        if(!warnings.has(msg))warnings.set(msg,[]);
        warnings.get(msg).push(letter(i));
      }
      for(const w of r.warnings){
        let s=t.reason(w);
        if(w.code==='w_bid_consec') s=L('Διαδοχικές ημέρες BID. Απαιτείται έλεγχος της παραδοχής επιδιόρθωσης.','Consecutive BID days. Review the repair assumption.');
        if(w.code==='w_weekly')s=L('Η μέγιστη EQD2 επταημέρου αυξάνεται πάνω από 10% στο μοντέλο.','The modelled seven-day EQD2 peak rises by more than 10%.');
        if(w.code==='w_bid_repair')s=L('Το μοντέλο υποθέτει πλήρη επιδιόρθωση μεταξύ των κλασμάτων BID.','The model assumes full repair between BID fractions.');
        if(!warnings.has(s))warnings.set(s,[]);
        warnings.get(s).push(letter(i));
      }
    }
    const movements=new Map();
    for(const [i,r] of shown.entries()){
      if(!r.retry)continue;
      const path=date(r.retry.from).slice(0,5)+' → '+date(r.retry.to).slice(0,5);
      if(!movements.has(path))movements.set(path,[]);
      movements.get(path).push(letter(i));
    }
    const trace=movements.size?`<p class="cr-trace">${[...movements].map(([path,ids])=>
        `<b>${ids.join(' · ')} · ${path}</b>`).join('')}
        ${L('Σε σχέση με την αντίστοιχη απορριφθείσα κατανομή, αλλάζει μόνο η ημέρα του δεύτερου κλάσματος που συνέπιπτε με ΧΜΘ.','Compared with each rejected pattern, only the second fraction on the chemotherapy date moves.')}</p>`:'';
    const groupedNote=L('Διάστημα 15–42 ημερών. Ένα παράδειγμα ανά συνδυασμό ημερών BID και μέγιστου πλήθους κλασμάτων σε επτά συνεχόμενες ημέρες. Διατηρούνται οι διαθέσιμες καθημερινές. Η κατανομή των BID μπορεί να διαφέρει μέσα στην ίδια ομάδα. Τα παραδείγματα δεν αλλάζουν την πρόταση.','Window of 15–42 days. One example per combination of BID days and peak fractions over seven consecutive days. Available weekdays are retained. The spacing of BID days can vary within a group. Examples do not change the suggestion.');
    const details=`<details><summary>${L('Μέθοδος και όρια','Method and scope')}</summary>
      <p>${data.compact?groupedNote:L('Αρχικά διατηρείται μία θέση σε κάθε διαθέσιμη εργάσιμη. Ο προαιρετικός δεύτερος έλεγχος επιτρέπει κενές εργάσιμες. Η αναζήτηση δοκιμάζει μία επιπλέον θέση ανά τακτική ημέρα ή μία θέση το Σαββατοκύριακο, έως την αρχική λήξη. Καλύπτει διάστημα έως 14 ημερών. Εφαρμόζονται οι έλεγχοι αποκλεισμού του RTGap. Η συμμετοχή στη σύγκριση δεν σημαίνει ότι πληρούνται οι ανοχές αυτόματης επιλογής.','The first pass keeps a slot on every available weekday. The optional second check permits empty weekdays. The search tries a second weekday slot or one weekend slot up to the original end, over at most 14 days. RTGap exclusion checks apply. Inclusion does not imply that automatic selection tolerances are met.')}</p>
      <p>${L('ΣΚ σημαίνει κλάσματα το Σαββατοκύριακο. BID σημαίνει δύο κλάσματα την ίδια ημέρα. Η λίστα του RTGap περιλαμβάνει εδώ μόνο αυτόματα σχήματα που πληρούν τα κριτήρια της σύγκρισης. Η αρίθμηση αφορά την κατανομή των κλασμάτων στις ημέρες. Δεν δηλώνει προτίμηση. Οι μεταβολές συγκρίνονται με το αρχικό πλάνο. Οι ποσοστιαίες διαφορές EQD2 δεν εκφράζουν πιθανότητα τοξικότητας.','WE counts weekend fractions. BID indicates two fractions on the same day. The RTGap list here includes only automatic schedules matching this comparison. Numbers identify calendar patterns without ranking them. Changes are relative to the original plan. EQD2 differences do not estimate toxicity probabilities.')}</p>
      <p>${L('Το όριο κλασμάτων αφορά Δευτέρα έως Κυριακή. Η επισήμανση πάνω από 10% είναι εσωτερικός κανόνας του RTGap. Η αιχμή είναι το μέγιστο άθροισμα EQD2 του κύριου επιπέδου δόσης σε επτά διαδοχικές ημέρες, μαζί με το ιστορικό. Αυτός ο δείκτης δεν περιλαμβάνει χρονική διόρθωση ή όρο ατελούς επιδιόρθωσης μεταξύ κλασμάτων.','The fraction cap uses Monday to Sunday. The alert above 10% is an internal RTGap rule. Peak EQD2 sums the primary dose level over any seven consecutive days, including the delivered history. This metric omits time and inter-fraction repair corrections.')}</p>
      ${!data.compact&&!auto&&!data.moved?`<p>${L('Η σύγκριση του Α χρησιμοποιεί μία απορριφθείσα δοκιμή με το ίδιο πλήθος, ίδια δόση και λήξη έως την προθεσμία. Επιλέγεται με βάση τις λιγότερες μετακινήσεις κλασμάτων. Σε ισοβαθμία προηγούνται οι λιγότερες αιτίες αποκλεισμού, η μικρότερη διαφορά σε ημέρες BID και η σειρά των ημερήσιων αριθμών. Σε ισόπαλες αιχμές φαίνεται το τελευταίο διάστημα που τελειώνει σε ημέρα θεραπείας.','The rejected example has the same fraction count, dose and deadline. It minimises transfers to A. Ties use fewer exclusions, closer BID counts, then daily counts in sequence. For equal peaks the last window ending on a treatment date is shown.')}</p>`:''}
      <p>${esc(L('Διάστημα BID','BID interval'))} ${esc(p.c.bid_interval_h)} h · ${p.tumour.lql?'LQ-L':'LQ'} · α/β ${esc(p.tumour.ab)} Gy
      ${fixtures[demo]?' · '+p.rx.n+' × '+format(p.dCur)+' Gy · '+L('Συνθετικό σενάριο. Η ένδειξη «Κώλυμα» αφορά μη διαθεσιμότητα του περιστατικού. Τα σημεία αναφοράς λαμβάνουν την πλήρη δόση.','Synthetic case. Blocked indicates case unavailability. Reference points receive full dose.'):isCurrent()?'':L(' · 35 × 2 Gy · K = 0,9 Gy BED/ημέρα · Tₖ = 28 ημέρες. Τα δύο σημεία αναφοράς λαμβάνουν την πλήρη δόση. Οι ημερομηνίες, οι χρόνοι επιδιόρθωσης και τα σημεία είναι υποθέσεις της δοκιμής.',' · 35 × 2 Gy · K = 0.9 Gy BED/day · Tₖ = 28 days. Both reference points receive the full dose. Dates, repair times and reference points are test assumptions.')}</p>
      ${(isCurrent()||fixtures[demo])?`<p>${esc(L('Παράμετροι ιστών','Tissue parameters'))} · ${p.oars.map(o=>esc(o.name)+' · α/β '+esc(o.ab)+' Gy · T½ '+(o.repairH?esc(o.repairH)+' h':L('πλήρης','full'))).join(' / ')}</p>`:''}
      </details>`;
    const b2=demo==='rcr'&&shown.some(r=>r.key==='0022222')&&shown.some(r=>r.key==='1121212');
    const message=data.compact?groupedNote:data.moved?L('Κάθε κατανομή αφήνει κενή τουλάχιστον μία διαθέσιμη εργάσιμη. Η μετακίνηση τακτικού κλάσματος χρειάζεται ξεχωριστή αξιολόγηση.','Each pattern leaves at least one available weekday vacant. Moving regular fractions requires separate review.'):b2?L('Στο παράδειγμα 2 το RCR προτιμά την κατανομή με Σαββατοκύριακο και τρεις μη διαδοχικές ημέρες BID, εφόσον είναι εφικτή.','For Example 2 the RCR favours the weekend pattern with three non-consecutive BID days when feasible.'):
      (auto===0?L('Η αυτόματη λίστα δεν περιείχε καμία από τις κατανομές που βρέθηκαν εδώ.','The automatic list contained none of the patterns found here.'):
      L('Οι επιπλέον κατανομές εμφανίζονται μόνο σε αυτήν τη σύγκριση.','Additional patterns appear only in this comparison.'));
    const why=whyCalendar(p,shown[0]);
    const sideBySide=why && ['rolling','iso','sunday'].includes(demo);
    const alerts=[...warnings].map(([s,ids])=>`<p class="cr-warning"><b>${ids.join(' · ')}</b> ${esc(s)}</p>`).join('');
    $('output').innerHTML=`<div class="cr-summary"><h3>${trial}</h3>
      <div class="cr-count"><strong id="cr-count">${rows.length}</strong> ${data.compact?L('παραδείγματα','examples'):L('σύνολο','total')} <span>·</span>
      <strong>${auto}</strong> ${L('στη λίστα RTGap','in RTGap')} <span>·</span>
      <strong id="cr-added">${add}</strong> ${L('επιπλέον','additional')}</div></div>
      ${data.compact?'<p class="cr-limits">'+L('Ομαδοποιημένα παραδείγματα · Κύλιση δεξιά για όλες τις ημέρες','Grouped examples · Scroll right for all dates')+'</p>':''}
      <div class="cr-wrap" tabindex="0"><table class="cr-calendar" style="min-width:${269+days.length*54}px"  aria-label="${L('Κλάσματα ανά ημέρα','Fractions per day')}">
      <thead><tr><th>${L('Ημερολόγιο','Calendar')} · ${esc(years)}</th>${days.map(dateHeader).join('')}</tr></thead>
      <tbody>${grid}</tbody></table></div>
      <div class="cr-pair ${sideBySide?'cr-inspect':''}"><section><table class="cr-data" id="cr-metrics"><thead><tr><th>${L('Σύγκριση με το αρχικό πλάνο','Comparison with the initial plan')}</th>${shown.map((_,i)=>'<th>'+mark(i)+'</th>').join('')}</tr></thead>
      <tbody>${number(L('Συνολική διάρκεια','Overall time'),r=>r.T,L('ημ.','d'))}
      ${number(L('Ημέρες BID','BID days'),r=>r.nBid)}
      ${number(L('Μέγιστη σειρά ημερών BID','Longest BID run'),r=>r.run)}
      ${number(L('ΔEQD2 όγκου','Tumour ΔEQD2'),r=>signed(r.tumour.delta),'Gy')}
      ${riskRows}
      ${number(L('Μεταβολή αιχμής EQD2 επταημέρου','Change in peak seven-day EQD2'),r=>signed(r.weekly,1),'%')}</tbody></table>
      ${sideBySide?`<div class="cr-under"><p>${message}</p>${alerts}</div>`:''}</section>
      <aside>${sideBySide?'':`<h3>${L('Σημεία ελέγχου','Review notes')}</h3>
      <p>${message} ${demo==='rcr'?`<a href="${source}" target="_blank" rel="noopener noreferrer">RCR 2019 ↗</a>`:''}</p>
      `}${trace}
      ${sideBySide?'':alerts}
      ${why}
      ${details}</aside></div>`;
  }
  function open(d){
    lang=window.__rtgap.state.lang; demo=d;config=initial(demo);
    if(!dialog.open)dialog.showModal();
    frame();$('case').focus({preventScroll:true});dialog.scrollTop=0;
  }
  dialog.addEventListener('keydown',e=>e.stopPropagation());
  dialog.addEventListener('input',e=>e.stopPropagation());
  dialog.addEventListener('change',e=>{
    e.stopPropagation();
    const el=e.target;
    if(el===$('case')){demo=el.value;config=initial(demo);frame();$('case').focus({preventScroll:true});return;}
    if(el.dataset.setting){
      config[el.dataset.setting]=el.type==='checkbox'?el.checked:el.value;
      if(el.dataset.setting==='bid')dialog.querySelector('[data-setting="consecutive"]').disabled=!config.bid;
      calculate();
    }
    if(el.dataset.row!=null&&data){
      const i=+el.dataset.row,other=1-i,n=+el.value;
      if(selection[other]===n)selection[other]=selection[i];
      selection[i]=n;
      const offset=dialog.querySelector('.cr-wrap').scrollLeft;
      visualize();
      dialog.querySelector('.cr-wrap').scrollLeft=offset;
      $('row-'+i).focus({preventScroll:true});
    }
  });
  dialog.addEventListener('click',e=>{
    e.stopPropagation();
    const b=e.target.closest('button');
    if(!b)return;
    if(b===$('move')){
      calculate(true);
      $('output').tabIndex=-1;
      $('output').focus({preventScroll:true});
      return;
    }
    if(b.dataset.step && data){
      const i=+b.dataset.which,n=data.rows.length;
      const el=$('row-'+i);
      el.value=(selection[i]+n+Number(b.dataset.step))%n;
      el.dispatchEvent(new Event('change',{bubbles:true}));
      dialog.querySelector('[data-which="'+i+'"][data-step="'+b.dataset.step+'"]').focus({preventScroll:true});
      return;
    }
    if(b===$('close'))dialog.close();
    if(b===$('lang')){
      lang=L('en','el');
      frame(true);
      $('lang').focus({preventScroll:true});
    }
    if(b===$('reset')){config=initial(demo);frame();$('reset').focus({preventScroll:true});}
  });
  dialog.addEventListener('close',()=>{serial++;data=null;plan=null;dialog.replaceChildren();opener.focus({preventScroll:true});});
  function name(){opener.textContent=window.__rtgap.state.lang==='el'?'Σύγκριση ημερολογίων':'Compare calendars';}
  new MutationObserver(name).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
  name();
  opener.addEventListener('click',e=>{e.stopPropagation();open('current');});
})();
