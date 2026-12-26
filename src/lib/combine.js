// Combining shapes, offsetting and tidying paths. Uses Paper.js, which only loads when first needed.
import { ID, mapSubs, pt, subsToD, uid } from './geo.js';
import { leaves, shape, norm } from './nodes.js';

let P, ready;
export const loadPaper = () => (ready ||= Promise.all([import('paper'), import('paperjs-offset')]).then(([a, o]) => {
  P = a.default ?? a; P.setup(new P.Size(10, 10)); P.settings.insertItems = false; P.offset = o.offset; P.offsetStroke = o.offsetStroke; return P;
}));

export const toItem = (subs, rule = 'nonzero', close = true) => {
  const it = new P.CompoundPath({ pathData: subsToD(close ? subs.map((s) => (s.pts.length > 2 ? { ...s, closed: true } : s)) : subs), insert: false });
  it.fillRule = rule; return it;
};
export const fromItem = (it) => {
  const list = it.className === 'Group' ? it.children.flatMap((c) => c.children || [c]) : it.children || [it];
  return list.filter((p) => p.segments?.length > 1).map((p) => ({
    closed: p.closed,
    pts: p.segments.map((s) => { const { x, y } = s.point, a = s.handleIn, b = s.handleOut, smooth = !a.isZero() && !b.isZero() && a.isCollinear(b); return { ...pt(x, y, a.isZero() ? null : { x: x + a.x, y: y + a.y }, b.isZero() ? null : { x: x + b.x, y: y + b.y }), ...(smooth && { smooth }) }; }),
  }));
};
// One solid outline for an object or a whole group, in canvas coordinates
export function solid(n) {
  let out = null;
  for (const l of leaves([n])) {
    if (l.type === 'image') continue;
    const s = shape(l); if (!s) continue;
    const it = toItem(mapSubs(s.subs, l.m), l.rule);
    out = out ? out.unite(it, { insert: false }) : it.unite(undefined, { insert: false });
  }
  return out;
}
const styled = (from, subs, name) => {
  const l = leaves([from]).at(-1), { fill, stroke, sw, cap, join, dash, gap, op, blend } = l;
  return norm({ id: uid(), type: 'path', name, m: ID, fill, stroke, sw, cap, join, dash, gap, op, blend, subs });
};
const empty = (it) => !it || it.isEmpty() || Math.abs(it.area) < 0.01;

