// Turns nodes into SVG. The canvas and the picture and SVG exports use this same code, so they always match.
import { mul, move, rotAt, scaleAt } from './geo.js';
import { shape, visualBox } from './nodes.js';
import { OUTSIDE, parts } from './strokes.js';
import { tint } from './colour.js';

const KEEP = new Set(['gradientUnits', 'gradientTransform', 'viewBox', 'preserveAspectRatio', 'clipPathUnits', 'patternUnits', 'patternTransform', 'filterUnits', 'stdDeviation']);
const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
export const str = (tag, attrs, ...ch) => {
  const a = Object.entries(attrs || {}).filter(([k, v]) => v != null && v !== false && k !== 'key' && !k.startsWith('data-')).map(([k, v]) => {
    if (k === 'style') return ` style="${esc(Object.entries(v).map(([p, q]) => `${p.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}:${q}`).join(';'))}"`;
    return ` ${KEEP.has(k) ? k : k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}="${esc(v)}"`;
  }).join('');
  const inner = ch.flat(9).filter((c) => c != null && c !== false).join('');
  return inner ? `<${tag}${a}>${inner}</${tag}>` : `<${tag}${a}/>`;
};
export const isGrad = (p) => !!p && typeof p === 'object' && p.t !== 'pat';
export const isPat = (p) => p?.t === 'pat';
export const cssPaint = (p) => !p ? 'none' : isPat(p) ? `url("data:image/svg+xml,${encodeURIComponent(tileSvg(p))}") 0 0 / 22px` : !isGrad(p) ? p : p.t === 'rad'
  ? `radial-gradient(circle, ${p.s.map(css).join(',')})` : `linear-gradient(${p.a + 90}deg, ${p.s.map(css).join(',')})`;
const css = (s) => `${s.c}${Math.round((s.a ?? 1) * 255).toString(16).padStart(2, '0')} ${s.o * 100}%`;
export const tileSvg = (p) => svgFor(p.tile.kids, { x: 0, y: 0, w: p.tile.w, h: p.tile.h }, { bg: p.tile.bg });

// Where a gradient starts and ends, in the shape's own coordinates
export function gradLine(p, box) {
  if (p.v) return [box.x + p.v[0] * box.w, box.y + p.v[1] * box.h, box.x + p.v[2] * box.w, box.y + p.v[3] * box.h];
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  if (p.t === 'rad') return [cx, cy, cx + Math.max(1, Math.hypot(box.w, box.h) / 2), cy];
  const r = (p.a * Math.PI) / 180, l = (Math.abs(Math.cos(r)) * box.w + Math.abs(Math.sin(r)) * box.h) / 2 || 1, dx = Math.cos(r) * l, dy = Math.sin(r) * l;
  return [cx - dx, cy - dy, cx + dx, cy + dy];
}
export const patMatrix = (p, box) => mul(move(box.x, box.y), mul(rotAt(p.a || 0), scaleAt(p.k || 1, p.k || 1)));
function paint(h, p, id, box, T, pre) {
  if (!p) return ['none', null];
  if (isPat(p)) return [`url(#${id})`, h('pattern', { key: id, id, patternUnits: 'userSpaceOnUse', width: p.tile.w, height: p.tile.h, patternTransform: mat(patMatrix(p, box)) }, p.tile.bg && h('rect', { key: 'b', width: p.tile.w, height: p.tile.h, fill: T(p.tile.bg) }), p.tile.kids.map((n) => { const go = (c) => h('g', { key: c.id }, draw(c, h, go, `${pre}${id}-`)); return go(n); }))];
  if (!isGrad(p)) return [T(p), null];
  const stops = p.s.map((s, i) => h('stop', { key: i, offset: s.o, stopColor: T(s.c), stopOpacity: s.a ?? 1 })), [x1, y1, x2, y2] = gradLine(p, box);
  if (p.t === 'rad') return [`url(#${id})`, h('radialGradient', { key: id, id, gradientUnits: 'userSpaceOnUse', cx: x1, cy: y1, r: Math.max(0.01, Math.hypot(x2 - x1, y2 - y1)) }, stops)];
  return [`url(#${id})`, h('linearGradient', { key: id, id, gradientUnits: 'userSpaceOnUse', x1, y1, x2, y2 }, stops)];
}
export const mat = (m) => `matrix(${m.map((v) => Math.round(v * 1e5) / 1e5).join(' ')})`;

