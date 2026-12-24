// The game itself: tiles, board, legal moves, scoring. A port of server.py, so the model sees exactly what it was trained on.
// Letters are 0-25, a blank is 26, an empty square is -1. Squares are row * 15 + column.
export const BS = 15, BLANK = 26, K_MOVES = 64;
export const FREQ = [9, 2, 2, 4, 12, 2, 3, 2, 9, 1, 1, 4, 2, 6, 8, 2, 1, 6, 4, 6, 4, 2, 2, 1, 2, 1, 2];
export const VAL = [1, 3, 3, 2, 1, 4, 2, 4, 1, 8, 5, 1, 3, 1, 1, 3, 10, 1, 1, 1, 1, 4, 4, 8, 4, 10, 0];
export const chr = (i) => (i === BLANK ? '?' : String.fromCharCode(65 + i)), ord = (c) => (c === '?' ? BLANK : c.charCodeAt(0) - 65);
const A = 0, E = 4, I = 8, N = 13, O = 14, Q = 16, R = 17, S = 18, T = 19, U = 20, V = 21, W = 22, VOWEL = new Set([A, E, I, O, U]);
const SYN = new Float64Array(27); SYN[S] = 0.8; SYN[BLANK] = 1.5; SYN[E] = SYN[R] = 0.35; SYN[T] = SYN[N] = 0.3; SYN[A] = SYN[I] = 0.25;
// 0 plain, 1 double letter, 2 triple letter, 3 double word, 4 triple word
export const BONUS = new Uint8Array(225);
[[4, [0, 7, 14, 105, 119, 210, 217, 224]], [3, [16, 32, 48, 64, 112, 28, 42, 56, 70, 154, 168, 182, 196, 160, 176, 192, 208]], [2, [20, 24, 76, 80, 84, 88, 136, 140, 144, 148, 200, 204]], [1, [3, 11, 36, 38, 45, 52, 59, 92, 96, 98, 102, 108, 116, 122, 126, 128, 132, 165, 172, 179, 186, 188, 213, 221]]].forEach(([k, l]) => l.forEach((p) => (BONUS[p] = k)));

/** Word lists as one compact tree. The words must be sorted, upper case, one per line. After an empty line there can be one character per word, saying which lists it is on (see lists.js). */
export class Lexicon {
  constructor(text) {
    const [body, marks] = text.split('\n\n'), words = body.split(/\r?\n/).filter((w) => w.length > 1 && w.length <= BS && /^[A-Z]+$/.test(w)); this.size = words.length;
    let cap = 1 << 19, n = 1, L = new Uint8Array(cap), F = new Int32Array(cap), X = new Int32Array(cap), D = new Uint8Array(cap);
    const path = new Int32Array(BS + 1); let prev = '';
    for (let j = 0; j < words.length; j++) { const w = words[j];
      let k = 0; while (k < w.length && k < prev.length && w[k] === prev[k]) k++;
      for (let i = k; i < w.length; i++) {
        if (n === cap) { cap *= 2; const g = (a, T_) => { const b = new T_(cap); b.set(a); return b; }; L = g(L, Uint8Array); F = g(F, Int32Array); X = g(X, Int32Array); D = g(D, Uint8Array); }
        L[n] = w.charCodeAt(i) - 65; if (i === k && k < prev.length) X[path[i + 1]] = n; else F[path[i]] = n; path[i + 1] = n++;
      }
      D[path[w.length]] = marks ? marks.charCodeAt(j) - 48 : 1; prev = w;
    }
    this.L = L.slice(0, n); this.F = F.slice(0, n); this.X = X.slice(0, n); this.D = D.slice(0, n);
  }
  /** The same tree with only one list's words in it. bit: that list's mark. */
  only(bit) { const o = Object.create(Lexicon.prototype); let size = 0; const D = this.D.map((d) => (d & bit ? (size++, 1) : 0)); return Object.assign(o, { L: this.L, F: this.F, X: this.X, D, size }); }
  /** The marks of every list a word is on, or 0. */
  marks(a) { let n = 0; for (const ch of a) if (!(n = this.step(n, ch))) return 0; return this.D[n]; }
  step(n, ch) { const { L, X } = this; for (let k = this.F[n]; k; k = X[k]) if (L[k] === ch) return k; return 0; }
  has(a) { let n = 0; for (const ch of a) if (!(n = this.step(n, ch))) return false; return !!this.D[n]; }
}

