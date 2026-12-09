/* Cloud Sync screen: connect the trust's Supabase project, share the device link code, status. */
'use strict';
const CloudView = (() => {
  const { $, esc, toast, ask } = U;
  const C = () => Store.cloud;
  const ago = (t) => { if (!t) return 'never'; const s = Math.round((Date.now() - t) / 1000); return s < 60 ? 'just now' : s < 3600 ? Math.round(s / 60) + ' min ago' : new Date(t).toLocaleString('en-IN'); };

  function view(el) {
    const admin = App.can('*') || (Store.session && Store.session.role === 'admin');
    const st = C().status;
    if (!st.enabled) {
      el.innerHTML = `<h2>☁️ Cloud Sync</h2>
        <div class="card"><p><b>Not connected.</b> The data is only on this device. Connect a free cloud database so that every computer and phone of the trust works on the <b>same data</b>: receipts, devotees, accounts and bookings appear on all devices within seconds.</p>
        <p class="small">The cloud keeps only an <b>encrypted</b> copy. GitHub, Supabase or anyone else cannot read donors, amounts or accounts – the key is unlocked only by your users' passwords on your own devices. Each device also keeps working on its own copy, so a short internet cut does not stop work.</p></div>
        ${admin ? `<div class="card"><h3>Option 1 (recommended): GitHub – one-time setup, about 5 minutes</h3>
          <p class="small">The data is kept in a <b>separate, private</b> GitHub repository (never in the public app repository). Every save is a Git commit, so GitHub also keeps the full history of the data.</p>
          <ol class="steps">
          <li>Open <a href="https://github.com/new" target="_blank" rel="noopener">github.com/new</a> → Repository name: <code>mandir-data</code> → choose <b>Private</b> → <b>Create repository</b>.</li>
          <li>Open <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">GitHub → Settings → Developer settings → Fine-grained tokens → Generate new token</a>:
            Token name <code>Mandir app</code> · Expiration: the longest offered · Repository access: <b>Only select repositories → mandir-data</b> · Permissions → Repository permissions → <b>Contents: Read and write</b> → <b>Generate token</b> → copy it (starts with <code>github_pat_</code>).</li>
          <li>Paste below and click <b>Connect</b>. This device's data is uploaded (encrypted) and you get a <b>device link code</b> for the other computers and phones.</li></ol>
          <form id="gh-form" autocomplete="off"><div class="grid g2"><label>Private repository (owner/name)<input name="r" placeholder="susheelbhat2011/mandir-data" required></label>
          <label>Fine-grained access token<input name="t" type="password" placeholder="github_pat_…" required></label></div>
          <div class="row" style="justify-content:flex-end"><button class="btn primary">🐙 Connect GitHub &amp; upload this device's data</button></div></form>
          <p class="small muted">Connect from the device that has the <b>complete, latest data</b> (usually the main counter computer). When the token expires, make a new one and use <b>Update token</b> on this screen.</p></div>
        <details class="card"><summary><b>Option 2: Supabase</b> (free cloud database)</summary><ol class="steps">
          <li>Open <a href="https://supabase.com/dashboard" target="_blank" rel="noopener">supabase.com</a> → <b>Sign up</b> (free; Google / GitHub / email).</li>
          <li><b>New project</b> → Name: <code>mandir-trust</code> · Region: <b>South Asia (Mumbai)</b> · set a database password and keep it safe → <b>Create new project</b> (wait ~2 minutes).</li>
          <li>Left menu <b>SQL Editor</b> → <b>New query</b> → <button class="btn sm" id="cl-copysql">📋 Copy setup script</button> → paste → <b>Run</b>. It should say <i>Success. No rows returned</i>.</li>
          <li>Left menu <b>Project Settings → API Keys</b> (or <b>Data API</b>): copy the <b>Project URL</b> (https://….supabase.co) and the <b>anon / publishable</b> key (never the <i>service_role / secret</i> key).</li>
          <li>Paste both below and click <b>Connect</b>. This device's data is uploaded (encrypted) and you get a <b>device link code</b> for the other devices.</li></ol>
          <form id="cl-form" autocomplete="off"><div class="grid g2"><label>Project URL<input name="u" placeholder="https://abcdefghijkl.supabase.co" required></label>
          <label>anon / publishable key<input name="k" placeholder="sb_publishable_… or eyJhbGciOi…" required></label></div>
          <div class="row" style="justify-content:flex-end"><button class="btn primary">☁️ Connect &amp; upload this device's data</button></div></form>
          <p class="small muted">Connect from the device that has the <b>complete, latest data</b> (usually the main counter computer). Other devices then join with the link code – their own local data is replaced by the cloud copy.</p></details>`
        : '<div class="card"><p>Ask the administrator to connect the cloud. Then, on this device, sign out and use <b>“Connect this device to the trust\'s cloud”</b> on the sign-in screen with the link code.</p></div>'}`;
      $('#cl-copysql') && ($('#cl-copysql').onclick = async () => {
        try { const t = await (await fetch('supabase/setup.sql', { cache: 'no-store' })).text(); await navigator.clipboard.writeText(t); toast('Setup script copied – paste it in the Supabase SQL editor', 'ok'); }
        catch (e) { window.open('supabase/setup.sql', '_blank'); }
      });
      $('#gh-form') && ($('#gh-form').onsubmit = async (e) => {
        e.preventDefault(); const x = U.formData(e.target); const b = e.target.querySelector('button'); b.disabled = true; b.textContent = 'Uploading to GitHub…';
        try { await C().connectGitHub(x.r, x.t); App.startPolling(); toast('Connected – the data is now in GitHub', 'ok'); view(el); showCode(); }
        catch (er) { toast(er.message, 'bad'); b.disabled = false; b.textContent = '🐙 Connect GitHub & upload this device\'s data'; }
      });
      $('#cl-form') && ($('#cl-form').onsubmit = async (e) => {
        e.preventDefault(); const x = U.formData(e.target); const b = e.target.querySelector('button'); b.disabled = true; b.textContent = 'Connecting…';
        try { await C().connect(x.u, x.k); App.startPolling(); toast('Connected – the data is now in the cloud', 'ok'); view(el); showCode(); }
        catch (er) { toast(er.message, 'bad'); b.disabled = false; b.textContent = '☁️ Connect & upload this device\'s data'; }
      });
      return;
    }
    const s = Store.db.settings;
    const { sqlNew, html: links } = cloudLinks(st);
    el.innerHTML = `<h2>☁️ Cloud Sync</h2>
      <div class="kpis">
        <div class="kpi ${st.state === 'ok' ? 'good' : st.state === 'syncing' ? '' : 'alert'}"><div class="label">Status</div><div class="value">${st.state === 'ok' ? '✔ In sync' : st.state === 'syncing' ? '⟳ Syncing…' : '⚠ Offline'}</div><div class="sub">${esc(st.error || 'All devices share the same data')}</div></div>
        <div class="kpi"><div class="label">Last synced</div><div class="value" style="font-size:20px">${esc(ago(st.at))}</div><div class="sub">checks every 20 seconds while the app is open</div></div>
        <div class="kpi ${st.pending ? 'alert' : 'good'}"><div class="label">Changes waiting to upload</div><div class="value">${st.pending}</div><div class="sub">${st.pending ? 'will upload when the internet is back' : 'nothing pending'}</div></div>
        <div class="kpi"><div class="label">Cloud version</div><div class="value">${st.rev}</div><div class="sub small">${st.kind === 'github' ? '🐙 ' : ''}${esc(st.url.replace(/^https:\/\//, ''))}</div></div></div>
      ${admin && st.kind === 'supabase' && !s.supaScript3 ? `<div class="warnbox"><b>One-time update for Supabase (2 minutes) – script version 3:</b> keeps fewer old copies (the free 500 MB is never reached), adds limits (25 MB per save, at most 3 data stores) and the 🛡️ Security check.
        <ol style="margin:6px 0 6px 18px"><li><button class="btn sm" id="cl-copysql2">📋 Copy setup script</button></li><li><a class="btn sm" href="${sqlNew}" target="_blank" rel="noopener">🧾 Open Supabase SQL Editor</a> → paste (Ctrl+V) → <b>Run</b> (your data is not touched).</li><li><button class="btn sm" id="cl-sqldone">✔ Done</button></li></ol></div>` : ''}
      <div class="card"><button class="btn primary" id="cl-sync">⟳ Sync now</button> <button class="btn" id="cl-relink">🔑 Update token / link code</button>
        ${st.renumbered.length ? `<div class="warnbox" style="margin-top:10px">Numbers changed because two devices issued the same number at the same moment: ${st.renumbered.map(r => esc(r.from + ' → ' + r.to)).join(', ')}</div>` : ''}</div>
      ${admin ? `<div class="card"><div class="card-head"><h3>🛡️ Security check</h3><div class="spacer"></div><a class="btn primary" href="#/security">▶ Run the security check</a></div>
        <p class="small" style="margin:0">Audits RLS, keys, ownership and limits of the ${st.kind === 'github' ? 'GitHub repository' : 'Supabase project'} – read-only. ${Security.lastLine()}</p></div>
      <div class="card"><h3>🔗 ${st.kind === 'github' ? 'GitHub' : 'Supabase'} links</h3><div class="toolbar" style="flex-wrap:wrap;gap:8px">${links}</div>
        <p class="small muted">Sign in with the account that created it. ${st.kind === 'github' ? 'The token expires – renew it on GitHub, then use “🔑 Update token / link code” above.' : 'If the cloud shows “Offline” for everyone, open the project: a free project that was not used for a week is paused – click <b>Restore project</b> there and wait a few minutes. Nothing is lost.'}</p></div>
      <div class="card"><h3>📲 Add another device</h3>
        <p>On the other computer / phone open the app → on the sign-in screen tap <b>“Connect this device to the trust's cloud”</b> → paste the <b>device link code</b> → then sign in with that person's own user ID and password.</p>
        <button class="btn" id="cl-code">Show device link code</button>
        <p class="small muted">Share the link code only with trust devices (it allows downloading the encrypted data; it still needs a user ID and password to open). Add users under <a href="#/users">Users</a> – they appear on all devices.</p></div>
      <div class="card"><h3>When the internet is down</h3>
        <label style="font-weight:400;display:flex;gap:8px;align-items:flex-start"><input type="checkbox" id="cl-off" style="width:auto;margin-top:3px" ${s.cloudAllowOffline ? 'checked' : ''}> <span><b>Allow issuing receipts / bookings while offline</b><br><span class="small muted">Off (recommended): a receipt is numbered only after checking the cloud, so two devices can never print the same number. On: work continues offline, but if another device used the same number meanwhile, this device's receipt gets the next free number when it syncs (shown in the Audit Log).</span></span></label></div>
      <div class="card"><h3>Disconnect this device</h3><p class="small">Stops syncing on this device only. Its data stays here; the cloud and the other devices are not affected.</p><button class="btn danger" id="cl-disc">Disconnect this device</button></div>`
        : '<p class="small muted">Only the administrator can add devices or change cloud settings.</p>'}`;
    $('#cl-copysql2') && ($('#cl-copysql2').onclick = async () => { try { const t = await (await fetch('supabase/setup.sql', { cache: 'no-store' })).text(); await navigator.clipboard.writeText(t); toast('Copied – paste it in the Supabase SQL editor and click Run', 'ok'); } catch (e) { window.open('supabase/setup.sql', '_blank'); } });
    $('#cl-sqldone') && ($('#cl-sqldone').onclick = async () => { s.supaScript2 = true; s.supaScript3 = true; await Store.commit('CLOUD_SCRIPT_V3', 'Supabase script updated to version 3'); location.hash = '#/security'; });
    $('#cl-sync').onclick = async () => { try { const r = await C().sync({ force: true }); toast(r.applied || r.pushed ? 'Synced' : 'Already up to date', 'ok'); } catch (e) { toast(e.message, 'bad'); } App.route(); };
    $('#cl-code') && ($('#cl-code').onclick = showCode);
    $('#cl-relink').onclick = () => {
      const m = U.modal(`<h3>🔑 Update token / link code</h3>
        ${admin && st.kind === 'github' ? `<p class="small"><b>Administrator:</b> paste a <b>new GitHub token</b> (same repository) – this device switches to it, and the new device link code is shown for the other devices.</p>
          <form id="rl-tok"><label>New fine-grained token<input name="t" type="password" placeholder="github_pat_…" required></label><div class="row" style="justify-content:flex-end"><button class="btn primary">Use new token</button></div></form><hr>` : ''}
        <p class="small">Or paste the <b>new device link code</b> from the administrator. This device keeps its data and continues syncing.</p>
        <form id="rl-form"><label>Device link code<textarea name="code" rows="4" required style="font-family:monospace;font-size:12px"></textarea></label>
        <div class="row" style="justify-content:flex-end"><button class="btn primary">Update</button></div></form>`);
      const tf = $('#rl-tok'); if (tf) tf.onsubmit = async (e) => {
        e.preventDefault(); const t = e.target.t.value.trim();
        try { const cur = C().parseCode(C().linkCode()); await C().relink(Store.cloud.makeCode({ ...cur, t })); await Store.commit('CLOUD_TOKEN', 'GitHub token replaced'); m.close(); toast('New token in use', 'ok'); view(el); showCode(); }
        catch (er) { toast(er.message, 'bad'); }
      };
      $('#rl-form').onsubmit = async (e) => { e.preventDefault(); try { await C().relink(e.target.code.value); m.close(); toast('Updated – syncing again', 'ok'); view(el); } catch (er) { toast(er.message, 'bad'); } };
    };
    $('#cl-off') && ($('#cl-off').onchange = async (e) => { s.cloudAllowOffline = e.target.checked; await Store.commit('CLOUD_OFFLINE_RECEIPTS', e.target.checked ? 'allowed' : 'blocked'); toast('Saved', 'ok'); });
    $('#cl-disc') && ($('#cl-disc').onclick = async () => { if (!(await ask('Disconnect', 'Stop syncing on this device? Its data stays here; other devices keep syncing.', { danger: true, okText: 'Disconnect' }))) return; await C().disconnect(); toast('This device is no longer synced', 'ok'); view(el); });
  }

  function showCode() {
    const code = C().linkCode();
    U.modal(`<h3>Device link code</h3><p class="small">Paste this on the other device (sign-in screen → <b>Connect this device to the trust's cloud</b>). Send it to yourself on WhatsApp / email to move it to the phone. Keep it within the trust.</p>
      <textarea id="lc-code" rows="5" readonly style="font-family:monospace;font-size:12px;word-break:break-all">${esc(code)}</textarea>
      <div class="row" style="justify-content:flex-end;flex-wrap:wrap"><a class="btn" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(code)}">WhatsApp</a><button class="btn primary" id="lc-copy">📋 Copy</button></div>`);
    $('#lc-copy').onclick = async () => { try { await navigator.clipboard.writeText(code); toast('Copied', 'ok'); } catch (e) { $('#lc-code').select(); document.execCommand('copy'); toast('Copied', 'ok'); } };
  }

  /** sign-in screen: join this device to the cloud */
  function joinDialog() {
    const m = U.modal(`<h3>☁️ Connect this device to the trust's cloud</h3>
      <p class="small">Paste the <b>device link code</b> from the administrator (Cloud Sync → Show device link code). The trust's data is downloaded to this device; then sign in with your own user ID and password.</p>
      <form id="jn-form"><label>Device link code<textarea name="code" rows="4" required placeholder="SGSMT1.…" style="font-family:monospace;font-size:12px"></textarea></label>
      <p class="small muted">Any data already on this device is replaced by the cloud copy. It is first saved to your Downloads folder as an SGSMT-safety-…sgsmt file, so nothing is lost.</p>
      <div class="row" style="justify-content:flex-end"><button class="btn primary">Connect</button></div></form>`);
    $('#jn-form').onsubmit = async (e) => {
      e.preventDefault(); const b = e.target.querySelector('button'); b.disabled = true; b.textContent = 'Downloading…';
      try {
        if (Store.unsynced()) throw new Error(`This device has ${Store.unsynced()} change(s) that are not in the cloud yet. Sign in with the internet on so they upload first, then connect again.`);
        await Store.safetyDownload('before-connect');
        const r = await Store.cloud.join(e.target.code.value);
        m.close(); alert(`Connected. ${r.users} user(s) downloaded from the cloud${r.updatedAt ? ' (last saved ' + new Date(r.updatedAt).toLocaleString('en-IN') + (r.by ? ' by ' + r.by : '') + ')' : ''}. Now sign in with your user ID and password.`);
        location.reload();
      } catch (er) { toast(er.message, 'bad'); b.disabled = false; b.textContent = 'Connect'; }
    };
  }


  /** direct links to the trust's own Supabase project (from https://<ref>.supabase.co) or GitHub repository */
  function cloudLinks(st = C().status) {
    const ref = st.kind === 'supabase' ? ((st.url || '').match(/^https:\/\/([a-z0-9]+)\.supabase\.(co|in)/i) || [])[1] : '';
    const supa = ref ? 'https://supabase.com/dashboard/project/' + ref : 'https://supabase.com/dashboard/projects';
    const sqlNew = ref ? supa + '/sql/new' : supa;
    const a = (href, label) => `<a class="btn" href="${esc(href)}" target="_blank" rel="noopener">${label}</a>`;
    const html = st.kind === 'github'
      ? a('https://' + st.url, '🐙 Open the GitHub repository') + ' ' + a('https://' + st.url + '/commits', '📜 Save history') + ' ' + a('https://github.com/settings/personal-access-tokens', '🔑 GitHub tokens')
      : a(supa, ref ? '🟢 Open our Supabase project' : '🟢 Supabase – all projects') + ' ' + a(sqlNew, '🧾 Supabase SQL Editor') + ' ' + a('https://supabase.com/dashboard/org/_/usage', '📊 Space used (free limit 500 MB)');
    return { kind: st.kind, ref, supa, sqlNew, html };
  }

  /** small card for the administrator's Dashboard: the cloud in use, its links, and where the rest are */
  function dashboardCard() {
    if (!Store.session || Store.session.role !== 'admin') return '';
    const st = C().status, L = cloudLinks(st), name = st.kind === 'github' ? '🐙 GitHub' : '🟢 Supabase';
    const state = st.state === 'ok' ? '<span class="badge ok">✔ in sync</span>' : st.state === 'syncing' ? '<span class="badge">⟳ syncing</span>' : '<span class="badge warn">⚠ offline</span>';
    return st.kind
      ? `<div class="card" id="dash-cloud"><div class="card-head"><h3>🔗 Cloud links – ${name}</h3> ${state}<div class="spacer"></div><a href="#/cloud">☁️ Cloud Sync →</a></div>
          <div class="toolbar" style="flex-wrap:wrap;gap:8px">${L.html} <a class="btn" href="#/security">🛡️ Security check</a> ${Security.dashLine()}</div>
          <p class="small muted" style="margin-bottom:0">Only the administrator sees this. What each link is for, and the ${st.kind === 'github' ? 'Supabase' : 'GitHub'} links: <a href="#/help?s=cloud">❓ Help → Cloud Sync</a>.</p></div>`
      : `<div class="card" id="dash-cloud"><div class="card-head"><h3>🔗 Cloud links</h3> <span class="badge warn">not connected</span><div class="spacer"></div><a href="#/cloud">☁️ Connect on Cloud Sync →</a></div>
          <p class="small" style="margin-bottom:0">This device keeps the data only in this browser. Connect Supabase or a private GitHub repository so all devices share the same data – the set-up links are in <a href="#/help?s=cloud">❓ Help → Cloud Sync</a>.</p></div>`;
  }
  return { view, joinDialog, showCode, cloudLinks, dashboardCard };
})();
