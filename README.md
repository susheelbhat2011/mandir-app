# Shree Gauri Shankar Mandir Trust – Donations, Receipts, Accounts & Bookings

A web app that runs from **GitHub Pages**: no server and no monthly cost. Open it in any modern browser (Chrome, Edge, Firefox or Safari) on a computer, tablet or phone.

## What it does

| Area | Features |
|---|---|
| **Sign-in** | User ID and password. Four roles: **Admin**, **Accountant**, **Cashier**, **Viewer**. An account locks for 10 minutes after 5 wrong passwords. The app signs out automatically after a period of inactivity. New users must change their temporary password the first time they sign in. **Remember my user ID** shows "Welcome back, *name*" on that device. A **6-digit passcode** can be set per device (click your name, or the menu → *My sign-in / passcode*). It works only on that device and is switched off after 5 wrong attempts. When an admin resets a user's password, that user's passcode on the device is switched off. |
| **App icon** | **📲 Install app** (on the sign-in screen, the top bar and the menu) puts a "Mandir Trust" icon on the desktop or home screen: Chrome/Edge on a computer or Android, and Safari → Share → *Add to Home Screen* on iPhone/iPad. The app opens in its own window, works offline, and updates itself. A long-press on the icon offers *New Donation* and *Booking Calendar* shortcuts. |
| **Donations / receipts** | Type a mobile number and the app looks it up in the devotee database, then fills in the name, address, email and PAN. A new mobile number is added to the database automatically. The amount is written out in words (Indian system). Receipt numbers run on their own, starting again each financial year (`SGSMT/2026-27/00001`), and are never reused. The printed receipt matches the trust's receipt book (A5 landscape, or "Save as PDF"). The *Remarks* field is filled in from *On account of* (plus the booking details for a booking payment); type any other remark after it, and the whole text prints as "on account of". Receipts are sent on WhatsApp or by email **as an image** of the printed receipt: on a phone the share sheet sends the picture (choose WhatsApp or the email app); on a computer the picture is copied and saved to Downloads while the donor's chat / email opens, so you paste it (Ctrl+V) or attach it. *⬇ Image* saves the picture. *📤 Send to another number / email* sends the receipt to someone else (son, company, etc.) without changing the donor's own mobile / email in the database. Every send is logged (receipt, WhatsApp / email, number or email, donor's own or other, who sent it, when): it shows under the receipt and in *Receipts → 📤 Sent log* (with CSV export) and in the Audit Log. If the donor's mobile is **not on WhatsApp**, click *Not on WhatsApp?* and enter the number to send to; it can be saved as the donor's *WhatsApp no.* (also on the donation / devotee form), so later receipts go there automatically while the mobile number stays the donor's ID. |
| **Safety checks** | Mobile, email, PAN and amount are validated. Cash of ₹2,00,000 or more is blocked (Sec. 269ST). The app warns about possible duplicate receipts and refuses to reuse a cheque number or UPI/UTR reference. Stale cheques (older than 3 months) are rejected. Large amounts must be confirmed. Back-dating is limited for cashiers. Receipts are **never deleted**: they can only be *cancelled* with a reason. Cheques are tracked as Pending, Cleared or Bounced. |
| **Members / Devotees** | Title, First Name, Last Name, Address Line 1, Address Line 2, City, State, Postal Code, PAN No., Mobile Number (the unique ID) and Email ID, plus type and member number. **Upload the whole database from Excel/CSV** using these exact column headings: existing mobiles are updated and new ones added. Rows with problems can be downloaded, corrected and uploaded again. Export to CSV. |
| **Accounts** | Income and expense entries, **Cash ↔ Bank transfers** (cash deposited/withdrawn), a Cash and Bank ledger with opening balances, and live cash-in-hand and bank balances. Entries are voided, not deleted. |
| **Upload data** | CSV or Excel (.xlsx) upload for financial transactions (including bank statements with Debit/Credit columns), devotees, and old receipts from the manual receipt book. Every row is previewed and checked first, and duplicates are skipped. An admin can undo a whole upload. Templates can be downloaded from the upload screen. |
| **Dashboard** | KPI cards: today's, this month's and this financial year's collection; income, expenses and surplus; cash and bank balances; pending cheques; number of devotees; upcoming bookings; booking dues. Also a month-wise income vs expense chart, breakdowns by purpose and by payment mode, recent receipts and upcoming bookings. |
| **Booking calendar** | Loaded with the trust's **official rate list**: Yagya Shala ₹4,000, Hall ₹6,000 and Kitchen ₹4,000 per day; 10th Day Kriya ₹4,000; 11th and 12th Day Kriya ₹6,000 each. Additional charges are ticked on the booking: Sevadar ₹700 per day, Acharya ₹300, and Barber on call (paid directly). Full payment is needed to confirm a booking. An 11th or 12th Day Kriya also books the Yagya Shala and the Kitchen for that day, so they cannot be double-booked. The month calendar shows free slots, bookings and blocked dates. You can block dates for festivals or maintenance. Each booking shows its total, amount paid and pending balance. "Collect" opens the receipt screen with the details filled in. Rates, add-ons and linked venues can be edited in Settings. |
| **Donor MIS** | Donor-wise report with KPI cards: total, number of donors, average per donor, repeat donors, first-time donors, lapsed donors, top-10 share, largest donation, comparison with the previous period, donors with PAN. Charts: month-wise trend, top 10 donors, donation-size bands, city-wise, purpose-wise. Filters for period, purpose, mode, city, member type and minimum amount. Sortable table. Click a donor for their **statement** (KPIs, chart, receipts), printable as a donation acknowledgement for the year. |
| **Insights & Comparisons** | Compare two periods (month vs last month, same month last year, financial year so far vs last year, last FY vs the year before, last 3 months, or custom): cards with change for donations, receipts, donors, new donors, average donation, expenses, surplus and bookings; plain-language **key insights** (biggest rise and fall, lapsed donors to follow up, new donors, busiest weekday, expense ratio); this-year-vs-last-year monthly chart; comparison tables by purpose, expense head, payment mode and city. CSV and print. |
| **Home screen** | Banner with today's collection, then large tiles for the screens each person may use; on phones a bottom bar (Home, Donate, Receipts, Calendar, Menu). |
| **Expense Analysis** | Compare any period with the previous period or the same period last year: KPI cards (change ₹ and %, biggest increase, biggest saving, expense/income ratio), category-wise chart, this FY vs last FY month-wise chart, category comparison table, month × category grid, and **budget vs actual** (set annual budgets per category). |
| **Categorise Payments** | When the app can only guess what a bank or Paytm entry is for (it would go under "Other Expense" or a general "Bank Transfer" donation), it **asks you**. The guesses are marked "?" in the posting window. After posting, the app offers to review them. The dashboard shows how many are waiting, and the menu shows a count badge. Entries are grouped by payee: choose the category once and add a note such as "Pandit" or "Mason". Every entry of that payee is updated and the choice is remembered for future statements. You can create a new category on the spot. *All payees* lets you change any payee later. Any single entry can be edited in Accounts (category, description, payee). Every change is recorded in the audit log. |
| **PAN & 80G** | Settings → *Tax registrations*. Each one has a status: PAN *under process / allotted*, and 80G *not applied / under process / approved*, with the URN and validity dates. Receipts print the PAN only once it is allotted. The 80G line is printed only for donations dated within the approval's validity, and never for cash above ₹2,000. When an approval arrives, enter it here: every receipt in the validity period, including older ones, then prints and shares with the 80G details. A list lets you reprint or resend those receipts by WhatsApp or email. |
| **Audited Accounts** | Upload the CA's Balance Sheet / Income & Expenditure (.xls/.xlsx). Older sheets of other years in the same file are ignored. The screen shows the audited figures against the books for that year, head by head, and the closing cash and bank balances. The closing balances can be carried forward as the next year's opening balances. In Expense Analysis you can compare any period with the audited year. |
| **Bank / Paytm Tally** | Upload the **PNB statement PDF** straight from net-banking (Excel/CSV also work), or the **Paytm for Business CSV**. For a PDF, every line is checked against the bank's running balance, so nothing is misread. **Duplicates are skipped automatically**, so you can upload overlapping periods safely. Lines are matched with receipts and account entries: automatically by UTR, UPI or cheque reference, or suggested by amount and date for you to confirm. Paytm settlements in the bank statement are matched to the Paytm report through the payout UTR, so the same money is never counted twice. **"Post unmatched lines to accounts"** turns the remaining lines into income, expense or cash↔bank entries in one go. Categories are suggested from the narration (Paytm, interest, cheque, cash withdrawal, SMS charges and so on). When you change the category of one payee, all of that payee's lines change and the app remembers your choice. The statement's closing balance is compared with the bank balance in the books, and the opening balance can be set from the statement. |
| **Reports** | Income & Expenditure, Day Book, donations by purpose, donations by mode, daily collection, donor-wise summary (80G), booking dues, pending cheques. Each can be exported to CSV or printed. |
| **Audit log** | Every action records who did it and when. |
| **Menu** | The side menu is in sections – Daily work, People & bookings, Accounts, Reports & year-end, Trust, Data & security, Help. Sections fold / unfold (remembered per device); the section of the open screen stays open; a role sees only the sections it uses. On phones the menu slides over a dimmed background. |
| **Help** | *❓ Help* (in the menu and at the top right): flow diagrams of how the software works (money in and out → ledger → reports → year-end; devices, cloud sync and backups; correcting a mistake with approval), step-by-step guides for every screen with links that open it, what each role can do, daily / monthly / yearly checklists, and common problems with fixes. Search box; *Only what my role uses* shows each person just their part; *Print this guide* gives a handbook. New users are pointed to it at their first sign-in. |
| **Flowcharts** | *🗺️ Flowcharts* (menu, and *🗺️ How it works* on the Dashboard): nine printable charts – the whole picture, a donation at the counter, paying a bill (voucher and approval), year-end (31 March and the tax dates), adding a new computer or phone, where the data is kept (sync, backups, earlier versions, safe restore), correcting a mistake, getting data back, and social media posts. Help also has a step-by-step guide for setting up a new computer / phone. |
| **Cloud links** | For the administrator: buttons to the trust's own Supabase project, SQL Editor and space used (or the GitHub repository, save history and tokens) on Cloud Sync, the Dashboard, Help and the Flowcharts screen, with what each is for. |
| **Security check** | *🛡️ Security check* (administrator): audits the cloud store for **RLS** (tables closed to direct access), **keys** (only the publishable / anon key on devices – a secret key is refused; vault token stored only as a hash; GitHub fine-grained token), **ownership** (owner and safe settings of every table and function; GitHub repository owner and token rights) and **limits** (500 MB database, 25 MB per save, 3 data stores, history; GitHub repository size and hourly requests). Read-only, printable, recorded in the Audit Log. Supabase needs `supabase/setup.sql` version 3. |
| **Watermark** | Receipts (printed, WhatsApp image, email), payment / receipt vouchers and every page of printed reports carry a faint security watermark: the trust's logo and a diagonal line with the trust name and the document's own number (reports: who printed them and when). *Settings → Trust details* switches it off or changes the text. |
| **Trustees** | *🏛️ Trustees* (menu → Trust): register of trustees with designation, father's / husband's name, address, mobile, email, PAN, Aadhaar (Verhoeff-checked, always masked; full number only for the administrator, logged), dates and bank signatory. Designations are configurable (*🏷 Designations*: add, rename – updates every trustee holding it – re-order, retire). Administrator edits, accountant views; printable certified list and CSV. Encrypted and synced like all trust data. |
| **Earlier cloud versions** | *💾 Backup → 🕘 Earlier versions in the cloud* (administrator): lists the versions the cloud keeps (GitHub: every save; Supabase: last 30 saves + one per day for 30 days). Open one to download it as an encrypted backup file, or tick lists to **add back records missing now** – it only adds, never removes or changes current data; user accounts and the audit log are never brought back. Supabase needs `supabase/setup.sql` version 4 (`sgsmt_vault_versions`, `sgsmt_vault_version`, read-only). |
| **Social media posts** | *📣 Social media posts ↗* (menu → Trust, and the Dashboard; administrator and accountant) opens the trust's **Content Studio** on claude.ai in a new window: Facebook posts and website articles for festivals, donation appeals, Kashmiri Pandit heritage, Koshur language and recipes, with pictures; every post approved by a trustee. Each user needs a Claude account and must be given access from the Studio's Share menu. No data from this app is sent to it. The link is set in `js/util.js` (`SOCIAL_STUDIO_URL`). |
| **Payment QR** | *📱 Pay QR* (top bar on every screen, menu, Dashboard, and New Donation for UPI with the amount): shows the trust's payment QR full-screen for the devotee, with bank details; share as a picture on WhatsApp / email, download or print. |
| **Report access per user** | *Users → Report access → Change*: for each user choose **All reports**, **only the ticked reports**, or **No reports**. The Donor MIS and Expense Analysis screens are included. Administrators always see everything. Hidden reports disappear from the menu and cannot be opened by link. Every change is in the Audit Log. |
| **Heads of Account** | *🗂️ Heads of Account* (accountant, admin): the expense and income heads, in the order shown in every drop-down. Add a head, move it up or down, **retire** one no longer used (hidden from new entries, kept in earlier reports) or restore it. An administrator can also **rename** a head (earlier entries, budgets and payee rules follow), **merge** one head into another, or delete a head that has no entries. Every change is in the Audit Log. |
| **Expenses / Vouchers** | *💸 Expenses / Vouchers* (cashier, accountant, admin): every payment gets a numbered **payment voucher** (PV/2026-27/0001…) with head of expense, paid to, mode, bill no. and date, and the name of the trustee who approved it. The voucher prints with signature lines (prepared by, approved by, receiver). The app warns when a cash payment is more than the cash in hand, when a single cash payment exceeds ₹10,000 (Sec. 40A(3)), and on likely duplicates. A cashier's voucher above the approval limit (default ₹5,000) counts in the accounts only after an administrator approves it. |
| **Books of account** | *Reports* now also has: **Income & Expenditure (Profit & Loss)**, **Cash Book (daily register)** with opening balance, every receipt and payment, and a daily closing balance, **Bank Book**, **Receipts & Payments Account** (opening and closing cash and bank), **Month-wise Income & Expenditure**, **Head-wise ledger**, and **Payment voucher register**. All can be printed or exported to CSV. Opening cash and bank balances are set under Settings. |
| **Year-end & reminders** | *📅 Year-end & Reminders*: reminders appear on the dashboard, at sign-in (once a day) and in the menu, ahead of each date: year-end cash planning a month before 31 March (cash in hand, the amount to keep, and the extra to deposit, with a button to record the deposit), year-end closing, new-year audit papers, the donation statement and donor certificates, the audit report and the income tax return. Dates, lead time and text are editable; confirm statutory due dates with the trust's CA. The dashboard also warns when cash in hand is above the limit set by the trust (default ₹50,000). |
| **Receipts from Paytm** | *📲 Receipts from Paytm* (cashier and above): upload the Paytm for Business transactions report and every payment that has no receipt yet is listed, with the payer's mobile (from the report or a UPI ID like 98xxxxxxxx@ybl) and the name when that mobile is already a devotee. The cashier checks or types the names, ticks the payments and issues all the receipts at once; each gets the next number, mode UPI with the UPI reference, the Paytm date, and is tallied with its Paytm line. Then *Print all* or send each on WhatsApp. Payments that already have a receipt (same UPI reference) are never listed again; re-uploading the same report adds nothing. |
| **Approvals** | Cancelling a receipt, marking a cheque bounced, editing or voiding an accounts entry, changing or cancelling a booking, editing or deleting a devotee, and undoing an upload are **sent for approval** instead of being made at once. An administrator other than the person who asked approves or rejects it under *✅ Approvals* (with a count in the menu); the record shows *⏳ approval pending* meanwhile. The change is made only on approval, and only if the record has not changed since. With only one administrator, that administrator's own changes go through directly (logged); Settings can also let administrators' own changes through. |
| **Unsaved forms** | Leaving a half-filled form (Back, Home, the menu, the phone's back button, closing a window or the browser) asks first. |
| **Receipt numbering** | Settings → *Receipt & booking numbering*: prefix, number of digits, and the next number for the current or next financial year (e.g. to continue from the printed book). A number already used can never be given again. |
| **Going live** | Settings → *Going live – remove test entries*: removes the receipts, bookings, accounts entries and statements made while testing (devotees and the audit log optional), after downloading a backup; receipts then start again from the number you choose. |
| **Backup** | An encrypted backup file (`.sgsmt`). Restoring it moves all data and users to another computer. |

## Put it on GitHub (one time, about 10 minutes)

1. Sign in at <https://github.com> and click **New repository**. Name it, for example, `mandir-app`. Choose **Private** if your GitHub plan allows Pages on private repositories; otherwise choose Public (the data is still safe, see Security below).
2. Click **uploading an existing file** and drag in **everything inside this folder** (`index.html`, `css/`, `js/`, `assets/`, `.nojekyll`, `README.md`). Click **Commit changes**.
3. Go to **Settings → Pages**. Under *Build and deployment*, choose **Deploy from a branch**, then branch **main**, folder **/ (root)**, and click **Save**.
4. After 1–2 minutes, the site is live at `https://<your-github-username>.github.io/mandir-app/`.
5. Open that link on the computer at the mandir counter. The first screen asks you to **create the Administrator**. Then:
   - Check **Settings** (trust details, PAN/80G, opening cash and bank balances, venues and pujas with your real rates).
   - Add users under **Users** (for example, a cashier for the counter and an accountant).

## ☁️ Cloud sync – all devices share the same data

### Option 1 (recommended): GitHub

The data is kept, **encrypted**, in a separate **private** GitHub repository. Every computer and phone signs in to the same data, and changes appear on the other devices within about 20 seconds.

1. Create a **private** repository at <https://github.com/new>, for example `mandir-data`. Never use the public app repository for data.
2. Create a fine-grained token at <https://github.com/settings/personal-access-tokens/new>: set the longest expiry; under **Repository access** choose **Only select repositories → mandir-data**; under **Repository permissions** set **Contents: Read and write**. Copy the token (`github_pat_…`).
3. In the app, open **☁️ Cloud Sync**, paste `owner/mandir-data` and the token, and click **Connect GitHub**. Do this on the device with the complete, latest data. The app shows a **device link code**.
4. On every other device, open the app, choose **"Connect this device to the trust's cloud"** on the sign-in screen, paste the link code, and sign in with that person's own user ID and password.

- GitHub stores only encrypted files (`vault/…`); donor names and amounts cannot be read there. The app refuses a public repository.
- Only the parts that changed are uploaded, and every save is a Git commit, so the repository history is a full version history.
- Two devices saving at the same moment never overwrite each other: the second one merges and saves again. Receipt and booking numbers are checked against GitHub before they are issued.
- When the token expires: make a new token, then on **Cloud Sync → 🔑 Update token / link code** paste it (administrator) and share the new link code; other devices paste the new code in the same place. Their data is kept.

### Option 2: Supabase

The app can keep one **encrypted** copy of the data in a free Supabase database, so every computer and phone of the trust works on the same receipts, devotees, accounts and bookings.

**One-time setup (administrator, about 10 minutes)**
1. Sign up at <https://supabase.com> (free). Click **New project**, name it `mandir-trust`, choose region **South Asia (Mumbai)**, and set a database password.
2. Open **SQL Editor → New query**, paste the contents of [`supabase/setup.sql`](supabase/setup.sql) (the app's *Cloud Sync* screen has a **Copy setup script** button), and click **Run**.
3. Open **Project Settings → API Keys** and copy the **Project URL** and the **anon / publishable** key. Never copy the *service_role / secret* key.
4. In the app, open **☁️ Cloud Sync**, paste both, and click **Connect**. Do this on the device with the complete, latest data. The app then shows a **device link code**.
5. On every other device, open the app, choose **"Connect this device to the trust's cloud"** on the sign-in screen, paste the link code, and sign in with that person's own user ID and password.

**How it works**
- Only encrypted data leaves the devices. Supabase cannot read it; only the users' passwords unlock it.
- Every device keeps its own copy and syncs every 20 seconds, as well as after each save and at sign-in and sign-out. A short internet cut does not stop work: changes upload when the connection returns.
- Changes are merged record by record, so two people working at the same time keep both sets of work.
- **Receipt and booking numbers are never duplicated.** A number is issued only after checking the cloud. Without internet the app refuses to number a receipt (an admin can allow offline receipts; a clash is then fixed by giving the offline receipt the next free number, recorded in the Audit Log).
- Users, password changes and settings sync too. The 6-digit passcode and Face ID / fingerprint sign-in stay per device (Face ID uses a passkey with the PRF extension to unlock the data key; devices whose browser cannot provide it are not offered it).
- The cloud keeps earlier versions (table `sgsmt_vault_history`): the last 30 saves plus one per day for 30 days, so the free 500 MB is never filled. Projects set up before December 2026 should re-run `supabase/setup.sql` once (Cloud Sync shows a card with **Copy setup script** and **Open Supabase SQL Editor**).
- On the free Supabase plan, a project that is not used for 7 days is paused. Use **🟢 Open our Supabase project** (Cloud Sync, Dashboard or Help) and click **Restore project** if that happens. Daily use keeps it active.
- Keep taking a **Backup** now and then. It is a separate, offline safety copy.

## ⚠️ Important: where the data is kept

GitHub Pages hosts only the **app**. Without cloud sync, **the data is saved only inside the browser on the computer where it was entered** (encrypted), not on GitHub. With cloud sync it is also kept (encrypted) in the trust's Supabase project.

- Use **one main computer/browser** for the counter. Do not clear that browser's "site data".
- Go to **Backup → Download backup** at least once a week, and daily during festivals. Keep copies on a pen-drive and in Google Drive or email.
- To move to another computer, or to give the accountant a copy: open the app there, click **Restore from a backup file**, then sign in with the same user ID and password.
- The dashboard shows a reminder when no backup has been taken for 7 days.

To let several people work on the same data from different places, set up **Cloud sync** (above).

## Security

- All data is encrypted with **AES-256-GCM**. Each user's password unlocks the key using PBKDF2-SHA256 with 310,000 iterations. Without a valid user ID and password, the data cannot be read from the browser storage or from a backup file.
- Passwords are never stored. **If the only administrator forgets their password, the data cannot be recovered**, so create at least two admin accounts.
- The page tells search engines not to index it (`noindex`).

## Roles

| | Admin | Accountant | Cashier | Viewer |
|---|:-:|:-:|:-:|:-:|
| Dashboard, reports, calendar | ✔ | ✔ | ✔ | ✔ |
| Issue receipts, add devotees, make bookings | ✔ | ✔ | ✔ | |
| Cancel receipts, cheque clearing, change booking rates or discounts, block dates | ✔ | ✔ | | |
| Accounts, upload data, audit log, back-dated receipts | ✔ | ✔ | | |
| Settings, users, restore backup, undo uploads | ✔ | | | |

## Files

```
index.html          app shell
css/app.css         styles + print layout of the receipt (A5 landscape)
js/util.js          helpers (amount in words, dates, CSV)
js/store.js         encrypted storage, users, numbering, backup
js/receipt.js       receipt layout / print / receipt image / WhatsApp / email
js/charts.js        dashboard charts
js/views.js         dashboard, donations, receipts, devotees, accounts, upload, reports, settings, users, backup, audit
js/bookings.js      booking calendar, bookings, blocking, venue/puja setup
js/mis.js           donor MIS, donor statements, expense comparison
js/recon.js         bank statement & Paytm report reconciliation, posting to accounts
js/pdfstmt.js       reads bank statement PDFs (with running-balance check)
js/merge.js         three-way merge used by cloud sync
js/approvals.js     approval of changes (maker–checker)
js/cloudview.js     Cloud Sync screen, device link code, joining a device
supabase/setup.sql  database script for the trust's Supabase project
js/categorise.js    payee-wise categorisation queue, entry editing
js/audited.js       audited balance sheet / I&E upload and comparison
vendor/             Mozilla pdf.js 4.10 (Apache-2.0), used offline to read PDFs
vendor/html2canvas  html2canvas 1.4.1 (MIT), turns a receipt into an image for WhatsApp / email
js/app.js           sign-in, roles, navigation, auto sign-out
assets/             logo and QR codes (can be replaced in Settings)
```

To test it on your own computer without GitHub, run `python3 -m http.server` in this folder and open <http://localhost:8000>.
