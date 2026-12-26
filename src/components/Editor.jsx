// The editor screen: top bar, toolbar, canvas, panels and dialogs
import { useEffect, useRef, useState } from 'react';
import { MousePointer2, SquareMousePointer, PenTool, Pencil, Slash, Square, Circle, Hexagon, Star, Type, Blend, Scissors, Pipette, Frame, Hand, ZoomIn, WandSparkles, Lasso, Spline, TypeOutline, Tangent, Shell, Grid3x3, Radar, Brush, Paintbrush, Eraser, Slice, RotateCw, FlipHorizontal2, Scaling, Italic, VectorSquare, Contrast, Ruler, Printer, Undo2, Redo2, Menu, Download, Minus, Plus, Maximize, SlidersHorizontal, Layers as LayersIcon, Shapes, GraduationCap } from 'lucide-react';
import { S, set, setLevel, use, undo, redo, zoomTo, fit, board, emit, change, toast, selected } from '../lib/store.js';
import { TOOLS, keyOf, toolsFor, tool as info } from '../data/tools.js';
import * as A from '../lib/actions.js';
import { saveNow } from '../lib/files.js';
import { loadProfile, proofing } from '../lib/colour.js';
import Save from './Save.jsx';
import { Floats, LevelCards, MenuBar, Print } from './Advanced.jsx';
import { cssPaint } from '../lib/render.js';
import { UNITS } from '../lib/units.js';
import Stage from './Stage.jsx';
import Design from './Design.jsx';
import { Layers, Library, Learn, useLesson, lessonStep } from './Panels.jsx';
import { Dialog, Icon, Seg, blue } from './ui.jsx';

const ICONS = { MousePointer2, SquareMousePointer, PenTool, Pencil, Slash, Square, Circle, Hexagon, Star, Type, Blend, Scissors, Pipette, Frame, Hand, ZoomIn, WandSparkles, Lasso, Spline, TypeOutline, Tangent, Shell, Grid3x3, Radar, Brush, Paintbrush, Eraser, Slice, RotateCw, FlipHorizontal2, Scaling, Italic, VectorSquare, Contrast, Ruler };
const TABS = [['design', 'Design', SlidersHorizontal], ['layers', 'Layers', LayersIcon], ['library', 'Library', Shapes], ['learn', 'Learn', GraduationCap]];
export const pickTool = (id) => { set({ tool: id, ...(id === 'board' && { tab: 'design' }), keys: id === 'direct' ? S.keys : [], ...(id === 'direct' && S.sel.length > 1 && { sel: [S.sel[0]] }) }); emit(`tool:${id}`); };
const home = async () => { if (S.edit) set({ edit: null }); if (S.saved === 'saving') await saveNow(); set({ screen: 'home', edit: null, lesson: null, float: null, dialog: null, plates: null }); };
set({ goHome: home });

