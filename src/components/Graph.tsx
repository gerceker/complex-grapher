import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type Complex from 'complex.js';
import { useStore, type Settings } from '../store';
import { MODES, divergingCss, sequentialCss, type Mode } from '../modes';
import { SCENE, type ScenePalette } from '../theme';
import { buildSurface } from '../graph/buildSurface';
import { Labels, type LabelItem } from '../graph/Labels';
import { VectorPlot2D } from '../graph/VectorPlot2D';
import { viewScale } from '../graph/View2D';
import { PlanePlot2D, type NumberItem } from '../graph/PlanePlot2D';
import { RealPlot2D, type GraphItem } from '../graph/RealPlot2D';
import { DomainPlot2D } from '../graph/DomainPlot2D';
import { ZWPlot2D, zwPaneAt, type ZWProbe } from '../graph/ZWPlot2D';
import { CURVE_S, ParametricScene, type CurveItem } from '../graph/Parametric3D';
import { fmtT, parseT } from '../math/tvalue';
import { fmtComplex, fmtNum } from '../math/format';

// line: its position in the expression list (1-based), to say which one Domain mode shows.
export type PlotItem = { key: string; label: string; line: number; fn: (x: number, y: number) => Complex };
// world: marker position in the 3D scene (absent in the 2D vector view).
// t: set when probing a parametric curve (then w is z(t)).
// kind 'number': a complex number from the list (Plane mode); then w is that number.
type Probe = {
  label: string; x: number; y: number; w: Complex; t?: number; kind?: 'curve' | 'number' | 'graph';
  world?: [number, number, number];
};

// The plot box always has this size on screen (world units). Zooming changes the
// domain it shows (settings.range / maxHeight), not the camera distance.
// Height axis: [0, cap] for |w|, [-cap, cap] for signed modes (Re w, Im w).
const VIS_R = 3;
const VIS_H = 4.5;
const MIN_RANGE = 1e-3, MAX_RANGE = 1e4;

// Wheel and +/- buttons: scale the visible domain. With an anchor (2D view only),
// the point under the cursor stays put; otherwise the view centre does.
type Anchor = { x: number; y: number };
function useDomainZoom() {
  const pending = useRef(1);
  const anchor = useRef<Anchor | null>(null);
  const pane = useRef<'z' | 'w'>('z');
  const frame = useRef(0);
  return useCallback((factor: number, at?: Anchor, which: 'z' | 'w' = 'z') => {
    if (which !== pane.current) pending.current = 1;
    pane.current = which;
    pending.current *= factor;
    anchor.current = at ?? null;
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      const f = pending.current;
      pending.current = 1;
      const { settings, setSettings } = useStore.getState();
      const a = anchor.current;
      if (pane.current === 'w') {
        // The w plane of z → w mode has its own view.
        const range = Math.min(MAX_RANGE, Math.max(MIN_RANGE, settings.wRange * f));
        const k = range / settings.wRange;
        return setSettings({
          wRange: range,
          ...(a && { wCenterX: a.x + (settings.wCenterX - a.x) * k, wCenterY: a.y + (settings.wCenterY - a.y) * k }),
        });
      }
      const range = Math.min(MAX_RANGE, Math.max(MIN_RANGE, settings.range * f));
      const k = range / settings.range;
      setSettings({
        range,
        maxHeight: settings.zoomHeight ? settings.maxHeight * k : settings.maxHeight,
        ...(a && {
          centerX: a.x + (settings.centerX - a.x) * k,
          centerY: a.y + (settings.centerY - a.y) * k,
        }),
      });
    });
  }, []);
}

