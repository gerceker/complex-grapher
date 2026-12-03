// The functions offered in the Functions panel.
// `latex` is what gets inserted into the focused line: #0 becomes the current selection
// (or an empty slot to type into) and #? another empty slot. `label` is how the button shows it.

export type CatalogItem = { label: string; latex: string; title: string };
export type CatalogGroup = { name: string; items: CatalogItem[] };

const call = (fn: string) => `${fn}\\left(#0\\right)`;
const item = (label: string, latex: string, title: string): CatalogItem => ({ label, latex, title });
const op = (name: string) => `\\operatorname{${name}}`;

export const CATALOG: CatalogGroup[] = [
  {
    name: 'Trigonometric',
    items: [
      item('\\sin', call('\\sin'), 'sine'),
      item('\\cos', call('\\cos'), 'cosine'),
      item('\\tan', call('\\tan'), 'tangent'),
      item('\\csc', call('\\csc'), 'cosecant'),
      item('\\sec', call('\\sec'), 'secant'),
      item('\\cot', call('\\cot'), 'cotangent'),
    ],
  },
  {
    name: 'Inverse trigonometric',
    items: [
      item('\\sin^{-1}', call('\\sin^{-1}'), 'arcsine'),
      item('\\cos^{-1}', call('\\cos^{-1}'), 'arccosine'),
      item('\\tan^{-1}', call('\\tan^{-1}'), 'arctangent'),
      item('\\csc^{-1}', call('\\csc^{-1}'), 'arccosecant'),
      item('\\sec^{-1}', call('\\sec^{-1}'), 'arcsecant'),
      item('\\cot^{-1}', call('\\cot^{-1}'), 'arccotangent'),
    ],
  },
  {
    name: 'Hyperbolic',
    items: [
      item('\\sinh', call('\\sinh'), 'hyperbolic sine'),
      item('\\cosh', call('\\cosh'), 'hyperbolic cosine'),
      item('\\tanh', call('\\tanh'), 'hyperbolic tangent'),
      item(op('csch'), call(op('csch')), 'hyperbolic cosecant'),
      item(op('sech'), call(op('sech')), 'hyperbolic secant'),
      item('\\coth', call('\\coth'), 'hyperbolic cotangent'),
    ],
  },
  {
    name: 'Inverse hyperbolic',
    items: [
      item(op('arsinh'), call(op('arsinh')), 'inverse hyperbolic sine'),
      item(op('arcosh'), call(op('arcosh')), 'inverse hyperbolic cosine'),
      item(op('artanh'), call(op('artanh')), 'inverse hyperbolic tangent'),
      item(op('arcsch'), call(op('arcsch')), 'inverse hyperbolic cosecant'),
      item(op('arsech'), call(op('arsech')), 'inverse hyperbolic secant'),
      item(op('arcoth'), call(op('arcoth')), 'inverse hyperbolic cotangent'),
    ],
  },
  {
    name: 'Exponential & logarithm',
    items: [
      item('e^{\\square}', 'e^{#0}', 'exponential'),
      item('\\exp', call('\\exp'), 'exponential'),
      item('\\ln', call('\\ln'), 'natural logarithm (principal branch)'),
      item('\\log', call('\\log'), 'logarithm base 10'),
      item('\\log_{\\square}', '\\log_{#?}\\left(#0\\right)', 'logarithm, any base'),
      item('\\square^{\\square}', '#0^{#?}', 'power'),
      item('\\sqrt{\\square}', '\\sqrt{#0}', 'square root (principal)'),
      item('\\sqrt[\\square]{\\square}', '\\sqrt[#?]{#0}', 'n-th root (principal)'),
    ],
  },
  {
    name: 'Complex parts',
    items: [
      item(op('Re'), call(op('Re')), 'real part'),
      item(op('Im'), call(op('Im')), 'imaginary part'),
      item('\\left|\\square\\right|', '\\left|#0\\right|', 'modulus |z|'),
      item('\\arg', call('\\arg'), 'argument, in (−π, π]'),
      item('\\overline{\\square}', '\\overline{#0}', 'complex conjugate'),
      item(op('conj'), call(op('conj')), 'complex conjugate'),
      item(op('real'), call(op('real')), 'real part (same as Re)'),
      item(op('imag'), call(op('imag')), 'imaginary part (same as Im)'),
    ],
  },
  {
    name: 'Special',
    items: [
      item('\\Gamma', call('\\Gamma'), 'gamma function'),
      item('\\square!', '#0!', 'factorial, Γ(z+1)'),
      item('\\zeta', call('\\zeta'), 'Riemann zeta function'),
    ],
  },
  {
    name: 'Variables & constants',
    items: [
      item('z', 'z', 'input variable z = x + iy'),
      item('x', 'x', 'real part of z'),
      item('y', 'y', 'imaginary part of z; y = f(x) is a real graph (Real mode)'),
      item('t', 't', 'curve parameter: z = … in terms of t (Parametric mode)'),
      item('i', 'i', 'imaginary unit'),
      item('e', 'e', 'Euler’s number'),
      item('\\pi', '\\pi', 'pi'),
    ],
  },
];
