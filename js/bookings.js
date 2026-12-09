/* Venue / puja bookings, blocking and the availability calendar. */
'use strict';
const Bookings = (() => {
  const { $, esc, inr, fmtDate, today, toast, modal, ask, formData, sum, round2 } = U;
  const db = () => Store.db;
  const can = (p) => App.can(p);
  const COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
  const res = (id) => db().resources.find(r => r.id === id);
  const activeRes = () => db().resources.filter(r => r.active);
  const isFull = (slot) => /full/i.test(slot);
  const rateFor = (r, slot) => Number((r.slotRates || {})[slot] ?? r.rate) || 0;
  /** ids a resource occupies: itself + linked venues (e.g. 11th Day Kriya uses the Yagya Shala and Kitchen) */
  const occ = (id) => { const r = res(id); return [id, ...((r && r.uses) || [])]; };
  const overlaps = (a, b) => { const x = occ(a), y = occ(b); return x.some(i => y.includes(i)); };
  // ---------- arrival times (e.g. 10th Day Kriya: several families on one morning, each about 3-4 hours) ----------
  const mins = (t) => { const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
  const hhmm = (n) => String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
  /** "07:30" -> "7:30 am" */
  const fmtTime = (t) => { const n = mins(t); if (n === null) return ''; if (n === 720) return '12 noon'; if (n === 0) return '12 midnight'; const h = Math.floor(n / 60), mm = n % 60; return `${h % 12 || 12}:${String(mm).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; };
  const durMin = (r) => Math.round((Number(r && r.duration) || 4) * 60);
  /** other bookings of the same item, date and slot, earliest first */
  const sameSlot = (rid, date, slot, excludeId) => db().bookings.filter(b => b.status !== 'cancelled' && b.resourceId === rid && b.date === date && b.slot === slot && b.id !== excludeId)
    .sort((a, b) => (mins(a.arrival) ?? 9999) - (mins(b.arrival) ?? 9999));
  /** bookings whose time window overlaps arrival t (with the item's duration) */
  const clashes = (r, t, others) => { const a = mins(t); if (a === null) return []; const d = durMin(r); return others.filter(o => { const b = mins(o.arrival); return b !== null && a < b + d && b < a + d; }); };
  /** earliest start from 6:00 am that does not overlap the others, else the end of the last one */
  function suggestTime(r, others) {
    const d = durMin(r), taken = others.map(o => mins(o.arrival)).filter(x => x !== null).sort((a, b) => a - b);
    for (let t = 6 * 60; t <= 13 * 60; t += 30) if (!taken.some(b => t < b + d && b < t + d)) return hhmm(t);
    return taken.length ? hhmm(Math.min(23 * 60, taken[taken.length - 1] + d)) : '07:00';
  }
  const timeTag = (b) => b.arrival ? ` · 🕖 ${fmtTime(b.arrival)}` : '';
  // ---------- full-day bookings: from date & time to date & time (default 12 noon to 12 noon next day) ----------
  const NOON = '12:00';
  /** {fromDate, fromTime, toDate, toTime} for a full-day booking (older bookings get the default noon-to-noon), else null */
  const span = (b) => b && isFull(b.slot || '') ? { fromDate: b.date, fromTime: b.fromTime || NOON, toDate: b.toDate || U.addDays(b.date, 1), toTime: b.toTime || NOON } : null;
  const stamp = (d, t) => d + 'T' + t;
  /** booking "days" run noon to noon: a full-day booking occupies every day whose window it touches */
  function spanDays(b) {
    const s = span(b); if (!s) return [b.date];
    const start = stamp(s.fromDate, s.fromTime), end = stamp(s.toDate, s.toTime), out = [];
    let d = s.fromTime < NOON ? U.addDays(s.fromDate, -1) : s.fromDate;
    while (stamp(d, NOON) < end && out.length < 40) { if (stamp(U.addDays(d, 1), NOON) > start) out.push(d); d = U.addDays(d, 1); }
    return out.length ? out : [b.date];
  }
  const covers = (b, date) => b.date === date || (isFull(b.slot || '') && spanDays(b).includes(date));
  /** whole 24-hour periods charged for (at least 1) */
  const spanUnits = (b) => { const s = span(b); if (!s) return 1; const h = (new Date(stamp(s.toDate, s.toTime)) - new Date(stamp(s.fromDate, s.fromTime))) / 36e5; return Math.max(1, Math.ceil(h / 24 - 1e-9)); };
  /** "14-12-2026, 12 noon to 15-12-2026, 12 noon" for full-day bookings; otherwise date · slot · arrival */
  function period(b) {
    const s = span(b);
    if (s) return `${fmtDate(s.fromDate)}, ${fmtTime(s.fromTime)} to ${fmtDate(s.toDate)}, ${fmtTime(s.toTime)}`;
    return [fmtDate(b.date), b.slot, b.arrival ? 'arrival about ' + fmtTime(b.arrival) : ''].filter(Boolean).join(' · ');
  }
  /** availability over every day a booking covers */
  function conflictFor(b, excludeId) {
    for (const d of spanDays(b)) { const c = conflict(b.resourceId, d, b.slot, excludeId); if (c) return (spanDays(b).length > 1 || d !== b.date ? fmtDate(d) + ': ' : '') + c; }
    return null;
  }

  // ---------- availability engine ----------
  function blocksOn(resourceId, date, slot) {
    return db().blocks.filter(b => b.from <= date && b.to >= date && (b.resourceId === 'ALL' || occ(resourceId).includes(b.resourceId))
      && (b.slot === 'ALL' || !slot || b.slot === slot || isFull(b.slot) || isFull(slot)));
  }
  function bookingsOn(resourceId, date, excludeId) {
    return db().bookings.filter(b => b.status !== 'cancelled' && covers(b, date) && b.id !== excludeId && overlaps(b.resourceId, resourceId));
  }
  /** Returns null if free, otherwise a reason string. */
  function conflict(resourceId, date, slot, excludeId) {
    const r = res(resourceId); if (!r) return 'Unknown venue/puja';
    if (!r.active) return `${r.name} is not active`;
    const bl = blocksOn(resourceId, date, slot); if (bl.length) return 'Blocked: ' + bl[0].reason;
    const cap = Number(r.capacity) || 1;
    const existing = bookingsOn(resourceId, date, excludeId);
    const who = (b) => b.resourceId === resourceId ? b.slot : (res(b.resourceId) || {}).name + ' – ' + b.slot;
    if (isFull(slot)) { if (existing.length) return `Already booked (${existing.map(who).join(', ')})`; return null; }
    if (existing.some(b => isFull(b.slot))) return 'Booked for the full day' + (existing.some(b => b.resourceId !== resourceId) ? ` (${existing.map(who).join(', ')})` : '');
    const same = existing.filter(b => b.slot === slot).length;
    if (same >= cap) return `Fully booked for ${slot}`;
    return null;
  }
  function slotStatus(r, date) {
    return r.slots.map(slot => {
      const bl = blocksOn(r.id, date, slot);
      const bks = bookingsOn(r.id, date).filter(b => b.slot === slot || isFull(b.slot) || isFull(slot));
      const c = conflict(r.id, date, slot);
      return { slot, blocked: bl[0], bookings: bks, free: !c, reason: c };
    });
  }
  function bookingState(b) {
    if (b.status === 'cancelled') return { label: 'Cancelled', cls: 'bad' };
    const f = V.bookingFinance(b);
    if (b.status === 'completed') return f.pending > 0 ? { label: 'Completed – dues', cls: 'bad' } : { label: 'Completed', cls: 'ok' };
    if (f.paid < (Number(b.advance) || 0)) return { label: 'Tentative – advance due', cls: 'warn' };
    if (f.pending > 0) return { label: 'Confirmed – balance due', cls: 'info' };
    return { label: 'Fully paid', cls: 'ok' };
  }

  // ---------- calendar ----------
  let calMonth = null, calRes = '';
  function calendar(el) {
    const td = today();
    if (!calMonth) calMonth = td.slice(0, 7);
    const [y, m] = calMonth.split('-').map(Number);
    const first = new Date(y, m - 1, 1), start = new Date(y, m - 1, 1 - ((first.getDay() + 6) % 7));
    const list = calRes ? activeRes().filter(r => r.id === calRes) : activeRes();
    el.innerHTML = `<div class="card-head"><h2>Booking Calendar</h2><div class="spacer"></div>
        ${can('book') ? '<button class="btn primary" id="cal-new">+ New booking</button>' : ''}${can('block') ? '<button class="btn" id="cal-block">⛔ Block dates</button>' : ''}</div>
      <div class="card"><div class="toolbar">
        <button class="btn" id="cal-prev">◀</button><b style="min-width:150px;text-align:center;font-size:16px">${U.MONTHS_FULL[m - 1]} ${y}</b><button class="btn" id="cal-next">▶</button>
        <button class="btn" id="cal-today">Today</button>
        <select id="cal-res"><option value="">All venues &amp; pujas</option>${activeRes().map(r => `<option value="${r.id}" ${r.id === calRes ? 'selected' : ''}>${esc(r.kind)}: ${esc(r.name)}</option>`).join('')}</select></div>
        <div class="legend">${list.map(r => `<span><i style="background:${r.color}"></i>${esc(r.name)} – ${inr(r.rate)} (adv. ${inr(r.advance)})</span>`).join('')}<span><i style="background:repeating-linear-gradient(45deg,#eee,#eee 3px,#bbb 3px,#bbb 6px)"></i>Blocked</span></div>
        <div class="cal" id="cal-grid"></div>
        <p class="small muted">Green number = free slots that day. Click a day to see slot-wise availability, rates, bookings and pending payments.</p></div>`;
    let html = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => `<div class="dow">${d}</div>`).join('');
    for (let i = 0; i < 42; i++) {
      const d = new Date(start); d.setDate(start.getDate() + i); const iso = U.toISO(d);
      if (i >= 35 && d.getMonth() !== m - 1) break;
      let free = 0, total = 0, chips = '';
      for (const r of list) {
        const st = slotStatus(r, iso);
        total += st.length; free += st.filter(x => x.free).length;
      }
      const dayBlocks = db().blocks.filter(b => b.from <= iso && b.to >= iso && (b.resourceId === 'ALL' || list.some(r => r.id === b.resourceId)));
      chips += dayBlocks.slice(0, 2).map(b => `<span class="chip blocked" title="${esc(b.reason)}">⛔ ${esc(b.resourceId === 'ALL' ? 'All' : (res(b.resourceId) || {}).name)}: ${esc(b.reason)}</span>`).join('');
      const bks = db().bookings.filter(b => covers(b, iso) && b.status !== 'cancelled' && list.some(r => r.id === b.resourceId));
      chips += bks.slice(0, 3).map(b => { const r = res(b.resourceId); const f = V.bookingFinance(b); return `<span class="chip ${f.pending > 0 ? 'due' : ''}" style="border-left-color:${r.color}" title="${esc(r.name)} · ${esc(b.slot)} · ${esc(b.name)} · pending ${inr(f.pending)}">${esc(r.name.split(' ')[0])} · ${esc(b.arrival ? fmtTime(b.arrival) : b.slot.split(' ')[0])} · ${esc(b.name.split(' ')[0])}</span>`; }).join('');
      if (bks.length + dayBlocks.length > 5) chips += `<span class="small muted">+${bks.length + dayBlocks.length - 5} more</span>`;
      html += `<div class="day ${d.getMonth() !== m - 1 ? 'other' : ''} ${iso === td ? 'today' : ''} ${iso < td ? 'past' : ''}" data-date="${iso}">
        <div class="dnum"><span>${d.getDate()}</span>${iso >= td && total ? `<span class="avail" style="color:${free ? 'var(--ok)' : 'var(--bad)'}">${free ? free + ' free' : 'Full'}</span>` : ''}</div>${chips}</div>`;
    }
    $('#cal-grid').innerHTML = html;
    const shift = (n) => { const d = new Date(y, m - 1 + n, 1); calMonth = U.toISO(d).slice(0, 7); calendar(el); };
    $('#cal-prev').onclick = () => shift(-1); $('#cal-next').onclick = () => shift(1);
    $('#cal-today').onclick = () => { calMonth = td.slice(0, 7); calendar(el); };
    $('#cal-res').onchange = (e) => { calRes = e.target.value; calendar(el); };
    $('#cal-grid').onclick = (e) => { const d = e.target.closest('.day'); if (d) dayPanel(d.dataset.date, () => calendar(el)); };
    $('#cal-new') && ($('#cal-new').onclick = () => bookingForm({ resourceId: calRes }, () => calendar(el)));
    $('#cal-block') && ($('#cal-block').onclick = () => blockForm({ from: td, resourceId: calRes || 'ALL' }, () => calendar(el)));
  }

  function dayPanel(date, refresh) {
    const td = today(); const past = date < td;
    const list = calRes ? activeRes().filter(r => r.id === calRes) : activeRes();
    const blocks = db().blocks.filter(b => b.from <= date && b.to >= date);
    let html = `<h3>${esc(U.parseISO(date).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}</h3>
      ${blocks.map(b => `<div class="slot-row blocked"><span>⛔ <b>${esc(b.resourceId === 'ALL' ? 'All venues & pujas' : (res(b.resourceId) || {}).name)}</b> ${b.slot !== 'ALL' ? '(' + esc(b.slot) + ')' : ''} – ${esc(b.reason)} <span class="small muted">${esc(fmtDate(b.from))} to ${esc(fmtDate(b.to))}</span></span>${can('block') ? `<button class="btn sm" data-unblock="${b.id}">Unblock</button>` : ''}</div>`).join('')}`;
    for (const r of list) {
      html += `<h3 style="margin-top:14px"><i style="display:inline-block;width:12px;height:12px;background:${r.color};border-radius:3px"></i> ${esc(r.name)} <span class="small muted">${esc(r.kind)} · advance ${inr(r.advance)}</span></h3>`;
      for (const s of slotStatus(r, date)) {
        const own = s.bookings.filter(b => b.slot === s.slot || b.resourceId !== r.id).sort((a, b) => (mins(a.arrival) ?? 9999) - (mins(b.arrival) ?? 9999));
        const cap = Number(r.capacity) || 1, mine = own.filter(b => b.resourceId === r.id).length;
        html += `<div class="slot-row ${s.free ? 'free' : s.blocked ? 'blocked' : 'booked'}"><div><b>${esc(s.slot)}</b> · Rate ${inr(rateFor(r, s.slot))}${cap > 1 ? ` · <span class="small">${mine} of ${cap} booked${r.timed ? ` · about ${esc(String(r.duration || 4))} h each` : ''}</span>` : ''}
          ${own.map(b => { const f = V.bookingFinance(b), st = bookingState(b); return `<div class="small">📌 ${b.arrival ? `<b>🕖 ${esc(fmtTime(b.arrival))}</b> – ` : r.timed && b.resourceId === r.id ? '<b class="warn-t">🕖 time not set</b> – ' : span(b) ? `<b>🕛 ${esc(period(b))}</b> – ` : ''}${esc(b.bookingNo)} – ${esc(b.name)} (${esc(b.mobile)}) · Total ${inr(f.total)} · Paid ${inr(f.paid)} · <b>Pending ${inr(f.pending)}</b> <span class="badge ${st.cls}">${esc(st.label)}</span>
            ${f.pending > 0 && can('donate') ? `<a class="btn sm" href="#/donate?booking=${b.id}">Collect</a>` : ''}</div>`; }).join('')}
          ${!s.free && !own.length ? `<div class="small muted">${esc(s.reason)}</div>` : ''}</div>
          <div>${s.free ? (past ? '<span class="badge">Past date</span>' : can('book') ? `<button class="btn sm primary" data-book="${r.id}|${esc(s.slot)}">Book</button>` : '<span class="badge ok">Available</span>') : ''}</div></div>`;
      }
    }
    const m = modal(html, { wide: true });
    m.root.onclick = async (e) => {
      const t = e.target;
      if (t.dataset.book) { const [rid, slot] = t.dataset.book.split('|'); bookingForm({ date, resourceId: rid, slot }, refresh); }
      if (t.dataset.unblock) {
        const b = db().blocks.find(x => x.id === t.dataset.unblock);
        if (!(await ask('Remove block', `Unblock ${esc(fmtDate(b.from))} – ${esc(fmtDate(b.to))} (${esc(b.reason)})?`))) return;
        db().blocks.splice(db().blocks.indexOf(b), 1); await Store.commit('UNBLOCK', `${b.from}..${b.to} ${b.reason}`); refresh(); dayPanel(date, refresh);
      }
    };
    if (m.root.querySelector('a.btn')) m.root.querySelectorAll('a.btn').forEach(a => a.addEventListener('click', () => U.closeModal()));
  }

  // ---------- booking form ----------
  function bookingForm(pre = {}, done = () => {}, existing = null) {
    if (!can('book')) return toast('Not allowed', 'bad');
    const b = existing || {};
    const rid = b.resourceId || pre.resourceId || (activeRes()[0] || {}).id;
    if (!rid) return toast('Add a venue / puja in Settings first.', 'bad');
    const rateEdit = can('void'); // accountant/admin may change rate & discount
    const m = modal(`<h3>${existing ? 'Edit booking ' + esc(b.bookingNo) : 'New booking'}</h3><form id="bk-form" novalidate autocomplete="off">
      <div class="grid g3"><label>Booking date &amp; time <span class="muted">(automatic)</span><input id="bk-when" readonly tabindex="-1" value="${esc(U.fmtDT(existing && b.createdAt ? b.createdAt : Date.now()))}"></label></div>
      <div class="grid g3"><label>Venue / Puja *<select name="resourceId" id="bk-res">${activeRes().map(r => `<option value="${r.id}" ${r.id === rid ? 'selected' : ''}>${esc(r.kind)}: ${esc(r.name)}</option>`).join('')}</select></label>
      <label>Event date *<input type="date" name="date" id="bk-date" min="${today()}" value="${esc(b.date || pre.date || '')}"></label>
      <label>Slot *<select name="slot" id="bk-slot"></select></label></div>
      <div id="bk-avail" class="small" style="margin:-4px 0 10px"></div>
      <div id="bk-timebox" class="hidden bk-timebox"></div>
      <div id="bk-span" class="hidden bk-timebox"><div class="small" style="margin-bottom:6px"><b>🕛 Full day – from and to</b> <span class="muted">(normally 12 noon to 12 noon the next day)</span></div>
        <div class="grid g4"><label>From date<input id="bk-fdate" readonly></label><label>From time *<input type="time" name="fromTime" step="900"></label>
        <label>To date *<input type="date" name="toDate"></label><label>To time *<input type="time" name="toTime" step="900"></label></div>
        <div class="small" id="bk-span-msg"></div></div>
      <div class="grid g3"><label>Mobile *<input name="mobile" id="bk-mobile" inputmode="numeric" maxlength="14" value="${esc(b.mobile || '')}" ${existing ? 'readonly' : ''}></label>
      <label>Name *<input name="name" value="${esc(b.name || '')}"></label><label>Email<input name="email" type="email" value="${esc(b.email || '')}"></label></div>
      <div id="bk-lookup" class="lookup-status"></div>
      <label>Address<input name="address" value="${esc(b.address || '')}"></label>
      <div class="grid g3"><label>Occasion / purpose<input name="occasion" value="${esc(b.occasion || '')}" placeholder="e.g. Marriage, Birthday, Griha Pravesh"></label>
      <label>Expected guests<input name="guests" type="number" min="0" value="${esc(b.guests || '')}"></label>
      <label>Time / notes<input name="notes" value="${esc(b.notes || '')}"></label></div>
      <div class="grid g4"><label>Rate (₹)<input name="rate" id="bk-rate" type="number" min="0" step="1" ${rateEdit ? '' : 'readonly'}></label>
      <label>Discount (₹)<input name="discount" id="bk-disc" type="number" min="0" step="1" value="${esc(b.discount || 0)}" ${rateEdit ? '' : 'readonly'}></label>
      <label>Total payable<input id="bk-total" readonly></label><label>Advance required (₹)<input name="advance" id="bk-adv" type="number" min="0" ${rateEdit ? '' : 'readonly'}></label></div>
      <div id="bk-addons"></div><div id="bk-rnote" class="small muted" style="margin:-4px 0 8px"></div>
      ${existing ? `<p class="small">Paid so far: <b>${inr(V.bookingFinance(b).paid)}</b></p>` : ''}
      <div class="row" style="justify-content:flex-end"><button type="submit" class="btn" name="go" value="save">Save${existing ? '' : ' as tentative'}</button>${existing ? '' : '<button type="submit" class="btn primary" name="go" value="pay">Save &amp; collect advance</button>'}</div></form>`, { wide: true });
    const f = $('#bk-form'); let submitter = 'save';
    // a new booking is stamped with the current date and time (kept up to date while the form is open; not editable)
    if (!existing) { const tick = setInterval(() => { const w = document.getElementById('bk-when'); if (!w) return clearInterval(tick); w.value = U.fmtDT(Date.now()); }, 20000); }
    f.querySelectorAll('button[type=submit]').forEach(x => x.onclick = () => { submitter = x.value; });
    /** full-day slot: from / to date and time (default 12 noon to 12 noon next day); the rate follows the number of 24-hour periods */
    const cand = () => ({ resourceId: f.resourceId.value, date: f.date.value, slot: f.slot.value, fromTime: f.fromTime.value || NOON, toDate: f.toDate.value || U.addDays(f.date.value, 1), toTime: f.toTime.value || NOON });
    let spanFor = '';
    const spanBox = (resetTimes) => {
      const box = $('#bk-span'), full = isFull(f.slot.value || '');
      box.classList.toggle('hidden', !full); if (!full) return;
      // no event date yet: from / to stay blank until it is chosen
      if (!f.date.value) { $('#bk-fdate').value = ''; f.fromTime.value = ''; f.toDate.value = ''; f.toTime.value = ''; spanFor = ''; $('#bk-span-msg').innerHTML = '<span class="muted">Choose the event date first – the from and to dates are then filled in (12 noon to 12 noon the next day).</span>'; return; }
      const s0 = existing && b.date === f.date.value && isFull(b.slot || '') && !resetTimes ? span(b) : null;
      if (spanFor !== f.date.value || resetTimes) {
        const prevTo = spanFor && f.toDate.value ? Math.round((new Date(f.toDate.value) - new Date(spanFor)) / 864e5) : 1;
        f.fromTime.value = s0 ? s0.fromTime : (f.fromTime.value || NOON); f.toTime.value = s0 ? s0.toTime : (f.toTime.value || NOON);
        f.toDate.value = s0 ? s0.toDate : U.addDays(f.date.value, Math.max(0, prevTo)); spanFor = f.date.value;
      }
      $('#bk-fdate').value = fmtDate(f.date.value); f.toDate.min = f.date.value;
      const c = cand(), ok = stamp(c.toDate, c.toTime) > stamp(c.date, c.fromTime), n = spanUnits(c);
      $('#bk-span-msg').innerHTML = ok ? `<span class="badge ok">OK</span> ${esc(period(c))} · ${n} day${n === 1 ? '' : 's'}${n > 1 ? ' – rate ' + inr(rateFor(res(c.resourceId), c.slot)) + ' × ' + n : ''}` : '<span class="error">The “to” date and time must be after the “from” time.</span>';
    };
    const fillSlots = (keep) => { const r = res(f.resourceId.value); $('#bk-slot').innerHTML = r.slots.map(s => `<option ${s === keep ? 'selected' : ''}>${esc(s)}</option>`).join(''); };
    const fillAddons = (useSaved) => {
      const r = res(f.resourceId.value), list = r.addons || [];
      const chosen = (n) => useSaved && existing ? (b.addons || []).some(a => a.name === n) : list.find(a => a.name === n).default;
      $('#bk-addons').innerHTML = list.length ? `<div class="small" style="margin-bottom:8px"><b>Additional charges:</b> ${list.map((a, i) => `<label style="display:inline;font-weight:400;margin-right:14px"><input type="checkbox" data-addon="${i}" style="width:auto" ${chosen(a.name) ? 'checked' : ''}> ${esc(a.name)}${a.rate ? ' (' + inr(a.rate) + ')' : /pay directly|paid directly/i.test(a.name) ? '' : ' (paid directly)'}</label>`).join('')}</div>` : '';
      $('#bk-rnote').textContent = r.notes || '';
      $('#bk-addons').onchange = () => price(false, true);
    };
    const addonsSel = () => { const r = res(f.resourceId.value); return [...f.querySelectorAll('[data-addon]')].filter(c => c.checked).map(c => r.addons[c.dataset.addon]).map(a => ({ name: a.name, rate: Number(a.rate) || 0 })); };
    const price = (reset, addonChange) => {
      const r = res(f.resourceId.value);
      spanBox(false);
      if (reset || !f.rate.value) f.rate.value = existing && !reset ? b.rate : rateFor(r, f.slot.value) * (isFull(f.slot.value || '') && f.date.value ? spanUnits(cand()) : 1);
      const tot = Math.max(0, (Number(f.rate.value) || 0) + sum(addonsSel(), a => a.rate) - (Number(f.discount.value) || 0));
      // full payment needed for confirmation when the advance equals the rate
      if (reset || f.advance.value === '' || (addonChange && Number(r.advance) >= Number(r.rate))) f.advance.value = existing && !reset && !addonChange ? b.advance : (Number(r.advance) >= Number(r.rate) ? tot : r.advance);
      $('#bk-total').value = inr(tot);
      if (!f.date.value) { $('#bk-avail').innerHTML = '<span class="muted">Choose the event date to check availability.</span>'; return timeBox(); }
      const c = conflictFor(cand(), b.id);
      $('#bk-avail').innerHTML = c ? `<span class="badge bad">Not available</span> ${esc(c)}` : '<span class="badge ok">Available</span>';
      timeBox();
    };
    /** items with arrival times: show who else comes that morning and ask for the approximate time */
    let tbKey = '';
    const timeBox = () => {
      const r = res(f.resourceId.value), box = $('#bk-timebox');
      if (!r || !r.timed || !f.date.value) { box.classList.add('hidden'); box.innerHTML = ''; tbKey = ''; return; }
      const key = [r.id, f.date.value, f.slot.value].join('|'); if (key === tbKey) return checkTime(); tbKey = key;
      const others = sameSlot(r.id, f.date.value, f.slot.value, b.id);
      const keep = f.arrival ? f.arrival.value : (b.arrival || '');
      box.classList.remove('hidden');
      box.innerHTML = `${others.length ? `<div class="warnbox" style="margin:0 0 8px">🕖 <b>${others.length} other ${esc(r.name)} booking${others.length === 1 ? '' : 's'}</b> on ${esc(fmtDate(f.date.value))} (${esc(f.slot.value)}). Each takes about ${esc(String(r.duration || 4))} hours – please agree an approximate arrival time with the devotee so the families do not overlap.
          <table class="bk-others"><tbody>${others.map(o => `<tr><td>${esc(o.bookingNo)} – ${esc(o.name)} <span class="muted">(${esc(o.mobile)})</span></td>
            <td>${o.arrival ? `<b>${esc(fmtTime(o.arrival))}</b> – ${esc(fmtTime(hhmm(mins(o.arrival) + durMin(r))))}` : `<label style="margin:0;font-weight:400">Time not set – their approximate time<input type="time" data-other-time="${o.id}" step="900" style="width:auto;margin-left:6px"></label>`}</td></tr>`).join('')}</tbody></table></div>` : ''}
        <div class="grid g3"><label>Approximate arrival time${others.length ? ' *' : ''}<input type="time" name="arrival" step="900" value="${esc(keep || (others.length ? suggestTime(r, others) : ''))}"></label>
          <div class="small muted" style="align-self:center" id="bk-time-msg"></div></div>`;
      box.oninput = checkTime; checkTime();
    };
    const checkTime = () => {
      const r = res(f.resourceId.value), msg = $('#bk-time-msg'); if (!r || !r.timed || !msg) return;
      const others = sameSlot(r.id, f.date.value, f.slot.value, b.id).map(o => { const i = f.querySelector(`[data-other-time="${o.id}"]`); return i && i.value ? { ...o, arrival: i.value } : o; });
      const t = f.arrival.value, cl = clashes(r, t, others);
      msg.innerHTML = !t ? (others.length ? '<span class="error">Enter the approximate time.</span>' : 'Optional – helps the office plan the morning.')
        : cl.length ? `<span class="badge bad">Overlaps</span> ${cl.map(o => esc(o.name) + ' at ' + esc(fmtTime(o.arrival))).join(', ')} · free from <b>${esc(fmtTime(suggestTime(r, others)))}</b>`
        : `<span class="badge ok">OK</span> ${esc(fmtTime(t))} – ${esc(fmtTime(hhmm(mins(t) + durMin(r))))}`;
    };
    fillSlots(b.slot || pre.slot); fillAddons(true); price(!existing);
    f.resourceId.onchange = () => { fillSlots(); fillAddons(false); price(true); };
    f.slot.onchange = () => price(true); f.date.onchange = () => price(false);
    f.fromTime.onchange = f.toDate.onchange = f.toTime.onchange = () => price(true);
    f.rate.oninput = f.discount.oninput = () => price(false);
    $('#bk-mobile').oninput = () => {
      const mob = U.cleanMobile(f.mobile.value); if (mob.length < 10) { $('#bk-lookup').innerHTML = ''; return; }
      const d = V.findDevotee(mob);
      if (d) { f.name.value = d.name; f.email.value = d.email || ''; f.address.value = d.address || ''; $('#bk-lookup').innerHTML = `<span class="badge ok">✔ Found</span> ${esc(d.name)} – details filled`; }
      else $('#bk-lookup').innerHTML = U.isMobile(mob) ? '<span class="badge info">New devotee</span> will be added to the database' : '<span class="error">Invalid mobile</span>';
    };
    f.onsubmit = async (e) => {
      e.preventDefault(); const x = formData(f);
      if (!existing && Store.cloud.enabled) { try { await Store.cloud.beforeNumber(); } catch (er) { return toast(er.message, 'bad'); } }
      x.mobile = U.cleanMobile(existing ? b.mobile : x.mobile);
      if (!U.isMobile(x.mobile)) return toast('Enter a valid mobile number.', 'bad');
      if (!x.name) return toast('Name is required.', 'bad');
      if (!U.isEmail(x.email)) return toast('Invalid email.', 'bad');
      if (!x.date) return toast('Choose the event date.', 'bad');
      if ((x.date < today() && (!existing || x.date !== b.date))) return toast('Choose today or a future date.', 'bad');
      if (isFull(x.slot)) {
        x.fromTime = x.fromTime || NOON; x.toDate = x.toDate || U.addDays(x.date, 1); x.toTime = x.toTime || NOON;
        if (stamp(x.toDate, x.toTime) <= stamp(x.date, x.fromTime)) return toast('The “to” date and time must be after the “from” time.', 'bad');
        if (spanUnits(x) > 30) return toast('A booking can run for at most 30 days.', 'bad');
      } else { x.fromTime = ''; x.toDate = ''; x.toTime = ''; }
      const c = conflictFor(x, b.id); if (c) return toast('Not available: ' + c, 'bad');
      const rr = res(x.resourceId), otherTimes = {};
      if (rr.timed) {
        const others = sameSlot(rr.id, x.date, x.slot, b.id);
        f.querySelectorAll('[data-other-time]').forEach(i => { if (i.value) otherTimes[i.dataset.otherTime] = i.value; });
        if (others.length && !x.arrival) return toast(`Another ${rr.name} is booked that ${x.slot.toLowerCase()} – enter the approximate arrival time.`, 'bad');
        const known = others.map(o => otherTimes[o.id] ? { ...o, arrival: otherTimes[o.id] } : o);
        const cl = clashes(rr, x.arrival, known);
        // overlapping times: warn inside the form; saving again with the same time keeps it
        const okKey = x.arrival + '|' + cl.map(o => o.id + o.arrival).join(',');
        if (cl.length && f.dataset.overlapOk !== okKey) {
          f.dataset.overlapOk = okKey;
          $('#bk-time-msg').innerHTML = `<span class="badge bad">Overlaps</span> ${cl.map(o => `<b>${esc(o.name)}</b> at ${esc(fmtTime(o.arrival))}`).join(', ')} – each takes about ${esc(String(rr.duration || 4))} h. Next free time: <b>${esc(fmtTime(suggestTime(rr, known)))}</b>. <b>Click Save again to keep ${esc(fmtTime(x.arrival))}.</b>`;
          f.arrival.focus(); return toast('The arrival time overlaps another Kriya – change it, or click Save again to keep it.', 'bad');
        }
      } else x.arrival = '';
      const rate = round2(x.rate), discount = round2(x.discount), advance = round2(x.advance), addons = addonsSel(), gross = rate + sum(addons, a => a.rate);
      if (rate < 0 || discount < 0 || discount > gross) return toast('Discount cannot exceed the total.', 'bad');
      if (advance > gross - discount) return toast('Advance cannot exceed the total.', 'bad');
      x.name = U.titleCase(x.name);
      const { devotee } = V.upsertDevotee({ mobile: x.mobile, name: x.name, email: x.email, address: x.address });
      // times given for other bookings that had none: a small, direct update (recorded in the audit log)
      const timed = Object.entries(otherTimes).map(([id, t]) => { const o = db().bookings.find(z => z.id === id); if (o && !o.arrival) { o.arrival = t; o.updatedAt = Date.now(); o.updatedBy = Store.session.username; return o; } return null; }).filter(Boolean);
      if (timed.length) await Store.commit('BOOKING_TIME', timed.map(o => `${o.bookingNo} ${o.arrival}`).join(', '));
      let bk = existing;
      if (existing) {
        const nv = { resourceId: x.resourceId, date: x.date, slot: x.slot, arrival: x.arrival || '', fromTime: x.fromTime, toDate: x.toDate, toTime: x.toTime, name: x.name, email: x.email, address: x.address, occasion: x.occasion, guests: x.guests, notes: x.notes, rate, discount, advance, addons };
        const p = {}; for (const k of Object.keys(nv)) if (JSON.stringify(b[k] ?? '') !== JSON.stringify(nv[k] ?? '')) p[k] = nv[k];
        if (!Object.keys(p).length) { U.closeModal(); if (submitter === 'pay') location.hash = '#/donate?booking=' + b.id; else toast('Nothing was changed', 'ok'); return; }
        Object.assign(p, { updatedAt: Date.now(), updatedBy: Store.session.username });
        const r = await Approvals.request({ kind: 'booking-edit', title: `Change booking ${b.bookingNo} – ${b.name}, ${fmtDate(b.date)}`, action: 'BOOKING_EDIT', details: `${b.bookingNo} ${Object.keys(p).filter(k => !/^updated/.test(k)).join(',')}`,
          changes: [{ list: 'bookings', id: b.id, label: 'Booking ' + b.bookingNo, patch: p, check: 'booking' }] });
        if (!r) return;
        if (r === 'requested') { U.closeModal(); done(); if (submitter === 'pay') location.hash = '#/donate?booking=' + b.id; return; }
      } else {
        bk = { id: U.uid(), bookingNo: Store.nextNo('B', x.date), resourceId: x.resourceId, date: x.date, slot: x.slot, arrival: x.arrival || '', fromTime: x.fromTime, toDate: x.toDate, toTime: x.toTime, devoteeId: devotee.id, mobile: x.mobile, name: x.name, email: x.email, address: x.address,
          occasion: x.occasion, guests: x.guests, notes: x.notes, rate, addons, discount, advance, status: 'booked', createdBy: Store.session.username, createdAt: Date.now() };
        db().bookings.push(bk);
        await Store.commit('BOOKING_ADD', `${bk.bookingNo} ${res(bk.resourceId).name} ${bk.date} ${bk.slot}${bk.arrival ? ' ' + bk.arrival : ''}${bk.toDate ? ' ' + bk.fromTime + '→' + bk.toDate + ' ' + bk.toTime : ''} ${bk.name} total ${gross - discount}`);
      }
      if (!existing && Store.cloud.enabled) { const ren = await Store.cloud.flush(); bk = db().bookings.find(z => z.id === bk.id) || bk; if (ren.length) App.afterSync({ renumbered: ren }); }
      U.closeModal(); toast('Booking saved: ' + bk.bookingNo, 'ok'); done();
      if (submitter === 'pay') location.hash = '#/donate?booking=' + bk.id;
    };
  }

  function blockForm(pre = {}, done = () => {}) {
    const m = modal(`<h3>Block dates</h3><p class="small muted">Blocked dates cannot be booked (festivals, maintenance, trust events…).</p><form id="bl-form">
      <div class="grid g2"><label>Venue / Puja<select name="resourceId"><option value="ALL">All venues &amp; pujas</option>${activeRes().map(r => `<option value="${r.id}" ${r.id === pre.resourceId ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select></label>
      <label>Slot<select name="slot"><option value="ALL">Whole day</option>${[...new Set(activeRes().flatMap(r => r.slots))].map(s => `<option>${esc(s)}</option>`).join('')}</select></label>
      <label>From *<input type="date" name="from" value="${esc(pre.from || today())}"></label><label>To *<input type="date" name="to" value="${esc(pre.to || pre.from || today())}"></label></div>
      <label>Reason *<input name="reason" placeholder="e.g. Mahashivratri, Renovation" maxlength="80"></label>
      <div class="row" style="justify-content:flex-end"><button class="btn primary">Block</button></div></form>`);
    $('#bl-form').onsubmit = async (e) => {
      e.preventDefault(); const x = formData(e.target);
      if (!x.from || !x.to || x.to < x.from) return toast('Check the dates.', 'bad');
      if (!x.reason) return toast('Reason is required.', 'bad');
      if (U.parseISO(x.to) - U.parseISO(x.from) > 366 * 864e5) return toast('Block at most one year at a time.', 'bad');
      const clash = db().bookings.filter(b => b.status !== 'cancelled' && b.date >= x.from && b.date <= x.to && (x.resourceId === 'ALL' || b.resourceId === x.resourceId) && (x.slot === 'ALL' || b.slot === x.slot || isFull(b.slot) || isFull(x.slot)));
      if (clash.length && !(await ask('Existing bookings', `${clash.length} booking(s) already exist in this range (${clash.slice(0, 5).map(b => esc(b.bookingNo + ' ' + fmtDate(b.date))).join(', ')}). They stay valid – block the remaining slots anyway?`))) return;
      db().blocks.push({ id: U.uid(), ...x, createdBy: Store.session.username, createdAt: Date.now() });
      await Store.commit('BLOCK', `${x.resourceId === 'ALL' ? 'ALL' : res(x.resourceId).name} ${x.slot} ${x.from}..${x.to} ${x.reason}`);
      U.closeModal(); toast('Dates blocked', 'ok'); done();
    };
  }

  // ---------- bookings list ----------
  function list(el) {
    el.innerHTML = `<div class="card-head"><h2>Bookings</h2><div class="spacer"></div>${can('book') ? '<button class="btn primary" id="bl-new">+ New booking</button>' : ''}<button class="btn" id="bl-csv">Export CSV</button></div>
      <div class="kpis" id="bl-kpis"></div>
      <div class="card"><div class="toolbar"><select id="bl-when"><option value="upcoming">Upcoming</option><option value="past">Past</option><option value="all">All</option></select>
        <select id="bl-state"><option value="">Any status</option><option value="due">With pending payment</option><option value="tentative">Advance not paid</option><option value="cancelled">Cancelled</option></select>
        <select id="bl-res"><option value="">All venues &amp; pujas</option>${db().resources.map(r => `<option value="${r.id}">${esc(r.name)}</option>`).join('')}</select>
        <input id="bl-q" placeholder="Search name / mobile / booking no."></div>
        <div class="table-wrap" style="max-height:65vh"><table><thead><tr><th>Booking</th><th>Event date / Slot</th><th>Venue / Puja</th><th>Devotee</th><th class="num">Total</th><th class="num">Paid</th><th class="num">Pending</th><th>Status</th><th></th></tr></thead><tbody id="bl-body"></tbody></table></div></div>`;
    let rows = [];
    const render = () => {
      const td = today(), w = $('#bl-when').value, st = $('#bl-state').value, r = $('#bl-res').value, q = $('#bl-q').value.toLowerCase();
      const live = db().bookings.filter(b => b.status !== 'cancelled'); const fin = live.map(b => V.bookingFinance(b));
      $('#bl-kpis').innerHTML = `<div class="kpi"><div class="label">Upcoming bookings</div><div class="value">${live.filter(b => b.date >= td).length}</div></div>
        <div class="kpi good"><div class="label">Booking value (all)</div><div class="value">${inr(sum(fin, f => f.total))}</div></div>
        <div class="kpi"><div class="label">Advance / payments received</div><div class="value">${inr(sum(fin, f => f.paid))}</div></div>
        <div class="kpi alert"><div class="label">Pending payment</div><div class="value">${inr(sum(fin, f => f.pending))}</div></div>`;
      rows = db().bookings.filter(b => (w === 'all' || (w === 'upcoming' ? b.date >= td : b.date < td)) && (!r || b.resourceId === r)
        && (!q || [b.bookingNo, b.name, b.mobile].some(v => String(v).toLowerCase().includes(q))));
      if (st === 'cancelled') rows = rows.filter(b => b.status === 'cancelled'); else if (st) rows = rows.filter(b => b.status !== 'cancelled' && (st === 'due' ? V.bookingFinance(b).pending > 0 : V.bookingFinance(b).paid < (Number(b.advance) || 0)));
      rows.sort((a, b) => (w === 'past' ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)) || (mins(a.arrival) ?? 9999) - (mins(b.arrival) ?? 9999));
      $('#bl-body').innerHTML = rows.map(b => { const rr = res(b.resourceId) || {}, f = V.bookingFinance(b), s = bookingState(b); return `<tr class="${b.status === 'cancelled' ? 'void' : ''}">
        <td class="nowrap">${esc(b.bookingNo)}${b.createdAt ? '<br><span class="small muted">Booked ' + esc(U.fmtDT(b.createdAt)) + '</span>' : ''}</td><td class="nowrap">${esc(fmtDate(b.date))}<br><span class="small muted">${esc(b.slot)}${b.arrival ? ' · 🕖 ' + esc(fmtTime(b.arrival)) : ''}${span(b) ? '<br>🕛 ' + esc(fmtTime(span(b).fromTime)) + ' → ' + esc(fmtDate(span(b).toDate)) + ' ' + esc(fmtTime(span(b).toTime)) : ''}</span></td><td>${esc(rr.name)}${b.occasion ? '<br><span class="small muted">' + esc(b.occasion) + '</span>' : ''}</td>
        <td>${esc(b.name)}<br><span class="small muted">${esc(b.mobile)}</span></td><td class="num">${inr(f.total)}</td><td class="num">${inr(f.paid)}</td><td class="num">${f.pending ? '<b>' + inr(f.pending) + '</b>' : '–'}</td>
        <td><span class="badge ${s.cls}">${esc(s.label)}</span>${Approvals.badge('bookings', b.id)}</td>
        <td class="nowrap">${b.status !== 'cancelled' ? `${f.pending > 0 && can('donate') ? `<a class="btn sm primary" href="#/donate?booking=${b.id}">Collect</a>` : ''}
          <button class="btn sm" data-pay="${b.id}">Payments</button> ${can('book') ? `<button class="btn sm" data-edit="${b.id}">Edit</button>` : ''}
          ${can('void') ? `${b.status !== 'completed' && b.date <= td ? `<button class="btn sm" data-done="${b.id}">Completed</button>` : ''} <button class="btn sm danger" data-cancel="${b.id}">Cancel</button>` : ''}` : `<span class="small muted">${esc(b.cancelReason || '')}</span>`}</td></tr>`; }).join('') || '<tr><td colspan="9" class="muted">No bookings.</td></tr>';
    };
    ['bl-when', 'bl-state', 'bl-res'].forEach(id => $('#' + id).onchange = render); $('#bl-q').oninput = U.debounce(render, 150); render();
    $('#bl-new') && ($('#bl-new').onclick = () => bookingForm({}, render));
    $('#bl-body').onclick = async (e) => {
      const t = e.target, get = (id) => db().bookings.find(b => b.id === id);
      if (t.dataset.edit) bookingForm({}, render, get(t.dataset.edit));
      if (t.dataset.pay) {
        const b = get(t.dataset.pay), ps = db().donations.filter(d => d.bookingId === b.id);
        const m = modal(`<h3>Payments – ${esc(b.bookingNo)}</h3><table><tr><th>Receipt</th><th>Date</th><th>Mode</th><th class="num">Amount</th><th>Status</th></tr>
          ${ps.map(d => `<tr class="${d.status === 'void' ? 'void' : ''}"><td><a href="#" data-r="${d.id}">${esc(d.receiptNo)}</a></td><td>${esc(fmtDate(d.date))}</td><td>${esc(d.mode)}</td><td class="num">${inr(d.amount)}</td><td>${esc(d.status === 'void' ? 'Cancelled' : d.chequeStatus || 'Valid')}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">No payments yet.</td></tr>'}</table>`);
        m.root.onclick = (ev) => { if (ev.target.dataset.r) { ev.preventDefault(); V.showReceipt(db().donations.find(d => d.id === ev.target.dataset.r)); } };
      }
      if (t.dataset.done) { const b = get(t.dataset.done); b.status = 'completed'; await Store.commit('BOOKING_COMPLETE', b.bookingNo); render(); }
      if (t.dataset.cancel) {
        const b = get(t.dataset.cancel), f = V.bookingFinance(b);
        const reason = await ask('Cancel booking ' + b.bookingNo, `The slot will become free again.${f.paid ? `<br><b>${inr(f.paid)}</b> has been received. If you refund it, record the refund as an expense in Accounts (category “Other Expense”) – receipts are not changed automatically.` : ''}`, { input: 'Reason for cancellation', danger: true, okText: 'Cancel booking' });
        if (!reason) return;
        await Approvals.request({ kind: 'booking-cancel', title: `Cancel booking ${b.bookingNo} – ${b.name}, ${fmtDate(b.date)}`, reason, action: 'BOOKING_CANCEL', details: `${b.bookingNo} – ${reason}`,
          changes: [{ list: 'bookings', id: b.id, label: 'Booking ' + b.bookingNo, patch: { status: 'cancelled', cancelReason: reason, cancelledBy: Store.session.username, cancelledAt: Date.now() } }] });
        render();
      }
    };
    $('#bl-csv').onclick = () => U.download(`bookings_${today()}.csv`, U.toCSV([['Booking No', 'Booking date & time', 'Event date', 'Slot', 'Arrival / From – To', 'Venue/Puja', 'Name', 'Mobile', 'Email', 'Occasion', 'Rate', 'Discount', 'Total', 'Advance Required', 'Paid', 'Pending', 'Status'],
      ...rows.map(b => { const f = V.bookingFinance(b); return [b.bookingNo, b.createdAt ? U.fmtDT(b.createdAt) : '', fmtDate(b.date), b.slot, span(b) ? period(b) : fmtTime(b.arrival), (res(b.resourceId) || {}).name, b.name, b.mobile, b.email, b.occasion, b.rate, b.discount, f.total, b.advance, f.paid, f.pending, bookingState(b).label]; })]));
  }

  // ---------- resources (settings) ----------
  function resourceList(el) {
    el.innerHTML = `<table><tr><th>Name</th><th>Type</th><th>Slots</th><th class="num">Rate</th><th class="num">Advance</th><th>Per slot</th><th>Status</th><th></th></tr>
      ${db().resources.map(r => `<tr><td><i style="display:inline-block;width:10px;height:10px;background:${r.color};border-radius:2px"></i> ${esc(r.name)}${r.notes ? '<br><span class="small muted">' + esc(r.notes) + '</span>' : ''}</td><td>${esc(r.kind)}</td><td class="small">${r.slots.map(s => esc(s) + (r.slotRates && r.slotRates[s] != null ? ' – ' + inr(r.slotRates[s]) : '')).join('<br>')}</td>
      <td class="num">${inr(r.rate)}${(r.addons || []).length ? '<br><span class="small muted">+ ' + r.addons.map(a => esc(a.name) + ' ' + (a.rate ? inr(a.rate) : 'on call')).join(', ') + '</span>' : ''}${(r.uses || []).length ? '<br><span class="small muted">uses ' + r.uses.map(id => esc((res(id) || {}).name || '?')).join(', ') + '</span>' : ''}</td><td class="num">${inr(r.advance)}</td><td class="num">${Number(r.capacity) || 1}</td><td>${r.active ? '<span class="badge ok">Active</span>' : '<span class="badge">Inactive</span>'}</td><td><button class="btn sm" data-res="${r.id}">Edit</button></td></tr>`).join('')}</table>`;
    el.onclick = (e) => { if (e.target.dataset.res) editResource(res(e.target.dataset.res), () => resourceList(el)); };
  }
  function editResource(r, done) {
    const isNew = !r; r = r || { kind: 'Puja', slots: ['Morning', 'Evening'], rate: 0, advance: 0, capacity: 1, slotRates: {}, active: true, color: COLORS[db().resources.length % COLORS.length] };
    const m = modal(`<h3>${isNew ? 'Add' : 'Edit'} venue / puja</h3><form id="rs-form">
      <div class="grid g2"><label>Name *<input name="name" value="${esc(r.name || '')}" maxlength="60"></label>
      <label>Type<select name="kind">${V.opts(['Venue', 'Puja', 'Kriya', 'Other'], r.kind)}</select></label>
      <label>Standard rate (₹) *<input name="rate" type="number" min="0" value="${esc(r.rate)}"></label>
      <label>Advance required (₹)<input name="advance" type="number" min="0" value="${esc(r.advance)}"></label>
      <label>Bookings allowed per slot<input name="capacity" type="number" min="1" max="50" value="${esc(r.capacity || 1)}"></label>
      <label>Colour<select name="color">${COLORS.map((c, i) => `<option value="${c}" ${c === r.color ? 'selected' : ''} style="background:${c}">Colour ${i + 1}</option>`).join('')}</select></label></div>
      <label>Slots * <span class="muted">(one per line; optional special rate after “|”, e.g. “Evening | 6000”. A slot containing “Full” blocks all other slots that day.)</span>
        <textarea name="slots" rows="4">${esc(r.slots.map(s => s + (r.slotRates && r.slotRates[s] != null ? ' | ' + r.slotRates[s] : '')).join('\n'))}</textarea></label>
      <label>Additional charges <span class="muted">(one per line: “Name | rate”, add “*” to tick it by default, e.g. “Acharya | 300”; rate 0 = paid directly)</span>
        <textarea name="addons" rows="3">${esc((r.addons || []).map(a => a.name + ' | ' + (a.rate || 0) + (a.default ? ' *' : '')).join('\n'))}</textarea></label>
      ${db().resources.some(o => o.id !== r.id && o.kind === 'Venue') ? `<div class="small"><b>Also occupies these venues</b> <span class="muted">(a booking of this item blocks them for the same day)</span>:<br>${db().resources.filter(o => o.id !== r.id && o.kind === 'Venue').map(o => `<label style="display:inline;font-weight:400;margin-right:14px"><input type="checkbox" data-uses="${o.id}" style="width:auto" ${(r.uses || []).includes(o.id) ? 'checked' : ''}> ${esc(o.name)}</label>`).join('')}</div>` : ''}
      <div class="grid g2"><label style="font-weight:400;align-self:end"><input type="checkbox" name="timed" style="width:auto" ${r.timed ? 'checked' : ''}> <b>Ask for the approximate arrival time</b><br><span class="small muted">For items several families book on the same day (e.g. 10th Day Kriya). Set “Bookings allowed per slot” above to how many can come.</span></label>
      <label>Time each booking takes (hours)<input name="duration" type="number" min="0.5" max="12" step="0.5" value="${esc(r.duration || 4)}"></label></div>
      <label>Notes / terms<input name="notes" value="${esc(r.notes || '')}"></label>
      <label>Included in the charge <span class="muted">(printed on the receipt, e.g. “Ganga Ghat, utensils, asans, chairs”)</span><input name="includes" maxlength="200" value="${esc(r.includes || '')}"></label>
      <label style="font-weight:400"><input type="checkbox" name="active" style="width:auto" ${r.active ? 'checked' : ''}> Active (available for booking)</label>
      <div class="row" style="justify-content:flex-end"><button class="btn primary">Save</button></div></form>`);
    $('#rs-form').onsubmit = async (e) => {
      e.preventDefault(); const x = formData(e.target); x.active = !!e.target.active.checked; x.timed = !!e.target.timed.checked;
      if (!x.name) return toast('Name is required.', 'bad');
      const slots = [], slotRates = {};
      for (const line of x.slots.split('\n').map(s => s.trim()).filter(Boolean)) { const [n, rt] = line.split('|').map(s => s.trim()); if (slots.includes(n)) continue; slots.push(n); if (rt !== undefined && rt !== '' && !isNaN(Number(rt))) slotRates[n] = Number(rt); }
      if (!slots.length) return toast('Add at least one slot.', 'bad');
      if (!isNew) {
        const future = db().bookings.filter(b => b.resourceId === r.id && b.status !== 'cancelled' && b.date >= today());
        const lost = future.filter(b => !slots.includes(b.slot));
        if (lost.length) return toast(`Slot(s) ${[...new Set(lost.map(b => b.slot))].join(', ')} have future bookings – cannot remove.`, 'bad');
        if (!x.active && future.length && !(await ask('Deactivate', `${future.length} future booking(s) exist. They remain valid. Deactivate anyway?`))) return;
      }
      const addons = []; for (const line of (x.addons || '').split('\n').map(s => s.trim()).filter(Boolean)) { const def = /\*\s*$/.test(line); const [n, rt] = line.replace(/\*\s*$/, '').split('|').map(s => s.trim()); if (n) addons.push({ name: n, rate: round2(Number(rt) || 0), default: def }); }
      const uses = [...e.target.querySelectorAll('[data-uses]')].filter(c => c.checked).map(c => c.dataset.uses);
      Object.assign(r, { addons, uses, name: x.name, kind: x.kind, rate: round2(x.rate), advance: round2(x.advance), capacity: Math.max(1, Number(x.capacity) || 1), color: x.color, slots, slotRates, notes: x.notes, includes: String(x.includes || '').trim(), active: x.active, timed: x.timed, duration: Math.min(12, Math.max(0.5, Number(x.duration) || 4)) });
      if (isNew) { r.id = U.uid(); db().resources.push(r); }
      await Store.commit(isNew ? 'RESOURCE_ADD' : 'RESOURCE_EDIT', `${r.name} rate ${r.rate} adv ${r.advance}`); m.close(); toast('Saved', 'ok'); done();
    };
  }

  return { calendar, list, resourceList, editResource, conflict, conflictFor, fmtTime, span, spanDays, spanUnits, period };
})();