export function Graph({ plots, curves, numbers, graphs }: {
  plots: PlotItem[]; curves: CurveItem[]; numbers: NumberItem[]; graphs: GraphItem[];
}) {
  const settings = useStore((s) => s.settings);
  const mode = MODES[useStore((s) => s.mode)];
  const resetView = useStore((s) => s.resetView);
  const theme = useStore((s) => s.theme);
  const pal = SCENE[theme];
  const [probe, setProbe] = useState<Probe | null>(null);
  const zoom = useDomainZoom();
  const stageRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = stageRef.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      const factor = Math.exp(Math.max(-100, Math.min(100, dy)) * 0.0015);
      const { mode: m, settings: st } = useStore.getState();
      const k = MODES[m].kind;
      if (k === 'zw') {
        const { pane, at } = zwPaneAt(el.getBoundingClientRect(), e.clientX, e.clientY, st);
        return zoom(factor, at, pane);
      }
      if (k !== 'vector' && k !== 'plane' && k !== 'real' && k !== 'domain') return zoom(factor);
      // 2D: zoom towards the cursor (same view transform as VectorPlot2D).
      const r = el.getBoundingClientRect();
      const scale = viewScale(r.width, r.height, st.range);
      zoom(factor, {
        x: st.centerX + (e.clientX - r.left - r.width / 2) / scale,
        y: st.centerY - (e.clientY - r.top - r.height / 2) / scale,
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoom]);

  const sx = VIS_R / settings.range;
  const box = boxOf(settings, mode);
  const curveMode = mode.kind === 'curve';
  const planeMode = mode.kind === 'plane';
  const realMode = mode.kind === 'real';
  const domainMode = mode.kind === 'domain';
  const zwMode = mode.kind === 'zw';
  const [zwProbe, setZwProbe] = useState<ZWProbe | null>(null);
  useEffect(() => setZwProbe(null), [zwMode]);
  const onRealProbe = useCallback(
    (p: { label: string; x: number; y: number } | null) =>
      setProbe(p && { ...p, w: { re: p.y, im: 0 } as Complex, kind: 'graph' }),
    []
  );
  const onCurveProbe = useCallback(
    (p: { label: string; t: number; w: Complex; world: [number, number, number] } | null) =>
      setProbe(p && { ...p, x: p.w.re, y: p.w.im }),
    []
  );

  return (
    <main className="stage" ref={stageRef}>
      {mode.kind === 'vector' ? (
        <VectorPlot2D plots={plots} settings={settings} probe={probe} onProbe={setProbe} />
      ) : domainMode ? (
        <DomainPlot2D plot={plots[0] ?? null} settings={settings} probe={probe} onProbe={setProbe} />
      ) : realMode ? (
        <RealPlot2D graphs={graphs} settings={settings} probe={probe} onProbe={onRealProbe} />
      ) : zwMode ? (
        <ZWPlot2D curves={curves} fns={plots} numbers={numbers} settings={settings} onProbe={setZwProbe} />
      ) : planeMode ? (
        <PlanePlot2D curves={curves} numbers={numbers} settings={settings} probe={probe} onProbe={setProbe} />
      ) : (
        <Canvas
          dpr={[1, 2]}
          camera={{ fov: 36, near: 0.05, far: 5000, position: [8, -10, 8] }}
          onCreated={({ gl }) => { gl.localClippingEnabled = true; }}
          onPointerMissed={() => setProbe(null)}
        >
          <color attach="background" args={[pal.bg]} />
          <hemisphereLight args={['#ffffff', pal.groundLight, 1.6]} position={[0, 0, 1]} />
          <directionalLight position={[4, -5, 9]} intensity={1.7} />
          <directionalLight position={[-5, 4, -3]} intensity={0.5} />
          {curveMode ? (
            <ParametricScene curves={curves} settings={settings} pal={pal} onProbe={onCurveProbe} />
          ) : (
            /* Data coordinates inside, scaled so the box has a fixed size on screen. */
            <group scale={[sx, sx, box.sz]}>
              <Axes settings={settings} mode={mode} pal={pal} />
              {plots.map((p) => (
                <Surface key={p.key} plot={p} settings={settings} mode={mode} box={box} onProbe={setProbe} />
              ))}
            </group>
          )}
          {probe?.world && (
            <mesh position={probe.world}>
              <sphereGeometry args={[0.04, 16, 12]} />
              <meshBasicMaterial color={pal.marker} />
            </mesh>
          )}
          <OrbitControls makeDefault enableDamping dampingFactor={0.12} enableZoom={false} />
          {curveMode ? (
            // (t, x, y): look more from the side so t runs left to right across the screen.
            <CameraRig
              targetZ={0}
              radius={Math.sqrt(3) * CURVE_S}
              dir={settings.paramOrder === 'txy' ? [0.8, -1.45, 0.85] : [1.1, -1.35, 0.9]}
            />
          ) : (
            <CameraRig
              targetZ={box.worldBottom + VIS_H * 0.4}
              radius={Math.sqrt(2 * VIS_R * VIS_R + (VIS_H / 2) * (VIS_H / 2))}
            />
          )}
        </Canvas>
      )}

      <div className="view-tools">
        <button title="Zoom in" onClick={() => zoom(0.8)}>
          <Icon d="M12 5v14M5 12h14" />
        </button>
        <button title="Zoom out" onClick={() => zoom(1.25)}>
          <Icon d="M5 12h14" />
        </button>
        <button title="Reset view and domain" onClick={resetView}>
          <Icon d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5" />
        </button>
      </div>

      {curveMode || planeMode || zwMode ? <ParamBar variant={zwMode ? 'zw' : planeMode ? 'plane' : 'curve'} /> : <div className="domain-badge">
        {realMode
          ? `centre (${fmtNum(settings.centerX)}, ${fmtNum(settings.centerY)}) · ±${fmtNum(settings.range)}`
          : mode.kind === 'vector' || domainMode
          ? `centre ${fmtComplex({ re: settings.centerX, im: settings.centerY } as Complex)} · ±${fmtNum(settings.range)}`
          : `|Re z|, |Im z| ≤ ${fmtNum(settings.range)}`}
        {!realMode && <>&nbsp;·&nbsp;{' '}</>}
        {realMode ? null : domainMode
          ? (plots.length ? `line ${plots[0].line}${plots.length > 1 ? ' (the first visible surface)' : ''}` : 'no surface to show')
          : mode.kind === 'vector'
          ? `colour |w| 0–${fmtNum(settings.maxHeight)}${settings.polya ? ' · Pólya field' : ''}`
          : `${mode.signed ? `|${mode.heightLabel}|` : mode.heightLabel} ≤ ${fmtNum(settings.maxHeight)}`}
      </div>}

      <div className="legend">
        {curveMode || planeMode || realMode || zwMode ? (
          null
        ) : mode.colorKind === 'cyclic' ? (
          <div className="legend-wheel" />
        ) : (
          <div className="legend-bar">
            <div className="bar" style={{ background: mode.colorKind === 'diverging' ? divergingCss() : sequentialCss(theme) }} />
            <div className="bar-ticks">
              {mode.colorKind === 'diverging' && <span>−{fmtNum(settings.maxHeight)}</span>}
              <span>0</span>
              <span>{fmtNum(settings.maxHeight)}</span>
            </div>
          </div>
        )}
        <div className="legend-text">
          {domainMode ? (
            <>
              <div><span className="k">hue</span> arg w</div>
              <div><span className="k">light</span> |w|: 0 black, 1 full, ∞ white</div>
            </>
          ) : realMode ? (
            <>
              <div><span className="k">graphs</span> y = f(x), x real</div>
              <div><span className="k">drawn</span> where y is real</div>
            </>
          ) : zwMode ? (
            <>
              <div><span className="k">left</span> curves zₙ (line n) and numbers</div>
              <div><span className="k">right</span> their images f(zₙ), same colour</div>
            </>
          ) : planeMode ? (
            <>
              <div><span className="k">default t</span> {fmtT(settings.tMin)} → {fmtT(settings.tMax)}</div>
              <div><span className="k">numbers</span> {settings.numberStyle === 'vector' ? 'vectors from 0' : 'points'}</div>
            </>
          ) : curveMode ? (
            <>
              {settings.paramOrder === 'txy' ? (
                <>
                  <div><span className="k">across</span> t</div>
                  <div><span className="k">plane</span> Re z, Im z (upright)</div>
                </>
              ) : (
                <>
                  <div><span className="k">floor</span> Re z, Im z</div>
                  <div><span className="k">up</span> t</div>
                </>
              )}
            </>
          ) : mode.kind === 'vector' ? (
            <>
              <div><span className="k">arrow</span> {settings.polya ? 'conj w' : 'w'}</div>
              <div><span className="k">colour</span> |w|</div>
            </>
          ) : (
            <>
              <div><span className="k">height</span> {mode.heightLabel}</div>
              <div><span className="k">hue</span> {mode.colorLabel}</div>
            </>
          )}
        </div>
      </div>

      <div className={`probe ${(zwMode ? zwProbe : probe) ? '' : 'idle'}`}>
        {zwMode ? (zwProbe ? (
          <>
            <div className="probe-title">{zwProbe.label}{zwProbe.wLabel && ` → ${zwProbe.wLabel}`}</div>
            {zwProbe.t !== undefined && <ProbeRow k="t" v={fmtT(zwProbe.t)} />}
            <ProbeRow k="z" v={fmtComplex(zwProbe.z)} />
            {zwProbe.w && <ProbeRow k="w" v={fmtComplex(zwProbe.w)} />}
            {zwProbe.w && <ProbeRow k="|w|" v={fmtNum(Math.hypot(zwProbe.w.re, zwProbe.w.im))} />}
          </>
        ) : (
          <span>Hover a curve, its image or a number to probe it</span>
        )) : probe?.t !== undefined ? (
          <>
            <div className="probe-title">{probe.label}</div>
            <ProbeRow k="t" v={fmtT(probe.t)} />
            <ProbeRow k="z" v={fmtComplex(probe.w)} />
            <ProbeRow k="|z|" v={fmtNum(Math.hypot(probe.w.re, probe.w.im))} />
            <ProbeRow k="arg z" v={`${fmtNum(Math.atan2(probe.w.im, probe.w.re) / Math.PI)}π`} />
          </>
        ) : probe?.kind === 'graph' ? (
          <>
            <div className="probe-title">{probe.label}</div>
            <ProbeRow k="x" v={fmtNum(probe.x)} />
            <ProbeRow k="y" v={fmtNum(probe.y)} />
          </>
        ) : probe?.kind === 'number' ? (
          <>
            <div className="probe-title">{probe.label}</div>
            <ProbeRow k="z" v={fmtComplex(probe.w)} />
            <ProbeRow k="|z|" v={fmtNum(Math.hypot(probe.w.re, probe.w.im))} />
            <ProbeRow k="arg z" v={`${fmtNum(Math.atan2(probe.w.im, probe.w.re) / Math.PI)}π`} />
          </>
        ) : probe ? (
          <>
            <div className="probe-title">{probe.label}</div>
            <ProbeRow k="z" v={fmtComplex({ re: probe.x, im: probe.y } as Complex)} />
            <ProbeRow k="w" v={fmtComplex(probe.w)} />
            <ProbeRow k="|w|" v={fmtNum(Math.hypot(probe.w.re, probe.w.im))} />
            <ProbeRow k="arg w" v={`${fmtNum(Math.atan2(probe.w.im, probe.w.re) / Math.PI)}π`} />
          </>
        ) : (
          <span>
            {mode.kind === 'vector' || domainMode ? 'Hover the plane to probe it'
              : realMode ? 'Hover a graph to probe it'
              : planeMode ? 'Hover a curve or a number to probe it'
              : curveMode ? 'Hover a curve to probe it' : 'Hover a surface to probe it'}
          </span>
        )}
      </div>
    </main>
  );
}


