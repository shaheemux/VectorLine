// Everything on the canvas is a node: rect, ellipse, poly, path, text, image or group.
import { ID, mul, ap, boxOf, union, corners, pt, subsToD, subsBox, mapSubs, roundPoly, uid, det } from './geo.js';
import { layout } from './fonts.js';

export const INK = '#111111';
export const STYLE = { fill: '#2b3cff', stroke: null, sw: 4, cap: 'butt', join: 'miter', dash: 0, gap: 0, op: 1, blend: 'normal' };
export const TYPE = { font: 'poppins', weight: 700, size: 64, lead: 1.15, track: 0, align: 'left', slant: 0, upper: false, curve: 0 };
export const make = (type, props) => ({ id: uid(), type, m: ID, ...STYLE, ...props });
export const LABEL = { rect: 'Rectangle', ellipse: 'Ellipse', poly: 'Polygon', path: 'Path', text: 'Text', image: 'Image', group: 'Group' };
export const nameOf = (n) => n.name || (n.type === 'text' ? n.text.split('\n')[0].slice(0, 30) || 'Text' : n.type === 'group' && n.clip ? 'Clipping mask' : n.type === 'poly' && n.star ? 'Star' : n.type === 'path' && n.subs.length === 1 && n.subs[0].pts.length === 2 ? 'Line' : LABEL[n.type]);

export function polyPoints(n) {
  const c = n.star ? n.n * 2 : n.n, raw = [];
  for (let k = 0; k < c; k++) { const a = (k / c) * Math.PI * 2 - Math.PI / 2, r = n.star && k % 2 ? n.ratio : 1; raw.push({ x: Math.cos(a) * r, y: Math.sin(a) * r }); }
  const b = boxOf(raw);
  return raw.map((p) => ({ x: ((p.x - b.x) / b.w) * n.w, y: ((p.y - b.y) / b.h) * n.h }));
}
export function polyAspect(n) { // natural width and height for a circle of diameter 1
  const c = n.star ? n.n * 2 : n.n, raw = [];
  for (let k = 0; k < c; k++) { const a = (k / c) * Math.PI * 2 - Math.PI / 2, r = n.star && k % 2 ? n.ratio : 1; raw.push({ x: Math.cos(a) * r, y: Math.sin(a) * r }); }
  const b = boxOf(raw); return { w: b.w / 2, h: b.h / 2 };
}
function cmdsToSubs(cmds) {
  const subs = []; let s = null, last = null;
  for (const c of cmds) {
    if (c.type === 'M') { s = { closed: true, pts: [pt(c.x, c.y)] }; subs.push(s); }
    else if (c.type === 'L') s.pts.push(pt(c.x, c.y));
    else if (c.type === 'C') { last.o = { x: c.x1, y: c.y1 }; s.pts.push(pt(c.x, c.y, { x: c.x2, y: c.y2 })); }
    else if (c.type === 'Q') { last.o = { x: last.x + (2 / 3) * (c.x1 - last.x), y: last.y + (2 / 3) * (c.y1 - last.y) }; s.pts.push(pt(c.x, c.y, { x: c.x + (2 / 3) * (c.x1 - c.x), y: c.y + (2 / 3) * (c.y1 - c.y) })); }
    if (s) last = s.pts.at(-1);
  }
  for (const q of subs) { const a = q.pts[0], z = q.pts.at(-1); if (q.pts.length > 1 && Math.hypot(a.x - z.x, a.y - z.y) < 0.01) { a.i = z.i; q.pts.pop(); } }
  return subs.filter((q) => q.pts.length > 1);
}

