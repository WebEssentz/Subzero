// Ice that really grows. Every crystal has a root that never moves: it starts at nothing and gets longer and thicker on that spot.
import { unit } from './unit.js';
const rng = (s) => () => { s = s + 0x6d2b79f5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const poly = (g, p) => { g.beginPath(); g.moveTo(p[0][0], p[0][1]); for (let i = 1; i < p.length; i++) g.lineTo(p[i][0], p[i][1]); };

function crystal(g, s, p) { // cut the way Kelvin is: a lit face, a shaded face, bright edges
  const e = 1 - (1 - p) ** 2.4, len = s.len * e, w = s.w * e ** 0.8; if (len < 0.4) return; const c = Math.cos(s.a), n = Math.sin(s.a), at = (u, v) => [s.x + c * u - n * v, s.y + n * u + c * v], skew = s.skew * w;
  const tip = at(len, skew), bl = at(0, -w / 2), br = at(0, w / 2), sl = at(len * s.k, -w * s.sl), sr = at(len * s.k2, w * s.sr), rb = at(0, skew * 0.3), rs = at(len * (s.k - 0.1), skew * 0.9), lit = Math.sin(s.a + 0.9) < 0;
  const face = (q, a, b) => { if (s.w < 7) g.fillStyle = a[1] === 'f' ? '#d9eeff' : '#4f9df0'; else { const id = a + b; let f = s[id]; if (!f) { f = s[id] = g.createLinearGradient(s.x, s.y, s.x + c * s.len, s.y + n * s.len); f.addColorStop(0, a); f.addColorStop(1, b); } g.fillStyle = f; } poly(g, q); g.fill(); }; // small ones are flat, nobody can see the shading
  g.fillStyle = '#04245f4d'; const o = Math.max(0.6, w * 0.12); poly(g, [bl, sl, tip, sr, br].map(([x, y]) => [x + o * 0.4, y + o])); g.fill();
  face([bl, sl, tip, rs, rb], lit ? '#f4fbff' : '#a9d6ff', lit ? '#d3ecff' : '#5aa6f2'); face([br, sr, tip, rs, rb], lit ? '#a9d6ff' : '#f4fbff', lit ? '#5aa6f2' : '#d3ecff'); if (s.w >= 7 || lit) { g.fillStyle = lit ? '#ffffffb3' : '#ffffff80'; poly(g, [sl, tip, rs]); g.fill(); } g.fillStyle = s.w < 7 ? '#1f6fd6b3' : '#2470d080'; poly(g, [sr, tip, rs]); g.fill();
  g.strokeStyle = '#fff'; g.lineWidth = Math.max(0.4, w * 0.05); g.globalAlpha = s.w < 7 ? 0.5 : 0.9; poly(g, [bl, sl, tip, sr, br]); g.stroke(); if (s.w >= 7) { g.globalAlpha = 0.6; poly(g, [rb, rs, tip]); g.stroke(); } g.globalAlpha = 1;
}
const make = (R, x, y, a, len, w, late) => { const k = 0.52 + R() * 0.24; return { x, y, a, len, w: len * w, k, k2: k - 0.08 + R() * 0.16, sl: 0.42 + R() * 0.12, sr: 0.42 + R() * 0.12, skew: (R() - 0.5) * 0.5, t: R() * late, d: 1500 + R() * 1500 }; };

/** Crystals rooted along the edges of a box. corners: which of tl tr br bl. unit: what sizes are measured in. reach: how far along each edge. out: a few lean outward too. fan: length of the big ones in the corner itself. */
export function rim({ x = 0, y = 0, w, h, unit, corners = ['tl', 'tr', 'br', 'bl'], reach, small = 0.05, big = 0.08, step = 0.034, fat = 0.27, out, fan, seed = 17 }) {
  const R = rng(seed), all = [];
  for (const c of corners) {
    const r = c[1] === 'r', b = c[0] === 'b', cx = r ? x + w : x, cy = b ? y + h : y, dx = r ? -1 : 1, dy = b ? -1 : 1;
    for (const flat of [true, false]) { // the two edges that meet here
      const n = Math.round(Math.min(reach, flat ? w : h) / unit / step), along = flat ? (r ? Math.PI : 0) : (b ? -Math.PI / 2 : Math.PI / 2), into = flat ? dx * dy : -dx * dy;
      for (let i = 0; i < n; i++) { const e = i / n, d = (1 - e) * n * step * unit + (R() - 0.5) * 0.02 * unit, px = flat ? cx + dx * d : cx, py = flat ? cy : cy + dy * d, size = unit * (small + big * e ** 1.6) * (reach < (flat ? w : h) / 2 - 1 ? Math.min(1, 0.25 + e * 2) : 1);
        if (out && R() < 0.55) all.push(make(R, px, py, along - into * (0.04 + R() * 0.14), size * (0.32 + R() * 0.25), 0.3, 1100));
        all.push(make(R, px, py, along + into * (0.1 + R() * (0.3 + 0.25 * e)), size * (0.7 + R() * 0.55), fat + R() * 0.12, 1100)); }
    }
    const a = Math.atan2(dy, dx); if (fan) for (let i = 0; i < 7; i++) { const o = [-1, 1, -0.66, 0.66, -0.33, 0.33, 0][i]; all.push(make(R, cx, cy, a + o * 0.66 + (R() - 0.5) * 0.12, unit * fan * (1 - Math.abs(o) * 0.45) * (0.75 + R() * 0.35), 0.2 + R() * 0.07, 700)); }
    if (out) for (let i = 0; i < 6; i++) { const o = [-1, 1, -0.6, 0.6, -0.2, 0.2][i]; all.push(make(R, cx + dx * unit * 0.022, cy + dy * unit * 0.022, a + Math.PI + o * 1.35, unit * (0.036 + R() * 0.012), 0.5, 900)); } // these close the round corners
  }
  return out ? all : all.sort((a, b) => a.t + a.d - b.t - b.d); // in the order they finish
}
/** Crystals rooted on the outline of the squares a word covers, pointing away from it. */
export function round(squares, at, size, taken) {
  const R = rng(squares[0] * 31 + squares.length), all = []; for (const q of squares) { const [x, y] = at(q); for (const [dx, dy, n] of [[1, 0, 1], [-1, 0, -1], [0, 1, 15], [0, -1, -15]]) { if (taken(q, n)) continue; for (let i = 0; i < 4; i++) { const v = (i + 0.2 + R() * 0.6) / 4 - 0.5; const s = make(R, x + (dx * 0.42 + Math.abs(dy) * v) * size, y + (dy * 0.42 + Math.abs(dx) * v) * size, Math.atan2(dy, dx) + (R() - 0.5) * 0.8, size * (0.32 + R() * 0.42), 0.26 + R() * 0.1, 160); s.d = 420 + R() * 260; all.push(s); } } } return all;
}
/** Draws them all at once, full-grown: for a picture. */
export const drawIce = (g, list) => { g.save(); g.lineJoin = 'round'; list.forEach((s) => crystal(g, s, 1)); g.restore(); };
/** Grows a list of crystals on a canvas once, then leaves it alone. plan(w, h) returns the crystals for that size. Returns a stop function. */
export function growOn(canvas, plan, { wait = 0, still = false } = {}) {
  const g = canvas.getContext('2d'); let list = [], raf = 0, from = 0, done = still, W = 0, H = 0, n = 0, set = null, sg = null, kept = 0; if (!g) return () => {};
  const paint = (t) => { const k = canvas.width / W; g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, W, H); g.lineJoin = 'round'; const at = (s) => (done ? 1 : (t - s.t) / s.d); while (kept < list.length && at(list[kept]) >= 1) crystal(sg, list[kept++], 1); if (kept) g.drawImage(set, 0, 0, W, H); /* full-grown ones are drawn once and kept */ for (let i = kept; i < list.length; i++) { const p = at(list[i]); if (p > 0) crystal(g, list[i], Math.min(1, p)); } return kept < list.length; };
  const step = (now) => { from ||= now + wait; raf = 0; if (now < from || ++n % (W > 900 ? 3 : 2) || paint(now - from)) /* slow growth does not need every frame */ raf = requestAnimationFrame(step); else { done = true; set = sg = null; } };
  const fit = () => { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h || (w === W && h === H)) return; W = w; H = h; const k = Math.min(devicePixelRatio || 1, w > 900 ? 1 : 2); canvas.width = Math.round(w * k); canvas.height = Math.round(h * k); list = plan(w, h); kept = 0; set = document.createElement('canvas'); set.width = canvas.width; set.height = canvas.height; sg = set.getContext('2d'); sg.setTransform(canvas.width / w, 0, 0, canvas.width / w, 0, 0); sg.lineJoin = 'round'; if (done) paint(0); else if (!raf) raf = requestAnimationFrame(step); };
  const ro = new ResizeObserver(fit); ro.observe(canvas); fit(); return () => { ro.disconnect(); cancelAnimationFrame(raf); };
}
// Two habits, the way ice really grows. A fringe lies along an edge, blades overlapping; a cluster fans out of one spot, longest in the middle.
const blade = (R, x, y, along, out, lean, len, fat, late) => make(R, x, y, Math.atan2(Math.sin(along) * Math.cos(lean) + Math.sin(out) * Math.sin(lean), Math.cos(along) * Math.cos(lean) + Math.cos(out) * Math.sin(lean)), len, fat, late);
const cluster = (R, x, y, out, size, late = 900) => { const n = 5 + Math.floor(R() * 3), tip = (R() - 0.5) * 0.5; return Array.from({ length: n }, (_, i) => { const o = [-1, 1, -0.62, 0.62, -0.3, 0.3, 0][i + 7 - n] + (R() - 0.5) * 0.16; return make(R, x + Math.cos(out + Math.PI / 2) * o * size * 0.14, y + Math.sin(out + Math.PI / 2) * o * size * 0.14, out + tip * 0.6 + o * 0.95, size * (1 - Math.abs(o) * 0.52) * (0.78 + R() * 0.34), 0.24 + R() * 0.09, late); }); };
const settle = (all) => all.sort((a, b) => a.t + a.d - b.t - b.d);
/** Ice along the top edge of a rounded sheet: heavy at the curved corners, thinning to a fine edge in the middle. The canvas starts `up` px above the edge. */
export function lip({ w, r, up, k = 1, seed = 31 }) {
  const R = rng(seed), all = [], arc = (Math.PI / 2) * r, half = r + arc + w / 2 - r;
  const at = (m, right) => { let x, y, out, along; if (m < r) { x = 0; y = 2 * r - m; out = Math.PI; along = -Math.PI / 2; } else if (m < r + arc) { const a = (m - r) / r; x = r - Math.cos(a) * r; y = r - Math.sin(a) * r; out = Math.PI + a; along = out + Math.PI / 2; } else { x = m - arc; y = 0; out = -Math.PI / 2; along = 0; } return right ? [w - x, y + up, Math.PI - out, Math.PI - along] : [x, y + up, out, along]; };
  for (const right of [false, true]) {
    for (let m = r * 0.3; m < half; m += k * (11 + R() * 9)) { const near = Math.exp(-(((m - r - arc * 0.7) / (w * 0.11 + 70)) ** 2)), s = k * (0.5 + 0.95 * near) * (0.65 + 0.55 * Math.abs(Math.sin(m * 0.013 + seed + (right ? 1 : 0)))), [x, y, out, along] = at(m, right);
      all.push(blade(R, x, y, along, out, 0.1 + R() * 0.34, s * (20 + R() * 26), 0.27 + R() * 0.12, 1200), blade(R, x, y, along, out, -0.06 - R() * 0.42, s * (24 + R() * 34), 0.25 + R() * 0.12, 1200)); }
    for (const [m, z] of [[r + arc * 0.22, 40], [r + arc * 0.62, 62], [r + arc * 1.08, 50], [r + arc + 78 * k, 34], [r + arc + 190 * k + R() * 60, 24]]) { const [x, y, out] = at(m, right); all.push(...cluster(R, x, y, out, z * k * (0.85 + R() * 0.3)), ...cluster(R, x, y, out + Math.PI, z * k * 0.8)); }
  }
  return settle(all);
}
/** Frost on big letters. spots: [x, y, outward angle] in px, only where the outline faces open air. A cut-ice edge with a cluster here and there; the front of each letter stays clear. */
export function onLetters(spots, fs, seed = 7) {
  const R = rng(seed), all = []; let last = -1e9; for (const [x, y, a, low] of spots) {
    const top = Math.sin(a) < 0, u = Math.abs(Math.sin(a)), swell = 0.55 + 0.6 * Math.abs(Math.sin(x / fs * 4.3 + 0.6)); if (R() < (top ? 0.12 : 0.62)) continue;
    const dir = Math.sin(x / fs * 3.1) > 0 ? 1 : -1, along = a + dir * Math.PI / 2, s = fs * swell * (0.5 + u * 0.5) * (low ? 0.5 : 1); // little settles down inside a letter
    if (!top) { all.push(make(R, x, y - fs * 0.006, a * 0.3 + Math.PI / 2 * 0.7 + (R() - 0.5) * 0.2, s * (0.03 + R() * R() * 0.11), 0.24 + R() * 0.08, 1500)); continue; } // icicles underneath
    all.push(blade(R, x, y, along, a, 0.08 + R() * 0.4, s * (0.07 + R() * 0.07), 0.3 + R() * 0.12, 1400), blade(R, x, y, along, a, -0.15 - R() * 0.5, s * (0.06 + R() * 0.08), 0.3 + R() * 0.12, 1400));
    if (!low && u > 0.55 && Math.abs(x - last) > fs * 0.24 && R() < 0.4) { last = x; all.push(...cluster(R, x, y + fs * 0.008, a * 0.6 - Math.PI / 2 * 0.4, fs * (0.10 + R() * 0.07), 1300)); }
  }
  return settle(all);
}
/** A touch of ice on one end of the navbar plate, rooted on its rounded edge. The plate starts 16px in from the canvas on the outer side, top and bottom. */
export function brim(w, h, right, r = 20, k = 1, pad = 16) {
  const R = rng(right ? 77 : 52), all = [], arc = (Math.PI / 2) * r, H = h - 2 * pad, top = 46, len = top + arc + H - 2 * r + arc + 20;
  const at = (m) => { let x, y, out; if (m < top) { x = r + top - m; y = 0; out = -Math.PI / 2; } else if (m < top + arc) { const a = (m - top) / r; x = r - Math.sin(a) * r; y = r - Math.cos(a) * r; out = -Math.PI / 2 - a; } else if (m < top + arc + H - 2 * r) { x = 0; y = r + m - top - arc; out = Math.PI; } else if (m < len - 20) { const a = (m - (top + arc + H - 2 * r)) / r; x = r - Math.cos(a) * r; y = H - r + Math.sin(a) * r; out = Math.PI - a; } else { x = r + m - len + 20; y = H; out = Math.PI / 2; } x += pad; return right ? [w - x, y + pad, Math.PI - out] : [x, y + pad, out]; };
  const side = right ? -1 : 1, put = (m, z) => { const [x, y, out] = at(m); all.push(...cluster(R, x, y, out, z, 700)); }, run = (from, to, big) => { for (let m = from; m < to; m += 7 + R() * 4) { const [x, y, out] = at(m), e = 1 - Math.abs((m - from) / (to - from) - 0.5) * 1.5; all.push(blade(R, x, y, out + side * Math.PI / 2 * (R() < 0.5 ? 1 : -1), out, 0.12 + R() * 0.35, big * e * (0.7 + R() * 0.6), 0.32 + R() * 0.1, 900)); } };
  if (right) { run(top + arc * 0.2, top + arc + 22, 13 * k); put(top + arc * 0.7, 17 * k); put(len - 20 - arc * 0.4, 12 * k); run(len - 26 - arc * 0.4, len + 8, 9 * k); } else { run(4, top + arc + 6, 14 * k); put(top + arc * 0.45, 20 * k); put(top - 22, 10 * k); }
  return settle(all);
}
const idle = window.requestIdleCallback ? (f) => requestIdleCallback(f, { timeout: 1200 }) : (f) => setTimeout(() => f({ timeRemaining: () => 6 }), 60);
/** Ice for a long page. ready() works out the shapes and draws the first `head` of them in spare moments, before anyone gets there. grow() then spreads the rest along the edge, a few crystals at a time.
    finish() skips to the end. order(s, w, h) says how far along the edge a crystal is. onEnd is called once it is complete. */
