/*
 * Categorise payments: entries posted from bank / Paytm statements whose category was only a guess
 * are queued here ("needs your category"), grouped by payee. Choosing a category updates every entry
 * of that payee and is remembered for future statements. Any payee can be re-categorised later.
 */
'use strict';
const Categorise = (() => {
  const { $, esc, inr, fmtDate, toast, ask, sum, round2 } = U;
  const db = () => Store.db, S = () => Store.db.settings;
  const can = (p) => App.can(p);
  const normPayee = (p) => String(p || '').toUpperCase().replace(/[^A-Z0-9@.]+/g, ' ').trim();
  const payeeKey = (t) => normPayee(t.party) || normPayee(String(t.description || '').slice(0, 30));
  const live = () => db().transactions.filter(t => t.status !== 'void' && (t.type === 'income' || t.type === 'expense'));
  const pending = () => live().filter(t => t.review);
  const count = () => (Store.db ? pending().length : 0);

  /** Set the category of all (non-void) entries of a payee + remember it. */
  function applyToPayee(type, key, category, note) {
    const s = S(); s.payeeRules = s.payeeRules || {}; s.payeeNotes = s.payeeNotes || {};
    s.payeeRules[type + '|' + key] = type + ':' + category;
    if (note !== undefined) { if (note) s.payeeNotes[key] = note; else delete s.payeeNotes[key]; }
    const list = live().filter(t => t.type === type && payeeKey(t) === key);
    list.forEach(t => { t.category = category; delete t.review; });
    const cats = type === 'income' ? s.incomeCategories : s.expenseCategories; if (!cats.includes(category)) cats.push(category);
    return list.length;
  }

  function groups(list) {
    const g = {};
    for (const t of list) {
      const k = t.type + '|' + payeeKey(t);
      const o = g[k] || (g[k] = { type: t.type, key: payeeKey(t), payee: t.party || t.description.slice(0, 30), items: [], cats: {} });
      o.items.push(t); o.cats[t.category] = (o.cats[t.category] || 0) + 1;
    }
    return Object.values(g).map(o => ({ ...o, total: round2(sum(o.items, t => t.amount)), cat: Object.entries(o.cats).sort((a, b) => b[1] - a[1])[0][0],
      from: o.items.reduce((a, t) => t.date < a ? t.date : a, '9999'), to: o.items.reduce((a, t) => t.date > a ? t.date : a, '') })).sort((a, b) => b.total - a.total);
  }
  const catOpts = (type, sel) => (type === 'income' ? S().incomeCategories : S().expenseCategories).map(c => `<option ${c === sel ? 'selected' : ''}>${esc(c)}</option>`).join('') + '<option value="__new">+ New category…</option>';

  function view(el, params = {}) {
    if (!can('accounts')) return V.denied(el);
    const tab = params.tab === 'all' ? 'all' : 'review';
    const P = groups(pending());
    const A = groups(live().filter(t => t.source === 'statement' || t.party));
    const notes = S().payeeNotes || {};
    const rows = tab === 'review' ? P : A;
    el.innerHTML = `<div class="card-head"><h2>Categorise Payments</h2><span class="muted">Bank / Paytm entries by payee</span></div>
      <div class="toolbar"><a class="btn ${tab === 'review' ? 'primary' : ''}" href="#/categorise">Needs your category (${P.length} payee${P.length === 1 ? '' : 's'} · ${pending().length} entries)</a>
        <a class="btn ${tab === 'all' ? 'primary' : ''}" href="#/categorise?tab=all">All payees (${A.length})</a>
        <input id="cg-q" placeholder="Search payee / narration" style="max-width:260px"></div>
      ${tab === 'review' ? (P.length ? `<div class="warnbox">These payments were put under a <b>guessed</b> category (e.g. “Other Expense”). Tell the app what each payee is – the category is applied to <b>all</b> their entries and remembered for future statements. Add a note such as “Pandit” or “Gardener” to recognise them later.</div>`
        : '<div class="card"><p>✔ Nothing to review – every statement entry has a confirmed category. You can still change any payee under <a href="#/categorise?tab=all">All payees</a>, or edit a single entry in <a href="#/accounts">Accounts</a>.</p></div>') : '<p class="small muted">Change the category of any payee here; all their entries (past and future) follow. To change just one entry, use Edit in Accounts.</p>'}
      ${rows.length ? `<div class="card"><div class="table-wrap"><table><thead><tr><th>Payee</th><th>Type</th><th class="num">Entries</th><th class="num">Total</th><th>Period</th><th>Category</th><th>Note (who / what)</th><th></th></tr></thead><tbody id="cg-body">
        ${rows.map((g, i) => `<tr data-i="${i}" data-text="${esc((g.payee + ' ' + g.items.map(t => t.description).join(' ')).toLowerCase())}">
          <td style="max-width:300px"><b>${esc(g.payee)}</b>${notes[g.key] ? ' <span class="badge info">' + esc(notes[g.key]) + '</span>' : ''}<br><span class="small muted" style="word-break:break-all" title="${esc(g.items[0].description)}">${esc(g.items[0].description.slice(0, 60))}</span></td>
          <td>${g.type === 'income' ? '<span class="badge ok">Received</span>' : '<span class="badge warn">Paid</span>'}</td><td class="num">${g.items.length}</td><td class="num">${inr(g.total, 2)}</td>
          <td class="small nowrap">${esc(fmtDate(g.from))}${g.from !== g.to ? '<br>to ' + esc(fmtDate(g.to)) : ''}</td>
          <td><select data-cat="${i}" style="min-width:150px;max-width:200px">${catOpts(g.type, g.cat)}</select>${Object.keys(g.cats).length > 1 ? '<br><span class="small muted">mixed: ' + Object.entries(g.cats).map(([c, n]) => esc(c) + ' ×' + n).join(', ') + '</span>' : ''}</td>
          <td><input data-note="${i}" value="${esc(notes[g.key] || '')}" placeholder="e.g. Pandit, Mason" maxlength="60" style="width:130px"></td>
          <td class="nowrap"><button class="btn sm primary" data-apply="${i}">${tab === 'review' ? 'Confirm' : 'Apply'}</button> <button class="btn sm" data-show="${i}">Entries</button></td></tr>`).join('')}
        </tbody></table></div>${tab === 'review' && P.length > 1 ? '<div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn" id="cg-all">Confirm all as shown</button></div>' : ''}</div>` : ''}`;
    $('#cg-q').oninput = (e) => { const q = e.target.value.toLowerCase(); el.querySelectorAll('[data-text]').forEach(tr => { tr.style.display = !q || tr.dataset.text.includes(q) ? '' : 'none'; }); };
    const body = $('#cg-body'); if (!body) return;
    body.onchange = async (e) => {
      const i = e.target.dataset.cat; if (i === undefined || e.target.value !== '__new') return;
      const g = rows[i]; const name = await ask('New category', `New ${g.type} category for <b>${esc(g.payee)}</b>:`, { input: 'Category name', okText: 'Add' });
      if (!name) { e.target.value = g.cat; return; }
      const cats = g.type === 'income' ? S().incomeCategories : S().expenseCategories; if (!cats.includes(name)) cats.push(name);
      e.target.innerHTML = catOpts(g.type, name);
    };
    const confirm1 = (i) => { const g = rows[i]; const cat = body.querySelector(`[data-cat="${i}"]`).value; if (cat === '__new') return 0; return applyToPayee(g.type, g.key, cat, body.querySelector(`[data-note="${i}"]`).value.trim()); };
    body.onclick = async (e) => {
      const t = e.target;
      if (t.dataset.apply !== undefined) {
        const g = rows[t.dataset.apply]; const n = confirm1(t.dataset.apply); if (!n) return;
        await Store.commit('CATEGORISE', `${g.type} ${g.key} → ${body.querySelector(`[data-cat="${t.dataset.apply}"]`).value} (${n} entries)`);
        toast(`${n} entr${n === 1 ? 'y' : 'ies'} of ${g.payee} updated`, 'ok'); App.navBadges(); view(el, params);
      }
      if (t.dataset.show !== undefined) {
        const g = rows[t.dataset.show];
        U.modal(`<h3>${esc(g.payee)} – ${g.items.length} entries</h3><div class="table-wrap" style="max-height:60vh"><table><thead><tr><th>Date</th><th>Narration</th><th>Category</th><th class="num">Amount</th></tr></thead><tbody>
          ${g.items.slice().sort((a, b) => a.date.localeCompare(b.date)).map(x => `<tr><td class="nowrap">${esc(fmtDate(x.date))}</td><td class="small">${esc(x.description)}</td><td>${esc(x.category)}${x.review ? ' <span class="badge warn">?</span>' : ''}</td><td class="num">${inr(x.amount, 2)}</td></tr>`).join('')}</tbody></table></div>`, { wide: true });
      }
    };
    $('#cg-all') && ($('#cg-all').onclick = async () => {
      if (!(await ask('Confirm all', `Confirm the categories shown for all ${rows.length} payees?`, { okText: 'Confirm all' }))) return;
      let n = 0; rows.forEach((g, i) => { n += confirm1(i); });
      await Store.commit('CATEGORISE_ALL', `${rows.length} payees, ${n} entries`); toast(`${n} entries confirmed`, 'ok'); App.navBadges(); view(el, params);
    });
  }

  /** Edit one account entry (category / description / payee), optionally for all entries of the payee. */
  function editEntry(t, done) {
    const s = S(), key = payeeKey(t);
    const gated = !t.review && Approvals.needed();
    const same = live().filter(x => x.id !== t.id && x.type === t.type && key && payeeKey(x) === key);
    const m = U.modal(`<h3>Edit ${esc(t.type)} entry</h3><p class="small">${esc(fmtDate(t.date))} · <b>${inr(t.amount, 2)}</b> · ${esc(t.mode || '')} ${t.reference ? '· Ref ' + esc(t.reference) : ''}</p>
      <form id="ed-form"><label>Category<select name="category">${catOpts(t.type, t.category)}</select></label>
      <label id="ed-newl" style="display:none">New category name<input name="newcat" maxlength="60"></label>
      <label>Description<input name="description" value="${esc(t.description)}" maxlength="200"></label>
      <label>Paid to / received from<input name="party" value="${esc(t.party || '')}" maxlength="80"></label>
      ${gated ? '<p class="warnbox small">This entry is already confirmed, so the change is <b>sent for approval</b> and made once an administrator approves it.</p>' : ''}
      ${same.length && !gated ? `<label style="font-weight:400"><input type="checkbox" name="all" checked style="width:auto"> Apply this category to all <b>${same.length + 1}</b> entries of <b>${esc(t.party || key)}</b> and remember it for future statements</label>` : ''}
      <p class="small muted">Amount, date and mode cannot be edited (void the entry and enter it again instead) – this keeps the bank tally intact.</p>
      <div class="row" style="justify-content:flex-end"><button class="btn primary">Save</button></div></form>`);
    const f = $('#ed-form');
    f.category.onchange = () => { const nw = f.category.value === '__new'; $('#ed-newl').style.display = nw ? '' : 'none'; if (nw) f.newcat.focus(); };
    f.onsubmit = async (e) => {
      e.preventDefault(); let cat = f.category.value;
      if (cat === '__new') {
        cat = f.newcat.value.trim(); if (!cat) return toast('Type the new category name.', 'bad');
        const cats = t.type === 'income' ? s.incomeCategories : s.expenseCategories; if (!cats.includes(cat)) cats.push(cat);
      }
      const before = `${t.category} | ${t.description} | ${t.party || ''}`;
      if (gated) {
        const p = {}; const nv = { category: cat, description: f.description.value.trim() || t.description, party: f.party.value.trim() };
        for (const k of Object.keys(nv)) if (String(t[k] ?? '') !== String(nv[k])) p[k] = nv[k];
        if (!Object.keys(p).length) { U.closeModal(); return toast('Nothing was changed', 'ok'); }
        Object.assign(p, { editedBy: Store.session.username, editedAt: Date.now() });
        const r = await Approvals.request({ kind: 'txn-edit', title: `Change ${t.type} entry ${inr(t.amount, 2)} of ${fmtDate(t.date)}`, action: 'TXN_EDIT', details: `${t.type} ${t.amount} ${t.date}: ${before} → ${nv.category} | ${nv.description} | ${nv.party}`,
          changes: [{ list: 'transactions', id: t.id, label: `${t.type} ${inr(t.amount, 2)} on ${fmtDate(t.date)} (${t.description})`, patch: p }] });
        if (r) { U.closeModal(); if (r === 'applied') toast('Entry updated', 'ok'); App.navBadges(); done(); }
        return;
      }
      t.description = f.description.value.trim() || t.description; t.party = f.party.value.trim();
      let n = 1;
      if (f.all && f.all.checked) n = applyToPayee(t.type, key, cat);
      else { t.category = cat; delete t.review; }
      t.editedBy = Store.session.username; t.editedAt = Date.now();
      await Store.commit('TXN_EDIT', `${t.type} ${t.amount} ${t.date}: ${before} → ${t.category} | ${t.description} | ${t.party}${n > 1 ? ` (+${n - 1} entries of same payee)` : ''}`);
      m.close ? m.close() : U.closeModal(); toast(n > 1 ? `${n} entries updated` : 'Entry updated', 'ok'); App.navBadges(); done();
    };
  }

  return { view, editEntry, count, pending, applyToPayee, payeeKey };
})();
