// The Layers, Library and Learn panels
import { useEffect, useRef, useState } from 'react';
import { Check, ChevronRight, Eye, EyeOff, Image as Pic, Lock, LockOpen, FileCode2 } from 'lucide-react';
import { S, set, use, editNodes, emit, toast, fit } from '../lib/store.js';
import { nameOf, shape, worldBox, visualBox, find, STYLE } from '../lib/nodes.js';
import { svgFor } from '../lib/render.js';
import * as A from '../lib/actions.js';
import { importSvg, readImage, openDoc } from '../lib/files.js';
import { PALETTES, SHAPES } from '../data/library.js';
import { LESSONS } from '../data/lessons.js';
import { Seg, blue, line, solid } from './ui.jsx';
import { tool as toolInfo } from '../data/tools.js';
import Fonts from './Fonts.jsx';

function Mini({ n, fv }) { // a small picture of a layer
  const [src, setSrc] = useState(null);
  useEffect(() => { const t = setTimeout(() => { const b = n.type !== 'image' && visualBox({ ...n, hide: false }); if (b && b.w && (n.type === 'group' || shape(n))) setSrc(`data:image/svg+xml,${encodeURIComponent(svgFor([{ ...n, hide: false }], b))}`); else if (n.type === 'image') setSrc(n.src); }, 250); return () => clearTimeout(t); }, [n, fv]);
  return <span className="checks grid size-8 shrink-0 place-items-center overflow-hidden rounded-sm border border-rule">{src && <img src={src} alt="" className="max-h-full max-w-full" draggable={false} />}</span>;
}
function Row({ n, depth, drag, setDrag }) {
  const sel = use((s) => s.sel), fv = use((s) => s.fonts), [open, setOpen] = useState(false), [name, setName] = useState(null), [over, setOver] = useState(null), on = sel.includes(n.id);
  const has = n.ch && sel.some((id) => id !== n.id && find(n.ch, id));
  return <li>
    <div draggable={name == null} onDragStart={(e) => { e.dataTransfer.setData('text', n.id); e.dataTransfer.effectAllowed = 'move'; setDrag(n.id); }} onDragEnd={() => { setDrag(null); setOver(null); }}
      onDragOver={(e) => { if (!drag || drag === n.id) return; e.preventDefault(); e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(), f = (e.clientY - r.top) / r.height; setOver(n.ch && f > 0.3 && f < 0.7 ? 'in' : f < 0.5 ? 'above' : 'below'); }} onDragLeave={() => setOver(null)} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); if (over) A.moveLayer(drag, n.id, over); setOver(null); }}
      className={`flex h-11 items-center gap-1.5 border-y-2 pr-1 ${on ? 'bg-tint' : 'hover:bg-paper'} ${over === 'above' ? 'border-t-blue border-b-transparent' : over === 'below' ? 'border-b-blue border-t-transparent' : over === 'in' ? 'border-blue' : 'border-transparent'}`} style={{ paddingLeft: 8 + depth * 16 }}>
      {n.ch ? <button type="button" aria-label={open ? 'Close group' : 'Open group'} aria-expanded={open || has} onClick={() => setOpen(!open)} className="grid size-6 shrink-0 place-items-center"><ChevronRight size={15} className={`transition-transform ${open || has ? 'rotate-90' : ''}`} /></button> : <span className="w-6 shrink-0" />}
      <Mini n={n} fv={fv} />
      {name != null ? <input autoFocus className="field !h-8" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => { if (name.trim()) editNodes([n.id], (x) => ({ ...x, name: name.trim() })); setName(null); }} onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') setName(null); }} />
        : <button type="button" className={`min-w-0 grow truncate py-2 text-left text-sm ${n.hide ? 'opacity-45' : ''}`} title="Double click to rename" onDoubleClick={() => setName(nameOf(n))} onClick={(e) => { if (n.lock || n.hide) return toast(n.lock ? 'This layer is locked' : 'This layer is hidden'); set({ sel: e.shiftKey || e.ctrlKey || e.metaKey ? (on ? S.sel.filter((i) => i !== n.id) : [...S.sel, n.id]) : [n.id], keys: [], enter: null }); emit('layers'); }}>{nameOf(n)}</button>}
      <button type="button" aria-label={n.lock ? 'Unlock' : 'Lock'} title={n.lock ? 'Unlock' : 'Lock'} onClick={() => { editNodes([n.id], (x) => ({ ...x, lock: !x.lock })); if (!n.lock) set({ sel: S.sel.filter((i) => i !== n.id) }); }} className={`grid size-8 shrink-0 place-items-center rounded hover:bg-white ${n.lock ? '' : 'text-[#908e85]'}`}>{n.lock ? <Lock size={15} /> : <LockOpen size={15} />}</button>
      <button type="button" aria-label={n.hide ? 'Show' : 'Hide'} title={n.hide ? 'Show' : 'Hide'} onClick={() => { editNodes([n.id], (x) => ({ ...x, hide: !x.hide })); if (!n.hide) set({ sel: S.sel.filter((i) => i !== n.id) }); }} className={`grid size-8 shrink-0 place-items-center rounded hover:bg-white ${n.hide ? '' : 'text-[#908e85]'}`}>{n.hide ? <EyeOff size={15} /> : <Eye size={15} />}</button>
    </div>
    {n.ch && (open || has) && <ul>{[...n.ch].reverse().map((c) => <Row key={c.id} n={c} depth={depth + 1} drag={drag} setDrag={setDrag} />)}</ul>}
  </li>;
}
export function Layers() {
  const kids = use((s) => s.doc.kids), [drag, setDrag] = useState(null);
  return <div className="py-2">{kids.length ? <><p className="px-4 py-2 text-sm text-mute">The top of the list is the front of the design. Drag to reorder.</p><ul>{[...kids].reverse().map((n) => <Row key={n.id} n={n} depth={0} drag={drag} setDrag={setDrag} />)}</ul></> : <p className="px-4 py-3 text-sm text-mute">Everything you draw is listed here, front to back.</p>}</div>;
}

