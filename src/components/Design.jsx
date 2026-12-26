// The Design panel. It only shows what fits the thing you have selected.
import { useState } from 'react';
import { AlignCenter, AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalDistributeCenter, AlignJustify, AlignLeft, AlignRight, AlignStartHorizontal, AlignStartVertical, AlignVerticalDistributeCenter, ArrowDown, ArrowUp, ChevronDown, Copy, FlipHorizontal2, FlipVertical2, Link2, Link2Off, Plus, SendToBack, BringToFront, Trash2 } from 'lucide-react';
import { S, set, use, selected, board, node } from '../lib/store.js';
import { angleOf } from '../lib/geo.js';
import { frame, leaves, worldBox } from '../lib/nodes.js';
import { cssPaint } from '../lib/render.js';
import { fontInfo } from '../lib/fonts.js';
import * as A from '../lib/actions.js';
import { ARROWS, WIDTHS } from '../lib/strokes.js';
import { Picker } from './Colour.jsx';
import { UNITS } from '../lib/units.js';
import { Icon, Num, Range, Section, Seg, line, solid } from './ui.jsx';
import Colour from './Colour.jsx';
import Fonts from './Fonts.jsx';

const BLENDS = ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity'];
const COMBINE = [
  ['unite', 'Unite', 'Join into one shape', 'M2 2H14V8H22V22H8V14H2Z', ''], ['minus', 'Minus Front', 'Cut the front shape out of the back one', 'M2 2H14V8H8V14H2Z', 'M8 8H22V22H8Z'],
  ['intersect', 'Intersect', 'Keep only where they overlap', 'M8 8H14V14H8Z', 'M2 2H14V14H2ZM8 8H22V22H8Z'], ['exclude', 'Exclude', 'Remove where they overlap', 'M2 2H14V8H8V14H2ZM14 8H22V22H8V14H14Z', ''], ['divide', 'Divide', 'Split into separate pieces', 'M2 2H13V7H7V13H2ZM8 8H13V13H8ZM14 8H22V22H8V14H14Z', '']];
const kids = (n) => leaves([n]);

