// The font library: search, filter, preview in your own words
import { useEffect, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { allFonts, cssName, fontInfo, loadFont, nearestWeight } from '../lib/fonts.js';
import { use, toast } from '../lib/store.js';
import { ownFont } from '../lib/files.js';
import { PAIRS } from '../data/library.js';
import { line } from './ui.jsx';

const KINDS = [['all', 'All'], ['sans', 'Sans'], ['serif', 'Serif'], ['display', 'Display'], ['script', 'Script'], ['hand', 'Handwritten'], ['mono', 'Mono'], ['own', 'Yours']];
export const NOTE = { sans: 'Clean and modern. Good for most logos and for small text.', serif: 'Small feet on the letters. Feels classic or expensive.', display: 'Made to be big. Use these for headlines and posters.', script: 'Joined up and flowing. Good for one or two words.', hand: 'Looks drawn by hand. Friendly and informal.', mono: 'Every letter is the same width. Feels technical.' };
function Row({ f, text, on, onPick }) {
  const ref = useRef(), [ok, setOk] = useState(false), w = nearestWeight(f.id, 700);
  useEffect(() => { let live = true; const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) { o.disconnect(); loadFont(f.id, w).then(() => live && setOk(true)).catch(() => {}); } }, { rootMargin: '120px' }); o.observe(ref.current); return () => { live = false; o.disconnect(); }; }, [f.id]);
  return <button ref={ref} type="button" aria-pressed={on} onClick={() => onPick(f.id)} className={`block w-full overflow-hidden rounded px-3 py-2 text-left ${on ? 'bg-blue text-white' : 'hover:bg-tint'}`}><span className={`block text-xs ${on ? 'text-white' : 'text-mute'}`}>{f.name}{f.weights.length > 1 && `, ${f.weights.length} weights`}</span><span className="block h-9 truncate text-[25px] leading-9 whitespace-nowrap" style={{ fontFamily: ok ? `"${cssName(f.id, w)}"` : 'inherit', opacity: ok ? 1 : 0.25 }}>{text || f.name}</span></button>;
}
export default function Fonts({ value, onPick, sample, pairs, tall }) {
  const [q, setQ] = useState(''), [kind, setKind] = useState('all'), file = useRef(); use((s) => s.fonts);
  const list = allFonts().filter((f) => (kind === 'all' || f.kind === kind) && f.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div>
      <input className="field" type="search" placeholder={`Search ${allFonts().length} fonts`} aria-label="Search fonts" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="mt-2 flex flex-wrap gap-1" role="group" aria-label="Kind of font">{KINDS.map(([k, t]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={`h-7 pointer-coarse:h-10 rounded-sm px-2 text-[13px] font-semibold ${kind === k ? 'bg-ink text-white' : 'bg-paper hover:bg-tint'}`}>{t}</button>)}</div>
      {NOTE[kind] && <p className="mt-2 text-sm text-mute">{NOTE[kind]}</p>}
      <div className={`thin mt-2 -mx-1 overflow-y-auto overscroll-contain ${tall ? '' : 'max-h-80'}`}>{list.map((f) => <Row key={f.id} f={f} text={sample?.slice(0, 24)} on={value === f.id} onPick={onPick} />)}{!list.length && <p className="px-1 py-4 text-sm text-mute">{kind === 'own' && !q ? 'Fonts you add will be listed here.' : 'No font has that name. Try a shorter word.'}</p>}</div>
      <button type="button" className={`${line} mt-3 w-full`} onClick={() => file.current.click()}><Upload size={16} aria-hidden="true" />Add your own font</button>
      <input ref={file} hidden type="file" accept=".ttf,.otf,.woff" onChange={async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const i = await ownFont(f); setKind('own'); onPick(i.id); } catch (x) { toast(x.message); } }} />
      {pairs && <div className="mt-5"><h3 className="font-bold">Fonts that work together</h3><div className="mt-1">{PAIRS.map((p) => <Pair key={p.head} p={p} onPick={onPick} />)}</div></div>}
    </div>
  );
}
function Pair({ p, onPick }) {
  const [ok, setOk] = useState(false); const w = nearestWeight(p.head, 700);
  useEffect(() => { Promise.all([loadFont(p.head, w), loadFont(p.body, 400)]).then(() => setOk(true)).catch(() => {}); }, []);
  const F = (id, wt) => (ok ? { fontFamily: `"${cssName(id, wt)}"` } : undefined);
  return <div className="border-t border-rule py-3 first:border-0"><p className="text-xs text-mute">{p.use}</p><button type="button" onClick={() => onPick(p.head)} title={`Use ${fontInfo(p.head).name}`} className="block text-left text-2xl hover:text-blue" style={F(p.head, w)}>{fontInfo(p.head).name}</button><button type="button" onClick={() => onPick(p.body)} title={`Use ${fontInfo(p.body).name}`} className="block text-left text-[15px] hover:text-blue" style={F(p.body, nearestWeight(p.body, 400))}>with {fontInfo(p.body).name}</button></div>;
}
