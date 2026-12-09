/*
 * 🛡️ Security check – audits the trust's cloud store in four areas and explains each finding in plain words:
 *   RLS        – row-level security closes the tables to direct access (Supabase)
 *   Keys       – only the public key / a narrow token is on the devices; the vault token is stored only as a hash
 *   Ownership  – tables and functions owned by the database owner, safe function settings, who may run what
 *   Limits     – database space, size of one save, history, number of stores, GitHub's hourly request limit
 * The check only reads. The result is kept in Settings and written to the Audit Log.
 */
'use strict';
const Security = (() => {
  const { $, esc, toast, fmtDate } = U;
  const MB = 1048576, FREE_DB = 500 * MB;
  const mb = (b) => b < MB ? Math.max(1, Math.round(b / 1024)) + ' KB' : (b / MB < 10 ? (b / MB).toFixed(2) : Math.round(b / MB)) + ' MB';
  const AREAS = [['rls', '🔒', 'RLS – row-level security'], ['keys', '🔑', 'Keys & tokens'], ['own', '👤', 'Ownership & permissions'], ['limit', '📏', 'Limits & space']];

  /** turn the facts from Store.cloud.securityCheck() into findings: {area, status: ok|warn|bad, title, detail, fix} */
  function evaluate(f) {
    const out = [], add = (area, status, title, detail = '', fix = '', extra = '') => out.push({ area, status, title, detail, fix, extra });
    if (f.kind === 'supabase') {
      const k = f.key || {};
      // ---- keys (what this device holds) ----
      if (k.secret) add('keys', 'bad', 'A SECRET key is stored on this device', `The app holds a ${k.label}. Anyone with the device link code would have full control of the Supabase project.`, 'In Supabase → Project Settings → API Keys: rotate / revoke the secret key. Then Cloud Sync → Disconnect, and connect again with the publishable key, and share the new link code.');
      else if (k.kind === 'publishable') add('keys', 'ok', 'Only the publishable key is on the devices', 'The publishable key can only call the app\'s three functions – it cannot read or change tables.');
      else if (k.kind === 'jwt') add('keys', k.role === 'anon' ? 'ok' : 'warn', k.role === 'anon' ? 'Only the public “anon” key is on the devices' : `Key with role “${esc(k.role || 'unknown')}”`, k.role === 'anon' ? 'This older (JWT) public key can only call the app\'s functions. Supabase now also offers “publishable” keys; both are safe.' : 'This is not the usual public key.', k.role === 'anon' ? '' : 'Check the key in Supabase → Project Settings → API Keys.');
      else add('keys', 'warn', 'Unrecognised API key', 'The key does not look like a Supabase publishable or anon key.', 'Check the key in Supabase → Project Settings → API Keys.');
      if (!/^https:\/\//.test(f.url || '')) add('keys', 'bad', 'The cloud address is not HTTPS', esc(f.url), 'Use the https://….supabase.co Project URL.');
      add('keys', f.tokenLen >= 32 ? 'ok' : 'bad', 'Vault token strength', `The device link code carries a ${f.tokenLen}-character random token${f.tokenLen >= 32 ? ' (strong)' : ' – too short'}.`);
      if (f.oldScript || !f.server) {
        add('rls', 'warn', 'The cloud script is older than version 3', 'RLS, ownership and limits can be checked only after the setup script is updated.', 'Cloud Sync → 📋 Copy setup script → 🧾 Open Supabase SQL Editor → paste → Run. Then run this check again.');
        return out;
      }
      const s = f.server;
      // ---- RLS ----
      for (const t of s.tables || []) {
        add('rls', t.rls ? 'ok' : 'bad', `RLS ${t.rls ? 'on' : 'OFF'} – table ${esc(t.name)}`, t.rls ? 'Row-level security is enabled.' : 'Row-level security is disabled – the table could be read through the API.', t.rls ? '' : 'Run the setup script again (it enables RLS).');
        add('rls', t.policies ? 'warn' : 'ok', `${t.policies} access polic${t.policies === 1 ? 'y' : 'ies'} – ${esc(t.name)}`, t.policies ? 'The app needs none; a policy may open rows to the API.' : 'No policies, so nothing can be read or written directly – only through the app\'s functions.', t.policies ? 'Supabase → Authentication → Policies → delete the policies on this table.' : '');
        const open = [t.anon && 'anon', t.authenticated && 'authenticated'].filter(Boolean);
        add('rls', open.length ? 'bad' : 'ok', `Direct table access – ${esc(t.name)}`, open.length ? `The ${open.join(' and ')} role can access the table directly.` : 'Public roles have no table rights.', open.length ? 'Run the setup script again (it revokes these rights).' : '');
      }
      if ((s.tables || []).length < 2) add('rls', 'bad', 'App tables missing', 'sgsmt_vault / sgsmt_vault_history were not found.', 'Run the setup script.');
      const others = s.other_tables_without_rls || [];
      add('rls', others.length ? 'warn' : 'ok', others.length ? `Other tables without RLS: ${esc(others.join(', '))}` : 'No other open tables in the project', others.length ? 'These tables are not used by the app, but anyone with the publishable key could read them.' : 'Every table in the public schema has RLS on.', others.length ? 'In Supabase → Table Editor, enable RLS on them (or delete them if unused).' : '');
      // ---- keys (server side) ----
      add('keys', s.caller_role === 'service_role' ? 'bad' : 'ok', `The cloud sees this device as “${esc(s.caller_role)}”`, s.caller_role === 'service_role' ? 'Requests arrive with full (service) rights.' : 'Requests arrive with the public role, so only the app\'s functions are available.');
      add('keys', s.token_hashed ? 'ok' : 'bad', 'Vault token stored only as a fingerprint', s.token_hashed ? 'The cloud keeps a SHA-256 hash of the token, never the token itself.' : 'The stored token fingerprint looks wrong.');
      // ---- ownership & permissions ----
      const owners = new Set([...(s.tables || []).map(t => t.owner), ...(s.functions || []).map(x => x.owner)]);
      add('own', owners.size === 1 && owners.has('postgres') ? 'ok' : 'warn', `Owner of the app's tables and functions: ${esc([...owners].join(', ')) || '–'}`, owners.size === 1 && owners.has('postgres') ? 'Everything belongs to the database owner (postgres).' : 'Objects have different owners.', owners.size === 1 && owners.has('postgres') ? '' : 'Run the setup script from the Supabase SQL Editor (it runs as postgres).');
      const fn = Object.fromEntries((s.functions || []).map(x => [x.name, x]));
      for (const n of ['sgsmt_vault_create', 'sgsmt_vault_get', 'sgsmt_vault_put', 'sgsmt_vault_check']) {
        const x = fn[n]; if (!x) { add('own', 'bad', `Function ${n} missing`, '', 'Run the setup script.'); continue; }
        const bad = !x.definer || !x.search_path || x.public_exec;
        add('own', bad ? 'bad' : 'ok', `${n}`, bad ? [!x.definer && 'not SECURITY DEFINER', !x.search_path && 'no fixed search_path', x.public_exec && 'runnable by PUBLIC'].filter(Boolean).join(' · ') : 'security definer · fixed search_path · runnable only by the app roles, and only with the vault token', bad ? 'Run the setup script again.' : '');
      }
      for (const n of ['sgsmt_hash', 'sgsmt_prune']) {
        const x = fn[n]; if (!x) continue;
        add('own', x.anon_exec || x.public_exec ? 'bad' : 'ok', `${n} – internal only`, x.anon_exec || x.public_exec ? 'Outsiders can run this internal function.' : 'Not callable from outside.', x.anon_exec || x.public_exec ? 'Run the setup script again (it revokes this).' : '');
      }
      // ---- limits ----
      const pct = Math.round(s.db_bytes * 100 / FREE_DB);
      add('limit', pct < 60 ? 'ok' : pct < 85 ? 'warn' : 'bad', `Database space: ${mb(s.db_bytes)} of 500 MB (${pct}%)`, 'Free plan limit. The trust\'s data is only a small part of this.', pct < 60 ? '' : 'Check 📊 Space used in Supabase; consider the Pro plan or ask for help.');
      const vp = Math.round(s.vault_bytes * 100 / s.max_bytes);
      add('limit', vp < 60 ? 'ok' : vp < 85 ? 'warn' : 'bad', `One save: ${mb(s.vault_bytes)} of the 25 MB limit (${vp}%)`, 'The cloud refuses a save above 25 MB, so a fault can never fill the database.');
      add('limit', s.history_rows <= 70 ? 'ok' : 'warn', `History: ${s.history_rows} earlier versions (${mb(s.history_bytes)})`, 'Kept: the last 30 saves plus one per day for 30 days.', s.history_rows <= 70 ? '' : 'Run the setup script again (it trims the history).');
      add('limit', s.vaults <= s.max_vaults ? 'ok' : 'bad', `Data stores in this project: ${s.vaults} of ${s.max_vaults}`, 'A stranger cannot fill the project with new stores.');
    } else if (f.kind === 'github') {
      const g = f.gh || {};
      add('rls', g.private ? 'ok' : 'bad', `Repository is ${esc(g.visibility || (g.private ? 'private' : 'public'))}`, g.private ? 'Only people you invite can see the (encrypted) files.' : 'Anyone can download the encrypted files.', g.private ? '' : 'GitHub → the repository → Settings → Change visibility → Private.');
      add('rls', 'ok', 'Row-level security', 'Not applicable to GitHub – access is controlled by the repository being private and by the token.');
      if (f.tokenKind === 'fine-grained') add('keys', 'ok', 'Fine-grained token', 'The token can be limited to this one repository.', 'On GitHub, keep “Repository access: Only select repositories” and “Contents: Read and write” only.');
      else add('keys', 'warn', `${f.tokenKind === 'classic' ? 'Classic' : 'Unrecognised'} token`, `A classic token works on every repository of the account${g.scopes ? ' (scopes: ' + esc(g.scopes) + ')' : ''}.`, 'Make a fine-grained token for this repository only, then Cloud Sync → 🔑 Update token / link code.');
      if (g.scopes && /(^|,\s*)(admin|delete_repo|workflow|admin:org)/.test(g.scopes)) add('keys', 'bad', 'The token has administrator scopes', esc(g.scopes), 'Replace it with a fine-grained token that has only Contents: Read and write.');
      const manual = Store.db.settings.ghTokenExpiry || '', expIso = g.tokenExpires ? U.toISO(new Date(g.tokenExpires)) : manual;
      const expForm = `<div class="sec-exp"><label>Token expiry date (as shown on GitHub)<input type="date" id="sec-exp" value="${esc(manual)}" min="${U.today()}"></label><button class="btn sm primary" id="sec-exp-save">Save date</button> <a href="https://github.com/settings/personal-access-tokens" target="_blank" rel="noopener">Open GitHub tokens ↗</a></div>`;
      if (expIso) { const d = Math.round((new Date(expIso + 'T00:00:00') - new Date(U.today() + 'T00:00:00')) / 864e5);
        add('keys', d > 30 ? 'ok' : d > 0 ? 'warn' : 'bad', d > 0 ? `Token expires in ${d} day${d === 1 ? '' : 's'} – ${fmtDate(expIso)}` : `Token expired on ${fmtDate(expIso)}`, g.tokenExpires ? 'Date reported by GitHub.' : 'Date entered by the administrator. The Dashboard and Cloud Sync warn 30 days before it.', d > 30 ? '' : 'Create a new fine-grained token for the same repository (Contents: Read and write), then Cloud Sync → 🔑 Update token / link code, and enter the new date here.', g.tokenExpires ? '' : expForm); }
      else add('keys', 'warn', 'Token expiry date not recorded', 'GitHub does not tell browsers when a token expires, so enter the date once – the app will then remind you 30 days before.', 'GitHub → Settings → Developer settings → Fine-grained tokens → the trust\'s token → note the “Expires on” date → enter it below.', expForm);
      add('own', 'ok', `Owner: ${esc(g.owner || '–')} (${esc(g.ownerType || '?')})`, g.ownerType === 'Organization' ? 'Owned by an organisation – members\' access is managed there.' : 'Owned by a personal account – that person controls the data store.', g.ownerType === 'Organization' ? '' : 'Make sure a second trustee can reach the account (or move the repository to a GitHub organisation).');
      if (g.permissions) add('own', g.permissions.push ? 'ok' : 'bad', `Token can ${g.permissions.push ? 'read and write' : 'only read'}`, '', g.permissions.push ? '' : 'Give the token “Contents: Read and write”.');
      if (g.archived) add('own', 'bad', 'Repository is archived (read-only)', '', 'GitHub → Settings → Unarchive.');
      const sz = g.sizeKB * 1024;
      add('limit', sz < 500 * MB ? 'ok' : sz < 900 * MB ? 'warn' : 'bad', `Repository size: ${mb(sz)}`, 'GitHub recommends keeping a repository under 1 GB.', sz < 500 * MB ? '' : 'Ask for help to start a fresh repository from a backup.');
      if (g.rate) add('limit', g.rate.remaining > 500 ? 'ok' : g.rate.remaining > 50 ? 'warn' : 'bad', `GitHub requests left this hour: ${g.rate.remaining} of ${g.rate.limit}`, 'Each sync uses a few requests; the count resets every hour.');
    }
    return out;
  }

  const ICON = { ok: '✔', warn: '⚠', bad: '✖' };
  function report(findings) {
    const n = (s) => findings.filter(x => x.status === s).length;
    return `<div class="sec-sum"><span class="sec-pill ok">✔ ${n('ok')} passed</span><span class="sec-pill warn">⚠ ${n('warn')} to look at</span><span class="sec-pill bad">✖ ${n('bad')} to fix</span></div>
      ${AREAS.map(([k, ic, t]) => { const list = findings.filter(x => x.area === k); if (!list.length) return '';
        const worst = list.some(x => x.status === 'bad') ? 'bad' : list.some(x => x.status === 'warn') ? 'warn' : 'ok';
        return `<section class="sec-area"><h4><span class="sec-dot ${worst}">${ICON[worst]}</span>${ic} ${esc(t)}</h4><ul>${list.map(x => `<li class="sec-${x.status}"><span class="sec-ic">${ICON[x.status]}</span><div><b>${x.title}</b>${x.detail ? `<span>${x.detail}</span>` : ''}${x.fix ? `<em>What to do: ${x.fix}</em>` : ''}${x.extra || ''}</div></li>`).join('')}</ul></section>`; }).join('')}`;
  }

  function lastLine() {
    const r = Store.db.settings.securityCheck; if (!r) return 'Never run.';
    const days = Math.floor((Date.now() - r.at) / 864e5);
    return `Last run ${days ? days + ' day' + (days === 1 ? '' : 's') + ' ago' : 'today'} by ${esc(r.by)}: ✔ ${r.ok} · ⚠ ${r.warn} · ✖ ${r.bad}`;
  }
  /** for the Dashboard: a one-liner, or a nudge when the check is old or failing */
  /** days until the GitHub token expires (date entered by the administrator), or null */
  function tokenDays() {
    const e = Store.cloud.status.kind === 'github' && Store.db.settings.ghTokenExpiry; if (!e) return null;
    return Math.round((new Date(e + 'T00:00:00') - new Date(U.today() + 'T00:00:00')) / 864e5);
  }
  function dashLine() {
    const td = tokenDays();
    if (td !== null && td <= 30) return `<span class="badge ${td > 0 ? 'warn' : 'bad'}">🔑 GitHub token ${td > 0 ? 'expires in ' + td + ' day' + (td === 1 ? '' : 's') : 'has expired'}</span>`;
    const r = Store.db.settings.securityCheck;
    if (!r) return '<span class="badge warn">🛡️ security check not run yet</span>';
    const days = Math.floor((Date.now() - r.at) / 864e5);
    return r.bad ? `<span class="badge bad">🛡️ ${r.bad} security issue${r.bad === 1 ? '' : 's'}</span>` : days > 30 ? '<span class="badge warn">🛡️ security check due</span>' : `<span class="badge ok">🛡️ security ✔ ${days ? days + 'd ago' : 'today'}</span>`;
  }

  async function run(out) {
    out.innerHTML = '<p class="muted">Checking the cloud…</p>';
    try {
      const facts = await Store.cloud.securityCheck();
      if (!facts.kind) { out.innerHTML = '<div class="warnbox">This device is not connected to the cloud – there is nothing to check yet. Connect it on <a href="#/cloud">☁️ Cloud Sync</a>.</div>'; return; }
      const f = evaluate(facts), n = (s) => f.filter(x => x.status === s).length;
      out.innerHTML = report(f);
      $('#sec-exp-save') && ($('#sec-exp-save').onclick = async () => {
        const v = $('#sec-exp').value; if (!v) { toast('Pick the expiry date first', 'bad'); return; }
        Store.db.settings.ghTokenExpiry = v; await Store.commit('GH_TOKEN_EXPIRY', 'GitHub token expires on ' + fmtDate(v)); toast('Saved – the app will remind you 30 days before', 'ok'); run(out);
      });
      const s = Store.db.settings;
      s.securityCheck = { at: Date.now(), by: Store.session.username, kind: facts.kind, ok: n('ok'), warn: n('warn'), bad: n('bad') };
      if (facts.kind === 'supabase' && facts.server && facts.server.version >= 3) { s.supaScript2 = true; s.supaScript3 = true; }
      await Store.commit('SECURITY_CHECK', `${facts.kind}: ${n('ok')} passed, ${n('warn')} to look at, ${n('bad')} to fix` + (n('bad') ? ' – ' + f.filter(x => x.status === 'bad').map(x => x.title.replace(/<[^>]+>/g, '')).join('; ') : ''));
      $('#sec-last') && ($('#sec-last').innerHTML = lastLine());
      toast(n('bad') ? `Security check: ${n('bad')} issue(s) to fix` : 'Security check complete', n('bad') ? 'bad' : 'ok');
    } catch (e) { out.innerHTML = `<div class="warnbox">The check could not reach the cloud: ${esc(e.message)}</div>`; }
  }

  function view(el) {
    if (!App.can('users')) { el.innerHTML = '<div class="card"><h2>Not allowed</h2><p>Only the administrator can run the security check.</p></div>'; return; }
    const st = Store.cloud.status;
    el.innerHTML = `<div class="card-head"><h2>🛡️ Security check</h2><div class="spacer"></div><button class="btn" id="sec-print">🖨 Print</button> <button class="btn primary" id="sec-run">▶ Run the check</button></div>
      <div class="card"><p>Checks the trust's ${st.kind === 'github' ? 'GitHub repository' : st.kind === 'supabase' ? 'Supabase project' : 'cloud store'} in four areas: <b>🔒 RLS</b> (tables closed to direct access), <b>🔑 keys</b> (only the safe key on devices), <b>👤 ownership</b> (who owns and may run what) and <b>📏 limits</b> (space and size). It only reads – nothing is changed.</p>
        <p class="small muted" id="sec-last">${lastLine()}</p><p class="small muted">Run it once a month, and after any change in Supabase / GitHub. Each run is recorded in the Audit Log.</p></div>
      <div id="sec-out" class="sec-out"></div>`;
    $('#sec-run').onclick = () => run($('#sec-out'));
    $('#sec-print').onclick = () => { const a = $('#print-area'); a.className = 'report'; a.innerHTML = `<h2>${esc(Store.db.settings.trustName)} – cloud security check</h2><p>${esc(fmtDate(U.today()))} · ${lastLine()}</p>` + ($('#sec-out').innerHTML || '<p>Run the check first.</p>'); window.print(); };
    if (st.enabled) run($('#sec-out'));
  }
  return { view, evaluate, dashLine, lastLine, tokenDays };
})();
