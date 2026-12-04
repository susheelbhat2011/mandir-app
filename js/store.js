/*
 * Encrypted local database.
 *
 * All trust data lives in one JSON document encrypted with AES-256-GCM using a random
 * "data key". Each user's password (PBKDF2-SHA256, 310k iterations) unwraps their own
 * copy of the data key – so without a valid user ID + password the data cannot be read,
 * even from the browser's developer tools or a stolen backup file.
 */
'use strict';
const Store = (() => {
  const DB_NAME = 'sgsmt-app', KV = 'kv', ITER = 310000, LOCK_AFTER = 5, LOCK_MIN = 10;
  const enc = new TextEncoder(), dec = new TextDecoder();
  const b64 = (buf) => { const b = new Uint8Array(buf); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const rand = (n) => crypto.getRandomValues(new Uint8Array(n));

  let idb, dataKey = null, rawKey = null, auth = null, rev = 0;
  let session = null; // {userId, username, name, role}
  const state = { db: null };
  const chan = 'BroadcastChannel' in window ? new BroadcastChannel('sgsmt-sync') : null;

  // ---------- IndexedDB ----------
  function open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(KV);
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
  }
  const tx = (mode, fn) => new Promise((res, rej) => {
    const t = idb.transaction(KV, mode); const s = t.objectStore(KV); let out;
    Promise.resolve(fn(s, v => { out = v; })).catch(rej);
    t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('Transaction aborted'));
  });
  const get = (k) => tx('readonly', (s, set) => { const r = s.get(k); r.onsuccess = () => set(r.result); });
  const put = (k, v) => tx('readwrite', (s) => { s.put(v, k); });

  // ---------- crypto ----------
  async function kek(password, salt) {
    const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: ITER, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function wrapFor(password) {
    const salt = rand(16), iv = rand(12);
    const k = await kek(password, salt);
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, rawKey);
    return { salt: b64(salt), iv: b64(iv), ct: b64(ct), iter: ITER };
  }
  async function unwrap(w, password) {
    const k = await kek(password, unb64(w.salt));
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(w.iv) }, k, unb64(w.ct)));
  }
  async function setKey(raw) { rawKey = raw; dataKey = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']); }
  async function encryptData(obj, key = dataKey) {
    const iv = rand(12);
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(obj)));
    return { iv: b64(iv), ct: b64(ct) };
  }
  async function decryptData(rec) {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(rec.iv) }, dataKey, unb64(rec.ct));
    return JSON.parse(dec.decode(pt));
  }

  function checkPassword(pw) {
    if (!pw || pw.length < 8) return 'Password must be at least 8 characters.';
    if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Password must contain at least one letter and one number.';
    return null;
  }

  // ---------- default data ----------
  function freshDB() {
    const now = Date.now();
    return {
      schema: 1, createdAt: now,
      settings: {
        trustName: 'Shree Gauri Shankar Mandir Trust', regdSuffix: '(Regd.)', regdNo: '11131',
        address: 'T-Block, Phase-I, Sector-109, New Palam Vihar, Gurugram-122017 (Hr.)',
        contact: 'Ramesh Bhat: 9911156677; Satish Bhat: 9717125354',
        bankAc: '4099 0001 0016 5979', ifsc: 'PUNB0409900', bankName: 'SHRI GAURI SHANKAR MANDIR TRUST',
        bankBranch: 'Punjab National Bank, Sector-14, Gurugram (HR)',
        receiptPrefix: 'SGSMT', bookingPrefix: 'BK',
        note1: 'Please avoid making online donations via credit cards, as additional processing charges apply.',
        note2: 'This receipt is invalid in case of non-realization of Cheque/Money Instruments',
        pan: 'ABDTS6017P', exemption80G: '',
        logo: null, qrPay: null, qrVisit: null,
        sessionMinutes: 15, backdateDays: 7,
        openingCash: 0, openingBank: 0, openingDate: '',
        donationPurposes: ['Donation', 'General Donation', 'Construction Fund', 'Bhandara / Langar', 'Annadan', 'Gau Seva', 'Festival Seva', 'Puja / Venue Booking', 'Kriya / Venue Booking', 'Corpus Fund'],
        incomeCategories: ['Donation (Bulk/Offline)', 'Daan Patra (Donation Box)', 'Puja Booking', 'Venue Booking', 'Rent', 'Bank Interest', 'Prasad Sale', 'Paytm / UPI Donations', 'Donation – Bank Transfer', 'Donation – Cheque', 'Other Income'],
        expenseCategories: ['Pujari Dakshina / Salary', 'Staff Salary', 'Electricity', 'Water', 'Puja Samagri', 'Flowers & Decoration', 'Prasad / Bhandara', 'Repairs & Maintenance', 'Construction', 'Festival Expenses', 'Printing & Stationery', 'Bank Charges', 'Audit & Legal', 'Security', 'Cleaning', 'Other Expense'],
        expenseBudgets: {},
        modes: ['Cash', 'UPI', 'Cheque', 'Bank Transfer (NEFT/RTGS/IMPS)', 'Demand Draft', 'Card'],
      },
      users: [],
      counters: {},
      devotees: [],
      donations: [],
      transactions: [],
      resources: officialResources(),
      bookings: [],
      blocks: [],
      statements: [],
      audit: [],
      lastBackupAt: null,
    };
  }

  // ---------- public API ----------
  async function init() {
    idb = await open();
    try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) { /* optional */ }
    auth = await get('auth');
    return auth && auth.users && auth.users.length ? 'login' : 'setup';
  }

  async function setup({ name, username, password }) {
    if (auth && auth.users && auth.users.length) throw new Error('Already set up on this device.');
    const err = checkPassword(password); if (err) throw new Error(err);
    username = username.toLowerCase();
    await setKey(rand(32));
    const db = freshDB(); migrate(db);
    const id = U.uid();
    db.users.push({ id, username, name, role: 'admin', active: true, createdAt: Date.now() });
    auth = { v: 1, users: [{ id, username, wrap: await wrapFor(password), failed: 0, lockedUntil: 0 }] };
    state.db = db; rev = 0;
    await put('auth', auth);
    session = { userId: id, username, name, role: 'admin' };
    await commit('SETUP', 'Administrator account created');
    return session;
  }

  async function login(username, password) {
    username = String(username || '').trim().toLowerCase();
    auth = await get('auth');
    const a = auth && auth.users.find(u => u.username === username);
    if (!a) { await new Promise(r => setTimeout(r, 600)); throw new Error('Invalid user ID or password.'); }
    if (a.lockedUntil && a.lockedUntil > Date.now()) {
      throw new Error(`Too many wrong attempts. Account locked until ${new Date(a.lockedUntil).toLocaleTimeString()}.`);
    }
    let raw;
    try { raw = await unwrap(a.wrap, password); }
    catch (e) {
      a.failed = (a.failed || 0) + 1;
      if (a.failed >= LOCK_AFTER) { a.lockedUntil = Date.now() + LOCK_MIN * 60000; a.failed = 0; }
      await put('auth', auth);
      throw new Error(a.lockedUntil > Date.now() ? `Account locked for ${LOCK_MIN} minutes after ${LOCK_AFTER} wrong attempts.` : `Invalid user ID or password. (${LOCK_AFTER - a.failed} attempts left)`);
    }
    await setKey(raw);
    const rec = await get('data');
    state.db = await decryptData(rec); rev = rec.rev || 0;
    migrate(state.db);
    const u = state.db.users.find(x => x.id === a.id);
    if (!u || !u.active) { logout(true); throw new Error('This user has been disabled. Contact the administrator.'); }
    a.failed = 0; a.lockedUntil = 0; await put('auth', auth);
    session = { userId: u.id, username: u.username, name: u.name, role: u.role, mustChange: !!u.mustChange };
    await commit('LOGIN', 'Signed in');
    return session;
  }

  /** Official rate list of the trust (RATE_LIST_GSMT): "minimum applicable charges for using Mandir premises". */
  function officialResources() {
    const SEV = { name: 'Sevadar', rate: 700, default: true };
    const yag = U.uid(), hall = U.uid(), kit = U.uid();
    const note = 'Booking is confirmed only after the payment is received.';
    return [
      { id: yag, kind: 'Venue', name: 'Yagya Shala', rate: 4000, advance: 4000, slots: ['Full Day'], slotRates: {}, color: '#257de0', active: true, addons: [SEV], uses: [], notes: 'Per day. Facilities: available utensils, chairs, flooring. ' + note },
      { id: hall, kind: 'Venue', name: 'Hall', rate: 6000, advance: 6000, slots: ['Full Day'], slotRates: {}, color: '#f47230', active: true, addons: [SEV], uses: [], notes: 'Per day. Facilities: chairs, flooring, serving table. ' + note },
      { id: kit, kind: 'Venue', name: 'Kitchen', rate: 4000, advance: 4000, slots: ['Full Day'], slotRates: {}, color: '#00b894', active: true, addons: [SEV], uses: [], notes: 'Per day. Facilities: available utensils. ' + note },
      { id: U.uid(), kind: 'Kriya', name: '10th Day Kriya', rate: 4000, advance: 4000, slots: ['Full Day'], slotRates: {}, color: '#6a4ce2', active: true, capacity: 1, uses: [],
        addons: [SEV, { name: 'Acharya', rate: 300, default: false }, { name: 'Barber (on call – pay directly)', rate: 0, default: false }], notes: 'Includes Ganga Ghat, utensils, asans, chairs. ' + note },
      { id: U.uid(), kind: 'Kriya', name: '11th Day Kriya', rate: 6000, advance: 6000, slots: ['Full Day'], slotRates: {}, color: '#008a17', active: true, uses: [yag, kit], addons: [SEV], notes: 'Includes Yagya Shala, kitchen, utensils, chairs (books the Yagya Shala and Kitchen for the day). ' + note },
      { id: U.uid(), kind: 'Kriya', name: '12th Day Kriya', rate: 6000, advance: 6000, slots: ['Full Day'], slotRates: {}, color: '#f2a600', active: true, uses: [yag, kit], addons: [SEV], notes: 'Includes Yagya Shala, kitchen, utensils, chairs (books the Yagya Shala and Kitchen for the day). ' + note },
    ];
  }

  function migrate(db) {
    const f = freshDB();
    for (const k of Object.keys(f)) if (db[k] === undefined) db[k] = f[k];
    for (const k of Object.keys(f.settings)) if (db.settings[k] === undefined) db.settings[k] = f.settings[k];
    const s = db.settings;
    for (const c of ['Paytm / UPI Donations', 'Donation – Bank Transfer', 'Donation – Cheque']) if (!s.incomeCategories.includes(c)) s.incomeCategories.push(c);
    if (!s.donationPurposes.includes('Kriya / Venue Booking')) s.donationPurposes.push('Kriya / Venue Booking');
    if (!s.pan) s.pan = 'ABDTS6017P';
    // PAN / 80G are under process with the department: nothing is printed until marked allotted / approved
    if (!s.panStatus) s.panStatus = 'pending';
    if (!s.g80Status) { if (s.exemption80G) { s.g80Status = 'approved'; s.g80Urn = s.exemption80G; } else s.g80Status = 'applied'; }
    if (!s.audited) s.audited = {};
    if (!s.payeeNotes) s.payeeNotes = {};
    // one-time: statement entries posted earlier under a fallback category go to the review queue
    if (!s.reviewQueueInit) {
      s.reviewQueueInit = true;
      for (const t of db.transactions) if (t.source === 'statement' && t.status !== 'void' && ['Other Expense', 'Other Income', 'Donation – Bank Transfer'].includes(t.category)) t.review = true;
    }
    for (const c of ['Accounting Charges', 'Audit Fee', 'Bhandara']) if (!s.expenseCategories.includes(c)) s.expenseCategories.push(c);
    if (!s.payeeRules) s.payeeRules = {};
    // known regular payees (bank narration name → category); a rule changed by the user is never overwritten
    const KNOWN = { 'SANTOSH POKHREL': ['expense:Pujari Dakshina / Salary', 'Pandit – salary'], 'SANTOSH CAR': ['expense:Pujari Dakshina / Salary', 'Pandit (Santosh Pokhrel) – salary'], 'GAUTAMBARM': ['expense:Staff Salary', 'Gardener – salary'] };
    for (const [payee, [rule]] of Object.entries(KNOWN)) if (!s.payeeRules['expense|' + payee] || s.payeeRules['expense|' + payee] === 'expense:Other Expense') s.payeeRules['expense|' + payee] = rule;
    // re-categorise entries already posted from statements under the default "Other Expense"
    const np = (x) => String(x || '').toUpperCase().replace(/[^A-Z0-9@.]+/g, ' ').trim();
    for (const t of db.transactions) {
      if (t.source !== 'statement' || t.type !== 'expense' || t.category !== 'Other Expense' || t.status === 'void') continue;
      const r = s.payeeRules['expense|' + np(t.party)]; if (!r || !r.startsWith('expense:')) continue;
      t.category = r.slice(8); const k = KNOWN[np(t.party)]; if (k && !t.notes) t.notes = k[1];
    }
    // replace the untouched sample venues with the trust's official rate list
    if (db.resources.length && db.resources.every(r => /^Sample/.test(r.notes || '')) && !db.bookings.length) db.resources = officialResources();
  }

  function logout(silent) {
    if (session && !silent && state.db) { try { commit('LOGOUT', 'Signed out'); } catch (e) { /* ignore */ } }
    session = null; dataKey = null; rawKey = null; state.db = null;
    sessionStorage.removeItem('sgsmt-active');
  }

  let saving = Promise.resolve();
  /** Persist the in-memory DB (encrypted). Records an audit entry. */
  function commit(action, details) {
    if (!state.db || !dataKey) return Promise.reject(new Error('Not signed in'));
    if (action) state.db.audit.push({ ts: Date.now(), user: session ? session.username : '-', action, details: String(details || '').slice(0, 500) });
    if (state.db.audit.length > 20000) state.db.audit.splice(0, state.db.audit.length - 20000);
    const snapshot = JSON.parse(JSON.stringify(state.db)), key = dataKey;
    saving = saving.then(async () => {
      const cur = await get('data');
      if (cur && (cur.rev || 0) > rev) {
        throw new Error('Data was changed in another browser tab. Please reload this page (your last change was NOT saved).');
      }
      const recd = await encryptData(snapshot, key); recd.rev = ++rev; recd.savedAt = Date.now();
      await put('data', recd);
      chan && chan.postMessage({ rev });
    });
    return saving.catch(e => { U.toast(e.message, 'bad'); saving = Promise.resolve(); throw e; });
  }
  chan && (chan.onmessage = (e) => { if (session && e.data && e.data.rev > rev) { U.toast('Data was updated in another tab – reloading…'); setTimeout(() => location.reload(), 1200); } });

  // ---------- users ----------
  async function addUser({ name, username, role, password }) {
    username = username.trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,30}$/.test(username)) throw new Error('User ID: 3-30 letters, digits, dot, dash or underscore.');
    if (state.db.users.some(u => u.username === username)) throw new Error('That user ID already exists.');
    const err = checkPassword(password); if (err) throw new Error(err);
    const id = U.uid();
    state.db.users.push({ id, username, name, role, active: true, mustChange: true, createdAt: Date.now() });
    auth.users.push({ id, username, wrap: await wrapFor(password), failed: 0, lockedUntil: 0 });
    await put('auth', auth);
    await commit('USER_ADD', `${username} (${role})`);
  }
  async function resetPassword(id, password) {
    const err = checkPassword(password); if (err) throw new Error(err);
    const a = auth.users.find(u => u.id === id); const u = state.db.users.find(x => x.id === id);
    a.wrap = await wrapFor(password); a.failed = 0; a.lockedUntil = 0;
    if (id !== session.userId) u.mustChange = true;
    await put('auth', auth);
    await commit('USER_RESET_PW', u.username);
  }
  async function changeOwnPassword(oldPw, newPw) {
    const a = auth.users.find(u => u.id === session.userId);
    try { await unwrap(a.wrap, oldPw); } catch (e) { throw new Error('Current password is wrong.'); }
    if (oldPw === newPw) throw new Error('New password must be different.');
    const err = checkPassword(newPw); if (err) throw new Error(err);
    a.wrap = await wrapFor(newPw); await put('auth', auth);
    const u = state.db.users.find(x => x.id === session.userId); u.mustChange = false; session.mustChange = false;
    await commit('PASSWORD_CHANGE', u.username);
  }
  async function setUserActive(id, active) {
    const u = state.db.users.find(x => x.id === id);
    if (u.role === 'admin' && !active && state.db.users.filter(x => x.role === 'admin' && x.active).length <= 1) throw new Error('Cannot disable the last active administrator.');
    u.active = active; await commit(active ? 'USER_ENABLE' : 'USER_DISABLE', u.username);
  }
  async function setUserRole(id, role) {
    const u = state.db.users.find(x => x.id === id);
    if (u.role === 'admin' && role !== 'admin' && state.db.users.filter(x => x.role === 'admin' && x.active).length <= 1) throw new Error('At least one administrator is required.');
    u.role = role; await commit('USER_ROLE', `${u.username} → ${role}`);
  }

  // ---------- numbering ----------
  function nextNo(kind, dateISO) {
    const s = state.db.settings; const f = U.fy(dateISO);
    const key = kind + ':' + f; state.db.counters[key] = (state.db.counters[key] || 0) + 1;
    const prefix = kind === 'R' ? s.receiptPrefix : s.bookingPrefix;
    return `${prefix}/${f}/${String(state.db.counters[key]).padStart(kind === 'R' ? 5 : 4, '0')}`;
  }

  // ---------- backup ----------
  async function backupBlob() {
    const recd = await get('data'); const a = await get('auth');
    state.db.lastBackupAt = Date.now();
    await commit('BACKUP', 'Encrypted backup downloaded');
    return new Blob([JSON.stringify({ app: 'sgsmt-mandir', format: 1, exportedAt: new Date().toISOString(), auth: a, data: recd })], { type: 'application/json' });
  }
  async function restoreBackup(text) {
    let b; try { b = JSON.parse(text); } catch (e) { throw new Error('This is not a valid backup file.'); }
    if (b.app !== 'sgsmt-mandir' || !b.auth || !b.data || !b.data.ct) throw new Error('This is not a Mandir Trust backup file.');
    const cur = await get('data');
    if (cur) await put('data-before-restore', cur);
    const curA = await get('auth'); if (curA) await put('auth-before-restore', curA);
    b.data.rev = Math.max((cur && cur.rev) || 0, b.data.rev || 0) + 1;
    await put('auth', b.auth); await put('data', b.data);
    chan && chan.postMessage({ rev: b.data.rev });
    return b.exportedAt;
  }

  return {
    init, setup, login, logout, commit, addUser, resetPassword, changeOwnPassword, setUserActive, setUserRole,
    nextNo, backupBlob, restoreBackup, checkPassword, officialResources,
    get db() { return state.db; }, get session() { return session; },
  };
})();
