// Visual Lab: interactive tools for building intuition.
import { icon, esc, fmtNum, renderMath, $ } from '../ui.js';
import { plot } from '../plot.js';
import { topics } from '../model.js';
import { TOPICS } from '../data/curriculum.js';
import {
  DISTS, normPdf, normCdf, normInv, linspace, histogram, mean, variance, sd, median, quantile, kde,
  randn, rexp, runif, rbeta, rchisq, rcauchy, rlaplace, rt, rpois, betaI, lbeta, bisectQuantile,
} from '../stats.js';

export const live = false;

export const LAB_TOOLS = [
  { id: 'dist', title: 'Distribution Explorer', short: 'PDFs, CDFs, probabilities & quantiles — a live table book.', icon: 'chart', color: 'var(--s1)' },
  { id: 'clt', title: 'Central Limit Theorem', short: 'Watch sample means turn normal as n grows.', icon: 'layers', color: 'var(--s2)' },
  { id: 'ci', title: 'Confidence Interval Coverage', short: 'What "95% confidence" really means.', icon: 'target', color: 'var(--s3)' },
  { id: 'power', title: 'Hypothesis Tests & Power', short: 'Type I/II errors, critical regions and power curves.', icon: 'bolt', color: 'var(--s7)' },
  { id: 'likelihood', title: 'Likelihood & MLE', short: 'Log-likelihood curves, MLE, Fisher information.', icon: 'sparkles', color: 'var(--s5)' },
  { id: 'bayes', title: 'Bayesian Updating', short: 'Beta prior × binomial likelihood → posterior.', icon: 'brain', color: 'var(--s6)' },
  { id: 'lln', title: 'Law of Large Numbers', short: 'Running averages converge (except Cauchy!).', icon: 'refresh', color: 'var(--s4)' },
  { id: 'estimators', title: 'Comparing Estimators', short: 'Mean vs median vs midrange: bias, variance, MSE.', icon: 'trophy', color: 'var(--s8)' },
];

const relatedTopics = (toolId) => TOPICS.filter((t) => t.tools.includes(toolId)).map((t) => t.id).filter((id) => topics().some((x) => x.id === id));

export function render(root, { params }) {
  const tool = LAB_TOOLS.find((t) => t.id === params[0]);
  if (!tool) return renderIndex(root);
  const rel = relatedTopics(tool.id);
  root.innerHTML = `
    <div class="row small muted" style="margin-bottom:10px"><a href="#/lab">${icon('left', 13)} Visual Lab</a></div>
    <div class="page-head"><div><h1>${esc(tool.title)}</h1><div class="sub">${esc(tool.short)}</div></div>
      <div class="row tight">${rel.map((id) => `<a class="chip" href="#/topic/${id}">${icon('book', 13)} ${esc(topics().find((t) => t.id === id)?.title || '')}</a>`).join('')}</div></div>
    <div id="tool"></div>`;
  TOOLS[tool.id]($('#tool', root));
  renderMath(root);
}

function renderIndex(root) {
  root.innerHTML = `<div class="page-head"><div><h1>Visual Lab</h1><div class="sub">Interactive simulations and calculators — move the sliders and watch the theory happen.</div></div></div>
    <div class="lab-grid">${LAB_TOOLS.map((t) => `<a class="card lab-card" href="#/lab/${t.id}" style="color:inherit;text-decoration:none">
      <div class="thumb" id="th-${t.id}"></div>
      <div class="row tight" style="flex-wrap:nowrap"><span class="file-ico" style="background:${t.color};width:30px;height:30px">${icon(t.icon, 15)}</span><h3>${esc(t.title)}</h3></div>
      <div class="small muted">${esc(t.short)}</div></a>`).join('')}</div>`;
  const xs = linspace(-3.5, 3.5, 80);
  const thumbs = {
    dist: [{ type: 'area', color: 'var(--s1)', points: xs.filter((x) => x < 1).map((x) => [x, normPdf(x)]), opacity: 0.3 }, { type: 'line', color: 'var(--s1)', points: xs.map((x) => [x, normPdf(x)]) }],
    clt: [{ type: 'bars', color: 'var(--s2)', barWidth: 0.5, points: linspace(-3, 3, 13).map((x) => [x, normPdf(x) * (0.85 + 0.3 * Math.random())]) }, { type: 'line', color: 'var(--text-2)', points: xs.map((x) => [x, normPdf(x)]) }],
    ci: [{ type: 'segments', segs: Array.from({ length: 14 }, (_, i) => { const c = randn() * 0.5; return { x1: c - 1, x2: c + 1, y1: i, y2: i, color: Math.abs(c) > 0.95 ? 'var(--bad)' : 'var(--s3)' }; }) }, { type: 'vline', x: 0, color: 'var(--text-2)' }],
    power: [{ type: 'line', color: 'var(--s1)', points: xs.map((x) => [x, normPdf(x, -0.8)]) }, { type: 'line', color: 'var(--s2)', points: xs.map((x) => [x, normPdf(x, 1)]) }, { type: 'area', color: 'var(--s2)', opacity: 0.3, points: xs.filter((x) => x > 0.8).map((x) => [x, normPdf(x, 1)]) }],
    likelihood: [{ type: 'line', color: 'var(--s5)', points: xs.map((x) => [x, -x * x - 0.15 * x ** 3]) }],
    bayes: [{ type: 'line', color: 'var(--s1)', points: linspace(0.01, 0.99, 60).map((p) => [p, 6 * p * (1 - p)]) }, { type: 'line', color: 'var(--s3)', points: linspace(0.01, 0.99, 60).map((p) => [p, Math.exp(8 * Math.log(p) + 4 * Math.log(1 - p) - lbeta(9, 5))]) }],
    lln: [{ type: 'line', color: 'var(--s4)', points: (() => { let s = 0; return Array.from({ length: 200 }, (_, i) => { s += Math.random() < 0.5 ? 1 : 0; return [i + 1, s / (i + 1)]; }); })() }, { type: 'hline', y: 0.5, color: 'var(--text-2)' }],
    estimators: [{ type: 'line', color: 'var(--s1)', points: xs.map((x) => [x, normPdf(x, 0, 0.6)]) }, { type: 'line', color: 'var(--s2)', points: xs.map((x) => [x, normPdf(x, 0, 0.8)]) }, { type: 'line', color: 'var(--s3)', points: xs.map((x) => [x, normPdf(x, 0, 1.3)]) }],
  };
  for (const [id, series] of Object.entries(thumbs)) plot($(`#th-${id}`, root), { height: 96, series, tooltip: false, y: { hide: true }, x: { ticks: [] }, marginTop: 6, marginRight: 8 });
  root.querySelectorAll('.thumb svg text').forEach((t) => t.remove());
}

