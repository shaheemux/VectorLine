// Writes PDF files directly, so shapes stay vectors and colours can be real CMYK inks, spot colours or greys.
import { ID, boxOf, corners, inv, move, mul, rotAt, scaleAt, union } from './geo.js';
import { shape, visualBox } from './nodes.js';
import { OUTSIDE, parts } from './strokes.js';
import { gradLine, isGrad, isPat, patMatrix, svgFor } from './render.js';
import { converter, iccFile, loadProfile, pdfColour, profile } from './colour.js';
import { deflate, paintCanvas } from './raster.js';

const f = (v) => String(Math.round(v * 1e4) / 1e4), F = (a) => a.map(f).join(' ');
const txt = (s) => `(${String(s).replace(/[^\x20-\x7e]/g, '?').replace(/[\\()]/g, '\\$&')})`;
const uni = (s) => `<FEFF${[...String(s)].flatMap((c) => c.length > 1 ? [c.charCodeAt(0), c.charCodeAt(1)] : [c.charCodeAt(0)]).map((c) => c.toString(16).padStart(4, '0')).join('').toUpperCase()}>`;
const BM = { normal: 'Normal', multiply: 'Multiply', screen: 'Screen', overlay: 'Overlay', darken: 'Darken', lighten: 'Lighten', 'color-dodge': 'ColorDodge', 'color-burn': 'ColorBurn', 'hard-light': 'HardLight', 'soft-light': 'SoftLight', difference: 'Difference', exclusion: 'Exclusion', hue: 'Hue', saturation: 'Saturation', color: 'Color', luminosity: 'Luminosity' };
const enc = new TextEncoder();