// Shadows, glows and blur
function effects(h, n, el, pre, T) {
  const list = (n.fx || []).filter((f) => !f.off); if (!list.length || !el) return el;
  const b = visualBox(n); if (!b) return el; const id = `${pre}x-${n.id}`, under = [], over = []; let src = 'SourceGraphic', k = 0; const out = [];
  for (const f of list) {
    k++;
    if (f.k === 'blur') { out.push(h('feGaussianBlur', { key: k, in: src, stdDeviation: f.b / 2, result: `b${k}` })); src = `b${k}`; continue; }
    if (f.k === 'inner') out.push(h('feComponentTransfer', { key: `${k}i`, in: 'SourceAlpha', result: `i${k}` }, h('feFuncA', { type: 'table', tableValues: '1 0' })));
    out.push(h('feGaussianBlur', { key: `${k}a`, in: f.k === 'inner' ? `i${k}` : 'SourceAlpha', stdDeviation: f.b / 2, result: `a${k}` }), h('feOffset', { key: `${k}o`, in: `a${k}`, dx: f.k === 'glow' ? 0 : f.x, dy: f.k === 'glow' ? 0 : f.y, result: `o${k}` }), h('feFlood', { key: `${k}f`, floodColor: T(f.c), floodOpacity: f.o, result: `f${k}` }), h('feComposite', { key: `${k}c`, in: `f${k}`, in2: `o${k}`, operator: 'in', result: `s${k}` }));
    if (f.k === 'inner') { out.push(h('feComposite', { key: `${k}n`, in: `s${k}`, in2: 'SourceAlpha', operator: 'in', result: `n${k}` })); over.push(`n${k}`); } else { under.push(`s${k}`); if (f.k === 'glow') under.push(`s${k}`); }
  }
  return h('g', { filter: `url(#${id})` }, h('filter', { key: 'f', id, filterUnits: 'userSpaceOnUse', x: b.x, y: b.y, width: Math.max(b.w, 1), height: Math.max(b.h, 1), colorInterpolationFilters: 'sRGB' }, out, h('feMerge', { key: 'm' }, [...under, src, ...over].map((v, i) => h('feMergeNode', { key: i, in: v })))), h('g', { key: 'g' }, el));
}

// h makes an element, kid draws a child node. The canvas (no prefix) shows print colours when that is switched on.
export function draw(n, h, kid, pre = '') {
  if (n.hide) return null;
  const T = pre ? (c) => c : tint, style = n.blend && n.blend !== 'normal' ? { mixBlendMode: n.blend } : undefined, opacity = n.op < 1 ? n.op : undefined, fx = n.fx?.some((f) => !f.off);
  // With an effect, opacity and blending belong to the wrapper so the shadow gets them too
  const look = fx ? {} : { opacity, style }, wrap = (el) => { const e = effects(h, n, el, pre, T); return fx && (opacity != null || style) ? h('g', { opacity, style }, e) : e; };
  if (n.type === 'group') {
    if (n.clip && n.ch.length > 1) {
      const top = n.ch.at(-1), s = shape(top), id = `${pre}c-${n.id}`;
      return wrap(h('g', { 'data-id': n.id, ...look }, s && h('clipPath', { key: 'c', id }, h('path', { d: s.d, transform: mat(top.m), clipRule: top.rule })), h('g', { key: 'g', clipPath: `url(#${id})` }, n.ch.slice(0, -1).map(kid))));
    }
    return wrap(h('g', { 'data-id': n.id, ...look }, n.ch.map(kid)));
  }
  if (n.type === 'image') return wrap(h('image', { 'data-id': n.id, href: n.src, width: n.w, height: n.h, preserveAspectRatio: 'none', transform: mat(n.m), ...look }));
  const s = shape(n); if (!s) return null;
  const [fill, fd] = paint(h, n.fill, `${pre}f-${n.id}`, s.box, T, pre), [stroke, sd] = paint(h, n.stroke, `${pre}s-${n.id}`, s.box, T, pre), transform = mat(n.m);
  const line = { stroke, strokeLinecap: n.cap, strokeLinejoin: n.join, strokeDasharray: n.dash ? `${n.dash} ${n.gap || n.dash}` : undefined };
  if (!n.prof && !n.a1 && !n.a2 && (!n.pos || n.pos === 'center')) {
    const p = h('path', { key: 'p', 'data-id': n.id, d: s.d, transform, fill, fillRule: n.rule, ...look, ...(n.stroke && { ...line, strokeWidth: n.sw }) });
    return wrap(fd || sd ? h('g', null, fd, sd, p) : p);
  }
  const defs = [], els = parts(n, s).map((p, i) => {
    if (!p.stroke) return h('path', { key: i, 'data-id': n.id, d: p.d, fill: p.paint === 'fill' ? fill : stroke, fillRule: p.paint === 'fill' ? n.rule : undefined });
    if (!p.side) return h('path', { key: i, 'data-id': n.id, d: p.d, fill: 'none', ...line, strokeWidth: p.width });
    const id = `${pre}k-${n.id}`; defs.push(h('clipPath', { key: id, id }, h('path', { d: p.side === 'inside' ? p.d : OUTSIDE + p.d, clipRule: p.side === 'inside' ? n.rule : 'evenodd' })));
    return h('g', { key: i, clipPath: `url(#${id})` }, h('path', { 'data-id': n.id, d: p.d, fill: 'none', ...line, strokeWidth: p.width }));
  });
  return wrap(h('g', { transform, ...look }, fd, sd, defs, els));
}
export const nodeStr = (n, pre) => draw(n, str, (c) => nodeStr(c, pre), pre) || '';
export function svgFor(kids, box, { bg, size, pre = 'x', meta = '' } = {}) {
  const v = (x) => Math.round(x * 1000) / 1000;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${v(box.x)} ${v(box.y)} ${v(box.w)} ${v(box.h)}" width="${v(size?.w ?? box.w)}" height="${v(size?.h ?? box.h)}">${meta}${bg ? str('rect', { x: box.x, y: box.y, width: box.w, height: box.h, fill: bg }) : ''}${kids.map((n) => nodeStr(n, pre)).join('')}</svg>`;
}
