import { useEffect, useMemo, useRef } from 'react';
import { useStore } from './store';
import { compileProgram, type LineResult } from './math/compile';
import { TopBar } from './components/TopBar';
import { Sidebar } from './components/Sidebar';
import { Graph, type PlotItem } from './components/Graph';

type PlotFn = Extract<LineResult, { kind: 'plot' }>['fn'];

// A line that defines something other lines can use (a = …, f(z) = …), as opposed to
// a relation for the output (w = …) or a bare expression.
const isDefinition = (latex: string) => latex.includes('=') && !/^\s*w\s*=/.test(latex);

export default function App() {
  const rows = useStore((s) => s.rows);
  const theme = useStore((s) => s.theme);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);

  // Compile only the non-empty lines, so adding or removing blank lines (Enter, the trailing
  // empty row) changes nothing and triggers no recomputation.
  const filled = rows.map((r) => r.latex).filter((l) => l.trim());
  const filledKey = filled.join('\u0000');
  const compiled = useMemo(() => compileProgram(filledKey ? filledKey.split('\u0000') : []), [filledKey]);

  // Keep each plot's function identical while neither its own line nor any definition changed,
  // so its surface isn't rebuilt (expensive for ζ or Γ) when you type in another line.
  const fnCache = useRef(new Map<string, PlotFn>());
  const stableCompiled = useMemo(() => {
    const defs = filled.filter(isDefinition).join('\u0000');
    const next = new Map<string, PlotFn>();
    const out = compiled.map((r, i) => {
      if (r.kind !== 'plot') return r;
      const sig = `${defs}\u0001${filled[i]}`;
      const fn = fnCache.current.get(sig) ?? next.get(sig) ?? r.fn;
      next.set(sig, fn);
      return fn === r.fn ? r : { ...r, fn };
    });
    fnCache.current = next;
    return out;
    // filled is derived from filledKey
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compiled]);

  // Map results back onto all rows (blank rows are 'empty').
  let k = 0;
  const results: LineResult[] = rows.map((r) => (r.latex.trim() ? stableCompiled[k++] : { kind: 'empty' }));

  const plots: PlotItem[] = [];
  results.forEach((r, i) => {
    if (r.kind === 'plot' && !rows[i].hidden) plots.push({ key: rows[i].id, label: r.label, fn: r.fn });
  });

  return (
    <div className="shell">
      <TopBar />
      <div className="workspace">
        <Sidebar results={results} />
        <Graph plots={plots} />
      </div>
    </div>
  );
}
