// Every command in the app. Buttons, shortcuts and menus all call these.
import { ID, angleOf, ap, boxOf, clamp, inv, move, mul, pt, rotAt, scaleAt, uid, union } from './geo.js';
import { S, set, change, editNodes, addNodes, selected, emit, toast, node, board } from './store.js';
import { clone, find, leaves, make, mapIds, norm, pathTo, siblings, toPath, transform, worldBox, frame, shape } from './nodes.js';
import * as C from './combine.js';
import { fontInfo, loadFont, nearestWeight } from './fonts.js';

const ids = () => new Set(S.sel);
const need = (n, what) => { if (S.sel.length >= n) return true; toast(what); return false; };
const inOrder = () => { const order = leavesOrder(S.doc.kids); return [...selected()].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)); };
const leavesOrder = (kids) => kids.flatMap((n) => [n.id, ...(n.ch ? leavesOrder(n.ch) : [])]);
// Swap the selection for new objects, placed where the topmost one was
function replaceSel(nodes) {
  const top = inOrder().at(-1).id, gone = ids();
  change((d) => ({ ...d, kids: mapIds(d.kids, gone, (n) => (n.id === top ? nodes : null)) }), { sel: nodes.map((n) => n.id), keys: [], enter: null });
}

// ---- Edit
export const copy = () => { if (S.sel.length) { set({ clip: inOrder() }); toast('Copied'); } };
export const remove = () => { if (S.sel.length) { change((d) => ({ ...d, kids: mapIds(d.kids, ids(), () => null) }), { sel: [], keys: [] }); emit('delete'); } };
export const cut = () => { if (S.sel.length) { set({ clip: inOrder() }); remove(); } };
export const paste = (inPlace) => { if (!S.clip.length) return; const o = inPlace ? 0 : 20, n = S.clip.map((x) => transform(clone(x), move(o, o))); addNodes(n); set({ clip: n }); if (inPlace) set({ clip: n }); emit('duplicate'); };
export const duplicate = () => { if (!S.sel.length) return; const n = inOrder().map((x) => transform(clone(x), move(20, 20))); addNodes(n); set({ last: { M: move(20, 20), copy: true } }); emit('duplicate'); };
export const selectAll = () => { const k = S.enter ? node(S.enter)?.ch || [] : S.doc.kids; set({ sel: k.filter((n) => !n.lock && !n.hide).map((n) => n.id), keys: [] }); };
export const deselect = () => set({ sel: [], keys: [], enter: null });

// ---- Change the look. Goes to the selection, or becomes the look of the next shape.
export function look(p, key) {
  const { sel } = S;
  set({ style: { ...S.style, ...p } });
  if (sel.length) { const deep = 'fill' in p || 'stroke' in p || 'sw' in p || 'cap' in p || 'join' in p || 'dash' in p || 'gap' in p || 'pos' in p || 'prof' in p || 'a1' in p || 'a2' in p; const go = (n) => (n.type === 'group' && deep ? { ...n, ch: n.ch.map((c, i) => (n.clip && i === n.ch.length - 1 ? c : go(c))) } : n.type === 'image' && deep ? n : { ...n, ...p }); editNodes(sel, go, { key: key ? key + sel.join() : null }); }
  if ('fill' in p || 'stroke' in p) emit('colour');
}
export function props(p, key) { editNodes(S.sel, (n) => ({ ...n, ...p }), { key: key ? key + S.sel.join() : null }); }
export function typeProps(p, key) {
  set({ type: { ...S.type, ...p } });
  const go = (n) => (n.type === 'group' ? { ...n, ch: n.ch.map(go) } : n.type === 'text' ? { ...n, ...p } : n);
  if (S.sel.length) editNodes(S.sel, go, { key: key ? key + S.sel.join() : null });
  if ('font' in p) emit('font'); if ('curve' in p && p.curve) emit('curve');
}
export async function setFont(id) {
  const cur = selected().find((n) => n.type === 'text') || S.type, w = nearestWeight(id, cur.weight);
  try { await loadFont(id, w); } catch { return toast('That font did not load. Check your connection.'); }
  typeProps({ font: id, weight: w });
}

