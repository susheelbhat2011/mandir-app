/*
 * ❓ Help – how to run the software, written for the people who use it every day.
 * Sections are tagged with the roles they matter to; "Only what my role uses" hides the rest. Searchable and printable.
 */
'use strict';
const Help = (() => {
  const { $, esc } = U;
  const go = (route, label) => `<a href="#/${route}">${label}</a>`;
  const ALL = ['admin', 'accountant', 'cashier', 'viewer'], STAFF = ['admin', 'accountant', 'cashier'], ACC = ['admin', 'accountant'], ADM = ['admin'];

  const SECTIONS = [
    { id: 'start', icon: '🚀', title: 'Getting started – signing in and moving around', roles: ALL, body: `
      <ol>
        <li>Open the app: <b>https://susheelbhat2011.github.io/mandir-app/</b> (or the app icon – see below).</li>
        <li>Sign in with <b>your own user ID and password</b>. Never share it – every receipt, voucher and change is recorded under the name of the person signed in.</li>
        <li>At first sign-in you are asked to set your own password (at least 8 characters, with a letter and a number).</li>
        <li><b>Passcode:</b> the app offers a 6-digit passcode for quicker sign-in on your own phone / computer. Change it any time by clicking your name at the top, or <b>🔢 My sign-in / passcode</b> in the menu.</li>
        <li><b>App icon:</b> click <b>📲 Install app</b> at the top (or <b>📲 Install app icon</b> in the menu) to put the app on the desktop / home screen.</li>
        <li><b>Moving around:</b> use the menu on the left (on a phone, the ☰ button). Every screen has <b>← Back</b> and <b>🏠 Home</b> at the top.</li>
        <li>If you leave a half-filled form, the app asks before throwing away what you typed.</li>
        <li>The app signs you out by itself after some minutes without use (set in Settings). Always click <b>Sign out</b> when you leave a shared computer.</li>
      </ol>
      <p class="help-tip">💡 What you can see depends on your role. If a screen says <i>Not allowed</i>, ask the administrator.</p>` },

    { id: 'roles', icon: '👥', title: 'Who can do what (roles)', roles: ALL, body: `
      <table><tr><th>Role</th><th>Can do</th></tr>
        <tr><td><b>Cashier</b></td><td>Issue donation receipts, receipts from Paytm, payment vouchers, bookings; add devotees; see receipts and the dashboard. Can back-date only a few days (Settings).</td></tr>
        <tr><td><b>Accountant</b></td><td>Everything a cashier does, plus Accounts (income, expenses, cash ↔ bank), bank / Paytm tally, uploads, cancel receipts, cheque bounce, audit log, any date.</td></tr>
        <tr><td><b>Administrator</b></td><td>Everything, plus Settings, Users, report access, approvals, cloud sync, going live.</td></tr>
        <tr><td><b>Viewer</b></td><td>Looks at the dashboard, receipts and the reports allowed to them. Cannot change anything.</td></tr></table>
      <p>The administrator can also choose, for each user, which reports they may open (${go('users', 'Users')} → <b>Report access → Change</b>).</p>` },

    { id: 'donation', icon: '🙏', title: 'Issuing a donation receipt', roles: STAFF, body: `
      <ol>
        <li>Menu → ${go('donate', '🙏 New Donation')}.</li>
        <li>Type the donor's <b>mobile number</b> first. If the donor has given before, the name and address fill in by themselves – check them.</li>
        <li>For a new donor fill title, first and last name, address, and <b>PAN</b> (needed for 80G, and for cash above ₹2,000 the donor should give it).</li>
        <li>If the donor's WhatsApp is on a different number, enter it in <b>WhatsApp number</b> – the mobile on the receipt stays the same.</li>
        <li>Choose <b>On account of</b> (purpose). <b>Remarks</b> fills itself from the purpose – add any extra words after it (e.g. “in memory of …”). The whole remark prints on the receipt.</li>
        <li>Enter the <b>amount</b> and the <b>mode</b>:
          <ul><li><b>Cash / UPI / Card / Bank transfer</b> – add the UPI / UTR reference if there is one.</li>
          <li><b>Cheque / Demand Draft</b> – cheque number (the app warns if it is not 6 digits but lets you save), cheque date, bank (pick from the list; if the bank is not there choose <i>Other bank</i>, type it, and tick “add to list”) and branch.</li></ul></li>
        <li>Click <b>Save &amp; issue receipt</b>. The receipt gets the next number automatically – numbers can never repeat or be skipped.</li>
        <li>From the receipt window: <b>🖨 Print</b>, <b>WhatsApp (image)</b>, <b>Email (image)</b>, <b>⬇ Image</b>, or <b>📤 Send to another number / email</b>.</li>
      </ol>
      <p class="help-tip">💡 The app warns before saving a possible duplicate (same donor, same amount, same day). Read the message before clicking Yes.</p>` },

    { id: 'sending', icon: '📤', title: 'Sending receipts on WhatsApp / email', roles: STAFF, body: `
      <ul>
        <li><b>On a phone:</b> WhatsApp (image) opens the share sheet with the receipt picture – choose WhatsApp and the donor's chat.</li>
        <li><b>On a computer:</b> the receipt picture is copied and also downloaded, and the donor's WhatsApp chat opens – press <b>Ctrl+V</b> in the chat and send.</li>
        <li><b>Number not on WhatsApp?</b> Click <i>Not on WhatsApp?</i> and type the number to send to. The donor's record keeps the original mobile.</li>
        <li><b>Send to someone else</b> (family member, another email): <b>📤 Send to another number / email</b>.</li>
        <li>Every sending is logged: ${go('receipts', 'Receipts')} → <b>📤 Sent log</b> shows which receipt went to which number / email, by whom and when (can be downloaded).</li>
      </ul>` },

    { id: 'paytm', icon: '📲', title: 'Receipts for Paytm / UPI payments', roles: STAFF, body: `
      <ol>
        <li>In Paytm for Business: <b>Reports → Transactions → Download</b> (CSV or Excel).</li>
        <li>In the app: ${go('paytm', '📲 Receipts from Paytm')} → <b>⬆ Upload Paytm report</b>.</li>
        <li>Every payment without a receipt is listed. If the payer's mobile is known (from the report or a UPI ID like 98xxxxxxxx@ybl) and is already a devotee, the name is filled and the row is ticked.</li>
        <li>For the others type the name (and mobile if known) – the row ticks itself. Choose <b>On account of</b> (or set one for all).</li>
        <li>Click <b>Issue receipts</b> and confirm. Then <b>Print all</b> or send each on WhatsApp.</li>
      </ol>
      <p class="help-tip">💡 Uploading the same report again adds nothing – payments are never receipted twice. Payments from unknown payers can be left; the accountant posts them as “Paytm / UPI Donations”.</p>` },

    { id: 'receipts', icon: '🧾', title: 'Finding, reprinting and cancelling receipts', roles: ALL, body: `
      <ul>
        <li>${go('receipts', '🧾 Receipts')} – search by name, mobile or receipt number; click a receipt to see, reprint or resend it (a reprint is marked “duplicate”).</li>
        <li><b>Cancel</b> a wrong receipt (accountant / admin): click <b>Cancel</b> and give the reason. The receipt is never deleted – it stays as cancelled and its number is not reused. If there are two administrators, the cancellation waits for the other administrator's approval.</li>
        <li><b>Cheque bounced:</b> click <b>Bounced</b> on that receipt – it is removed from the income and marked on the receipt (also goes for approval).</li>
        <li>Pending cheques are shown on the dashboard and in Reports → <i>Pending cheques</i>.</li>
      </ul>` },

    { id: 'devotees', icon: '👥', title: 'Members / devotees', roles: STAFF, body: `
      <ul><li>${go('devotees', '👥 Members / Devotees')} lists everyone who has donated or been added. Search, edit details (address, PAN, email, WhatsApp number) or see a donor's full history.</li>
        <li>Editing or deleting a devotee goes for approval when there are two administrators.</li>
        <li>A whole list can be uploaded from Excel under ${go('import', '⬆️ Upload Data')} (accountant / admin).</li>
        <li>${go('mis', '👤 Donor MIS')} shows top donors, regular donors, donors who have stopped, etc.</li></ul>` },

    { id: 'bookings', icon: '📅', title: 'Puja / venue bookings', roles: STAFF, body: `
      <ol><li>${go('calendar', '📅 Booking Calendar')} shows which venue / puja slot is free on each day.</li>
        <li>Click a free slot (or <b>+ New booking</b>), choose venue / puja, date and slot, enter the devotee's mobile and details. The rate fills in from Settings; add-ons and discount can be added.</li>
        <li>Take the advance / payment: it is issued as a normal donation receipt linked to the booking (cheque fields and bank list work the same way).</li>
        <li>${go('bookings', '📋 Bookings')} lists all bookings with the amount paid and still due. Changing or cancelling a booking goes for approval when there are two administrators.</li></ol>
      <p class="help-tip">💡 Booking dues are on the dashboard and in Reports → <i>Booking dues</i>.</p>` },

    { id: 'expenses', icon: '💸', title: 'Paying an expense – payment vouchers', roles: STAFF, body: `
      <ol><li>${go('expenses', '💸 Expenses / Vouchers')}.</li>
        <li>Enter date, <b>head of expense</b>, amount, <b>paid by</b> (cash / bank / UPI / cheque), <b>paid to</b>, bill number and date, details, and the trustee who approved it.</li>
        <li>Click <b>Save &amp; print voucher</b>. The voucher gets the next number (PV/2026-27/0001 …) and prints with signature lines.</li>
        <li>Get it signed (prepared by, approved by, receiver – on a revenue stamp for cash above ₹5,000) and <b>staple the bill to it</b>. File vouchers in number order.</li></ol>
      <ul><li>The app warns when a cash payment is more than the cash in hand, when one cash payment is above ₹10,000 (not allowed as an expense under the Income Tax rules – pay by bank / UPI / cheque), and on a possible duplicate.</li>
        <li>A cashier's voucher above the approval limit (default ₹5,000) is counted only after an administrator approves it.</li></ul>` },

    { id: 'accounts', icon: '📒', title: 'Accounts – other income, cash deposits, bank & Paytm tally', roles: ACC, body: `
      <ul>
        <li>${go('accounts', '📒 Accounts')} shows every entry: receipts, vouchers and other entries, with cash in hand and bank balance on any date.</li>
        <li><b>+ Income</b> – income that is not a donation receipt (donation box opened, rent, bank interest, prasad sale …).</li>
        <li><b>⇄ Cash ↔ Bank</b> – whenever cash is deposited in the bank or withdrawn. <b>Always record deposits</b>, otherwise the cash in hand will look wrong.</li>
        <li><b>+ Expense voucher</b> opens the voucher screen.</li>
        <li>${go('heads', '🗂️ Heads of Account')} – add, re-order, rename, merge or retire expense and income heads. A retired head is not offered for new entries but stays in earlier reports; renaming changes the earlier entries too (rename / merge / delete: administrator).</li>
        <li>${go('reconcile', '🏦 Bank / Paytm Tally')} – upload the bank statement (Excel / CSV / PDF) or Paytm report each month; the app matches it with receipts and entries and lists what is missing.</li>
        <li>${go('categorise', '🏷️ Categorise Payments')} – tell the app what unclear bank entries are (one click per payee; it remembers).</li>
        <li>${go('audited', '📑 Audited Accounts')} – keep the audited figures of earlier years for comparison.</li>
        <li>A wrong entry is <b>voided</b> with a reason (never deleted); with two administrators it waits for approval.</li>
      </ul>` },

    { id: 'reports', icon: '📈', title: 'Reports – books of account and statements', roles: ALL, body: `
      <p>${go('reports', '📈 Reports')} → choose the report and the period → <b>Print</b> or <b>Export CSV</b> (opens in Excel).</p>
      <table><tr><th>Report</th><th>Use it for</th></tr>
        <tr><td>Income &amp; Expenditure (Profit &amp; Loss)</td><td>Income and expenses by head, and the surplus / deficit for the period.</td></tr>
        <tr><td>Cash Book – daily register</td><td>Opening cash, every cash receipt and payment, and the closing cash for each day. Check the closing figure against the cash actually in hand.</td></tr>
        <tr><td>Bank Book</td><td>The same for the bank account – tally it with the bank passbook / statement.</td></tr>
        <tr><td>Receipts &amp; Payments Account</td><td>Opening cash + bank, all receipts and payments by head, closing cash + bank – the statement the auditor asks for.</td></tr>
        <tr><td>Month-wise Income &amp; Expenditure</td><td>Each month's income, expenses and month-end balances.</td></tr>
        <tr><td>Head-wise ledger</td><td>All entries of each head (e.g. every Electricity payment).</td></tr>
        <tr><td>Payment voucher register</td><td>All vouchers in number order.</td></tr>
        <tr><td>Day book</td><td>Every entry in date order.</td></tr>
        <tr><td>Donations by purpose / mode, Daily collection</td><td>Collection summaries.</td></tr>
        <tr><td>Donor-wise summary (80G)</td><td>Donor, PAN and amount – for the yearly statement of donations and donor certificates.</td></tr>
        <tr><td>Booking dues, Pending cheques</td><td>What is still to be collected.</td></tr></table>
      <p class="help-tip">💡 The figures are right only if the <b>opening cash and bank balance</b> are entered in Settings and every deposit / withdrawal is recorded.</p>` },

    { id: 'yearend', icon: '📅', title: 'Year-end (31 March) and other reminders', roles: STAFF, body: `
      <ul>
        <li>From about a month before <b>31 March</b>, the dashboard, a message at sign-in and ${go('yearend', '📅 Year-end & Reminders')} show the cash in hand, the cash to keep on 31 March, and how much extra to <b>deposit in the bank</b> before the year closes. The accountant clicks <b>Record cash deposit in bank</b> once it is deposited.</li>
        <li>Other reminders: year-end closing (all bills entered, cheques cleared, bank and Paytm tallied, cash and donation boxes counted on 31 March), papers for the auditor in April, statement of donations and donor certificates (May), audit report and income tax return. <b>Confirm the due dates with the trust's CA every year.</b></li>
        <li>Click <b>✔ Mark done</b> when a task is finished. The administrator can change dates, notes and the cash limits on the same screen.</li>
        <li>The dashboard also warns when cash in hand is more than the limit set by the trust.</li>
      </ul>` },

    { id: 'approvals', icon: '✅', title: 'Approvals – no change without a second person', roles: ALL, body: `
      <p>Cancelling a receipt, cheque bounce, editing / deleting a devotee, changing / cancelling a booking, voiding an accounts entry, undoing an upload and big cashier vouchers are <b>sent for approval</b> instead of being made at once. Another administrator approves or rejects them under ${go('approvals', '✅ Approvals')} (a number appears in the menu). The record shows “⏳ approval pending” meanwhile.</p>
      <p class="help-tip">💡 This needs two administrators. With only one, that administrator's own changes go through directly (and are logged).</p>` },

    { id: 'checklists', icon: '🗒️', title: 'Daily, monthly and yearly checklists', roles: STAFF, body: `
      <h4>Every day (cashier)</h4><ol><li>Issue a receipt for <b>every</b> donation, and a voucher for every payment.</li><li>At closing time open Reports → <b>Cash Book</b> for today and count the cash – the two must match.</li><li>Hand over / deposit extra cash and tell the accountant.</li></ol>
      <h4>Every week / month (accountant)</h4><ol><li>Record all bank deposits and withdrawals (⇄ Cash ↔ Bank).</li><li>Upload the bank statement and Paytm report in Bank / Paytm Tally; issue Paytm receipts; clear the Categorise list.</li><li>Follow up pending cheques and booking dues.</li><li>Download a <b>Backup</b>.</li></ol>
      <h4>Every year</h4><ol><li>Follow the reminders on 📅 Year-end &amp; Reminders: cash planned before 31 March, closing on 31 March, reports to the auditor in April, donation statement and certificates by May, audit report and tax return.</li></ol>` },

    { id: 'settings', icon: '⚙️', title: 'Settings (administrator)', roles: ADM, body: `
      <ul>
        <li><b>Trust details</b> – name, address, contact, logo, QR codes, PAN and 80G details printed on receipts.</li>
        <li><b>Accounts &amp; security</b> – <b>opening cash and bank balance and the date</b> (enter these first), how many days a cashier may back-date, auto sign-out time.</li>
        <li><b>Receipt numbering</b> – prefix, digits and the next number; the app never lets numbers repeat.</li>
        <li><b>Lists</b> – purposes (on account of), payment modes, and the <b>bank list</b> for cheques. Income and expense heads are managed on 🗂️ Heads of Account.</li>
        <li><b>Venues &amp; Pujas</b> – what can be booked, slots and rates.</li>
        <li><b>Approvals</b> – whether administrators' own changes also need approval.</li>
        <li><b>Going live</b> – removes the entries made while testing (a backup is downloaded first). Type <i>CLEAR TEST DATA</i> to confirm.</li>
        <li>Year-end cash limits, voucher approval limit and reminder dates are on ${go('yearend', '📅 Year-end & Reminders')}.</li>
      </ul>` },

    { id: 'users', icon: '🔐', title: 'Users and report access (administrator)', roles: ADM, body: `
      <ol><li>${go('users', '🔐 Users')} → <b>+ Add user</b>: full name, user ID, role, and a temporary password. Tell the person; they set their own password at first sign-in.</li>
        <li><b>Report access → Change</b>: all reports, only the ticked ones, or none (Donor MIS and Expense Analysis included). Administrators always see all.</li>
        <li><b>Reset password</b> if someone forgets theirs; <b>Disable</b> a person who leaves (their past work stays recorded).</li>
        <li>Keep <b>two administrators</b> so that approvals work.</li></ol>` },

    { id: 'cloud', icon: '☁️', title: 'All devices on the same data (Cloud Sync) and backups', roles: ALL, body: `
      <ul>
        <li>With ${go('cloud', '☁️ Cloud Sync')} connected, every computer and phone works on the same data; changes appear on the others within about 20 seconds. The top bar shows <i>Synced</i>.</li>
        <li><b>Adding a phone / computer:</b> the administrator opens Cloud Sync → <b>Show device link code</b>. On the new device open the app → <b>Connect this device to the trust's cloud</b> → paste the code → sign in with your own user ID.</li>
        <li>Without internet you can keep working, but new receipt numbers need the internet (so two devices never print the same number).</li>
        <li>The cloud keeps only encrypted data – it can be opened only with your users' passwords.</li>
        <li><b>Backup:</b> ${go('backup', '💾 Backup')} → download and keep the file on a pen drive / Google Drive every week. A backup can be restored on any device.</li>
      </ul>` },

    { id: 'trouble', icon: '🛠️', title: 'Problems and what to do', roles: ALL, body: `
      <table><tr><th>Problem</th><th>What to do</th></tr>
        <tr><td>A new feature mentioned is not visible / the app looks old</td><td>Press <b>Ctrl+Shift+R</b> (computer) or close the app fully and open again (phone). Updates reach everyone within a few minutes.</td></tr>
        <tr><td>“Cannot reach the cloud … numbers cannot be issued offline”</td><td>Check the internet and try again. In an emergency write a manual receipt from the book and enter it later.</td></tr>
        <tr><td>Forgot password</td><td>Ask the administrator to <b>Reset password</b>. After 5 wrong attempts the account locks for some minutes.</td></tr>
        <tr><td>WhatsApp shows text instead of the picture</td><td>On a computer, press Ctrl+V in the chat after it opens (the picture is copied). On a phone choose WhatsApp from the share sheet.</td></tr>
        <tr><td>“Not allowed” on a screen</td><td>Your role or report access does not include it – ask the administrator.</td></tr>
        <tr><td>Cash in hand / bank balance looks wrong</td><td>Check the opening balances in Settings, and that every deposit / withdrawal is recorded under Accounts → ⇄ Cash ↔ Bank. Compare with Reports → Cash Book.</td></tr>
        <tr><td>Wrong receipt or entry</td><td>Never issue a second receipt to “correct” it – cancel the wrong one (with reason) and issue a new one.</td></tr>
        <tr><td>Change is “waiting for approval”</td><td>Ask the other administrator to open ✅ Approvals.</td></tr></table>` },
  ];

  let roleOnly = true;
  function view(el) {
    const role = (Store.session && Store.session.role) || 'viewer';
    el.innerHTML = `<div class="card-head"><h2>❓ Help – how to use this software</h2><div class="spacer"></div><button class="btn" id="hp-print">🖨 Print this guide</button></div>
      <div class="card"><div class="toolbar"><input id="hp-q" placeholder="Search help – e.g. cheque, WhatsApp, cash, voucher, password" style="flex:1;min-width:240px">
        <label style="font-weight:400;display:flex;flex-direction:row;align-items:center;gap:6px;white-space:nowrap"><input type="checkbox" id="hp-role" style="width:auto;margin:0" ${roleOnly ? 'checked' : ''}> Only what my role (${esc(role)}) uses</label></div>
        <div id="hp-toc" class="small" style="margin-top:8px"></div></div>
      <div id="hp-body" class="help"></div>`;
    const render = () => {
      const q = $('#hp-q').value.trim().toLowerCase(); roleOnly = $('#hp-role').checked;
      const list = SECTIONS.filter(s => (!roleOnly || role === 'admin' || s.roles.includes(role)) && (!q || (s.title + ' ' + s.body.replace(/<[^>]+>/g, ' ')).toLowerCase().includes(q)));
      $('#hp-toc').innerHTML = list.map(s => `<a href="#" data-to="${s.id}" style="margin-right:12px;white-space:nowrap">${s.icon} ${esc(s.title.split(' – ')[0])}</a>`).join('') || '';
      $('#hp-body').innerHTML = list.map(s => `<details class="card" id="hp-${s.id}" ${q || list.length === 1 ? 'open' : ''}><summary><b style="font-size:16px">${s.icon} ${esc(s.title)}</b></summary><div class="help-body">${s.body}</div></details>`).join('')
        || '<div class="card muted">Nothing found. Try another word, or untick “Only what my role uses”.</div>';
    };
    render();
    $('#hp-q').oninput = U.debounce(render, 150); $('#hp-role').onchange = render;
    $('#hp-toc').onclick = (e) => { const id = e.target.dataset.to; if (!id) return; e.preventDefault(); const d = $('#hp-' + id); d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    $('#hp-print').onclick = () => {
      const a = $('#print-area'); a.className = 'report help';
      a.innerHTML = `<h2>${esc(Store.db.settings.trustName)} – how to use the software</h2>` + SECTIONS.filter(s => !roleOnly || role === 'admin' || s.roles.includes(role)).map(s => `<h3>${s.icon} ${esc(s.title)}</h3>${s.body}`).join('');
      window.print();
    };
  }
  /** first time a person signs in: point them to Help */
  function firstTip() {
    try { const k = 'sgsmt-help-' + Store.session.username; if (localStorage.getItem(k)) return; localStorage.setItem(k, '1'); } catch (e) { return; }
    setTimeout(() => U.toast('New here? Click ❓ Help (top right) to see how everything works.', 'ok'), 4000);
  }
  return { view, firstTip, SECTIONS };
})();
