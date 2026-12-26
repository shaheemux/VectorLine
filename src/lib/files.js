// Saving in the browser, opening files and exporting.
import { S, set, watch, toast, addNodes, emit, board, fit, selected, newDoc } from './store.js';
import { mul, move, scaleAt, uid, union } from './geo.js';
import { leaves, make, transform, visualBox, worldBox, worldSubs } from './nodes.js';
import { addFont, fontInfo, loadFont } from './fonts.js';
import { svgFor } from './render.js';
import { loadProfile } from './colour.js';
import { parseD } from './combine.js';

// ---- Browser storage. Designs stay on this device.
let db; const memory = { docs: new Map(), fonts: new Map() };
const open = () => (db ||= new Promise((ok) => { try { const r = indexedDB.open('vectorline', 1); r.onupgradeneeded = () => { r.result.createObjectStore('docs', { keyPath: 'id' }); r.result.createObjectStore('fonts', { keyPath: 'id' }); }; r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch { ok(null); } }));
async function run(store, mode, fn) { const d = await open(); if (!d) return undefined; return new Promise((ok, no) => { const t = d.transaction(store, mode), r = fn(t.objectStore(store)); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error); }); }
export async function keep(store, v) { const d = await open(); if (!d) { memory[store].set(v.id, v); return false; } await run(store, 'readwrite', (s) => s.put(v)); return true; }
export const all = async (store) => (await run(store, 'readonly', (s) => s.getAll()).catch(() => null)) || [...memory[store].values()];
export const forget = (store, id) => { memory[store].delete(id); return run(store, 'readwrite', (s) => s.delete(id)); };

let timer, seen;
export async function saveNow() { clearTimeout(timer); const doc = S.doc; if (S.screen !== 'edit') return; try { const ok = await keep('docs', { id: doc.id, name: doc.name, updated: Date.now(), doc }); if (S.doc === doc) set({ saved: ok ? 'saved' : 'off' }); } catch { set({ saved: 'off' }); } }
export function startAutosave() {
  seen = S.doc; const stop = watch(() => { if (S.doc !== seen) { seen = S.doc; if (S.screen !== 'edit') return; if (S.saved !== 'saving') set({ saved: 'saving' }); clearTimeout(timer); timer = setTimeout(saveNow, 700); } });
  const hide = () => document.visibilityState === 'hidden' && S.saved === 'saving' && saveNow(); document.addEventListener('visibilitychange', hide);
  all('fonts').then((f) => f.forEach((x) => { try { addFont(x.buf, x.name, x.id); } catch { /* skip a damaged font */ } }));
  return () => { stop(); document.removeEventListener('visibilitychange', hide); };
}
export function openDoc(doc, extra = {}) {
  if (S.screen === 'edit' && S.saved === 'saving') saveNow(); // keep the design that was open
  clearTimeout(timer); seen = doc;
  set({ doc, screen: 'edit', sel: [], keys: [], enter: null, edit: null, past: [], future: [], board: doc.boards[0].id, tool: 'select', lesson: null, tab: 'design', saved: 'saved', ...extra });
  requestAnimationFrame(() => requestAnimationFrame(() => fit()));
}
export const docFonts = (doc) => Promise.all([...new Set(leaves(doc.kids).filter((n) => n.type === 'text').map((n) => `${n.font}|${n.weight}`))].map((k) => { const [f, w] = k.split('|'); return loadFont(f, +w).catch(() => {}); }));
export const thumb = async (doc) => { await docFonts(doc); const b = doc.boards[0]; return `data:image/svg+xml,${encodeURIComponent(svgFor(doc.kids, b, { bg: b.bg }))}`; };