// Parametric and Plane modes: the t interval, plus which way the axes go (Parametric)
// or how numbers are drawn (Plane).
function ParamBar({ variant }: { variant: 'curve' | 'plane' | 'zw' }) {
  const plane = variant !== 'curve';
  const s = useStore((st) => st.settings);
  const set = useStore((st) => st.setSettings);
  const commit = (which: 'tMin' | 'tMax') => (e: React.FocusEvent<HTMLInputElement>) => {
    const v = parseT(e.target.value);
    const tMin = which === 'tMin' ? v : s.tMin, tMax = which === 'tMax' ? v : s.tMax;
    if (v !== null && tMin! < tMax!) set({ [which]: v });
    else e.target.value = fmtT(s[which]);
  };
  const enter = (e: React.KeyboardEvent<HTMLInputElement>) => e.key === 'Enter' && e.currentTarget.blur();
  return (
    <div className="param-bar">
      <label className="t-range" title={plane
          ? 'Default interval for curves without their own (set one under a curve in the list)'
          : 'The t axis; also the default interval for curves without their own'}>
        <span className="t-name">t</span>
        <input key={`a${s.tMin}`} defaultValue={fmtT(s.tMin)} onBlur={commit('tMin')} onKeyDown={enter} aria-label="t from" />
        <span className="t-dash">to</span>
        <input key={`b${s.tMax}`} defaultValue={fmtT(s.tMax)} onBlur={commit('tMax')} onKeyDown={enter} aria-label="t to" />
      </label>
      {plane ? (
        <div className="seg" role="radiogroup" aria-label="Numbers as">
          {([['point', 'Points'], ['vector', 'Vectors']] as const).map(([k, text]) => (
            <button
              key={k}
              role="radio"
              aria-checked={s.numberStyle === k}
              className={s.numberStyle === k ? 'on' : ''}
              title={k === 'point' ? 'Draw the numbers of the list as points' : 'Draw the numbers of the list as arrows from 0'}
              onClick={() => set({ numberStyle: k })}
            >
              {text}
            </button>
          ))}
        </div>
      ) : <div className="seg" role="radiogroup" aria-label="Axes">
        {([['txy', '(t, x, y)'], ['xyt', '(x, y, t)']] as const).map(([k, text]) => (
          <button
            key={k}
            role="radio"
            aria-checked={s.paramOrder === k}
            className={s.paramOrder === k ? 'on' : ''}
            title={k === 'txy' ? 'Plot (t, x(t), y(t)): t runs across' : 'Plot (x(t), y(t), t): t goes up'}
            onClick={() => set({ paramOrder: k })}
          >
            {text}
          </button>
        ))}
      </div>}
      <span className="param-range">
        {variant === 'zw' ? null
          : plane ? `centre ${fmtComplex({ re: s.centerX, im: s.centerY } as Complex)} · ±${fmtNum(s.range)}` : `|Re|, |Im| ≤ ${fmtNum(s.range)}`}
      </span>
    </div>
  );
}

