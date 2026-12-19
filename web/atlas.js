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
        case 'BCR': return p(t('Διδακτικό παράδειγμα','Worked example'),'Basic Clinical Radiobiology · 4th ed. · p. 128 · Example 5 · Table 9.1',t('Παραδοχή α/β 4 Gy για το έντερο.','Bowel assumption of α/β 4 Gy.'),t('Η παραπομπή ανοίγει τον κατάλογο του βιβλίου.','The link opens the book catalogue.'));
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
    // Literature-only examples. These do not read prescription or case parameters.
    const studies={
      breast:[
        ['START',3.5,[1.2,5.7],t('START-A και πιλοτική μελέτη · τοπικοπεριοχική υποτροπή','START-A and pilot · locoregional relapse')],
        ['OWEN06',4,[1,7.8],t('Πιλοτική μελέτη · ομόπλευρη υποτροπή, δευτερεύον καταληκτικό σημείο','Pilot trial · ipsilateral relapse, secondary endpoint')],
        ['FF20',3.7,[0.4,6.9],t('FAST-Forward · ομόπλευρη υποτροπή, προσαρμοσμένη εκτίμηση 5ετίας','FAST-Forward · ipsilateral relapse, adjusted 5-year analysis')]
      ],
      prostate:[
        ['VB20',1.6,[1.3,2],t('Βιοχημικός έλεγχος · 14 τυχαιοποιημένες μελέτες, I² 70%','Biochemical control · 14 randomised trials, I² 70%')],
        ['MIR12',1.4,[0.9,2.2],t('Βιοχημικός έλεγχος 5ετίας · 5.969 ασθενείς, 7 σειρές','Five-year biochemical control · 5,969 patients, 7 series')],
        ['CHHIP16',1.8,null,t('CHHiP · βιοχημική ή κλινική αποτυχία, χωρίς διόρθωση χρόνου','CHHiP · biochemical or clinical failure, no time correction')]
      ]
    };
    const schedules={breast:[[40,15],[26,5],[27,5],[50,25]],prostate:[[60,20],[57,19],[74,37]]};
    // Keep published model assumptions together. Rates below are BED, never EQD2.
    const timeModels=[
      {ref:'RCR19',tk:28,k:0.9,scope:t('Κεφαλή–τράχηλος · τιμές εργασίας','Head and neck · working values'),where:'RCR 2019 · PDF p. 18'},
      {ref:'HYPORT',tk:21,k:Math.LN2/(0.35*3),scope:t('HYPORT · μετεγχειρητική ακτινοθεραπεία κεφαλής–τραχήλου','HYPORT · postoperative head and neck RT'),where:'Methods · RT',formula:'ln(2) / (0.35 × 3)'},
      {ref:'GLOTTIS',tk:21,k:0.693/(0.35*5),scope:t('Γλωττίδα T1–T2 · υποκλασματοποίηση','T1–T2 glottis · hypofractionation'),where:'LQ modeling and NTD',formula:'0.693 / (0.35 × 5)'}
    ];
    const fmt=(n,d=2)=>f(n.toFixed(d));
    const rate=m=>f(Number(m.k.toFixed(4)));
    // Same inputs as the comparison table, sampled at every integer extension.
    function drawLoss(holder,start,extension,change){
      const ns='http://www.w3.org/2000/svg';
      const svg=document.createElementNS(ns,'svg');
      svg.setAttribute('viewBox','0 0 750 177');
      svg.setAttribute('aria-hidden','true');
      function paint(tag,attrs,label){
        const node=document.createElementNS(ns,tag);
        for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);
        if(label!=null)node.textContent=label;
        svg.append(node);
      }
      const x=n=>42+n*68,y=v=>138-13*v;
      for(const level of [0,3,6,9]){
        paint('line',{x1:42,x2:722,y1:y(level),y2:y(level),stroke:'var(--line)'});
        paint('text',{x:25,y:y(level)+4,'text-anchor':'end'},level);
      }
      for(let d=0;d<=10;d++)paint('text',{x:x(d),y:158,'text-anchor':'middle',class:d===extension?'picked':''},d);
      paint('line',{x1:x(extension),x2:x(extension),y1:9,y2:142,stroke:'currentColor',opacity:.55});
      timeModels.forEach((m,i)=>{
        const value=d=>m.k*Math.max(0,d-Math.max(0,m.tk-start));
        const points=Array.from({length:11},(_,d)=>x(d)+','+y(value(d))).join(' ');
        paint('polyline',{points,fill:'none',class:'series s'+i,'stroke-width':3,'stroke-dasharray':['none','9 4','3 4'][i]});
        paint('circle',{cx:x(extension),cy:y(value(extension)),r:8-i*2.7,class:'series s'+i,fill:'var(--panel)','stroke-width':2.2});
      });
      const pick=e=>Math.min(10,Math.max(0,Math.round(((e.clientX-svg.getBoundingClientRect().left)*750/svg.getBoundingClientRect().width-42)/68)));
      svg.onclick=e=>change(pick(e));
      const title=document.createElementNS(ns,'title');
      svg.append(title);
      svg.onpointermove=e=>{
        const d=pick(e);
        title.textContent='+'+d+' '+day+' · '+timeModels.map(m=>refs.get(m.ref).short+' '+fmt(m.k*Math.max(0,d-Math.max(0,m.tk-start)))).join(' / ')+' Gy BED';
      };
      holder.replaceChildren(svg);
    }
    function timeComparison(){
      const panel=openStudy();
      const intro=add(panel,'div',null,'ab-body');
      add(intro,'h3',t('Πόσο επηρεάζει την BED η παράταση;','How does prolongation affect BED?'));
      add(intro,'p',t('Ανεξάρτητο παράδειγμα κεφαλής–τραχήλου · Πρώτο κλάσμα την ημέρα 0. Η απώλεια BED δεν είναι δόση προς χορήγηση.','Independent head and neck example · Day 0 is the first fraction. BED loss is not a dose to deliver.'));
      const controls=add(panel,'div',null,'time-controls');
      function select(label,values,selected){
        const field=add(controls,'label',label);
        const box=add(field,'select');
        for(const v of values)add(box,'option',String(v)).value=String(v);
        box.value=String(selected);
        box.onchange=render;
        return box;
      }
      const duration=select(t('Αρχική διάρκεια (ημ.)','Initial duration (d)'),[18,21,25,28,35,46],25);
      const delay=select(t('Παράταση (ημ.)','Extension (d)'),Array.from({length:11},(_,i)=>i),5);
      const end=add(controls,'strong');
      const body=add(panel,'div',null,'ab-body time-body');
      const caption=add(body,'div',null,'loss-caption');
      add(caption,'strong',t('Πρόσθετη απώλεια BED₁₀ (Gy)','Additional BED₁₀ loss (Gy)'));
      add(caption,'span',t('Παράταση σε ημέρες →','Extension in days →'));
      const graph=add(body,'div',null,'loss-plot');
      const table=add(body,'table');
      const head=add(add(table,'thead'),'tr');
      for(const h of [t('Πηγή και πλαίσιο','Source and setting'),'K¹','Tₖ ('+day+')',t('Ημέρες²','Days²'),t('Απώλεια BED₁₀ (Gy)','BED₁₀ loss (Gy)')])add(head,'th',h).scope='col';
      const tb=add(table,'tbody');
      const note=add(body,'p',null,'time-note');
      note.setAttribute('role','status');
      add(body,'p',t('¹ Gy BED/ημέρα. ² Πρόσθετες ημέρες μετά το Tₖ. Κάθε γραμμή διατηρεί τις παραδοχές της πηγής.','¹ Gy BED/day. ² Additional days beyond Tₖ. Each row keeps the source assumptions together.'));
      add(body,'p',t('Συνθετικό παράδειγμα για α/β = 10 Gy. Σταθερή φυσική δόση και κλασματοποίηση. Τα θεραπευτικά πλαίσια διαφέρουν.','Synthetic example for α/β = 10 Gy. Fixed physical dose and fractionation. Treatment settings differ.'));
      const info=add(body,'details');
      add(info,'summary',t('Υπολογισμός και παραδοχές','Calculation and assumptions'));
      add(info,'p','K × [max(0, T₂ − Tₖ) − max(0, T₁ − Tₖ)]');
      add(info,'p',t('T₁ και T₂ είναι η αρχική και η τελική διάρκεια. Αρνητικός χρόνος επαναπολλαπλασιασμού μηδενίζεται. Τα K των δύο μελετών προκύπτουν από τον τύπο τους με α = 0,35 Gy⁻¹ και χρόνο διπλασιασμού 3 ή 5 ημερών.','T₁ and T₂ are the original and extended durations. Negative repopulation times are clipped to zero. The two study rates use their model equations with α = 0.35 Gy⁻¹ and doubling times of 3 or 5 days.'));
      for(const m of timeModels)add(info,'p',refs.get(m.ref).short+' · '+m.where+' · K = '+(m.formula||rate(m)));
      add(info,'p',t('Χρησιμοποιούνται οι μη στρογγυλοποιημένοι συντελεστές. Δεν γίνεται μετατροπή από Dprolif σε EQD2/ημέρα.','Calculations use unrounded rates. No conversion from Dprolif in EQD2/day is used.'));
      function render(){
        const a=Number(duration.value), b=a+Number(delay.value);
        drawLoss(graph,a,b-a,d=>{delay.value=String(d);render();});
        end.textContent=a+' → '+b+' '+day;
        tb.replaceChildren();
        const results=[];
        for(const m of timeModels){
          const days=Math.max(0,b-m.tk)-Math.max(0,a-m.tk);
          const tr=add(tb,'tr'),cell=add(tr,'th'),ref=refs.get(m.ref);
          cell.scope='row';
          const link=add(cell,'a',ref.short+' ↗');
          link.href=ref.url;link.target='_blank';link.rel='noopener noreferrer';
          add(cell,'small',m.scope);
          for(const value of [rate(m),m.tk,days,fmt(m.k*days)])add(tr,'td',value);
          results.push(days);
        }
        note.textContent=results.every(n=>n===0)?t('Δεν προστέθηκαν ημέρες μετά το Tₖ σε κανένα μοντέλο.','No additional days beyond Tₖ in any model.'):
          results.every(n=>n===b-a)?t('Όλη η παράταση προσμετράται και στα τρία μοντέλα.','All three models count the full extension.'):
          t('Η παράταση μετρά μόνο για το τμήμα της που ξεπερνά το Tₖ κάθε μοντέλου.','Only the part of the extension beyond each model’s Tₖ counts.');
      }
      render();
      duration.focus();
    }
    // Structured retrieval only. A claim keeps its own citation, not all profile links.
    function guide(){
      const panel=openStudy();
      const body=add(panel,'div',null,'ab-body guide-body');
      add(body,'h3',t('Ποια στοιχεία στηρίζουν την τιμή;','What supports this value?'));
      const fields=add(body,'div',null,'guide-fields');
      const select=(title,choices)=>{
        const field=add(fields,'label',title);
        const box=add(field,'select');
        for(const [id,label] of choices)add(box,'option',label).value=id;
        box.onchange=lookup;
        return box;
      };
      const target=select(t('Προφίλ','Profile'),Object.keys(sites).map(id=>[id,siteName(id)]));
      if(sites[site])target.value=site;
      const topic=select(t('Αναζήτηση','Look up'),[
        ['ab',t('α/β όγκου','Tumour α/β')],['time',t('K, Tₖ και Dprolif','K, Tₖ and Dprolif')],
        ['late',t('Όψιμη τοξικότητα και OAR','Late effects and OAR')]
      ]);
      add(body,'p',t('Τοπική αναζήτηση στη βιβλιοθήκη. Οι τιμές δεν εφαρμόζονται στο περιστατικό. Εκκρεμεί ανεξάρτητος έλεγχος.','Local library lookup. Values are not applied to the case. Independent review pending.'));
      const count=add(body,'div',null,'guide-status');
      count.setAttribute('role','status');
      const units=add(body,'p',null,'guide-units');
      const answers=add(body,'div',null,'guide-results');
      function lookup(){
        answers.replaceChildren();
        const id=target.value,mode=topic.value;
        units.hidden=mode!=='time';
        units.textContent=t('K σε BED/ημέρα και Dprolif σε EQD2/ημέρα έχουν διαφορετική βάση. Στο διάγραμμα μπαίνουν μόνο τα τρία ζεύγη K και Tₖ κεφαλής–τραχήλου.',
          'K in BED/day and Dprolif in EQD2/day use different scales. Only the three head and neck K and Tₖ pairs enter the plot.');
        const showEntry=(name,values,kind,detail,source,where)=>{
          const ref=refs.get(source);
          if(!ref?.url?.startsWith('https://'))return;
          const item=add(answers,'section');
          add(item,'small',kind);
          add(item,'h4',name);
          add(item,'strong',values.join(' · '));
          add(item,'p',detail);
          const link=add(item,'a',(where.startsWith(ref.short)?where:ref.short+' · '+where)+' ↗');
          link.href=ref.url;link.target='_blank';link.rel='noopener noreferrer';
        };
        for(const r of records){
          if(!r.rel.includes(id)||r.kind===4)continue;
          if(mode==='late'?r.kind!==2:mode==='ab'?r.kind!==1:r.kind===2)continue;
          for(const e of r.proofs){
            if(r.kind===1&&(mode==='ab')!==(e.key==='α/β'))continue;
            const values=r.kind===1?(mode==='ab'?r.values.slice(0,1):r.values.slice(1)):r.values;
            const context=r.kind===1&&mode==='ab'&&studies[id]?tr.t(id+'_estimate')+' ':'';
            showEntry(r.name,values,e.type,context+e.context+' '+e.limit,e.ref,e.where);
          }
        }
        if(mode==='ab'&&studies[id]){
          for(const [key,ab,bounds,context] of studies[id].slice(1))
            showEntry(siteName(id),['α/β '+f(ab)+' Gy'+(bounds?ci(bounds):t(' · CI μη καταχωρισμένο',' · CI not entered'))],
              t('Εναλλακτική εκτίμηση','Alternative estimate'),context,key,key==='CHHIP16'?'Discussion':key==='OWEN06'?'Findings':'Results');
        }
        const n=answers.childElementCount;
        count.textContent=n===1?t('1 εγγραφή','1 record'):n?n+t(' εγγραφές · ενδέχεται να μοιράζονται δεδομένα',' records · datasets may overlap'):
          t('Δεν υπάρχει σχετική εγγραφή γι’ αυτό το προφίλ. Δεν γίνεται εκτίμηση.','No matching record for this profile. No estimate made.');
        if(n&&((mode==='ab'&&studies[id])||(mode==='time'&&id==='hn_scc'))){
          const compare=add(count,'button',t('Σύγκριση παραδειγμάτων','Compare examples'));
          compare.onclick=()=>{toggle.click();if(mode==='ab')comparison(id);else timeComparison();};
        }
        panel.scrollTop=0;
      }
      lookup();
      target.focus();
    }
    function openStudy(){
      timeToggle.hidden=helper.hidden=true;
      const panel=add(dlg,'div',null,'ab-study');
      const previous=document.activeElement;
      const hide=[form,bar,msg,list,footer];
      hide.forEach(node=>node.style.display='none');
      toggle.textContent=t('← Βιβλιοθήκη','← Library');
      toggle.onclick=()=>{
        panel.remove();
        timeToggle.hidden=helper.hidden=false;
        hide.forEach(node=>node.style.removeProperty('display'));
        resetToggle();
        (previous?.isConnected&&dlg.contains(previous)?previous:toggle).focus();
      };
      return panel;
    }
    function comparison(initial){
      let id=initial;
      const panel=openStudy();
      const controls=add(panel,'div',null,'ab-controls');
      const selectors=['breast','prostate'].map(key=>{
        const b=add(controls,'button',key==='breast'?t('Μαστός','Breast'):t('Προστάτης','Prostate'));
        b.onclick=()=>{if(id!==key){id=key;choose();}};
        return b;
      });
      const label=add(controls,'label',t('Παράδειγμα','Example'));
      const schedule=add(label,'select');
      schedule.id='ab-schedule';
      const body=add(panel,'div',null,'ab-body');
      const dec=n=>f(n.toFixed(2));
      function render(){
        const [total,n]=schedules[id][schedule.selectedIndex];
        const d=total/n;
        const rows=studies[id];
        const dose=ab=>window.RT.eqd2(n,d,ab);
        const base=dose(rows[0][1]);
        body.replaceChildren();
        add(body,'h3',t('Πόσο αλλάζει η EQD2 του όγκου;','How much does tumour EQD2 change?'));
        const table=add(body,'table');
        const head=add(add(table,'thead'),'tr');
        for(const str of [t('Μελέτη και έκβαση','Study and outcome'),'α/β (Gy)','EQD2 (Gy)','Δ (Gy)'])add(head,'th',str).scope='col';
        const tb=add(table,'tbody');
        for(const [key,ab,bounds,context] of rows){
          const ref=refs.get(key), tr=add(tb,'tr'), cell=add(tr,'th');
          cell.scope='row';
          const a=add(cell,'a',ref.short+' ↗');
          a.href=ref.url;a.target='_blank';a.rel='noopener noreferrer';
          add(cell,'small',context);
          const val=add(tr,'td',f(ab));
          add(val,'small',bounds?bounds.map(f).join('–'):t('CI μη καταχωρισμένο','CI not entered'));
          const eq=dose(ab), diff=eq-base;
          add(tr,'td',dec(eq),'ab-eqd');
          add(tr,'td',key===rows[0][0]?t('Βάση','Base'):(diff>0?'+':'')+dec(diff),'ab-delta');
        }
        const vals=rows.map(r=>dose(r[1]));
        const spread=Math.max(...vals)-Math.min(...vals);
        const summary=add(body,'div',null,'ab-result');
        summary.setAttribute('role','status');
        add(summary,'strong',dec(spread)+' Gy');
        add(summary,'span',d===2?t('Στα 2 Gy ανά κλάσμα η EQD2 ισούται με τη συνολική δόση για κάθε α/β.','At 2 Gy per fraction EQD2 equals total dose for every α/β.'):
          t('Διαφορά μέγιστης και ελάχιστης EQD2 για το ίδιο σχήμα.','Difference between highest and lowest EQD2 for the same schedule.'));
        add(body,'p',id==='breast'?t('Η πιλοτική μελέτη του Owen συμμετέχει και στη συνδυασμένη ανάλυση START. Οι ορισμοί υποτροπής διαφέρουν.','The Owen pilot contributes to the pooled START analysis. Relapse definitions differ.'):
          t('Οι αναλύσεις μπορεί να μοιράζονται δεδομένα. Η CHHiP περιλαμβάνει και κλινική αποτυχία.','Analyses may share data. CHHiP includes clinical failure.'));
        add(body,'p',t('Το Δ συγκρίνει κάθε γραμμή με την προεπιλογή βιβλιοθήκης. Τα διαστήματα 95% αφορούν το α/β.','Δ compares each row with the library default. The 95% confidence intervals refer to α/β.'));
        const info=add(body,'details');
        add(info,'summary',t('Τύπος και όρια','Formula and limitations'));
        add(info,'p','EQD2 = D × (D/n + α/β) / (2 + α/β). '+t('D σε Gy, n ίσα κλάσματα. Πλήρης επιδιόρθωση, χωρίς διόρθωση χρόνου. Στρογγυλοποίηση μετά την αφαίρεση. Το εύρος μεταξύ μελετών δεν είναι διάστημα εμπιστοσύνης.','D in Gy, n equal fractions. Full repair, no time correction. Differences rounded after subtraction. Between-study spread is not a confidence interval.'));
        panel.scrollTop=0;
      }
      function choose(){
        selectors.forEach((b,i)=>b.setAttribute('aria-pressed',String((i===0)===(id==='breast'))));
        schedule.replaceChildren();
        for(const [D,n] of schedules[id])add(schedule,'option',D+' Gy / '+n+' fx');
        schedule.selectedIndex=0;
        render();
      }
      schedule.onchange=render;
      choose();
      selectors[id==='breast'?0:1].focus();
      add(panel,'p',t('Εκπαιδευτικό παράδειγμα LQ · Ανεξάρτητο από το περιστατικό και από την επιλογή θεραπείας.','Educational LQ example · Independent of your case and treatment selection.'),'ab-note');
    }
    function record(kind,name,values,note,ids,keys,rel,evidence=[]){
      if(kind===1&&studies[rel[0]]){
        // Comparison sources are not evidence for the profile default.
        keys+=' '+studies[rel[0]].map(([key,ab])=>refs.get(key).text+' '+ab).join(' ');
      }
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
    // Endpoint-specific estimates for literature review only. Never feed the OAR picker.
    for(const [ref,en,gr,ab,bounds] of [
      ['CHHIPGI','Rectum · sphincter control G1+','Ορθό · έλεγχος σφιγκτήρα G1+',3.1,[1.4,9.1]],
      ['CHHIPGU','Urinary tract · dysuria G1+','Ουροποιητικό · δυσουρία G1+',2,[1.2,3.2]],
      ['CHHIPGU','Urinary tract · haematuria G2+','Ουροποιητικό · αιματουρία G2+',0.6,[0.1,1.7]]
    ]){
      const ctx=t('Προστάτης · όψιμη τοξικότητα CHHiP','Prostate · late CHHiP toxicity');
      record(2,t(gr,en),['α/β '+f(ab)+' Gy'+ci(bounds)],ctx+' · '+t('Μόνο για αναφορά','Reference only'),[ref],
        [gr,en,'OAR',both('prostate')].join(' '),['prostate'],
        [proof('α/β',ref,fit,results,ctx+(ref==='CHHIPGI'?t(' χωρίς τροποποίηση δόσης.',' without dose modification.'):' · LKB-EQD2.'),
        t('Ισχύει για τη συγκεκριμένη έκβαση και βαθμό. Δεν αποτελεί γενική τιμή οργάνου.','Specific to this endpoint and grade. Not an organ-wide value.'))]);
    }
    for(const m of timeModels.slice(1)){
      record(3,m.scope,['K '+rate(m)+' Gy BED/'+day,'Tₖ '+m.tk+' '+day],t('Παραδοχές μοντέλου · μόνο για αναφορά','Model assumptions · reference only'),[m.ref],
        both('hn_scc')+' '+refs.get(m.ref).text+' '+(m.ref==='GLOTTIS'?'γλωττίδα glottis':'μετεγχειρητική postoperative'),['hn_scc'],
        [proof('K + Tₖ',m.ref,t('Υπολογισμένο K','Derived K'),m.where,m.scope+' · K = '+m.formula,
        t('Το K υπολογίζεται από τις παραδοχές της εργασίας. Δεν αποτελεί προσαρμογή σε δεδομένα διακοπών.','K derives from model inputs, without fitting interruption data.'))]);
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
    let active=0, scoped=true;
    const site=window.__rtgap.state.site;
    records.sort((a,b)=>a.kind-b.kind || Number(b.rel.includes(site))-Number(a.rel.includes(site)));
    dlg.replaceChildren();
    const top=add(dlg,'div',null,'atlas-top');
    add(top,'h2',t('Παράμετροι και πηγές','Parameters and sources')).id='atlas-title';
    const toggle=add(top,'button',null,'ab-toggle');
    function resetToggle(){
      toggle.textContent=t('Σύγκριση α/β','Compare α/β');
      toggle.onclick=()=>comparison(site==='prostate'?'prostate':'breast');
    }
    resetToggle();
    const timeToggle=add(top,'button',t('Χρόνος · K και Tₖ','Time · K and Tₖ'),'time-toggle');
    timeToggle.onclick=timeComparison;
    const helper=add(top,'button',t('Οδηγός πηγών','Source guide'),'guide-toggle');
    helper.onclick=guide;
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
    // Fixed terms only. Never send text typed by the user or case properties.
    function discovery(parent){
      const section=add(parent,'details',null,'atlas-discover');
      add(section,'summary',t('Αναζήτηση επιπλέον μελετών στο PubMed','Find additional studies on PubMed'));
      add(section,'p',t('Ανοίγει εξωτερική αναζήτηση με τους παρακάτω όρους. Ελέγξτε πληθυσμό, έκβαση και μονάδες πριν χρησιμοποιήσετε μια τιμή.','Opens an external search with the terms below. Check population, endpoint and units before using an estimate.'));
      for(const [name,query] of [
        [t('Κεφαλή–τράχηλος · χρόνος','Head and neck · time'), '("head and neck" OR glottic) AND radiotherapy AND (repopulation OR "overall treatment time") AND (BED OR "biologically effective dose")'],
        [t('Όψιμη τοξικότητα · α/β','Late toxicity · α/β'), '(rectal OR genitourinary) AND radiotherapy AND ("alpha/beta" OR "fraction size sensitivity") AND "late toxicity"'],
        [t('Μαστός · α/β','Breast · α/β'), 'breast AND radiotherapy AND ("alpha/beta" OR "fractionation sensitivity") AND (relapse OR recurrence)'],
        [t('Προστάτης · α/β','Prostate · α/β'), 'prostate AND radiotherapy AND ("alpha/beta" OR "fractionation sensitivity") AND biochemical']
      ]){
        const link=add(section,'a',name+' ↗');
        link.href='https://pubmed.ncbi.nlm.nih.gov/?term='+encodeURIComponent(query);
        link.target='_blank';link.rel='noopener noreferrer';
        add(section,'p',query);
      }
    }
    function draw(){
      const words=norm(q.value).split(' ').filter(Boolean);
      const matches=(r,w)=>/^\d+(\.\d+)?$/.test(w)
        ? r.text.match(/\d+(?:\.\d+)?/g)?.some(n=>Number(n)===Number(w))
        : w==='k'? r.text.split(' ').includes('k') : r.text.includes(w);
      const scopedSources=new Set(records.filter(r=>r.rel.includes(site)).flatMap(r=>r.links));
      for(const row of studies[site]||[])scopedSources.add(refs.get(row[0]));
      const hits=records.filter(r=>(!scoped||(r.kind===4?scopedSources.has(r.links[0]):r.rel.includes(site))) &&
        (!q.value.trim()||words.length>0&&words.every(w=>matches(r,w))));
      tabs.forEach((b,i)=>{
        b.setAttribute('aria-pressed',String(i===active));
        b.textContent=labels[i]+' '+hits.filter(r=>!i||r.kind===i).length;
      });
      scope.textContent=scoped?t('Όλα τα προφίλ','All profiles'):t('Τρέχον προφίλ','Current profile');
      scope.title=scoped?scope.textContent:siteName(site);
      const visible=hits.filter(r=>!active||r.kind===active);
      msg.textContent=(scoped?siteName(site)+' · ':'')+visible.length+t(' αποτελέσματα',' results');
      list.replaceChildren();list.scrollTop=0;
      if(active===4||!visible.length)discovery(list);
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
        if(r.kind===1&&studies[r.rel[0]]){
          const compare=add(row,'button',t('Σύγκριση 3 εκτιμήσεων α/β','Compare 3 α/β estimates'),'ab-entry');
          add(row,'p',studies[r.rel[0]].map(([key,ab])=>refs.get(key).short+' ('+f(ab)+' Gy)').join(' · '));
          compare.onclick=()=>comparison(r.rel[0]);
        }
        if((r.kind===1&&r.rel[0]==='hn_scc')||(r.kind===3&&r.values[0].startsWith('K '))){
          const b=add(row,'button',t('Σύγκριση K και Tₖ','Compare K and Tₖ'),'time-entry');
          b.onclick=timeComparison;
        }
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
          if(r.kind===3&&r.values[0].startsWith('Dprolif '))add(box,'p',t('Το RTGap αναπαριστά την ημερήσια δόση σε EQD2. Ελέγξτε την αρχική κλασματοποίηση πριν από σύγκριση με K σε BED.','RTGap represents daily dose in EQD2. Check original fractionation before comparing with K in BED.'));
          add(box,'small',t('18 Δεκ 2026 · Εκκρεμεί ανεξάρτητος έλεγχος','18 Dec 2026 · Independent review pending'));
        }
        if(!r.links.length)add(row,'small',t('Χωρίς συνδεδεμένη πηγή','No linked source'));
        for(const ref of r.links)cite(row,ref,r.kind===4);
      }
    }
    const footer=add(dlg,'div',t('Τιμές της βιβλιοθήκης RTGap. Οι πηγές προφίλ αφορούν το σύνολο της εγγραφής. Η αναζήτηση δεν αλλάζει το περιστατικό.',
      'RTGap library values. Profile references cover the entry as a whole. Searching leaves your case unchanged.'),'atlas-foot');
    q.oninput=draw;
    draw();
    dlg.showModal();q.focus();
  }
  open.onclick=show;
  if(['#parameters','#compare','#time','#guide'].includes(location.hash)){
    const compare=location.hash==='#compare',time=location.hash==='#time',guided=location.hash==='#guide';
    try{history.replaceState(null,'',location.pathname+location.search);}catch{}
    show();
    if(guided)dlg.querySelector('.guide-toggle').click();
    if(time)dlg.querySelector('.time-toggle').click();
    if(compare)dlg.querySelector(".ab-toggle").click();
  }
  document.addEventListener('keydown',e=>{
    if((e.ctrlKey||e.metaKey)&&e.code==='KeyK'&&!e.altKey&&!document.querySelector('dialog[open],#tour,.modal:not([hidden])')){
      e.preventDefault();show();
    }
  });
  dlg.addEventListener('close',()=>{dlg.replaceChildren();open.focus({preventScroll:true});});
})();
