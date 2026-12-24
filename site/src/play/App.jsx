import { chill, growOn, rim, round } from '../crystals.js';
import { unit } from '../unit.js';
import { Match, SharePicture } from './Match.jsx';
import { Words } from './Words.jsx';
import { Choose } from './Choose.jsx';
import { lastList, listOf } from './lists.js';
import moonArt from '../art/moon-small.webp';
import sunArt from '../art/sun-small.webp';
import { isNight, onSky, setNight } from '../sky.js';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BONUS, VAL, chr, ord } from '../brain/rules.js';
import { COOL, HINTS, spend, BLANK, deal, outThere, play, restore, save } from './table.js';
import { openMind } from './mind.js';
import * as snd from './sound.js';
import '../tips.js';
import { drawn, remember, sparing } from '../power.js';

const KIND = ['', 'dl', 't3', 'dw', 'tw'], MARK = ['', '2L', '3L', '2W', '3W'], SAY = ['', ', double letter', ', triple letter', ', double word', ', triple word'];
const still = matchMedia('(prefers-reduced-motion: reduce)').matches, touch = matchMedia('(pointer: coarse)').matches;
const WAYS = [1, 15, -1, -15];
const REFRESHED = performance.getEntriesByType?.('navigation')[0]?.type === 'reload';
const unpack = (e) => { e?.decode?.().catch(() => {}); }; // his portrait is unpacked while it is still hidden, so it never appears late
const Face = ({ l, blank }) => <>{l === BLANK ? '' : chr(l)}{!blank && l !== BLANK && <i>{VAL[l]}</i>}</>;

const Cell = memo(function Cell({ q, l, blank, flip, mine, fresh, at, dir, n, tid, fit, read }) {
  return <div className={'cell ' + KIND[BONUS[q]] + (at ? ' at' + ['', ' down', ' left', ' up'][dir] : '') + (fit ? ' fit' : '') + (read ? ' read' : '')} data-q={q}>
    {l < 0 ? (q === 112 ? <svg className="mid" viewBox="0 0 24 24"><path d="M12 2.6l2.9 5.900 6.500.950-4.700 4.600 1.100 6.450L12 17.450 6.200 20.500l1.100-6.450-4.700-4.600 6.500-.950z" /></svg> : BONUS[q] ? <span>{MARK[BONUS[q]]}</span> : null)
      : <div className={'tl' + (mine ? ' mine' + (flip ? ' flip' : '') : fresh ? ' fresh ' + fresh : '') + (blank ? ' bl' : '')} data-tid={tid} style={flip ? { '--i': flip - 1 } : fresh ? { '--i': n } : undefined}><Face l={l} blank={blank} /></div>}
  </div>;
});

const cold = (e) => { if (e && !e.classList.contains('chills')) chill(e, { r: 13, still, box: (q) => [-11 * unit(), q.offsetHeight / 2 - 21 * unit(), q.offsetWidth + 24 * unit(), 42 * unit()] }); }; // the name freezes over under the pointer
function Sky() { // the same sun and moon as the footer of the homepage
  const [night, setN] = useState(isNight); useEffect(() => onSky(setN), []);
  return <button className="sky" role="switch" aria-checked={night} aria-label="Dark mode" data-side="wide" data-tip={night ? 'Switch to light mode' : 'Switch to dark mode'} data-now={night ? 'Dark mode' : 'Light mode'} onClick={() => setNight(!isNight())}><i><img src={sunArt} alt="" /></i><img src={moonArt} alt="" /></button>;
}

function Looks({ looks }) { // the squares Subzero is really weighing, one play after another
  const [i, setI] = useState(0); useEffect(() => { if (still) return; const id = setInterval(() => setI((n) => n + 1), 125); return () => clearInterval(id); }, []); const n = looks.length; if (!n) return null;
  return <div className="looks" aria-hidden="true">{looks.map((sq, k) => sq.map((q) => <i key={k + '-' + q} className={k === i % n ? 'now' : k === (i - 1 + n) % n ? 'was' : ''} style={{ '--r': Math.floor(q / 15), '--c': q % 15 }} />))}</div>;
}

function Count({ v }) { // the score runs up to its new value
  const ref = useRef(null), was = useRef(v);
  useEffect(() => { const a = was.current; was.current = v; if (a === v || still) { ref.current.textContent = v; return; } ref.current.animate({ scale: [1, 1.1, 1] }, { duration: 620, easing: 'cubic-bezier(.3,1.6,.5,1)' }); let id; const t0 = performance.now(), step = (t) => { const k = Math.min(1, Math.max(0, (t - t0) / 600)), e = 1 - (1 - k) ** 3; ref.current.textContent = Math.round(a + (v - a) * e); if (k < 1) id = requestAnimationFrame(step); }; id = requestAnimationFrame(step); return () => cancelAnimationFrame(id); }, [v]);
  return <b className={'pts' + (v < 0 || v > 999 ? ' long' : '')} ref={ref}>{was.current}</b>;
}

function Beam({ lay }) { // a line of light runs along the squares, then the hinted tiles turn over in it
  const qs = lay.map((x) => x.q), a = Math.min(...qs), b = Math.max(...qs), r = Math.floor(a / 15), c = a % 15, across = r === Math.floor(b / 15);
  return <div className={'beam' + (across ? '' : ' down')} aria-hidden="true" style={{ '--r': r, '--c': c, '--n': (across ? b - a : (b - a) / 15) + 1 }}><i /></div>;
}
// Ice: a canvas of crystals that grow where they are rooted
function Ice({ plan, wait, className }) { const ref = useRef(null); useEffect(() => growOn(ref.current, plan, { wait, still }), []); return <canvas ref={ref} className={'ice ' + (className || '')} aria-hidden="true" />; }
const PAST = 0.062, onBoard = (w) => { const b = w / (1 + PAST * 2); return rim({ x: b * PAST, y: b * PAST, w: b, h: b, unit: b, reach: b / 2, out: true }); }; // the canvas reaches a little past the board
const onCard = (corners) => (w, h) => rim({ w, h, unit: Math.min(w, 460 * unit()), corners, reach: Math.min(w, 460 * unit()) * 0.52, small: 0.035, big: 0.11, step: 0.036, fan: 0.18, seed: 9 });
const onScreen = (w, h) => { const u = Math.min(w, h, 760 * unit()); return rim({ w, h, unit: u, reach: Math.max(w, h) / 2, small: 0.06, big: 0.11, step: 0.058, fan: 0.16, seed: 5 }); };
const edge = (w, h) => rim({ w, h, unit: Math.min(w, 460 * unit()), corners: ['tl', 'tr'], reach: Math.min(w, 460 * unit()) * 0.46, small: 0.018, big: 0.05, step: 0.022, fan: 0.085, seed: 9 }); // short, for a sheet full of words
const TWO = onCard(['tr', 'bl']), TOP = onCard(['tl', 'tr']), LOST = onCard(['bl', 'tl', 'tr']);
// Round the frame it sits underneath the squares, so it never covers one, and fades back a little when you lead
const GLINT = [[5, 7, 0], [93, 12, 2.1], [11, 90, 3.7], [88, 86, 1.2], [96, 47, 4.6], [38, 97, 5.4]];
function Frost({ T, bare }) {
  const [a, b] = T.g.scores;
  return <div className="frost" aria-hidden="true" style={{ '--cold': T.g.over && a > b ? -1 : Math.max(0, Math.min(1, 0.55 + (b - a) / 160)) }}>{bare ? null : <Ice key={T.key} plan={onBoard} wait={0} />}{GLINT.map(([l, t, w], i) => <i key={i} style={{ left: l + '%', top: t + '%', '--w': w + 's' }} />)}</div>;
}
function Chill({ T }) { // crystals sprout from the edges of a word Subzero has just played, then melt
  const start = useRef(T.log.length), x = T.log.at(-1), f = T.fresh; if (!x?.p || T.log.length === start.current || !f.length) return null;
  const plan = (w) => { const s = w * (1 - 0.024 + 0.005) / 15; return round(f, (q) => [w * 0.012 + (q % 15 + 0.5) * s - w * 0.0025, w * 0.012 + (Math.floor(q / 15) + 0.5) * s - w * 0.0025], s, (q, n) => (Math.abs(n) === 1 && Math.floor((q + n) / 15) !== Math.floor(q / 15)) || q + n < 0 || q + n > 224 || T.g.board[q + n] >= 0); };
  return <div className="chill" key={T.log.length} style={{ '--w': f.length * 90 + 200 + 'ms' }}><Ice plan={plan} wait={f.length * 90 + 200} /></div>;
}
// Subzero has won: a few fine cracks run out from the middle and clear ice closes over the board. The letters stay readable
const CRACKS = Array.from({ length: 6 }, (_, i) => { let a = i / 6 * Math.PI * 2 + Math.sin(i * 7.3) * 0.2, x = 50, y = 50, d = 'M50 50'; for (let k = 0; k < 7; k++) { const t = a + Math.sin(i * 12.9 + k * 4.7) * 0.55, l = 6 + ((i * 31 + k * 17) % 7); x += Math.cos(t) * l; y += Math.sin(t) * l; d += `L${x.toFixed(1)} ${y.toFixed(1)}`; if (k === 2 || k === 4) { const u = t + (i % 2 ? 0.9 : -0.9); d += `l${(Math.cos(u) * 9).toFixed(1)} ${(Math.sin(u) * 9).toFixed(1)}M${x.toFixed(1)} ${y.toFixed(1)}`; } } return d; });
const Freeze = () => <div className="freeze" aria-hidden="true"><img src="/still/frost-sheet.webp" alt="" draggable="false" /><svg viewBox="0 0 100 100">{CRACKS.map((d, i) => <path key={i} d={d} pathLength="1" />)}</svg></div>;
function Burst({ T }) { // the points lift off the word, always inside the board. All seven tiles gets a small label and a light passing over the word
  const start = useRef(T.log.length), x = T.log.at(-1); if (!x || !x.s || T.log.length === start.current || !T.fresh.length) return null;
  const f = T.fresh, rows = f.map((q) => Math.floor(q / 15)), cols = f.map((q) => q % 15), c = Math.round((Math.min(...cols) + Math.max(...cols)) / 2), wait = x.p ? f.length * 90 + 120 : 180, fit = (v, a, b) => Math.max(a, Math.min(b, v)); let top = Math.min(...rows); while (top > 0 && T.g.board[(top - 1) * 15 + c] >= 0) top--; // clear of any letters the word runs through
  return <div key={T.log.length} className={'burst' + (x.all ? ' all' : '')} aria-hidden="true" style={{ '--r': fit(top < 3 ? Math.max(...rows) + (x.all ? 1.9 : 1.5) : top - (x.all ? 1.7 : 1.3), 1.2, 12.6), '--c': fit((Math.min(...cols) + Math.max(...cols)) / 2, 2.6, 11.4), '--w': wait + 'ms' }}><b>{x.all && <small>Bingo</small>}+{x.s}</b></div>;
}

