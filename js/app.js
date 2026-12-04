/* App controller: authentication, permissions, routing, inactivity sign-out. */
'use strict';
const App = (() => {
  const { $, $$, toast } = U;
  const PERMS = {
    admin: ['*'],
    accountant: ['donate', 'void', 'backdate', 'accounts', 'import', 'devotees', 'book', 'block', 'audit'],
    cashier: ['donate', 'devotees', 'book'],
    viewer: [],
  };
  function can(p) { const s = Store.session; if (!s) return false; const list = PERMS[s.role] || []; return list.includes('*') || list.includes(p); }

  const ROUTES = {
    dashboard: V.dashboard, donate: V.donate, receipts: V.receipts, devotees: V.devotees, calendar: Bookings.calendar, bookings: Bookings.list, mis: MIS.donors, analysis: MIS.expenses, reconcile: Recon.view, audited: Audited.view, categorise: Categorise.view,
    accounts: V.accounts, import: V.importView, reports: V.reports, settings: V.settings, users: V.users, backup: V.backup, audit: V.audit,
  };

  function route() {
    if (!Store.session) return;
    const [path, qs] = (location.hash.replace(/^#\/?/, '') || 'dashboard').split('?');
    const name = ROUTES[path] ? path : 'dashboard';
    const params = Object.fromEntries(new URLSearchParams(qs || ''));
    $$('#sidebar a').forEach(a => a.classList.toggle('active', a.dataset.route === name));
    $('#sidebar').classList.remove('open');
    U.closeModal();
    const el = $('#view');
    try { ROUTES[name](el, params); }
    catch (e) { console.error(e); el.innerHTML = `<div class="card"><h3>Something went wrong</h3><p class="error">${U.esc(e.message)}</p></div>`; }
    if (name === 'donate' && params.mobile) { const m = $('#f-mobile'); if (m) { m.value = params.mobile; m.dispatchEvent(new Event('input')); } }
    window.scrollTo(0, 0);
    navBadges();
  }
  /** count badges on menu items that need attention */
  function navBadges() {
    const a = $('#sidebar a[data-route="categorise"]'); if (!a || !Store.db) return;
    const n = Categorise.count(); let b = a.querySelector('.nbadge');
    if (!n) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('span'); b.className = 'nbadge'; a.appendChild(b); }
    b.textContent = n > 999 ? '999+' : n;
  }

  function brand() {
    const s = Store.db.settings;
    $('#brand-name').textContent = s.trustName; $('#brand-sub').textContent = 'Regd. No. ' + s.regdNo;
    $('#top-logo').src = s.logo || 'assets/logo.png';
    document.title = s.trustName + ' – Donations & Accounts';
  }

  function enterApp() {
    const s = Store.session;
    $('#auth-screen').classList.add('hidden'); $('#app').classList.remove('hidden');
    $('#user-chip').textContent = `${s.name} · ${s.role}`; $('#user-chip').title = 'Click to change your password'; $('#user-chip').style.cursor = 'pointer';
    $$('#sidebar a[data-perm]').forEach(a => a.classList.toggle('hidden', !can(a.dataset.perm)));
    try { const n = V.normalizeDevotees(); if (n) Store.commit('MIGRATE_DEVOTEES', n + ' records split into title / first / last name and address lines'); } catch (e) { console.error(e); }
    brand(); startIdleTimer(); route();
    if (s.mustChange) setTimeout(() => V.changePassword(true), 300);
  }

  function signOut(reason) {
    Store.logout(); stopIdleTimer();
    $('#app').classList.add('hidden'); $('#view').innerHTML = ''; U.closeModal();
    showAuth('login');
    if (reason) $('#login-error').textContent = reason;
    history.replaceState(null, '', location.pathname);
  }

  function showAuth(mode) {
    $('#auth-screen').classList.remove('hidden');
    $('#login-form').classList.toggle('hidden', mode !== 'login');
    $('#setup-form').classList.toggle('hidden', mode !== 'setup');
    $('#login-error').textContent = ''; $('#setup-error').textContent = '';
    const f = mode === 'login' ? $('#login-form') : $('#setup-form'); f.reset();
    setTimeout(() => f.querySelector('input').focus(), 50);
  }

  // ---- inactivity ----
  let idleTimer, lastAct = Date.now();
  const bump = () => { lastAct = Date.now(); };
  function startIdleTimer() {
    stopIdleTimer();
    ['mousemove', 'keydown', 'click', 'touchstart', 'scroll'].forEach(ev => document.addEventListener(ev, bump, { passive: true }));
    idleTimer = setInterval(() => {
      const mins = Number(Store.db && Store.db.settings.sessionMinutes) || 15;
      if (Date.now() - lastAct > mins * 60000) signOut(`Signed out after ${mins} minutes of inactivity.`);
    }, 20000);
  }
  function stopIdleTimer() { clearInterval(idleTimer); ['mousemove', 'keydown', 'click', 'touchstart', 'scroll'].forEach(ev => document.removeEventListener(ev, bump)); }

  async function boot() {
    if (!window.crypto || !crypto.subtle || !window.indexedDB) {
      document.body.innerHTML = '<div style="padding:30px;font-family:sans-serif"><h2>Unsupported browser</h2><p>Please open this app in an up-to-date Chrome, Edge, Firefox or Safari, over https.</p></div>'; return;
    }
    let mode;
    try { mode = await Store.init(); } catch (e) { document.body.innerHTML = '<p style="padding:30px">Could not open local storage (private/incognito window?). ' + U.esc(e.message) + '</p>'; return; }
    showAuth(mode);

    $('#login-form').onsubmit = async (e) => {
      e.preventDefault(); const btn = e.target.querySelector('button'); btn.disabled = true; btn.textContent = 'Signing in…';
      const x = U.formData(e.target);
      try { await Store.login(x.username, x.password); enterApp(); }
      catch (er) { $('#login-error').textContent = er.message; e.target.password.value = ''; }
      finally { btn.disabled = false; btn.textContent = 'Sign in'; }
    };
    $('#setup-form').onsubmit = async (e) => {
      e.preventDefault(); const x = U.formData(e.target);
      if (x.password !== x.password2) { $('#setup-error').textContent = 'Passwords do not match.'; return; }
      if (!/^[A-Za-z0-9._-]{3,30}$/.test(x.username)) { $('#setup-error').textContent = 'User ID: 3-30 letters/digits.'; return; }
      try { await Store.setup(x); enterApp(); toast('Welcome! Please review Settings and add your users.', 'ok'); }
      catch (er) { $('#setup-error').textContent = er.message; }
    };
    const pickRestore = (e) => { e.preventDefault(); $('#restore-file').click(); };
    $('#restore-link').onclick = pickRestore; $('#restore-link2').onclick = pickRestore;
    $('#restore-file').onchange = async (e) => {
      const file = e.target.files[0]; if (!file) return;
      const hasData = mode === 'login';
      if (hasData && !confirm('Restoring will REPLACE all data on this device with the backup. Continue?')) return;
      try { const at = await Store.restoreBackup(await U.readFileText(file)); alert('Backup from ' + new Date(at).toLocaleString() + ' restored. Sign in with a user ID/password from that backup.'); location.reload(); }
      catch (er) { alert(er.message); }
    };
    $('#logout-btn').onclick = () => signOut();
    $('#menu-toggle').onclick = () => $('#sidebar').classList.toggle('open');
    $('#user-chip').onclick = () => V.changePassword(false);
    window.addEventListener('hashchange', route);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#modal').classList.contains('hidden')) { const c = $('.modal-close'); c && c.click(); } });
  }

  document.addEventListener('DOMContentLoaded', boot);
  return { can, brand, signOut, route, navBadges };
})();
