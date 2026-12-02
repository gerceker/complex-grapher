import { useEffect, useRef } from 'react';
import { MathfieldElement } from 'mathlive';

type Props = {
  id: string;
  value: string;
  focused: boolean;
  onChange: (latex: string) => void;
  onFocus: () => void;
  onBlur: () => void;
  onEnter: () => void;
  onBackspaceEmpty: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
};

// Typing these words turns them into operators instead of a product of letters.
const EXTRA_SHORTCUTS = {
  conj: '\\operatorname{conj}',
  Re: '\\operatorname{Re}',
  Im: '\\operatorname{Im}',
  arg: '\\arg',
  Gamma: '\\Gamma',
  zeta: '\\zeta',
};

// Every mounted field by row id, plus the row that last had focus: the Functions panel
// inserts into it even though clicking the panel moves focus away from the field.
const fields = new Map<string, MathfieldElement>();
let lastFocused: string | null = null;
export const lastFocusedRow = () => lastFocused;

/** Insert LaTeX (with #0 / #? slots) at the caret of a row's field and focus it. */
export function insertInto(id: string, latex: string) {
  const mf = fields.get(id);
  if (!mf) return false;
  // Focus first (the keyboard sink takes focus at once; focus() alone is deferred).
  mf.shadowRoot?.querySelector<HTMLElement>('[part="keyboard-sink"]')?.focus();
  mf.focus();
  mf.insert(latex, { format: 'latex', selectionMode: 'placeholder', focus: true, scrollIntoView: true });
  return true;
}

export function MathInput(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const mfRef = useRef<MathfieldElement | null>(null);
  const cb = useRef(props);
  cb.current = props;

  useEffect(() => {
    const mf = new MathfieldElement();
    mf.mathVirtualKeyboardPolicy = 'manual';
    mf.smartFence = true;
    mf.value = cb.current.value;
    mf.addEventListener('input', () => cb.current.onChange(mf.value));
    mf.addEventListener('focus', () => { lastFocused = cb.current.id; cb.current.onFocus(); });
    mf.addEventListener('blur', () => cb.current.onBlur());
    mf.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          e.stopPropagation();
          cb.current.onEnter();
        } else if (e.key === 'Backspace' && mf.value === '') {
          e.preventDefault();
          e.stopPropagation();
          cb.current.onBackspaceEmpty();
        }
      },
      { capture: true }
    );
    mf.addEventListener('move-out', (e) => {
      const d = (e as CustomEvent<{ direction: string }>).detail.direction;
      if (d === 'upward') { e.preventDefault(); cb.current.onMoveUp(); }
      if (d === 'downward') { e.preventDefault(); cb.current.onMoveDown(); }
    });
    host.current!.appendChild(mf);
    mf.menuItems = [];
    mf.inlineShortcuts = { ...mf.inlineShortcuts, ...EXTRA_SHORTCUTS };
    mfRef.current = mf;
    const id = cb.current.id;
    fields.set(id, mf);
    return () => {
      if (fields.get(id) === mf) fields.delete(id);
      mf.remove();
      mfRef.current = null;
    };
  }, []);

  // External changes (e.g. slider drags) flow back into the field.
  useEffect(() => {
    const mf = mfRef.current;
    if (mf && mf.value !== props.value) mf.setValue(props.value, { silenceNotifications: true });
  }, [props.value]);

  // A freshly created mathfield ignores focus() until MathLive has finished setting it up,
  // so keep trying for a few frames; otherwise keys typed right after Enter land in the old line.
  useEffect(() => {
    if (!props.focused) return;
    let frame = 0, tries = 0;
    const attempt = () => {
      const mf = mfRef.current;
      if (!mf) return;
      if (!mf.hasFocus()) mf.focus();
      if (!mf.hasFocus() && ++tries < 60) frame = requestAnimationFrame(attempt);
    };
    attempt();
    return () => cancelAnimationFrame(frame);
  }, [props.focused]);

  return <div className="math-host" ref={host} />;
}
