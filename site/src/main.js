import { enlarge, unit } from './unit.js';
import { createMatch } from './match.js';
import game from './game.json';
import face from './face.js';
import { brim, chill, grower, growOn, lip, onLetters, rim } from './crystals.js';
import { isNight, onSky, setNight, turning } from './sky.js';
import letters from './letters.json';
import './tips.js';
import { drawn as known, forNow, remember, sparing } from './power.js';
const level = known();
const early = document.querySelector('#world'), canDraw = (() => { if (level === 'still' || sparing()) return null; try { const g = early.getContext('webgl2', { alpha: false, depth: true, stencil: false, antialias: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true }); if (!g) return null; const i = g.getExtension('WEBGL_debug_renderer_info'), n = i ? g.getParameter(i.UNMASKED_RENDERER_WEBGL) : ''; return /swiftshader|llvmpipe|softpipe|basic render|software/i.test(n) || location.search === '?flat' ? null : g; } catch { return null; } })();
const iceFile = canDraw ? import('./ice.js') : null; iceFile?.catch(() => {});
const $ = (s) => document.querySelector(s), all = (s) => [...document.querySelectorAll(s)], root = document.documentElement;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), ss = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
all('.face').forEach((e) => (e.innerHTML = face));
const nav = $('#nav'), menu = $('.menu'), slide = $('.slide'), linkEls = all('#links a'), rack = $('.rack-space'), learned = $('.learned'), mind = $('.mind'), kel = $('.kelvin'), last = $('.last'), lab = $('.lab'), win = $('.win'), den = $('.den'), stps = all('.stp'), tag = $('.tag'), now = $('.now'), mindP = $('.mind p'), mega = $('.mega'), megaL = all('.mega i'), faces = all('.face');
let ice = null, start = 0, prev = 0, sy = scrollY, vel = 0, clock = 0;

