// Typing on the canvas. The real letters are drawn underneath; this box only supplies the caret and keyboard.
import { useEffect, useRef } from 'react';
import { S, set, use, editNodes, emit, withKids } from '../lib/store.js';
import { mul } from '../lib/geo.js';
import { layout, cssName, nearestWeight, fontInfo } from '../lib/fonts.js';
import { mapIds } from '../lib/nodes.js';

export default function TextEditor({ n, V }) {
  const ref = useRef(), fresh = useRef(!n.text), l = layout(n, true); use((s) => s.fonts);
  const latest = useRef(n); latest.current = n;
  useEffect(() => {
    const el = ref.current; el.focus(); if (n.text) el.select();
    return () => { const t = latest.current; if (!t.text.trim()) set({ doc: withKids(mapIds(S.doc.kids, new Set([t.id]), () => null))(S.doc), sel: S.sel.filter((i) => i !== t.id), past: fresh.current ? S.past.slice(0, -1) : S.past }); else emit(fresh.current ? 'create:text' : 'edit:text'); };
  }, []);
  const asc = l?.asc ?? n.size, desc = l?.desc ?? n.size * 0.25, lh = n.size * n.lead, W = l?.width || 0, pad = n.size * 1.2;
  const w = n.w || W + pad * 2, left = n.w ? 0 : n.align === 'center' ? -w / 2 : n.align === 'right' ? -w : 0;
  const base = n.w ? asc : 0, top = base - ((lh - (asc + desc)) / 2 + asc), rows = l?.rows.length || 1;
  const m = mul(V, n.m);
  return <textarea ref={ref} aria-label="Type your text" value={n.text} spellCheck={false} onPointerDown={(e) => e.stopPropagation()} onBlur={() => S.edit === n.id && set({ edit: null })}
    onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); set({ edit: null }); } }}
    onChange={(e) => editNodes([n.id], (x) => ({ ...x, text: e.target.value }), { key: `type${n.id}` })}
    style={{ position: 'absolute', left: 0, top: 0, transformOrigin: '0 0', transform: `matrix(${m.join(',')}) translate(${left}px, ${top}px)`, width: w, height: rows * lh + 2, font: `${nearestWeight(n.font, n.weight)} ${n.size}px "${cssName(fontInfo(n.font).id, nearestWeight(n.font, n.weight))}"`, fontWeight: 'normal', lineHeight: `${lh}px`, letterSpacing: `${n.track / 1000}em`, textAlign: n.align, textTransform: n.upper ? 'uppercase' : 'none', whiteSpace: n.w ? 'pre-wrap' : 'pre', color: 'transparent', caretColor: '#2b3cff', background: 'rgba(43,60,255,.06)', border: 0, padding: 0, margin: 0, resize: 'none', overflow: 'hidden', outline: `${1.5 / V[0]}px solid #2b3cff`, borderRadius: 0 }} />;
}