export default function Editor() {
  const tab = use((s) => s.tab), sheet = use((s) => s.sheet), dialog = use((s) => s.dialog), toastText = use((s) => s.toast), menu = use((s) => s.menu), tool = use((s) => s.tool), names = use((s) => s.names), lesson = use((s) => s.lesson);
  useLesson(); useKeys(); const step = lessonStep(lesson), panel = useRef();
  const level = use((s) => s.level), adv = level === 'advanced', tabs = adv ? [...TABS.slice(0, 3), ['print', 'Print', Printer], TABS[3]] : TABS, mode = use((s) => s.doc.mode), prof = use((s) => s.doc.profile);
  const Panel = { design: Design, layers: Layers, library: Library, learn: Learn, print: Print }[tab] || Design;
  useEffect(() => { if (mode === 'cmyk') loadProfile(prof || 'fogra39').catch(() => toast('The print colours could not be loaded')); }, [mode, prof]);
  useEffect(() => { if (S.float) set({ float: null }); }, [tool]);
  useEffect(() => { panel.current?.scrollTo(0, 0); }, [tab]);
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-white">
      <TopBar />
      {adv && <MenuBar />}
      <div className="flex min-h-0 grow flex-col wide:flex-row">
        <Toolbar names={names} tool={tool} step={step} />
        <main className="relative order-1 flex min-h-0 min-w-0 grow flex-col wide:order-2"><Rulers><div className="relative h-full"><Stage /><Floats /></div></Rulers><Tip tool={tool} step={step} /></main>
        <aside aria-label="Panels" className={`order-3 flex min-h-0 flex-col border-rule bg-white wide:w-[304px] wide:shrink-0 wide:border-l max-wide:fixed max-wide:inset-x-0 max-wide:bottom-14 max-wide:z-20 max-wide:h-[52dvh] max-wide:border-t-2 max-wide:border-ink ${sheet ? '' : 'max-wide:hidden'}`}>
          <div role="tablist" aria-label="Panels" className="flex shrink-0 border-b border-rule max-wide:hidden">{tabs.map(([id, t, I]) => <button key={id} role="tab" type="button" aria-selected={tab === id} onClick={() => set({ tab: id })} className={`flex h-14 grow flex-col items-center justify-center gap-0.5 border-b-[3px] text-xs font-semibold ${tab === id ? 'border-blue text-blue' : 'border-transparent hover:bg-paper'} ${step?.tab === id && tab !== id ? 'pulse' : ''}`}><I size={18} aria-hidden="true" />{t}</button>)}</div>
          <div ref={panel} className="thin min-h-0 grow overflow-y-auto overscroll-contain"><Panel /></div>
        </aside>
        <nav aria-label="Panels" className="order-4 flex h-14 shrink-0 border-t border-rule bg-white wide:hidden">{tabs.map(([id, t, I]) => { const on = sheet && tab === id; return <button key={id} type="button" aria-pressed={on} onClick={() => set({ tab: id, sheet: !on })} className={`flex grow flex-col items-center justify-center gap-0.5 text-xs font-semibold ${on ? 'bg-ink text-white' : ''} ${step?.tab === id && !on ? 'text-blue' : ''}`}><I size={19} aria-hidden="true" />{t}</button>; })}</nav>
      </div>
      {menu && <Context at={menu} />}{(dialog === 'export' || dialog === 'save') && <Save key={dialog} />}{!level && !lesson && <Dialog title="How do you want to work?" wide onClose={() => setLevel('simple')}><p className="mb-4 text-[17px]">You can switch at any time, at the top or in the menu. Your design stays the same.</p><LevelCards onPick={setLevel} /></Dialog>}{dialog === 'keys' && <Keys />}
      {toastText && <p role="status" className="fixed bottom-32 left-1/2 z-40 w-max max-w-[calc(100vw-32px)] -translate-x-1/2 rounded bg-ink px-4 py-2.5 text-[15px] text-white wide:bottom-14">{toastText}</p>}
    </div>
  );
}
function TopBar() {
  const name = use((s) => s.doc.name), saved = use((s) => s.saved), past = use((s) => s.past.length), future = use((s) => s.future.length), z = use((s) => s.view.z), [open, setOpen] = useState(false), level = use((s) => s.level); use((s) => s.doc.mode); use((s) => s.proof);
  const snap = use((s) => s.snap), grid = use((s) => s.grid), outline = use((s) => s.outline), names = use((s) => s.names);
  const item = (t, fn, key, on) => <button type="button" role={on == null ? 'menuitem' : 'menuitemcheckbox'} aria-checked={on} onClick={() => { setOpen(false); fn(); }} className="flex min-h-10 w-full items-center gap-2 px-4 text-left text-sm hover:bg-tint"><span className="w-4">{on ? '✓' : ''}</span><span className="grow">{t}</span><kbd className="font-sans text-xs text-mute">{key}</kbd></button>;
  return (
    <header className="relative z-30 flex h-12 shrink-0 items-center gap-1 border-b border-rule px-2">
      <button type="button" onClick={home} title="All designs" className="display flex h-9 items-center rounded bg-blue px-2.5 text-xl text-white hover:bg-ink">VL</button>
      <div className="relative"><Icon i={Menu} label="Menu" aria-expanded={open} onClick={() => setOpen(!open)} />
        {open && <><div className="fixed inset-0" onPointerDown={() => setOpen(false)} /><div role="menu" className="absolute top-11 left-0 max-h-[80dvh] w-72 overflow-auto rounded border border-ink bg-white py-1.5">{item('All designs', home)}{item('Save project file', () => set({ dialog: 'save' }), 'Ctrl S')}{item('Export', () => set({ dialog: 'export' }), 'Ctrl E')}<hr className="my-1.5 border-rule" />{item('Snap to objects', () => set({ snap: !S.snap }), '', snap)}{item('Show grid', () => set({ grid: !S.grid }), "Ctrl '", grid)}{item('Outline view', () => set({ outline: !S.outline }), 'Ctrl Y', outline)}{item('Show tool names', () => set({ names: !S.names }), '', names)}{item('Clear guides', () => change((d) => ({ ...d, guides: { x: [], y: [] } })))}<hr className="my-1.5 border-rule" />{item('Unlock and show everything', A.unlockAll)}{item(level === 'advanced' ? 'Switch to Simple' : 'Switch to Advanced', () => setLevel(level === 'advanced' ? 'simple' : 'advanced'))}{item('Keyboard shortcuts', () => set({ dialog: 'keys' }), '?')}</div></>}</div>
      <input aria-label="Name of this design" className="h-9 w-24 min-w-0 shrink rounded border border-transparent px-2 font-semibold hover:border-rule focus:border-blue sm:w-56" value={name} onChange={(e) => set({ doc: { ...S.doc, name: e.target.value } })} onKeyDown={(e) => e.key === 'Enter' && e.target.blur()} />
      <span className="hidden text-sm text-mute lg:block" aria-live="polite">{{ saved: 'Saved on this device', saving: 'Saving', off: 'Not saved. Save a project file to keep it.' }[saved]}</span>
      <span className="grow" /><div role="group" aria-label="Interface" className="mr-1 flex shrink-0 rounded border border-ink p-0.5 max-sm:hidden">{[['simple', 'Simple'], ['advanced', 'Advanced']].map(([id, t]) => <button key={id} type="button" aria-pressed={(level || 'simple') === id} onClick={() => setLevel(id)} className={`h-7 pointer-coarse:h-9 rounded-sm px-2.5 text-[13px] font-semibold ${(level || 'simple') === id ? 'bg-ink text-white' : 'hover:bg-tint'}`}>{t}</button>)}</div>{proofing() && <button type="button" title="You are seeing print colours" onClick={() => set(level === 'advanced' ? { tab: 'print', sheet: true } : { dialog: 'export' })} className="mr-1 hidden h-7 shrink-0 items-center gap-1.5 rounded-sm bg-paper px-2 text-[13px] font-semibold hover:bg-tint lg:flex"><Printer size={14} aria-hidden="true" />CMYK</button>}<Icon i={Undo2} label="Undo (Ctrl Z)" disabled={!past} onClick={undo} /><Icon i={Redo2} label="Redo (Ctrl Shift Z)" disabled={!future} onClick={redo} />
      <div className="hidden items-center sm:flex"><Icon i={Minus} label="Zoom out" onClick={() => zoomTo(z / 1.25)} /><button type="button" title="Actual size" onClick={() => zoomTo(1)} className="w-13 text-center text-sm tabular-nums hover:text-blue">{Math.round(z * 100)}%</button><Icon i={Plus} label="Zoom in" onClick={() => zoomTo(z * 1.25)} /></div><Icon i={Maximize} label="Fit the page (Ctrl 0)" onClick={() => fit()} />
      <button type="button" className={`${blue} ml-1 shrink-0`} onClick={() => set({ dialog: 'export' })}><Download size={16} aria-hidden="true" /><span className="max-sm:sr-only">Export</span></button>
    </header>
  );
}
const Off = () => <svg className="absolute inset-0 bg-white" viewBox="0 0 24 24" aria-hidden="true"><path d="M24 0L0 24" stroke="#e11" strokeWidth="2.5" /></svg>;
function Toolbar({ names, tool, step }) {
  const [tip, setTip] = useState(null), v = use((s) => (selected(s)[0]?.type !== 'image' && selected(s)[0]?.type !== 'group' && selected(s)[0]) || s.style), target = use((s) => s.target), wideMode = matchMedia('(min-width:900px)').matches;
  const chips = <button type="button" title="Swap fill and stroke (Shift X)" aria-label="Swap fill and stroke" onClick={() => A.look({ fill: v.stroke, stroke: v.fill, sw: v.sw || 4 })} className="relative size-11 shrink-0 rounded hover:bg-tint"><span className="checks absolute top-3.5 left-3.5 size-6 border border-black/40">{v.stroke ? <><span className="absolute inset-0" style={{ background: cssPaint(v.stroke) }} /><span className="absolute inset-1.5 bg-white" /></> : <Off />}</span><span className={`checks absolute top-1.5 left-1.5 size-6 border ${target === 'fill' ? 'border-ink' : 'border-black/40'}`}>{v.fill ? <span className="absolute inset-0" style={{ background: cssPaint(v.fill) }} /> : <Off />}</span></button>;
  const level = use((s) => s.level), adv = level === 'advanced'; if (adv) names = false;
  return (
    <nav aria-label="Tools" className={`order-2 flex shrink-0 items-center border-rule bg-white max-wide:h-14 max-wide:overflow-x-auto max-wide:border-t max-wide:px-1 wide:order-1 wide:flex-col wide:overflow-y-auto wide:border-r wide:py-1.5 thin ${names ? 'wide:w-44 wide:items-stretch wide:px-1.5' : adv ? 'wide:grid wide:w-[78px] wide:content-start wide:justify-center wide:[grid-template-columns:36px_36px]' : 'wide:w-13'}`} onPointerLeave={() => setTip(null)}>
      {toolsFor(level).map((t) => { const key = keyOf(t, level), I = ICONS[t.icon], on = tool === t.id; return <button key={t.id} type="button" aria-label={key ? `${t.name} (${key})` : t.name} aria-pressed={on} onClick={() => pickTool(t.id)} onPointerEnter={(e) => { if (e.pointerType === 'mouse' && wideMode) { const r = e.currentTarget.getBoundingClientRect(); setTip({ t, x: r.right + 8, y: r.top }); } }} onFocus={(e) => { if (e.target.matches(':focus-visible') && wideMode) { const r = e.currentTarget.getBoundingClientRect(); setTip({ t, x: r.right + 8, y: r.top }); } }} onBlur={() => setTip(null)}
        className={`flex ${adv ? 'size-9' : 'size-10'} pointer-coarse:size-11 shrink-0 items-center rounded transition-colors ${names ? 'wide:!h-9 wide:!w-full wide:justify-start wide:gap-2.5 wide:px-2.5 max-wide:justify-center' : 'justify-center'} ${on ? 'bg-blue text-white' : 'hover:bg-tint'} ${step?.tool === t.id && !on ? 'pulse' : ''}`}><I size={19} strokeWidth={1.8} className="shrink-0" aria-hidden="true" />{names && <span className="text-sm font-semibold max-wide:hidden">{t.name}</span>}</button>; })}
      <span className="wide:mt-1">{chips}</span>
      {tip && <div role="tooltip" className="pointer-events-none fixed z-40 w-60 rounded bg-ink px-3 py-2 text-sm text-white" style={{ left: tip.x, top: Math.min(tip.y, innerHeight - 90) }}><b className="flex justify-between">{tip.t.name}{keyOf(tip.t, level) && <kbd className="rounded-sm bg-white/20 px-1.5 font-sans">{keyOf(tip.t, level)}</kbd>}</b><span className="mt-0.5 block text-white/85">{tip.t.what}</span></div>}
    </nav>
  );
}
function Tip({ tool, step }) {
  const shift = use((s) => s.shift), alt = use((s) => s.alt), t = info(tool), sel = use((s) => s.sel.length), pts = tool === 'build' && sel;
  const key = (k, on) => <button type="button" aria-pressed={on} onClick={() => set({ [k]: !on })} className={`h-9 shrink-0 rounded border px-3 text-sm font-semibold capitalize ${on ? 'border-ink bg-ink text-white' : 'border-ink bg-white text-ink'}`}>{k}</button>;
  return <div className={`flex shrink-0 items-center gap-2 px-3 py-2 text-sm wide:text-[15px] ${step ? 'bg-blue text-white' : 'border-t border-rule bg-white'}`}><p aria-live="polite" className={`grow ${step ? '' : '[@media(max-height:480px)]:truncate'}`}>{step ? <><b>{step.do}.</b> {step.how}</> : <><b>{t.name}.</b> {pts ? 'Drag across pieces to join them. Hold Alt and click a piece to remove it.' : t.tip}</>}</p><span className="hidden gap-1.5 pointer-coarse:flex">{key('shift', shift)}{key('alt', alt)}</span></div>;
}
// Rulers. Drag out of one to place a guide.
function Rulers({ children }) {
  const v = use((s) => s.view), size = use((s) => s.size), unit = use((s) => s.doc.unit), b = use((s) => board(s)), u = (UNITS[unit] || UNITS.px).k, k = v.z * u;
  const want = 70 / k, p = 10 ** Math.floor(Math.log10(want)), st = [1, 2, 5, 10].map((m) => m * p).find((s) => s >= want), W = 20;
  const ticks = (len, off) => { const out = []; for (let i = Math.floor(-off / k / st); i * st * k + off < len; i++) out.push([i * st * k + off, Math.round(i * st * 1000) / 1000]); return out; };
  const drag = (ax) => (e) => { e.preventDefault(); const base = S.doc, r = document.querySelector('[data-stage]').getBoundingClientRect(), el = e.currentTarget; el.setPointerCapture(e.pointerId); const mv = (q) => { const at = ax === 'x' ? (q.clientX - r.left - S.view.x) / S.view.z : (q.clientY - r.top - S.view.y) / S.view.z; set({ doc: { ...base, guides: { ...base.guides, [ax]: [...base.guides[ax], Math.round(at)] } } }); }; const up = (q) => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); const inside = ax === 'x' ? q.clientX > r.left : q.clientY > r.top, d = S.doc; set({ doc: base }); if (inside && d !== base) change(d); }; el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); };
  return <div className="flex min-h-0 grow flex-col"><div className="flex shrink-0 max-wide:hidden"><span className="size-5 shrink-0 border-r border-b border-rule bg-paper" /><svg width="100%" height={W} className="cursor-ns-resize touch-none border-b border-rule bg-paper" onPointerDown={drag('y')} aria-label="Ruler. Drag down to add a guide.">{ticks(size.w, v.x + b.x * v.z).map(([x, t]) => <g key={t}><path d={`M${x} 6V20`} stroke="#8d8b83" /><text x={x + 3} y="13" fontSize="10.5" fill="#5c5a53">{t}</text></g>)}</svg></div>
    <div className="flex min-h-0 grow"><svg width={W} height="100%" className="shrink-0 cursor-ew-resize touch-none border-r border-rule bg-paper max-wide:hidden" onPointerDown={drag('x')} aria-label="Ruler. Drag right to add a guide.">{ticks(size.h, v.y + b.y * v.z).map(([y, t]) => <g key={t}><path d={`M6 ${y}H20`} stroke="#8d8b83" /><text transform={`translate(13 ${y - 3}) rotate(-90)`} fontSize="10.5" fill="#5c5a53">{t}</text></g>)}</svg><div className="min-w-0 grow">{children}</div></div></div>;
}
function Context({ at }) {
  const has = use((s) => s.sel.length), ref = useRef(), [p, setP] = useState(at), go = (fn) => () => { set({ menu: null }); fn(); };
  useEffect(() => { const r = ref.current.getBoundingClientRect(); setP({ x: Math.min(at.x, innerWidth - r.width - 8), y: Math.max(8, Math.min(at.y, innerHeight - r.height - 8)) }); }, [at]);
  const g = selected().some((n) => n.type === 'group'), list = has ? [['Cut', A.cut, 'Ctrl X'], ['Copy', A.copy, 'Ctrl C'], ['Paste', () => A.paste(), 'Ctrl V'], ['Duplicate', A.duplicate, 'Ctrl D'], ['Transform again', A.again, 'Ctrl Shift D'], 0, ['Bring to front', () => A.order('front'), 'Ctrl Shift ]'], ['Send to back', () => A.order('back'), 'Ctrl Shift ['], 0, g ? ['Ungroup', A.ungroup, 'Ctrl Shift G'] : ['Group', A.group, 'Ctrl G'], ['Make clipping mask', A.mask, 'Ctrl 7'], ['Create outlines', A.outlineText, 'Ctrl Shift O'], 0, ['Lock', A.lockSel, 'Ctrl 2'], ['Hide', A.hideSel, 'Ctrl 3'], ['Delete', A.remove, 'Delete']] : [['Paste', () => A.paste(), 'Ctrl V'], ['Select all', A.selectAll, 'Ctrl A'], ['Fit the page', () => fit(), 'Ctrl 0'], ['Unlock and show everything', A.unlockAll, '']];
  return <><div className="fixed inset-0 z-40" onPointerDown={() => set({ menu: null })} onContextMenu={(e) => { e.preventDefault(); set({ menu: null }); }} /><div ref={ref} role="menu" className="fixed z-50 w-60 rounded border border-ink bg-white py-1.5" style={{ left: p.x, top: p.y }}>{list.map((x, i) => (x ? <button key={x[0]} type="button" role="menuitem" onClick={go(x[1])} className="flex min-h-8 w-full items-center justify-between px-4 text-left text-sm hover:bg-tint">{x[0]}<kbd className="font-sans text-xs text-mute">{x[2]}</kbd></button> : <hr key={i} className="my-1.5 border-rule" />))}</div></>;
}
function Keys() {
  const more = [['Undo, redo', 'Ctrl Z, Ctrl Shift Z'], ['Duplicate, and repeat it', 'Ctrl D'], ['Transform again', 'Ctrl Shift D'], ['Copy, paste, paste in place', 'Ctrl C, V, Shift V'], ['Group, ungroup', 'Ctrl G, Ctrl Shift G'], ['Forward, backward', 'Ctrl ], Ctrl ['], ['Clipping mask', 'Ctrl 7'], ['Create outlines', 'Ctrl Shift O'], ['Swap fill and stroke', 'Shift X'], ['Move a little, move more', 'Arrows, Shift arrows'], ['Zoom', 'Ctrl + and Ctrl −, or Ctrl and wheel'], ['Fit the page', 'Ctrl 0'], ['Move around', 'Hold Space and drag'], ['Outline view', 'Ctrl Y'], ['Export', 'Ctrl E']];
  const List = ({ rows }) => <dl className="text-[15px]">{rows.map(([a, b]) => <div key={a} className="flex justify-between gap-4 border-b border-rule py-1.5"><dt>{a}</dt><dd className="text-right font-semibold">{b}</dd></div>)}</dl>;
  return <Dialog title="Keyboard shortcuts" wide onClose={() => set({ dialog: null })}><p className="mb-4 text-mute">{S.level === 'advanced' ? 'These match the keys professional design apps use.' : 'Switch to Advanced for more tools and the standard professional keys.'} On a Mac, use Command in place of Ctrl.</p><div className="grid gap-x-8 gap-y-6 sm:grid-cols-2"><List rows={toolsFor(S.level).filter((t) => keyOf(t, S.level)).map((t) => [t.name, keyOf(t, S.level)])} /><List rows={more} /></div></Dialog>;
}
function useKeys() {
  useEffect(() => {
    const down = (e) => {
      if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || S.dialog || S.edit) return;
      const c = e.ctrlKey || e.metaKey, sh = e.shiftKey, k = e.key.toLowerCase(), on = (fn) => { e.preventDefault(); fn(); };
      if (c) {
        const m = { z: () => (sh ? redo() : undo()), c: A.copy, x: A.cut, v: () => A.paste(sh), d: () => (sh ? A.again() : S.last?.copy ? A.again() : A.duplicate()), a: () => (sh ? A.deselect() : A.selectAll()), g: () => (sh ? A.ungroup() : A.group()), e: () => set({ dialog: 'export' }), s: () => set({ dialog: sh ? 'export' : 'save' }), j: A.joinPaths, 0: () => fit(), 1: () => zoomTo(1), '=': () => zoomTo(S.view.z * 1.25), '+': () => zoomTo(S.view.z * 1.25), '-': () => zoomTo(S.view.z / 1.25), 7: A.mask, 2: A.lockSel, 3: A.hideSel, y: () => set({ outline: !S.outline }), "'": () => set({ grid: !S.grid }), o: sh ? A.outlineText : null, ']': () => A.order(sh ? 'front' : 'forward'), '}': () => A.order('front'), '[': () => A.order(sh ? 'back' : 'backward'), '{': () => A.order('back') };
        if (m[k]) on(m[k]); return;
      }
      if (e.altKey && !k.startsWith('arrow')) return;
      if (k === 'delete' || k === 'backspace') return on(() => (S.tool === 'direct' && S.keys.length ? A.deletePoints() : A.remove()));
      if (k.startsWith('arrow') && S.sel.length) { const d = (sh ? 10 : 1), v = { arrowleft: [-d, 0], arrowright: [d, 0], arrowup: [0, -d], arrowdown: [0, d] }[k]; return on(() => (S.tool === 'direct' && S.keys.length ? A.editPoints((p) => { const s = (q) => q && { x: q.x + v[0], y: q.y + v[1] }; return { ...p, x: p.x + v[0], y: p.y + v[1], i: s(p.i), o: s(p.o) }; }, { key: 'npt' }) : A.nudge(...v))); }
      if (k === 'escape') return on(() => { if (S.menu) set({ menu: null }); else if (S.enter) set({ enter: null, sel: [S.enter] }); else if (S.sel.length) A.deselect(); else if (S.tool !== 'select') pickTool('select'); });
      if (k === 'enter' && S.tool === 'select' && selected()[0]?.type === 'text' && e.target.tagName !== 'BUTTON') return on(() => set({ edit: S.sel[0] }));
      if (S.float && k === 'escape') return on(() => set({ float: null }));
      if (sh && k === 'x') return on(() => { const v = selected()[0] || S.style; A.look({ fill: v.stroke ?? null, stroke: v.fill ?? null, sw: v.sw || 4 }); });
      if (k === '?') return on(() => set({ dialog: 'keys' }));
      if ((k === '[' || k === ']') && S.level === 'advanced') return on(() => set({ brush: { ...S.brush, size: Math.max(1, Math.min(300, Math.round(S.brush.size * (k === ']' ? 1.2 : 1 / 1.2) + (k === ']' ? 1 : -1)))) } }));
      if (k === 'enter' && ['rotate', 'scale', 'shear', 'reflect'].includes(S.tool) && S.sel.length) return on(() => set({ float: 'transform' }));
      const t = toolsFor(S.level).find((x) => { const q = (keyOf(x, S.level) || '').toLowerCase(); return q && (q === '~' ? k === '~' || k === '`' : q.startsWith('shift+') ? sh && k === q.slice(6) : !sh && k === q); }); if (t) on(() => pickTool(t.id));
    };
    addEventListener('keydown', down); return () => removeEventListener('keydown', down);
  }, []);
}
