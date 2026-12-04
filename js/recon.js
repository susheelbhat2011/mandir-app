/*
 * Bank statement & Paytm report reconciliation ("tally").
 * Upload the file → map columns (auto-detected) → every line is matched against receipts and account entries:
 *   1. same reference (UTR / UPI / cheque no.) + same amount  → Matched automatically
 *   2. same amount within a few days                          → Suggested (confirm or reject)
 *   3. everything else                                        → Unmatched: create receipt / income / expense / contra, or ignore
 */
'use strict';
const Recon = (() => {
  const { $, esc, inr, fmtDate, today, sum, round2, toast, modal, ask } = U;
  const db = () => { const d = Store.db; if (!d.statements) d.statements = []; return d; };
  const can = (p) => App.can(p);
  const kpi = (label, value, sub = '', cls = '') => `<div class="kpi ${cls}"><div class="label">${esc(label)}</div><div class="value">${value}</div><div class="sub">${sub}</div></div>`;

  const FIELDS = [
    ['date', 'Date *', ['txn date', 'transaction date', 'tran date', 'date', 'value date', 'transaction_date', 'txn_date', 'created on', 'created_at', 'order date', 'payment date', 'date time', 'transaction date time']],
    ['desc', 'Description / narration', ['narration', 'description', 'particulars', 'transaction remarks', 'remarks', 'details', 'customer name', 'payer name', 'customer_name', 'payer_name', 'customer vpa', 'customer_vpa', 'payer vpa']],
    ['ref', 'Reference (UTR / cheque no.)', ['utr', 'utr no', 'utr number', 'rrn', 'bank rrn', 'bank_rrn', 'chq/ref no', 'chq./ref.no.', 'ref no', 'ref no./cheque no.', 'reference', 'reference no', 'cheque no', 'cheque number', 'chq no', 'bank_transaction_id', 'bank transaction id']],
    ['ref2', 'Second reference (txn / order id)', ['transaction id', 'transaction_id', 'txn id', 'txn_id', 'order id', 'order_id', 'payment id']],
    ['credit', 'Credit / deposit', ['deposit amt', 'deposit amt.', 'deposit', 'deposits', 'credit', 'credit amount', 'cr amount', 'credits']],
    ['debit', 'Debit / withdrawal', ['withdrawal amt', 'withdrawal amt.', 'withdrawal', 'withdrawals', 'debit', 'debit amount', 'dr amount', 'debits']],
    ['amount', 'Single amount column', ['amount', 'txn amount', 'transaction amount', 'transaction_amount', 'amount (rs.)', 'amount(inr)', 'amount (inr)', 'order amount', 'gross amount']],
    ['drcr', 'Dr / Cr column', ['dr/cr', 'cr/dr', 'dr / cr', 'type', 'transaction type', 'txn type', 'debit/credit']],
    ['status', 'Status (Paytm)', ['status', 'transaction status', 'txn status', 'payment status', 'order status']],
    ['fee', 'Commission / MDR', ['commission', 'mdr', 'charges', 'fee', 'fees', 'commission amount', 'pg charges']],
    ['gst', 'GST on commission', ['gst', 'gst amount', 'tax', 'service tax', 'igst']],
  ];
  const nrm = (h) => String(h || '').toLowerCase().replace(/[_]/g, ' ').replace(/\s+/g, ' ').replace(/[.]+$/, '').trim();
  const refNorm = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const money = (v) => { const s = String(v ?? '').replace(/[₹,\s]/g, ''); const neg = /^\(.*\)$/.test(s) || /^-/.test(s); const n = parseFloat(s.replace(/[^\d.]/g, '')); return isFinite(n) ? (neg ? -n : n) : 0; };

  function detectHeader(rows) {
    let best = -1, score = 0;
    const known = new Set(FIELDS.flatMap(f => f[2]));
    rows.slice(0, 40).forEach((r, i) => { const sc = r.filter(c => known.has(nrm(c))).length; if (sc > score) { score = sc; best = i; } });
    return score >= 2 ? best : 0;
  }
  function guessMap(head) {
    const m = {}; const h = head.map(nrm);
    for (const [k, , aliases] of FIELDS) { for (const a of aliases) { const i = h.indexOf(a); if (i >= 0 && !Object.values(m).includes(i)) { m[k] = i; break; } } }
    return m;
  }

  // ---------- candidates & matching ----------
  const recOf = (kind, id) => kind === 'donation' ? db().donations.find(d => d.id === id) : db().transactions.find(t => t.id === id);
  const isBankDon = (d) => !/^cash$/i.test(d.mode);
  function candidates(source, side) {
    const out = [];
    if (side === 'credit') {
      for (const d of db().donations) {
        if (d.status === 'void' || d.chequeStatus === 'bounced' || d.recon || !isBankDon(d)) continue;
        if (source === 'paytm' && /cheque|draft/i.test(d.mode)) continue;
        out.push({ kind: 'donation', id: d.id, date: d.date, amount: d.amount, refs: [d.upiRef, d.bankNote, d.chequeNo].filter(Boolean), cheque: /cheque|draft/i.test(d.mode), label: `Receipt ${d.receiptNo} · ${d.name} · ${d.mode}`, name: d.name });
      }
    }
    if (source === 'bank') {
      for (const t of db().transactions) {
        if (t.status === 'void' || t.recon) continue;
        const ok = side === 'credit' ? (t.type === 'income' && !/^cash$/i.test(t.mode)) || (t.type === 'contra' && t.direction !== 'b2c')
          : (t.type === 'expense' && !/^cash$/i.test(t.mode)) || (t.type === 'contra' && t.direction === 'b2c');
        if (ok) out.push({ kind: 'txn', id: t.id, date: t.date, amount: t.amount, refs: [t.reference].filter(Boolean), cheque: /cheque/i.test(t.mode), label: `${t.type === 'contra' ? 'Contra' : t.type === 'income' ? 'Income' : 'Expense'} · ${t.category} · ${t.description}`, name: t.party || '' });
      }
    }
    return out;
  }
  const dayDiff = (a, b) => Math.round((U.parseISO(a) - U.parseISO(b)) / 864e5);
  function link(line, c, stmt, auto) {
    line.status = 'matched'; line.auto = !!auto; line.link = { kind: c.kind, id: c.id }; delete line.suggest;
    const r = recOf(c.kind, c.id); r.recon = { src: stmt.source, stmt: stmt.id, line: line.id };
    if (c.kind === 'donation' && r.chequeStatus === 'pending') { r.chequeStatus = 'realized'; r.realizedOn = line.date; r.realizedByRecon = true; }
  }
  function unlink(line) {
    if (line.link) { const r = recOf(line.link.kind, line.link.id); if (r) { delete r.recon; if (r.realizedByRecon) { r.chequeStatus = 'pending'; delete r.realizedOn; delete r.realizedByRecon; } } }
    line.status = 'unmatched'; delete line.link; delete line.auto;
  }
  function autoMatch(stmt) {
    let auto = 0, sugg = 0;
    const open = stmt.lines.filter(l => l.status === 'unmatched' || l.status === 'probable');
    open.forEach(l => { l.status = 'unmatched'; delete l.suggest; });
    for (const side of ['credit', 'debit']) {
      const cands = candidates(stmt.source, side); const used = new Set();
      const lines = open.filter(l => (side === 'credit' ? l.credit : l.debit) > 0);
      // pass 1: reference + amount
      for (const l of lines) {
        const amt = side === 'credit' ? l.credit : l.debit; const text = refNorm(l.desc + ' ' + l.ref + ' ' + l.ref2); const lref = refNorm(l.ref).replace(/^0+/, ''), lref2 = refNorm(l.ref2);
        const c = cands.find(c => !used.has(c.id) && Math.abs(c.amount - amt) < 0.5 && c.refs.some(r => { const R = refNorm(r); if (!R) return false; if (c.cheque && /^\d+$/.test(R)) return lref === R.replace(/^0+/, '') || (R.length >= 6 && text.includes(R)); return R.length >= 6 && (text.includes(R) || lref === R || lref2 === R); }));
        if (c) { used.add(c.id); link(l, c, stmt, true); auto++; }
      }
      // pass 2: amount + date window
      for (const l of lines.filter(l => l.status === 'unmatched')) {
        const amt = side === 'credit' ? l.credit : l.debit; const text = (l.desc || '').toLowerCase();
        const opts = cands.filter(c => !used.has(c.id) && !(l.rejected || []).includes(c.id) && Math.abs(c.amount - amt) < 0.5 && (c.cheque ? dayDiff(l.date, c.date) >= -1 && dayDiff(l.date, c.date) <= 20 : Math.abs(dayDiff(l.date, c.date)) <= 4));
        if (!opts.length) continue;
        opts.sort((a, b) => { const na = a.name && text.includes(a.name.split(' ')[0].toLowerCase()) ? 0 : 1, nb = b.name && text.includes(b.name.split(' ')[0].toLowerCase()) ? 0 : 1; return na - nb || Math.abs(dayDiff(l.date, a.date)) - Math.abs(dayDiff(l.date, b.date)); });
        used.add(opts[0].id); l.status = 'probable'; l.suggest = { kind: opts[0].kind, id: opts[0].id }; sugg++;
      }
    }
    return { auto, sugg };
  }

  /** Called by the receipt / entry forms after creating a record from an unmatched line (caller commits). */
  function linkRecord(stmtId, lineId, kind, id) {
    const st = db().statements.find(s => s.id === stmtId); if (!st) return; const l = st.lines.find(x => x.id === lineId); if (!l) return;
    link(l, { kind, id }, st, false);
  }

  // ---------- screens ----------
  function view(el, params = {}) {
    if (!can('accounts')) return V.denied(el);
    if (params.open && db().statements.some(s => s.id === params.open)) return detail(el, params.open);
    const list = db().statements.slice().sort((a, b) => b.uploadedAt - a.uploadedAt);
    el.innerHTML = `<h2>Bank &amp; Paytm Reconciliation</h2>
      <div class="card"><h3>Upload a statement</h3>
        <div class="grid g3"><label>Type of file<select id="rc-src"><option value="bank">Bank statement (PNB / any bank – CSV or Excel)</option><option value="paytm">Paytm / UPI payment report (CSV or Excel)</option></select></label>
          <label>Account / name for this statement<input id="rc-name" placeholder="e.g. PNB A/c 4099… or Paytm" value="PNB ${esc((Store.db.settings.bankAc || '').slice(-4))}"></label>
          <label>File<input type="file" id="rc-file" accept=".csv,.xlsx,.xls"></label></div>
        <p class="small muted">Download the statement from net-banking (or the Paytm for Business app → Reports) as <b>Excel or CSV</b>. PDF cannot be read. The columns are detected automatically; you can correct them before processing.</p>
        <div id="rc-map"></div></div>
      <div class="card"><h3>Uploaded statements</h3><div class="table-wrap"><table><thead><tr><th>Uploaded</th><th>Type</th><th>Name / file</th><th>Period</th><th class="num">Lines</th><th class="num">Credits</th><th class="num">Debits</th><th>Tallied</th><th></th></tr></thead><tbody>
        ${list.map(s => { const done = s.lines.filter(l => l.status === 'matched' || l.status === 'ignored').length; const p = s.lines.length ? Math.round(done * 100 / s.lines.length) : 0; return `<tr><td class="nowrap">${esc(U.fmtDT(s.uploadedAt))}</td><td>${s.source === 'paytm' ? 'Paytm' : 'Bank'}</td><td>${esc(s.name)}<br><span class="small muted">${esc(s.file)}</span></td><td class="nowrap">${esc(fmtDate(s.from))} – ${esc(fmtDate(s.to))}</td><td class="num">${s.lines.length}</td><td class="num">${inr(sum(s.lines, l => l.credit))}</td><td class="num">${inr(sum(s.lines, l => l.debit))}</td>
          <td><span class="badge ${p === 100 ? 'ok' : p > 70 ? 'info' : 'warn'}">${p}%</span></td><td class="nowrap"><a class="btn sm primary" href="#/reconcile?open=${s.id}">Open</a> ${can('admin') ? `<button class="btn sm danger" data-del="${s.id}">Delete</button>` : ''}</td></tr>`; }).join('') || '<tr><td colspan="9" class="muted">Nothing uploaded yet.</td></tr>'}</tbody></table></div></div>`;
    $('#rc-src').onchange = () => { $('#rc-name').value = $('#rc-src').value === 'paytm' ? 'Paytm' : 'PNB ' + (Store.db.settings.bankAc || '').slice(-4); };
    $('#rc-file').onchange = async (e) => {
      const file = e.target.files[0]; if (!file) return;
      try { const rows = await V.readTable(file); mapping(rows, file.name, $('#rc-src').value, $('#rc-name').value.trim() || file.name); }
      catch (er) { toast(er.message, 'bad'); }
    };
    el.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      const s = db().statements.find(x => x.id === b.dataset.del);
      if (!(await ask('Delete statement', `Delete <b>${esc(s.name)}</b> (${s.lines.length} lines)? All matches made with it will be removed (receipts and entries stay).`, { danger: true, okText: 'Delete' }))) return;
      s.lines.forEach(unlink); db().statements.splice(db().statements.indexOf(s), 1);
      await Store.commit('RECON_DELETE', s.name + ' ' + s.file); view(el);
    });

    function mapping(rows, fileName, source, name) {
      if (rows.length < 2) return toast('No rows found in this file.', 'bad');
      let hi = detectHeader(rows);
      const draw = () => {
        const head = rows[hi] || []; const m = guessMap(head);
        const sel = (k) => `<select data-f="${k}"><option value="">—</option>${head.map((h, i) => `<option value="${i}" ${m[k] === i ? 'selected' : ''}>${esc(String(h).slice(0, 40) || 'Column ' + (i + 1))}</option>`).join('')}</select>`;
        $('#rc-map').innerHTML = `<h3>Check the columns</h3>
          <div class="row"><label>Heading row is row no.<input type="number" id="rc-hi" min="1" max="${rows.length}" value="${hi + 1}" style="max-width:90px"></label></div>
          <div class="grid g4">${FIELDS.map(([k, l]) => `<label>${esc(l)}${sel(k)}</label>`).join('')}</div>
          <p class="small muted">Use either <b>Credit + Debit</b> columns, or one <b>Amount</b> column (with a Dr/Cr column if the bank has one; a Paytm report's amount is treated as received).</p>
          <div class="table-wrap" style="max-height:220px"><table><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr>${rows.slice(hi + 1, hi + 6).map(r => `<tr>${head.map((_, i) => `<td class="small">${esc(r[i] instanceof Date ? U.toISO(r[i]) : r[i])}</td>`).join('')}</tr>`).join('')}</table></div>
          <div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn primary" id="rc-go">Process &amp; tally</button></div>`;
        $('#rc-hi').onchange = (e) => { hi = Math.max(0, Math.min(rows.length - 1, Number(e.target.value) - 1)); draw(); };
        $('#rc-go').onclick = () => process();
      };
      const process = async () => {
        const mp = {}; document.querySelectorAll('#rc-map [data-f]').forEach(s => { if (s.value !== '') mp[s.dataset.f] = Number(s.value); });
        if (mp.date === undefined) return toast('Choose the Date column.', 'bad');
        if (mp.credit === undefined && mp.debit === undefined && mp.amount === undefined) return toast('Choose Credit/Debit or Amount column.', 'bad');
        const g = (r, k) => mp[k] === undefined ? '' : r[mp[k]];
        const existing = new Set(db().statements.filter(s => s.source === source).flatMap(s => s.lines.map(l => l.sig)));
        const lines = []; let skipped = 0, dups = 0, failed = 0;
        for (const r of rows.slice(hi + 1)) {
          const date = U.parseAnyDate(g(r, 'date'));
          if (!date) { if (r.some(c => String(c).trim())) skipped++; continue; }
          if (mp.status !== undefined && source === 'paytm' && !/success|settled|complete|paid/i.test(String(g(r, 'status')))) { failed++; continue; }
          let credit = 0, debit = 0;
          if (mp.credit !== undefined || mp.debit !== undefined) { credit = Math.abs(money(g(r, 'credit'))); debit = Math.abs(money(g(r, 'debit'))); }
          else {
            const raw = String(g(r, 'amount')); const a = money(raw); const t = String(g(r, 'drcr')) + ' ' + raw;
            if (/\bdr\b|debit|withdraw/i.test(t) || (source === 'bank' && a < 0)) debit = Math.abs(a); else credit = Math.abs(a);
            if (source === 'paytm' && /refund/i.test(t)) { debit = Math.abs(a); credit = 0; }
          }
          credit = round2(credit); debit = round2(debit);
          if (!credit && !debit) { skipped++; continue; }
          const desc = String(g(r, 'desc') || '').trim(), ref = String(g(r, 'ref') || '').trim(), ref2 = String(g(r, 'ref2') || '').trim();
          const sig = [date, credit, debit, refNorm(ref), refNorm(ref2), refNorm(desc).slice(0, 40)].join('|');
          if (existing.has(sig) || lines.some(l => l.sig === sig)) { dups++; continue; }
          lines.push({ id: U.uid(), date, desc, ref, ref2, credit, debit, fee: round2(Math.abs(money(g(r, 'fee')))), gst: round2(Math.abs(money(g(r, 'gst')))), status: 'unmatched', sig });
        }
        if (!lines.length) return toast(`No new lines found (${dups} already uploaded earlier, ${skipped} without date/amount${failed ? ', ' + failed + ' not successful' : ''}).`, 'bad');
        const dates = lines.map(l => l.date).sort();
        const st = { id: U.uid(), source, name, file: fileName, uploadedAt: Date.now(), by: Store.session.username, from: dates[0], to: dates[dates.length - 1], lines, mapping: mp };
        db().statements.push(st);
        const r = autoMatch(st);
        await Store.commit('RECON_UPLOAD', `${source} ${fileName}: ${lines.length} lines, ${r.auto} auto-matched, ${r.sugg} suggested`);
        toast(`${lines.length} lines loaded · ${r.auto} matched · ${r.sugg} suggested${dups ? ' · ' + dups + ' duplicates skipped' : ''}${failed ? ' · ' + failed + ' failed txns skipped' : ''}`, 'ok');
        location.hash = '#/reconcile?open=' + st.id;
      };
      draw();
    }
  }

  let filterState = 'todo';
  function detail(el, id) {
    const st = db().statements.find(s => s.id === id);
    const render = () => {
      const L = st.lines; const by = (s) => L.filter(l => l.status === s);
      const matched = by('matched'), prob = by('probable'), un = by('unmatched'), ign = by('ignored');
      const amt = (arr) => sum(arr, l => l.credit + l.debit);
      const from = U.addDays(st.from, -3), to = st.to;
      const notInStmt = [...candidates(st.source, 'credit'), ...(st.source === 'bank' ? candidates(st.source, 'debit').map(c => ({ ...c, debit: true })) : [])].filter(c => c.date >= from && c.date <= to);
      const fees = sum(L, l => l.fee + l.gst);
      const pctDone = L.length ? Math.round((matched.length + ign.length) * 100 / L.length) : 0;
      el.innerHTML = `<div class="card-head"><a href="#/reconcile" class="btn">← All statements</a><h2 style="margin:0">${esc(st.name)}</h2><span class="muted">${st.source === 'paytm' ? 'Paytm report' : 'Bank statement'} · ${esc(fmtDate(st.from))} – ${esc(fmtDate(st.to))} · ${esc(st.file)}</span>
          <div class="spacer"></div><button class="btn" id="rd-auto">↻ Auto-match again</button><button class="btn" id="rd-csv">Export CSV</button></div>
        <div class="kpis">
          ${kpi('Tallied', pctDone + '%', `${matched.length + ign.length} of ${L.length} lines`, pctDone === 100 ? 'good' : '')}
          ${kpi('Credits in statement', inr(sum(L, l => l.credit)), `${L.filter(l => l.credit).length} lines`)}
          ${kpi('Debits in statement', inr(sum(L, l => l.debit)), `${L.filter(l => l.debit).length} lines`)}
          ${kpi('Matched', inr(amt(matched)), `${matched.length} lines (${matched.filter(l => l.auto).length} automatic)`, 'good')}
          ${kpi('Suggested – please confirm', inr(amt(prob)), `${prob.length} lines`, prob.length ? 'alert' : '')}
          ${kpi('In statement, not in books', inr(amt(un)), `${un.length} lines`, un.length ? 'alert' : 'good')}
          ${kpi('In books, not in statement', inr(sum(notInStmt, c => c.amount)), `${notInStmt.length} entries in this period`, notInStmt.length ? 'alert' : 'good')}
          ${fees ? kpi('Paytm commission + GST', inr(fees, 2), st.feesTxn ? 'Recorded as expense ✔' : 'Not yet recorded', st.feesTxn ? 'good' : 'alert') : ''}
        </div>
        ${fees && !st.feesTxn ? `<div class="warnbox">Paytm deducted <b>${inr(fees, 2)}</b> as commission/GST. <button class="btn sm primary" id="rd-fees">Record as “Bank Charges” expense</button></div>` : ''}
        <div class="card"><div class="toolbar">
          ${[['todo', `To do (${prob.length + un.length})`], ['probable', `Suggested (${prob.length})`], ['unmatched', `Unmatched (${un.length})`], ['matched', `Matched (${matched.length})`], ['ignored', `Ignored (${ign.length})`], ['all', `All (${L.length})`], ['books', `In books, not in statement (${notInStmt.length})`]]
            .map(([k, l]) => `<button class="btn ${filterState === k ? 'primary' : ''}" data-filter="${k}">${esc(l)}</button>`).join('')}
          <input id="rd-q" placeholder="Search narration / ref / amount" style="flex:1"></div>
          <div class="table-wrap" style="max-height:65vh"><table><thead id="rd-head"></thead><tbody id="rd-body"></tbody></table></div></div>`;
      const q = () => ($('#rd-q') ? $('#rd-q').value.trim().toLowerCase() : '');
      const body = () => {
        const qq = q();
        if (filterState === 'books') {
          $('#rd-head').innerHTML = '<tr><th>Date</th><th>Entry in books</th><th class="num">Amount</th><th>Likely reason</th></tr>';
          $('#rd-body').innerHTML = notInStmt.filter(c => !qq || c.label.toLowerCase().includes(qq) || String(c.amount).includes(qq)).sort((a, b) => a.date.localeCompare(b.date)).map(c => { const r = recOf(c.kind, c.id); return `<tr><td class="nowrap">${esc(fmtDate(c.date))}</td><td>${esc(c.label)}</td><td class="num">${c.debit ? '−' : ''}${inr(c.amount, 2)}</td>
            <td class="small">${c.cheque ? 'Cheque not yet cleared / deposited' : st.source === 'bank' && c.kind === 'donation' && /upi/i.test(c.label) ? 'May be inside a Paytm/UPI settlement – tally it with the Paytm report' : c.kind === 'txn' && r.type === 'contra' ? 'Deposit not yet credited' : 'Not found in this statement – check mode/date/amount'}</td></tr>`; }).join('') || '<tr><td colspan="4" class="muted">Everything in the books for this period appears in the statement.</td></tr>';
          return;
        }
        $('#rd-head').innerHTML = '<tr><th>Date</th><th>Narration / reference</th><th class="num">Credit</th><th class="num">Debit</th><th>Status</th><th>Matched with / action</th></tr>';
        const rows = L.filter(l => (filterState === 'all' || (filterState === 'todo' ? (l.status === 'probable' || l.status === 'unmatched') : l.status === filterState))
          && (!qq || (l.desc + ' ' + l.ref + ' ' + l.ref2 + ' ' + (l.credit || l.debit)).toLowerCase().includes(qq)));
        $('#rd-body').innerHTML = rows.map(l => {
          const target = l.link ? recOf(l.link.kind, l.link.id) : l.suggest ? recOf(l.suggest.kind, l.suggest.id) : null;
          const tdesc = target ? (target.receiptNo ? `Receipt ${esc(target.receiptNo)} · ${esc(target.name)} · ${esc(target.mode)} · ${esc(fmtDate(target.date))}` : `${esc(target.type)} · ${esc(target.category)} · ${esc(target.description)} · ${esc(fmtDate(target.date))}`) : '';
          const isCr = l.credit > 0; let act = '';
          if (l.status === 'matched') act = `✔ ${tdesc} <button class="btn sm" data-unlink="${l.id}">Unlink</button>`;
          else if (l.status === 'probable') act = `<span class="small">Suggested: ${tdesc}</span><br><button class="btn sm primary" data-confirm="${l.id}">✔ Confirm</button> <button class="btn sm" data-reject="${l.id}">Not this</button>`;
          else if (l.status === 'ignored') act = `<span class="small muted">${esc(l.ignoreReason || '')}</span> <button class="btn sm" data-unignore="${l.id}">Undo</button>`;
          else act = `<button class="btn sm" data-find="${l.id}">🔍 Find</button> ` + (isCr
            ? `${can('donate') ? `<button class="btn sm primary" data-receipt="${l.id}">+ Receipt</button> ` : ''}<button class="btn sm" data-income="${l.id}">+ Income</button> ${st.source === 'bank' ? `<button class="btn sm" data-contra="${l.id}" title="Cash deposited into bank">Cash deposit</button> ` : ''}${st.source === 'bank' && /paytm|one97|settlement|razorpay|phonepe/i.test(l.desc) ? `<button class="btn sm" data-settle="${l.id}">Paytm settlement</button> ` : ''}`
            : `<button class="btn sm primary" data-expense="${l.id}">+ Expense</button> ${st.source === 'bank' ? `<button class="btn sm" data-withdraw="${l.id}" title="Cash withdrawn">Cash withdrawal</button> ` : ''}`) + `<button class="btn sm ghost" data-ignore="${l.id}">Ignore</button>`;
          const badge = { matched: '<span class="badge ok">Matched</span>', probable: '<span class="badge warn">Suggested</span>', unmatched: '<span class="badge bad">Unmatched</span>', ignored: '<span class="badge">Ignored</span>' }[l.status];
          return `<tr><td class="nowrap">${esc(fmtDate(l.date))}</td><td class="small" style="max-width:320px;word-break:break-word">${esc(l.desc)}${l.ref ? '<br><b>Ref:</b> ' + esc(l.ref) : ''}${l.ref2 ? ' · ' + esc(l.ref2) : ''}</td>
            <td class="num">${l.credit ? inr(l.credit, 2) : ''}</td><td class="num">${l.debit ? inr(l.debit, 2) : ''}</td><td>${badge}</td><td>${act}</td></tr>`;
        }).join('') || '<tr><td colspan="6" class="muted">Nothing here. 🎉</td></tr>';
      };
      body();
      el.querySelectorAll('[data-filter]').forEach(b => b.onclick = () => { filterState = b.dataset.filter; render(); });
      $('#rd-q').oninput = U.debounce(body, 150);
      $('#rd-auto').onclick = async () => { const r = autoMatch(st); await Store.commit('RECON_AUTOMATCH', `${st.name}: ${r.auto} matched, ${r.sugg} suggested`); toast(`${r.auto} matched · ${r.sugg} suggested`, 'ok'); render(); };
      $('#rd-csv').onclick = () => U.download(`tally_${st.name.replace(/\W+/g, '_')}_${today()}.csv`, U.toCSV([['Date', 'Narration', 'Reference', 'Ref 2', 'Credit', 'Debit', 'Status', 'Matched with', 'Note'],
        ...L.map(l => { const t = l.link ? recOf(l.link.kind, l.link.id) : null; return [fmtDate(l.date), l.desc, l.ref, l.ref2, l.credit || '', l.debit || '', l.status, t ? (t.receiptNo || t.description) : '', l.ignoreReason || '']; })]));
      $('#rd-fees') && ($('#rd-fees').onclick = () => V.txnForm('expense', async (t) => { st.feesTxn = t.id; await Store.commit('RECON_FEES', st.name); render(); },
        { category: Store.db.settings.expenseCategories.includes('Bank Charges') ? 'Bank Charges' : undefined, amount: round2(fees), description: `Paytm commission & GST ${fmtDate(st.from)} – ${fmtDate(st.to)}`, mode: 'Bank Transfer (NEFT/RTGS/IMPS)' }));
      $('#rd-body').onclick = async (e) => {
        const b = e.target.closest('button'); if (!b) return; const ds = b.dataset; const lid = Object.values(ds)[0]; const l = st.lines.find(x => x.id === lid); if (!l) return;
        const amt = l.credit || l.debit; const pre = { date: l.date > today() ? today() : l.date, amount: amt, reference: l.ref || l.ref2, description: (l.desc || '').slice(0, 150), link: { stmt: st.id, line: l.id }, source: 'reconcile' };
        if (ds.unlink) { unlink(l); await Store.commit('RECON_UNLINK', `${st.name} ${l.date} ${amt}`); render(); }
        if (ds.confirm) { const c = l.suggest; link(l, c, st, false); await Store.commit('RECON_CONFIRM', `${st.name} ${l.date} ${amt}`); render(); }
        if (ds.reject) { (l.rejected = l.rejected || []).push(l.suggest.id); delete l.suggest; l.status = 'unmatched'; await Store.commit('RECON_REJECT', `${st.name} ${l.date} ${amt}`); render(); }
        if (ds.unignore) { l.status = 'unmatched'; delete l.ignoreReason; await Store.commit('RECON_UNIGNORE', `${st.name} ${l.date} ${amt}`); render(); }
        if (ds.ignore) { const r = await ask('Ignore this line', `${esc(fmtDate(l.date))} · ${inr(amt, 2)} · ${esc(l.desc)}`, { input: 'Reason (e.g. opening balance, bank error reversed)', okText: 'Ignore' }); if (!r) return; l.status = 'ignored'; l.ignoreReason = r; await Store.commit('RECON_IGNORE', `${st.name} ${l.date} ${amt} – ${r}`); render(); }
        if (ds.settle) { l.status = 'ignored'; l.ignoreReason = 'Paytm/UPI settlement – individual payments tallied with the Paytm report'; await Store.commit('RECON_SETTLEMENT', `${st.name} ${l.date} ${amt}`); render(); }
        if (ds.receipt) { const p = new URLSearchParams({ amount: amt, date: pre.date, mode: st.source === 'paytm' ? 'UPI' : /upi/i.test(l.desc) ? 'UPI' : 'Bank Transfer (NEFT/RTGS/IMPS)', ref: l.ref || l.ref2 || '', stmt: st.id, line: l.id }); location.hash = '#/donate?' + p.toString(); }
        if (ds.income) V.txnForm('income', () => render(), { ...pre, mode: 'Bank Transfer (NEFT/RTGS/IMPS)' });
        if (ds.expense) V.txnForm('expense', () => render(), { ...pre, mode: 'Bank Transfer (NEFT/RTGS/IMPS)' });
        if (ds.contra) V.txnForm('contra', () => render(), { ...pre, direction: 'c2b', description: 'Cash deposited in bank' });
        if (ds.withdraw) V.txnForm('contra', () => render(), { ...pre, direction: 'b2c', description: 'Cash withdrawn from bank' });
        if (ds.find) findDialog(st, l, render);
      };
    };
    render();
  }

  function findDialog(st, l, done) {
    const side = l.credit ? 'credit' : 'debit', amt = l.credit || l.debit;
    const all = candidates(st.source, side);
    const draw = (q) => {
      q = (q || '').toLowerCase();
      const list = all.filter(c => !q || c.label.toLowerCase().includes(q) || String(c.amount).includes(q))
        .sort((a, b) => (Math.abs(a.amount - amt) < 0.5 ? 0 : 1) - (Math.abs(b.amount - amt) < 0.5 ? 0 : 1) || Math.abs(dayDiff(l.date, a.date)) - Math.abs(dayDiff(l.date, b.date))).slice(0, 60);
      $('#fd-list').innerHTML = list.map(c => `<tr><td class="nowrap">${esc(fmtDate(c.date))}</td><td>${esc(c.label)}</td><td class="num">${Math.abs(c.amount - amt) < 0.5 ? '<b>' + inr(c.amount, 2) + '</b>' : inr(c.amount, 2)}</td><td><button class="btn sm primary" data-pick="${c.kind}|${c.id}">Link</button></td></tr>`).join('') || '<tr><td colspan="4" class="muted">No unreconciled entries found.</td></tr>';
    };
    const m = modal(`<h3>Find the matching entry</h3><p class="small">${esc(fmtDate(l.date))} · <b>${inr(amt, 2)}</b> ${side} · ${esc(l.desc)}</p>
      <input id="fd-q" placeholder="Search name / receipt / amount"><div class="table-wrap" style="max-height:50vh;margin-top:8px"><table><tbody id="fd-list"></tbody></table></div>`, { wide: true });
    draw(); $('#fd-q').oninput = (e) => draw(e.target.value);
    $('#fd-list').onclick = async (e) => {
      const p = e.target.dataset.pick; if (!p) return; const [kind, id] = p.split('|'); const c = all.find(x => x.id === id);
      if (Math.abs(c.amount - amt) >= 0.5 && !(await ask('Amounts differ', `Statement ${inr(amt, 2)} vs entry ${inr(c.amount, 2)}. Link anyway?`))) return;
      link(l, { kind, id }, st, false); await Store.commit('RECON_MANUAL', `${st.name} ${l.date} ${amt} → ${c.label}`); U.closeModal(); done();
    };
    return m;
  }

  return { view, linkRecord, autoMatch };
})();
