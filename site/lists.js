// Runs at build time: the word lists you can play with. All of them travel as one file, every word once with a mark for each list it is on, so changing list never downloads anything.
// To add Collins, once you have a licence for it: put its words, one per line, in lists/collins.txt. It then appears in the game by itself. Never put that file on GitHub.
import { existsSync, readFileSync } from 'node:fs'; import { resolve } from 'node:path';
const at = (p) => resolve(import.meta.dirname, '..', p), read = (p) => [...new Set(readFileSync(at(p), 'utf8').split(/\r?\n/).map((w) => w.trim().toUpperCase()).filter((w) => /^[A-Z]{2,15}$/.test(w)))];
// show: words for the little crossword that stands for the list. Every one has to be on its list, or the build stops
const LISTS = [
  { id: 'everyday', name: 'Everyday', says: 'Words people really use. The gentlest game.', from: 'lists/everyday.txt', show: 'WEEKEND PIZZA MUSIC EMOJI COFFEE SMILE HAPPY LUNCH DANCE JUICE' },
  { id: 'north', name: 'North American', says: 'An older US and Canadian list. QI and ZA count.', from: 'twl15.txt', show: 'QUARTZ JOKEY QI ZA FAZED ZAX HEX OXEYE QUOTH VEX' },
  { id: 'international', name: 'International', says: 'British and American together. JA and EW count.', from: 'lists/international.txt', show: 'COLOUR VLOGS JA EW SELFIE BLING HAKA' },
  { id: 'collins', name: 'Collins', says: 'The tournament list outside North America.', from: 'lists/collins.txt', show: 'ZOWIE QAPIK CHOUX JAMBU JA EE COLOUR QUIXOTE' },
].map((l) => ({ ...l, show: l.show.split(' ') }));
const here = LISTS.filter((l) => existsSync(at(l.from))).map((l) => ({ ...l, words: read(l.from) })).map((l) => (l.id === 'collins' ? { ...l, show: l.show.filter((w) => l.words.includes(w)) } : l)), marks = new Map(); here.forEach((l, i) => l.words.forEach((w) => marks.set(w, (marks.get(w) || 0) | (1 << i))));
const all = [...marks.keys()].sort(), every = { id: 'everything', name: 'Everything', says: 'If any list has it, it counts. Subzero knows it all.', show: 'EMOJI ZAXES QUOTH VLOGS JA QI COLOUR FAZED WEEKEND'.split(' '), words: all };
for (const l of [...here, every]) for (const w of l.show) if (!l.words.includes(w)) throw new Error(`${w} is shown for the ${l.name} list, but not in the list`);
/** Lays words across each other on a small board, the way a real game would: [word, row, column, across?]. Tries many orders and keeps the fullest that leaves the corners free. */
const N = 8; function cross(show) {
  let seed = 7, best = [], top = -1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let t = 0; t < 120; t++) {
    const g = new Map(), put = [], at = (r, c) => g.get(r * 50 + c), box = [99, 99, -99, -99]; let joins = 0;
    for (const w of show.map((w) => [rnd(), w]).sort((a, b) => a[0] - b[0]).map((x) => x[1])) {
      let pick = null, score = -1; for (const h of [true, false]) for (let r = 13; r < 28; r++) for (let c = 13; c < 28; c++) {
        if (!put.length ? !(h && r === 20 && c === 20) : false) continue; const cell = (i) => (h ? [r, c + i] : [r + i, c]); if (at(...cell(-1)) || at(...cell(w.length))) continue; let x = 0, ok = true;
        for (let i = 0; i < w.length && ok; i++) { const [y, z] = cell(i), v = at(y, z); if (v) { ok = v === w[i]; x++; } else ok = !(h ? at(y - 1, z) || at(y + 1, z) : at(y, z - 1) || at(y, z + 1)); }
        const e = cell(w.length - 1), b = [Math.min(box[0], r), Math.min(box[1], c), Math.max(box[2], e[0]), Math.max(box[3], e[1])]; if (!ok || x === w.length || (put.length && !x) || b[2] - b[0] >= N || b[3] - b[1] >= N) continue; const v = x * 10 + rnd(); if (v > score) { score = v; pick = { r, c, h, b, x }; } }
      if (pick) { [...w].forEach((l, i) => g.set((pick.r + (pick.h ? 0 : i)) * 50 + pick.c + (pick.h ? i : 0), l)); put.push([w, pick.r, pick.c, pick.h]); joins += pick.x; pick.b.forEach((v, i) => { box[i] = v; }); }
    }
    const v = g.size + put.length * 2 + joins; if (v <= top) continue;
    // as near the middle as it can go with nothing in the four corners: they are round, and the ice grows out of them
    const [h, w] = [N - (box[2] - box[0] + 1), N - (box[3] - box[1] + 1)], spots = Array.from({ length: (h + 1) * (w + 1) }, (_, k) => [Math.floor(k / (w + 1)), k % (w + 1)]).sort((a, b) => Math.hypot(a[0] - h / 2, a[1] - w / 2) - Math.hypot(b[0] - h / 2, b[1] - w / 2)).map(([y, x]) => [y - box[0], x - box[1]]);
    const to = spots.find(([dr, dc]) => ![[0, 0], [0, N - 1], [N - 1, 0], [N - 1, N - 1]].some(([r, c]) => at(r - dr, c - dc))); if (!to) continue;
    top = v; best = put.map(([w, r, c, h]) => [w, r + to[0], c + to[1], h]);
  }
  return best;
}
/** What the page knows about each list, in the order they are shown. bit: its mark in the file. cross: its crossword */
export const lists = [...here, every].map(({ id, name, says, show, words }, i) => ({ id, name, says, cross: cross(show), size: words.length, bit: 1 << i }));
/** words.txt: every word A to Z, an empty line, then one character per word saying which lists it is on. */
export const words = Buffer.from(all.join('\n') + '\n\n' + all.map((w) => String.fromCharCode(48 + (marks.get(w) | (1 << here.length)))).join(''));
export const licence = readFileSync(at('lists/LICENCE.txt'));
