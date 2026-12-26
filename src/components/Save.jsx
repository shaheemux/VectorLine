// The save window: file type, colour profile, bleed, crop marks and resolution
import { useEffect, useState } from 'react';
import { S, set, use, board, toast } from '../lib/store.js';
import { exportAs, saveNow } from '../lib/files.js';
import { MAX } from '../lib/raster.js';
import { PROFILES, RGBS, loadProfile } from '../lib/colour.js';
import { preflight } from '../lib/advanced.js';
import { UNITS } from '../lib/units.js';
import { Dialog, Num, Seg, blue } from './ui.jsx';

const KINDS = {
  vline: ['VectorLine', '.vline', 'Your master copy. Keeps everything editable, with your own fonts inside.'], pdf: ['PDF', '.pdf', 'For printers and clients. Shapes stay sharp, and VectorLine can open it again.'],
  psd: ['PSD', '.psd', 'Opens in Photoshop and other photo apps, with your layers and groups.'], svg: ['SVG', '.svg', 'For websites and other vector apps. Sharp at any size.'],
  png: ['PNG', '.png', 'A picture for social media. Can have a see-through background.'], jpg: ['JPG', '.jpg', 'A smaller picture file for sending and uploading.'], tiff: ['TIFF', '.tif', 'A full quality picture for print shops.'],
};
const MM = 96 / 25.4, INKY = ['pdf', 'psd', 'tiff'];
export const Checks = ({ list }) => list && (list.length ? <ul className="space-y-1.5 text-sm">{list.map((c, i) => <li key={i} className={`flex items-start gap-2 border-l-4 bg-paper px-3 py-2 ${c.level === 'bad' ? 'border-[#e11d2e]' : 'border-[#f0a500]'}`}><span className="grow">{c.text}</span>{c.ids?.length > 0 && <button type="button" className="shrink-0 underline underline-offset-2 hover:text-blue" onClick={() => set({ sel: c.ids, dialog: null, tool: 'select', keys: [], enter: null })}>Show me</button>}</li>)}</ul> : <p className="border-l-4 border-[#00a878] bg-paper px-3 py-2 text-sm">Nothing to fix. This is ready for print.</p>);

