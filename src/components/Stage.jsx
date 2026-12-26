// The canvas: draws the design and turns pointer movement into changes.
import { createElement, memo, useEffect, useRef, useState } from 'react';
import { S, set, use, push, change, editNodes, emit, toast, node, selected, liveNodes, addNodes, topId, canEdit, toWorld, zoomTo, board, withKids } from '../lib/store.js';
import { ID, ap, clamp, dist, hits, inv, mapSubs, move, mul, nearest, pt, r2, rectFrom, rotAt, scaleAt, splitSub, subsToD, uid, corners, boxOf } from '../lib/geo.js';
import { clone, find, frame, leaves, make, mapIds, pathTo, polyAspect, shape, toPath, transform, worldBox } from '../lib/nodes.js';
import { draw, gradLine, isGrad, mat } from '../lib/render.js';
import { proofKey, tint } from '../lib/colour.js';
import * as V2 from '../lib/advanced.js';
import * as C from '../lib/combine.js';
import { addImage, smoothPt, cornerPt } from '../lib/actions.js';
import { readImage } from '../lib/files.js';
import TextEditor from './TextEditor.jsx';

const BLUE = '#2b3cff', SNAP = '#ff2e7e';
const Node = memo(function Node({ n, fv, edit }) {
  if (edit === n.id) return draw(n.curve || n.on ? { ...n, curve: 0, on: null, m: n.on ? editAt(n) : n.m } : n, createElement, null);
  return draw(n, createElement, (c) => <Node key={c.id} n={c} fv={fv} edit={edit} />);
});
export const editAt = (n) => { const p = n.on.pts[0]; return mul(n.m, move(p.x, p.y)); };
const ang45 = (a, b) => { const d = dist(a, b), r = Math.round(Math.atan2(b.y - a.y, b.x - a.x) / (Math.PI / 4)) * (Math.PI / 4); return { x: a.x + Math.cos(r) * d, y: a.y + Math.sin(r) * d }; };

