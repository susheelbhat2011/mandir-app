/*
 * Three-way merge of the trust database for cloud sync.
 * base   = the copy both devices last agreed on (last successful sync)
 * local  = this device's copy (may contain changes not yet uploaded)
 * remote = the copy now in the cloud (may contain other devices' changes)
 * Records are merged by id, so two devices working at the same time keep both sets of work.
 */
'use strict';
const Merge = (() => {
  const J = (x) => JSON.stringify(x);
  const same = (a, b) => J(a) === J(b);
  const isIdList = (v) => Array.isArray(v) && v.length > 0 && v.every(o => o && typeof o === 'object' && 'id' in o);

  /** field-level merge of one record changed on both sides */
  function mergeObj(b, l, r) {
    const out = {}; const keys = new Set([...Object.keys(l || {}), ...Object.keys(r || {})]);
    for (const k of keys) {
      const bv = b ? b[k] : undefined, lv = l[k], rv = r[k];
      if (same(lv, rv)) out[k] = lv;
      else if (same(lv, bv)) out[k] = rv;          // only remote changed
      else if (same(rv, bv)) out[k] = lv;          // only local changed
      else if (k === 'status' && (lv === 'void' || rv === 'void')) out[k] = 'void'; // a cancellation always wins
      else out[k] = rv;                            // true conflict: the version already in the cloud wins
      if (out[k] === undefined) delete out[k];
    }
    return out;
  }

  function mergeList(b = [], l = [], r = []) {
    const B = new Map(b.map(o => [o.id, o])), L = new Map(l.map(o => [o.id, o])), R = new Map(r.map(o => [o.id, o]));
    const out = [];
    const pick = (id) => {
      const bo = B.get(id), lo = L.get(id), ro = R.get(id);
      if (lo && ro) return same(lo, ro) ? lo : same(lo, bo) ? ro : same(ro, bo) ? lo : mergeObj(bo, lo, ro);
      if (lo && !ro) return bo && same(lo, bo) ? null : lo;   // deleted in the cloud (unless changed here)
      if (ro && !lo) return bo && same(ro, bo) ? null : ro;   // deleted here (unless changed in the cloud)
      return null;
    };
    const seen = new Set();
    for (const o of r) { seen.add(o.id); const v = pick(o.id); if (v) out.push(v); }
    for (const o of l) if (!seen.has(o.id)) { seen.add(o.id); const v = pick(o.id); if (v) out.push(v); }
    return out;
  }

  function mergeAudit(b = [], l = [], r = []) {
    const key = (a) => a.ts + '|' + a.user + '|' + a.action + '|' + a.details;
    const m = new Map(); for (const a of [...r, ...l]) m.set(key(a), a);
    return [...m.values()].sort((x, y) => x.ts - y.ts).slice(-20000);
  }

  function mergeValue(k, b, l, r) {
    if (same(l, r)) return l;
    if (same(l, b)) return r;
    if (same(r, b)) return l;
    if (k === 'audit') return mergeAudit(b, l, r);
    if (k === 'counters') { const o = { ...r }; for (const [c, v] of Object.entries(l || {})) o[c] = Math.max(o[c] || 0, v); return o; }
    if (isIdList(l) || isIdList(r) || isIdList(b)) return mergeList(b || [], l || [], r || []);
    if (l && r && typeof l === 'object' && typeof r === 'object' && !Array.isArray(l) && !Array.isArray(r)) {
      const out = {}; for (const kk of new Set([...Object.keys(l), ...Object.keys(r)])) { const v = mergeValue(kk, b ? b[kk] : undefined, l[kk], r[kk]); if (v !== undefined) out[kk] = v; }
      return out;
    }
    if (typeof l === 'number' && typeof r === 'number' && /At$/.test(k)) return Math.max(l, r);
    return r; // scalars / plain lists changed on both sides: the cloud wins
  }

  /** returns { db, renumbered: [{kind, id, from, to}] } – nextNo(kind, date, db) gives a fresh number */
  function mergeDB(base, local, remote, nextNo) {
    const out = {};
    for (const k of new Set([...Object.keys(remote), ...Object.keys(local)])) {
      const v = k === 'counters' ? mergeValue(k, base && base[k], local[k], remote[k]) : mergeValue(k, base ? base[k] : undefined, local[k], remote[k]);
      if (v !== undefined) out[k] = v;
    }
    // counters must never go backwards
    out.counters = { ...(remote.counters || {}) }; for (const [c, v] of Object.entries(local.counters || {})) out.counters[c] = Math.max(out.counters[c] || 0, v);
    // same receipt / booking number issued on two devices at the same moment → the one already in the cloud keeps it
    const renumbered = [];
    const fix = (list, field, kind) => {
      const remoteIds = new Set((remote[list] || []).map(o => o.id)); const byNo = new Map();
      for (const o of out[list] || []) { const a = byNo.get(o[field]) || []; a.push(o); byNo.set(o[field], a); }
      for (const [no, arr] of byNo) {
        if (!no || arr.length < 2) continue;
        for (const o of arr.filter(o => !remoteIds.has(o.id))) { const to = nextNo(kind, o.date, out); renumbered.push({ kind, id: o.id, from: no, to }); o[field] = to; o.renumberedFrom = no; }
      }
    };
    fix('donations', 'receiptNo', 'R'); fix('bookings', 'bookingNo', 'B');
    return { db: out, renumbered };
  }

  /** auth (wrapped keys) – per user, the most recently set password wins; wrong-attempt counters stay per device */
  function mergeAuth(local, remote) {
    if (!local || !local.users) return remote; if (!remote || !remote.users) return local;
    const L = new Map(local.users.map(u => [u.id, u])), out = [];
    const at = (u) => (u && u.wrap && u.wrap.at) || 0;
    for (const r of remote.users) {
      const l = L.get(r.id); L.delete(r.id);
      if (!l) { out.push({ ...r, failed: 0, lockedUntil: 0 }); continue; }
      out.push({ ...r, wrap: at(l) > at(r) ? l.wrap : r.wrap, failed: l.failed || 0, lockedUntil: l.lockedUntil || 0 });
    }
    for (const l of L.values()) out.push(l); // created here, not yet uploaded
    return { ...remote, users: out };
  }

  return { mergeDB, mergeAuth, mergeList };
})();
if (typeof module !== 'undefined') module.exports = Merge;