export default function Save() {
  const doc = use((s) => s.doc), print = doc.mode === 'cmyk', b = board(), many = doc.boards.length > 1, has = S.sel.length > 0, close = () => set({ dialog: null });
  const [kind, setKind] = useState(S.dialog === 'save' ? 'vline' : print ? 'pdf' : 'svg'), [space, setSpace] = useState(print ? 'cmyk' : 'rgb'), [ink, setInk] = useState(doc.profile || 'fogra39'), [light, setLight] = useState('srgb'), [dpi, setDpi] = useState(print ? 300 : 192);
  const [bleed, setBleed] = useState(print ? doc.bleed ?? 3 * MM : 0), [marks, setMarks] = useState(print), [clear, setClear] = useState(false), [what, setWhat] = useState('board'), [keep, setKeep] = useState(true), [quality, setQuality] = useState(92), [busy, setBusy] = useState(false), [checks, setChecks] = useState(null);
  const inky = INKY.includes(kind), cs = inky ? space : 'rgb', id = cs === 'cmyk' ? ink : cs === 'gray' ? 'gray' : light, pixels = ['png', 'jpg', 'tiff', 'psd'].includes(kind), u = UNITS[doc.unit === 'px' ? 'mm' : doc.unit] || UNITS.mm, cut = inky ? bleed : 0;
  const k = Math.min(dpi / 96, Math.sqrt(MAX / ((b.w + 2 * cut) * (b.h + 2 * cut)))), goal = !inky ? null : space === 'cmyk' && bleed > 0 ? 'shop' : space === 'rgb' && dpi === 300 && !bleed ? 'office' : space === 'rgb' && !bleed ? 'screen' : null;
  const aim = (g) => { if (g === 'screen') { setSpace('rgb'); setLight('srgb'); setDpi(192); setBleed(0); setMarks(false); } if (g === 'office') { setSpace('rgb'); setLight('srgb'); setDpi(300); setBleed(0); setMarks(false); } if (g === 'shop') { setSpace('cmyk'); setDpi(300); setBleed(doc.bleed || 3 * MM); setMarks(kind === 'pdf'); } };
  useEffect(() => { if (cs === 'cmyk') loadProfile(ink).catch(() => {}); }, [cs, ink]);
  useEffect(() => { let on = true; if (inky && (space === 'cmyk' || bleed > 0)) preflight({ space, id, bleed }).then((c) => on && setChecks(c)); else setChecks(null); return () => { on = false; }; }, [inky, space, id, bleed]);
  const go = async () => { setBusy(true); try { await saveNow(); await exportAs({ kind, space: cs, id, dpi, clear, bleed: cut, marks: marks && kind === 'pdf', what, editable: keep, quality: quality / 100 }); close(); toast('Saved. Look in your downloads.'); } catch (e) { console.error(e); toast(e?.friendly || 'The file could not be saved. Try a lower resolution.'); } setBusy(false); };
  const Sel = ({ label, value, onChange, list }) => <div><label className="mb-1.5 block text-sm font-semibold">{label}<select className="field mt-1.5 font-normal" value={value} onChange={(e) => onChange(e.target.value)}>{list.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label><p className="text-sm text-mute">{list.find((p) => p.id === value)?.note}</p></div>;
  return <Dialog title="Save or export" wide onClose={close}>
    <div className="grid gap-x-7 gap-y-5 md:grid-cols-[1fr_1.15fr]">
      <div role="radiogroup" aria-label="File type" className="flex flex-col gap-1.5">{Object.entries(KINDS).map(([kk, [t, ext, w]]) => <button key={kk} type="button" role="radio" aria-checked={kind === kk} onClick={() => setKind(kk)} className={`rounded border-2 px-3 py-2 text-left ${kind === kk ? 'border-blue bg-tint' : 'border-rule hover:border-ink'}`}><b>{t}</b> <span className="text-sm text-mute">{ext}</span><span className={`block text-sm text-mute ${kind === kk ? '' : 'max-md:hidden'}`}>{w}</span></button>)}</div>
      <div className="space-y-4">
        {kind !== 'vline' && (many || has) && <div><p className="mb-1.5 text-sm font-semibold">What to save</p><Seg label="What to save" value={what} onChange={setWhat} options={[['board', many ? 'This artboard' : 'The page'], ...(many ? [['all', kind === 'pdf' ? 'All, one page each' : 'All artboards']] : []), ...(has ? [['selection', 'Selection only']] : [])]} /></div>}
        {inky && <div><p className="mb-1.5 text-sm font-semibold">Where is it going?</p><Seg label="Where is it going" value={goal} onChange={aim} options={[['screen', 'A screen'], ['office', 'Your printer'], ['shop', 'A print shop']]} /></div>}
        {inky && <div><p className="mb-1.5 text-sm font-semibold">Colour</p><Seg label="Colour" value={space} onChange={setSpace} options={[['rgb', 'RGB'], ['cmyk', 'CMYK'], ['gray', 'Greyscale']]} /><p className="mt-1.5 text-sm text-mute">{{ rgb: 'Colours made of light, for screens and home printers.', cmyk: 'Colours made of ink, for print shops. Very bright colours come out softer.', gray: 'Black, white and greys only.' }[space]}</p></div>}
        {inky && space === 'cmyk' && <Sel label="Colour profile" value={ink} onChange={setInk} list={PROFILES} />}
        {kind !== 'vline' && kind !== 'svg' && cs === 'rgb' && <Sel label="Colour profile" value={light} onChange={setLight} list={RGBS} />}
        {inky && <div className="flex flex-wrap items-center gap-x-5 gap-y-2"><Num label="Bleed" value={bleed / u.k} step={u.k > 10 ? 0.1 : 1} min={0} max={100} unit={u.t} onChange={(v) => setBleed(v * u.k)} className="w-40" />{kind === 'pdf' && <label className="flex items-center gap-2 text-[15px]"><input type="checkbox" className="size-5 accent-blue" checked={marks} onChange={(e) => setMarks(e.target.checked)} />Crop marks and colour bars</label>}<p className="basis-full text-sm text-mute">Bleed is extra colour past the edge that gets trimmed off.</p></div>}
        {pixels && <div><p className="mb-1.5 text-sm font-semibold">Resolution</p><Seg label="Resolution" value={dpi} onChange={setDpi} options={[[96, '1×'], [192, '2×'], [300, '300 dpi'], [384, '4×'], [600, '600 dpi']]} />{what !== 'selection' && <p className="mt-1.5 text-sm text-mute">{Math.round((b.w + 2 * cut) * k)} × {Math.round((b.h + 2 * cut) * k)} pixels{k < dpi / 96 - 0.001 ? ', the most a browser can make' : ''}</p>}</div>}
        {kind === 'jpg' && <label className="flex items-center gap-3 text-sm"><span className="w-16 font-semibold">Quality</span><input type="range" className="slider" min="40" max="100" value={quality} onChange={(e) => setQuality(+e.target.value)} /><output className="w-10 text-right">{quality}%</output></label>}
        {['png', 'svg', 'psd'].includes(kind) && what !== 'selection' && <label className="flex items-center gap-2 text-[15px]"><input type="checkbox" className="size-5 accent-blue" checked={clear} onChange={(e) => setClear(e.target.checked)} />See-through background</label>}
        {['pdf', 'svg'].includes(kind) && <label className="flex items-start gap-2 text-[15px]"><input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-blue" checked={keep} onChange={(e) => setKeep(e.target.checked)} /><span>Keep it editable in VectorLine<small className="block text-sm text-mute">Puts the whole project inside the file. Turn this off for a smaller file, or if you don’t want others to edit it.</small></span></label>}
        {kind === 'psd' && <p className="text-sm text-mute">Each object becomes a picture layer, so shapes and words can’t be edited as vectors in Photoshop.</p>}{kind === 'vline' && <p className="text-[15px]">Save one of these as a backup, or to open the design on another computer. Everything stays as it is: layers, text, colours, print settings and artboards.</p>}{kind === 'svg' && <p className="text-sm text-mute">SVG is always RGB. Use PDF for CMYK.</p>}
        <Checks list={checks} />
        <button type="button" className={`${blue} !h-12 w-full text-base`} disabled={busy} onClick={go}>{busy ? 'Saving' : `Save as ${KINDS[kind][0]}`}</button>
      </div></div></Dialog>;
}
