import { useEffect } from 'react';
import { use, watch, S, set } from './lib/store.js';
import { startAutosave } from './lib/files.js';
import { loadPaper } from './lib/combine.js';
import Home from './components/Home.jsx';
import Editor from './components/Editor.jsx';

export default function App() {
  const screen = use((s) => s.screen);
  useEffect(() => startAutosave(), []);
  useEffect(() => { scrollTo(0, 0); if (screen === 'edit') { const t = setTimeout(() => loadPaper().catch(() => {}), 1200); return () => clearTimeout(t); } }, [screen]);
  return screen === 'edit' ? <Editor /> : <Home />;
}
if (import.meta.env.DEV) window.vl = { get S() { return S; }, set, watch };
