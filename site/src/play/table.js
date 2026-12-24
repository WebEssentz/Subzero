// One game at the table: whose turn, what happened last, and keeping it safe across a refresh. You are player 0, Subzero is player 1.
import { BLANK, Game, chr } from '../brain/rules.js';
import { listOf } from './lists.js';
const KEY = 'subzero-game-1'; let ids = 0;
/** Hints: three a game, with a wait after each. They are saved with the game, so a refresh gives none back. */
export const HINTS = 3, COOL = 30000;
const none = { hints: 0, until: 0, tip: null };
export const tilesOf = (rack) => rack.map((t) => ({ id: ++ids, t }));
export function deal(first, list) { const g = new Game(); g.current = first; return { g, list, first, last: [null, null], fresh: [], log: [], best: null, turns: 0, ...none, tiles: tilesOf(g.racks[0]), key: Math.random() }; }
export function save(T) { try { const { g } = T; localStorage.setItem(KEY, JSON.stringify({ ...T, tiles: undefined, order: T.tiles.map((x) => x.t), g: { ...g, rnd: undefined, board: [...g.board], blanks: [...g.blanks] } })); } catch { /* storage may be full or refused */ } }
export function restore() {
  try {
    const T = JSON.parse(localStorage.getItem(KEY)); if (!T || T.g.over) return null; const g = Object.assign(Object.create(Game.prototype), T.g, { rnd: Math.random, board: Int8Array.from(T.g.board), blanks: Uint8Array.from(T.g.blanks) });
    if (g.board.length !== 225 || g.racks.length !== 2 || T.order.slice().sort().join() !== g.racks[0].slice().sort().join()) return null; return { log: [], ...none, ...T, list: listOf(T.list || 'north').id, /* games from before you could choose were North American */ until: Math.min(T.until || 0, Date.now() + COOL), g, tiles: tilesOf(T.order) };
  } catch { return null; }
}
/** Uses up one hint. The word is kept for the rest of the turn, so seeing it again is free, even after a refresh. */
export const spend = (T, m, of) => ({ ...T, hints: T.hints + 1, until: Date.now() + COOL, tip: { turn: T.turns, m, of } });
/** Plays a move for whoever's turn it is and returns the new table. m is null for a pass. */
export function play(T, m, used = []) {
  const g = T.g.clone(), p = g.current, fresh = []; if (m && m.r >= 0) m.w.forEach((_, i) => { const q = (m.r + (m.h ? 0 : i)) * 15 + m.c + (m.h ? i : 0); if (g.board[q] < 0) fresh.push(q); });
  g.apply(m); const word = m && m.r >= 0 ? m.w.map(chr).join('') : '', last = T.last.slice(), before = T.last[p]?.n ?? 0;
  last[p] = { n: before + 1, title: word ? `${word} for ${m.s}` : m ? `Swapped ${m.w.length} ${m.w.length > 1 ? 'tiles' : 'tile'}` : 'Passed', note: word && m.p === 7 ? 'All seven tiles, for 50 extra.' : '' };
  let { tiles } = T; if (p === 0) { const rest = tiles.filter((x) => !used.includes(x.id)), pool = g.racks[0].slice(); rest.forEach((x) => { const k = pool.indexOf(x.t); if (k >= 0) pool.splice(k, 1); }); tiles = rest.concat(tilesOf(pool)); }
  const log = [...T.log, { p, w: word || last[p].title, s: m?.s ?? 0, all: m?.p === 7 }];
  return { ...T, g, tiles, last, fresh, log, turns: T.turns + 1, best: p === 0 && word && m.s > (T.best?.s ?? 0) ? { w: word, s: m.s } : T.best };
}
/** Letters you have not seen: the bag and Subzero's rack together, as anyone counting tiles would know. */
export const outThere = (g) => Game.prototype.unseen.call({ board: g.board, blanks: g.blanks, racks: g.racks, current: 0 });
export { BLANK };
