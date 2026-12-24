// Subzero's side of the table: turn a position into numbers, run the network, look ahead, choose.
import { BS, BONUS, K_MOVES, VAL, danger, genMoves, leave, left } from './rules.js';
const TOP = 12, GAMMA = 0.995;

export function encode(g, lex, fair = true, through = null) {
  const p = g.current, rack = g.racks[p], opp = g.racks[1 - p].length, vec = new Float32Array(59), un = g.unseen(); for (const t of rack) vec[t] += Math.fround(1 / 7);
  let tiles = 0; g.board.forEach((l) => { if (l >= 0) tiles++; }); const rem = Math.max(1, 100 - tiles - rack.length); un.forEach((n, t) => (vec[27 + t] = Math.min(1, (n / rem) * opp)));
  vec[54] = g.bag.length / 100; vec[55] = (g.scores[p] - g.scores[1 - p]) / 100; vec[56] = rack.length / 7; vec[57] = +g.passed[1 - p]; vec[58] = g.turn / 300;
  const moves = genMoves(g.board, rack, lex, { blanks: fair ? g.blanks : null, exch: !through && g.bag.length >= 7, through }), n = Math.max(1, moves.length), mf = new Float32Array(n * 9), cells = new Int32Array(n * BS).fill(225);
  moves.forEach((m, i) => { const rc = left(g.board, rack, m), ex = m.r < 0; if (!ex) m.w.forEach((_, j) => (cells[i * BS + j] = (m.r + (m.h ? 0 : j)) * BS + m.c + (m.h ? j : 0)));
    mf.set([m.s / 150, ex ? 0 : m.w.length / 15, ex ? 0.5 : m.r / 14, ex ? 0.5 : m.c / 14, +m.h, +(m.p === 7), rc.reduce((a, t) => a + VAL[t], 0) / 70, leave(rc) / 3, danger(g.board, m)], i * 9); });
  return { board: g.board, vec, mf, cells, n, moves };
}
/** Pack positions into one batch. Shorter move lists are padded and masked. */
export function pack(items) {
  const B = items.length, K = Math.max(...items.map((x) => x.n)), bp = new Float32Array(B * 30 * 225), vec = new Float32Array(B * 59), mf = new Float32Array(B * K * 9), mm = new Uint8Array(B * K), cells = new BigInt64Array(B * K * BS).fill(225n);
  items.forEach((x, b) => { const o = b * 6750; x.board.forEach((l, q) => { if (l >= 0) bp[o + l * 225 + q] = 1; }); for (let q = 0; q < 225; q++) if (BONUS[q]) bp[o + (25 + BONUS[q]) * 225 + q] = 1; vec.set(x.vec, b * 59); mf.set(x.mf, b * K * 9); mm.fill(1, b * K, b * K + Math.max(1, x.moves.length)); x.cells.forEach((c, i) => (cells[b * K * BS + i] = BigInt(c))); });
  return { bp: ['float32', bp, [B, 30, BS, BS]], vec: ['float32', vec, [B, 59]], mf: ['float32', mf, [B, K, 9]], mm: ['bool', mm, [B, K]], mcells: ['int64', cells, [B, K, BS]] };
}

/** room: how many positions may be weighed at once near the end; slow devices get fewer.
 *  net: { policy(feeds), imagine(feeds) }, both async and returning plain typed arrays with .dims. */
