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
    // Parameter provenance is independent of the case and of site-level citations.
    const proof=(key,ref,type,where,context,limit)=>({key,ref,type,where,context,limit});
    const generic=t('Γενική παραδοχή','Generic assumption'), fit=t('Εκτίμηση μελέτης','Study estimate');
    const pending=t('Εκκρεμεί επαλήθευση','Verification pending');
    const abs=t('Περίληψη','Abstract'), results=abs+' · Results';
    const noCI=t('Δεν αποδίδεται διάστημα εμπιστοσύνης σε αυτή την παραδοχή.','No confidence interval assigned to this assumption.');
    const eq='RCR 2019 · PDF p. 26 · Equations';
    function tumourProof(id,a){
      if(id==='prostate'&&a.alpha_beta===1.6)return proof('α/β','VB20',fit,results,
        t('Βιοχημικός έλεγχος σε 14 τυχαιοποιημένες μελέτες προστάτη, 13.384 ασθενείς.','Biochemical control in 14 randomised prostate trials, 13,384 patients.'),
        t('Μεγάλη ετερογένεια μεταξύ μελετών (I² 70%).','Substantial between-trial heterogeneity (I² 70%).'));
      if(id==='breast'&&a.alpha_beta===3.5)return proof('α/β','START',fit,'START-A + START pilot · Results',
        t('Πρώιμος μαστός, μελέτες START. Η τιμή αφορά τον έλεγχο του όγκου.','Early breast cancer in START. This estimate concerns tumour control.'),
        t('Τοπικοπεριοχική υποτροπή, 349 συμβάματα σε 3.646 γυναίκες.','Locoregional relapse, 349 events in 3,646 women.'));
      if(a.alpha_beta===10)return proof('α/β','RCR19',generic,eq,
        t('Τυπική τιμή για υπολογισμό BED όγκου χωρίς ειδική εκτίμηση για το συγκεκριμένο προφίλ.','Generic tumour BED convention without a profile-specific fit.'),noCI);
    }
    function pairProof(id,a){
      if(a.k_bed_per_day!==0.9||a.kickoff_days!==28)return;
      const hn=id==='hn_scc';
      return proof('K + Tₖ','RCR19',hn?t('Τιμές εργασίας','Working values'):t('Μεταφορά από κεφαλή–τράχηλο','Extrapolated from head and neck'),
        'RCR 2019 · PDF p. 18',
        t('Η RCR παραθέτει το ζεύγος για όγκους κεφαλής–τραχήλου. Το K εκφράζει απώλεια BED ανά ημέρα μετά την έναρξη ταχέος επαναπολλαπλασιασμού.',
          'RCR gives this pair for head and neck tumours. K represents daily BED loss after accelerated repopulation begins.'),
        (hn?'':t('Η μεταφορά στο προφίλ είναι παραδοχή του RTGap. ','Applying it here is an RTGap assumption. '))+noCI);
    }
    function tissueProof(a){
      const p=(type,where,scope,limit=noCI)=>proof(a.repair?'α/β + T½':'α/β',a.ref,type,where,scope,limit);
      const specific=t('Το διάστημα αφορά μόνο το συγκεκριμένο καταληκτικό σημείο.','The interval applies only to this endpoint.');
      switch(a.ref){
        case 'RCR19':
          if(a.ab===2&&a.name==='Spinal cord')return p(t('Σύμβαση για μυελό','Cord convention'),eq,t('Εξαίρεση της RCR για τον νωτιαίο μυελό.','RCR exception for spinal cord.'));
          if(a.ab===3)return p(generic,eq,t('Γενική τιμή όψιμης αντίδρασης για υπολογισμό BED φυσιολογικού ιστού.','Generic late response used for normal tissue BED.'));
          break;
        case 'BCR': return p(pending,'Basic Clinical Radiobiology · Example 5',t('Παράδειγμα υπολογισμού όψιμης εντερικής βλάβης.','Worked example of late bowel injury.'),t('Ο κατάλογος βιβλίου δεν επαληθεύει την τιμή ή τη σελίδα.','The catalogue cannot verify the value or page.'));
        case 'EMBRACEII': return p(t('Σύμβαση πρωτοκόλλου','Protocol convention'),'EMBRACE II · PDF p. 10 · §10.6.2',
          t('Τράχηλος μήτρας, εξωτερική ακτινοβόληση και βραχυθεραπεία. Αναφορά D2cm³ σε EQD2.','Cervix EBRT and brachytherapy. D2cm³ reporting in EQD2.'),
          t('Και οι δύο τιμές είναι παραδοχές για την άθροιση δόσεων.','Both values are assumptions for dose summation.'));
        case 'YARNOLD05': return p(fit,results,t('Πρώιμος μαστός, ψηλαφητή σκλήρυνση μετά την ακτινοθεραπεία.','Early breast cancer, palpable induration after radiotherapy.'),specific);
        case 'CHHIPGI': return p(fit,results,t('CHHiP προστάτη, όψιμη αιμορραγία ορθού G1+ χωρίς παράγοντα τροποποίησης δόσης.','Prostate CHHiP, late rectal bleeding G1+ without dose-modifying factor.'),specific);
        case 'CHHIPGU': return p(fit,results,t('CHHiP προστάτη, όψιμη αιματουρία G1+ με μοντέλο LKB-EQD2.','Prostate CHHiP, late haematuria G1+ with the LKB-EQD2 model.'),specific);
      }
    }
    function timeProof(a){
      const p=(where,context,limit)=>proof(a.dprolif_eqd2_per_day==null?'Tₖ':'Dprolif + Tₖ',a.source,fit,where,context,limit);
      const linear=t('Tₖ = 0 είναι επιλογή του γραμμικού μοντέλου, χωρίς μέτρηση βιολογικής έναρξης.','Tₖ = 0 encodes a linear model. Biological onset was not measured.');
      switch(a.source){
        case 'WITHERS88': return p('Acta Oncol · p. 138',t('Κεφαλή–τράχηλος, εκτίμηση από τη δόση ελέγχου όγκου (TCD50).','Head and neck series, estimated from tumour control dose (TCD50).'),
          t('Οι 4 ± 1 εβδομάδες αποδίδονται ως εύρος, χωρίς χαρακτηρισμό 95% CI.','4 ± 1 weeks is shown as a range without a 95% CI designation.'));
        case 'ROBERTS94': return p(abs,t('Λάρυγγας, πιθανότητα ελέγχου όγκου σε δύο μελέτες BIR.','Larynx, tumour control probability in two BIR trials.'),
          t('Το 95% CI της υστέρησης περιλαμβάνει μηδενική καθυστέρηση.','The 95% CI for lag includes zero.'));
        case 'KOUK96': return p(results,t('NSCLC, διετής επιβίωση χωρίς νόσο. Η τιμή αφορά το σύνολο του δείγματος.','NSCLC, two-year disease-free survival. Rate for the full cohort.'),
          t('Οι 20 ημέρες είναι όριο της ανάλυσης. Δεν παρατίθεται CI.','Day 20 is an analysis threshold. No CI displayed.'));
        case 'MM91': return p(abs,t('Καρκίνωμα μεταβατικού επιθηλίου κύστης, τοπικός έλεγχος.','Transitional cell bladder cancer, local control.'),
          t('Οι 35 ημέρες είναι το κάτω όριο των 5–6 εβδομάδων. Το εύρος δεν δηλώνεται ως CI.','Day 35 is the lower bound of 5–6 weeks. The range is not labelled as a CI.'));
        case 'HUANG12': return p('Results · TCP',t('Τοπικός έλεγχος τραχήλου μήτρας, 69 πλακώδη καρκινώματα και 11 αδενοκαρκινώματα.','Cervical local control, 69 squamous carcinomas and 11 adenocarcinomas.'),
          t('Μεικτός πληθυσμός. Η εκτίμηση έναρξης δεν τεκμηριώνει τιμή K.','Mixed population. Onset alone does not establish K.'));
        case 'STARTT': return p(results,t('Πρώιμος μαστός, προσαρμοσμένη εκτίμηση για τοπικοπεριοχική υποτροπή.','Early breast cancer, adjusted locoregional relapse estimate.'),linear);
        case 'VB13': return p(results,t('Προστάτης, χωριστή σύνθεση του χρονικού παράγοντα από δύο μελέτες.','Prostate, separate synthesis of the time effect from two studies.'),linear);
      }
    }
    function record(kind,name,values,note,ids,keys,rel,evidence=[]){
      const proofs=evidence.filter(Boolean);
      keys+=' '+proofs.map(e=>[e.type,e.where,e.context,e.limit].join(' ')).join(' ');

      const links=ids.map(id=>refs.get(id)).filter(Boolean);
      const text=norm([name,...values,note,keys,kind===3?'time lag kickoff':kind===1?'tumour tumor όγκος':'',...links.map(r=>r.id+' '+r.short)].join(' '));
      records.push({kind,name,values,note,links,text,rel,proofs});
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
      if(!src.includes('RCR19')&&a.alpha_beta===10)src.push('RCR19');
      record(1,siteName(id),v,note,src,both(id),[id],[tumourProof(id,a),...(a.k_bed_per_day!=null?[pairProof(id,a)]:[])]);
    }
    for(const a of window.__rtgap.oarReferences){
      const values=['α/β '+f(a.ab)+' Gy'+(a.ci?' (95% CI '+a.ci+')':'')];
      if(a.repair)values.push('T½ '+f(a.repair)+' h');
      record(2,a[lang],values,a.sites?a.sites.map(siteName).join(' · '):t('Γενική παραδοχή','Generic assumption'),
        [a.ref],[a.el,a.en,'OAR',...(a.sites||[]).map(both)].join(' '),a.sites||Object.keys(sites),[tissueProof(a)]);
    }
    for(const [id,s] of Object.entries(sites)){
      for(const a of s.published_time_factors||[]){
        const v=[];
        if(a.dprolif_eqd2_per_day!=null)v.push('Dprolif '+f(a.dprolif_eqd2_per_day)+' Gy EQD2/'+day+ci(a.ci));
        v.push('Tₖ '+a.kickoff_days+' '+day+(a.kickoff_days===0?t(' (μοντέλο)',' (model)'):'')+ci(a.kickoff_ci)+(a.kickoff_range?t(' (εύρος ',' (range ')+a.kickoff_range.join('–')+' '+day+')':''));
        record(3,siteName(id),v,tr.t('ptf_scope')[a.scope],[a.source],both(id)+' '+a.scope+' '+greek.t('ptf_scope')[a.scope]+' '+I.make('en').t('ptf_scope')[a.scope],[id],[timeProof(a)]);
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
        if(r.kind!==4){
          const box=add(row,'details',null,'atlas-proof');
          const labels=[...new Set(r.proofs.map(e=>e.type))];
          add(box,'summary',t('Τεκμηρίωση','Evidence')+' · '+(labels.join(' / ')||pending));
          for(const e of r.proofs){
            const item=add(box,'section');
            add(item,'strong',e.key+' · '+e.type);
            add(item,'p',e.context+' '+e.limit);
            const ref=refs.get(e.ref);
            if(ref?.url?.startsWith('https://')){
              const link=add(item,'a','['+I.REF_NUM[e.ref]+'] '+ref.short+' · '+e.where+' ↗');
              link.href=ref.url;link.target='_blank';link.rel='noopener noreferrer';
            }else add(item,'p',pending);
          }
          if(r.kind===3&&r.values.length>1)add(box,'p',t('Το RTGap αναπαριστά την ημερήσια δόση σε EQD2. Ελέγξτε την αρχική κλασματοποίηση πριν από σύγκριση με K σε BED.','RTGap represents daily dose in EQD2. Check original fractionation before comparing with K in BED.'));
          add(box,'small',t('17 Δεκ 2026 · Εκκρεμεί ανεξάρτητος έλεγχος','17 Dec 2026 · Independent review pending'));
        }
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
