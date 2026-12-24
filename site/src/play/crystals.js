// Ice that really grows. Every crystal has a root that never moves: it starts at nothing and gets longer and thicker on that spot.
const rng = (s) => () => { s = s + 0x6d2b79f5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const poly = (g, p) => { g.beginPath(); g.moveTo(p[0][0], p[0][1]); for (let i = 1; i < p.length; i++) g.lineTo(p[i][0], p[i][1]); };

function crystal(g, s, p) { // cut the way Kelvin is: a lit face, a shaded face, bright edges
  const e = 1 - (1 - p) ** 2.4, len = s.len * e, w = s.w * e ** 0.8; if (len < 0.4) return; const c = Math.cos(s.a), n = Math.sin(s.a), at = (u, v) => [s.x + c * u - n * v, s.y + n * u + c * v], skew = s.skew * w;
  const tip = at(len, skew), bl = at(0, -w / 2), br = at(0, w / 2), sl = at(len * s.k, -w * s.sl), sr = at(len * s.k2, w * s.sr), rb = at(0, skew * 0.3), rs = at(len * (s.k - 0.1), skew * 0.9), lit = Math.sin(s.a + 0.9) < 0;
  const face = (q, a, b) => { if (s.w < 7) g.fillStyle = a[1] === 'f' ? '#d9eeff' : '#4f9df0'; else { const f = g.createLinearGradient(s.x, s.y, tip[0], tip[1]); f.addColorStop(0, a); f.addColorStop(1, b); g.fillStyle = f; } poly(g, q); g.fill(); }; // small ones are flat, nobody can see the shading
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
/** Grows a list of crystals on a canvas once, then leaves it alone. plan(w, h) returns the crystals for that size. Returns a stop function. */
export function growOn(canvas, plan, { wait = 0, still = false } = {}) {
  const g = canvas.getContext('2d'); let list = [], raf = 0, from = 0, done = still, W = 0, H = 0, n = 0, set = null, sg = null, kept = 0; if (!g) return () => {};
  const paint = (t) => { const k = canvas.width / W; g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, W, H); g.lineJoin = 'round'; const at = (s) => (done ? 1 : (t - s.t) / s.d); while (kept < list.length && at(list[kept]) >= 1) crystal(sg, list[kept++], 1); if (kept) g.drawImage(set, 0, 0, W, H); /* full-grown ones are drawn once and kept */ for (let i = kept; i < list.length; i++) { const p = at(list[i]); if (p > 0) crystal(g, list[i], Math.min(1, p)); } return kept < list.length; };
  const step = (now) => { from ||= now + wait; raf = 0; if (now < from || ++n % (W > 900 ? 3 : 2) || paint(now - from)) /* slow growth does not need every frame */ raf = requestAnimationFrame(step); else { done = true; set = sg = null; } };
  const fit = () => { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h || (w === W && h === H)) return; W = w; H = h; const k = Math.min(devicePixelRatio || 1, w > 900 ? 1 : 2); canvas.width = Math.round(w * k); canvas.height = Math.round(h * k); list = plan(w, h); kept = 0; set = document.createElement('canvas'); set.width = canvas.width; set.height = canvas.height; sg = set.getContext('2d'); sg.setTransform(canvas.width / w, 0, 0, canvas.width / w, 0, 0); sg.lineJoin = 'round'; if (done) paint(0); else if (!raf) raf = requestAnimationFrame(step); };
  const ro = new ResizeObserver(fit); ro.observe(canvas); fit(); return () => { ro.disconnect(); cancelAnimationFrame(raf); };
}
