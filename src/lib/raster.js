// Picture files: PNG, JPG, TIFF and layered PSD. Pixels are drawn once and then turned into the chosen colours.
import { converter, iccFile, loadProfile, seen } from './colour.js';
import { svgFor } from './render.js';
import { visualBox, nameOf, make } from './nodes.js';
import { move, uid } from './geo.js';

export const deflate = async (u) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
const inflate = async (u) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
export const MAX = 60e6;
export const paintCanvas = (svg, w, h, bg) => new Promise((ok, no) => {
  const img = new Image(), url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })), stop = () => no(Object.assign(new Error('too big'), { friendly: 'That size is too big for this browser. Try a lower resolution.' }));
  img.onload = async () => { try { await img.decode?.().catch(() => {}); const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); const g = c.getContext('2d', { willReadFrequently: true }); if (!g) return stop(); if (bg) { g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); } g.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); ok(c); } catch (e) { no(e); } };
  img.onerror = () => no(new Error('image')); img.src = url;
});
export const toBlob = (c, type, q) => new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(Object.assign(new Error('too big'), { friendly: 'That size is too big for this browser. Try a lower resolution.' }))), type, q));
const bytes = async (c) => c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
class Out { constructor() { this.a = []; this.n = 0; } raw(u) { this.a.push(u); this.n += u.length; return this; } u8(...v) { return this.raw(Uint8Array.from(v)); } u16(...v) { return this.raw(Uint8Array.from(v.flatMap((x) => [(x >> 8) & 255, x & 255]))); } u32(...v) { return this.raw(Uint8Array.from(v.flatMap((x) => [(x >>> 24) & 255, (x >>> 16) & 255, (x >>> 8) & 255, x & 255]))); } s(t) { return this.raw(Uint8Array.from(t, (c) => c.charCodeAt(0) & 255)); } bytes() { const o = new Uint8Array(this.n); let i = 0; for (const u of this.a) { o.set(u, i); i += u.length; } return o; } }