// ---- Giving the person a file
export function download(blob, name) {
  if (window.vlSave) return window.vlSave(blob, name);
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
const clean = (s) => (s || 'design').replace(/[\\/:*?"<>|]+/g, '').trim() || 'design';
const b64 = (buf) => { let s = ''; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); };
export async function saveProject() { try { await download(new Blob([await project()], { type: 'application/json' }), `${clean(S.doc.name)}.vline`); emit('export'); } catch (e) { toast(e?.friendly || 'The project file could not be saved'); } }
export const project = async (doc = S.doc) => { const used = new Set(leaves(doc.kids).filter((n) => n.type === 'text').map((n) => n.font)), own = (await all('fonts')).filter((f) => used.has(f.id)); return JSON.stringify({ app: 'VectorLine', version: 2, doc, fonts: own.map((f) => ({ id: f.id, name: f.name, data: b64(f.buf) })) }); };
// Everything the save window can make.
// o: { kind, what, space: rgb|gray|cmyk, id: the profile, dpi, clear, bleed, marks, editable, quality }
export async function exportAs(o) {
  const doc = S.doc, { kind, dpi = 192, space = 'rgb', id = 'srgb' } = o; if (kind === 'vline') return saveProject();
  await docFonts(doc); if (space === 'cmyk') await loadProfile(id);
  const sel = selected(), bleed = o.bleed || 0, grow = (b) => ({ x: b.x - bleed, y: b.y - bleed, w: b.w + 2 * bleed, h: b.h + 2 * bleed }), near = (kids, b) => kids.filter((n) => { const w = visualBox(n); return w && w.x < b.x + b.w && w.x + w.w > b.x && w.y < b.y + b.h && w.y + w.h > b.y; });
  const jobs = o.what === 'selection' && sel.length ? [{ name: doc.name, box: union(sel.map(visualBox)), bg: null, kids: sel }] : (o.what === 'all' ? doc.boards : [board()]).map((b) => ({ name: doc.boards.length > 1 ? `${doc.name} ${b.name}` : doc.name, box: b, bg: b.bg, kids: doc.kids }));
  if (kind === 'pdf') { const { makePdf } = await import('./pdf.js'); await download(await makePdf(jobs, { ...o, space, id, doc, title: doc.name, project: o.editable ? await project() : null }), `${clean(doc.name)}.pdf`); return emit('export'); }
  const R = await import('./raster.js');
  for (const j of jobs) {
    const box = grow(j.box), bg = o.clear ? null : j.bg, kids = near(j.kids, box), name = clean(j.name);
    if (kind === 'svg') { const meta = o.editable ? `<metadata id="vectorline">${b64(new TextEncoder().encode(await project()))}</metadata>` : ''; await download(new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${svgFor(kids, box, { bg, meta })}`], { type: 'image/svg+xml' }), `${name}.svg`); continue; }
    if (kind === 'psd') { await download(await R.psd({ kids, box, bg, dpi, space, id, doc, clear: o.clear }), `${name}.psd`); continue; }
    let k = dpi / 96; const most = Math.sqrt(R.MAX / (box.w * box.h)); if (k > most) { k = most; toast('That size is too big for a browser, so it was saved at the largest size that works'); }
    const real = Math.round(k * 96), solid = kind !== 'png' ? bg || '#ffffff' : null, c = await R.paintCanvas(svgFor(kids, box, { bg, size: { w: box.w * k, h: box.h * k } }), box.w * k, box.h * k, solid);
    await download(kind === 'png' ? await R.png(c, real, id) : kind === 'jpg' ? await R.jpg(c, real, id, o.quality || 0.92) : await R.tiff(c, real, space, id, doc), `${name}.${kind === 'tiff' ? 'tif' : kind}`);
  }
  emit('export');
}

// ---- Opening and placing files
export const readImage = (file) => new Promise((ok, no) => {
  const img = new Image(), url = URL.createObjectURL(file);
  img.onload = () => { const k = Math.min(1, 3000 / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k), c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(img, 0, 0, w, h); URL.revokeObjectURL(url); ok({ src: file.type === 'image/jpeg' ? c.toDataURL('image/jpeg', 0.9) : c.toDataURL('image/png'), w, h }); };
  img.onerror = () => no(new Error('That picture could not be read. Try a JPG or PNG.')); img.src = url;
});
export async function openFile(file) {
  const name = file.name.replace(/\.\w+$/, '');
  const load = async (text) => {
    const j = JSON.parse(text); if (!j.doc?.boards?.length || !Array.isArray(j.doc.kids)) throw new Error('This is not a VectorLine project');
    for (const f of j.fonts || []) { const buf = Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0)).buffer; addFont(buf, f.name, f.id); await keep('fonts', { id: f.id, name: f.name, buf }); }
    return openDoc({ guides: { x: [], y: [] }, ...j.doc, id: uid() + uid() });
  };
  if (/\.(vline|json)$/i.test(file.name)) return load(await file.text());
  if (/\.(pdf|ai)$/i.test(file.name)) { const { projectInPdf } = await import('./pdf.js'), p = await projectInPdf(await file.arrayBuffer()); if (p) return load(p); throw new Error('Only PDF files saved from VectorLine can be opened. For other PDF or AI files, save them as SVG first.'); }
  if (/\.psd$/i.test(file.name)) { const { readPsd } = await import('./raster.js'), r = await readPsd(await file.arrayBuffer()), d = newDoc(name, r.w, r.h, '#ffffff'); return openDoc({ ...d, kids: r.kids, ...(r.cmyk && { mode: 'cmyk', profile: 'fogra39' }) }); }
  if (/\.svg$/i.test(file.name)) { const text = await file.text(), kept = /<metadata id="vectorline">([\w+/=]+)</.exec(text); if (kept) return load(new TextDecoder().decode(Uint8Array.from(atob(kept[1]), (c) => c.charCodeAt(0)))); const { nodes, box } = await svgNodes(text); const d = newDoc(name, Math.round(box.w) || 1000, Math.round(box.h) || 1000); return openDoc({ ...d, kids: nodes.map((n) => transform(n, move(-box.x, -box.y))) }); }
  if (file.type.startsWith('image/')) { const i = await readImage(file), d = newDoc(name, i.w, i.h); return openDoc({ ...d, kids: [make('image', { ...i, fill: null, stroke: null })] }); }
  throw new Error('Open a VectorLine file, PSD, SVG or picture. Illustrator files need saving as SVG first.');
}
export async function importSvg(text) {
  try { const { nodes } = await svgNodes(text); if (!nodes.length) return toast('Nothing in that SVG could be used'); const b = board(), w = union(nodes.map(worldBox)), k = Math.min(1, (b.w * 0.8) / w.w, (b.h * 0.8) / w.h), g = nodes.length > 1 ? { id: uid(), type: 'group', name: 'Imported SVG', op: 1, ch: nodes } : nodes[0];
    addNodes([transform(g, mul(move(b.x + b.w / 2, b.y + b.h / 2), mul(scaleAt(k, k), move(-w.x - w.w / 2, -w.y - w.h / 2))))]); emit('image'); } catch (e) { console.error(e); toast('That SVG could not be read'); }
}
const hex = (c) => { const m = /rgba?\(([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)(?:[,/ ]+([\d.]+))?/.exec(c || ''); if (!m || m[4] === '0') return null; return `#${[1, 2, 3].map((i) => Math.round(+m[i]).toString(16).padStart(2, '0')).join('')}`; };
// Read an SVG into editable objects. The file is cleaned first and never runs any script.
export async function svgNodes(text) {
  const parsed = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement; if (parsed.nodeName !== 'svg') throw new Error('Not an SVG');
  parsed.querySelectorAll('script,foreignObject,iframe,animate,set').forEach((e) => e.remove());
  parsed.querySelectorAll('*').forEach((e) => [...e.attributes].forEach((a) => { if (/^on/i.test(a.name) || (/href$/i.test(a.name) && !/^(#|data:image\/(png|jpe?g|webp|gif))/i.test(a.value))) e.removeAttribute(a.name); }));
  const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:-99999px;top:0;width:0;height:0;overflow:hidden'; const root = host.attachShadow({ mode: 'closed' }); root.append(document.importNode(parsed, true)); document.body.append(host);
  const svg = root.firstChild, vb = svg.viewBox?.baseVal, n = (v) => v?.baseVal?.value || 0; const size = { w: n(svg.width) || vb?.width || 1000, h: n(svg.height) || vb?.height || 1000 };
  const box = vb?.width ? { x: vb.x, y: vb.y, w: vb.width, h: vb.height } : { x: 0, y: 0, ...size };
  const grad = (v, el) => { const id = /url\(["']?#([^"')]+)/.exec(v || '')?.[1], g = id && svg.querySelector(`#${CSS.escape(id)}`); if (!g) return null; const ref = g.getAttribute('href') || g.getAttribute('xlink:href'), from = g.querySelector('stop') || !ref ? g : svg.querySelector(ref) || g; const s = [...from.querySelectorAll('stop')].map((t) => { const c = getComputedStyle(t); return { o: Math.min(1, Math.max(0, t.offset.baseVal)), c: hex(c.stopColor) || '#000000', a: +c.stopOpacity }; }); if (!s.length) return null; if (s.length === 1) return s[0].c; const L = g.tagName === 'linearGradient'; return { t: L ? 'lin' : 'rad', a: L ? Math.round((Math.atan2(n(g.y2) - n(g.y1), n(g.x2) - n(g.x1)) * 180) / Math.PI) : 0, s }; };
  // Keep clipping masks: the clip shape becomes the top object of a mask group
  async function walk(el, m, op) {
    const out = await walkIn(el, m, op), id = el.nodeType === 1 && out.length && /url\(["']?#([^"')]+)/.exec(getComputedStyle(el).clipPath || '')?.[1], clip = id && svg.querySelector(`#${CSS.escape(id)}`);
    if (!clip || clip.getAttribute('clipPathUnits') === 'objectBoundingBox') return out;
    const t = el.transform?.baseVal?.consolidate()?.matrix, M = t ? mul(m, [t.a, t.b, t.c, t.d, t.e, t.f]) : m, shapes = []; for (const c of clip.childNodes) shapes.push(...leaves(await walkIn(c, M, 1)));
    if (!shapes.length) return out;
    const top = shapes.length === 1 ? shapes[0] : make('path', { subs: shapes.flatMap(worldSubs), fill: '#000000' });
    return [{ id: uid(), type: 'group', clip: true, op: 1, ch: [...out.flatMap((n) => (n.type === 'group' && !n.clip && n.op === 1 ? n.ch : [n])), top] }];
  }
  async function walkIn(el, m, op) {
    if (el.nodeType !== 1 || /^(defs|clipPath|mask|symbol|style|title|desc|metadata|linearGradient|radialGradient|pattern|text)$/.test(el.tagName)) return [];
    const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') return [];
    const t = el.transform?.baseVal?.consolidate()?.matrix, M = t ? mul(m, [t.a, t.b, t.c, t.d, t.e, t.f]) : m;
    if (/^(svg|g|a|use)$/.test(el.tagName)) {
      let kids = [...el.childNodes], K = M; if (el.tagName === 'use') { const r = svg.querySelector(el.getAttribute('href') || el.getAttribute('xlink:href') || '#_'); kids = r ? (r.tagName === 'symbol' ? [...r.childNodes] : [r]) : []; K = mul(M, move(n(el.x), n(el.y))); }
      const ch = []; for (const c of kids) ch.push(...await walk(c, K, 1)); const o = +cs.opacity * op;
      return el.tagName === 'svg' ? ch : ch.length > 1 ? [{ id: uid(), type: 'group', op: o, ch, ...(el.id && { name: el.id }) }] : ch.map((c) => ({ ...c, op: c.op * o }));
    }
    const fill = cs.fill.includes('url') ? grad(cs.fill) : hex(cs.fill), stroke = cs.stroke.includes('url') ? grad(cs.stroke) : hex(cs.stroke), dash = cs.strokeDasharray === 'none' ? [0, 0] : cs.strokeDasharray.split(/[ ,]+/).map(parseFloat);
    const look = { fill, stroke, sw: parseFloat(cs.strokeWidth) || 1, cap: cs.strokeLinecap, join: ['miter', 'round', 'bevel'].includes(cs.strokeLinejoin) ? cs.strokeLinejoin : 'miter', dash: dash[0] || 0, gap: dash[1] || dash[0] || 0, op: +cs.opacity * op, ...(cs.fillRule === 'evenodd' && { rule: 'evenodd' }), ...(el.id && { name: el.id }) };
    const go = (type, p, x = 0, y = 0) => [transform(make(type, { ...look, ...p, m: move(x, y) }), M)], T = el.tagName;
    if (T === 'rect') return n(el.width) && n(el.height) ? go('rect', { w: n(el.width), h: n(el.height), r: n(el.rx) || n(el.ry) }, n(el.x), n(el.y)) : [];
    if (T === 'circle') return n(el.r) ? go('ellipse', { w: 2 * n(el.r), h: 2 * n(el.r) }, n(el.cx) - n(el.r), n(el.cy) - n(el.r)) : [];
    if (T === 'ellipse') return go('ellipse', { w: 2 * n(el.rx), h: 2 * n(el.ry) }, n(el.cx) - n(el.rx), n(el.cy) - n(el.ry));
    if (T === 'image') { const src = el.getAttribute('href') || el.getAttribute('xlink:href'); return src ? go('image', { src, w: n(el.width), h: n(el.height), fill: null, stroke: null }, n(el.x), n(el.y)) : []; }
    const P = el.points && [...el.points].map((p) => `${p.x} ${p.y}`).join('L');
    const d = T === 'path' ? el.getAttribute('d') : T === 'line' ? `M${n(el.x1)} ${n(el.y1)}L${n(el.x2)} ${n(el.y2)}` : P ? `M${P}${T === 'polygon' ? 'Z' : ''}` : null; if (!d) return [];
    const subs = await parseD(d); return subs.length ? go('path', { subs }) : [];
  }
  try { return { nodes: await walk(svg, [1, 0, 0, 1, 0, 0], 1), box, size }; } finally { host.remove(); }
}
export async function ownFont(file) { const buf = await file.arrayBuffer(); try { const f = addFont(buf, file.name); await keep('fonts', { id: f.id, name: f.name, buf }).catch(() => {}); return f; } catch { throw new Error('That font could not be read. Use a .ttf, .otf or .woff file.'); } }
export { fontInfo };
