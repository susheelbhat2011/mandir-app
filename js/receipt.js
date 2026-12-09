/* Receipt rendering – mirrors the trust's printed receipt book. */
'use strict';
const Receipt = (() => {
  const { esc, fmtDate, inr, amountInWords } = U;

  /** PAN / 80G lines for a donation, from the current registration status in Settings.
   *  80G text is printed only when the approval is in force on the donation date, so receipts update
   *  automatically once the approval arrives (reprint / resend them from Settings › Tax registrations). */
  function tax(d) {
    const s = Store.db.settings;
    const pan = s.panStatus === 'allotted' && s.pan ? s.pan : '';
    let g80 = '', eligible = false;
    if (s.g80Status === 'approved' && s.g80Urn && (!s.g80From || d.date >= s.g80From) && (!s.g80To || d.date <= s.g80To)) {
      if (/^cash$/i.test(d.mode) && Number(d.amount) > 2000) g80 = 'Cash donation above ₹2,000 – not eligible for deduction u/s 80G.';
      else { eligible = true; g80 = `Donation eligible for deduction u/s 80G of the Income Tax Act, 1961 vide URN ${s.g80Urn}${s.g80From || s.g80To ? ` (valid ${s.g80From ? 'from ' + fmtDate(s.g80From) : ''}${s.g80To ? ' to ' + fmtDate(s.g80To) : ''})` : ''}.${d.pan ? ' Donor PAN: ' + d.pan + '.' : ''}`; }
    }
    return { pan, g80, eligible };
  }

  /** "on account of" text: the remarks start with the purpose (filled in on the donation form) followed by any
   *  manual remark; older receipts kept the remark separately, so the purpose is put in front for those. */
  function onAccount(d) {
    const p = d.purpose || 'Donation', r = String(d.remarks || '').trim();
    if (!r) return p;
    return r.toLowerCase().startsWith(p.toLowerCase()) ? r : p + ' – ' + r;
  }

  /** every field is printed in full – never cut off with “…”: the longer the text compared with the space
   *  on the receipt line (cap = characters that fit at normal size), the smaller the writing; very long text
   *  goes on to a second line */
  const fitClass = (t, cap = 70) => { const n = String(t || '').length, r = n / cap; return r <= 1 ? '' : r <= 1.15 ? 'fs1' : r <= 1.35 ? 'fs2' : 'fs3'; };
  const fi = (t, cap, style = '') => `<span class="fill-in wrap ${fitClass(t, cap)}"${style ? ` style="${style}"` : ''}>${esc(t || '')}</span>`;

  /** faint security watermark: the trust's logo in the middle and a diagonal repeated line with the trust name and the
   *  document's own number – a photocopy or an edited copy is easy to spot. Settings → Watermark switches it off / changes the text. */
  function watermark(code = '', { page = false } = {}) {
    const s = Store.db.settings; if (s.wmOn === 'off') return '';
    const logo = s.logo || 'assets/logo.png', text = String(s.wmText || s.trustName || '').trim();
    const unit = [text, code].filter(Boolean).join('  ·  ') + '  ·  ';
    const line = esc(unit.repeat(Math.max(3, Math.ceil(160 / unit.length))));
    return `<div class="wm${page ? ' wm-page' : ''}" aria-hidden="true"><img class="wm-logo" src="${esc(logo)}" alt=""><div class="wm-text">${Array.from({ length: page ? 22 : 11 }, (_, i) => `<div${i % 2 ? ' style="margin-left:-60px"' : ''}>${line}</div>`).join('')}</div></div>`;
  }
  /** receipts for a booking payment: what the charge is made of, what it includes, what was paid up to this receipt,
   *  and a clear note that other services are charged additionally */
  function charges(d) {
    if (!d.bookingId) return null;
    const db = Store.db, b = (db.bookings || []).find(x => x.id === d.bookingId); if (!b) return null;
    const r = (db.resources || []).find(x => x.id === b.resourceId) || { name: 'Booking' };
    const n = v => Number(v) || 0, rs = v => '₹' + n(v).toLocaleString('en-IN', { maximumFractionDigits: 2 });
    const units = typeof Bookings !== 'undefined' && Bookings.span(b) ? Bookings.spanUnits(b) : 1;
    const items = [[r.name + (b.slot ? ' (' + b.slot + (units > 1 ? ', ' + units + ' days' : '') + ')' : ''), n(b.rate)], ...(b.addons || []).map(a => [a.name, n(a.rate)])];
    const chosen = new Set((b.addons || []).map(a => String(a.name).toLowerCase()));
    const notTaken = (r.addons || []).filter(a => !chosen.has(String(a.name).toLowerCase())).map(a => [a.name, n(a.rate)]);
    const total = Math.max(0, items.reduce((t, i) => t + i[1], 0) - n(b.discount));
    const paid = (db.donations || []).filter(x => x.bookingId === b.id && x.status !== 'void' && x.chequeStatus !== 'bounced' && (x.createdAt || 0) <= (d.createdAt || Infinity)).reduce((t, x) => t + n(x.amount), 0);
    const when = typeof Bookings !== 'undefined' ? Bookings.period(b) : fmtDate(b.date);
    return { b, r, items, notTaken, discount: n(b.discount), total, paid, balance: Math.max(0, total - paid), when, rs,
      includes: String(r.includes || '').trim(), extra: extraNote(r) };
  }
  /** the additional-charges note; a morning kriya of fixed length (e.g. 10th Day Kriya) has no "extra time / hours" */
  function extraNote(r) {
    let t = String(Store.db.settings.bookingExtraNote || '').trim();
    if (r.timed) t = t.replace(/,?\s*(and\s+)?extra\s+(time|hours?)\b/gi, '').replace(/\(\s*e\.g\.\s*,?\s*/i, '(e.g. ').replace(/,\s*\)/, ')');
    return t;
  }
  /** "Acharya ₹300"; a service paid to the provider directly: "Barber – paid directly" */
  const svc = (nm, v, rs) => v ? nm + ' ' + rs(v) : /pay directly|paid directly/i.test(nm) ? nm : nm + ' – paid directly';
  function chargesHTML(c) {
    if (!c) return '';
    const it = c.items.map(([nm, v]) => `<span class="ci">${esc(nm)} <b>${v ? c.rs(v) : /pay directly/i.test(nm) ? '' : 'pay directly'}</b></span>`).join('<span class="op">+</span>');
    return `<div class="r-chg">
      <div class="ch-h"><span>Booking ${esc(c.b.bookingNo || '')}: ${esc(c.r.name)} – ${esc(c.when)}</span><span class="ch-p">Paid incl. this receipt <b>${c.rs(c.paid)}</b> · Balance due <b>${c.rs(c.balance)}</b></span></div>
      <div class="ch-l">Charges: ${it}${c.discount ? `<span class="op">−</span><span class="ci">Discount <b>${c.rs(c.discount)}</b></span>` : ''}<span class="op">=</span><span class="ci tot">Total <b>${c.rs(c.total)}</b></span></div>
      ${c.includes ? `<div class="ch-l"><b>Included in the charge:</b> ${esc(c.includes)}.</div>` : ''}
      ${c.notTaken.length ? `<div class="ch-l"><b>Services not taken (extra, if needed):</b> ${c.notTaken.map(([nm, v]) => esc(svc(nm, v, c.rs))).join(', ')}.</div>` : ''}
      ${c.extra ? `<div class="ch-x">⚠ ${esc(c.extra)}</div>` : ''}
    </div>`;
  }
  function chargesText(c) {
    if (!c) return '';
    return `\nBooking ${c.b.bookingNo || ''}: ${c.r.name} – ${c.when}\nCharges: ${c.items.map(([nm, v]) => `${nm}${v ? ' ' + c.rs(v) : /pay directly/i.test(nm) ? '' : ' (pay directly)'}`).join(' + ')}${c.discount ? ' − discount ' + c.rs(c.discount) : ''} = Total ${c.rs(c.total)}\nPaid incl. this receipt ${c.rs(c.paid)} · Balance due ${c.rs(c.balance)}\n${c.includes ? 'Included in the charge: ' + c.includes + '.\n' : ''}${c.notTaken.length ? 'Services not taken (extra, if needed): ' + c.notTaken.map(([nm, v]) => svc(nm, v, c.rs)).join(', ') + '.\n' : ''}${c.extra ? '⚠ ' + c.extra + '\n' : ''}`;
  }

  function html(d, { duplicate = false } = {}) {
    const chg = charges(d);
    const tx = tax(d);
    const s = Store.db.settings;
    const logo = s.logo || 'assets/logo.png', qrPay = s.qrPay || 'assets/qr-payment.png', qrVisit = s.qrVisit || 'assets/qr-visit.png';
    const isCheque = /cheque|check|draft|\bd\.?d\b/i.test(d.mode);
    const instrText = d.upiRef ? `${d.mode} (Ref: ${d.upiRef})` : d.mode;
    const stamp = d.status === 'void' ? `<div class="stamp void">CANCELLED</div>`
      : d.chequeStatus === 'bounced' ? `<div class="stamp void">DISHONOURED</div>`
      : duplicate ? `<div class="stamp dup">DUPLICATE</div>` : '';
    return `<div class="receipt${chg ? ' has-chg' : ''}">
      ${watermark(d.receiptNo)}${stamp}
      <div class="r-head">
        <img class="r-logo" src="${esc(logo)}" alt="">
        <div class="r-title">
          <div class="t1">${esc(s.trustName)} <small>${esc(s.regdSuffix || '')}</small></div>
          <div>${esc(s.address)}</div>
          <div style="font-family:Georgia,serif;font-size:14pt;font-weight:700">Regd. No.: ${esc(s.regdNo)}</div>
          <div style="font-size:11pt">Contact: ${esc(s.contact)}</div>
          ${tx.pan ? `<div style="font-size:9.5pt">PAN: ${esc(tx.pan)}${s.g80Status === 'approved' && s.g80Urn ? ' · 80G URN: ' + esc(s.g80Urn) : ''}</div>` : ''}
        </div>
        <div class="r-qr">QR CODE FOR PAYMENT<img src="${esc(qrPay)}" alt=""></div>
      </div>
      <div class="r-mid">
        <div class="line" style="margin:0">Receipt No.: <span class="fill-in" style="font-family:inherit;font-weight:700">${esc(d.receiptNo)}</span></div>
        <div class="rt">RECEIPT</div>
        <div class="line" style="margin:0">Date: <span class="fill-in">${esc(fmtDate(d.date))}</span></div>
      </div>
      <div class="line">Received with thanks from Mr./Ms. ${fi(d.name, 60)}</div>
      <div class="line">Address ${fi(d.address, 52)} Mob.: <span class="fill-in" style="flex:0 0 38mm">${esc(d.mobile || '')}</span></div>
      <div class="line">the sum of Rupees (in words) ${fi(d.amountWords || amountInWords(d.amount), 62)}</div>
      ${isCheque ? `<div class="line">by ${esc(/draft|\bd\.?d\b/i.test(d.mode) ? 'Demand Draft' : 'Cheque')} No. ${fi(d.chequeNo, 10, 'flex:0 0 30mm')}
        dated ${fi(fmtDate(d.chequeDate), 10, 'flex:0 0 30mm')}
        drawn on ${fi(d.bankDrawn, 32)}</div>`
      : `<div class="line">by Cash/UPI/Cheque No. ${fi(instrText, 64)}</div>`}
      <div class="line">on account of ${fi(onAccount(d), 85)}</div>
      ${chargesHTML(chg)}
      <div class="r-foot">
        <div>
          <div class="amt-box"><div class="rs">₹</div><div class="val">${esc(Number(d.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 }))}</div></div>
          <div class="bank">BANK DETAILS: <b>A/C No.: ${esc(s.bankAc)}</b>; IFSC: <b>${esc(s.ifsc)}</b><br>
            Name: <b>${esc(s.bankName)}</b><br>Bank &amp; Branch: <b>${esc(s.bankBranch)}</b></div>
        </div>
        <div class="sign"><div class="for">For ${esc(s.trustName)}</div>
          <div class="by">Received by: ${esc(d.createdByName || '')}</div>Signature of Recipient</div>
        <div class="scan">Scan to Visit ${esc(s.trustName.replace(/ Trust$/i, ''))}<img src="${esc(qrVisit)}" alt=""></div>
      </div>
      <div class="r-note">${tx.g80 ? `<div style="font-weight:700">${esc(tx.g80)}</div>` : ''}<div class="red">${esc(s.note1)}</div><div>${esc(s.note2)}</div></div>
      <div class="meta">Computer-generated receipt · ${esc(d.receiptNo)} · ${esc(U.fmtDT(d.createdAt))}</div>
    </div>`;
  }

  function print(list, opts) {
    const area = U.$('#print-area'); area.className = '';
    area.innerHTML = list.map(d => html(d, opts)).join('');
    const imgs = U.$$('img', area);
    Promise.all(imgs.map(i => i.complete ? 1 : new Promise(r => { i.onload = i.onerror = r; }))).then(() => {
      window.print();
    });
  }

  function shareText(d) {
    const s = Store.db.settings;
    return `🙏 ${s.trustName}\nReceipt No: ${d.receiptNo}\nDate: ${fmtDate(d.date)}\nReceived with thanks from ${d.name} the sum of ${inr(d.amount)} (${d.amountWords}) by ${d.mode}${d.chequeNo ? ' No. ' + d.chequeNo : ''} on account of ${onAccount(d)}.\n${chargesText(charges(d))}${tax(d).g80 ? tax(d).g80 + '\n' : ''}${/cheque|check|draft|\bd\.?d\b/i.test(d.mode) ? s.note2 + '\n' : ''}Thank you for your generous support.`;
  }
  // ---- receipt as an image (PNG) for WhatsApp / email ----
  let h2c = null;
  function loadH2C() {
    return h2c || (h2c = new Promise((res, rej) => {
      if (window.html2canvas) return res(window.html2canvas);
      const sc = document.createElement('script'); sc.src = 'vendor/html2canvas.min.js';
      sc.onload = () => res(window.html2canvas);
      sc.onerror = () => { h2c = null; rej(new Error('Could not load the image tool – check the internet and try again.')); };
      document.head.appendChild(sc);
    }));
  }
  const fileName = (d) => 'Receipt_' + String(d.receiptNo).replace(/[^\w-]+/g, '_') + '.png';
  let cache = { key: '', p: null };
  /** PNG File of the receipt exactly as printed (never marked DUPLICATE – it is the donor's copy) */
  function image(d) {
    const s = Store.db.settings;
    const key = JSON.stringify([d, s.wmOn, s.wmText, s.panStatus, s.pan, s.g80Status, s.g80Urn, s.g80From, s.g80To, s.trustName, s.logo, s.qrPay, s.qrVisit, s.note1, s.note2, s.bookingExtraNote, charges(d) && [charges(d).paid, charges(d).total, charges(d).includes, charges(d).when]]);
    if (cache.key === key) return cache.p;
    const p = (async () => {
      const lib = await loadH2C();
      const box = document.createElement('div');
      box.style.cssText = 'position:fixed;left:-10000px;top:0;background:#fff';
      box.innerHTML = html(d); document.body.appendChild(box);
      try {
        await Promise.all(U.$$('img', box).map(i => i.complete ? 1 : new Promise(r => { i.onload = i.onerror = r; })));
        if (document.fonts && document.fonts.ready) await document.fonts.ready;
        const canvas = await lib(box.firstElementChild, { scale: 2, backgroundColor: '#ffffff', useCORS: true, logging: false });
        const blob = await new Promise((r, j) => canvas.toBlob(b => b ? r(b) : j(new Error('Could not create the receipt image.')), 'image/png'));
        return new File([blob], fileName(d), { type: 'image/png' });
      } finally { box.remove(); }
    })();
    cache = { key, p }; p.catch(() => { if (cache.p === p) cache = { key: '', p: null }; });
    return p;
  }
  const isPhone = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform));
  const canShareFile = (f) => { try { return !!(navigator.canShare && navigator.canShare({ files: [f] })); } catch (e) { return false; } };
  function download(f) { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
  async function copyImage(f) { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': f })]); return true; } catch (e) { return false; } }
  const waLink = (no, d) => 'https://wa.me/91' + no + '?text=' + encodeURIComponent(shareText(d));
  // chat only, no typed message: a pre-filled message makes WhatsApp send just the text – the image is pasted instead
  const waChat = (no) => 'https://wa.me/91' + no;
  const mailLink = (to, d) => 'mailto:' + encodeURIComponent(to) + '?subject=' + encodeURIComponent('Donation Receipt ' + d.receiptNo + ' – ' + Store.db.settings.trustName) + '&body=' + encodeURIComponent(shareText(d) + '\n\nThe receipt is attached as an image.');
  const VIA = { wa: 'WhatsApp', mail: 'Email' };

  /** every send is logged (receipt, channel, number / email, donor's own or another, who, when);
   *  sending to another number never changes the donor's mobile / email in the database */
  async function logSend(d, via, t, how) {
    const db = Store.db; if (!db.sendLog) db.sendLog = [];
    db.sendLog.push({ id: U.uid(), donationId: d.id, receiptNo: d.receiptNo, donor: d.name, via: VIA[via], to: t.to, toName: t.name || '', other: !!t.other, how,
      at: Date.now(), by: Store.session ? Store.session.username : '', byName: Store.session ? Store.session.name : '' });
    try { await Store.commit('RECEIPT_SENT', `${d.receiptNo} by ${VIA[via]} to ${t.to}${t.other ? ' (not the donor\'s own' + (t.name ? ': ' + t.name : '') + ')' : ''}`); } catch (e) { U.toast(e.message, 'bad'); }
    const box = U.$('#r-sent'); if (box) box.innerHTML = sentHTML(d);
  }
  const sends = (d) => (Store.db.sendLog || []).filter(x => x.donationId === d.id).sort((a, b) => b.at - a.at);
  function sentHTML(d) {
    const l = sends(d); if (!l.length) return '<span class="muted">Not sent yet.</span>';
    return '<b>Sent:</b> ' + l.map(x => `${esc(x.via)} → ${esc(x.to)}${x.other || x.toName ? ` <span class="badge info">${x.other ? 'other' : ''}${x.other && x.toName ? ': ' : ''}${esc(x.toName || '')}</span>` : ''} <span class="muted">(${esc(U.fmtDT(x.at))}, ${esc(x.byName || x.by)})</span>`).join(' · ');
  }

  const devoteeOf = (d) => Store.db.devotees.find(x => x.id === d.devoteeId) || Store.db.devotees.find(x => x.mobile === d.mobile);
  /** WhatsApp goes to the donor's WhatsApp no. when their mobile is not on WhatsApp (the mobile stays the record's ID) */
  function waTarget(d) {
    const dv = devoteeOf(d); const wa = (dv && dv.waMobile) || d.waMobile || '';
    return wa && wa !== d.mobile ? { to: wa, other: false, name: 'donor\'s WhatsApp no.' } : { to: d.mobile, other: false };
  }

  /** the number tried is not on WhatsApp → ask for the number to send to (and optionally remember it) */
  function notOnWhatsApp(d) {
    const cur = waTarget(d).to || d.mobile;
    const m = U.modal(`<h3>Number not on WhatsApp</h3>
      <p>${cur ? `<b>${esc(cur)}</b> is not on WhatsApp? ` : ''}Enter the <b>WhatsApp number</b> on which receipt <b>${esc(d.receiptNo)}</b> of <b>${esc(d.name)}</b> should be sent.</p>
      <form id="nw-form" autocomplete="off">
        <div class="grid g2"><label>WhatsApp number *<input name="to" inputmode="numeric" maxlength="14" required></label>
        <label>Whose number? (name / relation)<input name="name" maxlength="60" placeholder="e.g. son – Rahul"></label></div>
        <label style="font-weight:400;display:flex;gap:8px;align-items:flex-start"><input type="checkbox" name="keep" checked style="width:auto;margin-top:3px">
          <span>Send this donor's WhatsApp receipts to this number from now on<br><span class="small muted">The donor's mobile number ${esc(d.mobile || '')} stays unchanged in the database; this is saved as their “WhatsApp no.” (editable under Members / Devotees).</span></span></label>
        ${d.email ? `<p class="small">Or send it by <a href="#" id="nw-mail">email to ${esc(d.email)}</a> instead.</p>` : ''}
        <div class="row" style="justify-content:flex-end"><button class="btn primary">Send on WhatsApp</button></div></form>`);
    const f = U.$('#nw-form');
    U.$('#nw-mail') && (U.$('#nw-mail').onclick = (e) => { e.preventDefault(); m.close(); send(d, 'mail'); });
    f.onsubmit = async (e) => {
      e.preventDefault(); const no = U.cleanMobile(f.to.value), who = f.name.value.trim();
      if (!U.isMobile(no)) return U.toast('Enter a valid 10-digit mobile number.', 'bad');
      if (no === cur) return U.toast('That is the same number – enter the number that is on WhatsApp.', 'bad');
      const dv = devoteeOf(d); let note = `${d.receiptNo}: ${cur} not on WhatsApp`;
      if (f.keep.checked && dv) { dv.waMobile = no; dv.updatedAt = Date.now(); d.waMobile = no; note += ` – WhatsApp no. of ${d.name} (${d.mobile}) set to ${no}${who ? ' (' + who + ')' : ''}`; }
      try { await Store.commit('DEVOTEE_WHATSAPP_NO', note); } catch (er) { return U.toast(er.message, 'bad'); }
      m.close();
      send(d, 'wa', f.keep.checked ? { to: no, other: false, name: 'donor\'s WhatsApp no.' + (who ? ': ' + who : '') } : { to: no, other: true, name: who || 'mobile not on WhatsApp' });
    };
  }

  /** t = { to, other, name } – the number / email this receipt goes to */
  async function send(d, via, t) {
    t = t || (via === 'wa' ? waTarget(d) : { to: d.email, other: false });
    if (!t.to) return pick(d, via);
    U.toast('Preparing the receipt image…');
    let f;
    try { f = await image(d); }
    catch (e) {
      U.toast(e.message + ' Sending as text instead.', 'bad');
      if (via === 'wa') window.open(waLink(t.to, d), '_blank', 'noopener'); else location.href = mailLink(t.to, d);
      return logSend(d, via, t, 'text only');
    }
    const text = shareText(d);
    const share = async () => {
      try { await navigator.share(via === 'wa' ? { files: [f] } : { files: [f], title: 'Receipt ' + d.receiptNo, text }); await logSend(d, via, t, 'image (share)'); return true; }
      catch (e) { return e.name === 'AbortError' ? 'abort' : e.name === 'NotAllowedError' ? null : false; }
    };
    if (isPhone() && canShareFile(f)) {
      const r = await share();
      if (r === true) { U.toast(via === 'wa' ? 'Choose WhatsApp, then ' + (t.other ? (t.name || 'the contact') : (d.name || 'the donor')) + ' (' + t.to + ')' : 'Choose your email app and send it to ' + t.to, 'ok'); return; }
      if (r === 'abort') return;
      if (r === null) return choose(d, via, t, f, share, true); // the phone wants a fresh tap
    }
    const copied = await copyImage(f); download(f);
    if (via === 'wa') window.open(waChat(t.to), '_blank', 'noopener'); else location.href = mailLink(t.to, d);
    await logSend(d, via, t, via === 'mail' ? 'image (email opened)' : 'image (' + (copied ? 'copied to paste' : 'downloaded to attach') + ')');
    choose(d, via, t, f, share, false, copied);
  }
  function choose(d, via, t, f, share, phoneTap, copied) {
    const url = URL.createObjectURL(f);
    const who = t.other ? `<b>${esc(t.to)}</b>${t.name ? ' (' + esc(t.name) + ')' : ''}` : `<b>${esc(d.name)}</b> (${esc(t.to)})`;
    const m = U.modal(`<h3>${VIA[via]} receipt ${esc(d.receiptNo)}</h3>
      <img src="${url}" alt="Receipt image" style="width:100%;border:1px solid #ddd;border-radius:6px;margin-bottom:10px">
      ${phoneTap ? `<p>Tap <b>Send receipt image</b> and choose <b>${via === 'wa' ? 'WhatsApp' : 'your email app'}</b>, then ${via === 'wa' ? who : `send it to <b>${esc(t.to)}</b>`}.</p>`
        : via === 'wa' ? `<p>The WhatsApp chat of ${who} has opened. ${copied ? 'The receipt <b>image is copied</b>: click in the message box of the chat, press <b>Ctrl+V</b> (Mac: ⌘+V) – the receipt picture appears – then press <b>Send</b>.' : 'Click 📎 (or +) in the chat → <b>Photos &amp; videos</b> → choose the receipt image from <b>Downloads</b> → <b>Send</b>.'}</p>
          <p class="small muted">The image is also saved in your <b>Downloads</b> folder as <b>${esc(f.name)}</b> – you can attach it with the 📎 button. If the chat did not open, use the button below.</p>`
        : `<p>Your email app has opened with the receipt message to <b>${esc(t.to)}</b>. <b>Attach</b> the receipt image <b>${esc(f.name)}</b> from your <b>Downloads</b> folder${copied ? ' (in Gmail / Outlook on the web you can also paste it with <b>Ctrl+V</b>)' : ''}, then send.</p>`}
      <div class="row" style="justify-content:flex-end;flex-wrap:wrap">
        ${canShareFile(f) ? `<button class="btn ${phoneTap ? 'primary' : ''}" id="rs-share">${phoneTap ? 'Send receipt image' : 'Share… (other apps)'}</button>` : ''}
        ${via === 'wa' ? '<button class="btn" id="rs-nowa">🚫 Not on WhatsApp – send to another number</button>' : ''}
        ${phoneTap ? '' : `${via === 'wa' ? '<button class="btn" id="rs-copy">📋 Copy image again</button>' : ''}<button class="btn" id="rs-open">${via === 'wa' ? 'Open WhatsApp chat' : 'Open email again'}</button><button class="btn" id="rs-dl">Download image</button>`}
        <button class="btn primary" id="rs-done">Done</button></div>`, { onClose: () => URL.revokeObjectURL(url) });
    const b = (id) => U.$('#' + id);
    b('rs-share') && (b('rs-share').onclick = async () => { const r = await share(); if (r === true) m.close(); });
    b('rs-open') && (b('rs-open').onclick = async () => { if (via === 'wa') { await copyImage(f); window.open(waChat(t.to), '_blank', 'noopener'); } else location.href = mailLink(t.to, d); });
    b('rs-copy') && (b('rs-copy').onclick = async () => { U.toast(await copyImage(f) ? 'Receipt image copied – press Ctrl+V in the chat' : 'Copy not allowed here – attach the downloaded image', 'ok'); });
    b('rs-dl') && (b('rs-dl').onclick = () => download(f));
    b('rs-nowa') && (b('rs-nowa').onclick = () => notOnWhatsApp(d));
    b('rs-done').onclick = () => m.close();
  }

  /** send to another mobile number / email (a family member, the company, etc.) */
  function pick(d, via = 'wa') {
    const used = [...new Map(sends(d).filter(x => x.other).map(x => [x.to, x])).values()];
    const m = U.modal(`<h3>Send receipt ${esc(d.receiptNo)} to another number / email</h3>
      <p class="small">Donor: <b>${esc(d.name)}</b>${d.mobile ? ' · ' + esc(d.mobile) : ''}${d.email ? ' · ' + esc(d.email) : ''}. The donor's own mobile and email in the database are <b>not changed</b>; this send is recorded in the receipt's sent log.</p>
      <form id="sp-form" autocomplete="off">
        <div class="grid g2"><label>Send by<select name="via"><option value="wa" ${via === 'wa' ? 'selected' : ''}>WhatsApp (image)</option><option value="mail" ${via === 'mail' ? 'selected' : ''}>Email (image)</option></select></label>
        <label><span id="sp-tol">${via === 'wa' ? 'Mobile number' : 'Email ID'}</span> *<input name="to" required list="sp-used"></label></div>
        <label>Name / relation (optional, for the log)<input name="name" maxlength="60" placeholder="e.g. son – Rahul, company accounts"></label>
        <datalist id="sp-used">${used.map(x => `<option value="${esc(x.to)}">${esc(x.toName || '')}</option>`).join('')}</datalist>
        <div class="row" style="justify-content:flex-end"><button class="btn primary">Send</button></div></form>`);
    const f = U.$('#sp-form');
    f.via.onchange = () => { U.$('#sp-tol').textContent = f.via.value === 'wa' ? 'Mobile number' : 'Email ID'; f.to.value = ''; };
    f.onsubmit = (e) => {
      e.preventDefault(); const v = f.via.value; let to = f.to.value.trim();
      if (v === 'wa') { if (!U.isMobile(to)) return U.toast('Enter a valid 10-digit mobile number.', 'bad'); to = U.cleanMobile(to); }
      else { if (!to || !U.isEmail(to)) return U.toast('Enter a valid email ID.', 'bad'); to = to.toLowerCase(); }
      const own = v === 'wa' ? to === d.mobile : to === String(d.email || '').toLowerCase();
      m.close(); send(d, v, { to, other: !own, name: own ? '' : f.name.value.trim() });
    };
    const used0 = used.find(x => (via === 'wa') === /^\d+$/.test(x.to)); if (used0) f.to.placeholder = 'used before: ' + used0.to;
  }

  /** all sends – newest first */
  function sentLog() {
    const all = [...(Store.db.sendLog || [])].sort((a, b) => b.at - a.at);
    const row = (x) => `<tr><td class="nowrap">${esc(U.fmtDT(x.at))}</td><td class="nowrap">${esc(x.receiptNo)}</td><td>${esc(x.donor)}</td><td>${esc(x.via)}</td><td>${esc(x.to)}</td><td>${x.other ? 'Other' : 'Donor'}${x.toName ? ' (' + esc(x.toName) + ')' : ''}</td><td>${esc(x.how)}</td><td>${esc(x.byName || x.by)}</td></tr>`;
    const m = U.modal(`<div class="card-head"><h3>📤 Receipts sent – log</h3><div class="spacer"></div><button class="btn sm" id="sl-csv" style="margin-right:34px">Export CSV</button></div>
      <input id="sl-q" placeholder="Search receipt no. / donor / number / email" style="margin-bottom:8px">
      <p class="small muted">Recorded when the app opened WhatsApp / email (or the phone's share menu) for that number or email.</p>
      <div class="table-wrap" style="max-height:60vh"><table><thead><tr><th>Date &amp; time</th><th>Receipt</th><th>Donor</th><th>Via</th><th>To</th><th>Donor / other</th><th>How</th><th>Sent by</th></tr></thead><tbody id="sl-body"></tbody></table></div>`, { wide: true });
    const render = () => { const q = U.$('#sl-q').value.trim().toLowerCase(); const l = all.filter(x => !q || [x.receiptNo, x.donor, x.to, x.toName, x.byName].join(' ').toLowerCase().includes(q)); U.$('#sl-body').innerHTML = l.map(row).join('') || '<tr><td colspan="8" class="muted">Nothing sent yet.</td></tr>'; };
    U.$('#sl-q').oninput = render; render();
    U.$('#sl-csv').onclick = () => U.download(`receipts_sent_${new Date().toISOString().slice(0, 10)}.csv`, U.toCSV([['Date & time', 'Receipt No', 'Donor', 'Via', 'To', 'Donor / other', 'Name / relation', 'How', 'Sent by (user)'],
      ...all.map(x => [U.fmtDT(x.at), x.receiptNo, x.donor, x.via, x.to, x.other ? 'Other' : 'Donor', x.toName, x.how, x.byName || x.by])]));
    return m;
  }

  const whatsapp = (d) => send(d, 'wa');
  const email = (d) => send(d, 'mail');
  async function saveImage(d) { try { download(await image(d)); } catch (e) { U.toast(e.message, 'bad'); } }

  return { watermark, html, charges, print, whatsapp, email, shareText, tax, onAccount, image, saveImage, pick, sentHTML, sentLog, waTarget, notOnWhatsApp };
})();
