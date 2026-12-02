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
import { VectorPlot2D, viewScale } from '../graph/VectorPlot2D';
import { fmtComplex, fmtNum } from '../math/format';

export type PlotItem = { key: string; label: string; fn: (x: number, y: number) => Complex };
// world: marker position in the 3D scene (absent in the 2D vector view).
type Probe = { label: string; x: number; y: number; w: Complex; world?: [number, number, number] };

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
  const frame = useRef(0);
  return useCallback((factor: number, at?: Anchor) => {
    pending.current *= factor;
    anchor.current = at ?? null;
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      const f = pending.current;
      pending.current = 1;
      const { settings, setSettings } = useStore.getState();
      const range = Math.min(MAX_RANGE, Math.max(MIN_RANGE, settings.range * f));
      const k = range / settings.range;
      const a = anchor.current;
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

export function Graph({ plots }: { plots: PlotItem[] }) {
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
      if (MODES[m].kind !== 'vector') return zoom(factor);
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

  return (
    <main className="stage" ref={stageRef}>
      {mode.kind === 'vector' ? (
        <VectorPlot2D plots={plots} settings={settings} probe={probe} onProbe={setProbe} />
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
          {/* Data coordinates inside, scaled so the box has a fixed size on screen. */}
          <group scale={[sx, sx, box.sz]}>
            <Axes settings={settings} mode={mode} pal={pal} />
            {plots.map((p) => (
              <Surface key={p.key} plot={p} settings={settings} mode={mode} box={box} onProbe={setProbe} />
            ))}
          </group>
          {probe?.world && (
            <mesh position={probe.world}>
              <sphereGeometry args={[0.04, 16, 12]} />
              <meshBasicMaterial color={pal.marker} />
            </mesh>
          )}
          <OrbitControls makeDefault enableDamping dampingFactor={0.12} enableZoom={false} />
          <CameraRig bottom={box.worldBottom} />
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

      <div className="domain-badge">
        {mode.kind === 'vector'
          ? `centre ${fmtComplex({ re: settings.centerX, im: settings.centerY } as Complex)} · ±${fmtNum(settings.range)}`
          : `|Re z|, |Im z| ≤ ${fmtNum(settings.range)}`}
        &nbsp;·&nbsp;{' '}
        {mode.kind === 'vector'
          ? `colour |w| 0–${fmtNum(settings.maxHeight)}${settings.polya ? ' · Pólya field' : ''}`
          : `${mode.signed ? `|${mode.heightLabel}|` : mode.heightLabel} ≤ ${fmtNum(settings.maxHeight)}`}
      </div>

      <div className="legend">
        {mode.colorKind === 'cyclic' ? (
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
          {mode.kind === 'vector' ? (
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

      <div className={`probe ${probe ? '' : 'idle'}`}>
        {probe ? (
          <>
            <div className="probe-title">{probe.label}</div>
            <ProbeRow k="z" v={fmtComplex({ re: probe.x, im: probe.y } as Complex)} />
            <ProbeRow k="w" v={fmtComplex(probe.w)} />
            <ProbeRow k="|w|" v={fmtNum(Math.hypot(probe.w.re, probe.w.im))} />
            <ProbeRow k="arg w" v={`${fmtNum(Math.atan2(probe.w.im, probe.w.re) / Math.PI)}π`} />
          </>
        ) : (
          <span>{mode.kind === 'vector' ? 'Hover the plane to probe it' : 'Hover a surface to probe it'}</span>
        )}
      </div>
    </main>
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
  const z0 = signed ? -H : 0; // base plane (grid, axes)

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
    for (let k = Math.ceil(-R / step); k * step <= R + 1e-9; k++) {
      const t = tidy(k * step);
      if (t === 0) continue;
      ticks.push({ p: [t, -R - off, z0], text: fmtNum(t), cls: 'tick' });
      ticks.push({ p: [R + off, t, z0], text: t === 1 ? 'i' : t === -1 ? '−i' : `${fmtNum(t)}i`, cls: 'tick' });
    }
    const zs = niceStep((H - z0) / 1.2).step;
    for (let k = Math.ceil(z0 / zs); k * zs <= H + 1e-9; k++) {
      ticks.push({ p: [-R - off, -R - off, tidy(k * zs)], text: fmtNum(tidy(k * zs)), cls: 'tick' });
    }
    ticks.push({ p: [R * 1.14, 0, z0], text: 'Re', cls: 'axis-name' });
    ticks.push({ p: [0, R * 1.14, z0], text: 'Im', cls: 'axis-name' });
    ticks.push({ p: [0, 0, H * 1.08], text: mode.heightLabel, cls: 'axis-name' });
    return {
      minor: lines(minorPts),
      major: lines(majorPts),
      frame: new THREE.EdgesGeometry(new THREE.BoxGeometry(2 * R, 2 * R, H - z0)),
      axes: lines([-R, 0, z0, R, 0, z0, 0, -R, z0, 0, R, z0, 0, 0, z0, 0, 0, H]),
      riser: lines([-R, -R, z0, -R, -R, H]),
      // Outline of the height-0 level inside the box (signed modes only).
      zero: lines(signed ? [-R, -R, 0, R, -R, 0, R, -R, 0, R, R, 0, R, R, 0, -R, R, 0, -R, R, 0, -R, -R, 0] : []),
      ticks,
    };
  }, [R, H, z0, signed, mode.heightLabel]);

  useEffect(() => () => {
    data.minor.dispose(); data.major.dispose(); data.frame.dispose(); data.axes.dispose(); data.riser.dispose();
    data.zero.dispose();
  }, [data]);

  return (
    <group>
      {grid && (
        <>
          <lineSegments geometry={data.minor}><lineBasicMaterial color={pal.gridMinor} /></lineSegments>
          <lineSegments geometry={data.major}><lineBasicMaterial color={pal.gridMajor} /></lineSegments>
          <lineSegments geometry={data.frame} position-z={(H + z0) / 2}><lineBasicMaterial color={pal.frame} /></lineSegments>
        </>
      )}
      <lineSegments geometry={data.axes}><lineBasicMaterial color={pal.axis} /></lineSegments>
      <lineSegments geometry={data.riser}><lineBasicMaterial color={pal.riser} /></lineSegments>
      {signed && <lineSegments geometry={data.zero}><lineBasicMaterial color={pal.zero} /></lineSegments>}
      <Labels items={data.ticks} />
    </group>
  );
}

function CameraRig({ bottom }: { bottom: number }) {
  const nonce = useStore((s) => s.viewNonce);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const controls = useThree((s) => s.controls) as OrbitControlsImpl | null;

  useEffect(() => {
    if (!controls) return;
    const radius = Math.sqrt(2 * VIS_R * VIS_R + (VIS_H / 2) * (VIS_H / 2));
    const fov = (Math.min(camera.fov, camera.fov * camera.aspect) * Math.PI) / 180;
    const dist = (radius / Math.sin(fov / 2)) * 1.08;
    const dir = new THREE.Vector3(1.1, -1.35, 0.9).normalize();
    controls.target.set(0, 0, bottom + VIS_H * 0.4);
    camera.position.copy(controls.target).addScaledVector(dir, dist);
    controls.update();
  }, [controls, camera, nonce, bottom]);

  return null;
}
