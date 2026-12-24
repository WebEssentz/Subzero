// The sound of a wooden letter tile, shaped to measurements of real recordings: a crisp click with most of its energy
// between 1.6 and 12.8 kHz, 10 dB down within about 5 ms, then a few faint bounces and a trace of room for 50 to 80 ms.
const TAU = Math.PI * 2;
/** tone: overall pitch. thud: how much board you hear under it. air: brightness. bounce: how much the tile chatters as it settles. */
export function knock(rate, { tone = 1, thud = 0.3, air = 1, bounce = 1 } = {}) {
  const n = Math.floor(rate * 0.13), d = new Float32Array(n), r = (a, b) => a + Math.random() * (b - a);
  const strike = (at, loud, bright) => {
    const s = Math.floor(at * rate), modes = [[1950, 1, 0.0034], [2850, 0.95, 0.0028], [4300, 0.8 * bright, 0.002], [6700, 0.6 * bright, 0.0014], [9300, 0.3 * bright, 0.001]].map(([f, a, t]) => [f * tone * r(0.94, 1.06), a * r(0.7, 1.2), t, r(0, TAU)]); let a = 0, b = 0;
    for (let i = 0; s + i < n && i < rate * 0.05; i++) {
      const t = i / rate, w = Math.random() * 2 - 1; a += 0.62 * (w - a); b += 0.16 * (a - b); let v = (a - b) * 1.5 * bright * Math.exp(-t / 0.0016);
      for (const [f, g, q, p] of modes) v += g * 0.55 * Math.sin(TAU * f * t + p) * Math.exp(-t / q); v += thud * 0.9 * Math.sin(TAU * 185 * t) * Math.exp(-t / 0.011); d[s + i] += v * loud * Math.min(1, t / 0.00025);
    }
  };
  strike(0, 1, air); let at = 0, g = 0.2 * bounce; for (let k = 0; k < 3 && g > 0.02; k++) { at += r(0.013, 0.026) / (1 + k * 0.5); strike(at, g * r(0.7, 1.2), air * 0.85); g *= 0.5; }
  let lo = 0, hi = 0; for (let i = 0; i < n; i++) { const t = i / rate; lo += 0.35 * (Math.random() * 2 - 1 - lo); hi += 0.1 * (lo - hi); d[i] += (lo - hi) * 0.42 * Math.exp(-t / 0.045) * Math.min(1, t / 0.003); }
  let top = 0; for (const v of d) top = Math.max(top, Math.abs(v)); for (let i = 0; i < n; i++) d[i] = (d[i] / top) * Math.min(1, (n - i) / (rate * 0.02)); return d;
}
export const KINDS = { board: { thud: 0.32, air: 0.8 }, rack: { tone: 1.22, thud: 0.06, air: 1.05, bounce: 0.6 }, foe: { tone: 0.84, thud: 0.6, air: 0.6, bounce: 1.3 }, bag: { tone: 1.6, thud: 0.02, air: 1.5, bounce: 1.4 }, dull: { tone: 0.5, thud: 1.3, air: 0.15, bounce: 0 } };
