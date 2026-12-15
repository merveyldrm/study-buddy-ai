// Small SVG charting library: lines, areas, bars, dots, segments, reference lines, hover tooltips.
// plot(el, spec) — re-renders on resize. Colors are CSS custom properties (var(--s1) …).

import { esc, fmtNum } from './ui.js';

export function niceTicks(a, b, n = 5) {
  const span = b - a;
  if (!(span > 0) || !isFinite(span)) return [a];
  const raw = span / Math.max(1, n);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const e = raw / mag;
  const step = (e >= 7.5 ? 10 : e >= 3.5 ? 5 : e >= 1.5 ? 2 : 1) * mag;
  const out = [];
  for (let v = Math.ceil(a / step - 1e-9) * step; v <= b + step * 1e-9; v += step) out.push(+v.toFixed(12));
  return out;
}
const fmtTick = (v) => {
  const a = Math.abs(v);
  if (a >= 10000) return (v / 1000).toFixed(0) + 'k';
  if (a >= 100) return String(Math.round(v));
  return String(+v.toFixed(a < 1 && a > 0 ? 3 : 2));
};

export function plot(el, spec) {
  el.__spec = spec;
  el.classList.add('chart');
  draw(el, true);
  if (!el.__ro) {
    el.__ro = new ResizeObserver(() => { if (el.clientWidth && el.clientWidth !== el.__w) draw(el); });
    el.__ro.observe(el);
  }
}