// ---- Move, size and turn
export function applyM(M, { copy = false, key } = {}) {
  if (!S.sel.length) return;
  if (copy) { addNodes(inOrder().map((n) => transform(clone(n), M, S.scaleLook))); emit('duplicate'); }
  else editNodes(S.sel, (n) => transform(n, M, S.scaleLook), { key });
  set({ last: { M, copy } });
}
export const nudge = (x, y) => editNodes(S.sel, (n) => transform(n, move(x, y)), { key: 'nudge' + S.sel.join() });
export const again = () => { if (S.last && S.sel.length) { applyM(S.last.M, { copy: S.last.copy }); emit('again'); } };
export const selBox = () => union(selected().map(worldBox));
export const flip = (h) => { const b = selBox(); if (b) applyM(scaleAt(h ? -1 : 1, h ? 1 : -1, b.x + b.w / 2, b.y + b.h / 2)); };
export function place(p) { // x, y, w, h, angle from the Transform boxes
  const nodes = selected(), f = frame(nodes); if (!f) return;
  const b = selBox(), key = 'place' + S.sel.join();
  if ('x' in p || 'y' in p) return editNodes(S.sel, (n) => transform(n, move(('x' in p ? p.x + board().x - b.x : 0), ('y' in p ? p.y + board().y - b.y : 0))), { key });
  if ('angle' in p) { const cur = nodes.length === 1 && nodes[0].m ? angleOf(nodes[0].m) : 0, c = ap(f.B, 0.5, 0.5); return editNodes(S.sel, (n) => transform(n, rotAt(p.angle - cur, c.x, c.y)), { key }); }
  let sx = p.w ? p.w / (f.w || 1) : 1, sy = p.h ? p.h / (f.h || 1) : 1;
  if (p.lock) { if (p.w) sy = sx; else sx = sy; }
  if (!(sx > 0 && sy > 0)) return;
  const M = mul(mul(f.B, scaleAt(sx, sy, 0, 0)), inv(f.B));
  editNodes(S.sel, (n) => transform(n, M, S.scaleLook), { key });
}
export function align(how, to) {
  const nodes = selected(); if (!nodes.length) return;
  const useBoard = to === 'board' || nodes.length < 2, box = useBoard ? board() : selBox();
  editNodes(S.sel, (n) => {
    const b = worldBox(n); let x = 0, y = 0;
    if (how === 'left') x = box.x - b.x; if (how === 'center') x = box.x + box.w / 2 - b.x - b.w / 2; if (how === 'right') x = box.x + box.w - b.x - b.w;
    if (how === 'top') y = box.y - b.y; if (how === 'middle') y = box.y + box.h / 2 - b.y - b.h / 2; if (how === 'bottom') y = box.y + box.h - b.y - b.h;
    return x || y ? transform(n, move(x, y)) : n;
  });
  emit('align');
}
export function distribute(axis) {
  if (!need(3, 'Select three or more objects to space them evenly')) return;
  const s = axis === 'x' ? 'w' : 'h', list = selected().map((n) => [n.id, worldBox(n)]).sort((a, b) => a[1][axis] - b[1][axis]);
  const a = list[0][1], z = list.at(-1)[1], gap = (z[axis] + z[s] - a[axis] - list.reduce((t, [, b]) => t + b[s], 0)) / (list.length - 1);
  let at = a[axis]; const to = new Map(); for (const [id, b] of list) { to.set(id, at - b[axis]); at += b[s] + gap; }
  editNodes(S.sel, (n) => transform(n, axis === 'x' ? move(to.get(n.id), 0) : move(0, to.get(n.id))));
}

