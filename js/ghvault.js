/*
 * GitHub as the trust's central data store.
 *
 * The data lives in a PRIVATE GitHub repository (separate from the public app repository), in the folder vault/:
 *   vault/auth.json            user sign-ins (passwords are never stored – only keys wrapped by each password)
 *   vault/meta.json            who saved last, and when
 *   vault/core.json            small lists and counters          ┐
 *   vault/settings.json        settings (logo, QR codes …)       │ each file encrypted (AES-GCM, gzip) with the
 *   vault/<list>/<nn>.json     big lists split into 64 parts     │ trust's data key – GitHub cannot read them
 *   vault/audit/<yyyy-mm-dd>.json  audit log, one file per day   ┘
 * Only the files that changed are uploaded or downloaded, and every save is one Git commit, so the repository
 * history is also a full version history. Two devices saving at the same moment cannot overwrite each other:
 * the branch moves only if nobody else saved in between (fast-forward), otherwise the device merges and retries.
 */
'use strict';
const GHVault = (() => {
  const API = 'https://api.github.com';
  const PARTS = 64;
  const SHARDED = { donations: 'id', devotees: 'id', sendLog: 'id', approvals: 'id', transactions: 'id', bookings: 'id', blocks: 'id', statements: 'id', audit: 'day' };
  const te = new TextEncoder(), td = new TextDecoder();

  const fnv = (s) => { let h = 0x811c9dc5; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h; };
  const day = (ts) => { const d = new Date(Number(ts) || 0); return isNaN(d) ? '1970-01-01' : d.toISOString().slice(0, 10); };
  const toB64 = (str) => { const b = te.encode(str); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };
  const fromB64 = (b64) => { const s = atob(String(b64).replace(/\s+/g, '')); const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return td.decode(b); };
  async function hash(obj) { const d = await crypto.subtle.digest('SHA-256', te.encode(JSON.stringify(obj))); return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, '0')).join(''); }

  /** one GitHub API call; ok = extra statuses the caller handles itself */
  async function req(c, method, path, body, { timeout = 20000, etag = '', ok = [] } = {}) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout);
    const h = { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + c.t, 'X-GitHub-Api-Version': '2022-11-28' };
    if (body) h['Content-Type'] = 'application/json';
    if (etag) h['If-None-Match'] = etag;
    let res;
    try { res = await fetch(API + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined, signal: ctl.signal, cache: 'no-store' }); }
    catch (e) { throw new Error(e.name === 'AbortError' ? 'GitHub did not answer in time (slow or no internet).' : 'No internet connection to GitHub.'); }
    finally { clearTimeout(t); }
    if (res.status === 304) return { status: 304, body: null, etag, headers: res.headers };
    const txt = await res.text(); let j = null; try { j = JSON.parse(txt); } catch (e) { /* not json */ }
    if (res.ok || ok.includes(res.status)) return { status: res.status, body: j, etag: res.headers.get('ETag') || '', headers: res.headers };
    const msg = (j && j.message) || txt || res.statusText;
    if (res.status === 401) throw new Error('GitHub refused the access token (wrong, expired or revoked). The administrator can make a new token and share a new device link code.');
    if (res.status === 403 || res.status === 429) {
      if (res.headers.get('x-ratelimit-remaining') === '0' || /rate limit/i.test(msg)) throw new Error('GitHub\'s hourly request limit for this token is used up – syncing resumes automatically within the hour.');
      throw new Error('The GitHub token is not allowed to change this repository. Give the token “Contents: Read and write” access to it.');
    }
    if (res.status === 404) throw new Error(`GitHub repository “${c.r}” not found, or the token has no access to it. Check the name, and that the token was given access to this repository.`);
    throw new Error('GitHub error ' + res.status + ': ' + msg);
  }
  const repo = (c) => '/repos/' + c.r;

  /** database → { path: object } */
  function split(db) {
    const out = {}, core = {};
    for (const [k, v] of Object.entries(db)) {
      if (k === 'settings') { out['vault/settings.json'] = v; continue; }
      const how = SHARDED[k];
      if (!how || !Array.isArray(v)) { core[k] = v; continue; }
      core['$' + k] = v.length;
      v.forEach((item, i) => {
        const part = how === 'day' ? day(item && item.ts) : String(fnv(item && item.id != null ? item.id : i) % PARTS).padStart(2, '0');
        const p = `vault/${k}/${part}.json`; (out[p] = out[p] || []).push([i, item]);
      });
    }
    out['vault/core.json'] = core;
    return out;
  }
  /** { path: object } → database */
  function join(parts) {
    const core = parts['vault/core.json']; if (!core) throw new Error('The GitHub repository has no trust data (vault/core.json is missing).');
    const db = {};
    for (const [k, v] of Object.entries(core)) if (k[0] !== '$') db[k] = v;
    if (parts['vault/settings.json']) db.settings = parts['vault/settings.json'];
    for (const k of Object.keys(SHARDED)) {
      if (!(('$' + k) in core)) continue;
      const pairs = []; const pre = `vault/${k}/`;
      for (const [p, arr] of Object.entries(parts)) if (p.startsWith(pre)) pairs.push(...arr);
      db[k] = pairs.sort((a, b) => a[0] - b[0]).map(x => x[1]);
    }
    return db;
  }
  const isData = (p) => p.startsWith('vault/') && p !== 'vault/auth.json' && p !== 'vault/meta.json';

  async function head(c, etag, timeout) {
    const r = await req(c, 'GET', `${repo(c)}/git/ref/heads/${encodeURIComponent(c.b)}`, null, { timeout, etag, ok: [404, 409] });
    if (r.status === 304) return { same: true };
    if (r.status !== 200) return { empty: true };
    return { sha: r.body.object.sha, etag: r.etag };
  }
  async function pool(items, n, fn) { const out = []; let i = 0; await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } })); return out; }

  /**
   * Latest copy from GitHub. Downloads only files that changed since the cached copy; nothing is decrypted here
   * (works before sign-in). cache = { rev, tree, etag, files: { path: { sha, rec, h } } }
   */
  async function pull(c, cache, { timeout = 20000, at = '' } = {}) {
    cache = cache && cache.files ? cache : { files: {} };
    const hd = at ? { sha: at } : await head(c, cache.rev ? cache.etag : '', timeout);
    const fromCache = () => ({ same: true, rev: cache.rev, cache, auth: cache.files['vault/auth.json'] && cache.files['vault/auth.json'].rec, ...(cache.files['vault/meta.json'] ? cache.files['vault/meta.json'].rec : {}) });
    if (hd.same || (hd.sha && hd.sha === cache.rev)) { if (hd.etag) cache.etag = hd.etag; return fromCache(); }
    if (hd.empty) throw new Error('The GitHub repository is empty – the administrator has not uploaded the trust data yet.');
    const cm = await req(c, 'GET', `${repo(c)}/git/commits/${hd.sha}`, null, { timeout });
    const tr = await req(c, 'GET', `${repo(c)}/git/trees/${cm.body.tree.sha}?recursive=1`, null, { timeout });
    if (tr.body.truncated) throw new Error('The GitHub repository has too many files – use a repository only for the trust data.');
    const ents = tr.body.tree.filter(e => e.type === 'blob' && e.path.startsWith('vault/'));
    if (!ents.some(e => e.path === 'vault/core.json')) throw new Error('This GitHub repository has no trust data yet. The administrator connects first (Cloud Sync → GitHub).');
    const files = {};
    await pool(ents, 6, async (e) => {
      const old = cache.files[e.path];
      if (old && old.sha === e.sha) { files[e.path] = old; return; }
      const b = await req(c, 'GET', `${repo(c)}/git/blobs/${e.sha}`, null, { timeout: Math.max(timeout, 30000) });
      files[e.path] = { sha: e.sha, rec: JSON.parse(fromB64(b.body.content)) };
    });
    const nc = { rev: hd.sha, tree: cm.body.tree.sha, etag: hd.etag, files };
    const meta = files['vault/meta.json'] ? files['vault/meta.json'].rec : {};
    return { same: false, rev: hd.sha, cache: nc, auth: files['vault/auth.json'] && files['vault/auth.json'].rec, by: meta.by || '', at: meta.at || '' };
  }

  /** decrypt the cached files into the database (needs the signed-in data key); remembers each part's fingerprint */
  async function decode(cache, decrypt) {
    const parts = {};
    for (const [p, f] of Object.entries(cache.files)) {
      if (!isData(p)) continue;
      const obj = await decrypt(f.rec); parts[p] = obj; if (!f.h) f.h = await hash(obj);
    }
    return join(parts);
  }

  /**
   * Upload the database on top of cache.rev. Returns { conflict: true } if another device saved in between,
   * otherwise { rev, cache }.
   */
  async function push(c, cache, db, auth, { by = '', note = '', encrypt, timeout = 60000 }) {
    const parts = split(db), files = {}, entries = [];
    const blob = async (text) => (await req(c, 'POST', `${repo(c)}/git/blobs`, { content: text, encoding: 'utf-8' }, { timeout })).body.sha;
    const todo = [];
    for (const [p, obj] of Object.entries(parts)) {
      const h = await hash(obj), old = cache.files[p];
      if (old && old.h === h) { files[p] = old; continue; }
      todo.push([p, obj, h]);
    }
    await pool(todo, 4, async ([p, obj, h]) => { const rec = await encrypt(obj); const sha = await blob(JSON.stringify(rec)); files[p] = { sha, rec, h }; entries.push({ path: p, mode: '100644', type: 'blob', sha }); });
    const oa = cache.files['vault/auth.json'];
    if (!oa || JSON.stringify(oa.rec) !== JSON.stringify(auth)) { const sha = await blob(JSON.stringify(auth)); files['vault/auth.json'] = { sha, rec: auth }; entries.push({ path: 'vault/auth.json', mode: '100644', type: 'blob', sha }); }
    else files['vault/auth.json'] = oa;
    const meta = { v: 1, by, at: new Date().toISOString(), app: 'SGSMT' };
    const msha = await blob(JSON.stringify(meta)); files['vault/meta.json'] = { sha: msha, rec: meta }; entries.push({ path: 'vault/meta.json', mode: '100644', type: 'blob', sha: msha });
    for (const p of Object.keys(cache.files)) if (!files[p] && p.startsWith('vault/')) entries.push({ path: p, mode: '100644', type: 'blob', sha: null });
    const tree = await req(c, 'POST', `${repo(c)}/git/trees`, cache.tree ? { base_tree: cache.tree, tree: entries } : { tree: entries }, { timeout });
    const commit = await req(c, 'POST', `${repo(c)}/git/commits`, { message: `${by || 'app'}: ${note || 'update'}`.slice(0, 200), tree: tree.body.sha, parents: cache.rev ? [cache.rev] : [] }, { timeout });
    const up = await req(c, 'PATCH', `${repo(c)}/git/refs/heads/${encodeURIComponent(c.b)}`, { sha: commit.body.sha, force: false }, { timeout, ok: [409, 422] });
    if (up.status !== 200) return { conflict: true };
    return { rev: commit.body.sha, cache: { rev: commit.body.sha, tree: tree.body.sha, etag: '', files } };
  }

  /** check the repository and the token; returns the branch to use */
  async function check(c) {
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(c.r || '')) throw new Error('Repository should look like owner/name, e.g. susheelbhat2011/mandir-data');
    if (!/^(github_pat_|ghp_|gho_|ghu_)[A-Za-z0-9_]{20,}$/.test(c.t || '')) throw new Error('The access token should start with github_pat_ (fine-grained token) or ghp_.');
    const r = (await req(c, 'GET', repo(c))).body;
    if (!r.private) throw new Error(`“${c.r}” is a PUBLIC repository. Use a PRIVATE repository for the trust data (GitHub → the repository → Settings → Change visibility).`);
    if (r.permissions && !r.permissions.push) throw new Error('The token can read but not write this repository – give it “Contents: Read and write”.');
    return r.default_branch || 'main';
  }

  /** first device: upload this device's data into an empty (or new) private repository */
  async function create(c, db, auth, { by, encrypt }) {
    c.b = await check(c);
    let hd = await head(c, '', 20000);
    if (hd.empty) {
      await req(c, 'PUT', `${repo(c)}/contents/README.md`, { message: 'Trust data store', content: toB64('# Trust data (encrypted)\n\nWritten by the Mandir Trust app. Do not edit these files by hand.\n') }, { ok: [422] });
      hd = await head(c, '', 20000); if (!hd.sha) throw new Error('Could not start the GitHub repository – try again in a minute.');
    }
    const cm = await req(c, 'GET', `${repo(c)}/git/commits/${hd.sha}`);
    const tr = await req(c, 'GET', `${repo(c)}/git/trees/${cm.body.tree.sha}?recursive=1`);
    if (tr.body.tree.some(e => e.path === 'vault/core.json')) throw new Error('This repository already holds trust data. To use it on this device, sign out and use “Connect this device to the trust\'s cloud” with the link code. To start afresh, use a new empty private repository.');
    const res = await push(c, { rev: hd.sha, tree: cm.body.tree.sha, files: {} }, db, auth, { by, note: 'first upload', encrypt });
    if (res.conflict) throw new Error('Someone else changed the repository at the same moment – try again.');
    return res;
  }


  /** facts for the Security check: visibility, ownership, permissions, size and the hourly request limit */
  async function audit(c) {
    const r = await req(c, 'GET', repo(c));
    const h = r.headers, b = r.body || {};
    let rate = null; try { const x = (await req(c, 'GET', '/rate_limit')).body; rate = x && (x.resources ? x.resources.core : x.rate); } catch (e) { /* optional */ }
    return { private: !!b.private, visibility: b.visibility || (b.private ? 'private' : 'public'), owner: b.owner ? b.owner.login : '', ownerType: b.owner ? b.owner.type : '',
      permissions: b.permissions || null, sizeKB: Number(b.size) || 0, archived: !!b.archived, fork: !!b.fork,
      scopes: h ? h.get('x-oauth-scopes') : null, tokenExpires: h ? h.get('github-authentication-token-expiration') : null,
      rate: rate ? { limit: rate.limit, remaining: rate.remaining, reset: rate.reset * 1000 } : null };
  }

  /** earlier saves (Git commits on the data branch), newest first */
  async function versions(c, { timeout = 20000 } = {}) {
    const r = await req(c, 'GET', `${repo(c)}/commits?sha=${encodeURIComponent(c.b)}&per_page=60`, null, { timeout });
    return (r.body || []).map(x => ({ id: x.sha, at: x.commit && x.commit.committer ? x.commit.committer.date : '', note: x.commit ? String(x.commit.message || '').split('\n')[0] : '' }));
  }

  return { pull, decode, push, create, check, audit, split, join, versions };
})();