export function leave(rack) {
  if (!rack.length) return 0; let vow = 0, con = 0, syn = 0, dup = 0; const c = new Uint8Array(27);
  for (const t of rack) { if (VOWEL.has(t)) vow++; else if (t !== BLANK) con++; syn += SYN[t]; if (c[t]++ && t !== BLANK) dup++; }
  return Math.max(0, (1 - Math.abs(vow - con * 0.65) / 7) * 0.4 + syn * 0.15 - dup * 0.25);
}
export function danger(board, m) {
  if (m.r < 0) return 0; let d = 0;
  for (let i = 0; i < m.w.length; i++) { const r = m.r + (m.h ? 0 : i), c = m.c + (m.h ? i : 0);
    for (const [y, x] of [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]]) if (y >= 0 && y < BS && x >= 0 && x < BS && board[y * BS + x] < 0) { const b = BONUS[y * BS + x]; d += b === 4 ? 1 : b === 3 ? 0.5 : 0; } }
  return Math.min(1, d / 3);
}
/** What stays on the rack after a move. */
export function left(board, rack, m) {
  const rc = rack.slice(), drop = (t) => { const k = rc.indexOf(t); if (k >= 0) rc.splice(k, 1); return k >= 0; };
  if (m.r < 0) { m.w.forEach(drop); return rc; }
  m.w.forEach((l, j) => { if (board[(m.r + (m.h ? 0 : j)) * BS + m.c + (m.h ? j : 0)] < 0 && !drop(l)) drop(BLANK); }); return rc;
}

/** Every legal move, best 64 kept. A move is { s: score, r, c, h: across?, w: letters, p: tiles placed, b: which letters are blanks }.
 *  blanks marks squares holding a blank, which are worth nothing. Pass null for the old scoring that counted them at full value. */
