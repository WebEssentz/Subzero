import { load, think, getLex } from '../src/brain/worker.js';
import { Game, chr, ord } from '../src/brain/rules.js';
import { fetcher } from '../src/brain/pieces.js'; // bench({ packed: true }) plays with the files exactly as players download them
const ints = (s) => [...s].map(ord), key = (m) => (m ? [m.s, m.r, m.c, m.h, m.w.map(chr).join('')].join() : 'null'), stat = (a) => { a = a.slice().sort((x, y) => x - y); return a.length ? { n: a.length, median: Math.round(a[a.length >> 1]), worst: Math.round(a.at(-1)) } : null; };
const from = (d) => { const g = new Game(() => 0.5); g.board = Int8Array.from([...d.board].map((c) => (c === '.' ? -1 : ord(c.toUpperCase())))); g.blanks = Uint8Array.from([...d.board].map((c) => +(c !== '.' && c !== c.toUpperCase()))); g.racks = d.racks.map(ints); g.bag = ints(d.bag); Object.assign(g, { scores: d.scores, current: d.current, turn: d.turn, passes: d.passes, passed: d.passed, over: false }); return g; };
onmessage = async ({ data: o }) => { try {
  const bit = o.packed ? __LISTS__.find((l) => l.id === 'north').bit : 0, ready = await load({ bit, get: o.packed ? fetcher({ ...__BRAIN__, tell() {} }) : async (n) => n !== 'engine.wasm' && (await fetch('/' + { 'words.txt': 'twl15.txt', 'model.onnx': 'latest_model.onnx', 'imagine.onnx': 'latest_imagine.onnx' }[n])).arrayBuffer(), ...o }), ref = await (await fetch('/reference.json')).json(), r = { ready, moves: 0, picks: 0, maxLogit: 0, maxValue: 0, bad: [] }, by = { dream: [], guess: [], exact: [] }, part = { moves: [], net: [], imagine: [] };
  await think(from(ref[0]), { bit }); // first run pays for setup
  for (const [i, d] of ref.entries()) {
    const g = from(d), time = {}, t = performance.now(), a = await think(g, { bit, fair: false, worlds: d.worlds.map((w) => w.map(ints)), time }), ms = performance.now() - t;
    if (a.mode in by) by[a.mode].push(ms); for (const k in part) if (time[k]) part[k].push(time[k]); if (o.speedOnly) continue;
    const A = new Map((a.moves || []).map((m, k) => [key(m), a.logits[k]])), same = A.size === d.moves.length && d.moves.every((m) => A.has(m.join())); r.moves += same;
    if (same && d.logits) { d.moves.forEach((m, k) => (r.maxLogit = Math.max(r.maxLogit, Math.abs(A.get(m.join()) - d.logits[k])))); r.maxValue = Math.max(r.maxValue, Math.abs(a.value - d.value)); }
    const hit = key(a.move) === (d.pick ? d.pick.join() : 'null'); r.picks += hit; if (!hit || !same) r.bad.push([i, d.mode, a.mode, 'was ' + d.pick, 'now ' + key(a.move), A.size, d.moves.length]);
  }
  r.of = ref.length; r.turn = Object.fromEntries(Object.entries(by).map(([k, v]) => [k, stat(v)])); r.part = Object.fromEntries(Object.entries(part).map(([k, v]) => [k, stat(v)])); postMessage(r);
} catch (e) { postMessage({ error: String(e?.stack || e).slice(0, 600) }); } };