// ---- Order and groups
export function order(how) {
  if (!S.sel.length) return;
  const pick = ids();
  const sort = (kids) => {
    if (!kids.some((n) => pick.has(n.id))) return kids.map((n) => (n.ch ? { ...n, ch: sort(n.ch) } : n));
    const sel = kids.filter((n) => pick.has(n.id)), rest = kids.filter((n) => !pick.has(n.id));
    if (how === 'front') return [...rest, ...sel]; if (how === 'back') return [...sel, ...rest];
    const out = [...kids], up = how === 'forward';
    for (let q = 0; q < out.length; q++) { const k = up ? out.length - 1 - q : q, j = up ? k + 1 : k - 1; if (pick.has(out[k].id) && out[j] && !pick.has(out[j].id)) [out[k], out[j]] = [out[j], out[k]]; }
    return out;
  };
  change((d) => ({ ...d, kids: sort(d.kids) })); emit('order');
}
export const group = () => { if (!need(2, 'Select two or more objects to group them. Hold Shift and click each one.')) return; replaceSel([{ id: uid(), type: 'group', op: 1, ch: inOrder() }]); emit('group'); };
export function ungroup() {
  const g = selected().filter((n) => n.type === 'group'); if (!g.length) return toast('Select a group first');
  const s = new Set(g.map((n) => n.id));
  change((d) => ({ ...d, kids: mapIds(d.kids, s, (n) => n.ch.map((c) => (n.op < 1 ? { ...c, op: c.op * n.op } : c))) }), { sel: [...S.sel.filter((i) => !s.has(i)), ...g.flatMap((n) => n.ch.map((c) => c.id))], enter: null });
}
export async function mask() {
  if (!need(2, 'Put a shape on top of a picture or drawing, select both, then make the mask')) return;
  const list = inOrder(); let top = list.at(-1);
  if (top.type === 'group') { await C.loadPaper(); const it = C.solid(top); if (!it) return; top = norm({ ...leaves([top])[0], id: uid(), type: 'path', m: ID, subs: C.fromItem(it) }); }
  if (top.type === 'image') return toast('The top object is used as the mask. Bring a shape or text to the front.');
  replaceSel([{ id: uid(), type: 'group', clip: true, op: 1, ch: [...list.slice(0, -1), top] }]); emit('mask');
}
export const unmask = () => { editNodes(S.sel, (n) => (n.type === 'group' && n.clip ? n.ch : n), { sel: selected().flatMap((n) => (n.clip ? n.ch.map((c) => c.id) : [n.id])) }); };

// ---- Shapes
export async function combine(op) {
  if (!need(2, 'Select two or more overlapping shapes first')) return;
  try {
    const out = await C.pathfinder(op, inOrder());
    if (!out) return toast('This works on shapes and text, not pictures');
    if (!out.length) return toast('Those shapes do not overlap, so nothing would be left');
    replaceSel(out.length > 1 ? [{ id: uid(), type: 'group', op: 1, ch: out }] : out); emit(op); emit('combine');
  } catch (e) { console.error(e); toast('Those shapes could not be combined. Move one slightly and try again.'); }
}
export const outlineText = () => { if (selected().some((n) => leaves([n]).some((l) => l.type === 'text' && !shape(l)))) return toast('The font is still loading. Try again in a moment.'); editNodes(S.sel, toPath); emit('outline'); };
export async function offset(d) { const n = selected()[0]; if (!n || !d) return; try { const o = await C.offsetNode(n, d); if (!o) return toast('Nothing left at that distance'); const g = S.sel[0]; change((doc) => ({ ...doc, kids: mapIds(doc.kids, new Set([g]), (x) => (d > 0 ? [o, x] : [x, o])) }), { sel: [o.id] }); } catch { toast('This shape could not be offset'); } }
export async function outlineStroke() {
  try {
    const out = await Promise.all(inOrder().map(async (n) => { const o = n.type === 'group' ? null : await C.strokeToShape(n); return !o ? n : n.fill && n.type !== 'image' ? { id: uid(), type: 'group', op: 1, ch: [{ ...n, id: uid(), stroke: null }, o] } : o; }));
    if (out.length) replaceSel(out);
  } catch { toast('This stroke could not be outlined'); }
}
export async function simplify() { const list = selected().filter((n) => n.type === 'path'); if (!list.length) return toast('Select a path first'); const m = new Map(); for (const n of list) { const b = worldBox(n); m.set(n.id, await C.simplify(n, Math.max(0.05, Math.max(b.w, b.h) / 400) ** 2 * 4)); } editNodes([...m.keys()], (n) => m.get(n.id)); }
export function joinPaths() {
  const ps = selected().filter((n) => n.type === 'path'), open = ps.flatMap((n) => n.subs.filter((s) => !s.closed));
  if (!open.length) return toast('Select an open path, or two of them, to join');
  if (ps.length === 1) return editNodes([ps[0].id], (n) => ({ ...n, subs: n.subs.map((s) => ({ ...s, closed: true })) }));
  const W = ps.slice(0, 2).map((n) => { const s = n.subs.find((q) => !q.closed); return s && s.pts.map((p) => ({ ...p, ...ap(n.m, p.x, p.y), i: p.i && ap(n.m, p.i.x, p.i.y), o: p.o && ap(n.m, p.o.x, p.o.y) })); });
  if (!W[0] || !W[1]) return;
  const rev = (P) => [...P].reverse().map((p) => ({ ...p, i: p.o, o: p.i })), d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), [A, B] = W;
  const best = [[A, B], [A, rev(B)], [rev(A), B], [rev(A), rev(B)]].sort((p, q) => d(p[0].at(-1), p[1][0]) - d(q[0].at(-1), q[1][0]))[0];
  let pts = [...best[0], ...best[1]];
  if (d(best[0].at(-1), best[1][0]) < 1) { const a = best[0].at(-1), b = best[1][0]; pts = [...best[0].slice(0, -1), { ...a, o: b.o }, ...best[1].slice(1)]; }
  const keep = ps[0].id, drop = ps[1].id;
  change((doc) => ({ ...doc, kids: mapIds(doc.kids, new Set([keep, drop]), (n) => (n.id === keep ? { ...n, m: ID, subs: [{ closed: false, pts }] } : null)) }), { sel: [keep] });
}
// Copies around a circle, or in rows and columns
export function repeatCircle(count, gap, turn = 360) {
  const b = selBox(); if (!b) return; const list = inOrder(), cx = b.x + b.w / 2, cy = b.y + b.h + gap, n = clamp(Math.round(count), 2, 72), out = [];
  for (let k = 0; k < n; k++) for (const x of list) out.push(transform(k ? clone(x) : x, rotAt((turn / n) * k, cx, cy)));
  replaceSel([{ id: uid(), type: 'group', name: 'Circle repeat', op: 1, ch: out }]); emit('repeat');
}
export function repeatGrid(cols, rows, gap) {
  const b = selBox(); if (!b) return; const list = inOrder(), out = [], c = clamp(Math.round(cols), 1, 40), r = clamp(Math.round(rows), 1, 40);
  for (let j = 0; j < r; j++) for (let i = 0; i < c; i++) for (const x of list) out.push(transform(i || j ? clone(x) : x, move(i * (b.w + gap), j * (b.h + gap))));
  replaceSel([{ id: uid(), type: 'group', name: 'Grid repeat', op: 1, ch: out }]); emit('repeat');
}

