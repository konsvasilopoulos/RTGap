/* Read-only projection of RT.evaluate results. Values in Gy, never percentages.
   Keep the same tissue order as the engine, including duplicate display names. */
(function (root) {
  'use strict';
  function series(p, option) {
    const values = [option.tumour, ...option.levels, ...option.oars];
    const tissues = [...p.tumours, ...p.oars];
    if (values.length !== tissues.length) return null;
    return values.map((v, i) => ({
      name: v.name, target: i < p.tumours.length, tissue: tissues[i],
      planned: v.planned, value: v.eqd2, delta: v.delta
    }));
  }
  function chartData(p, a, b) {
    const left = series(p, a), right = series(p, b);
    if (!left || !right || !left.length) return null;
    let peak = 0;
    const rows = [];
    for (const [i, x] of left.entries()) {
      const y = right[i];
      if (!y || x.name !== y.name || x.planned !== y.planned ||
          ![x.planned, x.value, y.value, x.delta, y.delta].every(Number.isFinite)) return null;
      const clean = d => Math.abs(d) < 1e-9 ? 0 : d;
      const delta = [clean(x.delta), clean(y.delta)];
      peak = Math.max(peak, ...delta.map(Math.abs));
      rows.push({ ...x, delta, values: [x.value,y.value] });
    }
    const step = Math.pow(10, Math.floor(Math.log10(Math.max(0.01, peak))));
    const limit = [1, 2, 2.5, 5, 10].map(v => v * step).find(v => v >= peak) || peak;
    return { rows, limit };
  }

  function render(m, a, b, pair, { lang, tr, esc, hasTime, title: named = true }) {
    if (!m.p.remaining || !a || !b) return '';
    const data = chartData(m.p, a, b);
    const el = lang === 'el', L = (gr, en) => el ? gr : en;
    if (!data) return '<p role="status">'+L('Δεν υπάρχουν συγκρίσιμες τιμές EQD2.', 'Comparable EQD2 values unavailable.')+'</p>';
    const {rows, limit} = data;
    const id = pair ? 'tissue-pair' : 'tissue-effect';
    const group = [a,b].map((o,i) => pair ? (i ? 'B' : 'A') : tr.t(i ? 'sel_end' : 'no_comp'));
    const number = new Intl.NumberFormat(el ? 'el-GR' : 'en-GB', {minimumFractionDigits:2,maximumFractionDigits:2});
    const fmt = n => number.format(n);
    const tiny = new Intl.NumberFormat(el ? 'el-GR' : 'en-GB', {maximumSignificantDigits:2});
    const signed = n => n === 0 ? fmt(0) : (n < 0 ? '−' : '+') +
      (Math.abs(n) < 0.01 ? tiny.format(Math.abs(n)) : fmt(Math.abs(n)));
    const label = n => tr.tissue ? tr.tissue(n) : n;
    const tissue = (r, i) => {
      const tag = r.target ? L('Στόχος','Target') : L('Όργανο','OAR');
      const name = i === 0 && !m.p.rx.multilevel ? tr.t('col_t') : label(r.name);
      return '<th scope="row"><small>'+tag+'</small>'+esc(name)+'</th>';
    };
    const marker = i => '<i aria-hidden="true" class="ef-dot ef-'+i+'"></i>';
    const head = group.map((label,i)=>'<th scope="col">'+marker(i)+esc(label)+'</th>').join('');
    const tracks = r => r.delta.map((n,i) => {
      const span = Math.min(50, Math.abs(n) / limit * 50);
      return '<div class="ef-track ef-'+i+'"><i style="left:'+(n<0?50-span:50)+'%;width:'+span+'%"></i>'+
        '<b style="left:'+(50+Math.sign(n)*span)+'%"></b></div>';
    }).join('');
    const planned = L('Αρχικό πλάνο','Original plan');
    const line = (r,i) => '<tr>'+tissue(r,i)+
      '<td aria-hidden="true"><div class="ef-plot">'+tracks(r)+'</div></td>'+
      r.delta.map((n,j)=>'<td class="ef-delta ef-'+j+'">'+signed(n)+'</td>').join('')+'</tr>';
    const axisLabel = new Intl.NumberFormat(el?'el-GR':'en-GB',{maximumFractionDigits:3}).format(limit);
    const time = rows.filter(r=>hasTime(r.tissue));
    const timeNote = time.length ? L('Διόρθωση χρόνου · ','Time correction · ')+
      time.map(r=>esc(r===rows[0]&&!m.p.rx.multilevel?tr.t('col_t'):label(r.name))).join(', ')+'. ' : '';
    const title = L('Μεταβολή EQD2 από το αρχικό πλάνο','EQD2 change from the original plan');
    const detail = L('Απόλυτες τιμές EQD2','Absolute EQD2 values');
    const notes = timeNote + L('Οι τιμές αφορούν ολόκληρη την αγωγή.',
      'Values cover the entire course.');
    const caution = !m.p.oars.length ? L('Δεν έχουν οριστεί όργανα σε κίνδυνο.','No OARs specified.') :
      L('Οι τιμές των οργάνων εξαρτώνται από τις παραδοχές δόσης για κάθε ιστό. Η σύγκριση δεν ελέγχει κλινική ασφάλεια.',
        'OAR values depend on the assumed tissue doses. This comparison does not establish clinical safety.');
    return '<section id="'+id+'" class="effects '+(pair?'ef-pair':'card')+'" aria-labelledby="'+id+'-title">'+
      '<header><h2 id="'+id+'-title">'+title+' <span>Gy</span></h2>'+
      '<span class="ef-key">'+(pair ? L('0 = αρχικό πλάνο','0 = original plan') : named ? esc(tr.optTitle(b)) : L('0 = αρχικό πλάνο','0 = original plan'))+'</span></header>'+
      '<table aria-labelledby="'+id+'-title"><thead><tr><th scope="col">'+L('Ιστός','Tissue')+'</th>'+
      '<th aria-hidden="true"><div class="ef-axis"><span>−'+axisLabel+'</span><span>0</span><span>+'+axisLabel+'</span></div></th>'+
      head+'</tr></thead><tbody>'+rows.map(line).join('')+'</tbody></table>'+
      '<div class="ef-notes">'+notes+' '+caution+'</div>'+
      '<details><summary>'+detail+' (Gy)</summary><table aria-label="'+detail+' (Gy)"><thead><tr><th scope="col">'+
      L('Ιστός','Tissue')+'</th><th scope="col">'+planned+'</th>'+head+'</tr></thead><tbody>'+
      rows.map((r,i)=>'<tr>'+tissue(r,i)+'<td>'+fmt(r.planned)+'</td><td>'+fmt(r.values[0])+'</td><td>'+fmt(r.values[1])+'</td></tr>').join('')+
      '</tbody></table></details></section>';
  }
  const api = {chartData, render};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RTEffects = api;
})(typeof window === 'object' ? window : globalThis);
