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
        <p class="small">The cloud keeps only an <b>encrypted</b> copy. Supabase (or anyone else) cannot read donors, amounts or accounts – the key is unlocked only by your users' passwords on your own devices. Each device also keeps working on its own copy, so a short internet cut does not stop work.</p></div>
        ${admin ? `<div class="card"><h3>One-time setup (about 10 minutes)</h3><ol class="steps">
          <li>Open <a href="https://supabase.com/dashboard" target="_blank" rel="noopener">supabase.com</a> → <b>Sign up</b> (free; Google / GitHub / email).</li>
          <li><b>New project</b> → Name: <code>mandir-trust</code> · Region: <b>South Asia (Mumbai)</b> · set a database password and keep it safe → <b>Create new project</b> (wait ~2 minutes).</li>
          <li>Left menu <b>SQL Editor</b> → <b>New query</b> → <button class="btn sm" id="cl-copysql">📋 Copy setup script</button> → paste → <b>Run</b>. It should say <i>Success. No rows returned</i>.</li>
          <li>Left menu <b>Project Settings → API Keys</b> (or <b>Data API</b>): copy the <b>Project URL</b> (https://….supabase.co) and the <b>anon / publishable</b> key (never the <i>service_role / secret</i> key).</li>
          <li>Paste both below and click <b>Connect</b>. This device's data is uploaded (encrypted) and you get a <b>device link code</b> for the other devices.</li></ol>
          <form id="cl-form" autocomplete="off"><div class="grid g2"><label>Project URL<input name="u" placeholder="https://abcdefghijkl.supabase.co" required></label>
          <label>anon / publishable key<input name="k" placeholder="sb_publishable_… or eyJhbGciOi…" required></label></div>
          <div class="row" style="justify-content:flex-end"><button class="btn primary">☁️ Connect &amp; upload this device's data</button></div></form>
          <p class="small muted">Connect from the device that has the <b>complete, latest data</b> (usually the main counter computer). Other devices then join with the link code – their own local data is replaced by the cloud copy.</p></div>`
        : '<div class="card"><p>Ask the administrator to connect the cloud. Then, on this device, sign out and use <b>“Connect this device to the trust\'s cloud”</b> on the sign-in screen with the link code.</p></div>'}`;
      $('#cl-copysql') && ($('#cl-copysql').onclick = async () => {
        try { const t = await (await fetch('supabase/setup.sql', { cache: 'no-store' })).text(); await navigator.clipboard.writeText(t); toast('Setup script copied – paste it in the Supabase SQL editor', 'ok'); }
        catch (e) { window.open('supabase/setup.sql', '_blank'); }
      });
      $('#cl-form') && ($('#cl-form').onsubmit = async (e) => {
        e.preventDefault(); const x = U.formData(e.target); const b = e.target.querySelector('button'); b.disabled = true; b.textContent = 'Connecting…';
        try { await C().connect(x.u, x.k); App.startPolling(); toast('Connected – the data is now in the cloud', 'ok'); view(el); showCode(); }
        catch (er) { toast(er.message, 'bad'); b.disabled = false; b.textContent = '☁️ Connect & upload this device\'s data'; }
      });
      return;
    }
    const s = Store.db.settings;
    el.innerHTML = `<h2>☁️ Cloud Sync</h2>
      <div class="kpis">
        <div class="kpi ${st.state === 'ok' ? 'good' : st.state === 'syncing' ? '' : 'alert'}"><div class="label">Status</div><div class="value">${st.state === 'ok' ? '✔ In sync' : st.state === 'syncing' ? '⟳ Syncing…' : '⚠ Offline'}</div><div class="sub">${esc(st.error || 'All devices share the same data')}</div></div>
        <div class="kpi"><div class="label">Last synced</div><div class="value" style="font-size:20px">${esc(ago(st.at))}</div><div class="sub">checks every 20 seconds while the app is open</div></div>
        <div class="kpi ${st.pending ? 'alert' : 'good'}"><div class="label">Changes waiting to upload</div><div class="value">${st.pending}</div><div class="sub">${st.pending ? 'will upload when the internet is back' : 'nothing pending'}</div></div>
        <div class="kpi"><div class="label">Cloud version</div><div class="value">${st.rev}</div><div class="sub small">${esc(st.url.replace(/^https:\/\//, ''))}</div></div></div>
      <div class="card"><button class="btn primary" id="cl-sync">⟳ Sync now</button>
        ${st.renumbered.length ? `<div class="warnbox" style="margin-top:10px">Numbers changed because two devices issued the same number at the same moment: ${st.renumbered.map(r => esc(r.from + ' → ' + r.to)).join(', ')}</div>` : ''}</div>
      ${admin ? `<div class="card"><h3>📲 Add another device</h3>
        <p>On the other computer / phone open the app → on the sign-in screen tap <b>“Connect this device to the trust's cloud”</b> → paste the <b>device link code</b> → then sign in with that person's own user ID and password.</p>
        <button class="btn" id="cl-code">Show device link code</button>
        <p class="small muted">Share the link code only with trust devices (it allows downloading the encrypted data; it still needs a user ID and password to open). Add users under <a href="#/users">Users</a> – they appear on all devices.</p></div>
      <div class="card"><h3>When the internet is down</h3>
        <label style="font-weight:400;display:flex;gap:8px;align-items:flex-start"><input type="checkbox" id="cl-off" style="width:auto;margin-top:3px" ${s.cloudAllowOffline ? 'checked' : ''}> <span><b>Allow issuing receipts / bookings while offline</b><br><span class="small muted">Off (recommended): a receipt is numbered only after checking the cloud, so two devices can never print the same number. On: work continues offline, but if another device used the same number meanwhile, this device's receipt gets the next free number when it syncs (shown in the Audit Log).</span></span></label></div>
      <div class="card"><h3>Disconnect this device</h3><p class="small">Stops syncing on this device only. Its data stays here; the cloud and the other devices are not affected.</p><button class="btn danger" id="cl-disc">Disconnect this device</button></div>`
        : '<p class="small muted">Only the administrator can add devices or change cloud settings.</p>'}`;
    $('#cl-sync').onclick = async () => { try { const r = await C().sync({ force: true }); toast(r.applied || r.pushed ? 'Synced' : 'Already up to date', 'ok'); } catch (e) { toast(e.message, 'bad'); } App.route(); };
    $('#cl-code') && ($('#cl-code').onclick = showCode);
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
      <p class="small muted">Any data already on this device is replaced by the cloud copy (a safety copy is kept).</p>
      <div class="row" style="justify-content:flex-end"><button class="btn primary">Connect</button></div></form>`);
    $('#jn-form').onsubmit = async (e) => {
      e.preventDefault(); const b = e.target.querySelector('button'); b.disabled = true; b.textContent = 'Downloading…';
      try {
        const r = await Store.cloud.join(e.target.code.value);
        m.close(); alert(`Connected. ${r.users} user(s) downloaded from the cloud${r.updatedAt ? ' (last saved ' + new Date(r.updatedAt).toLocaleString('en-IN') + (r.by ? ' by ' + r.by : '') + ')' : ''}. Now sign in with your user ID and password.`);
        location.reload();
      } catch (er) { toast(er.message, 'bad'); b.disabled = false; b.textContent = 'Connect'; }
    };
  }

  return { view, joinDialog, showCode };
})();
