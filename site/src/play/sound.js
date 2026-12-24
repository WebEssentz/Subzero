// When each tile sound plays. The sounds themselves are made in knock.js, so there is nothing to download. Off is remembered.
import { KINDS, knock } from './knock.js';
let ctx = null, out = null, bank = null, on = true; try { on = localStorage.getItem('subzero-sound') !== 'off'; } catch { /* storage refused */ }
export const soundOn = () => on;
function open() {
  if (ctx || !on) return; try { ctx = new AudioContext({ latencyHint: 'interactive' }); out = ctx.createBiquadFilter(); out.type = 'lowpass'; out.frequency.value = 1500; out.Q.value = 0.4; const v = ctx.createGain(); v.gain.value = 0.34; out.connect(v).connect(ctx.destination); // felt, not wood: the sharp top is taken off everything
    const r = ctx.sampleRate;
    bank = Object.fromEntries(Object.entries(KINDS).map(([k, o]) => [k, Array.from({ length: 6 }, () => { const d = knock(r, o), b = ctx.createBuffer(1, d.length, r); b.copyToChannel(d, 0); return b; })])); } catch { ctx = null; }
}
// starting audio can take a moment, so it happens after a first tap or key is over, never while a tile is moving
if (typeof addEventListener === 'function') for (const k of ['pointerup', 'keyup']) addEventListener(k, () => setTimeout(open, 60), { once: true, passive: true });
function hit(kind, at, loud) { if (!on || !ctx || !bank) return; if (ctx.state === 'suspended') ctx.resume(); const s = ctx.createBufferSource(), g = ctx.createGain(), a = bank[kind]; s.buffer = a[Math.floor(Math.random() * a.length)]; s.playbackRate.value = 0.95 + Math.random() * 0.1; g.gain.value = loud * (0.8 + Math.random() * 0.4); s.connect(g).connect(out); s.start(ctx.currentTime + at); }
const shake = (n, at, len, loud) => { for (let i = 0; i < n; i++) hit('bag', at + len * ((i + Math.random()) / n), loud * (0.35 + Math.random() * 0.65)); };
export function setSound(v) { on = v; try { localStorage.setItem('subzero-sound', v ? 'on' : 'off'); } catch { /* storage refused */ } if (v) { open(); tap(); } }
export const tap = () => hit('board', 0, 0.6);
export const lift = () => {}; // picking up is silent, only landing is heard
export const nope = () => { hit('dull', 0, 0.35); };
export const rattle = () => { for (let i = 0; i < 3; i++) hit('rack', i * 0.07 + Math.random() * 0.02, 0.3 - i * 0.07); };
/** Your word is pressed down once, then a couple of new tiles arrive. */
export const word = (n, draw) => { if (n) hit('board', 0, 0.6); if (draw) shake(2, 0.2, 0.16, 0.3); };
export const foe = (n) => { for (let i = 0; i < n; i++) hit('foe', i * 0.09 + 0.25, 0.4); };
/** A hinted word turns over: a quiet tick for each tile, fading as it goes. */
export const hint = (n) => { for (let i = 0; i < n; i++) hit('rack', 0.3 + i * 0.075, 0.26 - i * 0.02); };