function ProbeRow({ k, v }: { k: string; v: string }) {
  return (
    <div className="probe-row">
      <span className="k">{k}</span>
      <span className="v">{v}</span>
    </div>
  );
}

const Icon = ({ d }: { d: string }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);

// ---------- scene pieces ----------

type Box = { sz: number; zMin: number; worldBottom: number; worldTop: number };

function boxOf(settings: Settings, mode: Mode): Box {
  const H = settings.maxHeight;
  const zMin = mode.signed ? -H : 0;
  const sz = VIS_H / (H - zMin);
  return { sz, zMin, worldBottom: zMin * sz, worldTop: H * sz };
}

function Surface({ plot, settings, mode, box, onProbe }: {
  plot: PlotItem; settings: Settings; mode: Mode; box: Box; onProbe: (p: Probe | null) => void;
}) {
  const geo = useMemo(() => buildSurface(plot.fn, settings, mode), [plot.fn, settings, mode]);
  useEffect(() => () => geo.dispose(), [geo]);
  // Clipping planes live in world space: keep worldBottom <= z <= worldTop.
  const clip = useMemo(
    () => [
      new THREE.Plane(new THREE.Vector3(0, 0, -1), box.worldTop),
      new THREE.Plane(new THREE.Vector3(0, 0, 1), -box.worldBottom + 1e-4),
    ],
    [box.worldTop, box.worldBottom]
  );

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    if (e.point.z > box.worldTop + 1e-6 || e.point.z < box.worldBottom - 1e-6) return; // clipped away
    e.stopPropagation();
    const p = e.object.worldToLocal(e.point.clone());
    const w = plot.fn(p.x, p.y);
    const v = mode.sample(w);
    if (!v.ok) return;
    const k = VIS_R / settings.range;
    const h = Math.max(box.zMin, Math.min(v.height, settings.maxHeight)) * box.sz;
    onProbe({ label: plot.label, x: p.x, y: p.y, w, world: [p.x * k, p.y * k, h] });
  };

  return (
    <group>
      <mesh geometry={geo} onPointerMove={onMove} onPointerOut={() => onProbe(null)}>
        <meshPhongMaterial vertexColors side={THREE.DoubleSide} shininess={40} specular="#2a2a2a" clippingPlanes={clip} />
      </mesh>
    </group>
  );
}