export async function pathfinder(op, nodes) {
  await loadPaper();
  const items = nodes.map((n) => [n, solid(n)]).filter(([, i]) => i);
  if (items.length < 2) return null;
  const no = { insert: false };
  if (op === 'divide') return regions(nodes).map((r) => styled(r.from, fromItem(r.item), 'Piece'));
  let acc = items[0][1];
  for (const [, it] of items.slice(1)) acc = op === 'unite' ? acc.unite(it, no) : op === 'minus' ? acc.subtract(it, no) : op === 'intersect' ? acc.intersect(it, no) : acc.exclude(it, no);
  if (empty(acc)) return [];
  const from = op === 'minus' ? items[0][0] : items.at(-1)[0];
  return [styled(from, fromItem(acc), { unite: 'United shape', minus: 'Cut shape', intersect: 'Intersection', exclude: 'Excluded shape' }[op])];
}
// Split overlapping shapes into every separate piece
export function regions(nodes) {
  const no = { insert: false }; let out = [];
  for (const n of nodes) {
    const it = solid(n); if (!it) continue;
    let rest = it; const next = [];
    for (const r of out) {
      const both = r.item.intersect(it, no);
      if (empty(both)) { next.push(r); continue; }
      const less = r.item.subtract(it, no);
      if (!empty(less)) next.push({ ...r, item: less });
      next.push({ item: both, from: n }); rest = rest.subtract(r.item, no);
    }
    if (!empty(rest)) next.push({ item: rest, from: n });
    out = next;
  }
  return out.flatMap((r) => islands(r.item).map((item) => ({ item, from: r.from, d: item.pathData })));
}
// Pieces that do not touch become their own shapes, holes stay with their outline
function islands(it) {
  if (!it.children || it.children.length < 2) return [it];
  const ps = it.children.map((c) => c.clone({ insert: false })).filter((c) => Math.abs(c.area) > 0.01).sort((a, b) => Math.abs(b.area) - Math.abs(a.area)), outs = [];
  for (const p of ps) {
    const inside = p.getInteriorPoint(), host = outs.filter((o) => o[0].contains(inside)).at(-1);
    if (host && p.clockwise !== host[0].clockwise) host.push(p); else outs.push([p]);
  }
  return outs.map((g) => (g.length === 1 ? g[0] : new P.CompoundPath({ children: g, insert: false })));
}
// Shape Builder: join the chosen pieces, or remove them
export function build(nodes, chosen, remove) {
  const no = { insert: false };
  let u = chosen[0].item; for (const c of chosen.slice(1)) u = u.unite(c.item, no);
  const keep = [];
  for (const n of nodes) { const it = solid(n); if (!it) { keep.push(n); continue; } const left = it.subtract(u, no); if (!empty(left)) for (const i of islands(left)) keep.push(styled(n, fromItem(i), 'Shape')); }
  if (!remove) keep.push(styled(chosen[0].from, fromItem(u), 'Built shape'));
  return keep;
}
export async function offsetNode(n, d, join = 'round') {
  await loadPaper(); const it = solid(n); if (!it) return null;
  const o = P.offset(it, d, { join, insert: false }); const u = o.unite(undefined, { insert: false });
  return empty(u) ? null : styled(n, fromItem(u), 'Offset path');
}
export async function strokeToShape(n) {
  await loadPaper();
  if (!n.stroke || !shape(n)) return null;
  const world = mapSubs(shape(n).subs, n.m); let all = null;
  for (const s of world) {
    const p = new P.Path({ pathData: subsToD([s]), insert: false }); p.closed = s.closed;
    const o = P.offsetStroke(p, n.sw / 2, { join: n.join, cap: n.cap === 'round' ? 'round' : 'butt', insert: false }).unite(undefined, { insert: false });
    all = all ? all.unite(o, { insert: false }) : o;
  }
  if (empty(all)) return null;
  return norm({ ...styled(n, fromItem(all), 'Outlined stroke'), fill: n.stroke, stroke: null });
}
// Freehand drawing: turn many points into a few smooth ones
export async function smoothen(points, tol) {
  await loadPaper(); const p = new P.Path({ segments: points.map((q) => [q.x, q.y]), insert: false }); p.simplify(tol); return fromItem(p);
}
export async function simplify(n, tol) {
  await loadPaper();
  const subs = shape(n).subs.map((s) => { const p = new P.Path({ pathData: subsToD([s]), insert: false }); p.simplify(tol); const r = fromItem(p)[0]; return r ? { ...r, closed: s.closed } : s; });
  return { ...n, subs };
}
export async function parseD(d) { await loadPaper(); return fromItem(new P.CompoundPath({ pathData: d, insert: false })); }

