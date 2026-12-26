// One small store for the whole app, plus undo and redo.
import { useSyncExternalStore } from 'react';
import { uid } from './geo.js';
import { STYLE, TYPE, find, mapIds, pathTo } from './nodes.js';
import { onFont } from './fonts.js';

export const newDoc = (name, w, h, bg = '#ffffff', unit = 'px') => ({ v: 1, id: uid() + uid(), name, unit, boards: [{ id: uid(), name: 'Artboard 1', x: 0, y: 0, w, h, bg }], kids: [], guides: { x: [], y: [] } });

export let S = {
  screen: 'home', doc: newDoc('Untitled', 1000, 1000), sel: [], enter: null, board: null,
  tool: 'select', keys: [], view: { x: 0, y: 0, z: 1 }, size: { w: 800, h: 600 },
  style: { ...STYLE }, type: { ...TYPE }, poly: { n: 6 }, star: { n: 5, ratio: 0.45 }, target: 'fill',
  edit: null, past: [], future: [], fonts: 0, ev: {}, last: null, saved: 'saved',
  snap: true, grid: false, outline: false, names: false, scaleLook: true, clip: [], shift: false, alt: false,
  tab: 'design', sheet: false, lesson: null, dialog: null, toast: null, menu: null,
  level: null, proof: null, plates: null, pivot: null, brush: { size: 20, prof: 'taper' }, spiral: { turns: 4, decay: 0.8 }, lines: { cols: 4, rows: 4 }, float: null,
};
try { S.level = localStorage.getItem('vl-level'); } catch { /* private window */ }
export const setLevel = (level) => { try { localStorage.setItem('vl-level', level); } catch { /* not kept */ } set({ level, ...(level === 'simple' && S.tab === 'print' && { tab: 'design' }), tool: 'select' }); };
const subs = new Set();
export const set = (p) => { S = { ...S, ...(typeof p === 'function' ? p(S) : p) }; subs.forEach((f) => f()); };
export const use = (pick) => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => pick(S));
export const watch = (f) => { subs.add(f); return () => subs.delete(f); };
onFont(() => set({ fonts: S.fonts + 1 }));

// Lessons listen to these to know when a step has been done
export const emit = (name) => set({ ev: { ...S.ev, [name]: (S.ev[name] || 0) + 1 } });
let timer; export const toast = (text) => { set({ toast: text }); clearTimeout(timer); timer = setTimeout(() => set({ toast: null }), 4200); };

// ---- History. push() records the current drawing before a change.
let lastKey = null, lastAt = 0;
export function push(before = S.doc, key = null) {
  const now = Date.now();
  if (key && key === lastKey && now - lastAt < 900) { lastAt = now; return; }
  lastKey = key; lastAt = now;
  set({ past: [...S.past.slice(-149), before], future: [] });
}
export function change(fn, { key = null, ...extra } = {}) {
  const doc = typeof fn === 'function' ? fn(S.doc) : fn;
  if (doc === S.doc) { if (Object.keys(extra).length) set(extra); return; }
  push(S.doc, key); set({ doc, ...extra });
}
const tidy = (doc) => ({ doc, sel: S.sel.filter((id) => find(doc.kids, id)), keys: [], edit: null, enter: S.enter && find(doc.kids, S.enter) ? S.enter : null });
export function undo() { if (!S.past.length) return; lastKey = null; const d = S.past.at(-1); set({ past: S.past.slice(0, -1), future: [S.doc, ...S.future], ...tidy(d) }); emit('undo'); }
export function redo() { if (!S.future.length) return; lastKey = null; const d = S.future[0]; set({ future: S.future.slice(1), past: [...S.past, S.doc], ...tidy(d) }); }

// ---- Reading and changing objects
export const node = (id) => find(S.doc.kids, id);
let selCache = {};
export const selected = (s = S) => { if (selCache.d === s.doc && selCache.s === s.sel) return selCache.r; const r = s.sel.map((id) => find(s.doc.kids, id)).filter(Boolean); selCache = { d: s.doc, s: s.sel, r }; return r; };
export const withKids = (kids) => (d) => (kids === d.kids ? d : { ...d, kids });
export const editNodes = (ids, fn, opt) => { const s = new Set(ids); change((d) => withKids(mapIds(d.kids, s, fn))(d), opt); };
export const liveNodes = (base, ids, fn) => { const s = new Set(ids); set({ doc: { ...base, kids: mapIds(base.kids, s, fn) } }); };
// New objects go on top, or inside the group that is open
export const addNodes = (nodes, extra) => change((d) => {
  const e = S.enter && find(d.kids, S.enter);
  return { ...d, kids: e ? mapIds(d.kids, new Set([e.id]), (g) => ({ ...g, ch: g.clip ? [...nodes, ...g.ch] : [...g.ch, ...nodes] })) : [...d.kids, ...nodes] };
}, { sel: nodes.map((n) => n.id), keys: [], ...extra });
export const board = (s = S) => s.doc.boards.find((b) => b.id === s.board) || s.doc.boards[0];
export const topId = (id) => { const t = pathTo(S.doc.kids, id); if (!t) return null; if (S.enter) { const k = t.findIndex((n) => n.id === S.enter); if (k >= 0 && t[k + 1]) return t[k + 1].id; } return t[0].id; };
export const canEdit = (id) => { const t = pathTo(S.doc.kids, id); return t && !t.some((n) => n.lock || n.hide); };

// ---- View
export const toWorld = (x, y) => ({ x: (x - S.view.x) / S.view.z, y: (y - S.view.y) / S.view.z });
export function zoomTo(z, cx = S.size.w / 2, cy = S.size.h / 2) {
  const n = Math.min(64, Math.max(0.03, z)), v = S.view, k = n / v.z;
  set({ view: { z: n, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k } });
}
export function fit(box = board(), pad = 48) {
  const { w, h } = S.size, p = Math.min(pad, w * 0.08), z = Math.min((w - 2 * p) / Math.max(box.w, 1), (h - 2 * p) / Math.max(box.h, 1), 24);
  set({ view: { z, x: (w - box.w * z) / 2 - box.x * z, y: (h - box.h * z) / 2 - box.y * z } });
}
