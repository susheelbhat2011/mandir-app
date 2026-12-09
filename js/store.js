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
  const del = (k) => tx('readwrite', (s) => { s.delete(k); });
  const keys = () => tx('readonly', (s, set) => { const r = s.getAllKeys(); r.onsuccess = () => set(r.result); });

  // ---------- crypto ----------
  async function kek(password, salt) {
    const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: ITER, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function wrapFor(password) {
    const salt = rand(16), iv = rand(12);
    const k = await kek(password, salt);
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, rawKey);
    return { salt: b64(salt), iv: b64(iv), ct: b64(ct), iter: ITER, at: Date.now() };
  }
  async function unwrap(w, password) {
    const k = await kek(password, unb64(w.salt));
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(w.iv) }, k, unb64(w.ct)));
  }
  async function setKey(raw) { rawKey = raw; dataKey = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']); }
  // gzip before encrypting (smaller backups and cloud uploads); older uncompressed records still open
  const canZip = typeof CompressionStream !== 'undefined';
  const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
  async function encryptData(obj, key = dataKey) {
    const iv = rand(12); let pt = enc.encode(JSON.stringify(obj)), z = 0;
    if (canZip) { pt = await pipe(pt, new CompressionStream('gzip')); z = 1; }
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, pt);
    return z ? { iv: b64(iv), ct: b64(ct), z } : { iv: b64(iv), ct: b64(ct) };
  }
  async function decryptData(rec) {
    let pt = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(rec.iv) }, dataKey, unb64(rec.ct)));
    if (rec.z) pt = await pipe(pt, new DecompressionStream('gzip'));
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
        receiptPrefix: 'SGSMT', bookingPrefix: 'BK', voucherPrefix: 'PV', yearEndCash: 5000, cashAlert: 50000, expenseApprovalLimit: 5000, reminders: [], receiptDigits: 5, bookingDigits: 4, numberStart: {}, approvalMode: 'all',
        note1: 'Please avoid making online donations via credit cards, as additional processing charges apply.',
        note2: 'This receipt is invalid in case of non-realization of Cheque/Money Instruments',
        bookingExtraNote: 'Any service or facility not listed above as included (e.g. Acharya, extra sevadar, catering, decoration, extra hours) is charged additionally and payable separately.',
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
      donations: [], sendLog: [], approvals: [], reminderDone: {}, trustees: [],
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
    cloud = (await get('cloud')) || null;
    if (cloud) { try { await cloudRefreshAuth(); } catch (e) { cloudStatus('offline', e.message); } }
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
    return finishLogin(a, raw, 'Signed in');
  }
  async function finishLogin(a, raw, how) {
    await setKey(raw);
    const rec = await get('data');
    try {
      if (rec && rec.gh) { // first sign-in after joining a GitHub store: open the downloaded files
        const cache = await get('gh-cache'); state.db = await GHVault.decode(cache, decryptData);
        await put('gh-cache', cache); await put('cloud-base', await encryptData(state.db));
      } else state.db = await decryptData(rec);
    } catch (e) { logout(true); throw new Error('Could not open the data with this sign-in. Please use your password.'); }
    rev = rec.rev || 0;
    migrate(state.db);
    if (cloud) { try { await cloudSync({ force: true, timeout: 12000 }); } catch (e) { cloudStatus('offline', e.message); } }
    const u = state.db.users.find(x => x.id === a.id);
    if (!u || !u.active) { logout(true); throw new Error('This user has been disabled. Contact the administrator.'); }
    a.failed = 0; a.lockedUntil = 0; await put('auth', auth);
    session = { userId: u.id, username: u.username, name: u.name, role: u.role, mustChange: !!u.mustChange };
    await commit('LOGIN', how);
    return session;
  }

  // ---------- 6-digit passcode (per device) ----------
  // The data key is encrypted with the passcode (PBKDF2, 310k iterations) and then again with a
  // non-extractable device key kept by the browser. The passcode works only on this device and is
  // switched off after 5 wrong attempts (the full password is then needed).
  const PIN_TRIES = 5;
  function checkPin(pin) {
    if (!/^\d{6}$/.test(pin)) return 'The passcode must be exactly 6 digits.';
    if (/^(\d)\1{5}$/.test(pin) || '0123456789012'.includes(pin) || '9876543210987'.includes(pin)) return 'Choose a less obvious passcode (not 111111, 123456 …).';
    return null;
  }
  async function deviceKey() {
    let k = await get('devkey');
    if (!k) { k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); await put('devkey', k); }
    return k;
  }
  const userByName = (username) => auth && auth.users.find(u => u.username === String(username || '').trim().toLowerCase());
  async function hasPin(username) { const a = userByName(username); return !!(a && await get('pin:' + a.id)); }
  async function setPin(password, pin) {
    const a = auth.users.find(u => u.id === session.userId);
    try { await unwrap(a.wrap, password); } catch (e) { throw new Error('Your password is wrong.'); }
    const err = checkPin(pin); if (err) throw new Error(err);
    const salt = rand(16), iv1 = rand(12), iv2 = rand(12);
    const inner = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv1 }, await kek(pin + ':' + a.id, salt), rawKey);
    const outer = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv2 }, await deviceKey(), inner);
    const had = !!(await get('pin:' + a.id));
    await put('pin:' + a.id, { salt: b64(salt), iv1: b64(iv1), iv2: b64(iv2), ct: b64(outer), failed: 0, setAt: Date.now() });
    await commit(had ? 'PASSCODE_CHANGE' : 'PASSCODE_SET', 'on this device');
  }
  async function removePin(silent) { if (!session) return; await del('pin:' + session.userId); if (!silent) await commit('PASSCODE_REMOVE', 'on this device'); }
  async function loginPin(username, pin) {
    auth = await get('auth');
    const a = userByName(username); const rec = a && await get('pin:' + a.id);
    if (!a || !rec) throw new Error('No passcode is set for this user on this device. Sign in with your password.');
    if (a.lockedUntil && a.lockedUntil > Date.now()) throw new Error(`Too many wrong attempts. Account locked until ${new Date(a.lockedUntil).toLocaleTimeString()}.`);
    let raw;
    try {
      const inner = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(rec.iv2) }, await deviceKey(), unb64(rec.ct));
      raw = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(rec.iv1) }, await kek(String(pin) + ':' + a.id, unb64(rec.salt)), inner));
    } catch (e) {
      rec.failed = (rec.failed || 0) + 1;
      if (rec.failed >= PIN_TRIES) { await del('pin:' + a.id); throw new Error(`Passcode switched off after ${PIN_TRIES} wrong attempts. Sign in with your password (you can set a new passcode afterwards).`); }
      await put('pin:' + a.id, rec);
      throw new Error(`Wrong passcode. ${PIN_TRIES - rec.failed} attempt(s) left before it is switched off.`);
    }
    try { return await finishLogin(a, raw, 'Signed in with passcode'); }
    catch (e) { await del('pin:' + a.id); throw e; }
  }

  // ---------- Face ID / fingerprint (per device) ----------
  // Uses the device's own screen lock (Face ID, Touch ID, fingerprint, Windows Hello) through a passkey.
  // The passkey's PRF secret – released only after the face / finger check – unlocks the data key, which is
  // also wrapped with the non-extractable device key. Devices whose browser cannot give that secret are not offered it.
  const BIO_INFO = new TextEncoder().encode('sgsmt-bio-v1');
  async function bioAvailable() {
    try { return !!(window.PublicKeyCredential && window.isSecureContext && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); }
    catch (e) { return false; }
  }
  async function bioKey(prf, salt) {
    const base = await crypto.subtle.importKey('raw', prf, 'HKDF', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: BIO_INFO }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  const bioErr = (e) => {
    if (e && e.name === 'NotAllowedError') return new Error('Face ID / fingerprint was cancelled or not recognised. Try again, or use your passcode or password.');
    if (e && e.name === 'InvalidStateError') return new Error('This device already has a sign-in for this user. Switch Face ID off and on again.');
    return e instanceof Error ? e : new Error(String(e));
  };
  async function bioAssert(credId, prfSalt) {
    const r = await navigator.credentials.get({ publicKey: { challenge: rand(32), rpId: location.hostname, allowCredentials: [{ type: 'public-key', id: credId }], userVerification: 'required', timeout: 60000,
      extensions: { prf: { eval: { first: prfSalt } } } } });
    const out = r && r.getClientExtensionResults && r.getClientExtensionResults().prf;
    if (!out || !out.results || !out.results.first) throw new Error('This browser did not give the Face ID / fingerprint secret. Use the passcode on this device instead.');
    return new Uint8Array(out.results.first);
  }
  async function hasBio(username) { const a = userByName(username); return !!(a && await get('bio:' + a.id)); }
  async function setBio(password) {
    const a = auth.users.find(u => u.id === session.userId);
    try { await unwrap(a.wrap, password); } catch (e) { throw new Error('Your password is wrong.'); }
    if (!(await bioAvailable())) throw new Error('This device has no Face ID / fingerprint sign-in that the browser can use.');
    const prfSalt = rand(32), hk = rand(16), iv1 = rand(12), iv2 = rand(12);
    let cred;
    try {
      cred = await navigator.credentials.create({ publicKey: {
        rp: { name: (state.db && state.db.settings.trustName) || 'Mandir app', id: location.hostname },
        user: { id: rand(16), name: a.username, displayName: (state.db.users.find(u => u.id === a.id) || {}).name || a.username },
        challenge: rand(32), pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
        timeout: 60000, attestation: 'none', extensions: { prf: { eval: { first: prfSalt } } } } });
    } catch (e) { throw bioErr(e); }
    const ext = cred.getClientExtensionResults ? cred.getClientExtensionResults().prf : null;
    if (!ext || ext.enabled === false) throw new Error('This phone or browser cannot use Face ID / fingerprint to protect the data yet (it needs iOS 18 / macOS 15 or a recent Chrome / Edge). Use the 6-digit passcode instead.');
    const credId = new Uint8Array(cred.rawId);
    let prf = ext.results && ext.results.first ? new Uint8Array(ext.results.first) : null;
    if (!prf) { try { prf = await bioAssert(credId, prfSalt); } catch (e) { throw bioErr(e); } } // some devices give the secret only on first use
    const inner = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv1 }, await bioKey(prf, hk), rawKey);
    const outer = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv2 }, await deviceKey(), inner);
    const had = !!(await get('bio:' + a.id));
    await put('bio:' + a.id, { cred: b64(credId), prfSalt: b64(prfSalt), hk: b64(hk), iv1: b64(iv1), iv2: b64(iv2), ct: b64(outer), setAt: Date.now() });
    await commit(had ? 'FACEID_CHANGE' : 'FACEID_SET', 'on this device');
  }
  async function removeBio(silent) { if (!session) return; await del('bio:' + session.userId); if (!silent) await commit('FACEID_REMOVE', 'on this device'); }
  async function loginBio(username) {
    auth = await get('auth');
    const a = userByName(username); const rec = a && await get('bio:' + a.id);
    if (!a || !rec) throw new Error('Face ID / fingerprint is not set up for this user on this device. Sign in with your password.');
    if (a.lockedUntil && a.lockedUntil > Date.now()) throw new Error(`Too many wrong attempts. Account locked until ${new Date(a.lockedUntil).toLocaleTimeString()}.`);
    let prf; try { prf = await bioAssert(unb64(rec.cred), unb64(rec.prfSalt)); } catch (e) { throw bioErr(e); }
    let raw;
    try {
      const inner = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(rec.iv2) }, await deviceKey(), unb64(rec.ct));
      raw = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(rec.iv1) }, await bioKey(prf, unb64(rec.hk)), inner));
    } catch (e) { await del('bio:' + a.id); throw new Error('Face ID / fingerprint could not open the data and has been switched off. Sign in with your password and set it up again.'); }
    try { return await finishLogin(a, raw, 'Signed in with Face ID / fingerprint'); }
    catch (e) { await del('bio:' + a.id); throw e; }
  }

  /** Official rate list of the trust (RATE_LIST_GSMT): "minimum applicable charges for using Mandir premises". */
  function officialResources() {
    const SEV = { name: 'Sevadar (Pay directly)', rate: 0, default: false };
    const yag = U.uid(), hall = U.uid(), kit = U.uid();
    const note = 'Booking is confirmed only after the payment is received.';
    return [
      { id: yag, kind: 'Venue', name: 'Yagya Shala', rate: 4000, advance: 4000, slots: ['Full Day'], slotRates: {}, color: '#257de0', active: true, addons: [SEV], uses: [], notes: 'Per day. Facilities: available utensils, chairs, flooring. ' + note },
      { id: hall, kind: 'Venue', name: 'Hall', rate: 6000, advance: 6000, slots: ['Full Day'], slotRates: {}, color: '#f47230', active: true, addons: [SEV], uses: [], notes: 'Per day. Facilities: chairs, flooring, serving table. ' + note },
      { id: kit, kind: 'Venue', name: 'Kitchen', rate: 4000, advance: 4000, slots: ['Full Day'], slotRates: {}, color: '#00b894', active: true, addons: [SEV], uses: [], notes: 'Per day. Facilities: available utensils. ' + note },
      { id: U.uid(), kind: 'Kriya', name: '10th Day Kriya', rate: 4000, advance: 4000, slots: ['Morning'], slotRates: {}, color: '#6a4ce2', active: true, capacity: 4, timed: true, duration: 4, uses: [],
        addons: [SEV, { name: 'Acharya', rate: 300, default: false }, { name: 'Barber (on call – pay directly)', rate: 0, default: false }], notes: 'Morning only, about 3–4 hours; more than one family can book the same morning. Includes Ganga Ghat, utensils, asans, chairs. ' + note },
      { id: U.uid(), kind: 'Kriya', name: '11th Day Kriya', rate: 6000, advance: 6000, slots: ['Full Day'], slotRates: {}, color: '#008a17', active: true, uses: [yag, kit], addons: [SEV], notes: 'Includes Yagya Shala, kitchen, utensils, chairs (books the Yagya Shala and Kitchen for the day). ' + note },
      { id: U.uid(), kind: 'Kriya', name: '12th Day Kriya', rate: 6000, advance: 6000, slots: ['Full Day'], slotRates: {}, color: '#f2a600', active: true, uses: [yag, kit], addons: [SEV], notes: 'Includes Yagya Shala, kitchen, utensils, chairs (books the Yagya Shala and Kitchen for the day). ' + note },
    ];
  }

  const DEFAULT_BANKS = ['State Bank of India', 'Punjab National Bank', 'HDFC Bank', 'ICICI Bank', 'Axis Bank', 'Kotak Mahindra Bank', 'Bank of Baroda', 'Canara Bank', 'Union Bank of India', 'Bank of India', 'Indian Bank', 'Central Bank of India',
    'Indian Overseas Bank', 'UCO Bank', 'Bank of Maharashtra', 'Punjab & Sind Bank', 'Jammu & Kashmir Bank', 'IDBI Bank', 'Yes Bank', 'IndusInd Bank', 'IDFC First Bank', 'Federal Bank', 'RBL Bank', 'South Indian Bank', 'Karur Vysya Bank', 'City Union Bank',
    'Bandhan Bank', 'AU Small Finance Bank', 'Standard Chartered Bank', 'HSBC', 'DBS Bank', 'Haryana State Co-operative Apex Bank', 'Sarva Haryana Gramin Bank', 'Delhi State Co-operative Bank', 'Post Office'];
  const defaultBanks = () => DEFAULT_BANKS.slice();
  function migrate(db) {
    const f = freshDB();
    for (const k of Object.keys(f)) if (db[k] === undefined) db[k] = f[k];
    for (const k of Object.keys(f.settings)) if (db.settings[k] === undefined) db.settings[k] = f.settings[k];
    const s = db.settings;
    // default heads are added once only – a head the trust removes stays removed
    if (!s.headsInit) { s.headsInit = true; for (const c of ['Paytm / UPI Donations', 'Donation – Bank Transfer', 'Donation – Cheque']) if (!s.incomeCategories.includes(c)) s.incomeCategories.push(c); for (const c of ['Accounting Charges', 'Audit Fee', 'Bhandara']) if (!s.expenseCategories.includes(c)) s.expenseCategories.push(c); }
    if (!s.retiredHeads) s.retiredHeads = { expense: [], income: [] };
    // 10th Day Kriya: a morning kriya of about 3-4 hours that several families can book on one date, each with an approximate arrival time
    if (!s.kriya10Morning) {
      s.kriya10Morning = true;
      for (const r of db.resources || []) {
        if (!/10th\s*day\s*kriya/i.test(r.name) || r.slots.length !== 1 || !/full/i.test(r.slots[0])) continue;
        const old = r.slots[0];
        r.slots = ['Morning']; if (r.slotRates && r.slotRates[old] != null) { r.slotRates = { Morning: r.slotRates[old] }; }
        r.capacity = Math.max(Number(r.capacity) || 1, 4); r.timed = true; r.duration = r.duration || 4;
        if (!/morning only/i.test(r.notes || '')) r.notes = 'Morning only, about 3–4 hours; more than one family can book the same morning. ' + (r.notes || '');
        for (const b of db.bookings || []) if (b.resourceId === r.id && b.slot === old) b.slot = 'Morning';
      }
    }
    // booking receipts list what the charge includes: taken once from the item's notes ("Includes …" / "Facilities: …"); editable in Bookings → Venues & pujas
    for (const r of db.resources || []) if (r.includes === undefined) { const m = String(r.notes || '').match(/(?:includes|facilities:)\s*([^.(]+)/i); r.includes = m ? m[1].trim().replace(/[,;]\s*$/, '') : ''; }
    // the Sevadar is paid by the family directly (like the barber): once, every venue / puja's Sevadar charge becomes "pay directly".
    // Bookings already made keep the amount they were given.
    if (!s.sevadarDirect) {
      s.sevadarDirect = true;
      for (const r of db.resources || []) for (const a of r.addons || []) if (/^\s*seva\s*dar/i.test(a.name) && !/pay directly|paid directly/i.test(a.name)) { a.name = 'Sevadar (Pay directly)'; a.rate = 0; }
    }
    // wording: "Sevadar (on call – pay directly)" is now "Sevadar (Pay directly)" – in the rate list and on bookings
    const sevOld = /^sevadar \(on call – pay directly\)$/i;
    for (const r of db.resources || []) for (const a of r.addons || []) if (sevOld.test(a.name)) a.name = 'Sevadar (Pay directly)';
    for (const b of db.bookings || []) for (const a of b.addons || []) if (sevOld.test(a.name)) a.name = 'Sevadar (Pay directly)';
    // once: the Sevadar box starts unticked on new bookings (the trust can tick it by default again in Settings → Venues & pujas)
    if (!s.sevadarUntick) { s.sevadarUntick = true; for (const r of db.resources || []) for (const a of r.addons || []) if (/^\s*seva\s*dar/i.test(a.name)) a.default = false; }
    // second pass: the 10th Day Kriya must never keep a "Full Day" slot (catches records the first pass skipped,
    // e.g. with more than one slot, or brought back by an older device through cloud sync)
    for (const r of db.resources || []) {
      if (!/(10th|tenth|10)\s*day\s*kriya|dashgatra/i.test(r.name || '') || !(r.slots || []).some(x => /full/i.test(x))) continue;
      const fulls = r.slots.filter(x => /full/i.test(x)), rate = r.slotRates && fulls.map(x => r.slotRates[x]).find(v => v != null);
      r.slots = ['Morning', ...r.slots.filter(x => !/full/i.test(x) && x !== 'Morning')];
      if (r.slotRates) { for (const x of fulls) delete r.slotRates[x]; if (rate != null && r.slotRates.Morning == null) r.slotRates.Morning = rate; }
      r.capacity = Math.max(Number(r.capacity) || 1, 4); r.timed = true; r.duration = r.duration || 4;
      if (!/morning only/i.test(r.notes || '')) r.notes = 'Morning only, about 3–4 hours; more than one family can book the same morning. ' + (r.notes || '');
      for (const b of db.bookings || []) if (b.resourceId === r.id && fulls.includes(b.slot)) b.slot = 'Morning';
    }
    // trustee designations: configurable list (Trustees → Designations); any designation already on a trustee is kept in the list
    if (!Array.isArray(s.trusteeDesignations) || !s.trusteeDesignations.length) s.trusteeDesignations = ['Chairman / President', 'Vice-President', 'Secretary', 'Joint Secretary', 'Treasurer', 'Managing Trustee', 'Founder Trustee', 'Trustee', 'Other'];
    if (!Array.isArray(s.retiredDesignations)) s.retiredDesignations = [];
    for (const t of db.trustees || []) if (t.designation && !s.trusteeDesignations.includes(t.designation)) s.trusteeDesignations.push(t.designation);
    if (!s.donationPurposes.includes('Kriya / Venue Booking')) s.donationPurposes.push('Kriya / Venue Booking');
    if (!s.pan) s.pan = 'ABDTS6017P';
    // PAN / 80G are under process with the department: nothing is printed until marked allotted / approved
    if (!s.panStatus) s.panStatus = 'pending';
    if (!s.g80Status) { if (s.exemption80G) { s.g80Status = 'approved'; s.g80Urn = s.exemption80G; } else s.g80Status = 'applied'; }
    if (!s.audited) s.audited = {};
    if (!s.payeeNotes) s.payeeNotes = {};
    if (!Array.isArray(s.banks) || !s.banks.length) s.banks = defaultBanks();
    if (!s.banksJK) { s.banksJK = true; if (!s.banks.some(b => /jammu/i.test(b))) s.banks.splice(Math.max(0, s.banks.indexOf('IDBI Bank')), 0, 'Jammu & Kashmir Bank'); }
    // one-time: statement entries posted earlier under a fallback category go to the review queue
    if (!s.reviewQueueInit) {
      s.reviewQueueInit = true;
      for (const t of db.transactions) if (t.source === 'statement' && t.status !== 'void' && ['Other Expense', 'Other Income', 'Donation – Bank Transfer'].includes(t.category)) t.review = true;
    }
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
      if (cloud) { cloud.seq = (cloud.seq || 0) + 1; await put('cloud', cloud); scheduleSync(); }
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
    if (id !== session.userId) { u.mustChange = true; await del('pin:' + id); await del('bio:' + id); } // a reset also switches off that user's passcode on this device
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
  /** highest number already used this financial year (cancelled receipts count – a number is never reused) */
  function maxUsed(kind, f, d = state.db) {
    const s = d.settings, prefix = kind === 'R' ? s.receiptPrefix : s.bookingPrefix;
    const pre = `${prefix}/${f}/`, field = kind === 'R' ? 'receiptNo' : 'bookingNo';
    let m = 0, last = '';
    for (const o of (kind === 'R' ? d.donations : d.bookings) || []) { const v = String(o[field] || ''); if (v.startsWith(pre)) { const n = parseInt(v.slice(pre.length), 10); if (n > m) { m = n; last = v; } } }
    return { n: m, last };
  }
  /** the number the next receipt / booking will get: after the highest one used, and not below the
   *  starting number set in Settings › Receipt numbering */
  function peekNo(kind, f, d = state.db) {
    const s = d.settings, key = kind + ':' + f;
    const n = Math.max(maxUsed(kind, f, d).n + 1, Number((s.numberStart || {})[key]) || 1);
    const prefix = kind === 'R' ? s.receiptPrefix : s.bookingPrefix, digits = Number(kind === 'R' ? s.receiptDigits : s.bookingDigits) || (kind === 'R' ? 5 : 4);
    return { n, no: `${prefix}/${f}/${String(n).padStart(digits, '0')}` };
  }
  function nextNo(kind, dateISO, d = state.db) {
    const f = U.fy(dateISO), p = peekNo(kind, f, d);
    d.counters[kind + ':' + f] = p.n; // kept for reference
    return p.no;
  }

  /** before going live: remove the records entered while testing (a backup is downloaded first) */
  async function clearTestData(what, startNo) {
    const db = state.db, n = {};
    const wipe = (k) => { n[k] = (db[k] || []).length; db[k] = []; };
    if (what.receipts) { wipe('donations'); wipe('sendLog'); }
    if (what.bookings) { wipe('bookings'); wipe('blocks'); }
    if (what.accounts) wipe('transactions');
    if (what.statements) wipe('statements');
    if (what.devotees) wipe('devotees');
    wipe('approvals');
    if (what.receipts || what.bookings) db.counters = {};
    const f = U.fy(U.today ? U.today() : new Date().toISOString().slice(0, 10));
    db.settings.numberStart = { ...(db.settings.numberStart || {}) };
    if (what.receipts) db.settings.numberStart['R:' + f] = Math.max(1, Number(startNo) || 1);
    if (what.bookings) db.settings.numberStart['B:' + f] = 1;
    if (what.audit) db.audit = [];
    db.settings.liveFrom = new Date().toISOString().slice(0, 10);
    await commit('GO_LIVE_CLEAR_TEST_DATA', 'Removed: ' + Object.entries(n).map(([k, v]) => `${k} ${v}`).join(', ') + (what.audit ? ' · audit log cleared' : '') + (what.receipts ? ` · receipts restart at ${db.settings.numberStart['R:' + f]}` : ''));
    return n;
  }

  // ======================= CLOUD SYNC =======================
  // One encrypted copy of the database lives in the trust's Supabase project. Each device keeps working
  // on its own copy and syncs: pull → three-way merge (by record id) → push with compare-and-swap.
  let cloud = null, cloudTimer = null, cloudBusy = null, prefetched = null;
  const cloudState = { state: 'off', at: 0, error: '', renumbered: [] };
  const listeners = new Set();
  function cloudStatus(st, err) { cloudState.state = st; if (err !== undefined) cloudState.error = err || ''; if (st === 'ok') cloudState.at = Date.now(); listeners.forEach(f => { try { f(cloudState); } catch (e) { /* ignore */ } }); }
  const b64u = (bytes) => b64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

  /** what kind of Supabase API key this is – the app must only ever hold the public (anon / publishable) key */
  function keyKind(k) {
    k = String(k || '');
    if (/^sb_secret_/i.test(k)) return { kind: 'secret', secret: true, label: 'secret key (sb_secret_…)' };
    if (/^sb_publishable_/i.test(k)) return { kind: 'publishable', label: 'publishable key (sb_publishable_…)' };
    if (/^eyJ/.test(k)) {
      try { const p = JSON.parse(atob(k.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); const role = p.role || '';
        return { kind: 'jwt', role, secret: role === 'service_role', label: `legacy JWT key, role “${role || 'unknown'}”`, exp: p.exp ? p.exp * 1000 : 0 }; }
      catch (e) { return { kind: 'jwt', label: 'legacy JWT key (unreadable)' }; }
    }
    return { kind: 'unknown', label: 'unrecognised key' };
  }
  async function rpc(fn, args, timeout = 20000, c = cloud) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout);
    const h = { 'Content-Type': 'application/json', apikey: c.k };
    if (/^eyJ/.test(c.k)) h.Authorization = 'Bearer ' + c.k; // legacy "anon" JWT key
    let res;
    try { res = await fetch(c.u.replace(/\/+$/, '') + '/rest/v1/rpc/' + fn, { method: 'POST', headers: h, body: JSON.stringify(args), signal: ctl.signal, cache: 'no-store' }); }
    catch (e) { throw new Error(e.name === 'AbortError' ? 'The cloud did not answer in time (slow or no internet).' : 'No internet connection to the cloud.'); }
    finally { clearTimeout(t); }
    const txt = await res.text(); let body = null; try { body = JSON.parse(txt); } catch (e) { /* not json */ }
    if (!res.ok) {
      const msg = (body && (body.message || body.hint)) || txt || res.statusText;
      if (/access denied/i.test(msg)) throw new Error('The cloud refused this device (wrong or old link code). Ask the administrator for the current link code.');
      if (/could not find the function.*sgsmt_vault_(check|versions?)\b|sgsmt_vault_(check|versions?)\b.*(not find|does not exist)/i.test(msg)) throw new Error('OLD_SCRIPT');
      if (/could not find the function|PGRST202/i.test(msg)) throw new Error('The cloud database is not set up yet – run supabase/setup.sql in the Supabase SQL editor.');
      if (res.status === 401 || /api key/i.test(msg)) throw new Error('The Supabase key is not accepted – copy the "anon" / "publishable" key again.');
      if (/vault limit reached/i.test(msg)) throw new Error('This Supabase project already holds the maximum of 3 trust data stores. Use the existing one (link code), or remove old ones in Supabase → Table Editor → sgsmt_vault.');
      if (/data too large/i.test(msg)) throw new Error('The data is larger than the cloud limit of 25 MB per save. Take a backup and ask for help before continuing.');
            throw new Error('Cloud error: ' + msg);
    }
    return body;
  }
  /** GitHub store: latest copy (only changed files are downloaded; kept encrypted in 'gh-cache') */
  async function ghGet(timeout = 20000) {
    const r = await GHVault.pull(cloud, await get('gh-cache'), { timeout });
    await put('gh-cache', r.cache); return r;
  }
  async function cloudRefreshAuth() {
    if (cloud.g) { const g = await ghGet(10000); if (g.rev !== cloud.rev && g.auth) { auth = Merge.mergeAuth(auth, g.auth); await put('auth', auth); } cloudStatus('ok'); return; }
    const r = await rpc('sgsmt_vault_get', { p_id: cloud.v, p_token: cloud.t, p_since: 0 }, 10000);
    prefetched = r;
    if (r.rev !== cloud.rev) { auth = Merge.mergeAuth(auth, r.auth); await put('auth', auth); }
    cloudStatus('ok');
  }
  function scheduleSync(ms = 1500) { if (cloud && cloud.g) ms = Math.max(ms, 8000); clearTimeout(cloudTimer); cloudTimer = setTimeout(() => { cloudSync({ background: true }).catch(e => cloudStatus('offline', e.message)); }, ms); }

  function saveLocal() { // queued behind normal saves so the two never overlap
    const snapshot = JSON.parse(JSON.stringify(state.db)), key = dataKey;
    saving = saving.then(async () => {
      const cur = await get('data');
      if (cur && (cur.rev || 0) > rev) throw new Error('Data was changed in another browser tab. Please reload this page.');
      const recd = await encryptData(snapshot, key); recd.rev = ++rev; recd.savedAt = Date.now();
      await put('data', recd); chan && chan.postMessage({ rev });
    });
    return saving;
  }
  /**
   * opts.force: apply remote changes even if the screen is busy (used before numbering a receipt)
   * opts.canApply(): false while the user is in the middle of a form → remote changes wait
   * returns { applied, pushed, renumbered, deferred }
   */
  function cloudSync(opts = {}) {
    if (!cloud || !state.db || !dataKey) return Promise.resolve({});
    const run = async () => {
      const out = { applied: false, pushed: false, renumbered: [] };
      cloudStatus('syncing');
      for (let attempt = 0; attempt < 4; attempt++) {
        let r;
        if (cloud.g) r = await ghGet(opts.timeout || 20000);
        else {
          r = prefetched && prefetched.rev !== undefined && prefetched.data ? prefetched : null; prefetched = null;
          const fresh = await rpc('sgsmt_vault_get', { p_id: cloud.v, p_token: cloud.t, p_since: r ? r.rev : cloud.rev }, opts.timeout || 20000);
          if (!r || fresh.rev !== r.rev) r = fresh;
        }
        if (r.rev !== cloud.rev) {
          if (!opts.force && opts.canApply && !opts.canApply()) { cloudStatus('ok'); return { ...out, deferred: true }; }
          let remoteDB;
          if (cloud.g) { remoteDB = await GHVault.decode(r.cache, decryptData); await put('gh-cache', r.cache); r.data = await encryptData(remoteDB); }
          else remoteDB = await decryptData(r.data);
          const baseRec = await get('cloud-base'); const base = baseRec ? await decryptData(baseRec) : null;
          const dirty = (cloud.seq || 0) > (cloud.pushed || 0);
          if (!dirty) state.db = remoteDB;
          else { const m = Merge.mergeDB(base, state.db, remoteDB, nextNo); state.db = m.db; out.renumbered.push(...m.renumbered); }
          migrate(state.db);
          auth = Merge.mergeAuth(auth, r.auth); await put('auth', auth);
          if (session) { const u = state.db.users.find(x => x.id === session.userId); if (u) { session.role = u.role; session.name = u.name; } }
          await saveLocal();
          cloud.rev = r.rev; await put('cloud-base', r.data); await put('cloud', cloud);
          out.applied = true;
        }
        if ((cloud.seq || 0) <= (cloud.pushed || 0)) break;
        const seqAt = cloud.seq;
        if (cloud.g) {
          const snap = JSON.parse(JSON.stringify(state.db)), last = snap.audit[snap.audit.length - 1];
          const res = await GHVault.push(cloud, r.cache, snap, auth, { by: session ? session.username : '', note: last ? last.action + (last.details ? ' – ' + String(last.details).slice(0, 80) : '') : '', encrypt: encryptData });
          if (res.conflict) continue;
          await put('gh-cache', res.cache); cloud.rev = res.rev; cloud.pushed = seqAt; await put('cloud-base', await encryptData(snap)); await put('cloud', cloud);
          out.pushed = true;
          if ((cloud.seq || 0) <= (cloud.pushed || 0)) break;
          continue;
        }
        const rec = await encryptData(state.db);
        const res = await rpc('sgsmt_vault_put', { p_id: cloud.v, p_token: cloud.t, p_expected: cloud.rev, p_auth: auth, p_data: rec, p_by: session ? session.username : '' }, 60000);
        if (res.conflict) continue; // someone else saved in between – pull, merge and try again
        cloud.rev = res.rev; cloud.pushed = seqAt; await put('cloud-base', rec); await put('cloud', cloud);
        out.pushed = true;
        if ((cloud.seq || 0) <= (cloud.pushed || 0)) break;
      }
      if (out.renumbered.length) {
        cloudState.renumbered.push(...out.renumbered);
        state.db.audit.push({ ts: Date.now(), user: session ? session.username : '-', action: 'CLOUD_RENUMBER', details: out.renumbered.map(x => `${x.from} → ${x.to}`).join(', ') });
        await saveLocal(); cloud.seq = (cloud.seq || 0) + 1; await put('cloud', cloud); scheduleSync(300);
      }
      cloudStatus('ok', '');
      return out;
    };
    cloudBusy = (cloudBusy || Promise.resolve()).catch(() => {}).then(run);
    return cloudBusy.catch(e => { cloudStatus('offline', e.message); throw e; });
  }

  const CODE = 'SGSMT1.';
  const cloudApi = {
    get enabled() { return !!cloud; },
    keyKind,
    get status() { return { ...cloudState, enabled: !!cloud, kind: cloud ? (cloud.g ? 'github' : 'supabase') : '', pending: cloud ? Math.max(0, (cloud.seq || 0) - (cloud.pushed || 0)) : 0, rev: cloud ? (cloud.g ? String(cloud.rev || '').slice(0, 7) : cloud.rev) : 0, url: cloud ? (cloud.g ? 'github.com/' + cloud.r : cloud.u) : '' }; },
    onChange(f) { listeners.add(f); return () => listeners.delete(f); },
    sync: cloudSync,
    /** before issuing a receipt / booking number: get the latest numbers from the cloud */
    async beforeNumber() {
      if (!cloud) return;
      try { await cloudSync({ force: true, timeout: 10000 }); }
      catch (e) {
        if (state.db.settings.cloudAllowOffline) return;
        throw new Error('Cannot reach the cloud (' + e.message + ') Receipt and booking numbers are shared by all devices, so they cannot be issued offline. Check the internet and try again, or use the manual receipt book and enter it later.');
      }
    },
    /** earlier versions kept by the cloud, newest first: [{ id, at, by, note }] (administrator) */
    async versions() {
      if (!cloud) throw new Error('This device is not connected to the cloud.');
      if (!session || session.role !== 'admin') throw new Error('Only an administrator can see earlier versions.');
      if (cloud.g) return GHVault.versions(cloud, { timeout: 20000 });
      const list = await rpc('sgsmt_vault_versions', { p_id: cloud.v, p_token: cloud.t }, 20000);
      return (list || []).map(x => ({ id: x.rev, at: x.until, by: x.by || '', note: 'in use until this time', bytes: x.bytes }));
    },
    /** one earlier version, decrypted with this trust's key (read-only: nothing on the device or in the cloud changes) */
    async version(id) {
      if (!session || session.role !== 'admin') throw new Error('Only an administrator can open earlier versions.');
      let db;
      try {
        if (cloud.g) { const g = await GHVault.pull(cloud, await get('gh-cache'), { at: id, timeout: 60000 }); db = await GHVault.decode(g.cache, decryptData); }
        else { const r = await rpc('sgsmt_vault_version', { p_id: cloud.v, p_token: cloud.t, p_rev: id }, 60000); db = await decryptData(r.data); }
      } catch (e) { if (/decrypt|operation/i.test(e.name + e.message)) throw new Error('This version cannot be opened with the current key.'); throw e; }
      migrate(db);
      return db;
    },
    /** an earlier version as a normal encrypted backup file (opens with today's user IDs and passwords) */
    async versionBlob(db, at) {
      return new Blob([JSON.stringify({ app: 'sgsmt-mandir', format: 1, version: true, exportedAt: new Date(at || Date.now()).toISOString(), auth, data: await encryptData(db) })], { type: 'application/json' });
    },
    /** upload now (after saving a receipt) – returns the renumbered list */
    async flush() { if (!cloud) return []; clearTimeout(cloudTimer); try { const r = await cloudSync({ force: true, timeout: 15000 }); return r.renumbered || []; } catch (e) { return []; } },
    /** first device: create the cloud copy from this device's data */
    async connect(u, k) {
      if (!session || session.role !== 'admin') throw new Error('Only an administrator can connect the cloud.');
      u = String(u || '').trim().replace(/\/+$/, ''); k = String(k || '').trim();
      if (!/^https:\/\/[a-z0-9-]+\.supabase\.(co|in)$/i.test(u) && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(u)) throw new Error('The Project URL looks like https://abcdefgh.supabase.co');
      if (k.length < 20) throw new Error('Paste the anon / publishable API key.');
      const kk = keyKind(k); if (kk.secret) throw new Error('This is the SECRET (service_role) key – it gives full control of the project and must never be put on devices. Copy the “anon” / “publishable” key instead, and in Supabase rotate the secret key if it was shared.');
      const c = { u, k, v: 'v-' + b64u(rand(12)), t: b64u(rand(32)) };
      const rec = await encryptData(state.db);
      await rpc('sgsmt_vault_create', { p_id: c.v, p_token: c.t, p_auth: auth, p_data: rec, p_by: session.username }, 60000, c);
      cloud = { ...c, rev: 1, seq: 0, pushed: 0, since: Date.now() };
      await put('cloud', cloud); await put('cloud-base', rec);
      await commit('CLOUD_CONNECT', u);
      cloudStatus('ok', '');
      return cloudApi.linkCode();
    },
    /** first device: use a private GitHub repository as the central store */
    async connectGitHub(r, t) {
      if (!session || session.role !== 'admin') throw new Error('Only an administrator can connect the cloud.');
      r = String(r || '').trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/\/+$/, ''); t = String(t || '').trim();
      const c = { g: 1, r, t, b: 'main' };
      const snap = JSON.parse(JSON.stringify(state.db));
      const res = await GHVault.create(c, snap, auth, { by: session.username, encrypt: encryptData });
      cloud = { ...c, rev: res.rev, seq: 0, pushed: 0, since: Date.now() };
      await put('gh-cache', res.cache); await put('cloud-base', await encryptData(snap)); await put('cloud', cloud);
      await commit('CLOUD_CONNECT', 'GitHub ' + r);
      cloudStatus('ok', '');
      return cloudApi.linkCode();
    },
    /** 🛡️ security check: facts from the cloud (RLS, keys, ownership, limits) plus what this device holds; evaluated in Security.view */
    async securityCheck() {
      if (!cloud) return { kind: '' };
      if (cloud.g) return { kind: 'github', repo: cloud.r, tokenKind: /^github_pat_/.test(cloud.t) ? 'fine-grained' : /^ghp_/.test(cloud.t) ? 'classic' : 'other', gh: await GHVault.audit(cloud) };
      let server = null, old = false;
      try { server = await rpc('sgsmt_vault_check', { p_id: cloud.v, p_token: cloud.t }, 20000); }
      catch (e) { if (e.message === 'OLD_SCRIPT') old = true; else throw e; }
      return { kind: 'supabase', url: cloud.u, key: keyKind(cloud.k), tokenLen: String(cloud.t || '').length, server, oldScript: old };
    },
    makeCode(o) { return CODE + b64u(enc.encode(JSON.stringify(o))); },
    linkCode() { return !cloud ? '' : cloudApi.makeCode(cloud.g ? { g: 1, r: cloud.r, t: cloud.t, b: cloud.b } : { u: cloud.u, k: cloud.k, v: cloud.v, t: cloud.t }); },
    /** new access token / link code for the same store, keeping this device's data */
    async relink(code) {
      const c = cloudApi.parseCode(code);
      if (!cloud) throw new Error('This device is not connected yet – use “Connect this device to the trust\'s cloud” on the sign-in screen.');
      if (cloud.g ? c.r !== cloud.r : c.v !== cloud.v) throw new Error('This link code is for a different data store than the one this device uses.');
      const newToken = cloud.g && c.t !== cloud.t;
      Object.assign(cloud, c); await put('cloud', cloud);
      if (newToken && state.db.settings.ghTokenExpiry) { delete state.db.settings.ghTokenExpiry; await commit('GH_TOKEN_EXPIRY', 'new GitHub token – enter its expiry date in the Security check'); }
      await cloudSync({ force: true, timeout: 15000 });
    },
    parseCode(code) {
      code = String(code || '').replace(/\s+/g, '');
      if (!code.startsWith(CODE)) throw new Error('This is not a Mandir Trust link code (it starts with SGSMT1.).');
      try { const s = code.slice(CODE.length).replace(/-/g, '+').replace(/_/g, '/'); const o = JSON.parse(dec.decode(unb64(s + '==='.slice((s.length + 3) % 4)))); if ((o.u && o.k && o.v && o.t) || (o.g && o.r && o.t && o.b)) return o; } catch (e) { /* fallthrough */ }
      throw new Error('The link code is incomplete – copy the whole code again.');
    },
    /** new device (before sign-in): download the trust's data from the cloud. Replaces local data. */
    async join(code) {
      const c = cloudApi.parseCode(code);
      if (unsynced()) throw new Error(`This device has ${unsynced()} change(s) that are not in the cloud yet. Sign in with the internet on so they upload first, then connect again.`);
      if (c.g) { // GitHub: download the encrypted files now, open them at sign-in
        const g = await GHVault.pull(c, null, { timeout: 60000 });
        const cur = await get('data'); if (cur) await put('data-before-restore', cur);
        const curA = await get('auth'); if (curA) await put('auth-before-restore', curA);
        const recd = { gh: 1, rev: Math.max((cur && cur.rev) || 0, 0) + 1, savedAt: Date.now() };
        await put('gh-cache', g.cache); await put('auth', g.auth); await put('data', recd); await del('cloud-base');
        for (const kk of await keys()) if (/^(pin|bio):/.test(String(kk))) await del(kk);
        cloud = { ...c, rev: g.rev, seq: 0, pushed: 0, since: Date.now() }; await put('cloud', cloud);
        auth = g.auth; rev = recd.rev; chan && chan.postMessage({ rev });
        return { users: g.auth.users.length, updatedAt: g.at, by: g.by };
      }
      const r = await rpc('sgsmt_vault_get', { p_id: c.v, p_token: c.t, p_since: 0 }, 60000, c);
      const cur = await get('data'); if (cur) await put('data-before-restore', cur);
      const curA = await get('auth'); if (curA) await put('auth-before-restore', curA);
      const recd = { ...r.data, rev: Math.max((cur && cur.rev) || 0, 0) + 1, savedAt: Date.now() };
      await put('auth', r.auth); await put('data', recd);
      for (const kk of await keys()) if (/^(pin|bio):/.test(String(kk))) await del(kk);
      cloud = { ...c, rev: r.rev, seq: 0, pushed: 0, since: Date.now() };
      await put('cloud', cloud); await put('cloud-base', r.data);
      auth = r.auth; rev = recd.rev; chan && chan.postMessage({ rev });
      return { users: r.auth.users.length, updatedAt: r.updated_at, by: r.updated_by };
    },
    async disconnect() {
      if (!cloud) return;
      try { await cloudSync({ force: true, timeout: 10000 }); } catch (e) { /* keep local copy anyway */ }
      cloud = null; await del('cloud'); await del('cloud-base'); await del('gh-cache'); cloudStatus('off', '');
      if (session) await commit('CLOUD_DISCONNECT', 'this device');
    },
  };

  // ---------- backup ----------
  async function backupBlob() {
    const recd = await get('data'); const a = await get('auth');
    state.db.lastBackupAt = Date.now();
    await commit('BACKUP', 'Encrypted backup downloaded');
    return new Blob([JSON.stringify({ app: 'sgsmt-mandir', format: 1, exportedAt: new Date().toISOString(), auth: a, data: recd })], { type: 'application/json' });
  }
  /**
   * Restore replaces the data on THIS device only. A device connected to Cloud Sync is disconnected first
   * (opts.disconnect must be set, after the user agreed): otherwise the old backup would either be undone by
   * the next sync, or be uploaded over everyone's newer data. What the device had is kept for undoRestore().
   */
  async function restoreBackup(text, opts = {}) {
    let b; try { b = JSON.parse(text); } catch (e) { throw new Error('This is not a valid backup file.'); }
    if (b.app !== 'sgsmt-mandir' || !b.auth || !b.data || !b.data.ct) throw new Error('This is not a Mandir Trust backup file.');
    if (cloud && !opts.disconnect) { const e = new Error('This device is connected to the trust’s cloud.'); e.code = 'CLOUD_CONNECTED'; throw e; }
    if (unsynced()) throw new Error(`This device has ${unsynced()} change(s) that are not in the cloud yet. Sign in with the internet on so they upload first (the top bar shows “Synced”), then restore from 💾 Backup.`);
    const cur = await get('data');
    if (cur) await put('data-before-restore', cur);
    const curA = await get('auth'); if (curA) await put('auth-before-restore', curA);
    if (cur && curA) await put('before-restore', { at: Date.now(), backupAt: b.exportedAt || '', data: cur, auth: curA, cloud: (await get('cloud')) || null, cloudBase: (await get('cloud-base')) || null, ghCache: (await get('gh-cache')) || null });
    if (cloud) { cloud = null; clearTimeout(cloudTimer); await del('cloud'); await del('cloud-base'); await del('gh-cache'); cloudStatus('off', ''); }
    b.data.rev = Math.max((cur && cur.rev) || 0, b.data.rev || 0) + 1;
    await put('auth', b.auth); await put('data', b.data);
    for (const k of await keys()) if (/^(pin|bio):/.test(String(k))) await del(k); // passcodes belong to the old data
    chan && chan.postMessage({ rev: b.data.rev });
    return b.exportedAt;
  }
  /**
   * Safety file: before anything replaces this device's data (restore, undo, connecting to the cloud) the
   * current data is downloaded as a normal, encrypted backup file – so nothing can be lost even if the
   * browser's storage is later cleared. Returns false when there is nothing on the device to keep.
   */
  async function safetyDownload(reason) {
    const recd = await get('data'), a = await get('auth');
    if (!recd || !a || recd.gh || !recd.ct) return false;
    const stamp = new Date(), p = (n) => String(n).padStart(2, '0');
    const name = `SGSMT-safety-${reason}-${stamp.getFullYear()}-${p(stamp.getMonth() + 1)}-${p(stamp.getDate())}-${p(stamp.getHours())}${p(stamp.getMinutes())}.sgsmt`;
    U.download(name, new Blob([JSON.stringify({ app: 'sgsmt-mandir', format: 1, safety: reason, exportedAt: stamp.toISOString(), auth: a, data: recd })], { type: 'application/json' }), 'application/json');
    await new Promise(r => setTimeout(r, 400)); // let the download start before the data is replaced
    return true;
  }
  /** changes made on this device that the cloud does not have yet */
  const unsynced = () => (cloud ? Math.max(0, (cloud.seq || 0) - (cloud.pushed || 0)) : 0);
  /** the last restore on this device that can be undone: { at, backupAt } or null */
  async function lastRestore() { const s = await get('before-restore'); return s && s.data ? { at: s.at, backupAt: s.backupAt, cloud: !!s.cloud } : null; }
  /** put back exactly what this device had before the last restore (its data, users and cloud connection) */
  async function undoRestore() {
    const s = await get('before-restore'); if (!s || !s.data || !s.auth) throw new Error('There is no restore to undo on this device.');
    const cur = await get('data');
    const data = { ...s.data, rev: Math.max((cur && cur.rev) || 0, s.data.rev || 0) + 1 };
    await put('auth', s.auth); await put('data', data);
    for (const [k, v] of [['cloud', s.cloud], ['cloud-base', s.cloudBase], ['gh-cache', s.ghCache]]) { if (v) await put(k, v); else await del(k); }
    for (const k of await keys()) if (/^(pin|bio):/.test(String(k))) await del(k);
    await del('before-restore');
    chan && chan.postMessage({ rev: data.rev });
    return s.at;
  }

  return {
    init, setup, login, logout, commit, addUser, resetPassword, changeOwnPassword, setUserActive, setUserRole,
    defaultBanks, nextNo, peekNo, maxUsed, clearTestData, backupBlob, restoreBackup, lastRestore, undoRestore, safetyDownload, unsynced, checkPassword, officialResources, setPin, removePin, bioAvailable, hasBio, setBio, removeBio, loginBio, loginPin, hasPin, checkPin, cloud: cloudApi,
    get db() { return state.db; }, get session() { return session; },
  };
})();
