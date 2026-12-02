// Special functions on complex.js numbers: Gamma, factorial and the Riemann zeta function.
// Gamma comes from mathjs. Zeta is computed here: mathjs's zeta is accurate but takes about
// 0.5 ms per value, which is far too slow for a surface of ~20,000 samples.
import Complex from 'complex.js';
import { create, complexDependencies, gammaDependencies } from 'mathjs';

const m = create({ complexDependencies, gammaDependencies });

export function gamma(z: Complex): Complex {
  const r = m.gamma(m.complex(z.re, z.im)) as unknown as { re: number; im: number } | number;
  return typeof r === 'number' ? new Complex(r, 0) : new Complex(r.re, r.im);
}

// z! = Γ(z + 1)
export const factorial = (z: Complex) => gamma(z.add(1));

// ---------- Riemann zeta ----------
// Borwein's algorithm 2 for the Dirichlet eta function, ζ(s) = η(s) / (1 − 2^(1−s)),
// used for Re s ≥ 0; the functional equation covers Re s < 0:
//   ζ(s) = 2^s π^(s−1) sin(πs/2) Γ(1−s) ζ(1−s)
// The number of terms n grows with |Im s| to keep about 12 correct digits.

const coeffCache = new Map<number, { e: Float64Array; logk: Float64Array }>();

function coefficients(n: number) {
  let c = coeffCache.get(n);
  if (c) return c;
  // d_k = n Σ_{i=0..k} (n+i−1)! 4^i / ((n−i)! (2i)!), built from term ratios to avoid overflow.
  const d = new Float64Array(n + 1);
  let term = 1 / n, sum = 0;
  for (let i = 0; i <= n; i++) {
    sum += term;
    d[i] = n * sum;
    term *= (4 * (n + i) * (n - i)) / ((2 * i + 1) * (2 * i + 2));
  }
  // e_k = (−1)^k (d_k − d_n) / d_n, so η(s) ≈ −Σ e_k (k+1)^(−s)
  const e = new Float64Array(n);
  const logk = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    e[k] = ((k % 2 ? -1 : 1) * (d[k] - d[n])) / d[n];
    logk[k] = Math.log(k + 1);
  }
  c = { e, logk };
  coeffCache.set(n, c);
  return c;
}

function termsFor(t: number) {
  const n = (27.6 + (Math.PI * Math.abs(t)) / 2 + Math.log(3 + 6 * Math.abs(t))) / 1.763;
  return Math.min(300, Math.ceil(n / 10) * 10); // round up so only a few coefficient sets are cached
}

function zetaRight(s: Complex): Complex {
  const { e, logk } = coefficients(termsFor(s.im));
  let re = 0, im = 0;
  for (let k = 0; k < e.length; k++) {
    // (k+1)^(−s) = exp(−s · ln(k+1))
    const mag = Math.exp(-s.re * logk[k]);
    const ang = -s.im * logk[k];
    re -= e[k] * mag * Math.cos(ang);
    im -= e[k] * mag * Math.sin(ang);
  }
  const eta = new Complex(re, im);
  const denom = new Complex(1, 0).sub(new Complex(2, 0).pow(new Complex(1, 0).sub(s)));
  return eta.div(denom);
}

export function zeta(s: Complex): Complex {
  if (s.re === 1 && s.im === 0) return new Complex(Infinity, 0); // the pole
  if (s.re >= 0) return zetaRight(s);
  const oneMinus = new Complex(1, 0).sub(s);
  return new Complex(2, 0)
    .pow(s)
    .mul(new Complex(Math.PI, 0).pow(s.sub(1)))
    .mul(s.mul(Math.PI / 2).sin())
    .mul(gamma(oneMinus))
    .mul(zetaRight(oneMinus));
}