// ---- Points on a path (Direct Selection tool). A key is "sub:point".
export function editPoints(fn, extra) {
  const n = selected()[0]; if (n?.type !== 'path' || !S.keys.length) return;
  const on = new Set(S.keys);
  editNodes([n.id], (x) => ({ ...x, subs: x.subs.map((s, i) => ({ ...s, pts: s.pts.flatMap((p, j) => { if (!on.has(`${i}:${j}`)) return [p]; const r = fn(p, s.pts[(j + s.pts.length - 1) % s.pts.length], s.pts[(j + 1) % s.pts.length]); return r ? [r] : []; }) })).filter((s) => s.pts.length > 1) }), extra);
  if (node(n.id)?.subs.length === 0) remove();
}
export const smoothPt = (p, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1, la = Math.hypot(p.x - a.x, p.y - a.y) / 3, lb = Math.hypot(b.x - p.x, b.y - p.y) / 3; return { ...p, smooth: true, i: { x: p.x - (dx / l) * la, y: p.y - (dy / l) * la }, o: { x: p.x + (dx / l) * lb, y: p.y + (dy / l) * lb } }; };
export const cornerPt = (p) => pt(p.x, p.y);
export const makeSmooth = () => { editPoints(smoothPt); emit('smooth'); };
export const makeCorner = () => editPoints(cornerPt);
export const deletePoints = () => editPoints(() => null, { keys: [] });

// ---- Things added from the library
export function drop(n) { // put a new object in the middle of the current artboard
  const b = board(), w = worldBox(n); const o = transform(n, move(b.x + b.w / 2 - w.x - w.w / 2, b.y + b.h / 2 - w.y - w.h / 2)); addNodes([o], { tool: 'select' }); return o;
}
export async function addShape(s) {
  const b = board(), size = Math.min(b.w, b.h) * 0.4, subs = await C.parseD(s.d), n = make('path', { name: s.name, subs, ...S.style, fill: S.style.fill || (S.style.stroke ? null : '#111111') });
  const w = worldBox(n), k = size / Math.max(w.w, w.h); drop(transform(n, scaleAt(k, k), false)); emit('shape');
}
export async function addText(fontId, text) {
  const b = board(), info = fontInfo(fontId), weight = nearestWeight(fontId, 700); await loadFont(fontId, weight);
  drop(make('text', { ...S.type, ...S.style, stroke: null, fill: S.style.fill || '#111111', font: fontId, weight, text: text || info.name, size: Math.round(Math.min(b.w, b.h) / 9), curve: 0 })); emit('create:text'); emit('font');
}
export function addImage(src, w, h, at) {
  const b = board(), k = Math.min(1, (b.w * 0.8) / w, (b.h * 0.8) / h), n = make('image', { src, w, h, stroke: null, fill: null });
  const o = transform(n, scaleAt(k, k)); if (at) addNodes([transform(o, move(at.x - (w * k) / 2, at.y - (h * k) / 2))], { tool: 'select' }); else drop(o); emit('image');
}