/* navbar: open over the hero, a compact white bar once you scroll. It only reacts to scroll, never to the cursor. */
const marks = [['', $('.hero')], ['match', $('#match')], ['learned', learned], ['mind', mind], ['', $('.best')], ['kelvin', kel], ['maker', $('#maker')], ['', last]];
let small = false, k1 = -1, k2 = 0, kOut = '', here = -1, open = false, tops = [], active = null;
const pairs = all('.pair').map((p) => [p, p.firstElementChild]), place = (e) => (e.parentNode.className === 'pair' && e === e.parentNode.firstElementChild ? e.parentNode : e).offsetTop; // a waiting section reports where it is now, its pair where it belongs
// the big name in the footer: letters near the cursor gain weight. Each keeps its own fixed space, so none pushes its neighbours, and the weight eases every frame
let mx = 0, my = 0, mOn = false, home = [], wide = 1; const wNow = megaL.map(() => 520), wSet = megaL.map(() => 520);
const spaceLetters = () => { megaL.forEach((l) => { l.style.width = ''; l.style.setProperty('--wg', 520); }); wNow.fill(520); wSet.fill(520); const fs = parseFloat(getComputedStyle(mega).fontSize), g = mega.getBoundingClientRect(), r = megaL.map((l) => l.getBoundingClientRect()); wide = g.width; home = r.map((q) => q.left - g.left + q.width / 2); megaL.forEach((l, i) => (l.style.width = (r[i].width / fs).toFixed(4) + 'em')); };
function letterTick(dt) {
  if (reduced || !home.length) return; const g = box(mega); if (g.top > innerHeight) return;
  const near = mOn ? clamp(1 - Math.max(0, g.top - my, my - g.bottom) / 160) : 0, k = 1 - Math.exp(-dt * 7);
  megaL.forEach((l, i) => { const d = (mx - g.left - home[i]) / (wide * 0.13); wNow[i] += (520 + 130 * Math.exp(-d * d) * near - wNow[i]) * k; const w = Math.round(wNow[i]); if (w !== wSet[i]) { wSet[i] = w; l.style.setProperty('--wg', w); } });
}
// positions are measured once and kept; while you scroll they are worked out from scrollY, so no frame has to lay the page out again
const spots = new Map(), marksAt = {}; const held = pairs.map(() => ({ at: 0, out: 0, h: 0, eh: 0, top: 0, s: 0 }));
const hold_ = () => held.forEach((q) => { q.s = !q.pin ? 0 : clamp(q.top - (q.at - sy), 0, q.h - q.eh); });
const box = (e) => { const q = spots.get(e), top = q.y - sy + (q.p < 0 ? 0 : held[q.p].s); return { top, bottom: top + q.h, height: q.h, left: q.x, width: q.w }; };
let lastHalf = 200;
const survey = () => { lastHalf = last.firstElementChild.offsetHeight / 2;
  const y = scrollY; pairs.forEach(([p, e], i) => { const a = p.getBoundingClientRect(); const out = e.nextElementSibling.getBoundingClientRect().top - a.top; held[i] = { pin: getComputedStyle(e).position === 'sticky', at: a.top + y, out, h: getComputedStyle(p).display === 'flex' ? out : a.height, eh: e.offsetHeight, top: Math.min(0, innerHeight - e.offsetHeight), s: e.getBoundingClientRect().top - a.top }; });
  [mind, den, last, lab, win, rack, matchEl, mega].forEach((e) => { const r = e.getBoundingClientRect(), p = pairs.findIndex(([, w]) => w.contains(e)); spots.set(e, { y: r.top + y - (p < 0 ? 0 : held[p].s), h: r.height, x: r.left, w: r.width, p }); });
  marksAt.from = mindP.offsetTop + mindP.offsetHeight; marksAt.to = now.offsetTop; heroBits.forEach((e) => (e._y = e.offsetTop));
};
const measure = () => { mind.parentNode.style.setProperty('--b', mind.nextElementSibling.offsetHeight + 'px'); pairs.forEach(([, e]) => { e.style.top = Math.min(0, innerHeight - e.offsetHeight) + 'px'; }); tops = marks.map(([, e]) => place(e)); survey(); if (active) point(active); };
function setOpen(v) { if (v === open) return; open = v; nav.classList.toggle('open', v); menu.setAttribute('aria-expanded', v); }
function point(a) { slide.style.opacity = a ? 1 : 0; if (a) { slide.style.width = a.offsetWidth + 'px'; slide.style.transform = `translateX(${a.offsetLeft}px)`; } }
const matchEl = document.querySelector('#match, .match');
const heroBits = all('.hero-copy > *');
function navTick(dy, dt) {
  if (sy < innerHeight * 1.3) heroBits.forEach((e) => { const o = clamp((e._y - sy - 70) / Math.max(1, Math.min(46, e._y - 70))); if (e._o !== o) { e._o = o; e.style.opacity = o < 1 ? o : ''; } }); // the headline fades before it can slide under the bar
  // width and colour follow the scroll itself: a slow scroll moves them slowly, a flick is eased out over about a third of a second
  const aim = ss(8, 280, sy), e = 1 - Math.exp(-dt * 16); if (k1 < 0) k1 = k2 = aim; k1 += (aim - k1) * e; k2 += (k1 - k2) * e; if (Math.abs(aim - k2) < 0.0008) k2 = aim; const kNew = k2.toFixed(4); if (kNew !== kOut) nav.style.setProperty('--k', kOut = kNew);
  const s = k2 > 0.14; if (s !== small) { small = s; nav.classList.toggle('small', s); } if (open && Math.abs(dy) > 4) setOpen(false);
  let h = 0; tops.forEach((t, i) => { if (sy + innerHeight * 0.45 >= t) h = i; }); if (h === here) return; here = h;
  active = linkEls.find((a) => a.hash === '#' + marks[h][0]) || null; linkEls.forEach((a) => (a === active ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'))); point(active);
}
linkEls.forEach((a) => a.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && point(a))); $('#links').addEventListener('pointerleave', () => point(active));
menu.addEventListener('click', () => setOpen(!open)); addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) { setOpen(false); menu.focus(); } });

