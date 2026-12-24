import { useEffect, useRef, useState } from 'react';
import { growOn, rim } from '../crystals.js';
import { BONUS, VAL } from '../brain/rules.js';
import { LISTS, keepList } from './lists.js';
import * as snd from './sound.js';

// Before every match: which words count. The lists on one side, a board of ice on the other with some of the chosen list's own words on it. When you start, that board travels to where the real one is and clears.
const still = matchMedia('(prefers-reduced-motion: reduce)').matches, stacked = matchMedia('(max-width: 559px), (max-aspect-ratio: 1/1)');
const onPlate = (w, h) => rim({ w, h, unit: w, corners: ['tl', 'tr', 'br', 'bl'], reach: w * 0.3, small: 0.014, big: 0.045, step: 0.017, fan: 0.085, seed: 5 });
const Frost = () => { const ref = useRef(null); useEffect(() => growOn(ref.current, onPlate, { wait: 160, still }), []); return <canvas ref={ref} className="rime" aria-hidden="true" />; };
const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))), points = (c) => VAL[c.charCodeAt(0) - 65];
const CELLS = Array.from({ length: 64 }, (_, q) => { const r = q >> 3, c = q & 7; return ['', 'dl', 't3', 'dw', 'tw'][BONUS[(r < 4 ? r : r + 7) * 15 + (c < 4 ? c : c + 7)]]; }); // the four corners of the real board, pushed together
const Tick = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.500 12.500l4.500 4.500 8.500-9.500" /></svg>;

/** Where every letter of a list's crossword lies. */
const slots = (list) => { const m = new Map(); list.cross.forEach(([w, r, c, h]) => [...w].forEach((l, i) => { const y = r + (h ? 0 : i), x = c + (h ? i : 0); m.set(y * 8 + x, { l, r: y, c: x }); })); return [...m.values()]; };
/** From one crossword to the next, in one sweep from the top left corner: each old tile is lifted off just before a new one is set down there. A letter that is already in the right place stays. Nothing ever crosses anything else. */
const SWEEP = 17, wave = (t) => (t.r + t.c) * SWEEP; // ms per diagonal, the same as --sweep in play.css
function rearrange({ tiles, next }, list) {
  const t0 = performance.now(), want = slots(list), stay = new Set(), leaving = tiles.filter((t) => t.gone && t0 - t.left < wave(t) + 130), /* clicked again in the middle of a sweep: those already on their way out finish leaving */ old = tiles.filter((t) => !t.gone && t0 - t.born > (t.first ? 0 : wave(t) + 130)); // one that was not down yet is simply not dealt
  const kept = old.map((t) => { const i = want.findIndex((s) => s.r === t.r && s.c === t.c && s.l === t.l); if (i < 0) return { ...t, gone: true, left: t0 }; stay.add(i); return t; });
  return { next: next + want.length, tiles: [...leaving, ...kept, ...want.flatMap((s, i) => (stay.has(i) ? [] : [{ ...s, id: next + i, born: t0, first: !next }]))] };
}
function Tiles({ at }) {
  const [is, setIs] = useState(() => ({ at, ...rearrange({ tiles: [], next: 0 }, LISTS[at]) }));
  if (is.at !== at) setIs({ at, ...rearrange(is, LISTS[at]) });
  return <div className="laid">{is.tiles.map((t) => <i key={t.id} className={t.gone ? 'gone' : t.first ? 'first' : ''} style={{ '--r': t.r, '--c': t.c }}><b>{t.l}<sub>{points(t.l)}</sub></b></i>)}</div>;
}