// ---- Artboards
export function addBoard(from) { const B = S.doc.boards, r = Math.max(...B.map((b) => b.x + b.w)), s = from || board(), n = { ...s, id: uid(), name: `Artboard ${B.length + 1}`, x: r + 80, y: s.y }; change((d) => ({ ...d, boards: [...d.boards, n] }), { board: n.id }); return n; }
export function copyBoard() { const s = board(), n = addBoard(s), M = move(n.x - s.x, n.y - s.y), inside = S.doc.kids.filter((k) => { const b = worldBox(k); return b && b.x + b.w / 2 >= s.x && b.x + b.w / 2 <= s.x + s.w && b.y + b.h / 2 >= s.y && b.y + b.h / 2 <= s.y + s.h; }); set({ doc: { ...S.doc, kids: [...S.doc.kids, ...inside.map((k) => transform(clone(k), M))] } }); }
export const editBoard = (id, p, key) => change((d) => ({ ...d, boards: d.boards.map((b) => (b.id === id ? { ...b, ...p } : b)) }), { key });
export const removeBoard = (id) => { if (S.doc.boards.length < 2) return toast('A design needs at least one artboard'); change((d) => ({ ...d, boards: d.boards.filter((b) => b.id !== id) }), { board: null }); };

// ---- Layers panel
export function moveLayer(id, target, where) {
  if (id === target || pathTo(S.doc.kids, target)?.some((n) => n.id === id)) return;
  const n = node(id); if (!n) return;
  change((d) => { const kids = mapIds(d.kids, new Set([id]), () => null); if (!find(kids, target)) return d; return { ...d, kids: mapIds(kids, new Set([target]), (t) => (where === 'above' ? [t, n] : where === 'in' && t.ch ? { ...t, ch: [...t.ch, n] } : [n, t])) }; });
}
export const lockSel = () => { editNodes(S.sel, (n) => ({ ...n, lock: true })); set({ sel: [], keys: [] }); toast('Locked. Unlock it in Layers.'); };
export const hideSel = () => { editNodes(S.sel, (n) => ({ ...n, hide: true })); set({ sel: [], keys: [] }); toast('Hidden. Show it again in Layers.'); };
export const unlockAll = () => { const go = (k) => k.map((n) => ({ ...n, lock: false, hide: false, ...(n.ch && { ch: go(n.ch) }) })); change((d) => ({ ...d, kids: go(d.kids) })); };
export { siblings, boxOf };

// ---- Used by the Advanced interface, and Effects in both
const FX = { shadow: { k: 'shadow', x: 8, y: 8, b: 12, c: '#000000', o: 0.4 }, inner: { k: 'inner', x: 4, y: 4, b: 10, c: '#000000', o: 0.5 }, glow: { k: 'glow', b: 24, c: '#ffd91a', o: 0.9 }, blur: { k: 'blur', b: 10 } };
export const addFx = (f) => { editNodes(S.sel, (n) => ({ ...n, fx: [...(n.fx || []), { ...FX[f.k], ...f }] })); emit('effect'); };
export const setFx = (i, p, key) => editNodes(S.sel, (n) => (n.fx?.[i] ? { ...n, fx: n.fx.map((f, j) => (j === i ? { ...f, ...p } : f)) } : n), { key: key ? key + S.sel.join() : null });
export const dropFx = (i) => editNodes(S.sel, (n) => ({ ...n, fx: (n.fx || []).filter((_, j) => j !== i) }));
export const typeCase = (how) => { const f = { up: (t) => t.toUpperCase(), low: (t) => t.toLowerCase(), title: (t) => t.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()) }[how], go = (n) => (n.type === 'group' ? { ...n, ch: n.ch.map(go) } : n.type === 'text' ? { ...n, text: f(n.text), upper: false } : n); editNodes(S.sel, go); };
export const invertSel = () => { const k = S.enter ? node(S.enter)?.ch || [] : S.doc.kids, on = ids(); set({ sel: k.filter((n) => !n.lock && !n.hide && !on.has(n.id)).map((n) => n.id), keys: [] }); };
export { transform, addNodes };