// ---- PNG and JPG, marked with their resolution and colour profile
const crcT = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = (u) => { let c = 0xffffffff; for (const b of u) c = crcT[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
async function recolour(c, id) { if (id !== 'adobergb') return c; const g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height), v = converter('rgb', id).run(d.data); for (let i = 0, j = 0; i < d.data.length; i += 4) { d.data[i] = v[j++]; d.data[i + 1] = v[j++]; d.data[i + 2] = v[j++]; } g.putImageData(d, 0, 0); return c; }
export async function png(c, dpi, id) {
  const u = new Uint8Array(await (await toBlob(await recolour(c, id), 'image/png')).arrayBuffer()), chunk = (t, data) => { const body = new Out().s(t).raw(data).bytes(); return new Out().u32(data.length).raw(body).u32(crc(body)).bytes(); };
  const o = new Out().raw(u.subarray(0, 33)); if (id === 'adobergb') o.raw(chunk('iCCP', new Out().s('Adobe RGB').u8(0, 0).raw(await deflate(await iccFile(id))).bytes()));
  const m = Math.round(dpi / 0.0254); return new Blob([o.raw(chunk('pHYs', new Out().u32(m, m).u8(1).bytes())).raw(id === 'adobergb' ? strip(u.subarray(33)) : u.subarray(33)).bytes()], { type: 'image/png' });
}
const strip = (u) => { const o = new Out(); for (let i = 0; i < u.length;) { const n = ((u[i] << 24) | (u[i + 1] << 16) | (u[i + 2] << 8) | u[i + 3]) + 12, t = String.fromCharCode(...u.subarray(i + 4, i + 8)); if (!['sRGB', 'gAMA', 'cHRM', 'iCCP'].includes(t)) o.raw(u.subarray(i, i + n)); i += n; } return o.bytes(); };
export async function jpg(c, dpi, id, q) {
  const u = new Uint8Array(await (await toBlob(await recolour(c, id), 'image/jpeg', q)).arrayBuffer()); if (u[6] === 0x4a && u[7] === 0x46) { u[13] = 1; u[14] = dpi >> 8; u[15] = dpi & 255; u[16] = dpi >> 8; u[17] = dpi & 255; }
  if (id !== 'adobergb') return new Blob([u], { type: 'image/jpeg' }); const icc = await iccFile(id);
  let e = 20; while (u[e] === 0xff && u[e + 1] === 0xe2) e += 2 + (u[e + 2] << 8) + u[e + 3]; // drop the browser's own profile
  return new Blob([u.subarray(0, 20), new Out().u8(255, 0xe2).u16(icc.length + 16).s('ICC_PROFILE\0').u8(1, 1).raw(icc).bytes(), u.subarray(e)], { type: 'image/jpeg' });
}

// ---- TIFF, the usual picture format for printers
export async function tiff(c, dpi, space, id, doc) {
  if (space === 'cmyk') await loadProfile(id); const v = converter(space, id, doc), px = v.run(await bytes(c)), data = await deflate(px), icc = await iccFile(space === 'gray' ? 'gray' : space === 'rgb' && id !== 'adobergb' ? 'srgb' : id), n = v.n;
  const T = [[256, 4, [c.width]], [257, 4, [c.height]], [258, 3, Array(n).fill(8)], [259, 3, [8]], [262, 3, [n === 4 ? 5 : n === 3 ? 2 : 1]], [273, 4, [0]], [277, 3, [n]], [278, 4, [c.height]], [279, 4, [data.length]], [282, 5, [dpi, 1]], [283, 5, [dpi, 1]], [284, 3, [1]], [296, 3, [2]], [305, 2, [...'VectorLine\0'].map((x) => x.charCodeAt(0))], [34675, 7, [...icc]]];
  const size = { 2: 1, 3: 2, 4: 4, 5: 4, 7: 1 }, head = 8 + 2 + T.length * 12 + 4; let ext = head; const o = new Out().s('MM').u16(42).u32(8).u16(T.length), tail = new Out(), total = T.reduce((t, [, ty, x]) => { const b = x.length * size[ty]; return t + (b > 4 ? b + (b & 1) : 0); }, 0);
  for (const [tag, ty, x] of T) { const b = x.length * size[ty], w = new Out(), vals = tag === 273 ? [head + total] : x; if (ty === 3) w.u16(...vals); else if (ty === 4 || ty === 5) w.u32(...vals); else w.raw(Uint8Array.from(vals)); o.u16(tag, ty).u32(ty === 5 ? x.length / 2 : x.length); if (b > 4) { o.u32(ext); tail.raw(w.bytes()); if (b & 1) tail.u8(0); ext += b + (b & 1); } else { o.raw(w.bytes()); for (let i = b; i < 4; i++) o.u8(0); } }
  return new Blob([o.u32(0).raw(tail.bytes()).raw(data).bytes()], { type: 'image/tiff' });
}

// ---- PSD with layers and groups
const MODES = { normal: 'norm', multiply: 'mul ', screen: 'scrn', overlay: 'over', darken: 'dark', lighten: 'lite', 'color-dodge': 'div ', 'color-burn': 'idiv', 'hard-light': 'hLit', 'soft-light': 'sLit', difference: 'diff', exclusion: 'smud', hue: 'hue ', saturation: 'sat ', color: 'colr', luminosity: 'lum ' };
function pack(u, w, h) { // PackBits: a table of row lengths, then the rows
  const len = new Uint8Array(h * 2), out = new Uint8Array(u.length + Math.ceil(w / 128 + 1) * h); let o = 0;
  for (let y = 0; y < h; y++) { const s = o; let i = y * w; const end = i + w;
    while (i < end) { let r = 1; while (i + r < end && r < 128 && u[i + r] === u[i]) r++; if (r > 2) { out[o++] = 257 - r; out[o++] = u[i]; i += r; } else { let k = i; while (k < end && k - i < 128 && !(k + 2 < end && u[k] === u[k + 1] && u[k] === u[k + 2])) k++; out[o++] = k - i - 1; out.set(u.subarray(i, k), o); o += k - i; i = k; } }
    len[y * 2] = (o - s) >> 8; len[y * 2 + 1] = (o - s) & 255; }
  return [len, out.slice(0, o)];
}
const plane = (px, n, k, flip) => { const o = new Uint8Array(px.length / n); for (let i = 0, j = k; i < o.length; i++, j += n) o[i] = flip ? 255 - px[j] : px[j]; return o; };
const uname = (t) => { const s = [...t].join('').slice(0, 200), o = new Out().u32(s.length); for (let i = 0; i < s.length; i++) o.u16(s.charCodeAt(i)); if (s.length & 1) o.u16(0); return o.bytes(); };
const extra = (k, d) => new Out().s('8BIM').s(k).u32(d.length).raw(d).bytes();
export async function psd({ kids, box, bg, dpi, space, id, doc, clear }) {
  if (space === 'cmyk') await loadProfile(id); const k = dpi / 96, W = Math.round(box.w * k), H = Math.round(box.h * k); if (W > 30000 || H > 30000 || W * H > MAX) throw Object.assign(new Error('big'), { friendly: 'That is too many pixels for a PSD. Try a lower resolution.' });
  const v = converter(space, id, doc), n = v.n, ink = n === 4, layers = [];
  const one = async (node) => { // draw one object, cut to the page
    const b = visualBox({ ...node, hide: false }); if (!b) return; const x = Math.max(0, Math.floor((b.x - box.x) * k)), y = Math.max(0, Math.floor((b.y - box.y) * k)), X = Math.min(W, Math.ceil((b.x + b.w - box.x) * k)), Y = Math.min(H, Math.ceil((b.y + b.h - box.y) * k)), w = X - x, h = Y - y; if (w < 1 || h < 1) return;
    const c = await paintCanvas(svgFor([{ ...node, op: 1, blend: 'normal', hide: false }], { x: box.x + x / k, y: box.y + y / k, w: w / k, h: h / k }, { size: { w, h } }), w, h), px = await bytes(c), col = v.run(px);
    layers.push({ name: nameOf(node), x, y, w, h, op: node.op ?? 1, blend: node.blend, hide: node.hide, ch: [[-1, plane(px, 4, 3)], ...Array.from({ length: n }, (_, i) => [i, plane(col, n, i, ink)])] });
  };
  const walk = async (list) => { for (const q of list) { if (q.type === 'group' && !q.clip && !q.fx?.length && q.ch.length < 60) { layers.push({ section: 3, name: '</Layer group>' }); await walk(q.ch); layers.push({ section: 1, name: nameOf(q), op: q.op ?? 1, blend: q.blend, hide: q.hide }); } else await one(q); } };
  if (bg && !clear) { const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, W, H); const col = v.run(await bytes(c)); layers.push({ name: 'Background colour', x: 0, y: 0, w: W, h: H, op: 1, ch: [[-1, new Uint8Array(W * H).fill(255)], ...Array.from({ length: n }, (_, i) => [i, plane(col, n, i, ink)])] }); }
  await walk(kids);
  const rec = new Out(), dat = new Out();
  for (const l of layers) {
    const chans = l.section ? [-1, ...Array(n).keys()].map((i) => [i, null]) : l.ch; const enc = chans.map(([i, u]) => { if (!u) return [i, 2, null]; const [a, b] = pack(u, l.w, l.h); return [i, 2 + a.length + b.length, [a, b]]; });
    rec.u32(l.y || 0, l.x || 0, (l.y || 0) + (l.h || 0), (l.x || 0) + (l.w || 0)).u16(chans.length); for (const [i, s] of enc) rec.u16(i & 0xffff).u32(s);
    const nm = Uint8Array.from(l.name.slice(0, 60).replace(/[^\x20-\x7e]/g, '?') || 'Layer', (c) => c.charCodeAt(0)), pad = (4 - ((nm.length + 1) % 4)) % 4, ex = new Out().u32(0, 0).u8(nm.length).raw(nm).raw(new Uint8Array(pad)).raw(extra('luni', uname(l.name)));
    const blend = MODES[l.blend] || 'norm'; if (l.section) ex.raw(extra('lsct', l.section === 3 ? new Out().u32(3).bytes() : new Out().u32(1).s('8BIM').s(l.blend && l.blend !== 'normal' ? blend : 'pass').bytes()));
    rec.s('8BIM').s(l.section === 1 && (!l.blend || l.blend === 'normal') ? 'pass' : blend).u8(Math.round((l.op ?? 1) * 255), 0, (l.hide ? 2 : 0) | 8, 0).u32(ex.n).raw(ex.bytes());
    for (const [, , d] of enc) { if (d) dat.u16(1).raw(d[0]).raw(d[1]); else dat.u16(0); }
  }
  const info = new Out().u16(layers.length).raw(rec.bytes()).raw(dat.bytes()); if (info.n & 1) info.u8(0);
  const flat = v.run(await bytes(await paintCanvas(svgFor(kids, box, { bg, size: { w: W, h: H } }), W, H, '#ffffff'))), comp = Array.from({ length: n }, (_, i) => pack(plane(flat, n, i, ink), W, H));
  const icc = await iccFile(space === 'gray' ? 'gray' : space === 'rgb' && id !== 'adobergb' ? 'srgb' : id), res = new Out(), R = (rid, d) => { res.s('8BIM').u16(rid, 0).u32(d.length).raw(d); if (d.length & 1) res.u8(0); };
  R(1005, new Out().u32(dpi * 65536).u16(1, 1).u32(dpi * 65536).u16(1, 1).bytes()); R(1039, icc);
  const G = [...doc.guides.x.map((g) => [(g - box.x) * k, 0]), ...doc.guides.y.map((g) => [(g - box.y) * k, 1])].filter(([p]) => p >= 0); if (G.length) { const g = new Out().u32(1, 576, 576, G.length); G.forEach(([p, d]) => g.u32(Math.round(p * 32)).u8(d)); R(1032, g.bytes()); }
  const o = new Out().s('8BPS').u16(1).raw(new Uint8Array(6)).u16(n).u32(H, W).u16(8, ink ? 4 : n === 1 ? 1 : 3).u32(0).u32(res.n).raw(res.bytes());
  if (layers.length) o.u32(info.n + 8, info.n).raw(info.bytes()).u32(0); else o.u32(0);
  o.u16(1); comp.forEach(([a]) => o.raw(a)); comp.forEach(([, b]) => o.raw(b)); return new Blob([o.bytes()], { type: 'image/vnd.adobe.photoshop' });
}
// Open a PSD: every layer becomes a picture, with its name, group, opacity and blend mode
export async function readPsd(buf) {
  const d = new DataView(buf), u = new Uint8Array(buf); let p = 0; const u16 = () => d.getUint16((p += 2) - 2), u32 = () => d.getUint32((p += 4) - 4), tag = () => { p += 4; return String.fromCharCode(...u.subarray(p - 4, p)); }, skip = () => { const n2 = u32(); p += n2; }, bad = (m) => { throw new Error(m); };
  if (tag() !== '8BPS') bad('This is not a PSD file'); if (u16() !== 1) bad('Very large PSB files are not supported. Save it as a PSD first.'); p += 6; u16(); const H = u32(), W = u32(), depth = u16(), mode = u16(); if (depth !== 8) bad('Only 8 bit PSD files can be opened. In Photoshop choose Image, Mode, 8 Bits.'); if (![1, 3, 4].includes(mode)) bad('Only RGB, CMYK and greyscale PSD files can be opened');
  skip(); const re = u32() + p; let dpi = 72; while (p < re - 11) { if (tag() !== '8BIM') break; const id = u16(); p += (u[p] + 2) & ~1; const n = u32(); if (id === 1005) dpi = d.getUint16(p); p += n + (n & 1); } p = re;
  const n = mode === 4 ? 4 : mode === 1 ? 1 : 3; let back = null; if (mode === 4) { const t = await loadProfile('fogra39').catch(() => null); const m = new Map(); back = (c) => { const k = (c[0] >> 2) | ((c[1] >> 2) << 6) | ((c[2] >> 2) << 12) | ((c[3] >> 2) << 18); let r = m.get(k); if (!r) { r = seen([1 - c[0] / 255, 1 - c[1] / 255, 1 - c[2] / 255, 1 - c[3] / 255], t ? 'fogra39' : '').map((x) => Math.round(x * 255)); m.set(k, r); } return r; }; }
  const unpack = (at, w, h, lens) => { const o = new Uint8Array(w * h); let i = at, j = 0; for (let y = 0; y < h; y++) { const e = i + lens[y]; j = y * w; const stop = j + w; while (i < e && j < stop) { const b = u[i++]; if (b < 128) { for (let q = 0; q <= b && j < stop; q++) o[j++] = u[i + q]; i += b + 1; } else if (b > 128) { const v = u[i++]; for (let q = 0; q < 257 - b && j < stop; q++) o[j++] = v; } } i = e; } return o; };
  const image = (ch, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), im = g.createImageData(w, h), q = im.data, a = ch.get(-1), A = [ch.get(0), ch.get(1), ch.get(2), ch.get(3)]; for (let i = 0, j = 0; i < w * h; i++, j += 4) { if (n === 4) { const r = back([A[0][i], A[1][i], A[2][i], A[3][i]]); q[j] = r[0]; q[j + 1] = r[1]; q[j + 2] = r[2]; } else { q[j] = A[0][i]; q[j + 1] = n === 1 ? A[0][i] : A[1][i]; q[j + 2] = n === 1 ? A[0][i] : A[2][i]; } q[j + 3] = a ? a[i] : 255; } g.putImageData(im, 0, 0); return c.toDataURL('image/png'); };
  const S = 96 / dpi, stack = [{ ch: [] }], end = u32() + p, back2 = Object.fromEntries(Object.entries(MODES).map(([a, b]) => [b, a]));
  if (end > p) { const li = u32(), count = Math.abs(d.getInt16(p)); p += 2; if (li) {
    const L = []; for (let i = 0; i < count; i++) { const y = d.getInt32(p), x = d.getInt32(p + 4), Y = d.getInt32(p + 8), X = d.getInt32(p + 12); p += 16; const ch = Array.from({ length: u16() }, () => [(u16() << 16) >> 16, u32()]); tag(); const blend = back2[tag()] || 'normal', op = u[p] / 255, hide = !!(u[p + 2] & 2); p += 4; const xe = u32() + p; skip(); skip(); let name = String.fromCharCode(...u.subarray(p + 1, p + 1 + u[p])); p += (u[p] + 4) & ~3; let sect = 0; while (p < xe - 11) { tag(); const k = tag(), l = u32(); if (k === 'luni') { const c = d.getUint32(p); name = ''; for (let q = 0; q < c; q++) name += String.fromCharCode(d.getUint16(p + 4 + q * 2)); name = name.replace(/\0/g, ''); } if (k === 'lsct') sect = d.getUint32(p); p += l + (l & 1); } p = xe; L.push({ x, y, w: X - x, h: Y - y, ch, blend, op, hide, name, sect }); }
    for (const l of L) { const got = new Map(); for (const [id, len] of l.ch) { const e = p + len; if (l.w > 0 && l.h > 0 && id >= -1 && len > 2) { const c = u16(); if (c === 0) got.set(id, u.slice(p, p + l.w * l.h)); else if (c === 1) { const lens = Array.from({ length: l.h }, () => u16()); got.set(id, unpack(p, l.w, l.h, lens)); } else { const z = await inflate(u.subarray(p, e)); if (c === 3) for (let y = 0; y < l.h; y++) for (let x = 1; x < l.w; x++) z[y * l.w + x] += z[y * l.w + x - 1]; got.set(id, z); } } p = e; }
      if (l.sect === 3) stack.push({ ch: [] }); else if (l.sect === 1 || l.sect === 2) { const g = stack.length > 1 ? stack.pop() : { ch: [] }; if (g.ch.length) stack.at(-1).ch.push({ id: uid(), type: 'group', name: l.name, op: l.op, blend: l.blend, hide: l.hide, ch: g.ch }); }
      else if (got.has(0) && (n === 1 || got.has(n - 1))) stack.at(-1).ch.push(make('image', { name: l.name, src: image(got, l.w, l.h), w: l.w * S, h: l.h * S, op: l.op, blend: l.blend, hide: l.hide, fill: null, stroke: null, m: move(l.x * S, l.y * S) })); }
  } }
  while (stack.length > 1) { const g = stack.pop(); stack.at(-1).ch.push(...g.ch); }
  let kids = stack[0].ch;
  if (!kids.length) { p = end; const c = u16(), got = new Map(), ch = Math.min(n, d.getUint16(12)); if (c === 1) { const all = Array.from({ length: d.getUint16(12) }, () => Array.from({ length: H }, () => u16())); all.forEach((lens, i) => { if (i < ch) got.set(i, unpack(p, W, H, lens)); p += lens.reduce((a, b) => a + b, 0); }); } else if (c === 0) for (let i = 0; i < ch; i++) { got.set(i, u.slice(p, p + W * H)); p += W * H; } else bad('This PSD could not be read'); kids = [make('image', { name: 'Picture', src: image(got, W, H), w: W * S, h: H * S, fill: null, stroke: null })]; }
  return { kids, w: W * S, h: H * S, cmyk: mode === 4 };
}