export function genMoves(board, rack, lex, { blanks = null, exch = false, limit = K_MOVES, through = null } = {}) {
  const { L, F, X, D } = lex, cnt = new Int8Array(26); let nBlank = 0; for (const t of rack) if (t === BLANK) nBlank++; else cnt[t]++;
  const empty = board.every((x) => x < 0), byKey = new Map();
  const cm = new Int32Array(225), cs = new Int32Array(225), hc = new Uint8Array(225), an = new Uint8Array(225), word = new Uint8Array(BS);
  for (const horiz of [true, false]) {
    const at = horiz ? (r, c) => r * BS + c : (r, c) => c * BS + r, b = new Int8Array(225), v = new Uint8Array(225);
    for (let r = 0; r < BS; r++) for (let c = 0; c < BS; c++) { const p = at(r, c); b[r * BS + c] = board[p]; if (board[p] >= 0) v[r * BS + c] = blanks?.[p] ? 0 : VAL[board[p]]; }
    cm.fill(0x3ffffff); cs.fill(0); hc.fill(0); an.fill(0);
    if (empty) an[112] = 1; else for (let r = 0; r < BS; r++) for (let c = 0; c < BS; c++) {
      const p = r * BS + c; if (b[p] >= 0) continue; let top = r, bot = r; while (top > 0 && b[(top - 1) * BS + c] >= 0) top--; while (bot < BS - 1 && b[(bot + 1) * BS + c] >= 0) bot++;
      if (top < r || bot > r || (c > 0 && b[p - 1] >= 0) || (c < BS - 1 && b[p + 1] >= 0)) an[p] = 1; if (top === r && bot === r) continue;
      hc[p] = 1; let sum = 0, m = 0, pre = 0, ok = true; for (let y = top; y <= bot; y++) if (y !== r) sum += v[y * BS + c]; cs[p] = sum;
      for (let y = top; y < r && ok; y++) ok = !!(pre = lex.step(pre, b[y * BS + c]));
      if (ok) for (let k = F[pre]; k; k = X[k]) { if (!nBlank && !cnt[L[k]]) continue; let n = k; for (let y = r + 1; y <= bot && n; y++) n = lex.step(n, b[y * BS + c]); if (n && D[n]) m |= 1 << L[k]; }
      cm[p] = m;
    }
    let r = 0, c0 = 0;
    const add = (len, s, placed, bm) => {
      let key = horiz ? 'h' : 'v'; key += r + ',' + c0 + ','; for (let i = 0; i < len; i++) key += String.fromCharCode(65 + word[i]);
      const o = byKey.get(key); if (o) { if (s > o.s) { o.s = s; o.b = bm; } return; } byKey.set(key, { s, r: horiz ? r : c0, c: horiz ? c0 : r, h: horiz, w: Array.from(word.subarray(0, len)), p: placed, b: bm });
    };
    const dfs = (c, node, mv, wm, cross, placed, bl, touched, bm) => {
      const p = r * BS + c, end = c >= BS; if (D[node] && placed > 0 && touched && (end || b[p] < 0)) add(c - c0, mv * wm + cross + (placed === 7 ? 50 : 0), placed, bm);
      if (end) return; const ex = b[p];
      if (ex >= 0) { const n = lex.step(node, ex); if (n) { word[c - c0] = ex; dfs(c + 1, n, mv + v[p], wm, cross, placed, bl, true, bm); } return; }
      const m = cm[p]; if (!m) return; const bt = BONUS[p], lm = bt === 1 ? 2 : bt === 2 ? 3 : 1, wf = bt === 3 ? 2 : bt === 4 ? 3 : 1, tn = touched || !!an[p];
      for (let k = F[node]; k; k = X[k]) {
        const l = L[k]; if (!(m & (1 << l))) continue;
        if (cnt[l] > 0) { const tv = VAL[l] * lm; cnt[l]--; word[c - c0] = l; dfs(c + 1, k, mv + tv, wm * wf, cross + (hc[p] ? (cs[p] + tv) * wf : 0), placed + 1, bl, tn, bm); cnt[l]++; }
        else if (bl > 0) { word[c - c0] = l; dfs(c + 1, k, mv, wm * wf, cross + (hc[p] ? cs[p] * wf : 0), placed + 1, bl - 1, tn, bm | (1 << (c - c0))); }
      }
    };
    for (r = 0; r < BS; r++) { let pa = -1;
      for (let ac = 0; ac < BS; ac++) { if (!an[r * BS + ac]) continue;
        if (ac > 0 && b[r * BS + ac - 1] >= 0) {
          c0 = ac - 1; while (c0 > 0 && b[r * BS + c0 - 1] >= 0) c0--; let n = 0, mv = 0, ok = true;
          for (let c = c0; c < ac; c++) { const q = r * BS + c; if (!(n = lex.step(n, b[q]))) { ok = false; break; } word[c - c0] = b[q]; mv += v[q]; }
          if (ok) dfs(ac, n, mv, 1, 0, 0, nBlank, true, 0);
        } else for (c0 = Math.max(pa + 1, ac - 14); c0 <= ac; c0++) { if (c0 > 0 && b[r * BS + c0 - 1] >= 0) continue; dfs(c0, 0, 0, 1, 0, 0, nBlank, false, 0); }
        pa = ac; } }
  }
  let moves = [...byKey.values()].sort((x, y) => y.s - x.s); if (through) moves = moves.filter((m) => (through.h === undefined || (m.h === through.h && m.w.length > 1)) && through.qs.every((q) => { const i = m.h ? q % BS - m.c : Math.floor(q / BS) - m.r; return (m.h ? Math.floor(q / BS) === m.r : q % BS === m.c) && i >= 0 && i < m.w.length && (through.end === undefined || m.w.every((_, j) => (through.end ? j <= i : j >= i) || board[m.h ? m.r * BS + m.c + j : (m.r + j) * BS + m.c] >= 0)); })); /* only words that lie on these squares, and with end given, whose new tiles all come up to there, or all start there */ const swaps = [], total = moves.length;
  if (exch && rack.length >= 2) {
    const seen = new Set(), rate = rack.map((t) => { const dup = seen.has(t); seen.add(t); return [SYN[t] - (dup ? 0.6 : 0) - (t === Q && !rack.includes(U) ? 0.45 : 0) - (t === V || t === W ? 0.2 : 0), t]; }).sort((x, y) => x[0] - y[0]), done = new Set();
    for (const n of [2, 4, rack.length]) { if (n > rack.length) continue; const w = rate.slice(0, n).map((x) => x[1]).sort((x, y) => (x === BLANK ? -1 : x) - (y === BLANK ? -1 : y)), k = w.join(); if (!done.has(k)) { done.add(k); swaps.push({ s: 0, r: -1, c: -1, h: false, w, p: 0, b: 0 }); } }
  }
  const cap = Math.max(1, limit - swaps.length);
  if (moves.length > cap) { // three quarters by score, the rest by what they keep and what they open up
    const top = Math.floor((cap * 3) / 4), rest = moves.slice(top, top + 200).map((m) => [m.s + 14 * leave(left(board, rack, m)) - 4 * danger(board, m), m]).sort((x, y) => y[0] - x[0]);
    moves = moves.slice(0, top).concat(rest.slice(0, cap - top).map((x) => x[1]));
  }
  const out = moves.slice(0, cap).concat(swaps).slice(0, limit); out.total = total; return out;
}

