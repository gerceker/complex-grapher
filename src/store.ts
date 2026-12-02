import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { ModeKey } from './modes';
import type { ThemeKey } from './theme';

export type Row = { id: string; latex: string; hidden: boolean; min: number; max: number };

export type Settings = {
  range: number; // domain is [-range, range]^2
  maxHeight: number;
  resolution: number;
  contours: boolean;
  grid: boolean;
  zoomHeight: boolean; // zooming also scales the height axis
  arrowDensity: number; // vector mode: arrows per side
  arrowScale: boolean; // vector mode: arrow length ∝ |w| (otherwise all equal)
  polya: boolean; // vector mode: draw the Pólya field conj(f)
  centerX: number; // vector (2D) mode: view centre, moved by dragging
  centerY: number;
};

type State = {
  rows: Row[];
  settings: Settings;
  mode: ModeKey;
  theme: ThemeKey;
  focusId: string | null;
  viewNonce: number; // bump to reset the camera
  setLatex: (id: string, latex: string) => void;
  insertAfter: (id: string | null, latex?: string) => string;
  remove: (id: string) => void;
  toggleHidden: (id: string) => void;
  setBounds: (id: string, min: number, max: number) => void;
  setSettings: (s: Partial<Settings>) => void;
  setMode: (m: ModeKey) => void;
  toggleTheme: () => void;
  setFocus: (id: string | null) => void;
  resetView: () => void;
  clearAll: () => void;
};

const uid = () => Math.random().toString(36).slice(2, 10);
const row = (latex = ''): Row => ({ id: uid(), latex, hidden: false, min: -10, max: 10 });

// Keep exactly one empty row at the end, like a fresh line waiting for input.
function withTrailing(rows: Row[]): Row[] {
  const last = rows[rows.length - 1];
  return !last || last.latex.trim() ? [...rows, row()] : rows;
}

export const DEFAULT_SETTINGS: Settings = {
  range: 3, maxHeight: 6, resolution: 140, contours: false, grid: true, zoomHeight: true,
  arrowDensity: 24, arrowScale: false, polya: false, centerX: 0, centerY: 0,
};

export const useStore = create<State>()(
  persist(
    (set) => ({
      rows: withTrailing([row('a=2i+3'), row('w=az^2')]),
      settings: DEFAULT_SETTINGS,
      mode: 'modarg',
      theme: 'light',
      focusId: null,
      viewNonce: 0,

      setLatex: (id, latex) =>
        set((s) => ({ rows: withTrailing(s.rows.map((r) => (r.id === id ? { ...r, latex } : r))) })),
      insertAfter: (id, latex = '') => {
        const r = row(latex);
        set((s) => {
          const i = id ? s.rows.findIndex((x) => x.id === id) : s.rows.length - 1;
          const rows = [...s.rows];
          rows.splice(i + 1, 0, r);
          return { rows, focusId: r.id };
        });
        return r.id;
      },
      remove: (id) =>
        set((s) => {
          const i = s.rows.findIndex((x) => x.id === id);
          const rows = withTrailing(s.rows.filter((x) => x.id !== id));
          const prev = rows[Math.max(0, i - 1)];
          return { rows, focusId: prev ? prev.id : null };
        }),
      toggleHidden: (id) => set((s) => ({ rows: s.rows.map((r) => (r.id === id ? { ...r, hidden: !r.hidden } : r)) })),
      setBounds: (id, min, max) => set((s) => ({ rows: s.rows.map((r) => (r.id === id ? { ...r, min, max } : r)) })),
      setSettings: (p) => set((s) => ({ settings: { ...s.settings, ...p } })),
      setMode: (mode) => set({ mode }),
      toggleTheme: () => set((s) => ({ theme: s.theme === 'light' ? 'dark' : 'light' })),
      setFocus: (focusId) => set({ focusId }),
      // Home: default camera and default domain.
      resetView: () =>
        set((s) => ({
          viewNonce: s.viewNonce + 1,
          settings: {
            ...s.settings,
            range: DEFAULT_SETTINGS.range,
            maxHeight: DEFAULT_SETTINGS.maxHeight,
            centerX: 0,
            centerY: 0,
          },
        })),
      clearAll: () => {
        const r = row();
        set({ rows: [r], focusId: r.id });
      },
    }),
    {
      name: 'complex-grapher',
      partialize: (s) => ({ rows: s.rows, settings: s.settings, mode: s.mode, theme: s.theme }),
      merge: (persisted, current) => {
        const p = persisted as Partial<State>;
        return {
          ...current,
          ...p,
          settings: { ...DEFAULT_SETTINGS, ...p?.settings },
          rows: withTrailing(p?.rows ?? current.rows),
        };
      },
    }
  )
);
