import { useCallback, useState } from 'react';
import { flushSync } from 'react-dom';
import { useStore, type Row } from '../store';
import type { LineResult } from '../math/compile';
import { fmtComplex, fmtNum } from '../math/format';
import { fmtT, parseT } from '../math/tvalue';
import { MathInput } from './MathInput';
import { SettingsPanel } from './SettingsPanel';
import { FunctionsPanel } from './FunctionsPanel';

export function Sidebar({ results, curveColor }: { results: LineResult[]; curveColor: Record<string, string> }) {
  const rows = useStore((s) => s.rows);
  const clearAll = useStore((s) => s.clearAll);
  const [showSettings, setShowSettings] = useState(false);
  const [showFunctions, setShowFunctions] = useState(false);
  // Domain mode paints one surface: the first visible one.
  const domainShown = rows.find((r, i) => results[i]?.kind === 'plot' && !r.hidden)?.id;
  const closeFunctions = useCallback(() => setShowFunctions(false), []);

  return (
    <aside className="sidebar">
      <div className="sidebar-head">
        <span className="sidebar-title">Expressions</span>
        <div className="head-actions">
          <button className="ghost-btn" title="New expression" onClick={() => useStore.getState().setFocus(rows[rows.length - 1].id)}>
            <PlusIcon /> New
          </button>
          <button
            className={`ghost-btn ${showFunctions ? 'on' : ''}`}
            title="Insert a function"
            data-functions-toggle
            aria-expanded={showFunctions}
            // Keep the caret in the line being edited, so the function goes there.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setShowFunctions((v) => !v)}
          >
            <span className="fn-icon">ƒ</span> Functions
          </button>
          <button
            className={`ghost-btn icon-only ${showSettings ? 'on' : ''}`}
            title="Graph settings"
            onClick={() => setShowSettings((v) => !v)}
          >
            <SlidersIcon />
          </button>
          <button
            className="ghost-btn icon-only"
            title="Clear all"
            onClick={() => confirm('Remove every expression?') && clearAll()}
          >
            <TrashIcon />
          </button>
        </div>
      </div>

      {showFunctions && <FunctionsPanel onClose={closeFunctions} />}
      {showSettings && <SettingsPanel />}

      <div className="cards">
        {rows.map((r, i) => (
          <ExpressionCard
            key={r.id} row={r} index={i} result={results[i] ?? { kind: 'empty' }} color={curveColor[r.id]}
            notShown={r.id !== domainShown}
          />
        ))}
      </div>

      <details className="cheatsheet">
        <summary>Cheat sheet</summary>
        <dl>
          <dt>Variable</dt><dd><code>z</code>, or its parts <code>x</code> = Re z, <code>y</code> = Im z — mix freely: <code>x^2 + iy + z^2</code> · constants <code>i</code> <code>e</code> <code>π</code> (type <code>pi</code>)</dd>
          <dt>Constant</dt><dd><code>a = 2i + 3</code> · a real number gets a slider</dd>
          <dt>Plot</dt><dd><code>w = az^2</code> or just <code>az^2</code> · <code>w</code> is the output, so use it on as many lines as you like</dd>
          <dt>Curve</dt><dd><code>z = cos(t) + i sin(t)</code> (or <code>z(s) = …</code>, or just an expression in <code>t</code>) · drawn in <strong>Parametric</strong> mode</dd>
          <dt>Plane</dt><dd>curves, and every number (<code>2+i</code>, <code>a = 2i+2</code>) as a point or a vector</dd>
          <dt>Real</dt><dd><code>y = real(zeta(x))</code>, <code>y = imag(zeta(x+i))</code> · x is real · drawn in <strong>Real</strong> mode</dd>
          <dt>Function</dt><dd><code>f(z) = z^2+1</code> then <code>f(z−1)</code></dd>
          <dt>Built-ins</dt><dd>sin cos tan sinh cosh exp ln log sqrt arg conj Re Im |z| · all of them under <strong>ƒ Functions</strong></dd>
          <dt>Special</dt><dd><code>z!</code> · <code>Gamma(z)</code> → Γ · <code>zeta(z)</code> → ζ (type the names)</dd>
          <dt>Keys</dt><dd><kbd>/</kbd> fraction · <kbd>^</kbd> power · <kbd>Enter</kbd> new line · <kbd>↑</kbd><kbd>↓</kbd> move</dd>
        </dl>
      </details>
    </aside>
  );
}

