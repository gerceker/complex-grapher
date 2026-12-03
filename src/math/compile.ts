// Turns the expression list (LaTeX from MathLive) into evaluable complex functions.
// Parsing: @cortex-js/compute-engine (LaTeX -> MathJSON). Arithmetic: complex.js.
//
// Line forms:
//   a = 2i + 3        constant              -> value shown (real literal -> slider)
//   w = az^2          relation for the output w -> always plotted; any number of lines may use w
//   f(z) = z^2 + 1    function definition   -> plotted (one parameter), callable as f(...)
//   az^2              bare expression       -> plotted if it depends on z, else value shown
//   z = cos(t)+i sin(t)  parametric curve   -> also z(s) = …, or a bare expression in t
//   y = Re(ζ(x))      real graph            -> x is a real number here; drawn where y is real
import { ComputeEngine } from '@cortex-js/compute-engine';
import Complex from 'complex.js';
import { factorial, gamma, zeta } from './special';

type Json = unknown;
type Env = Record<string, Complex>;
type Fn = (env: Env) => Complex;
type Part = { fn: Fn; z: boolean; local: boolean; value?: Complex };

export type LineResult =
  | { kind: 'empty' }
  | { kind: 'error'; error: string }
  | { kind: 'value'; value: Complex; name?: string; lhsLatex?: string; slider: boolean; constant: boolean }
  | { kind: 'plot'; label: string; fn: (x: number, y: number) => Complex }
  | { kind: 'funcdef'; name: string }
  | { kind: 'curve'; label: string; param: string; fn: (t: number) => Complex }
  | { kind: 'graph'; label: string; fn: (x: number) => Complex };

const ce = new ComputeEngine();

const CONSTANTS: Record<string, Complex> = {
  i: Complex.I,
  ImaginaryUnit: Complex.I,
  e: new Complex(Math.E, 0),
  ExponentialE: new Complex(Math.E, 0),
  Pi: new Complex(Math.PI, 0),
};
const RESERVED = new Set(['i', 'e', 'z', 'x', 'y', 'Pi', 'ImaginaryUnit', 'ExponentialE']);
// The input variables: z, and its parts x = Re z, y = Im z (so z = x + iy).
const INPUT_ERRORS: Record<string, string> = {
  z: 'z is the input variable and can’t be redefined',
  x: 'x is the input’s real part (z = x + iy) and can’t be redefined',
  y: 'y is the input’s imaginary part (z = x + iy) and can’t be redefined',
};
const BUILTIN_FUNCTION_NAMES = new Set(['Gamma', 'zeta']);
// Output variable: "w = …" states the plotted relation (like y = … in a 2D grapher), it doesn't define w.
const OUTPUT = 'w';