const tipEl = $('.tip'); let tipOn = false, tipKey = '';
const LEN = [7, 7, 7.5, 12.5]; let stp = 0, stT = 0, vis = 1, shownK = 0;
function pick(i) { stps[stp].firstChild.style.transform = ''; stp = i; lab.dataset.k = i; stT = 0; stps.forEach((e, k) => { e.classList.toggle('on', k === i); e.setAttribute('aria-pressed', k === i); }); }
stps.forEach((e, i) => e.addEventListener('click', () => pick(i)));
const world = $('#world'); let stale = false, frame = 0, owed = 0, wasPlain = -1, fixed = false, leftNow = -1, turnNow = -1;
function tick(time) {
  requestAnimationFrame(tick); if (document.hidden) { prev = time; return; }
  const dt = clamp((time - prev) / 1000, 0.001, 0.1); prev = time; const y = scrollY, dy = y - sy; sy = y; hold_();
  vel += (Math.min(1, (Math.abs(dy) / innerHeight) * 8) - vel) * (1 - Math.exp(-dt * 6)); navTick(dy, dt); letterTick(dt);
  clock += reduced ? 0 : dt;
  const vh = innerHeight, M = box(mind), K = box(den), E = box(last), A = box(lab), V = box(win);
  // the four steps play one after another while you watch; pick one to jump to it
  if (!reduced && !document.hidden && A.top < vh * 0.6 && A.bottom > vh * 0.4) stT += dt; const len = LEN[stp]; if (stT > len) pick((stp + 1) % 4);
  stps[stp].firstChild.style.transform = `scaleX(${reduced ? 1 : clamp(stT / len)})`; vis += ((shownK === stp ? 1 : 0) - vis) * (1 - Math.exp(-dt * (shownK === stp ? 5 : 12))); if (shownK !== stp && (vis < 0.03 || reduced)) { shownK = stp; vis = reduced ? 1 : 0; }
  const u = reduced ? 10 : shownK === 3 ? stT : 0, n = u < 5 ? Math.round(86 - 72 * clamp((u - 0.6) / 4)) : Math.ceil(14 - 14 * clamp((u - 5.6) / 3.6));
  if (n !== leftNow) { leftNow = n; tag.textContent = n > 14 ? `${n} tiles in the bag. Your rack is hidden.` : n > 0 ? `${n} left. It’s guessing your rack.` : 'None left. It knows your rack.'; } tag.classList.toggle('on', shownK === 3 && stp === 3);
  const pd = ice?.pad || 0, plain = E.top < vh + pd || box(matchEl).top > -90 - pd ? 0 : 1, /* only once the hero and the rounded corners over it are fully gone */ H0 = K.top < vh + pd && K.bottom > -pd ? K : V, band = [H0.top - 30, H0.bottom + 30, plain && H0 === K ? 1 : 0]; // ice shows in the hero, the match window, Kelvin's window and the closing scene
  const r = box(rack), HH = ice?.h || vh;
  // which scenes can be seen at all; the rest of the page is solid and needs no 3D
  const on = (q) => q.top < vh + pd && q.bottom > -pd, hid = (i) => held[i].at + held[i].out - sy <= -pd, sA = on(A), sM = on(M) && !hid(0), sK = on(K) && !hid(1), sE = on(E) && !hid(2), sI = box(matchEl).top > -90 - pd || on(V) || sK || sE;
  // the 3D layer rides on the page itself: between two drawings the browser scrolls both together, so nothing trails
  // while a section waits in place the layer waits with it, and its ice keeps its position
  let wait_ = 0, fix = false; pairs.forEach(([, e], i) => { const q = held[i], s = q.s, max = q.h - q.eh; if (q.at - sy > vh + pd || q.at + q.h - sy < -pd) return; if (s > 0.5 && s < max - 0.5) fix = true; if (e !== mind) wait_ = s; });
  const only = !!ice && sM && !sI && !sA; if (only !== solo) { solo = only; ice.setQuality(only ? BOARD[bl] : LEVELS[lvl][0]); skip = 40; acc = cnt = 0; stale = true; }
  owed += dt; const must = ice ? govern(dt) : false, draw = !!ice && (sI || sA || sM) && (must || stale || !turning() && !setting && (fix !== fixed || plain !== wasPlain || ++frame % (solo ? 1 : LEVELS[lvl][1]) === 0));
  if (draw) { if (fix !== fixed) { fixed = fix; world.parentNode.classList.toggle('fix', fix); } world.style.transform = fix ? 'none' : `translate3d(0,${sy}px,0)`; if (plain !== wasPlain) { wasPlain = plain; world.parentNode.style.background = plain ? 'var(--paper)' : isNight() ? '#050f45' : '#0c469f'; } stale = false; }
  const turn = draw && ice.render({ ice: sI, t: clock + 1, dt: Math.min(owed, 0.1), intro: reduced ? 9 : (time - start) / 1000, scroll: (sy - wait_) / vh, vel: reduced ? 0 : vel, plain, band, rackY: (r.top + r.height / 2) / HH, rackH: r.height, story: { k: shownK, vis, st: stT, left: n, top: (A.top + A.bottom) / 2 - 0.705 * HH, y0: A.top, y1: sA ? A.bottom : -1e6 }, net: { rect: sM ? M : null, from: M.top + marksAt.from, to: M.top + marksAt.to }, kelvin: { rect: sK ? K : null }, closing: { rect: sE ? { top: E.top + (E.height - HH) / 2, bottom: E.bottom } : null, half: lastHalf } }); if (draw) owed = 0;
  if (turn && turn.t + turn.word !== turnNow) { turnNow = turn.t + turn.word; const g = game.turns[turn.t]; now.firstChild.textContent = `${g.w}, ${g.s} points.`; now.lastChild.textContent = turn.word ? `Listening hardest to ${turn.word}` : 'Looking back'; }
  const T = ice?.tip, tOn = !!T?.on && M.top < vh * 0.2 && M.bottom > vh * 0.6; if (tOn !== tipOn) { tipOn = tOn; tipEl.classList.toggle('on', tOn); }
  if (tOn) { const lift = Math.max(26, vh * 0.045); /* above the tile, or under it when the words are too near */ if (T.v !== tipKey) { tipKey = T.v; tipEl.firstChild.textContent = (T.v * 100).toFixed(T.v < 0.1 ? 2 : 1) + '%'; tipEl.lastChild.textContent = 'of its attention'; } tipEl.style.transform = `translate(${clamp(T.x - tipEl.offsetWidth / 2, 12, innerWidth - tipEl.offsetWidth - 28)}px, ${T.y - tipEl.offsetHeight - lift < M.top + marksAt.from + 4 ? T.y + lift : T.y - tipEl.offsetHeight - lift}px)`; }

}
// quality follows the device: [sharpness, redraw every n-th frame]. The page itself always scrolls at full speed, because the 3D layer rides on it
const LEVELS = [[1, 1], [0.8, 1], [0.66, 2], [0.5, 3], [0.4, 6]];
// the board of the mind section is far lighter than the haze, so while it is alone it has its own scale and is drawn every frame
const BOARD = [1, 0.8, 0.66]; let solo = false, bl = 0;
const first = matchMedia('(pointer: coarse)').matches ? 1 : 0; // only where the timing starts from: sizeUp decides
let lvl = clamp(+(level ?? first) || 0, 0, 4), floor = Math.max(0, lvl - 1), acc = 0, cnt = 0, skip = 90, tries = 0, from = 0, ms0 = 0, calm = 0, back = 0, late3 = 0, locked = false;
const setLevel = (v) => { lvl = v; forNow(v); skip = 25; ice.setQuality(LEVELS[v][0]); };
// behind the splash: time the hero scene and start at the level it can hold. False means even the lightest is too slow
async function sizeUp(it) {
  if (level !== null || document.hidden) return true; const q = LEVELS[lvl][0], ms = await it.probe(), at = (v) => ms * (0.35 + 0.65 * (LEVELS[v][0] / q) ** 2);
  let v = at(0) < 11 ? 0 : at(1) < 11.5 ? 1 : at(2) < 14 ? 2 : 3, low = 0; if (v !== lvl) it.setQuality(LEVELS[v][0]); if (v === 3) low = await it.probe();
  performance.mark('sized', { detail: { ms, low, v } }); if (low > 80) { remember('still'); return false; } if (low > 26) v = 4;
  lvl = v; floor = Math.max(0, v - 1); remember(v); return true;
}
function govern(dt) { // true when the picture has to be redrawn
  if (turning() || setting) skip = 40; if (skip-- > 0) return false; acc += dt; if (++cnt < 45) return false; const ms = (acc / cnt) * 1000; acc = cnt = 0;
  if (solo) { if (ms > 26 && bl < 2) { ice.setQuality(BOARD[++bl]); skip = 40; return true; } return false; }
  if (lvl === 4 && ms > 55) { if (++late3 >= 5) { flat(); return false; } } else late3 = 0; // hopeless even at the lightest drawing: still pictures, for this visit only
  if (ms > 22) {
    calm = 0; if (locked) return false; if (!tries) { from = lvl; ms0 = ms; }
    if (tries >= 2 && ms > ms0 * 0.92) { locked = true; setLevel(from); return true; } // drawing less does not help here, so keep it sharp
    if (lvl < 4) { tries++; setLevel(lvl + 1); return true; }
  } else { tries = 0; if (ms < 17.6 && lvl > floor && back < 3 && ++calm >= 20) { back++; calm = 0; setLevel(lvl - 1); return true; } }
  return false;
}
addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return; const X = (e.clientX / innerWidth) * 2 - 1, Y = 1 - (e.clientY / (ice?.h || innerHeight)) * 2; if (ice) { ice.ptr.x = X; ice.ptr.y = Y; ice.ptr.on = 1; }
  faces.forEach((f) => { f.style.setProperty('--ex', X * 3.2 + 'px'); f.style.setProperty('--ey', -Y * 1.8 + 'px'); });
  mx = e.clientX; my = e.clientY; mOn = true;
}, { passive: true });
addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' && ice) { ice.ptr.x = (e.clientX / innerWidth) * 2 - 1; ice.ptr.y = 1 - (e.clientY / (ice?.h || innerHeight)) * 2; ice.ptr.on = 1; } }, { passive: true });
root.addEventListener('pointerleave', () => { mOn = false; if (ice) ice.ptr.on = 0; });
addEventListener('click', (e) => { if (open && !e.target.closest('#nav')) return setOpen(false); });
document.addEventListener('click', (e) => { const a = e.target.closest('a[href^="#"]'); if (!a) return; e.preventDefault(); setOpen(false); const id = a.hash.slice(1); history.replaceState(null, '', id === 'top' ? location.pathname : a.hash); scrollTo({ top: id === 'top' ? 0 : place(document.getElementById(id)) + 4, behavior: reduced ? 'auto' : 'smooth' }); });
addEventListener('resize', () => { if (innerWidth !== wideAt || !matchMedia('(pointer: coarse)').matches) measure(); if (innerWidth !== wideAt) { wideAt = innerWidth; spaceLetters(); } ice?.resize(); frame = -1; }); let wideAt = innerWidth; // a phone's address bar sliding away is not a new layout
const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -12% 0px' }); all('.rise').forEach((e) => io.observe(e));