const shuffle = (a, rnd) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export class Game {
  constructor(rnd = Math.random) {
    this.rnd = rnd; this.board = new Int8Array(225).fill(-1); this.blanks = new Uint8Array(225); this.bag = shuffle(FREQ.flatMap((n, t) => Array(n).fill(t)), rnd);
    this.racks = [[], []]; this.scores = [0, 0]; this.current = this.turn = this.passes = 0; this.over = false; this.passed = [false, false]; this.draw(0); this.draw(1);
  }
  clone() { const g = Object.create(Game.prototype); Object.assign(g, this); g.board = this.board.slice(); g.blanks = this.blanks.slice(); g.bag = this.bag.slice(); g.racks = this.racks.map((r) => r.slice()); g.scores = this.scores.slice(); g.passed = this.passed.slice(); return g; }
  draw(p) { this.racks[p].push(...this.bag.splice(0, Math.max(0, 7 - this.racks[p].length))); }
  apply(m) {
    const p = this.current, rack = this.racks[p], take = (t) => { const k = rack.indexOf(t); if (k >= 0) rack.splice(k, 1); return k >= 0; };
    if (!m || m.r < 0) { this.passes++; this.passed[p] = true; if (m) { const out = m.w.filter(take); rack.push(...this.bag.splice(0, out.length)); this.bag.push(...out); shuffle(this.bag, this.rnd); } }
    else {
      m.w.forEach((l, i) => { const q = (m.r + (m.h ? 0 : i)) * BS + m.c + (m.h ? i : 0); if (this.board[q] >= 0) return; const want = (m.b >> i) & 1; let bl = 0; if (want || !take(l)) { if (take(BLANK)) bl = 1; else take(l); } this.board[q] = l; this.blanks[q] = bl; });
      this.draw(p); this.scores[p] += m.s; this.passes = 0; this.passed[p] = false;
    }
    const worth = (r) => r.reduce((a, t) => a + VAL[t], 0);
    if (!rack.length && !this.bag.length) { const o = worth(this.racks[1 - p]); this.scores[p] += o; this.scores[1 - p] -= o; this.over = true; }
    else if (this.passes >= 6 || this.turn + 1 >= 300) { this.racks.forEach((r, i) => (this.scores[i] -= worth(r))); this.over = true; }
    this.current = 1 - p; this.turn++; return m ? m.s : 0;
  }
  /** Tiles the player to move cannot see: the bag and the other rack together, never which is which. */
  unseen() { const n = FREQ.slice(); this.board.forEach((l, q) => { if (l >= 0) n[this.blanks[q] ? BLANK : l]--; }); this.racks[this.current].forEach((t) => n[t]--); return n.map((x) => Math.max(0, x)); }
}