/** last: the list to begin on. board: gives the board's element. grid: its empty squares, which this board turns into on its way there. onDeal: lay the match out, unseen. onLand: show it, the ice is covering the board now. onGone: the picker has left. onBack: only when there is an unfinished match to go on with. */
export function Choose({ ask, last, board, grid, onDeal, onLand, onGone, onBack }) {
  const [at, setAt] = useState(() => Math.max(0, LISTS.findIndex((l) => l.id === last))), [text, setText] = useState(''), [got, setGot] = useState({ word: '', marks: 0 }), [bye, setBye] = useState('');
  const picks = useRef([]), plate = useRef(null), field = useRef(null), now = useRef({}), timers = useRef([]); now.current = { at, bye: now.current.bye || bye };
  const [phone, setPhone] = useState(stacked.matches), [kb, setKb] = useState(0);
  useEffect(() => { const f = () => setPhone(stacked.matches); stacked.addEventListener('change', f); return () => stacked.removeEventListener('change', f); }, []);
  useEffect(() => { const v = window.visualViewport; if (!v || !phone) return setKb(0); const f = () => { const k = Math.round(innerHeight - v.height); setKb(k > 120 ? k : 0); }; v.addEventListener('resize', f); return () => v.removeEventListener('resize', f); }, [phone]); // everything stays above the keyboard
  const later = (f, ms) => timers.current.push(setTimeout(f, ms)); useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useEffect(() => { if (text.length < 2) return; let gone = false; ask('marks', { word: text }).then((marks) => { if (!gone) setGot({ word: text, marks }); }, () => {}); return () => { gone = true; }; }, [text]);
  const trying = text.length > 1, known = trying && got.word === text, counts = (l) => !!(got.marks & l.bit), on = LISTS.filter(counts), list = LISTS[at];
  const pick = (i) => { if (now.current.bye || i === now.current.at) return; snd.tap(); navigator.vibrate?.(8); setAt(i); };
  // The words fade, the match is laid out while nothing moves, the ice travels to exactly over the board, and only then does it clear
  const start = async () => {
    if (now.current.bye) return; const { id } = LISTS[now.current.at], el = plate.current; now.current.bye = 'go'; field.current?.blur(); keepList(id); if (still) { onDeal(id); onGone(); return; }
    [...el.parentElement.getAnimations(), ...el.getAnimations()].forEach((x) => x.finish()); /* pressed before it had landed */ snd.rattle(); navigator.vibrate?.([10, 40, 14]); setBye('go'); await new Promise((r) => later(r, 240)); onDeal(id); await frames();
    const top = document.querySelector('.play > header'), moving = top.getAnimations(), was = moving.map((x) => x.currentTime), a = el.getBoundingClientRect(); moving.forEach((x) => { x.currentTime = x.effect.getComputedTiming().endTime - 0.01; }); /* the row above is still changing its height: aim for where the board will be once it is done */ const b = board().getBoundingClientRect(); moving.forEach((x, i) => { x.currentTime = was[i]; });
    if (a.width) await el.animate([{ transform: 'none' }, { transform: `translate(${b.left - a.left}px, ${b.top - a.top}px) scale(${b.width / a.width})` }], { duration: 660, easing: 'cubic-bezier(.55, 0, .16, 1)', fill: 'forwards' }).finished;
    onLand(); await frames(); el.style.visibility = 'hidden'; /* what lies under it now looks exactly the same */ later(onGone, 700);
  };
  const back = () => { if (now.current.bye) return; now.current.bye = 'back'; if (still) return onBack(); setBye('back'); onLand(); later(onBack, 420); };
  useEffect(() => { // arrows move along the lists, Enter starts, and any letter goes into the word box
    const f = (e) => { if (document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey || now.current.bye) return; const typing = e.target === field.current, d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (d && !(typing && /Left|Right/.test(e.key))) { e.preventDefault(); const i = (now.current.at + d + LISTS.length) % LISTS.length; pick(i); if (!typing) picks.current[i].focus({ preventScroll: true }); }
      else if (e.key === 'Enter' && (typing ? !phone : !e.target.closest?.('button, a') || e.target.role === 'radio')) { e.preventDefault(); start(); } else if (e.key === 'Enter' && typing) field.current.blur(); else if (e.key === 'Escape') { if (typing && field.current.value) setText(''); else if (onBack) back(); } else if (!typing && /^[a-z]$/i.test(e.key)) field.current.focus({ preventScroll: true }); };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  });
  const says = text.length === 1 ? 'Keep typing to check a word.' : !text ? (phone ? list.says : 'Subzero plays by the same list.') : !known ? 'Checking every list.' : on.length === LISTS.length ? `${text} counts on every list.` : on.length ? `${text} counts on ${on.length} of ${LISTS.length} lists.` : `${text} isn’t on any list.`;
  return <section className={'choose ' + bye + (kb ? ' typing' : '')} style={kb ? { '--kb': kb + 'px' } : undefined} role="dialog" aria-label="Pick your words">
    <div className="ask3"><h2>Pick your words</h2><p role="status">{says}</p></div>
    <div className="lists" role="radiogroup" aria-label="Word lists" style={{ '--at': at, '--of': LISTS.length }}><span className="lit" aria-hidden="true" />
      {LISTS.map((l, i) => <button key={l.id} ref={(e) => { picks.current[i] = e; }} className={'list' + (i === at ? ' on' : '')} role="radio" aria-checked={i === at} tabIndex={i === at ? 0 : -1} aria-label={`${l.name}, ${l.size.toLocaleString('en')} words. ${l.says}${known ? (counts(l) ? ` ${text} counts.` : ` ${text} doesn’t count.`) : ''}`} onClick={() => pick(i)}>
        <span className="dot"><Tick /></span><span className="name">{l.name}</span><span className="says">{l.says}</span>
        {known ? <span className={'size ' + (counts(l) ? 'yes' : 'no')} key={text}><svg viewBox="0 0 24 24" aria-hidden="true"><path pathLength="1" d={counts(l) ? 'M4.500 12.500l5 5 10-11' : 'M7 7l10 10M17 7 7 17'} /></svg>{counts(l) ? 'Counts' : 'Not in it'}</span> : <span className="size">{l.size.toLocaleString('en')}</span>}</button>)}</div>
    <div className="begin">{onBack && <button className="btn quiet" onClick={back}>Continue</button>}<button className="btn main" onClick={start}>Start the match</button></div>
    <div className="stand" aria-hidden="true"><div className={'plate' + (known ? (counts(list) ? ' yes' : ' no') : '') + (trying ? ' hush' : '')} ref={plate}><div className="cells">{CELLS.map((k, i) => <u key={i} className={k} />)}</div>{bye === 'go' && <div className="real">{grid()}</div>}<Frost /><Tiles at={at} />
      {trying && <div className="said" style={{ '--n': Math.max(5, text.length) }}>{[...text].map((c, i) => <b key={i + c} style={{ '--i': i }}>{c}{text.length < 9 && <sub>{points(c)}</sub>}</b>)}</div>}</div></div>
    <label className="try"><svg className="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M10.500 17.500a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM15.600 15.600 20.500 20.500" /></svg><input ref={field} value={text} maxLength={15} placeholder="Check a word, like JA" aria-label="Check a word to see which lists have it" autoComplete="off" autoCorrect="off" autoCapitalize="characters" spellCheck="false" enterKeyHint="done" onChange={(e) => setText(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} />{text && <button aria-label="Clear" onClick={(e) => { e.preventDefault(); setText(''); field.current.focus(); }}><svg className="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17" /></svg></button>}</label>
  </section>;
}