export function Library() {
  const [tab, setTab] = useState('shapes'), img = useRef(), svg = useRef(), text = use((s) => s.sel.length && find(s.doc.kids, s.sel[0])?.type === 'text' ? find(s.doc.kids, s.sel[0]) : null);
  return <div className="p-4"><Seg label="Library" value={tab} onChange={setTab} options={[['shapes', 'Shapes'], ['fonts', 'Fonts'], ['colours', 'Colours'], ['files', 'Files']]} />
    <div className="mt-4">
      {tab === 'shapes' && <div className="grid grid-cols-4 gap-1.5">{SHAPES.map((s) => <button key={s.name} type="button" title={s.name} aria-label={`Add ${s.name}`} onClick={() => A.addShape(s)} className="grid aspect-square place-items-center rounded border border-rule p-2 hover:border-blue hover:bg-tint hover:text-blue"><svg viewBox="0 0 100 100" className="w-full"><path d={s.d} fill="currentColor" /></svg></button>)}</div>}
      {tab === 'fonts' && <><p className="mb-2 text-sm text-mute">{text ? 'Pick one to change the selected text.' : 'Pick one to add it to your page.'}</p><Fonts tall pairs value={text?.font} sample={text?.text.split('\n')[0]} onPick={(id) => (text ? A.setFont(id) : A.addText(id))} /></>}
      {tab === 'colours' && <div className="space-y-3"><p className="text-sm text-mute">Click a colour to use it for the {S.target === 'fill' ? 'fill' : 'stroke'}.</p>{PALETTES.map((p) => <div key={p.name}><p className="mb-1 text-sm font-semibold">{p.name}</p><div className="flex h-11 overflow-hidden rounded border border-rule">{p.c.map((c) => <button key={c} type="button" title={c} aria-label={`${p.name} ${c}`} onClick={() => A.look({ [S.target]: c })} className="grow transition-[flex-grow] hover:grow-[1.6]" style={{ background: c }} />)}</div></div>)}</div>}
      {tab === 'files' && <div className="space-y-2"><button type="button" className={`${line} w-full`} onClick={() => img.current.click()}><Pic size={16} aria-hidden="true" />Place a picture</button><button type="button" className={`${line} w-full`} onClick={() => svg.current.click()}><FileCode2 size={16} aria-hidden="true" />Place an SVG</button><p className="text-sm text-mute">You can also drag a picture onto the page. SVG files stay fully editable, except for live text. Turn text into outlines before you export it from another app.</p></div>}
      <input ref={img} hidden type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) try { const i = await readImage(f); A.addImage(i.src, i.w, i.h); } catch (x) { toast(x.message); } }} /><input ref={svg} hidden type="file" accept=".svg,image/svg+xml" onChange={async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) importSvg(await f.text()); }} />
    </div></div>;
}

