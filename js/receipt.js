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

  function html(d, { duplicate = false } = {}) {
    const tx = tax(d);
    const s = Store.db.settings;
    const logo = s.logo || 'assets/logo.png', qrPay = s.qrPay || 'assets/qr-payment.png', qrVisit = s.qrVisit || 'assets/qr-visit.png';
    const isCheque = /cheque|draft/i.test(d.mode);
    const instr = isCheque ? `${esc(d.mode)} No. ${esc(d.chequeNo || '')}`
      : (d.upiRef ? `${esc(d.mode)} (Ref: ${esc(d.upiRef)})` : esc(d.mode));
    const stamp = d.status === 'void' ? `<div class="stamp void">CANCELLED</div>`
      : d.chequeStatus === 'bounced' ? `<div class="stamp void">DISHONOURED</div>`
      : duplicate ? `<div class="stamp dup">DUPLICATE</div>` : '';
    return `<div class="receipt">
      ${stamp}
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
      <div class="line">Received with thanks from Mr./Ms. <span class="fill-in">${esc(d.name)}</span></div>
      <div class="line">Address <span class="fill-in">${esc(d.address || '')}</span> Mob.: <span class="fill-in" style="flex:0 0 38mm">${esc(d.mobile || '')}</span></div>
      <div class="line">the sum of Rupees (in words) <span class="fill-in">${esc(d.amountWords || amountInWords(d.amount))}</span></div>
      <div class="line">by Cash/UPI/Cheque No. <span class="fill-in">${instr}</span>
        dated <span class="fill-in" style="flex:0 0 26mm">${isCheque ? esc(fmtDate(d.chequeDate)) : ''}</span>
        drawn on <span class="fill-in">${isCheque ? esc(d.bankDrawn || '') : ''}</span></div>
      <div class="line">on account of <span class="fill-in wrap">${esc(onAccount(d))}</span></div>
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
    return `🙏 ${s.trustName}\nReceipt No: ${d.receiptNo}\nDate: ${fmtDate(d.date)}\nReceived with thanks from ${d.name} the sum of ${inr(d.amount)} (${d.amountWords}) by ${d.mode}${d.chequeNo ? ' No. ' + d.chequeNo : ''} on account of ${onAccount(d)}.\n${tax(d).g80 ? tax(d).g80 + '\n' : ''}${/cheque|draft/i.test(d.mode) ? s.note2 + '\n' : ''}Thank you for your generous support.`;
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
    const key = JSON.stringify([d, s.panStatus, s.pan, s.g80Status, s.g80Urn, s.g80From, s.g80To, s.trustName, s.logo, s.qrPay, s.qrVisit, s.note1, s.note2]);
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
  const waLink = (d) => 'https://wa.me/91' + d.mobile + '?text=' + encodeURIComponent(shareText(d));
  // chat only, no typed message: a pre-filled message makes WhatsApp send just the text – the image is pasted instead
  const waChat = (d) => 'https://wa.me/91' + d.mobile;
  const mailLink = (d) => 'mailto:' + encodeURIComponent(d.email) + '?subject=' + encodeURIComponent('Donation Receipt ' + d.receiptNo + ' – ' + Store.db.settings.trustName) + '&body=' + encodeURIComponent(shareText(d) + '\n\nThe receipt is attached as an image.');

  /** phone: the share sheet sends the image itself (choose WhatsApp / Gmail, then the donor);
   *  computer: the image is copied + downloaded and the chat / email opens – paste (Ctrl+V) or attach it */
  async function send(d, via) {
    if (via === 'wa' && !d.mobile) return U.toast('No mobile number on this receipt.', 'bad');
    if (via === 'mail' && !d.email) return U.toast('No email on this receipt.', 'bad');
    U.toast('Preparing the receipt image…');
    let f;
    try { f = await image(d); }
    catch (e) { U.toast(e.message + ' Sending as text instead.', 'bad'); return via === 'wa' ? window.open(waLink(d), '_blank', 'noopener') : (location.href = mailLink(d)); }
    const text = shareText(d);
    const share = async () => {
      try { await navigator.share(via === 'wa' ? { files: [f] } : { files: [f], title: 'Receipt ' + d.receiptNo, text }); return true; }
      catch (e) { return e.name === 'AbortError' ? true : e.name === 'NotAllowedError' ? null : false; }
    };
    if (isPhone() && canShareFile(f)) {
      const r = await share();
      if (r) { U.toast(via === 'wa' ? 'Choose WhatsApp, then ' + (d.name || 'the donor') + ' (' + d.mobile + ')' : 'Choose your email app; the donor\'s email is ' + d.email, 'ok'); return; }
      if (r === null) return choose(d, via, f, share, true); // the phone wants a fresh tap
    }
    const copied = await copyImage(f); download(f);
    if (via === 'wa') window.open(waChat(d), '_blank', 'noopener'); else location.href = mailLink(d);
    choose(d, via, f, share, false, copied);
  }
  function choose(d, via, f, share, phoneTap, copied) {
    const url = URL.createObjectURL(f);
    const m = U.modal(`<h3>${via === 'wa' ? 'WhatsApp' : 'Email'} receipt ${esc(d.receiptNo)}</h3>
      <img src="${url}" alt="Receipt image" style="width:100%;border:1px solid #ddd;border-radius:6px;margin-bottom:10px">
      ${phoneTap ? `<p>Tap <b>Send receipt image</b> and choose <b>${via === 'wa' ? 'WhatsApp' : 'your email app'}</b>, then ${via === 'wa' ? `<b>${esc(d.name)}</b> (${esc(d.mobile)})` : `send it to <b>${esc(d.email)}</b>`}.</p>`
        : via === 'wa' ? `<p>The donor's WhatsApp chat (${esc(d.mobile)}) has opened. ${copied ? 'The receipt <b>image is copied</b>: click in the message box of the chat, press <b>Ctrl+V</b> (Mac: ⌘+V) – the receipt picture appears – then press <b>Send</b>.' : 'Click 📎 (or +) in the chat → <b>Photos &amp; videos</b> → choose the receipt image from <b>Downloads</b> → <b>Send</b>.'}</p>
          <p class="small muted">The image is also saved in your <b>Downloads</b> folder as <b>${esc(f.name)}</b> – you can attach it with the 📎 button. If the chat did not open, use the button below.</p>`
        : `<p>Your email app has opened with the receipt message to <b>${esc(d.email)}</b>. <b>Attach</b> the receipt image <b>${esc(f.name)}</b> from your <b>Downloads</b> folder${copied ? ' (in Gmail / Outlook on the web you can also paste it with <b>Ctrl+V</b>)' : ''}, then send.</p>`}
      <div class="row" style="justify-content:flex-end;flex-wrap:wrap">
        ${canShareFile(f) ? `<button class="btn ${phoneTap ? 'primary' : ''}" id="rs-share">${phoneTap ? 'Send receipt image' : 'Share… (other apps)'}</button>` : ''}
        ${phoneTap ? '' : `${via === 'wa' ? '<button class="btn" id="rs-copy">📋 Copy image again</button>' : ''}<button class="btn" id="rs-open">${via === 'wa' ? 'Open WhatsApp chat' : 'Open email again'}</button><button class="btn" id="rs-dl">Download image</button>`}
        <button class="btn primary" id="rs-done">Done</button></div>`, { onClose: () => URL.revokeObjectURL(url) });
    const b = (id) => U.$('#' + id);
    b('rs-share') && (b('rs-share').onclick = async () => { const r = await share(); if (r) m.close(); });
    b('rs-open') && (b('rs-open').onclick = async () => { if (via === 'wa') { await copyImage(f); window.open(waChat(d), '_blank', 'noopener'); } else location.href = mailLink(d); });
    b('rs-copy') && (b('rs-copy').onclick = async () => { U.toast(await copyImage(f) ? 'Receipt image copied – press Ctrl+V in the chat' : 'Copy not allowed here – attach the downloaded image', 'ok'); });
    b('rs-dl') && (b('rs-dl').onclick = () => download(f));
    b('rs-done').onclick = () => m.close();
  }
  const whatsapp = (d) => send(d, 'wa');
  const email = (d) => send(d, 'mail');
  async function saveImage(d) { try { download(await image(d)); } catch (e) { U.toast(e.message, 'bad'); } }

  return { html, print, whatsapp, email, shareText, tax, onAccount, image, saveImage };
})();
