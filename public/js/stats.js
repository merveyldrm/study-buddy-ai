// Statistics engine: special functions, distributions (pdf/cdf/quantile/sample), summaries.

const LG = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
  -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];

export function lgamma(x) {
  if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
  x -= 1;
  let a = LG[0];
  const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += LG[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}
export const gammaFn = (x) => Math.exp(lgamma(x));
export const lbeta = (a, b) => lgamma(a) + lgamma(b) - lgamma(a + b);
export function lchoose(n, k) { return lgamma(n + 1) - lgamma(k + 1) - lgamma(n - k + 1); }

// Regularized lower incomplete gamma P(a, x)
export function gammaP(a, x) {
  if (x <= 0) return 0;
  if (x < a + 1) {
    let ap = a, sum = 1 / a, del = sum;
    for (let n = 0; n < 1000; n++) { ap += 1; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-15) break; }
    return Math.min(1, sum * Math.exp(-x + a * Math.log(x) - lgamma(a)));
  }
  // continued fraction for Q
  const FP = 1e-300;
  let b = x + 1 - a, c = 1 / FP, d = 1 / b, h = d;
  for (let i = 1; i < 1000; i++) {
    const an = -i * (i - a); b += 2;
    d = an * d + b; if (Math.abs(d) < FP) d = FP;
    c = b + an / c; if (Math.abs(c) < FP) c = FP;
    d = 1 / d; const del = d * c; h *= del;
    if (Math.abs(del - 1) < 1e-15) break;
  }
  return Math.max(0, 1 - Math.exp(-x + a * Math.log(x) - lgamma(a)) * h);
}

function betacf(a, b, x) {
  const FP = 1e-300, qab = a + b, qap = a + 1, qam = a - 1;
  let c = 1, d = 1 - qab * x / qap;
  if (Math.abs(d) < FP) d = FP;
  d = 1 / d; let h = d;
  for (let m = 1; m <= 1000; m++) {
    const m2 = 2 * m;
    let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < FP) d = FP;
    c = 1 + aa / c; if (Math.abs(c) < FP) c = FP;
    d = 1 / d; h *= d * c;
    aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
    d = 1 + aa * d; if (Math.abs(d) < FP) d = FP;
    c = 1 + aa / c; if (Math.abs(c) < FP) c = FP;
    d = 1 / d; const del = d * c; h *= del;
    if (Math.abs(del - 1) < 1e-15) break;
  }
  return h;
}
// Regularized incomplete beta I_x(a, b)
export function betaI(x, a, b) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(-lbeta(a, b) + a * Math.log(x) + b * Math.log(1 - x));
  if (x < (a + 1) / (a + b + 2)) return bt * betacf(a, b, x) / a;
  return 1 - bt * betacf(b, a, 1 - x) / b;
}

