// Starting points. Each one is a normal design, so every part can be changed.
import { ID, move, mul, pt, rotAt, uid } from '../lib/geo.js';
import { make, polyAspect } from '../lib/nodes.js';

const R = (x, y, w, h, fill, p) => make('rect', { w, h, fill, r: 0, m: move(x, y), ...p });
const E = (cx, cy, w, h, fill, p) => make('ellipse', { w, h, fill, m: move(cx - w / 2, cy - h / 2), ...p });
const T = (text, x, y, size, font, weight, fill, p) => make('text', { text, font, weight, size, lead: 1.1, track: 0, align: 'center', slant: 0, upper: false, curve: 0, fill, m: move(x, y), ...p });
const G = (name, ...ch) => ({ id: uid(), type: 'group', name, op: 1, ch: ch.flat() });
const Star = (cx, cy, D, n, ratio, fill, p) => { const a = polyAspect({ n, star: true, ratio }), w = a.w * D, h = a.h * D; return make('poly', { n, star: true, ratio, w, h, fill, m: move(cx - w / 2, cy - D / 2), ...p }); };
// Reads simple path text: M, L, C and Z with absolute numbers
export function P(d, fill, p) {
  const subs = []; let s;
  for (const [, c, nums] of d.matchAll(/([MLCZ])([^MLCZ]*)/g)) {
    const v = (nums.match(/-?[\d.]+/g) || []).map(Number);
    if (c === 'M') { s = { closed: false, pts: [pt(v[0], v[1])] }; subs.push(s); } else if (c === 'L') for (let i = 0; i < v.length; i += 2) s.pts.push(pt(v[i], v[i + 1]));
    else if (c === 'C') for (let i = 0; i < v.length; i += 6) { s.pts.at(-1).o = { x: v[i], y: v[i + 1] }; s.pts.push(pt(v[i + 4], v[i + 5], { x: v[i + 2], y: v[i + 3] })); }
    else { const a = s.pts[0], z = s.pts.at(-1); if (s.pts.length > 2 && a.x === z.x && a.y === z.y) { a.i = z.i; s.pts.pop(); } s.closed = true; }
  }
  return make('path', { subs, fill, m: ID, ...p });
}
const turn = (n, deg, x, y) => ({ ...n, id: uid(), m: mul(rotAt(deg, x, y), n.m) });
const around = (n, count, x, y) => Array.from({ length: count }, (_, k) => turn(n, (360 / count) * k, x, y));
const doc = (name, w, h, bg, kids, unit = 'px') => ({ v: 1, id: uid() + uid(), name, unit, boards: [{ id: uid(), name: 'Artboard 1', x: 0, y: 0, w, h, bg }], kids, guides: { x: [], y: [] } });