// ---------- helpers ----------
const ctl = (id, label, min, max, step, value, fmt = (v) => v) => `<div class="ctl"><label for="${id}">${label}<output id="${id}-o">${fmt(value)}</output></label><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${value}"></div>`;
const sel = (id, label, options, value) => `<div class="ctl"><label for="${id}">${label}</label><select id="${id}">${options.map(([v, l]) => `<option value="${v}" ${String(v) === String(value) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`;
const r = (k, v) => `<div class="r"><div class="k">${k}</div><div class="v">${v}</div></div>`;
function layout(el, controls, main) {
  el.innerHTML = `<div class="lab-layout"><div class="card controls">${controls}</div><div class="stack">${main}</div></div>`;
}
function bindRange(el, id, obj, key, fmt, cb) {
  const i = $(`#${id}`, el);
  i.oninput = () => { obj[key] = Number(i.value); $(`#${id}-o`, el).textContent = fmt ? fmt(obj[key]) : obj[key]; cb(); };
}
const capY = (pts) => {
  const ys = pts.map((p) => p[1]).filter((y) => isFinite(y)).sort((a, b) => a - b);
  if (!ys.length) return 1;
  const max = ys[ys.length - 1], q = ys[Math.floor(ys.length * 0.96)];
  return max > 3 * q && q > 0 ? q * 1.6 : max * 1.08;
};

// ======================================================================
const ST = {
  dist: { key: 'normal', params: DISTS.normal.defaults(), view: 'pdf', calc: 'between', a: -1, b: 1, p: 0.95 },
  clt: { parent: 'exp', n: 5, reps: 2000 },
  ci: { pop: 'normal', n: 10, level: 0.95, method: 't', count: 100, total: 0, hits: 0 },
  power: { mu0: 0, mu1: 0.5, sigma: 1, n: 25, alpha: 0.05, alt: 'greater' },
  likelihood: { model: 'bernoulli', truth: 0.3, n: 20, data: null },
  bayes: { a: 2, b: 2, x: 7, n: 10 },
  lln: { dist: 'die', paths: 3, N: 2000, log: true, seed: 0 },
  estimators: { pop: 'normal', n: 20, reps: 3000 },
};