export function grower(canvas, plan, { order, span = 1500, each = 520, head = 0, onEnd } = {}) {
  const g = canvas.getContext('2d'); let list = null, W = 0, H = 0, set = null, sg = null, kept = 0, raf = 0, from = 0, state = 'new', job = 0, n = 0, slow = 1, rate = 1;
  const fit = () => { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return false; if (w === W && h === H) return true; W = w; H = h; const k = Math.min(devicePixelRatio || 1, w > 900 ? 1 : 1.75); canvas.width = Math.round(w * k); canvas.height = Math.round(h * k); set = document.createElement('canvas'); set.width = canvas.width; set.height = canvas.height; sg = set.getContext('2d'); [g, sg].forEach((c) => { c.setTransform(canvas.width / w, 0, 0, canvas.width / w, 0, 0); c.lineJoin = 'round'; });
    list = plan(w, h); const at = list.map((s) => order(s, w, h)), rank = [...at].sort((a, b) => a - b), N = Math.max(1, list.length - 1); list.forEach((s, i) => { s.t = ((rank.indexOf(at[i]) / N - head) / (1 - head)) * span; s.d = each; }); list.sort((a, b) => a.t - b.t); kept = 0; return true; };
  const show = () => { g.clearRect(0, 0, W, H); if (kept) g.drawImage(set, 0, 0, W, H); };
  const chunk = (till, d) => { while (kept < till && d.timeRemaining() > 2) for (let j = 0; j < 4 && kept < till; j++) crystal(sg, list[kept++], 1); };
  const end = () => { state = 'done'; cancelAnimationFrame(raf); raf = 0; show(); list = set = sg = null; onEnd?.(); };
  const first = () => { let i = 0; while (i < list.length && list[i].t <= -each) i++; return i; };
  const early = (d) => { job = 0; if (state !== 'new' || !list && !fit()) return; if (!list) return; const till = first(); chunk(till, d); if (kept < till) job = idle(early); else show(); };
  const rest = (d) => { if (state !== 'rush') return; chunk(list.length, d); if (kept < list.length) idle(rest); else end(); };
  const step = (now) => { raf = 0; if (state !== 'grow') return; from ||= now; if (++n % (W > 900 ? 2 * slow : slow)) return void (raf = requestAnimationFrame(step)); const t = (now - from) * rate, t0 = performance.now(); while (kept < list.length && t >= list[kept].t + each) crystal(sg, list[kept++], 1); show(); for (let i = kept; i < list.length && list[i].t < t; i++) crystal(g, list[i], (t - list[i].t) / each); if (performance.now() - t0 > 7 && slow < 3) slow++; if (kept < list.length) raf = requestAnimationFrame(step); else end(); };
  const o = {
    get state() { return state; }, ready() { if (state === 'new' && !job) job = idle(early); },
    grow(quick) { if (state !== 'new' || !fit()) return; rate = quick ? 2.4 : 1; state = 'grow'; const till = first(); while (kept < till) crystal(sg, list[kept++], 1); raf = requestAnimationFrame(step); },
    finish() { if (state === 'done' || state === 'rush' || !fit()) return; state = 'rush'; cancelAnimationFrame(raf); raf = 0; idle(rest); },
  };
  new ResizeObserver(() => { if (!W || (canvas.clientWidth === W && canvas.clientHeight === H)) return; if (state === 'new') { if (list) { W = 0; o.ready(); } return; } W = 0; if (fit()) { while (kept < list.length) crystal(sg, list[kept++], 1); const cb = onEnd; onEnd = state === 'done' ? null : cb; end(); } }).observe(canvas);
  return o;
}