const UNARY: Record<string, (a: Complex) => Complex> = {
  Sin: (a) => a.sin(), Cos: (a) => a.cos(), Tan: (a) => a.tan(),
  Cot: (a) => a.cot(), Sec: (a) => a.sec(), Csc: (a) => a.csc(),
  Sinh: (a) => a.sinh(), Cosh: (a) => a.cosh(), Tanh: (a) => a.tanh(),
  Arcsin: (a) => a.asin(), Arccos: (a) => a.acos(), Arctan: (a) => a.atan(),
  Coth: (a) => a.coth(), sech: (a) => a.sech(), csch: (a) => a.csch(),
  Arccot: (a) => a.acot(), Arcsec: (a) => a.asec(), Arccsc: (a) => a.acsc(),
  arccot: (a) => a.acot(), arcsec: (a) => a.asec(), arccsc: (a) => a.acsc(),
  arsinh: (a) => a.asinh(), arcosh: (a) => a.acosh(), artanh: (a) => a.atanh(),
  arcsch: (a) => a.acsch(), arsech: (a) => a.asech(), arcoth: (a) => a.acoth(),
  arcsinh: (a) => a.asinh(), arccosh: (a) => a.acosh(), arctanh: (a) => a.atanh(),
  Arsinh: (a) => a.asinh(), Arcosh: (a) => a.acosh(), Artanh: (a) => a.atanh(),
  Exp: (a) => a.exp(), Ln: (a) => a.log(),
  // MathJSON's Log is base 10 (\log, \log_{10}); Lb is base 2. A general base is handled in node().
  Log: (a) => a.log().div(Math.LN10), Lb: (a) => a.log().div(Math.LN2),
  Sqrt: (a) => a.sqrt(), Abs: (a) => new Complex(a.abs(), 0),
  Argument: (a) => new Complex(a.arg(), 0), Arg: (a) => new Complex(a.arg(), 0),
  Re: (a) => new Complex(a.re, 0), Real: (a) => new Complex(a.re, 0), real: (a) => new Complex(a.re, 0),
  Im: (a) => new Complex(a.im, 0), Imaginary: (a) => new Complex(a.im, 0), imag: (a) => new Complex(a.im, 0),
  conj: (a) => a.conjugate(), Conjugate: (a) => a.conjugate(),
  OverBar: (a) => a.conjugate(), Superstar: (a) => a.conjugate(),
  Negate: (a) => a.neg(),
  Gamma: gamma, Factorial: factorial, zeta, Zeta: zeta,
};
// Symbols that act as functions when written next to an argument, e.g. \operatorname{Re}(z), \exp z.
const CALLABLE_SYMBOLS = new Set([
  'Re', 'Im', 'real', 'imag', 'Exp', 'Argument', 'conj', 'Conjugate', 'Real', 'Imaginary', 'Arg', 'Gamma', 'zeta',
  'sech', 'csch', 'arccot', 'arcsec', 'arccsc', 'arsinh', 'arcosh', 'artanh', 'arcsch', 'arsech', 'arcoth',
  'arcsinh', 'arccosh', 'arctanh',
]);
// \sin^{-1} and friends arrive as ["Apply", ["InverseFunction", "Sin"], x].
const INVERSE: Record<string, (a: Complex) => Complex> = {
  Sin: (a) => a.asin(), Cos: (a) => a.acos(), Tan: (a) => a.atan(),
  Csc: (a) => a.acsc(), Sec: (a) => a.asec(), Cot: (a) => a.acot(),
  Sinh: (a) => a.asinh(), Cosh: (a) => a.acosh(), Tanh: (a) => a.atanh(),
  Coth: (a) => a.acoth(),
};

const K = (c: Complex): Part => ({ fn: () => c, z: false, local: false, value: c });
function mk(fn: Fn, parts: Part[]): Part {
  const z = parts.some((p) => p.z);
  const local = parts.some((p) => p.local);
  if (!z && !local) return K(fn({}));
  return { fn, z, local };
}

const isArr = (j: Json): j is Json[] => Array.isArray(j);
const head = (j: Json) => (isArr(j) ? j[0] : undefined);

function normalizeLatex(s: string) {
  return s
    .replace(/\\left\\vert|\\left\\lvert|\\lvert/g, '\\left|')
    .replace(/\\right\\vert|\\right\\rvert|\\rvert/g, '\\right|')
    .replace(/\\placeholder\{\}/g, '')
    // Compute Engine reads arcoth as Arccot; spell it as an inverse so it means artanh(1/z).
    .replace(/\\operatorname\{ar(c?)coth\}/g, '\\coth^{-1}')
    .trim();
}