export function normPdf(x, mu = 0, s = 1) { const z = (x - mu) / s; return Math.exp(-0.5 * z * z) / (s * Math.sqrt(2 * Math.PI)); }
export function normCdf(x, mu = 0, s = 1) {
  const z = (x - mu) / s;
  if (!isFinite(z)) return z > 0 ? 1 : 0;
  const p = gammaP(0.5, z * z / 2);
  return z >= 0 ? 0.5 + 0.5 * p : 0.5 - 0.5 * p;
}
// Acklam's inverse normal with one Newton refinement
export function normInv(p, mu = 0, s = 1) {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const pl = 0.02425; let q, r, x;
  if (p < pl) { q = Math.sqrt(-2 * Math.log(p)); x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  else if (p <= 1 - pl) { q = p - 0.5; r = q * q; x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1); }
  else { q = Math.sqrt(-2 * Math.log(1 - p)); x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  const e = normCdf(x) - p; const u = e * Math.sqrt(2 * Math.PI) * Math.exp(x * x / 2);
  x = x - u / (1 + x * u / 2);
  return mu + s * x;
}

// Generic continuous quantile by bisection on a bracket
export function bisectQuantile(cdf, p, lo, hi) {
  let a = lo, b = hi;
  for (let k = 0; k < 60 && cdf(b) < p; k++) b = b + (b - a) * 2;
  for (let k = 0; k < 60 && cdf(a) > p; k++) a = a - (b - a) * 2;
  for (let i = 0; i < 200; i++) { const m = (a + b) / 2; if (cdf(m) < p) a = m; else b = m; if (b - a < 1e-12 * Math.max(1, Math.abs(m))) break; }
  return (a + b) / 2;
}

// ---------- Random generators ----------
export const runif = (a = 0, b = 1) => a + (b - a) * Math.random();
let spare = null;
export function randn() {
  if (spare != null) { const s = spare; spare = null; return s; }
  let u, v, s;
  do { u = Math.random() * 2 - 1; v = Math.random() * 2 - 1; s = u * u + v * v; } while (s === 0 || s >= 1);
  const m = Math.sqrt(-2 * Math.log(s) / s);
  spare = v * m; return u * m;
}
export function rgamma(shape, rate = 1) {
  if (shape < 1) return rgamma(shape + 1, rate) * Math.pow(Math.random(), 1 / shape);
  const d = shape - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x, v;
    do { x = randn(); v = 1 + c * x; } while (v <= 0);
    v = v * v * v; const u = Math.random();
    if (u < 1 - 0.0331 * x ** 4 || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v / rate;
  }
}
export const rbeta = (a, b) => { const x = rgamma(a), y = rgamma(b); return x / (x + y); };
export const rchisq = (k) => rgamma(k / 2, 0.5);
export const rt = (nu) => randn() / Math.sqrt(rchisq(nu) / nu);
export const rexp = (rate = 1) => -Math.log(1 - Math.random()) / rate;
export function rpois(l) {
  if (l > 40) return Math.max(0, Math.round(l + Math.sqrt(l) * randn()));
  const L = Math.exp(-l); let k = 0, p = 1;
  do { k++; p *= Math.random(); } while (p > L);
  return k - 1;
}
export function rbinom(n, p) { let s = 0; for (let i = 0; i < n; i++) if (Math.random() < p) s++; return s; }
export const rgeom = (p) => Math.max(1, Math.ceil(Math.log(1 - Math.random()) / Math.log(1 - p)));
export const rcauchy = (x0 = 0, g = 1) => x0 + g * Math.tan(Math.PI * (Math.random() - 0.5));
export const rlaplace = (mu = 0, b = 1) => { const u = Math.random() - 0.5; return mu - b * Math.sign(u) * Math.log(1 - 2 * Math.abs(u)); };

// ---------- Summaries ----------
export const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
export function variance(a, unbiased = true) { const m = mean(a); return a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - (unbiased ? 1 : 0)); }
export const sd = (a) => Math.sqrt(variance(a));
export function median(a) { const s = a.slice().sort((x, y) => x - y); const n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; }
export function trimmedMean(a, f = 0.1) { const s = a.slice().sort((x, y) => x - y); const k = Math.floor(s.length * f); return mean(s.slice(k, s.length - k)); }
export function histogram(data, bins, lo, hi) {
  const w = (hi - lo) / bins; const counts = new Array(bins).fill(0);
  for (const v of data) { if (v < lo || v > hi) continue; let i = Math.floor((v - lo) / w); if (i === bins) i--; counts[i]++; }
  return counts.map((c, i) => ({ x0: lo + i * w, x1: lo + (i + 1) * w, mid: lo + (i + 0.5) * w, count: c, density: c / (data.length * w) }));
}
export function quantile(sorted, p) { const i = (sorted.length - 1) * p; const lo = Math.floor(i), hi = Math.ceil(i); return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo); }
export function kde(data, xs, bw) {
  const n = data.length;
  const h = bw || 1.06 * Math.min(sd(data), (quantile(data.slice().sort((a, b) => a - b), 0.75) - quantile(data.slice().sort((a, b) => a - b), 0.25)) / 1.34 || sd(data)) * n ** -0.2;
  return xs.map((x) => { let s = 0; for (const v of data) s += Math.exp(-0.5 * ((x - v) / h) ** 2); return [x, s / (n * h * Math.sqrt(2 * Math.PI))]; });
}
export const linspace = (a, b, n) => Array.from({ length: n }, (_, i) => a + (b - a) * i / (n - 1));

