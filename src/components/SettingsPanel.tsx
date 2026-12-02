import { useStore, type Settings } from '../store';
import { MODES } from '../modes';

export function SettingsPanel() {
  const s = useStore((st) => st.settings);
  const set = useStore((st) => st.setSettings);
  const vector = MODES[useStore((st) => st.mode)].kind === 'vector';

  const num = (key: keyof Settings) => (e: React.FocusEvent<HTMLInputElement>) => {
    const v = parseFloat(e.target.value);
    if (v > 0) set({ [key]: v });
    else e.target.value = String(s[key]);
  };

  return (
    <div className="settings">
      <div className="field">
        <label>Domain half-width</label>
        <input key={`r${s.range}`} type="number" min={0.1} step={0.5} defaultValue={s.range} onBlur={num('range')} onKeyDown={enterBlur} />
      </div>
      <div className="field">
        <label>{vector ? 'Colour scale max |w|' : 'Height cap'}</label>
        <input key={`h${s.maxHeight}`} type="number" min={0.1} step={1} defaultValue={s.maxHeight} onBlur={num('maxHeight')} onKeyDown={enterBlur} />
      </div>
      {!vector && (
        <div className="field">
          <label>Mesh density <span className="mono">{s.resolution}</span></label>
          <input type="range" min={40} max={300} step={10} value={s.resolution} onChange={(e) => set({ resolution: +e.target.value })} />
        </div>
      )}
      {vector && (
        <div className="field">
          <label>Arrows per side <span className="mono">{s.arrowDensity}</span></label>
          <input type="range" min={8} max={60} step={1} value={s.arrowDensity} onChange={(e) => set({ arrowDensity: +e.target.value })} />
        </div>
      )}
      <div className="toggles">
        {!vector && <Toggle label="|w| contour bands" on={s.contours} onChange={(v) => set({ contours: v })} />}
        <Toggle label="Grid & frame" on={s.grid} onChange={(v) => set({ grid: v })} />
        <Toggle label={vector ? 'Zoom scales colour' : 'Zoom scales height'} on={s.zoomHeight} onChange={(v) => set({ zoomHeight: v })} />
        {vector && <Toggle label="Arrow length ∝ |w|" on={s.arrowScale} onChange={(v) => set({ arrowScale: v })} />}
        {vector && <Toggle label="Pólya field (conj f)" on={s.polya} onChange={(v) => set({ polya: v })} />}
      </div>
    </div>
  );
}

function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button className={`toggle ${on ? 'on' : ''}`} onClick={() => onChange(!on)}>
      <span className="knob" />
      {label}
    </button>
  );
}

const enterBlur = (e: React.KeyboardEvent<HTMLInputElement>) => {
  if (e.key === 'Enter') e.currentTarget.blur();
};
