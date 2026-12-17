// Read-only catalogue. The search index is built from the same data as the planner.
// Only the current site ID and UI language are used. Searches stay local.
(()=>{
  const $ = sel => document.querySelector(sel);
  const dlg = $('#atlas'), open = $('#atlas-open');
  const I = window.I18N, sites = window.RTGAP_SITES, greek = I.make('el');
  const refs = new Map(I.REFS.map(r=>[r.id,r]));
  const norm = s => String(s).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
    .replaceAll('ς','σ').replaceAll('ₖ','k').replace(/προστατ(ου|ησ?)/g,'προστατ').replace(/μαστ(ου|οσ?)/g,'μαστ').replace(/d[_ -]?prolif/g,'dprolif').replace(/α\s*\/\s*β/g,'ab').replace(/alpha[ /-]*beta|a\/b/g,'ab')
    .replace(/[τt][_ -]?[κk]\b/g,'tk').replace(/(\d),(\d)/g,'$1.$2').replace(/[^\p{L}\d.]+/gu,' ').trim();
  function add(parent,tag,label,cls){
    const x=document.createElement(tag);
    if(cls)x.className=cls;
    if(label!=null)x.textContent=label;
    parent.append(x);
    return x;
  }
  function show(){
    const lang=window.__rtgap.state.lang, el=lang==='el', tr=I.make(lang);
    const t=(a,b)=>el?a:b, f=n=>String(n).replace('.',el?',':'.');
    const day=t('ημ.','d');
    const siteName=id=>tr.siteName(id,sites[id]);
    const both=id=>[id,greek.siteName(id,sites[id]),sites[id].name].join(' ');
    const labels=[t('Όλα','All'),t('Προφίλ','Profiles'),'OAR',t('Χρονικές εκτιμήσεις','Time estimates'),t('Πηγές','Sources')];
    const records=[];
    const ci=a=>a?' (95% CI '+a.map(f).join('–')+')':'';
    function record(kind,name,values,note,ids,keys,rel){
      const links=ids.map(id=>refs.get(id)).filter(Boolean);
      const text=norm([name,...values,note,keys,kind===3?'time lag kickoff':kind===1?'tumour tumor όγκος':'',...links.map(r=>r.id+' '+r.short)].join(' '));
      records.push({kind,name,values,note,links,text,rel});
    }
    for(const [id,s] of Object.entries(sites)){
      const a=s.tumour, v=['α/β '+f(a.alpha_beta)+' Gy'];
      const src=[...(s.sources||[])];
      let note=t('Προεπιλογή RTGap.','RTGap default.');
      if(a.k_bed_per_day!=null){
        v.push('K '+f(a.k_bed_per_day)+' Gy BED/'+day, 'Tₖ '+a.kickoff_days+' '+day);
        if(id!=='hn_scc')note+=' '+tr.t('generic_note');
        if(!src.includes('RCR19')){src.push('RCR19'); note+=' '+t('RCR 2019 για τη γενική παραδοχή χρόνου.','RCR 2019 for the generic time assumption.');}
      }else note+=' '+t('Δεν έχει οριστεί χρονική διόρθωση.','No time correction set.');
      if(['breast','prostate'].includes(id))note+=' '+tr.t(id+'_estimate');
      record(1,siteName(id),v,note,src,both(id),[id]);
    }
    for(const a of window.__rtgap.oarReferences){
      const values=['α/β '+f(a.ab)+' Gy'+(a.ci?' (95% CI '+a.ci+')':'')];
      if(a.repair)values.push('T½ '+f(a.repair)+' h');
      record(2,a[lang],values,a.sites?a.sites.map(siteName).join(' · '):t('Γενική παραδοχή','Generic assumption'),
        [a.ref],[a.el,a.en,'OAR',...(a.sites||[]).map(both)].join(' '),a.sites||Object.keys(sites));
    }
    for(const [id,s] of Object.entries(sites)){
      for(const a of s.published_time_factors||[]){
        const v=[];
        if(a.dprolif_eqd2_per_day!=null)v.push('Dprolif '+f(a.dprolif_eqd2_per_day)+' Gy EQD2/'+day+ci(a.ci));
        v.push('Tₖ '+a.kickoff_days+' '+day+(a.kickoff_days===0?t(' (μοντέλο)',' (model)'):'')+ci(a.kickoff_ci)+(a.kickoff_range?' ('+a.kickoff_range.join('–')+')':''));
        record(3,siteName(id),v,tr.t('ptf_scope')[a.scope],[a.source],both(id)+' '+a.scope+' '+greek.t('ptf_scope')[a.scope]+' '+I.make('en').t('ptf_scope')[a.scope],[id]);
      }
    }
    for(const r of refs.values())record(4,r.short,[],r.text,[r.id],r.use?.[lang]||'',[]);
    let active=0, scoped=false;
    const site=window.__rtgap.state.site;
    records.sort((a,b)=>a.kind-b.kind || Number(b.rel.includes(site))-Number(a.rel.includes(site)));
    dlg.replaceChildren();
    const top=add(dlg,'div',null,'atlas-top');
    add(top,'h2',t('Παράμετροι και πηγές','Parameters and sources')).id='atlas-title';
    const close=add(top,'button','×');
    close.setAttribute('aria-label',t('Κλείσιμο','Close'));
    close.onclick=()=>dlg.close();
    const form=add(dlg,'div',null,'atlas-form');
    const q=add(form,'input');
    q.type='search'; q.autocomplete='off'; q.id='atlas-query'; q.spellcheck=false;
    q.placeholder=t('Αναζήτηση εντοπισμού, ιστού, παραμέτρου ή συγγραφέα','Search by site, tissue, parameter or author');
    q.setAttribute('aria-label',q.placeholder);
    const scope=add(form,'button',t('Τρέχον προφίλ','Current profile'));
    scope.title=siteName(site);
    const bar=add(dlg,'div',null,'atlas-tabs');
    const tabs=labels.map((label,i)=>{
      const b=add(bar,'button',label);
      b.onclick=()=>{active=i;draw();};
      return b;
    });
    scope.onclick=()=>{scoped=!scoped;draw();};
    const msg=add(dlg,'p',null,'atlas-message');
    msg.setAttribute('role','status');
    const list=add(dlg,'div',null,'atlas-list');
    list.tabIndex=0;
    function cite(parent,r,expanded){
      const box=expanded?parent:add(parent,'details');
      if(!expanded){
        add(box,'summary','['+I.REF_NUM[r.id]+'] '+r.short);
        add(box,'p',r.text);
      }
      if(r.url&&/^https?:\/\//.test(r.url)){
        const link=add(box,'a',r.id==='BCR'?t('Κατάλογος βιβλίου ↗','Book catalogue ↗'):t('Άνοιγμα πηγής ↗','Open source ↗'));
        link.href=r.url;link.target='_blank';link.rel='noopener noreferrer';
      }
    }
    function draw(){
      const words=norm(q.value).split(' ').filter(Boolean);
      const matches=(r,w)=>/^\d+(\.\d+)?$/.test(w)
        ? r.text.match(/\d+(?:\.\d+)?/g)?.some(n=>Number(n)===Number(w))
        : w==='k'? r.text.split(' ').includes('k') : r.text.includes(w);
      const scopedSources=new Set(records.filter(r=>r.rel.includes(site)).flatMap(r=>r.links));
      const hits=records.filter(r=>(!scoped||(r.kind===4?scopedSources.has(r.links[0]):r.rel.includes(site))) &&
        (!q.value.trim()||words.length>0&&words.every(w=>matches(r,w))));
      tabs.forEach((b,i)=>{
        b.setAttribute('aria-pressed',String(i===active));
        b.textContent=labels[i]+' '+hits.filter(r=>!i||r.kind===i).length;
      });
      scope.setAttribute('aria-pressed',String(scoped));
      const visible=hits.filter(r=>!active||r.kind===active);
      msg.textContent=(scoped?siteName(site)+' · ':'')+visible.length+t(' αποτελέσματα',' results');
      list.replaceChildren();list.scrollTop=0;
      if(!visible.length)add(list,'p',t('Δεν βρέθηκε καταχώριση. Δοκιμάστε πιο σύντομο όρο ή αφαιρέστε το φίλτρο.','No entry found. Try a shorter term or clear the filter.'));
      for(const r of visible){
        const row=add(list,'article');
        const line=add(row,'div',null,'atlas-line');
        add(line,'small',labels[r.kind]);
        add(line,'h3',r.name);
        if(r.values.length){
          const values=add(row,'div',null,'atlas-values');
          for(const v of r.values)add(values,'b',v);
        }
        add(row,'p',r.note);
        if(!r.links.length)add(row,'small',t('Χωρίς συνδεδεμένη πηγή','No linked source'));
        for(const ref of r.links)cite(row,ref,r.kind===4);
      }
    }
    add(dlg,'div',t('Τιμές της βιβλιοθήκης RTGap. Οι πηγές προφίλ αφορούν το σύνολο της εγγραφής. Η αναζήτηση δεν αλλάζει το περιστατικό.',
      'RTGap library values. Profile references cover the entry as a whole. Searching leaves your case unchanged.'),'atlas-foot');
    q.oninput=draw;
    draw();
    dlg.showModal();q.focus();
  }
  open.onclick=show;
  if(location.hash==='#parameters'){
    try{history.replaceState(null,'',location.pathname+location.search);}catch{}
    show();
  }
  document.addEventListener('keydown',e=>{
    if((e.ctrlKey||e.metaKey)&&e.code==='KeyK'&&!e.altKey&&!document.querySelector('dialog[open],#tour,.modal:not([hidden])')){
      e.preventDefault();show();
    }
  });
  dlg.addEventListener('close',()=>{dlg.replaceChildren();open.focus({preventScroll:true});});
})();
