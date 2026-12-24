// The page's side of the worker: ask, get a promise back.
export function createMind(onProgress, onLook) {
  const w = new Worker(new URL('./mind.worker.js', import.meta.url), { type: 'module' }), wait = new Map(); let n = 0;
  w.onmessage = ({ data: d }) => { if (d.type === 'progress') return onProgress(d.k); if (d.type === 'look') return onLook(d.looks); const p = wait.get(d.id); wait.delete(d.id); if (d.bad === undefined) p?.[0](d.ok); else p?.[1](new Error(d.bad)); };
  w.onerror = (e) => { wait.forEach((p) => p[1](new Error(e.message || 'worker failed'))); wait.clear(); };
  return { ask: (type, data) => new Promise((...p) => { wait.set(++n, p); w.postMessage({ id: n, type, data }); }), stop: () => w.terminate() };
}