export default function Design() {
  use((s) => s.doc); use((s) => s.sel); use((s) => s.fonts); use((s) => s.keys); const tool = use((s) => s.tool), adv = use((s) => s.level === 'advanced');
  const nodes = selected(), one = nodes.length === 1 ? nodes[0] : null, any = nodes.length > 0;
  const text = nodes.flatMap(kids).find((n) => n.type === 'text');
  if (tool === 'board') return <Boards />;
  return (
    <div>
      {any ? <p className="flex min-h-11 items-center justify-between gap-2 border-b border-rule px-4 py-1 text-sm"><b className="truncate">{one ? (one.name || { rect: 'Rectangle', ellipse: 'Ellipse', poly: one.star ? 'Star' : 'Polygon', path: 'Path', text: 'Text', image: 'Picture', group: one.clip ? 'Clipping mask' : 'Group' }[one.type]) : `${nodes.length} objects`}</b><span className="flex"><Icon i={Copy} label="Duplicate (Ctrl D)" onClick={A.duplicate} /><Icon i={Trash2} label="Delete" onClick={A.remove} /></span></p>
        : <p className="border-b border-rule px-4 py-3 text-sm text-mute">Nothing is selected. Colours you choose here are used for the next shape you draw.</p>}
      {adv && <ToolOptions tool={tool} />}{any && nodes.length > 1 && <Combine />}
      {one?.type === 'path' && S.tool === 'direct' && <PointTools />}
      {(text || tool === 'text') && <TypePanel t={text || S.type} />}
      {one?.type === 'poly' && <PolyPanel n={one} />}{!any && tool === 'poly' && <PolyPanel n={S.poly} next="poly" />}{!any && tool === 'star' && <PolyPanel n={{ star: true, ...S.star }} next="star" />}
      {one?.type === 'rect' && <Section title="Corners"><Range label="Roundness" value={Math.min(one.r || 0, Math.min(one.w, one.h) / 2)} max={Math.max(1, Math.round(Math.min(one.w, one.h) / 2))} onChange={(r) => A.props({ r }, 'r')} /></Section>}
      {!(one?.type === 'image') && <Look nodes={nodes} />}
      {any && <Transform nodes={nodes} />}
      {any && <Arrange n={nodes.length} group={nodes.some((x) => x.type === 'group')} clip={nodes.some((x) => x.clip)} />}
      {any && <Section title="Blend and opacity" open={false}><Range label="Opacity" value={Math.round((nodes[0].op ?? 1) * 100)} unit="%" onChange={(v) => A.look({ op: v / 100 }, 'op')} /><label className="mt-2 flex items-center gap-3 text-sm"><span className="w-20 shrink-0 text-mute">Blend</span><select className="field capitalize" value={nodes[0].blend || 'normal'} onChange={(e) => A.look({ blend: e.target.value })}>{BLENDS.map((b) => <option key={b} value={b}>{b.replace('-', ' ')}</option>)}</select></label></Section>}
      {any && <Effects n={nodes[0]} />}
      {any && <Repeat />}
      {any && adv && <PathTools one={one} />}
      {!any && <Page />}
    </div>
  );
}
function Combine() {
  return <Section title="Combine shapes"><div className="grid grid-cols-2 gap-1.5">{COMBINE.map(([id, name, what, d, ghost]) => <button key={id} type="button" title={what} onClick={() => A.combine(id)} className="flex min-h-12 items-center gap-2 rounded border border-rule px-2 py-1.5 text-left text-[13px] leading-tight font-semibold hover:border-blue hover:bg-tint"><svg width="26" height="26" viewBox="0 0 24 24" className="shrink-0" aria-hidden="true"><path d={ghost} fill="none" stroke="#a3a199" strokeDasharray="2 1.5" /><path d={d} fill="#2b3cff" /></svg>{name}</button>)}</div><p className="mt-2 text-sm text-mute">Designers call this the Pathfinder. The Shape Builder tool does the same by dragging.</p></Section>;
}
function PointTools() {
  const n = S.keys.length;
  return <Section title="Points">{n ? <><p className="mb-2 text-sm text-mute">{n} {n === 1 ? 'point' : 'points'} selected</p><div className="grid grid-cols-3 gap-1.5"><button type="button" className={line} onClick={A.makeSmooth}>Smooth</button><button type="button" className={line} onClick={A.makeCorner}>Corner</button><button type="button" className={line} onClick={A.deletePoints}>Delete</button></div></> : <p className="text-sm text-mute">Click a point on the shape to change it.</p>}</Section>;
}
function TypePanel({ t }) {
  const [open, setOpen] = useState(false), f = fontInfo(t.font), n = { 300: 'Light', 400: 'Regular', 500: 'Medium', 700: 'Bold', 800: 'Extra bold', 900: 'Black' }, live = t.id;
  return (
    <Section title="Type"><div className="space-y-3">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="field flex items-center justify-between text-left font-semibold"><span className="truncate">{f.name}</span><ChevronDown size={16} aria-hidden="true" className={open ? 'rotate-180' : ''} /></button>
      {open && <Fonts value={f.id} sample={live && t.text?.split('\n')[0]} onPick={A.setFont} />}
      <div className="grid grid-cols-2 gap-2"><select aria-label="Weight" className="field" value={f.weights.reduce((a, b) => (Math.abs(b - t.weight) < Math.abs(a - t.weight) ? b : a))} disabled={f.weights.length < 2} onChange={(e) => A.typeProps({ weight: +e.target.value })}>{f.weights.map((w) => <option key={w} value={w}>{n[w] || w}</option>)}</select><Num label="Size" value={t.size} min={1} max={5000} onChange={(size) => A.typeProps({ size }, 'size')} /></div>
      <Seg label="Line up text" value={t.align} onChange={(align) => A.typeProps({ align })} options={[['left', 'Left', AlignLeft], ['center', 'Centre', AlignCenter], ['right', 'Right', AlignRight], ...(S.level === 'advanced' && t.w ? [['justify', 'Justify', AlignJustify]] : [])]} />
      <Range label="Letter gap" value={t.track} min={-150} max={600} step={5} onChange={(track) => A.typeProps({ track }, 'track')} />
      <Range label="Line gap" value={Math.round(t.lead * 100)} min={60} max={250} unit="%" onChange={(v) => A.typeProps({ lead: v / 100 }, 'lead')} />
      {t.on && <><Range label="Along path" value={t.off || 0} min={-100} max={100} unit="%" onChange={(off) => A.typeProps({ off }, 'off')} /><Range label="Lift" value={t.lift || 0} min={-100} max={100} onChange={(lift) => A.typeProps({ lift }, 'lift')} /></>}
      {!t.on && <Range label="Curve" value={t.curve || 0} min={-100} max={100} unit="%" onChange={(curve) => A.typeProps({ curve }, 'curve')} />}
      <Range label="Slant" value={t.slant || 0} min={-20} max={20} unit="°" onChange={(slant) => A.typeProps({ slant }, 'slant')} />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-blue" checked={!!t.upper} onChange={(e) => A.typeProps({ upper: e.target.checked })} />All capitals</label>
      {live && <button type="button" className={`${line} w-full`} onClick={A.outlineText} title="Turn the letters into shapes you can edit point by point">Create outlines</button>}
    </div></Section>
  );
}
function PolyPanel({ n, next }) {
  const go = (p, k) => (next ? set({ [next]: { ...S[next], ...p } }) : A.props(p, k));
  return <Section title={n.star ? 'Star' : 'Polygon'}><Range label={n.star ? 'Points' : 'Sides'} value={n.n} min={3} max={n.star ? 40 : 12} onChange={(v) => go({ n: v }, 'n')} />{n.star && <Range label="Depth" value={Math.round((1 - n.ratio) * 100)} min={2} max={95} unit="%" onChange={(v) => go({ ratio: 1 - v / 100 }, 'ratio')} />}{!next && <Range label="Roundness" value={n.r || 0} max={Math.max(1, Math.round(Math.min(n.w, n.h) / 4))} onChange={(r) => go({ r }, 'pr')} />}</Section>;
}
function Look({ nodes }) {
  const style = use((s) => s.style), target = use((s) => s.target), l = nodes.flatMap(kids).filter((n) => n.type !== 'image'), v = l[0] || style;
  const paint = (p) => A.look({ [target]: p, ...(target === 'stroke' && p && !v.sw && { sw: 4 }) }, 'paint' + target);
  return (
    <Section title="Fill and stroke">
      <div className="mb-3 grid grid-cols-2 gap-2">{[['fill', 'Fill', 'The inside'], ['stroke', 'Stroke', 'The outline']].map(([k, t, w]) => <button key={k} type="button" aria-pressed={target === k} onClick={() => set({ target: k })} className={`flex items-center gap-2.5 rounded border p-2 text-left ${target === k ? 'border-blue bg-tint' : 'border-rule hover:border-ink'}`}><span className="checks relative size-8 shrink-0 overflow-hidden rounded-sm border border-black/25"><span className="absolute inset-0" style={{ background: cssPaint(v[k]) }} />{k === 'stroke' && <span className="absolute inset-2 bg-white" />}{!v[k] && <svg className="absolute inset-0 bg-white" viewBox="0 0 32 32"><path d="M32 0L0 32" stroke="#e11" strokeWidth="2.5" /></svg>}</span><span className="text-sm leading-tight font-semibold">{t}<small className="block font-normal text-mute">{w}</small></span></button>)}</div>
      {target === 'stroke' && v.stroke && <div className="mb-4 space-y-2"><Range label="Thickness" value={v.sw} min={0.5} max={Math.max(100, v.sw)} step={0.5} onChange={(sw) => A.look({ sw }, 'sw')} />
        <Seg label="Line ends" value={v.cap} onChange={(cap) => A.look({ cap })} options={[['butt', 'Flat ends'], ['round', 'Round'], ['square', 'Square']]} /><Seg label="Corners" value={v.join} onChange={(join) => A.look({ join })} options={[['miter', 'Sharp corners'], ['round', 'Round'], ['bevel', 'Cut']]} />
        <Range label="Dash" value={v.dash || 0} max={100} onChange={(dash) => A.look({ dash, gap: v.gap || dash }, 'dash')} />{S.level === 'advanced' && <><Seg label="Where the stroke sits" value={v.pos || 'center'} onChange={(pos) => A.look({ pos })} options={[['center', 'Centre'], ['inside', 'Inside'], ['outside', 'Outside']]} /><Pick label="Shape" value={v.prof || ''} list={WIDTHS} onChange={(prof) => A.look({ prof })} /><Pick label="Start" value={v.a1 || ''} list={ARROWS} onChange={(a1) => A.look({ a1 })} /><Pick label="End" value={v.a2 || ''} list={ARROWS} onChange={(a2) => A.look({ a2 })} /></>}{v.dash > 0 && <Range label="Gap" value={v.gap || v.dash} min={1} max={100} onChange={(gap) => A.look({ gap }, 'gap')} />}</div>}
      <Colour key={target + (nodes[0]?.id || '')} value={v[target]} onChange={paint} />
    </Section>
  );
}
const Pick = ({ label, value, list, onChange }) => <label className="flex items-center gap-3 text-sm"><span className="w-20 shrink-0 text-mute">{label}</span><select className="field" value={value} onChange={(e) => onChange(e.target.value)}>{list.map(([id, t]) => <option key={id} value={id}>{t}</option>)}</select></label>;
const FXN = { shadow: 'Drop shadow', inner: 'Inner shadow', glow: 'Outer glow', blur: 'Blur' };
function Effects({ n }) {
  const [open, setOpen] = useState(null), list = n.fx || [];
  return <Section title="Effects" open={list.length > 0}><div className="grid grid-cols-2 gap-1.5">{Object.entries(FXN).map(([k, t]) => <button key={k} type="button" className={line} onClick={() => { A.addFx({ k }); setOpen(null); }}>{t}</button>)}</div>
    {list.map((f, i) => <div key={i} className="mt-4 space-y-1 border-t border-rule pt-3"><div className="flex items-center justify-between"><label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" className="size-4 accent-blue" checked={!f.off} onChange={(e) => A.setFx(i, { off: !e.target.checked })} />{FXN[f.k]}</label><Icon i={Trash2} label={`Remove ${FXN[f.k]}`} onClick={() => A.dropFx(i)} /></div>
      {f.x != null && <><Range label="Across" value={f.x} min={-100} max={100} onChange={(x) => A.setFx(i, { x }, 'fx')} /><Range label="Down" value={f.y} min={-100} max={100} onChange={(y) => A.setFx(i, { y }, 'fy')} /></>}<Range label={f.k === 'blur' ? 'Blur' : 'Softness'} value={f.b} max={150} onChange={(b) => A.setFx(i, { b }, 'fb')} />{f.c && <><Range label="Strength" value={Math.round(f.o * 100)} unit="%" onChange={(v) => A.setFx(i, { o: v / 100 }, 'fo')} /><button type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)} className="flex items-center gap-2 text-sm"><span className="size-7 rounded-sm border border-black/25" style={{ background: f.c }} />Colour</button>{open === i && <Picker value={f.c} onChange={(c) => A.setFx(i, { c }, 'fc')} />}</>}</div>)}
    {list.length > 0 && <p className="mt-2 text-sm text-mute">Effects save as sharp pictures inside a PDF.</p>}</Section>;
}
function ToolOptions({ tool }) {
  const b = use((s) => s.brush), sp = use((s) => s.spiral), g = use((s) => s.lines);
  if (['brush', 'blob', 'eraser'].includes(tool)) return <Section title={{ brush: 'Paintbrush', blob: 'Blob brush', eraser: 'Eraser' }[tool]}><Range label="Size" value={b.size} min={1} max={300} onChange={(size) => set({ brush: { ...b, size } })} />{tool === 'brush' && <div className="mt-2"><Pick label="Shape" value={b.prof} list={WIDTHS} onChange={(prof) => set({ brush: { ...b, prof } })} /></div>}</Section>;
  if (tool === 'spiral') return <Section title="Spiral"><Range label="Turns" value={sp.turns} min={1} max={20} onChange={(turns) => set({ spiral: { ...sp, turns } })} /><Range label="Tightness" value={Math.round(sp.decay * 100)} max={200} unit="%" onChange={(v) => set({ spiral: { ...sp, decay: v / 100 } })} /></Section>;
  if (tool === 'gridtool' || tool === 'polar') return <Section title={tool === 'polar' ? 'Polar grid' : 'Grid'}><Range label={tool === 'polar' ? 'Rings' : 'Rows'} value={g.rows} min={1} max={40} onChange={(rows) => set({ lines: { ...g, rows } })} /><Range label={tool === 'polar' ? 'Spokes' : 'Columns'} value={g.cols} min={tool === 'polar' ? 0 : 1} max={60} onChange={(cols) => set({ lines: { ...g, cols } })} /></Section>;
  return null;
}
function Transform({ nodes }) {
  const [lock, setLock] = useState(false), scaleLook = use((s) => s.scaleLook), u = UNITS[S.doc.unit] || UNITS.px, b = A.selBox(), f = frame(nodes); if (!b || !f) return null;
  const o = board(), one = nodes.length === 1 && nodes[0].m, st = u.k > 1 ? 0.5 : 1;
  return <Section title="Size and position"><div className="grid grid-cols-2 gap-2"><Num label="X" value={(b.x - o.x) / u.k} step={st} unit={u.t} onChange={(v) => A.place({ x: v * u.k })} /><Num label="Y" value={(b.y - o.y) / u.k} step={st} unit={u.t} onChange={(v) => A.place({ y: v * u.k })} /><Num label="W" value={f.w / u.k} step={st} min={0.01} unit={u.t} onChange={(v) => A.place({ w: v * u.k, lock })} /><Num label="H" value={f.h / u.k} step={st} min={0.01} unit={u.t} onChange={(v) => A.place({ h: v * u.k, lock })} />
    {one ? <Num label="Turn" value={((Math.round(angleOf(nodes[0].m) * 10) / 10) % 360)} unit="°" onChange={(v) => A.place({ angle: v })} /> : <Num label="Turn" value={0} unit="°" onChange={(v) => A.place({ angle: v })} />}
    <span className="flex"><Icon i={lock ? Link2 : Link2Off} label="Keep width and height in proportion" on={lock} onClick={() => setLock(!lock)} /><Icon i={FlipHorizontal2} label="Flip left to right" onClick={() => A.flip(true)} /><Icon i={FlipVertical2} label="Flip top to bottom" onClick={() => A.flip(false)} /></span></div>
    <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-blue" checked={scaleLook} onChange={(e) => set({ scaleLook: e.target.checked })} />Scale strokes and corners too</label></Section>;
}
function Arrange({ n, group, clip }) {
  const [to, setTo] = useState('board'), t = n > 1 ? to : 'board';
  return <Section title="Arrange"><p className="mb-1.5 text-sm text-mute">Line up {n > 1 ? 'with' : 'on the page'}</p>{n > 1 && <div className="mb-2"><Seg label="Line up with" value={to} onChange={setTo} options={[['board', 'The page'], ['sel', 'Each other']]} /></div>}
    <div className="flex justify-between">{[['left', 'Line up left edges', AlignStartVertical], ['center', 'Centre left to right', AlignCenterVertical], ['right', 'Line up right edges', AlignEndVertical], ['top', 'Line up tops', AlignStartHorizontal], ['middle', 'Centre top to bottom', AlignCenterHorizontal], ['bottom', 'Line up bottoms', AlignEndHorizontal]].map(([k, l, I]) => <Icon key={k} i={I} label={l} onClick={() => A.align(k, t)} />)}</div>
    {n > 2 && <div className="mt-1 grid grid-cols-2 gap-1.5"><button type="button" className={line} onClick={() => A.distribute('x')}><AlignHorizontalDistributeCenter size={16} aria-hidden="true" />Space across</button><button type="button" className={line} onClick={() => A.distribute('y')}><AlignVerticalDistributeCenter size={16} aria-hidden="true" />Space down</button></div>}
    <p className="mt-3 mb-1.5 text-sm text-mute">Order</p><div className="grid grid-cols-2 gap-1.5"><button type="button" className={line} onClick={() => A.order('front')}><BringToFront size={16} aria-hidden="true" />To front</button><button type="button" className={line} onClick={() => A.order('back')}><SendToBack size={16} aria-hidden="true" />To back</button><button type="button" className={line} onClick={() => A.order('forward')}><ArrowUp size={16} aria-hidden="true" />Forward</button><button type="button" className={line} onClick={() => A.order('backward')}><ArrowDown size={16} aria-hidden="true" />Backward</button></div>
    <div className="mt-3 grid grid-cols-2 gap-1.5">{group ? <button type="button" className={line} onClick={A.ungroup}>Ungroup</button> : <button type="button" className={line} disabled={n < 2} onClick={A.group}>Group</button>}{clip ? <button type="button" className={line} onClick={A.unmask}>Release mask</button> : <button type="button" className={line} disabled={n < 2} onClick={A.mask} title="The top shape becomes a window onto everything under it">Make mask</button>}</div></Section>;
}
function Repeat() {
  const [n, setN] = useState(8), [gap, setGap] = useState(40), [c, setC] = useState(3), [r, setR] = useState(3), [g, setG] = useState(20);
  return <Section title="Repeat" open={!!S.lesson}><p className="mb-2 text-sm text-mute">Around a circle. The centre sits below what you selected.</p><div className="grid grid-cols-2 gap-2"><Num label="Copies" value={n} min={2} max={72} onChange={setN} /><Num label="Away" value={gap} step={5} onChange={setGap} /></div><button type="button" className={`${line} mt-2 w-full`} onClick={() => A.repeatCircle(n, gap)}>Around a circle</button>
    <p className="mt-4 mb-2 text-sm text-mute">In rows and columns</p><div className="grid grid-cols-3 gap-2"><Num label="↔" value={c} min={1} max={40} onChange={setC} /><Num label="↕" value={r} min={1} max={40} onChange={setR} /><Num label="Gap" value={g} onChange={setG} /></div><button type="button" className={`${line} mt-2 w-full`} onClick={() => A.repeatGrid(c, r, g)}>Make a grid</button></Section>;
}
function PathTools({ one }) {
  const [d, setD] = useState(10);
  return <Section title="Path tools" open={false}><div className="space-y-2"><div className="flex items-end gap-2"><Num label="Offset" value={d} step={1} onChange={setD} className="grow" /><button type="button" className={line} disabled={!one || one.type === 'image'} onClick={() => A.offset(d)}>Offset path</button></div><p className="text-sm text-mute">Makes a bigger or smaller copy that follows the edge. Use a minus number to go inwards.</p>
    <button type="button" className={`${line} w-full`} onClick={A.outlineStroke} title="Turn a stroke into a solid shape">Outline stroke</button><button type="button" className={`${line} w-full`} onClick={A.simplify} title="Fewer points, smoother curves">Simplify path</button><button type="button" className={`${line} w-full`} onClick={A.joinPaths}>Join or close path</button>{one && one.type !== 'path' && one.type !== 'group' && one.type !== 'image' && one.type !== 'text' && <button type="button" className={`${line} w-full`} onClick={A.outlineText}>Convert to path</button>}</div></Section>;
}
function Page() {
  const b = board(), u = UNITS[S.doc.unit] || UNITS.px;
  return <Section title="Artboard"><div className="grid grid-cols-2 gap-2"><Num label="W" value={b.w / u.k} min={0.1} unit={u.t} onChange={(v) => A.editBoard(b.id, { w: v * u.k }, 'bw')} /><Num label="H" value={b.h / u.k} min={0.1} unit={u.t} onChange={(v) => A.editBoard(b.id, { h: v * u.k }, 'bh')} /></div>
    <label className="mt-2 flex items-center gap-2 text-sm text-mute">Units<select className="field" value={S.doc.unit || 'px'} onChange={(e) => set({ doc: { ...S.doc, unit: e.target.value } })}>{Object.entries(UNITS).map(([k, x]) => <option key={k} value={k}>{x.name}</option>)}</select></label>
    <p className="mt-4 mb-2 text-sm font-semibold">Background</p><Colour key={b.id} value={b.bg} onChange={(c) => typeof c !== 'object' || !c ? A.editBoard(b.id, { bg: c }, 'bg') : A.editBoard(b.id, { bg: c.s[0].c }, 'bg')} /></Section>;
}
function Boards() {
  use((s) => s.board); const b = board();
  return <div><Section title="Artboards"><p className="mb-3 text-sm text-mute">Each artboard is a page. Use more than one for logo versions, or the front and back of a card.</p><ul className="mb-3 space-y-1">{S.doc.boards.map((x) => <li key={x.id} className={`flex items-center rounded ${x.id === b.id ? 'bg-tint' : ''}`}><input aria-label="Artboard name" className="h-9 min-w-0 grow bg-transparent px-2 font-semibold" value={x.name} onFocus={() => set({ board: x.id })} onChange={(e) => A.editBoard(x.id, { name: e.target.value }, 'bn')} /><Icon i={Trash2} label={`Delete ${x.name}`} onClick={() => A.removeBoard(x.id)} /></li>)}</ul><div className="grid grid-cols-2 gap-1.5"><button type="button" className={solid} onClick={() => A.addBoard()}><Plus size={16} aria-hidden="true" />New</button><button type="button" className={line} onClick={A.copyBoard}>Duplicate</button></div></Section><Page /></div>;
}
export { node, worldBox };