const cache = new WeakMap();
const K = 0.5522847498;
// Shape data for a node, in its own coordinates: { subs, d, box }. Null for text whose font is still loading.
export function shape(n) {
  if (cache.has(n)) return cache.get(n);
  let subs, box;
  const { w, h } = n;
  if (n.type === 'rect') { subs = roundPoly([{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }], n.r || 0); box = { x: 0, y: 0, w, h }; }
  else if (n.type === 'ellipse') {
    const a = w / 2, b = h / 2, p = (x, y, ix, iy) => ({ ...pt(x, y, { x: x - ix, y: y - iy }, { x: x + ix, y: y + iy }), smooth: true });
    subs = [{ closed: true, pts: [p(a, 0, a * K, 0), p(w, b, 0, b * K), p(a, h, -a * K, 0), p(0, b, 0, -b * K)] }]; box = { x: 0, y: 0, w, h };
  } else if (n.type === 'poly') { subs = roundPoly(polyPoints(n), n.r || 0); box = { x: 0, y: 0, w, h }; }
  else if (n.type === 'image') { subs = [{ closed: true, pts: corners({ x: 0, y: 0, w, h }).map((p) => pt(p.x, p.y)) }]; box = { x: 0, y: 0, w, h }; }
  else if (n.type === 'path') { subs = n.subs; box = subsBox(subs); }
  else if (n.type === 'text') {
    const l = layout(n); if (!l) return null;
    subs = cmdsToSubs(l.cmds); box = l.curved && subs.length ? subsBox(subs) : l.box;
  } else return null;
  const out = { subs, d: subsToD(subs), box };
  cache.set(n, out); return out;
}
const wcache = new WeakMap();
export function worldBox(n) {
  if (wcache.has(n)) return wcache.get(n);
  let b;
  if (n.type === 'group') b = n.clip && n.ch.length ? worldBox(n.ch.at(-1)) : union(n.ch.map(worldBox));
  else {
    const s = shape(n); if (!s) return { x: n.m[4], y: n.m[5] - (n.size || 0), w: 10, h: n.size || 10 };
    const axis = Math.abs(n.m[1]) < 1e-9 && Math.abs(n.m[2]) < 1e-9;
    b = n.type === 'text' || axis ? boxOf(corners(s.box).map((p) => ap(n.m, p.x, p.y))) : subsBox(mapSubs(s.subs, n.m));
  }
  if (n.type !== 'group' || !hasPendingText(n)) wcache.set(n, b);
  return b;
}
const hasPendingText = (n) => (n.type === 'group' ? n.ch.some(hasPendingText) : n.type === 'text' && !shape(n));
const fxPad = (n) => Math.max(0, ...(n.fx || []).filter((f) => !f.off && f.k !== 'inner').map((f) => f.b * 1.6 + Math.max(Math.abs(f.x || 0), Math.abs(f.y || 0))));
export const strokePad = (n) => fxPad(n) + (n.type === 'group' ? Math.max(0, ...n.ch.map(strokePad)) : n.stroke && n.sw ? (n.pos === 'inside' ? 0 : (n.pos === 'outside' ? n.sw : n.sw / 2) * (n.join === 'miter' && n.type !== 'ellipse' ? (n.type === 'path' || n.type === 'poly' ? 2.2 : 1.42) : 1)) + (n.a1 || n.a2 ? n.sw * 3 : 0) : 0);
export const visualBox = (n) => { const b = worldBox(n), p = strokePad(n); return b && { x: b.x - p, y: b.y - p, w: b.w + 2 * p, h: b.h + 2 * p }; };

// The selection frame: a matrix that turns the unit square into the box you see
export function frame(nodes) {
  if (nodes.length === 1 && nodes[0].type !== 'group') {
    const n = nodes[0], s = shape(n), b = s ? s.box : { x: 0, y: -n.size, w: 10, h: n.size };
    return { B: mul(n.m, [b.w || 1e-6, 0, 0, b.h || 1e-6, b.x, b.y]), w: b.w * Math.hypot(n.m[0], n.m[1]), h: b.h * Math.hypot(n.m[2], n.m[3]) };
  }
  const b = union(nodes.map(worldBox)); if (!b) return null;
  return { B: [b.w || 1e-6, 0, 0, b.h || 1e-6, b.x, b.y], w: b.w, h: b.h };
}