export default function Stage() {
  const doc = use((s) => s.doc), view = use((s) => s.view), sel = use((s) => s.sel), tool = use((s) => s.tool), fv = use(proofKey);
  const edit = use((s) => s.edit), outline = use((s) => s.outline), grid = use((s) => s.grid), size = use((s) => s.size), enter = use((s) => s.enter), keys = use((s) => s.keys), active = use((s) => s.board);
  const box = useRef(), drag = useRef(null), fingers = useRef(new Map()), lastTap = useRef({ t: 0 }), penRef = useRef(null);
  const [lines, setLines] = useState(null), [marquee, setMarquee] = useState(null), [label, setLabel] = useState(null), [ink, setInk] = useState(null);
  const [hover, setHover] = useState(null), [space, setSpace] = useState(false), [pen, setPenState] = useState(null), [parts, setParts] = useState(null), [picked, setPicked] = useState([]), [cv, setCvState] = useState(null), pivot = use((s) => s.pivot), cvRef = useRef(null), quad = useRef(null);
  const setCv = (c) => { cvRef.current = c; setCvState(c); };
  const setPen = (p) => { penRef.current = p; setPenState(p); };
  const mode = space ? 'hand' : tool;

  useEffect(() => {
    const el = box.current, ro = new ResizeObserver(() => set({ size: { w: el.clientWidth, h: el.clientHeight } })); ro.observe(el);
    const wheel = (e) => { e.preventDefault(); const r = el.getBoundingClientRect(); if (e.ctrlKey || e.metaKey) zoomTo(S.view.z * Math.exp(-clamp(e.deltaY, -60, 60) * 0.01), e.clientX - r.left, e.clientY - r.top); else set({ view: { ...S.view, x: S.view.x - (e.shiftKey ? e.deltaY : e.deltaX), y: S.view.y - (e.shiftKey ? 0 : e.deltaY) } }); };
    el.addEventListener('wheel', wheel, { passive: false });
    const typing = (e) => /INPUT|TEXTAREA|SELECT/.test(e.target.tagName);
    const down = (e) => { if (e.code === 'Space' && !typing(e) && e.target.tagName !== 'BUTTON') { e.preventDefault(); setSpace(true); } if ((e.key === 'Enter' || e.key === 'Escape') && penRef.current) endPen(); if ((e.key === 'Enter' || e.key === 'Escape') && cvRef.current) { e.stopImmediatePropagation(); setCv(null); emit('create:curve'); } };
    const up = (e) => { if (e.code === 'Space') setSpace(false); };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    return () => { ro.disconnect(); el.removeEventListener('wheel', wheel); window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, []);
  useEffect(() => { if (tool !== 'pen') setPen(null); if (tool !== 'curve') setCv(null); setHover(null); }, [tool]);
  useEffect(() => { set({ pivot: null }); quad.current = null; }, [tool, sel]);
  useEffect(() => { if (cvRef.current && !find(doc.kids, cvRef.current.id)) setCv(null); }, [doc]);
  useEffect(() => { if (pen && !find(doc.kids, pen.id)) setPen(null); }, [doc]);
  // Shape Builder needs the separate pieces of whatever is selected
  useEffect(() => {
    let live = true; setPicked((p) => (p.length ? [] : p));
    if (tool !== 'build' || drag.current) { setParts(null); return; }
    const list = selected(); if (!list.length) { setParts(null); return; }
    C.loadPaper().then(() => { if (live) try { setParts(C.regions(list)); } catch { setParts(null); } });
    return () => { live = false; };
  }, [tool, sel, doc, fv]);
  function endPen() { const p = penRef.current; if (p) { const n = node(p.id); if (n && n.subs[p.s]?.pts.length < 2) set({ doc: withKids(mapIds(S.doc.kids, new Set([p.id]), () => null))(S.doc), sel: [] }); setPen(null); emit('pen:end'); } }

  // ---- Finding what is under the pointer
  const local = (e) => { const r = box.current.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const px = (v) => v / S.view.z;
  function leafAt(e) {
    const look = (x, y) => { for (const el of document.elementsFromPoint(x, y)) { const id = el.dataset?.id; if (id && box.current.contains(el) && canEdit(id)) return id; } return null; };
    const r = e.pointerType === 'touch' ? 12 : 5;
    for (const [dx, dy] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) { const id = look(e.clientX + dx, e.clientY + dy); if (id) return id; }
    const q = local(e), p = toWorld(q.x, q.y);
    return leaves(S.doc.kids).filter((n) => n.type === 'text' && canEdit(n.id)).reverse().find((n) => { const s = shape(n); if (!s) return false; const l = ap(inv(n.m), p.x, p.y), b = s.box; return l.x >= b.x && l.x <= b.x + b.w && l.y >= b.y && l.y <= b.y + b.h; })?.id || null;
  }

  // A shape with no fill can still be picked by its middle
  function hollowAt(p, ids) {
    const list = leaves(S.doc.kids).filter((n) => !n.fill && n.type !== 'text' && n.type !== 'image' && canEdit(n.id) && (!ids || pathTo(S.doc.kids, n.id).some((k) => ids.includes(k.id)))).reverse();
    return list.find((n) => { const el = box.current.querySelector(`path[data-id="${n.id}"]`), l = ap(inv(n.m), p.x, p.y); return el && shape(n)?.subs.some((q) => q.closed) && el.isPointInFill(new DOMPoint(l.x, l.y)); })?.id || null;
  }

  // ---- Snapping to artboards, other objects, guides and the grid
  function magnets(skip = []) {
    if (!S.snap) return { x: [], y: [] };
    const no = new Set(skip), X = [...S.doc.guides.x], Y = [...S.doc.guides.y];
    const add = (b) => { if (b) { X.push(b.x, b.x + b.w / 2, b.x + b.w); Y.push(b.y, b.y + b.h / 2, b.y + b.h); } };
    S.doc.boards.forEach(add);
    const kids = S.enter ? node(S.enter)?.ch || [] : S.doc.kids;
    kids.filter((n) => !no.has(n.id) && !n.hide).slice(-300).forEach((n) => add(worldBox(n)));
    return { x: X, y: Y };
  }
  const GRID = 20;
  function pull(vals, list) { // smallest move that lines one of vals up with a magnet
    let best = null; const reach = px(6);
    for (const v of vals) for (const m of list) { const d = m - v; if (Math.abs(d) < reach && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, at: m }; }
    if (!best && S.grid) { const d = Math.round(vals[0] / GRID) * GRID - vals[0]; if (Math.abs(d) < reach * 2) best = { d, at: null }; }
    return best;
  }
  function snapPt(p, mag, show = true) { const a = pull([p.x], mag.x), b = pull([p.y], mag.y); if (show) setLines({ x: a?.at, y: b?.at }); return { x: p.x + (a?.d || 0), y: p.y + (b?.d || 0) }; }

  // ---- Tools. Each returns { move, up } while the pointer is down.
  const finish = (base) => { if (S.doc !== base) push(base); };
  function startMove(e, p, ids) {
    const base = S.doc, nodes = ids.map((id) => find(base.kids, id)), b0 = nodes.length && boxOf(nodes.map(worldBox).filter(Boolean).flatMap(corners)), mag = magnets(ids); let went = false, M = null, copies = null;
    return {
      move(q, ev) {
        if (!went && dist(p, q) < px(ev.pointerType === 'touch' ? 6 : 3)) return; went = true;
        let x = q.x - p.x, y = q.y - p.y; if (ev.shiftKey) { if (Math.abs(x) > Math.abs(y)) y = 0; else x = 0; }
        const a = pull([b0.x + x, b0.x + b0.w / 2 + x, b0.x + b0.w + x], mag.x), c = pull([b0.y + y, b0.y + b0.h / 2 + y, b0.y + b0.h + y], mag.y);
        if (a && !(ev.shiftKey && !x)) x += a.d; if (c && !(ev.shiftKey && !y)) y += c.d; setLines({ x: a?.at, y: c?.at }); M = move(x, y);
        if (ev.altKey) { copies ||= nodes.map(clone); const last = ids.at(-1); const moved = copies.map((n) => transform(n, M)); set({ doc: { ...base, kids: mapIds(base.kids, new Set([last]), (n) => [n, ...moved]) }, sel: copies.map((n) => n.id) }); }
        else { liveNodes(base, ids, (n) => transform(n, M)); if (S.sel !== ids) set({ sel: ids }); }
      },
      up(q, ev) { if (went) { finish(base); set({ last: { M, copy: ev.altKey } }); emit('move'); if (ev.altKey) emit('duplicate'); } return went; },
    };
  }
  function startMarquee(p, keep, done) {
    return { move(q) { setMarquee(rectFrom(p, q)); }, up(q) { const r = rectFrom(p, q); setMarquee(null); done(r.w > px(3) || r.h > px(3) ? r : null, keep); } };
  }
  function startResize(p, hx, hy) {
    const base = S.doc, ids = S.sel, nodes = selected(), f = frame(nodes), I = inv(f.B), mag = magnets(ids);
    const only = nodes.length === 1 ? nodes[0] : null, keepDefault = only && ['text', 'image'].includes(only.type), area = only?.type === 'text' && only.w && hx !== 0.5 && hy === 0.5;
    return {
      move(q0, ev) {
        const q = f.B[1] || f.B[2] ? q0 : snapPt(q0, { x: hx === 0.5 ? [] : mag.x, y: hy === 0.5 ? [] : mag.y });
        const l = ap(I, q.x, q.y), ax = ev.altKey ? 0.5 : 1 - hx, ay = ev.altKey ? 0.5 : 1 - hy;
        let sx = hx === 0.5 ? 1 : (l.x - ax) / (hx - ax), sy = hy === 0.5 ? 1 : (l.y - ay) / (hy - ay);
        if (area) { const w = Math.max(20, only.w * Math.abs(sx)), o = hx === 0 ? ap(only.m, only.w - w, 0) : { x: only.m[4], y: only.m[5] }; liveNodes(base, ids, (n) => ({ ...n, w, m: [...n.m.slice(0, 4), o.x, o.y] })); return; }
        if (ev.shiftKey || keepDefault) { if (hx === 0.5) { if (ev.shiftKey) sx = Math.abs(sy); } else if (hy === 0.5) { if (ev.shiftKey) sy = Math.abs(sx); } else { const k = Math.max(Math.abs(sx), Math.abs(sy)); sx = k * (Math.sign(sx) || 1); sy = k * (Math.sign(sy) || 1); } }
        const lim = (s) => (Math.abs(s) < 0.002 ? 0.002 * (Math.sign(s) || 1) : s); sx = lim(sx); sy = lim(sy);
        const M = mul(mul(f.B, scaleAt(sx, sy, hx === 0.5 ? 0.5 : ax, hy === 0.5 ? 0.5 : ay)), I);
        liveNodes(base, ids, (n) => transform(n, M, S.scaleLook)); const g = frame(selected()); if (g) setLabel({ p: q0, t: `${Math.round(g.w)} × ${Math.round(g.h)}` });
      },
      up() { finish(base); if (S.doc !== base) emit('resize'); },
    };
  }
  function startRotate(p) {
    const base = S.doc, ids = S.sel, f = frame(selected()), c = ap(f.B, 0.5, 0.5), a0 = Math.atan2(p.y - c.y, p.x - c.x), th0 = (Math.atan2(f.B[1], f.B[0]) * 180) / Math.PI; let M = null;
    return {
      move(q, ev) { let d = ((Math.atan2(q.y - c.y, q.x - c.x) - a0) * 180) / Math.PI; let to = th0 + d; to = ev.shiftKey ? Math.round(to / 15) * 15 : Math.abs(to - Math.round(to / 45) * 45) < 2 ? Math.round(to / 45) * 45 : Math.round(to); d = to - th0; M = rotAt(d, c.x, c.y); liveNodes(base, ids, (n) => transform(n, M)); setLabel({ p: q, t: `${((Math.round(to) % 360) + 360) % 360}°` }); },
      up() { finish(base); if (M) { set({ last: { M, copy: false } }); emit('rotate'); } },
    };
  }
  function startRadius(p) {
    const base = S.doc, n = selected()[0], I = inv(n.m), max = Math.min(n.w, n.h) / 2, k0 = ap(I, p.x, p.y), r0 = Math.min(n.r || 0, max);
    return { move(q) { const l = ap(I, q.x, q.y), r = clamp(r0 + (l.x - k0.x + l.y - k0.y) / 2, 0, max); liveNodes(base, [n.id], (x) => ({ ...x, r })); setLabel({ p: q, t: `Corner ${Math.round(r)}` }); }, up() { finish(base); emit('radius'); } };
  }
  function startShape(e, p0) {
    const base = S.doc, mag = magnets(), p = snapPt(p0, mag, false), t = S.tool, centred = t === 'poly' || t === 'star'; let n = null;
    const st = { ...S.style }; if (t === 'line') { st.fill = null; st.stroke ||= S.style.fill || '#111111'; } if (!st.fill && !st.stroke) st.stroke = '#111111';
    const id = uid();
    return {
      move(q0, ev) {
        if (!n && dist(p0, q0) < px(3)) return;
        let q = snapPt(q0, mag);
        if (t === 'line') { if (ev.shiftKey) q = ang45(p, q); n = make('path', { ...st, id, subs: [{ closed: false, pts: [pt(0, 0), pt(q.x - p.x, q.y - p.y)] }], m: move(p.x, p.y) }); setLabel({ p: q0, t: `${Math.round(dist(p, q))}` }); }
        else if (centred) { const R = dist(p, q), cfg = t === 'star' ? { star: true, ...S.star } : { ...S.poly }, a = polyAspect(cfg), top = make('poly', { ...st, id, ...cfg, w: a.w * 2 * R, h: a.h * 2 * R }); n = { ...top, m: move(p.x - top.w / 2, p.y - R) }; setLabel({ p: q0, t: `${Math.round(n.w)} × ${Math.round(n.h)}` }); }
        else {
          let w = q.x - p.x, h = q.y - p.y; if (ev.shiftKey) { const m = Math.max(Math.abs(w), Math.abs(h)); w = m * (Math.sign(w) || 1); h = m * (Math.sign(h) || 1); }
          const r = ev.altKey ? { x: p.x - Math.abs(w), y: p.y - Math.abs(h), w: Math.abs(w) * 2, h: Math.abs(h) * 2 } : { x: Math.min(p.x, p.x + w), y: Math.min(p.y, p.y + h), w: Math.abs(w), h: Math.abs(h) };
          n = make(t, { ...st, id, w: Math.max(r.w, 0.5), h: Math.max(r.h, 0.5), m: move(r.x, r.y), ...(t === 'rect' && { r: 0 }) }); setLabel({ p: q0, t: `${Math.round(n.w)} × ${Math.round(n.h)}` });
        }
        set({ doc: { ...base, kids: S.enter ? mapIds(base.kids, new Set([S.enter]), (g) => ({ ...g, ch: g.clip ? [n, ...g.ch] : [...g.ch, n] })) : [...base.kids, n] }, sel: [id] });
      },
      up() { if (n) { finish(base); emit(`create:${t}`); set({ tool: 'select' }); } else { const hit = leafAt(e); if (hit) set({ tool: 'select', sel: [topId(hit)] }); else toast('Press and drag to draw the shape'); } },
    };
  }
  function startText(e, p) {
    const hit = leafAt(e), n = hit && node(hit);
    if (n?.type === 'text') { set({ sel: [n.id], edit: n.id }); return null; }
    return {
      move(q) { setMarquee(rectFrom(p, q)); },
      up(q) {
        setMarquee(null); const r = rectFrom(p, q), area = r.w > px(20) && r.h > px(12), size = area ? Math.min(S.type.size, Math.max(12, r.h * 0.6)) : S.type.size;
        const t = make('text', { ...S.type, size, curve: 0, ...S.style, fill: S.style.fill || '#111111', stroke: null, text: '', m: move(area ? r.x : p.x, area ? r.y : p.y), ...(area && { w: r.w }) });
        addNodes([t], { edit: t.id, tool: 'select' });
      },
    };
  }
  function startPencil(p) {
    const P = [p]; setInk([p]);
    return { move(q) { if (dist(P.at(-1), q) > px(2)) { P.push(q); setInk([...P]); } }, async up() {
      setInk(null); if (P.length < 3) return; const near = dist(P[0], P.at(-1)) < px(14) && P.length > 12;
      const subs = await C.smoothen(P, px(4) ** 2); if (!subs.length) return; if (near) { const s = subs[0]; const z = s.pts.pop(); s.pts[0].i = z.i && { x: z.i.x + s.pts[0].x - z.x, y: z.i.y + s.pts[0].y - z.y }; s.closed = true; }
      const st = near ? S.style : { ...S.style, fill: null, stroke: S.style.stroke || S.style.fill || '#111111', cap: 'round', join: 'round' };
      addNodes([make('path', { ...st, subs })]); emit('create:pencil');
    } };
  }

  // ---- Pen
  const penHit = (p, n, keysToo = true) => { // what the pen would do here
    const reach = px(9), cur = penRef.current;
    if (cur) { const c = node(cur.id); if (!c) return null; const s = c.subs[cur.s], I = inv(c.m), l = ap(I, p.x, p.y); if (s.pts.length > 1 && dist(s.pts[0], l) < reach) return { kind: 'close' }; if (dist(s.pts.at(-1), l) < reach) return { kind: 'last' }; return null; }
    if (n?.type !== 'path' || !keysToo) return null;
    const l = ap(inv(n.m), p.x, p.y);
    for (let i = 0; i < n.subs.length; i++) for (let j = 0; j < n.subs[i].pts.length; j++) if (dist(n.subs[i].pts[j], l) < reach) { const s = n.subs[i], end = !s.closed && (j === 0 || j === s.pts.length - 1); return { kind: end ? 'go' : 'remove', s: i, j }; }
    const q = nearest(n.subs, l); return q && q.d < px(6) ? { kind: 'add', ...q } : null;
  };
  function startPen(p0, e) {
    const mag = magnets(penRef.current ? [penRef.current.id] : []); let cur = penRef.current; const only = selected().length === 1 ? selected()[0] : null, hit = penHit(p0, only);
    if (!cur && hit?.kind === 'add') { change((d) => withKids(mapIds(d.kids, new Set([only.id]), (n) => ({ ...n, subs: n.subs.map((s, i) => (i === hit.s ? splitSub(s, hit.k, hit.t) : s)) })))(d)); emit('pen:add'); return null; }
    if (!cur && hit?.kind === 'remove') { change((d) => withKids(mapIds(d.kids, new Set([only.id]), (n) => { const subs = n.subs.map((s, i) => (i === hit.s ? { ...s, pts: s.pts.filter((_, j) => j !== hit.j) } : s)).filter((s) => s.pts.length > 1); return subs.length ? { ...n, subs } : null; }))(d)); return null; }
    if (!cur && hit?.kind === 'go') { if (hit.j === 0) change((d) => withKids(mapIds(d.kids, new Set([only.id]), (n) => ({ ...n, subs: n.subs.map((s, i) => (i === hit.s ? { ...s, pts: [...s.pts].reverse().map((q) => ({ ...q, i: q.o, o: q.i })) } : s)) })))(d)); setPen({ id: only.id, s: hit.s }); return null; }
    const edit1 = (base, fn) => set({ doc: withKids(mapIds(base.kids, new Set([cur.id]), (n) => ({ ...n, subs: n.subs.map((s, i) => (i === cur.s ? fn(s, inv(n.m)) : s)) })))(base) });
    const L = (I, q) => { const a = ap(I, q.x, q.y); return { x: a.x, y: a.y }; };
    if (cur && hit?.kind === 'last') { push(); edit1(S.doc, (s) => ({ ...s, pts: s.pts.map((q, i) => (i === s.pts.length - 1 ? { ...q, o: null, smooth: false } : q)) })); return null; }
    if (cur && hit?.kind === 'close') {
      const base = S.doc; const close = (h) => edit1(base, (s, I) => { const a = s.pts[0], q = h && L(I, h); return { ...s, closed: true, pts: [{ ...a, ...(q && { i: { x: 2 * a.x - q.x, y: 2 * a.y - q.y } }) }, ...s.pts.slice(1)] }; }); close(null);
      return { move(q) { if (dist(p0, q) > px(4)) close(q); }, up() { push(base); setPen(null); emit('pen:close'); emit('create:pen'); } };
    }
    const base = S.doc; let p = snapPt(p0, mag, false);
    if (!cur) { const n = make('path', { ...S.style, ...(S.style.stroke || S.style.fill ? {} : { stroke: '#111111' }), subs: [{ closed: false, pts: [] }] }); set({ doc: { ...base, kids: S.enter ? mapIds(base.kids, new Set([S.enter]), (g) => ({ ...g, ch: g.clip ? [n, ...g.ch] : [...g.ch, n] })) : [...base.kids, n] }, sel: [n.id], keys: [] }); cur = { id: n.id, s: 0 }; }
    else if (e.shiftKey) { const n = node(cur.id), a = n.subs[cur.s].pts.at(-1); p = ang45(ap(n.m, a.x, a.y), p); }
    const from = S.doc, add = (h) => edit1(from, (s, I) => { const a = L(I, p), q = h && L(I, h); return { ...s, pts: [...s.pts, { ...pt(a.x, a.y, q && { x: 2 * a.x - q.x, y: 2 * a.y - q.y }, q), ...(q && { smooth: true }) }] }; });
    add(null); setPen(cur); let curved = false;
    return { move(q, ev) { if (dist(p, q) > px(4)) { curved = true; add(ev.shiftKey ? ang45(p, q) : q); } }, up() { push(base); emit('pen:point'); if (curved) emit('pen:curve'); } };
  }

  // ---- Direct selection
  function startPoints(e, p) {
    const h = e.target.dataset?.h, k = e.target.dataset?.p; let n = selected()[0];
    if (n && (h || k)) {
      const base = S.doc; let from = base;
      if (n.type !== 'path') { from = withKids(mapIds(base.kids, new Set([n.id]), toPath))(base); n = find(from.kids, n.id); set({ doc: from }); }
      const I = inv(n.m), l0 = ap(I, p.x, p.y), id = n.id, live = (fn) => set({ doc: withKids(mapIds(from.kids, new Set([id]), (x) => ({ ...x, subs: x.subs.map((s, i) => ({ ...s, pts: s.pts.map((q, j) => fn(q, `${i}:${j}`)) })) })))(from) });
      if (h) { const [i, j, side] = h.split(':'), key = `${i}:${j}`, other = side === 'i' ? 'o' : 'i';
        return { move(q, ev) { const l = ap(I, q.x, q.y); live((a, kk) => { if (kk !== key) return a; const b = { ...a, [side]: { x: l.x, y: l.y } }; if (a.smooth && !ev.altKey) { const d = a[other] ? dist(a, a[other]) : 0, z = dist(a, l) || 1; b[other] = a[other] && { x: a.x - ((l.x - a.x) / z) * d, y: a.y - ((l.y - a.y) / z) * d }; } else if (ev.altKey) b.smooth = false; return b; }); }, up() { finish(base); emit('handle'); } }; }
      const now = Date.now(); if (lastTap.current.k === k && now - lastTap.current.t < 400) { lastTap.current = { t: 0 }; const [i, j] = k.split(':').map(Number); live((a, kk) => { if (kk !== k) return a; const P = n.subs[i].pts; return a.i || a.o ? cornerPt(a) : smoothPt(a, P[(j + P.length - 1) % P.length], P[(j + 1) % P.length]); }); finish(base); emit('smooth'); return null; }
      lastTap.current = { k, t: now };
      const on = new Set(S.keys); if (e.shiftKey) { if (on.has(k)) on.delete(k); else on.add(k); } else if (!on.has(k)) { on.clear(); on.add(k); } set({ keys: [...on] });
      const mag = magnets([id]); let went = false;
      return { move(q0, ev) { if (!went && dist(p, q0) < px(3)) return; went = true; const q = ev.shiftKey ? ang45(p, q0) : snapPt(q0, mag), l = ap(I, q.x, q.y), dx = l.x - l0.x, dy = l.y - l0.y, sh = (a) => a && { x: a.x + dx, y: a.y + dy }; live((a, kk) => (on.has(kk) ? { ...a, x: a.x + dx, y: a.y + dy, i: sh(a.i), o: sh(a.o) } : a)); }, up() { if (went) { finish(base); emit('point'); } else set({ doc: base }); } };
    }
    const hit = leafAt(e);
    if (hit) { if (S.sel.length !== 1 || S.sel[0] !== hit) set({ sel: [hit], keys: [] }); const mv = startMove(e, p, S.sel); return { move: mv.move, up(q, ev) { if (!mv.up(q, ev) && S.keys.length) set({ keys: [] }); } }; }
    return startMarquee(p, null, (r) => {
      const c = selected()[0];
      if (!r) return set({ sel: [], keys: [] });
      const s = c && c.type !== 'group' && c.type !== 'text' && shape(c), ks = [];
      if (s) mapSubs(s.subs, c.m).forEach((x, i) => x.pts.forEach((a, j) => { if (a.x >= r.x && a.x <= r.x + r.w && a.y >= r.y && a.y <= r.y + r.h) ks.push(`${i}:${j}`); }));
      if (ks.length) set({ keys: ks }); else { const o = leaves(S.doc.kids).find((n) => canEdit(n.id) && hits(worldBox(n), r)); set({ sel: o ? [o.id] : [], keys: [] }); }
    });
  }
  function startBuild(e, p) {
    if (!parts?.length) { const hit = leafAt(e); if (hit) { const id = topId(hit); set({ sel: S.sel.includes(id) ? S.sel : [...S.sel, id] }); return null; } return startMarquee(p, null, (r) => r && set({ sel: S.doc.kids.filter((n) => canEdit(n.id) && hits(worldBox(n), r)).map((n) => n.id) })); }
    const got = new Set(), cut = e.altKey; const touch = (ev) => { for (const el of document.elementsFromPoint(ev.clientX, ev.clientY)) if (el.dataset?.r) got.add(+el.dataset.r); setPicked([...got]); };
    touch(e); if (!got.size) { set({ sel: [] }); return null; }
    return { move(q, ev) { touch(ev); }, up() {
      const nodes = selected(); setPicked([]); if (!cut && got.size < 1) return;
      const out = C.build(nodes, [...got].map((i) => parts[i]), cut), top = nodes.at(-1).id;
      change((d) => ({ ...d, kids: mapIds(d.kids, new Set(S.sel), (n) => (n.id === top ? out : null)) }), { sel: out.map((n) => n.id) }); emit('build'); emit('combine');
    } };
  }
  function cutPath(e, p) {
    const hit = leafAt(e), n0 = hit && node(hit); if (!n0 || n0.type === 'text' || n0.type === 'image') return toast('Click on the edge of a shape or line');
    const n = toPath(n0), q = nearest(n.subs, ap(inv(n.m), p.x, p.y)); if (!q || q.d > px(12)) return toast('Click closer to the edge');
    const s = splitSub(n.subs[q.s], q.k, q.t), at = q.k + 1, A = { ...s.pts[at], i: null, smooth: false }, Z = { ...s.pts[at], o: null, smooth: false };
    const subs = s.closed ? [{ closed: false, pts: [A, ...s.pts.slice(at + 1), ...s.pts.slice(0, at), Z] }] : [{ closed: false, pts: [...s.pts.slice(0, at), Z] }, { closed: false, pts: [A, ...s.pts.slice(at + 1)] }];
    const rest = n.subs.filter((_, i) => i !== q.s), out = [{ ...n, subs: [...rest, subs[0]] }, ...subs.slice(1).map((x) => ({ ...n, id: uid(), subs: [x] }))];
    change((d) => withKids(mapIds(d.kids, new Set([n.id]), () => out))(d), { sel: out.map((o) => o.id), tool: 'direct', keys: [] }); emit('cut');
  }
  async function pickLook(e) {
    const hit = leafAt(e), n = hit && node(hit); let look = null;
    if (!n) { const b = S.doc.boards.find((x) => x.id === e.target.dataset?.b); if (b?.bg) look = { fill: b.bg }; }
    else if (n.type === 'image') { const img = new Image(); img.src = n.src; await img.decode(); const c = document.createElement('canvas'); c.width = c.height = 1; const g = c.getContext('2d'), q = local(e), w = toWorld(q.x, q.y), l = ap(inv(n.m), w.x, w.y); g.drawImage(img, -(l.x / n.w) * img.naturalWidth, -(l.y / n.h) * img.naturalHeight); const d = g.getImageData(0, 0, 1, 1).data; look = { fill: `#${[d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, '0')).join('')}` }; }
    else look = { fill: n.fill, stroke: n.stroke, sw: n.sw, cap: n.cap, join: n.join, dash: n.dash, gap: n.gap, op: n.op, blend: n.blend };
    if (!look) return; set({ style: { ...S.style, ...look } });
    const go = (x) => (x.type === 'group' ? { ...x, ch: x.ch.map(go) } : x.type === 'image' ? x : { ...x, ...look });
    if (S.sel.length) change((d) => withKids(mapIds(d.kids, new Set(S.sel), go))(d)); emit('pick'); toast(S.sel.length ? 'Look copied to your selection' : 'Your next shape will use this look');
  }
  function startBoard(e, p) {
    const hb = e.target.dataset?.bh, base = S.doc;
    if (hb) { const [id, hx, hy] = hb.split(':'), b = base.boards.find((x) => x.id === id); return { move(q) { let { x, y, w, h } = b; const X = Math.round(q.x), Y = Math.round(q.y); if (hx === '0') { w = Math.max(10, x + w - X); x = b.x + b.w - w; } if (hx === '1') w = Math.max(10, X - x); if (hy === '0') { h = Math.max(10, y + h - Y); y = b.y + b.h - h; } if (hy === '1') h = Math.max(10, Y - y); set({ doc: { ...base, boards: base.boards.map((k) => (k.id === id ? { ...k, x, y, w, h } : k)) } }); setLabel({ p: q, t: `${w} × ${h}` }); }, up() { finish(base); } }; }
    const b = [...base.boards].reverse().find((k) => p.x >= k.x && p.x <= k.x + k.w && p.y >= k.y && p.y <= k.y + k.h);
    if (!b) return startMarquee(p, null, (r) => { if (r && r.w > 20 && r.h > 20) { const n = { id: uid(), name: `Artboard ${base.boards.length + 1}`, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h), bg: '#ffffff' }; change((d) => ({ ...d, boards: [...d.boards, n] }), { board: n.id }); emit('board'); } });
    set({ board: b.id }); const inside = base.kids.filter((n) => { const w = worldBox(n); return w && hits(w, b); }).map((n) => n.id);
    return { move(q) { const M = move(Math.round(q.x - p.x), Math.round(q.y - p.y)); set({ doc: { ...base, boards: base.boards.map((k) => (k.id === b.id ? { ...k, x: b.x + M[4], y: b.y + M[5] } : k)), kids: mapIds(base.kids, new Set(inside), (n) => transform(n, M)) } }); }, up() { finish(base); } };
  }
  // ---- Advanced tools
  const TURN = ['rotate', 'scale', 'reflect', 'shear'];
  function startTurn(p) { // rotate, scale, reflect and shear around a point the person can choose
    if (!S.sel.length) { toast('Select something first'); return null; }
    const base = S.doc, ids = S.sel, f = frame(selected()), c = S.pivot || ap(f.B, 0.5, 0.5), t = S.tool, a0 = Math.atan2(p.y - c.y, p.x - c.x); let M = null, copies = null;
    return { move(q, ev) {
      if (!M && dist(p, q) < px(4)) return; const deg = ((Math.atan2(q.y - c.y, q.x - c.x)) * 180) / Math.PI;
      if (t === 'rotate') { let d = deg - (a0 * 180) / Math.PI; if (ev.shiftKey) d = Math.round(d / 15) * 15; M = rotAt(d, c.x, c.y); setLabel({ p: q, t: `${Math.round(((d % 360) + 360) % 360)}°` }); }
      else if (t === 'reflect') { const d = ev.shiftKey ? Math.round(deg / 45) * 45 : deg; M = mul(rotAt(d, c.x, c.y), mul(scaleAt(1, -1, c.x, c.y), rotAt(-d, c.x, c.y))); setLabel({ p: q, t: `Mirror ${Math.round(d)}°` }); }
      else if (t === 'scale') { let sx = Math.abs(p.x - c.x) < px(8) ? 1 : (q.x - c.x) / (p.x - c.x), sy = Math.abs(p.y - c.y) < px(8) ? 1 : (q.y - c.y) / (p.y - c.y); if (ev.shiftKey) sx = sy = dist(q, c) / Math.max(dist(p, c), px(4)); const k = (v) => (Math.abs(v) < 0.01 ? 0.01 : v); M = scaleAt(k(sx), k(sy), c.x, c.y); setLabel({ p: q, t: `${Math.round(sx * 100)}% × ${Math.round(sy * 100)}%` }); }
      else { const dx = q.x - p.x, dy = q.y - p.y, h = f.h || 1, w = f.w || 1, side = Math.abs(dx) >= Math.abs(dy); const k = side ? -dx / h : dy / w; M = mul(move(c.x, c.y), mul(side ? [1, 0, k, 1, 0, 0] : [1, k, 0, 1, 0, 0], move(-c.x, -c.y))); setLabel({ p: q, t: `Slant ${Math.round((Math.atan(Math.abs(k)) * 180) / Math.PI)}°` }); }
      if (ev.altKey) { copies ||= ids.map((id) => clone(find(base.kids, id))); const moved = copies.map((n) => transform(n, M, S.scaleLook)); set({ doc: { ...base, kids: mapIds(base.kids, new Set([ids.at(-1)]), (n) => [n, ...moved]) } }); } else liveNodes(base, ids, (n) => transform(n, M, S.scaleLook));
    }, up(q, ev) { if (!M) { set({ pivot: snapPt(p, magnets()) }); setLines(null); return; } finish(base); const keepPivot = S.pivot; set({ last: { M, copy: ev.altKey } }); if (ev.altKey) { set({ sel: copies.map((n) => n.id) }); emit('duplicate'); } setTimeout(() => set({ pivot: keepPivot })); emit(t); } };
  }
  function freehand(done, close) { return (p) => { const P = [p]; setInk([p]); return { move(q) { if (dist(P.at(-1), q) > px(2)) { P.push(q); setInk([...P]); } }, up(q, ev) { setInk(null); done(P, ev); }, cancel() { setInk(null); }, close }; }; }
  const startBrush = freehand(async (P) => { if (P.length < 3) return; const subs = await C.smoothen(P, px(3) ** 2); if (subs.length) { addNodes([make('path', { ...S.style, name: 'Brush stroke', fill: null, stroke: S.style.fill || S.style.stroke || '#111111', sw: S.brush.size, prof: S.brush.prof, cap: 'round', join: 'round', dash: 0, subs })], { sel: [] }); emit('create:brush'); } });
  const startBlob = freehand(async (P) => { const area = await C.sweep(P, S.brush.size, px(2) ** 2), paint = S.style.fill || S.style.stroke || '#111111'; let it = area; const kids = S.enter ? node(S.enter)?.ch || [] : S.doc.kids, touch = kids.filter((n) => n.blob && !n.lock && !n.hide && JSON.stringify(n.fill) === JSON.stringify(paint) && C.solid(n).bounds.intersects(it.bounds) && !C.solid(n).intersect(area, { insert: false }).isEmpty()); for (const n of touch) it = it.unite(C.solid(n), { insert: false }); const n = { ...make('path', { ...S.style, name: 'Blob', blob: true, fill: paint, stroke: null, subs: C.fromItem(it) }) }; const gone = new Set(touch.map((x) => x.id)); change((d) => { const k = gone.size ? mapIds(d.kids, gone, () => null) : d.kids; return { ...d, kids: S.enter && find(k, S.enter) ? mapIds(k, new Set([S.enter]), (g) => ({ ...g, ch: [...g.ch, n] })) : [...k, n] }; }, { sel: [] }); emit('create:blob'); });
  const startEraser = freehand(async (P) => { const area = await C.sweep(P, S.brush.size, px(2) ** 2), only = S.sel.length ? new Set(S.sel) : null; let hit = false; const next = []; const go = (n) => { if (n.lock || n.hide) return n; const r = C.eraseFrom(n, area); if (r === null) return n; hit = true; return r; }; const doc2 = S.doc; const kids = only ? mapIds(doc2.kids, only, go) : doc2.kids.flatMap((n) => { const r = go(n); return Array.isArray(r) ? r : [r]; }); if (!hit) return; change({ ...doc2, kids }, { keys: [] }); set({ sel: S.sel.filter((id) => find(kids, id)) }); emit('erase'); return next; });
  const startKnife = freehand(async (P, ev) => { let L = P; if (P.length < 2) return; if (ev.shiftKey) L = [P[0], ang45(P[0], P.at(-1))]; const ids = S.sel.length ? S.sel : S.doc.kids.filter((n) => canEdit(n.id)).map((n) => n.id), swapTo = new Map(); for (const id of ids) { const n = node(id); try { const r = n && await C.knife(n, L); if (r) swapTo.set(id, r); } catch { /* leave this one whole */ } } if (!swapTo.size) return toast('Drag all the way across a shape to cut it'); change((d) => withKids(mapIds(d.kids, new Set(swapTo.keys()), (n) => swapTo.get(n.id)))(d), { sel: [...swapTo.values()].flat().map((n) => n.id) }); emit('cut'); });
  const inLoop = (P, q) => { let on = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i].y > q.y) !== (P[j].y > q.y) && q.x < ((P[j].x - P[i].x) * (q.y - P[i].y)) / (P[j].y - P[i].y) + P[i].x) on = !on; return on; };
  const startLasso = freehand((P, ev) => { if (P.length < 4) return set({ sel: [], keys: [] }); const c = selected(), one = c.length === 1 && c[0].type === 'path' ? c[0] : null; if (one) { const ks = []; mapSubs(one.subs, one.m).forEach((s, i) => s.pts.forEach((a, j) => { if (inLoop(P, a)) ks.push(`${i}:${j}`); })); if (ks.length) return set({ keys: ks, tool: 'direct' }); } const kids = S.enter ? node(S.enter)?.ch || [] : S.doc.kids, got = kids.filter((n) => { if (!canEdit(n.id)) return false; const b = worldBox(n); return b && inLoop(P, { x: b.x + b.w / 2, y: b.y + b.h / 2 }); }).map((n) => n.id); set({ sel: ev.shiftKey ? [...new Set([...S.sel, ...got])] : got, keys: [] }); if (got.length > 1) emit('multi'); });
  function startCurve(p0, e) {
    const cur = cvRef.current, c = cur && node(cur.id), base = S.doc, put = (d, fn) => set({ doc: withKids(mapIds(d.kids, new Set([cvRef.current.id]), (n) => ({ ...n, subs: [V2.auto(fn(n.subs[0]))] })))(d) });
    if (c) { const s = c.subs[0], q = ap(inv(c.m), p0.x, p0.y); if (s.pts.length > 2 && dist(s.pts[0], q) < px(10)) { put(base, (x) => ({ ...x, closed: true })); push(base); setCv(null); emit('create:curve'); return null; } if (dist(s.pts.at(-1), q) < px(8)) { setCv(null); return null; } }
    const p = snapPt(p0, magnets(cur ? [cur.id] : []), false), add = (d, at) => put(d, (s) => ({ ...s, pts: [...s.pts, { ...pt(at.x, at.y), ...(e.altKey && { corner: true }) }] }));
    let from = base; if (!cur) { const n = make('path', { ...S.style, ...(S.style.stroke || S.style.fill ? {} : { stroke: '#111111' }), subs: [{ closed: false, pts: [] }] }); from = { ...base, kids: [...base.kids, n] }; set({ doc: from, sel: [n.id], keys: [] }); setCv({ id: n.id }); }
    add(from, p); return { move(q) { add(from, q); }, up() { push(base); setCv({ id: cvRef.current.id }); } };
  }
  function startGrad(p) {
    const only = selected().filter((n) => n.type !== 'group' && n.type !== 'image'); if (!only.length) { const h = selected().length ? null : toast('Select a shape first'); return h || null; } const base = S.doc, ids = only.map((n) => n.id), k = S.target;
    return { move(q0, ev) { const q = ev.shiftKey ? ang45(p, q0) : q0; if (dist(p, q) < px(3)) return; liveNodes(base, ids, (n) => { const b = shape(n).box, I = inv(n.m), a = ap(I, p.x, p.y), z = ap(I, q.x, q.y), cur = n[k], g = isGrad(cur) ? cur : { t: 'lin', a: 0, s: [{ o: 0, c: typeof cur === 'string' ? cur : '#2b3cff' }, { o: 1, c: '#ffffff' }] }; return { ...n, [k]: { ...g, v: [(a.x - b.x) / (b.w || 1), (a.y - b.y) / (b.h || 1), (z.x - b.x) / (b.w || 1), (z.y - b.y) / (b.h || 1)] } }; }); }, up() { finish(base); emit('gradient'); } };
  }
  function startDistort(e, p) {
    const i = e.target.dataset?.q; if (i == null) { const h = leafAt(e); set({ sel: h ? [topId(h)] : [] }); return null; }
    const base = quad.current?.base || S.doc, nodes = S.sel.map((id) => find(base.kids, id)), b = quad.current?.b || boxOf(nodes.map(worldBox).flatMap(corners)), Q = quad.current?.Q || corners(b), before = S.doc; if (!b.w || !b.h) return null; let R = Q;
    return { move(q, ev) { R = Q.map((c, j) => (j === +i ? (ev.shiftKey ? (Math.abs(q.x - p.x) > Math.abs(q.y - p.y) ? { x: q.x, y: c.y } : { x: c.x, y: q.y }) : q) : c)); if (ev.altKey) { const j = Math.abs(q.x - Q[i].x) > Math.abs(q.y - Q[i].y) ? [1, 0, 3, 2][i] : [3, 2, 1, 0][i]; const dx = q.x - Q[i].x, dy = q.y - Q[i].y, flat = Math.abs(dx) > Math.abs(dy); R = Q.map((c, k) => (k === +i ? { x: c.x + (flat ? dx : 0), y: c.y + (flat ? 0 : dy) } : k === j ? { x: c.x - (flat ? dx : 0), y: c.y - (flat ? 0 : dy) } : c)); } const out = new Map(V2.perspective(nodes, b, R).map((n) => [n.id, n])); quad.current = { base, b, Q: R }; set({ doc: withKids(mapIds(base.kids, new Set(S.sel), (n) => out.get(n.id) || n))(base) }); }, up() { if (S.doc !== before) push(before); emit('distort'); } };
  }
  function startAdvShape(p0) {
    const base = S.doc, mag = magnets(), p = snapPt(p0, mag, false), k = { gridtool: 'grid', polar: 'polar', arc: 'arc', spiral: 'spiral' }[S.tool], id = uid(); let n = null;
    return { move(q0, ev) { let q = snapPt(q0, mag); if (dist(p0, q0) < px(4)) return; if (ev.shiftKey && k !== 'spiral') { const m = Math.max(Math.abs(q.x - p.x), Math.abs(q.y - p.y)); q = { x: p.x + m * Math.sign(q.x - p.x || 1), y: p.y + m * Math.sign(q.y - p.y || 1) }; } n = { ...V2.dragShape(k, p, q, S.style, k === 'spiral' ? S.spiral : S.lines), id }; set({ doc: { ...base, kids: [...base.kids, n] }, sel: [id] }); }, up() { if (n) { finish(base); emit(`create:${k}`); set({ tool: 'select' }); } else toast('Press and drag to draw it'); } };
  }
  function startMeasure(p) { return { move(q0, ev) { const q = ev.shiftKey ? ang45(p, q0) : q0, d = dist(p, q); setInk([p, q]); setLabel({ p: q, t: `${r2(d)} px, ${r2((d * 25.4) / 96)} mm, ${Math.round((-Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI)}°` }); }, up() { setInk(null); } }; }

  const startHand = (s0) => { const v = S.view; return { move(q, ev) { const s = local(ev); set({ view: { ...v, x: v.x + s.x - s0.x, y: v.y + s.y - s0.y } }); }, up() {} }; };

  function startSelect(e, p) {
    const d = e.target.dataset || {};
    if (d.size) return startResize(p, ...d.size.split(',').map(Number));
    if ('rot' in d) return startRotate(p);
    if ('rad' in d) return startRadius(p);
    if (d.guide) { const [ax, i] = d.guide.split(':'), base = S.doc; return { move(q) { const g = [...base.guides[ax]]; g[i] = Math.round(q[ax]); set({ doc: { ...base, guides: { ...base.guides, [ax]: g } } }); }, up(q, ev) { const s = local(ev); if (s[ax] < 22) set({ doc: { ...base, guides: { ...base.guides, [ax]: base.guides[ax].filter((_, k) => k !== +i) } } }); finish(base); } }; }
    const leaf = leafAt(e) || hollowAt(p, S.sel), now = Date.now(), twice = now - lastTap.current.t < 380 && lastTap.current.id === leaf; lastTap.current = { t: twice ? 0 : now, id: leaf };
    if (twice) {
      if (!leaf) { set({ enter: null, sel: [] }); return null; }
      const top = topId(leaf), n = node(top);
      if (n.type === 'group') { const t = pathTo(S.doc.kids, leaf), k = t.findIndex((x) => x.id === top); set({ enter: top, sel: [t[k + 1].id] }); emit('enter'); }
      else if (n.type === 'text') { set({ sel: [top], edit: top }); }
      else if (n.type !== 'image') { quad.current = null; set({ tool: 'direct', sel: [top], keys: [] }); toast('Now moving single points. Press V to go back.'); }
      return null;
    }
    const b = S.doc.boards.find((k) => p.x >= k.x && p.x <= k.x + k.w && p.y >= k.y && p.y <= k.y + k.h); if (b && b.id !== S.board) set({ board: b.id });
    let id = leaf && topId(leaf);
    if (leaf && S.enter && !pathTo(S.doc.kids, leaf).some((n) => n.id === S.enter)) { set({ enter: null }); id = topId(leaf); }
    if (!id) { if (!e.shiftKey) set({ sel: [] }); return startMarquee(p, S.sel, (r, keep) => { if (!r) { const h = hollowAt(p); if (h) { set({ sel: e.shiftKey ? [...new Set([...keep, topId(h)])] : [topId(h)] }); emit('select'); } else if (!e.shiftKey) set({ enter: null }); return; } const kids = S.enter ? node(S.enter)?.ch || [] : S.doc.kids; const got = kids.filter((n) => canEdit(n.id) && worldBox(n) && hits(worldBox(n), r)).map((n) => n.id); set({ sel: [...new Set([...keep, ...got])] }); if (got.length > 1) emit('multi'); }); }
    if (e.shiftKey) { const on = S.sel.includes(id); set({ sel: on ? S.sel.filter((x) => x !== id) : [...S.sel, id] }); if (!on && S.sel.length > 1) emit('multi'); if (on) return null; }
    else if (!S.sel.includes(id)) set({ sel: [id] });
    const inSel = S.sel, mv = startMove(e, p, inSel); return { move: mv.move, up(q, ev) { if (!mv.up(q, ev) && !e.shiftKey && inSel.length > 1) set({ sel: [id] }); emit('select'); } };
  }

  // ---- Pointer events. The on-screen Shift and Alt keys (touch) count as the real ones.
  const held = (e) => (S.shift || S.alt ? { target: e.target, clientX: e.clientX, clientY: e.clientY, pointerType: e.pointerType, pointerId: e.pointerId, button: e.button, shiftKey: e.shiftKey || S.shift, altKey: e.altKey || S.alt } : e);
  function onDown(e0) {
    if (e0.button === 2) return; const e = held(e0);
    if (S.edit) { document.activeElement?.blur(); set({ edit: null }); }
    else if (/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) document.activeElement.blur();
    if (S.menu) set({ menu: null });
    box.current.setPointerCapture?.(e.pointerId); const s = local(e); fingers.current.set(e.pointerId, s);
    if (fingers.current.size === 2) { // two fingers: zoom and move
      drag.current?.cancel?.(); setMarquee(null); setLabel(null); setLines(null); setInk(null);
      const [a, b] = [...fingers.current.values()], v = S.view, d0 = dist(a, b), c0 = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      drag.current = { pinch: true, run() { const [m, n] = [...fingers.current.values()]; if (!n) return; const z = clamp(v.z * (dist(m, n) / d0), 0.03, 64), c = { x: (m.x + n.x) / 2, y: (m.y + n.y) / 2 }, k = z / v.z; set({ view: { z, x: c.x - (c0.x - v.x) * k, y: c.y - (c0.y - v.y) * k } }); } }; return;
    }
    const p = toWorld(s.x, s.y), m = e.button === 1 ? 'hand' : mode, before = { doc: S.doc, sel: S.sel }; let act = null;
    if (m === 'hand') act = startHand(s);
    else if (m === 'zoom') { zoomTo(S.view.z * (e.altKey ? 1 / 1.6 : 1.6), s.x, s.y); emit('zoom'); }
    else if (m === 'select') act = startSelect(e, p);
    else if (m === 'direct') act = startPoints(e, p);
    else if (m === 'pen') act = startPen(p, e);
    else if (m === 'pencil') act = startPencil(p);
    else if (m === 'text') act = startText(e, p);
    else if (m === 'build') act = startBuild(e, p);
    else if (m === 'scissors') cutPath(e, p);
    else if (m === 'pick') pickLook(e);
    else if (m === 'board') act = startBoard(e, p);
    else if (TURN.includes(m)) act = startTurn(p);
    else if (m === 'wand') { const h = leafAt(e); if (h) V2.same('fill', node(h)); else set({ sel: [] }); }
    else if (m === 'typepath') { const h = leafAt(e) || hollowAt(p), n = h && node(h); if (!n || n.type === 'text' || n.type === 'image') toast('Click a line or a shape'); else V2.textOnPath(n); }
    else if (m === 'curve') act = startCurve(p, e);
    else if (m === 'grad') act = startGrad(p);
    else if (m === 'distort') act = startDistort(e, p);
    else if (m === 'measure') act = startMeasure(p);
    else if (['arc', 'spiral', 'gridtool', 'polar'].includes(m)) act = startAdvShape(p);
    else if ({ brush: 1, blob: 1, eraser: 1, knife: 1, lasso: 1 }[m]) act = { brush: startBrush, blob: startBlob, eraser: startEraser, knife: startKnife, lasso: startLasso }[m](p);
    else act = startShape(e, p);
    drag.current = act && { ...act, cancel: () => { if (S.doc !== before.doc && act) set(before); } };
  }
  function onMove(e0) {
    const e = held(e0);
    const s = local(e); if (fingers.current.has(e.pointerId)) fingers.current.set(e.pointerId, s);
    const d = drag.current, p = toWorld(s.x, s.y);
    if (d?.pinch) return d.run();
    if (d) return d.move(p, e);
    if ((tool === 'curve' || SIZED.includes(tool)) && e.pointerType !== 'touch') setHover({ p });
    if (tool === 'pen' && e.pointerType !== 'touch') { const only = selected().length === 1 ? selected()[0] : null; setHover({ p: penRef.current && e.shiftKey ? p : snapPt(p, magnets(penRef.current ? [penRef.current.id] : [])), hit: penHit(p, only) }); }
  }
  function onUp(e0) {
    const e = held(e0);
    const s = local(e); fingers.current.delete(e.pointerId); const d = drag.current;
    if (d?.pinch) { if (!fingers.current.size) drag.current = null; return; }
    drag.current = null; setLabel(null); setLines(null); if (d) d.up(toWorld(s.x, s.y), e);
    if (S.tool === 'build') set({ sel: [...S.sel] });
  }
  async function onDrop(e) { e.preventDefault(); const f = [...e.dataTransfer.files].find((x) => x.type.startsWith('image/')); if (f && f.type !== 'image/svg+xml') { const i = await readImage(f), s = local(e); addImage(i.src, i.w, i.h, toWorld(s.x, s.y)); } else if (f) (await import('../lib/files.js')).importSvg(await f.text()); }

  const { x, y, z } = view, scr = (p) => ({ x: p.x * z + x, y: p.y * z + y }), V = [z, 0, 0, z, x, y];
  const nodes = selected(), cursor = mode === 'hand' ? 'grab' : mode === 'zoom' ? 'zoom-in' : mode === 'select' || mode === 'direct' ? 'default' : mode === 'text' ? 'text' : 'crosshair';
  const editing = edit && find(doc.kids, edit), gs = 20 * z;
  const penNode = pen && find(doc.kids, pen.id), last = penNode?.subs[pen.s]?.pts.at(-1);
  return (
    <div ref={box} data-stage className="relative h-full w-full touch-none overflow-hidden bg-[#d9d9d4] select-none" onDragOver={(e) => e.preventDefault()} onDrop={onDrop}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={(e) => { fingers.current.delete(e.pointerId); drag.current?.cancel?.(); drag.current = null; setMarquee(null); setLabel(null); setLines(null); setInk(null); }} onPointerLeave={() => !drag.current && setHover(null)}
      onContextMenu={(e) => { e.preventDefault(); const id = leafAt(e); if (id && !S.sel.includes(topId(id)) && !S.sel.includes(id)) set({ sel: [topId(id)] }); set({ menu: { x: e.clientX, y: e.clientY } }); }} style={{ cursor }}>
      <svg className="absolute inset-0 h-full w-full" role="img" aria-label="Design canvas">
        <g transform={mat(V)}>
          {doc.boards.map((b) => <g key={b.id}><rect data-b={b.id} x={b.x} y={b.y} width={b.w} height={b.h} fill={tint(b.bg || '#ffffff')} />{!b.bg && <rect data-b={b.id} x={b.x} y={b.y} width={b.w} height={b.h} fill="url(#check)" />}</g>)}
          <g className={outline ? 'outline-view' : ''} style={{ isolation: 'isolate' }}>{doc.kids.map((n) => <g key={n.id} opacity={enter && enter !== n.id && !pathHas(n, enter) ? 0.3 : undefined}><Node n={n} fv={fv} edit={edit} /></g>)}</g>
        </g>
        <defs><pattern id="check" width={16 / z} height={16 / z} patternUnits="userSpaceOnUse"><path d={`M0 0h${8 / z}v${8 / z}h-${8 / z}zM${8 / z} ${8 / z}h${8 / z}v${8 / z}h-${8 / z}z`} fill="#e4e4e4" /></pattern>
          {grid && gs > 5 && <pattern id="grid" width={gs} height={gs} x={x} y={y} patternUnits="userSpaceOnUse"><path d={`M${gs} 0H0V${gs}`} fill="none" stroke="#2b3cff" strokeOpacity=".22" /></pattern>}</defs>
        <g pointerEvents="none">{doc.bleed > 0 && doc.boards.map((b) => { const q = scr({ x: b.x - doc.bleed, y: b.y - doc.bleed }); return <rect key={`bl${b.id}`} x={q.x} y={q.y} width={(b.w + 2 * doc.bleed) * z} height={(b.h + 2 * doc.bleed) * z} fill="none" stroke="#e11d2e" />; })}{doc.boards.map((b) => { const a = scr(b); return <g key={b.id}><rect x={a.x} y={a.y} width={b.w * z} height={b.h * z} fill={grid && gs > 5 ? 'url(#grid)' : 'none'} stroke={(active || doc.boards[0].id) === b.id && doc.boards.length > 1 ? '#111' : '#9a9a94'} /><text x={a.x} y={a.y - 7} fontSize="12" fill="#55554f">{b.name}</text></g>; })}</g>
        {['x', 'y'].flatMap((ax) => doc.guides[ax].map((g, i) => { const at = ax === 'x' ? g * z + x : g * z + y, l = ax === 'x' ? { x1: at, x2: at, y1: 0, y2: size.h } : { y1: at, y2: at, x1: 0, x2: size.w }; return <g key={ax + i}><line {...l} stroke="#00a4c7" pointerEvents="none" />{mode === 'select' && <line {...l} stroke="transparent" strokeWidth="9" data-guide={`${ax}:${i}`} style={{ cursor: ax === 'x' ? 'ew-resize' : 'ns-resize' }} />}</g>; }))}
        {mode !== 'board' && !editing && nodes.map((n) => <Lines key={n.id} n={n} V={V} />)}
        {mode === 'select' && !editing && nodes.length > 0 && <Handles nodes={nodes} V={V} />}
        {(mode === 'direct' || mode === 'pen') && nodes.length === 1 && nodes[0].type !== 'group' && nodes[0].type !== 'text' && nodes[0].type !== 'image' && <Points n={nodes[0]} V={V} keys={keys} pen={mode === 'pen'} last={pen} />}
        {TURN.includes(mode) && nodes.length > 0 && (() => { const f = frame(nodes), c = scr(pivot || ap(f.B, 0.5, 0.5)); return <g pointerEvents="none" stroke={BLUE} strokeWidth="1.5"><circle cx={c.x} cy={c.y} r="6" fill="#fff" /><path d={`M${c.x - 11} ${c.y}h22M${c.x} ${c.y - 11}v22`} /></g>; })()}
        {mode === 'distort' && nodes.length > 0 && (() => { const Q = (quad.current?.Q || corners(boxOf(nodes.map(worldBox).filter(Boolean).flatMap(corners)))).map(scr); return <g><polygon points={Q.map((q) => `${q.x},${q.y}`).join(' ')} fill="none" stroke={BLUE} pointerEvents="none" />{Q.map((q, i) => <Grip key={i} x={q.x} y={q.y} data-q={i} cursor="move" />)}</g>; })()}
        {mode === 'grad' && nodes.map((n) => { const g = n[S.target], s = isGrad(g) && shape(n); if (!s) return null; const [x1, y1, x2, y2] = gradLine(g, s.box), a = scr(ap(n.m, x1, y1)), b = scr(ap(n.m, x2, y2)); return <g key={n.id} pointerEvents="none"><path d={`M${a.x} ${a.y}L${b.x} ${b.y}`} stroke="#fff" strokeWidth="4" /><path d={`M${a.x} ${a.y}L${b.x} ${b.y}`} stroke="#1b1a17" strokeWidth="1.5" /><circle cx={a.x} cy={a.y} r="6" fill={g.s[0].c} stroke="#1b1a17" /><rect x={b.x - 5} y={b.y - 5} width="10" height="10" fill={g.s.at(-1).c} stroke="#1b1a17" /></g>; })}
        {mode === 'curve' && cv && (() => { const n = find(doc.kids, cv.id); return n && <Points n={n} V={V} keys={keys} pen last={null} />; })()}
        {mode === 'build' && parts?.map((r, i) => <path key={i} data-r={i} d={r.d} transform={mat(V)} fill={BLUE} fillOpacity={picked.includes(i) ? 0.45 : 0.06} stroke={BLUE} vectorEffect="non-scaling-stroke" strokeWidth="1.5" className="hover:[fill-opacity:.3]" />)}
        {mode === 'board' && doc.boards.map((b) => { const a = scr(b); return <g key={b.id}><rect x={a.x} y={a.y} width={b.w * z} height={b.h * z} fill={BLUE} fillOpacity=".05" stroke={BLUE} strokeWidth={active === b.id ? 2.5 : 1} pointerEvents="none" />{[[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0.5]].map(([hx, hy]) => <Grip key={`${hx}${hy}`} x={a.x + b.w * z * hx} y={a.y + b.h * z * hy} data-bh={`${b.id}:${hx}:${hy}`} cursor={CUR(hx, hy)} />)}</g>; })}
        <g pointerEvents="none">
          {lines?.x != null && <line x1={lines.x * z + x} x2={lines.x * z + x} y1="0" y2={size.h} stroke={SNAP} />}{lines?.y != null && <line y1={lines.y * z + y} y2={lines.y * z + y} x1="0" x2={size.w} stroke={SNAP} />}
          {marquee && <rect x={marquee.x * z + x} y={marquee.y * z + y} width={marquee.w * z} height={marquee.h * z} fill={BLUE} fillOpacity=".08" stroke={BLUE} strokeDasharray="4 3" />}
          {ink && <polyline points={ink.map((p) => { const s = scr(p); return `${s.x},${s.y}`; }).join(' ')} fill="none" stroke={BLUE} strokeWidth={SIZED.includes(tool) ? Math.max(2, S.brush.size * z) : 2} strokeOpacity={SIZED.includes(tool) ? 0.35 : 1} strokeLinecap="round" strokeLinejoin="round" />}
          {SIZED.includes(tool) && hover && !ink && (() => { const c = scr(hover.p); return <circle cx={c.x} cy={c.y} r={Math.max(2, (S.brush.size * z) / 2)} fill="none" stroke="#1b1a17" />; })()}
          {tool === 'pen' && hover && last && !drag.current && (() => { const a = scr(ap(penNode.m, last.x, last.y)), o = last.o ? scr(ap(penNode.m, last.o.x, last.o.y)) : a, b = scr(hover.p); return <path d={`M${a.x} ${a.y}C${o.x} ${o.y} ${b.x} ${b.y} ${b.x} ${b.y}`} fill="none" stroke={BLUE} strokeDasharray="5 4" />; })()}
          {tool === 'pen' && hover?.hit && (() => { const b = scr(hover.p), t = { close: 'Close shape', last: 'Remove handle', add: 'Add point', remove: 'Remove point', go: 'Carry on from here' }[hover.hit.kind]; return <Tag x={b.x + 14} y={b.y + 22} t={t} />; })()}
          {label && (() => { const b = scr(label.p); return <Tag x={b.x + 16} y={b.y + 26} t={label.t} />; })()}
        </g>
      </svg>
      {editing && <TextEditor key={edit} n={editing} V={editing.on ? mul(V, mul(editAt(editing), inv(editing.m))) : V} />}
    </div>
  );
}
const SIZED = ['brush', 'blob', 'eraser'];
const pathHas = (n, id) => n.id === id || (n.ch || []).some((c) => pathHas(c, id));
const Tag = ({ x, y, t }) => <g><rect x={x - 6} y={y - 15} width={t.length * 7 + 12} height="21" rx="3" fill="#1b1a17" /><text x={x} y={y} fontSize="12.5" fontWeight="600" fill="#fff" textLength={t.length > 3 ? t.length * 7 : undefined}>{t}</text></g>;
const CUR = (hx, hy) => (hx === 0.5 ? 'ns-resize' : hy === 0.5 ? 'ew-resize' : hx === hy ? 'nwse-resize' : 'nesw-resize');
const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
// A small handle you can see, with a bigger area you can grab
function Grip({ x, y, cursor, round, fill = '#fff', big = 0, ...d }) {
  const s = coarse ? 11 : 8, g = (coarse ? 34 : 16) + big;
  return <g style={{ cursor }}>{round ? <circle cx={x} cy={y} r={s / 2 + 1} fill={fill} stroke={BLUE} strokeWidth="1.5" pointerEvents="none" /> : <rect x={x - s / 2} y={y - s / 2} width={s} height={s} fill={fill} stroke={BLUE} strokeWidth="1.5" pointerEvents="none" />}<rect x={x - g / 2} y={y - g / 2} width={g} height={g} fill="transparent" {...d} /></g>;
}
const Lines = memo(function Lines({ n, V }) {
  if (n.type === 'group') return n.clip ? <Lines n={n.ch.at(-1)} V={V} /> : null;
  const s = shape(n); if (!s) return null;
  if (n.type === 'text') return n.on ? <path d={subsToD([n.on])} transform={mat(mul(V, n.m))} fill="none" stroke={BLUE} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" pointerEvents="none" /> : null;
  return <path d={s.d} transform={mat(mul(V, n.m))} fill="none" stroke={BLUE} strokeWidth="1.2" vectorEffect="non-scaling-stroke" pointerEvents="none" />;
});
function Handles({ nodes, V }) {
  const f = frame(nodes); if (!f) return null;
  const B = mul(V, f.B), P = (a, b) => ap(B, a, b), c = [P(0, 0), P(1, 0), P(1, 1), P(0, 1)], w = dist(c[0], c[1]), h = dist(c[1], c[2]), n = nodes[0];
  const up = { x: (c[0].x + c[1].x) / 2 - (c[3].x + c[2].x) / 2, y: (c[0].y + c[1].y) / 2 - (c[3].y + c[2].y) / 2 }, l = Math.hypot(up.x, up.y) || 1, top = P(0.5, 0);
  let u = { x: up.x / l, y: up.y / l }; if (h < 1) u = { x: 0, y: -1 };
  const rot = { x: top.x + u.x * 26, y: top.y + u.y * 26 }, flat = h < 1, thin = w < 1, turned = Math.abs(f.B[1]) > 1e-6;
  const spots = [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5], [0, 0], [1, 0], [1, 1], [0, 1]].filter(([a, b]) => (flat ? b === 0.5 : thin ? a === 0.5 : a === 0.5 ? w > 44 : b === 0.5 ? h > 44 : true));
  const showR = nodes.length === 1 && n.type === 'rect' && w > 60 && h > 60, k = showR && Math.max(16 / w, Math.min(n.r || 0, Math.min(n.w, n.h) / 2) / n.w), ky = showR && Math.max(16 / h, Math.min(n.r || 0, Math.min(n.w, n.h) / 2) / n.h);
  const R = showR && P(k, ky);
  return <g><polygon points={c.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke={BLUE} pointerEvents="none" /><line x1={top.x} y1={top.y} x2={rot.x} y2={rot.y} stroke={BLUE} pointerEvents="none" />
    <Grip x={rot.x} y={rot.y} round data-rot="" cursor="grab" />{spots.map(([a, b]) => { const p = P(a, b); return <Grip key={`${a},${b}`} x={p.x} y={p.y} data-size={`${a},${b}`} cursor={turned ? 'move' : CUR(a, b)} />; })}{R && <Grip x={R.x} y={R.y} round fill={BLUE} data-rad="" cursor="pointer" />}</g>;
}
function Points({ n, V, keys, pen, last }) {
  const s = shape(n); if (!s) return null; const M = mul(V, n.m), on = new Set(keys), many = s.subs.reduce((t, x) => t + x.pts.length, 0) > 400;
  const T = (p) => ap(M, p.x, p.y);
  return <g pointerEvents={pen ? 'none' : undefined}>{s.subs.map((q, i) => q.pts.map((p, j) => { const k = `${i}:${j}`, a = T(p), hot = on.has(k) || (pen && last && i === last.s && j === q.pts.length - 1), bars = hot || (!many && [q.pts[j - 1] && `${i}:${j - 1}`, q.pts[j + 1] && `${i}:${j + 1}`].some((x) => on.has(x)));
    return <g key={k}>{bars && ['i', 'o'].map((side) => { if (!p[side]) return null; const h = T(p[side]); return <g key={side}><line x1={a.x} y1={a.y} x2={h.x} y2={h.y} stroke={BLUE} pointerEvents="none" /><Grip x={h.x} y={h.y} round fill={BLUE} data-h={`${k}:${side}`} cursor="move" /></g>; })}<Grip x={a.x} y={a.y} fill={hot ? BLUE : '#fff'} data-p={k} cursor="move" /></g>; }))}</g>;
}
