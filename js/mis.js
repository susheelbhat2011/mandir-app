/* MIS: donor-wise analysis, individual donor statements, expense comparison. */
'use strict';
const MIS = (() => {
  const { $, esc, inr, inrShort, fmtDate, today, fy, fyRange, sum, round2, toast, modal } = U;
  const db = () => Store.db;
  const S = () => Store.db.settings;
  const can = (p) => App.can(p);
  const kpi = (label, value, sub = '', cls = '') => `<div class="kpi ${cls}"><div class="label">${esc(label)}</div><div class="value">${value}</div><div class="sub">${sub}</div></div>`;
  const donorKey = (d) => d.mobile || ('name:' + String(d.name || '').toLowerCase());
  const pct = (a, b) => b ? (a * 100 / b) : 0;
  const pctTxt = (v) => (v > 0 ? '+' : '') + v.toFixed(1) + '%';
  const BANDS = [['Up to ₹1,000', 0, 1000], ['₹1,001 – 5,000', 1000, 5000], ['₹5,001 – 25,000', 5000, 25000], ['₹25,001 – 1 lakh', 25000, 100000], ['Above ₹1 lakh', 100000, Infinity]];
  const monthKeys = (from, to) => { const out = []; let d = U.parseISO(from.slice(0, 8) + '01'); const end = U.parseISO(to); while (d <= end && out.length < 60) { out.push(U.toISO(d).slice(0, 7)); d = new Date(d.getFullYear(), d.getMonth() + 1, 1); } return out; };
  const mLabel = (k, withYear) => U.MONTHS[Number(k.slice(5, 7)) - 1] + (withYear ? " '" + k.slice(2, 4) : '');
  const prevRange = (from, to) => { const days = Math.round((U.parseISO(to) - U.parseISO(from)) / 864e5); const pTo = U.addDays(from, -1); return [U.addDays(pTo, -days), pTo]; };
  const yearBack = (iso) => { const d = U.parseISO(iso); d.setFullYear(d.getFullYear() - 1); return U.toISO(d); };

  // ===================== DONOR MIS =====================
  let sortKey = 'total', sortDir = -1;
  function donors(el, params = {}) {
    const s = S();
    const cities = [...new Set(db().donations.map(d => d.city).concat(db().devotees.map(d => d.city)).filter(Boolean))].sort();
    el.innerHTML = `<div class="card-head"><h2>Donor MIS</h2><span class="muted">Donations by each individual</span><div class="spacer"></div>
        <button class="btn" id="mis-csv">Export CSV</button><button class="btn" id="mis-print">Print report</button></div>
      <div class="card"><div class="toolbar">${V.periodPicker('mis')}
        <select id="mis-purpose"><option value="">All purposes</option>${V.opts(s.donationPurposes)}</select>
        <select id="mis-mode"><option value="">All modes</option>${V.opts(s.modes)}</select>
        <select id="mis-city"><option value="">All cities</option>${V.opts(cities)}</select>
        <select id="mis-type"><option value="">Members &amp; devotees</option><option>Member</option><option>Life Member</option><option>Devotee</option><option>Trustee</option></select>
        <input id="mis-min" type="number" min="0" placeholder="Min. total ₹" style="max-width:120px"></div></div>
      <div class="kpis" id="mis-kpis"></div>
      <div class="grid g2">
        <div class="card"><h3>Month-wise donations</h3><div class="chart" id="mis-ch-month"></div></div>
        <div class="card"><h3>Top 10 donors</h3><div id="mis-ch-top"></div></div></div>
      <div class="grid g3">
        <div class="card"><h3>Donation size (amount)</h3><div id="mis-ch-band"></div></div>
        <div class="card"><h3>By city</h3><div id="mis-ch-city"></div></div>
        <div class="card"><h3>By purpose</h3><div id="mis-ch-purpose"></div></div></div>
      <div class="card"><div class="card-head"><h3>Donor-wise summary</h3><input id="mis-q" placeholder="Search donor / mobile / PAN" style="max-width:260px"><span class="small muted" id="mis-count"></span></div>
        <div class="table-wrap" style="max-height:70vh"><table><thead><tr id="mis-head"></tr></thead><tbody id="mis-body"></tbody></table></div></div>`;
    const COLS = [['name', 'Donor'], ['mobile', 'Mobile'], ['city', 'City'], ['pan', 'PAN'], ['n', 'Receipts', 1], ['total', 'Total', 1], ['avg', 'Average', 1], ['max', 'Largest', 1], ['first', 'First'], ['last', 'Last'], ['share', 'Share %', 1]];
    let rows = [], table = [];
    const render = () => {
      const { from, to } = per(); const f = from || '0000-01-01', t = to || today();
      const pur = $('#mis-purpose').value, mode = $('#mis-mode').value, city = $('#mis-city').value, ty = $('#mis-type').value, min = Number($('#mis-min').value) || 0;
      const devByMob = Object.fromEntries(db().devotees.map(d => [d.mobile, d]));
      const all = V.activeDonations();
      const filt = (d) => (!pur || d.purpose === pur) && (!mode || d.mode === mode) && (!city || (d.city || (devByMob[d.mobile] || {}).city) === city) && (!ty || (devByMob[d.mobile] || {}).type === ty);
      const inP = all.filter(d => d.date >= f && d.date <= t && filt(d));
      const firstEver = {}; for (const d of all) { const k = donorKey(d); if (!firstEver[k] || d.date < firstEver[k]) firstEver[k] = d.date; }
      const m = {};
      for (const d of inP) {
        const k = donorKey(d), dv = devByMob[d.mobile] || {};
        const o = m[k] || (m[k] = { key: k, name: dv.name || d.name, mobile: d.mobile || '', city: dv.city || d.city || '', pan: dv.pan || d.pan || '', n: 0, total: 0, max: 0, first: d.date, last: d.date });
        o.n++; o.total = round2(o.total + d.amount); o.max = Math.max(o.max, d.amount); if (d.date < o.first) o.first = d.date; if (d.date > o.last) o.last = d.date;
      }
      let list = Object.values(m).filter(o => o.total >= min);
      const keys = new Set(list.map(o => o.key)); const used = inP.filter(d => keys.has(donorKey(d)));
      const tot = sum(list, o => o.total);
      list.forEach(o => { o.avg = round2(o.total / o.n); o.share = round2(pct(o.total, tot)); });
      const repeat = list.filter(o => o.n > 1).length, newD = list.filter(o => firstEver[o.key] >= f).length;
      const sorted = list.slice().sort((a, b) => b.total - a.total); const top10 = sum(sorted.slice(0, 10), o => o.total);
      const largest = used.reduce((a, d) => (!a || d.amount > a.amount ? d : a), null);
      // previous period comparison
      const [pf, pt] = from ? prevRange(f, t) : [null, null];
      const prevTot = pf ? sum(all.filter(d => d.date >= pf && d.date <= pt && filt(d)), d => d.amount) : 0;
      const prevDonors = pf ? new Set(all.filter(d => d.date >= pf && d.date <= pt && filt(d)).map(donorKey)) : new Set();
      const lapsed = [...prevDonors].filter(k => !m[k]).length;
      const withPan = list.filter(o => o.pan).length;
      $('#mis-kpis').innerHTML =
        kpi('Total donations', inr(tot), `${used.length} receipts`) +
        kpi('Donors', list.length.toLocaleString('en-IN'), `${newD} first-time donors`) +
        kpi('Average per donor', inr(list.length ? tot / list.length : 0), `Average receipt ${inr(used.length ? tot / used.length : 0)}`) +
        kpi('Repeat donors', `${repeat}`, `${pct(repeat, list.length).toFixed(1)}% gave more than once`, 'good') +
        kpi('Top 10 donors’ share', pct(top10, tot).toFixed(1) + '%', inr(top10)) +
        kpi('Largest single donation', inr(largest ? largest.amount : 0), largest ? esc(largest.name) + ' · ' + esc(fmtDate(largest.date)) : '–') +
        (pf ? kpi('vs previous period', prevTot ? pctTxt(pct(tot - prevTot, prevTot)) : 'No data', `${inr(prevTot)} in ${esc(fmtDate(pf))} – ${esc(fmtDate(pt))}`, tot >= prevTot ? 'good' : 'alert') : '') +
        (pf ? kpi('Lapsed donors', lapsed, 'Gave in previous period, not in this one', lapsed ? 'alert' : '') : '') +
        kpi('Donors with PAN', `${withPan} / ${list.length}`, 'Needed for 80G / Form 10BD');
      // charts
      const months = monthKeys(from || (used.length ? used.reduce((a, d) => d.date < a ? d.date : a, t) : t), t).slice(-24);
      Charts.groupedBars($('#mis-ch-month'), months.map(k => mLabel(k, months.length > 12)), [{ name: 'Donations', color: '#257de0', values: months.map(k => sum(used.filter(d => d.date.startsWith(k)), d => d.amount)) }]);
      Charts.hbars($('#mis-ch-top'), sorted.slice(0, 10).map(o => ({ label: o.name, value: o.total })), { color: '#257de0', limit: 10 });
      Charts.hbars($('#mis-ch-band'), BANDS.map(([l, a, b]) => { const x = used.filter(d => d.amount > a && d.amount <= b); return { label: `${l} (${x.length})`, value: sum(x, d => d.amount) }; }), { color: '#00b894', limit: 6, sort: false });
      const grp = (fn) => Object.entries(used.reduce((a, d) => { const k = fn(d) || 'Not given'; a[k] = (a[k] || 0) + d.amount; return a; }, {})).map(([label, value]) => ({ label, value }));
      Charts.hbars($('#mis-ch-city'), grp(d => d.city || (devByMob[d.mobile] || {}).city), { color: '#6a4ce2' });
      Charts.hbars($('#mis-ch-purpose'), grp(d => d.purpose), { color: '#f47230' });
      rows = list; table = sorted; draw();
    };
    const draw = () => {
      const q = $('#mis-q').value.trim().toLowerCase();
      const list = rows.filter(o => !q || [o.name, o.mobile, o.pan, o.city].some(v => String(v || '').toLowerCase().includes(q)))
        .sort((a, b) => { const x = a[sortKey], y = b[sortKey]; return (typeof x === 'number' ? x - y : String(x).localeCompare(String(y))) * sortDir; });
      table = list;
      $('#mis-count').textContent = `${list.length} donor(s) · click a column to sort · click a name for the donor statement`;
      $('#mis-head').innerHTML = COLS.map(([k, l, num]) => `<th class="${num ? 'num' : ''}" data-sort="${k}" style="cursor:pointer">${esc(l)}${sortKey === k ? (sortDir < 0 ? ' ▼' : ' ▲') : ''}</th>`).join('');
      $('#mis-body').innerHTML = list.slice(0, 2000).map(o => `<tr><td>${o.mobile ? `<a href="#" data-donor="${esc(o.mobile)}">${esc(o.name)}</a>` : esc(o.name)}</td><td>${esc(o.mobile)}</td><td>${esc(o.city)}</td><td class="small">${esc(o.pan)}</td>
        <td class="num">${o.n}</td><td class="num"><b>${inr(o.total)}</b></td><td class="num">${inr(o.avg)}</td><td class="num">${inr(o.max)}</td><td class="nowrap">${esc(fmtDate(o.first))}</td><td class="nowrap">${esc(fmtDate(o.last))}</td><td class="num">${o.share.toFixed(1)}%</td></tr>`).join('')
        || '<tr><td colspan="11" class="muted">No donations match these filters.</td></tr>';
    };
    const per = V.wirePeriod('mis', render);
    ['mis-purpose', 'mis-mode', 'mis-city', 'mis-type'].forEach(id => $('#' + id).onchange = render);
    $('#mis-min').oninput = U.debounce(render, 250); $('#mis-q').oninput = U.debounce(draw, 150);
    $('#mis-head').onclick = (e) => { const k = e.target.closest('th') && e.target.closest('th').dataset.sort; if (!k) return; sortDir = sortKey === k ? -sortDir : (['name', 'mobile', 'city', 'pan', 'first', 'last'].includes(k) ? 1 : -1); sortKey = k; draw(); };
    $('#mis-body').onclick = (e) => { const m = e.target.dataset.donor; if (m) { e.preventDefault(); statement(m); } };
    $('#mis-csv').onclick = () => U.download(`donor_mis_${today()}.csv`, U.toCSV([COLS.map(c => c[1]), ...table.map(o => [o.name, o.mobile, o.city, o.pan, o.n, o.total, o.avg, o.max, fmtDate(o.first), fmtDate(o.last), o.share])]));
    $('#mis-print').onclick = () => {
      const a = $('#print-area'); a.className = 'report';
      a.innerHTML = `<h2>${esc(S().trustName)} – Donor MIS</h2><p>${esc($('#mis-preset').selectedOptions[0].text)} ${per().from ? esc(fmtDate(per().from)) + ' to ' + esc(fmtDate(per().to)) : ''}</p>
        <div class="kpis">${$('#mis-kpis').innerHTML}</div>` + V.reportTable({ title: 'Donor-wise summary', head: COLS.map(c => c[1]), rows: table.map(o => [o.name, o.mobile, o.city, o.pan, o.n, o.total, o.avg, o.max, fmtDate(o.first), fmtDate(o.last), o.share.toFixed(1) + '%']) });
      window.print();
    };
    render();
    if (params.donor) setTimeout(() => statement(params.donor), 50);
  }

  // ===================== INDIVIDUAL DONOR STATEMENT =====================
  function statement(mobile) {
    const dv = db().devotees.find(d => d.mobile === mobile) || {};
    const all = V.activeDonations().filter(d => d.mobile === mobile).sort((a, b) => a.date.localeCompare(b.date));
    const fys = [...new Set(all.map(d => d.fy || fy(d.date)))].sort().reverse();
    const curFy = fy(today());
    const m = modal(`<div class="card-head"><h3>Donor statement – ${esc(dv.name || (all[0] || {}).name || mobile)}</h3><div class="spacer"></div>
        <select id="st-fy" style="width:auto"><option value="">All years</option>${fys.map(f => `<option value="${f}" ${f === curFy ? 'selected' : ''}>FY ${f}</option>`).join('')}</select>
        <button class="btn primary" id="st-print">🖨 Print statement</button></div>
      <p class="small">${esc(mobile)} · ${esc(dv.email || '')} · PAN ${esc(dv.pan || 'not given')}<br>${esc(dv.address || '')}</p>
      <div class="kpis" id="st-kpis"></div><div class="chart" id="st-chart"></div><div id="st-purpose" style="margin:10px 0"></div><div id="st-table"></div>`, { wide: true });
    const draw = () => {
      const f = $('#st-fy').value; const list = f ? all.filter(d => (d.fy || fy(d.date)) === f) : all;
      const tot = sum(list, d => d.amount), life = sum(all, d => d.amount);
      $('#st-kpis').innerHTML = kpi(f ? 'Total FY ' + f : 'Total (all years)', inr(tot), `${list.length} receipt(s)`) + kpi('Lifetime giving', inr(life), `since ${esc(fmtDate((all[0] || {}).date))}`)
        + kpi('Average donation', inr(list.length ? tot / list.length : 0)) + kpi('Last donation', esc(fmtDate((all[all.length - 1] || {}).date) || '–'), all.length ? inr(all[all.length - 1].amount) : '');
      const months = f ? monthKeys(...fyRange(f)) : monthKeys(all.length ? all[0].date : today(), today()).slice(-24);
      Charts.groupedBars($('#st-chart'), months.map(k => mLabel(k, !f)), [{ name: 'Donations', color: '#257de0', values: months.map(k => sum(list.filter(d => d.date.startsWith(k)), d => d.amount)) }], { height: 200 });
      Charts.hbars($('#st-purpose'), Object.entries(list.reduce((a, d) => { a[d.purpose] = (a[d.purpose] || 0) + d.amount; return a; }, {})).map(([label, value]) => ({ label, value })), { color: '#f47230' });
      $('#st-table').innerHTML = V.reportTable({ title: 'Receipts', head: ['Receipt No.', 'Date', 'Purpose', 'Mode', 'Ref', 'Amount'], rows: [...list.map(d => [d.receiptNo, fmtDate(d.date), d.purpose, d.mode, d.chequeNo || d.upiRef || '', d.amount]), ['Total', '', '', '', '', tot]] });
      return { list, tot, f };
    };
    $('#st-fy').onchange = draw; let cur = draw();
    $('#st-print').onclick = () => {
      cur = draw(); const s = S(); const a = $('#print-area'); a.className = 'report';
      a.innerHTML = `<div style="text-align:center"><img src="${esc(s.logo || 'assets/logo.png')}" style="width:60px"><h2 style="color:#c00;margin:4px 0">${esc(s.trustName)} ${esc(s.regdSuffix || '')}</h2>
        <div>${esc(s.address)}</div><div>Regd. No.: ${esc(s.regdNo)}${s.panStatus === 'allotted' && s.pan ? ' · PAN: ' + esc(s.pan) : ''}${s.g80Status === 'approved' && s.g80Urn ? ' · 80G URN: ' + esc(s.g80Urn) : ''}</div>
        <h3 style="margin-top:14px;text-decoration:underline">STATEMENT OF DONATIONS ${cur.f ? '– FINANCIAL YEAR ' + esc(cur.f) : ''}</h3></div>
        <p><b>${esc(dv.name || (cur.list[0] || {}).name || '')}</b><br>${esc(dv.address || '')}<br>Mobile: ${esc(mobile)}${dv.pan ? ' · PAN: ' + esc(dv.pan) : ''}</p>
        <p>We gratefully acknowledge the following donations received from you:</p>` +
        V.reportTable({ title: '', head: ['Receipt No.', 'Date', 'Purpose', 'Mode', 'Ref', 'Amount'], rows: [...cur.list.map(d => [d.receiptNo, fmtDate(d.date), d.purpose, d.mode, d.chequeNo || d.upiRef || '', d.amount]), ['Total', '', '', '', '', cur.tot]] }) +
        `<p>Total: <b>${inr(cur.tot, 2)}</b> (${esc(U.amountInWords(cur.tot))})</p>${(() => { const el = cur.list.filter(d => Receipt.tax(d).eligible); return el.length ? `<p>Of this, <b>${inr(sum(el, d => d.amount), 2)}</b> is eligible for deduction u/s 80G of the Income Tax Act, 1961 vide URN ${esc(s.g80Urn)}.</p>` : ''; })()}<p class="small">Cash donations above ₹2,000 are not eligible for deduction u/s 80G.</p>
        <div style="text-align:right;margin-top:40px"><b style="color:#c00">For ${esc(s.trustName)}</b><br><br><br>Authorised Signatory</div><p class="small">Statement generated on ${esc(fmtDate(today()))}</p>`;
      window.print();
    };
    return m;
  }

  // ===================== EXPENSE COMPARISON =====================
  function expenses(el) {
    const s = S(); const td = today();
    el.innerHTML = `<div class="card-head"><h2>Expense Analysis &amp; Comparison</h2><div class="spacer"></div>
        ${can('accounts') ? '<button class="btn" id="ex-budget">Set annual budgets</button>' : ''}<button class="btn" id="ex-csv">Export CSV</button><button class="btn" id="ex-print">Print</button></div>
      <div class="card"><div class="toolbar"><b>Period</b>${V.periodPicker('ex')}
        <b>Compare with</b><select id="ex-cmp"><option value="prev">Previous period (same length)</option><option value="lastyear" selected>Same period last year</option><option value="custom">Custom…</option>${Audited.years().map(y => `<option value="aud:${y}">Audited accounts FY ${y}</option>`).join('')}</select>
        <input type="date" id="ex-cfrom"><input type="date" id="ex-cto"></div></div>
      <div class="kpis" id="ex-kpis"></div>
      <div class="grid g2"><div class="card"><h3>Category-wise: this period vs comparison</h3><div class="chart" id="ex-ch-cat"></div></div>
        <div class="card"><h3>Month-wise expenses: this FY vs last FY</h3><div class="chart" id="ex-ch-month"></div></div></div>
      <div class="card"><h3>Category comparison</h3><div id="ex-table"></div></div>
      <div class="card"><h3>Month × category (FY of the selected period)</h3><div class="table-wrap" id="ex-matrix"></div></div>`;
    let out = { head: [], rows: [] };
    const cmpUI = () => { const c = $('#ex-cmp').value === 'custom'; $('#ex-cfrom').disabled = $('#ex-cto').disabled = !c; };
    const render = () => {
      cmpUI();
      let { from, to } = per(); to = to || td; from = from || (db().transactions.reduce((a, t) => t.date < a ? t.date : a, to));
      const c = $('#ex-cmp').value; let cf, ct;
      const aud = c.startsWith('aud:') ? Store.db.settings.audited[c.slice(4)] : null;
      if (aud) { cf = aud.from; ct = aud.to; } else if (c === 'prev') [cf, ct] = prevRange(from, to); else if (c === 'lastyear') { cf = yearBack(from); ct = yearBack(to); } else { cf = $('#ex-cfrom').value; ct = $('#ex-cto').value; }
      if (c !== 'custom') { $('#ex-cfrom').value = cf; $('#ex-cto').value = ct; }
      const A = V.ledger(from, to), B = aud ? Audited.asLedger(c.slice(4)) : cf && ct ? V.ledger(cf, ct) : [];
      const exA = A.filter(e => e.type === 'expense'), exB = B.filter(e => e.type === 'expense');
      const incA = sum(A.filter(e => e.type === 'income'), e => e.amount), incB = sum(B.filter(e => e.type === 'income'), e => e.amount);
      const tA = sum(exA, e => e.amount), tB = sum(exB, e => e.amount);
      const byCat = (l) => l.reduce((a, e) => { a[e.category] = round2((a[e.category] || 0) + e.amount); return a; }, {});
      const cA = byCat(exA), cB = byCat(exB);
      const cats = [...new Set([...Object.keys(cA), ...Object.keys(cB)])].sort((x, y) => (cA[y] || 0) - (cA[x] || 0));
      const diffs = cats.map(k => ({ k, a: cA[k] || 0, b: cB[k] || 0, d: round2((cA[k] || 0) - (cB[k] || 0)) }));
      const up = diffs.slice().sort((x, y) => y.d - x.d)[0], down = diffs.slice().sort((x, y) => x.d - y.d)[0];
      const budgets = s.expenseBudgets || {};
      const days = Math.round((U.parseISO(to) - U.parseISO(from)) / 864e5) + 1;
      const budTot = sum(Object.values(budgets)) * days / 365;
      const lbl = `${fmtDate(from)} – ${fmtDate(to)}`, clbl = aud ? `Audited FY ${aud.fy}` : cf ? `${fmtDate(cf)} – ${fmtDate(ct)}` : '–';
      $('#ex-kpis').innerHTML = kpi('Expenses – this period', inr(tA), esc(lbl), 'alert') + kpi('Expenses – comparison', inr(tB), esc(clbl))
        + kpi('Change in expenses', (tA - tB >= 0 ? '+' : '') + inr(tA - tB), tB ? pctTxt(pct(tA - tB, tB)) : 'no comparison data', tA > tB ? 'alert' : 'good')
        + kpi('Income – this period', inr(incA), incB ? `vs ${inr(incB)} (${pctTxt(pct(incA - incB, incB))})` : 'no income in comparison period', 'good')
        + kpi('Surplus / (Deficit)', inr(incA - tA), `comparison ${inr(incB - tB)}`, incA - tA >= 0 ? 'good' : 'alert')
        + kpi('Expense / income ratio', incA ? pct(tA, incA).toFixed(1) + '%' : '–', `comparison ${incB ? pct(tB, incB).toFixed(1) + '%' : '–'}`)
        + kpi('Biggest increase', up && up.d > 0 ? esc(up.k) : '–', up && up.d > 0 ? '+' + inr(up.d) : 'No category increased', up && up.d > 0 ? 'alert' : '')
        + kpi('Biggest saving', down && down.d < 0 ? esc(down.k) : '–', down && down.d < 0 ? inr(down.d) : 'No category decreased', down && down.d < 0 ? 'good' : '')
        + (budTot ? kpi('Budget for this period', inr(budTot), `${pct(tA, budTot).toFixed(0)}% used`, tA > budTot ? 'alert' : 'good') : '');
      const top = cats.slice(0, 10);
      Charts.groupedBars($('#ex-ch-cat'), top, [{ name: 'This period', color: '#f47230', values: top.map(k => cA[k] || 0) }, { name: 'Comparison', color: '#257de0', values: top.map(k => cB[k] || 0) }], { tick: (l) => l.length > 10 ? l.slice(0, 9) + '…' : l });
      const curFy = fy(to), y0 = Number(curFy.slice(0, 4)), lastFy = (y0 - 1) + '-' + String(y0 % 100).padStart(2, '0');
      const L1 = V.ledger(...fyRange(curFy)).filter(e => e.type === 'expense'), L0 = V.ledger(...fyRange(lastFy)).filter(e => e.type === 'expense');
      const mk = (y, i) => { const mm = (3 + i) % 12; return (y + (3 + i >= 12 ? 1 : 0)) + '-' + String(mm + 1).padStart(2, '0'); };
      Charts.groupedBars($('#ex-ch-month'), Array.from({ length: 12 }, (_, i) => U.MONTHS[(3 + i) % 12]), [
        { name: 'FY ' + curFy, color: '#f47230', values: Array.from({ length: 12 }, (_, i) => sum(L1.filter(e => e.date.startsWith(mk(y0, i))), e => e.amount)) },
        { name: 'FY ' + lastFy, color: '#257de0', values: Array.from({ length: 12 }, (_, i) => sum(L0.filter(e => e.date.startsWith(mk(y0 - 1, i))), e => e.amount)) }]);
      // comparison table
      const hasBud = Object.keys(budgets).length > 0;
      out = { title: `Expense comparison – ${lbl} vs ${clbl}`, head: ['Category', 'This period', 'Comparison', 'Change ₹', 'Change %', 'Share of total', ...(hasBud ? ['Annual budget', 'Budget for period', '% used'] : [])],
        rows: [...diffs.map(r => { const bp = (budgets[r.k] || 0) * days / 365; return [r.k, r.a, r.b, r.d, r.b ? pctTxt(pct(r.d, r.b)) : (r.a ? 'new' : '–'), pct(r.a, tA).toFixed(1) + '%', ...(hasBud ? [budgets[r.k] || '', bp ? round2(bp) : '', bp ? pct(r.a, bp).toFixed(0) + '%' : ''] : [])]; }),
          ['Total', tA, tB, round2(tA - tB), tB ? pctTxt(pct(tA - tB, tB)) : '–', '100%', ...(hasBud ? [sum(Object.values(budgets)), round2(budTot), budTot ? pct(tA, budTot).toFixed(0) + '%' : ''] : [])]] };
      $('#ex-table').innerHTML = V.reportTable(out).replace(/<td class="num" >(₹-[\d,.]+)<\/td>/g, '<td class="num" style="color:var(--ok)">$1</td>');
      // matrix
      const fyL = V.ledger(...fyRange(fy(to))).filter(e => e.type === 'expense');
      const mcats = [...new Set(fyL.map(e => e.category))].sort();
      const cell = (k, i) => sum(fyL.filter(e => e.category === k && e.date.startsWith(mk(Number(fy(to).slice(0, 4)), i))), e => e.amount);
      const grid = mcats.map(k => Array.from({ length: 12 }, (_, i) => cell(k, i))); const mx = Math.max(1, ...grid.flat());
      const shade = (v) => v ? `background:rgba(37,125,224,${(0.08 + 0.5 * v / mx).toFixed(2)})` : '';
      $('#ex-matrix').innerHTML = mcats.length ? `<table><thead><tr><th>Category</th>${Array.from({ length: 12 }, (_, i) => `<th class="num">${U.MONTHS[(3 + i) % 12]}</th>`).join('')}<th class="num">Total</th></tr></thead><tbody>
        ${mcats.map((k, r) => `<tr><td>${esc(k)}</td>${grid[r].map(v => `<td class="num" style="${shade(v)}" title="${esc(k)}: ${esc(inr(v))}">${v ? esc(inrShort(v)) : ''}</td>`).join('')}<td class="num"><b>${esc(inr(sum(grid[r])))}</b></td></tr>`).join('')}
        <tr><td><b>Total</b></td>${Array.from({ length: 12 }, (_, i) => `<td class="num"><b>${esc(inrShort(sum(grid, g => g[i])))}</b></td>`).join('')}<td class="num"><b>${esc(inr(sum(grid.flat())))}</b></td></tr></tbody></table>` : '<p class="muted">No expenses recorded in this financial year.</p>';
    };
    const per = V.wirePeriod('ex', render);
    $('#ex-cmp').onchange = render; $('#ex-cfrom').onchange = $('#ex-cto').onchange = render;
    $('#ex-csv').onclick = () => U.download(`expense_comparison_${today()}.csv`, U.toCSV([[out.title], out.head, ...out.rows]));
    $('#ex-print').onclick = () => { const a = $('#print-area'); a.className = 'report'; a.innerHTML = `<h2>${esc(S().trustName)}</h2><div class="kpis">${$('#ex-kpis').innerHTML}</div>` + V.reportTable(out) + '<h3>Month × category</h3>' + $('#ex-matrix').innerHTML; window.print(); };
    $('#ex-budget') && ($('#ex-budget').onclick = () => {
      const b = s.expenseBudgets || {};
      const m = modal(`<h3>Annual expense budgets</h3><p class="small muted">Yearly amount per category (leave blank for no budget). Budgets for shorter periods are calculated pro-rata.</p>
        <form id="bud-form"><div class="grid g2">${s.expenseCategories.map(c => `<label>${esc(c)}<input type="number" min="0" step="1" name="${esc(c)}" value="${esc(b[c] || '')}"></label>`).join('')}</div>
        <div class="row" style="justify-content:flex-end"><button class="btn primary">Save budgets</button></div></form>`);
      $('#bud-form').onsubmit = async (e) => {
        e.preventDefault(); const nb = {}; new FormData(e.target).forEach((v, k) => { if (Number(v) > 0) nb[k] = round2(v); });
        s.expenseBudgets = nb; await Store.commit('BUDGET_SAVE', Object.keys(nb).length + ' categories'); m.close(); toast('Budgets saved', 'ok'); render();
      };
    });
    render();
  }

  return { donors, statement, expenses };
})();
