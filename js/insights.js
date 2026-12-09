/* Insights & comparisons: compares two periods (donations, donors, expenses, bookings) and writes the key findings in plain words. */
'use strict';
const Insights = (() => {
  const { $, $$, esc, inr, fmtDate, today, fy, fyRange, sum, round2 } = U;
  const db = () => Store.db;

  // ---------- periods ----------
  const iso = (d) => U.toISO(d);
  const yearBack = (s) => { const d = U.parseISO(s); d.setFullYear(d.getFullYear() - 1); return iso(d); };
  const fyStart = (s) => fyRange(fy(s))[0];
  const COMPARE = [
    ['mom', 'This month vs last month (same days)'],
    ['yoy-m', 'This month vs the same month last year'],
    ['fytd', 'This financial year so far vs last year, same dates'],
    ['fy', 'Last financial year vs the year before'],
    ['q', 'Last 3 months vs the 3 months before'],
    ['custom', 'Custom period vs the period just before it'],
  ];
  /** returns { a:[from,to], b:[from,to], aName, bName } */
  function periods(kind, cf, ct) {
    const td = today(), d = U.parseISO(td);
    if (kind === 'mom') {
      const aF = td.slice(0, 8) + '01';
      const pm = new Date(d.getFullYear(), d.getMonth() - 1, 1), pmEnd = new Date(d.getFullYear(), d.getMonth(), 0);
      const bT = new Date(pm.getFullYear(), pm.getMonth(), Math.min(d.getDate(), pmEnd.getDate()));
      return { a: [aF, td], b: [iso(pm), iso(bT)], aName: 'This month', bName: 'Last month' };
    }
    if (kind === 'yoy-m') { const aF = td.slice(0, 8) + '01'; return { a: [aF, td], b: [yearBack(aF), yearBack(td)], aName: 'This month', bName: 'Same month last year' }; }
    if (kind === 'fytd') { const aF = fyStart(td); return { a: [aF, td], b: [yearBack(aF), yearBack(td)], aName: 'This year so far', bName: 'Last year, same dates' }; }
    if (kind === 'fy') {
      const y = Number(fy(td).slice(0, 4)) - 1, n = (x) => x + '-' + String((x + 1) % 100).padStart(2, '0');
      return { a: fyRange(n(y)), b: fyRange(n(y - 1)), aName: 'FY ' + n(y), bName: 'FY ' + n(y - 1) };
    }
    if (kind === 'q') {
      const aF = iso(new Date(d.getFullYear(), d.getMonth() - 2, 1));
      const bF = iso(new Date(d.getFullYear(), d.getMonth() - 5, 1)), bT = U.addDays(aF, -1);
      return { a: [aF, td], b: [bF, bT], aName: 'Last 3 months', bName: 'The 3 months before' };
    }
    const f = cf || td.slice(0, 8) + '01', t = ct || td;
    const days = Math.round((U.parseISO(t) - U.parseISO(f)) / 864e5), bT = U.addDays(f, -1);
    return { a: [f, t], b: [U.addDays(bT, -days), bT], aName: 'Chosen period', bName: 'Period before' };
  }

  // ---------- figures for one period ----------
  const donorKey = (d) => d.mobile || ('name:' + String(d.name || '').toLowerCase());
  function figures([from, to]) {
    const ins = (x) => x.date >= from && x.date <= to;
    const dons = V.activeDonations().filter(ins);
    const L = V.ledger(from, to);
    const exp = L.filter(e => e.type === 'expense'), inc = L.filter(e => e.type === 'income');
    const books = db().bookings.filter(b => b.status !== 'cancelled' && ins(b));
    const firstGift = {};
    for (const d of V.activeDonations()) { const k = donorKey(d); if (!firstGift[k] || d.date < firstGift[k]) firstGift[k] = d.date; }
    const donors = {};
    for (const d of dons) { const k = donorKey(d); (donors[k] || (donors[k] = { name: d.name, mobile: d.mobile, total: 0, n: 0 })); donors[k].total += d.amount; donors[k].n++; }
    const by = (arr, key) => arr.reduce((a, x) => { const g = key(x) || '—'; a[g] = (a[g] || 0) + x.amount; return a; }, {});
    const total = sum(dons, d => d.amount);
    const dow = [0, 0, 0, 0, 0, 0, 0]; dons.forEach(d => { dow[U.parseISO(d.date).getDay()] += d.amount; });
    const top10 = Object.values(donors).sort((a, b) => b.total - a.total).slice(0, 10);
    return {
      from, to, dons, total: round2(total), receipts: dons.length, donors, donorCount: Object.keys(donors).length,
      avg: dons.length ? total / dons.length : 0,
      newDonors: Object.keys(donors).filter(k => firstGift[k] >= from).length,
      income: round2(sum(inc, e => e.amount)), expense: round2(sum(exp, e => e.amount)),
      purpose: by(dons, d => d.purpose), mode: by(dons, d => d.mode), heads: by(exp, e => e.category), city: by(dons, d => d.city),
      bookings: books.length, bookingValue: round2(sum(books, b => V.bookingFinance(b).total)),
      dow, top10Share: total ? sum(top10, x => x.total) * 100 / total : 0,
    };
  }

  // ---------- helpers ----------
  const chg = (a, b) => (b ? (a - b) * 100 / b : (a ? null : 0));
  const chgTxt = (a, b) => { const c = chg(a, b); return c === null ? 'new' : (c > 0 ? '+' : '') + c.toFixed(1) + '%'; };
  /** good = 'up' when a rise is good (income), 'down' when a fall is good (expenses) */
  const chgCls = (a, b, good = 'up') => { const c = chg(a, b); if (c === null) return good === 'up' ? 'up' : 'down'; if (Math.abs(c) < 0.5) return 'flat'; return (c > 0) === (good === 'up') ? 'up' : 'down'; };
  const arrow = (a, b) => { const c = chg(a, b); return c === null || c > 0.5 ? '▲' : c < -0.5 ? '▼' : '■'; };
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const num = (n) => Math.round(n).toLocaleString('en-IN');

  function card(label, a, b, fmt, good = 'up', note = '') {
    return `<div class="in-kpi"><div class="in-l">${esc(label)}</div><div class="in-v">${fmt(a)}</div>
      <div class="in-c ${chgCls(a, b, good)}"><b>${arrow(a, b)} ${chgTxt(a, b)}</b> <span>vs ${fmt(b)}</span></div>${note ? `<div class="in-n">${note}</div>` : ''}</div>`;
  }

  /** plain-language findings, most important first */
  function findings(A, B, P) {
    const out = []; const push = (tone, html) => out.push({ tone, html });
    if (!A.receipts && !B.receipts && !A.expense && !B.expense) return [{ tone: 'info', html: 'There is not enough data in these two periods yet to compare.' }];
    // donations
    const dc = chg(A.total, B.total);
    if (dc === null) push('good', `Donations of <b>${inr(A.total)}</b> came in during ${esc(P.aName.toLowerCase())}; there were none in ${esc(P.bName.toLowerCase())}.`);
    else if (Math.abs(dc) >= 0.5) push(dc > 0 ? 'good' : 'bad', `Donations are <b>${dc > 0 ? 'up' : 'down'} ${Math.abs(dc).toFixed(1)}%</b> – ${inr(A.total)} against ${inr(B.total)}${A.receipts !== B.receipts ? `, from ${num(A.receipts)} receipts against ${num(B.receipts)}` : ''}.`);
    else push('info', `Donations are steady at about ${inr(A.total)}.`);
    // average gift vs count
    if (A.receipts && B.receipts) {
      const ac = chg(A.avg, B.avg), nc = chg(A.receipts, B.receipts);
      if (Math.abs(ac) >= 10) push(ac > 0 ? 'good' : 'warn', `The average donation ${ac > 0 ? 'rose' : 'fell'} to <b>${inr(Math.round(A.avg))}</b> (was ${inr(Math.round(B.avg))})${Math.sign(ac) !== Math.sign(nc) && Math.abs(nc) >= 5 ? `, while the number of receipts ${nc > 0 ? 'went up' : 'went down'} ${Math.abs(nc).toFixed(0)}%` : ''}.`);
    }
    // purposes
    const keys = new Set([...Object.keys(A.purpose), ...Object.keys(B.purpose)]);
    const moves = [...keys].map(k => ({ k, d: (A.purpose[k] || 0) - (B.purpose[k] || 0) })).sort((x, y) => y.d - x.d);
    if (moves.length && moves[0].d > 0) push('good', `Biggest rise: <b>${esc(moves[0].k)}</b>, up ${inr(round2(moves[0].d))}${B.purpose[moves[0].k] ? ` (${chgTxt(A.purpose[moves[0].k] || 0, B.purpose[moves[0].k])})` : ' – new this period'}.`);
    const fall = moves[moves.length - 1];
    if (fall && fall.d < 0) push('warn', `Biggest fall: <b>${esc(fall.k)}</b>, down ${inr(round2(-fall.d))} (${chgTxt(A.purpose[fall.k] || 0, B.purpose[fall.k])}). Worth a reminder post or appeal.`);
    // donors: new, returning, lapsed
    const aK = new Set(Object.keys(A.donors)), bK = Object.keys(B.donors);
    if (bK.length) {
      const back = bK.filter(k => aK.has(k)).length, lapsed = bK.filter(k => !aK.has(k)).map(k => B.donors[k]).sort((x, y) => y.total - x.total);
      push(back * 100 / bK.length >= 40 ? 'good' : 'warn', `<b>${Math.round(back * 100 / bK.length)}%</b> of the ${num(bK.length)} donors from ${esc(P.bName.toLowerCase())} gave again in ${esc(P.aName.toLowerCase())}.`);
      if (lapsed.length) push('warn', `<b>${num(lapsed.length)} donor${lapsed.length === 1 ? '' : 's'}</b> who gave before have not given this time${lapsed.length ? ` – largest: ${lapsed.slice(0, 3).map(x => `${esc(x.name)} (${inr(round2(x.total))})`).join(', ')}` : ''}. A personal call or WhatsApp thank-you often brings them back.`);
    }
    if (A.newDonors) push('good', `<b>${num(A.newDonors)} new donor${A.newDonors === 1 ? '' : 's'}</b> gave for the first time${B.newDonors ? ` (${num(B.newDonors)} in ${esc(P.bName.toLowerCase())})` : ''}.`);
    // concentration
    if (A.donorCount >= 12 && A.top10Share >= 50) push('info', `The top 10 donors gave <b>${A.top10Share.toFixed(0)}%</b> of all donations – the trust depends heavily on a few families.`);
    // payment mode
    const share = (F, m) => F.total ? (F.mode[m] || 0) * 100 / F.total : 0;
    const digital = (F) => ['UPI', 'Paytm', 'Bank Transfer', 'Card'].reduce((s, m) => s + share(F, m), 0);
    if (A.total && B.total && Math.abs(digital(A) - digital(B)) >= 5) push('info', `Digital payments (UPI, Paytm, bank, card) are now <b>${digital(A).toFixed(0)}%</b> of donations, ${digital(A) > digital(B) ? 'up' : 'down'} from ${digital(B).toFixed(0)}%.`);
    // best day
    if (A.receipts >= 10) { const i = A.dow.indexOf(Math.max(...A.dow)); push('info', `<b>${DAYS[i]}</b> brings in the most (${inr(round2(A.dow[i]))}, ${(A.dow[i] * 100 / A.total).toFixed(0)}% of donations) – a good day for posts and appeals.`); }
    // expenses
    if (A.expense || B.expense) {
      const ec = chg(A.expense, B.expense);
      if (ec === null) push('info', `Expenses of ${inr(A.expense)} were booked; none in ${esc(P.bName.toLowerCase())}.`);
      else if (Math.abs(ec) >= 5) push(ec > 0 ? 'warn' : 'good', `Expenses are <b>${ec > 0 ? 'up' : 'down'} ${Math.abs(ec).toFixed(1)}%</b> – ${inr(A.expense)} against ${inr(B.expense)}.`);
      const hk = new Set([...Object.keys(A.heads), ...Object.keys(B.heads)]);
      const hm = [...hk].map(k => ({ k, d: (A.heads[k] || 0) - (B.heads[k] || 0) })).sort((x, y) => y.d - x.d);
      if (hm.length && hm[0].d > 0) push('warn', `The expense head that rose most is <b>${esc(hm[0].k)}</b>: ${inr(round2(A.heads[hm[0].k] || 0))} against ${inr(round2(B.heads[hm[0].k] || 0))}.`);
      if (A.income) { const r = A.expense * 100 / A.income, rb = B.income ? B.expense * 100 / B.income : null; push(r > 100 ? 'bad' : r > 80 ? 'warn' : 'good', `Expenses used <b>${r.toFixed(0)}%</b> of income${rb !== null ? ` (was ${rb.toFixed(0)}%)` : ''}${r > 100 ? ' – spending is more than income in this period' : ''}.`); }
    }
    // bookings
    if (A.bookings || B.bookings) { const bc = chg(A.bookings, B.bookings); push(bc === null || bc >= 0 ? 'good' : 'warn', `<b>${num(A.bookings)}</b> puja / venue bookings (${chgTxt(A.bookings, B.bookings)}), worth ${inr(A.bookingValue)}.`); }
    return out;
  }

  function compareTable(title, A, B, P, good = 'up', limit = 12) {
    const keys = [...new Set([...Object.keys(A), ...Object.keys(B)])].sort((x, y) => (A[y] || 0) - (A[x] || 0) || (B[y] || 0) - (B[x] || 0)).slice(0, limit);
    const max = Math.max(1, ...keys.map(k => Math.max(A[k] || 0, B[k] || 0)));
    const rows = keys.map(k => { const a = A[k] || 0, b = B[k] || 0; return `<tr><td>${esc(k)}<div class="in-bars"><i class="a" style="width:${a * 100 / max}%"></i><i class="b" style="width:${b * 100 / max}%"></i></div></td>
      <td class="num">${inr(round2(a))}</td><td class="num">${inr(round2(b))}</td><td class="num in-c ${chgCls(a, b, good)}">${arrow(a, b)} ${chgTxt(a, b)}</td></tr>`; }).join('');
    return { html: `<section class="card"><h3>${esc(title)}</h3><div class="table-wrap"><table class="in-table"><thead><tr><th>${esc(title.split(' by ')[1] || 'Item')}</th><th class="num">${esc(P.aName)}</th><th class="num">${esc(P.bName)}</th><th class="num">Change</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="4" class="muted">Nothing in these periods.</td></tr>'}</tbody></table></div></section>`,
      csv: [[title], ['Item', P.aName, P.bName, 'Change'], ...keys.map(k => [k, round2(A[k] || 0), round2(B[k] || 0), chgTxt(A[k] || 0, B[k] || 0)]), []] };
  }

  // ---------- screen ----------
  let last = 'fytd';
  function view(el) {
    if (!V.canReport('insights')) return V.denied(el);
    el.innerHTML = `<div class="card-head"><h2>💡 Insights &amp; comparisons</h2><div class="spacer"></div><button class="btn" id="in-csv">Export CSV</button><button class="btn" id="in-print">Print</button></div>
      <div class="card"><div class="toolbar"><label style="margin:0;flex:1;min-width:260px">Compare<select id="in-kind">${COMPARE.map(([k, l]) => `<option value="${k}"${k === last ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
        <span id="in-custom" class="hidden" style="display:flex;gap:6px;align-items:end"><input type="date" id="in-from"><input type="date" id="in-to"></span></div>
        <div class="small muted" id="in-range"></div></div>
      <div id="in-out"></div>`;
    let csv = [];
    const render = () => {
      const k = $('#in-kind').value; last = k;
      $('#in-custom').classList.toggle('hidden', k !== 'custom');
      const P = periods(k, $('#in-from').value, $('#in-to').value);
      if (k === 'custom' && !$('#in-from').value) { $('#in-from').value = P.a[0]; $('#in-to').value = P.a[1]; }
      const A = figures(P.a), B = figures(P.b);
      $('#in-range').innerHTML = `<b>${esc(P.aName)}</b>: ${esc(fmtDate(P.a[0]))} – ${esc(fmtDate(P.a[1]))} &nbsp;·&nbsp; compared with <b>${esc(P.bName)}</b>: ${esc(fmtDate(P.b[0]))} – ${esc(fmtDate(P.b[1]))}`;
      const F = findings(A, B, P);
      const tP = compareTable('Donations by purpose', A.purpose, B.purpose, P), tM = compareTable('Donations by payment mode', A.mode, B.mode, P),
        tH = compareTable('Expenses by head', A.heads, B.heads, P, 'down'), tC = compareTable('Donations by city', A.city, B.city, P, 'up', 8);
      const surplus = (X) => X.income - X.expense;
      $('#in-out').innerHTML = `
        <div class="in-kpis">
          ${card('Donations', A.total, B.total, v => inr(round2(v)))}
          ${card('Receipts', A.receipts, B.receipts, num)}
          ${card('Donors', A.donorCount, B.donorCount, num, 'up', `${num(A.newDonors)} new`)}
          ${card('Average donation', A.avg, B.avg, v => inr(Math.round(v)))}
          ${card('Expenses', A.expense, B.expense, v => inr(round2(v)), 'down')}
          ${card(surplus(A) >= 0 ? 'Surplus' : 'Deficit', surplus(A), surplus(B), v => inr(round2(v)))}
          ${card('Bookings', A.bookings, B.bookings, num, 'up', inr(A.bookingValue) + ' booked')}
        </div>
        <section class="card in-find"><h3>🔎 Key insights</h3><ul>${F.map(f => `<li class="${f.tone}">${f.html}</li>`).join('')}</ul>
          <p class="small muted">Worked out by the app from the receipts, vouchers and bookings entered. Donations count once issued (cheques before clearing included; cancelled and bounced excluded).</p></section>
        <section class="card"><div class="card-head"><h3>Donations month by month</h3><div class="spacer"></div><span class="small muted">this financial year against last</span></div><div class="chart" id="in-trend"></div></section>
        <div class="in-grid">${tP.html}${tH.html}${tM.html}${tC.html}</div>`;
      // FY trend
      const td = today(), y0 = Number(fy(td).slice(0, 4)), labels = [], cur = [], prev = [];
      const all = V.activeDonations();
      for (let i = 0; i < 12; i++) {
        const m = (3 + i) % 12, y = y0 + (3 + i >= 12 ? 1 : 0), key = y + '-' + String(m + 1).padStart(2, '0'), pkey = (y - 1) + '-' + String(m + 1).padStart(2, '0');
        labels.push(U.MONTHS[m]); cur.push(key > td.slice(0, 7) ? 0 : sum(all.filter(d => d.date.startsWith(key)), d => d.amount)); prev.push(sum(all.filter(d => d.date.startsWith(pkey)), d => d.amount));
      }
      Charts.groupedBars($('#in-trend'), labels, [{ name: 'FY ' + fy(td), color: '#c8102e', values: cur }, { name: 'FY ' + (y0 - 1) + '-' + String(y0 % 100).padStart(2, '0'), color: '#f2a600', values: prev }]);
      csv = [['Insights & comparisons'], [P.aName, fmtDate(P.a[0]) + ' – ' + fmtDate(P.a[1]), P.bName, fmtDate(P.b[0]) + ' – ' + fmtDate(P.b[1])], [],
        ['Measure', P.aName, P.bName, 'Change'],
        ['Donations', A.total, B.total, chgTxt(A.total, B.total)], ['Receipts', A.receipts, B.receipts, chgTxt(A.receipts, B.receipts)], ['Donors', A.donorCount, B.donorCount, chgTxt(A.donorCount, B.donorCount)],
        ['New donors', A.newDonors, B.newDonors, chgTxt(A.newDonors, B.newDonors)], ['Average donation', round2(A.avg), round2(B.avg), chgTxt(A.avg, B.avg)], ['Expenses', A.expense, B.expense, chgTxt(A.expense, B.expense)],
        ['Bookings', A.bookings, B.bookings, chgTxt(A.bookings, B.bookings)], [], ['Key insights'], ...F.map(f => [f.html.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&')]), [],
        ...tP.csv, ...tH.csv, ...tM.csv, ...tC.csv];
    };
    $('#in-kind').onchange = () => { $('#in-from').value = ''; render(); };
    $('#in-from').onchange = $('#in-to').onchange = render;
    $('#in-csv').onclick = () => U.download('Insights_and_comparisons.csv', U.toCSV(csv));
    $('#in-print').onclick = () => { const a = $('#print-area'); a.className = 'report'; a.innerHTML = `<h2>${esc(db().settings.trustName)}</h2><h3>Insights &amp; comparisons</h3>` + $('#in-range').outerHTML + $('#in-out').innerHTML; window.print(); };
    render();
  }

  return { view, periods, figures, findings };
})();