export async function choose(g, lex, net, { fair = true, rnd = Math.random, worlds = null, time = null, room = Infinity, onLook = null, through = null } = {}) {
  const mark = (k, t) => { if (time) time[k] = (time[k] || 0) + performance.now() - t; }; let t = performance.now(); const enc = encode(g, lex, fair, through), { moves } = enc; mark('moves', t); if (!moves.length) return { mode: 'pass', move: null };
  const run = async (items) => { const a = performance.now(), o = await net.policy(pack(items)); mark('net', a); return o; };
  const o = await run([enc]), lg = o.logits.data, cands = [...moves.keys()].sort((a, b) => lg[b] - lg[a]).slice(0, TOP), score = new Map(), p = g.current, opp = 1 - p; let mode;
  onLook?.(cands.filter((i) => moves[i].r >= 0).map((i) => { const m = moves[i], c = []; m.w.forEach((_, j) => { const q = (m.r + (m.h ? 0 : j)) * BS + m.c + (m.h ? j : 0); if (g.board[q] < 0) c.push(q); }); return c; })); // the squares only, never the letters
  const opt = { blanks: null, limit: 6 }, bl = (s) => (fair ? s.blanks : null);
  if (!g.bag.length) { // no hidden tiles left: answer every reply exactly
    mode = 'exact'; const theirs = g.unseen().flatMap((n, k) => Array(n).fill(k)), jobs = [], end = (m) => (m > 0 ? 1e4 + m : m < 0 ? -1e4 + m : 0); t = performance.now();
    for (const i of cands.slice(0, Math.min(4, room))) {
      const s = g.clone(), a = s.apply(moves[i]); if (s.over) { score.set(i, end(s.scores[p] - s.scores[opp])); continue; } s.racks[opp] = theirs.slice();
      let best = -1e9, bs = null, bo = 0; const reps = genMoves(s.board, theirs, lex, { ...opt, blanks: bl(s) }); for (const m of reps.length ? reps : [null]) { const q = s.clone(), b = q.apply(m), u = q.over ? q.scores[opp] - q.scores[p] : b + 10 * leave(q.racks[opp]); if (u > best) { best = u; bs = q; bo = b; } }
      if (bs.over) score.set(i, end(bs.scores[p] - bs.scores[opp])); else jobs.push([i, (a - bo) / 25, encode(bs, lex, fair)]);
    }
    mark('moves', t); if (jobs.length) { const v = (await run(jobs.map((j) => j[2]))).value.data; jobs.forEach(([i, b], k) => score.set(i, b + GAMMA * v[k])); }
  } else if (g.bag.length <= 14 && room > 1) { // nearly empty bag: deal the unseen tiles two ways and play each out
    mode = 'guess'; const n = g.racks[opp].length, all = g.unseen().flatMap((c, k) => Array(c).fill(k)), deals = worlds || (room < 4 ? [0] : [0, 1]).map(() => { const u = all.slice(); for (let i = u.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [u[i], u[j]] = [u[j], u[i]]; } return [u.slice(0, n), u.slice(n)]; }), jobs = []; t = performance.now();
    for (const i of cands.slice(0, room < 6 ? 2 : 3)) { score.set(i, 0); for (const [rack, bag] of deals) {
      const s = g.clone(); s.bag = bag.slice(); const a = s.apply(moves[i]), out = (x) => score.set(i, score.get(i) + (x / 25 + 0.5 * (s.scores[p] - s.scores[opp])) / deals.length); if (s.over) { out(a); continue; } s.racks[opp] = rack.slice();
      const b = s.apply(genMoves(s.board, rack, lex, { ...opt, blanks: bl(s), limit: 1 })[0] || null); if (s.over) out(a - b); else jobs.push([i, (a - b) / 25, encode(s, lex, fair)]); } }
    mark('moves', t); if (jobs.length) { const v = (await run(jobs.map((j) => j[2]))).value.data; jobs.forEach(([i, b], k) => score.set(i, score.get(i) + (b + GAMMA * v[k]) / deals.length)); }
  } else { // imagine 32 ways the bag could go after each serious move
    mode = 'dream'; const D = o.me.dims[2], me = new Float32Array(cands.length * D); cands.forEach((i, k) => me.set(o.me.data.subarray(i * D, i * D + D), k * D)); t = performance.now();
    const r = await net.imagine({ pool: ['float32', o.pool.data, o.pool.dims], me_cands: ['float32', me, [cands.length, D]] }); mark('imagine', t); cands.forEach((i, k) => score.set(i, r.r_hat.data[k] - GAMMA * r.opp_val.data[k] + 0.2 * lg[i]));
  }
  let pick = -1; for (const i of cands) if (score.has(i) && (pick < 0 || score.get(i) > score.get(pick))) pick = i;
  return { mode, move: moves[pick], value: o.value.data[0], moves, logits: lg, ranked: [...score].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([i, s]) => ({ move: moves[i], score: s })) };
}
export { K_MOVES };
