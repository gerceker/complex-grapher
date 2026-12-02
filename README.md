# Complex Grapher

3D grapher for complex functions w = f(z).

| Mode | Height | Colour |
| --- | --- | --- |
| Mod · Arg | \|w\| | arg w (colour wheel) |
| Re · Im | Re w | Im w (blue → yellow → red) |
| Im · Re | Im w | Re w (blue → yellow → red) |
| Vector (2D) | — (arrows on the plane, direction = arg w; optional Pólya field conj f) | \|w\| (purple → yellow) |

All functions are listed by category under **ƒ Functions** in the sidebar; clicking one inserts it at the caret.
`log` is base 10, `\log_{b}` any base, `ln` natural.

Special functions: `z!` (= Γ(z+1)), `Gamma(z)` → Γ, `zeta(z)` → Riemann ζ.
Γ comes from mathjs (Lanczos). ζ is computed in `src/math/special.ts` with Borwein's η-series
for Re s ≥ 0, and with the functional equation for Re s < 0. Against mpmath its relative error is ≈ 1e-13.

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build in dist/
```

Light theme by default; the sun/moon button in the top bar switches to dark (saved in localStorage).
UI colours are CSS variables in `src/styles.css` (`[data-theme='dark']`); scene and canvas colours are in `src/theme.ts`.

## Stack

- React + Vite + TypeScript, state in zustand (persisted to localStorage)
- [MathLive](https://cortexjs.io/mathlive/) for typeset math input
- [Compute Engine](https://cortexjs.io/compute-engine/) to parse LaTeX into MathJSON
- [complex.js](https://github.com/rawify/Complex.js) for complex arithmetic, mathjs (tree-shaken) for complex Γ
- three.js via @react-three/fiber + drei

## Layout

| Path | Role |
| --- | --- |
| `src/math/compile.ts` | Expression list → constants, functions and plottable `f(x, y)` |
| `src/modes.ts` | Plot modes: how w maps to height + colour |
| `src/graph/buildSurface.ts` | Samples f on the grid → coloured surface geometry |
| `src/graph/VectorPlot2D.tsx` | 2D canvas arrow plot for Vector mode |
| `src/components/Graph.tsx` | 3D scene, axes, probe, view controls |
| `src/components/Sidebar.tsx` | Expression cards, sliders, settings |
