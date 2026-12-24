import { load, think, getLex } from '../brain/worker.js';
import { Game, browse, fits, judge, ord } from '../brain/rules.js';
import { fetcher } from '../brain/pieces.js';
const get = fetcher({ ...__BRAIN__, tell: (d) => postMessage({ type: 'progress', ...d }) });
let words, wordsIn = new Promise((r) => (words = r)), up = null;
// The engine starts a helper for every extra core. If one of them cannot load, the engine waits for it forever and says nothing, so the page is told instead
if (self.Worker) self.Worker = class extends self.Worker { constructor(...a) { super(...a); this.addEventListener('error', () => postMessage({ type: 'stuck' })); } };
let cores = self.crossOriginIsolated ? Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)) : 1;
const start = (d) => (up ||= load({ get, bit: d?.bit, threads: cores, onWords: words, onFiles: () => postMessage({ type: 'files' }) }).catch((e) => { up = null; throw e; }));
const jobs = {
  load: start, one: () => { cores = 1; },
  judge: async ({ board, blanks, tiles, bit }) => { await wordsIn; return judge(board, blanks, tiles, getLex(bit)); },
  fit: async ({ board, blanks, rack, word, bit }) => { await wordsIn; return fits(board, blanks, rack, word, getLex(bit)); },
  marks: async ({ word }) => { await wordsIn; return getLex().marks([...word].map(ord)); }, // which lists a word is on
  words: async ({ start, set, bit }) => { await wordsIn; const all = { max: Infinity }, r = browse(getLex(bit), start ? { ...all, start } : set === 'q' ? { ...all, test: (w) => w.includes('Q') && !w.includes('U') } : { ...all, length: set, test: (w) => w.length === set }); return { ok: r.ok, text: r.list.join(' ') }; }, // as one string: far quicker to hand over than thirty thousand
  think: async ({ bit, through, ...d }) => { await start({ bit }); const g = Object.assign(Object.create(Game.prototype), d, { rnd: Math.random, over: false }); // Subzero is told how many tiles you hold, never which. With the bag empty it can work them out, like anyone counting tiles
    if (!g.bag.length) g.racks[1 - g.current] = g.unseen().flatMap((n, t) => Array(n).fill(t)); const { mode, move } = await think(g, { bit, through, onLook: (looks) => postMessage({ type: 'look', looks }) }); return { mode, move }; },
};
onmessage = async ({ data: { id, type, data } }) => { try { postMessage({ id, ok: await jobs[type](data) }); } catch (e) { postMessage({ id, bad: String(e?.message || e) }); } };
