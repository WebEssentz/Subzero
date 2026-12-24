// Not part of the site: this drew the pictures in src/art. Run it in a browser to make them again.
// A small photographic moon, worked out once from noise and craters and lit from the upper left. No picture to download.
// It is worked out a few rows at a time, so nothing on the page waits for it.
const idle = window.requestIdleCallback ? () => new Promise((r) => requestIdleCallback(r, { timeout: 400 })) : () => new Promise((r) => setTimeout(r, 16));
export async function moon(canvas, S = 288) {
  let s = 11; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647), g = Array.from({ length: 4096 }, rnd), at = (x, y) => g[((y & 63) << 6) | (x & 63)];
  const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b; };
  const fbm = (x, y) => noise(x, y) * 0.5 + noise(x * 2.1, y * 2.1) * 0.27 + noise(x * 4.3, y * 4.3) * 0.15 + noise(x * 8.7, y * 8.7) * 0.08;
  const H = new Float32Array(S * S), T = new Float32Array(S * S), R = S / 2 - 1.5;
  for (let y = 0, i = 0; y < S; y++) { if (y % 8 === 0) await idle(); for (let x = 0; x < S; x++, i++) { const u = (x - S / 2) / R, v = (y - S / 2) / R; H[i] = fbm(u * 7 + 20, v * 7 + 20) * 0.05; const m = fbm(u * 1.5 + 5.2, v * 1.5 + 8.4); T[i] = 1 - 0.42 * Math.min(1, Math.max(0, (m - 0.47) / 0.13)); } }
  for (let k = 0; k < 90; k++) { if (k % 15 === 0) await idle(); const a = rnd() * 6.283, d = Math.sqrt(rnd()) * 0.95, r = 0.02 + rnd() ** 4 * 0.13, q = Math.sqrt(1 - d * d * 0.85), cx = Math.cos(a) * d, cy = Math.sin(a) * d, w = r * 1.5, n = Math.ceil(w * R), X = Math.round(cx * R + S / 2), Y = Math.round(cy * R + S / 2);
    for (let y = Math.max(0, Y - n); y < Math.min(S, Y + n); y++) for (let x = Math.max(0, X - n); x < Math.min(S, X + n); x++) { const u = (x - S / 2) / R - cx, v = (y - S / 2) / R - cy, along = u * Math.cos(a) + v * Math.sin(a), side = -u * Math.sin(a) + v * Math.cos(a), t = Math.hypot(along / q, side) / r; if (t < 1.5) { H[y * S + x] += r * (t < 1 ? (t * t - 0.72) * 0.55 : 0.154 * (1.5 - t) * 2); if (t < 0.9) T[y * S + x] *= 0.95; } } }
  canvas.width = canvas.height = S; const c = canvas.getContext('2d'), img = c.createImageData(S, S), L = [-0.5, -0.42, 0.757];
  for (let y = 1; y < S - 1; y++) { if (y % 16 === 0) await idle(); for (let x = 1; x < S - 1; x++) { const i = y * S + x, u = (x - S / 2) / R, v = (y - S / 2) / R, d = Math.hypot(u, v); if (d > 1.01) continue; const z = Math.sqrt(Math.max(0, 1 - d * d)), bx = (H[i + 1] - H[i - 1]) * R * 0.5, by = (H[i + S] - H[i - S]) * R * 0.5, l = Math.max(0, (u - bx) * L[0] + (v - by) * L[1] + z * L[2]), k = (0.13 + 0.98 * l ** 0.72) * T[i], o = i * 4;
    img.data[o] = 226 * k + 8; img.data[o + 1] = 239 * k + 14; img.data[o + 2] = 255 * k + 34; img.data[o + 3] = 255 * Math.min(1, Math.max(0, (1 - d) * R + 0.5)); } }
  c.putImageData(img, 0, 0);
}
// The sun, made the same way: a boiling surface, darker towards its rim, a few spots, and light streaming off the edge. The disc fills 1/GLOW of the picture.
const GLOW = 1.8;
export async function sun(canvas, D = 384) {
  let s = 23; const g = Array.from({ length: 4096 }, () => ((s = (s * 16807) % 2147483647) / 2147483647)), at = (x, y) => g[((y & 63) << 6) | (x & 63)];
  const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b; };
  const S = Math.round(D * GLOW), R = D / 2, c = document.createElement('canvas'); c.width = c.height = S; const q = c.getContext('2d'), img = q.createImageData(S, S), o = img.data, mix = (a, b, t) => a + (b - a) * t, step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let y = 0; y < S; y++) { if (y % 10 === 0) await idle(); for (let x = 0; x < S; x++) {
    const u = (x + 0.5 - S / 2) / R, v = (y + 0.5 - S / 2) / R, d = Math.hypot(u, v), i = (y * S + x) * 4; if (d > GLOW) continue;
    const a = Math.atan2(v, u) / 6.28318 * 64 + 64, ray = noise(a, d * 1.4) * 0.6 + noise(a * 3, d * 2.2 + 9) * 0.4, fall = Math.max(0, 1 - (d - 1) / (GLOW - 1)), air = d < 1 ? 1 : fall ** 2.6 * (0.62 + ray * 0.55) * 0.9; let r = 255, gr = mix(248, 214, fall ** 3), b = mix(232, 128, fall ** 3);
    const inside = Math.min(1, Math.max(0, (1 - d) * R + 0.5)); if (inside > 0) { const z = Math.sqrt(Math.max(0, 1 - Math.min(1, d) ** 2)), k = 1.35 - z * 0.35, X = u * k + 11.3, Y = v * k + 7.7, w = noise(X * 3.1, Y * 3.1) * 1.6, big = noise(X * 3.4 + w, Y * 3.4 - w), mid = noise(X * 9 + w * 2, Y * 9 + w), fine = noise(X * 30, Y * 30) * 0.6 + noise(X * 58, Y * 58) * 0.4, heat = z ** 0.55 * 0.80 + (big - 0.5) * 0.2 + (mid - 0.5) * 0.22 + (fine - 0.5) * 0.34, t = heat + 0.10;
      const R1 = 255, G1 = t < 0.5 ? mix(120, 186, step(0.05, 0.5, t)) : mix(186, 244, step(0.5, 0.98, t)), B1 = t < 0.5 ? mix(16, 58, step(0.05, 0.5, t)) : mix(58, 196, step(0.5, 1.02, t)); r = mix(r, R1, inside); gr = mix(gr, G1, inside); b = mix(b, B1, inside); }
    o[i] = r; o[i + 1] = gr; o[i + 2] = b; o[i + 3] = 255 * Math.max(inside, Math.min(1, air)); } }
  q.putImageData(img, 0, 0); canvas.width = canvas.height = S; canvas.getContext('2d').drawImage(c, 0, 0);
}