/* frost: each piece starts growing the first time you see it, then stays */
// The shapes are worked out in spare moments a screen or two ahead, and pieces grow one after another, never together. Fly past and you find the ice already there
const fonts = document.fonts.load('560 100px "Mona Sans Variable"', 'SUBZERO');
const small_ = () => innerWidth <= 960, line = [], ends = (s, w) => Math.min(s.x, w - s.x), along = (s) => s.x;
let busyIce = null, pace = 0, paceY = scrollY, paceT = 0; addEventListener('scroll', () => { const t = performance.now(), dt = Math.max(8, t - paceT); pace = dt > 160 ? 0 : pace * 0.6 + (Math.abs(scrollY - paceY) / dt) * 0.4; paceY = scrollY; paceT = t; }, { passive: true });
const nextIce = () => { if (busyIce) return; const c = line.shift(); if (!c) return; if (c.ice.state !== 'new') return nextIce(); busyIce = c; c.ice.grow(pace > 1.6); if (c.ice.state === 'new') { busyIce = null; seen.observe(c); } };
const seen = new IntersectionObserver((es) => es.forEach(({ target: c, isIntersecting: v }) => { if (!v) { const i = line.indexOf(c); if (i >= 0) line.splice(i, 1); if (busyIce === c) c.ice.finish(); return; } if (c.ice.state !== 'new' || line.includes(c)) return; if (reduced) c.ice.finish(); else { line.push(c); setTimeout(nextIce, 60); } /* nothing shows before it is on screen; a fast scroll only makes it grow faster */ }), { rootMargin: '0px 0px -12% 0px' });
const near = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { near.unobserve(e.target); fonts.then(() => setTimeout(() => e.target.ice.ready(), 300)); } }), { rootMargin: '1800px 0px' });
const frost = (c, plan, order = ends, span) => { c.ice = grower(c, plan, { order, span, onEnd: () => { seen.unobserve(c); if (busyIce === c) { busyIce = null; nextIce(); } } }); near.observe(c); fonts.then(() => seen.observe(c)); };
setTimeout(() => all('#nav .rime').forEach((c, i) => growOn(c, (w, h) => enlarge(brim(w / unit(), h / unit(), i, 20, small_() ? 1.2 : 1.55, 26)), { still: true })), 2600); // part of the bar itself, so it is simply there when the bar forms
all('.lip canvas').forEach((c, i) => frost(c, (w) => enlarge(lip({ w: w / unit(), r: parseFloat(getComputedStyle(c.parentNode.nextElementSibling).borderTopLeftRadius) / unit(), up: small_() ? 44 : 64, k: small_() ? 0.66 : 1.1, seed: 31 + i * 8 })), ends, 1700));
frost($('.den .rime'), (w, h) => { const u = Math.min(w, 760 * unit()); return rim({ w, h, unit: u, corners: small_() ? ['bl', 'br'] : ['tl', 'tr'], reach: u * 0.46, small: 0.02, big: 0.085, step: 0.03, fan: 0.12, seed: 23 }); }, (s, w, h) => ends(s, w) + (small_() ? h - s.y : s.y), 1300);
frost($('.mega .rime'), () => { const c = $('.mega .rime').getBoundingClientRect(), fs = parseFloat(getComputedStyle(mega).fontSize), spots = []; megaL.forEach((l) => { const q = document.createRange(); q.selectNodeContents(l); const r = q.getBoundingClientRect(), p = letters[l.textContent].p, x = r.left - c.left, y = r.top - c.top + letters.asc * fs; for (let i = 0; i < p.length; i += 3) spots.push([x + p[i] * fs, y + p[i + 1] * fs, p[i + 2], Math.sin(p[i + 2]) < 0 && p[i + 1] > -0.3]); }); return onLetters(spots, fs); }, along, 1700);