function parse(latex: string): Json {
  const json = ce.parse(latex, { canonical: false }).json;
  const err = findError(json);
  if (err) throw new Error(err);
  return json;
}
function findError(j: Json): string | null {
  if (!isArr(j)) return null;
  if (j[0] === 'Error') {
    const code = typeof j[1] === 'string' ? j[1].replace(/'/g, '') : 'syntax error';
    return humanError(code);
  }
  for (const c of j.slice(1)) {
    const e = findError(c);
    if (e) return e;
  }
  return null;
}
function humanError(code: string) {
  const map: Record<string, string> = {
    'missing': 'Incomplete expression',
    'expected-expression': 'Incomplete expression',
    'unexpected-command': 'Unknown command',
    'expected-closing-delimiter': 'Missing closing bracket',
    'unexpected-closing-delimiter': 'Unexpected closing bracket',
    'expected-open-delimiter': 'Missing opening bracket',
  };
  return map[code] || `Can’t read this (${code})`;
}

// Split at a top-level "=" (outside of braces).
function splitEquals(latex: string): [string, string] | null {
  let depth = 0;
  const hits: number[] = [];
  for (let k = 0; k < latex.length; k++) {
    const ch = latex[k];
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    else if (ch === '=' && depth === 0) hits.push(k);
  }
  if (hits.length > 1) throw new Error('Only one “=” is allowed');
  if (!hits.length) return null;
  return [latex.slice(0, hits[0]).trim(), latex.slice(hits[0] + 1).trim()];
}

// a, w, a_1  ->  name
function symbolName(j: Json): string | null {
  if (typeof j === 'string' && /^[A-Za-z]+$/.test(j)) return j;
  if (head(j) === 'At' || head(j) === 'Subscript') {
    const [, base, sub] = j as Json[];
    if (typeof base === 'string' && (typeof sub === 'number' || typeof sub === 'string')) return `${base}_${sub}`;
  }
  return null;
}

type Def =
  | { kind: 'expr'; expr: Json }
  | { kind: 'assign'; name: string; lhsLatex: string; expr: Json }
  | { kind: 'func'; name: string; params: string[]; expr: Json };

function parseLhs(lhsLatex: string): { kind: 'assign'; name: string } | { kind: 'func'; name: string; params: string[] } {
  const j = parse(lhsLatex);
  const name = symbolName(j);
  if (name) return { kind: 'assign', name };
  // f(z) -> ["InvisibleOperator", "f", ["Delimiter", "z" | ["Sequence", ...]]]
  if (head(j) === 'InvisibleOperator' && isArr(j) && j.length === 3 && head(j[2]) === 'Delimiter') {
    const fname = symbolName(j[1]);
    const inner = (j[2] as Json[])[1];
    const raw = head(inner) === 'Sequence' ? (inner as Json[]).slice(1) : [inner];
    const params = raw.map(symbolName);
    if (fname && params.length && params.every(Boolean)) return { kind: 'func', name: fname, params: params as string[] };
  }
  throw new Error('Left side should be a name (a = …) or a function (f(z) = …)');
}

function parseLine(latex: string): Def {
  const parts = splitEquals(latex);
  if (!parts) return { kind: 'expr', expr: parse(latex) };
  const [lhs, rhs] = parts;
  if (!lhs) throw new Error('Missing name before “=”');
  if (!rhs) throw new Error('Missing expression after “=”');
  const L = parseLhs(lhs);
  const expr = parse(rhs);
  return L.kind === 'assign' ? { ...L, lhsLatex: lhs, expr } : { ...L, expr };
}

export function compileProgram(latexes: string[]): LineResult[] {
  type Line = { latex: string; empty?: boolean; error?: string; def?: Def };
  const lines: Line[] = latexes.map((l) => ({ latex: normalizeLatex(l) }));

  for (const L of lines) {
    if (!L.latex) { L.empty = true; continue; }
    try { L.def = parseLine(L.latex); } catch (e) { L.error = (e as Error).message; }
  }

  const vars = new Map<string, Line>();
  const funcs = new Map<string, Line>();
  for (const L of lines) {
    const d = L.def;
    if (!d || L.error || d.kind === 'expr') continue;
    if (d.kind === 'assign' && d.name === OUTPUT) continue; // a relation, not a definition
    if (d.name === 'z' && (d.kind === 'assign' || d.params.length === 1)) continue; // a parametric curve
    if (d.name === 'y' && d.kind === 'assign') continue; // a real graph y = f(x)
    if (d.kind === 'func' && d.name === 'z') { L.error = 'A curve has one parameter: z(t) = …'; continue; }
    if (d.kind === 'func' && d.name === OUTPUT) {
      L.error = 'w is the output variable: write w = …';
      continue;
    }
    if (BUILTIN_FUNCTION_NAMES.has(d.name)) {
      L.error = `“${d.name === 'Gamma' ? 'Γ' : 'ζ'}” is a built-in function`;
      continue;
    }
    if (RESERVED.has(d.name)) {
      L.error = INPUT_ERRORS[d.name] ?? `“${d.name}” is a built-in constant`;
      continue;
    }
    if (d.kind === 'func' && new Set(d.params).size !== d.params.length) { L.error = 'Parameter names must differ'; continue; }
    const existing = vars.get(d.name) || funcs.get(d.name);
    if (existing) {
      const msg = `“${d.name}” is defined more than once`;
      existing.error = existing.error || msg;
      L.error = msg;
      continue;
    }
    (d.kind === 'assign' ? vars : funcs).set(d.name, L);
  }

  const varState = new Map<string, Part | 'visiting'>();
  const funcState = new Map<string, { params: string[]; body: Fn; z: boolean } | 'visiting'>();

  function compileVar(name: string): Part {
    const L = vars.get(name)!;
    if (L.error) throw new Error(`“${name}” has an error`);
    const st = varState.get(name);
    if (st === 'visiting') throw new Error(`“${name}” is defined in terms of itself`);
    if (st) return st;
    varState.set(name, 'visiting');
    try {
      const r = node((L.def as { expr: Json }).expr, null);
      varState.set(name, r);
      return r;
    } catch (e) { varState.delete(name); throw e; }
  }

  function compileFunc(name: string) {
    const L = funcs.get(name)!;
    if (L.error) throw new Error(`“${name}” has an error`);
    const st = funcState.get(name);
    if (st === 'visiting') throw new Error(`“${name}” can’t call itself`);
    if (st) return st;
    funcState.set(name, 'visiting');
    try {
      const d = L.def as Extract<Def, { kind: 'func' }>;
      const r = node(d.expr, new Set(d.params));
      const out = { params: d.params, body: r.fn, z: r.z };
      funcState.set(name, out);
      return out;
    } catch (e) { funcState.delete(name); throw e; }
  }

  function symbol(name: string, params: Set<string> | null): Part {
    if (params?.has(name)) return { fn: (env) => env[name], z: false, local: true };
    if (name === 'z') return { fn: (env) => env.z, z: true, local: false };
    if (name === 'x') return { fn: (env) => new Complex(env.z.re, 0), z: true, local: false };
    if (name === 'y') return { fn: (env) => new Complex(env.z.im, 0), z: true, local: false };
    if (CONSTANTS[name]) return K(CONSTANTS[name]);
    if (vars.has(name)) return compileVar(name);
    if (name === OUTPUT) throw new Error('w is the output variable, so it can’t be used inside an expression');
    if (funcs.has(name)) throw new Error(`${name} is a function: write ${name}(…)`);
    if (name === 't') throw new Error('t is the parameter of a curve: write z = … in terms of t');
    throw new Error(`“${name}” is not defined`);
  }

  function callUser(name: string, args: Part[]): Part {
    const F = compileFunc(name);
    if (args.length !== F.params.length) {
      throw new Error(`${name} takes ${F.params.length} argument${F.params.length > 1 ? 's' : ''}`);
    }
    const ps = F.params, body = F.body, afs = args.map((a) => a.fn);
    const fn: Fn = (env) => {
      const e: Env = { z: env.z };
      for (let k = 0; k < ps.length; k++) e[ps[k]] = afs[k](env);
      return body(e);
    };
    return mk(fn, [{ fn, z: F.z, local: false }, ...args]);
  }

  function unary(f: (a: Complex) => Complex, a: Part): Part {
    const af = a.fn;
    return mk((env) => f(af(env)), [a]);
  }

  // Arguments of a call written as  f(a, b)  or  f x.
  function argsOf(j: Json, params: Set<string> | null): Part[] {
    if (head(j) === 'Delimiter') {
      const inner = (j as Json[])[1];
      if (head(inner) === 'Sequence') return (inner as Json[]).slice(1).map((x) => node(x, params));
      return [node(inner, params)];
    }
    return [node(j, params)];
  }

  function isCallable(j: Json): string | null {
    if (typeof j !== 'string') return null;
    if (funcs.has(j)) return j;
    if (CALLABLE_SYMBOLS.has(j)) return j;
    return null;
  }

  function call(name: string, args: Part[]): Part {
    if (funcs.has(name)) return callUser(name, args);
    if (args.length !== 1) throw new Error(`${name} takes one argument`);
    const f = UNARY[name];
    if (!f) throw new Error(`Unknown function ${name}`);
    return unary(f, args[0]);
  }

  function product(items: Json[], params: Set<string> | null): Part {
    // Juxtaposition: a z, 2 i z, f(z), \exp z, (z-1)(z+1)
    const parts: Part[] = [];
    for (let k = 0; k < items.length; k++) {
      const fname = isCallable(items[k]);
      if (fname && k + 1 < items.length) {
        parts.push(call(fname, argsOf(items[k + 1], params)));
        k++;
      } else {
        parts.push(node(items[k], params));
      }
    }
    return parts.reduce((acc, p) => {
      const af = acc.fn, bf = p.fn;
      return mk((env) => af(env).mul(bf(env)), [acc, p]);
    });
  }

  function node(j: Json, params: Set<string> | null): Part {
    if (typeof j === 'number') return K(new Complex(j, 0));
    if (typeof j === 'string') {
      if (j.startsWith("'")) throw new Error('Unexpected text');
      return symbol(j, params);
    }
    if (j && typeof j === 'object' && !isArr(j)) {
      const o = j as { num?: string; sym?: string };
      if (o.num !== undefined) return K(new Complex(parseFloat(o.num), 0));
      if (o.sym !== undefined) return symbol(o.sym, params);
    }
    if (!isArr(j)) throw new Error('Can’t read this expression');

    const [h, ...a] = j;
    const sub = (x: Json) => node(x, params);
    switch (h) {
      case 'Add': {
        const ps = a.map(sub);
        return ps.reduce((acc, p) => { const af = acc.fn, bf = p.fn; return mk((env) => af(env).add(bf(env)), [acc, p]); });
      }
      case 'Subtract': {
        const [x, y] = a.map(sub);
        return mk((env) => x.fn(env).sub(y.fn(env)), [x, y]);
      }
      case 'Multiply':
        return a.map(sub).reduce((acc, p) => { const af = acc.fn, bf = p.fn; return mk((env) => af(env).mul(bf(env)), [acc, p]); });
      case 'InvisibleOperator':
        return product(a, params);
      case 'Divide': {
        const [x, y] = a.map(sub);
        return mk((env) => x.fn(env).div(y.fn(env)), [x, y]);
      }
      case 'Power': {
        const [x, y] = a.map(sub);
        return mk((env) => x.fn(env).pow(y.fn(env)), [x, y]);
      }
      case 'Square': {
        const x = sub(a[0]);
        return unary((v) => v.mul(v), x);
      }
      case 'Root': {
        const [x, n] = a.map(sub);
        return mk((env) => x.fn(env).pow(new Complex(1, 0).div(n.fn(env))), [x, n]);
      }
      case 'Delimiter': {
        if (head(a[0]) === 'Sequence') throw new Error('Unexpected comma');
        return sub(a[0]);
      }
      case 'At':
      case 'Subscript': {
        const name = symbolName(j);
        if (!name) throw new Error('Unsupported subscript');
        return symbol(name, params);
      }
      case 'Sequence':
        if (a.length === 1) return sub(a[0]);
        throw new Error('Unexpected comma');
      case 'Equal':
        throw new Error('Only one “=” is allowed');
      case 'Log': {
        if (a.length < 2) break;
        const [x, b] = a.map(sub);
        return mk((env) => x.fn(env).log().div(b.fn(env).log()), [x, b]);
      }
      case 'Apply': {
        const f = a[0], name = head(f) === 'InverseFunction' ? (f as Json[])[1] : null;
        const inv = typeof name === 'string' ? INVERSE[name] : undefined;
        if (!inv) throw new Error('This inverse function isn’t supported');
        if (a.length !== 2) throw new Error('Inverse functions take one argument');
        return unary(inv, sub(a[1]));
      }
    }
    if (typeof h === 'string') {
      if (UNARY[h] || funcs.has(h)) return call(h, a.map(sub));
      throw new Error(`“${h}” isn’t supported yet`);
    }
    throw new Error('Can’t read this expression');
  }

  // Parametric curve z(t): may use constants and functions, but not the input z, x or y.
  const ZERO = new Complex(0, 0);
  function curve(expr: Json, param: string): LineResult {
    const r = node(expr, new Set([param]));
    if (r.z) throw new Error(`A curve depends only on ${param}, not on z, x or y`);
    const f = r.fn;
    return { kind: 'curve', label: `z(${param})`, param, fn: (t) => f({ z: ZERO, [param]: new Complex(t, 0) }) };
  }

  // Real graph y = f(x): x is a real number, so z and y can't appear.
  function graph(expr: Json): LineResult {
    const r = node(expr, new Set(['x']));
    if (r.z) throw new Error('A graph y = … depends only on x, not on z or y');
    const f = r.fn;
    return { kind: 'graph', label: 'y', fn: (x) => f({ z: ZERO, x: new Complex(x, 0) }) };
  }

  const wrap = (fn: Fn) => (x: number, y: number) => fn({ z: new Complex(x, y) });
  const isRealLiteral = (e: Json) => typeof e === 'number' || (head(e) === 'Negate' && typeof (e as Json[])[1] === 'number');
  // Numbers and i, π, e only (no names): such a value can be dragged on the plane.
  const isConstant = (e: Json): boolean =>
    typeof e === 'number' ? true
      : typeof e === 'string' ? ['i', 'e', 'Pi', 'ImaginaryUnit', 'ExponentialE'].includes(e)
      : Array.isArray(e) ? e.slice(1).every(isConstant)
      : typeof e === 'object' && e !== null && 'num' in e;

  return lines.map((L): LineResult => {
    if (L.empty) return { kind: 'empty' };
    if (L.error) return { kind: 'error', error: L.error };
    const d = L.def!;
    try {
      if (d.kind === 'assign' && d.name === 'y') return graph(d.expr);
      if (d.kind !== 'expr' && d.name === 'z') return curve(d.expr, d.kind === 'func' ? d.params[0] : 't');
      if (d.kind === 'assign' && d.name === OUTPUT) {
        const r = node(d.expr, null);
        return { kind: 'plot', label: 'w', fn: wrap(r.fn) };
      }
      if (d.kind === 'assign') {
        const r = compileVar(d.name);
        if (r.z) return { kind: 'plot', label: d.name, fn: wrap(r.fn) };
        return { kind: 'value', name: d.name, lhsLatex: d.lhsLatex, value: r.value!, slider: isRealLiteral(d.expr), constant: isConstant(d.expr) };
      }
      if (d.kind === 'func') {
        const F = compileFunc(d.name);
        if (d.params.length !== 1) return { kind: 'funcdef', name: d.name };
        const p = d.params[0];
        return {
          kind: 'plot',
          label: `${d.name}(${p})`,
          fn: (x, y) => { const z = new Complex(x, y); return F.body({ z, [p]: z }); },
        };
      }
      // A bare expression in t (unless t is a defined constant) is a curve.
      const r = node(d.expr, vars.has('t') ? null : new Set(['t']));
      if (r.local) {
        if (r.z) throw new Error('Use either z (a surface) or t (a curve), not both');
        return curve(d.expr, 't');
      }
      if (r.z) return { kind: 'plot', label: 'w', fn: wrap(r.fn) };
      return { kind: 'value', value: r.value!, slider: false, constant: isConstant(d.expr) };
    } catch (e) {
      return { kind: 'error', error: (e as Error).message };
    }
  });
}