const Bit = ({ l, i, on, at }) => <div className={'tl' + (on ? ' new' : '')} style={{ '--i': i, ...(at && { gridArea: at }) }}><Face l={l} /></div>;
// The rules in four pictures, made of the same tiles and squares as the game
// On a phone they become one big card at a time: swipe, or press Next
const small = matchMedia('(max-width: 559px)');
const Rules = ({ touch, onClose, onWords }) => {
  const [at, setAt] = useState(0), [one, setOne] = useState(small.matches), row = useRef(null); useEffect(() => { const f = () => setOne(small.matches); small.addEventListener('change', f); return () => small.removeEventListener('change', f); }, []);
  const seen = () => { const e = row.current; if (one) setAt(Math.round(e.scrollLeft / e.clientWidth)); }, next = () => (one && at < 5 ? row.current.scrollTo({ left: (at + 1) * row.current.clientWidth, behavior: still ? 'auto' : 'smooth' }) : onClose()), on = (i) => (!one || at === i ? 'on' : '');
  return <Sheet title="How to play" className="wide guide" onClose={onClose}><div className="rules" ref={row} onScroll={seen}>
  <div className={on(0)}><div className="show lay" aria-hidden="true">{[8, 2, 4].map((l, i) => <div key={i} className="cell"><Bit l={l} i={i * 3} on /></div>)}</div><p><b>Just spell it</b>{touch ? 'Tap your tiles in order. The board lights up everywhere your word fits, so tap a spot.' : 'Type your word and the board lights up everywhere it fits. Enter puts it down, the arrows move it.'}</p></div>
  <div className={on(1)}><div className="show cross" aria-hidden="true">{[2, 14, 11, 3].map((l, i) => <Bit key={i} l={l} i={i} at={`2 / ${i + 1}`} />)}<Bit l={8} i={6} on at="1 / 4" /><Bit l={14} i={8} on at="3 / 4" /></div><p><b>Join the board</b>Every word has to touch one that’s already there. You can drag tiles too.</p></div>
  <div className={on(2)}><div className="show bonus" aria-hidden="true">{[['dl', '2L'], ['t3', '3L'], ['dw', '2W'], ['tw', '3W']].map(([k, t]) => <div key={k} className={'cell ' + k}><span>{t}</span></div>)}</div><p><b>Hit the bonuses</b>L boosts one letter. W boosts the whole word.</p></div>
  <div className={on(3)}><div className="show seven" aria-hidden="true">{[5, 17, 14, 18, 19, 4, 3].map((l, i) => <Bit key={i} l={l} i={i + 3} />)}</div><p><b>Use all seven</b>You get 50 extra points.</p></div>
  <div className={on(4)}><div className="show turn" aria-hidden="true"><Bit l={BLANK} i={5} /><Icon d="M4 12h16M14 6l6 6-6 6" /><div className="tl bl" style={{ '--i': 9 }}>S</div></div><p><b>Save your blanks</b>A blank is any letter, worth zero.</p></div>
  <div className={on(5)}><div className="show check" aria-hidden="true"><Bit l={14} i={3} /><Bit l={23} i={4} /><Icon d="M4.500 12.500l5 5 10-11" /><Bit l={23} i={7} /><Bit l={14} i={8} /><Icon d="M6 6l12 12M18 6 6 18" /></div><p><b>Check a word</b>OX counts, XO doesn’t. <button className="open" onClick={onWords}>Open the word list</button></p></div>
</div>{one && <div className="steps" aria-hidden="true">{[0, 1, 2, 3, 4, 5].map((i) => <i key={i} className={i === at ? 'on' : ''} />)}</div>}<div className="row"><button className="btn" onClick={next}>{one && at < 5 ? 'Next' : 'Got it'}</button></div></Sheet>;
};
// Every window leaves the way it came. The card drops away first, then whatever comes next happens
const shut = (then) => { const d = [...document.querySelectorAll('dialog[open]')].at(-1); if (!d || still) return then(); if (d.classList.contains('shut')) return; d.classList.add('shut'); setTimeout(then, 240); };
function Sheet({ title, onClose, children, wide, top, className = '', ice = TWO, onPointerMove, onPointerLeave }) {
  const ref = useRef(null), away = useRef(false); useEffect(() => { const d = ref.current; d.showModal(); return () => d.close(); }, []);
  const off = (e) => { const r = ref.current.getBoundingClientRect(); return e.target === ref.current && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom); }; // only a press that starts and ends in the dark around the card closes it
  return <dialog ref={ref} className={wide ? 'wide' : className} onPointerMove={onPointerMove} onPointerLeave={onPointerLeave} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} onPointerDown={(e) => { away.current = off(e); }} onClick={(e) => { if (away.current && off(e)) onClose(); }}><Ice plan={ice} wait={250} />{top}<div className="in"><h2>{title}</h2>{children}</div></dialog>;
}

