/* General helpers – no app state here. */
'use strict';
const U = (() => {
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

  // ---- money ----
  const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const inr = (n, dec = 0) => '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: dec, maximumFractionDigits: 2 });
  const inrShort = (n) => {
    n = Number(n) || 0; const a = Math.abs(n);
    if (a >= 1e7) return '₹' + (n / 1e7).toFixed(2) + ' Cr';
    if (a >= 1e5) return '₹' + (n / 1e5).toFixed(2) + ' L';
    if (a >= 1e3) return '₹' + (n / 1e3).toFixed(1) + 'K';
    return inr(n);
  };

  // ---- amount in words (Indian system) ----
  const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
    'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  function two(n) { return n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + ONES[n % 10] : ''); }
  function three(n) { const h = Math.floor(n / 100), r = n % 100; return (h ? ONES[h] + ' Hundred' + (r ? ' ' : '') : '') + (r ? two(r) : ''); }
  function intWords(n) {
    if (n === 0) return 'Zero';
    const parts = [];
    const crore = Math.floor(n / 1e7); n %= 1e7;
    const lakh = Math.floor(n / 1e5); n %= 1e5;
    const thou = Math.floor(n / 1e3); n %= 1e3;
    if (crore) parts.push(intWords(crore) + ' Crore');
    if (lakh) parts.push(two(lakh) + ' Lakh');
    if (thou) parts.push(two(thou) + ' Thousand');
    if (n) parts.push(three(n));
    return parts.join(' ');
  }
  function amountInWords(amt) {
    amt = round2(amt);
    if (!(amt > 0)) return '';
    const rupees = Math.floor(amt), paise = Math.round((amt - rupees) * 100);
    let s = 'Rupees ' + intWords(rupees);
    if (paise) s += ' and ' + two(paise) + ' Paise';
    return s + ' Only';
  }

  // ---- dates (stored as YYYY-MM-DD local) ----
  const pad = (n) => String(n).padStart(2, '0');
  const toISO = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const today = () => toISO(new Date());
  const parseISO = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
  const fmtDate = (s) => { if (!s) return ''; const [y, m, d] = String(s).slice(0, 10).split('-'); return d && m && y ? `${d}-${m}-${y}` : s; };
  const fmtDT = (ts) => { if (!ts) return ''; const d = new Date(ts); return fmtDate(toISO(d)) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const addDays = (s, n) => { const d = parseISO(s); d.setDate(d.getDate() + n); return toISO(d); };
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTHS_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  /** Indian financial year label for an ISO date, e.g. 2026-12-04 -> "2026-27" */
  function fy(s) { const d = parseISO(s); const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; return y + '-' + String((y + 1) % 100).padStart(2, '0'); }
  function fyRange(label) { const y = Number(label.slice(0, 4)); return [y + '-04-01', (y + 1) + '-03-31']; }
  /** Accepts dd-mm-yyyy, dd/mm/yyyy, yyyy-mm-dd, d.m.yy, Excel serials and Date objects. Returns ISO or null. */
  function parseAnyDate(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date && !isNaN(v)) return toISO(v);
    if (typeof v === 'number' || /^\d{5}(\.\d+)?$/.test(String(v).trim())) {
      const n = Number(v); if (n > 20000 && n < 80000) { const d = new Date(Math.round((n - 25569) * 86400 * 1000)); return toISO(new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); }
    }
    let s = String(v).trim();
    let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (/^\d{1,2}[-/.]/.test(s)) s = s.replace(/[ T]\d{1,2}:\d{2}.*$/, '').trim();
    if (m) return valid(+m[1], +m[2], +m[3]);
    m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
    if (m) { let y = +m[3]; if (y < 100) y += 2000; return valid(y, +m[2], +m[1]); }
    m = s.match(/^(\d{1,2})[- ]([A-Za-z]{3})[a-z]*[- ,]+(\d{2,4})$/);
    if (m) { const mi = MONTHS.findIndex(x => x.toLowerCase() === m[2].toLowerCase()); let y = +m[3]; if (y < 100) y += 2000; if (mi >= 0) return valid(y, mi + 1, +m[1]); }
    return null;
    function valid(y, mo, d) { const dt = new Date(y, mo - 1, d); return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d ? toISO(dt) : null; }
  }

  // ---- validation ----
  const cleanMobile = (s) => { let d = String(s || '').replace(/\D/g, ''); if (d.length === 12 && d.startsWith('91')) d = d.slice(2); if (d.length === 11 && d.startsWith('0')) d = d.slice(1); return d; };
  const isMobile = (s) => /^[6-9]\d{9}$/.test(cleanMobile(s));
  const isEmail = (s) => !s || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
  const isPAN = (s) => !s || /^[A-Z]{5}\d{4}[A-Z]$/.test(String(s).toUpperCase());
  const titleCase = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase().replace(/(^|[\s.'-])([a-z])/g, (m, a, b) => a + b.toUpperCase());

  // ---- CSV ----
  function parseCSV(text) {
    const rows = []; let row = [], f = '', q = false;
    text = text.replace(/^﻿/, '');
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(f); f = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
      else f += c;
    }
    if (f !== '' || row.length) { row.push(f); rows.push(row); }
    return rows.filter(r => r.some(x => String(x).trim() !== ''));
  }
  function toCSV(rows) {
    return rows.map(r => r.map(v => { v = v == null ? '' : String(v); if (/^[=+\-@]/.test(v) && isNaN(Number(v))) v = "'" + v; return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(',')).join('\r\n');
  }
  function download(name, content, type = 'text/csv;charset=utf-8') {
    const blob = content instanceof Blob ? content : new Blob([type.startsWith('text/csv') ? '﻿' + content : content], { type });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  const readFileText = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsText(file); });
  const readFileDataURL = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
  const readFileBuffer = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsArrayBuffer(file); });
  function loadScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src)); document.head.appendChild(s); }); }

  // ---- UI ----
  let toastTimer;
  function toast(msg, kind = '') { const t = $('#toast'); if (!t) return; t.textContent = msg; t.className = 'toast ' + kind; clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), kind === 'bad' ? 5000 : 2800); }
  // ---- unsaved forms: warn before leaving a half-filled form ----
  const snap = new WeakMap(), submitted = new WeakMap();
  document.addEventListener('submit', (e) => { submitted.set(e.target, Date.now()); }, true);
  const valOf = (i) => i.type === 'checkbox' || i.type === 'radio' ? i.checked : i.tagName === 'SELECT' ? [...i.selectedOptions].map(o => o.value).join('|') : i.value;
  const defOf = (i) => i.type === 'checkbox' || i.type === 'radio' ? i.defaultChecked : i.tagName === 'SELECT' ? ([...i.options].filter(o => o.defaultSelected).map(o => o.value).join('|') || (i.options[0] ? i.options[0].value : '')) : i.defaultValue;
  const fields = (root) => root ? [...root.querySelectorAll('form input, form textarea, form select')].filter(i => i.type !== 'file' && i.type !== 'hidden' && !i.readOnly && !i.disabled && !i.closest('[data-nodirty]')) : [];
  /** remember how the form looks once it is set up (values filled in by the app are not "changes") */
  function markClean(root) { queueMicrotask(() => fields(root).forEach(i => snap.set(i, valOf(i)))); } // right after the screen / window is set up
  function isDirty(root) {
    return fields(root).some(i => !(Date.now() - (submitted.get(i.form) || 0) < 4000) /* just saved */ && valOf(i) !== (snap.has(i) ? snap.get(i) : defOf(i)));
  }
  const LEAVE_MSG = 'This form has changes that are not saved.\n\nLeave without saving?';
  function okToLeave(root) { return !isDirty(root) || confirm(LEAVE_MSG); }

  function modal(html, opts = {}) {
    const m = $('#modal'); $('#modal-body').innerHTML = html; m.classList.remove('hidden');
    $('.modal-box', m).classList.toggle('wide', !!opts.wide);
    const close = () => { m.classList.add('hidden'); $('#modal-body').innerHTML = ''; opts.onClose && opts.onClose(); };
    const userClose = () => { if (okToLeave($('#modal-body'))) close(); };
    $('.modal-close', m).onclick = userClose;
    m.onclick = (e) => { if (e.target === m && !opts.sticky) userClose(); };
    markClean($('#modal-body'));
    const first = $('#modal-body input:not([readonly]):not([type=hidden]), #modal-body select'); first && setTimeout(() => first.focus(), 30);
    return { root: $('#modal-body'), close };
  }
  const closeModal = () => { $('#modal').classList.add('hidden'); $('#modal-body').innerHTML = ''; };
  /** Promise-based confirm with optional required text input (e.g. reason). */
  function ask(title, message, { input = null, okText = 'Confirm', danger = false } = {}) {
    return new Promise(resolve => {
      const m = modal(`<h3>${esc(title)}</h3><p>${message}</p>
        ${input ? `<label>${esc(input)}<textarea id="ask-in" rows="2" required></textarea></label>` : ''}
        <div class="row" style="justify-content:flex-end"><button class="btn" id="ask-no">Cancel</button>
        <button class="btn ${danger ? 'danger' : 'primary'}" id="ask-yes">${esc(okText)}</button></div>`, { onClose: () => resolve(null), sticky: true });
      $('#ask-no').onclick = () => { m.close(); };
      $('#ask-yes').onclick = () => {
        let v = true;
        if (input) { v = $('#ask-in').value.trim(); if (v.length < 3) { toast('Please enter a reason (at least 3 characters).', 'bad'); return; } }
        const mm = $('#modal'); mm.classList.add('hidden'); $('#modal-body').innerHTML = ''; resolve(v);
      };
    });
  }
  function formData(form) { const o = {}; new FormData(form).forEach((v, k) => { o[k] = typeof v === 'string' ? v.trim() : v; }); return o; }
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  const sum = (arr, f = x => x) => round2(arr.reduce((a, x) => a + (Number(f(x)) || 0), 0));

  // Social media Content Studio (a Claude page shared with trustees; each user signs in to Claude).
  const SOCIAL_STUDIO_URL = 'https://claude.ai/artifact/JTF4hVUKUHRZ2zexD32YzP';

  return { SOCIAL_STUDIO_URL, $, $$, esc, uid, round2, inr, inrShort, amountInWords, today, toISO, parseISO, fmtDate, fmtDT, addDays, MONTHS, MONTHS_FULL, fy, fyRange,
    markClean, isDirty, okToLeave,
    parseAnyDate, cleanMobile, isMobile, isEmail, isPAN, titleCase, parseCSV, toCSV, download, readFileText, readFileDataURL, readFileBuffer, loadScript,
    toast, modal, closeModal, ask, formData, debounce, sum };
})();
