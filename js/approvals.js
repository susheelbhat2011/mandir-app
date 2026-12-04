/*
 * Approval of changes (maker–checker).
 * Changing or cancelling something already saved – a receipt, a cheque, an accounts entry, a booking, a devotee –
 * does not happen straight away: it becomes a request that an administrator (other than the person asking) approves.
 * Only then is the change made. Requests sync to all devices with the cloud copy and are kept as a permanent record.
 *
 * A request holds one or more changes: { list, id, label, op: 'patch' | 'delete', before: {...}, patch: {...} }.
 * When approved, every record must still look exactly as it did when the request was made ("before");
 * otherwise the request is refused, so nobody approves a change to something that has moved on since.
 */
'use strict';
const Approvals = (() => {
  const { $, esc, toast, ask, fmtDate, inr } = U;
  const db = () => Store.db;
  const J = (x) => JSON.stringify(x === undefined ? null : x);
  const me = () => Store.session || {};
  const list = () => db().approvals || (db().approvals = []);
  const admins = () => (db().users || []).filter(u => u.active !== false && u.role === 'admin');
  const isApprover = () => me().role === 'admin';
  const mode = () => db().settings.approvalMode || 'all'; // all: everyone's changes · others: administrators' own changes go through

  const FIELD = { status: 'Status', voidReason: 'Reason', chequeStatus: 'Cheque status', bounceReason: 'Bank remark', category: 'Category', description: 'Description', party: 'Paid to / received from',
    resourceId: 'Venue / puja', date: 'Date', slot: 'Time', rate: 'Rate', discount: 'Discount', advance: 'Advance', addons: 'Add-ons', name: 'Name', email: 'Email', address: 'Address', occasion: 'Occasion', guests: 'Guests', notes: 'Notes',
    title: 'Title', firstName: 'First name', lastName: 'Last name', addr1: 'Address line 1', addr2: 'Address line 2', city: 'City', state: 'State', pin: 'Postal code', pan: 'PAN', type: 'Type', memberNo: 'Member No.', dob: 'Date of birth', waMobile: 'WhatsApp no.',
    cancelReason: 'Reason', review: 'Needs review' };
  const HIDDEN = /^(voidBy|voidAt|cancelledBy|cancelledAt|updatedAt|updatedBy|editedBy|editedAt|approvedBy|approvalId)$/;
  const show = (k, v) => {
    if (v === undefined || v === null || v === '') return '—';
    if (k === 'resourceId') { const r = (db().resources || []).find(x => x.id === v); return r ? r.name : v; }
    if (k === 'addons') return (v || []).map(a => a.name || a).join(', ') || '—';
    if (k === 'date' || k === 'dob') return fmtDate(v);
    if (['rate', 'discount', 'advance'].includes(k)) return inr(v);
    if (k === 'status' && v === 'void') return 'CANCELLED / VOID';
    return String(v);
  };

  /** does this user's change need someone else's approval? */
  function needed() {
    if (mode() === 'others' && isApprover()) return false;
    // the only administrator cannot wait for a second one – their own changes go through (and are logged as such)
    if (isApprover() && !admins().some(a => a.id !== me().userId)) return false;
    return true;
  }
  const pendingFor = (lst, id) => list().find(r => r.status === 'pending' && r.changes.some(c => c.list === lst && c.id === id));
  const pendingCount = () => list().filter(r => r.status === 'pending' && isApprover() && r.reqById !== me().userId).length;
  const badge = (lst, id) => pendingFor(lst, id) ? ' <a class="badge warn" href="#/approvals" title="A change to this is waiting for approval">⏳ approval pending</a>' : '';

  function applyChanges(changes, approvalId) {
    // all-or-nothing: check every record first
    for (const c of changes) {
      const arr = db()[c.list] || []; const rec = arr.find(x => x.id === c.id);
      if (!rec) throw new Error(`${c.label}: the record no longer exists.`);
      for (const k of Object.keys(c.before || {})) if (J(rec[k]) !== J(c.before[k])) throw new Error(`${c.label} was changed after this request was made (${FIELD[k] || k}). Reject it and ask again if still needed.`);
    }
    if (changes.some(c => c.check)) for (const c of changes) if (c.check === 'booking') {
      const b = { ...db().bookings.find(x => x.id === c.id), ...c.patch };
      const cf = Bookings.conflict(b.resourceId, b.date, b.slot, b.id); if (cf && b.status !== 'cancelled') throw new Error(`${c.label}: not available any more – ${cf}`);
    }
    for (const c of changes) {
      const arr = db()[c.list]; const i = arr.findIndex(x => x.id === c.id);
      if (c.op === 'delete') arr.splice(i, 1);
      else { for (const [k, v] of Object.entries(c.patch)) { if (v === undefined) delete arr[i][k]; else arr[i][k] = v; } if (approvalId) arr[i].approvalId = approvalId; }
      if (c.list === 'transactions' && c.patch && c.patch.category) { const s = db().settings, t = arr[i]; const cats = t && t.type === 'income' ? s.incomeCategories : s.expenseCategories; if (t && cats && !cats.includes(c.patch.category)) cats.push(c.patch.category); }
    }
  }

  /**
   * Ask for a change. o = { kind, title, reason, changes: [{ list, id, label, op, patch, check }], action, details }
   * Returns 'applied' (made now), 'requested' (waiting for approval) or null (not made).
   */
  async function request(o) {
    for (const c of o.changes) {
      const p = pendingFor(c.list, c.id); if (p) { toast(`${c.label} already has a change waiting for approval (${p.title}).`, 'bad'); return null; }
      const rec = (db()[c.list] || []).find(x => x.id === c.id); if (!rec) { toast(c.label + ' not found', 'bad'); return null; }
      c.before = {}; for (const k of Object.keys(c.op === 'delete' ? rec : c.patch)) c.before[k] = rec[k] === undefined ? null : JSON.parse(J(rec[k]));
      if (c.op !== 'delete') for (const k of Object.keys(c.patch)) if (c.patch[k] === undefined) c.patch[k] = null;
    }
    if (!needed()) {
      try { applyChanges(o.changes); } catch (e) { toast(e.message, 'bad'); return null; }
      await Store.commit(o.action, o.details + (isApprover() && admins().length < 2 ? ' · made directly (only one administrator)' : ''));
      return 'applied';
    }
    const r = { id: U.uid(), kind: o.kind, title: o.title, reason: o.reason || '', changes: o.changes, status: 'pending', action: o.action, details: o.details,
      reqBy: me().username, reqByName: me().name, reqById: me().userId, reqAt: Date.now() };
    list().push(r);
    await Store.commit('APPROVAL_REQUEST', `${o.title}${o.reason ? ' – ' + o.reason : ''}`);
    toast('Sent for approval – the change is made once an administrator approves it.', 'ok');
    App.navBadges();
    return 'requested';
  }

  async function decide(r, ok) {
    if (r.status !== 'pending') return;
    if (!isApprover()) return toast('Only an administrator can approve changes.', 'bad');
    if (r.reqById === me().userId) return toast('Someone else has to approve your own request.', 'bad');
    if (ok) {
      if (!(await ask('Approve change', `<b>${esc(r.title)}</b><br>Requested by ${esc(r.reqByName || r.reqBy)}. The change will be made now.`, { okText: 'Approve' }))) return;
      try { applyChanges(r.changes, r.id); } catch (e) { r.status = 'failed'; r.decision = e.message; r.decidedBy = me().username; r.decidedByName = me().name; r.decidedAt = Date.now(); await Store.commit('APPROVAL_FAILED', r.title + ' – ' + e.message); return toast(e.message, 'bad'); }
      r.status = 'approved'; r.decidedBy = me().username; r.decidedByName = me().name; r.decidedAt = Date.now();
      await Store.commit(r.action, `${r.details} · approved by ${me().name} (requested by ${r.reqByName || r.reqBy})`);
      toast('Approved – the change is made', 'ok');
    } else {
      const why = await ask('Reject change', `<b>${esc(r.title)}</b><br>Requested by ${esc(r.reqByName || r.reqBy)}. Nothing will be changed.`, { input: 'Reason for rejecting', danger: true, okText: 'Reject' });
      if (!why) return;
      r.status = 'rejected'; r.decision = why; r.decidedBy = me().username; r.decidedByName = me().name; r.decidedAt = Date.now();
      await Store.commit('APPROVAL_REJECT', r.title + ' – ' + why);
      toast('Rejected', 'ok');
    }
    App.navBadges();
  }
  async function withdraw(r) {
    if (r.status !== 'pending' || r.reqById !== me().userId) return;
    r.status = 'withdrawn'; r.decidedAt = Date.now(); r.decidedBy = me().username; r.decidedByName = me().name;
    await Store.commit('APPROVAL_WITHDRAW', r.title); App.navBadges();
  }

  function diff(r) {
    return r.changes.map(c => `<div class="small" style="margin:4px 0"><b>${esc(c.label)}</b>${c.op === 'delete' ? ' – <span class="error">delete this record</span>' :
      `<table class="small" style="margin-top:2px"><tr><th>Field</th><th>Now</th><th>After approval</th></tr>${Object.keys(c.patch).filter(k => !HIDDEN.test(k)).map(k =>
        `<tr><td>${esc(FIELD[k] || k)}</td><td>${esc(show(k, c.before[k]))}</td><td><b>${esc(show(k, c.patch[k]))}</b></td></tr>`).join('')}</table>`}</div>`).join('');
  }
  const ST = { pending: ['⏳ Waiting', 'warn'], approved: ['✔ Approved', 'ok'], rejected: ['✖ Rejected', 'bad'], withdrawn: ['Withdrawn', ''], failed: ['Could not be made', 'bad'] };

  function view(el) {
    let tab = 'pending';
    const draw = () => {
      const all = [...list()].sort((a, b) => b.reqAt - a.reqAt);
      const rows = tab === 'pending' ? all.filter(r => r.status === 'pending') : all.filter(r => r.status !== 'pending');
      el.innerHTML = `<h2>✅ Approvals</h2>
        <p class="small muted">Changing or cancelling anything already saved (receipt, cheque status, accounts entry, booking, devotee) is done only after an administrator approves it – never by the person who asked.
        ${admins().length < 2 ? '<br><b>There is only one administrator</b>, so that administrator\'s own changes go through directly (logged). Add a second administrator under Users to have their changes checked too.' : ''}</p>
        <div class="row" style="margin-bottom:10px"><button class="btn ${tab === 'pending' ? 'primary' : ''}" data-tab="pending">Waiting (${all.filter(r => r.status === 'pending').length})</button><button class="btn ${tab === 'done' ? 'primary' : ''}" data-tab="done">History</button></div>
        ${rows.map(r => `<div class="card"><div class="card-head"><h3 style="margin:0">${esc(r.title)}</h3><div class="spacer"></div><span class="badge ${ST[r.status][1]}">${ST[r.status][0]}</span></div>
          <div class="small">Requested by <b>${esc(r.reqByName || r.reqBy)}</b> on ${esc(U.fmtDT(r.reqAt))}${r.reason ? ` · Reason: <b>${esc(r.reason)}</b>` : ''}</div>
          ${diff(r)}
          ${r.status !== 'pending' ? `<div class="small muted">${esc(ST[r.status][0])} by ${esc(r.decidedByName || r.decidedBy || '')} on ${esc(U.fmtDT(r.decidedAt))}${r.decision ? ' – ' + esc(r.decision) : ''}</div>` : `<div class="row" style="justify-content:flex-end">
            ${r.reqById === me().userId ? `<span class="small muted">Waiting for another administrator.</span><button class="btn" data-wd="${r.id}">Withdraw</button>` : isApprover() ? `<button class="btn danger" data-no="${r.id}">Reject</button><button class="btn primary" data-ok="${r.id}">Approve</button>` : '<span class="small muted">Waiting for an administrator.</span>'}</div>`}
          </div>`).join('') || `<div class="card muted">${tab === 'pending' ? 'Nothing is waiting for approval.' : 'No decisions yet.'}</div>`}`;
    };
    el.onclick = async (e) => {
      const t = e.target, get = (id) => list().find(r => r.id === id);
      if (t.dataset.tab) { tab = t.dataset.tab; draw(); }
      if (t.dataset.ok) { await decide(get(t.dataset.ok), true); draw(); }
      if (t.dataset.no) { await decide(get(t.dataset.no), false); draw(); }
      if (t.dataset.wd) { await withdraw(get(t.dataset.wd)); draw(); }
    };
    draw();
  }

  return { request, needed, pendingFor, pendingCount, badge, view, decide };
})();
