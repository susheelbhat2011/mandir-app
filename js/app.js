/* App controller: authentication, permissions, routing, inactivity sign-out. */
'use strict';
const App = (() => {
  const { $, $$, toast, esc } = U;
  const PERMS = {
    admin: ['*'],
    accountant: ['donate', 'expense', 'void', 'backdate', 'accounts', 'import', 'devotees', 'book', 'block', 'audit', 'social'],
    cashier: ['donate', 'expense', 'devotees', 'book'],
    viewer: [],
  };
  function can(p) { const s = Store.session; if (!s) return false; const list = PERMS[s.role] || []; return list.includes('*') || list.includes(p); }

  const ROUTES = {
    dashboard: V.dashboard, donate: V.donate, receipts: V.receipts, devotees: V.devotees, calendar: Bookings.calendar, bookings: Bookings.list, mis: MIS.donors, analysis: MIS.expenses, insights: Insights.view, reconcile: Recon.view, audited: Audited.view, categorise: Categorise.view, cloud: CloudView.view, approvals: Approvals.view, paytm: UpiReceipts.view, expenses: Finance.expenses, yearend: Finance.yearEnd, help: Help.view, flowcharts: Help.charts, security: Security.view, trustees: Trustees.view, heads: Finance.heads,
    accounts: V.accounts, import: V.importView, reports: V.reports, settings: V.settings, users: V.users, backup: V.backup, audit: V.audit,
  };

  let navIdx = -1, curHash = location.hash, leaveOkAt = 0;
  /** unsaved form on the screen (or in an open window)? ask before leaving */
  function leaveOk() {
    if (!Store.session || Date.now() - leaveOkAt < 1500) return true;
    const modalOpen = !$('#modal').classList.contains('hidden');
    const dirty = U.isDirty($('#view')) || (modalOpen && U.isDirty($('#modal-body')));
    if (!dirty) return true;
    if (!confirm('This form has changes that are not saved.\n\nLeave without saving?')) return false;
    leaveOkAt = Date.now(); return true; // don't ask again for the navigation that follows
  }
  function goBack() { if (!leaveOk()) return; if (navIdx > 0) history.back(); else location.hash = '#/dashboard'; }
  function route() {
    if (!Store.session) return;
    const [path, qs] = (location.hash.replace(/^#\/?/, '') || 'dashboard').split('?');
    const name = ROUTES[path] ? path : 'dashboard';
    const params = Object.fromEntries(new URLSearchParams(qs || ''));
    $$('#sidebar a').forEach(a => a.classList.toggle('active', a.dataset.route === name));
    $$('#bottom-bar a').forEach(a => a.classList.toggle('on', a.dataset.bb === name));
    navGroups();
    $('#sidebar').classList.remove('open');
    U.closeModal();
    // in-app history position, so "← Back" never leaves the app
    if (!history.state || history.state.idx === undefined) history.replaceState({ idx: navIdx + 1 }, '');
    navIdx = history.state.idx;
    $('#backbar').classList.toggle('hidden', name === 'dashboard' && !qs);
    const el = $('#view'); el.onclick = null; curHash = location.hash;
    try { if (['reports', 'mis', 'analysis', 'insights'].includes(name) && !(name === 'reports' ? V.reportKinds().some(([k]) => !['mis', 'analysis', 'insights'].includes(k) && V.canReport(k)) : V.canReport(name))) V.denied(el); else ROUTES[name](el, params); }
    catch (e) { console.error(e); el.innerHTML = `<div class="card"><h3>Something went wrong</h3><p class="error">${U.esc(e.message)}</p></div>`; }
    if (name === 'donate' && params.mobile) { const m = $('#f-mobile'); if (m) { m.value = params.mobile; m.dispatchEvent(new Event('input')); } }
    window.scrollTo(0, 0);
    U.markClean(el);
    navBadges();
  }
  /** count badges on menu items that need attention */
  function navBadges() {
    if (Store.db && Store.session) reportMenu();
    const ap = $('#sidebar a[data-route="approvals"]');
    if (ap && Store.db) { const n = Approvals.pendingCount(); let b = ap.querySelector('.nbadge'); if (!n) { if (b) b.remove(); } else { if (!b) { b = document.createElement('span'); b.className = 'nbadge'; ap.appendChild(b); } b.textContent = n; } }
    const ye = $('#sidebar a[data-route="yearend"]');
    if (ye && Store.db) { const n = Finance.count(); let b = ye.querySelector('.nbadge'); if (!n) { if (b) b.remove(); } else { if (!b) { b = document.createElement('span'); b.className = 'nbadge'; ye.appendChild(b); } b.textContent = n; } }
    const pt = $('#sidebar a[data-route="paytm"]');
    if (pt && Store.db) { const n = UpiReceipts.count(); let b = pt.querySelector('.nbadge'); if (!n) { if (b) b.remove(); } else { if (!b) { b = document.createElement('span'); b.className = 'nbadge'; pt.appendChild(b); } b.textContent = n; } }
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

  // ---- side menu sections: fold / unfold (remembered on this device); the section of the open screen stays open;
  //      a section is hidden when this user cannot open anything in it
  const NAV_KEY = 'sgsmt-nav-folded';
  const folded = () => { try { return JSON.parse(localStorage.getItem(NAV_KEY) || '[]'); } catch (e) { return []; } };
  function navGroups() {
    const f = folded();
    $$('#sidebar .nav-group').forEach(g => {
      const items = $$('a', g), visible = items.filter(a => !a.classList.contains('hidden'));
      g.classList.toggle('hidden', !visible.length);
      const hasActive = items.some(a => a.classList.contains('active'));
      const shut = f.includes(g.dataset.group) && !hasActive;
      g.classList.toggle('folded', shut); g.classList.toggle('current', hasActive);
      $('.nav-head', g).setAttribute('aria-expanded', String(!shut));
    });
  }
  function navSetup() {
    $$('#sidebar .nav-head').forEach(h => h.onclick = () => {
      const g = h.closest('.nav-group'), id = g.dataset.group, f = folded().filter(x => x !== id);
      if (!g.classList.contains('folded')) f.push(id);
      try { localStorage.setItem(NAV_KEY, JSON.stringify(f)); } catch (e) { /* private mode */ }
      g.classList.toggle('folded'); h.setAttribute('aria-expanded', String(!g.classList.contains('folded')));
    });
    $('#nav-backdrop').onclick = () => $('#sidebar').classList.remove('open');
  }

  /** hide the report screens this user may not open */
  function reportMenu() {
    const r = $('#sidebar a[data-route="reports"]'), m = $('#sidebar a[data-route="mis"]'), x = $('#sidebar a[data-route="analysis"]'), ins = $('#sidebar a[data-route="insights"]');
    if (r) r.classList.toggle('hidden', !V.reportKinds().some(([k]) => !['mis', 'analysis', 'insights'].includes(k) && V.canReport(k)));
    if (m) m.classList.toggle('hidden', !V.canReport('mis')); if (x) x.classList.toggle('hidden', !V.canReport('analysis')); if (ins) ins.classList.toggle('hidden', !V.canReport('insights'));
  }
  function enterApp() {
    const s = Store.session;
    $('#auth-screen').classList.add('hidden'); $('#app').classList.remove('hidden');
    $('#user-chip').textContent = `${s.name} · ${s.role}`; $('#user-chip').title = 'My sign-in: passcode, remember user ID, password'; $('#user-chip').style.cursor = 'pointer';
    $$('#sidebar a[data-perm], #bottom-bar a[data-perm]').forEach(a => a.classList.toggle('hidden', !can(a.dataset.perm)));
    reportMenu(); navGroups();
    try { const n = V.normalizeDevotees(); if (n) Store.commit('MIGRATE_DEVOTEES', n + ' records split into title / first / last name and address lines'); } catch (e) { console.error(e); }
    brand(); startIdleTimer(); route(); cloudChip(); startPolling();
    if (s.mustChange) setTimeout(() => V.changePassword(true), 300);
    // year-end / compliance reminders once a day, after any sign-in questions are answered
    const remind = (n = 0) => { if (!Store.session) return; if (!$('#modal').classList.contains('hidden')) { if (n < 30) setTimeout(() => remind(n + 1), 2000); return; } try { Finance.loginPrompt(); } catch (e) { console.error(e); } };
    setTimeout(remind, 2500);
    Help.firstTip();
  }

  // ---- cloud sync ----
  let pollTimer = null, pendingRender = false;
  /** remote changes are applied only when the user is not in the middle of something */
  function canApplyRemote() {
    if (!$('#modal').classList.contains('hidden')) return false;
    return ![...document.querySelectorAll('#view form input, #view form textarea, #view form select')].some(i =>
      i.type === 'checkbox' || i.type === 'radio' ? i.checked !== i.defaultChecked : i.tagName === 'SELECT' ? [...i.options].some(o => o.selected !== o.defaultSelected) : i.type !== 'file' && i.value !== i.defaultValue);
  }
  function cloudChip(st) {
    const c = $('#cloud-chip'); if (!c) return; st = st || Store.cloud.status;
    const show = Store.cloud.enabled && !!Store.session;
    c.className = 'cloud-chip ' + (st.state || '') + (show ? '' : ' hidden');
    const pending = Store.cloud.status.pending;
    c.textContent = st.state === 'syncing' ? '⟳ Syncing' : st.state === 'ok' ? (pending ? '☁️ ' + pending + ' to upload' : '☁️ Synced') : '⚠ Offline';
    c.dataset.n = st.state === 'ok' && pending ? String(pending) : '';
    c.title = st.error || ('Last synced ' + (st.at ? new Date(st.at).toLocaleTimeString() : 'never'));
  }
  function afterSync(r) {
    if (!r) return;
    if (r.renumbered && r.renumbered.length) toast('Another device used the same number at the same moment – changed: ' + r.renumbered.map(x => x.from + ' → ' + x.to).join(', '), 'bad');
    if (r.applied) { if (canApplyRemote()) { const y = window.scrollY; route(); window.scrollTo(0, y); } else pendingRender = true; navBadges(); }
  }
  function startPolling() {
    stopPolling(); if (!Store.cloud.enabled) return;
    pollTimer = setInterval(syncTick, 20000);
  }
  function syncTick() { if (!Store.session || !Store.cloud.enabled || document.visibilityState !== 'visible') return; Store.cloud.sync({ canApply: canApplyRemote }).then(afterSync).catch(() => {}); }
  function stopPolling() { clearInterval(pollTimer); }

  async function signOut(reason) {
    if (Store.cloud.enabled && Store.session) { try { await Promise.race([Store.cloud.flush(), new Promise(r => setTimeout(r, 6000))]); } catch (e) { /* offline – uploads at next sign-in */ } }
    stopPolling();
    Store.logout(); stopIdleTimer();
    $('#app').classList.add('hidden'); $('#view').innerHTML = ''; U.closeModal();
    showAuth('login');
    if (reason) $('#login-error').textContent = reason;
    history.replaceState(null, '', location.pathname);
  }

  // ---- remembered user ID & passcode sign-in ----
  const REM = 'sgsmt-remember';
  const remembered = () => { try { return JSON.parse(localStorage.getItem(REM) || 'null'); } catch (e) { return null; } };
  const remember = (on) => { if (on && Store.session) localStorage.setItem(REM, JSON.stringify({ username: Store.session.username, name: Store.session.name })); else if (!on) localStorage.removeItem(REM); };
  /** what the device calls its biometric sign-in */
  const bioName = () => { const ua = navigator.userAgent; return /iPhone|iPad/.test(ua) ? 'Face ID / Touch ID' : /Macintosh/.test(ua) && !/Android/.test(ua) ? 'Touch ID' : /Android/.test(ua) ? 'fingerprint / face unlock' : /Windows/.test(ua) ? 'Windows Hello' : 'Face ID / fingerprint'; };
  let loginMode = 'pw';
  function setLoginMode(mode) {
    loginMode = mode; const f = $('#login-form');
    $('#lg-pwl').classList.toggle('hidden', mode !== 'pw'); $('#lg-pinl').classList.toggle('hidden', mode !== 'pin');
    f.password.required = mode === 'pw'; f.pin.required = mode === 'pin';
    $$('#lg-tabs button').forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
    setTimeout(() => { const i = mode === 'pin' ? f.pin : (f.username.value ? f.password : f.username); if (!$('#lg-userl').classList.contains('hidden') && !f.username.value) f.username.focus(); else i.focus(); }, 30);
  }
  async function refreshLoginOptions() {
    const f = $('#login-form'); const has = f.username.value && await Store.hasPin(f.username.value);
    const bio = !!f.username.value && await Store.hasBio(f.username.value);
    $('#lg-bio').classList.toggle('hidden', !bio); $('#lg-bio-t').textContent = 'Sign in with ' + bioName();
    $('#lg-tabs').classList.toggle('hidden', !has);
    if (!has && loginMode === 'pin') setLoginMode('pw');
    return has;
  }
  async function prepareLogin() {
    const f = $('#login-form'), r = remembered();
    $('#lg-known').classList.toggle('hidden', !r); $('#lg-userl').classList.toggle('hidden', !!r);
    if (r) { f.username.value = r.username; $('#lg-name').textContent = r.name || r.username; $('#lg-avatar').textContent = String(r.name || r.username).split(/\s+/).map(w => w[0] || '').join('').slice(0, 2).toUpperCase(); }
    f.remember.checked = !!r;
    const has = await refreshLoginOptions();
    setLoginMode(has ? 'pin' : 'pw');
  }

  function authHeader(mode) {
    const now = new Date(), hr = now.getHours();
    $('#auth-greet').textContent = 'Namaste · ' + (hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening');
    $('#auth-date').textContent = now.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    $('#auth-year').textContent = now.getFullYear();
    $('#auth-title').textContent = mode === 'setup' ? 'Set up this device' : 'Sign in';
    $('#auth-sub').textContent = mode === 'setup' ? 'Create the administrator account, or connect this device to the trust\'s cloud below.' : 'Use your own user ID – every receipt and entry is recorded in your name.';
  }
  function showAuth(mode) {
    authHeader(mode);
    $('#auth-screen').classList.remove('hidden');
    $('#login-form').classList.toggle('hidden', mode !== 'login');
    $('#setup-form').classList.toggle('hidden', mode !== 'setup');
    $('#login-error').textContent = ''; $('#setup-error').textContent = '';
    const f = mode === 'login' ? $('#login-form') : $('#setup-form'); f.reset();
    if (mode === 'login') prepareLogin(); else setTimeout(() => f.querySelector('input').focus(), 50);
    installUI();
  }

  // ---- "My sign-in" (passcode, remember ID, password) ----
  async function mySignIn() {
    const s = Store.session; const has = await Store.hasPin(s.username), rem = remembered();
    const bioOk = await Store.bioAvailable(), bioOn = await Store.hasBio(s.username), bn = bioName();
    const m = U.modal(`<h3>My sign-in on this device</h3>
      ${bioOk || bioOn ? `<div class="card" style="margin:0 0 12px"><h3>🙂 ${esc(bn)} ${bioOn ? '<span class="badge ok">On</span>' : '<span class="badge">Off</span>'}</h3>
        <p class="small">Sign in by looking at the ${/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? 'phone' : 'screen'} or touching the sensor – <b>only on this device</b>. The data key is locked with the device's own ${esc(bn)}, so nobody else can open it, and the face / fingerprint never leaves the device.</p>
        <form id="bio-form" autocomplete="off"><div class="grid g2"><label>Your password<input type="password" name="pw" required autocomplete="current-password"></label></div>
          <div class="row" style="justify-content:flex-end">${bioOn ? '<button type="button" class="btn danger" id="bio-off">Switch off</button>' : ''}<button class="btn primary">${bioOn ? 'Set up again' : 'Turn on ' + esc(bn)}</button></div></form></div>` : ''}
      <div class="card" style="margin:0 0 12px"><h3>🔢 6-digit passcode ${has ? '<span class="badge ok">On</span>' : '<span class="badge">Off</span>'}</h3>
        <p class="small">Sign in quickly with a 6-digit passcode instead of the full password – <b>only on this ${/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? 'phone' : 'computer'}</b>. After 5 wrong attempts the passcode is switched off and the password is needed. On other devices, set a separate passcode there.</p>
        <form id="pin-form" autocomplete="off"><div class="grid g3">
          <label>Your password<input type="password" name="pw" required autocomplete="current-password"></label>
          <label>New passcode<input name="pin" class="pin-input" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" required></label>
          <label>Repeat passcode<input name="pin2" class="pin-input" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" required></label></div>
          <div class="row" style="justify-content:flex-end">${has ? '<button type="button" class="btn danger" id="pin-off">Switch passcode off</button>' : ''}<button class="btn primary">${has ? 'Change passcode' : 'Set passcode'}</button></div></form></div>
      <div class="card" style="margin:0 0 12px"><label style="font-weight:400;display:flex;gap:8px;align-items:center"><input type="checkbox" id="rem-chk" style="width:auto;margin:0" ${rem && rem.username === s.username ? 'checked' : ''}> <span><b>Remember my user ID on this device</b><br><span class="small muted">Do not tick this on a shared or public computer.</span></span></label></div>
      <div class="row" style="justify-content:space-between;flex-wrap:wrap"><button class="btn" id="my-pw">🔑 Change my password</button><button class="btn install-btn" id="my-install">📲 Install app icon</button></div>`);
    $('#pin-form').onsubmit = async (e) => {
      e.preventDefault(); const x = U.formData(e.target);
      if (x.pin !== x.pin2) return toast('The two passcodes do not match.', 'bad');
      const err = Store.checkPin(x.pin); if (err) return toast(err, 'bad');
      try { await Store.setPin(x.pw, x.pin); toast('Passcode ' + (has ? 'changed' : 'set') + ' – use it next time you sign in on this device.', 'ok'); remember(true); m.close(); }
      catch (er) { toast(er.message, 'bad'); }
    };
    $('#bio-form') && ($('#bio-form').onsubmit = async (e) => {
      e.preventDefault(); const x = U.formData(e.target); const btn = e.target.querySelector('.btn.primary'); btn.disabled = true;
      try { await Store.setBio(x.pw); toast(bn + ' is on – use it next time you sign in on this device.', 'ok'); remember(true); m.close(); }
      catch (er) { toast(er.message, 'bad'); } finally { btn.disabled = false; }
    });
    $('#bio-off') && ($('#bio-off').onclick = async () => { await Store.removeBio(); toast(bn + ' switched off on this device', 'ok'); m.close(); });
    $('#pin-off') && ($('#pin-off').onclick = async () => { await Store.removePin(); toast('Passcode switched off on this device', 'ok'); m.close(); });
    $('#rem-chk').onchange = (e) => { remember(e.target.checked); toast(e.target.checked ? 'User ID will be remembered on this device' : 'User ID will not be remembered', 'ok'); };
    $('#my-pw').onclick = () => V.changePassword(false);
    $('#my-install').onclick = install;
  }
  async function offerPin() {
    const s = Store.session; if (!s || s.mustChange) return;
    const bioOk = await Store.bioAvailable();
    const k = 'sgsmt-pinoffer:' + s.username + (bioOk ? ':bio' : '');
    if (localStorage.getItem(k) || await Store.hasBio(s.username) || (!bioOk && await Store.hasPin(s.username))) return;
    localStorage.setItem(k, '1');
    const what = bioOk ? `<b>${U.esc(bioName())}</b> or a <b>6-digit passcode</b>` : 'a <b>6-digit passcode</b>';
    if (await U.ask('Quicker sign-in', `Would you like to sign in on this device with ${what} next time, instead of typing your full password? (You can change this any time under ☰ Menu → My sign-in.)`, { okText: 'Set it up' })) mySignIn();
  }

  // ---- 📱 payment QR: any element with data-payqr (top bar, menu, dashboard, New Donation) ----
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-payqr], a[href="#payqr"]'); if (!a || !Store.session) return;
    e.preventDefault(); $('#sidebar') && $('#sidebar').classList.remove('open');
    const from = a.dataset.amountFrom && document.querySelector(a.dataset.amountFrom);
    PayQR.show(from ? Number(from.value) || 0 : 0);
  });

  // ---- watermark on every printed report / statement page ----
  window.addEventListener('beforeprint', () => {
    const a = document.getElementById('print-area'); if (!a || !Store.session || !a.classList.contains('report') || a.querySelector('.wm-page')) return;
    a.insertAdjacentHTML('afterbegin', Receipt.watermark(`Printed ${U.fmtDate(U.today())} by ${Store.session.name || Store.session.username}`, { page: true }));
  });

  // ---- install as an app (icon on desktop / home screen) ----
  let deferredInstall = null;
  const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  function installUI() { $$('.install-btn').forEach(b => b.classList.toggle('hidden', standalone())); }
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstall = e; installUI(); });
  window.addEventListener('appinstalled', () => { deferredInstall = null; installUI(); toast('App installed – open it from the icon on your desktop / home screen.', 'ok'); });
  async function install() {
    if (standalone()) return toast('You are already using the installed app.', 'ok');
    if (deferredInstall) { deferredInstall.prompt(); const r = await deferredInstall.userChoice; if (r.outcome === 'accepted') deferredInstall = null; return; }
    const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), android = /Android/i.test(ua);
    const steps = ios ? ['Open this page in <b>Safari</b> (on iPhone/iPad only Safari can add apps).', 'Tap the <b>Share</b> button (square with an arrow ⬆️) at the bottom.', 'Scroll down and tap <b>Add to Home Screen</b>.', 'Tap <b>Add</b>. The “Mandir Trust” icon appears on your home screen.']
      : android ? ['Open this page in <b>Chrome</b>.', 'Tap the <b>⋮</b> menu (top right).', 'Tap <b>Install app</b> (or <b>Add to Home screen</b>) and then <b>Install</b>.', 'The “Mandir Trust” icon appears on your home screen and in the app drawer.']
      : /Firefox/i.test(ua) ? ['Firefox cannot install apps. Open this page in <b>Google Chrome</b> or <b>Microsoft Edge</b>, then click this button again.']
      : /Edg\//.test(ua) ? ['Click the <b>…</b> menu (top right of Edge).', 'Choose <b>Apps → Install this site as an app</b>.', 'Click <b>Install</b>. Tick “Create desktop shortcut” / “Pin to taskbar” if asked.']
      : ['Click the <b>install icon</b> (a monitor with a down-arrow) at the right end of the address bar, <b>or</b> the <b>⋮</b> menu → <b>Cast, save and share → Install page as app</b> (older Chrome: <b>Install Mandir Trust…</b>).', 'Click <b>Install</b>.', 'The app opens in its own window and gets an icon on the desktop / Start menu / Dock. Right-click the taskbar icon → <b>Pin</b> to keep it there.'];
    U.modal(`<h3>📲 Install the app icon</h3><ol class="steps">${steps.map(x => `<li>${x}</li>`).join('')}</ol>
      <p class="small muted">The installed app is the same as this website – same data on this device, updates arrive automatically. Each user signs in with their own user ID and password or passcode.</p>`);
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

    const lf = $('#login-form');
    lf.onsubmit = async (e) => {
      e.preventDefault(); const btn = e.target.querySelector('button[type=submit]'); if (btn.disabled) return; btn.disabled = true; btn.textContent = 'Signing in…';
      const x = U.formData(e.target); $('#login-error').textContent = '';
      try {
        if (loginMode === 'pin') await Store.loginPin(x.username, x.pin); else await Store.login(x.username, x.password);
        remember(lf.remember.checked); enterApp(); setTimeout(offerPin, 900);
      } catch (er) { $('#login-error').textContent = er.message; e.target.password.value = ''; e.target.pin.value = ''; await refreshLoginOptions(); (loginMode === 'pin' ? e.target.pin : e.target.password).focus(); }
      finally { btn.disabled = false; btn.textContent = 'Sign in →'; }
    };
    $('#lg-bio').onclick = async () => {
      const bb = $('#lg-bio'); if (bb.disabled) return; bb.disabled = true; $('#login-error').textContent = '';
      try { await Store.loginBio(lf.username.value); remember(lf.remember.checked); enterApp(); }
      catch (er) { $('#login-error').textContent = er.message; await refreshLoginOptions(); }
      finally { bb.disabled = false; }
    };
    lf.pin.oninput = () => { lf.pin.value = lf.pin.value.replace(/\D/g, '').slice(0, 6); if (lf.pin.value.length === 6) lf.requestSubmit(); };
    lf.username.addEventListener('change', refreshLoginOptions); lf.username.addEventListener('blur', refreshLoginOptions);
    $$('#lg-tabs button').forEach(b => b.onclick = () => setLoginMode(b.dataset.mode));
    $('#lg-switch').onclick = (e) => { e.preventDefault(); localStorage.removeItem(REM); lf.reset(); prepareLogin(); };
    $$('.install-btn').forEach(b => { if (b.tagName === 'BUTTON' && !b.id.startsWith('my-')) b.onclick = install; });
    $('#setup-form').onsubmit = async (e) => {
      e.preventDefault(); const x = U.formData(e.target);
      if (x.password !== x.password2) { $('#setup-error').textContent = 'Passwords do not match.'; return; }
      if (!/^[A-Za-z0-9._-]{3,30}$/.test(x.username)) { $('#setup-error').textContent = 'User ID: 3-30 letters/digits.'; return; }
      try { await Store.setup(x); enterApp(); toast('Welcome! Please review Settings and add your users.', 'ok'); }
      catch (er) { $('#setup-error').textContent = er.message; }
    };
    const pickRestore = (e) => { e.preventDefault(); $('#restore-file').click(); };
    $$('[data-eye]').forEach(b => b.onclick = () => { const i = b.previousElementSibling, show = i.type === 'password'; i.type = show ? 'text' : 'password'; b.textContent = show ? '🙈' : '👁'; b.setAttribute('aria-label', show ? 'Hide password' : 'Show password'); i.focus(); });
    $('#restore-link').onclick = pickRestore; $('#restore-link2').onclick = pickRestore;
    $('#restore-file').onchange = async (e) => {
      const file = e.target.files[0]; if (!file) return;
      const hasData = mode === 'login';
      if (hasData && !confirm('Restoring will REPLACE all data on this device with the backup. Continue?')) return;
      try {
        const text = await U.readFileText(file);
        if (Store.unsynced()) throw new Error(`This device has ${Store.unsynced()} change(s) that are not in the cloud yet. Sign in with the internet on so they upload first (the top bar shows “Synced”), then restore from 💾 Backup.`);
        let at;
        try { if (!Store.cloud.enabled) await Store.safetyDownload('before-restore'); at = await Store.restoreBackup(text); }
        catch (er) {
          if (er.code !== 'CLOUD_CONNECTED') throw er;
          if (!confirm('This device is connected to the trust’s cloud (Cloud Sync).\n\nTo keep everyone’s data safe, the backup will be restored on THIS device only and this device will be DISCONNECTED from the cloud. Other devices and the cloud copy are not changed. You can undo this later on 💾 Backup → Undo last restore.\n\nTo set up a new device, cancel and use “Connect this device” instead.\n\nRestore and disconnect?')) { e.target.value = ''; return; }
          if (Store.unsynced()) throw new Error(`This device has ${Store.unsynced()} change(s) that are not in the cloud yet. Sign in with the internet on so they upload first (the top bar shows “Synced”), then restore from 💾 Backup.`);
          await Store.safetyDownload('before-restore');
          at = await Store.restoreBackup(text, { disconnect: true });
        }
        alert('Backup from ' + new Date(at).toLocaleString() + ' restored on this device. Sign in with a user ID/password from that backup.' + (hasData ? '\n\nThe data that was on this device was first saved to your Downloads folder as an SGSMT-safety-…sgsmt file – keep it.' : '')); location.reload();
      }
      catch (er) { alert(er.message); }
    };
    $('#logout-btn').onclick = () => signOut();
    $$('.join-link').forEach(a => a.onclick = (e) => { e.preventDefault(); CloudView.joinDialog(); });
    Store.cloud.onChange(cloudChip);
    document.addEventListener('visibilitychange', syncTick); window.addEventListener('online', syncTick);
    // a modal closed / form submitted → apply waiting remote changes
    setInterval(() => { if (pendingRender && Store.session && canApplyRemote()) { pendingRender = false; const y = window.scrollY; route(); window.scrollTo(0, y); } }, 3000);
    $('#menu-toggle').onclick = () => $('#sidebar').classList.toggle('open');
    $('#bb-menu').onclick = () => $('#sidebar').classList.toggle('open');
    navSetup();
    $('#user-chip').onclick = mySignIn;
    $('#nav-mysignin').onclick = (e) => { e.preventDefault(); $('#sidebar').classList.remove('open'); mySignIn(); };
    $('#nav-install').onclick = (e) => { e.preventDefault(); $('#sidebar').classList.remove('open'); install(); };
    window.addEventListener('hashchange', () => {
      // phone / browser back button while a form is half filled: stay unless the user agrees to leave
      if (!leaveOk()) { history.replaceState({ idx: navIdx }, '', curHash || '#/dashboard'); return; }
      route();
    });
    document.addEventListener('click', (e) => {
      const a = e.target.closest && e.target.closest('a[href^="#/"]');
      if (a && !leaveOk()) { e.preventDefault(); e.stopPropagation(); }
    }, true);
    window.addEventListener('beforeunload', (e) => { if (Store.session && (U.isDirty($('#view')) || U.isDirty($('#modal-body')))) { e.preventDefault(); e.returnValue = ''; } });
    $('#bk-back').onclick = goBack;
    $('#bk-home').onclick = () => { if (leaveOk()) location.hash = '#/dashboard'; };
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#modal').classList.contains('hidden')) { const c = $('.modal-close'); c && c.click(); } });
  }

  document.addEventListener('DOMContentLoaded', boot);
  return { can, brand, signOut, route, navBadges, install, mySignIn, afterSync, canApplyRemote, startPolling };
})();
