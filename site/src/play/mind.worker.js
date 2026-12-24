import { load, think, getLex } from '../brain/worker.js';
import { Game, browse, fits, judge } from '../brain/rules.js';
const { dir, size } = __BRAIN__, total = Object.values(size).reduce((a, b) => a + b, 0), got = {};
let last = -1; const tell = () => { const k = Math.floor((Object.values(got).reduce((a, b) => a + b, 0) / total) * 100); if (k !== last) postMessage({ type: 'progress', k: (last = k) }); };
// downloaded once, then kept on this device until a new model ships
async function get(name) {
  let box = null; try { box = await caches.open('subzero' + dir); for (const k of await caches.keys()) if (k.startsWith('subzero/brain') && k !== 'subzero' + dir) caches.delete(k); } catch { /* private windows may refuse; just download */ }
  const kept = await box?.match(dir + name); if (kept) { const b = await kept.arrayBuffer(); if (b.byteLength === size[name]) { got[name] = b.byteLength; tell(); return b; } }
  const r = await fetch(dir + name); if (!r.ok) throw new Error(`${name}: ${r.status}`); const out = new Uint8Array(size[name]); let n = 0;
  for (const rd = r.body.getReader(); ;) { const { done, value } = await rd.read(); if (done) break; if (n + value.length > out.length) throw new Error(name + ' is not the right size'); out.set(value, n); got[name] = n += value.length; tell(); }
  if (n !== out.length) throw new Error(name + ' stopped early'); box?.put(dir + name, new Response(out.slice())).catch(() => {}); return out.buffer;
}
let words, wordsIn = new Promise((r) => (words = r)), up = null;
const start = () => (up ||= load({ get, threads: self.crossOriginIsolated ? Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)) : 1, onWords: words }).catch((e) => { up = null; throw e; }));
const jobs = {
  load: start,
  judge: async ({ board, blanks, tiles }) => { await wordsIn; return judge(board, blanks, tiles, getLex()); },
  fit: async ({ board, blanks, rack, word }) => { await wordsIn; return fits(board, blanks, rack, word, getLex()); },
  words: async ({ start, set }) => { await wordsIn; const all = { max: Infinity }, r = browse(getLex(), start ? { ...all, start } : set === 'q' ? { ...all, test: (w) => /Q(?!U)/.test(w) } : { ...all, length: set, test: (w) => w.length === set }); return { ok: r.ok, text: r.list.join(' ') }; }, // as one string: far quicker to hand over than thirty thousand
  think: async (d) => { await start(); const g = Object.assign(Object.create(Game.prototype), d, { rnd: Math.random, over: false }); // Subzero is told how many tiles you hold, never which. With the bag empty it can work them out, like anyone counting tiles
    if (!g.bag.length) g.racks[1 - g.current] = g.unseen().flatMap((n, t) => Array(n).fill(t)); const { mode, move } = await think(g, { onLook: (looks) => postMessage({ type: 'look', looks }) }); return { mode, move }; },
};
onmessage = async ({ data: { id, type, data } }) => { try { postMessage({ id, ok: await jobs[type](data) }); } catch (e) { postMessage({ id, bad: String(e?.message || e) }); } };