function draw(el) {
  const spec = el.__spec;
  if (!spec) return;
  const W = Math.max(260, el.clientWidth || 600);
  el.__w = el.clientWidth;
  const H = spec.height || 300;
  const series = spec.series || [];
  const m = { t: spec.marginTop ?? 14, r: spec.marginRight ?? 18, b: spec.x?.label ? 46 : 30, l: spec.y?.hide ? 14 : spec.y?.label ? 60 : 46 };

  // ---- domains ----
  const xs = [], ys = [];
  for (const s of series) {
    if (s.points) for (const [x, y] of s.points) { if (isFinite(x)) xs.push(x); if (isFinite(y)) ys.push(y); }
    if (s.segs) for (const g of s.segs) { xs.push(g.x1, g.x2); ys.push(g.y1, g.y2); }
    if (s.type === 'vline' && isFinite(s.x)) xs.push(s.x);
    if (s.type === 'hline' && isFinite(s.y) && !s.noDomain) ys.push(s.y);
  }
  let x0 = spec.x?.min ?? Math.min(...xs), x1 = spec.x?.max ?? Math.max(...xs);
  if (!isFinite(x0) || !isFinite(x1)) { x0 = 0; x1 = 1; }
  if (x0 === x1) { x0 -= 1; x1 += 1; }
  const hasBars = series.some((s) => s.type === 'bars');
  if (hasBars && spec.x?.min == null) {
    const bw = Math.max(...series.filter((s) => s.type === 'bars').map((s) => s.barWidth || 1));
    x0 -= bw / 2; x1 += bw / 2;
  }
  let y0 = spec.y?.min ?? Math.min(0, ...ys), y1 = spec.y?.max ?? Math.max(...ys);
  if (!isFinite(y0)) y0 = 0;
  if (!isFinite(y1) || y1 <= y0) y1 = y0 + 1;
  if (spec.y?.max == null) y1 = y1 + (y1 - y0) * 0.08;

  const pw = W - m.l - m.r, ph = H - m.t - m.b;
  const sx = (v) => m.l + ((v - x0) / (x1 - x0)) * pw;
  const sy = (v) => m.t + ph - ((Math.min(Math.max(v, y0 - (y1 - y0)), y1 + (y1 - y0)) - y0) / (y1 - y0)) * ph;
  const ix = (px) => x0 + ((px - m.l) / pw) * (x1 - x0);
  const iy = (py) => y0 + ((m.t + ph - py) / ph) * (y1 - y0);
  const base = sy(Math.max(y0, Math.min(0, y1)));

  let svg = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(spec.ariaLabel || 'chart')}">`;
  svg += `<defs><clipPath id="clip-${el.__id || (el.__id = Math.random().toString(36).slice(2))}"><rect x="${m.l}" y="${m.t - 2}" width="${pw}" height="${ph + 4}"/></clipPath></defs>`;

  // ---- grid & axes ----
  const yt = spec.y?.ticks || niceTicks(y0, y1, Math.max(3, Math.round(ph / 55)));
  let xt = spec.x?.ticks || niceTicks(x0, x1, Math.max(3, Math.round(pw / 85)));
  if (spec.x?.integer) xt = xt.filter((v) => Number.isInteger(v));
  if (!spec.y?.hide) {
    svg += '<g class="grid">' + yt.map((v) => `<line x1="${m.l}" x2="${m.l + pw}" y1="${sy(v)}" y2="${sy(v)}"/>`).join('') + '</g>';
    svg += yt.map((v) => `<text x="${m.l - 8}" y="${sy(v) + 4}" text-anchor="end">${esc((spec.y?.format || fmtTick)(v))}</text>`).join('');
  }
  svg += `<line class="baseline" x1="${m.l}" x2="${m.l + pw}" y1="${base}" y2="${base}"/>`;
  svg += xt.map((v) => `<text x="${sx(v)}" y="${m.t + ph + 18}" text-anchor="middle">${esc((spec.x?.format || fmtTick)(v))}</text>`).join('');
  if (spec.x?.label) svg += `<text class="axis-title" x="${m.l + pw / 2}" y="${H - 6}" text-anchor="middle">${esc(spec.x.label)}</text>`;
  if (spec.y?.label && !spec.y?.hide) svg += `<text class="axis-title" transform="translate(14 ${m.t + ph / 2}) rotate(-90)" text-anchor="middle">${esc(spec.y.label)}</text>`;

  // ---- series ----
  svg += `<g clip-path="url(#clip-${el.__id})">`;
  for (const s of series) {
    const col = s.color || 'var(--s1)';
    if (s.type === 'area') {
      const pts = s.points.filter(([x, y]) => isFinite(x) && isFinite(y));
      if (pts.length < 2) continue;
      const yb = s.base != null ? sy(s.base) : base;
      let d = `M${sx(pts[0][0])},${yb}`;
      for (const [x, y] of pts) d += `L${sx(x).toFixed(2)},${sy(y).toFixed(2)}`;
      d += `L${sx(pts[pts.length - 1][0])},${yb}Z`;
      svg += `<path d="${d}" style="fill:${col};fill-opacity:${s.opacity ?? 0.22};stroke:none"/>`;
    } else if (s.type === 'line') {
      let d = '', pen = false;
      for (const [x, y] of s.points) {
        if (!isFinite(x) || !isFinite(y)) { pen = false; continue; }
        d += `${pen ? 'L' : 'M'}${sx(x).toFixed(2)},${sy(y).toFixed(2)}`; pen = true;
      }
      svg += `<path d="${d}" style="fill:none;stroke:${col};stroke-width:${s.width || 2};stroke-linejoin:round;stroke-linecap:round;${s.dash ? `stroke-dasharray:${s.dash};` : ''}${s.opacity ? `stroke-opacity:${s.opacity};` : ''}"/>`;
    } else if (s.type === 'bars') {
      const bw = s.barWidth || 1;
      const wpx = Math.max(1, Math.abs(sx(bw) - sx(0)) - (s.gap ?? 2));
      for (const [x, y] of s.points) {
        if (!isFinite(y)) continue;
        const top = sy(Math.max(y, 0)), bot = sy(Math.min(y, 0));
        const h = Math.max(0, bot - top);
        const c = s.highlight && s.highlight(x) ? (s.highlightColor || 'var(--s2)') : col;
        const r = Math.min(4, wpx / 2, h);
        const left = sx(x) - wpx / 2;
        // rounded top corners only, anchored to the baseline
        svg += h > 0 ? `<path d="M${left},${bot}V${top + r}Q${left},${top} ${left + r},${top}H${left + wpx - r}Q${left + wpx},${top} ${left + wpx},${top + r}V${bot}Z" style="fill:${c};${s.opacity ? `fill-opacity:${s.opacity}` : ''}"/>` : '';
      }
    } else if (s.type === 'dots') {
      for (const p of s.points) {
        const [x, y] = p;
        svg += `<circle cx="${sx(x)}" cy="${sy(y)}" r="${s.r || 4}" style="fill:${p[2] || col};stroke:var(--chart-surface);stroke-width:${s.ring ?? 2}"/>`;
      }
    } else if (s.type === 'segments') {
      for (const g of s.segs) svg += `<line x1="${sx(g.x1)}" y1="${sy(g.y1)}" x2="${sx(g.x2)}" y2="${sy(g.y2)}" style="stroke:${g.color || col};stroke-width:${g.width || s.width || 2};stroke-linecap:round"/>`;
    }
  }
  svg += '</g>';
  // reference lines on top
  for (const s of series) {
    const col = s.color || 'var(--text-3)';
    if (s.type === 'vline' && isFinite(s.x) && s.x >= x0 && s.x <= x1) {
      svg += `<line x1="${sx(s.x)}" x2="${sx(s.x)}" y1="${m.t}" y2="${m.t + ph}" style="stroke:${col};stroke-width:${s.width || 1.5};${s.dash !== false ? `stroke-dasharray:${s.dash || '5 4'};` : ''}"/>`;
      if (s.label) svg += `<text x="${sx(s.x) + (s.anchor === 'end' ? -5 : 5)}" y="${m.t + 12 + (s.labelOffset || 0)}" text-anchor="${s.anchor || 'start'}" style="fill:var(--text);font-weight:600">${esc(s.label)}</text>`;
    }
    if (s.type === 'hline' && isFinite(s.y) && s.y >= y0 && s.y <= y1) {
      svg += `<line x1="${m.l}" x2="${m.l + pw}" y1="${sy(s.y)}" y2="${sy(s.y)}" style="stroke:${col};stroke-width:${s.width || 1.5};stroke-dasharray:${s.dash || '5 4'}"/>`;
      if (s.label) svg += `<text x="${m.l + pw - 4}" y="${sy(s.y) - 6}" text-anchor="end" style="fill:var(--text);font-weight:600">${esc(s.label)}</text>`;
    }
  }
  if (spec.annotations) for (const a of spec.annotations) svg += `<text x="${sx(a.x)}" y="${sy(a.y)}" text-anchor="${a.anchor || 'middle'}" style="fill:var(--text);font-weight:600">${esc(a.text)}</text>`;
  svg += `<line class="crosshair" x1="0" x2="0" y1="${m.t}" y2="${m.t + ph}" style="display:none"/>`;
  svg += `<rect class="hit" x="${m.l}" y="${m.t}" width="${pw}" height="${ph}" fill="transparent"/>`;
  svg += '</svg>';

  // ---- legend ----
  const named = series.filter((s) => s.name && s.legend !== false);
  const legend = named.length >= 2 || spec.legend === true
    ? `<div class="chart-legend">${named.map((s) => `<span><i style="background:${s.color || 'var(--s1)'};${s.dash ? 'opacity:.7' : ''}"></i>${esc(s.name)}</span>`).join('')}</div>` : '';
  el.innerHTML = legend + svg + '<div class="chart-tip" style="display:none"></div>';

  // ---- hover ----
  if (spec.tooltip === false) return;
  const svgEl = el.querySelector('svg'), hit = el.querySelector('.hit'), tip = el.querySelector('.chart-tip'), cross = el.querySelector('.crosshair');
  const legendH = legend ? el.querySelector('.chart-legend').offsetHeight + 6 : 0;
  const tipFn = typeof spec.tooltip === 'function' ? spec.tooltip : defaultTooltip(series);
  hit.addEventListener('mousemove', (e) => {
    const r = svgEl.getBoundingClientRect();
    const px = e.clientX - r.left, py = e.clientY - r.top;
    let x = ix(px);
    if (spec.x?.integer || hasBars) x = Math.round(x);
    const html = tipFn(x, iy(py));
    if (!html) { tip.style.display = 'none'; cross.style.display = 'none'; return; }
    const cx = spec.x?.integer || hasBars ? sx(x) : px;
    if (spec.crosshair !== false) { cross.setAttribute('x1', cx); cross.setAttribute('x2', cx); cross.style.display = ''; }
    tip.innerHTML = html; tip.style.display = '';
    const tw = tip.offsetWidth;
    tip.style.left = `${Math.min(W - tw - 4, Math.max(4, cx + 14 > W - tw - 10 ? cx - tw - 14 : cx + 14))}px`;
    tip.style.top = `${Math.max(0, py + legendH - 30)}px`;
  });
  hit.addEventListener('mouseleave', () => { tip.style.display = 'none'; cross.style.display = 'none'; });
}

function interp(points, x) {
  if (!points.length) return NaN;
  let lo = 0, hi = points.length - 1;
  if (x < points[0][0] || x > points[hi][0]) return NaN;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (points[mid][0] <= x) lo = mid; else hi = mid; }
  const [xa, ya] = points[lo], [xb, yb] = points[hi];
  return xb === xa ? ya : ya + ((yb - ya) * (x - xa)) / (xb - xa);
}

function defaultTooltip(series) {
  return (x) => {
    const rows = [];
    for (const s of series) {
      if (!s.name || s.tooltip === false) continue;
      if (s.type === 'line' || s.type === 'area') { const y = interp(s.points, x); if (isFinite(y)) rows.push(`<span class="dot" style="background:${s.color}"></span> ${esc(s.name)}: <b>${fmtNum(y, 4)}</b>`); }
      if (s.type === 'bars') { const p = s.points.find((q) => Math.abs(q[0] - x) < 1e-9); if (p) rows.push(`<span class="dot" style="background:${s.color}"></span> ${esc(s.name)}: <b>${fmtNum(p[1], 4)}</b>`); }
    }
    return rows.length ? `<div class="faint small">x = ${fmtNum(x, 3)}</div>${rows.join('<br>')}` : null;
  };
}

export { interp };
