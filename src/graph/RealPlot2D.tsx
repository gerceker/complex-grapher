import type Complex from 'complex.js';
import type { Settings } from '../store';
import { View2DCanvas } from './View2D';

/** A real graph y = f(x); f may go through complex numbers but is drawn only where it is real. */
export type GraphItem = { key: string; label: string; color: string; fn: (x: number) => Complex };
export type RealProbe = { label: string; x: number; y: number };

const HIT_PX = 12;

/** f(x) as a real number, or null where it is undefined or not real (e.g. √x for x < 0). */
export function realValue(fn: (x: number) => Complex, x: number): number | null {
  let w: Complex;
  try { w = fn(x); } catch { return null; }
  if (!isFinite(w.re) || !isFinite(w.im)) return null;
  // Complex arithmetic leaves round-off in the imaginary part (x^2 at x < 0): ignore that.
  return Math.abs(w.im) <= 1e-9 * Math.max(1, Math.abs(w.re)) ? w.re : null;
}

export function RealPlot2D({ graphs, settings, probe, onProbe }: {
  graphs: GraphItem[];
  settings: Settings;
  probe: { x: number; y: number } | null;
  onProbe: (p: RealProbe | null) => void;
}) {
  return (
    <View2DCanvas
      real
      settings={settings}
      marker={probe}
      deps={[graphs]}
      drawOver={(g, v) => {
        g.lineWidth = 2.6;
        g.lineJoin = 'round';
        g.lineCap = 'round';
        // One sample per pixel column of the visible x range. The line breaks where y is not
        // real, and where it jumps by more than the screen height (a pole, e.g. ζ at x = 1).
        const n = Math.ceil(v.w) + 1;
        const clampY = (Y: number) => Math.max(-1e5, Math.min(1e5, Y));
        for (const gr of graphs) {
          g.strokeStyle = gr.color;
          g.beginPath();
          let pen = false, lastY = 0;
          for (let i = 0; i <= n; i++) {
            const X = (i / n) * v.w;
            const y = realValue(gr.fn, v.x0 + (X / v.w) * (v.x1 - v.x0));
            if (y === null) { pen = false; continue; }
            const Y = clampY(v.py(y));
            if (pen && Math.abs(Y - lastY) < v.h) g.lineTo(X, Y);
            else g.moveTo(X, Y);
            pen = true; lastY = Y;
          }
          g.stroke();
        }
      }}
      onHover={(at) => {
        if (!at) return onProbe(null);
        // The graph passing closest above or below the pointer, at the pointer's x.
        let best: RealProbe | null = null, bestD = HIT_PX;
        for (const gr of graphs) {
          const y = realValue(gr.fn, at.x);
          if (y === null) continue;
          const d = Math.abs(at.v.py(y) - at.sy);
          if (d < bestD) { bestD = d; best = { label: gr.label, x: at.x, y }; }
        }
        onProbe(best);
      }}
    />
  );
}
