// The start screen
import { useEffect, useRef, useState } from 'react';
import { FolderOpen, Trash2 } from 'lucide-react';
import { newDoc, setLevel, toast, use } from '../lib/store.js';
import { all, forget, openDoc, openFile, thumb } from '../lib/files.js';
import { PRESETS } from '../data/library.js';
import { TEMPLATES } from '../data/templates.js';
import { LESSONS } from '../data/lessons.js';
import { FONTS } from '../data/fonts.js';
import { startLesson } from './Panels.jsx';
import { LevelCards } from './Advanced.jsx';
import { UNITS } from '../lib/units.js';
import { Dialog, Num, Seg, blue, btn, line } from './ui.jsx';

const PRINT = { mode: 'cmyk', profile: 'fogra39', bleed: (3 * 96) / 25.4 };
function Thumb({ doc, name }) {
  const [src, setSrc] = useState(null), ref = useRef(), b = doc.boards[0];
  useEffect(() => { let live = true; const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) { o.disconnect(); thumb(doc).then((s) => live && setSrc(s)); } }, { rootMargin: '300px' }); o.observe(ref.current); return () => { live = false; o.disconnect(); }; }, [doc]);
  return <span ref={ref} className="grid aspect-[4/5] grid-rows-[minmax(0,1fr)] place-items-center overflow-hidden bg-paper p-3 transition-colors group-hover:bg-tint sm:p-5">{src ? <img src={src} alt={name} className="max-h-full max-w-full border border-black/10" style={{ aspectRatio: `${b.w}/${b.h}` }} draggable={false} /> : <span className="text-sm text-mute">Loading</span>}</span>;
}
// A live curve in the header. Pull the points to see what a vector is.
function Curve() {
  const [P, setP] = useState([[70, 95], [165, 385], [250, 390], [335, 95], [500, 95], [500, 378], [775, 378]]), hold = useRef(null), svg = useRef();
  const pos = (e) => { const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current.getScreenCTM().inverse()); return [Math.min(800, Math.max(20, p.x)), Math.min(440, Math.max(20, p.y))]; };
  const [a, b, c, d, e, f, g] = P, dots = [[0, 1], [1, 0], [2, 0], [3, 1], [4, 1], [5, 1], [6, 1]];
  return <svg ref={svg} viewBox="0 0 840 460" className="w-full touch-pan-y select-none" role="img" aria-label="The letters V and L drawn as one line with points you can drag"
    onPointerMove={(ev) => { if (hold.current != null) { const q = pos(ev); setP((o) => o.map((p, i) => (i === hold.current ? q : p))); } }} onPointerUp={() => { hold.current = null; }}>
    <path d={`M${a}C${b} ${c} ${d}M${e}L${f}L${g}`} fill="none" stroke="#fff" strokeWidth="46" strokeLinejoin="round" /><path d={`M${a}L${b}M${d}L${c}`} stroke="#fff" strokeWidth="1.5" /><path d={`M${a}C${b} ${c} ${d}M${e}L${f}L${g}`} fill="none" stroke="#2b3cff" strokeWidth="1.5" />
    {dots.map(([i, sq]) => <g key={i} style={{ cursor: 'move', touchAction: 'none' }} onPointerDown={(ev) => { ev.preventDefault(); hold.current = i; svg.current.setPointerCapture(ev.pointerId); }}><circle cx={P[i][0]} cy={P[i][1]} r="28" fill="transparent" />{sq ? <rect x={P[i][0] - 9} y={P[i][1] - 9} width="18" height="18" fill="#fff" stroke="#1b1a17" strokeWidth="3" /> : <circle cx={P[i][0]} cy={P[i][1]} r="9" fill="#ff2e7e" stroke="#fff" strokeWidth="3" />}</g>)}
  </svg>;
}
export default function Home() {
  const [mine, setMine] = useState([]), [own, setOwn] = useState(false), [gone, setGone] = useState(null), file = useRef(), [temps] = useState(() => TEMPLATES.map((t) => ({ ...t, doc: t.make() }))); const note = use((s) => s.toast), level = use((s) => s.level);
  const load = () => all('docs').then((d) => setMine(d.sort((a, b) => b.updated - a.updated))); useEffect(() => { load(); }, []);
  const open = async (f) => { try { await openFile(f); } catch (e) { toast(e.message.startsWith('Unexpected') ? 'That file is damaged and could not be opened' : e.message); } };
  return (
    <div className="min-h-dvh bg-white" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (e.dataTransfer.files[0]) open(e.dataTransfer.files[0]); }}>
      <header className="bg-blue text-white"><div className="mx-auto grid max-w-6xl items-center gap-x-10 gap-y-4 px-4 py-8 sm:px-6 md:grid-cols-[1fr_1.05fr] md:py-12"><div><p className="text-lg font-bold">VectorLine</p><h1 className="display mt-3 !leading-none text-[clamp(44px,7vw,84px)]">Draw logos and posters in your browser</h1><p className="mt-4 max-w-md text-lg">A pen tool, shapes, {FONTS.length} font families and short lessons that show you how. Free, with no account.</p>
        <div className="mt-6 flex flex-wrap gap-2"><button type="button" className={`${btn} !h-12 bg-white px-5 text-base text-ink hover:bg-ink hover:text-white`} onClick={() => openDoc(newDoc('Untitled logo', 1000, 1000))}>Start drawing</button><button type="button" className={`${btn} !h-12 border-2 border-white px-5 text-base hover:bg-white hover:text-ink`} onClick={() => startLesson(LESSONS[0])}>Teach me first</button></div></div><Curve /></div></header>
      <main className="mx-auto max-w-6xl space-y-14 px-4 py-10 sm:px-6">
        <section aria-labelledby="new"><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 id="new" className="display text-4xl">New design</h2><button type="button" className={line} onClick={() => file.current.click()}><FolderOpen size={16} aria-hidden="true" />Open a file</button><input ref={file} hidden type="file" accept=".vline,.json,.psd,.pdf,.ai,.svg,image/png,image/jpeg,image/webp" onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) open(f); }} /></div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">{PRESETS.map((p) => { const k = 64 / Math.max(p.w, p.h); return <button key={p.name} type="button" onClick={() => openDoc({ ...newDoc(`Untitled ${p.name.toLowerCase()}`, p.w, p.h, '#ffffff', p.unit), ...(p.print && PRINT) })} className="rounded border border-rule p-3 text-left hover:border-blue hover:bg-tint"><span className="mb-3 flex h-16 items-end"><span className="block border-2 border-ink bg-white" style={{ width: p.w * k, height: p.h * k }} /></span><b className="block leading-tight">{p.name}</b><span className="text-sm text-mute">{p.note}</span></button>; })}<button type="button" onClick={() => setOwn(true)} className="rounded border border-rule p-3 text-left hover:border-blue hover:bg-tint"><span className="mb-3 flex h-16 items-end"><span className="block size-14 border-2 border-dashed border-ink" /></span><b className="block leading-tight">Your own size</b><span className="text-sm text-mute">Pixels, mm, cm or inches</span></button></div></section>
        {mine.length > 0 && <section aria-labelledby="mine"><h2 id="mine" className="display mb-1 text-4xl">Your designs</h2><p className="mb-4 text-mute">Kept in this browser. Save a project file for a backup.</p><ul className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 lg:grid-cols-5">{mine.map((d) => <li key={d.id} className="relative"><button type="button" className="group block w-full text-left" onClick={() => openDoc(d.doc)}><Thumb doc={d.doc} name={d.name} /><b className="mt-2 block truncate pr-9">{d.name || 'Untitled'}</b><span className="text-sm text-mute">{new Date(d.updated).toLocaleDateString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span></button><button type="button" aria-label={`Delete ${d.name}`} title="Delete" onClick={() => setGone(d)} className="absolute right-0 bottom-3 grid size-9 place-items-center rounded hover:bg-tint"><Trash2 size={16} /></button></li>)}</ul></section>}
        <section aria-labelledby="level"><h2 id="level" className="display mb-1 text-4xl">Pick your interface</h2><p className="mb-4 max-w-2xl text-mute">Same app, same files. Switch whenever you like.</p><div className="max-w-3xl"><LevelCards value={level} onPick={(id) => { setLevel(id); toast(`${id === 'simple' ? 'Simple' : 'Advanced'} interface chosen`); }} /></div></section>
        <section aria-labelledby="learn"><h2 id="learn" className="display mb-1 text-4xl">Learn by doing</h2><p className="mb-4 max-w-2xl text-mute">Each lesson opens the real editor and ticks off the steps as you do them. The tools have the names and shortcut keys designers use, so it all carries over to other apps.</p><ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">{LESSONS.map((l) => <li key={l.id}><button type="button" onClick={() => startLesson(l)} className="flex h-full w-full flex-col rounded bg-paper p-4 text-left transition-colors hover:bg-blue hover:text-white"><b className="text-lg leading-tight">{l.name}</b><span className="mt-1 grow">{l.what}</span><span className="mt-3 text-sm">{l.steps.length} steps</span></button></li>)}</ul></section>
        <section aria-labelledby="temps"><h2 id="temps" className="display mb-1 text-4xl">Start from a design</h2><p className="mb-4 text-mute">Every part can be changed. The names and details are made up.</p><ul className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 lg:grid-cols-5">{temps.map((t) => <li key={t.id}><button type="button" className="group block w-full text-left" onClick={() => openDoc(t.make())}><Thumb doc={t.doc} name={t.name} /><b className="mt-2 block leading-tight">{t.name}</b><span className="text-sm text-mute">{t.kind}</span></button></li>)}</ul></section>
      </main>
      <footer className="border-t border-rule"><p className="mx-auto max-w-6xl px-4 py-6 text-mute sm:px-6">Your designs stay on your device. Nothing is uploaded. All {FONTS.length} font families are free for commercial work.</p></footer>
      {own && <OwnSize onClose={() => setOwn(false)} />}{gone && <Dialog title="Delete this design?" onClose={() => setGone(null)}><p className="mb-5">“{gone.name}” will be removed from this browser. This cannot be undone.</p><button type="button" className={blue} onClick={async () => { await forget('docs', gone.id); setGone(null); load(); }}>Delete it</button></Dialog>}
      {note && <p role="status" className="fixed bottom-6 left-1/2 z-40 w-max max-w-[calc(100vw-32px)] -translate-x-1/2 rounded bg-ink px-4 py-2.5 text-white">{note}</p>}
    </div>
  );
}
function OwnSize({ onClose }) {
  const [w, setW] = useState(148), [h, setH] = useState(210), [u, setU] = useState('mm'), [print, setPrint] = useState(true), k = UNITS[u].k;
  return <Dialog title="Your own size" onClose={onClose}><div className="grid grid-cols-2 gap-3"><Num label="Width" value={w} min={0.1} max={20000} unit={u} onChange={setW} /><Num label="Height" value={h} min={0.1} max={20000} unit={u} onChange={setH} /></div><label className="mt-3 flex items-center gap-2 text-sm">Units<select className="field" value={u} onChange={(e) => { const n = e.target.value, r = (x) => Math.round((x * k / UNITS[n].k) * 100) / 100; setW(r(w)); setH(r(h)); setU(n); }}>{Object.entries(UNITS).map(([id, x]) => <option key={id} value={id}>{x.name}</option>)}</select></label><div className="mt-4"><Seg label="What is it for" value={print} onChange={setPrint} options={[[false, 'Screen, RGB'], [true, 'Print, CMYK']]} /></div><button type="button" className={`${blue} mt-5 w-full`} onClick={() => openDoc({ ...newDoc('Untitled', w * k, h * k, '#ffffff', u), ...(print && PRINT) })}>Create</button></Dialog>;
}
