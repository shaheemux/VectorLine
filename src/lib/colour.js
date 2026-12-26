// Print colour. Colours are kept as hex, and turned into inks with real ICC profile data (see public/profiles).
// doc.inks holds exact ink recipes that someone typed in, doc.spots holds spot colours. Both are keyed by hex.
import { S, set, change } from './store.js';

export const PROFILES = [
  { id: 'fogra39', name: 'Coated FOGRA39', note: 'Glossy or matt paper. The usual choice in South Africa and Europe.', icc: 'FOGRA39L Coated', cond: 'FOGRA39', max: 330 },
  { id: 'fogra47', name: 'Uncoated FOGRA47', note: 'Letterheads, notebooks and other plain paper.', icc: 'FOGRA47L Uncoated', cond: 'FOGRA47', max: 300 },
  { id: 'gracol', name: 'Coated GRACoL 2006', note: 'Good quality printing in the United States.', icc: 'GRACoL TR006 Coated', cond: 'CGATS TR 006', max: 320 },
  { id: 'swop', name: 'Coated SWOP 3', note: 'Magazines in the United States.', icc: 'SWOP TR003 Coated', cond: 'CGATS TR 003', max: 300 },
  { id: 'news', name: 'Newsprint IFRA26', note: 'Newspapers. Colours come out much softer.', icc: 'IFRA26S Newsprint', cond: 'IFRA26', max: 240 },
];
export const RGBS = [{ id: 'srgb', name: 'sRGB', note: 'Right for websites, phones and social media.' }, { id: 'adobergb', name: 'Adobe RGB', note: 'For photo labs and printers that ask for it.' }];
export const profile = (id) => PROFILES.find((p) => p.id === id) || PROFILES[0];

const tables = new Map(), going = new Map(), N = 33, K = 13, SIZE = N ** 3 * 4;
export const ready = (id) => tables.get(id);
export const loadProfile = (id) => {
  if (tables.has(id)) return Promise.resolve(tables.get(id));
  if (!going.has(id)) going.set(id, fetch(`${import.meta.env.BASE_URL}profiles/${id}.lut`).then((r) => { if (!r.ok) throw new Error('profile'); return r.arrayBuffer(); }).then((b) => { const u = new Uint8Array(b), t = { to: u.subarray(0, SIZE), from: u.subarray(SIZE) }; tables.set(id, t); memo.clear(); set({ fonts: S.fonts + 1 }); return t; }).finally(() => setTimeout(() => going.delete(id), 3000)));
  return going.get(id);
};
export const iccFile = async (id) => new Uint8Array(await (await fetch(`${import.meta.env.BASE_URL}profiles/${id}.icc`)).arrayBuffer());

// Blend between the nearest entries of a table with n steps per side
function look(tab, n, v, out) {
  const d = v.length, lo = new Array(d), fr = new Array(d);
  for (let i = 0; i < d; i++) { const x = Math.min(1, Math.max(0, v[i])) * (n - 1), f = Math.min(n - 2, Math.floor(x)); lo[i] = f; fr[i] = x - f; }
  const res = new Array(out).fill(0);
  for (let c = 0; c < 1 << d; c++) { let w = 1, at = 0; for (let i = 0; i < d; i++) { const b = (c >> i) & 1; w *= b ? fr[i] : 1 - fr[i]; at = at * n + lo[i] + b; } if (w) for (let k = 0; k < out; k++) res[k] += w * tab[at * out + k]; }
  return res.map((x) => x / 255);
}
export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
export const hexOf = (v) => `#${v.map((x) => Math.round(Math.min(1, Math.max(0, x)) * 255).toString(16).padStart(2, '0')).join('')}`;
const memo = new Map();
export const grey = (hex) => hex.slice(1, 3) === hex.slice(3, 5) && hex.slice(3, 5) === hex.slice(5, 7);
const lum = (v) => { const l = v.map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]; };