const TOOLS = {
  // ------------------------------------------------ Distribution explorer
  dist(el) {
    const s = ST.dist;
    const draw = () => {
      const d = DISTS[s.key];
      layout(el, `
        ${sel('d-key', 'Distribution', [['', '— Continuous —'], ...Object.entries(DISTS).filter(([, v]) => !v.discrete).map(([k, v]) => [k, v.name]), ['', '— Discrete —'], ...Object.entries(DISTS).filter(([, v]) => v.discrete).map(([k, v]) => [k, v.name])], s.key)}
        ${d.params.map((p) => ctl(`p-${p.key}`, p.label, p.min, p.max, p.step, s.params[p.key])).join('')}
        <div class="seg" id="d-view"><button data-v="pdf" class="${s.view === 'pdf' ? 'on' : ''}">${d.discrete ? 'PMF' : 'PDF'}</button><button data-v="cdf" class="${s.view === 'cdf' ? 'on' : ''}">CDF</button></div>
        <div class="divider" style="margin:4px 0"></div>
        ${sel('d-calc', 'Probability', [['le', 'P(X ≤ b)'], ['ge', 'P(X ≥ a)'], ['between', 'P(a ≤ X ≤ b)'], ['outside', 'P(X < a or X > b)']], s.calc)}
        <div class="row tight" style="flex-wrap:nowrap">${s.calc !== 'le' ? `<div class="ctl" style="flex:1"><label>a</label><input type="number" id="d-a" step="any" value="${s.a}"></div>` : ''}${s.calc !== 'ge' ? `<div class="ctl" style="flex:1"><label>b</label><input type="number" id="d-b" step="any" value="${s.b}"></div>` : ''}</div>
        <div class="ctl"><label>Quantile: find x with P(X ≤ x) = p</label><input type="number" id="d-p" min="0.0001" max="0.9999" step="0.005" value="${s.p}"></div>`,
        `<div class="card"><div id="d-chart"></div></div><div class="readout" id="d-read"></div><div class="card"><div class="small muted" style="margin-bottom:4px">${d.discrete ? 'Probability mass function' : 'Density'}</div>$$${d.tex}$$</div>`);
      $('#d-key', el).onchange = (e) => { if (!e.target.value) return; s.key = e.target.value; s.params = DISTS[s.key].defaults(); resetAB(); draw(); renderMath(el); };
      d.params.forEach((p) => bindRange(el, `p-${p.key}`, s.params, p.key, null, update));
      el.querySelectorAll('#d-view button').forEach((b) => (b.onclick = () => { s.view = b.dataset.v; el.querySelectorAll('#d-view button').forEach((x) => x.classList.toggle('on', x === b)); update(); }));
      $('#d-calc', el).onchange = (e) => { s.calc = e.target.value; draw(); renderMath(el); };
      $('#d-a', el)?.addEventListener('input', (e) => { s.a = Number(e.target.value); update(); });
      $('#d-b', el)?.addEventListener('input', (e) => { s.b = Number(e.target.value); update(); });
      $('#d-p', el).oninput = (e) => { s.p = Number(e.target.value); update(); };
      update();
    };
    const resetAB = () => {
      const d = DISTS[s.key], m = d.mean(s.params), v = d.variance(s.params);
      if (isFinite(m) && isFinite(v)) { const sdv = Math.sqrt(v); s.a = +(m - sdv).toFixed(d.discrete ? 0 : 2); s.b = +(m + sdv).toFixed(d.discrete ? 0 : 2); }
      else { s.a = +d.inv(0.25, s.params).toFixed(2); s.b = +d.inv(0.75, s.params).toFixed(2); }
    };
    const update = () => {
      const d = DISTS[s.key], P = s.params;
      let [lo, hi] = d.range(P);
      const inRegion = (x) => s.calc === 'le' ? x <= s.b : s.calc === 'ge' ? x >= s.a : s.calc === 'between' ? x >= s.a && x <= s.b : x < s.a || x > s.b;
      let prob;
      if (d.discrete) {
        const F = (x) => d.cdf(x, P);
        const a = Math.ceil(s.a), b = Math.floor(s.b);
        prob = s.calc === 'le' ? F(b) : s.calc === 'ge' ? 1 - F(a - 1) : s.calc === 'between' ? Math.max(0, F(b) - F(a - 1)) : 1 - Math.max(0, F(Math.floor(s.b)) - F(Math.ceil(s.a) - 1));
      } else {
        const F = (x) => d.cdf(x, P);
        prob = s.calc === 'le' ? F(s.b) : s.calc === 'ge' ? 1 - F(s.a) : s.calc === 'between' ? Math.max(0, F(s.b) - F(s.a)) : 1 - Math.max(0, F(s.b) - F(s.a));
      }
      const q = d.inv(Math.min(0.9999, Math.max(0.0001, s.p)), P);
      const series = [];
      const label = s.calc === 'le' ? `P(X ≤ ${s.b})` : s.calc === 'ge' ? `P(X ≥ ${s.a})` : s.calc === 'between' ? `P(${s.a} ≤ X ≤ ${s.b})` : `P(X < ${s.a} or X > ${s.b})`;
      if (d.discrete) {
        const ks = []; for (let k = Math.max(0, Math.floor(lo)); k <= hi; k++) ks.push(k);
        if (s.view === 'pdf') series.push({ type: 'bars', name: 'P(X = k)', color: 'var(--s1)', highlightColor: 'var(--s2)', highlight: inRegion, barWidth: 1, points: ks.map((k) => [k, d.pmf(k, P)]) });
        else series.push({ type: 'line', name: 'F(x)', color: 'var(--s1)', points: ks.flatMap((k) => [[k, d.cdf(k, P)], [k + 0.999, d.cdf(k, P)]]) });
      } else {
        const xs = linspace(lo, hi, 500);
        const f = s.view === 'pdf' ? (x) => d.pdf(x, P) : (x) => d.cdf(x, P);
        const pts = xs.map((x) => [x, f(x)]);
        if (s.view === 'pdf') {
          const shade = xs.filter(inRegion);
          // split shading into contiguous runs so "outside" shades both tails
          let run = [];
          for (const x of xs) { if (inRegion(x)) run.push([x, f(x)]); else if (run.length) { series.push({ type: 'area', color: 'var(--s2)', opacity: 0.35, points: run }); run = []; } }
          if (run.length) series.push({ type: 'area', color: 'var(--s2)', opacity: 0.35, points: run });
          if (!shade.length && s.calc === 'between') { /* region outside plot */ }
        }
        series.push({ type: 'line', name: s.view === 'pdf' ? 'f(x)' : 'F(x)', color: 'var(--s1)', points: pts });
        if (s.view === 'cdf') series.push({ type: 'hline', y: s.p, color: 'var(--text-3)', noDomain: true });
      }
      series.push({ type: 'vline', x: q, label: `x₍${s.p}₎ = ${fmtNum(q, 3)}`, color: 'var(--text-2)', labelOffset: 2 });
      const yMax = s.view === 'cdf' ? 1.05 : capY(series.filter((x) => x.type === 'line' || x.type === 'bars').flatMap((x) => x.points));
      plot($('#d-chart', el), {
        height: 320, x: { min: d.discrete ? undefined : lo, max: d.discrete ? undefined : hi, label: 'x', integer: d.discrete }, y: { min: 0, max: yMax, label: s.view === 'pdf' ? (d.discrete ? 'P(X = x)' : 'density') : 'P(X ≤ x)' },
        series, ariaLabel: `${d.name} ${s.view}`,
        tooltip: (x) => {
          if (d.discrete) { const k = Math.round(x); return `<b>k = ${k}</b><br>P(X = k) = ${fmtNum(d.pmf(k, P), 5)}<br>P(X ≤ k) = ${fmtNum(d.cdf(k, P), 5)}`; }
          return `<b>x = ${fmtNum(x, 3)}</b><br>f(x) = ${fmtNum(d.pdf(x, P), 5)}<br>F(x) = ${fmtNum(d.cdf(x, P), 5)}`;
        },
      });
      const m = d.mean(P), v = d.variance(P);
      $('#d-read', el).innerHTML = r(label, fmtNum(prob, 5)) + r(`Quantile x₍${s.p}₎`, fmtNum(q, 4)) + r('Mean E[X]', isFinite(m) ? fmtNum(m, 4) : 'undefined') + r('Variance', isFinite(v) ? fmtNum(v, 4) : v === Infinity ? '∞' : 'undefined') + r('Std. dev.', isFinite(v) ? fmtNum(Math.sqrt(v), 4) : '—');
    };
    draw();
  },

  // ------------------------------------------------ CLT
  clt(el) {
    const s = ST.clt;
    const PARENTS = {
      uniform: { name: 'Uniform(0, 1)', mu: 0.5, var: 1 / 12, gen: () => Math.random(), pdf: (x) => (x >= 0 && x <= 1 ? 1 : 0), range: [-0.2, 1.2] },
      exp: { name: 'Exponential(1) — skewed', mu: 1, var: 1, gen: () => rexp(1), pdf: (x) => (x < 0 ? 0 : Math.exp(-x)), range: [0, 6] },
      bern: { name: 'Bernoulli(0.2) — discrete', mu: 0.2, var: 0.16, gen: () => (Math.random() < 0.2 ? 1 : 0), discrete: [[0, 0.8], [1, 0.2]], range: [-0.5, 1.5] },
      chisq: { name: 'Chi-square(1) — very skewed', mu: 1, var: 2, gen: () => rchisq(1), pdf: (x) => DISTS.chisq.pdf(x, { k: 1 }), range: [0, 6] },
      ushape: { name: 'Beta(0.5, 0.5) — U-shaped', mu: 0.5, var: 1 / 8, gen: () => rbeta(0.5, 0.5), pdf: (x) => DISTS.beta.pdf(x, { a: 0.5, b: 0.5 }), range: [0, 1] },
      bimodal: { name: 'Bimodal mixture', mu: 0, var: 4.25, gen: () => (Math.random() < 0.5 ? -2 : 2) + 0.5 * randn(), pdf: (x) => 0.5 * normPdf(x, -2, 0.5) + 0.5 * normPdf(x, 2, 0.5), range: [-4, 4] },
      cauchy: { name: 'Cauchy — no finite variance!', mu: 0, var: NaN, gen: () => rcauchy(), pdf: (x) => DISTS.cauchy.pdf(x, { x0: 0, g: 1 }), range: [-8, 8] },
    };
    let anim = null;
    layout(el, `${sel('c-parent', 'Population (parent distribution)', Object.entries(PARENTS).map(([k, v]) => [k, v.name]), s.parent)}
      ${ctl('c-n', 'Sample size n', 1, 100, 1, s.n)}
      ${ctl('c-reps', 'Number of samples', 200, 10000, 100, s.reps)}
      <div class="row tight"><button class="btn primary" id="c-run">${icon('refresh', 15)} Resample</button><button class="btn" id="c-anim">${icon('play', 15)} Animate n</button></div>
      <div class="callout small">The CLT: for iid data with finite variance, $\\bar X_n \\approx N(\\mu, \\sigma^2/n)$ for large $n$ — whatever the population's shape.</div>`,
      `<div class="card"><div class="card-head"><h3>Population</h3></div><div id="c-parent-chart"></div></div>
       <div class="card"><div class="card-head"><h3>Distribution of the sample mean $\\bar X_n$</h3><span class="hint" id="c-hint"></span></div><div id="c-chart"></div></div>
       <div class="readout" id="c-read"></div>`);
    const run = () => {
      const P = PARENTS[s.parent];
      // parent chart
      const [plo, phi] = P.range;
      plot($('#c-parent-chart', el), P.discrete
        ? { height: 140, series: [{ type: 'bars', name: 'P(X = x)', color: 'var(--text-3)', barWidth: 0.5, points: P.discrete }], x: { min: plo, max: phi } }
        : { height: 140, x: { min: plo, max: phi }, y: { min: 0, max: capY(linspace(plo, phi, 300).map((x) => [x, P.pdf(x)])) }, series: [{ type: 'area', color: 'var(--text-3)', opacity: 0.25, points: linspace(plo, phi, 300).map((x) => [x, P.pdf(x)]) }, { type: 'line', name: 'density', color: 'var(--text-2)', points: linspace(plo, phi, 300).map((x) => [x, P.pdf(x)]) }] });
      const means = Array.from({ length: s.reps }, () => { let t = 0; for (let i = 0; i < s.n; i++) t += P.gen(); return t / s.n; });
      const se = Math.sqrt(P.var / s.n);
      let lo, hi;
      if (isFinite(se)) { lo = P.mu - 4.2 * se; hi = P.mu + 4.2 * se; }
      else { const so = means.slice().sort((a, b) => a - b); lo = quantile(so, 0.02); hi = quantile(so, 0.98); }
      const bins = Math.min(60, Math.max(15, Math.round(Math.sqrt(s.reps))));
      const h = histogram(means, bins, lo, hi);
      const series = [{ type: 'bars', name: 'Simulated means', color: 'var(--s1)', barWidth: (hi - lo) / bins, gap: 1, points: h.map((b) => [b.mid, b.density]) }];
      if (isFinite(se)) series.push({ type: 'line', name: `Normal approx N(μ, σ²/n)`, color: 'var(--s2)', width: 2.5, points: linspace(lo, hi, 200).map((x) => [x, normPdf(x, P.mu, se)]) });
      plot($('#c-chart', el), {
        height: 300, x: { min: lo, max: hi, label: 'sample mean' }, y: { min: 0, label: 'density' }, series,
        tooltip: (x) => { const b = h.find((b) => x >= b.x0 && x < b.x1); return b ? `<b>${fmtNum(b.x0, 3)} – ${fmtNum(b.x1, 3)}</b><br>${b.count} samples (${fmtNum((b.count / s.reps) * 100, 2)}%)${isFinite(se) ? `<br>normal density: ${fmtNum(normPdf(b.mid, P.mu, se), 3)}` : ''}` : null; },
      });
      const m = mean(means), sdv = sd(means);
      const skew = means.reduce((a, v) => a + ((v - m) / sdv) ** 3, 0) / means.length;
      $('#c-hint', el).textContent = `n = ${s.n}, ${s.reps} samples`;
      $('#c-read', el).innerHTML = r('Mean of x̄ (sim.)', fmtNum(m, 4)) + r('μ (theory)', fmtNum(P.mu, 4)) + r('SD of x̄ (sim.)', fmtNum(sdv, 4)) + r('σ/√n (theory)', isFinite(se) ? fmtNum(se, 4) : '∞') + r('Skewness of x̄', fmtNum(skew, 3));
    };
    $('#c-parent', el).onchange = (e) => { s.parent = e.target.value; run(); };
    bindRange(el, 'c-n', s, 'n', null, run);
    bindRange(el, 'c-reps', s, 'reps', null, run);
    $('#c-run', el).onclick = run;
    $('#c-anim', el).onclick = () => {
      clearInterval(anim);
      const seq = [1, 2, 3, 4, 5, 7, 10, 15, 20, 30, 50, 75, 100]; let i = 0;
      anim = setInterval(() => {
        if (i >= seq.length || !document.body.contains(el)) return clearInterval(anim);
        s.n = seq[i++]; $('#c-n', el).value = s.n; $('#c-n-o', el).textContent = s.n; run();
      }, 600);
    };
    run();
  },

  // ------------------------------------------------ CI coverage
  ci(el) {
    const s = ST.ci;
    const POPS = {
      normal: { name: 'Normal(0, 1)', mu: 0, sigma: 1, gen: () => randn() },
      uniform: { name: 'Uniform(0, 1)', mu: 0.5, sigma: Math.sqrt(1 / 12), gen: () => Math.random() },
      exp: { name: 'Exponential(1) — skewed', mu: 1, sigma: 1, gen: () => rexp(1) },
    };
    layout(el, `${sel('i-pop', 'Population', Object.entries(POPS).map(([k, v]) => [k, v.name]), s.pop)}
      ${ctl('i-n', 'Sample size n', 2, 100, 1, s.n)}
      ${sel('i-level', 'Confidence level', [[0.8, '80%'], [0.9, '90%'], [0.95, '95%'], [0.99, '99%']], s.level)}
      ${sel('i-method', 'Method', [['z', 'z-interval (σ known)'], ['t', 't-interval (σ estimated by s)'], ['zs', 'z-interval with s (wrong for small n!)']], s.method)}
      ${ctl('i-count', 'Intervals per batch', 20, 200, 10, s.count)}
      <div class="row tight"><button class="btn primary" id="i-run">${icon('refresh', 15)} New batch</button><button class="btn" id="i-reset">Reset tally</button></div>
      <div class="callout small">Each line is a confidence interval from a fresh sample. The true mean is fixed; the intervals move. About ${Math.round(s.level * 100)}% of them should cover it.</div>`,
      `<div class="card"><div class="card-head"><h3>Intervals vs the true mean</h3><div class="legend"><span><span class="dot" style="background:var(--s1)"></span>covers μ</span><span><span class="dot" style="background:var(--bad)"></span>misses μ</span></div></div><div id="i-chart"></div></div>
       <div class="readout" id="i-read"></div>`);
    const run = (accumulate = true) => {
      const P = POPS[s.pop];
      const alpha = 1 - s.level;
      const crit = s.method === 't' ? DISTS.t.inv(1 - alpha / 2, { nu: s.n - 1 }) : normInv(1 - alpha / 2);
      const segs = []; let hits = 0, widthSum = 0;
      for (let i = 0; i < s.count; i++) {
        const x = Array.from({ length: s.n }, P.gen);
        const m = mean(x), sdev = s.method === 'z' ? P.sigma : sd(x);
        const half = (crit * sdev) / Math.sqrt(s.n);
        const hit = m - half <= P.mu && P.mu <= m + half;
        if (hit) hits++;
        widthSum += 2 * half;
        segs.push({ x1: m - half, x2: m + half, y1: i + 1, y2: i + 1, color: hit ? 'var(--s1)' : 'var(--bad)', width: s.count > 120 ? 1.5 : 2.5, m, hit });
      }
      if (accumulate) { s.total += s.count; s.hits += hits; }
      const spread = Math.max(...segs.map((g) => Math.max(Math.abs(g.x1 - P.mu), Math.abs(g.x2 - P.mu))));
      plot($('#i-chart', el), {
        height: Math.max(320, Math.min(560, s.count * 3.2)), x: { min: P.mu - spread * 1.05, max: P.mu + spread * 1.05, label: 'value' }, y: { min: 0, max: s.count + 1, hide: true },
        series: [{ type: 'segments', segs }, { type: 'dots', r: 2.5, ring: 0, color: 'var(--text-2)', points: segs.map((g) => [g.m, g.y1]) }, { type: 'vline', x: P.mu, label: `true μ = ${fmtNum(P.mu, 3)}`, color: 'var(--text)', dash: false, width: 2 }],
        crosshair: false,
        tooltip: (x, y) => { const g = segs[Math.round(y) - 1]; return g ? `<b>Interval #${Math.round(y)}</b><br>[${fmtNum(g.x1, 3)}, ${fmtNum(g.x2, 3)}]<br>${g.hit ? '✓ covers μ' : '✗ misses μ'}` : null; },
      });
      $('#i-read', el).innerHTML = r('This batch', `${hits}/${s.count} = ${Math.round((hits / s.count) * 100)}%`) + r('All batches', s.total ? `${fmtNum((s.hits / s.total) * 100, 3)}%` : '—') + r('Intervals so far', s.total) + r('Nominal level', `${Math.round(s.level * 100)}%`) + r('Average width', fmtNum(widthSum / s.count, 3)) + r('Critical value', fmtNum(crit, 4));
    };
    const reset = () => { s.total = 0; s.hits = 0; run(); };
    $('#i-pop', el).onchange = (e) => { s.pop = e.target.value; reset(); };
    $('#i-level', el).onchange = (e) => { s.level = Number(e.target.value); reset(); };
    $('#i-method', el).onchange = (e) => { s.method = e.target.value; reset(); };
    bindRange(el, 'i-n', s, 'n', null, reset);
    bindRange(el, 'i-count', s, 'count', null, () => run());
    $('#i-run', el).onclick = () => run();
    $('#i-reset', el).onclick = reset;
    run();
  },

  // ------------------------------------------------ Power
  power(el) {
    const s = ST.power;
    layout(el, `${sel('w-alt', 'Alternative hypothesis', [['greater', 'H₁: μ > μ₀ (right-tailed)'], ['less', 'H₁: μ < μ₀ (left-tailed)'], ['two', 'H₁: μ ≠ μ₀ (two-sided)']], s.alt)}
      ${ctl('w-mu1', 'True mean μ (under H₁)', -2, 2, 0.05, s.mu1)}
      ${ctl('w-sigma', 'Population σ', 0.2, 3, 0.1, s.sigma)}
      ${ctl('w-n', 'Sample size n', 2, 200, 1, s.n)}
      ${sel('w-alpha', 'Significance level α', [[0.01, '0.01'], [0.05, '0.05'], [0.1, '0.10']], s.alpha)}
      <div class="callout small">z-test of $H_0:\\mu=0$ with $\\sigma$ known. Blue = sampling distribution of $\\bar X$ if $H_0$ is true; orange = if the true mean is $\\mu$.</div>`,
      `<div class="card"><div class="card-head"><h3>Sampling distributions of $\\bar X$</h3></div><div id="w-chart"></div></div>
       <div class="readout" id="w-read"></div>
       <div class="card"><div class="card-head"><h3>Power function $\\beta(\\mu)=P_\\mu(\\text{reject }H_0)$</h3></div><div id="w-curve"></div></div>`);
    const powerAt = (mu, se, cl, cr) => s.alt === 'greater' ? 1 - normCdf(cr, mu, se) : s.alt === 'less' ? normCdf(cl, mu, se) : normCdf(cl, mu, se) + 1 - normCdf(cr, mu, se);
    const run = () => {
      const se = s.sigma / Math.sqrt(s.n), mu0 = s.mu0;
      const z = s.alt === 'two' ? normInv(1 - s.alpha / 2) : normInv(1 - s.alpha);
      const cr = s.alt === 'less' ? Infinity : mu0 + z * se, cl = s.alt === 'greater' ? -Infinity : mu0 - z * se;
      const reject = (x) => x > cr || x < cl;
      const lo = Math.min(mu0, s.mu1) - 4 * se, hi = Math.max(mu0, s.mu1) + 4 * se;
      const xs = linspace(lo, hi, 500);
      const runs = (pred, f) => { const out = []; let cur = []; for (const x of xs) { if (pred(x)) cur.push([x, f(x)]); else if (cur.length) { out.push(cur); cur = []; } } if (cur.length) out.push(cur); return out; };
      const f0 = (x) => normPdf(x, mu0, se), f1 = (x) => normPdf(x, s.mu1, se);
      const series = [
        ...runs(reject, f0).map((p) => ({ type: 'area', color: 'var(--s1)', opacity: 0.45, points: p })),
        ...runs((x) => !reject(x), f1).map((p) => ({ type: 'area', color: 'var(--s2)', opacity: 0.22, points: p })),
        { type: 'line', name: 'H₀: μ = 0', color: 'var(--s1)', points: xs.map((x) => [x, f0(x)]) },
        { type: 'line', name: `H₁: μ = ${s.mu1}`, color: 'var(--s2)', points: xs.map((x) => [x, f1(x)]) },
      ];
      if (isFinite(cr)) series.push({ type: 'vline', x: cr, label: `c = ${fmtNum(cr, 3)}`, color: 'var(--text-2)' });
      if (isFinite(cl)) series.push({ type: 'vline', x: cl, label: `c = ${fmtNum(cl, 3)}`, color: 'var(--text-2)', anchor: 'end' });
      plot($('#w-chart', el), { height: 300, x: { min: lo, max: hi, label: 'x̄' }, y: { min: 0, label: 'density' }, series,
        tooltip: (x) => `<b>x̄ = ${fmtNum(x, 3)}</b><br>${reject(x) ? '<span style="color:var(--bad)">reject H₀</span>' : 'do not reject H₀'}<br>f₀ = ${fmtNum(f0(x), 3)} · f₁ = ${fmtNum(f1(x), 3)}` });
      const pw = powerAt(s.mu1, se, cl, cr);
      const isNull = Math.abs(s.mu1 - mu0) < 1e-9;
      $('#w-read', el).innerHTML = r('α (Type I, blue area)', fmtNum(s.alpha, 3)) + r(isNull ? 'H₁ = H₀ here' : 'β (Type II, orange area)', isNull ? '—' : fmtNum(1 - pw, 4)) + r('Power 1 − β', fmtNum(pw, 4)) + r('Std. error σ/√n', fmtNum(se, 4)) + r('Effect size (μ−μ₀)/σ', fmtNum((s.mu1 - mu0) / s.sigma, 3));
      const mus = linspace(-2, 2, 200);
      plot($('#w-curve', el), { height: 220, x: { min: -2, max: 2, label: 'true μ' }, y: { min: 0, max: 1, label: 'power' },
        series: [{ type: 'line', name: 'Power', color: 'var(--s7)', points: mus.map((m) => [m, powerAt(m, se, cl, cr)]) }, { type: 'hline', y: s.alpha, label: `α = ${s.alpha}`, color: 'var(--text-3)' }, { type: 'dots', color: 'var(--s2)', r: 6, points: [[s.mu1, pw]] }],
        tooltip: (x) => `<b>μ = ${fmtNum(x, 3)}</b><br>power = ${fmtNum(powerAt(x, se, cl, cr), 4)}` });
    };
    $('#w-alt', el).onchange = (e) => { s.alt = e.target.value; run(); };
    $('#w-alpha', el).onchange = (e) => { s.alpha = Number(e.target.value); run(); };
    bindRange(el, 'w-mu1', s, 'mu1', null, run);
    bindRange(el, 'w-sigma', s, 'sigma', null, run);
    bindRange(el, 'w-n', s, 'n', null, run);
    run();
  },

  // ------------------------------------------------ Likelihood
  likelihood(el) {
    const s = ST.likelihood;
    const M = {
      bernoulli: { name: 'Bernoulli(p)', param: 'p', tMin: 0.02, tMax: 0.98, step: 0.01, gen: (t) => (Math.random() < t ? 1 : 0), valid: (x) => x === 0 || x === 1,
        ll: (t, d) => { const n = d.length, k = d.reduce((a, b) => a + b, 0); return k * Math.log(t) + (n - k) * Math.log(1 - t); }, mle: (d) => mean(d), info: (t, n) => n / (t * (1 - t)), dom: () => [0.001, 0.999], tex: String.raw`\ell(p)=\textstyle\sum x_i\log p+(n-\sum x_i)\log(1-p),\quad \hat p=\bar x,\quad I_n(p)=\frac{n}{p(1-p)}` },
      poisson: { name: 'Poisson(λ)', param: 'λ', tMin: 0.2, tMax: 10, step: 0.1, gen: (t) => rpois(t), valid: (x) => x >= 0 && Number.isInteger(x),
        ll: (t, d) => d.reduce((a, b) => a + b, 0) * Math.log(t) - d.length * t, mle: (d) => mean(d), info: (t, n) => n / t, dom: (h, se) => [Math.max(0.005, h - 5 * se), h + 5 * se], tex: String.raw`\ell(\lambda)=\textstyle\sum x_i\log\lambda-n\lambda+c,\quad \hat\lambda=\bar x,\quad I_n(\lambda)=\frac{n}{\lambda}` },
      exponential: { name: 'Exponential(λ) (rate)', param: 'λ', tMin: 0.2, tMax: 5, step: 0.05, gen: (t) => rexp(t), valid: (x) => x > 0,
        ll: (t, d) => d.length * Math.log(t) - t * d.reduce((a, b) => a + b, 0), mle: (d) => 1 / mean(d), info: (t, n) => n / (t * t), dom: (h, se) => [Math.max(0.005, h - 5 * se), h + 5 * se], tex: String.raw`\ell(\lambda)=n\log\lambda-\lambda\textstyle\sum x_i,\quad \hat\lambda=1/\bar x,\quad I_n(\lambda)=\frac{n}{\lambda^2}` },
      normal: { name: 'Normal(μ, σ = 1)', param: 'μ', tMin: -3, tMax: 3, step: 0.1, gen: (t) => t + randn(), valid: (x) => isFinite(x),
        ll: (t, d) => -0.5 * d.reduce((a, b) => a + (b - t) ** 2, 0), mle: (d) => mean(d), info: (t, n) => n, dom: (h, se) => [h - 5 * se, h + 5 * se], tex: String.raw`\ell(\mu)=-\tfrac12\textstyle\sum(x_i-\mu)^2+c,\quad \hat\mu=\bar x,\quad I_n(\mu)=n` },
    };
    const gen = () => { const m = M[s.model]; s.data = Array.from({ length: s.n }, () => { const v = m.gen(s.truth); return Math.round(v * 1000) / 1000; }); };
    if (!s.data) gen();
    const draw = () => {
      const m = M[s.model];
      layout(el, `${sel('l-model', 'Model', Object.entries(M).map(([k, v]) => [k, v.name]), s.model)}
        ${ctl('l-truth', `True ${m.param} (for simulation)`, m.tMin, m.tMax, m.step, s.truth)}
        ${ctl('l-n', 'Sample size n', 1, 200, 1, s.n)}
        <button class="btn primary" id="l-gen">${icon('refresh', 15)} Draw new sample</button>
        <div class="ctl"><label>Data (edit freely — comma separated)</label><textarea id="l-data" rows="5" class="mono small">${s.data.join(', ')}</textarea></div>
        <div class="callout small">Dashed curve: quadratic approximation $-\\tfrac12 I_n(\\hat\\theta)(\\theta-\\hat\\theta)^2$. More data → sharper peak → more information → smaller SE.</div>`,
        `<div class="card"><div class="card-head"><h3>Relative log-likelihood $\\ell(\\theta)-\\ell(\\hat\\theta)$</h3></div><div id="l-chart"></div></div>
         <div class="readout" id="l-read"></div>
         <div class="card">$$${m.tex}$$</div>`);
      $('#l-model', el).onchange = (e) => { s.model = e.target.value; const mm = M[s.model]; s.truth = +((mm.tMin + mm.tMax) / (s.model === 'normal' ? 2 : 3)).toFixed(2); gen(); draw(); renderMath(el); };
      bindRange(el, 'l-truth', s, 'truth', null, () => { gen(); $('#l-data', el).value = s.data.join(', '); update(); });
      bindRange(el, 'l-n', s, 'n', null, () => { gen(); $('#l-data', el).value = s.data.join(', '); update(); });
      $('#l-gen', el).onclick = () => { gen(); $('#l-data', el).value = s.data.join(', '); update(); };
      $('#l-data', el).oninput = (e) => { const d = e.target.value.split(/[,\s;]+/).filter(Boolean).map(Number); if (d.length && d.every(m.valid)) { s.data = d; update(); } };
      update();
    };
    const update = () => {
      const m = M[s.model], d = s.data, n = d.length;
      if (!n) return;
      const h = m.mle(d);
      const I = m.info(h, n);
      const se = 1 / Math.sqrt(I);
      const boundary = !isFinite(se) || (s.model === 'bernoulli' && (h <= 0 || h >= 1));
      const [lo, hi] = s.model === 'bernoulli' ? m.dom() : m.dom(h, isFinite(se) ? se : 1);
      const lmax = boundary ? Math.max(...linspace(lo, hi, 400).map((t) => m.ll(t, d))) : m.ll(h, d);
      const ts = linspace(lo, hi, 400);
      const rel = ts.map((t) => [t, m.ll(t, d) - lmax]);
      // likelihood interval: where rel >= -1.92
      const inside = rel.filter((p) => p[1] >= -1.92);
      const series = [
        { type: 'line', name: 'log-likelihood', color: 'var(--s1)', width: 2.5, points: rel },
        ...(boundary ? [] : [{ type: 'line', name: 'quadratic approx.', color: 'var(--s2)', dash: '6 5', points: ts.map((t) => [t, -0.5 * I * (t - h) ** 2]) }]),
        { type: 'hline', y: -1.92, label: '−1.92 (95% likelihood interval)', color: 'var(--text-3)' },
        { type: 'vline', x: h, label: `MLE = ${fmtNum(h, 3)}`, color: 'var(--text)', dash: false },
        { type: 'vline', x: s.truth, label: `true = ${s.truth}`, color: 'var(--text-3)', anchor: 'end', labelOffset: 16 },
      ];
      plot($('#l-chart', el), { height: 320, x: { min: lo, max: hi, label: m.param }, y: { min: -6, max: 0.4, label: 'ℓ(θ) − ℓ(θ̂)' }, series,
        tooltip: (x) => `<b>${m.param} = ${fmtNum(x, 3)}</b><br>ℓ − ℓ̂ = ${fmtNum(m.ll(x, d) - lmax, 3)}<br>likelihood ratio = ${fmtNum(Math.exp(m.ll(x, d) - lmax), 3)}` });
      $('#l-read', el).innerHTML = r('n', n) + r(`MLE ${m.param}̂`, fmtNum(h, 4)) + r('Fisher info Iₙ(θ̂)', boundary ? '∞ (boundary)' : fmtNum(I, 4)) + r('SE = 1/√Iₙ', boundary ? '—' : fmtNum(se, 4))
        + r('Wald 95% CI', boundary ? '—' : `[${fmtNum(h - 1.96 * se, 3)}, ${fmtNum(h + 1.96 * se, 3)}]`) + r('Likelihood interval', inside.length ? `[${fmtNum(inside[0][0], 3)}, ${fmtNum(inside[inside.length - 1][0], 3)}]` : '—');
    };
    draw();
  },

  // ------------------------------------------------ Bayes
  bayes(el) {
    const s = ST.bayes;
    layout(el, `${ctl('b-a', 'Prior α (prior "successes")', 0.5, 30, 0.5, s.a)}
      ${ctl('b-b', 'Prior β (prior "failures")', 0.5, 30, 0.5, s.b)}
      <div class="divider" style="margin:2px 0"></div>
      ${ctl('b-n', 'Trials n', 0, 200, 1, s.n)}
      ${ctl('b-x', 'Successes x', 0, 200, 1, s.x)}
      <div class="row tight"><button class="btn" id="b-s">+ Success</button><button class="btn" id="b-f">+ Failure</button><button class="btn ghost" id="b-r">Reset data</button></div>
      <div class="callout small">Prior Beta(α, β) + data → posterior $\\text{Beta}(\\alpha+x,\\ \\beta+n-x)$. The posterior mean is a weighted average of the prior mean and $\\hat p = x/n$.</div>`,
      `<div class="card"><div id="b-chart"></div></div><div class="readout" id="b-read"></div>`);
    const betaPdf = (p, a, b) => (p <= 0 || p >= 1 ? 0 : Math.exp((a - 1) * Math.log(p) + (b - 1) * Math.log(1 - p) - lbeta(a, b)));
    const betaQ = (q, a, b) => bisectQuantile((p) => betaI(p, a, b), q, 0, 1);
    const run = () => {
      if (s.x > s.n) s.x = s.n;
      $('#b-x', el).max = s.n; $('#b-x', el).value = s.x; $('#b-x-o', el).textContent = s.x;
      const A = s.a + s.x, B = s.b + s.n - s.x;
      const ps = linspace(0.0005, 0.9995, 500);
      const lo = betaQ(0.025, A, B), hi = betaQ(0.975, A, B);
      const prior = ps.map((p) => [p, betaPdf(p, s.a, s.b)]);
      const lik = s.n ? ps.map((p) => [p, betaPdf(p, s.x + 1, s.n - s.x + 1)]) : null;
      const post = ps.map((p) => [p, betaPdf(p, A, B)]);
      const series = [
        { type: 'area', color: 'var(--s3)', opacity: 0.25, points: post.filter((p) => p[0] >= lo && p[0] <= hi) },
        { type: 'line', name: `Prior Beta(${s.a}, ${s.b})`, color: 'var(--s1)', points: prior },
        ...(lik ? [{ type: 'line', name: 'Likelihood (scaled)', color: 'var(--s2)', dash: '6 5', points: lik }] : []),
        { type: 'line', name: `Posterior Beta(${A}, ${B})`, color: 'var(--s3)', width: 2.8, points: post },
      ];
      plot($('#b-chart', el), { height: 340, x: { min: 0, max: 1, label: 'p' }, y: { min: 0, max: capY([...prior, ...post, ...(lik || [])]), label: 'density' }, series });
      const pm = A / (A + B), mode = A > 1 && B > 1 ? (A - 1) / (A + B - 2) : NaN;
      $('#b-read', el).innerHTML = r('Prior mean', fmtNum(s.a / (s.a + s.b), 4)) + r('MLE x/n', s.n ? fmtNum(s.x / s.n, 4) : '—') + r('Posterior mean', fmtNum(pm, 4)) + r('Posterior mode (MAP)', isFinite(mode) ? fmtNum(mode, 4) : '—')
        + r('95% credible interval', `[${fmtNum(lo, 3)}, ${fmtNum(hi, 3)}]`) + r('Weight on data', fmtNum(s.n / (s.a + s.b + s.n), 3));
    };
    bindRange(el, 'b-a', s, 'a', null, run);
    bindRange(el, 'b-b', s, 'b', null, run);
    bindRange(el, 'b-n', s, 'n', null, run);
    bindRange(el, 'b-x', s, 'x', null, run);
    const sync = () => { $('#b-n', el).value = s.n; $('#b-n-o', el).textContent = s.n; run(); };
    $('#b-s', el).onclick = () => { s.n++; s.x++; sync(); };
    $('#b-f', el).onclick = () => { s.n++; sync(); };
    $('#b-r', el).onclick = () => { s.n = 0; s.x = 0; sync(); };
    run();
  },

  // ------------------------------------------------ LLN
  lln(el) {
    const s = ST.lln;
    const D = {
      coin: { name: 'Fair coin (Bernoulli 0.5)', mu: 0.5, sigma: 0.5, gen: () => (Math.random() < 0.5 ? 1 : 0) },
      die: { name: 'Fair die', mu: 3.5, sigma: Math.sqrt(35 / 12), gen: () => 1 + Math.floor(Math.random() * 6) },
      exp: { name: 'Exponential(1)', mu: 1, sigma: 1, gen: () => rexp(1) },
      t2: { name: "Student's t(2) — infinite variance", mu: 0, sigma: NaN, gen: () => rt(2) },
      cauchy: { name: 'Cauchy — no mean at all', mu: 0, sigma: NaN, gen: () => rcauchy() },
    };
    layout(el, `${sel('n-dist', 'Distribution', Object.entries(D).map(([k, v]) => [k, v.name]), s.dist)}
      ${ctl('n-paths', 'Number of sample paths', 1, 3, 1, s.paths)}
      ${sel('n-N', 'Number of draws', [[200, '200'], [1000, '1,000'], [2000, '2,000'], [10000, '10,000']], s.N)}
      <label class="row small"><input type="checkbox" id="n-log" ${s.log ? 'checked' : ''}> Logarithmic n-axis</label>
      <button class="btn primary" id="n-run">${icon('refresh', 15)} New paths</button>
      <div class="callout small">WLLN: $\\bar X_n \\xrightarrow{p} \\mu$. The dashed band is $\\mu\\pm2\\sigma/\\sqrt n$ (from Chebyshev/CLT). Try the Cauchy: the running mean never settles.</div>`,
      `<div class="card"><div class="card-head"><h3>Running average $\\bar X_n$</h3></div><div id="n-chart"></div></div><div class="readout" id="n-read"></div>`);
    const run = () => {
      const P = D[s.dist];
      const cols = ['var(--s1)', 'var(--s2)', 'var(--s3)'];
      const step = Math.max(1, Math.floor(s.N / 800));
      const tx = (n) => (s.log ? Math.log10(n) : n);
      const paths = [], finals = [];
      for (let k = 0; k < s.paths; k++) {
        let sum = 0; const pts = [];
        for (let n = 1; n <= s.N; n++) { sum += P.gen(); if (n <= 50 || n % step === 0 || n === s.N) pts.push([tx(n), sum / n]); }
        paths.push({ type: 'line', name: `Path ${k + 1}`, color: cols[k], width: 1.8, points: pts });
        finals.push(sum / s.N);
      }
      const band = [];
      if (isFinite(P.sigma)) {
        const ns = Array.from({ length: 200 }, (_, i) => Math.round(Math.exp(Math.log(2) + (Math.log(s.N) - Math.log(2)) * i / 199)));
        band.push({ type: 'line', name: 'μ ± 2σ/√n', color: 'var(--text-3)', dash: '4 4', width: 1.2, points: ns.map((n) => [tx(n), P.mu + (2 * P.sigma) / Math.sqrt(n)]) });
        band.push({ type: 'line', legend: false, color: 'var(--text-3)', dash: '4 4', width: 1.2, points: ns.map((n) => [tx(n), P.mu - (2 * P.sigma) / Math.sqrt(n)]) });
      }
      const allY = paths.flatMap((p) => p.points.slice(Math.min(5, p.points.length - 1)).map((q) => q[1]));
      const spread = Math.max(Math.abs(Math.min(...allY) - P.mu), Math.abs(Math.max(...allY) - P.mu), isFinite(P.sigma) ? P.sigma * 0.8 : 1);
      plot($('#n-chart', el), {
        height: 330, x: { min: tx(1), max: tx(s.N), label: s.log ? 'n (log scale)' : 'n', ...(s.log ? { ticks: [0, 1, 2, 3, 4].filter((v) => v <= Math.log10(s.N)), format: (v) => String(Math.round(10 ** v)) } : {}) },
        y: { min: P.mu - spread * 1.1, max: P.mu + spread * 1.1, label: 'running mean' },
        series: [...band, ...paths, { type: 'hline', y: P.mu, label: s.dist === 'cauchy' ? 'median = 0 (no mean!)' : `μ = ${P.mu}`, color: 'var(--text)' }],
        tooltip: (x) => { const n = s.log ? Math.round(10 ** x) : Math.round(x); return `<b>n ≈ ${n}</b>`; },
      });
      $('#n-read', el).innerHTML = r('True mean μ', s.dist === 'cauchy' ? 'none' : P.mu) + finals.map((f, i) => r(`Path ${i + 1} at n = ${s.N}`, fmtNum(f, 4))).join('') + (isFinite(P.sigma) ? r('2σ/√N', fmtNum((2 * P.sigma) / Math.sqrt(s.N), 4)) : '');
    };
    $('#n-dist', el).onchange = (e) => { s.dist = e.target.value; run(); };
    $('#n-N', el).onchange = (e) => { s.N = Number(e.target.value); run(); };
    $('#n-log', el).onchange = (e) => { s.log = e.target.checked; run(); };
    bindRange(el, 'n-paths', s, 'paths', null, run);
    $('#n-run', el).onclick = run;
    run();
  },

  // ------------------------------------------------ Estimators
  estimators(el) {
    const s = ST.estimators;
    const POPS = {
      normal: { name: 'Normal(0, 1)', gen: () => randn(), note: 'For normal data the sample mean is the UMVUE — it has the smallest variance. The median is about 64% as efficient (2/π).' },
      uniform: { name: 'Uniform(−1, 1)', gen: () => runif(-1, 1), note: 'For uniform data the midrange wins: its variance shrinks like 1/n² rather than 1/n, because the extremes carry the information about the endpoints.' },
      laplace: { name: 'Laplace(0, 1) — heavier tails', gen: () => rlaplace(0, 1), note: 'With heavier tails the median beats the mean (the median is the MLE of the Laplace location).' },
      t3: { name: "Student's t(3) — heavy tails", gen: () => rt(3), note: 'Heavy tails: occasional extreme values hurt the mean and destroy the midrange, while the median is robust.' },
      cauchy: { name: 'Cauchy — no mean', gen: () => rcauchy(), note: 'The sample mean of Cauchy data is itself Cauchy — it never improves with n. The median is consistent.' },
    };
    layout(el, `${sel('e-pop', 'Population (true center θ = 0)', Object.entries(POPS).map(([k, v]) => [k, v.name]), s.pop)}
      ${ctl('e-n', 'Sample size n', 3, 200, 1, s.n)}
      ${ctl('e-reps', 'Simulated samples', 500, 10000, 500, s.reps)}
      <button class="btn primary" id="e-run">${icon('refresh', 15)} Resimulate</button>
      <div class="callout small" id="e-note"></div>`,
      `<div class="card"><div class="card-head"><h3>Sampling distributions of three estimators of θ</h3></div><div id="e-chart"></div></div>
       <div class="card"><div class="table-wrap"><table class="table" id="e-table"></table></div><p class="small faint" style="margin:8px 0 0">MSE = Variance + Bias². Relative efficiency = MSE(best) / MSE(estimator).</p></div>`);
    const run = () => {
      const P = POPS[s.pop];
      const est = { mean: [], median: [], midrange: [] };
      for (let k = 0; k < s.reps; k++) {
        const x = Array.from({ length: s.n }, P.gen);
        let mn = Infinity, mx = -Infinity; for (const v of x) { if (v < mn) mn = v; if (v > mx) mx = v; }
        est.mean.push(mean(x)); est.median.push(median(x)); est.midrange.push((mn + mx) / 2);
      }
      const med = est.median.slice().sort((a, b) => a - b);
      const R = Math.max(0.05, 4.5 * Math.max(Math.abs(quantile(med, 0.01)), Math.abs(quantile(med, 0.99))) / 2.33 * 1.0);
      const xs = linspace(-R, R, 160);
      const cols = { mean: 'var(--s1)', median: 'var(--s2)', midrange: 'var(--s3)' };
      const names = { mean: 'Sample mean', median: 'Sample median', midrange: 'Midrange (min+max)/2' };
      const series = Object.keys(est).map((k) => ({ type: 'line', name: names[k], color: cols[k], width: 2.4, points: kde(est[k].filter((v) => Math.abs(v) < R * 3), xs) }));
      plot($('#e-chart', el), { height: 320, x: { min: -R, max: R, label: 'estimate of θ (truth = 0)' }, y: { min: 0, max: capY(series.flatMap((x) => x.points)), label: 'density' }, series: [...series, { type: 'vline', x: 0, color: 'var(--text-3)' }] });
      const stats = Object.keys(est).map((k) => { const v = est[k]; const b = mean(v); const va = variance(v, false); return { k, b, va, mse: va + b * b }; });
      const best = Math.min(...stats.map((x) => x.mse));
      $('#e-table', el).innerHTML = `<thead><tr><th>Estimator</th><th class="num">Bias</th><th class="num">Variance</th><th class="num">MSE</th><th class="num">Rel. efficiency</th></tr></thead><tbody>${stats.map((x) => `<tr>
        <td><span class="row tight"><span class="dot" style="background:${cols[x.k]}"></span>${names[x.k]} ${x.mse === best ? '<span class="badge good">best</span>' : ''}</span></td>
        <td class="num mono">${fmtNum(x.b, 4)}</td><td class="num mono">${fmtNum(x.va, 4)}</td><td class="num mono"><b>${fmtNum(x.mse, 4)}</b></td><td class="num mono">${x.mse / best > 1000 ? '≈ 0' : fmtNum(best / x.mse, 3)}</td></tr>`).join('')}</tbody>`;
      $('#e-note', el).textContent = P.note;
    };
    $('#e-pop', el).onchange = (e) => { s.pop = e.target.value; run(); };
    bindRange(el, 'e-n', s, 'n', null, run);
    bindRange(el, 'e-reps', s, 'reps', null, run);
    $('#e-run', el).onclick = run;
    run();
  },
};
