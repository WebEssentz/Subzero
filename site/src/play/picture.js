import { drawIce, rim } from '../crystals.js';
import { BONUS, VAL, chr } from '../brain/rules.js';

// The match as a picture to send to friends: Kelvin above, both scores, the board in its ice, and the words each side played
const W = 1080, H = 1350, FACE = '"Mona Sans Variable", system-ui, sans-serif', MARK = ['', '2L', '3L', '2W', '3W'], FILL = ['#1a4fc4', '#5b9bf5', '#b5d3ff', '#0a2379', '#040d40'];
const load = (src) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = src; });
export const headline = ({ g }) => { const d = g.scores[0] - g.scores[1]; return !g.over ? (d > 0 ? `I’m ${d} ahead of Subzero` : d < 0 ? `Subzero is ${-d} ahead of me` : 'Level with Subzero') : d > 0 ? `I beat Subzero by ${d}` : d < 0 ? `Subzero beat me by ${-d}` : 'I tied with Subzero'; };
export const isWord = (x) => x.s > 0 && /^[A-Z]+$/.test(x.w);
/** Fetches what the picture needs, so it is all here by the time the drawing starts. */
export const gather = () => Promise.all([load('/still/kelvin-face.webp'), document.fonts.load(`600 40px ${FACE}`, 'Subzero')]);
export async function picture(T, parts = gather()) {
  const [kelvin] = await parts;
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), { g: G, log } = T;
  const type = (t, x, y, size, { weight = 560, color = '#fff', align = 'left', wide = 'normal', max } = {}) => { g.font = `${weight} ${size}px ${FACE}`; if ('fontStretch' in g) g.fontStretch = wide; if (max) while (g.measureText(t).width > max && size > 12) g.font = `${weight} ${--size}px ${FACE}`; g.fillStyle = color; g.textAlign = align; g.fillText(t, x, y); };
  const wash = (x, y, r, color) => { const f = g.createRadialGradient(x, y, 0, x, y, r); f.addColorStop(0, color); f.addColorStop(1, color.slice(0, 7) + '00'); g.fillStyle = f; g.fillRect(0, 0, W, H); };
  const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#050f45'); sky.addColorStop(0.42, '#0a2482'); sky.addColorStop(1, '#1560d0'); g.fillStyle = sky; g.fillRect(0, 0, W, H);
  if (kelvin) { const k = document.createElement('canvas'); k.width = W; k.height = 560; const q = k.getContext('2d'); q.drawImage(kelvin, -45, -52, 1170, 591); const f = q.createLinearGradient(0, 330, 0, 530); f.addColorStop(0, '#000'); f.addColorStop(1, '#0000'); q.globalCompositeOperation = 'destination-in'; q.fillStyle = f; q.fillRect(0, 0, W, 560); g.drawImage(k, 0, 0); }
  wash(80, 760, 620, '#17a8a34d'); wash(1040, 1000, 620, '#6a4fe059');
  // the picture itself is freezing over: heavy crystals in three corners, clear of the mark and the words
  drawIce(g, rim({ w: W, h: H, unit: W, corners: ['tr', 'bl', 'br'], reach: 420, small: 0.022, big: 0.075, step: 0.024, fan: 0.115, seed: 23 }));
  // the mark
  g.save(); g.translate(52, 50); g.scale(0.66, 0.66); g.translate(-14, -10); g.strokeStyle = '#fff'; g.lineCap = 'round'; g.lineWidth = 10.5; g.stroke(new Path2D('M61.5 29.5C57.5 21.5 48.5 18 40 18.5 29.5 19.2 22.5 25 22.5 33 22.5 51.5 60.5 43.5 60.5 61 60.5 70 52 75.500 41.500 75.500 32 75.500 24.500 71.500 21 63.500')); g.lineWidth = 5.6; g.beginPath(); g.ellipse(79, 77, 7.2, 9.2, 0, 0, 7); g.stroke(); g.restore(); type('Subzero', 122, 93, 36, { weight: 580, wide: 'expanded' });
  // scores on either side of him
  const [a, b] = G.scores; type('Me', 62, 306, 32, { color: '#cfe4ff' }); type(String(a), 56, 430, 132, { color: a >= b ? '#fff' : '#9cc0f5' }); type('Subzero', W - 62, 306, 32, { align: 'right', color: '#cfe4ff' }); type(String(b), W - 58, 430, 132, { align: 'right', color: b >= a ? '#fff' : '#9cc0f5' });
  type(headline(T), W / 2, 548, 58, { align: 'center', wide: 'expanded', max: 940 });
  // the board
  const B = 612, bx = 84, by = 624, gap = 3, s = (B - 16 - gap * 14) / 15, box = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
  g.shadowColor = '#010620b3'; g.shadowBlur = 50; g.shadowOffsetY = 20; g.fillStyle = '#0b2f97'; box(bx, by, B, B, 18); g.fill(); g.shadowColor = 'transparent'; g.shadowBlur = g.shadowOffsetY = 0;
  drawIce(g, rim({ x: bx, y: by, w: B, h: B, unit: B, reach: B / 2, out: true }));
  for (let q = 0; q < 225; q++) {
    const x = bx + 8 + (q % 15) * (s + gap), y = by + 8 + Math.floor(q / 15) * (s + gap), l = G.board[q], m = x + s / 2;
    if (l < 0) { const k = BONUS[q]; g.fillStyle = FILL[k]; box(x, y, s, s, 5); g.fill(); if (k && q !== 112) type(MARK[k], m, y + s * 0.65, 14, { weight: 620, align: 'center', color: k < 3 ? '#07317a' : '#fff' }); continue; }
    g.fillStyle = '#9dbfe6'; box(x, y, s, s, 6); g.fill(); const f = g.createLinearGradient(0, y, 0, y + s); f.addColorStop(0, '#fff'); f.addColorStop(1, '#e4f0fc'); g.fillStyle = f; box(x, y, s, s - 2.5, 6); g.fill();
    const blank = G.blanks[q]; type(chr(l), m - (blank ? 0 : 2), y + s * 0.7, 23, { weight: 620, align: 'center', color: blank ? '#1672e0' : '#071a3d' }); if (!blank) type(String(VAL[l]), x + s - 3.500, y + s - 5.500, 9.500, { weight: 620, align: 'right', color: '#071a3d' });
  }
  // what each side played, best first. Rows close up as the match gets longer; past that the rest are added up in one last row
  const lx = 776, rx = W - 62, top = by + 20, end = by + B - 6, HEAD = 40, GAP = 46, words = [0, 1].map((p) => log.filter((x) => x.p === p && isWord(x)).sort((m, n) => n.s - m.s)), need = words.map((w) => Math.max(1, w.length)), room = end - top - 2 * HEAD - GAP + 28;
  const most = Math.floor(room / 28), first = Math.min(need[0], Math.max(Math.ceil(most / 2), most - need[1])), rows = [first, Math.min(need[1], most - first)], rh = Math.min(36, room / (rows[0] + rows[1])), size = Math.round(rh * 0.7);
  const list = (t, p, y) => { type(t, lx, y, 25, { weight: 600, color: p ? '#cfe4ff' : '#8ff5de' }); const all = words[p], n = rows[p], shown = all.length > n ? all.slice(0, n - 1) : all, rest = all.slice(shown.length), row = (i) => y + HEAD + i * rh; if (!all.length) type('None yet', lx, row(0), 23, { weight: 480, color: '#cfe4ff' });
    shown.forEach((x, i) => { type(x.w, lx, row(i), size, { weight: 600, max: 178 }); type(String(x.s), rx, row(i), size, { weight: 520, align: 'right', color: '#dbe9ff' }); });
    if (rest.length) { type(`${rest.length} more`, lx, row(n - 1), size, { weight: 480, color: '#cfe4ff' }); type(String(rest.reduce((m, x) => m + x.s, 0)), rx, row(n - 1), size, { weight: 480, align: 'right', color: '#cfe4ff' }); } };
  const under = top + HEAD + (rows[0] - 1) * rh + GAP, low = end - HEAD - (rows[1] - 1) * rh; list('My words', 0, top); list('Subzero’s words', 1, Math.max(under, Math.min(by + B / 2 + 32, low)));
  const at = /^(localhost|127|\[)/.test(location.hostname) ? '' : location.host; type(at ? `Your turn. Play it at ${at}` : 'Think you can beat it? Your turn.', W / 2, 1316, 27, { weight: 540, align: 'center', max: 900 });
  return new Promise((r) => c.toBlob(r, 'image/png'));
}
