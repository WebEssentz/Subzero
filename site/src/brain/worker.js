// Loads the word list and the network, and runs them. Meant to live in a worker, off the page's own thread, so nothing on screen freezes.
import { Lexicon, Game } from './rules.js';
import { choose } from './player.js';
let lex, net, room = Infinity;
const wrap = (ort, s) => async (feeds) => { const f = {}; for (const k in feeds) f[k] = new ort.Tensor(...feeds[k]); return s.run(f); };
/** get(name) returns the bytes of words.txt, model.onnx, imagine.onnx or engine.wasm (without that last one, the library fetches its own engine). onWords fires once words can be checked, before the network is ready. */
export async function load({ get, threads = 1, onWords = () => {}, onFiles = () => {} }) {
  const lib = import('onnxruntime-web/wasm'), words = lex ? null : get('words.txt'), files = [get('engine.wasm'), get('model.onnx'), get('imagine.onnx')]; /* the words first: with them you can already play your turn */ words?.catch(() => {}); files.forEach((f) => f.catch(() => {})); lib.catch(() => {});
  lex ||= new Lexicon(new TextDecoder().decode(await words)); onWords();
  const ort = await lib; ort.env.wasm.numThreads = threads; const o = { executionProviders: ['wasm'] }, [engine, a, b] = await Promise.all(files); if (engine) ort.env.wasm.wasmBinary = engine; onFiles(); const p = await ort.InferenceSession.create(a, o), i = await ort.InferenceSession.create(b, o);
  net = { policy: wrap(ort, p), imagine: wrap(ort, i) }; const g = new Game(); await choose(g, lex, net); const time = {}; await choose(g, lex, net, { time });
  room = Math.max(1, Math.floor(3500 / time.net)); // how many positions this device can weigh up in about three and a half seconds
  return { ms: time.net, room, count: lex.size };
}
export const think = (g, o) => choose(g, lex, net, { room, ...o }), getLex = () => lex;