function ExpressionCard({ row, index, result, color, notShown }: {
  row: Row; index: number; result: LineResult; color?: string; notShown: boolean;
}) {
  const rows = useStore((s) => s.rows);
  const focused = useStore((s) => s.focusId === row.id);
  const mode = useStore((s) => s.mode);
  const { setLatex, insertAfter, remove, setFocus, toggleHidden } = useStore.getState();

  const neighbour = (d: number) => rows[index + d];
  const kind = result.kind;
  const isSlider = kind === 'value' && result.slider;

  return (
    <div
      className={`card kind-${kind} ${focused ? 'focused' : ''} ${row.hidden ? 'is-hidden' : ''}`}
      data-row={row.id}
      onMouseDown={(e) => {
        if (!(e.target as HTMLElement).closest('button, input, math-field')) setFocus(row.id);
      }}
    >
      <div className="card-rail">
        <span className="card-index">{String(index + 1).padStart(2, '0')}</span>
        {kind === 'plot' && (
          <button
            className={`swatch ${row.hidden ? 'off' : ''}`}
            title={row.hidden ? 'Show surface' : 'Hide surface'}
            onClick={() => toggleHidden(row.id)}
          />
        )}
        {(kind === 'curve' || kind === 'graph' || (kind === 'value' && (mode === 'plane' || mode === 'zw') && color)) && (
          <button
            className={`swatch curve ${row.hidden ? 'off' : ''}`}
            style={row.hidden ? undefined : { background: color }}
            title={`${row.hidden ? 'Show' : 'Hide'} ${kind === 'curve' ? 'curve' : kind === 'graph' ? 'graph' : 'on the plane'}`}
            onClick={() => toggleHidden(row.id)}
          />
        )}
        {kind === 'error' && <span className="err-dot" title={result.error}>!</span>}
      </div>

      <div className="card-body">
        <MathInput
          id={row.id}
          value={row.latex}
          focused={focused}
          onChange={(l) => setLatex(row.id, l)}
          onFocus={() => setFocus(row.id)}
          onBlur={() => useStore.getState().focusId === row.id && setFocus(null)}
          onEnter={() => {
            // Reuse the blank line below if there is one: its field is already set up and takes
            // focus at once, so nothing typed right after Enter lands in this line.
            const next = neighbour(1);
            flushSync(() => (next && !next.latex.trim() ? setFocus(next.id) : insertAfter(row.id)));
            // Move keyboard focus right now, inside the keydown, rather than in a later frame:
            // otherwise keys typed while a heavy surface (ζ, Γ) is rebuilding land in this line.
            const id = useStore.getState().focusId;
            const mf = document.querySelector<HTMLElement>(`.card[data-row="${id}"] math-field`);
            // MathfieldElement.focus() defers the real DOM focus; its keyboard sink takes it at once.
            mf?.shadowRoot?.querySelector<HTMLElement>('[part="keyboard-sink"]')?.focus();
            mf?.focus();
          }}
          onBackspaceEmpty={() => rows.length > 1 && remove(row.id)}
          onMoveUp={() => neighbour(-1) && setFocus(neighbour(-1).id)}
          onMoveDown={() => neighbour(1) && setFocus(neighbour(1).id)}
        />
        {kind === 'value' && !isSlider && <div className="readout">= {fmtComplex(result.value)}</div>}
        {kind === 'plot' && (
          <div className="meta">
            {mode === 'vector' ? 'vector field' : mode === 'zw' ? 'map z → w' : 'surface'} · {result.label}
            {(mode === 'parametric' || mode === 'plane' || mode === 'real') && <span className="meta-note"> · shown in the surface and vector modes</span>}
            {mode === 'domain' && notShown && !row.hidden && <span className="meta-note"> · not shown: Domain paints the first visible surface</span>}
          </div>
        )}
        {kind === 'curve' && (
          <div className="meta">
            curve · {result.label}
            {mode === 'zw' && <> · z{String(index + 1).replace(/\d/g, (d) => '₀₁₂₃₄₅₆₇₈₉'[+d])}</>}
            {mode !== 'parametric' && mode !== 'plane' && mode !== 'zw' && <span className="meta-note"> · shown in Parametric, Plane and z → w modes</span>}
          </div>
        )}
        {kind === 'curve' && <TRange row={row} param={result.param} />}
        {kind === 'graph' && (
          <div className="meta">
            graph · y = f(x)
            {mode !== 'real' && <span className="meta-note"> · shown in Real mode</span>}
          </div>
        )}
        {kind === 'funcdef' && <div className="meta">function {result.name}</div>}
        {kind === 'error' && <div className="error-msg">{result.error}</div>}
        {isSlider && result.lhsLatex !== undefined && (
          <Slider row={row} value={result.value.re} lhsLatex={result.lhsLatex} />
        )}
      </div>

      <button className="card-del" title="Remove" onClick={() => remove(row.id)}>
        <CloseIcon />
      </button>
    </div>
  );
}

