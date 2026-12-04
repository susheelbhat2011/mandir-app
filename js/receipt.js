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
      <div class="line">on account of <span class="fill-in">${esc(d.purpose || 'Donation')}${d.remarks ? ' – ' + esc(d.remarks) : ''}</span></div>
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
    return `🙏 ${s.trustName}\nReceipt No: ${d.receiptNo}\nDate: ${fmtDate(d.date)}\nReceived with thanks from ${d.name} the sum of ${inr(d.amount)} (${d.amountWords}) by ${d.mode}${d.chequeNo ? ' No. ' + d.chequeNo : ''} on account of ${d.purpose}.\n${tax(d).g80 ? tax(d).g80 + '\n' : ''}${/cheque|draft/i.test(d.mode) ? s.note2 + '\n' : ''}Thank you for your generous support.`;
  }
  function whatsapp(d) { if (!d.mobile) return U.toast('No mobile number on this receipt.', 'bad'); window.open('https://wa.me/91' + d.mobile + '?text=' + encodeURIComponent(shareText(d)), '_blank', 'noopener'); }
  function email(d) { if (!d.email) return U.toast('No email on this receipt.', 'bad'); location.href = 'mailto:' + encodeURIComponent(d.email) + '?subject=' + encodeURIComponent('Donation Receipt ' + d.receiptNo + ' – ' + Store.db.settings.trustName) + '&body=' + encodeURIComponent(shareText(d)); }

  return { html, print, whatsapp, email, shareText, tax };
})();
