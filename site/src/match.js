import game from './game.json';
const VAL = { A: 1, B: 3, C: 3, D: 2, E: 1, F: 4, G: 2, H: 4, I: 1, J: 8, K: 5, L: 1, M: 3, N: 1, O: 1, P: 3, Q: 10, R: 1, S: 1, T: 1, U: 1, V: 4, W: 4, X: 8, Y: 4, Z: 10 };
const TW = ['0,0', '0,7', '0,14', '7,0', '7,14', '14,0', '14,7', '14,14'];
const DW = ['1,1', '2,2', '3,3', '4,4', '7,7', '1,13', '2,12', '3,11', '4,10', '10,4', '11,3', '12,2', '13,1', '10,10', '11,11', '12,12', '13,13'];
const TL = ['1,5', '1,9', '5,1', '5,5', '5,9', '5,13', '9,1', '9,5', '9,9', '9,13', '13,5', '13,9'];
const DL = ['0,3', '0,11', '2,6', '2,8', '3,0', '3,7', '3,14', '6,2', '6,6', '6,8', '6,12', '7,3', '7,11', '8,2', '8,6', '8,8', '8,12', '11,0', '11,7', '11,14', '12,6', '12,8', '14,3', '14,11'];
const kind = {}; TW.forEach((k) => (kind[k] = 'tw')); DW.forEach((k) => (kind[k] = 'dw')); TL.forEach((k) => (kind[k] = 't3')); DL.forEach((k) => (kind[k] = 'dl'));
const NOTES = {
  4: 'All seven tiles at once, for 50 extra.', 6: 'All seven tiles again.', 12: 'HIE scored one more. It liked where HI led.', 17: 'Picked from 3,794 legal plays.',
  22: 'It turned down FETATION, worth one more.', 23: 'The bag is empty. It knows every tile now.', 26: 'And out. The first copy wins by three.',
};
const START = 2; // both copies open by swapping tiles, so the replay picks up at the first word
const $ = (s, r = document) => r.querySelector(s);
const N = game.turns.length;

