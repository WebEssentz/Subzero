import { useImperativeHandle, useRef } from 'react';

// While something loads: one pen writes the S, then the 0, clears them and writes them again.
// rest() is for when it is ready: the pen finishes the mark it is on and holds it still, so what comes next can fade in over a finished S and 0. Heavy work goes after it, when nothing is moving.
const WAIT = 200, LOOP = 2400, WHOLE = 1000, CLEARS = 1536, sleep = (ms) => new Promise((r) => setTimeout(r, ms)); // the same times as write-s and write-o in play.css
export function Drawing({ children, pen, out }) {
  const el = useRef(null);
  useImperativeHandle(pen, () => ({ async rest() {
    const lines = el.current?.offsetParent ? el.current.getAnimations({ subtree: true }).filter((a) => a.effect.target.tagName === 'path') : []; if (!lines.length) return;
    const t = lines[0].currentTime - WAIT; if (t < 0) { lines.forEach((a) => a.pause()); return; } // not a mark on the page yet
    const lap = Math.floor(t / LOOP) * LOOP, at = t - lap; if (at < WHOLE) await sleep(WHOLE - at); else if (at > CLEARS) { lines.forEach((a) => a.updatePlaybackRate(-1.8)); await sleep((at - CLEARS + 60) / 1.8); } // caught clearing: write it back
    lines.forEach((a) => { a.pause(); a.currentTime = WAIT + lap + WHOLE; }); await sleep(90);
  } }), []);
  return <div className={'drawing' + (out ? ' out' : '')} ref={el} role="status"><svg viewBox="14 10 80 82" aria-hidden="true"><path pathLength="1" d="M61.5 29.5C57.5 21.5 48.5 18 40 18.5 29.5 19.2 22.5 25 22.5 33 22.5 51.5 60.5 43.5 60.5 61 60.5 70 52 75.5 41.5 75.5 32 75.5 24.5 71.5 21 63.5" /><path className="o" pathLength="1" d="M79 67.8a7.2 9.2 0 1 0 .01 0z" /></svg><span className="sr">{children}</span></div>;
}