/* the sun over the name in the footer: pull it down behind the letters, or press it, and night comes up. The moon does the same for day */
const foot = $('footer'), heaven = $('.heaven'), dusk = $('.dusk');
let drop = 0, glider = 0, pull = null, dragged = false, setting = false;
const lower = (d, sky = true) => { drop = d; heaven.style.setProperty('--d', d.toFixed(4)); if (sky) foot.style.setProperty('--n', (isNight() ? 1 - d : d).toFixed(4)); };
const glide = (to, ms, ease, done, sky) => { cancelAnimationFrame(glider); const a = drop, t0 = performance.now(); const step = (t) => { const k = clamp((t - t0) / ms); lower(a + (to - a) * ease(k), sky); if (k < 1) glider = requestAnimationFrame(step); else done?.(); }; glider = requestAnimationFrame(step); };
const soft = (k) => 1 - (1 - k) ** 3, rest = () => { foot.style.removeProperty('--n'); foot.classList.remove('setting'); };
// letting go hands the rest to the browser's own animation track: only movement and opacity, so a slow phone keeps up
let setts = []; const travel = () => 0.5 * parseFloat(getComputedStyle(mega).fontSize) + 10 + dusk.offsetHeight / 2;
const finish = (ms, ease, done) => {
  const d0 = drop, far = travel(), night = isNight(), P = Array.from({ length: 13 }, (_, i) => d0 + (1 - d0) * (i / 12)), n = (d) => (night ? 1 - d : d), o = { duration: ms, easing: ease, fill: 'forwards' };
  const fade = (el, f, pseudoElement) => el.animate({ opacity: P.map((d) => clamp(f(d))) }, { ...o, pseudoElement });
  setts = [dusk.animate({ transform: [d0, 1].map((d) => `translateY(${d * far}px)`) }, o), fade($('.eve'), (d) => Math.sin(n(d) * Math.PI) * 1.25), fade($('.dawn'), (d) => Math.sin(d * Math.PI)), fade($('.pull'), (d) => 1 - d * 7), fade($('.stars'), n), fade(foot, n, '::after'), fade(foot, n, '::before')];
  const f0 = clamp(n(d0) * 6 - 1.3), f1 = night ? 0 : 1; if (f0 !== f1) for (let i = 1; i <= 5; i++) setTimeout(() => setting && foot.style.setProperty('--f', f0 + (f1 - f0) * i / 5), ms * (night ? 0.55 : 0.28) + i * 34);
  setts[0].finished.then(done, () => {});
};
// once one is down, the other comes up from behind the name, while the page fades to its colours
let rising = false, ups = []; const rise = () => {
  const o = { duration: 1500, easing: 'cubic-bezier(.3, .3, .2, 1)' }; ups = [dusk.animate({ transform: [`translateY(${travel()}px)`, 'translateY(0)'] }, o), $('.dawn').animate({ opacity: [0.9, 0.7, 0] }, o), $('.pull').animate({ opacity: [0, 0, 1] }, o)]; ups[0].finished.then(() => { ups = []; }, () => {});
};
const goDown = () => { if (reduced) return setNight(!isNight()); if (ups.length) return; setting = rising = true; cancelAnimationFrame(glider); foot.classList.add('setting'); finish(180 + 520 * (1 - drop), pull?.v > 0.4 ? 'cubic-bezier(.2, .6, .4, 1)' : 'cubic-bezier(.5, 0, .4, 1)', () => setNight(!isNight())); };
// the same sun and moon, small, in the navbar
const lamp = $('#nav .sky'), row = $('.sky-row'), lit = (v) => { [lamp, row].forEach((b) => b.setAttribute('aria-checked', v)); lamp.dataset.tip = v ? 'Switch to light mode' : 'Switch to dark mode'; lamp.dataset.now = v ? 'Dark mode' : 'Light mode'; }; onSky(lit);
[lamp, row].forEach((b) => b.addEventListener('click', () => { if (!setting && !rising && !turning()) setNight(!isNight()); }));
onSky((v) => { dusk.setAttribute('aria-checked', v); if (ice) ice.setNight(v); stale = true; wasPlain = -1; skip = 60; cancelAnimationFrame(glider); setting = false; const next = rising; rising = false; setts.forEach((a) => a.cancel()); setts = []; foot.style.removeProperty('--f'); lower(0, false); rest(); if (next) rise(); });
// stars, scattered over the whole footer but never beside a word
const sow = () => { const c = $('.stars'), f = foot.getBoundingClientRect(), k = Math.min(2, devicePixelRatio || 1), W = Math.round(f.width), H = Math.round(f.height); if (c.width === Math.round(W * k) && c.height === Math.round(H * k)) return; c.width = Math.round(W * k); c.height = Math.round(H * k); const g = c.getContext('2d'); g.scale(k, k); g.fillStyle = '#fff';
  const no = [...all('footer .cols > a, footer .cols > div > *, footer .pull, footer .mega, footer .fine, footer .dusk')].map((e) => { const r = e.getBoundingClientRect(); return [r.left - f.left - 60, r.top - f.top - 30, r.right - f.left + 60, r.bottom - f.top + 30]; });
  let q = 77; const R = () => (q = (q * 16807) % 2147483647) / 2147483647; for (let i = Math.round(W * H / 7000); i > 0; i--) { const x = R() * W, y = 100 + R() * (H - 110), r = 0.5 + R() ** 4 * 1.3; if (no.some(([a, b, d, e]) => x > a && x < d && y > b && y < e)) continue; g.globalAlpha = 0.35 + R() * 0.6; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } };
