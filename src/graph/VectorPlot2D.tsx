import type Complex from 'complex.js';
import { useStore, type Settings } from '../store';
import { SEQUENTIAL_LUT, sequentialIndex } from '../modes';
import { View2DCanvas, drawArrow } from './View2D';
import { drawGraphs, type GraphItem } from './RealPlot2D';
import { drawCurveLines, useSampledCurves } from './PlanePlot2D';
import type { CurveItem } from './Parametric3D';
import { useCurveDrawing } from './drawCurve';
import { FlowLayer } from './FlowLayer';

type Fn = (x: number, y: number) => Complex;
export type Probe2D = { label: string; x: number; y: number; w: Complex };

// Flat 2D vector field of w = f(z): one arrow per grid cell, direction = arg w, colour = |w|.
export function VectorPlot2D({ plots, graphs, curves, settings, probe, onProbe }: {
  graphs: GraphItem[];
  curves: CurveItem[];
  plots: { label: string; fn: Fn }[];
  settings: Settings;
  probe: Probe2D | null;
  onProbe: (p: Probe2D | null) => void;
}) {
  const lut = SEQUENTIAL_LUT[useStore((s) => s.theme)];

  const sampled = useSampledCurves(curves);
  const draw = useCurveDrawing();

  const flow = settings.vectorStyle === 'flow';

  return (
    <>
    <View2DCanvas
      settings={settings}
      marker={probe}
      deps={[plots, lut, graphs, sampled, draw.version]}
      drawOver={(g, v) => { drawGraphs(g, v, graphs, true); drawCurveLines(g, v, sampled, true); }}
      grab={draw.grab}
      drawTop={draw.paint}
      drawUnder={(g, v) => {
        if (flow) return; // the particles are drawn by the flow layer above
        const R = settings.range, n = settings.arrowDensity, H = settings.maxHeight;
        const cell = (2 * R) / n;
        // Arrows sit on a fixed lattice in the plane, so they slide with it when dragging.
        const i0 = Math.floor(v.x0 / cell) - 1, i1 = Math.ceil(v.x1 / cell);
        const j0 = Math.floor(v.y0 / cell) - 1, j1 = Math.ceil(v.y1 / cell);
        for (const p of plots) {
          for (let j = j0; j <= j1; j++) {
            const y = (j + 0.5) * cell;
            for (let i = i0; i <= i1; i++) {
              const x = (i + 0.5) * cell;
              let w: Complex;
              try { w = p.fn(x, y); } catch { continue; }
              const im = settings.polya ? -w.im : w.im;
              const m = Math.hypot(w.re, im);
              if (!isFinite(m) || m === 0) continue;
              const len = cell * v.scale * (settings.arrowScale ? 0.9 * Math.min(1, m / H) : 0.78);
              if (len < 1.5) continue;
              const li = 3 * sequentialIndex(m, H);
              const color = `rgb(${lut[li] * 255 | 0},${lut[li + 1] * 255 | 0},${lut[li + 2] * 255 | 0})`;
              drawArrow(g, v.px(x), v.py(y), Math.atan2(-im, w.re), len, color); // screen y points down
            }
          }
        }
      }}
      onHover={(at) => {
        const p = plots[0];
        if (!at || !p) return onProbe(null);
        const w = p.fn(at.x, at.y);
        onProbe(isFinite(w.re) && isFinite(w.im) ? { label: p.label, x: at.x, y: at.y, w } : null);
      }}
    />
    {flow && <FlowLayer fn={plots[0]?.fn ?? null} settings={settings} lut={lut} />}
    </>
  );
}