// Leaving a game half way: your real board, tilted and alive. The tiles stir when you reach for New game, and fly off if you press it.
const Leave = ({ g, thinking, onStay, onLeave }) => {
  const [mood, setMood] = useState(''), stage = useRef(null), timer = useRef(0), [a, b] = g.scores, d = a - b; useEffect(() => () => clearTimeout(timer.current), []);
  const stay = () => { if (mood === 'bye' || mood === 'out') return; if (still) return onStay(); setMood('out'); timer.current = setTimeout(onStay, 190); };
  const leave = () => { if (mood === 'bye' || mood === 'out') return; if (still) return onLeave(); snd.rattle(); setMood('bye'); timer.current = setTimeout(onLeave, 820); };
  const level = () => { stage.current?.style.setProperty('--x', 0); stage.current?.style.setProperty('--y', 0); };
  const lean = (e) => { const s = stage.current, r = s.getBoundingClientRect(), c = e.currentTarget.getBoundingClientRect(); if (e.clientX < c.left || e.clientX > c.right || e.clientY < c.top || e.clientY > c.bottom) return level(); /* the dark area around a card also reports to it */ s.style.setProperty('--x', ((e.clientX - r.left) / r.width - 0.5).toFixed(3)); s.style.setProperty('--y', ((e.clientY - r.top) / r.height - 0.5).toFixed(3)); };
  const top = <div className="stage" ref={stage} aria-hidden="true"><div className="lean"><div className="slate">
    {Array.from(BONUS, (k, q) => k ? <u key={'b' + q} className={KIND[k]} style={{ '--r': Math.floor(q / 15), '--c': q % 15 }} /> : null)}
    {Array.from(g.board, (l, q) => { if (l < 0) return null; const r = Math.floor(q / 15), c = q % 15, n = (q * 37) % 100; return <div key={q} className={'tl' + (g.blanks[q] ? ' bl' : '')} style={{ '--r': r, '--c': c, '--d': Math.round(Math.hypot(r - 7, c - 7) * 45) + 'ms', '--fx': ((c - 7) * 0.9 + (n % 9) - 4).toFixed(1), '--fy': ((r - 7) * 0.9 + (n % 7) - 3).toFixed(1), '--fz': 60 + n * 2 + 'px', '--fr': n * 7 - 350 + 'deg', '--w': (n % 10) * 22 + 'ms' }}>{chr(l)}</div>; })}
    <Ice className="rime" plan={(w) => { const b = w / (1 + PAST * 2); return rim({ x: b * PAST, y: b * PAST, w: b, h: b, unit: b, reach: b / 2, step: 0.06, small: 0.07 }); }} wait={500} /></div></div><i className="mist" /><i className="mist two" /></div>;
  return <Sheet title={d > 0 ? 'Quit while ahead?' : d < 0 ? 'Giving up already?' : 'Start over?'} className={'leave ' + mood} ice={TOP} onClose={stay} onPointerMove={touch || still ? undefined : lean} onPointerLeave={level} top={top}>
    <div className="duel"><div><span>You</span><b>{a}</b></div><div><span>Subzero</span><b>{b}</b></div></div><div className="tug" aria-hidden="true"><i style={{ '--k': a + b ? Math.max(0.04, Math.min(0.96, a / (a + b))) : 0.5 }} /></div>
    <p>{thinking ? 'Subzero is still thinking.' : g.bag.length ? `${d ? (d > 0 ? `You’re ${d} ahead` : `You’re ${-d} behind`) : 'It’s level'}, with ${g.bag.length} ${g.bag.length > 1 ? 'tiles' : 'tile'} left to draw.` : 'The bag is empty. You’re nearly done.'}</p>
    <div className="row"><button className="btn" onPointerEnter={() => setMood((m) => m || 'stir')} onPointerLeave={() => setMood((m) => (m === 'stir' ? '' : m))} onClick={leave}>New game</button><button className="btn soft" onClick={stay}>Keep playing</button></div></Sheet>;
};
// Counts down by itself, so the board is not redrawn every second
function HintButton({ T, again, off, spot, onClick }) {
  const read = () => Math.max(0, Math.ceil((T.until - Date.now()) / 1000)), [, tick] = useState(0), s = read(), left = HINTS - T.hints, wait = s > 0 && left > 0 && (!again || off);
  useEffect(() => { if (!read()) return; const id = setInterval(() => { tick((n) => n + 1); if (!read()) clearInterval(id); }, 250); return () => clearInterval(id); }, [T.until]);
  const says = again ? 'Show this hint again' : !left ? `You’ve used all ${HINTS} hints` : wait ? `Next hint in ${s} ${s > 1 ? 'seconds' : 'second'}` : `${spot ? 'Show a word through this spot' : 'Show the best word'}. ${left} left`;
  return <button className="hint" disabled={off || (!again && (!left || s > 0))} data-tip={says} aria-label={says} onClick={onClick}>{wait && <i key={T.until} aria-hidden="true" style={{ animationDuration: COOL + 'ms', animationDelay: T.until - COOL - Date.now() + 'ms' }} />}<Icon d={I.hint} /><span>{wait ? `${s}s` : <>Hint{!again && <b>{left}</b>}</>}</span></button>;
}
const Icon = ({ d }) => <svg className="ic" viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;
const I = { share: 'M12 15V3.800M7.800 7.800 12 3.600l4.200 4.200M7 11H5.500v9.500h13V11H17', book: 'M12 6.500C10 5 7 4.500 3.500 4.700v13.600c3.500-.200 6.500.300 8.500 1.800 2-1.500 5-2 8.500-1.800V4.700C17 4.500 14 5 12 6.500zM12 6.500v13.600', hint: 'M9.500 18.500h5M10.500 21.500h3M8.700 15.300A6.500 6.500 0 1 1 15.300 15.300c-.500.400-.800 1-.800 1.600h-5c0-.600-.300-1.200-.800-1.600z', help: 'M9 9.300a3 3 0 1 1 4.300 2.700c-.900.450-1.300 1-1.300 2v.300M12 17.400v.100M12 21.500a9.500 9.500 0 1 0 0-19 9.500 9.500 0 0 0 0 19z', plus: 'M12 5v14M5 12h14', on: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18 6.500a7.500 7.500 0 0 1 0 11', off: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5m0-5-5 5', mix: 'M4 7h3.500c5 0 5 10 10 10H20m-3-3 3 3-3 3M4 17h3.500c1.700 0 2.800-1.100 3.700-2.600M20 7h-2.500c-1.700 0-2.800 1.100-3.700 2.600M17 4l3 3-3 3', back: 'M12 4v11m-4.500-4.500L12 15l4.500-4.500M5 20h14', swap: 'M7 4 3.500 7.500 7 11M3.500 7.500H17M17 13l3.500 3.500L17 20m3.500-3.500H7', pass: 'M6 5l8 7-8 7M18 5v14' };

