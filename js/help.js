/*
 * ❓ Help – how to run the software, written for the people who use it every day.
 * Sections are tagged with the roles they matter to; "Only what my role uses" hides the rest. Searchable and printable.
 */
'use strict';
const Help = (() => {
  const { $, esc } = U;
  const go = (route, label) => `<a href="#/${route}">${label}</a>`;
  const ALL = ['admin', 'accountant', 'cashier', 'viewer'], STAFF = ['admin', 'accountant', 'cashier'], ACC = ['admin', 'accountant'], ADM = ['admin'];


  // ---------- flow diagrams (drawn as SVG from a small grid of boxes and arrows) ----------
  const KIND = { src: ['#eef7ee', '#3d8b40'], screen: ['#eaf2fd', '#2a6fc9'], doc: ['#fff4e8', '#d9822b'], check: ['#fffbe6', '#c9a100'], store: ['#f3eefb', '#7b4bb7'], out: ['#f2f2f2', '#666'] };
  function flow({ cols, rows, nodes, edges, cw = 196, rh = 96, w = 164, h = 66 }) {
    const pad = 14, W = cols * cw + pad * 2, H = rows * rh + pad * 2 + 10;
    const N = {}; nodes.forEach(n => { N[n.id] = { ...n, x: pad + n.c * cw + (cw - w) / 2, y: pad + n.r * rh + (rh - (n.h || h)) / 2, w, h: n.h || h }; });
    const arrow = (id, col) => `<marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${col}"/></marker>`;
    const uid = 'f' + Math.random().toString(36).slice(2, 7);
    const paths = edges.map(([a, b, label, opt = {}]) => {
      const A = N[a], B = N[b], col = opt.color || '#555';
      let d, lx, ly;
      if (A.c < B.c) { const sx = A.x + A.w, sy = A.y + A.h / 2, ex = B.x, ey = B.y + B.h / 2, mx = (opt.late ? ex - (cw - w) / 2 : sx + (cw - w) / 2) + (opt.dx || 0);
        d = sy === ey ? `M${sx},${sy} H${ex}` : `M${sx},${sy} H${mx} V${ey} H${ex}`; lx = sy === ey ? (sx + ex) / 2 : mx; ly = sy === ey ? sy - 6 : (sy + ey) / 2; }
      else if (A.c === B.c) { const down = B.r > A.r, sx = A.x + A.w / 2 + (opt.dx || 0), sy = down ? A.y + A.h : A.y, ey = down ? B.y : B.y + B.h; d = `M${sx},${sy} V${ey}`; lx = sx + 6; ly = (sy + ey) / 2; }
      else { const sy = A.y + A.h / 2, ey = B.y + B.h / 2, sx = A.x, ex = B.x + B.w, mx = sx - (cw - w) / 2; d = sy === ey ? `M${sx},${sy} H${ex}` : `M${sx},${sy} H${mx} V${ey} H${ex}`; lx = (sx + ex) / 2; ly = sy === ey ? sy - 6 : ey - 6; }
      const lab = label ? `<text x="${lx}" y="${ly}" text-anchor="${A.c === B.c ? 'start' : 'middle'}" font-size="10.5" fill="${col}" stroke="#fff" stroke-width="3" paint-order="stroke">${esc(label)}</text>` : '';
      return `<path d="${d}" fill="none" stroke="${col}" stroke-width="1.6" ${opt.dash ? 'stroke-dasharray="5 4"' : ''} marker-end="url(#${uid}${col === '#555' ? '' : 'c'})" ${opt.both ? `marker-start="url(#${uid}${col === '#555' ? '' : 'c'})"` : ''}/>${lab}`;
    }).join('');
    const boxes = Object.values(N).map(n => { const [bg, bd] = KIND[n.k || 'screen'], lines = n.t.split('\n'), lh = 14, y0 = n.y + n.h / 2 - (lines.length - 1) * lh / 2 + 4;
      return `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="9" fill="${bg}" stroke="${bd}" stroke-width="1.4"/>` + lines.map((l, i) => `<text x="${n.x + n.w / 2}" y="${y0 + i * lh}" text-anchor="middle" font-size="${i === 0 ? 12.5 : 11}" ${i === 0 ? 'font-weight="700"' : ''} fill="#222">${esc(l)}</text>`).join(''); }).join('');
    return `<div class="flow"><svg viewBox="0 0 ${W} ${H}" width="100%" role="img" style="max-width:${W}px;font-family:Calibri,'Segoe UI',Arial,sans-serif"><defs>${arrow(uid, '#555')}${arrow(uid + 'c', '#b3001b')}</defs>${paths}${boxes}</svg></div>`;
  }
  const legend = () => `<div class="flow-legend small">${[['src', 'Money / work comes from'], ['screen', 'Screen in the app'], ['doc', 'Document produced'], ['check', 'Check / approval'], ['store', 'Data store'], ['out', 'Goes to']].map(([k, l]) => `<span><i style="background:${KIND[k][0]};border-color:${KIND[k][1]}"></i>${l}</span>`).join('')}</div>`;

  const FLOW_MONEY = () => flow({ cols: 6, rows: 5, nodes: [
    { id: 'd', c: 0, r: 0, k: 'src', t: 'Donor at the counter\ncash / cheque / UPI' },
    { id: 'p', c: 0, r: 1, k: 'src', t: 'Paytm QR payments\n(Paytm report)' },
    { id: 'b', c: 0, r: 2, k: 'src', t: 'Puja / venue booking\nadvance & balance' },
    { id: 'x', c: 0, r: 4, k: 'src', t: 'Bills to pay\nelectricity, samagri, salary' },
    { id: 'o', c: 0, r: 3, k: 'src', t: 'Bank statement, box,\ninterest, cash deposit' },
    { id: 'nd', c: 1, r: 0, t: '🙏 New Donation\nmobile → donor details' },
    { id: 'pr', c: 1, r: 1, t: '📲 Receipts from Paytm\nupload → tick → issue' },
    { id: 'bk', c: 1, r: 2, t: '📅 Booking Calendar\nslot → booking → pay' },
    { id: 'pv', c: 1, r: 4, t: '💸 Expenses / Vouchers\nhead, paid to, bill no.' },
    { id: 'ac', c: 1, r: 3, t: '📒 Accounts · 🏦 Tally\nincome, Cash ↔ Bank' },
    { id: 'rc', c: 2, r: 1, k: 'doc', t: '🧾 Receipt – next number\nPrint · WhatsApp · Email' },
    { id: 'ap', c: 2, r: 4, k: 'check', t: '✅ Approval\nif cashier voucher > limit' },
    { id: 'vo', c: 3, r: 4, k: 'doc', t: '🖨 Payment voucher\nsigned + bill attached' },
    { id: 'lg', c: 3, r: 2, k: 'store', t: '📒 Ledger: Cash & Bank\none record of everything' },
    { id: 'rp', c: 4, r: 1, t: '📈 Reports\nCash Book · R&P · I&E' },
    { id: 'ye', c: 4, r: 3, k: 'check', t: '📅 Year-end reminders\n31 March cash, CA dates' },
    { id: 'au', c: 5, r: 2, k: 'out', t: 'Trustees · Auditor · CA\nprinted / Excel reports' },
  ], edges: [['d', 'nd'], ['p', 'pr'], ['b', 'bk'], ['x', 'pv'], ['o', 'ac'], ['nd', 'rc'], ['pr', 'rc'], ['bk', 'rc'], ['pv', 'ap'], ['ap', 'vo'], ['rc', 'lg'], ['vo', 'lg'], ['ac', 'lg', '', { late: true }], ['lg', 'rp'], ['lg', 'ye'], ['rp', 'au'], ['ye', 'au']] });

  const FLOW_DATA = () => flow({ cols: 5, rows: 4, nodes: [
    { id: 'c1', c: 0, r: 0, t: '💻 Counter computer\napp + encrypted copy' },
    { id: 'c2', c: 0, r: 1, t: '📱 Phones\napp + encrypted copy' },
    { id: 'c3', c: 0, r: 2, t: '💻 Office / home laptop\napp + encrypted copy' },
    { id: 'pw', c: 2, r: 0, k: 'check', t: '🔑 Only user passwords\nunlock the data' },
    { id: 'cl', c: 2, r: 1, k: 'store', t: '☁️ Cloud – Supabase or\nprivate GitHub (encrypted)' },
    { id: 'nw', c: 4, r: 1, k: 'src', t: 'New phone / computer\njoins with link code' },
    { id: 'hs', c: 2, r: 2, k: 'store', t: '🕘 Earlier versions kept\nGitHub: every save\nSupabase: 30 saves + 30 days', h: 78 },
    { id: 'ev', c: 3, r: 2, t: '💾 Backup → Earlier versions\ndownload · add back missing' },
    { id: 'bf', c: 0, r: 3, k: 'doc', t: '💾 Backup file\ndownload every week' },
    { id: 'pd', c: 1, r: 3, k: 'out', t: 'Pen drive /\nGoogle Drive / email' },
    { id: 'rs', c: 2, r: 3, t: '♻ Restore – this device only\n(safety file saved first)' },
    { id: 'un', c: 3, r: 3, k: 'check', t: '↩ Undo last restore\nputs the device back' },
  ], edges: [['c1', 'cl', '', { both: true }], ['c2', 'cl', 'sync both ways, ~20 s', { both: true }], ['c3', 'cl', '', { both: true }], ['cl', 'pw', '', { dash: true }],
    ['nw', 'cl', 'link code', { color: '#b3001b' }], ['cl', 'hs', '', { dash: true }], ['hs', 'ev'], ['c3', 'bf', '💾 Backup screen'], ['bf', 'pd'], ['pd', 'rs'], ['rs', 'un', '', { dash: true }]] });

  const FLOW_RECOVER = () => flow({ cols: 6, rows: 3, nodes: [
    { id: 'q', c: 0, r: 0, k: 'src', t: 'A record is missing\n(deleted by mistake)' },
    { id: 'ev', c: 1, r: 0, t: '💾 Backup →\n🕘 Earlier versions' },
    { id: 'op', c: 2, r: 0, t: 'Open a version from\nbefore it went missing' },
    { id: 'ad', c: 3, r: 0, k: 'check', t: 'Tick → Add back\n(only adds, never removes)' },
    { id: 'sy', c: 4, r: 0, k: 'store', t: '☁️ Synced to\nevery device' },
    { id: 'au', c: 5, r: 0, k: 'store', t: '🕵️ Audit Log\nwho added it back' },
    { id: 'dv', c: 0, r: 1, k: 'src', t: 'Phone / computer lost,\nbroken or browser cleared' },
    { id: 'cn', c: 1, r: 1, t: '☁️ Connect this device\n(new device, link code)' },
    { id: 'ok', c: 2, r: 1, k: 'out', t: 'Trust data back\nfrom the cloud' },
    { id: 'cr', c: 0, r: 2, k: 'src', t: 'Cloud copy itself lost\n(rare)' },
    { id: 'bf', c: 1, r: 2, k: 'doc', t: 'Latest 💾 backup file\nor earlier-version file' },
    { id: 'sf', c: 2, r: 2, k: 'doc', t: 'SGSMT-safety file\nof the device saved first' },
    { id: 'rs', c: 3, r: 2, t: '♻ Restore a backup\non that device' },
    { id: 'nc', c: 4, r: 2, t: '☁️ Cloud Sync → connect\n(new cloud from this data)' },
    { id: 'lc', c: 5, r: 2, k: 'out', t: 'New link code\nfor the other devices' },
  ], edges: [['q', 'ev'], ['ev', 'op'], ['op', 'ad'], ['ad', 'sy'], ['sy', 'au'], ['dv', 'cn'], ['cn', 'ok'], ['cr', 'bf'], ['bf', 'sf'], ['sf', 'rs'], ['rs', 'nc'], ['nc', 'lc']] });

  const FLOW_SOCIAL = () => flow({ cols: 7, rows: 2, cw: 180, w: 156, nodes: [
    { id: 'id', c: 0, r: 0, k: 'src', t: 'Festival, appeal, heritage,\nKoshur word or recipe' },
    { id: 'st', c: 1, r: 0, t: '📣 Content Studio\nchoose the type of post' },
    { id: 'ck', c: 2, r: 0, k: 'check', t: 'Check sources & choose\nphrases / recipe notes' },
    { id: 'ph', c: 3, r: 0, t: '📷 Picture: own photo,\nfree photo or drawing' },
    { id: 'dr', c: 4, r: 0, k: 'doc', t: 'Draft: Facebook post,\narticle and image' },
    { id: 'tr', c: 5, r: 0, k: 'check', t: '✅ Trustee approves\n(elder / cook check)' },
    { id: 'fb', c: 6, r: 0, k: 'out', t: 'Facebook post\ncopy text + image' },
    { id: 'wb', c: 6, r: 1, k: 'out', t: 'Website article\nGoDaddy blog, sources' },
  ], edges: [['id', 'st'], ['st', 'ck'], ['ck', 'ph'], ['ph', 'dr'], ['dr', 'tr'], ['tr', 'fb'], ['tr', 'wb']] });

  const FLOW_FIX = () => flow({ cols: 5, rows: 2, nodes: [
    { id: 'w', c: 0, r: 0, k: 'src', t: 'Mistake noticed\nwrong receipt / entry' },
    { id: 'r', c: 1, r: 0, t: 'Cancel / Void / Edit\nwith a reason' },
    { id: 'q', c: 2, r: 0, k: 'check', t: '✅ Second administrator\napproves or rejects' },
    { id: 'y', c: 3, r: 0, k: 'doc', t: 'Change made\nrecord kept as cancelled' },
    { id: 'n', c: 3, r: 1, k: 'out', t: 'Rejected\nnothing changes' },
    { id: 'a', c: 4, r: 0, k: 'store', t: '🕵️ Audit Log\nwho, what, when' },
    { id: 'z', c: 1, r: 1, k: 'doc', t: 'Issue a fresh receipt\n(new number)' },
  ], edges: [['w', 'r'], ['r', 'q'], ['q', 'y', 'yes'], ['q', 'n', 'no'], ['y', 'a'], ['r', 'z', 'if a receipt was wrong']] });

  const FLOW_DONATION = () => flow({ cols: 6, rows: 3, nodes: [
    { id: 'dv', c: 0, r: 0, k: 'src', t: 'Devotee gives money\ncash / cheque / UPI' },
    { id: 'mb', c: 1, r: 0, t: '🙏 New Donation\nenter mobile number' },
    { id: 'kn', c: 2, r: 0, k: 'check', t: 'Already a devotee?' },
    { id: 'fl', c: 3, r: 0, t: 'Name, address, PAN\nfilled in by the app' },
    { id: 'nw', c: 2, r: 1, t: 'New devotee\ntype name, PAN for 80G' },
    { id: 'am', c: 3, r: 1, t: 'Amount, purpose, mode\ncheque no. / UPI ref.' },
    { id: 'rc', c: 4, r: 1, k: 'doc', t: '🧾 Receipt – next number\n(checked with the cloud)' },
    { id: 'sd', c: 5, r: 1, k: 'out', t: 'Print · WhatsApp · Email\nto the devotee' },
    { id: 'lg', c: 4, r: 2, k: 'store', t: '📒 Ledger + donor history\ncash or bank' },
    { id: 'rp', c: 5, r: 2, k: 'out', t: '📈 Daily collection,\nDonor MIS, 80G summary' },
  ], edges: [['dv', 'mb'], ['mb', 'kn'], ['kn', 'fl', 'yes'], ['kn', 'nw', 'no'], ['fl', 'am'], ['nw', 'am'], ['am', 'rc'], ['rc', 'sd'], ['rc', 'lg'], ['lg', 'rp']] });

  const FLOW_EXPENSE = () => flow({ cols: 6, rows: 3, nodes: [
    { id: 'bl', c: 0, r: 0, k: 'src', t: 'Bill / payment due\nsamagri, salary, power' },
    { id: 'pv', c: 1, r: 0, t: '💸 Expenses / Vouchers\nhead, paid to, bill no.' },
    { id: 'wn', c: 2, r: 0, k: 'check', t: 'App warns if:\ncash > cash in hand,\ncash > ₹10,000, duplicate', h: 78 },
    { id: 'lm', c: 3, r: 0, k: 'check', t: 'Cashier voucher\nabove the limit?' },
    { id: 'ap', c: 3, r: 1, k: 'check', t: '✅ Approvals\nadministrator decides' },
    { id: 'rj', c: 3, r: 2, k: 'out', t: 'Rejected\nnot in the books' },
    { id: 'vo', c: 4, r: 0, k: 'doc', t: '🖨 Payment voucher\nPV/year/number' },
    { id: 'sg', c: 5, r: 0, k: 'out', t: 'Sign, attach the bill,\nfile in the voucher box' },
    { id: 'lg', c: 4, r: 1, k: 'store', t: '📒 Ledger: Cash / Bank\nunder the head' },
    { id: 'rp', c: 5, r: 1, k: 'out', t: '📈 Cash Book, head-wise\nledger, voucher register' },
  ], edges: [['bl', 'pv'], ['pv', 'wn'], ['wn', 'lm'], ['lm', 'vo', 'no'], ['lm', 'ap', 'yes'], ['ap', 'vo', 'approved', { late: true }], ['ap', 'rj', 'rejected'], ['vo', 'sg'], ['vo', 'lg'], ['lg', 'rp']] });

  const FLOW_YEAREND = () => flow({ cols: 6, rows: 2, nodes: [
    { id: 'r1', c: 0, r: 0, k: 'check', t: '⏰ 1 March reminder\non the Dashboard' },
    { id: 'cp', c: 1, r: 0, t: '📅 Year-end screen\ncash now vs. to keep' },
    { id: 'dp', c: 2, r: 0, t: 'Deposit extra cash\nAccounts → Cash → Bank' },
    { id: 'cl', c: 3, r: 0, t: '31 March closing\ncount cash & boxes,\ntally bank & Paytm', h: 78 },
    { id: 'bk', c: 4, r: 0, k: 'doc', t: '💾 Backup + reports\nR&P, I&E, Cash Book' },
    { id: 'ca', c: 5, r: 0, k: 'out', t: 'Auditor / CA\nin April' },
    { id: 'bd', c: 3, r: 1, k: 'check', t: '31 May\nForm 10BD / 10BE' },
    { id: 'au', c: 4, r: 1, k: 'check', t: '30 September\naudit report' },
    { id: 'it', c: 5, r: 1, k: 'check', t: '31 October\nincome tax return' },
  ], edges: [['r1', 'cp'], ['cp', 'dp'], ['dp', 'cl'], ['cl', 'bk'], ['bk', 'ca'], ['cl', 'bd'], ['bd', 'au'], ['au', 'it']] });

  const FLOW_DEVICE = () => flow({ cols: 5, rows: 3, nodes: [
    { id: 'us', c: 0, r: 0, t: '🔐 Users → + Add user\n(administrator, once)' },
    { id: 'cs', c: 1, r: 0, t: '☁️ Cloud Sync →\nShow device link code' },
    { id: 'lc', c: 2, r: 0, k: 'doc', t: 'Link code\nSGSMT1.…' },
    { id: 'wa', c: 3, r: 0, k: 'out', t: 'Send to the person\nWhatsApp / email' },
    { id: 'op', c: 0, r: 1, k: 'src', t: 'New PC / phone: open\nthe app address' },
    { id: 'in', c: 1, r: 1, t: '📲 Install the icon\nChrome · Edge · Safari' },
    { id: 'su', c: 2, r: 1, k: 'check', t: '“Set up this device”\nnever Create administrator' },
    { id: 'cn', c: 3, r: 1, t: '☁️ Connect this device\npaste code → Connect' },
    { id: 'dl', c: 4, r: 1, k: 'store', t: 'Trust data downloaded\n(encrypted)' },
    { id: 'si', c: 4, r: 2, t: 'Sign in with\nyour own user ID' },
    { id: 'pw', c: 3, r: 2, k: 'check', t: 'Set your own password\n(if asked)' },
    { id: 'pc', c: 2, r: 2, t: 'Name chip → 6-digit\npasscode, remember ID' },
    { id: 'ok', c: 1, r: 2, k: 'out', t: '☁️ Synced ✔\nsame data everywhere' },
  ], edges: [['us', 'cs'], ['cs', 'lc'], ['lc', 'wa'], ['wa', 'cn', 'paste'], ['op', 'in'], ['in', 'su'], ['su', 'cn'], ['cn', 'dl'], ['dl', 'si'], ['si', 'pw'], ['pw', 'pc'], ['pc', 'ok']] });

  /** every flowchart, for the Flowcharts screen */
  const CHARTS = [
    { id: 'money', icon: '💰', title: 'The whole picture – money in, money out, reports', draw: FLOW_MONEY,
      note: 'Every rupee received gets a receipt, every payment gets a voucher, and everything lands in one ledger from which the reports and the year-end reminders are made.' },
    { id: 'donation', icon: '🙏', title: 'A donation at the counter', draw: FLOW_DONATION,
      note: 'Type the mobile number first – a known devotee\'s details fill in by themselves. The receipt number is checked with the cloud so two devices never give the same number.' },
    { id: 'expense', icon: '💸', title: 'Paying a bill – expense voucher and approval', draw: FLOW_EXPENSE,
      note: 'The approval limit is set in Year-end & Reminders → Settings. Vouchers by the accountant or administrator do not wait for approval.' },
    { id: 'yearend', icon: '📅', title: 'Year-end – 31 March and the dates after it', draw: FLOW_YEAREND,
      note: 'The cash reminder appears a month before 31 March so that the extra cash can be deposited in time. Confirm the tax dates with the CA each year.' },
    { id: 'device', icon: '📲', title: 'Adding a new computer or phone', draw: FLOW_DEVICE,
      note: 'The administrator adds the user and shares the device link code; on the new device install the icon, choose “Connect this device”, paste the code and sign in with your own user ID. Never “Create administrator” or “Restore a backup” on a new device – that makes a separate copy that does not sync. If the device already had data, it is first saved to Downloads as an SGSMT-safety file.' },
    { id: 'data', icon: '☁️', title: 'Where the data is kept – sync, backups and earlier versions', draw: FLOW_DATA,
      note: 'Each device keeps an encrypted copy; the cloud keeps all devices on the same data and keeps earlier versions; the weekly backup file is the extra safety copy. A restore changes only the device it is done on – a device connected to the cloud is disconnected first – and the device’s own data is saved as an SGSMT-safety file before anything is replaced.' },
    { id: 'recover', icon: '🛟', title: 'Getting data back – nothing is lost', draw: FLOW_RECOVER,
      note: 'A record deleted by mistake: add it back from an earlier cloud version (only adds – nothing current is removed or changed). A lost device: connect a new one with the link code. Only if the cloud copy itself is lost: restore the latest backup file on one device and connect a new cloud from it. Restore and connect are refused while a device has changes not yet uploaded.' },
    { id: 'fix', icon: '✏️', title: 'Correcting a mistake', draw: FLOW_FIX,
      note: 'Nothing is ever deleted: a cancelled receipt or voided entry stays visible with its reason, and every step is in the Audit Log.' },
    { id: 'social', icon: '📣', title: 'Social media posts – from idea to Facebook and the website', draw: FLOW_SOCIAL,
      note: 'Opened from the menu (Trust → 📣 Social media posts) or the Dashboard; the Content Studio is a separate page on claude.ai and receives no data from this app. Koshur and recipe posts start by checking sources; a trustee approves every post.' },
  ];

  // ---------- links to the trust's Supabase project (or GitHub repository) ----------
  function cloudLinksHelp() {
    const admin = Store.session && Store.session.role === 'admin';
    const L = CloudView.cloudLinks(), kind = L.kind;
    const a = (href, label) => `<a class="btn" href="${esc(href)}" target="_blank" rel="noopener">${label}</a>`;
    const btns = (html) => admin ? `<div class="toolbar" style="flex-wrap:wrap;gap:8px">${html}</div>` : '';
    const table = (rows) => `<table><tr><th>Link</th><th>Use it for</th></tr>${rows.map(([l, u]) => `<tr><td>${l}</td><td>${u}</td></tr>`).join('')}</table>`;
    const tag = (k) => kind === k ? ' <span class="badge ok">in use</span>' : kind ? ' <span class="badge">not in use</span>' : '';

    const supa = `<h4>🟢 Supabase links${tag('supabase')}</h4>
      ${btns(kind === 'supabase' ? L.html : a('https://supabase.com/dashboard/projects', '🟢 Supabase – sign in / projects') + ' ' + a('https://supabase.com/pricing', '💰 Supabase plans'))}
      ${table(kind === 'supabase' ? [
        ['🟢 Our Supabase project', 'If the cloud shows <i>Offline</i> on <b>every</b> device for long: a free project not used for a week is paused – click <b>Restore project</b> and wait a few minutes. Nothing is lost.'],
        ['🧾 SQL Editor', 'Running the app\'s setup script (Cloud Sync → 📋 Copy setup script → paste → <b>Run</b>). It never changes the trust\'s data.'],
        ['📊 Space used', 'Database size – the free plan allows 500 MB; the trust\'s data needs only a few MB.']] : [
        ['🟢 Sign in / projects', 'Create a free project if the trust moves to Supabase (steps on ☁️ Cloud Sync → Option 2).'],
        ['💰 Plans', 'Free: 500 MB, paused after a week without use (restorable). Pro: about US$25 a month.']])}`;

    const gh = `<h4>🐙 GitHub links${tag('github')}</h4>
      ${btns(kind === 'github' ? L.html + ' ' + a('https://github.com/settings/personal-access-tokens/new', '➕ New token') : a('https://github.com/new', '➕ Create a private repository') + ' ' + a('https://github.com/settings/personal-access-tokens/new', '🔑 Create a token') + ' ' + a('https://github.com/settings/personal-access-tokens', '🔑 Existing tokens') + ' ' + a('https://github.com/pricing', '💰 GitHub plans'))}
      ${table(kind === 'github' ? [
        ['🐙 GitHub repository', 'See that the data files are there (they are encrypted – they cannot be read on GitHub). Keep it <b>Private</b>.'],
        ['📜 Save history', 'Every save, with its date – any earlier version can be recovered.'],
        ['🔑 GitHub tokens / ➕ New token', 'The token expires (at most about a year). Before that: create a new one for the same repository with <b>Contents: Read and write</b>, then Cloud Sync → <b>🔑 Update token / link code</b>.']] : [
        ['➕ Create a private repository', 'Name it e.g. <code>mandir-data</code>, choose <b>Private</b>, leave README off.'],
        ['🔑 Create a token', 'Fine-grained token, only that repository, <b>Contents: Read and write</b>. Paste it only in the app, never in chat or email.'],
        ['🔑 Existing tokens', 'See when a token expires, or delete one that is no longer used.'],
        ['💰 Plans', 'The Free plan includes unlimited private repositories – nothing to pay for the trust\'s use.']])}`;

    return `<h4 style="margin-top:14px">🔗 Cloud links</h4>
      <p class="small">${kind ? `This device is connected to <b>${kind === 'github' ? 'GitHub' : 'Supabase'}</b>.` : 'This device is not connected to the cloud yet.'} ${admin ? '' : `The administrator has these links as buttons (here and on ${go('cloud', '☁️ Cloud Sync')}).`} Moving from one to the other: take a 💾 Backup → Cloud Sync → Disconnect → connect the other → re-join the other devices with the new link code.</p>
      ${kind === 'github' ? gh + supa : supa + gh}
      <p class="small muted">Sign in with the account that created the project / repository. Never share the Supabase password or the GitHub token; other devices need only the device link code.</p>`;
  }

  const SECTIONS = [
    { id: 'flow', icon: '🗺️', title: 'How the software works – flow diagrams', roles: ALL, body: () => `
      <p>${go('flowcharts', '🗺️ Open the Flowcharts screen')} to see each chart on its own, bigger, and print it.</p>
      <h4>1. Money in, money out, and the reports</h4>${FLOW_MONEY()}
      <ol class="small"><li>Every rupee received gets a <b>receipt</b> (counter, Paytm or booking) – the number is given by the app and never repeats.</li>
        <li>Every payment gets a <b>payment voucher</b>; a cashier's voucher above the limit waits for approval.</li>
        <li>Bank statements, the donation box, interest and cash deposits are entered in <b>Accounts</b> / <b>Bank–Paytm Tally</b>.</li>
        <li>All of it lands in one <b>ledger</b> (cash and bank), from which the <b>reports</b> and the <b>year-end reminders</b> are made for the trustees, auditor and CA.</li></ol>
      <h4>2. Where the data is kept – sync and backups</h4>${FLOW_DATA()}
      <ul class="small"><li>Each device keeps its own <b>encrypted</b> copy, so work continues during a short internet cut.</li>
        <li>With Cloud Sync, all devices share one copy within about 20 seconds; receipt numbers are checked with the cloud before they are given.</li>
        <li>Download a <b>backup file</b> every week (💾 Backup) and keep it on a pen drive / Google Drive. With Cloud Sync it holds the entries of all devices up to the last sync.</li>
        <li>The cloud also keeps <b>earlier versions</b>; the administrator can download one or add back missing records (💾 Backup → 🕘 Earlier versions).</li>
        <li>A <b>restore</b> changes only the device it is done on; the device's own data is saved first as an <b>SGSMT-safety</b> file, and <b>↩ Undo last restore</b> puts it back.</li></ul>
      <h4>3. A donation, a bill and the year-end</h4>${FLOW_DONATION()}${FLOW_EXPENSE()}${FLOW_YEAREND()}
      <h4>4. Correcting a mistake</h4>${FLOW_FIX()}
      <p class="small">Nothing is ever deleted: a cancelled receipt or voided entry stays visible with its reason, and every step is in the Audit Log.</p>
      <h4>5. Getting data back – nothing is lost</h4>${FLOW_RECOVER()}
      <h4>6. Social media posts</h4>${FLOW_SOCIAL()}
      ${legend()}` },
    { id: 'start', icon: '🚀', title: 'Getting started – signing in and moving around', roles: ALL, body: `
      <ol>
        <li>Open the app: <b>https://susheelbhat2011.github.io/mandir-app/</b> (or the app icon – see below).</li>
        <li>Sign in with <b>your own user ID and password</b>. Never share it – every receipt, voucher and change is recorded under the name of the person signed in.</li>
        <li>At first sign-in you are asked to set your own password (at least 8 characters, with a letter and a number).</li>
        <li><b>Passcode:</b> the app offers a 6-digit passcode for quicker sign-in on your own phone / computer. Change it any time by clicking your name at the top, or <b>🔢 My sign-in / passcode</b> in the menu.</li>
        <li><b>App icon:</b> click <b>📲 Install app</b> at the top (or <b>📲 Install app icon</b> in the menu) to put the app on the desktop / home screen.</li>
        <li><b>Moving around:</b> use the menu on the left (on a phone, the ☰ button; tap outside it to close). The menu is in sections – <b>Daily work</b>, <b>People &amp; bookings</b>, <b>Accounts</b>, <b>Reports &amp; year-end</b>, <b>Trust</b>, <b>Data &amp; security</b> and <b>Help</b>. Click a section name to fold or unfold it (remembered on that device); the section of the screen you are on always stays open, and you see only the sections your role uses. Every screen has <b>← Back</b> and <b>🏠 Home</b> at the top.</li>
        <li>If you leave a half-filled form, the app asks before throwing away what you typed.</li>
        <li>The app signs you out by itself after some minutes without use (set in Settings). Always click <b>Sign out</b> when you leave a shared computer.</li>
      </ol>
      <p class="help-tip">💡 What you can see depends on your role. If a screen says <i>Not allowed</i>, ask the administrator.</p>` },

    { id: 'roles', icon: '👥', title: 'Who can do what (roles)', roles: ALL, body: `
      <table><tr><th>Role</th><th>Can do</th></tr>
        <tr><td><b>Cashier</b></td><td>Issue donation receipts, receipts from Paytm, payment vouchers, bookings; add devotees; see receipts and the dashboard. Can back-date only a few days (Settings).</td></tr>
        <tr><td><b>Accountant</b></td><td>Everything a cashier does, plus Accounts (income, expenses, cash ↔ bank), bank / Paytm tally, uploads, cancel receipts, cheque bounce, audit log, any date; sees the Trustees register (view, print) and 📣 Social media posts.</td></tr>
        <tr><td><b>Administrator</b></td><td>Everything, plus Settings, Users, report access, approvals, cloud sync, going live, trustees and their designations, restoring a backup, undo restore and 🕘 earlier cloud versions.</td></tr>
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
      <p><b>Booking date and event date.</b> The <b>booking date &amp; time</b> is filled in automatically with the moment the booking is made and cannot be changed. The <b>event date</b> is the day of the puja, kriya or venue use; it can be today or a later date, never a past date.</p>
      <p><b>Full Day bookings – from and to.</b> When the slot is a Full Day, the booking form asks for the <b>from time</b>, <b>to date</b> and <b>to time</b>. They start at <b>12 noon to 12 noon the next day</b>; change them if the family needs the venue longer (e.g. to 6 pm the next day). The rate is worked out for each 24 hours (you can still change it), and a longer booking also blocks the next day on the calendar. The from–to dates and times are printed on the receipt and shown in the calendar and the bookings list.</p>
      <p><b>What the receipt shows for a booking.</b> A receipt for a booking payment has a <b>Booking charges</b> box: the charge for the venue / puja and each extra (e.g. Sevadar) with the total, discount, amount paid up to that receipt and the balance due, what is <b>included in the charge</b>, the services that were <b>not taken</b> (with their rates, or “paid directly” – e.g. the barber for the 10th Day Kriya), and a red note that <b>any other service is charged additionally</b>. Change the included services in Settings → Venues &amp; pujas → Edit (“Included in the charge”) and the red note in Settings (“Booking receipts – note on additional charges”). The same details go into the WhatsApp / email text.</p>
      <p><b>10th Day Kriya – more than one family on the same morning.</b> The 10th Day Kriya is a morning kriya of about 3–4 hours, so up to 4 families can book the same date (change the number in Settings → Venues &amp; pujas). Each booking has an <b>approximate arrival time</b>. When a date already has a Kriya, the booking form lists the other families and their times, asks for this family's time, suggests the next free time and warns if the times overlap. If an earlier booking has no time yet, you can fill it in on the same form. Times show on the calendar, the day view and the Bookings list.</p>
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

    { id: 'insights', icon: '💡', title: 'Insights & comparisons – how the trust is doing', roles: ALL, body: `
      <p>Menu → <b>Reports &amp; year-end → 💡 Insights &amp; Comparisons</b> (or the <b>Insights</b> tile on the home screen).</p>
      <ol><li>Choose what to compare: this month against last month, this month against the same month last year, this financial year so far against last year on the same dates, last year against the year before, the last 3 months, or your own dates.</li>
      <li>The cards show donations, receipts, donors (and how many are new), average donation, expenses, surplus and bookings, each with the change: <b style="color:var(--ok)">green</b> is good news, <b style="color:var(--bad)">red</b> needs attention (for expenses a rise is red).</li>
      <li><b>Key insights</b> are written by the app in plain words: what rose or fell most, which donors from before have not given again (a call or WhatsApp thank-you often brings them back), new donors, the busiest day of the week, how much of income went on expenses, and more.</li>
      <li>Below are a month-by-month chart (this year against last) and tables by purpose, expense head, payment mode and city.</li>
      <li><b>Export CSV</b> or <b>Print</b> to share with the trustees.</li></ol>
      <p class="small muted">Who can see it is set in Users → Report access ("Insights &amp; comparisons screen"). Users who may see the Income &amp; Expenditure report get it automatically.</p>` },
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

    { id: 'newdevice', icon: '📲', title: 'Setting up a new computer or phone – step by step', roles: ALL, body: () => `
      <p>About 5 minutes. The administrator does Part A; the rest is done on the new device. ${go('flowcharts?chart=device', '🗺️ See it as a flowchart')}</p>
      ${FLOW_DEVICE()}
      <h4>Part A – administrator, on an existing device</h4>
      <ol><li><b>Give the person a user ID</b> (skip for your own device): ${go('users', '🔐 Users')} → <b>+ Add user</b> → name, user ID, a starting password and the role (cashier / accountant / viewer / admin).</li>
        <li><b>Get the device link code:</b> ${go('cloud', '☁️ Cloud Sync')} → <b>Show device link code</b> → <b>📋 Copy</b> or <b>WhatsApp</b>. It is a long line starting <code>SGSMT1.</code> – send it only to that person, never to a group.</li></ol>
      <h4>Part B – new computer (Windows / Mac)</h4>
      <ol><li>Open <b>Google Chrome</b> or <b>Microsoft Edge</b> (not Firefox) and go to <b>https://susheelbhat2011.github.io/mandir-app/</b></li>
        <li><b>Install the icon:</b> click the install icon (monitor with a down-arrow) at the right of the address bar, or <b>⋮ → Cast, save and share → Install page as app</b> → <b>Install</b>. Use the “Mandir Trust” icon from now on.</li>
        <li>On <b>“Set up this device”</b> do <b>not</b> create an administrator – under “Already using the app?” click <b>☁️ Connect this device</b>.</li>
        <li>Paste the link code (Ctrl+V) → <b>Connect</b> → wait for “Connected … user(s) downloaded”. If the device already had data, it is first saved to Downloads as an <b>SGSMT-safety-before-connect</b> file.</li>
        <li><b>Sign in</b> with your own user ID and password; set your own password if asked.</li></ol>
      <h4>Part C – Android phone</h4>
      <ol><li>In WhatsApp / email, long-press the link code → <b>Copy</b>.</li>
        <li>Open <b>Chrome</b> → the app address → <b>⋮ → Install app</b> (or <b>Add to Home screen</b>) → <b>Install</b>.</li>
        <li>Open the <b>Mandir Trust</b> icon → <b>☁️ Connect this device</b> → paste → <b>Connect</b> → sign in.</li></ol>
      <h4>Part D – iPhone / iPad</h4>
      <ol><li>Copy the link code from WhatsApp / email.</li>
        <li>Open <b>Safari</b> (it must be Safari) → the app address → <b>Share</b> (square with an arrow) → <b>Add to Home Screen</b> → <b>Add</b>.</li>
        <li>Open the <b>Mandir Trust</b> icon → <b>☁️ Connect this device</b> → paste → <b>Connect</b> → sign in.</li></ol>
      <h4>Part E – after the first sign-in</h4>
      <ul><li><b>Quicker sign-in:</b> click your <b>name</b> (top right) → set a <b>6-digit passcode</b> and tick <b>Remember my user ID</b> (works only on that device).</li>
        <li><b>Face ID / fingerprint:</b> ☰ Menu → <b>🔢 My sign-in</b> → <b>Turn on Face ID</b> (on Android: fingerprint / face unlock; on Windows: Windows Hello) and enter your password once. Next time tap <b>Sign in with Face ID</b> on the sign-in screen. It works only on that device; the face or fingerprint never leaves the phone, and the data stays encrypted with the phone's own lock. Needs iPhone iOS 18 or later, a Mac with macOS 15, or a recent Chrome / Edge – on older devices the app says so, and the passcode can be used instead.</li>
        <li><b>Check:</b> the top bar shows <b>☁️ Synced</b> and the Dashboard shows the same receipts as the other devices.</li></ul>
      <table><tr><th>What you see</th><th>What to do</th></tr>
        <tr><td>“This is not a Mandir Trust link code” / “incomplete”</td><td>The code was cut off – copy the whole code again.</td></tr>
        <tr><td>“GitHub refused the access token”</td><td>The token expired or was changed – the administrator renews it and shares a fresh link code.</td></tr>
        <tr><td>“Wrong user ID or password”</td><td>Check the user ID on 🔐 Users, or ask the administrator to <b>Reset password</b>.</td></tr>
        <tr><td>No install option</td><td>Use Chrome / Edge on a computer or Android, Safari on iPhone. The app also works in the browser without installing.</td></tr>
        <tr><td>The app looks old</td><td>Ctrl+Shift+R on a computer; close and reopen on a phone.</td></tr>
        <tr><td>“This device has … change(s) that are not in the cloud yet”</td><td>Sign in on that device with the internet on and wait for <b>☁️ Synced</b>, then connect again – this keeps those entries from being lost.</td></tr></table>
      <p class="warnbox">⚠ Never use <b>Create administrator</b> or <b>Restore a backup</b> to set up a new device – both make a separate copy that does not sync with the trust's data. Always use <b>☁️ Connect this device</b>.</p>` },
    { id: 'cloud', icon: '☁️', title: 'All devices on the same data (Cloud Sync) and backups', roles: ALL, body: () => `
      <ul>
        <li>With ${go('cloud', '☁️ Cloud Sync')} connected, every computer and phone works on the same data; changes appear on the others within about 20 seconds. The top bar shows <i>Synced</i>.</li>
        <li><b>Adding a phone / computer:</b> the administrator opens Cloud Sync → <b>Show device link code</b>. On the new device open the app → <b>Connect this device to the trust's cloud</b> → paste the code → sign in with your own user ID.</li>
        <li>Without internet you can keep working, but new receipt numbers need the internet (so two devices never print the same number).</li>
        <li>The cloud keeps only encrypted data – it can be opened only with your users' passwords.</li>
        <li><b>Backup:</b> ${go('backup', '💾 Backup')} → download and keep the file on a pen drive / Google Drive every week. With Cloud Sync it contains the entries of <b>all devices</b> up to this device's last sync – the Backup screen shows when that was (press <b>Sync now</b> if it is not green).</li>
        <li><b>Restore</b> changes <b>only the device you restore on</b>. If that device is connected to the cloud it is <b>disconnected first</b>, so an old backup can never overwrite everyone's newer entries. <b>↩ Undo last restore</b> on 💾 Backup puts back what the device had (and reconnects it).</li>
        <li><b>Nothing is lost:</b> before a restore, an undo or connecting a device, the app first saves what the device has to the Downloads folder as an <b>SGSMT-safety-…sgsmt</b> file (it can be restored like any backup). A device that has changes not yet uploaded to the cloud is not allowed to restore or reconnect until they are uploaded. The cloud itself keeps earlier versions (GitHub: every save; Supabase: the last 30 saves and one per day for 30 days).</li>
        <li><b>🕘 Earlier versions</b> (administrator, on 💾 Backup): open an earlier cloud version to <b>download it as a backup file</b>, or to <b>add back records that are missing now</b> – only adds, never removes or changes current entries. With Supabase this needs the setup script version 4 (run the new <b>supabase/setup.sql</b> once in the SQL Editor).</li>
      </ul>${cloudLinksHelp()}` },

    { id: 'payqr', icon: '📱', title: 'Showing the payment QR to a devotee', roles: STAFF, body: () => `
      <ul><li>Tap <b>📱 Pay QR</b> (top bar, on every screen) or <b>📱 Payment QR</b> in the menu / on the Dashboard: the trust's QR opens large – turn the screen towards the devotee.</li>
        <li>On ${go('donate', '🙏 New Donation')}, when the mode is <b>UPI</b>, the button <b>📱 Show payment QR to the devotee</b> also shows the amount to enter.</li>
        <li><b>📤 Send to devotee</b> shares a picture of the QR (with the bank details) on WhatsApp / email; <b>⬇ Download</b> saves it; <b>🖨 Print</b> prints a small QR card; <b>⛶ Full screen</b> fills the screen. Esc or ✕ closes it.</li>
        <li>After the payment, issue the receipt with mode <b>UPI</b> and the UPI reference number. The QR picture is changed in <b>Settings → Trust details → Payment QR</b>.</li></ul>` },
    { id: 'trustees', icon: '🏛️', title: 'Trustees – the register of trustees', roles: ACC, body: () => `
      <ul><li>${go('trustees', '🏛️ Trustees')} (menu → <b>Trust</b>) keeps each trustee's <b>designation, father's / husband's name, address, mobile, email, PAN and Aadhaar</b>, the date they became a trustee (and ceased), and whether they sign for the bank.</li>
        <li><b>🏷 Designations</b> (administrator, on the Trustees screen) – add a designation (e.g. Patron), <b>rename</b> one (every trustee holding it changes too), move it up or down (this is the order of the register and the printed list), or <b>retire</b> one no longer used: it is not offered for new entries, but trustees who hold it keep it. Every change is in the Audit Log.</li>
        <li>The <b>administrator</b> adds and edits; the <b>accountant</b> can view, print and download the list (for the auditor / CA, Form 10A / 10AB, 10B, ITR-7). Everyone else does not see it.</li>
        <li>The app checks the mobile, email and PAN format, and the Aadhaar check digit, and warns about a duplicate PAN / Aadhaar.</li>
        <li><b>Aadhaar is always shown masked</b> (XXXX XXXX 1234). The administrator can click 👁 to see one number for 30 seconds; print / Excel give masked numbers unless the administrator chooses full numbers. Every reveal, change and download is in the Audit Log.</li>
        <li>When a trustee steps down, fill in <b>Ceased to be trustee on</b> rather than deleting – the history stays; tick <i>Show former trustees</i> to see them.</li></ul>` },
    { id: 'social', icon: '📣', title: 'Social media posts – the Content Studio', roles: ACC, body: () => `
      <ul><li><b>📣 Social media posts ↗</b> (menu → <b>Trust</b>, and on the Dashboard) opens the trust's <b>Content Studio</b> on claude.ai in a new window. It is a separate page: nothing from this app (donors, receipts, accounts) is sent to it.</li>
        <li>It drafts Facebook posts and website articles for festivals, donation appeals, the Kashmiri Pandit heritage series, Koshur language and Pandit recipes, with pictures and graphics. A trustee approves every post before it goes out. ${go('flowcharts?chart=social', '🗺️ See it as a flowchart')}</li>
        <li><b>Koshur and recipe posts start with “Check sources”:</b> phrases and dish notes found on the web, each with its source links, Claude's own suggestions marked “not yet checked”, and one-click links to check on the web. Tick what to use; the website article lists the sources.</li>
        <li><b>Pictures:</b> the trust's own photos, free photos (search links to Wikimedia Commons, Unsplash, Pexels, Pixabay and Google Images – Creative Commons only; download, then upload with the credit), a drawn illustration, or an image made with an AI tool. Recipe posts can get the dish photo right in the Check sources step.</li>
        <li>To open it you need a free Claude account, and the administrator must share the Studio with you from its <b>Share</b> menu on claude.ai (trustees as Editors, volunteers as Contributors).</li>
        <li>Shown to the administrator and the accountant. Donation figures quoted in an appeal are typed into the Studio by hand – check them against ${go('reports', '📈 Reports')} first.</li></ul>` },
    { id: 'security', icon: '🛡️', title: 'Security check – RLS, keys, ownership and limits', roles: ADM, body: () => `
      <p>${go('security', '🛡️ Security check')} (menu, Cloud Sync and the Dashboard cloud card) audits the trust's cloud store and explains every finding as ✔ passed, ⚠ look at, or ✖ fix – with what to do. It only reads; nothing is changed. Run it <b>once a month</b> and after any change in Supabase or GitHub. Each run is written to the Audit Log.</p>
      <table><tr><th>Area</th><th>Supabase</th><th>GitHub</th></tr>
        <tr><td>🔒 RLS</td><td>Row-level security is on for the app's tables, there are no access policies, and the public roles have no table rights. Also lists any other table in the project without RLS.</td><td>The repository is private.</td></tr>
        <tr><td>🔑 Keys</td><td>Only the publishable / anon key is on the devices – a <b>secret (service_role) key is refused</b> when connecting. The cloud sees the devices as “anon”. The vault token is long, and the cloud stores only its fingerprint.</td><td>Fine-grained token (one repository), no administrator scopes, and the expiry date.</td></tr>
        <tr><td>👤 Ownership</td><td>Tables and functions belong to the database owner; the app's functions are security-definer with a fixed search_path; internal functions cannot be called from outside.</td><td>Who owns the repository, and that the token can read and write.</td></tr>
        <tr><td>📏 Limits</td><td>Database space against the free 500 MB; one save at most 25 MB; history size; at most 3 data stores in the project.</td><td>Repository size (under 1 GB) and the hourly request limit.</td></tr></table>
      <p class="small">Supabase projects need the setup script <b>version 3</b> or later for the full check – Cloud Sync shows the one-time update card until it is done. <b>Version 4</b> also adds 🕘 Earlier versions on the Backup screen.</p>` },
    { id: 'trouble', icon: '🛠️', title: 'Problems and what to do', roles: ALL, body: `
      <table><tr><th>Problem</th><th>What to do</th></tr>
        <tr><td>A new feature mentioned is not visible / the app looks old</td><td>Press <b>Ctrl+Shift+R</b> (computer) or close the app fully and open again (phone). Updates reach everyone within a few minutes.</td></tr>
        <tr><td>“Cannot reach the cloud … numbers cannot be issued offline”</td><td>Check the internet and try again. In an emergency write a manual receipt from the book and enter it later.</td></tr>
        <tr><td>Cloud shows <i>Offline</i> on every device, though the internet works</td><td>The free Supabase project may be paused. The administrator opens Help → Cloud Sync → <b>🟢 Open our Supabase project</b> (or Cloud Sync → Supabase links) → <b>Restore project</b>.</td></tr>
        <tr><td>Forgot password</td><td>Ask the administrator to <b>Reset password</b>. After 5 wrong attempts the account locks for some minutes.</td></tr>
        <tr><td>WhatsApp shows text instead of the picture</td><td>On a computer, press Ctrl+V in the chat after it opens (the picture is copied). On a phone choose WhatsApp from the share sheet.</td></tr>
        <tr><td>“Not allowed” on a screen</td><td>Your role or report access does not include it – ask the administrator.</td></tr>
        <tr><td>Cash in hand / bank balance looks wrong</td><td>Check the opening balances in Settings, and that every deposit / withdrawal is recorded under Accounts → ⇄ Cash ↔ Bank. Compare with Reports → Cash Book.</td></tr>
        <tr><td>Wrong receipt or entry</td><td>Never issue a second receipt to “correct” it – cancel the wrong one (with reason) and issue a new one.</td></tr>
        <tr><td>Change is “waiting for approval”</td><td>Ask the other administrator to open ✅ Approvals.</td></tr>
        <tr><td>A file <b>SGSMT-safety-….sgsmt</b> appeared in Downloads</td><td>The app saved this device's data before a restore, an undo or connecting to the cloud. Keep it with the backups – it can be restored like any backup.</td></tr>
        <tr><td>“This device has … change(s) that are not in the cloud yet”</td><td>Restore / connect waits until those entries are uploaded, so they are not lost. Turn the internet on, sign in and wait for <b>☁️ Synced</b>, then try again.</td></tr>
        <tr><td>A receipt, devotee or other record disappeared</td><td>The administrator opens 💾 Backup → <b>🕘 Earlier versions</b> → a version from before → ticks it → <b>Add back</b>. Nothing current is removed.</td></tr>
        <tr><td>“The cloud needs the updated setup script (version 4)”</td><td>Supabase only: SQL Editor → New query → paste the new <b>supabase/setup.sql</b> → Run. It keeps all data.</td></tr></table>` },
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
      const body = (s) => typeof s.body === 'function' ? s.body() : s.body;
      const list = SECTIONS.filter(s => (!roleOnly || role === 'admin' || s.roles.includes(role)) && (!q || (s.title + ' ' + body(s).replace(/<[^>]+>/g, ' ')).toLowerCase().includes(q)));
      $('#hp-toc').innerHTML = list.map(s => `<a href="#" data-to="${s.id}" style="margin-right:12px;white-space:nowrap">${s.icon} ${esc(s.title.split(' – ')[0])}</a>`).join('') || '';
      $('#hp-body').innerHTML = list.map(s => `<details class="card" id="hp-${s.id}" ${q || list.length === 1 ? 'open' : ''}><summary><b style="font-size:16px">${s.icon} ${esc(s.title)}</b></summary><div class="help-body">${body(s)}</div></details>`).join('')
        || '<div class="card muted">Nothing found. Try another word, or untick “Only what my role uses”.</div>';
    };
    render();
    const want = (location.hash.split('?')[1] || '').match(/s=(\w+)/), d0 = want && $('#hp-' + want[1]);
    if (d0) { d0.open = true; setTimeout(() => d0.scrollIntoView({ block: 'start' }), 50); }
    $('#hp-q').oninput = U.debounce(render, 150); $('#hp-role').onchange = render;
    $('#hp-toc').onclick = (e) => { const id = e.target.dataset.to; if (!id) return; e.preventDefault(); const d = $('#hp-' + id); d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    $('#hp-print').onclick = () => {
      const a = $('#print-area'); a.className = 'report help';
      a.innerHTML = `<h2>${esc(Store.db.settings.trustName)} – how to use the software</h2>` + SECTIONS.filter(s => !roleOnly || role === 'admin' || s.roles.includes(role)).map(s => `<h3>${s.icon} ${esc(s.title)}</h3>${typeof s.body === 'function' ? s.body() : s.body}`).join('');
      window.print();
    };
  }
  /** 🗺️ Flowcharts screen: one chart at a time (or all), printable */
  let shown = 'money';
  function charts(el) {
    const want = (location.hash.split('?')[1] || '').match(/chart=(\w+)/);
    if (want && CHARTS.some(c => c.id === want[1])) shown = want[1];
    el.innerHTML = `<div class="card-head"><h2>🗺️ Flowcharts – how the software works</h2><div class="spacer"></div><button class="btn" id="fc-print">🖨 Print</button></div>
      <div class="card"><div class="fc-tabs" id="fc-tabs">${CHARTS.map(c => `<button class="btn ghost" data-c="${c.id}">${c.icon} ${esc(c.title.split(' – ')[0])}</button>`).join('')}<button class="btn ghost" data-c="all">📚 All charts</button></div></div>
      <div id="fc-body"></div>`;
    const card = (c) => `<div class="card fc-card"><h3 style="margin-top:0">${c.icon} ${esc(c.title)}</h3><p class="small muted fc-hint">↔ Slide the chart sideways, or turn the phone.</p>${c.draw()}<p class="small">${esc(c.note)}</p>${legend()}${c.id === 'data' ? `<div class="help">${cloudLinksHelp()}</div>` : ''}</div>`;
    const render = () => {
      $('#fc-tabs').querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.c === shown));
      $('#fc-body').innerHTML = shown === 'all' ? CHARTS.map(card).join('') : card(CHARTS.find(c => c.id === shown));
    };
    render();
    $('#fc-tabs').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; shown = b.dataset.c; render(); };
    $('#fc-print').onclick = () => {
      const a = $('#print-area'); a.className = 'report help';
      a.innerHTML = `<h2>${esc(Store.db.settings.trustName)} – how the software works</h2>` + (shown === 'all' ? CHARTS : [CHARTS.find(c => c.id === shown)]).map(c => `<h3>${c.icon} ${esc(c.title)}</h3>${c.draw()}<p>${esc(c.note)}</p>`).join('') + legend();
      window.print();
    };
  }

  /** first time a person signs in: point them to Help */
  function firstTip() {
    try { const k = 'sgsmt-help-' + Store.session.username; if (localStorage.getItem(k)) return; localStorage.setItem(k, '1'); } catch (e) { return; }
    setTimeout(() => U.toast('New here? Open ❓ Help (top right, or in the ☰ Menu on a phone) to see how everything works.', 'ok'), 4000);
  }
  return { view, charts, CHARTS, firstTip, SECTIONS, flowDiagrams: () => SECTIONS[0].body() };
})();
