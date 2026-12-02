import { useEffect, useRef, useState } from 'react';
import type Complex from 'complex.js';
import { useStore, type Settings } from '../store';
import { SEQUENTIAL_LUT, sequentialIndex } from '../modes';
import { SCENE, type ScenePalette } from '../theme';
import { fmtNum } from '../math/format';

type Fn = (x: number, y: number) => Complex;
export type Probe2D = { label: string; x: number; y: number; w: Complex };


function niceStep(range: number) {
  const raw = range / 3;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / mag;
  const m = n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10;
  return { step: m * mag, minor: (m * mag) / (m === 2 ? 4 : 5) };
}
const tidy = (t: number) => +t.toFixed(10);
const imLabel = (t: number) => (t === 1 ? 'i' : t === -1 ? '−i' : `${fmtNum(t)}i`);

// Pixels per data unit: the half-width `range` fits the shorter side of the view.
export const viewScale = (w: number, h: number, range: number) => Math.min(w, h) / 2 / range;

// Flat 2D vector field of w = f(z): one arrow per grid cell, direction = arg w, colour = |w|.
// The view is centred on (settings.centerX, settings.centerY); drag to move it.
export function VectorPlot2D({ plots, settings, probe, onProbe }: {
  plots: { label: string; fn: Fn }[];
  settings: Settings;
  probe: Probe2D | null;
  onProbe: (p: Probe2D | null) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const theme = useStore((s) => s.theme);
  const C = SCENE[theme];
  const lut = SEQUENTIAL_LUT[theme];

  useEffect(() => {
    const el = ref.current!.parentElement!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // view transform: data (x, y) -> pixels; (ox, oy) = pixel position of the origin
  const R = settings.range;
  const scale = viewScale(size.w, size.h, R);
  const ox = size.w / 2 - settings.centerX * scale;
  const oy = size.h / 2 + settings.centerY * scale;
  const drag = useRef<{ px: number; py: number; cx: number; cy: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const cv = ref.current;
    if (!cv || !size.w || !size.h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = size.w * dpr;
    cv.height = size.h * dpr;
    const g = cv.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = C.bg;
    g.fillRect(0, 0, size.w, size.h);

    const px = (x: number) => ox + x * scale;
    const py = (y: number) => oy - y * scale;
    // visible data rectangle
    const x0 = -ox / scale, x1 = (size.w - ox) / scale;
    const y0 = (oy - size.h) / scale, y1 = oy / scale;

    // grid
    const { step, minor } = niceStep(R);
    if (settings.grid) {
      g.lineWidth = 1;
      for (const [st, color] of [[minor, C.gridMinor], [step, C.gridMajor]] as const) {
        g.strokeStyle = color;
        g.beginPath();
        for (let k = Math.ceil(x0 / st); k * st <= x1; k++) {
          const X = Math.round(px(k * st)) + 0.5;
          g.moveTo(X, 0); g.lineTo(X, size.h);
        }
        for (let k = Math.ceil(y0 / st); k * st <= y1; k++) {
          const Y = Math.round(py(k * st)) + 0.5;
          g.moveTo(0, Y); g.lineTo(size.w, Y);
        }
        g.stroke();
      }
    }

    // arrows
    const n = settings.arrowDensity, H = settings.maxHeight;
    const cell = (2 * R) / n;
    // Arrows sit on a fixed lattice in the plane, so they slide with it when dragging.
    const i0 = Math.floor(x0 / cell) - 1, i1 = Math.ceil(x1 / cell);
    const j0 = Math.floor(y0 / cell) - 1, j1 = Math.ceil(y1 / cell);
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
          const len = cell * scale * (settings.arrowScale ? 0.9 * Math.min(1, m / H) : 0.78);
          if (len < 1.5) continue;
          const li = 3 * sequentialIndex(m, H);
          const color = `rgb(${lut[li] * 255 | 0},${lut[li + 1] * 255 | 0},${lut[li + 2] * 255 | 0})`;
          drawArrow(g, px(x), py(y), Math.atan2(-im, w.re), len, color); // screen y points down
        }
      }
    }

    // axes
    g.strokeStyle = C.axis;
    g.lineWidth = 1.25;
    g.beginPath();
    g.moveTo(0, Math.round(oy) + 0.5); g.lineTo(size.w, Math.round(oy) + 0.5);
    g.moveTo(Math.round(ox) + 0.5, 0); g.lineTo(Math.round(ox) + 0.5, size.h);
    g.stroke();

    // tick labels along the axes; when an axis is off-screen they stick to the edge
    g.font = '10.5px "JetBrains Mono", monospace';
    g.fillStyle = C.tick;
    g.textAlign = 'center';
    g.textBaseline = 'top';
    const labelY = Math.min(Math.max(oy + 5, 4), size.h - 16);
    for (let k = Math.ceil(x0 / step); k * step <= x1; k++) {
      const t = tidy(k * step);
      if (t !== 0) outlined(g, C, fmtNum(t), px(t), labelY);
    }
    g.textAlign = 'right';
    g.textBaseline = 'middle';
    const labelX = Math.min(Math.max(ox - 6, 40), size.w - 4);
    for (let k = Math.ceil(y0 / step); k * step <= y1; k++) {
      const t = tidy(k * step);
      if (t !== 0) outlined(g, C, imLabel(t), labelX, py(t));
    }
    g.textBaseline = 'top';
    outlined(g, C, '0', ox - 6, oy + 5);

    g.font = 'italic 17px "Times New Roman", serif';
    g.fillStyle = C.axisName;
    g.textAlign = 'right';
    g.textBaseline = 'bottom';
    if (oy > 20 && oy < size.h) outlined(g, C, 'Re', size.w - 10, oy - 6);
    g.textAlign = 'left';
    g.textBaseline = 'top';
    if (ox > 0 && ox < size.w - 30) outlined(g, C, 'Im', ox + 8, 64);

    // probe marker
    if (probe) {
      g.beginPath();
      g.arc(px(probe.x), py(probe.y), 4.5, 0, Math.PI * 2);
      g.fillStyle = C.marker;
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = C.bg;
      g.stroke();
    }
  }, [plots, settings, size, probe, scale, ox, oy, R, C, lut]);

  // Drag to slide the plane; hover to probe.
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { px: e.clientX, py: e.clientY, cx: settings.centerX, cy: settings.centerY };
    setDragging(true);
    onProbe(null);
  };
  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    drag.current = null;
    setDragging(false);
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (d) {
      useStore.getState().setSettings({
        centerX: d.cx - (e.clientX - d.px) / scale,
        centerY: d.cy + (e.clientY - d.py) / scale,
      });
      return;
    }
    const p = plots[0];
    if (!p) return onProbe(null);
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left - ox) / scale;
    const y = -(e.clientY - r.top - oy) / scale;
    const w = p.fn(x, y);
    onProbe(isFinite(w.re) && isFinite(w.im) ? { label: p.label, x, y, w } : null);
  };

  return (
    <canvas
      ref={ref}
      className={`plot2d ${dragging ? 'dragging' : ''}`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onPointerLeave={() => !drag.current && onProbe(null)}
    />
  );
}

function drawArrow(g: CanvasRenderingContext2D, x: number, y: number, angle: number, len: number, color: string) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const head = Math.min(len * 0.38, 9), hw = head * 0.55;
  const x0 = x - (c * len) / 2, y0 = y - (s * len) / 2; // tail
  const x1 = x + (c * len) / 2, y1 = y + (s * len) / 2; // tip
  const bx = x1 - c * head, by = y1 - s * head; // base of head
  g.strokeStyle = color;
  g.fillStyle = color;
  g.lineWidth = Math.max(1, Math.min(2, len / 14));
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(bx, by);
  g.stroke();
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(bx - s * hw, by + c * hw);
  g.lineTo(bx + s * hw, by - c * hw);
  g.closePath();
  g.fill();
}

// Text with a background-coloured outline so it stays readable over arrows.
function outlined(g: CanvasRenderingContext2D, C: ScenePalette, text: string, x: number, y: number) {
  const fill = g.fillStyle;
  g.lineWidth = 3;
  g.strokeStyle = C.bg;
  g.strokeText(text, x, y);
  g.fillStyle = fill;
  g.fillText(text, x, y);
}