export const startLesson = (l) => openDoc(l.doc(), { lesson: { id: l.id, step: 0, from: { ...S.ev } }, tab: 'learn', style: { ...STYLE, ...l.style }, target: 'fill', sheet: matchMedia('(min-width:900px)').matches ? false : S.sheet });
// Moves the lesson on when the person has done the step
export function useLesson() {
  const ev = use((s) => s.ev), lesson = use((s) => s.lesson);
  useEffect(() => { if (!lesson) return; const step = LESSONS.find((x) => x.id === lesson.id).steps[lesson.step]; if (step && (ev[step.when] || 0) > (lesson.from[step.when] || 0)) set({ lesson: { ...lesson, step: lesson.step + 1, from: { ...ev } } }); }, [ev, lesson]);
}
export const lessonStep = (l) => l && LESSONS.find((x) => x.id === l.id)?.steps[l.step];
export function Learn() {
  const lesson = use((s) => s.lesson), l = lesson && LESSONS.find((x) => x.id === lesson.id), here = useRef();
  useEffect(() => { here.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [lesson?.step]);
  if (l) { const done = lesson.step >= l.steps.length;
    return <div className="p-4"><h2 className="display text-3xl">{l.name}</h2><div className="my-3 h-2 bg-paper" role="progressbar" aria-label="Lesson progress" aria-valuemin={0} aria-valuemax={l.steps.length} aria-valuenow={lesson.step}><div className="h-full bg-blue transition-[width] duration-500" style={{ width: `${(lesson.step / l.steps.length) * 100}%` }} /></div>
      <ol>{l.steps.map((s, i) => { const now = i === lesson.step, ok = i < lesson.step; return <li key={i} ref={now ? here : null} className={`flex gap-3 rounded px-2 py-2.5 ${now ? 'bg-tint' : ''}`}><span className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2 ${ok ? 'border-blue bg-blue text-white' : now ? 'border-blue' : 'border-[#a3a199]'}`}>{ok && <Check size={13} strokeWidth={3.5} />}</span><div><p className={`font-semibold ${ok ? 'text-mute' : ''}`}>{s.do}</p>{now && <><p className="mt-0.5 text-[15px]">{s.how}</p><div className="mt-2 flex flex-wrap gap-2">{s.tool && <button type="button" className={blue} onClick={() => set({ tool: s.tool, sheet: false })}>Use {toolInfo(s.tool).name}</button>}{s.tab && <button type="button" className={blue} onClick={() => set({ tab: s.tab })}>Open {s.tab === 'design' ? 'Design' : 'Library'}</button>}<button type="button" className="min-h-9 px-1 text-sm underline underline-offset-4 hover:text-blue" onClick={() => set({ lesson: { ...lesson, step: i + 1, from: { ...S.ev } } })}>Skip</button></div></>}</div></li>; })}</ol>
      {done && <div className="mt-2 rounded bg-blue p-4 text-white"><p className="font-bold">Lesson finished. Well done.</p><p className="mt-1 text-[15px]">Keep playing with this design, or try the next lesson.</p></div>}
      <button type="button" className={`${done ? solid : line} mt-4`} onClick={() => set({ lesson: null })}>All lessons</button></div>; }
  return <div className="p-4"><p className="text-[15px]">Each lesson opens a new design and ticks off the steps as you do them. Your current design is saved.</p><ul className="mt-3 space-y-2">{LESSONS.map((x) => <li key={x.id}><button type="button" onClick={() => startLesson(x)} className="block w-full rounded border border-rule p-3 text-left hover:border-blue hover:bg-tint"><b className="block">{x.name}</b><span className="text-sm text-mute">{x.what} {x.steps.length} steps.</span></button></li>)}</ul>
    <h3 className="mt-6 mb-2 font-bold">Words worth knowing</h3><dl className="space-y-2 text-sm">{[['Artboard', 'The page you design on.'], ['Fill', 'The colour inside a shape.'], ['Stroke', 'The line around a shape.'], ['Anchor point', 'A dot that a path passes through.'], ['Handle', 'The arm on a point that bends the line.'], ['Vector', 'A drawing made of points and lines, so it stays sharp at any size.'], ['Clipping mask', 'A shape used as a window onto something else.'], ['Outlines', 'Letters turned into shapes, so nobody needs your font.']].map(([a, b]) => <div key={a}><dt className="font-semibold">{a}</dt><dd className="text-mute">{b}</dd></div>)}</dl></div>;
}
export { fit, worldBox };
