// Draws the frost used on the game page: feathery window ice, and the clear sheet a lost game freezes under, then saved as small images in public/still.
// Run it in a browser (it needs a canvas); it returns canvases for feathers, corner and sheet.
const rng = (s) => () => { s |= 0; s = s + 0x6d2b79f5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const make = (n) => { const c = document.createElement('canvas'); c.width = c.height = n; return [c, c.getContext('2d')]; };

function grow(g, R, x, y, a, len, w, alpha, depth) { // one spine that bends a little, with barbs at sixty degrees that shorten toward the tip
  const steps = Math.max(3, Math.min([4, 13, 30][depth], Math.round(len / 6))), bend = (R() - .5) * .9 / steps, pts = [[x, y]]; let k = a;
  for (let i = 0; i < steps; i++) { k += bend + (R() - .5) * .035; x += Math.cos(k) * len / steps; y += Math.sin(k) * len / steps; pts.push([x, y]); }
  for (let i = 1; i < pts.length; i++) { const t = i / steps; g.globalAlpha = alpha * (1 - t * .75); g.lineWidth = Math.max(.35, w * (1 - t * .85)); g.beginPath(); g.moveTo(...pts[i - 1]); g.lineTo(...pts[i]); g.stroke(); }
  if (!depth) return;
  for (let i = 1; i < steps; i++) { const t = i / steps, l = len * (depth > 1 ? .42 : .3) * Math.sin(Math.PI * Math.min(1, .18 + t * .82)) * (.55 + R() * .6), dir = Math.atan2(pts[i + 1 > steps ? i : i + 1][1] - pts[i - 1][1], pts[i + 1 > steps ? i : i + 1][0] - pts[i - 1][0]);
    if (l < 3) continue; for (const s of [-1, 1]) if (R() < .86) grow(g, R, pts[i][0], pts[i][1], dir + s * (1.0 + R() * .12), l, w * .5, alpha * (1 - t * .45) * .72, depth - 1); }
}
function finish(src, n, haze, plain) { // soft cold haze under the crystals, a faint blue shade beside each line so they read as raised ice
  const [c, g] = make(n); if (plain) { g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, n, n); return c; } g.filter = `blur(${n * .018}px)`; g.globalAlpha = haze; g.drawImage(src, 0, 0, n, n); g.filter = 'none';
  const [d, h] = make(n); h.drawImage(src, 0, 0, n, n); h.globalCompositeOperation = 'source-in'; h.fillStyle = '#0a4fb0'; h.fillRect(0, 0, n, n);
  g.globalAlpha = .55; g.drawImage(d, n * .0016, n * .0022); g.globalAlpha = 1; g.drawImage(src, 0, 0, n, n);
  const px = g.getImageData(0, 0, n, n), q = px.data; for (let i = 3; i < q.length; i += 4) q[i] = Math.min(255, Math.round(q[i] / 21) * 21); g.putImageData(px, 0, 0); return c; // a dozen steps of clearness looks the same and saves half the file
}
const pen = (g) => { g.strokeStyle = '#fff'; g.lineCap = 'round'; };

export function feathers(out = 640, S = out * 2) { // spreading from all four sides, for round the screen
  const R = rng(17), [c, g] = make(S); pen(g); const P = (k, p) => [[p, 0, Math.PI / 2], [S, p, Math.PI], [p, S, -Math.PI / 2], [0, p, 0]][k];
  for (let k = 0; k < 4; k++) for (let i = 0; i < 15; i++) { const t = (i + R()) / 15, e = Math.abs(t - .5) * 2, [x, y, a] = P(k, t * S); grow(g, R, x, y, a + (R() - .5) * 1.3, S * (.07 + .05 * R() + .13 * e ** 3), S * .0022, .7, 2); }
  return finish(c, out, .8);
}
export function corner(out = 560, S = out * 2) { // the top right corner of a card
  const R = rng(9), [c, g] = make(S); pen(g);
  for (let i = 0; i < 26; i++) { const top = i % 2, t = Math.pow((i + R()) / 26, 1.1); grow(g, R, top ? S * (1 - t * .97) : S, top ? 0 : S * t * .97, top ? Math.PI * (.5 + R() * .3) : Math.PI * (1 - R() * .3), S * (.1 + .34 * (1 - t) * (.5 + R() * .6)), S * .003, .7, 2); }
  return finish(c, out, .7);
}
export function sheet(out = 600, S = out * 2) { // the whole board frozen solid: broken plates of clear ice
  const R = rng(31), [c, g] = make(S), N = 8, V = Array.from({ length: (N + 1) ** 2 }, (_, i) => { const x = i % (N + 1), y = Math.floor(i / (N + 1)), j = (v) => (v > 0 && v < N ? (R() - .5) * .85 : 0); return [(x + j(x)) * S / N, (y + j(y)) * S / N]; });
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * (N + 1) + x, q = [V[i], V[i + 1], V[i + N + 2], V[i + N + 1]], cut = R() < .5; for (const t of cut ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 3], [1, 2, 3]]) { const [a, b, d] = t.map((k) => q[k]), h = g.createLinearGradient(a[0], a[1], (b[0] + d[0]) / 2, (b[1] + d[1]) / 2), v = R(); h.addColorStop(0, v < .4 ? '#ffffff9e' : v < .75 ? '#bfe2ff7a' : '#2f7fdc6b'); h.addColorStop(1, v < .4 ? '#d5edff40' : '#a8d5ff38'); g.fillStyle = h; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.lineTo(...d); g.closePath(); g.fill(); g.strokeStyle = '#fff'; g.globalAlpha = .5; g.lineWidth = S * .0016; g.stroke(); g.globalAlpha = 1; } }
  const [fe, fg] = make(S); pen(fg); for (let i = 0; i < 34; i++) grow(fg, R, R() * S, R() * S, R() * 7, S * (.1 + R() * .16), S * .0022, .6, 2); g.drawImage(finish(fe, S, .5), 0, 0); return finish(c, out, 0, true);
}
// The solid crystals are not pictures: src/play/crystals.js grows them live.
