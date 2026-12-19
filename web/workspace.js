// Desktop layout. All state and decisions belong to the existing RTGap app.
(()=>{
  'use strict';
  const $=s=>document.querySelector(s);
  const lang=(el,en)=>window.__rtgap.state.lang==='el'?el:en;
  const more=$('#more'), tray=$('#more div'), bar=$('#deskbar');
  for(const id of ['tool-picker','docsbtn','aboutbtn','theme','intro'])tray.append($('#'+id));
  $('.topctl').append(more);
  const compare=$('#cr-open');
  compare.addEventListener("click",e=>{if(document.body.classList.contains("updating-case"))e.stopImmediatePropagation();},true);
  bar.append(compare);
  const badge=document.createElement('span');
  bar.prepend(badge);
  const openMenu=()=>more.querySelector('summary').focus();
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&more.open){more.open=false; openMenu();}
  });
  document.addEventListener('click',e=>{
    if(more.open&&(!more.contains(e.target)||e.target.closest('button')))more.open=false;
  });
  $('#tool-picker').addEventListener('change',()=>{more.open=false;});
  function add(parent,tag,text,cls){
    const node=document.createElement(tag);
    if(cls)node.className=cls;
    node.textContent=text;
    parent.append(node);return node;
  }
  let fresh=!location.hash&&!window.rtgapHadWorkspace;
  try {fresh=fresh&&!localStorage.getItem('rtgap.clarity.initialized');} catch{}
  const initial=JSON.stringify(window.__rtgapModel?.cfg);
  document.addEventListener('input',e=>{if(e.target.closest('#inputs,#report,#ex')){fresh=false;$('#quick-example')?.remove();}},true);
  // Emphasise changed end dates after an edit, without animating numerical values.
  let lastDates=null;
  function showChanges(impact){
    const labels=[...impact.querySelectorAll('.condensed dl > div')];
    const current=labels.map(row=>row.querySelector('dd')?.textContent);
    if(lastDates && lastDates.length===current.length && !matchMedia('(prefers-reduced-motion: reduce)').matches){
      labels.forEach((row,i)=>{
        if(lastDates[i]!==current[i])row.classList.add('orbit-change');
      });
    }
    lastDates=current;
  }
  function update(){
    const m=window.__rtgapModel, p=m?.p;
    if(fresh&&JSON.stringify(m?.cfg)!==initial)fresh=false;
    const steps=$('#inputs .steps');
    if(steps){bar.querySelector(".steps")?.remove();bar.insertBefore(steps,$("#atlas-open"));}
    badge.textContent=lang('Orbit · Για έρευνα και εκπαίδευση','Orbit · Research and education');
    $('#atlas-open span').textContent=lang('Παράμετροι και πηγές','Parameters and sources');
    $('#atlas-open kbd').textContent=/Mac/.test(navigator.platform)?'⌘ K':'Ctrl K';
    more.querySelector('summary').textContent=lang('Περισσότερα','More');
    const invalid=!!$('#vbar:not(:empty),#inputs [aria-invalid=true],#import-error')||!p||!!m.error;
    const reason=!invalid&&p.missed.length?window.CalendarReview.scope(p):null;
    const ready=!invalid&&!!p.missed.length&&!reason;
    compare.disabled=!ready;
    compare.title=invalid?lang('Ελέγξτε τις τιμές','Check inputs'):!ready?lang('Σημειώστε μια χαμένη συνεδρία','Mark a missed fraction'):lang('Πειραματική σύγκριση σταθερής δόσης','Experimental fixed-dose comparison');
    const impact=$('#impact');
    if(!impact)return;
    showChanges(impact);
    const link=$('#sec-3 a[href^="#"]');
    if(link)link.href=invalid?'#impact':'#review';
    impact.querySelectorAll('.review-jump,#different-choice,#scope-detail,#fixed-dose-check').forEach(el=>el.remove());
    const old=$('#week-profile');
    if(old)old.remove();
    const schedule=$('.schedule-impact');
    if(!schedule||invalid)return;
    if(!p.missed.length&&!m.base&&!p.hasDoseError&&p.planned.length){
      const graph=add(schedule,'div','');
      graph.id='week-profile';
      const first=p.planned[0].day-RT.weekday(p.planned[0].day);
      const n=1+Math.floor((p.planned[p.planned.length-1].day-first)/7);
      const counts=Array(n).fill(0);
      p.planned.forEach(f=>counts[Math.floor((f.day-first)/7)]++);
      add(graph,'b',lang('Κλάσματα ανά εβδομάδα','Fractions per week'));
      const chart=add(graph,'div','','weekly-bars');
      const peak=Math.max(...counts);
      counts.forEach((v,i)=>{
        const col=add(chart,'div','');
        const date=RT.ymd(first+i*7);
        col.title=lang('Εβδομάδα από ','Week of ')+date.d+'/'+date.m+'/'+date.y;
        add(col,'span',String(v));
        const bar=add(col,'i','');
        bar.style.height=(v/peak*57)+'px';
        add(col,'small',date.d+'/'+date.m);
      });
      add(graph,'small',lang('Αρχικό πλάνο · Δευτέρα έως Κυριακή','Original plan · Monday to Sunday'));
    }
    if(fresh&&$('#week-profile')&&!window.__rtgap.state.caseRef&&!window.__rtgap.state.delivered){
      const demo=add($('#week-profile'),'button',lang('Δοκιμή με χαμένη Παρασκευή','Try a missed Friday'),'btn sm');
      demo.id='quick-example';demo.type='button';
      demo.onclick=()=>{fresh=false;const ex=$('#ex');ex.value='desk_gap';ex.dispatchEvent(new Event('change',{bubbles:true}));};
    }
    if(p.missed.length&&m.base&&p.remaining&&$('#review .tabs')){
      const status=$('#choice.alternative [role=status]');
      if(status){
        const note=add(impact,'a',status.textContent+' · '+$('#choice .choice-body b').textContent);
        note.id='different-choice';note.href='#choice';
      }
      const jump=add(impact,'a',lang('Έλεγχος σχημάτων και αναφορά','Review schedules and report'),'btn pri review-jump');
      jump.href='#review';
      const rec=m.dec.recommended;
      if(ready && (!rec || rec.ext>0 || rec.nNew!==p.remaining || Math.abs(rec.d-p.dCur)>1e-9)){
        const fixed=add(impact,'button',lang('Έλεγχος ημερολογίων με ίδια δόση','Check fixed-dose calendars'),'btn sm');
        fixed.id='fixed-dose-check';fixed.type='button';
        fixed.setAttribute('aria-haspopup','dialog');
        fixed.onclick=()=>compare.click();
      }
      if(reason){
        const detail=add(impact,'details','','model-detail');
        detail.id='scope-detail';
        add(detail,'summary',lang('Γιατί δεν εμφανίζεται η σύγκριση ημερολογίων;','Why is Compare calendars unavailable?'));
        add(detail,'p',window.workspaceScopeNote(reason,window.__rtgap.state.lang));
      }
    }
  }
  new MutationObserver(update).observe($('#results'),{childList:true});
  new MutationObserver(update).observe($('#inputs'),{attributes:true,subtree:true,attributeFilter:['aria-invalid']});
  new MutationObserver(muts=>{
    if(muts.some(m=>[...m.addedNodes,...m.removedNodes].some(n=>n.id==='import-error')))update();
  }).observe(document.body,{childList:true});
  update();
  try {localStorage.setItem('rtgap.clarity.initialized','1');}catch{}
})();
