/*
 * 🏛️ Trustees – the register of the trust's trustees: designation, address, email, mobile, PAN and Aadhaar.
 * Stored with the rest of the (encrypted) data and synced to every device. The administrator adds / edits;
 * the accountant can view (needed for audit, 10B / ITR filings). Aadhaar numbers are always shown masked
 * (XXXX XXXX 1234); only the administrator can reveal one, and every reveal / change is in the Audit Log.
 */
'use strict';
const Trustees = (() => {
  const { $, $$, esc, fmtDate, toast, ask, modal, formData, today } = U;
  const db = () => Store.db;
  const list = () => (db().trustees = db().trustees || []);
  const isAdmin = () => App.can('users');
  // designations are configured by the administrator (🏷 Designations); the order here is the order of the register and printed list
  const desig = () => db().settings.trusteeDesignations;
  const retiredDesig = () => (db().settings.retiredDesignations = db().settings.retiredDesignations || []);
  const rank = (d) => { const i = desig().indexOf(d); return i < 0 ? 999 : i; };
  /** designations offered on the form: those in use, plus the trustee's own one even if retired */
  const offered = (keep) => desig().filter(d => !retiredDesig().includes(d) || d === keep);
  const holders = (d) => list().filter(t => t.designation === d);

  // Aadhaar: 12 digits, does not start with 0 or 1, Verhoeff check digit
  const VD = [[0,1,2,3,4,5,6,7,8,9],[1,2,3,4,0,6,7,8,9,5],[2,3,4,0,1,7,8,9,5,6],[3,4,0,1,2,8,9,5,6,7],[4,0,1,2,3,9,5,6,7,8],[5,9,8,7,6,0,4,3,2,1],[6,5,9,8,7,1,0,4,3,2],[7,6,5,9,8,2,1,0,4,3],[8,7,6,5,9,3,2,1,0,4],[9,8,7,6,5,4,3,2,1,0]];
  const VP = [[0,1,2,3,4,5,6,7,8,9],[1,5,7,6,2,8,3,0,9,4],[5,8,0,3,7,9,6,1,4,2],[8,9,1,6,0,4,3,5,2,7],[9,4,5,3,1,2,6,8,7,0],[4,2,8,6,5,7,3,9,0,1],[2,7,9,3,8,0,6,4,1,5],[7,0,4,6,9,1,3,2,5,8]];
  const aadhaarDigits = (s) => String(s || '').replace(/\D/g, '');
  function isAadhaar(s) {
    const d = aadhaarDigits(s); if (!/^[2-9]\d{11}$/.test(d)) return false;
    let c = 0; d.split('').reverse().forEach((ch, i) => { c = VD[c][VP[i % 8][+ch]]; }); return c === 0;
  }
  const fmtAadhaar = (s) => aadhaarDigits(s).replace(/(\d{4})(?=\d)/g, '$1 ');
  const maskAadhaar = (s) => { const d = aadhaarDigits(s); return d ? 'XXXX XXXX ' + d.slice(-4) : ''; };
  const active = (t) => !t.dateLeft || t.dateLeft > today();

  function denied(el) { el.innerHTML = '<div class="card"><h2>Not allowed</h2><p>Your role does not have access to this screen.</p></div>'; }

  function view(el) {
    if (!isAdmin() && !App.can('accounts')) return denied(el);
    let showFormer = false;
    const draw = () => {
      const all = list().slice().sort((a, b) => (active(b) - active(a)) || (rank(a.designation) - rank(b.designation)) || a.name.localeCompare(b.name));
      const rows = all.filter(t => showFormer || active(t));
      const cur = all.filter(active).length, former = all.length - cur;
      el.innerHTML = `<div class="card-head"><h2>🏛️ Trustees</h2><span class="muted">${cur} current${former ? ` · ${former} former` : ''}</span><div class="spacer"></div>
          <button class="btn" id="tr-csv">⬇ Excel (CSV)</button> <button class="btn" id="tr-print">🖨 Print list</button> ${isAdmin() ? '<button class="btn" id="tr-desig">🏷 Designations</button> <button class="btn primary" id="tr-add">+ Add trustee</button>' : ''}</div>
        <div class="card"><p class="small muted" style="margin:0">The trust's register of trustees, used for the trust deed, bank mandates, audit and Income Tax filings (Form 10A / 10AB, 10B, ITR-7). Kept encrypted with the trust's data and synced to every device. Aadhaar numbers are shown masked; ${isAdmin() ? 'click 👁 to see one (recorded in the Audit Log)' : 'only the administrator can see a full number'}.</p>
          ${former ? `<label class="chk" style="margin:10px 0 0"><input type="checkbox" id="tr-former" ${showFormer ? 'checked' : ''}> Show former trustees too</label>` : ''}</div>
        <div class="card"><div class="table-wrap"><table class="tr-table"><thead><tr><th>#</th><th>Trustee</th><th>Contact</th><th>Address</th><th>PAN</th><th>Aadhaar</th><th>Since</th>${isAdmin() ? '<th></th>' : ''}</tr></thead><tbody>
          ${rows.map((t, i) => `<tr class="${active(t) ? '' : 'void'}"><td>${i + 1}</td>
            <td><b>${esc(t.name)}</b>${t.designation ? `<br><span class="tr-desig">${esc(t.designation)}</span>` : ''}${t.relation ? `<br><span class="small muted">Father's / Husband's name: ${esc(t.relation)}</span>` : ''}${t.signatory === 'yes' || !active(t) ? `<br>${t.signatory === 'yes' ? '<span class="badge ok">bank signatory</span> ' : ''}${active(t) ? '' : `<span class="badge">former, left ${esc(fmtDate(t.dateLeft))}</span>`}` : ''}</td>
            <td class="nowrap">${t.mobile ? `<a href="tel:${esc(t.mobile)}">${esc(t.mobile)}</a>` : ''}${t.email ? `<br><a href="mailto:${esc(t.email)}" class="small">${esc(t.email)}</a>` : ''}</td>
            <td class="small" style="max-width:260px">${esc(t.address || '')}</td>
            <td class="nowrap mono">${esc(t.pan || '')}</td>
            <td class="nowrap mono"><span data-aad="${t.id}">${esc(maskAadhaar(t.aadhaar))}</span>${t.aadhaar && isAdmin() ? ` <button class="btn sm ghost" data-show="${t.id}" title="Show the full number (recorded in the Audit Log)">👁</button>` : ''}</td>
            <td class="nowrap small">${t.dateJoined ? esc(fmtDate(t.dateJoined)) : ''}</td>
            ${isAdmin() ? `<td class="nowrap"><button class="btn sm" data-edit="${t.id}">Edit</button></td>` : ''}</tr>`).join('') || `<tr><td colspan="8" class="muted">No trustees yet.${isAdmin() ? ' Click <b>+ Add trustee</b>.' : ''}</td></tr>`}
        </tbody></table></div></div>`;
      $('#tr-former') && ($('#tr-former').onchange = (e) => { showFormer = e.target.checked; draw(); });
      $('#tr-add') && ($('#tr-add').onclick = () => edit(null, draw));
      $('#tr-desig') && ($('#tr-desig').onclick = () => designations(draw));
      $$('[data-edit]', el).forEach(b => b.onclick = () => edit(list().find(t => t.id === b.dataset.edit), draw));
      $$('[data-show]', el).forEach(b => b.onclick = async () => {
        const t = list().find(x => x.id === b.dataset.show), span = el.querySelector(`[data-aad="${t.id}"]`);
        if (span.dataset.open) { span.textContent = maskAadhaar(t.aadhaar); delete span.dataset.open; b.textContent = '👁'; return; }
        span.textContent = fmtAadhaar(t.aadhaar); span.dataset.open = 1; b.textContent = '🙈';
        await Store.commit('TRUSTEE_AADHAAR_VIEW', `Aadhaar of ${t.name} shown`);
        setTimeout(() => { if (span.isConnected && span.dataset.open) { span.textContent = maskAadhaar(t.aadhaar); delete span.dataset.open; b.textContent = '👁'; } }, 30000);
      });
      $('#tr-print').onclick = () => output('print', rows);
      $('#tr-csv').onclick = () => output('csv', rows);
    };
    draw();
  }

  /** print / CSV: Aadhaar masked unless the administrator asks for the full number */
  async function output(kind, rows) {
    let full = false;
    if (isAdmin() && rows.some(t => t.aadhaar)) full = await ask(kind === 'csv' ? 'Full Aadhaar numbers in the file?' : 'Full Aadhaar numbers on the printout?', 'Choose <b>Yes</b> only when the full number is required (e.g. a filing with the CA). The file / printout must then be kept safely. <b>No</b> shows XXXX XXXX 1234.');
    const aad = (t) => full ? fmtAadhaar(t.aadhaar) : maskAadhaar(t.aadhaar);
    const cols = ['No.', 'Name', 'Designation', "Father's / Husband's name", 'Address', 'Mobile', 'Email', 'PAN', 'Aadhaar', 'Date joined', 'Date left', 'Bank signatory'];
    const data = rows.map((t, i) => [i + 1, t.name, t.designation || '', t.relation || '', t.address || '', t.mobile || '', t.email || '', t.pan || '', aad(t), t.dateJoined ? fmtDate(t.dateJoined) : '', t.dateLeft ? fmtDate(t.dateLeft) : '', t.signatory === 'yes' ? 'Yes' : '']);
    await Store.commit('TRUSTEES_EXPORT', `${kind === 'csv' ? 'CSV' : 'Printed list'} of ${rows.length} trustee(s), Aadhaar ${full ? 'FULL' : 'masked'}`);
    if (kind === 'csv') return U.download(`Trustees_${today()}.csv`, U.toCSV([cols, ...data]));
    const s = db().settings, a = $('#print-area'); a.className = 'report';
    a.innerHTML = `<h2>${esc(s.trustName)} ${esc(s.regdSuffix || '')}</h2><div>${esc(s.address || '')} · Regd. No. ${esc(s.regdNo || '')}</div><h3>List of Trustees as on ${esc(fmtDate(today()))}</h3>
      <table><thead><tr>${cols.filter(c => c !== 'Date left' || rows.some(t => t.dateLeft)).map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${data.map(r => `<tr>${r.filter((_, i) => cols[i] !== 'Date left' || rows.some(t => t.dateLeft)).map(v => `<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>
      <p style="margin-top:28px">Certified true list.</p><div style="display:flex;justify-content:space-between;margin-top:46px"><div>Date: ${esc(fmtDate(today()))}</div><div style="text-align:center;border-top:1px solid #000;padding-top:4px;min-width:60mm">Secretary / Managing Trustee</div></div>`;
    window.print();
  }

  function edit(t, done) {
    if (!isAdmin()) return toast('Only the administrator can change the list of trustees.', 'bad');
    const x = t || {};
    const f = (n, l, a = '') => `<label>${l}<input name="${n}" value="${esc(x[n] || '')}" ${a}></label>`;
    const m = modal(`<h3>${t ? 'Edit trustee' : 'Add trustee'}</h3>
      <form id="tr-form" autocomplete="off">
        <div class="grid g2">${f('name', 'Full name *', 'required maxlength="80"')}
          <label>Designation<select name="designation">${(() => { const cur = x.designation || (offered().includes('Trustee') ? 'Trustee' : offered()[0]); const opts = offered(cur); if (cur && !opts.includes(cur)) opts.push(cur); return opts.map(d => `<option value="${esc(d)}" ${d === cur ? 'selected' : ''}>${esc(d)}${retiredDesig().includes(d) ? ' (retired)' : ''}</option>`).join(''); })()}</select></label></div>
        ${f('relation', "Father's / Husband's name", 'maxlength="80" placeholder="as in PAN / trust deed"')}
        <label>Address<textarea name="address" rows="2" maxlength="300">${esc(x.address || '')}</textarea></label>
        <div class="grid g2">${f('mobile', 'Mobile', 'inputmode="numeric" maxlength="14" placeholder="10-digit mobile"')}${f('email', 'Email', 'type="email" maxlength="100"')}</div>
        <div class="grid g2">${f('pan', 'PAN', 'maxlength="10" style="text-transform:uppercase" placeholder="ABCDE1234F"')}
          <label>Aadhaar number<input name="aadhaar" value="${esc(fmtAadhaar(x.aadhaar))}" inputmode="numeric" maxlength="14" placeholder="1234 5678 9012" autocomplete="off"></label></div>
        <div class="grid g3">${f('dateJoined', 'Trustee since', 'type="date"')}${f('dateLeft', 'Ceased to be trustee on', 'type="date"')}
          <label>Bank signatory<select name="signatory"><option value="">No</option><option value="yes" ${x.signatory === 'yes' ? 'selected' : ''}>Yes</option></select></label></div>
        <p class="small muted">Aadhaar is stored encrypted and always shown masked. Collect it only with the trustee's consent, for the trust's legal / tax records.</p>
        <p class="error" id="tr-err"></p>
        <div class="row" style="justify-content:space-between">${t ? '<button type="button" class="btn danger" id="tr-del">Delete</button>' : '<span></span>'}<button class="btn primary">${t ? 'Save changes' : 'Add trustee'}</button></div>
      </form>`);
    const form = $('#tr-form'), err = (s) => { $('#tr-err').textContent = s; };
    form.aadhaar.oninput = (e) => { const p = e.target.selectionStart, before = e.target.value.length; e.target.value = fmtAadhaar(e.target.value).slice(0, 14); try { e.target.setSelectionRange(p + e.target.value.length - before, p + e.target.value.length - before); } catch (er) { /* */ } };
    form.onsubmit = async (e) => {
      e.preventDefault(); const v = formData(form);
      v.name = U.titleCase(v.name); v.relation = v.relation ? U.titleCase(v.relation) : '';
      v.pan = String(v.pan || '').toUpperCase(); v.aadhaar = aadhaarDigits(v.aadhaar); v.mobile = v.mobile ? U.cleanMobile(v.mobile) : '';
      if (!v.name) return err('Enter the name.');
      if (v.mobile && !U.isMobile(v.mobile)) return err('Mobile should be a 10-digit Indian mobile number.');
      if (!U.isEmail(v.email)) return err('The email address does not look right.');
      if (!U.isPAN(v.pan)) return err('PAN should look like ABCDE1234F.');
      if (v.pan && v.pan[3] !== 'P' && form.dataset.panOk !== v.pan) { form.dataset.panOk = v.pan; return err(`The 4th letter of a person's PAN is “P”; this one has “${v.pan[3]}”. Check it – or press Save again to keep it.`); }
      if (v.aadhaar && !isAadhaar(v.aadhaar)) return err('This is not a valid Aadhaar number (12 digits, check digit does not match) – please check it.');
      if (v.dateJoined && v.dateLeft && v.dateLeft < v.dateJoined) return err('“Ceased on” is before “Trustee since”.');
      const dup = list().find(o => o.id !== x.id && ((v.pan && o.pan === v.pan) || (v.aadhaar && o.aadhaar === v.aadhaar)));
      if (dup) return err(`The same ${dup.pan === v.pan ? 'PAN' : 'Aadhaar'} is already entered for ${dup.name}.`);
      if (t) {
        const changed = Object.keys(v).filter(k => String(t[k] || '') !== String(v[k] || '')).map(k => k === 'aadhaar' ? 'Aadhaar' : k);
        if (!changed.length) { m.close(); return; }
        Object.assign(t, v, { updatedAt: Date.now(), updatedBy: Store.session.username });
        await Store.commit('TRUSTEE_EDIT', `${t.name}: ${changed.join(', ')} changed`);
      } else {
        list().push({ id: U.uid(), ...v, createdAt: Date.now(), createdBy: Store.session.username });
        await Store.commit('TRUSTEE_ADD', `${v.name} (${v.designation}) added`);
      }
      m.close(); toast('Saved', 'ok'); done();
    };
    $('#tr-del') && ($('#tr-del').onclick = async () => {
      if (!(await ask('Delete this trustee?', `Delete <b>${esc(t.name)}</b> from the register? If the person has stepped down, use <b>Ceased to be trustee on</b> instead – that keeps the history.`))) return;
      db().trustees = list().filter(o => o.id !== t.id);
      await Store.commit('TRUSTEE_DELETE', `${t.name} (${t.designation}) deleted from the register`);
      m.close(); toast('Deleted', 'ok'); done();
    });
  }

  /** 🏷 Designations – the administrator adds, renames, re-orders and retires the designations offered for trustees */
  function designations(done) {
    if (!isAdmin()) return toast('Only the administrator can change the designations.', 'bad');
    let m;
    const save = async (action, details) => { await Store.commit(action, details); toast('Saved', 'ok'); draw(); done(); };
    const draw = () => {
      const L = desig(), r = retiredDesig();
      // the app has one dialog: ask() (rename / delete) replaces this window, so it is re-opened after every step
      m = modal(`<h3>🏷 Trustee designations</h3>
        <p class="small">These are offered when adding or editing a trustee, and set the order of the register and the printed list. <b>Rename</b> changes every trustee who holds it. <b>Retire</b> hides it for new entries; trustees who hold it keep it. A designation can be deleted only when no trustee (current or former) holds it.</p>
        <form id="dg-add" class="row" autocomplete="off"><input name="name" maxlength="60" placeholder="New designation, e.g. Patron or Executive Member" style="flex:1"><button class="btn primary">+ Add</button></form>
        <div class="table-wrap"><table><thead><tr><th>Order</th><th>Designation</th><th class="num">Trustees</th><th>Status</th><th></th></tr></thead><tbody id="dg-rows">
        ${L.map((d, i) => { const n = holders(d).length, off = r.includes(d);
          return `<tr class="${off ? 'void' : ''}"><td class="nowrap"><button class="btn sm" data-up="${i}" ${i ? '' : 'disabled'} title="Move up">↑</button><button class="btn sm" data-down="${i}" ${i < L.length - 1 ? '' : 'disabled'} title="Move down">↓</button></td>
            <td><b>${esc(d)}</b></td><td class="num">${n}</td><td>${off ? '<span class="badge">retired</span>' : '<span class="badge ok">in use</span>'}</td>
            <td class="nowrap"><button class="btn sm" data-ren="${i}">Rename</button> <button class="btn sm" data-ret="${i}">${off ? 'Restore' : 'Retire'}</button>${n ? '' : ` <button class="btn sm danger" data-del="${i}">Delete</button>`}</td></tr>`; }).join('')}
        </tbody></table></div>
        <div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn" id="dg-close">Close</button></div>`, { wide: true });
      $('#dg-close').onclick = () => m.close();
      $('#dg-add').onsubmit = async (e) => {
        e.preventDefault(); const name = e.target.name.value.trim().replace(/\s+/g, ' ');
        if (name.length < 2) return toast('Type the designation.', 'bad');
        const same = L.find(d => d.toLowerCase() === name.toLowerCase()); if (same) return toast(`“${same}” is already in the list.`, 'bad');
        L.push(name); await save('DESIGNATION_ADD', `Trustee designation “${name}” added`);
      };
      $('#dg-rows').onclick = async (e) => {
        const d = e.target.dataset; if (!Object.keys(d).length) return;
        if (d.up || d.down) { const i = +(d.up || d.down), j = i + (d.up ? -1 : 1); [L[i], L[j]] = [L[j], L[i]]; return save('DESIGNATION_ORDER', `Trustee designation “${L[j]}” moved ${d.up ? 'up' : 'down'}`); }
        if (d.ret) { const x = L[+d.ret], ri = r.indexOf(x);
          if (ri >= 0) { r.splice(ri, 1); return save('DESIGNATION_RESTORE', `Trustee designation “${x}” restored`); }
          if (L.filter(y => !r.includes(y)).length <= 1) return toast('Keep at least one designation in use.', 'bad');
          r.push(x); return save('DESIGNATION_RETIRE', `Trustee designation “${x}” retired`); }
        if (d.del) { const x = L[+d.del];
          if (holders(x).length) return toast('A trustee holds this designation – rename or retire it instead.', 'bad');
          if (L.length <= 1) return toast('Keep at least one designation.', 'bad');
          if (!(await ask('Delete designation', `Delete <b>${esc(x)}</b>? No trustee holds it.`, { danger: true, okText: 'Delete' }))) return draw();
          L.splice(+d.del, 1); const ri = r.indexOf(x); if (ri >= 0) r.splice(ri, 1); return save('DESIGNATION_DELETE', `Trustee designation “${x}” deleted`); }
        if (d.ren) {
          const x = L[+d.ren], n = holders(x).length;
          const name = await ask('Rename designation', `New name for <b>${esc(x)}</b>${n ? ` – the ${n} trustee${n === 1 ? '' : 's'} holding it will show the new name` : ''}.`, { input: 'New name', okText: 'Rename' });
          if (!name) return draw(); const nn = String(name).trim().replace(/\s+/g, ' ');
          if (nn === x) return draw();
          if (L.some(y => y !== x && y.toLowerCase() === nn.toLowerCase())) { toast(`“${nn}” already exists.`, 'bad'); return draw(); }
          const who = holders(x); for (const t of who) Object.assign(t, { designation: nn, updatedAt: Date.now(), updatedBy: Store.session.username });
          L[+d.ren] = nn; const ri = r.indexOf(x); if (ri >= 0) r[ri] = nn;
          return save('DESIGNATION_RENAME', `Trustee designation “${x}” → “${nn}” (${who.length} trustee${who.length === 1 ? '' : 's'} updated)`);
        }
      };
    };
    draw();
  }

  return { view, isAadhaar, maskAadhaar };
})();
