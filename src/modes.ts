import type Complex from 'complex.js';
import { interpolatePlasma, interpolateRdYlBu } from 'd3-scale-chromatic';
import type { ThemeKey } from './theme';

// A plot mode maps w = f(z) to a surface height and a colour value.
//  - cyclic colour:    c is a hue in [0, 1)         (an angle, e.g. arg w)
//  - diverging colour: c is a signed real number    (e.g. Im w), scaled by the height cap
//  - sequential colour: c is a magnitude in [0, cap]
// signed: heights can be negative, so the box spans [-cap, cap] instead of [0, cap].
// kind 'vector': no surface; arrows on the plane show w (direction = arg w, colour = |w|).
export type ModeKey = 'modarg' | 'reim' | 'imre' | 'vector';

export type Sample = { ok: boolean; height: number; c: number; mod: number };

export type Mode = {
  key: ModeKey;
  name: string;
  heightLabel: string;
  colorLabel: string;
  kind: 'surface' | 'vector';
  signed: boolean;
  colorKind: 'cyclic' | 'diverging' | 'sequential';
  sample: (w: Complex) => Sample;
};

const TAU = Math.PI * 2;

export const MODES: Record<ModeKey, Mode> = {
  modarg: {
    key: 'modarg', name: 'Mod · Arg', heightLabel: '|w|', colorLabel: 'arg w',
    kind: 'surface', signed: false, colorKind: 'cyclic',
    sample: (w) => {
      const m = Math.hypot(w.re, w.im);
      const hue = (((Math.atan2(w.im, w.re) / TAU) % 1) + 1) % 1;
      return { ok: isFinite(m), height: m, c: hue, mod: m };
    },
  },
  reim: {
    key: 'reim', name: 'Re · Im', heightLabel: 'Re w', colorLabel: 'Im w',
    kind: 'surface', signed: true, colorKind: 'diverging',
    sample: (w) => ({ ok: isFinite(w.re) && isFinite(w.im), height: w.re, c: w.im, mod: Math.hypot(w.re, w.im) }),
  },
  imre: {
    key: 'imre', name: 'Im · Re', heightLabel: 'Im w', colorLabel: 'Re w',
    kind: 'surface', signed: true, colorKind: 'diverging',
    sample: (w) => ({ ok: isFinite(w.re) && isFinite(w.im), height: w.im, c: w.re, mod: Math.hypot(w.re, w.im) }),
  },
  vector: {
    key: 'vector', name: 'Vector', heightLabel: '', colorLabel: '|w|',
    kind: 'vector', signed: false, colorKind: 'sequential',
    sample: (w) => {
      const m = Math.hypot(w.re, w.im);
      return { ok: isFinite(m), height: 0, c: m, mod: m };
    },
  },
};

// Colour scales as lookup tables (sRGB, 0..1), so per-vertex colouring stays cheap.
const LUT_SIZE = 256;
function makeLut(interp: (t: number) => string) {
  const lut = new Float32Array(LUT_SIZE * 3);
  for (let k = 0; k < LUT_SIZE; k++) {
    const [r, g, b] = parseColor(interp(k / (LUT_SIZE - 1)));
    lut[3 * k] = r / 255;
    lut[3 * k + 1] = g / 255;
    lut[3 * k + 2] = b / 255;
  }
  return lut;
}
// d3 schemes return either "rgb(r, g, b)" or "#rrggbb".
function parseColor(s: string): [number, number, number] {
  const m = /rgb\((\d+),\s*(\d+),\s*(\d+)\)/.exec(s);
  if (m) return [+m[1], +m[2], +m[3]];
  const n = parseInt(s.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const cssGradient = (interp: (t: number) => string, stops = 9) =>
  `linear-gradient(to right, ${Array.from({ length: stops }, (_, k) => interp(k / (stops - 1))).join(', ')})`;

// Diverging (negative = blue, 0 = pale yellow, positive = red).
const diverging = (t: number) => interpolateRdYlBu(1 - t);
export const DIVERGING_LUT = makeLut(diverging);
export const divergingIndex = (c: number, scale: number) => {
  const t = Math.max(-1, Math.min(1, c / scale));
  return Math.round(((t + 1) / 2) * (LUT_SIZE - 1));
};
export const divergingCss = () => cssGradient(diverging);

// Sequential for magnitudes (plasma). Each theme drops the end that would vanish into
// its background: dark skips the near-black purple, light skips the pale yellow.
const SEQ_RANGE: Record<ThemeKey, [number, number]> = { dark: [0.15, 1], light: [0, 0.85] };
const sequential = (theme: ThemeKey) => (t: number) => {
  const [a, b] = SEQ_RANGE[theme];
  return interpolatePlasma(a + (b - a) * t);
};
export const SEQUENTIAL_LUT: Record<ThemeKey, Float32Array> = {
  dark: makeLut(sequential('dark')),
  light: makeLut(sequential('light')),
};
export const sequentialIndex = (c: number, scale: number) =>
  Math.round(Math.max(0, Math.min(1, c / scale)) * (LUT_SIZE - 1));
export const sequentialCss = (theme: ThemeKey) => cssGradient(sequential(theme));
