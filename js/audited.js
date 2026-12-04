/*
 * Audited accounts: upload the CA-certified Balance Sheet / Income & Expenditure (Excel),
 * compare the books with it, carry closing balances forward, and use it in expense comparison.
 * The figures are kept only in the encrypted app data (never in the code).
 */
'use strict';
const Audited = (() => {
  const isNode = typeof window === 'undefined';
  const U_ = isNode ? null : U;
  const num = (v) => typeof v === 'number' ? v : Number(String(v ?? '').replace(/[,₹\s]/g, '')) || 0;
  const isNum = (v) => typeof v === 'number' ? isFinite(v) : /^-?[\d,]+(\.\d+)?$/.test(String(v ?? '').trim());
  const r2 = (n) => Math.round(n * 100) / 100;
  const txt = (rows) => rows.map(r => r.map(c => String(c ?? '')).join(' ')).join('\n');
  const iso = (d, m, y) => `${y}-${m}-${d}`;
  const nextNum = (row, i) => { for (let j = i + 1; j < row.length; j++) if (isNum(row[j]) && String(row[j]).trim() !== '') return num(row[j]); return null; };
  const clean = (s) => String(s).replace(/^\s*(to|by)\s+/i, '').replace(/\s+/g, ' ').trim();

  /** sheets: [{ name, rows: any[][] }] → audited figures for one financial year */
  function parse(sheets) {
    const PERIOD = /(\d{2})[./-](\d{2})[./-](\d{4})\s*(?:TO|-|–)\s*(\d{2})[./-](\d{2})[./-](\d{4})/i;
    const ie = sheets.find(s => /income\s*(&|and)\s*expenditure/i.test(txt(s.rows)) && PERIOD.test(txt(s.rows)));
    if (!ie) throw new Error('No “Income & Expenditure Account for the period dd.mm.yyyy to dd.mm.yyyy” sheet was found in this file.');
    const p = txt(ie.rows).match(PERIOD);
    const from = iso(p[1], p[2], p[3]), to = iso(p[4], p[5], p[6]);
    const y0 = Number(from.slice(0, 4)); const fy = `${y0}-${String((y0 + 1) % 100).padStart(2, '0')}`;
    const out = { fy, from, to, title: String((ie.rows.find(r => r.some(c => String(c).trim())) || []).find(c => String(c).trim()) || '').trim(), income: [], expense: [], surplus: 0, cash: null, bank: [], payables: [], total: null, auditor: '', reportDate: '' };
    for (const row of ie.rows) row.forEach((c, i) => {
      const s = String(c ?? '').trim(); const m = s.match(/^(to|by)\s+(.+)/i); if (!m) return;
      const v = nextNum(row, i); if (v == null) return;
      const head = clean(s);
      if (/excess of (income|expenditure)|deficit|surplus/i.test(head)) { out.surplus = r2((/excess of expenditure|deficit/i.test(head) ? -1 : 1) * v); return; }
      (/^to$/i.test(m[1]) ? out.expense : out.income).push({ head, amount: r2(v) });
    });
    // balance sheet of the same year-end (workbooks often carry old sheets of other years – ignore those)
    const endYear = to.slice(0, 4);
    const bs = sheets.find(s => { const t = txt(s.rows); const m = t.match(/balance\s*sheet\s*as\s*(at|on)[^\n]*?(\d{4})/i); return m && m[2] === endYear; });
    if (bs) {
      let inCash = false;
      for (const row of bs.rows) row.forEach((c, i) => {
        const s = String(c ?? '').trim(); if (!s || isNum(s)) return;
        if (/cash\s*(&|and)\s*bank/i.test(s)) { inCash = true; return; }
        const v = nextNum(row, i);
        if (/cash\s*in\s*hand/i.test(s) && v != null) out.cash = r2(v);
        else if (inCash && /bank/i.test(s) && v != null) out.bank.push({ name: s, amount: r2(v) });
        else if (/payable|creditor/i.test(s) && v != null) out.payables.push({ head: s, amount: r2(v) });
        else if (/^total$/i.test(s) && v != null && out.total == null) out.total = r2(v);
        if (/loans?\s*&\s*advances$|fixed\s*assets/i.test(s) && !/current/i.test(s)) inCash = false;
      });
    }
    const t = txt((bs || ie).rows);
    const aud = t.match(/For\s+([^\n|]*?(?:&|and)\s*(?:Company|Associates|Co\.?))/i); if (aud) out.auditor = aud[1].trim();
    const dt = t.match(/Date\s*:?\s*(\d{2})[./-](\d{2})[./-](\d{4})/i); if (dt) out.reportDate = iso(dt[1], dt[2], dt[3]);
    if (!out.expense.length && !out.income.length) throw new Error('Could not read the income and expenditure heads (rows beginning “To …” / “By …”).');
    return out;
  }

  // ---- category mapping (audited head → app category) ----
  const key = (s) => String(s).toLowerCase().replace(/&/g, ' ').replace(/stationary/g, 'stationery').replace(/repairs/g, 'repair').replace(/fees/g, 'fee')
    .replace(/\b(expenses?|exp|a\/c|account|received)\b/g, '').replace(/[^a-z]+/g, ' ').trim();
  const SYN = { 'sb interest': 'Bank Interest', 'saving bank interest': 'Bank Interest', 'interest': 'Bank Interest', 'donation': 'Donations', 'donations': 'Donations' };
  function mapHead(head, cats) {
    const k = key(head); if (SYN[k]) return SYN[k];
    const hit = cats.find(c => key(c) === k); return hit || head;
  }

  if (isNode) return { parse, mapHead, key };

  const { $, esc, inr, fmtDate, toast, ask, sum, round2 } = U_;
  const db = () => Store.db, S = () => Store.db.settings;
  const kpi = (label, value, sub = '', cls = '') => `<div class="kpi ${cls}"><div class="label">${esc(label)}</div><div class="value">${value}</div><div class="sub">${sub}</div></div>`;
  const store = () => S().audited || (S().audited = {});
  const bankTotal = (a) => round2(sum(a.bank, b => b.amount));

  /** Expense / income of an audited year in app categories – used by Expense Analysis */
  function asLedger(fy) {
    const a = store()[fy]; if (!a) return [];
    return [...a.expense.map(e => ({ type: 'expense', category: e.cat || e.head, amount: e.amount, date: a.to, description: 'Audited' })),
      ...a.income.map(e => ({ type: 'income', category: e.cat || e.head, amount: e.amount, date: a.to, description: 'Audited' }))];
  }

  function view(el) {
    if (!App.can('accounts')) return V.denied(el);
    const years = Object.keys(store()).sort().reverse();
    el.innerHTML = `<div class="card-head"><h2>Audited Accounts</h2><span class="muted">Balance sheet &amp; Income and Expenditure certified by the CA</span><div class="spacer"></div></div>
      <div class="card"><h3>Upload audited accounts</h3>
        <div class="toolbar"><label style="margin:0">Excel file (.xls / .xlsx)<input type="file" id="au-file" accept=".xls,.xlsx"></label></div>
        <p class="small muted">The sheets “Balance Sheet as at …” and “Income &amp; Expenditure Account for the period …” are read automatically. Old sheets of other years in the same file are ignored. Uploading the same year again replaces it.</p></div>
      ${years.length ? `<div class="toolbar">${years.map(y => `<a class="btn ${y === (location.hash.match(/fy=([\d-]+)/) || [])[1] || (y === years[0] && !/fy=/.test(location.hash)) ? 'primary' : ''}" href="#/audited?fy=${y}">FY ${y}</a>`).join('')}</div><div id="au-year"></div>` : '<div class="card"><p class="muted">No audited accounts uploaded yet.</p></div>'}`;
    $('#au-file').onchange = async (e) => {
      const file = e.target.files[0]; if (!file) return;
      try {
        if (!window.XLSX) { toast('Loading Excel reader…'); await U.loadScript('https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js'); }
        const wb = XLSX.read(await U.readFileBuffer(file), { type: 'array' });
        const a = parse(wb.SheetNames.map(n => ({ name: n, rows: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }) })));
        const s = S();
        a.expense.forEach(x => { x.cat = mapHead(x.head, s.expenseCategories); });
        a.income.forEach(x => { x.cat = mapHead(x.head, s.incomeCategories); });
        const newCats = a.expense.filter(x => !s.expenseCategories.includes(x.cat)).map(x => x.cat);
        const exists = store()[a.fy];
        const ok = await ask('Audited accounts FY ' + a.fy, `<p>${esc(a.title)} · ${esc(fmtDate(a.from))} to ${esc(fmtDate(a.to))}${a.auditor ? ' · ' + esc(a.auditor) : ''}</p>
          <p>Income <b>${inr(sum(a.income, x => x.amount), 2)}</b> · Expenditure <b>${inr(sum(a.expense, x => x.amount), 2)}</b> · Surplus <b>${inr(a.surplus, 2)}</b><br>
          Closing cash <b>${a.cash == null ? '–' : inr(a.cash, 2)}</b> · Bank <b>${inr(bankTotal(a), 2)}</b></p>
          ${newCats.length ? `<p class="small">These heads will be added as expense categories so future entries match the auditor's heads: <b>${newCats.map(esc).join(', ')}</b></p>` : ''}
          ${exists ? '<p class="small"><b>FY ' + esc(a.fy) + ' was uploaded before – it will be replaced.</b></p>' : ''}`, { okText: 'Save' });
        if (!ok) return;
        newCats.forEach(c => s.expenseCategories.push(c));
        a.file = file.name; a.uploadedAt = Date.now(); a.by = Store.session.username;
        store()[a.fy] = a;
        await Store.commit('AUDITED_UPLOAD', `FY ${a.fy} ${file.name}`);
        toast('Audited accounts saved', 'ok'); location.hash = '#/audited?fy=' + a.fy; view(el);
      } catch (err) { console.error(err); toast(err.message, 'bad'); }
      e.target.value = '';
    };
    const fy = (location.hash.match(/fy=([\d-]+)/) || [])[1] || years[0];
    if (fy && store()[fy]) year(fy);
  }

  function year(fy) {
    const a = store()[fy], s = S();
    const L = V.ledger(a.from, a.to);
    const bInc = round2(sum(L.filter(e => e.type === 'income'), e => e.amount)), bExp = round2(sum(L.filter(e => e.type === 'expense'), e => e.amount));
    const aInc = round2(sum(a.income, e => e.amount)), aExp = round2(sum(a.expense, e => e.amount));
    const bal = V.balances(a.to), aBank = bankTotal(a);
    const okc = (x, y) => Math.abs(x - y) < 1;
    // once the books start after this year-end, the closing balances are the opening balances – don't compare with themselves
    const carried = s.openingDate && s.openingDate > a.to;
    const balSub = (x, y) => carried ? (okc(x, y) ? '✔ carried forward as opening balance on ' + fmtDate(s.openingDate) : 'opening balance on ' + fmtDate(s.openingDate) + ' is ' + inr(y, 2)) : diff(x, y);
    const diff = (x, y) => okc(x, y) ? '✔ agrees with the books' : `books ${inr(y, 2)} · difference ${inr(round2(y - x), 2)}`;
    const byCat = {}; L.filter(e => e.type === 'expense').forEach(e => { byCat[e.category] = round2((byCat[e.category] || 0) + e.amount); });
    const cats = [...new Set([...a.expense.map(e => e.cat || e.head), ...Object.keys(byCat)])];
    const audBy = {}; a.expense.forEach(e => { const k = e.cat || e.head; audBy[k] = round2((audBy[k] || 0) + e.amount); });
    cats.sort((x, y) => (audBy[y] || 0) - (audBy[x] || 0));
    const nextDay = U.toISO(new Date(U.parseISO(a.to).getTime() + 864e5));
    $('#au-year').innerHTML = `<div class="kpis">
        ${kpi('Income (audited)', inr(aInc, 2), diff(aInc, bInc), okc(aInc, bInc) ? 'good' : '')}
        ${kpi('Expenditure (audited)', inr(aExp, 2), diff(aExp, bExp), okc(aExp, bExp) ? 'good' : '')}
        ${kpi('Surplus / (Deficit)', inr(a.surplus, 2), `books ${inr(round2(bInc - bExp), 2)}`)}
        ${a.cash != null ? kpi('Cash in hand on ' + fmtDate(a.to), inr(a.cash, 2), balSub(a.cash, carried ? Number(s.openingCash) : bal.cash), okc(a.cash, carried ? Number(s.openingCash) : bal.cash) ? 'good' : 'alert') : ''}
        ${a.bank.length ? kpi('Bank on ' + fmtDate(a.to), inr(aBank, 2), balSub(aBank, carried ? Number(s.openingBank) : bal.bank), okc(aBank, carried ? Number(s.openingBank) : bal.bank) ? 'good' : 'alert') : ''}
        ${a.payables.length ? kpi('Payables', inr(sum(a.payables, p => p.amount), 2), a.payables.map(p => esc(p.head) + ' ' + inr(p.amount)).join(' · ')) : ''}
      </div>
      <div class="card"><div class="card-head"><h3>Carry forward</h3></div>
        <p class="small">Start the books of the next year from the audited closing balances: opening cash <b>${a.cash == null ? '–' : inr(a.cash, 2)}</b> and bank <b>${inr(aBank, 2)}</b> as on <b>${esc(fmtDate(nextDay))}</b>.
        ${Number(s.openingCash) || Number(s.openingBank) ? `Currently set: cash ${inr(s.openingCash, 2)}, bank ${inr(s.openingBank, 2)} as on ${esc(fmtDate(s.openingDate) || '–')}.` : ''}
        Entries dated before the opening date stay in the books for reports, but no longer change the running cash/bank balance.</p>
        ${App.can('settings') ? `<button class="btn primary" id="au-carry">Use as opening balances from ${esc(fmtDate(nextDay))}</button>` : '<p class="small muted">Only an administrator can change opening balances.</p>'}</div>
      <div class="card"><h3>Expenditure: audited vs books (${esc(fmtDate(a.from))} – ${esc(fmtDate(a.to))})</h3>
        <div class="table-wrap"><table><thead><tr><th>Head</th><th class="num">Audited</th><th class="num">Books</th><th class="num">Difference</th></tr></thead><tbody>
        ${cats.map(k => `<tr><td>${esc(k)}${a.expense.some(e => e.head !== (e.cat || e.head) && e.cat === k) ? ` <span class="small muted">(${a.expense.filter(e => e.cat === k).map(e => esc(e.head)).join(', ')})</span>` : ''}</td><td class="num">${audBy[k] != null ? inr(audBy[k], 2) : '–'}</td><td class="num">${byCat[k] != null ? inr(byCat[k], 2) : '–'}</td><td class="num" ${okc(audBy[k] || 0, byCat[k] || 0) ? 'style="color:var(--ok)"' : ''}>${okc(audBy[k] || 0, byCat[k] || 0) ? '✔' : inr(round2((byCat[k] || 0) - (audBy[k] || 0)), 2)}</td></tr>`).join('')}
        <tr><th>Total</th><th class="num">${inr(aExp, 2)}</th><th class="num">${inr(bExp, 2)}</th><th class="num">${inr(round2(bExp - aExp), 2)}</th></tr></tbody></table></div>
        <p class="small muted">Income heads: ${a.income.map(e => esc(e.head) + ' ' + inr(e.amount, 2)).join(' · ')}. In Expense Analysis you can compare any period with these audited figures (“Compare with → Audited accounts”).</p></div>
      <p class="small muted">File ${esc(a.file || '')}${a.auditor ? ' · ' + esc(a.auditor) : ''}${a.reportDate ? ' · report dated ' + esc(fmtDate(a.reportDate)) : ''} · uploaded by ${esc(a.by || '')}
        ${App.can('settings') ? ` · <a href="#" id="au-del">Remove FY ${esc(fy)}</a>` : ''}</p>`;
    $('#au-carry') && ($('#au-carry').onclick = async () => {
      if (a.cash == null || !a.bank.length) return toast('Closing cash / bank not found in the balance sheet.', 'bad');
      if (!(await ask('Opening balances', `Set opening cash ${inr(a.cash, 2)} and bank ${inr(aBank, 2)} as on ${esc(fmtDate(nextDay))}?`, { okText: 'Set' }))) return;
      Object.assign(s, { openingCash: a.cash, openingBank: aBank, openingDate: nextDay });
      await Store.commit('SETTINGS_OPENING_AUDITED', `FY ${fy}: cash ${a.cash} bank ${aBank} on ${nextDay}`); toast('Opening balances set', 'ok'); year(fy);
    });
    $('#au-del') && ($('#au-del').onclick = async (e) => {
      e.preventDefault(); if (!(await ask('Remove', `Remove the audited accounts of FY ${esc(fy)}?`, { danger: true, okText: 'Remove' }))) return;
      delete store()[fy]; await Store.commit('AUDITED_DELETE', 'FY ' + fy); location.hash = '#/audited';
    });
  }

  return { view, parse, mapHead, asLedger, years: () => Object.keys(store()).sort().reverse() };
})();
if (typeof module !== 'undefined') module.exports = Audited;
