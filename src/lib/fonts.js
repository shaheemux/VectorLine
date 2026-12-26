// Font loading. Text is drawn from the real outlines of the font, so what you see is what you export.
import * as opentype from 'opentype.js';
import { FONTS } from '../data/fonts.js';
import { flatten } from './strokes.js';

const parsed = new Map(), waiting = new Map(), listeners = new Set();
let extra = []; // fonts the person added themselves
export const allFonts = () => [...extra, ...FONTS];
export const fontInfo = (id) => allFonts().find((f) => f.id === id) || FONTS[0];
export const onFont = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const cssName = (id, w) => `vl-${id}-${w}`;
export const nearestWeight = (id, w) => fontInfo(id).weights.reduce((a, b) => (Math.abs(b - w) < Math.abs(a - w) ? b : a));

function register(id, w, buf) {
  const key = `${id}-${w}`, font = opentype.parse(buf);
  parsed.set(key, font);
  try { const face = new FontFace(cssName(id, w), buf.slice(0)); document.fonts.add(face); face.load().catch(() => {}); } catch { /* outlines still work */ }
  return font;
}
export function loadFont(id, weight = 400) {
  const info = fontInfo(id), w = nearestWeight(info.id, weight), key = `${info.id}-${w}`;
  if (parsed.has(key)) return Promise.resolve(parsed.get(key));
  if (!waiting.has(key)) waiting.set(key, fetch(`${import.meta.env.BASE_URL}fonts/${key}.woff`)
    .then((r) => { if (!r.ok) throw new Error(`Font ${key} did not load`); return r.arrayBuffer(); })
    .then((b) => { const f = register(info.id, w, b); listeners.forEach((fn) => fn()); return f; })
    .finally(() => setTimeout(() => waiting.delete(key), 3000)));
  return waiting.get(key);
}
export function getFont(id, weight) {
  const info = fontInfo(id), key = `${info.id}-${nearestWeight(info.id, weight)}`;
  if (!parsed.has(key)) { loadFont(id, weight).catch(() => {}); return null; }
  return parsed.get(key);
}
// The person's own font file (.ttf, .otf or .woff)
export function addFont(buf, fileName, id = `own-${Date.now().toString(36)}`) {
  const font = register(id, 400, buf), n = font.names, pick = (o) => o && (o.en || Object.values(o)[0]);
  const name = pick(n.fullName) || pick(n.windows?.fullName) || pick(n.macintosh?.fullName) || fileName.replace(/\.\w+$/, '');
  const info = { id, name: String(name), kind: 'own', weights: [400] };
  extra = [info, ...extra.filter((f) => f.id !== id)];
  listeners.forEach((fn) => fn());
  return info;
}

// Lay out a text object. Returns { cmds, box, width, lines, asc, desc } or null while the font loads.
export function layout(t, flat = false) {
  const font = getFont(t.font, t.weight); if (!font) return null;
  const S = t.size, k = S / font.unitsPerEm, asc = font.ascender * k, desc = -font.descender * k, lh = S * t.lead;
  const opt = { kerning: true, letterSpacing: t.track / 1000 };
  const str = t.upper ? t.text.toUpperCase() : t.text;
  const measure = (s) => { if (!s) return { w: 0, g: [] }; const g = []; let w = font.forEachGlyph(s, 0, 0, S, opt, (glyph, x) => g.push({ glyph, x, a: (glyph.advanceWidth || 0) * k })); w = typeof w === 'number' ? w : g.at(-1).x + g.at(-1).a; return { w: Math.max(0, w - S * opt.letterSpacing), g }; };
  let rows = [];
  const ends = new Set(); // last line of each paragraph, which is never stretched
  for (const para of str.split('\n')) {
    if (!t.w) { rows.push(para); continue; }
    let line = '';
    for (const word of para.split(/(?<= )/)) { if (line && measure((line + word).trimEnd()).w > t.w) { rows.push(line.trimEnd()); line = word; } else line += word; }
    rows.push(line); ends.add(rows.length - 1);
  }
  const L = rows.map(measure), W = t.w || Math.max(0, ...L.map((l) => l.w)), y0 = t.w ? asc : 0;
  const cmds = [], curve = flat || t.on ? 0 : t.curve || 0, rail = !flat && t.on ? flatten(t.on, 4) : null;
  const put = (glyph, m) => {
    for (const c of glyph.getPath(0, 0, S).commands) {
      const o = { type: c.type }, q = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
      if ('x' in c) [o.x, o.y] = q(c.x, c.y); if ('x1' in c) [o.x1, o.y1] = q(c.x1, c.y1); if ('x2' in c) [o.x2, o.y2] = q(c.x2, c.y2);
      cmds.push(o);
    }
  };
  const sl = t.slant ? -Math.tan((t.slant * Math.PI) / 180) : 0;
  const left = t.w ? 0 : t.align === 'center' ? -W / 2 : t.align === 'right' ? -W : 0;
  const long = rail?.at(-1)?.L || 0;
  L.forEach((l, i) => {
    if (rail && rail.length > 1) { // letters sit along a drawn path
      const start = ((t.off || 0) / 100) * long + (t.align === 'center' ? (long - l.w) / 2 : t.align === 'right' ? long - l.w : 0); let k = 1;
      for (const { glyph, x, a } of l.g) {
        let at = start + x + a / 2; if (t.on.closed) at = ((at % long) + long) % long; if (at < 0 || at > long) continue;
        k = 1; while (k < rail.length - 1 && rail[k].L < at) k++;
        const p = rail[k - 1], q = rail[k], f = (at - p.L) / (q.L - p.L || 1), an = Math.atan2(q.y - p.y, q.x - p.x), c = Math.cos(an), s = Math.sin(an), up = i * lh - (t.lift || 0), X = p.x + (q.x - p.x) * f - s * up, Y = p.y + (q.y - p.y) * f + c * up;
        put(glyph, [c, s, -s + c * sl, c + s * sl, X - (c * a) / 2, Y - (s * a) / 2]);
      }
      return;
    }
    if (t.align === 'justify' && t.w && !ends.has(i)) { const gaps = l.g.filter((g) => g.glyph.unicode === 32).length; if (gaps) { const add = (W - l.w) / gaps; let n = 0; l.g.forEach((g) => { g.x += n * add; if (g.glyph.unicode === 32) n++; }); } }
    const y = y0 + i * lh, off = left + (t.align === 'center' ? (W - l.w) / 2 : t.align === 'right' ? W - l.w : 0);
    for (const { glyph, x, a } of l.g) {
      if (!curve || W < 1) { put(glyph, [1, 0, sl, 1, off + x, y]); continue; }
      const total = (curve / 100) * Math.PI * 2, R = W / total, mid = off + x + a / 2 - (left + W / 2), ang = mid / R, rad = R - y;
      const c = Math.cos(ang), s = Math.sin(ang), px = left + W / 2 + rad * s, py = R - rad * c;
      put(glyph, [c, s, -s + c * sl, c + s * sl, px - (c * a) / 2, py - (s * a) / 2]);
    }
  });
  const box = { x: left, y: y0 - asc, w: Math.max(W, 1), h: asc + desc + (L.length - 1) * lh };
  return { cmds, box, width: W, rows, asc, desc, lh, curved: !!curve || !!rail };
}