// ---------- Distribution registry ----------
const tPdf = (x, nu) => Math.exp(lgamma((nu + 1) / 2) - lgamma(nu / 2) - 0.5 * Math.log(nu * Math.PI) - (nu + 1) / 2 * Math.log(1 + x * x / nu));
const tCdf = (x, nu) => { const ib = betaI(nu / (nu + x * x), nu / 2, 0.5); return x >= 0 ? 1 - 0.5 * ib : 0.5 * ib; };
const fPdf = (x, a, b) => x <= 0 ? 0 : Math.exp(0.5 * (a * Math.log(a * x) + b * Math.log(b) - (a + b) * Math.log(a * x + b)) - Math.log(x) - lbeta(a / 2, b / 2));
const gamPdf = (x, k, r) => x < 0 ? 0 : x === 0 ? (k === 1 ? r : k < 1 ? Infinity : 0) : Math.exp(k * Math.log(r) + (k - 1) * Math.log(x) - r * x - lgamma(k));

export const DISTS = {
  normal: {
    name: 'Normal', discrete: false,
    params: [{ key: 'mu', label: 'μ (mean)', min: -10, max: 10, step: 0.1, value: 0 }, { key: 'sigma', label: 'σ (std. dev.)', min: 0.1, max: 6, step: 0.1, value: 1 }],
    pdf: (x, p) => normPdf(x, p.mu, p.sigma), cdf: (x, p) => normCdf(x, p.mu, p.sigma), inv: (q, p) => normInv(q, p.mu, p.sigma),
    mean: (p) => p.mu, variance: (p) => p.sigma ** 2, range: (p) => [p.mu - 4.2 * p.sigma, p.mu + 4.2 * p.sigma],
    sample: (p) => p.mu + p.sigma * randn(),
    tex: String.raw`f(x)=\frac{1}{\sigma\sqrt{2\pi}}\exp\!\left(-\frac{(x-\mu)^2}{2\sigma^2}\right)`,
  },
  t: {
    name: "Student's t", discrete: false,
    params: [{ key: 'nu', label: 'ν (degrees of freedom)', min: 1, max: 60, step: 1, value: 5 }],
    pdf: (x, p) => tPdf(x, p.nu), cdf: (x, p) => tCdf(x, p.nu),
    mean: (p) => (p.nu > 1 ? 0 : NaN), variance: (p) => (p.nu > 2 ? p.nu / (p.nu - 2) : p.nu > 1 ? Infinity : NaN),
    range: (p) => { const r = p.nu < 3 ? 8 : 5.5; return [-r, r]; }, sample: (p) => rt(p.nu),
    tex: String.raw`f(x)=\frac{\Gamma(\frac{\nu+1}{2})}{\sqrt{\nu\pi}\,\Gamma(\frac{\nu}{2})}\left(1+\frac{x^2}{\nu}\right)^{-\frac{\nu+1}{2}}`,
  },
  chisq: {
    name: 'Chi-square', discrete: false,
    params: [{ key: 'k', label: 'k (degrees of freedom)', min: 1, max: 50, step: 1, value: 4 }],
    pdf: (x, p) => gamPdf(x, p.k / 2, 0.5), cdf: (x, p) => gammaP(p.k / 2, Math.max(0, x) / 2),
    mean: (p) => p.k, variance: (p) => 2 * p.k, range: (p) => [0, p.k + 6 * Math.sqrt(2 * p.k) + 2], sample: (p) => rchisq(p.k),
    tex: String.raw`f(x)=\frac{1}{2^{k/2}\Gamma(k/2)}x^{k/2-1}e^{-x/2},\ x>0`,
  },
  f: {
    name: 'F', discrete: false,
    params: [{ key: 'd1', label: 'd₁ (numerator df)', min: 1, max: 60, step: 1, value: 5 }, { key: 'd2', label: 'd₂ (denominator df)', min: 1, max: 60, step: 1, value: 10 }],
    pdf: (x, p) => fPdf(x, p.d1, p.d2), cdf: (x, p) => (x <= 0 ? 0 : betaI(p.d1 * x / (p.d1 * x + p.d2), p.d1 / 2, p.d2 / 2)),
    mean: (p) => (p.d2 > 2 ? p.d2 / (p.d2 - 2) : NaN),
    variance: (p) => (p.d2 > 4 ? 2 * p.d2 ** 2 * (p.d1 + p.d2 - 2) / (p.d1 * (p.d2 - 2) ** 2 * (p.d2 - 4)) : NaN),
    range: () => [0, 6], sample: (p) => (rchisq(p.d1) / p.d1) / (rchisq(p.d2) / p.d2),
    tex: String.raw`F=\frac{U/d_1}{V/d_2},\quad U\sim\chi^2_{d_1},\ V\sim\chi^2_{d_2}`,
  },
  exponential: {
    name: 'Exponential', discrete: false,
    params: [{ key: 'rate', label: 'λ (rate)', min: 0.1, max: 5, step: 0.05, value: 1 }],
    pdf: (x, p) => (x < 0 ? 0 : p.rate * Math.exp(-p.rate * x)), cdf: (x, p) => (x < 0 ? 0 : 1 - Math.exp(-p.rate * x)),
    inv: (q, p) => -Math.log(1 - q) / p.rate,
    mean: (p) => 1 / p.rate, variance: (p) => 1 / p.rate ** 2, range: (p) => [0, 7 / p.rate], sample: (p) => rexp(p.rate),
    tex: String.raw`f(x)=\lambda e^{-\lambda x},\ x\ge 0`,
  },
  gamma: {
    name: 'Gamma', discrete: false,
    params: [{ key: 'shape', label: 'α (shape)', min: 0.2, max: 20, step: 0.1, value: 2 }, { key: 'rate', label: 'β (rate)', min: 0.1, max: 5, step: 0.05, value: 1 }],
    pdf: (x, p) => gamPdf(x, p.shape, p.rate), cdf: (x, p) => gammaP(p.shape, p.rate * Math.max(0, x)),
    mean: (p) => p.shape / p.rate, variance: (p) => p.shape / p.rate ** 2,
    range: (p) => [0, (p.shape + 6 * Math.sqrt(p.shape) + 2) / p.rate], sample: (p) => rgamma(p.shape, p.rate),
    tex: String.raw`f(x)=\frac{\beta^\alpha}{\Gamma(\alpha)}x^{\alpha-1}e^{-\beta x},\ x>0`,
  },
  beta: {
    name: 'Beta', discrete: false,
    params: [{ key: 'a', label: 'α', min: 0.2, max: 20, step: 0.1, value: 2 }, { key: 'b', label: 'β', min: 0.2, max: 20, step: 0.1, value: 5 }],
    pdf: (x, p) => (x <= 0 || x >= 1 ? 0 : Math.exp((p.a - 1) * Math.log(x) + (p.b - 1) * Math.log(1 - x) - lbeta(p.a, p.b))),
    cdf: (x, p) => betaI(x, p.a, p.b),
    mean: (p) => p.a / (p.a + p.b), variance: (p) => p.a * p.b / ((p.a + p.b) ** 2 * (p.a + p.b + 1)), range: () => [0, 1], sample: (p) => rbeta(p.a, p.b),
    tex: String.raw`f(x)=\frac{x^{\alpha-1}(1-x)^{\beta-1}}{B(\alpha,\beta)},\ 0<x<1`,
  },
  uniform: {
    name: 'Uniform', discrete: false,
    params: [{ key: 'a', label: 'a (min)', min: -10, max: 10, step: 0.5, value: 0 }, { key: 'b', label: 'b (max)', min: -9, max: 20, step: 0.5, value: 1 }],
    pdf: (x, p) => (p.b <= p.a ? 0 : x >= p.a && x <= p.b ? 1 / (p.b - p.a) : 0), cdf: (x, p) => (p.b <= p.a ? 0 : Math.min(1, Math.max(0, (x - p.a) / (p.b - p.a)))),
    inv: (q, p) => p.a + q * (p.b - p.a),
    mean: (p) => (p.a + p.b) / 2, variance: (p) => (p.b - p.a) ** 2 / 12, range: (p) => { const w = Math.max(1, p.b - p.a); return [p.a - 0.25 * w, p.b + 0.25 * w]; }, sample: (p) => runif(p.a, p.b),
    tex: String.raw`f(x)=\frac{1}{b-a},\ a\le x\le b`,
  },
  cauchy: {
    name: 'Cauchy', discrete: false,
    params: [{ key: 'x0', label: 'x₀ (location)', min: -5, max: 5, step: 0.1, value: 0 }, { key: 'g', label: 'γ (scale)', min: 0.1, max: 5, step: 0.1, value: 1 }],
    pdf: (x, p) => 1 / (Math.PI * p.g * (1 + ((x - p.x0) / p.g) ** 2)), cdf: (x, p) => 0.5 + Math.atan((x - p.x0) / p.g) / Math.PI,
    inv: (q, p) => p.x0 + p.g * Math.tan(Math.PI * (q - 0.5)),
    mean: () => NaN, variance: () => NaN, range: (p) => [p.x0 - 10 * p.g, p.x0 + 10 * p.g], sample: (p) => rcauchy(p.x0, p.g),
    tex: String.raw`f(x)=\frac{1}{\pi\gamma\left[1+\left(\frac{x-x_0}{\gamma}\right)^2\right]}`,
  },
  binomial: {
    name: 'Binomial', discrete: true,
    params: [{ key: 'n', label: 'n (trials)', min: 1, max: 100, step: 1, value: 10 }, { key: 'p', label: 'p (success prob.)', min: 0.01, max: 0.99, step: 0.01, value: 0.3 }],
    pmf: (k, p) => (k < 0 || k > p.n || k % 1 ? 0 : Math.exp(lchoose(p.n, k) + k * Math.log(p.p) + (p.n - k) * Math.log(1 - p.p))),
    mean: (p) => p.n * p.p, variance: (p) => p.n * p.p * (1 - p.p), range: (p) => [0, p.n], sample: (p) => rbinom(p.n, p.p),
    tex: String.raw`P(X=k)=\binom{n}{k}p^k(1-p)^{n-k}`,
  },
  poisson: {
    name: 'Poisson', discrete: true,
    params: [{ key: 'lambda', label: 'λ (mean)', min: 0.1, max: 40, step: 0.1, value: 3 }],
    pmf: (k, p) => (k < 0 || k % 1 ? 0 : Math.exp(k * Math.log(p.lambda) - p.lambda - lgamma(k + 1))),
    mean: (p) => p.lambda, variance: (p) => p.lambda, range: (p) => [0, Math.ceil(p.lambda + 5 * Math.sqrt(p.lambda) + 4)], sample: (p) => rpois(p.lambda),
    tex: String.raw`P(X=k)=\frac{\lambda^k e^{-\lambda}}{k!}`,
  },
  geometric: {
    name: 'Geometric', discrete: true,
    params: [{ key: 'p', label: 'p (success prob.)', min: 0.02, max: 0.98, step: 0.01, value: 0.25 }],
    pmf: (k, p) => (k < 1 || k % 1 ? 0 : (1 - p.p) ** (k - 1) * p.p),
    mean: (p) => 1 / p.p, variance: (p) => (1 - p.p) / p.p ** 2, range: (p) => [1, Math.max(8, Math.ceil(Math.log(0.002) / Math.log(1 - p.p)))], sample: (p) => rgeom(p.p),
    tex: String.raw`P(X=k)=(1-p)^{k-1}p,\ k=1,2,\dots`,
  },
};

// Fill in generic cdf / quantile for discrete & continuous without closed forms.
for (const d of Object.values(DISTS)) {
  if (d.discrete) {
    d.cdf = (x, p) => { const [lo] = d.range(p); let s = 0; for (let k = lo; k <= Math.floor(x); k++) s += d.pmf(k, p); return Math.min(1, s); };
    d.inv = (q, p) => { const [lo] = d.range(p); let s = 0; for (let k = lo; k < 100000; k++) { s += d.pmf(k, p); if (s >= q - 1e-12) return k; } return NaN; };
  } else if (!d.inv) {
    d.inv = (q, p) => { const [a, b] = d.range(p); return bisectQuantile((x) => d.cdf(x, p), q, a, b); };
  }
  d.defaults = () => Object.fromEntries(d.params.map((x) => [x.key, x.value]));
}