fonts.then(() => { setTimeout(sow, 1200); new ResizeObserver(() => setting || sow()).observe(foot); });
dusk.addEventListener('pointerdown', (e) => { if (e.button || setting || ups.length) return; cancelAnimationFrame(glider); dragged = false; foot.classList.add('setting'); pull = { y: e.clientY, d: drop, id: e.pointerId, far: travel(), v: 0, at: e.clientY, t: e.timeStamp }; dusk.setPointerCapture(e.pointerId); });
dusk.addEventListener('pointermove', (e) => { if (!pull || e.pointerId !== pull.id) return; const y = e.clientY - pull.y; if (!dragged && Math.abs(y) < 5) return; dragged = true; heaven.classList.add('held'); if (e.timeStamp > pull.t) { pull.v = (e.clientY - pull.at) / (e.timeStamp - pull.t); pull.at = e.clientY; pull.t = e.timeStamp; } lower(clamp(pull.d + y / pull.far)); });
const letGo = (e) => { if (!pull) return; heaven.classList.remove('held'); if (!dragged && !drop) foot.classList.remove('setting'); if (dragged || drop) { if (e.type === 'pointerup' && dragged && (drop > 0.36 || (pull.v > 0.6 && drop > 0.18))) goDown(); else glide(0, 650, soft, rest); } pull = null; };
dusk.addEventListener('pointerup', letGo); dusk.addEventListener('pointercancel', letGo);
dusk.addEventListener('click', () => { if (dragged) { dragged = false; return; } if (!setting) goDown(); });
// links that freeze over under the pointer, the way he does it
chill($('.brand'), { r: 13, still: reduced, box: (e) => { const a = e.firstElementChild, b = e.lastElementChild.matches('canvas') ? e.lastElementChild.previousElementSibling : e.lastElementChild; const u = unit(); return [a.offsetLeft - 11 * u, e.offsetHeight / 2 - 22 * u, b.offsetLeft + b.offsetWidth - a.offsetLeft + 24 * u, 44 * u]; } });
all('.btn').forEach((e) => chill(e, { r: parseFloat(getComputedStyle(e).borderTopLeftRadius) / unit(), still: reduced })); all('.also a').forEach((e) => chill(e, { r: 12, still: reduced, box: (q) => [-13 * unit(), 0, q.offsetWidth + 27 * unit(), q.offsetHeight] }));
createMatch({ reduced }); measure(); setTimeout(() => all('img').forEach((i) => i.decode?.().catch(() => {})), 2600); new ResizeObserver(measure).observe(document.body); new ResizeObserver(survey).observe(now); // the caption's height decides where the board stops