// One game, one tab: the newest tab has it, so a second one can't be used to take moves back or get extra hints
function useElsewhere() {
  const [moved, setMoved] = useState(false);
  useEffect(() => { if (!window.BroadcastChannel) return; const c = new BroadcastChannel('subzero-game'), me = Math.random(); c.onmessage = (e) => { if (e.data !== me) setMoved(true); }; c.postMessage(me); return () => c.close(); }, []);
  return moved;
}
export function App() {
  const [T, setT] = useState(() => restore() || deal(0, lastList().id)), { g } = T, words = listOf(T.list), moved = useElsewhere();
  const [down, setDown] = useState([]); // your tiles on the board, not played yet: { id, t, q, l }
  const [cur, setCur] = useState(null), [pick, setPick] = useState(null), [swap, setSwap] = useState(null), [ask, setAsk] = useState(null), [verdict, setVerdict] = useState(null);
  const [ready, setReady] = useState({ k: 0, up: false, bad: '' }), [thinking, setThinking] = useState(false), [seenEnd, setSeenEnd] = useState(false), [showEnd, setShowEnd] = useState(false), [looks, setLooks] = useState(null), [miss, setMiss] = useState(''), [hint, setHint] = useState(null), [sound, setSoundOn] = useState(snd.soundOn);
  const [picking, setPicking] = useState(() => (T.turns && REFRESHED ? '' : 'first')); // Play always starts at the words. A match you never quit waits behind Continue there, and only a refresh goes straight back into it. The steps: first, dealt while the match is laid out unseen, going while the ice clears off it
  const mind = useRef(null), stale = useRef(false) /* a newer version is out, and this page's files are gone */, boardEl = useRef(null), rackEl = useRef(null), drag = useRef(null), now = useRef({});
  // The word you are spelling: letters typed, or tapped on your rack and on the board. spots.of says which spelling the places belong to; at is the one it lies on now
  const [spell, setSpell_] = useState([]), [places, setPlaces] = useState({ of: null, known: false, fits: [], at: -1 }), layWord = useRef(false);
  const setSpell = (w) => { now.current.spell = w; layWord.current = false; setSpell_(w); };
  const yours = g.current === 0 && !g.over;
  const query = (type, d) => mind.current.ask(type, { ...d, bit: words.bit }); // everything about words is asked of the list this match is played with
  now.current = { picking, T, down, cur, pick, swap, ask, verdict, yours, thinking, spell, places };

  const wake = useCallback(() => { if (stale.current) return location.reload(); mind.current?.stop(); setReady({ k: 0, up: false, bad: '' }); const m = (mind.current = openMind(({ k, weak }) => setReady((r) => ({ ...r, k, weak })), setLooks)); m.up.then((r) => { if (mind.current === m) setReady({ k: 100, up: true, bad: '', ...r }); }, (e) => { if (mind.current !== m) return; stale.current = /: 4\d\d$/.test(e.message); setReady({ k: 0, up: false, bad: stale.current ? 'There’s a newer Subzero.' : 'Subzero didn’t load.' }); }); }, []);
  useEffect(() => { wake(); return () => mind.current?.stop(); }, [wake]);
  useEffect(() => { if (!moved) save(T); }, [T]);
  useEffect(() => { if (moved) mind.current?.stop(); }, [moved]);
  const low = g.bag.length < 8; useEffect(() => { if (low) new Image().src = '/still/frost-sheet.webp'; }, [low]); // ready before the last word
  useEffect(() => { if (!g.over) { setShowEnd(false); return; } const id = setTimeout(() => setShowEnd(true), g.scores[1] > g.scores[0] && !still ? 2700 : 1700); return () => clearTimeout(id); }, [g.over]); // let the last word land first

  // Subzero's turn
  useEffect(() => {
    if (g.over || g.current !== 1 || !ready.up || moved || picking) return; let gone = false; setThinking(true); setLooks(null); const t0 = performance.now();
    const { board, blanks, scores, current, turn, passes, passed } = g, d = { board, blanks, scores, current, turn, passes, passed, bag: Array(g.bag.length).fill(0), racks: [Array(g.racks[0].length).fill(0), g.racks[1]] };
    query('think', d).then(async ({ move }) => { const left = 1900 - (performance.now() - t0); if (left > 0) await new Promise((r) => setTimeout(r, left)); if (gone) return; setThinking(false); setDown((o) => { const n = play(now.current.T, move); return o.filter((x) => n.g.board[x.q] < 0); }); setT((t) => play(t, move)); }, () => { if (!gone) { setThinking(false); setReady({ k: 0, up: false, bad: 'Subzero stopped.' }); } });
    return () => { gone = true; setThinking(false); setLooks(null); };
  }, [T.key, g, ready.up, moved, !picking]);

  const want = useRef(0); // Enter pressed before the word on the board has been checked
  // check your word as you build it
  useEffect(() => { let gone = false; if (!down.length) { setVerdict(null); return; } query('judge', { board: g.board, blanks: g.blanks, tiles: down.map((x) => ({ q: x.q, l: x.l, b: x.t === BLANK })) }).then((v) => { if (!gone) setVerdict({ ...v, of: down }); }, () => {}); return () => { gone = true; }; }, [down, g, ready.bad]);
  useEffect(() => { if (want.current && verdict?.of === down && want.current === down.length) go(); }, [verdict, down]);

  const rack = T.tiles.filter((x) => !down.some((d) => d.id === x.id)), full = (q) => g.board[q] >= 0 || now.current.down.some((d) => d.q === q);
  // every tile glides from where it was to where it is now: rack to board, board to rack, or along the rack
  const spots = useRef(new Map()), runs = useRef(new WeakMap());
  useLayoutEffect(() => {
    if (still) return; const next = new Map(), at = (el) => { const b = el.getBoundingClientRect(); return { left: b.left + scrollX, top: b.top + scrollY, width: b.width }; };
    for (const el of [...rackEl.current.children, ...boardEl.current.querySelectorAll('[data-tid]')]) {
      const id = +(el.dataset.id || el.dataset.tid), old = runs.current.get(el); if (el.classList.contains('flip')) { next.set(id, at(el)); continue; } const busy = old?.playState === 'running'; if (busy && el.dataset.tid && spots.current.has(id)) { next.set(id, spots.current.get(id)); continue; }
      const seen = busy ? at(el) : null; if (busy) old.cancel(); const to = at(el), from = seen || spots.current.get(id); next.set(id, to); if (!from) continue; const x = from.left - to.left, y = from.top - to.top; if (Math.hypot(x, y) < 12) continue;
      el.style.animation = 'none'; const k = from.width / to.width, far = Math.min(340, 190 + Math.hypot(x, y) * 0.35);
      runs.current.set(el, el.animate([{ transformOrigin: '0 0', transform: `translate(${x}px, ${y}px) scale(${k})`, easing: 'cubic-bezier(.3,.7,.3,1)' }, { transformOrigin: '0 0', transform: 'translate(0, 0) scale(1)', offset: 0.7 }, { transformOrigin: '0 0', transform: 'translate(0, 7%) scale(1, .93)', offset: 0.84 }, { transformOrigin: '0 0', transform: 'none' }], { duration: far }));
    }
    spots.current = next;
  }, [T.tiles, down]);
  useEffect(() => { const f = () => spots.current.clear(); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  const shake = (el) => { if (!still) el?.animate({ translate: ['0', '-6px', '6px', '-4px', '3px', '0'] }, { duration: 320 }); };
  const missT = useRef(0), refuse = (text, el = rackEl.current) => { snd.nope(); shake(el); if (text) { setMiss(text); clearTimeout(missT.current); missT.current = setTimeout(() => setMiss(''), 1700); } };
  // Subzero's word lands
  const heard = useRef(T.log.length); useEffect(() => { const x = T.log.at(-1); if (T.log.length === heard.current) return; heard.current = T.log.length; if (x?.p && T.fresh.length) { snd.foe(T.fresh.length); } }, [T.log.length]);
  // Kelvin's head follows your pointer a little
  const kel = useRef(null); useEffect(() => { // eased by hand, one small move per frame, and at rest while a tile is moving
    if (still || touch) return; let id = 0, x = 0, y = 0, tx = 0, ty = 0; const lim = (v) => Math.max(-1, Math.min(1, v)), step = () => { id = 0; x += (tx - x) * 0.09; y += (ty - y) * 0.09; const f = kel.current?.firstElementChild; if (f && !drag.current?.on) f.style.translate = `${x.toFixed(2)}px ${y.toFixed(2)}px`; if (Math.abs(tx - x) + Math.abs(ty - y) > 0.08) id = requestAnimationFrame(step); };
    const f = (e) => { if (drag.current) return; tx = lim(e.clientX / innerWidth * 2 - 1.35) * 9; ty = lim(e.clientY / innerHeight * 2 - 0.6) * 6; id ||= requestAnimationFrame(step); }; addEventListener('pointermove', f, { passive: true }); return () => { removeEventListener('pointermove', f); cancelAnimationFrame(id); }; }, []);
  // Kelvin himself, in 3D once the game is ready. Without graphics to spare, his portrait stays.
  const calm = useRef(0), ice = useRef(null), iceEl = useRef(null), [live, setLive] = useState(() => drawn() !== 'still' && !sparing()), awake = ready.up || !!ready.bad;
  const toward = (x, y) => { const k = kel.current.getBoundingClientRect(), far = k.width < 200 ? 320 : 620; return [Math.atan2(x - k.left - k.width / 2, far) * 0.44, Math.max(-0.2, Math.min(0.42, Math.atan2(y - k.top - k.height / 2, far) * 0.5))]; };
  useEffect(() => {
    if (still || !awake || !live) return; if (ready.ms > 1500) { setLive(false); return; } /* timed while loading: here every bit of the processor belongs to the game */ let gone = false; const off = () => { ice.current?.stop(); ice.current = null; if (!gone) setLive(false); };
    /* still while the board travels, and while its ice does most of its growing */ const moving = () => now.current.picking === 'dealt' || now.current.picking === 'going'; import('./kelvin3d.js').then(async ({ createKelvin }) => { while (moving()) await new Promise((r) => setTimeout(r, 150)); /* nothing heavy while the board travels */ if (gone) return; ice.current = createKelvin(iceEl.current, { busy: () => (moving() || (performance.now() < calm.current && !now.current.thinking) ? 'moving' : !!drag.current?.on || !!now.current.ask || !!now.current.picking), onLost: off, onSlow: () => { remember('still'); ice.current?.stop(true); delete iceEl.current?.dataset.on; /* he fades back to his portrait */ setTimeout(off, 700); } }); ice.current.night(isNight()); ice.current.think(now.current.thinking); }).catch(off);
    const f = (e) => { if (e.pointerType === 'mouse' && ice.current && !drag.current) { const [x, y] = toward(e.clientX, e.clientY); ice.current.face(x * 0.5, y * 0.45); } }; addEventListener('pointermove', f, { passive: true }); return () => { gone = true; removeEventListener('pointermove', f); ice.current?.stop(); ice.current = null; };
  }, [awake, live]);
  useEffect(() => onSky((v) => ice.current?.night(v)), []);
  useEffect(() => { ice.current?.think(thinking); }, [thinking]);
  useEffect(() => { if (!thinking || !looks?.length || !ice.current) return; const b = boardEl.current.getBoundingClientRect(), u = b.width / 15; ice.current.weigh(looks.map((sq) => { const q = sq[sq.length >> 1]; return toward(b.left + (q % 15 + 0.5) * u, b.top + (Math.floor(q / 15) + 0.5) * u); })); }, [thinking, looks]);
  const setOrder = (tiles) => setT((t) => ({ ...t, tiles }));
  // Spell the whole word and the board lights up every place it can go. Enter or a tap puts it there, and it can be moved from place to place before you play it
  const unlay = () => { if (now.current.places.at >= 0) { now.current.down = []; setDown([]); setPlaces((p) => ({ ...p, at: -1 })); } };
  const layAt = (k) => {
    const { places: p, spell: w } = now.current, f = p.fits[k]; if (!f) return; const used = new Set(), mine = now.current.T.tiles, out = f.tiles.map((x) => { const own = w[x.i].id, t = mine.find((y) => y.id === own && !used.has(y.id) && (y.t === BLANK) === x.b) || mine.find((y) => !used.has(y.id) && y.t === (x.b ? BLANK : x.l)); used.add(t.id); return { id: t.id, t: t.t, q: x.q, l: x.l }; });
    want.current = 0; setMiss(''); setCur(null); setPick(null); snd.tap(out.length); now.current.down = out; setDown(out); setPlaces({ ...p, at: k });
  };
  const layNext = (by) => { const { places: p, spell: w } = now.current; if (p.of !== w) { layWord.current = true; return; } if (!p.fits.length) { const word = w.map((x) => chr(x.l)).join(''); refuse(w.length < 2 ? 'Spell at least two letters.' : p.known ? `There’s no place for ${word}.` : `${word} isn’t on this word list.`, boardEl.current); return; } layAt(p.at < 0 ? (by < 0 ? p.fits.length - 1 : 0) : (p.at + by + p.fits.length) % p.fits.length); };
  const addLetter = (x) => { unlay(); setMiss(''); setCur(null); setPick(null); snd.tap(now.current.spell.length); setSpell([...now.current.spell, x]); };
  const tapTile = (tile) => {
    const { spell: w, down: d, places: p } = now.current; if (d.length && p.at < 0) { snd.lift(); setPick((o) => (o === tile.id ? null : tile.id)); return; } // tiles placed by hand: carry on by hand
    if (w.some((x) => x.id === tile.id)) { unlay(); snd.lift(); setSpell(w.filter((x) => x.id !== tile.id)); return; }
    if (tile.t === BLANK) { setAsk({ kind: 'blank', tile }); return; } addLetter({ l: tile.t, id: tile.id, own: true });
  };
  useEffect(() => { let gone = false; if (!spell.length) { setPlaces((p) => (p.of ? { of: null, known: false, fits: [], at: -1 } : p)); return; } query('fit', { board: g.board, blanks: g.blanks, rack: g.racks[0], word: spell }).then((r) => { if (!gone) setPlaces({ ...r, of: spell, at: -1 }); }, () => {}); return () => { gone = true; }; }, [spell, g, ready.bad]);
  useEffect(() => { if (now.current.places.at >= 0) { setDown([]); setPlaces((p) => ({ ...p, at: -1 })); } }, [g]);
  useEffect(() => { if (layWord.current && places.of === spell) { layWord.current = false; layNext(1); } }, [places]);
  const recall = () => { setSpell([]); want.current = 0; if (now.current.down.length) snd.rattle(); setDown([]); setCur(null); setPick(null); };
  // onto an empty square, or onto a tile you have just placed: then the two trade places (or that one goes back to the rack, where this one was)
  const put = (tile, q) => {
    if (g.board[q] >= 0) return; setSpell([]); if (tile.t === BLANK && tile.l === undefined) { setAsk({ kind: 'blank', tile, q }); return; }
    const all = now.current.down, from = all.find((d) => d.id === tile.id), other = all.find((d) => d.q === q && d.id !== tile.id); setMiss(''); snd.tap(all.length);
    setDown((o) => [...o.filter((d) => d.id !== tile.id && d.id !== other?.id), ...(other && from ? [{ ...other, q: from.q }] : []), { id: tile.id, t: tile.t, q, l: tile.l ?? tile.t }]); setPick(null);
    if (other && !from) setT((t) => ({ ...t, tiles: t.tiles.map((x) => (x.id === tile.id ? t.tiles.find((y) => y.id === other.id) : x.id === other.id ? t.tiles.find((y) => y.id === tile.id) : x)) }));
  };
  const lift = (id) => { snd.lift(); setDown((o) => o.filter((d) => d.id !== id)); };
  // The arrow on a square points one of four ways: 0 right, 1 down, 2 left, 3 up. Right and down, your word starts there. Left and up, it ends there: you still type it in order, and it makes room for itself backwards
  const walk = (q, dir, open) => { for (let x = q + WAYS[dir]; ; x += WAYS[dir]) { if (x < 0 || x > 224 || (dir % 2 === 0 && Math.floor(x / 15) !== Math.floor(q / 15))) return null; if (open(x)) return x; } }, step = (q, dir) => walk(q, dir, (x) => !full(x));
  const back = (cur, run) => { // lays the run so that it ends where it was started; null when it has no more room
    const { dir, end } = cur, ids = new Set(run.map((x) => x.id)), rest = now.current.down.filter((d) => !ids.has(d.id)), open = (x) => g.board[x] < 0 && !rest.some((d) => d.q === x), qs = []; let q = open(end) ? end : walk(end, dir, open); while (q !== null && qs.length < run.length) { qs.unshift(q); q = walk(q, dir, open); }
    return qs.length < run.length ? null : { down: [...rest, ...run.map((x, i) => ({ ...x, q: qs[i] }))], cur: { dir, end, run: run.map((x) => x.id), q: q ?? end } };
  };
  const setBoth = (d, c) => { now.current.down = d; now.current.cur = c; setDown(d); setCur(c); };
  const type = (tile, l) => {
    const { cur: c, down: d } = now.current; let { q } = c; const x = { id: tile.id, t: tile.t, l }; setMiss(''); setPick(null);
    if (c.dir > 1) { const at = { dir: c.dir, end: c.end ?? q }, to = back(at, [...(c.run || []).map((id) => d.find((y) => y.id === id)).filter(Boolean), x]); if (!to) return refuse('No room that way.', boardEl.current); snd.tap(d.length); return setBoth(to.down, to.cur); }
    if (full(q)) q = step(q, c.dir); if (q === null) return; snd.tap(d.length); const all = [...d, { ...x, q }]; now.current.down = all; setBoth(all, { q: step(q, c.dir) ?? q, dir: c.dir });
  };
  const go = () => { const { verdict: v, down: d, yours: y } = now.current; if (!y) return; if (d.length && v?.of !== d) { want.current = d.length; return; } want.current = 0; if (!v?.ok) { if (d.length) refuse('', boardEl.current); return; } snd.word(d.length, Math.min(d.length, now.current.T.g.bag.length)); setSpell([]); setT((t) => play(t, v.move, d.map((x) => x.id))); setDown([]); setCur(null); setPick(null); };
  const doSwap = () => { const ids = [...swap], w = T.tiles.filter((x) => swap.has(x.id)).map((x) => x.t); setSwap(null); setT((t) => play(t, { s: 0, r: -1, c: -1, h: false, w, p: 0, b: 0 }, ids)); };
  const off = () => setAsk(null);
  // A new game means the old one is gone, from the table and from what is saved, before you even pick your words. Leave now and come back, and you pick again
  const again = () => { setAsk(null); recall(); setSwap(null); setSeenEnd(false); setShowEnd(false); setT((t) => (t.turns ? deal(1 - t.first, t.list) : t)); setPicking('first'); };
  useEffect(() => { const f = (e) => { const s = now.current; if (!e.persisted || s.picking || !s.T.turns) return; if (s.T.g.over) return comeBack.current(); setAsk(null); setPicking('first'); }; addEventListener('pageshow', f); return () => removeEventListener('pageshow', f); }, []); // the browser's back button can bring the page back exactly as it was left
  const comeBack = useRef(); comeBack.current = again;
  const dealt = (list) => { recall(); setSwap(null); setSeenEnd(false); setShowEnd(false); setT((t) => deal(t.turns ? 1 - t.first : t.first, list)); setPicking('dealt'); };
  // Mark an empty square, or tap a letter already on the board, and the hint is a word that goes through it
  const here = !yours || swap ? null : spell.length ? (spell.every((x) => x.id === undefined && x.q !== undefined) ? { qs: spell.map((x) => x.q) } : null) : cur && !full(cur.q) && (!down.length || down === hint?.lay) ? { qs: [cur.q], h: cur.dir % 2 === 0, end: cur.dir > 1 } : null, spotKey = here && here.qs.join() + '/' + here.h + here.end;
  const paid = T.tip?.turn === T.turns ? T.tip.m : null, tip = paid && (!here || T.tip.of === spotKey) ? paid : null; // this turn's hint, already paid for
  // One tap: the best word goes straight onto the board, named and scored, for you to play or clear
  const lay = (h) => { setSpell([]); want.current = 0; setCur(null); setPick(null); setMiss(''); snd.hint(h.lay.length); setDown(h.lay); setHint(h); };
  const show = (m, before = '') => {
    const ids = new Set(), tiles = []; m.w.forEach((l, i) => { const q = (m.r + (m.h ? 0 : i)) * 15 + m.c + (m.h ? i : 0); if (g.board[q] >= 0) return; const need = (m.b >> i) & 1 ? BLANK : l, x = now.current.T.tiles.find((y) => y.t === need && !ids.has(y.id)); if (x) { ids.add(x.id); tiles.push({ id: x.id, t: x.t, q, l }); } });
    lay({ lay: tiles, msg: `${before}${tiles.length === 7 ? 'Bingo! ' : ''}Try ${m.w.map(chr).join('')}, for ${m.s}.` });
  };
  const help = () => {
    if (!yours || hint?.wait) return; if (tip) { show(tip); return; } if (T.hints >= HINTS || Date.now() < T.until) return; const turn = T.turns, key = T.key; setHint({ wait: true, msg: here ? 'Finding a word through there' : 'Finding your best word' });
    // Subzero may prefer to swap; then it is asked again as if the bag were too low for that, because a hint should be a word
    const { board, blanks, scores, turn: t, passes, passed } = g, think = (n, through) => query('think', { through, board, blanks, scores, current: 0, turn: t, passes, passed, bag: Array(n).fill(0), racks: [g.racks[0], Array(g.racks[1].length).fill(0)] });
    const t0 = performance.now(); (here ? think(g.bag.length, here).then((a) => (a.move || here.h === undefined ? a : think(g.bag.length, { qs: here.qs }).then((o) => ({ ...o, turned: here.end ? 'No word ends there. ' : 'No word starts there. ' })))) /* the way the arrow points if it can, else any word through that square */ : think(g.bag.length).then((a) => (a.move?.r >= 0 || g.bag.length < 7 ? a : think(6)))).then((a) => new Promise((r) => setTimeout(() => r(a), still ? 0 : Math.max(0, 420 - performance.now() + t0)))).then(({ move: m, turned }) => {
      const n = now.current.T; if (n.turns !== turn || n.key !== key) return; if (now.current.swap || now.current.ask) { setHint(null); return; } if (here && !m) { setHint({ msg: 'None of your words fit there. No hint used.' }); return; } if (!m || m.r < 0) { setHint({ msg: g.bag.length < 7 ? 'No word fits here. You’ll have to pass.' : 'No word fits here. Try a swap.' }); return; }
      setT((t) => spend(t, m, spotKey)); show(m, turned);
    }, () => setHint(null));
  };
  useEffect(() => setHint(null), [T.turns, T.key]); useEffect(() => setHint((h) => (h && !h.lay && !h.wait ? null : h)), [cur, spell]);
  const shuffle = () => { const a = T.tiles.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } snd.rattle(); setOrder(a); };

  // keyboard: click a square, type, press Enter
  useEffect(() => {
    const on = (e) => {
      const s = now.current; if (s.ask || s.picking || e.ctrlKey || e.metaKey || e.altKey || s.T.g.over) return; const k = e.key, btn = e.target.closest?.('button, a');
      if (k === 'Escape') { if (s.swap) setSwap(null); else recall(); return; } if (s.swap) return;
      if (k === 'Enter') { if (btn && !(s.spell.length && btn.closest('.rack, .board'))) return; e.preventDefault(); if (s.spell.length && s.places.at < 0) layNext(1); else go(); return; } if (k === ' ' && !btn && s.cur) { e.preventDefault(); setCur({ q: s.cur.q, dir: (s.cur.dir + 1) % 4 }); return; }
      const mv = { ArrowLeft: [-1, 1], ArrowRight: [1, 1], ArrowUp: [-15, 0], ArrowDown: [15, 0] }[k];
      if (mv && s.spell.length) { e.preventDefault(); layNext(mv[0] > 0 ? 1 : -1); return; }
      if (mv) { e.preventDefault(); if (!s.cur) { setCur({ q: 112, dir: 0 }); return; } const x = s.cur.q + mv[0]; if (x >= 0 && x < 225 && (!mv[1] || Math.floor(x / 15) === Math.floor(s.cur.q / 15))) setCur({ q: x, dir: s.cur.dir }); return; }
      if (k === 'Backspace') { e.preventDefault(); if (s.spell.length) { unlay(); snd.lift(); setSpell(s.spell.slice(0, -1)); return; } const d = s.down.at(-1); if (d && s.cur?.run?.includes(d.id)) { snd.lift(); now.current.down = s.down.filter((y) => y.id !== d.id); const to = back(s.cur, s.cur.run.filter((id) => id !== d.id).map((id) => s.down.find((y) => y.id === id)).filter(Boolean)); setBoth(to.down, to.cur); } else if (d) { lift(d.id); setCur({ q: d.q, dir: s.cur?.dir ?? 0 }); } return; }
      if (/^[a-z]$/i.test(k) && !s.cur && !btn?.closest('dialog')) { // just type the word
        if (s.down.length && s.places.at < 0) recall(); const l = ord(k.toUpperCase()), w = now.current.spell, tile = s.T.tiles.find((x) => x.t === l && !w.some((y) => y.id === x.id)); if (w.length < 15) addLetter({ l, id: tile?.id }); return;
      }
      if (/^[a-z]$/i.test(k) && s.cur) { const free = s.T.tiles.filter((x) => !s.down.some((d) => d.id === x.id)), l = ord(k.toUpperCase()), tile = free.find((x) => x.t === l) || free.find((x) => x.t === BLANK); if (!tile) { refuse(`No ${k.toUpperCase()} on your rack.`); return; } type(tile, l); }
    };
    addEventListener('keydown', on); return () => removeEventListener('keydown', on);
  });

  // drag a tile, or tap it and then tap a square
  // The moving tile is a copy that never goes through React: it is placed straight from the pointer, once per frame, and only ever moves as one layer.
  // Squares are smaller than a fingertip on a phone. A tile that comes down on a taken square goes to the nearest free one beside it, and never knocks a letter back to your rack.
  // Two tiles still trade places when both are on the board and one is dropped squarely on the other. A mouse is exact, so there it is always taken at its word.
  const aim = (X, Y, q) => {
    const { lift, from, tile } = drag.current, own = now.current.down.find((t) => t.q === q); if (!lift || own?.id === tile.id || !full(q)) return q; const far = (n) => Math.hypot(X - (n % 15) - 0.5, Y - Math.floor(n / 15) - 0.5); if (own && from === 'board' && far(q) < 0.3) return q;
    const c = q % 15, free = [c > 0 && q - 1, c < 14 && q + 1, q > 14 && q - 15, q < 210 && q + 15].filter((n) => n !== false && (!full(n) || now.current.down.some((t) => t.q === n && t.id === tile.id))).sort((m, n) => far(m) - far(n))[0]; return free === undefined || (!own && far(free) > 0.9) ? (own ? -1 : q) : free;
  };
  const spot = (x, y) => { const { box: r } = drag.current, pad = r.width * 0.012, near = (v) => (v > -0.7 && v < 15.7 ? Math.max(0, Math.min(14, Math.floor(v))) : -1), X = ((x - r.left - pad) / (r.width - 2 * pad)) * 15, Y = ((y - r.top - pad) / (r.height - 2 * pad)) * 15, c = near(X), w = near(Y); return c >= 0 && w >= 0 ? aim(X, Y, w * 15 + c) : -1; }; // a tile held by its edge can hang a little over the side and still reach the outer squares
  const grab = (e, tile, from) => { if (e.button || swap || g.over || drag.current) return; drag.current = { tile, from, src: e.currentTarget, x: e.clientX, y: e.clientY, cx: e.clientX, cy: e.clientY, id: e.pointerId, lift: e.pointerType === 'touch' ? 46 : 0, on: false, q: -1 }; e.preventDefault(); };
  const begin = (d) => {
    const skin = d.from === 'board' ? boardEl.current.querySelector(`[data-tid="${d.tile.id}"]`) : d.src.firstElementChild; if (!skin) return false; const b = skin.getBoundingClientRect(), el = document.createElement('div');
    el.className = 'ghost tl' + (d.tile.t === BLANK ? ' bl' : ''); el.innerHTML = skin.innerHTML; el.style.cssText = `width:${b.width}px;height:${b.width}px;font-size:${getComputedStyle(skin).fontSize}`; document.body.append(el);
    Object.assign(d, { on: true, el, w: b.width, gx: d.x - b.left - b.width / 2, gy: d.y - b.top - b.width / 2, up: 0, tilt: 0, k: 1, lx: d.cx, box: boardEl.current.getBoundingClientRect(), shelf: rackEl.current.getBoundingClientRect().top, slot: rackEl.current.firstElementChild?.getBoundingClientRect().width || b.width }); d.src.classList.add('gone'); boardEl.current.classList.add('dragging'); snd.lift();
    const frame = () => { if (drag.current !== d) return; place(d); d.raf = requestAnimationFrame(frame); }; frame(); return true;
  };
  const place = (d) => {
    const t = performance.now(), n = Math.min(12, (t - (d.at || t - 16.7)) / 16.7), ease = (k) => 1 - (1 - k) ** n; d.at = t; // by the clock, not by the frame: on a slow phone the tile must be where you see it just as soon
    const over = d.q >= 0, want = over ? (d.box.width / 15 / d.w) * 1.16 : (d.slot / d.w) * 1.06; d.k += (want - d.k) * ease(0.24); d.up += (d.lift - d.up) * ease(0.3); d.tilt += ((still ? 0 : Math.max(-13, Math.min(13, (d.cx - d.lx) * 0.9))) - d.tilt) * ease(0.22); d.lx = d.cx;
    d.px = d.cx - d.gx * d.k; d.py = d.cy - d.gy * d.k - d.up; d.el.style.transform = `translate3d(${d.px - d.w / 2}px, ${d.py - d.w / 2}px, 0) rotate(${d.tilt.toFixed(2)}deg) scale(${d.k.toFixed(3)})`;
    const q = d.lift && d.from === 'rack' && d.cy > d.shelf ? -1 : spot(d.px, d.py); /* the tile floats above your finger: while the finger is still on the rack you are sorting, not placing */ if (q !== d.q) { const cell = (n) => boardEl.current.querySelector(`.cell[data-q="${n}"]`); /* by its own number: other layers share the board */ if (d.q >= 0) cell(d.q)?.classList.remove('over'); d.q = q; if (q >= 0 && g.board[q] < 0) cell(q)?.classList.add('over'); }
  };
  const drop = (d) => { cancelAnimationFrame(d.raf); boardEl.current?.querySelector('.over')?.classList.remove('over'); boardEl.current?.classList.remove('dragging'); d.src.classList.remove('gone'); d.el?.remove(); };
  useEffect(() => {
    const move = (e) => { const d = drag.current; if (!d || e.pointerId !== d.id) return; d.cx = e.clientX; d.cy = e.clientY; if (d.on || Math.hypot(d.cx - d.x, d.cy - d.y) < (d.lift ? 8 : 4)) return; if (!begin(d)) { drag.current = null; return; } if (now.current.pick) setPick(null); if (now.current.cur) setCur(null); };
    const end = (e) => {
      const d = drag.current; if (!d || e.pointerId !== d.id) return; if (d.on && e.type !== 'pointercancel') { d.cx = e.clientX; d.cy = e.clientY; place(d); } drag.current = null; if (d.on) drop(d); if (e.type === 'pointercancel') return;
      if (!d.on) { if (d.from === 'board') { const p = now.current.places; if (p.at >= 0) { const c = p.fits.map((f, i) => (f.tiles.some((x) => x.q === d.tile.q) ? i : -1)).filter((i) => i >= 0); if (c.length > 1) layAt(c[(c.indexOf(p.at) + 1) % c.length]); else { snd.lift(); unlay(); } return; } const held = T.tiles.find((x) => x.id === now.current.pick), at = now.current.down.find((x) => x.id === d.tile.id); if (held && at) put(held, at.q); else lift(d.tile.id); } else { const c = now.current.cur; if (c && (!full(c.q) || c.run) && !touch && !now.current.spell.length) { if (d.tile.t === BLANK) setAsk({ kind: 'blank', tile: d.tile, run: true }); else type(d.tile, d.tile.t); } else tapTile(d.tile); } return; }
      if (now.current.spell.length) setSpell([]); // dragged: from here on it is by hand
      const w = d.w * d.k; spots.current.set(d.tile.id, { left: d.px - w / 2 + scrollX, top: d.py - w / 2 + scrollY, width: w }); setT((t) => ({ ...t, tiles: t.tiles.slice() })); if (d.from === 'board') setDown((o) => o.slice()); // glide from the hand to wherever it lands
      if (d.q >= 0) { if (g.board[d.q] < 0) put(d.tile, d.q); return; }
      if (d.from === 'board') lift(d.tile.id); const slots = [...rackEl.current.children], r = rackEl.current.getBoundingClientRect(); if ((d.lift ? d.cy < r.top - 12 : d.py < r.top - 40) || d.py > r.bottom + 60) return; const k = slots.findIndex((s) => { const b = s.getBoundingClientRect(); return d.px < b.left + b.width / 2; });
      const ids = slots.map((s) => +s.dataset.id), mark = k < 0 ? null : ids[k]; if (mark === d.tile.id) return; const list = now.current.T.tiles, rest = list.filter((x) => x.id !== d.tile.id), me = list.find((x) => x.id === d.tile.id), i = mark === null ? rest.length : rest.findIndex((x) => x.id === mark); if (!me) return; rest.splice(i < 0 ? rest.length : i, 0, me); if (d.from === 'rack') snd.tap(); setOrder(rest);
    };
    addEventListener('pointermove', move, { passive: true }); addEventListener('pointerup', end); addEventListener('pointercancel', end); return () => { removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); };
  });
  useEffect(() => () => { const d = drag.current; drag.current = null; if (d?.on) d.el.remove(); }, []);
  const tapBoard = (e) => { const c = e.target.closest('.cell'); if (!c || g.over || swap) return; const q = +c.dataset.q, w = spell;
    if (g.board[q] >= 0 && !pick && !cur && (!down.length || places.at >= 0)) { if (w.some((x) => x.q === q)) { unlay(); snd.lift(); setSpell(w.filter((x) => x.q !== q)); } else addLetter({ l: g.board[q], q }); return; } // a letter already on the board can be part of the word
    if (w.length) {
      const on = places.fits.map((f, i) => (f.tiles.some((x) => x.q === q) ? i : -1)).filter((i) => i >= 0).sort((x, y) => (places.fits[y].tiles[0].q === q) - (places.fits[x].tiles[0].q === q)); if (on.length) { layAt(on[(on.indexOf(places.at) + 1) % on.length]); return; }
      if (w.length === 1 && w[0].own && !full(q)) { const t = T.tiles.find((x) => x.id === w[0].id); put(w[0].b ? { ...t, l: w[0].l } : t, q); return; } if (places.of === w && places.fits.length) refuse('Tap one of the lit squares.', boardEl.current); else layNext(1); return;
    } if (pick) { const t = T.tiles.find((x) => x.id === pick); if (t && !full(q)) put(t, q); return; } if (full(q)) return; setCur((o) => (o?.q === q ? { q, dir: (o.dir + 1) % 4 } : { q, dir: o?.dir ?? 0 })); };

  const cells = useMemo(() => { const lit = new Set(places.fits.flatMap((f) => f.tiles.map((x) => x.q))), read = new Set(spell.map((x) => x.q)), at = new Map(down.map((d) => [d.q, d])), fresh = new Map(T.fresh.map((q, i) => [q, i])); return Array.from({ length: 225 }, (_, q) => { const d = at.get(q); return { q, fit: !d && lit.has(q), read: read.has(q), l: d ? d.l : g.board[q], blank: d ? d.t === BLANK : !!g.blanks[q], mine: !!d, tid: d?.id, flip: d && down === hint?.lay ? down.indexOf(d) + 1 : 0, fresh: !d && fresh.has(q) ? (T.log.at(-1)?.p ? 'land' : 'hop') + (T.log.at(-1)?.all ? ' seven' : '') : '', n: fresh.get(q) ?? 0 }; }); }, [g, down, T.fresh, hint, places, spell]);
  const [a, b] = g.scores, unseen = g.bag.length, canSwap = unseen >= 7, won = a > b ? 1 : a < b ? -1 : 0;
  const loading = !ready.up && !ready.bad ? ready.k >= 100 ? 'Subzero is waking up' : ready.weak ? `Weak connection, still loading, ${ready.k}%` : `Subzero is loading, ${ready.k}%` : '';
  const line = miss && !g.over ? miss : hint && yours && !swap && (hint.wait || (hint.lay ? down === hint.lay : !down.length)) ? hint.msg : g.over ? (won > 0 ? 'You won this one.' : won < 0 ? 'Subzero won this one.' : 'It’s a tie.') : ready.bad ? ready.bad : swap ? 'Tap the tiles you want to swap.' : !yours ? loading || (looks?.length ? `Subzero is weighing ${looks.length} ${looks.length > 1 ? 'plays' : 'play'}` : 'Subzero is reading the board') : verdict?.why ? verdict.why : verdict?.ok ? (down.length === 7 ? 'Bingo! All seven tiles, 50 extra.' : verdict.words.length > 1 ? `Makes ${verdict.words.join(', ').replace(/, ([^,]*)$/, ' and $1')}.` : 'Good word.') : down.length ? '' : pick ? 'Now tap a square.' : here && here.h !== undefined && ready.up && T.hints < HINTS ? `Hint finds a word ${here.h ? 'across' : 'down'}, ${here.end ? 'ending' : 'starting'} here.` : !T.turns ? (touch ? 'You start. Tap tiles to spell.' : 'You start. Type a word.') : loading || 'Your turn.';
  const them = !g.over && g.current === 1 ? (ready.up ? 'Thinking' : 'Loading') : '';
  const bothOut = T.last, spelling = spell.length > 0 && !miss && !(hint && !hint.lay) && !swap && !g.over, nFit = places.of === spell ? places.fits.length : 0;
  const note = spell.length === 1 && here && ready.up && T.hints < HINTS ? 'Hint can use it' : spell.length < 2 || places.of !== spell ? '' : places.at >= 0 ? (nFit > 1 ? `${places.at + 1} of ${nFit}` : 'Ready') : nFit ? `${nFit} ${nFit > 1 ? 'places' : 'place'}` : places.known ? 'No room for it' : 'Not a word yet';

  return <div className={'play' + (picking ? ' picking ' + picking : '')}>
    <header><h1 className="sr">Play Subzero, a free word game against an AI</h1><a className="brand" ref={cold} href="/" aria-label="Subzero, home" data-side="right" data-tip="Back to the homepage"><svg viewBox="14 10 80 82" aria-hidden="true"><path d="M61.5 29.5C57.5 21.5 48.5 18 40 18.5 29.500 19.200 22.500 25 22.500 33 22.500 51.500 60.500 43.500 60.500 61 60.500 70 52 75.500 41.500 75.500 32 75.500 24.500 71.500 21 63.500" /><ellipse cx="79" cy="77" rx="7.200" ry="9.200" /></svg><span>Subzero</span></a>
      <div className="top">{T.log.length > 0 && <button className="snap" onClick={() => setAsk({ kind: 'match' })} aria-label="Share your match"><Icon d={I.share} /></button>}<Sky /><button className="snd" aria-pressed={sound} aria-label="Sound" data-tip={sound ? 'Turn sound off' : 'Turn sound on'} data-now={sound ? 'Sound on' : 'Sound off'} onClick={() => { snd.setSound(!sound); setSoundOn(!sound); }}><Icon d={sound ? I.on : I.off} /></button><button onClick={() => setAsk({ kind: 'words' })} aria-label="Word list"><span className="lg">Word list</span><span className="sm"><Icon d={I.book} /></span></button><button className="how" onClick={() => setAsk({ kind: 'help' })} aria-label="How to play"><span className="lg">How to play</span><span className="sm"><Icon d={I.help} /></span></button><button onClick={() => (T.turns && !g.over ? setAsk({ kind: 'new' }) : again())} aria-label="New game"><span className="lg">New game</span><span className="sm"><Icon d={I.plus} /></span></button></div></header>
    <main className={g.over ? 'ended' : ''} inert={!!picking}>
      <section className={'side you' + ((g.over ? won >= 0 : yours) ? ' on' : '')} aria-label="You"><span className="who">You</span><Count v={a} /><p className="did" key={'y' + (bothOut[0]?.n ?? 0)}><strong>{bothOut[0]?.title}</strong><span>{bothOut[0]?.note}</span></p></section>
      <section className={'side them' + ((g.over ? won <= 0 : !yours) ? ' on' : '')} aria-label="Subzero"><span className="who">Subzero</span><Count v={b} />
        <p className="did" key={'t' + (bothOut[1]?.n ?? 0) + !!them}>{them ? <strong className="busy">{them}{thinking && <em aria-hidden="true"><i /><i /><i /></em>}</strong> : <><strong>{bothOut[1]?.title}</strong><span>{bothOut[1]?.note}</span></>}</p></section>
      <figure ref={kel} className={'kel' + (thinking ? ' busy' : '')}><div className="face"><img ref={unpack} decoding="sync" fetchPriority="high" src="/still/kelvin-face.webp" alt="Kelvin, the ice fighter who plays for Subzero" width="1200" height="606" draggable="false" /><i /><i /></div>{live && !still && <canvas ref={iceEl} aria-hidden="true" />}</figure>
      {T.log.length ? <div className="played"><ol className="log" aria-label="Words played, newest first">{T.log.slice().reverse().map((x, k) => <li key={T.log.length - k} className={x.p ? 'foe' : ''}><span>{x.p ? 'Subzero' : 'You'}</span><b>{x.w}</b>{x.all && <small>Bingo</small>}<em>{x.s}</em></li>)}</ol><button className="all" onClick={() => setAsk({ kind: 'match' })}>All moves and picture</button></div>
        : <p className="log start">Light squares boost a letter, dark ones the word.</p>}
      <div className="frame"><div className={'board' + (pick ? ' aim' : '')} ref={boardEl} onClick={tapBoard} role="group" aria-label="Board. Type a word, press Enter to put it down, use the arrow keys to move it, and press Enter again to play.">
        <Frost T={T} bare={picking === 'first' || picking === 'dealt'} />{/* no ice until the board has landed: then it grows out of the edges, once for every match */}
        {cells.map((c) => <Cell key={c.q} {...c} at={cur?.q === c.q && c.l < 0 && !g.over} dir={cur?.q === c.q ? cur.dir : 0} />)}
        {thinking && looks && <Looks looks={looks} />}
        {hint?.wait && <div className="seek" aria-hidden="true" />}
        {hint?.lay && down === hint.lay && <Beam lay={down} />}
        <Chill T={T} />
        {g.over && won < 0 && <Freeze />}
        <Burst T={T} />
        {verdict?.ok && down.length > 0 && <b className="chip" key={verdict.move.s} aria-hidden="true" style={{ '--r': verdict.move.r + (verdict.move.h ? 0 : verdict.move.w.length - 1), '--c': verdict.move.c + (verdict.move.h ? verdict.move.w.length - 1 : 0) }}>{verdict.move.s}</b>}
        {down.map((d) => <button key={d.id} className="hand-on" style={{ '--r': Math.floor(d.q / 15), '--c': d.q % 15 }} aria-label={`Take back ${chr(d.l)}`} onPointerDown={(e) => grab(e, { ...d }, 'board')} onClick={(e) => { e.stopPropagation(); if (e.detail === 0) lift(d.id); }} />)}
      </div></div>
      {spelling ? <div className="say spell" role="status" aria-label={`${spell.map((x) => chr(x.l)).join('')}. ${note}`}><div className="word" style={{ '--n': spell.length }}>{spell.map((x, i) => <span key={i} className={'tl' + (x.id === undefined ? ' lent' : '') + (x.b ? ' bl' : '')}>{chr(x.l)}</span>)}</div><em key={note} className={note === 'Not a word yet' ? 'soon' : ''}>{note}</em></div> : <p className={'say' + (verdict?.why || miss ? ' no' : '')}><span>{line === 'Your turn.' && T.last[1]?.title && <i>{T.last[1].title}. </i>}{line}</span>{ready.bad && !g.over && <button className="retry" onClick={wake}>Try again</button>}</p>}
      {g.over && <div className="end"><h2>{won > 0 ? `You won by ${a - b}` : won < 0 ? `Subzero won by ${b - a}` : 'It’s a tie'}</h2>{T.best && <p>Your best word was <b>{T.best.w}</b>, for {T.best.s}.</p>}</div>}
      <button className="bag" data-side="left" data-tip="See the letters still out there" onClick={() => setAsk({ kind: 'bag' })} aria-label={`${unseen} tiles left in the bag. See which letters are still out there`}><Icon d="M8 8.500 6.200 4.500h11.600L16 8.500M8 8.500h8M8 8.500c-2.700 2.300-4 5-4 7.500 0 3.200 2 4.500 8 4.500s8-1.300 8-4.500c0-2.500-1.300-5.200-4-7.500" />{unseen}</button>
      <div className={'rack' + (swap ? ' swapping' : '')} ref={rackEl} role="group" aria-label="Your tiles">{rack.map((x, i) => <button key={x.id} data-id={x.id} style={{ '--i': i }} className={'slot' + (pick === x.id || swap?.has(x.id) || (places.at < 0 && spell.some((y) => y.id === x.id)) ? ' up' : '')} aria-pressed={swap ? swap.has(x.id) : pick === x.id || spell.some((y) => y.id === x.id)} aria-label={x.t === BLANK ? 'Blank tile' : `${chr(x.t)}, ${VAL[x.t]} ${VAL[x.t] === 1 ? 'point' : 'points'}`}
        onPointerDown={(e) => grab(e, x, 'rack')} onClick={(e) => { if (swap) { setSwap((o) => { const s = new Set(o); if (!s.delete(x.id)) s.add(x.id); return s; }); } else if (e.detail === 0) tapTile(x); }}><div className="tl"><Face l={x.t} /></div></button>)}</div>
      {g.over ? <div className="acts done"><button className="btn main" onClick={again}>Play again</button><button className="btn see" onClick={() => setAsk({ kind: 'match' })}>See the match</button></div> : swap ? <><div className="tools one"><button onClick={() => setSwap(null)}>Cancel</button></div><div className="acts"><button className="btn main" disabled={!swap.size} onClick={doSwap}>{swap.size ? `Swap ${swap.size} ${swap.size > 1 ? 'tiles' : 'tile'}` : 'Swap'}</button></div></> : <>
        <div className="tools" data-hush="">{down.length || spell.length ? <button data-tip="Take your tiles back" onClick={recall}><Icon d={I.back} />Clear</button> : <button data-tip="Mix up your tiles" onClick={shuffle}><Icon d={I.mix} />Shuffle</button>}
          <HintButton T={T} again={!!tip} off={!yours || !ready.up || !!hint?.wait || (!!hint?.lay && down === hint.lay && !here)} spot={!!here} onClick={help} />
          <button disabled={!yours || !canSwap} data-tip={canSwap ? 'Trade tiles for new ones. Uses your turn' : 'Swapping needs 7 tiles in the bag'} onClick={() => { recall(); setSwap(new Set()); }}><Icon d={I.swap} />Swap</button><button data-tip="Skip this turn" disabled={!yours} onClick={() => { recall(); setAsk({ kind: 'pass' }); }}><Icon d={I.pass} />Pass</button></div>
        <div className="acts"><button className={'btn main' + (yours && verdict?.ok ? ' go' : '')} disabled={!yours || !verdict?.ok} onClick={go}>{yours && verdict?.ok ? <>Play<span className="worth">{verdict.move.s}</span></> : 'Play'}</button></div></>}
    </main>
    {picking && !moved && <Choose ask={(...a) => mind.current.ask(...a)} last={lastList().id} board={() => boardEl.current} grid={() => Array.from({ length: 225 }, (_, q) => <Cell key={q} q={q} l={-1} />)} onDeal={dealt} onLand={() => setPicking('going')} onGone={() => { calm.current = performance.now() + 1700; setPicking(''); }} onBack={T.turns && !g.over ? () => setPicking('') : undefined} />}
    <p className="sr" role="status">{picking ? '' : g.over ? (won > 0 ? 'You won' : won < 0 ? 'Subzero won' : 'A tie') + `, ${a} to ${b}.` : yours && T.last[1] ? `Subzero: ${T.last[1].title}. Your turn. ${line}` : line}</p>
    {moved && <Sheet title="Playing in another tab" onClose={() => {}}><p>Your game carried on there. Bring it back here whenever you like.</p><div className="row"><button className="btn" onClick={() => location.reload()}>Play here</button></div></Sheet>}
    {ask?.kind === 'blank' && !moved && <Sheet title="Pick a letter" onClose={() => shut(off)}><div className="abc">{Array.from({ length: 26 }, (_, l) => <button key={l} className="tl" onClick={() => { if (ask.run) type(ask.tile, l); else if (ask.q === undefined) addLetter({ l, id: ask.tile.id, own: true, b: true }); else put({ ...ask.tile, l }, ask.q); shut(off); }} style={{ '--i': l }}>{chr(l)}</button>)}</div></Sheet>}
    {ask?.kind === 'bag' && <Sheet title="Letters still out there" wide onClose={() => shut(off)}><p>{unseen ? `${unseen} in the bag, ${g.racks[1].length} with Subzero.` : 'The bag is empty, so these are all with Subzero.'}</p><div className="count">{outThere(g).map((n, l) => <div key={l} className={n ? '' : 'none'} style={{ '--i': l }}><span className="tl">{l === BLANK ? '' : chr(l)}</span>{n}</div>)}</div><div className="row"><button className="btn" onClick={() => shut(off)}>Back to the game</button></div></Sheet>}
    {ask?.kind === 'pass' && <Sheet title="Pass this turn?" onClose={() => shut(off)}><p>You score nothing and Subzero plays next.</p><div className="row"><button className="btn" onClick={() => shut(() => { setAsk(null); setT((t) => play(t, null)); })}>Pass</button><button className="btn soft" onClick={() => shut(off)}>Keep playing</button></div></Sheet>}
    {ask?.kind === 'new' && !g.over && <Leave g={g} thinking={thinking} onStay={off} onLeave={again} />}
    {ask?.kind === 'help' && <Rules touch={touch} onClose={() => shut(off)} onWords={() => shut(() => setAsk({ kind: 'words' }))} />}
    {ask?.kind === 'match' && <Sheet title="The match" className="sheet2" onClose={() => shut(off)}><Match T={T} first={touch ? 'picture' : 'moves'}><button className="btn soft" onClick={() => shut(off)}>{g.over ? 'See the board' : touch ? 'Keep playing' : 'Back to the game'}</button></Match></Sheet>}
    {ask?.kind === 'words' && <Sheet title={words.id === 'everything' ? 'Every word' : `${words.name} words`} className="words" ice={edge} onClose={() => shut(off)}><Words ask={query} list={words} touch={touch} val={VAL} onClose={() => shut(off)} /></Sheet>}
    {g.over && won < 0 && showEnd && !seenEnd && <div className="iced" aria-hidden="true"><Ice plan={onScreen} wait={150} /></div>}
    {g.over && showEnd && !seenEnd && <Sheet ice={won < 0 ? LOST : TWO} title={won > 0 ? 'You beat Subzero' : won < 0 ? 'Subzero wins' : 'It’s a tie'} className={won < 0 ? 'frozen' : ''} onClose={() => shut(() => setSeenEnd(true))} top={<div className={'hero' + (won > 0 ? ' won' : '')}><img src="/still/kelvin-face.webp" alt="" width="1200" height="606" />{won > 0 && Array.from({ length: 18 }, (_, i) => <i key={i} style={{ '--x': (i * 37) % 100 + '%', '--w': (i * 53) % 900 + 'ms', '--z': 0.6 + ((i * 29) % 10) / 12 }} />)}</div>}>
      <div className="final"><div className={won < 0 ? 'less' : ''}><span>You</span><b>{a}</b></div><div className={won > 0 ? 'less' : ''}><span>Subzero</span><b>{b}</b></div></div><p>{won > 0 ? `By ${a - b} ${a - b > 1 ? 'points' : 'point'}.` : won < 0 ? `By ${b - a} ${b - a > 1 ? 'points' : 'point'}.` : ''}{won !== 0 && T.best && <br />}{T.best && `Your best word was ${T.best.w}, for ${T.best.s}.`}<br />{T.hints ? `You used ${T.hints} ${T.hints > 1 ? 'hints' : 'hint'}.` : 'You used no hints.'}</p><div className="row">{touch && !ask && <SharePicture T={T} onOpen={() => shut(() => { setSeenEnd(true); setAsk({ kind: 'match' }); })} />}<button className="btn" onClick={() => shut(again)}>Play again</button><button className="btn soft" onClick={() => shut(() => { setSeenEnd(true); setAsk({ kind: 'match' }); })}>See the match</button></div></Sheet>}
  </div>;
}
