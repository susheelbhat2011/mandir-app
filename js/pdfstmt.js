/*
 * Reads a bank statement PDF (Punjab National Bank layout, and similar column layouts of other banks)
 * and turns it into table rows:  Txn No | Txn Date | Description | Cheque No | Dr Amount | Cr Amount | Balance
 * Every line is cross-checked against the running balance printed by the bank.
 * Uses Mozilla pdf.js (bundled in /vendor, works offline).
 */
'use strict';
const PdfStmt = (() => {
  const DATE = /^\d{2}[-/.]\d{2}[-/.]\d{4}$/;
  const AMT = /^-?[\d,]+\.\d{2}$/;
  const BAL = /^-?[\d,]+\.\d{2}\s*((cr|dr)\.?)?$/i;
  const num = (s) => Number(String(s).replace(/,|\s*(cr|dr)\.?$/gi, '')) || 0;

  const HEAD = {
    no: /^(txn|tran|transaction)\.?\s*(no|id)\.?$/i,
    date: /^(txn|tran|transaction|value)?\.?\s*date$/i,
    desc: /^(description|narration|particulars|details|remarks)$/i,
    chq: /^(cheque|chq|instrument)\.?\s*(no|number)?\.?$/i,
    dr: /^(dr\.?\s*amount|debit|withdrawal|withdrawals|debit amount)$/i,
    cr: /^(cr\.?\s*amount|credit|deposit|deposits|credit amount)$/i,
    bal: /^balance$/i,
    branch: /^branch\s*name$/i,
  };

  /** pages: [{ items: [{ s, x, y, w }] }] (y grows downwards). Returns { rows, check, info }. */
  function parse(pages) {
    // 1. header columns (first page that has them)
    let col = null;
    for (const p of pages) {
      const found = {};
      for (const it of p.items) for (const [k, re] of Object.entries(HEAD)) if (!found[k] && re.test(it.s.trim())) found[k] = { x: it.x, r: it.x + it.w, c: it.x + it.w / 2, y: it.y };
      if (found.date && (found.dr || found.cr) && found.bal) { col = found; break; }
    }
    if (!col) throw new Error('Could not find the statement table headings (Date, Dr/Cr Amount, Balance) in this PDF.');
    const descL = col.desc ? col.desc.x - 50 : col.date.r + 10;
    const descR = col.branch ? col.branch.x - 5 : col.chq ? col.chq.x - 5 : (col.dr || col.cr).x - 60;
    const near = (it, c, tol) => c && Math.abs((it.x + it.w) - c.r) < tol;
    const info = {};
    const all = []; // transactions
    pages.forEach((p, pi) => {
      const items = p.items.filter(i => i.s.trim());
      const startY = pi === 0 || (col && items.some(i => HEAD.bal.test(i.s.trim()))) ? (items.find(i => HEAD.bal.test(i.s.trim())) || { y: -1 }).y + 5 : -1;
      // anchors: a date in the date column that has an amount on the same line
      const anchors = items.filter(i => i.y > startY && DATE.test(i.s.trim()) && Math.abs(i.x - col.date.x) < 45)
        .map(d => {
          const line = items.filter(i => Math.abs(i.y - d.y) <= 3);
          const amts = line.filter(i => AMT.test(i.s.trim()));
          const dr = amts.find(i => near(i, col.dr, 45)), cr = amts.find(i => near(i, col.cr, 45));
          const no = line.find(i => i.x < col.date.x - 5 && /^[A-Z0-9]{4,}$/i.test(i.s.trim()));
          const chq = col.chq ? line.find(i => /^\d{3,}$/.test(i.s.trim()) && Math.abs((i.x + i.w / 2) - col.chq.c) < 50) : null;
          // balance printed slightly above the line, "Cr."/"Dr." slightly below
          const balIt = items.filter(i => BAL.test(i.s.trim()) && Math.abs(i.x - col.bal.x) < 40 && Math.abs(i.y - d.y) < 16).sort((a, b) => Math.abs(a.y - d.y) - Math.abs(b.y - d.y))[0];
          const sideIt = items.filter(i => /^(cr|dr)\.?$/i.test(i.s.trim()) && i.x > col.bal.x && Math.abs(i.y - d.y) < 16)[0];
          return { y: d.y, date: d.s.trim(), no: no ? no.s.trim() : '', chq: chq ? chq.s.trim() : '', dr: dr ? num(dr.s) : 0, cr: cr ? num(cr.s) : 0,
            bal: balIt ? num(balIt.s) * ((sideIt && /^dr/i.test(sideIt.s.trim())) || /dr\.?$/i.test(balIt.s.trim()) ? -1 : 1) : null, frags: [], page: pi + 1 };
        }).filter(a => a.dr || a.cr).sort((a, b) => a.y - b.y);
      if (!anchors.length) return;
      // description fragments → contiguous blocks → owning transaction
      const frags = items.filter(i => i.y > startY && i.x >= descL && i.x + i.w <= descR + 40 && i.x < descR && i.s.trim() !== '-')
        .filter(i => i.y >= anchors[0].y - 70 && i.y <= anchors[anchors.length - 1].y + 70).sort((a, b) => a.y - b.y || a.x - b.x);
      const blocks = []; let cur = null;
      for (const f of frags) { if (!cur || f.y - cur.last > 21) { cur = { items: [], first: f.y, last: f.y }; blocks.push(cur); } cur.items.push(f); cur.last = f.y; }
      for (const b of blocks) {
        const inside = anchors.filter(a => a.y >= b.first - 3 && a.y <= b.last + 3);
        if (inside.length === 1) inside[0].frags.push(...b.items);
        else for (const f of b.items) { const a = anchors.slice().sort((p, q) => Math.abs(p.y - f.y) - Math.abs(q.y - f.y))[0]; a.frags.push(f); }
      }
      all.push(...anchors);
    });
    for (const a of all) {
      a.frags.sort((p, q) => p.y - q.y || p.x - q.x);
      // a fragment that filled the column width was wrapped mid-word → join without a space
      let d = '', prev = ''; for (const f of a.frags) { const t = f.s.trim(); d += d && (prev.length >= 15 || /[/:_-]$/.test(prev) || /^[/:_-]/.test(t)) ? t : (d ? ' ' : '') + t; prev = t; }
      a.desc = d.replace(/\s+/g, ' ').trim();
    }
    // 2. balance check (statements list newest first or oldest first – detect)
    let ok = 0, bad = 0;
    const order = all.length > 1 && all[0].bal != null && all[1].bal != null && Math.abs(all[1].bal + all[0].cr - all[0].dr - all[0].bal) < 0.6 ? 'newest' : 'oldest';
    for (let i = 1; i < all.length; i++) {
      const [older, newer] = order === 'newest' ? [all[i], all[i - 1]] : [all[i - 1], all[i]];
      if (older.bal == null || newer.bal == null) continue;
      if (Math.abs(older.bal + newer.cr - newer.dr - newer.bal) < 0.6) ok++; else { bad++; newer.balError = true; }
    }
    const rows = [['Txn No.', 'Txn Date', 'Description', 'Cheque No.', 'Dr Amount', 'Cr Amount', 'Balance', 'Check']];
    for (const a of all) rows.push([a.no, a.date, a.desc, a.chq, a.dr ? a.dr.toFixed(2) : '', a.cr ? a.cr.toFixed(2) : '', a.bal == null ? '' : a.bal.toFixed(2), a.balError ? 'BALANCE MISMATCH' : '']);
    return { rows, check: { ok, bad, lines: all.length, order }, info };
  }

  let lib = null;
  async function loadLib() {
    if (lib) return lib;
    const base = new URL('vendor/', document.baseURI).href;
    lib = await import(base + 'pdf.min.mjs');
    lib.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
    return lib;
  }
  /** Browser: File → { rows, check } */
  async function read(file) {
    const pdfjs = await loadLib();
    const data = new Uint8Array(await U.readFileBuffer(file));
    let doc;
    try { doc = await pdfjs.getDocument({ data, isEvalSupported: false, disableFontFace: true }).promise; }
    catch (e) { if (/password/i.test(e.name + e.message)) throw new Error('This PDF is password protected. Open it, “print to PDF” without a password, and upload that copy.'); throw e; }
    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const pg = await doc.getPage(n); const h = pg.getViewport({ scale: 1 }).height; const tc = await pg.getTextContent();
      pages.push({ items: tc.items.filter(i => i.str && i.str.trim()).map(i => ({ s: i.str, x: i.transform[4], y: h - i.transform[5], w: i.width })) });
    }
    if (!pages.some(p => p.items.length)) throw new Error('This PDF has no readable text (it may be a scanned image). Please download the statement as Excel/CSV or a text PDF from net-banking.');
    return parse(pages);
  }
  return { parse, read };
})();
if (typeof module !== 'undefined') module.exports = PdfStmt;
