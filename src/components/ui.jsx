import { useEffect, useRef, useState } from 'react';
export const btn = 'inline-flex h-9 pointer-coarse:h-11 items-center justify-center gap-2 rounded px-3 text-sm font-semibold transition-colors disabled:opacity-40';
export const solid = `${btn} bg-ink text-white hover:bg-blue`;
export const blue = `${btn} bg-blue text-white hover:bg-ink`;
export const line = `${btn} border border-ink bg-white hover:not-disabled:bg-tint`;

export const Icon = ({ i: I, label, on, onClick, className = '', size = 18, ...r }) => (
  <button type="button" title={label} aria-label={label} aria-pressed={on} onClick={onClick} className={`grid size-9 pointer-coarse:size-11 shrink-0 place-items-center rounded transition-colors disabled:opacity-35 ${on ? 'bg-blue text-white' : 'hover:not-disabled:bg-tint'} ${className}`} {...r}><I size={size} strokeWidth={1.8} aria-hidden="true" /></button>
);
export const Section = ({ title, children, open = true, right }) => (
  <details open={open} className="group border-b border-rule"><summary className="flex h-11 items-center justify-between px-4 font-bold select-none hover:bg-paper"><span>{title}</span><span className="flex items-center gap-2">{right}<svg width="10" height="10" viewBox="0 0 10 10" className="transition-transform group-open:rotate-180" aria-hidden="true"><path d="M1 3l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg></span></summary><div className="px-4 pb-4">{children}</div></details>
);
export function Num({ label, value, onChange, step = 1, min = -1e6, max = 1e6, unit, className = '', wideLabel }) {
  const show = (v) => (v == null || Number.isNaN(v) ? '' : String(Math.round(v * 100) / 100)), [t, setT] = useState(null), start = useRef(null);
  const send = (v) => { if (Number.isFinite(v)) onChange(Math.min(max, Math.max(min, v))); };
  const calc = (s) => { const m = /^\s*(-?[\d.,]+)\s*([-+*/])\s*([\d.,]+)\s*$/.exec(s), n = (x) => parseFloat(x.replace(',', '.')); if (m) { const a = n(m[1]), b = n(m[3]); return { '+': a + b, '-': a - b, '*': a * b, '/': a / b }[m[2]]; } return n(s); };
  return (
    <label className={`flex items-center gap-1.5 text-sm ${className}`}>
      <span className={`${wideLabel ? 'w-20' : 'min-w-4'} shrink-0 cursor-ew-resize touch-none text-mute select-none`} title="Drag left or right to change"
        onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); start.current = { x: e.clientX, v: value || 0 }; }} onPointerMove={(e) => start.current && send(Math.round((start.current.v + Math.round((e.clientX - start.current.x) / 2) * step) * 100) / 100)} onPointerUp={() => { start.current = null; }}>{label}</span>
      <span className="relative block min-w-0 grow"><input className="field" inputMode="decimal" value={t ?? show(value)} onFocus={(e) => { setT(show(value)); const el = e.target; setTimeout(() => el.select?.()); }} onChange={(e) => setT(e.target.value)}
        onBlur={() => { if (t != null && t !== show(value)) send(calc(t)); setT(null); }} onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') { setT(null); requestAnimationFrame(() => e.target.blur()); } if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const v = Math.min(max, Math.max(min, (calc(t) || 0) + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1))); setT(show(v)); send(v); } }} />{unit && <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-xs text-mute">{unit}</span>}</span>
    </label>
  );
}
export const Range = ({ label, value, onChange, min = 0, max = 100, step = 1, unit = '' }) => (
  <label className="flex items-center gap-3 text-sm"><span className="w-20 shrink-0 text-mute">{label}</span><input type="range" className="slider" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} /><output className="w-11 shrink-0 text-right tabular-nums">{Math.round(value * 100) / 100}{unit}</output></label>
);
export const Seg = ({ value, options, onChange, label }) => (
  <div role="group" aria-label={label} className="flex rounded border border-[#a3a199] p-0.5">{options.map(([v, t, I]) => <button key={v} type="button" title={t} aria-label={t} aria-pressed={value === v} onClick={() => onChange(v)} className={`flex h-8 pointer-coarse:h-10 grow items-center justify-center rounded-sm px-1.5 text-[13px] font-semibold transition-colors ${value === v ? 'bg-ink text-white' : 'hover:bg-tint'}`}>{I ? <I size={17} aria-hidden="true" /> : t}</button>)}</div>
);
export function Dialog({ title, onClose, children, wide }) {
  const ref = useRef();
  useEffect(() => { const d = ref.current; d.showModal(); return () => d.close(); }, []);
  return <dialog ref={ref} onCancel={(e) => { e.preventDefault(); onClose(); }} onPointerDown={(e) => e.target === ref.current && onClose()} onKeyDown={(e) => e.stopPropagation()} className={`m-auto max-h-[92dvh] w-[calc(100vw-24px)] ${wide ? 'max-w-3xl' : 'max-w-lg'} overflow-auto rounded-md bg-white p-0 text-ink backdrop:bg-black/45`}><div className="p-5 sm:p-7"><div className="mb-4 flex items-start justify-between gap-4"><h2 className="display text-3xl">{title}</h2><button type="button" onClick={onClose} className={line}>Close</button></div>{children}</div></dialog>;
}