// Turn any shape into a freely editable path
export function toPath(n) {
  if (n.type === 'path' || n.type === 'image') return n;
  if (n.type === 'group') return { ...n, ch: n.ch.map(toPath) };
  const s = shape(n); if (!s) return n;
  const { w, h, r, n: _n, star, ratio, text, font, weight, size, lead, track, align, slant, upper, curve, on, off, lift, ...rest } = n;
  return norm({ ...rest, type: 'path', name: nameOf(n), subs: s.subs });
}
export const worldSubs = (n) => mapSubs(shape(n)?.subs || [], n.m);

// Fold scale out of the matrix and into the shape, so sizes and stroke widths stay honest
export function norm(n) {
  const [a, b, c, d, e, f] = n.m, th = Math.atan2(b, a), cs = Math.cos(th), sn = Math.sin(th);
  const sx = Math.hypot(a, b), k = cs * c + sn * d, sy = -sn * c + cs * d;
  const R = [cs, sn, -sn, cs, e, f], near = (x, y) => Math.abs(x - y) < 1e-9;
  if (near(sx, 1) && near(k, 0) && (near(sy, 1) || (near(sy, -1) && n.type !== 'path'))) return n;
  if (n.type === 'path') return { ...n, m: R, subs: mapSubs(n.subs, [sx, 0, k, sy, 0, 0]) };
  if (Math.abs(k) > 1e-6 * (Math.abs(sy) + 1)) return norm({ ...toPath({ ...n, m: ID }), id: n.id, name: n.name, m: n.m });
  const g = Math.sign(sy) || 1;
  return { ...n, m: [cs, sn, -sn * g, cs * g, e, f], w: n.w * sx, h: n.h * Math.abs(sy) };
}
export function transform(n, M, scaleLook = true) {
  if (n.type === 'group') return { ...n, ch: n.ch.map((c) => transform(c, M, scaleLook)) };
  const s = Math.sqrt(Math.abs(det(M))) || 1e-6, out = { ...n, m: mul(M, n.m) }, scaled = Math.abs(s - 1) > 1e-9;
  if (n.type === 'image') return out;
  if (scaled && scaleLook) { out.sw = n.sw * s; if (n.dash) { out.dash = n.dash * s; out.gap = n.gap * s; } if (n.r) out.r = n.r * s; if (n.fx) out.fx = n.fx.map((f) => ({ ...f, b: f.b * s, ...(f.x != null && { x: f.x * s, y: f.y * s }) })); }
  if (n.type === 'text') {
    if (scaled) { out.size = n.size * s; if (n.w) out.w = n.w * s; if (n.on) out.on = mapSubs([n.on], [s, 0, 0, s, 0, 0])[0]; if (n.lift) out.lift = n.lift * s; out.m = [out.m[0] / s, out.m[1] / s, out.m[2] / s, out.m[3] / s, out.m[4], out.m[5]]; }
    return out;
  }
  return norm(out);
}
export const clone = (n) => ({ ...n, id: uid(), ...(n.ch && { ch: n.ch.map(clone) }) });

// ---- Tree helpers
export function find(kids, id) { for (const n of kids) { if (n.id === id) return n; if (n.ch) { const f = find(n.ch, id); if (f) return f; } } return null; }
export function pathTo(kids, id, trail = []) { for (const n of kids) { if (n.id === id) return [...trail, n]; if (n.ch) { const f = pathTo(n.ch, id, [...trail, n]); if (f) return f; } } return null; }
export function mapIds(kids, ids, fn) {
  let hit = false;
  const out = kids.flatMap((n) => {
    if (ids.has(n.id)) { hit = true; const r = fn(n); return r == null ? [] : r; }
    if (n.ch) { const ch = mapIds(n.ch, ids, fn); if (ch !== n.ch) { hit = true; return ch.length ? [{ ...n, ch }] : []; } }
    return [n];
  });
  return hit ? out : kids;
}
export const leaves = (nodes) => nodes.flatMap((n) => (n.type === 'group' ? leaves(n.ch) : [n]));
export const siblings = (kids, id) => { const t = pathTo(kids, id); return t && t.length > 1 ? t.at(-2).ch : kids; };