// Ink amounts for a colour, each 0 to 1
export function inksOf(hex, doc = S.doc, id = doc.profile || 'fogra39') {
  const own = doc.spots?.[hex]?.cmyk || doc.inks?.[hex]; if (own) return own;
  const key = id + hex + (doc.richBlack ? 1 : 0); if (memo.has(key)) return memo.get(key);
  const t = tables.get(id); if (!t) { loadProfile(id).catch(() => {}); return naive(rgb(hex)); }
  let v;
  if (grey(hex) && !doc.richBlack) { // greys and blacks use black ink only, so small text prints crisply
    const want = rgb(hex)[0]; if (want === 0) v = [0, 0, 0, 1]; else { let a = 0, b = 1; for (let i = 0; i < 14; i++) { const m = (a + b) / 2; if (look(t.from, K, [0, 0, 0, m], 3)[1] > want) a = m; else b = m; } v = [0, 0, 0, a]; }
  } else v = look(t.to, N, rgb(hex), 4);
  memo.set(key, v); return v;
}
const naive = ([r, g, b]) => { const k = 1 - Math.max(r, g, b); return k === 1 ? [0, 0, 0, 1] : [1 - r - k, 1 - g - k, 1 - b - k].map((x) => x / (1 - k)).concat(k); };
export const seen = (cmyk, id) => { const t = tables.get(id); return t ? look(t.from, K, cmyk, 3) : cmyk.slice(0, 3).map((x) => (1 - x) * (1 - cmyk[3])); };
// How a colour will look on paper
export const printed = (hex, doc = S.doc) => { const id = doc.profile || 'fogra39', c = inksOf(hex, doc, id), k = `p${id}${hex}${c.join()}`; if (memo.has(k)) return memo.get(k); const v = hexOf(seen(c, id)); if (tables.has(id)) memo.set(k, v); return v; };
export const shift = (hex, doc = S.doc) => { const a = rgb(hex), b = rgb(printed(hex, doc)); return Math.hypot(...a.map((x, i) => x - b[i])); }; // 0 = the same

// What the canvas shows for a colour: the plain colour, the printed look, or only some of the ink plates
export function tint(hex) {
  if (typeof hex !== 'string' || hex[0] !== '#') return hex;
  if (S.plates) { const c = inksOf(hex).map((x, i) => (S.plates[i] ? x : 0)), on = S.plates.filter(Boolean).length; if (on === 1) { const v = 1 - c[S.plates.indexOf(true)]; return hexOf([v, v, v]); } return hexOf(seen(c, S.doc.profile || 'fogra39')); }
  return proofing() ? printed(hex) : hex;
}
export const proofing = (s = S) => (s.proof ?? s.doc.mode === 'cmyk');
export const proofKey = (s) => `${s.fonts}|${proofing(s) ? s.doc.profile || 'fogra39' : ''}|${s.plates ? s.plates.join() : ''}|${proofing(s) || s.plates ? JSON.stringify(s.doc.inks || 0) + !!s.doc.richBlack : ''}`;

// Remember an exact ink recipe and give back the hex that stands for it
export function mix(cmyk) {
  const id = S.doc.profile || 'fogra39', v = cmyk.map((x) => Math.round(Math.min(1, Math.max(0, x)) * 1000) / 1000); let hex = hexOf(seen(v, id));
  const have = S.doc.inks || {}, same = (a) => a && a.every((x, i) => Math.abs(x - v[i]) < 0.0005);
  for (let i = 0; i < 40 && have[hex] && !same(have[hex]); i++) hex = `#${((parseInt(hex.slice(1), 16) + (i % 2 ? -1 : 1) * (i + 1) + 0x1000000) % 0x1000000).toString(16).padStart(6, '0')}`;
  if (!same(have[hex])) set({ doc: { ...S.doc, inks: { ...have, [hex]: v } } });
  return hex;
}
export function setMode(mode, id = S.doc.profile || 'fogra39') { if (mode === 'cmyk') loadProfile(id).catch(() => {}); change((d) => ({ ...d, mode, profile: id })); set({ proof: null }); }

