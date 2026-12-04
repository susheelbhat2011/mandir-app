# Shree Gauri Shankar Mandir Trust – Donations, Receipts, Accounts & Bookings

A web app that runs from **GitHub Pages**: no server and no monthly cost. Open it in any modern browser (Chrome, Edge, Firefox or Safari) on a computer, tablet or phone.

## What it does

| Area | Features |
|---|---|
| **Sign-in** | User ID and password. Four roles: **Admin**, **Accountant**, **Cashier**, **Viewer**. An account locks for 10 minutes after 5 wrong passwords. The app signs out automatically after a period of inactivity. New users must change their temporary password the first time they sign in. |
| **Donations / receipts** | Type a mobile number and the app looks it up in the devotee database, then fills in the name, address, email and PAN. A new mobile number is added to the database automatically. The amount is written out in words (Indian system). Receipt numbers run on their own, starting again each financial year (`SGSMT/2026-27/00001`), and are never reused. The printed receipt matches the trust's receipt book (A5 landscape, or "Save as PDF"). Receipts can be shared on WhatsApp or by email. |
| **Safety checks** | Mobile, email, PAN and amount are validated. Cash of ₹2,00,000 or more is blocked (Sec. 269ST). The app warns about possible duplicate receipts and refuses to reuse a cheque number or UPI/UTR reference. Stale cheques (older than 3 months) are rejected. Large amounts must be confirmed. Back-dating is limited for cashiers. Receipts are **never deleted**: they can only be *cancelled* with a reason. Cheques are tracked as Pending, Cleared or Bounced. |
| **Members / Devotees** | Title, First Name, Last Name, Address Line 1, Address Line 2, City, State, Postal Code, PAN No., Mobile Number (the unique ID) and Email ID, plus type and member number. **Upload the whole database from Excel/CSV** using these exact column headings: existing mobiles are updated and new ones added. Rows with problems can be downloaded, corrected and uploaded again. Export to CSV. |
| **Accounts** | Income and expense entries, **Cash ↔ Bank transfers** (cash deposited/withdrawn), a Cash and Bank ledger with opening balances, and live cash-in-hand and bank balances. Entries are voided, not deleted. |
| **Upload data** | CSV or Excel (.xlsx) upload for financial transactions (including bank statements with Debit/Credit columns), devotees, and old receipts from the manual receipt book. Every row is previewed and checked first, and duplicates are skipped. An admin can undo a whole upload. Templates can be downloaded from the upload screen. |
| **Dashboard** | KPI cards: today's, this month's and this financial year's collection; income, expenses and surplus; cash and bank balances; pending cheques; number of devotees; upcoming bookings; booking dues. Also a month-wise income vs expense chart, breakdowns by purpose and by payment mode, recent receipts and upcoming bookings. |
| **Booking calendar** | You set up the venues and pujas: rate, advance, slots, rate per slot, bookings allowed per slot. The month calendar shows free slots, bookings and blocked dates. The app stops double-booking (a "Full Day" booking blocks the other slots that day). You can block dates for festivals or maintenance. Each booking shows its total, amount paid, pending balance and whether the advance is due. "Collect" opens the receipt screen with the details already filled in. |
| **Donor MIS** | Donor-wise report with KPI cards: total, number of donors, average per donor, repeat donors, first-time donors, lapsed donors, top-10 share, largest donation, comparison with the previous period, donors with PAN. Charts: month-wise trend, top 10 donors, donation-size bands, city-wise, purpose-wise. Filters for period, purpose, mode, city, member type and minimum amount. Sortable table. Click a donor for their **statement** (KPIs, chart, receipts), printable as a donation acknowledgement for the year. |
| **Expense Analysis** | Compare any period with the previous period or the same period last year: KPI cards (change ₹ and %, biggest increase, biggest saving, expense/income ratio), category-wise chart, this FY vs last FY month-wise chart, category comparison table, month × category grid, and **budget vs actual** (set annual budgets per category). |
| **Bank / Paytm Tally** | Upload the bank statement (Excel/CSV from net-banking) or the Paytm for Business report. Columns are detected automatically and can be corrected. Each line is matched with receipts and account entries: by UTR/UPI/cheque reference (automatic), or by amount and date (suggested, for you to confirm). Unmatched lines can become a receipt, an income or expense entry, or a cash deposit/withdrawal with one click, or can be ignored with a reason. Also shows entries **in the books but not in the statement**, and marks cheques as cleared automatically. Paytm commission and GST can be booked as an expense. Lines that were uploaded before are skipped. |
| **Reports** | Income & Expenditure, Day Book, donations by purpose, donations by mode, daily collection, donor-wise summary (80G), booking dues, pending cheques. Each can be exported to CSV or printed. |
| **Audit log** | Every action records who did it and when. |
| **Backup** | An encrypted backup file (`.sgsmt`). Restoring it moves all data and users to another computer. |

## Put it on GitHub (one time, about 10 minutes)

1. Sign in at <https://github.com> and click **New repository**. Name it, for example, `mandir-app`. Choose **Private** if your GitHub plan allows Pages on private repositories; otherwise choose Public (the data is still safe, see Security below).
2. Click **uploading an existing file** and drag in **everything inside this folder** (`index.html`, `css/`, `js/`, `assets/`, `.nojekyll`, `README.md`). Click **Commit changes**.
3. Go to **Settings → Pages**. Under *Build and deployment*, choose **Deploy from a branch**, then branch **main**, folder **/ (root)**, and click **Save**.
4. After 1–2 minutes, the site is live at `https://<your-github-username>.github.io/mandir-app/`.
5. Open that link on the computer at the mandir counter. The first screen asks you to **create the Administrator**. Then:
   - Check **Settings** (trust details, PAN/80G, opening cash and bank balances, venues and pujas with your real rates).
   - Add users under **Users** (for example, a cashier for the counter and an accountant).

## ⚠️ Important: where the data is kept

GitHub Pages hosts only the **app**. **The data is saved inside the browser on the computer where it was entered** (encrypted), not on GitHub.

- Use **one main computer/browser** for the counter. Do not clear that browser's "site data".
- Go to **Backup → Download backup** at least once a week, and daily during festivals. Keep copies on a pen-drive and in Google Drive or email.
- To move to another computer, or to give the accountant a copy: open the app there, click **Restore from a backup file**, then sign in with the same user ID and password.
- The dashboard shows a reminder when no backup has been taken for 7 days.

If several people need to enter data **at the same time from different places**, the app needs a small cloud database (for example, the free Supabase tier). That is a possible next step.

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
js/receipt.js       receipt layout / print / WhatsApp / email
js/charts.js        dashboard charts
js/views.js         dashboard, donations, receipts, devotees, accounts, upload, reports, settings, users, backup, audit
js/bookings.js      booking calendar, bookings, blocking, venue/puja setup
js/mis.js           donor MIS, donor statements, expense comparison
js/recon.js         bank statement & Paytm report reconciliation
js/app.js           sign-in, roles, navigation, auto sign-out
assets/             logo and QR codes (can be replaced in Settings)
```

To test it on your own computer without GitHub, run `python3 -m http.server` in this folder and open <http://localhost:8000>.