/** Check tiles someone has put down: [{ q: square, l: letter, b: is it a blank? }]. Gives the move and its score, or why it cannot be played. */
export function judge(board, blanks, tiles, lex) {
  const no = (why, bad = []) => ({ ok: false, why, bad }); if (!tiles.length) return no('');
  const b = board.slice(), bl = blanks.slice(), fresh = new Set(); for (const t of tiles) { b[t.q] = t.l; bl[t.q] = t.b ? 1 : 0; fresh.add(t.q); }
  const line = (q, h) => { const st = h ? 1 : BS, pos = (x) => (h ? x % BS : Math.floor(x / BS)); while (pos(q) > 0 && b[q - st] >= 0) q -= st; const a = [q]; while (pos(q) < BS - 1 && b[q + st] >= 0) a.push((q += st)); return a; };
  const first = tiles[0].q, row = tiles.every((t) => Math.floor(t.q / BS) === Math.floor(first / BS)), col = tiles.every((t) => t.q % BS === first % BS);
  if (!row && !col) return no('Keep your tiles in one line.');
  const h = tiles.length > 1 ? row : line(first, true).length > 1, main = line(first, h);
  if (tiles.some((t) => !main.includes(t.q))) return no('There’s a gap in your word.');
  if (board.every((x) => x < 0)) { if (!fresh.has(112)) return no('The first word has to cross the star.'); if (tiles.length < 2) return no('Use at least two letters.'); }
  else if (!tiles.some(({ q }) => [[q % BS > 0, q - 1], [q % BS < BS - 1, q + 1], [q >= BS, q - BS], [q < 210, q + BS]].some(([ok, n]) => ok && board[n] >= 0))) return no('Join it to a word on the board.');
  const words = [main, ...tiles.map((t) => line(t.q, !h))].filter((a) => a.length > 1), text = (a) => a.map((q) => chr(b[q])).join(''), bad = [...new Set(words.filter((a) => !lex.has(a.map((q) => b[q]))).map(text))];
  if (bad.length) return no(`${bad.join(' and ')} ${bad.length > 1 ? 'aren’t' : 'isn’t'} on this word list.`, bad);
  let s = tiles.length === 7 ? 50 : 0; for (const a of words) { let v = 0, k = 1; for (const q of a) { const x = fresh.has(q) ? BONUS[q] : 0; v += (bl[q] ? 0 : VAL[b[q]]) * (x === 1 ? 2 : x === 2 ? 3 : 1); k *= x === 3 ? 2 : x === 4 ? 3 : 1; } s += v * k; }
  return { ok: true, why: '', bad, words: words.map(text), move: { s, r: Math.floor(main[0] / BS), c: main[0] % BS, h, w: main.map((q) => b[q]), p: tiles.length, b: main.reduce((m, q, i) => m | (fresh.has(q) && bl[q] ? 1 << i : 0), 0) } };
}

/** Every legal place for a whole word. word: [{ l: letter, q?: the board square it was read from, own?: it must be one of your tiles, b?: that tile is a blank }]. */
export function fits(board, blanks, rack, word, lex) {
  const n = word.length, found = []; if (n < 2 || !lex.has(word.map((x) => x.l))) return { known: false, fits: found };
  const have = Array(27).fill(0); rack.forEach((t) => have[t]++);
  for (const h of [true, false]) for (let q0 = 0; q0 < 225; q0++) {
    const st = h ? 1 : BS, at = h ? q0 % BS : Math.floor(q0 / BS); if (at + n > BS || (at > 0 && board[q0 - st] >= 0) || (at + n < BS && board[q0 + n * st] >= 0)) continue;
    const need = []; let ok = true; for (let i = 0; i < n && ok; i++) { const q = q0 + i * st, x = word[i]; if (board[q] >= 0) ok = board[q] === x.l && !x.own && (x.q === undefined || x.q === q); else if (x.q !== undefined) ok = false; else need.push({ q, l: x.l, b: !!x.b, i }); }
    if (!ok || !need.length || need.length > rack.length) continue;
    const left = have.slice(); for (const t of need) if (t.b) left[BLANK]--; for (const t of need) if (!t.b) { if (left[t.l] > 0) left[t.l]--; else { t.b = true; left[BLANK]--; } } if (left[BLANK] < 0) continue;
    if (judge(board, blanks, need, lex).ok) found.push({ q: q0, h, tiles: need });
  }
  return { known: true, fits: found.sort((a, b) => a.q - b.q) };
}

/** Look through the word list in order. start: only words beginning with these letters. test: which of them to keep. Gives how many there are and the first ones. */
export function browse(lex, { start = '', length = BS, max = 1500, test = () => true }) {
  let at = 0; for (const c of start) { let k = lex.F[at]; while (k && lex.L[k] !== c.charCodeAt(0) - 65) k = lex.X[k]; if (!k) return { ok: false, total: 0, list: [] }; at = k; }
  const list = []; let total = 0; const add = (w) => { if (test(w)) { total++; if (list.length < max) list.push(w); } };
  if (at && lex.D[at]) add(start); const walk = (n, w) => { if (w.length >= length) return; for (let k = lex.F[n]; k; k = lex.X[k]) { const v = w + chr(lex.L[k]); if (lex.D[k]) add(v); walk(k, v); } }; walk(at, start);
  return { ok: !!(at && lex.D[at]), total, list };
}