function niceStep(range: number) {
  const raw = range / 3;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / mag;
  const m = n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10;
  return { step: m * mag, minor: (m * mag) / (m === 2 ? 4 : 5) };
}
const tidy = (t: number) => +t.toFixed(10);

function lines(points: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  return g;
}

function Axes({ settings, mode, pal }: { settings: Settings; mode: Mode; pal: ScenePalette }) {
  const { range: R, maxHeight: H, grid } = settings;
  const signed = mode.signed;
  // The complex plane (grid, Re/Im axes, their numbers) is always at height 0; in signed
  // modes the box extends below it down to zMin = −cap.
  const z0 = 0;
  const zMin = signed ? -H : 0;

  const data = useMemo(() => {
    const { step, minor } = niceStep(R);
    const minorPts: number[] = [], majorPts: number[] = [];
    for (let k = Math.ceil(-R / minor); k * minor <= R + 1e-9; k++) {
      const t = k * minor;
      const major = Math.abs(t / step - Math.round(t / step)) < 1e-6;
      (major ? majorPts : minorPts).push(t, -R, z0, t, R, z0, -R, t, z0, R, t, z0);
    }
    const ticks: LabelItem[] = [];
    const off = R * 0.06;
    // Numbers sit on the Re and Im axes (on the side facing the default camera), each with
    // a short tick mark across the axis.
    const tickMarks: number[] = [];
    const tl = off * 0.35;
    for (let k = Math.ceil(-R / step); k * step <= R + 1e-9; k++) {
      const t = tidy(k * step);
      if (t === 0) continue;
      ticks.push({ p: [t, -off, z0], text: fmtNum(t), cls: 'tick' });
      ticks.push({ p: [off, t, z0], text: t === 1 ? 'i' : t === -1 ? '−i' : `${fmtNum(t)}i`, cls: 'tick' });
      tickMarks.push(t, -tl, z0, t, tl, z0, -tl, t, z0, tl, t, z0);
    }
    ticks.push({ p: [off * 0.7, -off * 0.7, z0], text: '0', cls: 'tick' });
    const zs = niceStep((H - zMin) / 1.2).step;
    for (let k = Math.ceil(zMin / zs); k * zs <= H + 1e-9; k++) {
      ticks.push({ p: [-R - off, -R - off, tidy(k * zs)], text: fmtNum(tidy(k * zs)), cls: 'tick' });
    }
    ticks.push({ p: [R * 1.14, 0, z0], text: 'Re', cls: 'axis-name' });
    ticks.push({ p: [0, R * 1.14, z0], text: 'Im', cls: 'axis-name' });
    ticks.push({ p: [0, 0, H * 1.08], text: mode.heightLabel, cls: 'axis-name' });
    return {
      minor: lines(minorPts),
      major: lines(majorPts),
      frame: new THREE.EdgesGeometry(new THREE.BoxGeometry(2 * R, 2 * R, H - zMin)),
      axes: lines([-R, 0, z0, R, 0, z0, 0, -R, z0, 0, R, z0, 0, 0, zMin, 0, 0, H, ...tickMarks]),
      riser: lines([-R, -R, zMin, -R, -R, H]),
      ticks,
    };
  }, [R, H, z0, zMin, mode.heightLabel]);

  useEffect(() => () => {
    data.minor.dispose(); data.major.dispose(); data.frame.dispose(); data.axes.dispose(); data.riser.dispose();
  }, [data]);

  return (
    <group>
      {grid && (
        <>
          <lineSegments geometry={data.minor}><lineBasicMaterial color={pal.gridMinor} /></lineSegments>
          <lineSegments geometry={data.major}><lineBasicMaterial color={pal.gridMajor} /></lineSegments>
          <lineSegments geometry={data.frame} position-z={(H + zMin) / 2}><lineBasicMaterial color={pal.frame} /></lineSegments>
        </>
      )}
      <lineSegments geometry={data.axes}><lineBasicMaterial color={pal.axis} /></lineSegments>
      <lineSegments geometry={data.riser}><lineBasicMaterial color={pal.riser} /></lineSegments>
      <Labels items={data.ticks} />
    </group>
  );
}

function CameraRig({ targetZ, radius, dir: d = [1.1, -1.35, 0.9] }: {
  targetZ: number; radius: number; dir?: [number, number, number];
}) {
  const [dx, dy, dz] = d;
  const nonce = useStore((s) => s.viewNonce);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const controls = useThree((s) => s.controls) as OrbitControlsImpl | null;

  useEffect(() => {
    if (!controls) return;
    const fov = (Math.min(camera.fov, camera.fov * camera.aspect) * Math.PI) / 180;
    const dist = (radius / Math.sin(fov / 2)) * 1.08;
    const dir = new THREE.Vector3(dx, dy, dz).normalize();
    controls.target.set(0, 0, targetZ);
    camera.position.copy(controls.target).addScaledVector(dir, dist);
    controls.update();
  }, [controls, camera, nonce, targetZ, radius, dx, dy, dz]);

  return null;
}