function Slider({ row, value, lhsLatex }: { row: Row; value: number; lhsLatex: string }) {
  const { setLatex, setBounds } = useStore.getState();
  const min = Math.min(row.min, Math.floor(value));
  const max = Math.max(row.max, Math.ceil(value));
  const step = Math.pow(10, Math.floor(Math.log10((max - min) / 200)));
  const decimals = Math.max(0, -Math.floor(Math.log10(step)));

  const bound = (which: 'min' | 'max') => (e: React.FocusEvent<HTMLInputElement>) => {
    const v = parseFloat(e.target.value.replace('−', '-'));
    if (!isFinite(v)) { e.target.value = fmtNum(which === 'min' ? min : max); return; }
    const nmin = which === 'min' ? v : min, nmax = which === 'max' ? v : max;
    if (nmin < nmax) setBounds(row.id, nmin, nmax);
    else e.target.value = fmtNum(which === 'min' ? min : max);
  };

  return (
    <div className="slider">
      <input key={`min${min}`} className="bound" defaultValue={fmtNum(min)} onBlur={bound('min')} onKeyDown={blurOnEnter} />
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ ['--p' as string]: `${((value - min) / (max - min)) * 100}%` }}
        onChange={(e) => setLatex(row.id, `${lhsLatex}=${(+e.target.value).toFixed(decimals).replace(/\.?0+$/, '') || '0'}`)}
      />
      <input key={`max${max}`} className="bound" defaultValue={fmtNum(max)} onBlur={bound('max')} onKeyDown={blurOnEnter} />
    </div>
  );
}

// A curve's own interval: "a ≤ t ≤ b". An empty box means the default from the graph's t bar
// (shown as placeholder); clearing a box goes back to it.
function TRange({ row, param }: { row: Row; param: string }) {
  const defMin = useStore((s) => s.settings.tMin);
  const defMax = useStore((s) => s.settings.tMax);
  const setTRange = useStore((s) => s.setTRange);
  const commit = (which: 'tMin' | 'tMax') => (e: React.FocusEvent<HTMLInputElement>) => {
    const text = e.target.value.trim();
    const v = text ? parseT(text) : null;
    const tMin = which === 'tMin' ? v : row.tMin ?? null;
    const tMax = which === 'tMax' ? v : row.tMax ?? null;
    if ((text && v === null) || (tMin ?? defMin) >= (tMax ?? defMax)) {
      const old = row[which];
      e.target.value = old == null ? '' : fmtT(old); // unreadable or empty interval: undo
      return;
    }
    if (tMin !== (row.tMin ?? null) || tMax !== (row.tMax ?? null)) setTRange(row.id, tMin, tMax);
  };
  const box = (which: 'tMin' | 'tMax') => (
    <input
      key={`${which}${row[which] ?? ''}`}
      className="bound"
      defaultValue={row[which] == null ? '' : fmtT(row[which]!)}
      placeholder={fmtT(which === 'tMin' ? defMin : defMax)}
      onBlur={commit(which)}
      onKeyDown={blurOnEnter}
      aria-label={`${param} ${which === 'tMin' ? 'from' : 'to'}`}
      title="Numbers or multiples of π (2pi, -pi/2). Leave empty for the default range."
    />
  );
  return (
    <div className="t-row">
      {box('tMin')}
      <span className="t-le">≤</span>
      <span className="t-param">{param}</span>
      <span className="t-le">≤</span>
      {box('tMax')}
    </div>
  );
}

const blurOnEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
  if (e.key === 'Enter') e.currentTarget.blur();
};

const Svg = ({ children }: { children: React.ReactNode }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    {children}
  </svg>
);
const PlusIcon = () => <Svg><path d="M12 5v14M5 12h14" /></Svg>;
const CloseIcon = () => <Svg><path d="M6 6l12 12M18 6L6 18" /></Svg>;
const TrashIcon = () => <Svg><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></Svg>;
const SlidersIcon = () => <Svg><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></Svg>;