// ---- Turning pixels into another colour space, for picture files
const inv = (x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
export function converter(space, id, doc) { // space: rgb, gray or cmyk. Gives (rgba bytes) → bytes with 3, 1 or 4 per pixel
  if (space === 'rgb' && id !== 'adobergb') return { n: 3, run: (p) => { const o = new Uint8Array((p.length / 4) * 3); for (let i = 0, j = 0; i < p.length; i += 4) { o[j++] = p[i]; o[j++] = p[i + 1]; o[j++] = p[i + 2]; } return o; } };
  const lin = Float32Array.from({ length: 256 }, (_, i) => inv(i / 255));
  if (space === 'gray') return { n: 1, run: (p) => { const o = new Uint8Array(p.length / 4); for (let i = 0, j = 0; i < p.length; i += 4) o[j++] = Math.round(255 * greyOf(0.2126 * lin[p[i]] + 0.7152 * lin[p[i + 1]] + 0.0722 * lin[p[i + 2]])); return o; } };
  if (space === 'rgb') { const g = (x) => Math.round(255 * Math.min(1, Math.max(0, x)) ** (256 / 563)); return { n: 3, run: (p) => { const o = new Uint8Array((p.length / 4) * 3); for (let i = 0, j = 0; i < p.length; i += 4) { const [r, q, b] = adobe(lin[p[i]], lin[p[i + 1]], lin[p[i + 2]]); o[j++] = g(r); o[j++] = g(q); o[j++] = g(b); } return o; } }; }
  const t = tables.get(id).to, exact = new Map([['#000000', inksOf('#000000', doc, id)], ...Object.entries(doc.inks || {}), ...Object.entries(doc.spots || {}).map(([h, s]) => [h, s.cmyk])].map(([h, v]) => [parseInt(h.slice(1), 16), v.map((x) => Math.round(x * 255))]));
  return { n: 4, run: (p) => {
    const o = new Uint8Array(p.length); let last = -1, a = 0, b = 0, c = 0, d = 0; const at = new Float64Array(3), lo = new Int32Array(3), res = [0, 0, 0, 0];
    for (let i = 0; i < p.length; i += 4) {
      const key = (p[i] << 16) | (p[i + 1] << 8) | p[i + 2];
      if (key !== last) { last = key; const e = exact.get(key);
        if (e) [a, b, c, d] = e; else {
          for (let k = 0; k < 3; k++) { const x = (p[i + k] / 255) * (N - 1); lo[k] = Math.min(N - 2, x | 0); at[k] = x - lo[k]; }
          res[0] = res[1] = res[2] = res[3] = 0;
          for (let q = 0; q < 8; q++) { const x = q & 1, y = (q >> 1) & 1, z = q >> 2, w = (x ? at[0] : 1 - at[0]) * (y ? at[1] : 1 - at[1]) * (z ? at[2] : 1 - at[2]); if (!w) continue; const f = (((lo[0] + x) * N + lo[1] + y) * N + lo[2] + z) * 4; res[0] += w * t[f]; res[1] += w * t[f + 1]; res[2] += w * t[f + 2]; res[3] += w * t[f + 3]; }
          a = res[0] + 0.5; b = res[1] + 0.5; c = res[2] + 0.5; d = res[3] + 0.5; } }
      o[i] = a; o[i + 1] = b; o[i + 2] = c; o[i + 3] = d;
    }
    return o;
  } };
}
const adobe = (r, g, b) => [0.715126 * r + 0.284874 * g, g, 0.041166 * g + 0.958834 * b];
const greyOf = (y) => (y <= 0.0031308 ? 12.92 * y : 1.055 * y ** (1 / 2.4) - 0.055);
// One colour for a PDF: numbers from 0 to 1
export function pdfColour(hex, space, id, doc) {
  if (space === 'cmyk') return inksOf(hex, doc, id);
  if (space === 'gray') return [greyOf(lum(rgb(hex)))];
  return id === 'adobergb' ? adobe(...rgb(hex).map(inv)).map((x) => Math.min(1, Math.max(0, x)) ** (256 / 563)) : rgb(hex);
}