// pages: [{ box, bg, kids }]. o: { space: rgb|gray|cmyk, id, bleed, marks, title, project, dpi, doc }
export async function makePdf(pages, o) {
  const { space, id, doc } = o; if (space === 'cmyk') await loadProfile(id);
  const objs = [null], N = { rgb: 3, gray: 1, cmyk: 4 }[space], CONV = converter(space, id, doc);
  const add = (dict, data) => { objs.push({ dict, data }); return objs.length - 1; };
  const stream = async (dict, data) => { const z = await deflate(typeof data === 'string' ? enc.encode(data) : data); return add(`${dict}/Length ${z.length}/Filter/FlateDecode`, z); };
  let icc = null; if (!(space === 'rgb' && id !== 'adobergb')) icc = await stream(`/N ${N}/Alternate/Device${{ rgb: 'RGB', gray: 'Gray', cmyk: 'CMYK' }[space]}`, await iccFile(space === 'gray' ? 'gray' : id));
  const CS = space === 'cmyk' ? '/DeviceCMYK' : space === 'gray' ? '/DeviceGray' : id === 'adobergb' ? `[/ICCBased ${icc} 0 R]` : '/DeviceRGB', named = space === 'rgb' && id === 'adobergb';
  const col = (hex) => pdfColour(hex, space, id, doc), spots = space === 'cmyk' ? doc.spots || {} : {}, spotObj = {};
  const Res = () => ({ GS: {}, CS: {}, P: {}, X: {} });
  let n = 0; const put = (kind, R, val) => { const hit = Object.entries(R[kind]).find(([, v]) => v === val); if (hit) return hit[0]; const k = `${kind}${++n}`; R[kind][k] = val; return k; };
  const resDict = (R) => { const d = (k, t) => (Object.keys(R[k]).length ? `/${t}<<${Object.entries(R[k]).map(([a, v]) => `/${a} ${v}`).join('')}>>` : ''); return `<<${d('GS', 'ExtGState')}${d('CS', 'ColorSpace')}${d('P', 'Pattern')}${d('X', 'XObject')}>>`; };
  const spot = (hex) => (spotObj[hex] ||= `${add(`[/Separation /${spots[hex].name.replace(/[^\w.-]/g, (c) => `#${c.charCodeAt(0).toString(16).padStart(2, '0').slice(-2)}`)} /DeviceCMYK <</FunctionType 2/Domain[0 1]/C0[0 0 0 0]/C1[${F(spots[hex].cmyk)}]/N 1>>]`, 'raw')} 0 R`);
  const setCol = (R, hex, line) => { if (spots[hex]) return `/${put('CS', R, spot(hex))} ${line ? 'CS' : 'cs'} 1 ${line ? 'SCN' : 'scn'}`; const c = F(col(hex)); if (named) return `/${put('CS', R, CS)} ${line ? 'CS' : 'cs'} ${c} ${line ? 'SC' : 'sc'}`; return `${c} ${{ rgb: ['rg', 'RG'], gray: ['g', 'G'], cmyk: ['k', 'K'] }[space][line ? 1 : 0]}`; };
  const pathOps = (d) => { let last = [0, 0]; return d.replace(/([MLCZ])([^MLCZHV]*)|H(-?[\d.]+)|V(-?[\d.]+)/g, (_, c, v, H, V) => { if (H) { last = [+H, last[1]]; return `${f(last[0])} ${f(last[1])} l `; } if (V) { last = [last[0], +V]; return `${f(last[0])} ${f(last[1])} l `; } if (c === 'Z') return 'h '; const a = v.trim().split(/[ ,]+/).map(Number); last = a.slice(-2); return `${F(a)} ${{ M: 'm', L: 'l', C: 'c' }[c]} `; }); };

  const func = (stops, pick) => { const s = [...stops].sort((a, b) => a.o - b.o); if (s[0].o > 0) s.unshift({ ...s[0], o: 0 }); if (s.at(-1).o < 1) s.push({ ...s.at(-1), o: 1 }); const seg = s.slice(1).map((b, i) => `<</FunctionType 2/Domain[0 1]/C0[${F(pick(s[i]))}]/C1[${F(pick(b))}]/N 1>>`); return seg.length === 1 ? seg[0] : `<</FunctionType 3/Domain[0 1]/Functions[${seg.join('')}]/Bounds[${F(s.slice(1, -1).map((x) => x.o))}]/Encode[${seg.map(() => '0 1').join(' ')}]>>`; };
  const shading = (p, box, cs, pick) => { const [x1, y1, x2, y2] = gradLine(p, box), rad = p.t === 'rad'; return `<</ShadingType ${rad ? 3 : 2}/ColorSpace ${cs}/Coords[${rad ? F([x1, y1, 0, x1, y1, Math.max(0.01, Math.hypot(x2 - x1, y2 - y1))]) : F([x1, y1, x2, y2])}]/Extend[true true]/Function ${func(p.s, pick)}>>`; };
  const gstate = (R, op, blend, mask) => { const m = blend && blend !== 'normal' ? `/BM/${BM[blend] || 'Normal'}` : ''; if (op >= 1 && !m && !mask) return ''; return `/${put('GS', R, `<</ca ${f(op)}/CA ${f(op)}${m}${mask ? `/SMask<</S/Luminosity/G ${mask} 0 R>>` : ''}>>`)} gs `; };
  const form = async (data, R, box, group = true) => stream(`/Type/XObject/Subtype/Form/BBox[${F([box.x, box.y, box.x + box.w, box.y + box.h])}]/Resources ${resDict(R)}${group ? `/Group<</S/Transparency/CS ${space === 'cmyk' ? '/DeviceCMYK' : space === 'gray' ? '/DeviceGray' : '/DeviceRGB'}/I true>>` : ''}`, data);

  // Sets a paint. Gives { set, before } where before opens a see-through mask if the gradient needs one.
  async function paint(R, p, box, base, line) {
    if (isPat(p)) { const R2 = Res(), t = p.tile; let s = t.bg ? `${setCol(R2, t.bg)} 0 0 ${f(t.w)} ${f(t.h)} re f ` : ''; for (const k of t.kids) s += await node(k, R2, ID); const at = await stream(`/Type/Pattern/PatternType 1/PaintType 1/TilingType 1/BBox[0 0 ${f(t.w)} ${f(t.h)}]/XStep ${f(t.w)}/YStep ${f(t.h)}/Matrix[${F(mul(base, patMatrix(p, box)))}]/Resources ${resDict(R2)}`, s); return { set: `/Pattern ${line ? 'CS' : 'cs'} /${put('P', R, `${at} 0 R`)} ${line ? 'SCN' : 'scn'} ` }; }
    if (isGrad(p)) {
      const at = add(`/Type/Pattern/PatternType 2/Matrix[${F(base)}]/Shading ${shading(p, box, CS, (s) => col(s.c))}`), set = `/Pattern ${line ? 'CS' : 'cs'} /${put('P', R, `${at} 0 R`)} ${line ? 'SCN' : 'scn'} `; let mask = null;
      if (p.s.some((s) => (s.a ?? 1) < 1)) { const pad = 1e4, B = { x: box.x - pad, y: box.y - pad, w: box.w + 2 * pad, h: box.h + 2 * pad }; const sh = shading(p, box, '/DeviceGray', (s) => [s.a ?? 1]); mask = await stream(`/Type/XObject/Subtype/Form/BBox[${F([B.x, B.y, B.x + B.w, B.y + B.h])}]/Resources<</Shading<</S ${sh}>>>>/Group<</S/Transparency/CS/DeviceGray/I true>>`, '/S sh'); }
      return { set, mask };
    }
    return { set: `${setCol(R, p, line)} ` };
  }
  async function picture(canvas, R) {
    const { width: w, height: h } = canvas, px = canvas.getContext('2d').getImageData(0, 0, w, h).data; let mask = '', clear = false; for (let i = 3; i < px.length; i += 4) if (px[i] < 255) { clear = true; break; }
    if (clear) { const a = new Uint8Array(w * h); for (let i = 0; i < a.length; i++) a[i] = px[i * 4 + 3]; mask = `/SMask ${await stream(`/Type/XObject/Subtype/Image/Width ${w}/Height ${h}/ColorSpace/DeviceGray/BitsPerComponent 8`, a)} 0 R`; }
    return `/${put('X', R, `${await stream(`/Type/XObject/Subtype/Image/Width ${w}/Height ${h}/ColorSpace ${CS}/BitsPerComponent 8${mask}`, CONV.run(px))} 0 R`)} Do `;
  }
  // base: from the shape's own coordinates to the start of the current stream
  async function node(k, R, base) {
    if (k.hide) return ''; const op = k.op ?? 1;
    if (k.fx?.some((e) => !e.off)) { // shadows and blurs have no vector form, so this object becomes a sharp see-through picture
      const all = visualBox(k), b = o.clipTo ? cut(all, o.clipTo) : all; if (!b) return ''; const s = Math.min((o.dpi || 300) / 96, Math.sqrt(24e6 / (b.w * b.h))), c = await paintCanvas(svgFor([{ ...k, op: 1, blend: 'normal' }], b, { size: { w: b.w * s, h: b.h * s } }), b.w * s, b.h * s);
      return `q ${gstate(R, op, k.blend)}${F([b.w, 0, 0, -b.h, b.x, b.y + b.h])} cm ${await picture(c, R)}Q\n`;
    }
    if (k.type === 'group') {
      const clip = k.clip && k.ch.length > 1, top = clip && k.ch.at(-1), list = clip ? k.ch.slice(0, -1) : k.ch, alone = op < 1 || (k.blend && k.blend !== 'normal');
      const R2 = alone ? Res() : R, B2 = alone ? ID : base; let s = ''; for (const c of list) s += await node(c, R2, B2);
      if (clip) { const t = shape(top); if (t) s = `q ${pathOps(moved(t.d, top.m))}W${top.rule === 'evenodd' ? '*' : ''} n ${s}Q\n`; }
      if (!alone) return s; const b = union([visualBox(k)]); if (!b) return '';
      return `q ${gstate(R, op, k.blend)}/${put('X', R, `${await form(s, R2, b)} 0 R`)} Do Q\n`;
    }
    if (k.type === 'image') { const img = new Image(); img.src = k.src; await img.decode(); const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d').drawImage(img, 0, 0); return `q ${gstate(R, op, k.blend)}${F(mul(k.m, [k.w, 0, 0, -k.h, 0, k.h]))} cm ${await picture(c, R)}Q\n`; }
    const sh = shape(k); if (!sh) return ''; const at = mul(base, k.m), list = parts(k, sh), both = op < 1 && list.length > 1; let s = '';
    const R2 = both ? Res() : R, B2 = both ? k.m : at;
    for (const p of list) {
      const v = k[p.paint], P = await paint(R2, v, sh.box, B2, p.stroke), g = gstate(R2, both ? 1 : op, both ? 'normal' : k.blend, P.mask), d = pathOps(p.d); s += `q ${F(k.m)} cm ${g}`;
      if (p.side) s += p.side === 'inside' ? `${d}W${k.rule === 'evenodd' ? '*' : ''} n ` : `${pathOps(OUTSIDE)}${d}W* n `;
      s += P.set + (p.stroke ? `${f(p.width)} w ${{ butt: 0, round: 1, square: 2 }[k.cap] || 0} J ${{ miter: 0, round: 1, bevel: 2 }[k.join] || 0} j 4 M ${k.dash ? `[${f(k.dash)} ${f(k.gap || k.dash)}] 0 d ` : ''}${d}S ` : `${d}f${p.paint === 'fill' && k.rule === 'evenodd' ? '*' : ''} `) + 'Q\n';
    }
    if (!both) return s; return `q ${gstate(R, op, k.blend)}/${put('X', R, `${await form(s, R2, visualBox(k))} 0 R`)} Do Q\n`;
  }

  const root = add(''), tree = add('/Type/Pages'), kids = [], PT = 0.75; objs[root].dict = `/Type/Catalog/Pages ${tree} 0 R`;
  for (const p of pages) {
    const b = p.box, bleed = o.bleed || 0, slug = o.marks ? 28 / PT : 0, m = bleed + slug, W = (b.w + 2 * m) * PT, H = (b.h + 2 * m) * PT, R = Res(), M = [PT, 0, 0, -PT, (m - b.x) * PT, H - (m - b.y) * PT], full = { x: b.x - bleed, y: b.y - bleed, w: b.w + 2 * bleed, h: b.h + 2 * bleed };
    o.clipTo = full; let s = `q ${F(M)} cm ${F([full.x, full.y, full.w, full.h])} re W n `; if (p.bg) s += `${setCol(R, p.bg)} ${F([full.x, full.y, full.w, full.h])} re f `;
    for (const k of p.kids) { const v = visualBox(k); if (v && v.x < full.x + full.w && v.x + v.w > full.x && v.y < full.y + full.h && v.y + v.h > full.y) s += await node(k, R, M); }
    s += 'Q\n';
    if (o.marks) s += marks(R, { L: m * PT, B: m * PT, R: W - m * PT, T: H - m * PT }, bleed * PT, W, H);
    const box = (n2, d) => `/${n2}[${F([d, d, W - d, H - d])}]`, c = await stream('', s);
    kids.push(add(`/Type/Page/Parent ${tree} 0 R${box('MediaBox', 0)}${box('CropBox', 0)}${box('BleedBox', slug * PT)}${box('TrimBox', m * PT)}/Resources ${resDict(R)}/Contents ${c} 0 R/Group<</S/Transparency/CS ${space === 'cmyk' ? '/DeviceCMYK' : space === 'gray' ? '/DeviceGray' : '/DeviceRGB'}>>`));
  }
  function marks(R, t, bl, W, H) { // crop marks, centre marks and colour bars, printed on every ink plate
    const reg = space === 'cmyk' ? `/${put('CS', R, '[/Separation /All /DeviceCMYK <</FunctionType 2/Domain[0 1]/C0[0 0 0 0]/C1[1 1 1 1]/N 1>>]')} CS 1 SCN` : space === 'gray' ? '0 G' : '0 0 0 RG'; const off = Math.max(bl, 5) + 2, len = 15; let s = `q ${reg} 0.25 w `;
    const L = (a, b, c, d) => { s += `${F([a, b])} m ${F([c, d])} l S `; };
    for (const x of [t.L, t.R]) { L(x, t.B - off, x, t.B - off - len); L(x, t.T + off, x, t.T + off + len); } for (const y of [t.B, t.T]) { L(t.L - off, y, t.L - off - len, y); L(t.R + off, y, t.R + off + len, y); }
    const cx = W / 2, cy = H / 2; for (const [x, y] of [[cx, t.B - bl - 14], [cx, t.T + bl + 14], [t.L - bl - 14, cy], [t.R + bl + 14, cy]]) { L(x - 6, y, x + 6, y); L(x, y - 6, x, y + 6); const k = 3 * 0.5523; s += `${F([x + 3, y])} m ${F([x + 3, y + k, x + k, y + 3, x, y + 3])} c ${F([x - k, y + 3, x - 3, y + k, x - 3, y])} c ${F([x - 3, y - k, x - k, y - 3, x, y - 3])} c ${F([x + k, y - 3, x + 3, y - k, x + 3, y])} c S `; }
    if (space === 'cmyk' && t.R - t.L > 150) [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1], [0, 1, 1, 0], [1, 0, 1, 0], [1, 1, 0, 0]].forEach((c, i) => { s += `${F(c)} k ${F([t.L + 24 + i * 9, t.T + bl + 9, 9, 9])} re f `; });
    return `${s}Q\n`;
  }
  objs[tree].dict += `/Kids[${kids.map((k) => `${k} 0 R`).join(' ')}]/Count ${kids.length}`;
  const pr = profile(id), now = new Date(), date = `(D:${now.toISOString().replace(/[-:T]/g, '').slice(0, 14)}Z)`;
  if (icc) objs[root].dict += `/OutputIntents[<</Type/OutputIntent/S/GTS_PDFX/OutputConditionIdentifier${txt(space === 'cmyk' ? pr.cond : id)}/OutputCondition${txt(space === 'cmyk' ? pr.name : id)}/RegistryName(http://www.color.org)/Info${txt(space === 'cmyk' ? pr.name : id)}/DestOutputProfile ${icc} 0 R>>]`;
  if (o.project) { const z = await deflate(enc.encode(o.project)), at = add(`/Type/VLProject/Length ${z.length}/Filter/FlateDecode`, z); objs[root].dict += `/PieceInfo<</VectorLine<</LastModified${date}/Private ${at} 0 R>>>>`; }
  const info = add(`/Title ${uni(o.title)}/Creator(VectorLine)/Producer(VectorLine)/CreationDate${date}/ModDate${date}/Trapped/False`);
  // Put the file together
  const out = [], at = []; let len = 0; const w = (x) => { const u = typeof x === 'string' ? Uint8Array.from(x, (c) => c.charCodeAt(0) & 255) : x; out.push(u); len += u.length; };
  w('%PDF-1.6\n%\xe2\xe3\xcf\xd3\n');
  for (let i = 1; i < objs.length; i++) { const q = objs[i]; at[i] = len; if (q.data === 'raw') w(`${i} 0 obj\n${q.dict}\nendobj\n`); else if (q.data) { w(`${i} 0 obj\n<<${q.dict}>>\nstream\n`); w(q.data); w('\nendstream\nendobj\n'); } else w(`${i} 0 obj\n<<${q.dict}>>\nendobj\n`); }
  const x = len; w(`xref\n0 ${objs.length}\n0000000000 65535 f \n${at.slice(1).map((a) => `${String(a).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size ${objs.length}/Root ${root} 0 R/Info ${info} 0 R/ID[<${hexId()}><${hexId()}>]>>\nstartxref\n${x}\n%%EOF\n`);
  return new Blob(out, { type: 'application/pdf' });
}
const hexId = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
const cut = (a, b) => { const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y), X = Math.min(a.x + a.w, b.x + b.w), Y = Math.min(a.y + a.h, b.y + b.h); return X > x && Y > y ? { x, y, w: X - x, h: Y - y } : null; };
const moved = (d, m) => d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => `${f(m[0] * x + m[2] * y + m[4])} ${f(m[1] * x + m[3] * y + m[5])}`);
export { boxOf, corners, inv, move, rotAt, scaleAt };

// Find a VectorLine project kept inside a PDF
export async function projectInPdf(buf) {
  const u = new Uint8Array(buf), key = enc.encode('/Type/VLProject/Length '); let i = -1;
  for (let k = u.length - key.length; k >= 0; k--) { if (u[k] === key[0] && key.every((c, j) => u[k + j] === c)) { i = k + key.length; break; } }
  if (i < 0) return null; let len = 0; while (u[i] >= 48 && u[i] <= 57) len = len * 10 + u[i++] - 48; while (String.fromCharCode(...u.subarray(i, i + 7)) !== 'stream\n') i++;
  i += 7; return new Response(new Blob([u.subarray(i, i + len)]).stream().pipeThrough(new DecompressionStream('deflate'))).text();
}