// ---- Advanced: more ways to cut and combine
export const styleOf = (from, subs, name) => styled(from, subs, name);
const NO = { insert: false };
export async function pathfinderMore(op, nodes) {
  await loadPaper(); const items = nodes.map((n) => [n, solid(n)]).filter(([, i]) => i); if (items.length < 2) return null; const piece = (n, it, name) => (empty(it) ? [] : [styled(n, fromItem(it), name)]);
  if (op === 'minusback') { let acc = items.at(-1)[1]; for (const [, it] of items.slice(0, -1)) acc = acc.subtract(it, NO); return piece(items.at(-1)[0], acc, 'Cut shape'); }
  if (op === 'crop') { const top = items.at(-1)[1]; return items.slice(0, -1).flatMap(([n, it], i, all) => { let a = it.intersect(top, NO); for (const [, o] of all.slice(i + 1)) a = a.subtract(o, NO); return piece(n, a, 'Cropped piece'); }); }
  let out = items.map(([n, it], i) => { let a = it; for (const [, o] of items.slice(i + 1)) a = a.subtract(o, NO); return [n, a]; }).filter(([, a]) => !empty(a)); // trim: hidden parts go
  if (op === 'merge') { const by = new Map(); for (const [n, a] of out) { const k = JSON.stringify(leaves([n]).at(-1).fill); if (by.has(k)) by.get(k)[1] = by.get(k)[1].unite(a, NO); else by.set(k, [n, a]); } out = [...by.values()]; }
  return out.flatMap(([n, a]) => piece({ ...leaves([n]).at(-1), stroke: null }, a, 'Trimmed piece'));
}
export async function sweep(points, size, tol) { // the area covered by a round brush
  await loadPaper(); if (points.length < 2) return new P.CompoundPath({ children: [new P.Path.Circle({ center: [points[0].x, points[0].y], radius: size / 2, insert: false })], insert: false });
  const p = new P.Path({ segments: points.map((q) => [q.x, q.y]), insert: false }); p.simplify(tol); return P.offsetStroke(p, size / 2, { join: 'round', cap: 'round', insert: false }).unite(undefined, NO);
}
const openPath = (n) => n.type === 'path' && !n.fill && n.subs.every((s) => !s.closed);
export function eraseFrom(n, area) { // null: untouched, []: all gone
  if (n.type === 'image') return null; if (n.type === 'group') { let hit = false; const ch = n.ch.flatMap((c) => { const r = eraseFrom(c, area); if (r === null) return [c]; hit = true; return r; }); return hit ? (ch.length ? [{ ...n, ch }] : []) : null; }
  const it = openPath(n) ? toItem(mapSubs(shape(n).subs, n.m), 'nonzero', false) : solid(n); if (!it || !it.bounds.intersects(area.bounds)) return null;
  if (openPath(n)) { const bits = it.children.flatMap((c) => { const r = c.subtract(area, { insert: false, trace: false }); return r.children || [r]; }).filter((c) => c.segments?.length > 1); return bits.map((b) => norm({ ...n, id: uid(), m: ID, subs: fromItem(b) })); }
  const both = it.intersect(area, NO); if (empty(both)) return null; const left = it.subtract(area, NO); return empty(left) ? [] : [{ ...styled(n, fromItem(left), n.name || 'Shape'), id: n.id, fx: n.fx }];
}
export async function knife(n, pts) { // cut along a drawn line
  await loadPaper(); const it = n.type === 'group' || n.type === 'image' ? null : solid(n); if (!it) return null; const a = pts[0], b = pts.at(-1), a1 = pts[Math.min(3, pts.length - 1)], b1 = pts[Math.max(0, pts.length - 4)], F = 1e5;
  const u = (p, q) => { const l = Math.hypot(q.x - p.x, q.y - p.y) || 1; return { x: (q.x - p.x) / l, y: (q.y - p.y) / l }; }, d0 = u(a1, a), d1 = u(b1, b), d = u(a, b), S0 = [a.x + d0.x * F, a.y + d0.y * F], S1 = [b.x + d1.x * F, b.y + d1.y * F], nx = -d.y * F * 2, ny = d.x * F * 2;
  const side = new P.Path({ segments: [S0, ...pts.map((p) => [p.x, p.y]), S1, [S1[0] + nx, S1[1] + ny], [S0[0] + nx, S0[1] + ny]], closed: true, insert: false }), A = it.intersect(side, NO), B = it.subtract(side, NO); if (empty(A) || empty(B)) return null;
  return [A, B].flatMap((x) => islands(x)).map((x) => styled(n, fromItem(x), 'Cut piece'));
}
