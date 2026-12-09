/*
 * Finance: expense vouchers, books of account (cash book / daily register, bank book, receipts & payments,
 * month-wise statement, head-wise ledger, voucher register) and year-end / compliance reminders.
 */
'use strict';
const Finance = (() => {
  const { $, esc, inr, fmtDate, toast, ask, sum, round2, today, fy } = U;
  const db = () => Store.db, S = () => Store.db.settings;
  const can = (p) => App.can(p);

  // ================= EXPENSE VOUCHERS =================
  const vPrefix = () => S().voucherPrefix || 'PV';
  function nextVoucher(date, d = db()) {
    const f = fy(date), pre = `${vPrefix()}/${f}/`; let m = 0;
    for (const t of d.transactions) { const v = String(t.voucherNo || ''); if (v.startsWith(pre)) m = Math.max(m, parseInt(v.slice(pre.length), 10) || 0); }
    return pre + String(m + 1).padStart(4, '0');
  }
  const MODES = ['Cash', 'Bank Transfer (NEFT/RTGS/IMPS)', 'UPI', 'Cheque'];

  function expenses(el) {
    if (!can('expense')) return V.denied(el);
    const s = S(), td = today(), minDate = U.addDays(td, -(can('backdate') ? 3650 : Number(s.backdateDays) || 0));
    const lim = Number(s.expenseApprovalLimit) || 0, needsOk = !can('accounts') && lim > 0;
    el.innerHTML = `<div class="card-head"><h2>💸 Expenses &amp; Payment Vouchers</h2><div class="spacer"></div>
        ${can('accounts') ? '<a class="btn" href="#/accounts">📒 Accounts</a><a class="btn" href="#/reports">📈 Reports</a>' : ''}</div>
      <div class="kpis" id="ex-kpis"></div>
      <div class="card"><h3>New payment voucher</h3>
        <form id="ex-form" autocomplete="off" novalidate>
        <div class="grid g4">
          <label>Date *<input type="date" name="date" value="${td}" min="${minDate}" max="${td}"></label>
          <label>Head of expense *<select name="category">${activeHeads('expense').map(c => `<option>${esc(c)}</option>`).join('')}</select>${can('accounts') ? '<a class="small" href="#/heads">manage heads</a>' : ''}</label>
          <label>Amount (₹) *<input type="number" name="amount" id="ex-amt" min="0.01" step="0.01" inputmode="decimal"></label>
          <label>Paid by *<select name="mode" id="ex-mode">${MODES.map(m => `<option>${esc(m)}</option>`).join('')}</select></label>
          <label>Paid to (name) *<input name="party" maxlength="100" list="dl-payees"></label>
          <label>Bill / invoice no.<input name="billNo" maxlength="40"></label>
          <label>Bill date<input type="date" name="billDate" max="${td}"></label>
          <label id="ex-refl">Cheque / UTR / UPI ref.<input name="reference" maxlength="60"></label>
        </div>
        <label>Details / purpose *<input name="description" maxlength="200" placeholder="e.g. Electricity bill for November, meter no. …"></label>
        <div class="grid g2"><label>Approved by<input name="approvedBy" maxlength="60" placeholder="name of the trustee who approved"></label><div></div></div>
        <datalist id="dl-payees">${[...new Set(db().transactions.filter(t => t.type === 'expense' && t.party).map(t => t.party))].slice(-300).map(p => `<option value="${esc(p)}">`).join('')}</datalist>
        <div id="ex-warn" class="small"></div>
        <div class="row" style="justify-content:space-between"><span class="small muted">${needsOk ? `Vouchers above ${inr(lim)} are counted only after an administrator approves them.` : 'The voucher gets the next number and can be printed for signatures.'}</span>
          <button class="btn primary" id="ex-save">Save &amp; print voucher</button></div></form></div>
      <div class="card"><h3>Vouchers</h3><div class="toolbar">${V.periodPicker('ex')}</div>
        <div class="table-wrap" style="max-height:55vh"><table><thead><tr><th>Voucher</th><th>Date</th><th>Head</th><th>Paid to</th><th>Details</th><th>Mode</th><th class="num">Amount</th><th></th></tr></thead><tbody id="ex-body"></tbody></table></div></div>`;
    const f = $('#ex-form');
    const warn = () => {
      const a = Number(f.amount.value) || 0, cash = /^cash$/i.test(f.mode.value), bal = V.balances(f.date.value || td).cash, w = [];
      if (cash && a > bal) w.push(`⚠ Cash in hand on ${fmtDate(f.date.value || td)} is only ${inr(bal)}.`);
      if (cash && a > 10000) w.push('⚠ Cash payments above ₹10,000 to one party in a day are not allowed as expenses under the Income Tax rules (Sec. 40A(3)) – pay by bank / UPI / cheque.');
      if (needsOk && a > lim) w.push(`ℹ Above ${inr(lim)}: it will be sent to an administrator for approval.`);
      $('#ex-warn').innerHTML = w.map(x => `<div class="${x[0] === '⚠' ? 'warnbox' : 'muted'}" style="margin:6px 0">${esc(x)}</div>`).join('');
      $('#ex-refl').style.display = cash ? 'none' : '';
    };
    f.oninput = f.onchange = warn; warn();
    const render = () => {
      const { from, to } = per();
      const list = db().transactions.filter(t => t.type === 'expense' && (!from || t.date >= from) && (!to || t.date <= to) && (can('accounts') || t.createdBy === Store.session.username)).sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
      const act = list.filter(t => t.status === 'active');
      const bal = V.balances(today());
      $('#ex-kpis').innerHTML = `<div class="kpi alert"><div class="label">Expenses (period)</div><div class="value">${inr(sum(act, t => t.amount))}</div><div class="sub">${act.length} voucher(s)</div></div>
        <div class="kpi"><div class="label">Paid in cash (period)</div><div class="value">${inr(sum(act.filter(t => /^cash$/i.test(t.mode)), t => t.amount))}</div></div>
        <div class="kpi"><div class="label">Cash in hand now</div><div class="value">${inr(bal.cash)}</div></div>
        ${list.some(t => t.status === 'pending') ? `<div class="kpi alert"><div class="label">Waiting for approval</div><div class="value">${list.filter(t => t.status === 'pending').length}</div></div>` : ''}`;
      $('#ex-body').innerHTML = list.slice(0, 1500).map(t => `<tr class="${t.status === 'void' ? 'void' : ''}"><td class="nowrap">${esc(t.voucherNo || '—')}</td><td class="nowrap">${esc(fmtDate(t.date))}</td><td>${esc(t.category)}</td><td>${esc(t.party || '')}</td>
        <td>${esc(t.description)}${t.status === 'pending' ? ' <span class="badge warn">⏳ approval pending</span>' : ''}${t.status === 'void' ? ' <span class="badge bad">void</span>' : ''}${t.review ? ' <span class="badge warn">category to confirm</span>' : ''}</td><td class="small">${esc(t.mode)}</td><td class="num">${inr(t.amount, 2)}</td>
        <td class="nowrap"><button class="btn sm" data-print="${t.id}">🖨 Voucher</button></td></tr>`).join('') || '<tr><td colspan="8" class="muted">No vouchers in this period.</td></tr>';
    };
    const per = V.wirePeriod('ex', render); render();
    $('#ex-body').onclick = (e) => { const id = e.target.dataset.print; if (id) printVoucher(db().transactions.find(t => t.id === id)); };
    f.onsubmit = async (e) => {
      e.preventDefault(); const x = U.formData(f), a = round2(x.amount);
      if (!x.date || x.date > td || x.date < minDate) return toast(x.date < minDate ? `You can enter vouchers up to ${s.backdateDays} days back – ask the accountant for older ones.` : 'Invalid date.', 'bad');
      if (!(a > 0)) return toast('Enter the amount.', 'bad');
      if (!x.party || x.party.length < 2) return toast('Enter who was paid.', 'bad');
      if (!x.description) return toast('Enter the details of the expense.', 'bad');
      const cash = /^cash$/i.test(x.mode);
      if (cash && a > V.balances(x.date).cash + 0.01 && !(await ask('More than cash in hand', `Cash in hand on ${fmtDate(x.date)} is only ${inr(V.balances(x.date).cash)}. Save this cash payment anyway?`))) return;
      if (cash && a > 10000 && !(await ask('Cash payment above ₹10,000', 'Cash payments above ₹10,000 to one party in a day are not allowed as expenses under Sec. 40A(3). Save anyway?'))) return;
      const dupe = db().transactions.find(t => t.type === 'expense' && t.status !== 'void' && t.date === x.date && t.amount === a && String(t.party || '').toLowerCase() === x.party.toLowerCase());
      if (dupe && !(await ask('Possible duplicate', `${dupe.voucherNo || 'An entry'} already records ${inr(a)} paid to ${esc(dupe.party)} on ${fmtDate(x.date)}. Save another one?`))) return;
      const btn = $('#ex-save'); btn.disabled = true;
      try {
        if (Store.cloud.enabled) await Store.cloud.beforeNumber();
        const pend = needsOk && a > lim;
        const t = { id: U.uid(), voucherNo: nextVoucher(x.date), date: x.date, type: 'expense', category: x.category, description: x.description, amount: a, mode: x.mode, party: x.party === x.party.toLowerCase() ? U.titleCase(x.party) : x.party,
          reference: cash ? '' : x.reference, billNo: x.billNo, billDate: x.billDate, approvedBy: x.approvedBy, source: 'voucher', status: pend ? 'pending' : 'active',
          createdBy: Store.session.username, createdByName: Store.session.name, createdAt: Date.now() };
        db().transactions.push(t);
        await Store.commit('VOUCHER_ADD', `${t.voucherNo} ${t.category} ${inr(a)} to ${t.party}${pend ? ' (awaiting approval)' : ''}`);
        if (pend) await Approvals.request({ kind: 'voucher', title: `Payment voucher ${t.voucherNo}: ${inr(a)} to ${t.party} – ${t.category}`, reason: t.description, action: 'VOUCHER_APPROVED', details: `${t.voucherNo} ${inr(a)}`,
          changes: [{ list: 'transactions', id: t.id, label: `Voucher ${t.voucherNo}`, patch: { status: 'active', approvedBy: t.approvedBy || '' } }] });
        if (Store.cloud.enabled) await Store.cloud.flush();
        U.markClean(el); toast(`Voucher ${t.voucherNo} saved`, 'ok'); expenses(el); printVoucher(db().transactions.find(z => z.id === t.id) || t);
      } catch (er) { toast(er.message, 'bad'); btn.disabled = false; }
    };
  }

  function printVoucher(t) {
    const s = S(), cash = /^cash$/i.test(t.mode);
    const row = (k, v) => `<tr><th style="width:32%;text-align:left">${esc(k)}</th><td>${v}</td></tr>`;
    const html = `<div class="voucher" style="position:relative;overflow:hidden;border:1.5px solid #000;padding:14px 18px;max-width:180mm;margin:0 auto;font-family:Calibri,Arial,sans-serif;background:#fff">${Receipt.watermark(t.voucherNo || '')}
      <div style="text-align:center"><div style="font-size:16pt;font-weight:700">${esc(s.trustName)} ${esc(s.regdSuffix || '')}</div><div style="font-size:9pt">${esc(s.address || '')}</div>
      <div style="font-size:13pt;font-weight:700;margin-top:8px;letter-spacing:1px">${t.type === 'income' ? 'RECEIPT VOUCHER' : 'PAYMENT VOUCHER'}${t.status === 'void' ? ' – CANCELLED' : t.status === 'pending' ? ' – AWAITING APPROVAL' : ''}</div></div>
      <div style="display:flex;justify-content:space-between;margin:10px 0 6px"><b>No. ${esc(t.voucherNo || '—')}</b><b>Date: ${esc(fmtDate(t.date))}</b></div>
      <table style="width:100%;border-collapse:collapse" border="1" cellpadding="6">
        ${row('Paid to', esc(t.party || ''))}${row('Head of account', esc(t.category))}${row('Details', esc(t.description))}
        ${row('Amount', `<b>${inr(t.amount, 2)}</b>`)}${row('In words', esc(U.amountInWords(t.amount)))}
        ${row('Paid by', esc(t.mode) + (t.reference ? ' · Ref. ' + esc(t.reference) : ''))}
        ${t.billNo || t.billDate ? row('Bill / invoice', esc(t.billNo || '') + (t.billDate ? ' dated ' + esc(fmtDate(t.billDate)) : '')) : ''}</table>
      <div style="display:flex;justify-content:space-between;gap:12px;margin-top:46px;font-size:10pt;text-align:center">
        <div style="flex:1;border-top:1px solid #000;padding-top:4px">Prepared by<br>${esc(t.createdByName || t.createdBy || '')}</div>
        <div style="flex:1;border-top:1px solid #000;padding-top:4px">Approved by<br>${esc(t.approvedBy || '')}</div>
        <div style="flex:1;border-top:1px solid #000;padding-top:4px">Receiver's signature${cash && t.amount > 5000 ? '<br><span style="font-size:8pt">(on revenue stamp)</span>' : ''}</div></div>
      <div style="font-size:8pt;margin-top:10px">Attach the bill / invoice to this voucher.</div></div>`;
    const a = $('#print-area'); a.className = ''; a.innerHTML = html; window.print();
  }


  // ================= HEADS OF ACCOUNT =================
  const listKey = (type) => type === 'income' ? 'incomeCategories' : 'expenseCategories';
  const retired = (type) => { const r = (S().retiredHeads = S().retiredHeads || { expense: [], income: [] }); r[type] = r[type] || []; return r[type]; };
  /** heads offered for NEW entries: retired ones are left out (keep = the entry's current head, shown even if retired) */
  function activeHeads(type, keep) { const r = retired(type); return S()[listKey(type)].filter(c => !r.includes(c) || c === keep); }
  const usage = (type, head) => db().transactions.filter(t => t.type === type && t.category === head);

  function heads(el, params = {}) {
    if (!can('accounts')) return V.denied(el);
    const type = params.type === 'income' ? 'income' : 'expense', admin = can('settings'), s = S(), list = s[listKey(type)], r = retired(type);
    const [f0, f1] = U.fyRange(fy(today()));
    el.innerHTML = `<div class="card-head"><h2>🗂️ Heads of Account</h2><div class="spacer"></div>
        <a class="btn ${type === 'expense' ? 'primary' : ''}" href="#/heads?type=expense">Expense heads</a><a class="btn ${type === 'income' ? 'primary' : ''}" href="#/heads?type=income">Income heads</a></div>
      <div class="card"><p class="small">These are the heads offered on ${type === 'expense' ? 'payment vouchers' : 'income entries'}, bank / Paytm posting and in the reports, in this order. <b>Retire</b> a head that is no longer used – it disappears from new entries but stays in the reports of earlier entries. ${admin ? '<b>Rename</b> also changes every earlier entry, budget and payee rule; <b>Merge</b> moves all entries into another head.' : 'Renaming, merging and deleting heads is done by an administrator.'}</p>
        <form id="hd-add" class="row" autocomplete="off"><input name="name" maxlength="60" placeholder="New ${type} head, e.g. ${type === 'expense' ? 'Gas Cylinder' : 'Hall Rent'}" style="flex:1"><button class="btn primary">+ Add head</button></form></div>
      <div class="card"><div class="table-wrap"><table><thead><tr><th>#</th><th>Head</th><th class="num">Entries (all years)</th><th class="num">This FY</th><th>Status</th><th></th></tr></thead><tbody>
      ${list.map((h, i) => { const u = usage(type, h), fyAmt = sum(u.filter(t => t.status === 'active' && t.date >= f0 && t.date <= f1), t => t.amount), off = r.includes(h);
        return `<tr class="${off ? 'void' : ''}"><td class="nowrap"><button class="btn sm" data-up="${i}" ${i ? '' : 'disabled'} title="Move up">↑</button><button class="btn sm" data-down="${i}" ${i < list.length - 1 ? '' : 'disabled'} title="Move down">↓</button></td>
          <td><b>${esc(h)}</b></td><td class="num">${u.length}</td><td class="num">${fyAmt ? inr(fyAmt, 2) : '—'}</td><td>${off ? '<span class="badge">retired</span>' : '<span class="badge ok">in use</span>'}</td>
          <td class="nowrap">${admin ? `<button class="btn sm" data-ren="${i}">Rename</button> <button class="btn sm" data-merge="${i}">Merge into…</button> ` : ''}<button class="btn sm" data-ret="${i}">${off ? 'Restore' : 'Retire'}</button>${admin && !u.length ? ` <button class="btn sm danger" data-del="${i}">Delete</button>` : ''}</td></tr>`; }).join('')}
      </tbody></table></div></div>`;
    const again = () => heads(el, { type });
    const save = async (action, details) => { await Store.commit(action, `${type} heads: ${details}`); U.markClean(el); toast('Saved', 'ok'); again(); };
    $('#hd-add').onsubmit = async (e) => {
      e.preventDefault(); const name = e.target.name.value.trim().replace(/\s+/g, ' ');
      if (name.length < 2) return toast('Type the name of the head.', 'bad');
      const same = list.find(h => h.toLowerCase() === name.toLowerCase()); if (same) return toast(`“${same}” is already in the list.`, 'bad');
      list.push(name); await save('HEAD_ADD', name);
    };
    const move = async (i, d) => { const j = i + d; [list[i], list[j]] = [list[j], list[i]]; await save('HEAD_ORDER', `${list[j]} moved ${d < 0 ? 'up' : 'down'}`); };
    /** every place that stores a head name */
    const rewrite = (from, to) => {
      let n = 0; for (const t of db().transactions) if (t.type === type && t.category === from) { t.category = to; n++; }
      if (type === 'expense' && s.expenseBudgets && s.expenseBudgets[from] !== undefined) { if (s.expenseBudgets[to] === undefined) s.expenseBudgets[to] = s.expenseBudgets[from]; delete s.expenseBudgets[from]; }
      for (const [k, v] of Object.entries(s.payeeRules || {})) if (v === `${type}:${from}`) s.payeeRules[k] = `${type}:${to}`;
      const ri = r.indexOf(from); if (ri >= 0) r.splice(ri, 1);
      return n;
    };
    el.querySelector('tbody').onclick = async (e) => {
      const d = e.target.dataset; if (!Object.keys(d).length) return;
      if (d.up) return move(+d.up, -1);
      if (d.down) return move(+d.down, 1);
      if (d.ret) { const h = list[+d.ret], i = r.indexOf(h); if (i >= 0) { r.splice(i, 1); return save('HEAD_RESTORE', h); }
        if (list.filter(x => !r.includes(x)).length <= 1) return toast('Keep at least one head in use.', 'bad'); r.push(h); return save('HEAD_RETIRE', h); }
      if (d.del) { const h = list[+d.del]; if (usage(type, h).length) return toast('This head has entries – merge it into another head instead.', 'bad');
        if (list.length <= 1) return toast('Keep at least one head.', 'bad');
        if (!(await ask('Delete head', `Delete <b>${esc(h)}</b>? No entry uses it.`, { danger: true, okText: 'Delete' }))) return;
        list.splice(+d.del, 1); const ri = r.indexOf(h); if (ri >= 0) r.splice(ri, 1); return save('HEAD_DELETE', h); }
      if (d.ren) {
        const h = list[+d.ren], n = usage(type, h).length;
        const name = await ask('Rename head', `New name for <b>${esc(h)}</b>${n ? ` – the ${n} earlier entr${n === 1 ? 'y' : 'ies'} will show the new name too` : ''}.`, { input: 'New name', okText: 'Rename' });
        if (!name) return; const nn = String(name).trim().replace(/\s+/g, ' ');
        if (nn.length < 2 || nn === h) return;
        if (list.some(x => x !== h && x.toLowerCase() === nn.toLowerCase())) return toast(`“${nn}” already exists – use Merge into… instead.`, 'bad');
        const moved = rewrite(h, nn); list[+d.ren] = nn; return save('HEAD_RENAME', `${h} → ${nn} (${moved} entries)`);
      }
      if (d.merge) {
        const h = list[+d.merge], others = list.filter(x => x !== h); if (!others.length) return;
        const m = U.modal(`<h3>Merge “${esc(h)}” into another head</h3><p class="small">All ${usage(type, h).length} entries of <b>${esc(h)}</b> move to the head you choose, and <b>${esc(h)}</b> is removed from the list.</p>
          <form id="mg-form"><label>Move into<select name="to">${others.map(o => `<option>${esc(o)}</option>`).join('')}</select></label><div class="row" style="justify-content:flex-end"><button class="btn primary">Merge</button></div></form>`);
        $('#mg-form').onsubmit = async (ev) => {
          ev.preventDefault(); const to = ev.target.to.value; const moved = rewrite(h, to); list.splice(list.indexOf(h), 1);
          U.markClean($('#modal-body')); m.close(); await save('HEAD_MERGE', `${h} → ${to} (${moved} entries)`);
        };
      }
    };
  }

  // ================= BOOKS OF ACCOUNT (report builders used by Reports) =================
  const KINDS = [['cashbook', 'Cash Book – daily register (cash)'], ['bankbook', 'Bank Book'], ['rp', 'Receipts & Payments Account'], ['monthly', 'Month-wise Income & Expenditure'], ['headledger', 'Head-wise ledger'], ['vouchers', 'Payment voucher register']];
  function book(acct, from, to, range) {
    const s = S(), open = from ? V.balances(U.addDays(from, -1)) : { cash: Number(s.openingCash) || 0, bank: Number(s.openingBank) || 0 };
    let bal = open[acct === 'Cash' ? 'cash' : 'bank']; const rows = [['', 'Opening balance', '', '', '', round2(bal)]];
    let day = null, dIn = 0, dOut = 0, tIn = 0, tOut = 0;
    const close = () => { if (day) rows.push([`Total ${fmtDate(day)}`, `Closing balance ${fmtDate(day)}`, '', round2(dIn), round2(dOut), round2(bal)]); };
    for (const e of V.ledger(from, to)) {
      let amtIn = 0, amtOut = 0;
      if (e.type === 'contra') { const toCash = e.direction === 'b2c'; if ((acct === 'Cash') === toCash) amtIn = e.amount; else amtOut = e.amount; }
      else if (e.account === acct) { if (e.type === 'income') amtIn = e.amount; else amtOut = e.amount; }
      else continue;
      if (e.date !== day) { close(); day = e.date; dIn = dOut = 0; }
      bal += amtIn - amtOut; dIn += amtIn; dOut += amtOut; tIn += amtIn; tOut += amtOut;
      rows.push([fmtDate(e.date), `${e.category} – ${e.description}`, e.doc || e.ref || '', amtIn || '', amtOut || '', round2(bal)]);
    }
    close();
    rows.push(['Total', 'Total for the period', '', round2(tIn), round2(tOut), round2(bal)]);
    return { title: `${acct === 'Cash' ? 'Cash Book (daily register)' : 'Bank Book'} – ${range}`, head: ['Date', 'Particulars', 'Receipt / Voucher', 'Receipts', 'Payments', 'Balance'], rows };
  }
  function report(k, from, to, range) {
    const L = V.ledger(from, to), s = S();
    const group = (arr) => Object.entries(arr.reduce((a, e) => { a[e.category] = round2((a[e.category] || 0) + e.amount); return a; }, {})).sort((a, b) => b[1] - a[1]);
    if (k === 'cashbook') return book('Cash', from, to, range);
    if (k === 'bankbook') return book('Bank', from, to, range);
    if (k === 'rp') {
      const open = from ? V.balances(U.addDays(from, -1)) : { cash: Number(s.openingCash) || 0, bank: Number(s.openingBank) || 0 }, close = V.balances(to || today());
      const inc = group(L.filter(e => e.type === 'income')), exp = group(L.filter(e => e.type === 'expense')), ti = sum(inc, x => x[1]), te = sum(exp, x => x[1]);
      return { title: 'Receipts & Payments Account – ' + range, head: ['Particulars', 'Receipts', 'Payments'], rows: [
        ['Opening balance – Cash in hand', open.cash, ''], ['Opening balance – Bank', open.bank, ''], ...inc.map(([c, v]) => [c, v, '']),
        ...exp.map(([c, v]) => [c, '', v]), ['Closing balance – Cash in hand', '', close.cash], ['Closing balance – Bank', '', close.bank],
        ['Total', round2(open.cash + open.bank + ti), round2(te + close.cash + close.bank)]] };
    }
    if (k === 'monthly') {
      const months = [...new Set(L.map(e => e.date.slice(0, 7)))].sort(), rows = [];
      for (const m of months) { const x = L.filter(e => e.date.startsWith(m)), i = sum(x.filter(e => e.type === 'income'), e => e.amount), o = sum(x.filter(e => e.type === 'expense'), e => e.amount), end = U.toISO(new Date(+m.slice(0, 4), +m.slice(5), 0)), b = V.balances(end < today() ? end : today());
        rows.push([U.MONTHS[+m.slice(5) - 1] + ' ' + m.slice(0, 4), round2(i), round2(o), round2(i - o), b.cash, b.bank]); }
      rows.push(['Total', round2(sum(rows, r => r[1])), round2(sum(rows, r => r[2])), round2(sum(rows, r => r[3])), '', '']);
      return { title: 'Month-wise Income & Expenditure – ' + range, head: ['Month', 'Income', 'Expenditure', 'Surplus / (Deficit)', 'Cash at month end', 'Bank at month end'], rows };
    }
    if (k === 'headledger') {
      const rows = [];
      for (const type of ['income', 'expense']) for (const [cat] of group(L.filter(e => e.type === type)).sort((a, b) => a[0].localeCompare(b[0]))) {
        const x = L.filter(e => e.type === type && e.category === cat); rows.push([`${type === 'income' ? 'INCOME' : 'EXPENSE'}: ${cat}`, '', '', '', '']);
        x.forEach(e => rows.push([fmtDate(e.date), e.description, e.doc || e.ref || '', e.account, e.amount]));
        rows.push([`Total ${cat}`, '', '', '', round2(sum(x, e => e.amount))]);
      }
      return { title: 'Head-wise ledger – ' + range, head: ['Date', 'Particulars', 'Receipt / Voucher', 'A/c', 'Amount'], rows };
    }
    if (k === 'vouchers') {
      const v = db().transactions.filter(t => t.type === 'expense' && t.status !== 'void' && (!from || t.date >= from) && (!to || t.date <= to)).sort((a, b) => a.date.localeCompare(b.date) || String(a.voucherNo).localeCompare(String(b.voucherNo)));
      return { title: 'Payment voucher register – ' + range, head: ['Voucher', 'Date', 'Head', 'Paid to', 'Details', 'Mode', 'Bill no.', 'Status', 'Amount'], rows: [...v.map(t => [t.voucherNo || '(no voucher)', fmtDate(t.date), t.category, t.party || '', t.description, t.mode, t.billNo || '', t.status === 'pending' ? 'awaiting approval' : 'ok', t.amount]),
        ['Total', '', '', '', '', '', '', '', round2(sum(v.filter(t => t.status === 'active'), t => t.amount))]] };
    }
    return null;
  }

  // ================= YEAR-END & COMPLIANCE REMINDERS =================
  const DEFAULT_REMINDERS = [
    { id: 'fy-cash', m: 3, d: 31, lead: 31, who: 'cash', title: 'Year-end cash: plan the cash in hand for 31 March', note: 'Deposit the extra cash in the bank before 31 March so that the cash in hand on 31 March is only the amount decided by the trustees. Count the cash and record the deposit as Cash → Bank.' },
    { id: 'fy-close', m: 3, d: 31, lead: 15, who: 'accounts', title: 'Year-end closing (31 March)', note: 'Enter all bills and vouchers of the year · clear or follow up pending cheques · tally the bank and Paytm statements up to 31 March · count the cash and the donation boxes on 31 March · take a backup.' },
    { id: 'fy-open', m: 4, d: 5, lead: 5, who: 'accounts', title: 'New financial year: closing balances and audit papers', note: 'Note the cash and bank balance as on 31 March, download the bank statement and interest certificate, and send the year\'s reports (Receipts & Payments, Income & Expenditure, Cash Book) to the auditor.' },
    { id: 'tax-donations', m: 5, d: 31, lead: 30, who: 'accounts', title: 'Statement of donations to the Income Tax department (Form 10BD) and donor certificates (Form 10BE)', note: 'Use Reports → Donor-wise summary (80G). Confirm the due date and form numbers with the trust\'s CA every year.' },
    { id: 'tax-audit', m: 9, d: 30, lead: 45, who: 'accounts', title: 'Audit report of the trust accounts', note: 'Confirm the due date with the CA.' },
    { id: 'tax-return', m: 10, d: 31, lead: 30, who: 'accounts', title: 'Income tax return of the trust', note: 'Confirm the due date with the CA.' },
  ];
  const reminders = () => (Array.isArray(S().reminders) && S().reminders.length ? S().reminders : DEFAULT_REMINDERS);
  const doneMap = () => (db().reminderDone = db().reminderDone || {});
  const iso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const daysBetween = (a, b) => Math.round((U.parseISO(b) - U.parseISO(a)) / 864e5);
  const mine = (r) => r.who === 'cash' ? (can('accounts') || can('donate') || can('expense')) : can('accounts');
  /** reminders due now: from `lead` days before the date until 30 days after, not yet marked done */
  function due(all = false) {
    const td = today(), y = +td.slice(0, 4), out = [];
    for (const r of reminders()) {
      if (!all && !mine(r)) continue;
      for (const yy of [y - 1, y, y + 1]) {
        const dt = iso(yy, r.m, r.d), left = daysBetween(td, dt);
        if (left > (Number(r.lead) || 30) || left < -30) continue;
        const key = r.id + ':' + dt; if (doneMap()[key]) continue;
        out.push({ r, date: dt, left, key });
      }
    }
    return out.sort((a, b) => a.left - b.left);
  }
  const cashPlan = () => { const b = V.balances(today()), keep = Number(S().yearEndCash) || 0; return { cash: b.cash, keep, deposit: Math.max(0, round2(b.cash - keep)) }; };
  const when = (x) => x.left > 1 ? `in ${x.left} days (${fmtDate(x.date)})` : x.left === 1 ? 'tomorrow' : x.left === 0 ? '<b>today</b>' : `<b>overdue by ${-x.left} day(s)</b> (${fmtDate(x.date)})`;
  function itemHTML(x, buttons = true) {
    const cp = x.r.who === 'cash' ? cashPlan() : null;
    return `<div class="${x.left < 0 || x.left <= 7 ? 'warnbox' : 'card'}" style="margin:8px 0;padding:10px 12px"><div><b>📅 ${esc(x.r.title)}</b> – due ${when(x)}</div>
      <div class="small" style="margin-top:4px">${esc(x.r.note || '')}</div>
      ${cp ? `<div style="margin-top:6px">Cash in hand today: <b>${inr(cp.cash)}</b> · to keep on 31 March: <b>${inr(cp.keep)}</b>${cp.deposit ? ` · <b>deposit about ${inr(cp.deposit)} in the bank</b>` : ' · nothing extra to deposit'}</div>` : ''}
      ${buttons ? `<div class="row" style="margin-top:8px;gap:6px">${cp && cp.deposit && can('accounts') ? `<button class="btn sm primary" data-deposit="${cp.deposit}">Record cash deposit in bank</button>` : ''}${can('accounts') ? `<button class="btn sm" data-done="${esc(x.key)}">✔ Mark done</button>` : ''}</div>` : ''}</div>`;
  }
  function wireButtons(root, refresh) {
    root.addEventListener('click', async (e) => {
      const t = e.target;
      if (t.dataset.deposit) V.txnForm('contra', () => refresh(), { direction: 'c2b', amount: t.dataset.deposit, description: 'Cash deposited in bank (year-end)' });
      if (t.dataset.done) { doneMap()[t.dataset.done] = { by: Store.session.username, at: Date.now() }; await Store.commit('REMINDER_DONE', t.dataset.done); toast('Marked done', 'ok'); App.navBadges(); refresh(); }
    });
  }
  /** dashboard box: reminders due + too much cash in hand */
  function dashboardBox() {
    const list = due(), out = [];
    if (list.length) out.push(`<div class="card" id="rm-box" style="border-left:4px solid #e0a100"><div class="card-head"><h3>📅 Reminders</h3><div class="spacer"></div><a href="#/yearend">All reminders →</a></div>${list.map(x => itemHTML(x)).join('')}</div>`);
    const lim = Number(S().cashAlert) || 0, cash = V.balances(today()).cash;
    if (lim && cash > lim && (can('accounts') || can('donate'))) out.push(`<div class="warnbox">💰 Cash in hand is <b>${inr(cash)}</b>, more than the limit of ${inr(lim)} set by the trust. Deposit the extra cash in the bank${can('accounts') ? ' and record it under Accounts → ⇄ Cash ↔ Bank' : ' (tell the accountant)'}.</div>`);
    return out.join('');
  }
  function wireDashboard(el, refresh) { const b = $('#rm-box'); if (b) wireButtons(b, refresh); }
  /** after sign-in: show the due reminders once a day */
  function loginPrompt() {
    const list = due(); if (!list.length) return;
    const k = `sgsmt-remind-${Store.session.username}-${today()}`;
    try { if (localStorage.getItem(k)) return; localStorage.setItem(k, '1'); } catch (e) { /* private mode */ }
    const m = U.modal(`<h3>📅 Important – please note</h3>${list.map(x => itemHTML(x)).join('')}<div class="row" style="justify-content:flex-end"><button class="btn primary" id="rm-ok">OK</button></div>`);
    wireButtons(m.root || $('#modal-body'), () => U.closeModal());
    $('#rm-ok').onclick = () => U.closeModal();
  }
  const count = () => { try { return due().length; } catch (e) { return 0; } };

  /** Year-end & reminders screen */
  function yearEnd(el) {
    const s = S(), admin = can('settings'), td = today(), curFy = fy(td), fyEnd = U.fyRange(curFy)[1];
    const cp = cashPlan(), list = due();
    const all = reminders().map(r => { const y = +td.slice(0, 4); let dt = iso(y, r.m, r.d); if (daysBetween(td, dt) < -30) dt = iso(y + 1, r.m, r.d); const dn = doneMap()[r.id + ':' + dt]; return { r, dt, dn }; }).sort((a, b) => a.dt.localeCompare(b.dt));
    el.innerHTML = `<h2>📅 Year-end &amp; Reminders</h2>
      <div class="kpis"><div class="kpi"><div class="label">Cash in hand today</div><div class="value">${inr(cp.cash)}</div></div>
        <div class="kpi"><div class="label">Cash to keep on 31 March</div><div class="value">${inr(cp.keep)}</div><div class="sub">decided by the trustees (Settings below)</div></div>
        <div class="kpi ${cp.deposit ? 'alert' : 'good'}"><div class="label">Extra cash to deposit before ${esc(fmtDate(fyEnd))}</div><div class="value">${inr(cp.deposit)}</div><div class="sub">${daysBetween(td, fyEnd)} days left in FY ${esc(curFy)}</div></div>
        <div class="kpi"><div class="label">Bank balance today</div><div class="value">${inr(V.balances(td).bank)}</div></div></div>
      <div class="card" id="ye-due"><h3>Due now</h3>${list.map(x => itemHTML(x)).join('') || '<p class="muted">Nothing due at the moment. Reminders appear here, on the dashboard and at sign-in, ahead of each date.</p>'}</div>
      <div class="card"><h3>All reminders</h3><div class="table-wrap"><table><thead><tr><th>Next date</th><th>Reminder</th><th>Starts</th><th>For</th><th>Status</th></tr></thead><tbody>
        ${all.map(({ r, dt, dn }) => `<tr><td class="nowrap">${esc(fmtDate(dt))}</td><td><b>${esc(r.title)}</b><br><span class="small muted">${esc(r.note || '')}</span></td><td class="nowrap">${Number(r.lead) || 30} days before</td><td>${r.who === 'cash' ? 'cashier + accountant' : 'accountant / admin'}</td>
          <td class="nowrap">${dn ? `<span class="badge ok">done ${esc(fmtDate(U.toISO(new Date(dn.at))))} · ${esc(dn.by)}</span>${can('accounts') ? ` <button class="btn sm" data-undo="${esc(r.id + ':' + dt)}">undo</button>` : ''}` : daysBetween(td, dt) <= (Number(r.lead) || 30) ? '<span class="badge warn">due</span>' : '<span class="muted small">upcoming</span>'}</td></tr>`).join('')}
      </tbody></table></div></div>
      ${admin ? `<div class="card"><h3>Settings</h3><form id="ye-form" class="grid g2">
        <label>Cash to keep in hand on 31 March (₹)<input type="number" name="yearEndCash" min="0" step="100" value="${esc(s.yearEndCash ?? 5000)}"></label>
        <label>Warn when cash in hand is more than (₹, 0 = off)<input type="number" name="cashAlert" min="0" step="1000" value="${esc(s.cashAlert ?? 50000)}"></label>
        <label>Cashier vouchers above this need approval (₹, 0 = never)<input type="number" name="expenseApprovalLimit" min="0" step="100" value="${esc(s.expenseApprovalLimit ?? 5000)}"></label>
        <label>Voucher prefix<input name="voucherPrefix" maxlength="10" value="${esc(vPrefix())}"></label>
        <label style="grid-column:1/-1">Reminders – one per line: <code>day-month | days ahead | who (cash / accounts) | title | note</code>
          <textarea name="rem" rows="8" style="font-family:monospace;font-size:12px">${esc(reminders().map(r => `${r.d}-${r.m} | ${r.lead} | ${r.who} | ${r.title} | ${r.note || ''}`).join('\n'))}</textarea></label>
        <div class="row" style="grid-column:1/-1;justify-content:flex-end"><button class="btn" type="button" id="ye-reset">Restore default reminders</button><button class="btn primary">Save</button></div></form></div>` : ''}`;
    wireButtons($('#ye-due'), () => yearEnd(el));
    el.querySelectorAll('[data-undo]').forEach(b => b.onclick = async () => { delete doneMap()[b.dataset.undo]; await Store.commit('REMINDER_UNDO', b.dataset.undo); yearEnd(el); });
    const f = $('#ye-form'); if (!f) return;
    $('#ye-reset').onclick = async () => { s.reminders = []; await Store.commit('SETTINGS_REMINDERS', 'restored defaults'); U.markClean(el); yearEnd(el); };
    f.onsubmit = async (e) => {
      e.preventDefault(); const x = U.formData(f), rem = [];
      for (const [i, line] of x.rem.split('\n').map(l => l.trim()).filter(Boolean).entries()) {
        const p = line.split('|').map(z => z.trim()), dm = (p[0] || '').match(/^(\d{1,2})[-/.](\d{1,2})$/);
        if (!dm || +dm[2] < 1 || +dm[2] > 12 || +dm[1] < 1 || +dm[1] > 31 || !p[3]) return toast(`Line ${i + 1}: write it as 31-3 | 31 | cash | title | note`, 'bad');
        const old = reminders().find(r => r.title === p[3]);
        rem.push({ id: old ? old.id : 'r-' + U.uid().slice(0, 8), d: +dm[1], m: +dm[2], lead: Math.min(120, Math.max(1, +p[1] || 30)), who: /cash/i.test(p[2]) ? 'cash' : 'accounts', title: p[3], note: p.slice(4).join(' | ') });
      }
      Object.assign(s, { yearEndCash: round2(x.yearEndCash), cashAlert: round2(x.cashAlert), expenseApprovalLimit: round2(x.expenseApprovalLimit), voucherPrefix: (x.voucherPrefix || 'PV').toUpperCase().replace(/[^A-Z0-9-]/g, '') || 'PV', reminders: rem });
      await Store.commit('SETTINGS_REMINDERS', `${rem.length} reminders · keep ₹${s.yearEndCash} on 31 March · cash alert ₹${s.cashAlert} · approval above ₹${s.expenseApprovalLimit}`);
      U.markClean(el); toast('Saved', 'ok'); App.navBadges(); yearEnd(el);
    };
  }

  return { heads, activeHeads, expenses, printVoucher, nextVoucher, report, KINDS, yearEnd, dashboardBox, wireDashboard, loginPrompt, due, count, DEFAULT_REMINDERS };
})();
