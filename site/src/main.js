import { createMatch } from './match.js';
import game from './game.json';
import face from './face.js';
const store = { get: () => { try { return sessionStorage.getItem('q'); } catch { return null; } }, set: (v) => { try { sessionStorage.setItem('q', v); } catch {} } };
const early = document.querySelector('#world'), canDraw = (() => { try { const g = early.getContext('webgl2', { alpha: false, depth: true, stencil: false, antialias: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true }); if (!g) return null; const i = g.getExtension('WEBGL_debug_renderer_info'), n = i ? g.getParameter(i.UNMASKED_RENDERER_WEBGL) : ''; return /swiftshader|llvmpipe|softpipe|basic render|software/i.test(n) || location.search === '?flat' || store.get() === '4' ? null : g; } catch { return null; } })();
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
const spots = new Map(), marksAt = {}; const held = pairs.map(() => ({ at: 0, h: 0, eh: 0, top: 0, s: 0 }));
const hold_ = () => held.forEach((q) => { q.s = !q.pin ? 0 : clamp(q.top - (q.at - sy), 0, q.h - q.eh); });
const box = (e) => { const q = spots.get(e), top = q.y - sy + (q.p < 0 ? 0 : held[q.p].s); return { top, bottom: top + q.h, height: q.h, left: q.x, width: q.w }; };
const survey = () => {
  const y = scrollY; pairs.forEach(([p, e], i) => { const a = p.getBoundingClientRect(); held[i] = { pin: getComputedStyle(e).position === 'sticky', at: a.top + y, h: a.height, eh: e.offsetHeight, top: Math.min(0, innerHeight - e.offsetHeight), s: e.getBoundingClientRect().top - a.top }; });
  [mind, den, last, lab, win, rack, matchEl, mega].forEach((e) => { const r = e.getBoundingClientRect(), p = pairs.findIndex(([, w]) => w.contains(e)); spots.set(e, { y: r.top + y - (p < 0 ? 0 : held[p].s), h: r.height, x: r.left, w: r.width, p }); });
  marksAt.from = mindP.offsetTop + mindP.offsetHeight; marksAt.to = now.offsetTop; heroBits.forEach((e) => (e._y = e.offsetTop));
};
const measure = () => { pairs.forEach(([, e]) => { e.style.top = Math.min(0, innerHeight - e.offsetHeight) + 'px'; }); tops = marks.map(([, e]) => place(e)); survey(); if (active) point(active); };
function setOpen(v) { if (v === open) return; open = v; nav.classList.toggle('open', v); menu.setAttribute('aria-expanded', v); }
function point(a) { slide.style.opacity = a ? 1 : 0; if (a) { slide.style.width = a.offsetWidth + 'px'; slide.style.transform = `translateX(${a.offsetLeft}px)`; } }
const matchEl = document.querySelector('#match, .match');
let run = 0, away = false, hold = 0; const heroBits = all('.hero-copy > *');
function navTick(dy, dt) {
  // out of the way while you read down, back the moment you scroll up
  run = dy * run < 0 ? dy : run + dy; const go = sy > 260 && !open && performance.now() > hold && !nav.contains(document.activeElement?.matches(':focus-visible') ? document.activeElement : null) && (run > 30 ? true : run < -14 ? false : away); if (go !== away) { away = go; nav.classList.toggle('away', go); }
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
const world = $('#world'); let frame = 0, owed = 0, wasPlain = -1, fixed = false, leftNow = -1, turnNow = -1;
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
  const on = (q) => q.top < vh + pd && q.bottom > -pd, hid = (i) => held[i].at + held[i].eh - sy <= -pd, sA = on(A), sM = on(M) && !hid(0), sK = on(K) && !hid(1), sE = on(E) && !hid(2), sI = box(matchEl).top > -90 - pd || on(V) || sK || sE;
  // the 3D layer rides on the page itself: between two drawings the browser scrolls both together, so nothing trails
  // while a section waits in place the layer waits with it, and its ice keeps its position
  let wait_ = 0, fix = false; pairs.forEach(([, e], i) => { const q = held[i], s = q.s, max = q.h - q.eh; if (q.at - sy > vh + pd || q.at + q.h - sy < -pd) return; if (s > 0.5 && s < max - 0.5) fix = true; if (e !== mind) wait_ = s; });
  owed += dt; const must = ice ? govern(dt) : false, draw = !!ice && (sI || sA || sM) && (must || fix !== fixed || plain !== wasPlain || ++frame % LEVELS[lvl][1] === 0);
  if (draw) { if (fix !== fixed) { fixed = fix; world.parentNode.classList.toggle('fix', fix); } world.style.transform = fix ? 'none' : `translate3d(0,${sy}px,0)`; if (plain !== wasPlain) { wasPlain = plain; world.parentNode.style.background = plain ? 'var(--paper)' : '#0c469f'; } }
  const turn = draw && ice.render({ ice: sI, t: clock + 1, dt: Math.min(owed, 0.1), intro: reduced ? 9 : (time - start) / 1000, scroll: (sy - wait_) / vh, vel: reduced ? 0 : vel, plain, band, rackY: (r.top + r.height / 2) / HH, rackH: r.height, story: { k: shownK, vis, st: stT, left: n, top: (A.top + A.bottom) / 2 - 0.705 * HH, y0: A.top, y1: sA ? A.bottom : -1e6 }, net: { rect: sM ? M : null, from: M.top + marksAt.from, to: M.top + marksAt.to }, kelvin: { rect: sK ? K : null }, closing: { rect: sE ? { top: E.top + (E.height - HH) / 2, bottom: E.bottom } : null } }); if (draw) owed = 0;
  if (turn && turn.t + turn.word !== turnNow) { turnNow = turn.t + turn.word; const g = game.turns[turn.t]; now.firstChild.textContent = `${g.w}, ${g.s} points.`; now.lastChild.textContent = turn.word ? `Listening hardest to ${turn.word}` : 'Looking back'; }
  const T = ice?.tip, tOn = !!T?.on && M.top < vh * 0.2 && M.bottom > vh * 0.6; if (tOn !== tipOn) { tipOn = tOn; tipEl.classList.toggle('on', tOn); }
  if (tOn) { if (T.v !== tipKey) { tipKey = T.v; tipEl.firstChild.textContent = (T.v * 100).toFixed(T.v < 0.1 ? 2 : 1) + '%'; tipEl.lastChild.textContent = 'of its attention'; } tipEl.style.transform = `translate(${T.x}px, ${T.y}px)`; }

}
// quality follows the device: [sharpness, redraw every n-th frame]. The page itself always scrolls at full speed, because the 3D layer rides on it
const LEVELS = [[1, 1], [0.8, 1], [0.66, 2], [0.5, 3]];
const cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 4, first = cores <= 2 || mem <= 2 ? 2 : cores <= 4 && mem <= 4 ? 1 : 0;
let lvl = clamp(+(store.get() ?? first) || 0, 0, 3), floor = first, acc = 0, cnt = 0, skip = 90, tries = 0, from = 0, ms0 = 0, calm = 0, back = 0, late3 = 0, locked = false;
const setLevel = (v) => { lvl = v; store.set(v); skip = 25; ice.setQuality(LEVELS[v][0]); };
// behind the splash: time the hero scene and start at the level it can hold. False means even the lightest is too slow
async function sizeUp(it) {
  if (store.get() !== null || document.hidden) return true; const q = LEVELS[lvl][0], ms = await it.probe(), at = (v) => ms * (0.35 + 0.65 * (LEVELS[v][0] / q) ** 2);
  let v = at(0) < 11 ? 0 : at(1) < 11.5 ? 1 : at(2) < 14 ? 2 : 3, low = 0; if (v !== lvl) it.setQuality(LEVELS[v][0]); if (v === 3) low = await it.probe();
  performance.mark('sized', { detail: { ms, low, v } }); if (low > 26) { store.set('4'); return false; }
  lvl = v; floor = Math.max(0, v - 1); store.set(v); return true;
}
function govern(dt) { // true when the picture has to be redrawn
  if (skip-- > 0) return false; acc += dt; if (++cnt < 45) return false; const ms = (acc / cnt) * 1000; acc = cnt = 0;
  if (lvl === 3 && !locked && ms > 19.5) { if (++late3 >= 3) { store.set('4'); flat(); return false; } } else late3 = 0; // still behind at the lightest drawing: still pictures from here on
  if (ms > 22) {
    calm = 0; if (locked) return false; if (!tries) { from = lvl; ms0 = ms; }
    if (tries >= 2 && ms > ms0 * 0.92) { locked = true; setLevel(from); return true; } // drawing less does not help here, so keep it sharp
    if (lvl < 3) { tries++; setLevel(lvl + 1); return true; }
  } else { tries = 0; if (ms < 17.6 && lvl > floor && back < 1 && ++calm >= 20) { back++; calm = 0; setLevel(lvl - 1); return true; } }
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
document.addEventListener('click', (e) => { const a = e.target.closest('a[href^="#"]'); if (!a) return; e.preventDefault(); setOpen(false); hold = performance.now() + 1600; run = 0; const id = a.hash.slice(1); history.replaceState(null, '', id === 'top' ? location.pathname : a.hash); scrollTo({ top: id === 'top' ? 0 : place(document.getElementById(id)) + 4, behavior: reduced ? 'auto' : 'smooth' }); });
addEventListener('resize', () => { measure(); if (innerWidth !== wideAt) { wideAt = innerWidth; spaceLetters(); } ice?.resize(); frame = -1; }); let wideAt = innerWidth; // a phone's address bar sliding away is not a new layout
const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -12% 0px' }); all('.rise').forEach((e) => io.observe(e));
createMatch({ reduced }); measure(); setTimeout(() => all('img').forEach((i) => i.decode?.().catch(() => {})), 2600); new ResizeObserver(measure).observe(document.body); new ResizeObserver(survey).observe(now); // the caption's height decides where the board stops

/* opening: the mark draws itself on blue, then flies into the navbar as the ice comes up behind it */
const splash = $('#splash'), born = performance.now();
function land() {
  if (!splash.isConnected || reduced) return splash.remove(); const g = $('.brand .glyph').getBoundingClientRect(), s = splash.getBoundingClientRect(); nav.classList.add('flying');
  const gx = g.left + g.width / 2, gy = g.top + g.height / 2;
  if (small) splash.firstElementChild.animate([{ stroke: '#fff' }, { stroke: getComputedStyle(nav).color }], { duration: 760, easing: 'ease-in', fill: 'forwards' });
  splash.style.animation = 'none'; splash.animate([{ transform: 'none' }, { transform: `translate(${gx - s.left - s.width / 2}px, ${gy - s.top - s.height / 2}px) scale(${30 / s.width})` }], { duration: 760, easing: 'cubic-bezier(.7,0,.15,1)', fill: 'forwards' }).onfinish = () => { nav.classList.remove('flying'); splash.remove(); performance.mark('landed'); };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), fonts = document.fonts.load('560 100px "Mona Sans Variable"', 'SUBZERO');
fonts.then(spaceLetters);
const flat = (e) => { if (e) console.warn('3D unavailable', e); ice = null; root.classList.add('no-gl'); if (!rack.firstChild) rack.innerHTML = [...'SUBZERO'].map((c, i) => `<span><b>${c}</b><i>${[1, 1, 3, 10, 1, 1, 1][i]}</i></span>`).join(''); };
// the 3D is a separate file, fetched only by machines with a working graphics chip
const boot = canDraw ? iceFile.then(async ({ createIce }) => { const it = createIce(world, { gl: canDraw, reduced, quality: LEVELS[lvl][0] }); world.addEventListener('webglcontextlost', () => flat('context lost')); fonts.then(() => it.lettersIn()); const built = await Promise.race([it.prepare().then(() => true, () => false), wait(2600)]); if (built && !(await sizeUp(it))) { flat(); return null; } return it; }).catch((e) => (flat(e), null)) : (flat(), null);
const ready = Promise.race([boot, wait(3600)]).then((it) => { ice = it || null; if (canDraw && !it) boot.then((late) => { if (late) { ice = late; start = performance.now(); late.warmUp(); } }); });
Promise.all([Promise.race([fonts, wait(2500)]), ready, wait(reduced ? 0 : Math.max(0, 900 - (performance.now() - born)))]).then(async () => {
  const again = performance.getEntriesByType('navigation')[0]?.type !== 'navigate', aim = location.hash && document.getElementById(location.hash.slice(1)); if (aim && !(again && scrollY > 120)) scrollTo({ top: place(aim) + 4, behavior: 'instant' });
  const deep = scrollY > 120; if (deep) { root.classList.add('mid'); if (ice) await Promise.race([Promise.all([ice.warmUp()]), wait(2600)]); } // landing partway down: have that scene ready too
  start = performance.now() + 1e6; prev = performance.now(); tick(prev); // one hidden frame
  requestAnimationFrame(() => requestAnimationFrame(() => { start = performance.now() + 250; performance.mark('go'); root.classList.add('go'); if (ice) root.classList.add('lit'); land(); if (!deep) setTimeout(() => ice?.warmUp(), reduced ? 0 : 1500); }));
});