/** Sub-Zero's freeze: ice spreads over a link from the spot the pointer touched until it is sealed in a block, and thaws when the pointer leaves. It sits behind the words. box(el) gives [x, y, w, h] of the block inside the link. */
export function chill(el, { box = (e) => [0, 0, e.offsetWidth, e.offsetHeight], r = 14, still = false } = {}) {
  const T = 16, c = document.createElement('canvas'), g = c.getContext('2d'); if (!g) return; c.className = 'chill'; c.setAttribute('aria-hidden', 'true'); let raf = 0, t = 0, way = 0, draw = null, was = '';
  // it freezes forwards and melts backwards: every shard shrinks into its own root and the sheet draws back to where it was touched
  const run = (to) => { way = to; cancelAnimationFrame(raf); let l = 0; const step = (now) => { t += (l ? Math.min(34, now - l) : 16) * way; l = now; if (way < 0) t = Math.min(t, 540); if (t <= 0) { t = 0; c.remove(); return; } if (draw(t) || way < 0) raf = requestAnimationFrame(step); else t = 760; }; raf = requestAnimationFrame(step); };
  const start = (e) => {
    const look = getComputedStyle(el).color; if (t > 0 && draw && was === look) return run(1); was = look; t = 0; cancelAnimationFrame(raf); if (!c.isConnected) el.append(c); const u = unit(), [bx, by, w, h] = box(el).map((v) => v / u), W = w + 2 * T, H = h + 2 * T, k = Math.min(2, devicePixelRatio || 1) * u, at = el.getBoundingClientRect(), hit = [Math.min(w, Math.max(0, (e.clientX - at.left) / u - bx)) + T, Math.min(h, Math.max(0, (e.clientY - at.top) / u - by)) + T];
    c.style.cssText = `left:${(bx - T) * u}px;top:${(by - T) * u}px;width:${W * u}px;height:${H * u}px`; c.width = Math.round(W * k); c.height = Math.round(H * k);
    const R = rng(Math.round(w * 7 + h)), q = Math.min(r, h / 2), arc = Math.PI / 2 * q, sides = [[w - 2 * q, 0], [h - 2 * q, 1], [w - 2 * q, 2], [h - 2 * q, 3]], far = Math.hypot(Math.max(hit[0] - T, W - T - hit[0]), Math.max(hit[1] - T, H - T - hit[1])), list = [];
    const rimAt = (m) => { for (const [len, i] of sides) { const o = i * Math.PI / 2 - Math.PI / 2, cx = i === 0 || i === 3 ? q : w - q, cy = i < 2 ? q : h - q; if (m < len) { const a = o + Math.PI / 2; return [cx + Math.cos(o) * q + Math.cos(a) * m, cy + Math.sin(o) * q + Math.sin(a) * m, o]; } m -= len; if (m < arc) { const a = o + m / q, x = i === 0 || i === 1 ? w - q : q, y = i === 1 || i === 2 ? h - q : q; return [x + Math.cos(a) * q, y + Math.sin(a) * q, a]; } m -= arc; } return null; };
    const add = (s, x, y) => { s.t = Math.hypot(x - hit[0], y - hit[1]) / far * 340 + R() * 70; s.d = 230 + R() * 120; if (Math.abs(x - W / 2) > w / 2 - 3) { s.len *= 0.5; s.w *= 0.6; } list.push(s); }; // short at the sides, so it never reaches a neighbour
    // heavy shards at two corners, a thin uneven edge between them, icicles hanging underneath
    const round = 2 * (w + h - 4 * q) + 4 * arc, corners = [[w - 2 * q + arc * 0.5, 15], [w + h - 4 * q + arc * 1.5, 11], [round - arc * 0.5, 19], [round - arc * 0.5 - 26, 11], [(w - 2 * q) * 0.24, 10], [w - 2 * q + arc * 0.5 - 24, 9]];
    for (const [m, z] of corners) { const p = rimAt(((m % round) + round) % round); if (p) cluster(R, p[0] + T, p[1] + T, p[2], z, 1).forEach((s) => add(s, p[0] + T, p[1] + T)); }
    for (let m = 0, p; (p = rimAt(m)); m += 5 + R() * 6) { const x = p[0] + T, y = p[1] + T, o = p[2], near = Math.max(...corners.map(([v]) => Math.exp(-((Math.min(Math.abs(m - v), round - Math.abs(m - v)) / 26) ** 2))));
      if (Math.sin(o) > 0.8) { if (R() < 0.34) add(make(R, x, y - 1, Math.PI / 2 + (R() - 0.5) * 0.12, 4 + R() * R() * 11, 0.26 + R() * 0.08, 1), x, y); continue; }
      if (R() < 0.25 + near) add(blade(R, x, y, o + (R() < 0.5 ? 1 : -1) * Math.PI / 2, o, 0.06 + R() * 0.3, 7 + near * 9 * (0.6 + R() * 0.6), 0.28 + R() * 0.1, 1), x, y); }
    const light = getComputedStyle(el).color.match(/[\d.]+/g).map(Number)[0] > (getComputedStyle(el).color.startsWith('rgb') ? 128 : 0.5); // light words need deeper ice behind them
    // cracks running out from the touch, each one splitting as it goes
    const cracks = []; const split = (x, y, a, len, n) => { const p = [[x, y]]; for (let i = 0; i < 4; i++) { a += (R() - 0.5) * 0.55; x += Math.cos(a) * len / 4; y += Math.sin(a) * len / 4; p.push([x, y]); if (n && i > 0 && R() < 0.5) split(x, y, a + (R() < 0.5 ? 1 : -1) * (0.5 + R() * 0.5), len * 0.45, n - 1); } cracks.push([p, n]); }; const a0 = R() * 6; for (let i = 0; i < 7; i++) split(hit[0], hit[1], a0 + i * 0.9 + R() * 0.4, Math.min(far, 120) * (0.45 + R() * 0.55), 2);
    draw = (t) => {
      g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, W, H); g.save(); const p = Math.min(1, t / 420); g.beginPath(); g.arc(hit[0], hit[1], (far + 4) * (1 - (1 - p) ** 2), 0, 7); g.clip(); g.beginPath(); g.roundRect(T, T, w, h, q); g.clip();
      const f = g.createLinearGradient(0, T, W * 0.3, T + h); (light ? ['#3f97f2', '#1a63cf', '#0f4bb0'] : ['#f3fbff', '#cfeaff', '#a5d5fb']).forEach((v, i) => f.addColorStop(i / 2, v)); g.fillStyle = f; g.fillRect(T, T, w, h);
      for (const [z, a] of [[22, '1c'], [13, '2e'], [6, '59'], [2, 'd9']]) { g.strokeStyle = (light ? '#d6eeff' : '#ffffff') + a; g.lineWidth = z; g.beginPath(); g.roundRect(T, T, w, h, q); g.stroke(); } // frost thickens towards the edge
      g.strokeStyle = light ? '#e4f4ff' : '#4f9df0'; for (const [z, n] of cracks) { g.globalAlpha = 0.2 + n * 0.12; g.lineWidth = 0.5 + n * 0.3; g.beginPath(); z.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); } g.globalAlpha = 1; g.restore();
      g.lineJoin = 'round'; let on = t < 420; for (const s of list) { const v = (t - s.t) / s.d; if (v > 0) crystal(g, s, Math.min(1, v)); if (v < 1) on = true; } return on;
    };
    if (still) return draw(1e6); run(1);
  };
  el.classList.add('chills'); el.addEventListener('pointerenter', start); const end = () => { if (still) c.remove(); else if (draw) run(-1); }; el.addEventListener('pointerleave', end); el.addEventListener('pointercancel', end);
}
