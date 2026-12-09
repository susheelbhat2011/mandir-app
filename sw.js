/* Offline support: always tries the network first (so updates arrive), falls back to the cached copy when offline. */
const CACHE = 'sgsmt-v57';
const FILES = ['./', 'index.html', 'assets/temple.jpg', 'assets/temple-thumb.jpg', 'css/app.css', 'js/util.js', 'js/merge.js', 'js/ghvault.js', 'js/store.js', 'js/receipt.js', 'js/charts.js', 'js/views.js', 'js/bookings.js', 'js/app.js', 'js/mis.js', 'js/insights.js', 'js/recon.js', 'js/upireceipts.js', 'js/pdfstmt.js', 'js/audited.js', 'js/categorise.js', 'js/cloudview.js', 'js/approvals.js', 'js/finance.js', 'js/help.js', 'js/security.js', 'js/trustees.js', 'js/payqr.js', 'vendor/pdf.min.mjs', 'vendor/html2canvas.min.js', 'vendor/pdf.worker.min.mjs',
  'assets/logo.png', 'assets/qr-payment.png', 'assets/qr-visit.png', 'assets/icon-192.png', 'assets/icon-512.png', 'manifest.webmanifest'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(ca => ca.put(e.request, c)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});
