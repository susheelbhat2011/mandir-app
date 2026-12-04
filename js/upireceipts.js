/*
 * Receipts from the Paytm report.
 * Upload the Paytm for Business transactions report → every payment received that has no receipt yet is listed with the
 * payer's mobile (from the report, or from a UPI ID such as 98xxxxxxxx@ptyes) and the devotee's name from the database.
 * The cashier checks / fills the name, ticks the payments and issues all the receipts in one go. Each receipt is
 * numbered normally, tallied with its Paytm line, and can then be printed or sent on WhatsApp.
 */
'use strict';
const UpiReceipts = (() => {
  const { $, esc, inr, fmtDate, toast, ask, sum, round2 } = U;
  const db = () => Store.db;
  const can = (p) => App.can(p);
  const mobileFromVpa = (v) => { const m = String(v || '').match(/^(?:\+?91)?([6-9]\d{9})(?=@|$)/); return m ? m[1] : ''; };
  const usedRefs = () => new Set(db().donations.filter(d => d.status !== 'void' && d.upiRef).map(d => String(d.upiRef).toUpperCase()));

  /** Paytm payments received that are not yet linked to a receipt or account entry */
  function pending() {
    const used = usedRefs(), out = [];
    for (const st of (db().statements || []).filter(s => s.source === 'paytm')) for (const l of st.lines) {
      if (!(l.credit > 0) || l.link || l.status === 'ignored' || l.status === 'matched') continue;
      const mobile = U.isMobile(l.payMobile) ? U.cleanMobile(l.payMobile) : mobileFromVpa(l.vpa || l.desc);
      const dev = mobile ? V.findDevotee(mobile) : null;
      out.push({ st, l, mobile, dev, name: dev ? dev.name : (l.payName || ''), refUsed: !!(l.ref && used.has(String(l.ref).toUpperCase())) });
    }
    return out.sort((a, b) => a.l.date.localeCompare(b.l.date));
  }
  const count = () => { try { return pending().filter(p => !p.refUsed).length; } catch (e) { return 0; } };

  function view(el) {
    if (!can('donate')) return V.denied(el);
    const s = db().settings, td = U.today();
    const minDate = U.addDays(td, -(can('backdate') ? 3650 : Number(s.backdateDays) || 0));
    const rows = pending();
    const purposes = s.donationPurposes;
    el.innerHTML = `<h2>📲 Receipts from Paytm</h2>
      <div class="card"><p>Upload the <b>Paytm for Business</b> transactions report (Reports → Transactions → Download, CSV or Excel). Every payment that has no receipt yet is listed below with the payer's mobile number and, when the number is in the devotee database, the name. Check the names, tick the payments and click <b>Issue receipts</b>. Payments already uploaded are never listed twice.</p>
        <div class="row"><label class="btn">⬆ Upload Paytm report<input type="file" id="ur-file" accept=".csv,.xlsx,.xls" style="display:none"></label>
        <span class="small muted">Payments without a name are left unticked – type the name (and mobile, if known) to include them, or leave them for the accountant to post as “Paytm / UPI Donations”.</span></div></div>
      ${rows.length ? `<div class="card"><div class="card-head"><h3>${rows.length} payment(s) without a receipt</h3><div class="spacer"></div>
          <label class="small" style="font-weight:400">On account of for all <select id="ur-allp" style="width:auto">${purposes.map(p => `<option>${esc(p)}</option>`).join('')}</select></label></div>
        <form id="ur-form" autocomplete="off"><div class="table-wrap" style="max-height:62vh"><table><thead><tr><th><input type="checkbox" id="ur-all" style="width:auto" title="Tick all"></th><th>Date</th><th class="num">Amount</th><th>Paid from (UPI ID) · Ref</th><th>Mobile</th><th>Name on receipt</th><th>On account of</th><th></th></tr></thead><tbody>
        ${rows.map((r, i) => { const old = r.l.date < minDate; const ok = !r.refUsed && !old && !!r.name;
          return `<tr data-i="${i}" class="${r.refUsed ? 'void' : ''}"><td><input type="checkbox" name="pick" value="${i}" style="width:auto" ${ok ? 'checked' : ''} ${r.refUsed || old ? 'disabled' : ''}></td>
          <td class="nowrap">${esc(fmtDate(r.l.date))}</td><td class="num"><b>${inr(r.l.credit, 2)}</b></td>
          <td class="small">${esc(r.l.vpa || r.l.desc || '')}<br><span class="muted">Ref ${esc(r.l.ref || r.l.ref2 || '')}</span></td>
          <td><input name="m${i}" value="${esc(r.mobile)}" inputmode="numeric" maxlength="14" style="width:120px" placeholder="optional"></td>
          <td><input name="n${i}" value="${esc(r.name)}" maxlength="80" placeholder="type the name"></td>
          <td><select name="p${i}" style="width:auto">${purposes.map(p => `<option>${esc(p)}</option>`).join('')}</select></td>
          <td class="small">${r.refUsed ? '<span class="badge bad">receipt exists for this ref</span>' : old ? '<span class="badge warn">older than you may back-date</span>' : r.dev ? '<span class="badge ok">devotee found</span>' : r.mobile ? '<span class="badge info">new devotee</span>' : '<span class="badge warn">no mobile</span>'}</td></tr>`; }).join('')}
        </tbody></table></div>
        <div class="row" style="justify-content:space-between;margin-top:10px"><span id="ur-sum" class="small"></span><button class="btn primary" id="ur-go">Issue receipts</button></div></form></div>`
      : '<div class="card muted">All Paytm payments uploaded so far have a receipt or an account entry. Upload the latest report to continue.</div>'}`;

    $('#ur-file').onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { toast('Reading the Paytm report…'); const st = await Recon.uploadPaytm(f); view(el); App.navBadges(); toast(`${st.lines.length} new Paytm line(s) loaded`, 'ok'); }
      catch (er) { toast(er.message, 'bad'); }
    };
    if (!rows.length) return;
    const f = $('#ur-form');
    const picked = () => [...f.querySelectorAll('[name=pick]:checked')].map(c => Number(c.value));
    const upd = () => { const p = picked(); $('#ur-sum').innerHTML = `<b>${p.length}</b> receipt(s) · ${inr(sum(p.map(i => rows[i].l.credit), x => x), 2)}`; $('#ur-go').disabled = !p.length; };
    f.onchange = upd; upd();
    $('#ur-all').onchange = (e) => { f.querySelectorAll('[name=pick]:not(:disabled)').forEach(c => { c.checked = e.target.checked; }); upd(); };
    $('#ur-allp').onchange = (e) => { f.querySelectorAll('select[name^=p]').forEach(sl => { sl.value = e.target.value; }); };
    // typing a name ticks the row; typing a known mobile fills the name
    f.oninput = (e) => {
      const t = e.target, i = t.name && t.name.slice(1), cb = f.querySelector(`[name=pick][value="${i}"]`);
      if (/^m\d+$/.test(t.name) && U.isMobile(t.value)) { const d = V.findDevotee(U.cleanMobile(t.value)); if (d && !f['n' + i].value) f['n' + i].value = d.name; }
      if (/^n\d+$/.test(t.name) && cb && !cb.disabled) cb.checked = t.value.trim().length >= 2;
      upd();
    };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const list = picked().map(i => ({ r: rows[i], mobile: U.cleanMobile(f['m' + i].value), name: U.titleCase(f['n' + i].value.trim()), purpose: f['p' + i].value }));
      const bad = list.find(x => x.name.length < 2 || (x.mobile && !U.isMobile(x.mobile)));
      if (bad) return toast(`${fmtDate(bad.r.l.date)} ${inr(bad.r.l.credit)}: ${bad.name.length < 2 ? 'enter the name' : 'the mobile number is not valid (or leave it empty)'}.`, 'bad');
      const total = round2(sum(list, x => x.r.l.credit));
      if (!(await ask('Issue receipts', `Issue <b>${list.length}</b> receipt(s) for Paytm payments totalling <b>${inr(total, 2)}</b>? Each gets the next receipt number and is marked as tallied with its Paytm line.`, { okText: 'Issue ' + list.length + ' receipt(s)' }))) return;
      const btn = $('#ur-go'); btn.disabled = true; btn.textContent = 'Issuing…';
      try {
        if (Store.cloud.enabled) await Store.cloud.beforeNumber();
        const used = usedRefs(), issued = [];
        for (const x of list.sort((a, b) => a.r.l.date.localeCompare(b.r.l.date) || 0)) {
          const l = x.r.l; if (l.link || (l.ref && used.has(String(l.ref).toUpperCase()))) continue; // done meanwhile on another device
          let dev = null;
          if (x.mobile) { dev = V.upsertDevotee({ mobile: x.mobile, name: x.name }, { overwrite: false }).devotee; if (!dev.firstName && !dev.lastName) Object.assign(dev, { name: x.name }); }
          const d = { id: U.uid(), receiptNo: Store.nextNo('R', l.date), fy: U.fy(l.date), date: l.date, devoteeId: dev ? dev.id : null, mobile: x.mobile || '', name: dev ? dev.name || x.name : x.name,
            address: dev ? dev.address || '' : '', city: dev ? dev.city || '' : '', state: dev ? dev.state || '' : '', pin: dev ? dev.pin || '' : '', email: dev ? dev.email || '' : '', pan: dev ? dev.pan || '' : '', waMobile: dev ? dev.waMobile || '' : '',
            bankNote: l.vpa || l.desc || '', amount: round2(l.credit), amountWords: U.amountInWords(l.credit), mode: 'UPI', chequeNo: '', chequeDate: '', bankDrawn: '', upiRef: l.ref || l.ref2 || '',
            purpose: x.purpose, remarks: x.purpose + ' – received on Paytm (UPI)', status: 'active', chequeStatus: null, bookingId: null, source: 'paytm',
            createdBy: Store.session.username, createdByName: Store.session.name, createdAt: Date.now(), printCount: 0 };
          db().donations.push(d); Recon.linkRecord(x.r.st.id, l.id, 'donation', d.id); issued.push(d); if (d.upiRef) used.add(d.upiRef.toUpperCase());
        }
        if (!issued.length) { toast('Nothing to issue – these payments already have receipts.', 'bad'); return view(el); }
        await Store.commit('RECEIPT_ISSUE_PAYTM', `${issued.length} receipts from the Paytm report (${issued[0].receiptNo} … ${issued[issued.length - 1].receiptNo}) total ${inr(sum(issued, d => d.amount), 2)}`);
        if (Store.cloud.enabled) { const ren = await Store.cloud.flush(); if (ren.length) App.afterSync({ renumbered: ren }); }
        const fresh = issued.map(d => db().donations.find(z => z.id === d.id) || d);
        view(el); App.navBadges(); done(fresh);
      } catch (er) { toast(er.message, 'bad'); btn.disabled = false; btn.textContent = 'Issue receipts'; }
    };
  }

  /** after issuing: print all, or send each on WhatsApp */
  function done(list) {
    const m = U.modal(`<h3>✔ ${list.length} receipt(s) issued</h3>
      <div class="table-wrap" style="max-height:55vh"><table><tr><th>Receipt</th><th>Date</th><th>Name</th><th>Mobile</th><th class="num">Amount</th><th></th></tr>
      ${list.map(d => `<tr><td class="nowrap"><a href="#" data-v="${d.id}">${esc(d.receiptNo)}</a></td><td class="nowrap">${esc(fmtDate(d.date))}</td><td>${esc(d.name)}</td><td>${esc(d.mobile || '—')}</td><td class="num">${inr(d.amount, 2)}</td>
        <td class="nowrap">${d.mobile ? `<button class="btn sm" data-wa="${d.id}">WhatsApp</button>` : ''}</td></tr>`).join('')}</table></div>
      <div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn primary" id="ur-print">🖨 Print all</button></div>`, { wide: true });
    const get = (id) => db().donations.find(d => d.id === id);
    m.root.onclick = (e) => { const t = e.target; if (t.dataset.wa) Receipt.whatsapp(get(t.dataset.wa)); if (t.dataset.v) { e.preventDefault(); V.showReceipt(get(t.dataset.v)); } };
    $('#ur-print').onclick = async () => { const l = list.map(d => get(d.id)); Receipt.print(l); l.forEach(d => { d.printCount = (d.printCount || 0) + 1; }); await Store.commit('RECEIPT_PRINT', l.map(d => d.receiptNo).join(', ')); };
  }

  return { view, count, pending, mobileFromVpa };
})();
