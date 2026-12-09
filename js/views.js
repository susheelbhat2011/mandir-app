/* Screens (except bookings – see bookings.js). */
'use strict';
const V = (() => {
  const { $, $$, esc, inr, fmtDate, today, fy, fyRange, sum, round2, toast, modal, ask, formData } = U;
  const db = () => Store.db;
  const S = () => Store.db.settings;
  const can = (p) => App.can(p);
  const popts = (pairs, sel) => pairs.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(sel) ? 'selected' : ''}>${esc(t)}</option>`).join('');
  const opts = (arr, sel) => arr.map(x => `<option ${x === sel ? 'selected' : ''}>${esc(x)}</option>`).join('');
  const userName = (username) => (db().users.find(u => u.username === username) || {}).name || username;

  // ================= shared data helpers =================
  const findDevotee = (mobile) => db().devotees.find(d => d.mobile === U.cleanMobile(mobile));
  const TITLES = ['', 'Shri', 'Smt.', 'Mr.', 'Mrs.', 'Ms.', 'Dr.', 'Kumari', 'Late', 'M/s'];
  const STATES = ['Haryana', 'Delhi', 'Uttar Pradesh', 'Rajasthan', 'Punjab', 'Himachal Pradesh', 'Jammu & Kashmir', 'Uttarakhand', 'Chandigarh', 'Maharashtra', 'Karnataka', 'Tamil Nadu', 'Telangana', 'Andhra Pradesh', 'Kerala', 'Gujarat', 'Madhya Pradesh', 'Chhattisgarh', 'Bihar', 'Jharkhand', 'West Bengal', 'Odisha', 'Assam', 'Goa', 'Sikkim', 'Tripura', 'Meghalaya', 'Manipur', 'Mizoram', 'Nagaland', 'Arunachal Pradesh', 'Ladakh', 'Puducherry', 'Andaman & Nicobar', 'Dadra & Nagar Haveli and Daman & Diu', 'Lakshadweep'];
  const TITLE_RE = /^(shri|shree|sri|smt\.?|mr\.?|mrs\.?|ms\.?|dr\.?|kumari|km\.?|late|m\/s\.?)\s+/i;
  const normTitle = (t) => { t = String(t || '').trim(); if (!t) return ''; const f = TITLES.find(x => x && x.replace('.', '').toLowerCase() === t.replace('.', '').toLowerCase()); return f || U.titleCase(t); };
  const composeName = (o) => [o.title, o.firstName, o.lastName].filter(Boolean).join(' ').trim();
  const composeAddress = (o) => { const cs = [o.city, o.state].filter(Boolean).join(', '); return [o.addr1, o.addr2, cs + (o.pin ? ' - ' + o.pin : '')].map(x => String(x || '').trim()).filter(Boolean).join(', '); };
  function splitName(full) {
    full = String(full || '').trim().replace(/\s+/g, ' '); let title = '';
    const m = full.match(TITLE_RE); if (m) { title = normTitle(m[1]); full = full.slice(m[0].length); }
    const parts = full.split(' ').filter(Boolean);
    return { title, firstName: U.titleCase(parts.length > 1 ? parts.slice(0, -1).join(' ') : parts.join(' ')), lastName: U.titleCase(parts.length > 1 ? parts[parts.length - 1] : '') };
  }
  /** Bring any person-shaped input (full name/address or split fields) to the standard field set. */
  function normPerson(x) {
    const o = {};
    const has = (k) => x[k] !== undefined && String(x[k]).trim() !== '';
    if (has('firstName') || has('lastName')) { o.title = normTitle(x.title); o.firstName = U.titleCase(x.firstName || ''); o.lastName = U.titleCase(x.lastName || ''); }
    else if (has('name')) Object.assign(o, splitName(x.name), has('title') ? { title: normTitle(x.title) } : {});
    for (const k of ['addr1', 'addr2', 'city', 'state']) if (has(k)) o[k] = k === 'city' || k === 'state' ? U.titleCase(x[k]) : String(x[k]).trim();
    if (!has('addr1') && has('address') && !has('city')) o.addr1 = String(x.address).trim();
    if (has('pin')) o.pin = String(x.pin).replace(/\D/g, '');
    if (has('pan')) o.pan = String(x.pan).toUpperCase().trim();
    if (has('email')) o.email = String(x.email).trim().toLowerCase();
    for (const k of ['type', 'memberNo', 'dob', 'notes']) if (has(k)) o[k] = String(x[k]).trim();
    if (has('waMobile')) o.waMobile = U.cleanMobile(x.waMobile);
    return o;
  }
  const PERSON_KEYS = ['title', 'firstName', 'lastName', 'addr1', 'addr2', 'city', 'state', 'pin', 'pan', 'email', 'type', 'memberNo', 'dob', 'notes', 'waMobile'];
  /** Create or update a devotee by mobile. Only non-empty incoming values overwrite. Returns devotee. */
  function upsertDevotee(x, { overwrite = true } = {}) {
    const mobile = U.cleanMobile(x.mobile); const n = normPerson(x);
    let d = findDevotee(mobile); const changes = [];
    if (!d) {
      d = { id: U.uid(), mobile, title: '', firstName: '', lastName: '', addr1: '', addr2: '', city: '', state: '', pin: '', pan: '', email: '', type: 'Devotee', memberNo: '', dob: '', notes: '', createdAt: Date.now(), updatedAt: Date.now(), createdBy: Store.session.username };
      Object.assign(d, n); db().devotees.push(d); changes.push('new');
    } else if (overwrite) {
      for (const k of PERSON_KEYS) if (n[k] !== undefined && n[k] !== '' && n[k] !== d[k]) { changes.push(k); d[k] = n[k]; }
      if (changes.length) d.updatedAt = Date.now();
    }
    d.name = composeName(d); d.address = composeAddress(d);
    return { devotee: d, changes };
  }
  /** One-time upgrade of older records (single name/address fields) to the split field set. */
  function normalizeDevotees() {
    let n = 0;
    for (const d of db().devotees) {
      if (d.firstName === undefined) { Object.assign(d, { title: '', firstName: '', lastName: '', addr1: '', addr2: '', city: '', state: '', pin: '' }, splitName(d.name), { addr1: d.address || '' }); n++; }
      d.name = composeName(d) || d.name; d.address = composeAddress(d);
    }
    return n;
  }
  const activeDonations = () => db().donations.filter(d => d.status !== 'void' && d.chequeStatus !== 'bounced');
  const realizedDonations = () => activeDonations().filter(d => d.chequeStatus !== 'pending');
  const accountOf = (mode) => /^cash$/i.test(mode) ? 'Cash' : 'Bank';

  /** Unified ledger entries (realized only). */
  function ledger(from, to) {
    const e = [];
    for (const d of realizedDonations()) {
      if ((from && d.date < from) || (to && d.date > to)) continue;
      e.push({ date: d.date, type: 'income', category: 'Donation – ' + (d.purpose || 'Donation'), description: `${d.receiptNo} · ${d.name}`, doc: d.receiptNo, amount: d.amount, account: accountOf(d.mode), mode: d.mode, ref: d.chequeNo || d.upiRef || '', src: 'receipt', id: d.id, ts: d.createdAt });
    }
    for (const t of db().transactions) {
      if (t.status === 'void' || t.status === 'pending') continue; // pending = voucher waiting for approval
      if ((from && t.date < from) || (to && t.date > to)) continue;
      if (t.type === 'contra') { e.push({ date: t.date, type: 'contra', category: t.direction === 'b2c' ? 'Contra – Bank → Cash' : 'Contra – Cash → Bank', description: t.description, amount: t.amount, account: t.direction === 'b2c' ? 'Cash' : 'Bank', direction: t.direction, mode: 'Transfer', ref: t.reference || '', src: 'manual', id: t.id, ts: t.createdAt }); continue; }
      e.push({ date: t.date, type: t.type, category: t.category, description: t.description + (t.party ? ' · ' + t.party : ''), doc: t.voucherNo || '', amount: t.amount, account: accountOf(t.mode), mode: t.mode, ref: t.reference || '', src: t.source === 'import' ? 'import' : 'manual', id: t.id, ts: t.createdAt });
    }
    return e.sort((a, b) => a.date.localeCompare(b.date) || (a.ts || 0) - (b.ts || 0));
  }
  function balances(upto) {
    const s = S(); let cash = Number(s.openingCash) || 0, bank = Number(s.openingBank) || 0;
    for (const e of ledger(s.openingDate || null, upto)) {
      if (e.type === 'contra') { const k = e.direction === 'b2c' ? 1 : -1; cash += k * e.amount; bank -= k * e.amount; continue; }
      const sign = e.type === 'income' ? 1 : -1; if (e.account === 'Cash') cash += sign * e.amount; else bank += sign * e.amount;
    }
    return { cash: round2(cash), bank: round2(bank) };
  }
  function bookingFinance(b) {
    const paid = sum(db().donations.filter(d => d.bookingId === b.id && d.status !== 'void' && d.chequeStatus !== 'bounced'), d => d.amount);
    const total = round2((Number(b.rate) || 0) + sum(b.addons || [], a => Number(a.rate) || 0) - (Number(b.discount) || 0));
    return { paid, total, pending: Math.max(0, round2(total - paid)), advanceDue: Math.max(0, round2((Number(b.advance) || 0) - paid)) };
  }

  function periodPicker(id, preset = 'fy') {
    return `<select id="${id}-preset">
      <option value="today">Today</option><option value="month">This month</option><option value="lastmonth">Last month</option>
      <option value="fy" selected>This financial year</option><option value="lastfy">Last financial year</option><option value="all">All time</option><option value="custom">Custom…</option></select>
      <input type="date" id="${id}-from"> <input type="date" id="${id}-to">`;
  }
  function wirePeriod(id, onChange) {
    const p = $('#' + id + '-preset'), f = $('#' + id + '-from'), t = $('#' + id + '-to');
    const set = (fire) => {
      const td = today(), d = U.parseISO(td);
      const v = p.value;
      if (v === 'today') { f.value = td; t.value = td; }
      if (v === 'month') { f.value = td.slice(0, 8) + '01'; t.value = td; }
      if (v === 'lastmonth') { const a = new Date(d.getFullYear(), d.getMonth() - 1, 1), b = new Date(d.getFullYear(), d.getMonth(), 0); f.value = U.toISO(a); t.value = U.toISO(b); }
      if (v === 'fy') { [f.value, t.value] = fyRange(fy(td)); }
      if (v === 'lastfy') { const y = Number(fy(td).slice(0, 4)) - 1; [f.value, t.value] = fyRange(y + '-' + String((y + 1) % 100).padStart(2, '0')); }
      if (v === 'all') { f.value = ''; t.value = ''; }
      f.disabled = t.disabled = v !== 'custom';
      if (fire !== false) onChange();
    };
    p.onchange = () => set(); f.onchange = t.onchange = onChange; set(false);
    return () => ({ from: f.value || null, to: t.value || null });
  }

  // ================= DASHBOARD =================
  function dashboard(el) {
    const td = today(), curFy = fy(td), [fyFrom, fyTo] = fyRange(curFy), monthFrom = td.slice(0, 8) + '01';
    const act = activeDonations();
    const todayD = act.filter(d => d.date === td), monthD = act.filter(d => d.date >= monthFrom && d.date <= td), fyD = act.filter(d => d.date >= fyFrom && d.date <= fyTo);
    const fyL = ledger(fyFrom, fyTo);
    const fyInc = sum(fyL.filter(e => e.type === 'income'), e => e.amount), fyExp = sum(fyL.filter(e => e.type === 'expense'), e => e.amount);
    const bal = balances(td);
    const pendCheques = db().donations.filter(d => d.status !== 'void' && d.chequeStatus === 'pending');
    const upcoming = db().bookings.filter(b => b.status !== 'cancelled' && b.date >= td && b.date <= U.addDays(td, 30));
    const dues = db().bookings.filter(b => b.status !== 'cancelled').map(b => ({ b, f: bookingFinance(b) })).filter(x => x.f.pending > 0);
    const newDev = db().devotees.filter(d => U.toISO(new Date(d.createdAt)) >= monthFrom).length;
    const lastB = db().lastBackupAt; const daysSinceBackup = lastB ? Math.floor((Date.now() - lastB) / 864e5) : null;

    const me = Store.session || {}, hr = new Date().getHours();
    const greet = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
    const longDate = new Date(td + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const todayAmt = sum(todayD, d => d.amount), surplus = fyInc - fyExp, spentRaw = fyInc > 0 ? Math.round(fyExp * 100 / fyInc) : 0, spentPct = Math.min(100, spentRaw);
    const paytmN = typeof UpiReceipts !== 'undefined' && can('donate') ? UpiReceipts.count() : 0;
    const initials = (n) => String(n || '?').trim().split(/\s+/).map(w => w[0] || '').join('').slice(0, 2).toUpperCase();
    const modeIc = { Cash: '💵', Cheque: '🧾', UPI: '📲', 'Bank Transfer': '🏦', Card: '💳', Paytm: '📲' };
    const stat = (label, value, sub, cls = '') => `<div class="ds-row ${cls}"><div><div class="ds-l">${esc(label)}</div>${sub ? `<div class="ds-s">${sub}</div>` : ''}</div><div class="ds-v">${value}</div></div>`;
    const group = (ic, tone, title, link, big, bigSub, rows) => `<section class="ds-card ds-${tone}"><header><span class="ds-ic">${ic}</span><h3>${esc(title)}</h3>${link ? `<a href="${link[0]}">${esc(link[1])} →</a>` : ''}</header>
        <div class="ds-big">${big}</div><div class="ds-bigsub">${bigSub}</div><div class="ds-rows">${rows}</div></section>`;
    // home tiles: what this person can do, in the order people use them most
    const tiles = [
      can('donate') && ['#/donate', '🙏', 'New Donation', 't1'],
      ['#payqr', '📱', 'Payment QR', 't2'],
      paytmN && ['#/paytm', '📲', `Paytm receipts`, 't3', paytmN],
      ['#/receipts', '🧾', 'Receipts', 't4'],
      can('expense') && ['#/expenses', '💸', 'Expenses', 't5'],
      ['#/calendar', '📅', 'Booking Calendar', 't6'],
      ['#/devotees', '👥', 'Members', 't7'],
      reportKinds().some(([k]) => !['mis', 'analysis', 'insights'].includes(k) && canReport(k)) && ['#/reports', '📈', 'Reports', 't1'],
      canReport('insights') && ['#/insights', '💡', 'Insights', 't4'],
      can('accounts') && ['#/accounts', '📒', 'Accounts', 't3'],
      can('accounts') && ['#/trustees', '🏛️', 'Trustees', 't2'],
      can('social') && [U.SOCIAL_STUDIO_URL, '📣', 'Social posts ↗', 't5'],
      ['#/backup', '💾', 'Backup', 't7'],
      ['#/flowcharts', '🗺️', 'How it works', 't6'],
    ].filter(Boolean);
    el.innerHTML = `<div class="dash">
      <section class="dash-hero">
        <div class="dh-left">
          <div class="dh-date">${esc(longDate)} · FY ${esc(curFy)}</div>
          <h2 class="dh-hello">${greet}, ${esc(String(me.name || '').split(' ')[0] || 'Namaste')} <span aria-hidden="true">🙏</span></h2>
          <div class="dh-today"><span class="dh-label">Today's collection</span><span class="dh-amt">${inr(todayAmt)}</span><span class="dh-cnt">${todayD.length} receipt${todayD.length === 1 ? '' : 's'}${upcoming.filter(b => b.date === td).length ? ` · ${upcoming.filter(b => b.date === td).length} booking(s) today` : ''}</span></div>
        </div>
        <figure class="dh-art" aria-hidden="true"><img src="assets/temple-thumb.jpg" alt=""></figure>
      </section>
      <h3 class="home-h">What would you like to do?</h3>
      <nav class="home-tiles" aria-label="Quick actions">${tiles.map(([h, ic, t, tone, n]) => `<a class="home-tile" href="${h}"${h.startsWith('https://') ? ' target="_blank" rel="noopener"' : ''}><span class="ht-ic ${tone}">${ic}</span><span class="ht-t">${t}</span>${n ? `<b class="ht-n">${n}</b>` : ''}</a>`).join('')}</nav>
      <div class="dash-alerts">
      ${secondAdminBox()}
      ${Finance.dashboardBox()}
      ${(() => { const d = can('users') && typeof Security !== 'undefined' ? Security.tokenDays() : null; return d !== null && d <= 30 ? `<div class="warnbox">🔑 The GitHub access token ${d > 0 ? `expires in <b>${d} day${d === 1 ? '' : 's'}</b>` : '<b>has expired</b> – devices cannot sync'}. Create a new fine-grained token for the same repository, then <a href="#/cloud">Cloud Sync → 🔑 Update token / link code</a>, and enter the new date in the <a href="#/security">🛡️ Security check</a>.</div>` : ''; })()}
      ${can('accounts') && Categorise.count() ? `<div class="warnbox">🏷️ <b>${Categorise.count()}</b> bank / Paytm entries (${inr(sum(Categorise.pending(), t => t.amount))}) were put under a guessed category. <a href="#/categorise">Tell the app what they are</a> – it takes one click per payee.</div>` : ''}
      ${daysSinceBackup === null || daysSinceBackup >= 7 ? `<div class="warnbox">💾 ${daysSinceBackup === null ? 'No backup has been taken yet.' : `Last backup was ${daysSinceBackup} days ago.`} ${Store.cloud.enabled ? 'The cloud keeps the shared copy, but keep your own copy too' : 'Data is stored only in this browser'} – <a href="#/backup">download a backup now</a> and keep it on a pen-drive / Google Drive.</div>` : ''}
      </div>
      <div class="ds-grid">
        ${group('🙏', 'saffron', 'Collections', ['#/receipts', 'Receipts'], inr(sum(monthD, d => d.amount)), `This month · ${monthD.length} receipt${monthD.length === 1 ? '' : 's'}`,
          stat('Today', inr(todayAmt), `${todayD.length} receipt(s)`) + stat('Financial year ' + curFy, inr(sum(fyD, d => d.amount)), `${fyD.length} receipts · ${new Set(fyD.map(d => d.mobile)).size} donors`))}
        ${group('📊', surplus >= 0 ? 'green' : 'red', 'Income & expenses', ['#/reports', 'Reports'], inr(Math.abs(surplus)), `${surplus >= 0 ? 'Surplus' : 'Deficit'} this year · ${fyInc > 0 ? `expenses are ${spentRaw}% of income` : 'no income yet'}`,
          `<div class="ds-meter" title="Expenses as a share of income"><i style="width:${spentPct}%"></i></div>` + stat('Income', inr(fyInc), 'Realised donations + other income', 'pos') + stat('Expenses', inr(fyExp), `${fyL.filter(e => e.type === 'expense').length} entries`, 'neg'))}
        ${group('🏦', 'blue', 'Cash & bank', ['#/accounts', 'Accounts'], inr(bal.cash + bal.bank), 'Total cash and bank today',
          stat('Cash in hand', inr(bal.cash), 'Opening balance + cash entries') + stat('Bank balance', inr(bal.bank), 'Excludes uncleared cheques') + stat('Pending cheques', inr(sum(pendCheques, d => d.amount)), `${pendCheques.length} awaiting clearance`, pendCheques.length ? 'warn' : ''))}
        ${group('📅', 'purple', 'Devotees & bookings', ['#/bookings', 'Bookings'], db().devotees.length.toLocaleString('en-IN'), `Members / devotees · ${newDev} new this month`,
          stat('Bookings – next 30 days', String(upcoming.length), `${upcoming.filter(b => b.date === td).length} today`) + stat('Booking dues pending', inr(sum(dues, x => x.f.pending)), `${dues.length} booking(s) with balance`, dues.length ? 'warn' : ''))}
      </div>
      <div class="dash-charts">
        <section class="card dc-main"><div class="card-head"><h3>Income vs expenses – FY ${esc(curFy)}</h3><div class="spacer"></div><span class="small muted">month by month</span></div><div class="chart" id="ch-month"></div></section>
        <section class="card dc-side"><div class="card-head"><h3>Donations this FY</h3><div class="spacer"></div>
          <div class="seg" id="ch-seg"><button data-k="purpose" class="on">By purpose</button><button data-k="mode">By mode</button></div></div>
          <div id="ch-purpose"></div><div id="ch-mode" class="hidden"></div></section>
      </div>
      <div class="dash-lists">
        <section class="card"><div class="card-head"><h3>🧾 Recent receipts</h3><div class="spacer"></div><a href="#/receipts">All receipts →</a></div>
          <ul class="dl">${db().donations.slice(-7).reverse().map(d => `<li class="${d.status === 'void' ? 'void' : ''}"><span class="dl-av">${esc(initials(d.name))}</span>
            <div class="dl-main"><b>${esc(d.name)}</b><span>${esc(d.receiptNo)} · ${esc(fmtDate(d.date))} · ${modeIc[d.mode] || '•'} ${esc(d.mode)}${d.status === 'void' ? ' · <em>cancelled</em>' : ''}</span></div>
            <div class="dl-amt">${inr(d.amount)}</div></li>`).join('') || '<li class="dl-empty">No receipts yet. <a href="#/donate">Issue the first receipt →</a></li>'}</ul></section>
        <section class="card"><div class="card-head"><h3>📅 Upcoming bookings</h3><div class="spacer"></div><a href="#/bookings">All bookings →</a></div>
          <ul class="dl">${upcoming.sort((a, b) => a.date.localeCompare(b.date)).slice(0, 7).map(b => { const r = db().resources.find(x => x.id === b.resourceId) || {}; const f = bookingFinance(b); const dt = new Date(b.date + 'T00:00:00');
            return `<li><span class="dl-date"><b>${dt.getDate()}</b>${esc(U.MONTHS[dt.getMonth()])}</span>
            <div class="dl-main"><b>${esc(r.name || 'Booking')}</b><span>${esc(b.slot || '')}${b.arrival ? ' ' + esc(Bookings.fmtTime(b.arrival)) : ''}${b.slot ? ' · ' : ''}${esc(b.name)} · ${esc(b.mobile)}</span></div>
            <div class="dl-amt">${f.pending ? `<span class="badge bad">${inr(f.pending)} due</span>` : '<span class="badge ok">Paid</span>'}</div></li>`; }).join('') || '<li class="dl-empty">No bookings in the next 30 days. <a href="#/calendar">Open the calendar →</a></li>'}</ul></section>
      </div>
      ${CloudView.dashboardCard()}</div>`;
    // monthly chart (Apr..Mar)
    const labels = [], inc = [], exp = []; const y0 = Number(curFy.slice(0, 4));
    for (let i = 0; i < 12; i++) {
      const m = (3 + i) % 12, y = y0 + (3 + i >= 12 ? 1 : 0), key = y + '-' + String(m + 1).padStart(2, '0');
      labels.push(U.MONTHS[m]);
      inc.push(sum(fyL.filter(e => e.type === 'income' && e.date.startsWith(key)), e => e.amount));
      exp.push(sum(fyL.filter(e => e.type === 'expense' && e.date.startsWith(key)), e => e.amount));
    }
    Charts.groupedBars($('#ch-month'), labels, [{ name: 'Income', color: '#257de0', values: inc }, { name: 'Expenses', color: '#f47230', values: exp }]);
    const groupBy = (arr, k) => Object.entries(arr.reduce((a, d) => { a[d[k]] = (a[d[k]] || 0) + d.amount; return a; }, {})).map(([label, value]) => ({ label, value }));
    $('#us-2nd') && ($('#us-2nd').onclick = () => secondAdmin(() => dashboard(el)));
    Finance.wireDashboard(el, () => dashboard(el));
    Charts.hbars($('#ch-purpose'), groupBy(fyD, 'purpose'), { color: '#257de0' });
    Charts.hbars($('#ch-mode'), groupBy(fyD, 'mode'), { color: '#00b894' });
    $('#ch-seg').onclick = (e) => { const k = e.target.dataset.k; if (!k) return; $$('#ch-seg button').forEach(b => b.classList.toggle('on', b === e.target)); $('#ch-purpose').classList.toggle('hidden', k !== 'purpose'); $('#ch-mode').classList.toggle('hidden', k !== 'mode'); };
  }

  // ================= NEW DONATION =================
  function donate(el, params = {}) {
    if (!can('donate')) return denied(el);
    const s = S(); const td = today();
    const booking = params.booking ? db().bookings.find(b => b.id === params.booking) : null;
    const bdev = booking && findDevotee(booking.mobile);
    const pre = booking ? { ...(bdev || normPerson(booking)), mobile: booking.mobile, purpose: s.donationPurposes.includes('Puja / Venue Booking') ? 'Puja / Venue Booking' : s.donationPurposes[0], amount: bookingFinance(booking).advanceDue || bookingFinance(booking).pending } : {};
    if (!booking) { if (params.amount) pre.amount = params.amount; if (params.mobile) pre.mobile = params.mobile; }
    const stmtLink = params.stmt && params.line ? { stmt: params.stmt, line: params.line } : null;
    const res = booking && db().resources.find(r => r.id === booking.resourceId);
    // remarks start with the "on account of" choice (plus the booking details); the user adds any other remark after it
    const autoRemark = (p) => p + (booking ? ` – ${res ? res.name + ', ' : ''}${Bookings.span(booking) ? Bookings.period(booking) + ' (' + booking.slot : fmtDate(booking.date) + (booking.slot ? ' (' + booking.slot : '')}${booking.slot ? (booking.arrival ? ', about ' + Bookings.fmtTime(booking.arrival) : '') + ')' : ''}, Booking ${booking.bookingNo}` : '');
    const remark0 = autoRemark(pre.purpose || s.donationPurposes[0]);
    el.innerHTML = `<h2>${booking ? 'Booking Payment' : 'New Donation'}</h2>
      ${stmtLink ? '<div class="warnbox">Creating a receipt for an unmatched bank / Paytm entry – it will be linked automatically when saved.</div>' : ''}${booking ? `<div class="warnbox">Payment for booking <b>${esc(booking.bookingNo)}</b> – ${esc(res && res.name)} on ${esc(fmtDate(booking.date))} (${esc(booking.slot)}). Balance due: <b>${inr(bookingFinance(booking).pending)}</b></div>` : ''}
      <form id="don-form" class="card" autocomplete="off" novalidate>
        <div class="grid g3">
          <label>Mobile number *<input name="mobile" id="f-mobile" inputmode="numeric" maxlength="14" placeholder="10-digit mobile" required value="${esc(pre.mobile || '')}"></label>
          <label>Date *<input type="date" name="date" value="${esc(params.date || td)}" max="${td}" min="${U.addDays(td, -(can('backdate') ? 3650 : Number(s.backdateDays) || 0))}" required></label>
          <label>On account of *<select name="purpose">${opts(s.donationPurposes, pre.purpose || s.donationPurposes[0])}</select></label>
        </div>
        <div class="lookup-status" id="lookup-status"></div>
        ${personFields(pre)}
        <div class="grid g3">
          <label>Amount (₹) *<input name="amount" id="f-amount" type="number" min="1" step="0.01" required value="${pre.amount || ''}"></label>
          <label>Mode of payment *<select name="mode" id="f-mode">${opts(s.modes, params.mode && s.modes.includes(params.mode) ? params.mode : 'Cash')}</select></label>
          <label>Reference shown in bank / Paytm (optional)<input name="bankNote" maxlength="60" placeholder="for reconciliation"></label>
        </div>
        <div class="amount-words" id="amount-words"></div>
        <div class="pq-inline hidden" id="don-qr"><button type="button" class="btn" data-payqr data-amount-from="#f-amount">📱 Show payment QR to the devotee</button> <span class="small muted">opens the trust's QR full-screen, with the amount</span></div>
        <div class="grid g4 hidden" id="cheque-fields">
          <label>Cheque / DD No. *<input name="chequeNo" id="f-chq" inputmode="numeric" maxlength="12"><span class="small" id="chq-hint"></span></label>
          <label>Cheque date *<input name="chequeDate" type="date"></label>
          <label>Drawn on – Bank *<select name="chqBank" id="f-bank"><option value="">— choose the bank —</option>${bankList().map(b => `<option value="${esc(b)}">${esc(b)}</option>`).join('')}<option value="__other">Other bank (type the name)…</option></select></label>
          <label id="f-bank-otherl" class="hidden">Bank name (not in the list) *<input name="chqBankOther" maxlength="60" placeholder="type the bank's full name">
            <span class="chk small" style="font-weight:400;display:flex;gap:6px;margin-top:4px"><input type="checkbox" name="chqBankAdd" checked style="width:auto"> Add it to the bank list for next time</span></label>
          <label>Branch<input name="chqBranch" id="f-branch" maxlength="50" list="dl-branches" placeholder="e.g. Sector 14, Gurugram"></label>
          <datalist id="dl-branches"></datalist>
        </div>
        <div class="grid g3 hidden" id="ref-fields">
          <label>UPI / UTR / Transaction ref. *<input name="upiRef" maxlength="40" value="${esc(params.ref || '')}"></label>
        </div>
        <label>Remarks – printed on the receipt as “on account of”<input name="remarks" id="f-remarks" maxlength="250" value="${esc(remark0)}" placeholder="e.g. Annadaan – in memory of …">
          <span class="small muted" style="font-weight:400">Filled in from <b>On account of</b>. Type any other remark after it, e.g. “ – in memory of Late Sh. …”.</span></label>
        <div id="don-warn"></div>
        <div class="row" style="justify-content:flex-end"><button type="reset" class="btn">Clear</button><button class="btn primary" type="submit" id="don-save">Save &amp; Generate Receipt</button></div>
      </form>`;
    const f = $('#don-form'), mob = $('#f-mobile'), amt = $('#f-amount'), mode = $('#f-mode');
    const qrMode = () => $('#don-qr').classList.toggle('hidden', !/upi|paytm|phonepe|gpay|google|bhim|qr|online/i.test(mode.value)); mode.addEventListener('change', qrMode); qrMode();
    const lookup = () => {
      const m = U.cleanMobile(mob.value); const st = $('#lookup-status');
      if (m.length < 10) { st.innerHTML = ''; return; }
      if (!U.isMobile(m)) { st.innerHTML = '<span class="error">Enter a valid 10-digit Indian mobile number.</span>'; return; }
      const d = findDevotee(m);
      if (d) {
        fillPerson(f, d);
        const cnt = db().donations.filter(x => x.mobile === m && x.status !== 'void');
        st.innerHTML = `<span class="badge ok">✔ ${esc(d.type || 'Devotee')} found</span> ${esc(d.name)}${d.memberNo ? ' · Member No. ' + esc(d.memberNo) : ''} · ${cnt.length} earlier donation(s) totalling ${inr(sum(cnt, x => x.amount))}. Details filled – edit if they have changed.`;
      } else st.innerHTML = '<span class="badge info">New devotee</span> Not in the database – details will be saved automatically.';
    };
    mob.addEventListener('input', () => { mob.value = mob.value.replace(/[^\d+ ]/g, ''); if (U.cleanMobile(mob.value).length >= 10) lookup(); else $('#lookup-status').innerHTML = ''; });
    mob.addEventListener('blur', lookup);
    const words = () => { $('#amount-words').textContent = U.amountInWords(amt.value); checkWarn(); };
    const modeUI = () => {
      const m = mode.value; $('#cheque-fields').classList.toggle('hidden', !/cheque|check|draft|\bd\.?d\b/i.test(m));
      $('#ref-fields').classList.toggle('hidden', !/upi|transfer|neft|card/i.test(m)); checkWarn();
    };
    const checkWarn = () => {
      const a = Number(amt.value) || 0, m = mode.value; const w = [];
      if (/^cash$/i.test(m) && a >= 200000) w.push('<b>Cash of ₹2,00,000 or more cannot be accepted</b> (Income-tax Act Sec. 269ST). Ask for cheque / bank transfer.');
      else if (/^cash$/i.test(m) && a > 2000) w.push('Cash donations above ₹2,000 are not eligible for 80G tax deduction for the donor.');
      if (/card/i.test(m)) w.push(esc(s.note1));
      if (a > 500000) w.push('Large amount – please double-check the figure before saving.');
      $('#don-warn').innerHTML = w.length ? `<div class="warnbox">${w.join('<br>')}</div>` : '';
    };
    amt.oninput = words; mode.onchange = modeUI; modeUI(); words();
    const bankSel = $('#f-bank');
    bankSel.onchange = () => {
      $('#f-bank-otherl').classList.toggle('hidden', bankSel.value !== '__other');
      // branches used before with this bank
      const b = bankSel.value.toLowerCase();
      $('#dl-branches').innerHTML = [...new Set(db().donations.map(d => String(d.bankDrawn || '')).filter(v => v.toLowerCase().startsWith(b + ',')).map(v => v.slice(b.length + 1).trim()))].map(v => `<option value="${esc(v)}">`).join('');
    };
    $('#f-chq').oninput = () => { const v = $('#f-chq').value.trim(), n = v.replace(/\D/g, '').length;
      $('#chq-hint').innerHTML = !v || /^\d{6}$/.test(v) ? '' : `<span class="badge warn">${n} digit${n === 1 ? '' : 's'}${/\D/.test(v) ? ' + letters/symbols' : ''}</span> cheque numbers are normally 6 digits – you can still save it as entered`; };
    const rem = $('#f-remarks'); let auto = remark0;
    f.purpose.addEventListener('change', () => {
      const nx = autoRemark(f.purpose.value), v = rem.value;
      if (!v.trim()) rem.value = nx;
      else if (v.startsWith(auto)) rem.value = nx + v.slice(auto.length);
      else rem.value = nx + ' – ' + v.replace(/^\s*[–-]\s*/, '');
      auto = nx;
    });
    if (pre.mobile) lookup();
    f.addEventListener('reset', () => setTimeout(() => { $('#lookup-status').innerHTML = ''; auto = remark0; bankSel.onchange(); modeUI(); words(); }, 0));
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('#don-save'); if (btn.disabled) return;
      const x = formData(f);
      if (/cheque|check|draft|\bd\.?d\b/i.test(x.mode)) { const bk = x.chqBank === '__other' ? String(x.chqBankOther || '').trim() : x.chqBank; x.bankDrawn = bk ? bk + (String(x.chqBranch || '').trim() ? ', ' + x.chqBranch.trim() : '') : ''; }
      const err = validateDonation(x);
      if (err) return toast(err, 'bad');
      x.mobile = U.cleanMobile(x.mobile); x.amount = round2(x.amount); Object.assign(x, normPerson(x)); x.name = composeName(x); x.address = composeAddress(x);
      const dup = db().donations.find(d => d.status !== 'void' && d.mobile === x.mobile && d.amount === x.amount && d.date === x.date);
      if (dup && !(await ask('Possible duplicate', `Receipt <b>${esc(dup.receiptNo)}</b> for ${inr(dup.amount)} was already issued to ${esc(dup.name)} on this date. Issue another receipt?`, { okText: 'Yes, issue another' }))) return;
      if (/cheque|check|draft|\bd\.?d\b/i.test(x.mode) && !/^\d{6}$/.test(x.chequeNo) && !(await ask('Check the cheque / DD number', `Cheque and DD numbers are normally <b>6 digits</b>. You entered <b>${esc(x.chequeNo)}</b> (${x.chequeNo.replace(/\D/g, '').length} digit${x.chequeNo.replace(/\D/g, '').length === 1 ? '' : 's'}${/\D/.test(x.chequeNo) ? ', with letters or symbols' : ''}).<br>Save it exactly as entered?`, { okText: 'Yes, save as entered' }))) return;
      if (x.amount >= 100000 && !(await ask('Confirm amount', `Please confirm the amount: <b>${inr(x.amount)}</b><br>(${esc(U.amountInWords(x.amount))})`, { okText: 'Amount is correct' }))) return;
      btn.disabled = true;
      try {
        if (Store.cloud.enabled) await Store.cloud.beforeNumber();
        const { devotee, changes } = upsertDevotee(x);
        let d = {
          id: U.uid(), receiptNo: Store.nextNo('R', x.date), fy: fy(x.date), date: x.date, devoteeId: devotee.id,
          mobile: x.mobile, name: devotee.name, address: devotee.address, city: devotee.city, state: devotee.state, pin: devotee.pin, email: x.email || '', pan: x.pan || '', waMobile: devotee.waMobile || '', bankNote: x.bankNote || '', amount: x.amount, amountWords: U.amountInWords(x.amount),
          mode: x.mode, chequeNo: /cheque|check|draft|\bd\.?d\b/i.test(x.mode) ? x.chequeNo : '', chequeDate: /cheque|check|draft|\bd\.?d\b/i.test(x.mode) ? x.chequeDate : '',
          bankDrawn: /cheque|check|draft|\bd\.?d\b/i.test(x.mode) ? x.bankDrawn : '', upiRef: /upi|transfer|neft|card/i.test(x.mode) ? x.upiRef : '',
          purpose: x.purpose, remarks: (x.remarks || '').trim(), status: 'active', chequeStatus: /cheque|check|draft|\bd\.?d\b/i.test(x.mode) ? 'pending' : null,
          bookingId: booking ? booking.id : null, createdBy: Store.session.username, createdByName: Store.session.name, createdAt: Date.now(), printCount: 0,
        };
        db().donations.push(d);
        if (x.chqBank === '__other' && x.chqBankAdd && /cheque|check|draft|\bd\.?d\b/i.test(x.mode)) {
          const nb = String(x.chqBankOther || '').trim(), s2 = S(); s2.banks = s2.banks && s2.banks.length ? s2.banks : Store.defaultBanks();
          if (nb && !s2.banks.some(b => b.toLowerCase() === nb.toLowerCase())) { s2.banks.push(nb); x._bankAdded = nb; }
        }
        if (stmtLink && typeof Recon !== 'undefined') Recon.linkRecord(stmtLink.stmt, stmtLink.line, 'donation', d.id);
        await Store.commit('RECEIPT_ISSUE', `${d.receiptNo} ${d.name} ${inr(d.amount)} ${d.mode}${x._bankAdded ? ' · bank added to list: ' + x._bankAdded : ''}${changes.length && changes[0] !== 'new' ? ' · devotee updated: ' + changes.join(',') : changes[0] === 'new' ? ' · new devotee' : ''}`);
        if (Store.cloud.enabled) { const ren = await Store.cloud.flush(); const cur = db().donations.find(z => z.id === d.id); if (cur) d = cur; if (ren.length) App.afterSync({ renumbered: ren }); }
        toast('Receipt ' + d.receiptNo + ' saved', 'ok');
        if (booking || stmtLink) { location.hash = booking ? '#/bookings' : '#/reconcile?open=' + stmtLink.stmt; setTimeout(() => showReceipt(d, { fresh: true }), 120); }
        else { donate(el); showReceipt(d, { fresh: true }); }
      } catch (e2) { btn.disabled = false; toast(e2.message, 'bad'); }
    });
  }
  /** banks for the "drawn on" list: the main Indian banks plus every bank / branch already used on a receipt */
  function bankList() {
    const used = [...new Set(db().donations.map(d => String(d.bankDrawn || '').split(',')[0].trim()).filter(Boolean))];
    const list = S().banks && S().banks.length ? S().banks : Store.defaultBanks();
    return [...used, ...list.filter(b => !used.some(u => u.toLowerCase() === b.toLowerCase()))];
  }
  function personFields(p = {}) {
    return `<div class="grid g3">
        <label>Title<select name="title">${TITLES.map(t => `<option value="${esc(t)}" ${t === (p.title || '') ? 'selected' : ''}>${esc(t || '—')}</option>`).join('')}</select></label>
        <label>First name *<input name="firstName" maxlength="60" value="${esc(p.firstName || '')}"></label>
        <label>Last name<input name="lastName" maxlength="60" value="${esc(p.lastName || '')}"></label></div>
      <div class="grid g2">
        <label>Address line 1<input name="addr1" maxlength="120" value="${esc(p.addr1 || '')}" placeholder="House / flat no., street"></label>
        <label>Address line 2<input name="addr2" maxlength="120" value="${esc(p.addr2 || '')}" placeholder="Sector / locality"></label></div>
      <div class="grid g4">
        <label>City<input name="city" maxlength="50" value="${esc(p.city || '')}" list="dl-cities"></label>
        <label>State<input name="state" maxlength="50" value="${esc(p.state || '')}" list="dl-states"></label>
        <label>Postal code<input name="pin" inputmode="numeric" maxlength="6" value="${esc(p.pin || '')}"></label>
        <label>PAN No.<input name="pan" maxlength="10" style="text-transform:uppercase" value="${esc(p.pan || '')}"></label></div>
      <div class="grid g2"><label>Email ID<input name="email" type="email" maxlength="100" value="${esc(p.email || '')}"></label>
        <label>WhatsApp no. <span class="small muted" style="font-weight:400">(only if the mobile is not on WhatsApp)</span><input name="waMobile" inputmode="numeric" maxlength="14" value="${esc(p.waMobile || '')}" placeholder="receipts are sent here on WhatsApp"></label></div>
      <datalist id="dl-states">${STATES.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
      <datalist id="dl-cities">${[...new Set(['Gurugram', 'New Delhi', 'Delhi', 'Faridabad', 'Noida', 'Ghaziabad', ...db().devotees.map(d => d.city).filter(Boolean)])].slice(0, 200).map(x => `<option value="${esc(x)}">`).join('')}</datalist>`;
  }
  function fillPerson(f, d) { for (const k of ['title', 'firstName', 'lastName', 'addr1', 'addr2', 'city', 'state', 'pin', 'pan', 'email', 'waMobile']) if (f[k]) f[k].value = d[k] || ''; }
  function validateDonation(x) {
    const td = today();
    if (!U.isMobile(x.mobile)) return 'Enter a valid 10-digit mobile number.';
    if (!x.firstName || x.firstName.trim().length < 2) return 'Enter the donor\'s first name.';
    if (x.pin && !/^\d{6}$/.test(x.pin)) return 'Postal code must be 6 digits.';
    if (!U.isEmail(x.email)) return 'Email address looks wrong.';
    if (x.pan && !U.isPAN(x.pan)) return 'PAN should look like ABCDE1234F.';
    if (x.waMobile && !U.isMobile(x.waMobile)) return 'WhatsApp number must be a valid 10-digit mobile (or leave it empty).';
    if (!x.date || x.date > td) return 'Date cannot be in the future.';
    const minD = U.addDays(td, -(can('backdate') ? 3650 : Number(S().backdateDays) || 0));
    if (x.date < minD) return 'You are not allowed to issue receipts this far back-dated. Ask an accountant/admin.';
    const a = Number(x.amount);
    if (!(a > 0) || !isFinite(a)) return 'Enter a valid amount.';
    if (a > 100000000) return 'Amount is too large.';
    if (/^cash$/i.test(x.mode) && a >= 200000) return 'Cash of ₹2,00,000 or more cannot be accepted (Sec. 269ST).';
    if (/cheque|check|draft|\bd\.?d\b/i.test(x.mode)) {
      if (!String(x.chequeNo || '').trim()) return 'Enter the cheque / DD number.';
      if (!x.chequeDate) return 'Enter the cheque date.';
      if (x.chequeDate < U.addDays(td, -90)) return 'Cheque is older than 3 months (stale) – cannot accept.';
      if (x.chequeDate > U.addDays(td, 90)) return 'Cheque date is too far in the future.';
      if (!x.bankDrawn) return 'Choose the bank the cheque / DD is drawn on.';
      const dupCh = db().donations.find(d => d.status !== 'void' && d.chequeNo === x.chequeNo && (d.bankDrawn || '').toLowerCase() === x.bankDrawn.toLowerCase());
      if (dupCh) return `Cheque ${x.chequeNo} of ${x.bankDrawn} is already recorded on receipt ${dupCh.receiptNo}.`;
    }
    if (/upi|transfer|neft|card/i.test(x.mode)) {
      if (!x.upiRef || x.upiRef.length < 4) return 'Enter the UPI / UTR / transaction reference number.';
      const dupRef = db().donations.find(d => d.status !== 'void' && d.upiRef && d.upiRef.toLowerCase() === x.upiRef.toLowerCase());
      if (dupRef) return `This transaction reference is already used on receipt ${dupRef.receiptNo}.`;
    }
    return null;
  }

  function showReceipt(d, { fresh = false } = {}) {
    const m = modal(`<div class="card-head"><h3>Receipt ${esc(d.receiptNo)}</h3>${d.status === 'void' ? '<span class="badge bad">CANCELLED</span>' : ''}</div>
      <div class="receipt-preview"><div id="rp">${Receipt.html(d, { duplicate: !fresh && d.printCount > 0 })}</div></div>
      <div class="row" style="justify-content:flex-end;margin-top:12px">
        <button class="btn" id="r-wa">WhatsApp (image)${Receipt.waTarget(d).to && Receipt.waTarget(d).to !== d.mobile ? ' → ' + esc(Receipt.waTarget(d).to) : ''}</button><button class="btn sm ghost" id="r-nowa" title="The number is not on WhatsApp – send to another number">Not on WhatsApp?</button><button class="btn" id="r-mail">Email (image)</button><button class="btn" id="r-other">📤 Send to another number / email</button><button class="btn" id="r-img">⬇ Image</button>
        <button class="btn primary" id="r-print">🖨 Print${!fresh && d.printCount > 0 ? ' duplicate' : ''}</button></div>
      <div class="small" id="r-sent" style="margin-top:8px">${Receipt.sentHTML(d)}</div>
      <p class="small muted">Tip: to save as PDF, choose “Save as PDF” in the print dialog. Paper: A5 landscape (or A4).</p>`, { wide: true });
    const fit = () => { const box = $('.receipt-preview'); const r = $('#rp .receipt'); if (!box || !r) return; const sc = Math.min(1, (box.clientWidth - 20) / r.offsetWidth); r.style.transform = `scale(${sc})`; $('#rp').style.height = (r.offsetHeight * sc) + 'px'; };
    setTimeout(fit, 30);
    $('#r-wa').onclick = () => Receipt.whatsapp(d);
    $('#r-mail').onclick = () => Receipt.email(d);
    $('#r-img').onclick = () => Receipt.saveImage(d);
    $('#r-nowa').onclick = () => Receipt.notOnWhatsApp(d);
    $('#r-other').onclick = () => Receipt.pick(d, d.mobile || !d.email ? 'wa' : 'mail');
    setTimeout(() => Receipt.image(d).catch(() => {}), 400); // prepare the image now, so sharing is instant
    $('#r-print').onclick = async () => {
      const dupPrint = d.printCount > 0;
      Receipt.print([d], { duplicate: dupPrint });
      d.printCount = (d.printCount || 0) + 1;
      await Store.commit(dupPrint ? 'RECEIPT_REPRINT' : 'RECEIPT_PRINT', d.receiptNo);
    };
    return m;
  }

  // ================= RECEIPTS =================
  function receipts(el) {
    const s = S();
    el.innerHTML = `<div class="card-head"><h2>Receipts</h2><div class="spacer"></div><button class="btn" id="rc-sent">📤 Sent log</button><button class="btn" id="rc-export">Export CSV</button></div>
      <div class="card"><div class="toolbar">
        <input id="rc-q" placeholder="Search name / mobile / receipt no. / cheque">
        ${periodPicker('rc')}
        <select id="rc-mode"><option value="">All modes</option>${opts(s.modes)}</select>
        <select id="rc-purpose"><option value="">All purposes</option>${opts(s.donationPurposes)}</select>
        <select id="rc-status"><option value="">All status</option><option value="active">Active</option><option value="void">Cancelled</option><option value="pending">Cheque pending</option><option value="bounced">Cheque bounced</option></select>
      </div><div id="rc-sum" class="muted small"></div><div class="table-wrap" style="max-height:65vh"><table><thead><tr>
        <th>Receipt No.</th><th>Date</th><th>Name / Mobile</th><th>Purpose</th><th>Mode</th><th class="num">Amount</th><th>Status</th><th></th></tr></thead><tbody id="rc-body"></tbody></table></div></div>`;
    let rows = [];
    const render = () => {
      const q = $('#rc-q').value.trim().toLowerCase(), { from, to } = per(), mode = $('#rc-mode').value, pur = $('#rc-purpose').value, st = $('#rc-status').value;
      rows = db().donations.filter(d => (!from || d.date >= from) && (!to || d.date <= to) && (!mode || d.mode === mode) && (!pur || d.purpose === pur)
        && (!st || (st === 'active' ? d.status !== 'void' : st === 'void' ? d.status === 'void' : d.chequeStatus === st && d.status !== 'void'))
        && (!q || [d.receiptNo, d.name, d.mobile, d.chequeNo, d.upiRef, d.email].some(v => String(v || '').toLowerCase().includes(q))));
      rows.sort((a, b) => b.createdAt - a.createdAt);
      const act = rows.filter(d => d.status !== 'void' && d.chequeStatus !== 'bounced');
      $('#rc-sum').textContent = `${rows.length} receipt(s) · valid total ${inr(sum(act, d => d.amount))}`;
      $('#rc-body').innerHTML = rows.slice(0, 1000).map(d => `<tr class="${d.status === 'void' ? 'void' : ''}">
        <td class="nowrap"><a href="#" data-view="${d.id}">${esc(d.receiptNo)}</a></td><td class="nowrap">${esc(fmtDate(d.date))}</td>
        <td>${esc(d.name)}<br><span class="small muted">${esc(d.mobile)}</span></td><td>${esc(d.purpose)}</td>
        <td>${esc(d.mode)}${d.chequeNo ? '<br><span class="small muted">#' + esc(d.chequeNo) + '</span>' : ''}</td><td class="num">${inr(d.amount, 2)}</td>
        <td>${d.status === 'void' ? `<span class="badge bad" title="${esc(d.voidReason)}">Cancelled</span>` : d.chequeStatus === 'pending' ? '<span class="badge warn">Cheque pending</span>' : d.chequeStatus === 'bounced' ? '<span class="badge bad">Bounced</span>' : d.chequeStatus === 'realized' ? '<span class="badge ok">Realised</span>' : '<span class="badge ok">Valid</span>'}${Approvals.badge('donations', d.id)}</td>
        <td class="nowrap">${d.status !== 'void' && d.chequeStatus === 'pending' && can('void') ? `<button class="btn sm" data-clear="${d.id}">Cleared</button> <button class="btn sm danger" data-bounce="${d.id}">Bounced</button> ` : ''}
          ${d.status !== 'void' && can('void') ? `<button class="btn sm danger" data-void="${d.id}">Cancel</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="8" class="muted">No receipts match.</td></tr>';
    };
    const per = wirePeriod('rc', render); render();
    ['rc-q', 'rc-mode', 'rc-purpose', 'rc-status'].forEach(id => $('#' + id).addEventListener('input', U.debounce(render, 150)));
    $('#rc-body').onclick = async (e) => {
      const t = e.target, get = (id) => db().donations.find(d => d.id === id);
      if (t.dataset.view) { e.preventDefault(); showReceipt(get(t.dataset.view)); }
      if (t.dataset.void) {
        const d = get(t.dataset.void);
        const reason = await ask('Cancel receipt ' + d.receiptNo, `This will mark the receipt as <b>CANCELLED</b> (it is never deleted – the number stays in the book for audit). Amount ${inr(d.amount)} from ${esc(d.name)}.`, { input: 'Reason for cancellation', okText: 'Cancel receipt', danger: true });
        if (!reason) return;
        const r = await Approvals.request({ kind: 'receipt-cancel', title: `Cancel receipt ${d.receiptNo} – ${inr(d.amount)} from ${d.name}`, reason, action: 'RECEIPT_CANCEL', details: `${d.receiptNo} – ${reason}`,
          changes: [{ list: 'donations', id: d.id, label: 'Receipt ' + d.receiptNo, patch: { status: 'void', voidReason: reason, voidBy: Store.session.username, voidAt: Date.now() } }] });
        if (r === 'applied') toast('Receipt cancelled'); render();
      }
      if (t.dataset.clear) { const d = get(t.dataset.clear); const dt = prompt('Date the cheque was credited in bank (DD-MM-YYYY):', fmtDate(today())); if (dt === null) return; const iso = U.parseAnyDate(dt); if (!iso) return toast('Invalid date', 'bad'); d.chequeStatus = 'realized'; d.realizedOn = iso; await Store.commit('CHEQUE_REALIZED', `${d.receiptNo} on ${iso}`); render(); }
      if (t.dataset.bounce) {
        const d = get(t.dataset.bounce);
        const reason = await ask('Cheque dishonoured', `Mark cheque ${esc(d.chequeNo)} on receipt ${esc(d.receiptNo)} as bounced? The receipt becomes invalid and is removed from income.`, { input: 'Bank remark / reason', okText: 'Mark bounced', danger: true });
        if (!reason) return;
        await Approvals.request({ kind: 'cheque-bounce', title: `Cheque ${d.chequeNo} bounced – receipt ${d.receiptNo} (${inr(d.amount)}, ${d.name})`, reason, action: 'CHEQUE_BOUNCED', details: `${d.receiptNo} – ${reason}`,
          changes: [{ list: 'donations', id: d.id, label: 'Receipt ' + d.receiptNo, patch: { chequeStatus: 'bounced', bounceReason: reason } }] });
        render();
      }
    };
    $('#rc-sent').onclick = () => Receipt.sentLog();
    $('#rc-export').onclick = () => {
      U.download(`receipts_${today()}.csv`, U.toCSV([['Receipt No', 'Date', 'Name', 'Mobile', 'Email', 'Address', 'City', 'State', 'Postal Code', 'PAN', 'Purpose', 'Remarks', 'Amount', 'Mode', 'Cheque/DD No', 'Cheque Date', 'Drawn On', 'UPI/UTR Ref', 'Status', 'Cheque Status', 'Cancel Reason', 'Issued By', 'Issued At'],
        ...rows.map(d => [d.receiptNo, fmtDate(d.date), d.name, d.mobile, d.email, d.address, d.city || '', d.state || '', d.pin || '', d.pan, d.purpose, d.remarks, d.amount, d.mode, d.chequeNo, fmtDate(d.chequeDate), d.bankDrawn, d.upiRef, d.status, d.chequeStatus || '', d.voidReason || '', d.createdBy, U.fmtDT(d.createdAt)])]));
    };
  }

  // ================= DEVOTEES =================
  function devotees(el) {
    el.innerHTML = `<div class="card-head"><h2>Members / Devotees</h2><div class="spacer"></div>
      ${can('devotees') ? '<button class="btn primary" id="dv-add">+ Add</button>' : ''}<button class="btn" id="dv-export">Export CSV</button></div>
      <div class="card"><div class="toolbar"><input id="dv-q" placeholder="Search name / mobile / email / member no." style="flex:1">
        <select id="dv-type"><option value="">All types</option><option>Member</option><option>Devotee</option><option>Life Member</option><option>Trustee</option></select>
        <select id="dv-city"><option value="">All cities</option>${[...new Set(db().devotees.map(d => d.city).filter(Boolean))].sort().map(c => `<option>${esc(c)}</option>`).join('')}</select>
        ${can('import') ? '<a class="btn" href="#/import?kind=devotees">⬆ Upload list</a>' : ''}</div>
        <div id="dv-sum" class="small muted"></div>
        <div class="table-wrap" style="max-height:65vh"><table><thead><tr><th>Name</th><th>Mobile</th><th>City / State</th><th>Email</th><th>PAN</th><th>Type</th><th class="num">Donations</th><th>Last</th><th></th></tr></thead><tbody id="dv-body"></tbody></table></div></div>`;
    let rows = [];
    const stats = {};
    for (const d of activeDonations()) { const s = stats[d.mobile] || (stats[d.mobile] = { n: 0, t: 0, last: '' }); s.n++; s.t += d.amount; if (d.date > s.last) s.last = d.date; }
    const render = () => {
      const q = $('#dv-q').value.trim().toLowerCase(), ty = $('#dv-type').value, city = $('#dv-city').value;
      rows = db().devotees.filter(d => (!ty || d.type === ty) && (!city || d.city === city) && (!q || [d.name, d.mobile, d.email, d.memberNo, d.address, d.pan].some(v => String(v || '').toLowerCase().includes(q)))).sort((a, b) => (a.firstName || a.name).localeCompare(b.firstName || b.name));
      $('#dv-sum').textContent = `${rows.length} of ${db().devotees.length}`;
      $('#dv-body').innerHTML = rows.slice(0, 1000).map(d => { const st = stats[d.mobile] || { n: 0, t: 0, last: '' }; return `<tr>
        <td><a href="#" data-hist="${d.id}" title="Donation history">${esc(d.name)}</a> <a href="#/mis?donor=${d.mobile}" class="small" title="Donor MIS statement">📈</a>${d.memberNo ? '<br><span class="small muted">No. ' + esc(d.memberNo) + '</span>' : ''}</td><td>${esc(d.mobile)}</td><td>${esc(d.city || '')}${d.state ? '<br><span class="small muted">' + esc(d.state) + (d.pin ? ' ' + esc(d.pin) : '') + '</span>' : ''}</td><td>${esc(d.email)}</td><td class="small">${esc(d.pan || '')}</td>
        <td><span class="badge ${d.type === 'Devotee' ? '' : 'info'}">${esc(d.type || 'Devotee')}</span>${Approvals.badge('devotees', d.id)}</td><td class="num">${inr(st.t)}<br><span class="small muted">${st.n} receipt(s)</span></td><td class="nowrap">${esc(fmtDate(st.last))}</td>
        <td class="nowrap">${can('devotees') ? `<button class="btn sm" data-edit="${d.id}">Edit</button>` : ''} ${can('donate') ? `<a class="btn sm" href="#/donate?mobile=${d.mobile}">Donate</a>` : ''}</td></tr>`; }).join('') || '<tr><td colspan="9" class="muted">No records.</td></tr>';
    };
    $('#dv-q').oninput = U.debounce(render, 150); $('#dv-type').onchange = $('#dv-city').onchange = render; render();
    $('#dv-add') && ($('#dv-add').onclick = () => editDevotee(null, render));
    $('#dv-body').onclick = (e) => {
      const t = e.target; if (t.dataset.edit) editDevotee(db().devotees.find(d => d.id === t.dataset.edit), render);
      if (t.dataset.hist) { e.preventDefault(); history(db().devotees.find(d => d.id === t.dataset.hist)); }
    };
    $('#dv-export').onclick = () => U.download(`devotees_${today()}.csv`, U.toCSV([['Title', 'First Name', 'Last Name', 'Address Line 1', 'Address Line 2', 'City', 'State', 'Postal Code', 'PAN No.', 'Mobile Number', 'Email ID', 'Type', 'Member No', 'Date of Birth', 'Notes', 'Total Donated', 'Receipts', 'Last Donation'],
      ...rows.map(d => { const st = stats[d.mobile] || { n: 0, t: 0, last: '' }; return [d.title, d.firstName, d.lastName, d.addr1, d.addr2, d.city, d.state, d.pin, d.pan, d.mobile, d.email, d.type, d.memberNo, fmtDate(d.dob), d.notes, st.t, st.n, fmtDate(st.last)]; })]));
  }
  function editDevotee(d, done) {
    const isNew = !d; d = d || { type: 'Devotee' };
    const m = modal(`<h3>${isNew ? 'Add' : 'Edit'} Member / Devotee</h3><form id="dv-form" novalidate>
      <div class="grid g4"><label>Mobile number *<input name="mobile" value="${esc(d.mobile || '')}" ${isNew ? '' : 'readonly title="Mobile is the unique ID and cannot be changed"'} inputmode="numeric" maxlength="14"></label>
      <label>Type<select name="type">${opts(['Devotee', 'Member', 'Life Member', 'Trustee'], d.type)}</select></label>
      <label>Member No.<input name="memberNo" value="${esc(d.memberNo || '')}"></label>
      <label>Date of birth<input name="dob" type="date" value="${esc(d.dob || '')}"></label></div>
      ${personFields(d)}
      <label>Notes<input name="notes" value="${esc(d.notes || '')}"></label>
      <div class="row" style="justify-content:flex-end">${!isNew && can('admin') ? '<button type="button" class="btn danger" id="dv-del">Delete</button>' : ''}<button class="btn primary">Save</button></div></form>`);
    $('#dv-form').onsubmit = async (e) => {
      e.preventDefault(); const x = formData(e.target);
      x.mobile = U.cleanMobile(x.mobile);
      if (!U.isMobile(x.mobile)) return toast('Enter a valid 10-digit mobile.', 'bad');
      if (!x.firstName) return toast('First name is required.', 'bad');
      if (x.pin && !/^\d{6}$/.test(x.pin)) return toast('Postal code must be 6 digits.', 'bad');
      if (!U.isEmail(x.email)) return toast('Invalid email.', 'bad');
      if (x.pan && !U.isPAN(x.pan)) return toast('Invalid PAN.', 'bad');
      if (x.waMobile && !U.isMobile(x.waMobile)) return toast('WhatsApp number must be a valid 10-digit mobile (or empty).', 'bad');
      if (isNew && findDevotee(x.mobile)) return toast('A devotee with this mobile already exists.', 'bad');
      if (isNew) { upsertDevotee(x); await Store.commit('DEVOTEE_ADD', `${composeName(normPerson(x))} ${x.mobile}`); m.close(); toast('Saved', 'ok'); return done(); }
      const n = normPerson(x), nx = {}; for (const k of PERSON_KEYS) nx[k] = n[k] !== undefined ? n[k] : '';
      const after = { ...d, ...nx }; nx.name = composeName(after); nx.address = composeAddress(after);
      const p = {}; for (const k of Object.keys(nx)) if (String(d[k] ?? '') !== String(nx[k] ?? '')) p[k] = nx[k];
      if (!Object.keys(p).length) { m.close(); return toast('Nothing was changed', 'ok'); }
      p.updatedAt = Date.now();
      const r = await Approvals.request({ kind: 'devotee-edit', title: `Edit devotee ${d.name} (${d.mobile})`, action: 'DEVOTEE_EDIT', details: `${nx.name} ${d.mobile}: ${Object.keys(p).filter(k => k !== 'updatedAt').join(', ')}`,
        changes: [{ list: 'devotees', id: d.id, label: `Devotee ${d.name} (${d.mobile})`, patch: p }] });
      if (r) { m.close(); if (r === 'applied') toast('Saved', 'ok'); done(); }
    };
    $('#dv-del') && ($('#dv-del').onclick = async () => {
      if (db().donations.some(x => x.mobile === d.mobile) || db().bookings.some(x => x.mobile === d.mobile)) return toast('Cannot delete – this person has receipts/bookings. Edit instead.', 'bad');
      if (!(await ask('Delete devotee', `Delete ${esc(d.name)} (${esc(d.mobile)})?`, { danger: true, okText: 'Delete' }))) return;
      const r = await Approvals.request({ kind: 'devotee-delete', title: `Delete devotee ${d.name} (${d.mobile})`, action: 'DEVOTEE_DELETE', details: `${d.name} ${d.mobile}`,
        changes: [{ list: 'devotees', id: d.id, label: `Devotee ${d.name} (${d.mobile})`, op: 'delete' }] });
      if (r) { U.closeModal(); done(); }
    });
  }
  function history(d) {
    const list = db().donations.filter(x => x.mobile === d.mobile).sort((a, b) => b.date.localeCompare(a.date));
    const bks = db().bookings.filter(x => x.mobile === d.mobile);
    modal(`<h3>${esc(d.name)} <span class="small muted">${esc(d.mobile)}</span></h3><p class="small">${esc(d.address || '')} ${esc(d.email || '')}</p>
      <h3>Donations (${list.length}) – ${inr(sum(list.filter(x => x.status !== 'void'), x => x.amount))}</h3>
      <div class="table-wrap" style="max-height:300px"><table><tr><th>Receipt</th><th>Date</th><th>Purpose</th><th class="num">Amount</th></tr>
      ${list.map(x => `<tr class="${x.status === 'void' ? 'void' : ''}"><td>${esc(x.receiptNo)}</td><td>${esc(fmtDate(x.date))}</td><td>${esc(x.purpose)}</td><td class="num">${inr(x.amount)}</td></tr>`).join('')}</table></div>
      ${bks.length ? `<h3>Bookings (${bks.length})</h3><table>${bks.map(b => `<tr><td>${esc(b.bookingNo)}</td><td>${esc(fmtDate(b.date))}</td><td>${esc((db().resources.find(r => r.id === b.resourceId) || {}).name)}</td><td>${esc(b.status)}</td></tr>`).join('')}</table>` : ''}`, { wide: true });
  }

  // ================= ACCOUNTS =================
  function accounts(el) {
    if (!can('accounts')) return denied(el);
    const s = S();
    el.innerHTML = `<div class="card-head"><h2>Accounts</h2><div class="spacer"></div>
      <button class="btn primary" id="ac-inc">+ Income</button><a class="btn primary" href="#/expenses">+ Expense voucher</a><button class="btn" id="ac-contra" title="Cash deposited in bank / cash withdrawn">⇄ Cash ↔ Bank</button>
      <a class="btn" href="#/analysis">📊 Expense comparison</a><a class="btn" href="#/reconcile">🏦 Bank / Paytm tally</a><button class="btn" id="ac-export">Export CSV</button></div>
      <div class="kpis" id="ac-kpis"></div>
      <div class="card"><div class="toolbar">${periodPicker('ac')}
        <select id="ac-type"><option value="">Income &amp; Expense</option><option value="income">Income only</option><option value="expense">Expense only</option><option value="contra">Cash ↔ Bank transfers</option></select>
        <select id="ac-acct"><option value="">Cash &amp; Bank</option><option>Cash</option><option>Bank</option></select>
        <input id="ac-q" placeholder="Search"></div>
        <div class="table-wrap" style="max-height:60vh"><table><thead><tr><th>Date</th><th>Category</th><th>Description</th><th>A/c</th><th>Ref</th><th class="num">Income</th><th class="num">Expense</th><th></th></tr></thead><tbody id="ac-body"></tbody></table></div></div>`;
    let rows = [];
    const render = () => {
      const { from, to } = per(), ty = $('#ac-type').value, ac = $('#ac-acct').value, q = $('#ac-q').value.toLowerCase();
      const all = ledger(from, to);
      rows = all.filter(e => (!ty || e.type === ty) && (!ac || e.account === ac) && (!q || (e.category + ' ' + e.description + ' ' + e.ref).toLowerCase().includes(q)));
      const inc = sum(all.filter(e => e.type === 'income'), e => e.amount), exp = sum(all.filter(e => e.type === 'expense'), e => e.amount), balOn = to && to < today() ? to : today(), bal = balances(balOn);
      $('#ac-kpis').innerHTML = `<div class="kpi good"><div class="label">Income (period)</div><div class="value">${inr(inc)}</div></div>
        <div class="kpi alert"><div class="label">Expenses (period)</div><div class="value">${inr(exp)}</div></div>
        <div class="kpi"><div class="label">Surplus / (Deficit)</div><div class="value">${inr(inc - exp)}</div></div>
        <div class="kpi"><div class="label">Cash in hand on ${fmtDate(balOn)}</div><div class="value">${inr(bal.cash)}</div></div>
        <div class="kpi"><div class="label">Bank balance on ${fmtDate(balOn)}</div><div class="value">${inr(bal.bank)}</div></div>`;
      $('#ac-body').innerHTML = rows.slice().reverse().slice(0, 2000).map(e => `<tr><td class="nowrap">${esc(fmtDate(e.date))}</td><td>${esc(e.category)}${(db().transactions.find(t => t.id === e.id) || {}).review ? ' <a class="badge warn" href="#/categorise" title="Guessed category – please confirm">?</a>' : ''}</td><td>${e.type === 'contra' ? `<b>⇄ ${inr(e.amount, 2)}</b> ` : ''}${esc(e.description)}${e.src === 'import' ? ' <span class="badge">imported</span>' : ''}${(db().transactions.find(t => t.id === e.id) || db().donations.find(d => d.id === e.id) || {}).recon ? ' <span class="badge ok" title="Tallied with bank / Paytm statement">✔ tallied</span>' : ''}${Approvals.badge(e.src === 'receipt' ? 'donations' : 'transactions', e.id)}</td><td>${esc(e.account)}</td><td class="small">${esc(e.ref)}</td>
        <td class="num">${e.type === 'income' ? inr(e.amount, 2) : ''}</td><td class="num">${e.type === 'expense' ? inr(e.amount, 2) : ''}</td>
        <td class="nowrap">${e.src !== 'receipt' && e.type !== 'contra' && can('accounts') ? `<button class="btn sm" data-edit="${e.id}">Edit</button> ` : ''}${e.src !== 'receipt' && can('void') ? `<button class="btn sm danger" data-void="${e.id}">Void</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="8" class="muted">No entries.</td></tr>';
    };
    const per = wirePeriod('ac', render); render();
    ['ac-type', 'ac-acct'].forEach(id => $('#' + id).onchange = render); $('#ac-q').oninput = U.debounce(render, 150);
    $('#ac-inc').onclick = () => txnForm('income', render); $('#ac-contra').onclick = () => txnForm('contra', render);
    $('#ac-body').onclick = async (e) => {
      if (e.target.dataset.edit) return Categorise.editEntry(db().transactions.find(x => x.id === e.target.dataset.edit), render);
      const id = e.target.dataset.void; if (!id) return; const t = db().transactions.find(x => x.id === id);
      const reason = await ask('Void entry', `${esc(t.type)} ${inr(t.amount)} – ${esc(t.description)}. Entries are never deleted; a voided entry is excluded from accounts.`, { input: 'Reason', danger: true, okText: 'Void' });
      if (!reason) return;
      await Approvals.request({ kind: 'txn-void', title: `Void ${t.type} entry ${inr(t.amount)} – ${t.description} (${fmtDate(t.date)})`, reason, action: 'TXN_VOID', details: `${t.type} ${t.amount} ${t.description} – ${reason}`,
        changes: [{ list: 'transactions', id: t.id, label: `${t.type} ${inr(t.amount)} on ${fmtDate(t.date)}`, patch: { status: 'void', voidReason: reason, voidBy: Store.session.username } }] });
      render();
    };
    $('#ac-export').onclick = () => U.download(`ledger_${today()}.csv`, U.toCSV([['Date', 'Type', 'Category', 'Description', 'Account', 'Mode', 'Reference', 'Income', 'Expense', 'Transfer'], ...rows.map(e => [fmtDate(e.date), e.type, e.category, e.description, e.account, e.mode, e.ref, e.type === 'income' ? e.amount : '', e.type === 'expense' ? e.amount : '', e.type === 'contra' ? e.amount : ''])]));
  }
  /** Add income / expense / contra entry. pre = optional prefill {date, amount, description, reference, mode, party}. done(txn) is called after saving. */
  function txnForm(type, done, pre = {}) {
    const s = S(), cats = type === 'contra' ? [] : Finance.activeHeads(type, pre.category);
    const title = type === 'contra' ? 'Cash ↔ Bank transfer (contra)' : type === 'income' ? 'Add Income' : 'Add Expense';
    const m = modal(`<h3>${title}</h3><form id="tx-form" novalidate>
      <div class="grid g2"><label>Date *<input type="date" name="date" value="${esc(pre.date || today())}" max="${today()}"></label>
      ${type === 'contra' ? `<label>Direction *<select name="direction"><option value="c2b" ${pre.direction !== 'b2c' ? 'selected' : ''}>Cash deposited into bank</option><option value="b2c" ${pre.direction === 'b2c' ? 'selected' : ''}>Cash withdrawn from bank</option></select></label>`
        : `<label>Category *<select name="category">${opts(cats, pre.category)}</select></label>`}
      <label>Amount (₹) *<input type="number" name="amount" min="0.01" step="0.01" value="${esc(pre.amount || '')}"></label>
      ${type === 'contra' ? '' : `<label>Paid ${type === 'income' ? 'into' : 'from'} *<select name="mode">${opts(['Cash', 'Bank Transfer (NEFT/RTGS/IMPS)', 'UPI', 'Cheque'], pre.mode || 'Cash')}</select></label>
      <label>${type === 'income' ? 'Received from' : 'Paid to'}<input name="party" maxlength="100" value="${esc(pre.party || '')}"></label>`}
      <label>Voucher / Bill / Cheque / UTR ref.<input name="reference" maxlength="60" value="${esc(pre.reference || '')}"></label></div>
      <label>Description *<input name="description" maxlength="200" value="${esc(pre.description || (type === 'contra' ? 'Cash deposited in bank' : ''))}"></label>
      <div class="row" style="justify-content:flex-end"><button class="btn primary">Save</button></div></form>`);
    $('#tx-form').onsubmit = async (e) => {
      e.preventDefault(); const x = formData(e.target); const a = round2(x.amount);
      if (!x.date || x.date > today()) return toast('Invalid date.', 'bad');
      if (!(a > 0)) return toast('Enter a valid amount.', 'bad');
      if (!x.description) return toast('Description is required.', 'bad');
      if (type === 'contra' && x.direction === 'c2b' && a > balances(x.date).cash + 0.01 && !(await ask('More than cash in hand', `Cash in hand on ${fmtDate(x.date)} is only ${inr(balances(x.date).cash)}. Record the deposit anyway?`))) return;
      if (type === 'expense' && /^cash$/i.test(x.mode) && a > 10000 && !(await ask('Cash payment above ₹10,000', 'Cash expenses above ₹10,000 to one party in a day are not allowed as deductions under Sec. 40A(3). Record anyway?'))) return;
      const t = type === 'contra'
        ? { id: U.uid(), date: x.date, type, direction: x.direction, category: 'Contra', description: x.description, amount: a, mode: 'Transfer', reference: x.reference, source: pre.source || 'manual', status: 'active', createdBy: Store.session.username, createdAt: Date.now() }
        : { id: U.uid(), date: x.date, type, category: x.category, description: x.description, amount: a, mode: x.mode, party: x.party, reference: x.reference, source: pre.source || 'manual', status: 'active', createdBy: Store.session.username, createdAt: Date.now() };
      db().transactions.push(t);
      if (pre.link && typeof Recon !== 'undefined') Recon.linkRecord(pre.link.stmt, pre.link.line, 'txn', t.id);
      await Store.commit('TXN_ADD', `${type} ${a} ${t.category} ${x.description}`); U.closeModal(); toast('Saved', 'ok'); done(t);
    };
  }

  // ================= IMPORT =================
  const TEMPLATES = {
    transactions: { title: 'Financial transactions (income / expenses / bank statement)', cols: ['Date', 'Type', 'Category', 'Description', 'Amount', 'Mode', 'Reference', 'Party'],
      sample: [['01-04-2026', 'Expense', 'Electricity', 'DHBVN bill April', '4560', 'Bank', 'TXN123', 'DHBVN'], ['02-04-2026', 'Income', 'Daan Patra (Donation Box)', 'Donation box opened', '12450', 'Cash', '', '']] },
    devotees: { title: 'Members / devotees database', cols: ['Title', 'First Name', 'Last Name', 'Address Line 1', 'Address Line 2', 'City', 'State', 'Postal Code', 'PAN No.', 'Mobile Number', 'Email ID', 'Type', 'Member No'],
      sample: [['Shri', 'Ram Kumar', 'Sharma', 'H-12, T-Block', 'Sector 109, New Palam Vihar', 'Gurugram', 'Haryana', '122017', 'ABCDE1234F', '9876543210', 'ram@example.com', 'Member', 'M-001'],
        ['Smt.', 'Sita', 'Devi', '45, Phase-I', '', 'Gurugram', 'Haryana', '122017', '', '9811111111', '', 'Devotee', '']] },
    donations: { title: 'Old / manual-book receipts (history)', cols: ['Receipt No', 'Date', 'Name', 'Mobile', 'Email', 'Address', 'Amount', 'Mode', 'Cheque No', 'Purpose'],
      sample: [['BOOK-1023', '15-03-2026', 'Sita Devi', '9811111111', '', 'Sector 110, Gurugram', '1100', 'Cash', '', 'Donation']] },
  };
  function importView(el, params = {}) {
    if (!can('import')) return denied(el);
    const batches = {};
    for (const t of db().transactions.filter(x => x.importBatch && x.status !== 'void')) (batches[t.importBatch] = batches[t.importBatch] || { kind: 'transactions', n: 0, at: t.createdAt, file: t.importFile }).n++;
    for (const t of db().donations.filter(x => x.importBatch && x.status !== 'void')) (batches[t.importBatch] = batches[t.importBatch] || { kind: 'donations', n: 0, at: t.createdAt, file: t.importFile }).n++;
    el.innerHTML = `<h2>Upload Financial Data</h2>
      <div class="card"><div class="grid g3">
        <label>What are you uploading?<select id="im-kind">${Object.entries(TEMPLATES).map(([k, v]) => `<option value="${k}">${esc(v.title)}</option>`).join('')}</select></label>
        <label>File (.csv, .xlsx, .xls)<input type="file" id="im-file" accept=".csv,.xlsx,.xls"></label>
        <div><label>&nbsp;</label><button class="btn" id="im-tpl">⬇ Download template</button></div></div>
        <p class="small muted" id="im-help"></p>
        <div id="im-preview"></div></div>
      <div class="card"><h3>Previous uploads</h3><table><tr><th>Uploaded</th><th>Type</th><th>File</th><th class="num">Rows</th><th></th></tr>
        ${Object.entries(batches).sort((a, b) => b[1].at - a[1].at).map(([id, b]) => `<tr><td>${esc(U.fmtDT(b.at))}</td><td>${esc(b.kind)}</td><td>${esc(b.file || '')}</td><td class="num">${b.n}</td><td>${can('admin') ? `<button class="btn sm danger" data-undo="${id}" data-kind="${b.kind}">Undo upload</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">None yet.</td></tr>'}</table></div>`;
    const help = () => { const t = TEMPLATES[$('#im-kind').value]; $('#im-help').innerHTML = `Columns expected (first row = headings): <b>${t.cols.join(', ')}</b>. Dates may be DD-MM-YYYY. ${$('#im-kind').value === 'transactions' ? 'Type = Income or Expense. Mode = Cash or Bank. Unknown categories are added automatically. Rows identical to existing entries are skipped as duplicates.' : $('#im-kind').value === 'devotees' ? 'Existing mobiles are updated with any non-empty values; new mobiles are added.' : 'Imported receipts keep their original book numbers and are marked “imported”.'}`; };
    if (params.kind && TEMPLATES[params.kind]) $('#im-kind').value = params.kind;
    $('#im-kind').onchange = () => { help(); $('#im-preview').innerHTML = ''; $('#im-file').value = ''; }; help();
    $('#im-tpl').onclick = () => { const k = $('#im-kind').value, t = TEMPLATES[k]; U.download(`template_${k}.csv`, U.toCSV([t.cols, ...t.sample])); };
    $('#im-file').onchange = async (e) => {
      const file = e.target.files[0]; if (!file) return;
      try { const rows = await readTable(file); previewImport($('#im-kind').value, rows, file.name, () => importView(el)); }
      catch (err) { toast(err.message, 'bad'); }
    };
    el.querySelectorAll('[data-undo]').forEach(b => b.onclick = async () => {
      if (!(await ask('Undo upload', 'All rows from this upload will be voided (kept for audit, excluded from accounts).', { danger: true, okText: 'Undo upload' }))) return;
      const lst = b.dataset.kind === 'transactions' ? 'transactions' : 'donations';
      const rows = db()[lst].filter(x => x.importBatch === b.dataset.undo && x.status !== 'void');
      if (!rows.length) return toast('Nothing left to undo', 'ok');
      const r = await Approvals.request({ kind: 'import-undo', title: `Undo upload: void ${rows.length} ${lst === 'transactions' ? 'accounts entries' : 'old receipts'}`, action: 'IMPORT_UNDO', details: `${b.dataset.kind} batch ${b.dataset.undo} (${rows.length} rows)`,
        changes: rows.map(x => ({ list: lst, id: x.id, label: `${x.receiptNo || x.description || ''} ${inr(x.amount)} ${fmtDate(x.date)}`.trim(), patch: { status: 'void', voidReason: 'Upload undone' } })) });
      if (r === 'applied') toast(rows.length + ' rows voided'); importView(el);
    });
  }
  async function readTable(file) {
    if (/\.xlsx?$/i.test(file.name)) {
      if (!window.XLSX) { toast('Loading Excel reader…'); await U.loadScript('https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js'); }
      const wb = XLSX.read(await U.readFileBuffer(file), { type: 'array', cellDates: true });
      return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' });
    }
    return U.parseCSV(await U.readFileText(file));
  }
  function previewImport(kind, rows, fileName, done) {
    if (rows.length < 2) return toast('The file has no data rows.', 'bad');
    const norm = (h) => String(h).toLowerCase().replace(/[^a-z0-9]/g, '');
    const head = rows[0].map(norm);
    const col = (...names) => { for (const n of names) { const i = head.indexOf(norm(n)); if (i >= 0) return i; } return -1; };
    const s = S(), out = [];
    const money = (v) => round2(String(v).replace(/[₹,\s]/g, '').replace(/^\((.*)\)$/, '-$1'));
    rows.slice(1).forEach((r, idx) => {
      const g = (...n) => { const i = col(...n); return i >= 0 ? (r[i] instanceof Date ? r[i] : String(r[i] ?? '').trim()) : ''; };
      const errs = []; let rec;
      if (kind === 'transactions') {
        const date = U.parseAnyDate(g('Date', 'Txn Date', 'Value Date', 'Transaction Date'));
        let type = g('Type').toLowerCase(); let amount = money(g('Amount'));
        const dr = col('Debit', 'Withdrawal', 'Withdrawal Amt') >= 0 ? money(g('Debit', 'Withdrawal', 'Withdrawal Amt')) : 0;
        const cr = col('Credit', 'Deposit', 'Deposit Amt') >= 0 ? money(g('Credit', 'Deposit', 'Deposit Amt')) : 0;
        if (!type && (dr || cr)) { type = dr > 0 ? 'expense' : 'income'; amount = dr > 0 ? dr : cr; }
        if (/^(inc|cr|credit|receipt)/.test(type)) type = 'income'; else if (/^(exp|dr|debit|payment)/.test(type)) type = 'expense';
        if (amount < 0) { amount = -amount; type = type === 'income' ? 'expense' : 'income'; }
        const desc = g('Description', 'Narration', 'Particulars', 'Remarks');
        rec = { date, type, category: g('Category', 'Head', 'Account Head') || (type === 'income' ? 'Other Income' : 'Other Expense'), description: desc, amount, mode: /cash/i.test(g('Mode', 'Account')) ? 'Cash' : 'Bank', reference: g('Reference', 'Ref', 'Ref No', 'Cheque No', 'ChqRef No'), party: g('Party', 'Name') };
        if (!date) errs.push('bad date'); if (!['income', 'expense'].includes(type)) errs.push('Type must be Income/Expense'); if (!(amount > 0)) errs.push('bad amount'); if (!desc) errs.push('no description');
        if (date && amount > 0 && db().transactions.some(t => t.status !== 'void' && t.date === date && t.type === type && t.amount === amount && t.description === desc && (t.reference || '') === rec.reference)) errs.push('duplicate – already exists');
        if (date && date > today()) errs.push('future date');
      } else if (kind === 'devotees') {
        const raw = { title: g('Title', 'Salutation'), firstName: g('First Name', 'FirstName', 'First'), lastName: g('Last Name', 'LastName', 'Surname'), name: g('Name', 'Full Name', 'Devotee Name'),
          addr1: g('Address Line 1', 'Address Line1', 'Address1', 'Address'), addr2: g('Address Line 2', 'Address Line2', 'Address2'), city: g('City', 'Town'), state: g('State'),
          pin: g('Postal Code', 'Pin Code', 'Pincode', 'PIN', 'Zip', 'Postcode'), pan: g('PAN No.', 'PAN No', 'PAN', 'PAN Number'), email: g('Email ID', 'Email Id', 'Email', 'E-mail', 'Mail'),
          type: g('Type', 'Category'), memberNo: g('Member No', 'Membership No') };
        rec = { ...normPerson(raw), mobile: U.cleanMobile(g('Mobile Number', 'Mobile', 'Mobile No', 'Phone', 'Phone Number', 'Contact', 'Contact No')) };
        rec.name = composeName(rec); rec.cityState = [rec.city, rec.state].filter(Boolean).join(', ');
        if (!rec.firstName) errs.push('no first name');
        if (rec.pin && !/^\d{6}$/.test(rec.pin)) errs.push('postal code not 6 digits');
        if (rec.pan && !U.isPAN(rec.pan)) errs.push('bad PAN'); if (!U.isMobile(rec.mobile)) errs.push('bad mobile'); if (!U.isEmail(rec.email)) errs.push('bad email');
        if (out.some(o => o.rec.mobile === rec.mobile)) errs.push('mobile repeated in file');
        if (!errs.length && findDevotee(rec.mobile)) rec._update = true;
      } else {
        const date = U.parseAnyDate(g('Date')), amount = money(g('Amount'));
        rec = { receiptNo: g('Receipt No', 'Receipt'), date, name: U.titleCase(g('Name')), mobile: U.cleanMobile(g('Mobile')), email: g('Email'), address: g('Address'), amount, mode: g('Mode') || 'Cash', chequeNo: g('Cheque No'), purpose: g('Purpose') || 'Donation' };
        if (!rec.receiptNo) errs.push('no receipt no'); if (!date) errs.push('bad date'); if (!rec.name) errs.push('no name'); if (!(amount > 0)) errs.push('bad amount');
        if (rec.mobile && !U.isMobile(rec.mobile)) errs.push('bad mobile');
        if (db().donations.some(d => d.receiptNo === rec.receiptNo)) errs.push('receipt no. already exists');
        if (out.some(o => o.rec.receiptNo === rec.receiptNo)) errs.push('receipt no. repeated in file');
      }
      out.push({ line: idx + 2, rec, errs });
    });
    const ok = out.filter(o => !o.errs.length);
    const keys = kind === 'transactions' ? ['date', 'type', 'category', 'description', 'amount', 'mode', 'reference'] : kind === 'devotees' ? ['name', 'mobile', 'cityState', 'pin', 'pan', 'email'] : ['receiptNo', 'date', 'name', 'mobile', 'amount', 'mode', 'purpose'];
    $('#im-preview').innerHTML = `<h3>Preview – ${ok.length} valid, ${out.length - ok.length} with problems</h3>
      ${kind === 'transactions' ? `<p>Income ${inr(sum(ok.filter(o => o.rec.type === 'income'), o => o.rec.amount))} · Expense ${inr(sum(ok.filter(o => o.rec.type === 'expense'), o => o.rec.amount))}</p>` : ''}
      <div class="table-wrap" style="max-height:45vh"><table><tr><th>Row</th>${keys.map(k => `<th>${esc(k)}</th>`).join('')}<th>Check</th></tr>
      ${out.slice(0, 500).map(o => `<tr><td>${o.line}</td>${keys.map(k => `<td>${esc(k === 'date' ? fmtDate(o.rec[k]) : o.rec[k])}</td>`).join('')}<td>${o.errs.length ? `<span class="badge bad">${esc(o.errs.join('; '))}</span>` : o.rec._update ? '<span class="badge info">update</span>' : '<span class="badge ok">OK</span>'}</td></tr>`).join('')}</table></div>
      <div class="row" style="justify-content:flex-end;margin-top:10px"><span class="small muted">Rows with problems are skipped.</span>${out.length - ok.length ? '<button class="btn" id="im-bad">⬇ Download rows with problems</button>' : ''}<button class="btn primary" id="im-go" ${ok.length ? '' : 'disabled'}>Import ${ok.length} row(s)</button></div>`;
    $('#im-bad') && ($('#im-bad').onclick = () => U.download('rows_with_problems.csv', U.toCSV([[...rows[0], 'PROBLEM'], ...out.filter(o => o.errs.length).map(o => [...rows[o.line - 1], o.errs.join('; ')])])));
    $('#im-go').onclick = async () => {
      $('#im-go').disabled = true;
      const batch = U.uid(), now = Date.now(), who = Store.session.username;
      if (kind === 'transactions') {
        for (const { rec } of ok) {
          const list = rec.type === 'income' ? s.incomeCategories : s.expenseCategories; if (!list.includes(rec.category)) list.push(rec.category);
          db().transactions.push({ id: U.uid(), ...rec, source: 'import', importBatch: batch, importFile: fileName, status: 'active', createdBy: who, createdAt: now });
        }
      } else if (kind === 'devotees') { for (const { rec } of ok) { delete rec._update; delete rec.cityState; upsertDevotee(rec); } }
      else {
        for (const { rec } of ok) {
          let dv = null; if (rec.mobile) dv = upsertDevotee({ mobile: rec.mobile, name: rec.name, email: rec.email, address: rec.address }, { overwrite: false }).devotee;
          db().donations.push({ id: U.uid(), ...rec, fy: fy(rec.date), devoteeId: dv && dv.id, amountWords: U.amountInWords(rec.amount), status: 'active', chequeStatus: rec.chequeNo ? 'realized' : null, imported: true, importBatch: batch, importFile: fileName, createdBy: who, createdByName: Store.session.name, createdAt: now, printCount: 1 });
        }
      }
      await Store.commit('IMPORT', `${kind}: ${ok.length} rows from ${fileName}`); toast(`Imported ${ok.length} row(s)`, 'ok'); done();
    };
  }

  // ================= REPORTS =================
  /** every report, and the two analysis screens – access can be set per user (Users → Report access) */
  const reportKinds = () => [['ie', 'Income & Expenditure (Profit & Loss)'], ...Finance.KINDS, ['daybook', 'Day book (all entries)'], ['purpose', 'Donations by purpose'], ['mode', 'Donations by payment mode'],
    ['daily', 'Daily collection summary'], ['donor', 'Donor-wise summary (80G)'], ['dues', 'Booking dues'], ['cheques', 'Pending cheques'], ['mis', 'Donor MIS screen'], ['analysis', 'Expense Analysis screen'], ['insights', 'Insights & comparisons screen']];
  /** report ids this user may open: administrators and users without a setting see all */
  function reportsFor(u) { const all = reportKinds().map(k => k[0]); if (!u || u.role === 'admin' || !Array.isArray(u.reports)) return all; // "insights" was added later: a list saved before it existed (no reportsV) gets it when the user may see Income & Expenditure
    const list = !u.reportsV && u.reports.includes('ie') && !u.reports.includes('insights') ? [...u.reports, 'insights'] : u.reports;
    return all.filter(k => list.includes(k)); }
  const myReports = () => reportsFor(Store.session && db().users.find(u => u.id === Store.session.userId));
  const canReport = (k) => myReports().includes(k);
  function reports(el) {
    const mine = reportKinds().filter(([k]) => !['mis', 'analysis', 'insights'].includes(k) && canReport(k));
    if (!mine.length) return denied(el);
    el.innerHTML = `<div class="card-head"><h2>Reports</h2><div class="spacer"></div><button class="btn" id="rp-csv">Export CSV</button><button class="btn" id="rp-print">Print</button></div>
      <div class="card"><div class="toolbar"><select id="rp-kind">${mine.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select>
        ${periodPicker('rp')}</div><div id="rp-out"></div></div>`;
    let table = { head: [], rows: [], title: '' };
    const render = () => {
      const k = $('#rp-kind').value, { from, to } = per(); const L = ledger(from, to); const range = `${from ? fmtDate(from) : 'Beginning'} to ${to ? fmtDate(to) : 'Today'}`;
      const groupBy = (arr, key, val = x => x.amount) => Object.entries(arr.reduce((a, x) => { const g = key(x); a[g] = (a[g] || 0) + val(x); return a; }, {})).sort((a, b) => b[1] - a[1]);
      const inRange = (d) => (!from || d.date >= from) && (!to || d.date <= to);
      if (k === 'ie') {
        const inc = groupBy(L.filter(e => e.type === 'income'), e => e.category), exp = groupBy(L.filter(e => e.type === 'expense'), e => e.category);
        const ti = sum(inc, x => x[1]), te = sum(exp, x => x[1]);
        table = { title: 'Income & Expenditure – ' + range, head: ['Head', 'Income', 'Expenditure'], rows: [...inc.map(([c, v]) => [c, v, '']), ['Total Income', ti, ''], ...exp.map(([c, v]) => [c, '', v]), ['Total Expenditure', '', te], [ti - te >= 0 ? 'Excess of Income over Expenditure' : 'Excess of Expenditure over Income', '', Math.abs(round2(ti - te))]] };
      } else if (Finance.KINDS.some(x => x[0] === k)) table = Finance.report(k, from, to, range);
      else if (k === 'daybook') table = { title: 'Day Book – ' + range, head: ['Date', 'Type', 'Category', 'Description', 'A/c', 'Ref', 'Income', 'Expense'], rows: L.map(e => [fmtDate(e.date), e.type, e.category, e.description, e.account, e.ref, e.type === 'income' ? e.amount : '', e.type === 'expense' ? e.amount : '']) };
      else if (k === 'purpose' || k === 'mode') { const g = groupBy(activeDonations().filter(inRange), d => d[k]); table = { title: `Donations by ${k} – ${range}`, head: [k === 'mode' ? 'Mode' : 'Purpose', 'Receipts', 'Amount'], rows: [...g.map(([c, v]) => [c, activeDonations().filter(inRange).filter(d => d[k] === c).length, v]), ['Total', '', sum(g, x => x[1])]] }; }
      else if (k === 'daily') { const ds = activeDonations().filter(inRange); const days = [...new Set(ds.map(d => d.date))].sort(); table = { title: 'Daily collection – ' + range, head: ['Date', 'Receipts', 'Cash', 'Non-cash', 'Total'], rows: days.map(dt => { const x = ds.filter(d => d.date === dt), c = sum(x.filter(d => /^cash$/i.test(d.mode)), d => d.amount), t = sum(x, d => d.amount); return [fmtDate(dt), x.length, c, round2(t - c), t]; }) }; }
      else if (k === 'donor') { const ds = activeDonations().filter(inRange); const m = {}; ds.forEach(d => { const o = m[d.mobile] || (m[d.mobile] = { name: d.name, mobile: d.mobile, pan: d.pan, address: d.address, cash: 0, other: 0, n: 0 }); o.n++; if (/^cash$/i.test(d.mode)) o.cash += d.amount; else o.other += d.amount; if (d.pan) o.pan = d.pan; }); table = { title: 'Donor-wise summary – ' + range, head: ['Name', 'Mobile', 'PAN', 'Address', 'Receipts', 'Cash', 'Non-cash', 'Total'], rows: Object.values(m).sort((a, b) => (b.cash + b.other) - (a.cash + a.other)).map(o => [o.name, o.mobile, o.pan || '', o.address || '', o.n, round2(o.cash), round2(o.other), round2(o.cash + o.other)]) }; }
      else if (k === 'dues') table = { title: 'Booking dues', head: ['Booking', 'Event date', 'Venue/Puja', 'Slot', 'Name', 'Mobile', 'Total', 'Paid', 'Pending'], rows: db().bookings.filter(b => b.status !== 'cancelled').map(b => ({ b, f: bookingFinance(b) })).filter(x => x.f.pending > 0).sort((a, b) => a.b.date.localeCompare(b.b.date)).map(({ b, f }) => [b.bookingNo, fmtDate(b.date), (db().resources.find(r => r.id === b.resourceId) || {}).name, b.slot, b.name, b.mobile, f.total, f.paid, f.pending]) };
      else if (k === 'cheques') table = { title: 'Pending cheques', head: ['Receipt', 'Date', 'Name', 'Cheque No', 'Cheque Date', 'Bank', 'Amount'], rows: db().donations.filter(d => d.status !== 'void' && d.chequeStatus === 'pending').map(d => [d.receiptNo, fmtDate(d.date), d.name, d.chequeNo, fmtDate(d.chequeDate), d.bankDrawn, d.amount]) };
      $('#rp-out').innerHTML = reportTable(table);
    };
    const per = wirePeriod('rp', render); render(); $('#rp-kind').onchange = render;
    $('#rp-csv').onclick = () => U.download(`${table.title.replace(/[^\w]+/g, '_')}.csv`, U.toCSV([[table.title], table.head, ...table.rows]));
    $('#rp-print').onclick = () => { const a = $('#print-area'); a.className = 'report'; a.innerHTML = `<h2>${esc(S().trustName)}</h2>` + reportTable(table); window.print(); };
  }
  function reportTable(t) {
    const isNum = (v) => typeof v === 'number';
    return `<h3>${esc(t.title)}</h3><div class="table-wrap"><table><thead><tr>${t.head.map((h, i) => `<th class="${i > 0 && t.rows.some(r => isNum(r[i])) ? 'num' : ''}">${esc(h)}</th>`).join('')}</tr></thead><tbody>
      ${t.rows.map(r => `<tr>${r.map(v => `<td class="${isNum(v) ? 'num' : ''}" ${/^(Total|Excess)/.test(r[0]) ? 'style="font-weight:700"' : ''}>${isNum(v) ? inr(v, 2) : esc(v)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${t.head.length}" class="muted">No data.</td></tr>`}</tbody></table></div>`;
  }

  // ================= SETTINGS =================
  /** Receipts that carry the 80G line – for reprinting / resending after the approval arrives. */
  function eligibleReceipts() {
    const list = activeDonations().filter(d => Receipt.tax(d).eligible).sort((a, b) => a.date.localeCompare(b.date));
    const m = modal(`<div class="card-head"><h3>Receipts now carrying 80G details (${list.length})</h3><div class="spacer"></div><button class="btn primary" id="el-print">🖨 Print all</button><button class="btn" id="el-csv">Export CSV</button></div>
      <p class="small">Send each donor the updated receipt (WhatsApp / email). Printed copies are marked DUPLICATE if the original was printed before.</p>
      <div class="table-wrap" style="max-height:60vh"><table><thead><tr><th>Receipt</th><th>Date</th><th>Donor</th><th>PAN</th><th class="num">Amount</th><th></th></tr></thead><tbody>
      ${list.map(d => `<tr><td>${esc(d.receiptNo)}</td><td class="nowrap">${esc(fmtDate(d.date))}</td><td>${esc(d.name)}<br><span class="small muted">${esc(d.mobile || '')}</span></td><td class="small">${d.pan ? esc(d.pan) : '<span class="badge warn">no PAN</span>'}</td><td class="num">${inr(d.amount)}</td>
        <td class="nowrap">${d.mobile ? `<button class="btn sm" data-wa="${d.id}">WhatsApp</button>` : ''}${d.email ? `<button class="btn sm" data-em="${d.id}">Email</button>` : ''}<button class="btn sm" data-pr="${d.id}">Print</button></td></tr>`).join('') || '<tr><td colspan="6" class="muted">None.</td></tr>'}</tbody></table></div>`, { wide: true });
    const get = (id) => list.find(d => d.id === id);
    m.root.onclick = (e) => { const t = e.target; if (t.dataset.wa) Receipt.whatsapp(get(t.dataset.wa)); if (t.dataset.em) Receipt.email(get(t.dataset.em)); if (t.dataset.pr) Receipt.print([get(t.dataset.pr)], { duplicate: true }); };
    $('#el-print').onclick = () => list.length && Receipt.print(list, { duplicate: true });
    $('#el-csv').onclick = () => U.download('80G-receipts.csv', U.toCSV([['Receipt No', 'Date', 'Donor', 'Mobile', 'Email', 'PAN', 'Address', 'Mode', 'Amount'], ...list.map(d => [d.receiptNo, d.date, d.name, d.mobile, d.email, d.pan, d.address, d.mode, d.amount])]));
  }

  function settings(el) {
    if (!can('settings')) return denied(el);
    const s = S();
    const f = (name, label, attrs = '') => `<label>${label}<input name="${name}" value="${esc(s[name] ?? '')}" ${attrs}></label>`;
    const ta = (name, label) => `<label>${label} <span class="muted">(one per line)</span><textarea name="${name}" rows="8">${esc((s[name] || []).join('\n'))}</textarea></label>`;
    const img = (key, label, def) => `<div><b class="small">${label}</b><br><img src="${esc(s[key] || def)}" style="width:90px;height:90px;object-fit:contain;border:1px solid #ddd;border-radius:6px;margin:4px 0"><br>
      <input type="file" accept="image/*" data-img="${key}" style="width:auto"> ${s[key] ? `<button type="button" class="btn sm" data-imgreset="${key}">Use default</button>` : ''}</div>`;
    el.innerHTML = `<h2>Settings</h2><form id="st-form">
      <div class="card"><h3>Trust details (printed on receipts)</h3><div class="grid g2">
        ${f('trustName', 'Trust name')}${f('regdSuffix', 'Suffix (e.g. (Regd.))')}${f('regdNo', 'Registration No.')}${f('contact', 'Contact line')}</div>
        ${f('address', 'Address')}
        <p class="small" style="margin:-4px 0 10px">🏛️ The list of trustees (address, email, mobile, PAN, Aadhaar) is kept on its own screen: <a href="#/trustees">Settings → Trustees</a>.</p>
        <div class="grid g2">${f('bankAc', 'Bank A/C No.')}${f('ifsc', 'IFSC')}${f('bankName', 'A/C Name')}${f('bankBranch', 'Bank & Branch')}</div>
        ${f('note1', 'Footer note (red)')}${f('note2', 'Footer note 2')}
        ${f('bookingExtraNote', 'Booking receipts – note on additional charges (printed under the included services)')}
        <div class="grid g2"><label>Security watermark on receipts, vouchers and printed reports<select name="wmOn">${popts([['on', 'On – logo and a faint diagonal line with the document number'], ['off', 'Off']], s.wmOn === 'off' ? 'off' : 'on')}</select></label>
          ${f('wmText', 'Watermark text (empty = trust name)', 'maxlength="60" placeholder="' + esc(s.trustName || '') + '"')}</div>
        <div class="row" style="align-items:flex-start">${img('logo', 'Logo', 'assets/logo.png')}${img('qrPay', 'Payment QR', 'assets/qr-payment.png')}${img('qrVisit', 'Visit QR', 'assets/qr-visit.png')}</div></div>
      <div class="card"><h3>Accounts &amp; security</h3><div class="grid g3">
        <label>Opening cash balance (₹)<input type="number" step="0.01" name="openingCash" value="${esc(s.openingCash)}"></label>
        <label>Opening bank balance (₹)<input type="number" step="0.01" name="openingBank" value="${esc(s.openingBank)}"></label>
        <label>Opening balance as on<input type="date" name="openingDate" value="${esc(s.openingDate)}"></label>
        <label>Auto sign-out after inactivity (minutes)<input type="number" min="2" max="120" name="sessionMinutes" value="${esc(s.sessionMinutes)}"></label>
        <label>Cashiers may back-date receipts by (days)<input type="number" min="0" max="60" name="backdateDays" value="${esc(s.backdateDays)}"></label>
        <label>Changes to saved records (cancel, edit, void)<select name="approvalMode">${popts([['all', 'Need approval by another administrator (everyone)'], ['others', 'Need administrator approval (administrators’ own changes go through)']], s.approvalMode || 'all')}</select></label></div></div>
      <div class="card" id="st-tax"><h3>Tax registrations – PAN &amp; 80G</h3>
        <p class="small muted">Receipts show the PAN only once it is allotted, and the 80G line only for donations dated within the approval's validity. When the approval comes, enter it here: every receipt in the validity period (old ones too) then prints and shares with the 80G details.</p>
        <div class="grid g4"><label>PAN status<select name="panStatus">${popts([['pending', 'Applied – under process'], ['allotted', 'Allotted']], s.panStatus)}</select></label>
          ${f('pan', 'Trust PAN', 'maxlength="10" style="text-transform:uppercase"')}
          <label>80G status<select name="g80Status">${popts([['none', 'Not applied'], ['applied', 'Applied – under process'], ['approved', 'Approved']], s.g80Status)}</select></label>
          ${f('g80Applied', 'Applied on', 'type="date"')}</div>
        <div class="grid g4">${f('g80Urn', '80G Unique Registration No. (URN)', 'maxlength="30" style="text-transform:uppercase"')}${f('g80Date', 'Approval date', 'type="date"')}${f('g80From', 'Valid from', 'type="date"')}${f('g80To', 'Valid up to', 'type="date"')}</div>
        <div id="st-tax-info" class="small"></div></div>
      <div class="card"><h3>Lists</h3><div class="grid g4">${ta('donationPurposes', 'Donation purposes')}${ta('modes', 'Payment modes')}<div><b>Income and expense heads</b><p class="small">Add, rename, re-order, merge or retire them on <a href="#/heads">🗂️ Heads of Account</a>.</p><p class="small"><b>Trustee designations</b> (Chairman, Treasurer…) are set on <a href="#/trustees">🏛️ Trustees → 🏷 Designations</a>.</p></div></div>
        <div class="grid g2">${ta('banks', 'Banks for cheque / DD “drawn on”')}<p class="small muted" style="align-self:center">The bank drop-down on the donation and booking payment screens shows these banks, after any bank already used on a receipt. Add, remove or re-order them here (one per line), then <b>Save settings</b>.</p></div></div>
      <div class="row" style="justify-content:flex-end"><button class="btn primary">Save settings</button></div></form>
      <div class="card" style="margin-top:16px" id="st-num"></div>
      <div class="card" style="margin-top:16px" id="st-live"></div>
      <div class="card" style="margin-top:16px"><div class="card-head"><h3>Venues &amp; Pujas (for the booking calendar)</h3><div class="spacer"></div>${db().bookings.length ? '' : '<button class="btn" id="rs-official">Load official rate list</button>'}<button class="btn primary" id="rs-add">+ Add venue / puja</button></div><div id="rs-list"></div></div>`;
    const taxInfo = () => {
      const el80 = activeDonations().filter(d => Receipt.tax(d).eligible);
      $('#st-tax-info').innerHTML = `<p>On receipts now: PAN <b>${s.panStatus === 'allotted' && s.pan ? esc(s.pan) : 'not printed (under process)'}</b> · 80G <b>${s.g80Status === 'approved' ? 'printed for ' + el80.length + ' receipt(s) in the validity period' : s.g80Status === 'applied' ? 'not printed (approval under process)' : 'not printed'}</b>
        ${s.g80Status === 'approved' && el80.length ? ' <button type="button" class="btn sm" id="st-80g-list">Reprint / resend these receipts</button>' : ''}</p>`;
      $('#st-80g-list') && ($('#st-80g-list').onclick = eligibleReceipts);
    };
    taxInfo();
    numbering($('#st-num'), () => settings(el)); goLive($('#st-live'), () => settings(el));
    Bookings.resourceList($('#rs-list'));
    $('#rs-add').onclick = () => Bookings.editResource(null, () => settings(el));
    $('#rs-official') && ($('#rs-official').onclick = async () => {
      if (!(await ask('Official rate list', 'Replace all venues / pujas with the trust\'s rate list (Yagya Shala ₹4,000, Hall ₹6,000, Kitchen ₹4,000, 10th Day Kriya ₹4,000, 11th & 12th Day Kriya ₹6,000, Acharya ₹300, Sevadar and Barber paid directly)?', { okText: 'Replace' }))) return;
      db().resources = Store.officialResources(); await Store.commit('RESOURCES_OFFICIAL', 'Loaded official rate list'); toast('Rate list loaded', 'ok'); settings(el);
    });
    $$('[data-img]').forEach(inp => inp.onchange = async () => {
      const file = inp.files[0]; if (!file) return; if (file.size > 400000) return toast('Image too large – please use one under 400 KB.', 'bad');
      s[inp.dataset.img] = await U.readFileDataURL(file); await Store.commit('SETTINGS_IMAGE', inp.dataset.img); App.brand(); settings(el);
    });
    $$('[data-imgreset]').forEach(b => b.onclick = async () => { s[b.dataset.imgreset] = null; await Store.commit('SETTINGS_IMAGE', b.dataset.imgreset + ' reset'); App.brand(); settings(el); });
    $('#st-form').onsubmit = async (e) => {
      e.preventDefault(); const x = formData(e.target);
      x.banks = [...new Set(String(x.banks || '').split('\n').map(v => v.trim()).filter(Boolean))];
      if (!x.banks.length) return toast('Keep at least one bank in the bank list.', 'bad');
      for (const k of ['donationPurposes', 'modes']) { x[k] = [...new Set(x[k].split('\n').map(v => v.trim()).filter(Boolean))]; if (!x[k].length) return toast(k + ' cannot be empty', 'bad'); }
      if (!x.modes.some(m => /^cash$/i.test(m))) return toast('Payment modes must include “Cash”.', 'bad');
      for (const k of ['openingCash', 'openingBank']) x[k] = round2(x[k]);
      x.sessionMinutes = Math.min(120, Math.max(2, Number(x.sessionMinutes) || 15)); x.backdateDays = Math.max(0, Number(x.backdateDays) || 0);
      if (!x.trustName) return toast('Trust name is required.', 'bad');
      x.pan = String(x.pan || '').toUpperCase().trim(); x.g80Urn = String(x.g80Urn || '').toUpperCase().trim();
      if (x.pan && !/^[A-Z]{5}\d{4}[A-Z]$/.test(x.pan)) return toast('Trust PAN must look like ABCDE1234F.', 'bad');
      if (x.panStatus === 'allotted' && !x.pan) return toast('Enter the PAN that was allotted.', 'bad');
      if (x.g80Status === 'approved' && !x.g80Urn) return toast('Enter the 80G URN from the approval order.', 'bad');
      if (x.g80Status === 'approved' && !x.g80From) return toast('Enter the date from which the 80G approval is valid.', 'bad');
      if (x.g80From && x.g80To && x.g80To < x.g80From) return toast('80G “valid up to” is before “valid from”.', 'bad');
      const taxChanged = ['pan', 'panStatus', 'g80Status', 'g80Urn', 'g80From', 'g80To'].some(k => String(s[k] || '') !== String(x[k] || ''));
      Object.assign(s, x); await Store.commit('SETTINGS_SAVE', 'Settings updated' + (taxChanged ? ` · PAN ${s.panStatus} ${s.pan} · 80G ${s.g80Status} ${s.g80Urn} ${s.g80From}..${s.g80To}` : '')); App.brand(); toast('Settings saved', 'ok');
      taxInfo(); if (taxChanged && s.g80Status === 'approved') eligibleReceipts();
    };
  }

  /** Settings › Receipt numbering: prefix, digits and the next number (never one already used) */
  function numbering(box, done) {
    const s = S(), cur = fy(today()), nxt = U.fy(U.addDays(today(), 365)), fys = [cur, nxt];
    box.innerHTML = `<h3>Receipt &amp; booking numbering</h3>
      <p class="small muted">Numbers run on their own within each financial year (April–March) and are never reused – cancelled receipts keep their number. You can change the prefix, the number of digits, and the number to continue from (for example to follow on from the printed receipt book). The next number cannot be one that is already used.</p>
      <form id="nb-form" autocomplete="off">
        <div class="grid g4"><label>Receipt prefix<input name="receiptPrefix" maxlength="12" value="${esc(s.receiptPrefix)}" required></label>
          <label>Receipt digits<select name="receiptDigits">${popts([[4, '4 (0001)'], [5, '5 (00001)'], [6, '6 (000001)']], String(s.receiptDigits || 5))}</select></label>
          <label>Booking prefix<input name="bookingPrefix" maxlength="12" value="${esc(s.bookingPrefix)}" required></label>
          <label>Booking digits<select name="bookingDigits">${popts([[3, '3 (001)'], [4, '4 (0001)'], [5, '5 (00001)']], String(s.bookingDigits || 4))}</select></label></div>
        <div class="grid g4"><label>Financial year<select name="fy">${fys.map(f => `<option value="${f}">${f}${f === cur ? ' (current)' : ''}</option>`).join('')}</select></label>
          <label>Next receipt number<input name="nextR" type="number" min="1" step="1"></label>
          <label>Next booking number<input name="nextB" type="number" min="1" step="1"></label><div></div></div>
        <div id="nb-info" class="small"></div>
        <div class="row" style="justify-content:flex-end"><button class="btn primary">Save numbering</button></div></form>`;
    const f = $('#nb-form');
    const info = () => {
      const tmp = { ...db(), settings: { ...s, receiptPrefix: f.receiptPrefix.value.trim() || s.receiptPrefix, bookingPrefix: f.bookingPrefix.value.trim() || s.bookingPrefix, receiptDigits: Number(f.receiptDigits.value), bookingDigits: Number(f.bookingDigits.value) } };
      const R = Store.maxUsed('R', f.fy.value, tmp), B = Store.maxUsed('B', f.fy.value, tmp);
      const pr = Store.peekNo('R', f.fy.value, tmp), pb = Store.peekNo('B', f.fy.value, tmp);
      const pad = (n, d, p) => `${p}/${f.fy.value}/${String(n).padStart(d, '0')}`;
      const nr = Number(f.nextR.value) || pr.n, nb = Number(f.nextB.value) || pb.n;
      $('#nb-info').innerHTML = `Last receipt used in ${f.fy.value}: <b>${esc(R.last || 'none')}</b> · next receipt will be <b>${esc(pad(Math.max(nr, R.n + 1), tmp.settings.receiptDigits, tmp.settings.receiptPrefix))}</b><br>
        Last booking used: <b>${esc(B.last || 'none')}</b> · next booking will be <b>${esc(pad(Math.max(nb, B.n + 1), tmp.settings.bookingDigits, tmp.settings.bookingPrefix))}</b>`;
      return { R, B, nr, nb, tmp };
    };
    const load = () => { const tmp = db(); f.nextR.value = Store.peekNo('R', f.fy.value, tmp).n; f.nextB.value = Store.peekNo('B', f.fy.value, tmp).n; info(); U.markClean(box); };
    f.fy.onchange = load; f.oninput = info; f.onchange = info; load();
    f.onsubmit = async (e) => {
      e.preventDefault(); const { R, B, nr, nb, tmp } = info(); const t = tmp.settings;
      if (!/^[A-Za-z0-9-]{1,12}$/.test(t.receiptPrefix) || !/^[A-Za-z0-9-]{1,12}$/.test(t.bookingPrefix)) return toast('Prefixes may use letters, digits and “-” only.', 'bad');
      if (!(nr >= 1) || !(nb >= 1) || nr % 1 || nb % 1) return toast('Enter whole numbers of 1 or more.', 'bad');
      if (nr <= R.n) return toast(`Receipt numbers up to ${R.n} are already used in ${f.fy.value} (last: ${R.last}). The next number must be ${R.n + 1} or more.`, 'bad');
      if (nb <= B.n) return toast(`Booking numbers up to ${B.n} are already used in ${f.fy.value} (last: ${B.last}). The next number must be ${B.n + 1} or more.`, 'bad');
      const before = Store.peekNo('R', f.fy.value).no;
      Object.assign(s, { receiptPrefix: t.receiptPrefix, bookingPrefix: t.bookingPrefix, receiptDigits: t.receiptDigits, bookingDigits: t.bookingDigits });
      s.numberStart = { ...(s.numberStart || {}), ['R:' + f.fy.value]: nr, ['B:' + f.fy.value]: nb };
      await Store.commit('NUMBERING_SAVE', `FY ${f.fy.value}: next receipt ${before} → ${Store.peekNo('R', f.fy.value).no}, next booking ${Store.peekNo('B', f.fy.value).no}`);
      toast('Numbering saved – next receipt ' + Store.peekNo('R', f.fy.value).no, 'ok'); done();
    };
  }

  /** Settings › Going live: remove the test entries (a backup is downloaded first) */
  function goLive(box, done) {
    if (!can('*')) { box.remove(); return; }
    const c = (k) => (db()[k] || []).length, s = S();
    box.innerHTML = `<h3>🚀 Going live – remove test entries</h3>
      ${s.liveFrom ? `<p class="small">Test entries were last cleared on <b>${esc(fmtDate(s.liveFrom))}</b>.</p>` : ''}
      <p class="small">Before the trust starts using the app for real, remove the receipts, payments, bookings and other entries made while trying it out. Settings, users, venues / pujas, the rate list and audited accounts are kept. A <b>backup</b> of everything is downloaded first, and the removal is recorded in the Audit Log. If cloud sync is on, the entries are removed on all devices.</p>
      <form id="gl-form" data-nodirty autocomplete="off"><div class="grid g2">
        <label class="chk"><input type="checkbox" name="receipts" checked> Receipts / payments (${c('donations')}) and the sent log (${c('sendLog')})</label>
        <label class="chk"><input type="checkbox" name="bookings" checked> Bookings (${c('bookings')}) and blocked dates (${c('blocks')})</label>
        <label class="chk"><input type="checkbox" name="accounts" checked> Accounts entries – income / expense (${c('transactions')})</label>
        <label class="chk"><input type="checkbox" name="statements" checked> Uploaded bank / Paytm statements (${c('statements')})</label>
        <label class="chk"><input type="checkbox" name="devotees"> Members / devotees (${c('devotees')}) <span class="small muted">– leave unticked if the real devotee list is already loaded</span></label>
        <label class="chk"><input type="checkbox" name="audit"> Audit log of the test period (${c('audit')} entries) <span class="small muted">– usually kept</span></label></div>
        <div class="grid g3"><label>First receipt number after going live<input name="startNo" type="number" min="1" value="1"></label>
          <label>Type <b>CLEAR TEST DATA</b> to confirm<input name="confirm" autocomplete="off"></label><div></div></div>
        <div class="row" style="justify-content:flex-end"><button class="btn danger">Download backup &amp; remove test entries</button></div></form>`;
    $('#gl-form').onsubmit = async (e) => {
      e.preventDefault(); const f = e.target;
      if (f.confirm.value.trim().toUpperCase() !== 'CLEAR TEST DATA') return toast('Type CLEAR TEST DATA in the box to confirm.', 'bad');
      const what = {}; for (const k of ['receipts', 'bookings', 'accounts', 'statements', 'devotees', 'audit']) what[k] = f[k].checked;
      if (!Object.values(what).some(Boolean)) return toast('Tick what should be removed.', 'bad');
      if (!(await ask('Remove test entries', 'This removes the ticked entries permanently (a backup is downloaded now). Continue?', { danger: true, okText: 'Remove' }))) return;
      try {
        if (Store.cloud.enabled) await Store.cloud.sync({ force: true }).catch(() => {});
        const blob = await Store.backupBlob(); U.download(`SGSMT-backup-before-going-live-${today()}.sgsmt`, blob, 'application/json');
        const n = await Store.clearTestData(what, f.startNo.value);
        if (Store.cloud.enabled) await Store.cloud.flush().catch(() => {});
        toast('Test entries removed: ' + Object.entries(n).filter(([, v]) => v).map(([k, v]) => v + ' ' + k).join(', '), 'ok');
        App.navBadges(); done();
      } catch (er) { toast(er.message, 'bad'); }
    };
  }

  // ================= USERS =================
  function addUserForm(pre = {}, done = () => {}) {
    const m = modal(`<h3>${pre.role === 'admin' ? 'Add administrator' : 'Add user'}</h3><form id="us-form"><label>Full name<input name="name" required value="${esc(pre.name || '')}"></label><label>User ID<input name="username" required value="${esc(pre.username || '')}"></label>
      <label>Role<select name="role">${Object.entries(ROLES).map(([k, v]) => `<option value="${k}" ${k === (pre.role || 'cashier') ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
      <label>Temporary password<input name="password" type="text" required minlength="8" placeholder="at least 8 characters"></label><p class="small muted">Tell ${esc(pre.name || 'the user')} the user ID and this temporary password; they will be asked to set their own password at first sign-in.</p>
      <div class="row" style="justify-content:flex-end"><button class="btn primary">Create user</button></div></form>`);
    $('#us-form').onsubmit = async (e) => { e.preventDefault(); const x = formData(e.target); try { await Store.addUser(x); m.close(); toast(`${x.name} added as ${x.role === 'admin' ? 'administrator' : x.role}`, 'ok'); App.navBadges(); done(); } catch (er) { toast(er.message, 'bad'); } };
  }
  const activeAdmins = () => db().users.filter(u => u.role === 'admin' && u.active !== false);
  /** Satish Bhat as the second administrator (so that changes can be approved by someone else) */
  async function secondAdmin(done = () => {}) {
    const u = db().users.find(x => /^satish/i.test(x.username) || /^satish bhat$/i.test(x.name || ''));
    if (!u) return addUserForm({ name: 'Satish Bhat', username: 'satish', role: 'admin' }, done);
    if (!(await ask('Second administrator', `Make <b>${esc(u.name)}</b> (user ID <b>${esc(u.username)}</b>) an administrator${u.active === false ? ' and enable the account' : ''}?`, { okText: 'Make administrator' }))) return;
    try { if (u.active === false) await Store.setUserActive(u.id, true); if (u.role !== 'admin') await Store.setUserRole(u.id, 'admin'); toast(u.name + ' is now an administrator', 'ok'); done(); } catch (er) { toast(er.message, 'bad'); }
  }
  const secondAdminBox = () => can('users') && activeAdmins().length < 2 ? `<div class="warnbox">👥 There is only <b>one administrator</b>, so changes are not checked by a second person. <button class="btn sm primary" id="us-2nd">Add Satish Bhat as second administrator</button></div>` : '';
  const ROLES = { admin: 'Administrator – everything', accountant: 'Accountant – receipts, cancel, accounts, upload, bookings', cashier: 'Cashier – issue receipts, devotees, bookings', viewer: 'Viewer – dashboard & reports only' };
  function users(el) {
    if (!can('users')) return denied(el);
    el.innerHTML = `<div class="card-head"><h2>Users</h2><div class="spacer"></div><button class="btn primary" id="us-add">+ Add user</button></div>
      ${secondAdminBox()}
      <div class="card"><table><tr><th>Name</th><th>User ID</th><th>Role</th><th>Status</th><th>Report access</th><th></th></tr>
      ${db().users.map(u => `<tr><td>${esc(u.name)}</td><td>${esc(u.username)}</td>
        <td><select data-role="${u.id}" ${u.id === Store.session.userId ? 'disabled' : ''}>${Object.keys(ROLES).map(r => `<option value="${r}" ${u.role === r ? 'selected' : ''}>${r}</option>`).join('')}</select></td>
        <td>${u.active ? '<span class="badge ok">Active</span>' : '<span class="badge bad">Disabled</span>'}${u.mustChange ? ' <span class="badge warn">must change password</span>' : ''}</td>
        <td class="nowrap">${u.role === 'admin' ? '<span class="small muted">All (administrator)</span>' : `${(() => { const n = reportsFor(u).length, t = reportKinds().length; return n === t ? '<span class="badge ok">All</span>' : n ? `<span class="badge info">${n} of ${t}</span>` : '<span class="badge bad">None</span>'; })()} <button class="btn sm" data-rep="${u.id}">Change</button>`}</td>
        <td class="nowrap"><button class="btn sm" data-reset="${u.id}">Reset password</button> ${u.id !== Store.session.userId ? `<button class="btn sm ${u.active ? 'danger' : ''}" data-active="${u.id}">${u.active ? 'Disable' : 'Enable'}</button>` : ''}</td></tr>`).join('')}</table>
      <p class="small muted">${Object.entries(ROLES).map(([k, v]) => `<b>${k}</b>: ${esc(v.split('– ')[1])}`).join(' · ')}</p>
      <p class="small muted">${Store.cloud.enabled ? 'Users are shared with every device connected to the cloud.' : 'Users are stored on this device. Connect Cloud Sync to use the same users on other computers and phones.'} Report access decides which reports (and the Donor MIS / Expense Analysis screens) each user can open.</p></div>`;
    $('#us-add').onclick = () => addUserForm({}, () => users(el));
    $('#us-2nd') && ($('#us-2nd').onclick = () => secondAdmin(() => users(el)));
    el.querySelectorAll('[data-rep]').forEach(b => b.onclick = () => reportAccess(db().users.find(x => x.id === b.dataset.rep), () => users(el)));
    el.querySelectorAll('[data-reset]').forEach(b => b.onclick = () => {
      const u = db().users.find(x => x.id === b.dataset.reset);
      const m = modal(`<h3>Reset password – ${esc(u.name)}</h3><form id="rp-form"><label>New temporary password<input name="password" type="text" required minlength="8"></label><div class="row" style="justify-content:flex-end"><button class="btn primary">Reset</button></div></form>`);
      $('#rp-form').onsubmit = async (e) => { e.preventDefault(); try { await Store.resetPassword(u.id, formData(e.target).password); m.close(); toast('Password reset', 'ok'); users(el); } catch (er) { toast(er.message, 'bad'); } };
    });
    el.querySelectorAll('[data-active]').forEach(b => b.onclick = async () => { const u = db().users.find(x => x.id === b.dataset.active); try { await Store.setUserActive(u.id, !u.active); users(el); } catch (er) { toast(er.message, 'bad'); } });
    el.querySelectorAll('[data-role]').forEach(s => s.onchange = async () => { try { await Store.setUserRole(s.dataset.role, s.value); toast('Role updated', 'ok'); } catch (er) { toast(er.message, 'bad'); } users(el); });
  }
  /** choose the reports one user may open */
  function reportAccess(u, done) {
    const cur = reportsFor(u), all = reportKinds();
    const mode = cur.length === all.length ? 'all' : cur.length ? 'some' : 'none';
    const m = modal(`<h3>Report access – ${esc(u.name)} (${esc(u.username)})</h3><form id="ra-form">
      <div class="row" style="gap:16px;flex-wrap:wrap">${[['all', 'All reports'], ['some', 'Only the reports ticked below'], ['none', 'No reports']].map(([v, l]) => `<label class="chk"><input type="radio" name="mode" value="${v}" ${mode === v ? 'checked' : ''} style="width:auto"> ${l}</label>`).join('')}</div>
      <div id="ra-list" class="grid g2" style="margin-top:10px">${all.map(([k, l]) => `<label class="chk" style="font-weight:400"><input type="checkbox" name="r" value="${k}" ${cur.includes(k) ? 'checked' : ''} style="width:auto"> ${esc(l)}</label>`).join('')}</div>
      <div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn primary">Save</button></div></form>`);
    const f = $('#ra-form'), sync = () => { const md = f.querySelector('[name=mode]:checked').value; f.querySelectorAll('[name=r]').forEach(c => { if (md === 'all') c.checked = true; if (md === 'none') c.checked = false; }); };
    f.onchange = (e) => { if (e.target.name === 'r') f.querySelector('[name=mode][value=some]').checked = true; sync(); }; sync();
    f.onsubmit = async (e) => {
      e.preventDefault(); const md = f.querySelector('[name=mode]:checked').value, picked = [...f.querySelectorAll('[name=r]:checked')].map(c => c.value);
      const rec = db().users.find(x => x.id === u.id);
      rec.reports = md === 'all' ? null : md === 'none' ? [] : picked; rec.reportsV = 2;
      await Store.commit('USER_REPORTS', `${u.username}: ${md === 'all' ? 'all reports' : md === 'none' ? 'no reports' : picked.length + ' reports – ' + picked.join(', ')}`);
      U.markClean($('#modal-body')); m.close(); toast('Report access saved', 'ok'); done();
    };
  }
  function changePassword(force) {
    const m = modal(`<h3>${force ? 'Please set your own password' : 'Change my password'}</h3><form id="cp-form">
      <label>Current password<input type="password" name="old" required autocomplete="current-password"></label>
      <label>New password<input type="password" name="pw" required minlength="8" autocomplete="new-password"></label>
      <label>Confirm new password<input type="password" name="pw2" required minlength="8" autocomplete="new-password"></label>
      <div class="row" style="justify-content:flex-end"><button class="btn primary">Change password</button></div></form>`, { sticky: force, onClose: () => { if (force && Store.session && Store.session.mustChange) App.signOut(); } });
    $('#cp-form').onsubmit = async (e) => {
      e.preventDefault(); const x = formData(e.target); if (x.pw !== x.pw2) return toast('New passwords do not match.', 'bad');
      try { await Store.changeOwnPassword(x.old, x.pw); U.closeModal(); toast('Password changed', 'ok'); } catch (er) { toast(er.message, 'bad'); }
    };
  }

  // ================= EARLIER CLOUD VERSIONS =================
  const LIST_NAMES = { donations: 'Receipts', devotees: 'Devotees / members', transactions: 'Income & expense entries', bookings: 'Bookings', trustees: 'Trustees', approvals: 'Approvals', sendLog: 'Messages sent', blocks: 'Calendar blocks', statements: 'Bank statements' };
  const NEVER_ADD_BACK = ['users', 'audit'];
  /** lists whose records have ids: what the old version has that the current data does not */
  function missingNow(old, cur) {
    const out = [];
    for (const [k, v] of Object.entries(old)) {
      if (NEVER_ADD_BACK.includes(k) || !Array.isArray(v) || !v.length || !v.every(x => x && typeof x === 'object' && x.id)) continue;
      const have = new Set((Array.isArray(cur[k]) ? cur[k] : []).map(x => x && x.id));
      const miss = v.filter(x => !have.has(x.id));
      if (miss.length) out.push({ key: k, name: LIST_NAMES[k] || k, records: miss });
    }
    return out;
  }
  async function cloudVersions(box) {
    box.innerHTML = '<p class="muted">Loading the list from the cloud…</p>';
    let list;
    try { list = await Store.cloud.versions(); }
    catch (e) {
      box.innerHTML = e.message === 'OLD_SCRIPT'
        ? '<div class="warnbox">The cloud needs the updated setup script (version 4) for this. In Supabase open <b>SQL Editor → New query</b>, paste the new <b>supabase/setup.sql</b> from the app repository and press <b>Run</b>. It keeps all data.</div>'
        : `<p class="error">${esc(e.message)}</p>`;
      return;
    }
    if (!list.length) { box.innerHTML = '<p class="muted">No earlier versions yet.</p>'; return; }
    box.innerHTML = `<div class="table-wrap"><table><thead><tr><th>Saved</th><th>By / note</th><th></th></tr></thead><tbody>${list.map((v, i) => `<tr><td class="nowrap">${esc(v.at ? U.fmtDT(new Date(v.at).getTime()) : '')}</td><td class="small">${esc([v.by, v.note].filter(Boolean).join(' · '))}</td><td><button class="btn sm" data-v="${i}">Open</button></td></tr>`).join('')}</tbody></table></div>`;
    box.querySelectorAll('[data-v]').forEach(b => b.onclick = () => openVersion(list[+b.dataset.v]));
  }
  async function openVersion(v) {
    const when = v.at ? U.fmtDT(new Date(v.at).getTime()) : '';
    const m = U.modal(`<h3>Version of ${esc(when)}</h3><div id="vv-body"><p class="muted">Downloading and opening…</p></div>`, { wide: true });
    let old;
    try { old = await Store.cloud.version(v.id); }
    catch (e) { $('#vv-body').innerHTML = `<p class="error">${esc(e.message)}</p>`; return; }
    const miss = missingNow(old, db());
    const count = (k) => (Array.isArray(old[k]) ? old[k].length : 0);
    $('#vv-body').innerHTML = `<p class="small">This version has ${Object.keys(LIST_NAMES).filter(k => count(k)).map(k => `${count(k)} ${esc(LIST_NAMES[k].toLowerCase())}`).join(', ') || 'no records'}.</p>
      <p><button class="btn" id="vv-dl">⬇ Download this version as a backup file</button></p>
      ${miss.length ? `<h4>Records in this version that are missing now</h4>
        <p class="small">Tick what to add back. Records are only <b>added</b>: nothing entered since is removed or changed. Check first – a record may be missing because someone deleted it on purpose. User accounts and the audit log are never brought back.</p>
        <div id="vv-miss">${miss.map((x, i) => `<label class="chk"><input type="checkbox" data-mi="${i}"> <b>${x.records.length}</b> ${esc(x.name)} <span class="small muted">${esc(x.records.slice(0, 5).map(r => r.receiptNo || r.no || r.name || r.payee || r.devotee || r.id).join(', '))}${x.records.length > 5 ? ' …' : ''}</span></label>`).join('')}</div>
        <div class="row" style="justify-content:flex-end"><button class="btn primary" id="vv-add">Add back ticked records</button></div>`
      : '<p class="okbox">Nothing from this version is missing now.</p>'}`;
    $('#vv-dl').onclick = async () => { U.download(`SGSMT-cloud-version-${(v.at || '').slice(0, 16).replace(/[:T]/g, '-')}.sgsmt`, await Store.cloud.versionBlob(old, v.at), 'application/json'); await Store.commit('CLOUD_VERSION_DOWNLOAD', `Version of ${when} downloaded`); toast('Downloaded', 'ok'); };
    $('#vv-add') && ($('#vv-add').onclick = async () => {
      const picked = [...document.querySelectorAll('#vv-miss [data-mi]:checked')].map(c => miss[+c.dataset.mi]);
      if (!picked.length) return toast('Tick what to add back.', 'bad');
      const what = picked.map(x => `${x.records.length} ${x.name.toLowerCase()}`).join(', ');
      if (!(await ask('Add back records', `Add back ${esc(what)} from the version of ${esc(when)}? Nothing current is removed or changed.`, { okText: 'Add back' }))) return;
      let n = 0;
      for (const x of picked) {
        const list = (db()[x.key] = Array.isArray(db()[x.key]) ? db()[x.key] : []), have = new Set(list.map(r => r.id));
        for (const r of x.records) if (!have.has(r.id)) { list.push(r); n++; }
      }
      await Store.commit('CLOUD_VERSION_RECOVER', `Added back from the version of ${when}: ${what}`);
      U.markClean($('#modal-body')); m.close(); toast(`${n} record(s) added back`, 'ok'); App.route && App.route();
    });
  }

  // ================= BACKUP =================
  function backup(el) {
    const last = db().lastBackupAt;
    el.innerHTML = `<h2>Backup &amp; Restore</h2>
      <div class="card"><h3>Download encrypted backup</h3>
        <div id="bk-sync"></div>
        <p>Download a backup at least once a week (daily on busy days) and keep copies on a pen-drive and Google Drive / email.</p>
        <p>The backup file is <b>encrypted</b> – it can only be opened with a valid user ID and password of this app.</p>
        <p class="muted">Last backup: ${last ? esc(U.fmtDT(last)) : 'never'}</p>
        <button class="btn primary" id="bk-dl">⬇ Download backup</button></div>
      ${can('admin') ? `<div class="card"><h3>Restore from backup / move to another computer</h3>
        <p>Restoring <b>replaces all data on this device</b> with the backup (users and passwords too). It never changes other devices or the cloud copy: a device connected to Cloud Sync is <b>disconnected first</b>, so an old backup cannot overwrite everyone's newer entries. What this device had is kept, and can be brought back with <b>Undo last restore</b>.</p>
        <p class="small muted">To set up a new phone or computer, do not restore a backup – use ☁️ Cloud Sync → Show device link code.</p>
        <input type="file" id="bk-file" accept=".sgsmt,.json" style="width:auto"><div id="bk-undo"></div></div>
      ${Store.cloud.enabled ? `<div class="card" id="bk-versions"><h3>🕘 Earlier versions in the cloud</h3>
        <p class="small">The cloud keeps earlier versions of the trust's data${Store.cloud.status.kind === 'github' ? ' (every save is kept by GitHub)' : ' (the last 30 saves, and one per day for 30 days)'}. Open one to <b>download it as a backup file</b>, or to <b>add back records that are missing now</b> – this only adds; it never removes or changes anything entered since.</p>
        <button class="btn" id="bk-vlist">Show earlier versions</button><div id="bk-vout"></div></div>` : ''}
      <div class="card"><h3>Export everything as spreadsheets (not encrypted)</h3><p class="small muted">For your CA / auditor. Keep these files private.</p>
        <button class="btn" id="bk-csv-d">Receipts CSV</button> <button class="btn" id="bk-csv-t">Transactions CSV</button> <button class="btn" id="bk-csv-v">Devotees CSV</button> <button class="btn" id="bk-csv-b">Bookings CSV</button></div>` : ''}`;
    $('#bk-dl').onclick = async () => { const blob = await Store.backupBlob(); U.download(`SGSMT-backup-${today()}-${Date.now().toString().slice(-5)}.sgsmt`, blob, 'application/json'); toast('Backup downloaded', 'ok'); setTimeout(() => backup(el), 300); };
    // what the backup will contain: with Cloud Sync, everyone's entries up to this device's last sync
    const syncBox = () => {
      const box = $('#bk-sync'); if (!box) return;
      const st = Store.cloud.status;
      if (!st.enabled) { box.innerHTML = '<p>This device is <b>not connected to Cloud Sync</b>, so the backup contains the data saved on this device only.</p>'; return; }
      const when = st.at ? U.fmtDT(st.at) : 'not yet';
      if (st.state === 'ok' && !st.pending) { box.innerHTML = `<p class="okbox">✅ Synced with the trust's cloud at <b>${esc(when)}</b>. The backup contains the entries of <b>all devices</b> up to then.</p>`; return; }
      box.innerHTML = `<div class="warnbox">⚠ ${st.state === 'syncing' ? 'Syncing with the cloud…' : `Not fully synced (last sync: ${esc(when)}${st.pending ? `; ${st.pending} change(s) on this device waiting to upload` : ''}).`} The backup contains everything on this device, but entries made on <b>other devices</b> since the last sync may be missing. <button class="btn sm" id="bk-syncnow" ${st.state === 'syncing' ? 'disabled' : ''}>Sync now</button></div>`;
      $('#bk-syncnow') && ($('#bk-syncnow').onclick = async () => { $('#bk-syncnow').disabled = true; await Store.cloud.sync({ force: true, timeout: 20000 }).catch(er => toast(er.message, 'bad')); syncBox(); });
    };
    syncBox();
    if (Store.cloud.enabled) { const off = Store.cloud.onChange(() => { if (!$('#bk-sync')) return off(); syncBox(); }); Store.cloud.sync({ force: true, timeout: 20000 }).catch(() => {}); }
    if (!can('admin')) return;
    Store.lastRestore().then(r => {
      const box = $('#bk-undo'); if (!box || !r) return;
      box.innerHTML = `<p class="small" style="margin-top:12px">Last restore on this device: ${esc(U.fmtDT(r.at))}${r.backupAt ? ` (backup taken ${esc(U.fmtDT(new Date(r.backupAt).getTime()))})` : ''}. <button class="btn sm" id="bk-undo-btn">↩ Undo last restore</button></p>`;
      $('#bk-undo-btn').onclick = async () => {
        if (!(await ask('Undo last restore', `Put back the data this device had before the restore of ${esc(U.fmtDT(r.at))}${r.cloud ? ', and reconnect it to the trust\'s cloud (it then syncs with the other devices as before)' : ''}? What this device has now is first saved to your Downloads folder (SGSMT-safety-…sgsmt), so nothing entered since the restore is lost. You will be signed out.`, { danger: true, okText: 'Undo restore' }))) return;
        try { await Store.safetyDownload('before-undo'); await Store.undoRestore(); alert('The data from before the restore is back on this device. Please sign in again.'); Store.logout(true); location.reload(); }
        catch (er) { toast(er.message, 'bad'); }
      };
    });
    $('#bk-vlist') && ($('#bk-vlist').onclick = () => cloudVersions($('#bk-vout')));
    $('#bk-file').onchange = async (e) => {
      const file = e.target.files[0]; if (!file) return;
      const connected = Store.cloud.enabled, pending = Store.cloud.status.pending;
      if (!(await ask('Restore backup', `Replace ALL data on this device with <b>${esc(file.name)}</b>? You will be signed out and must sign in with a user ID / password that existed in that backup.`
        + (connected ? `<br><br>⚠ This device is connected to the trust's cloud. It will be <b>disconnected</b> first, so the backup stays on this device only – the cloud copy and other devices are not changed.${pending ? ` <b>${pending} change(s) on this device are not uploaded yet</b> – they are uploaded first; if that is not possible the restore stops.` : ''}` : ''), { danger: true, okText: connected ? 'Disconnect and restore' : 'Restore' }))) { e.target.value = ''; return; }
      try {
        const text = await U.readFileText(file);
        if (connected) { await Store.cloud.flush(); if (Store.unsynced()) throw new Error(`${Store.unsynced()} change(s) on this device could not be uploaded to the cloud yet – check the internet and try again, so nothing is lost.`); }
        await Store.safetyDownload('before-restore');
        const at = await Store.restoreBackup(text, { disconnect: connected });
        alert('Restored backup taken on ' + new Date(at).toLocaleString() + ' on this device. The data it had before was saved to your Downloads folder (SGSMT-safety-…sgsmt). Please sign in again.'); Store.logout(true); location.reload();
      }
      catch (er) { toast(er.message, 'bad'); }
    };
    const dl = (n, rows) => U.download(n + '_' + today() + '.csv', U.toCSV(rows));
    $('#bk-csv-d').onclick = () => dl('receipts', [Object.keys(db().donations[0] || { none: 1 }), ...db().donations.map(o => Object.values(o))]);
    $('#bk-csv-t').onclick = () => dl('transactions', [Object.keys(db().transactions[0] || { none: 1 }), ...db().transactions.map(o => Object.values(o))]);
    $('#bk-csv-v').onclick = () => dl('devotees', [Object.keys(db().devotees[0] || { none: 1 }), ...db().devotees.map(o => Object.values(o))]);
    $('#bk-csv-b').onclick = () => dl('bookings', [Object.keys(db().bookings[0] || { none: 1 }), ...db().bookings.map(o => Object.values(o))]);
  }

  // ================= AUDIT =================
  function audit(el) {
    if (!can('audit')) return denied(el);
    el.innerHTML = `<h2>Audit Log</h2><div class="card"><div class="toolbar"><input id="au-q" placeholder="Filter by user / action / text" style="flex:1"></div>
      <div class="table-wrap" style="max-height:70vh"><table><thead><tr><th>When</th><th>User</th><th>Action</th><th>Details</th></tr></thead><tbody id="au-body"></tbody></table></div></div>`;
    const render = () => { const q = $('#au-q').value.toLowerCase(); $('#au-body').innerHTML = db().audit.slice().reverse().filter(a => !q || (a.user + ' ' + a.action + ' ' + a.details).toLowerCase().includes(q)).slice(0, 1500).map(a => `<tr><td class="nowrap">${esc(U.fmtDT(a.ts))}</td><td>${esc(a.user)}</td><td><span class="badge">${esc(a.action)}</span></td><td>${esc(a.details)}</td></tr>`).join(''); };
    $('#au-q').oninput = U.debounce(render, 150); render();
  }

  function denied(el) { el.innerHTML = '<div class="card"><h3>Not allowed</h3><p>Your role does not have access to this screen.</p></div>'; }

  return { dashboard, donate, receipts, devotees, accounts, importView, reports, settings, users, backup, audit, changePassword, denied,
    readTable, reportsFor, canReport, reportKinds, normalizeDevotees, normPerson, composeName, composeAddress, personFields, fillPerson, ledger, balances, activeDonations, realizedDonations, accountOf, periodPicker, wirePeriod, reportTable, txnForm,
    findDevotee, upsertDevotee, bookingFinance, showReceipt, opts };
})();
