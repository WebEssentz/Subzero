import { lastList } from './lists.js';
// The page's side of the worker: ask, get a promise back.
// If the extra processor cores never start, the engine waits for them without a word, which looks like loading forever. So Subzero starts again on one core: at once if a helper failed to load, or after a fair time if nothing happens at all. Only that second kind is remembered, because it says something about the device.
const KEY = 'subzero-one-core', FAIR = 25000, one = () => { try { return !!localStorage.getItem(KEY); } catch { return false; } };
function createMind() {
  let w, n = 0, single = one(), timer = 0, gone = false, here = false, twice = false, slept = false; const wait = new Map(), m = { onProgress: null, onLook: null, at: { k: 0, weak: false } };
  const fail = (text) => { clearTimeout(timer); wait.forEach((j) => j.no(new Error(text))); wait.clear(); };
  const post = (id) => { const j = wait.get(id); w.postMessage({ id, type: j.type, data: j.data }); };
  const again = () => { if (gone) return; if (here || twice) { if (single) return fail('worker did not start'); single = true; } else twice = true; /* stopped before the files were in: that says nothing about the cores */ w.terminate(); open(); };
  const watch = () => { clearTimeout(timer); timer = setTimeout(() => { if (document.hidden) return watch(); slept = !single; again(); }, single ? FAIR * 3 : FAIR); }; // a page in the background runs slowly, so it is not held against it
  function open() {
    here = false; clearTimeout(timer); w = new Worker(new URL('./mind.worker.js', import.meta.url), { type: 'module' });
    w.onmessage = ({ data: d }) => {
      if (d.type === 'progress') { m.at = d; return m.onProgress?.(d); } if (d.type === 'look') return m.onLook?.(d.looks); if (d.type === 'stuck') return single ? null : again(); if (d.type === 'files') { here = true; return watch(); }
      const j = wait.get(d.id); if (!j) return; if (j.type === 'load') { clearTimeout(timer); if (d.bad !== undefined && !(single && here) && !/: 4\d\d$/.test(d.bad)) return again(); if (d.bad === undefined && slept && !one()) try { localStorage.setItem(KEY, '1'); } catch { /* storage refused */ } }
      wait.delete(d.id); if (d.bad === undefined) j.ok(d.ok); else j.no(new Error(d.bad));
    };
    w.onerror = again; if (single) w.postMessage({ id: 0, type: 'one' }); wait.forEach((_, id) => post(id));
  }
  m.ask = (type, data) => new Promise((ok, no) => { wait.set(++n, { ok, no, type, data }); post(n); }); m.stop = () => { gone = true; clearTimeout(timer); w.terminate(); };
  open(); m.up = m.ask('load', { bit: lastList().bit }); m.up.catch(() => {}); return m;
}
// Subzero starts loading the moment this file is here, while the pen is still drawing the opening
let early = createMind();
export function openMind(onProgress, onLook) { const m = early || createMind(); early = null; m.onProgress = onProgress; m.onLook = onLook; onProgress(m.at); return m; }