/* opening: the mark draws itself on blue, then flies into the navbar as the ice comes up behind it */
const splash = $('#splash'), born = performance.now();
function land() {
  if (!splash.isConnected || reduced) return splash.remove(); const g = $('.brand .glyph').getBoundingClientRect(), s = splash.getBoundingClientRect(); nav.classList.add('flying');
  const gx = g.left + g.width / 2, gy = g.top + g.height / 2;
  if (small) splash.firstElementChild.animate([{ stroke: '#fff' }, { stroke: getComputedStyle(nav).color }], { duration: 760, easing: 'ease-in', fill: 'forwards' });
  splash.style.animation = 'none'; splash.animate([{ transform: 'none' }, { transform: `translate(${gx - s.left - s.width / 2}px, ${gy - s.top - s.height / 2}px) scale(${30 / s.width})` }], { duration: 760, easing: 'cubic-bezier(.7,0,.15,1)', fill: 'forwards' }).onfinish = () => { nav.classList.remove('flying'); splash.remove(); performance.mark('landed'); };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
fonts.then(spaceLetters);
const flat = (e) => { if (e) console.warn('3D unavailable', e); ice = null; root.classList.add('no-gl'); if (!rack.firstChild) rack.innerHTML = [...'SUBZERO'].map((c, i) => `<span><b>${c}</b><i>${[1, 1, 3, 10, 1, 1, 1][i]}</i></span>`).join(''); if (!rack.querySelector('canvas')) { const c = document.createElement('canvas'); c.className = 'rime'; rack.append(c); frost(c, () => { const o = c.getBoundingClientRect(), at = []; let s = 0; rack.querySelectorAll('span').forEach((t) => { const r = t.getBoundingClientRect(); s = r.width; for (let i = 0; i < 15; i++) at.push([r.left - o.left + s * (0.08 + i * 0.06), r.top - o.top + 1, -Math.PI / 2]); }); return onLetters(at, s * 1.25); }, along, 1300); } };
// the 3D is a separate file, fetched only by machines with a working graphics chip
// building it is heavy, so it waits until the pen has finished the mark
const drawn = reduced ? Promise.resolve() : Promise.race([Promise.all(all('#splash path').flatMap((p) => p.getAnimations()).map((a) => a.finished)).catch(() => {}), wait(2200)]);
requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('pen'))); // the page's own code has settled: nothing interrupts the line now
const boot = canDraw ? iceFile.then(async ({ createIce }) => { await drawn; const it = createIce(world, { gl: canDraw, reduced, quality: LEVELS[lvl][0] }); it.setNight(isNight()); world.addEventListener('webglcontextlost', () => flat('context lost')); fonts.then(() => it.lettersIn()); await Promise.race([it.prepare().catch(() => {}), wait(9000)]); /* a slow chip gets the time it needs, but the page does not wait for it: see ready */ if (!(await sizeUp(it))) { flat(); return null; } return it; }).catch((e) => (flat(e), null)) : (flat(), null);
const ready = Promise.race([boot, wait(2400)]).then((it) => { ice = it || null; if (canDraw && !it) boot.then((late) => { if (late) { ice = late; start = performance.now(); if (root.classList.contains('go')) root.classList.add('lit'); late.warmUp(); } }); });
Promise.all([Promise.race([fonts, wait(2500)]), ready, drawn]).then(async () => {
  const again = performance.getEntriesByType('navigation')[0]?.type !== 'navigate', aim = location.hash && document.getElementById(location.hash.slice(1)); if (aim && !(again && scrollY > 120)) scrollTo({ top: place(aim) + 4, behavior: 'instant' });
  const deep = scrollY > 120; if (deep) { root.classList.add('mid'); if (ice) await Promise.race([Promise.all([ice.warmUp()]), wait(2600)]); } // landing partway down: have that scene ready too
  start = performance.now() + 1e6; prev = performance.now(); tick(prev); // one hidden frame
  requestAnimationFrame(() => requestAnimationFrame(() => { start = performance.now() + 250; performance.mark('go'); root.classList.add('go'); if (ice) root.classList.add('lit'); land(); if (!deep) setTimeout(() => ice?.warmUp(), reduced ? 0 : 1500); }));
});