export const TEMPLATES = [
  { id: 'coffee', name: 'Coffee roaster badge', kind: 'Logo', make: () => doc('Coffee roaster badge', 1000, 1000, '#f2dcc2', [
    E(500, 500, 820, 820, '#26302b'), E(500, 500, 770, 770, null, { stroke: '#f2dcc2', sw: 5 }), E(500, 500, 500, 500, '#e09f6d'),
    { id: uid(), type: 'group', name: 'Mountain scene', clip: true, op: 1, ch: [E(590, 410, 110, 110, '#f2dcc2'), P('M230 640L345 470L372 462L392 440L604 436L628 458L660 466L780 640L780 780L230 780Z', '#6b2d1a'), P('M230 640C310 600 380 620 460 650C560 688 650 680 780 625L780 780L230 780Z', '#b5532f'), E(500, 500, 500, 500, '#ffffff')] },
    T('FLATTOP COFFEE', 500, 207, 78, 'league-spartan', 900, '#f2dcc2', { curve: 44, track: 40 }), T('small batch roasters', 500, 855, 46, 'league-spartan', 400, '#f2dcc2', { curve: -27, track: 60 }), Star(163, 560, 40, 4, 0.35, '#e09f6d'), Star(837, 560, 40, 4, 0.35, '#e09f6d')]) },
  { id: 'florist', name: 'Florist mark', kind: 'Logo', make: () => doc('Florist mark', 1000, 1000, '#fff6ec', [
    G('Flower', around(P('M500 400C440 340 440 240 500 170C560 240 560 340 500 400Z', '#d81e5b', { blend: 'multiply', op: 0.85 }), 8, 500, 410)), E(500, 410, 74, 74, '#fff6ec'),
    T('Protea & Fern', 500, 790, 118, 'dm-serif-display', 400, '#3a5a40'), T('FLOWERS FOR EVERY TABLE', 500, 858, 30, 'jost', 400, '#3a5a40', { track: 220 })]) },
  { id: 'monogram', name: 'Letter N mark', kind: 'Logo', make: () => doc('Letter N mark', 1000, 1000, '#2b3cff', [
    G('N', P('M300 660L300 240L400 240L400 660Z', '#ffffff'), P('M400 240L600 540L600 660L400 360Z', '#9db4ff'), P('M600 240L700 240L700 660L600 660Z', '#ffffff')), T('nordhaven', 500, 830, 112, 'outfit', 500, '#ffffff', { track: -20 })]) },
  { id: 'sneaker', name: 'Streetwear wordmark', kind: 'Logo', make: () => doc('Streetwear wordmark', 1200, 900, '#ffd91a', [
    P('M120 560L1100 470L1080 540L140 628Z', '#c8192a'), T('CORNER\nKICKS', 600, 420, 250, 'anton', 400, '#1b1a17', { slant: 12, lead: 1.02, track: 5 }), Star(985, 230, 130, 5, 0.42, '#c8192a')]) },
  { id: 'jazz', name: 'Jazz night poster', kind: 'Poster', make: () => doc('Jazz night poster', 1122.52, 1587.4, '#1a093e', [
    E(561, 640, 980, 980, { t: 'lin', a: 90, s: [{ o: 0, c: '#ffbd00' }, { o: 0.55, c: '#e0218a' }, { o: 1, c: '#5a189a' }] }),
    ...[0, 1, 2, 3, 4, 5].map((k) => R(0, 700 + k * 74, 1122.52, 10 + k * 9, '#1a093e')),
    T('JAZZ', 561, 610, 460, 'big-shoulders', 900, '#fff4d6', { track: -10 }), T('after dark', 561, 760, 170, 'yellowtail', 400, '#ffbd00'),
    T('Friday 12 March, 8pm', 80, 1366, 42, 'syne', 800, '#fff4d6', { align: 'left' }), T('The Blue Room, 14 Long Street', 80, 1430, 40, 'syne', 500, '#fff4d6', { align: 'left' }), T('R150', 1042, 1430, 120, 'big-shoulders', 900, '#ffbd00', { align: 'right' })], 'mm') },
  { id: 'market', name: 'Market day poster', kind: 'Poster', make: () => doc('Market day poster', 1080, 1350, '#f9c74f', [
    G('Rays', around(P('M540 620L430 -560L650 -560Z', '#f8961e', { op: 0.75 }), 12, 540, 620)), E(540, 620, 800, 800, '#f94144'), E(540, 620, 740, 740, null, { stroke: '#fff6ec', sw: 6, dash: 4, gap: 20, cap: 'round' }),
    T('Sunday', 540, 580, 184, 'shrikhand', 400, '#fff6ec'), T('MARKET', 540, 720, 136, 'bowlby-one', 400, '#f9c74f', { track: -10 }), R(0, 1110, 1080, 240, '#277da1'),
    T('Fresh bread, fruit, flowers and live music', 540, 1200, 42, 'poppins', 700, '#fff6ec'), T('Every Sunday, 9am to 2pm, Old Station Yard', 540, 1268, 36, 'poppins', 500, '#fff6ec')]) },
  { id: 'expo', name: 'Exhibition poster', kind: 'Poster', make: () => { const q = 280.63, c = ['#ff5a1f', '#1b1a17', '#c9bfae'], bits = [];
    const cell = [[0, 0, 0], [1, 1, 1], [2, 2, 3], [0, 3, 2], [1, 0, 2], [2, 1, 0], [0, 2, 1], [1, 3, 0], [2, 0, 1], [0, 1, 3], [1, 2, 2], [0, 3, 0]];
    cell.forEach(([col, , rot], i) => { const x = (i % 4) * q, y = Math.floor(i / 4) * q, k = q * 0.5523; bits.push(turn(P(`M${x} ${y + q}L${x} ${y}C${x + k} ${y} ${x + q} ${y + q - k} ${x + q} ${y + q}Z`, c[col]), rot * 90, x + q / 2, y + q / 2)); });
    return doc('Exhibition poster', 1122.52, 1587.4, '#f3ede2', [G('Pattern', bits), T('Form &\nFollow', 60, 1090, 210, 'archivo-black', 400, '#1b1a17', { align: 'left', lead: 0.95, track: -30 }), T('New graphic design\nfrom Cape Town', 60, 1420, 40, 'work-sans', 700, '#1b1a17', { align: 'left', lead: 1.25 }), T('1 to 30 June\nHarbour Gallery', 1062, 1420, 40, 'work-sans', 400, '#1b1a17', { align: 'right', lead: 1.25 })], 'mm'); } },
  { id: 'sale', name: 'Sale post', kind: 'Social', make: () => doc('Sale post', 1080, 1350, '#ff70a6', [
    Star(540, 600, 1180, 20, 0.82, '#ffd670'), T('BIG', 540, 520, 330, 'titan-one', 400, '#1a093e', { track: -10 }), T('weekend', 540, 660, 170, 'pacifico', 400, '#ff70a6', { stroke: '#1a093e', sw: 0 }), T('SALE', 540, 910, 300, 'titan-one', 400, '#1a093e', { track: -10 }),
    R(190, 1175, 700, 110, '#1a093e', { r: 55 }), T('Up to 40% off, ends Monday', 540, 1246, 44, 'poppins', 700, '#ffffff')]) },
  { id: 'card', name: 'Business card', kind: 'Print', make: () => doc('Business card', 340.16, 188.98, '#f7f4ea', [
    R(0, 0, 96, 188.98, '#0b3954'), P('M48 62C62 82 74 94 74 110C74 124 62 134 48 134C34 134 22 124 22 110C22 94 34 82 48 62Z', '#ff5a5f'), T('Amahle Jacobs', 118, 66, 23, 'figtree', 800, '#0b3954', { align: 'left' }), T('Plumber, all hours', 118, 84, 11, 'figtree', 400, '#087e8b', { align: 'left' }), T('021 555 0148\nhello@clearpipe.example\nWoodstock, Cape Town', 118, 128, 10, 'figtree', 400, '#0b3954', { align: 'left', lead: 1.5 })], 'mm') },
];