export function createMatch({ reduced }) {
  const board = $('.board'), range = $('.seek input'), fill = $('.seek i'), pp = $('.pp'), tn = $('.tn');
  const sc = [...document.querySelectorAll('.copy')], hands = sc.map((e) => $('.hand', e)), did = sc.map((e) => $('.did', e));
  const cells = [], frag = document.createDocumentFragment();
  for (let r = 0; r < 15; r++) for (let c = 0; c < 15; c++) { const d = document.createElement('div'); d.className = 'cell ' + (kind[`${r},${c}`] || ''); frag.append(d); cells.push(d); }
  board.append(frag);
  let turn = 0, playing = !reduced, seen = false, timer = 0, gen = 0, shown = [0, 0];
  const tile = (l, blank) => { const d = document.createElement('div'); d.className = 'tl' + (blank ? ' bl' : ''); d.innerHTML = `${l === '?' ? '' : l}${blank || l === '?' ? '' : `<i>${VAL[l]}</i>`}`; return d; };
  const scoreAt = (n) => { const s = [0, 0]; for (let i = 0; i < n; i++) s[game.turns[i].p] += game.turns[i].s; return n === N ? [...game.scores] : s; };
  const setScore = (n, anim) => {
    const to = scoreAt(n), from = [...shown], t0 = performance.now(), g = gen;
    const step = (now) => { if (g !== gen) return; const k = anim ? Math.min(1, (now - t0) / 420) : 1, e = 1 - (1 - k) ** 3; to.forEach((v, i) => { shown[i] = from[i] + (v - from[i]) * e; $('.pts', sc[i]).textContent = Math.round(shown[i]); }); if (k < 1) requestAnimationFrame(step); };
    step(t0);
  };
  // only the copy whose turn it is shows its tiles; the other rack stays face down
  const setHand = (t) => hands.forEach((h, p) => { const own = t?.p === p; h.replaceChildren(...[...(t ? (own ? t.k : '       ') : '')].map((l, i) => { const e = own ? tile(l, false) : document.createElement('div'); if (!own) e.className = 'tl back'; e.style.setProperty('--i', i); return e; })); });
  const side = (n) => {
    tn.textContent = `${n} / ${N}`; range.value = n; range.setAttribute('aria-valuetext', `Turn ${n} of ${N}`); fill.style.transform = `scaleX(${n / N})`;
    sc.forEach((e, p) => { e.classList.toggle('on', n < N ? game.turns[n].p === p : p === 0); let k = n - 1; while (k >= 0 && game.turns[k].p !== p) k--; const t = game.turns[k];
      const over = t ? [...new Set(t.c.map((c) => c[0]))].filter((w) => w !== t.w && !w.startsWith('EXCH')) : []; did[p].firstChild.textContent = !t ? '' : t.x ? 'Swapped tiles' : `${t.w} for ${t.s}`; did[p].lastChild.textContent = !t ? '' : NOTES[k + 1] ?? (t.x ? 'No points, better letters.' : over.length ? `Chosen over ${over.join(' and ')}.` : ''); did[p].classList.toggle('fresh', k === n - 1); });
  };
  const place = (n, last) => {
    cells.forEach((c) => { c.querySelector('.tl')?.remove(); c.classList.remove('new'); });
    for (let i = 0; i < n; i++) for (const [r, c, l, b] of game.turns[i].t) { const e = tile(l, b); if (i === last) e.classList.add('new'); cells[r * 15 + c].append(e); }
  };
  const jump = (n) => { gen++; clearTimeout(timer); turn = n; place(n, n - 1); side(n); setScore(n, false); setHand(game.turns[Math.min(n, N - 1)]); if (n === N) setHand(null); queue(1100); };
  let moved = 0; addEventListener('scroll', () => { moved = performance.now(); }, { passive: true });
  const step = () => {
    if (performance.now() - moved < 180) { queue(220); return; } // a move waits until the page is still
    if (turn >= N) { queueLoop(); return; }
    gen++; const g = gen, t = game.turns[turn]; turn++;
    board.querySelectorAll('.new').forEach((e) => e.classList.remove('new'));
    const src = [...hands[t.p].children]; const used = new Set(), flights = [];
    t.t.forEach(([r, c, l, b], i) => {
      const from = src.find((e, k) => !used.has(k) && t.k[k] === (b ? '?' : l) && (used.add(k), true)), cell = cells[r * 15 + c], e = tile(l, b); e.classList.add('new'); cell.append(e);
      if (from && !reduced) flights.push([from, e, i]);
    });
    // measure every tile in one go, then set them all moving
    flights.map(([from, e, i]) => [from, e, i, from.getBoundingClientRect(), e.getBoundingClientRect()]).forEach(([from, e, i, a, z]) => {
        from.style.opacity = 0;
        const dx = a.left + a.width / 2 - z.left - z.width / 2, dy = a.top + a.height / 2 - z.top - z.height / 2, k = a.width / z.width;
        e.animate([{ transform: `translate(${dx}px,${dy}px) scale(${k})` }, { transform: `translate(${dx * 0.35}px,${dy * 0.35 - 26}px) scale(${1 + (k - 1) * 0.6 + 0.25}) rotate(${i % 2 ? 5 : -5}deg)`, offset: 0.55 }, { transform: 'none' }], { duration: 520, delay: i * 62, easing: 'cubic-bezier(.3,.7,.2,1)', fill: 'backwards' });
    });
    if (t.x) src.forEach((e, k) => { if (t.w.includes(t.k[k])) e.classList.add('out'); });
    side(turn); const wait = t.t.length * 62 + 480;
    setTimeout(() => { if (g !== gen) return; setScore(turn, true); }, reduced ? 0 : wait);
    setTimeout(() => { if (g !== gen) return; if (turn < N) setHand(game.turns[turn]); else setHand(null); }, wait + 260);
    queue(wait + (NOTES[turn] ? 2600 : 1600));
  };
  const queueLoop = () => { clearTimeout(timer); if (playing && seen) timer = setTimeout(() => jump(START), 5200); };
  const queue = (ms) => { clearTimeout(timer); if (playing && seen) timer = setTimeout(step, ms); };
  const setPlay = (v) => { playing = v; pp.classList.toggle('paused', !v); pp.setAttribute('aria-label', v ? 'Pause the match' : 'Play the match'); pp.dataset.tip = v ? 'Pause the match' : 'Play the match'; v ? (turn >= N ? jump(START) : queue(150)) : clearTimeout(timer); };
  pp.addEventListener('click', () => setPlay(!playing));
  range.addEventListener('input', () => { if (playing) setPlay(false); jump(+range.value); });
  jump(START); pp.classList.toggle('paused', !playing);
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; seen ? queue(700) : clearTimeout(timer); }, { threshold: 0.35 }).observe(board);
  document.addEventListener('visibilitychange', () => (document.hidden ? clearTimeout(timer) : queue(600)));
  return { jump, setPlay };
}
