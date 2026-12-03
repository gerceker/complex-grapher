# Complex Grapher

3D grapher for complex functions w = f(z).

| Mode | Height | Colour |
| --- | --- | --- |
| Mod · Arg | \|w\| | arg w (colour wheel) |
| Re · Im | Re w | Im w (blue → yellow → red) |
| Im · Re | Im w | Re w (blue → yellow → red) |
| Domain (2D) | — every point z of the plane painted by w = f(z): first visible surface | arg w (colour wheel), brightness \|w\| (0 black, ∞ white) |
| Vector (2D) | — (arrows on the plane, direction = arg w; optional Pólya field conj f) | \|w\| (purple → yellow) |
| Parametric | — curves `z = x(t) + iy(t)` drawn as (t, x, y) or (x, y, t) | one colour per curve |
| Real (2D) | — graphs `y = f(x)` of a real x, e.g. `y = real(zeta(x))` | one colour per graph |
| Plane (2D) | — the complex plane: curves z(t), and every number of the list as a point or a vector from 0 | one colour per curve / number |
| z → w (2D) | — two planes: curves z(t) and numbers on the left, their images f(z(t)) under each function on the right | a curve and its images share a colour |

A line `z = …` in terms of `t` (also `z(s) = …`, or a bare expression in `t`) is a parametric curve.
Parametric mode draws it in 3D as (t, x(t), y(t)) by default, or as (x(t), y(t), t) with the switch in the
top-left bar, where the default t interval is set too (`0` to `2π`, accepts `pi`). Each curve can have its own
interval, `a ≤ t ≤ b` under it in the list (empty boxes = the default). In Parametric mode the bar's interval is
also the window of the t axis, so a curve's interval is drawn only where it overlaps it. Each curve also casts
faint shadows: its trace on the complex plane at t = t_min, and x(t) = Re z and y(t) = Im z against t on two
walls of the box (each can be turned off in the settings).

Plane mode draws the same curves flat on the complex plane (drag to move, scroll to zoom at the cursor), together
with every complex number in the list (`2+i`, `a = 2i+2`), labelled with its name. Points or vectors from 0 are
picked in the top-left bar; a number's dot in the list hides or shows it. A number written as a constant
(`a = 2+i`, `3i`, `\pi/2`) can be dragged with the mouse, here and in the z plane of z → w: its line is rewritten
with the new value (rounded to suit the zoom) and everything that uses it updates as it moves. A number computed
from others (`b = a^2`) is not draggable.

z → w mode shows how a function maps curves. The z plane on the left has the curves `z = x(t) + iy(t)` and the
numbers of the list; the w plane on the right has their images under every visible function (`w = …` or
`f(z) = …`). A curve on line n is called zₙ, and its image under f is labelled f(zₙ) in the same colour; an arrow
on each shows the direction of increasing t. With two or more functions, each one's images get their own dash
pattern. Hovering a point of a curve or of an image marks it in both planes; each plane is dragged and zoomed on
its own, and **fit** frames the w plane around the images. Numbers are drawn as points or as vectors from 0 (the
switch in the top-left bar, shared with Plane mode), in both planes.

Domain mode paints the plane itself: the hue of each point is arg w and its brightness |w| (zeros black, poles
white). The contour toggle in the settings adds bands at every power of 2 of |w|; they fade where they would be
too dense to read. Slow functions (ζ, Γ) are drawn coarse first and sharpen within a couple of seconds.

Real mode draws ordinary graphs: a line `y = …` in terms of a real `x`. Its value may go through complex numbers
(`y = imag(zeta(x+i))`) and is drawn wherever it comes out real, so `y = sqrt(x)` stops at 0. `real(…)` and
`imag(…)` are the same as `Re(…)` and `Im(…)`.

Write functions of `z`, of its parts `x` = Re z and `y` = Im z, or mix them: `w = x^2 + iy + z^2`.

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
| `src/graph/View2D.tsx` | Shared 2D view of the plane: grid, axes, drag, hover |
| `src/graph/DomainPlot2D.tsx` | Domain mode: domain colouring of w = f(z), built progressively |
| `src/graph/VectorPlot2D.tsx` | Vector mode: arrows of w = f(z) |
| `src/graph/RealPlot2D.tsx` | Real mode: graphs y = f(x) |
| `src/graph/PlanePlot2D.tsx` | Plane mode: curves z(t) and numbers as points or vectors |
| `src/graph/ZWPlot2D.tsx` | z → w mode: curves in the z plane and their images in the w plane |
| `src/graph/Parametric3D.tsx` | Parametric mode: 3D curves, their shadows and axes |
| `src/math/special.ts` | Γ, z!, ζ |
| `src/math/catalog.ts` | Entries of the Functions panel |
| `src/components/Graph.tsx` | 3D scene, axes, probe, view controls |
| `src/components/Sidebar.tsx` | Expression cards, sliders, settings |
