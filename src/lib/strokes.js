// The drawn parts of a shape: its fill, its stroke, arrowheads and strokes that change width.
// The canvas, SVG, PDF and picture exports all use these parts, so they always match.
import { bez, dist, pt, segments, subsToD } from './geo.js';

export const WIDTHS = [['', 'Even'], ['taper', 'Thin at both ends'], ['out', 'Thin at the end'], ['in', 'Thin at the start'], ['bulge', 'Thick in the middle'], ['pen', 'Calligraphy pen']];
export const ARROWS = [['', 'None'], ['arrow', 'Arrow'], ['open', 'Open arrow'], ['dot', 'Dot'], ['square', 'Square'], ['bar', 'Bar']];
const wide = { taper: (t) => Math.sin(Math.PI * t), out: (t) => 1 - t, in: (t) => t, bulge: (t) => 0.35 + 0.65 * Math.sin(Math.PI * t) };

export function flatten(s, step = 0) { // a run of points along a sub, each with its distance so far
  const out = []; let L = 0;
  for (const [a, b, c, d] of segments(s)) {
    const curved = b !== a || c !== d, len = dist(a, b) + dist(b, c) + dist(c, d), n = curved ? Math.max(8, Math.min(64, Math.ceil(len / 6))) : step ? Math.max(1, Math.ceil(len / step)) : 1;
    for (let k = out.length ? 1 : 0; k <= n; k++) { const t = k / n, p = curved ? { x: bez(a.x, b.x, c.x, d.x, t), y: bez(a.y, b.y, c.y, d.y, t) } : { x: a.x + (d.x - a.x) * t, y: a.y + (d.y - a.y) * t }; if (out.length) L += dist(out.at(-1), p); if (!out.length || dist(out.at(-1), p) > 1e-6) out.push({ ...p, L }); }
  }
  return out;
}
function ribbon(s, sw, kind) {
  const P = flatten(s, Math.max(2, sw / 2)), n = P.length; if (n < 2) return null; const total = P.at(-1).L || 1, A = [], B = [];
  P.forEach((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], l = dist(a, b) || 1, nx = -(b.y - a.y) / l, ny = (b.x - a.x) / l;
    if (kind === 'pen') { const h = sw / 2, c = Math.SQRT1_2, dx = c * h, dy = -c * h, side = nx * dx + ny * dy >= 0 ? 1 : -1, m = sw * 0.09; A.push(pt(p.x + dx * side + nx * m, p.y + dy * side + ny * m)); B.push(pt(p.x - dx * side - nx * m, p.y - dy * side - ny * m)); }
    else { const w = (sw / 2) * Math.max(0.02, wide[kind](p.L / total)); A.push(pt(p.x + nx * w, p.y + ny * w)); B.push(pt(p.x - nx * w, p.y - ny * w)); } });
  return { closed: true, pts: [...A, ...B.reverse()] };
}
function head(kind, p, from, sw) {
  const a = Math.atan2(p.y - from.y, p.x - from.x), s = Math.max(sw * 1.6, 2), T = (x, y) => pt(p.x + Math.cos(a) * x - Math.sin(a) * y, p.y + Math.sin(a) * x + Math.cos(a) * y);
  if (kind === 'arrow') return [{ closed: true, pts: [T(-s * 0.2, -s), T(s * 1.7, 0), T(-s * 0.2, s)] }];
  if (kind === 'open') { const w = sw / 2; return [{ closed: true, pts: [T(-s, -s - w), T(-s + w * 1.6, -s - w), T(s * 0.6, 0), T(-s + w * 1.6, s + w), T(-s, s + w), T(-s * 0.1, 0)] }]; }
  if (kind === 'square') return [{ closed: true, pts: [T(-s * 0.8, -s * 0.8), T(s * 0.8, -s * 0.8), T(s * 0.8, s * 0.8), T(-s * 0.8, s * 0.8)] }];
  if (kind === 'bar') return [{ closed: true, pts: [T(-sw / 2, -s * 1.2), T(sw / 2, -s * 1.2), T(sw / 2, s * 1.2), T(-sw / 2, s * 1.2)] }];
  const k = s * 0.5523, q = (x, y, ix, iy) => { const c = T(x, y), i = T(x - ix, y - iy), o = T(x + ix, y + iy); return pt(c.x, c.y, i, o); };
  return [{ closed: true, pts: [q(0, -s, k, 0), q(s, 0, 0, k), q(0, s, -k, 0), q(-s, 0, 0, -k)] }];
}
const cache = new WeakMap();
// Parts in drawing order: { d, subs, paint, stroke?, width, side? }
export function parts(n, s) {
  if (cache.has(n)) return cache.get(n);
  const out = [];
  if (n.fill) out.push({ d: s.d, subs: s.subs, paint: 'fill' });
  if (n.stroke && n.sw > 0) {
    if (n.prof) { const subs = s.subs.map((q) => ribbon(q, n.sw, n.prof)).filter(Boolean); out.push({ d: subsToD(subs), subs, paint: 'stroke' }); }
    else { const side = n.pos && n.pos !== 'center' && s.subs.every((q) => q.closed) ? n.pos : null; out.push({ d: s.d, subs: s.subs, paint: 'stroke', stroke: true, width: side ? n.sw * 2 : n.sw, side }); }
    if (n.a1 || n.a2) { const subs = s.subs.filter((q) => !q.closed && q.pts.length > 1).flatMap((q) => { const P = flatten(q); if (P.length < 2) return []; const near = (i, j) => P[Math.min(P.length - 1, Math.max(0, j))]; return [...(n.a1 ? head(n.a1, P[0], near(0, 1), n.sw) : []), ...(n.a2 ? head(n.a2, P.at(-1), near(0, P.length - 2), n.sw) : [])]; }); if (subs.length) out.push({ d: subsToD(subs), subs, paint: 'stroke' }); }
  }
  cache.set(n, out); return out;
}
// A very big box around everything, used to paint only outside a shape
export const OUTSIDE = 'M-99999 -99999H99999V99999H-99999Z';
