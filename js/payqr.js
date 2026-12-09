/*
 * 📱 Payment QR – one tap from anywhere: shows the trust's payment QR large, to turn the screen to the devotee,
 * and lets the devotee have it (share on WhatsApp / download / print a small poster). Uses the QR set in
 * Settings → Trust details (Payment QR).
 */
'use strict';
const PayQR = (() => {
  const { esc, inr, toast } = U;
  const S = () => Store.db.settings;
  const src = () => S().qrPay || 'assets/qr-payment.png';
  let box = null, onKey = null;

  function close() {
    if (!box) return;
    box.remove(); box = null; document.removeEventListener('keydown', onKey);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }

  /** the QR as a shareable picture: trust name, QR, bank details */
  async function picture(amount) {
    const s = S(), W = 900, H = 1300, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    const load = (u) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Could not load the QR picture – check Settings → Payment QR.')); i.src = u; });
    const [qr, logo] = await Promise.all([load(src()), load(s.logo || 'assets/logo.png').catch(() => null)]);
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#c8102e'; g.fillRect(0, 0, W, 190);
    if (logo) { g.save(); g.beginPath(); g.arc(110, 95, 62, 0, 7); g.fillStyle = '#fff'; g.fill(); g.clip(); g.drawImage(logo, 54, 39, 112, 112); g.restore(); }
    g.fillStyle = '#fff'; g.textBaseline = 'middle';
    const fit = (t, x, y, max, size, weight = '700') => { let f = size; do { g.font = `${weight} ${f}px Calibri, "Segoe UI", Arial, sans-serif`; f -= 2; } while (g.measureText(t).width > max && f > 14); g.fillText(t, x, y); };
    fit(`${s.trustName || ''} ${s.regdSuffix || ''}`.trim(), 200, 80, W - 230, 44);
    fit('Scan to pay – any UPI app', 200, 135, W - 230, 30, '400');
    g.drawImage(qr, 150, 250, 600, 600);
    g.strokeStyle = '#eee'; g.lineWidth = 2; g.strokeRect(140, 240, 620, 620);
    g.fillStyle = '#222'; g.textAlign = 'center';
    let y = 910;
    if (amount) { fit(`Amount: ${inr(amount)}`, W / 2, y, W - 100, 46); y += 70; }
    g.fillStyle = '#555'; fit('Google Pay · PhonePe · Paytm · BHIM · any bank app', W / 2, y, W - 100, 28, '400'); y += 70;
    if (s.bankAc) {
      g.fillStyle = '#222'; fit('Bank transfer (NEFT / IMPS)', W / 2, y, W - 100, 30); y += 48;
      g.fillStyle = '#333';
      for (const t of [`A/c No.: ${s.bankAc}   IFSC: ${s.ifsc || ''}`, `Name: ${s.bankName || ''}`, `${s.bankBranch || ''}`].filter(x => x.trim())) { fit(t, W / 2, y, W - 100, 28, '400'); y += 42; }
    }
    g.fillStyle = '#c8102e'; fit('Please ask for a receipt after paying 🙏', W / 2, H - 50, W - 100, 28, '700');
    const blob = await new Promise((r, j) => c.toBlob(b => b ? r(b) : j(new Error('Could not make the picture')), 'image/png'));
    return new File([blob], 'Payment_QR_' + String(s.trustName || 'Trust').replace(/\W+/g, '_') + '.png', { type: 'image/png' });
  }
  const save = (f) => { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };

  function show(amount = 0) {
    close();
    const s = S();
    box = document.createElement('div'); box.className = 'pq'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Payment QR code');
    box.innerHTML = `<div class="pq-card">
        <button class="pq-x" data-a="close" aria-label="Close" title="Close (Esc)">✕</button>
        <div class="pq-head"><img src="${esc(s.logo || 'assets/logo.png')}" alt=""><div><b>${esc(s.trustName)} ${esc(s.regdSuffix || '')}</b><span>Scan to pay with any UPI app</span></div></div>
        <img class="pq-qr" src="${esc(src())}" alt="Payment QR code">
        ${amount ? `<div class="pq-amt">Amount: <b>${inr(amount)}</b><small>enter this amount in the UPI app</small></div>` : ''}
        <div class="pq-apps">Google Pay · PhonePe · Paytm · BHIM · any bank app</div>
        ${s.bankAc ? `<details class="pq-bank"><summary>Bank transfer details (NEFT / IMPS)</summary><div>A/c No.: <b>${esc(s.bankAc)}</b> · IFSC: <b>${esc(s.ifsc || '')}</b><br>Name: <b>${esc(s.bankName || '')}</b><br>${esc(s.bankBranch || '')}</div></details>` : ''}
        <div class="pq-btns">
          <button class="btn" data-a="share">📤 Send to devotee</button>
          <button class="btn" data-a="save">⬇ Download</button>
          <button class="btn" data-a="print">🖨 Print</button>
          <button class="btn" data-a="full">⛶ Full screen</button>
        </div>
        <p class="pq-tip">Turn the screen towards the devotee. After the payment, issue the receipt with mode <b>UPI</b> and the UPI reference.</p>
      </div>`;
    document.body.appendChild(box);
    onKey = (e) => { if (e.key === 'Escape') close(); }; document.addEventListener('keydown', onKey);
    box.addEventListener('click', async (e) => {
      if (e.target === box) return close();
      const a = e.target.closest('[data-a]'); if (!a) return;
      const act = a.dataset.a;
      if (act === 'close') return close();
      if (act === 'full') { const el = box; return (document.fullscreenElement ? document.exitFullscreen() : el.requestFullscreen ? el.requestFullscreen() : Promise.reject()).catch(() => toast('Full screen is not available here – the QR is already large.', 'ok')); }
      if (act === 'print') { const p = U.$('#print-area'); p.className = 'pq-print'; p.innerHTML = box.querySelector('.pq-card').outerHTML; return window.print(); }
      try {
        a.disabled = true; const f = await picture(amount);
        if (act === 'save') { save(f); toast('Saved – ' + f.name, 'ok'); }
        else if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: s.trustName + ' – payment QR', text: `${s.trustName} – scan to pay with any UPI app.` }).catch(() => {}); }
        else { save(f); try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': f })]); toast('QR picture copied and downloaded – paste it (Ctrl+V) in the WhatsApp chat', 'ok'); } catch (er) { toast('QR picture downloaded – attach it in WhatsApp / email', 'ok'); } }
      } catch (er) { toast(er.message, 'bad'); } finally { a.disabled = false; }
    });
  }
  return { show, picture, close };
})();
