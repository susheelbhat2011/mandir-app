/* Minimal SVG charts with hover tooltips (no external libraries). */
'use strict';
const Charts = (() => {
  const { esc, inr, inrShort } = U;

  function niceMax(v) { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); const n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; }

  /** Grouped vertical bars. series: [{name,color,values:[]}], labels: [] */
  function groupedBars(el, labels, series, { height = 260, tick = (l) => l } = {}) {
    const W = 760, H = height, L = 56, R = 10, T = 14, B = 28;
    const max = niceMax(Math.max(1, ...series.flatMap(s => s.values)));
    const pw = W - L - R, ph = H - T - B, gw = pw / labels.length;
    const bw = Math.min(22, (gw - 10) / series.length - 2);
    let g = '';
    for (let i = 0; i <= 4; i++) {
      const y = T + ph - ph * i / 4;
      g += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="#ececec"/><text x="${L - 6}" y="${y + 4}" text-anchor="end" font-size="11" fill="#666">${esc(inrShort(max * i / 4))}</text>`;
    }
    labels.forEach((lab, i) => {
      const gx = L + gw * i + (gw - (bw + 2) * series.length) / 2;
      series.forEach((s, j) => {
        const v = s.values[i] || 0, h = ph * v / max, x = gx + j * (bw + 2), y = T + ph - h;
        const r = Math.min(4, h, bw / 2);
        const d = h > 0 ? `M${x},${T + ph} V${y + r} Q${x},${y} ${x + r},${y} H${x + bw - r} Q${x + bw},${y} ${x + bw},${y + r} V${T + ph} Z` : '';
        g += d ? `<path d="${d}" fill="${s.color}"/>` : '';
      });
      g += `<rect x="${L + gw * i}" y="${T}" width="${gw}" height="${ph}" fill="transparent" data-i="${i}" class="hit"/>`;
      g += `<text x="${L + gw * i + gw / 2}" y="${H - 9}" text-anchor="middle" font-size="11" fill="#555">${esc(tick(lab))}</text>`;
    });
    g += `<line x1="${L}" x2="${W - R}" y1="${T + ph}" y2="${T + ph}" stroke="#999"/>`;
    el.innerHTML = `<div class="legend">${series.map(s => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(series.map(s => s.name).join(' vs '))} by month">${g}</svg><div class="tip hidden"></div>`;
    const tip = el.querySelector('.tip'), svg = el.querySelector('svg');
    svg.querySelectorAll('.hit').forEach(r => {
      r.addEventListener('mousemove', (e) => {
        const i = +r.dataset.i; const box = el.getBoundingClientRect();
        tip.innerHTML = `<b>${esc(labels[i])}</b><br>` + series.map(s => `<i style="display:inline-block;width:9px;height:9px;background:${s.color};border-radius:2px"></i> ${esc(s.name)}: <b>${esc(inr(s.values[i]))}</b>`).join('<br>');
        tip.classList.remove('hidden');
        let x = e.clientX - box.left + 12; if (x > box.width - 180) x -= 200;
        tip.style.left = x + 'px'; tip.style.top = (e.clientY - box.top - 10) + 'px';
        r.setAttribute('fill', 'rgba(0,0,0,.04)');
      });
      r.addEventListener('mouseleave', () => { tip.classList.add('hidden'); r.setAttribute('fill', 'transparent'); });
    });
  }

  /** Horizontal bars (sorted) for categorical breakdowns. items: [{label,value}] */
  function hbars(el, items, { color = 'var(--s1)', limit = 8, sort = true } = {}) {
    items = sort ? items.filter(x => x.value > 0).sort((a, b) => b.value - a.value) : items;
    if (items.length > limit) { const rest = items.slice(limit - 1); items = items.slice(0, limit - 1).concat([{ label: 'Other', value: rest.reduce((a, x) => a + x.value, 0) }]); }
    const max = Math.max(1, ...items.map(x => x.value)); const total = items.reduce((a, x) => a + x.value, 0) || 1;
    el.innerHTML = items.length ? items.map(x => `<div class="hbar" title="${esc(x.label)}: ${esc(inr(x.value))} (${(x.value * 100 / total).toFixed(1)}%)">
      <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(x.label)}</span>
      <div class="track"><div class="fill" style="width:${(x.value * 100 / max).toFixed(1)}%;background:${color}"></div></div>
      <span class="num right">${esc(inr(x.value))}</span></div>`).join('') : '<p class="muted">No data for this period.</p>';
  }

  return { groupedBars, hbars };
})();
