import { useEffect, useRef, useState } from 'react';
import { Drawing } from './Drawing.jsx';
import { gather, isWord, picture } from './picture.js';

const phone = matchMedia('(pointer: coarse)').matches, made = new WeakMap(); // a finished picture is kept with its match, so opening it again is instant
/** The match as a picture, made ahead of time: a phone only lets you share in the same instant you tap. before() is what to wait for, so the heavy work never lands in the middle of an animation. */
export function usePicture(T, before, on = true) {
  const [pic, setPic] = useState(null), [bad, setBad] = useState(false);
  useEffect(() => {
    if (!on) return; let url = '', gone = false; setPic(null); setBad(false); const make = async () => {
      const parts = gather(); await Promise.all([parts, before()]); if (gone) return; const blob = made.get(T) || (await picture(T, parts)); if (!blob) throw 0; made.set(T, blob); if (gone) return;
      url = URL.createObjectURL(blob); const i = new Image(); i.src = url; await i.decode().catch(() => {}); if (!gone) setPic({ url, file: new File([blob], `subzero-${T.g.scores.join('-')}.png`, { type: 'image/png' }) });
    };
    make().catch(() => { if (!gone) setBad(true); }); return () => { gone = true; if (url) setTimeout(() => URL.revokeObjectURL(url), 4000); };
  }, [T, on]);
  const share = phone && !!pic && !!navigator.canShare?.({ files: [pic.file] }), save = () => { const a = document.createElement('a'); a.href = pic.url; a.download = pic.file.name; a.click(); };
  return { pic, bad, share, send: () => (share ? navigator.share({ files: [pic.file] }).catch((e) => { if (e.name !== 'AbortError') save(); }) : save()) };
}
/** On the card at the end of a match, on a phone: the picture is one tap away. Browsers inside other apps often can neither share nor save, so there it opens the picture to press and hold. */
export function SharePicture({ T, onOpen }) {
  const { pic, bad, share, send } = usePicture(T, () => new Promise((r) => setTimeout(r, 900)));
  return <button className="btn lead" disabled={!pic && !bad} onClick={share ? send : onOpen}>{pic || bad ? (share ? 'Share picture' : 'Get the picture') : 'Making your picture'}</button>;
}

// Every move as a scoresheet, you on the left and Subzero on the right, beside the picture you can send to friends
export function Match({ T, first = 'moves', children }) {
  const [side, setSide] = useState(first), pen = useRef(null), { log, g } = T, { pic, bad, share, send } = usePicture(T, async () => { await new Promise((r) => setTimeout(r, 350)); await pen.current?.rest(); }); // the mark is whole and still from here on
  const rounds = []; log.forEach((x) => { if (!rounds.length || x.p === T.first || rounds.at(-1)[x.p]) rounds.push([]); rounds.at(-1)[x.p] = x; });
  const extra = [0, 1].map((p) => g.scores[p] - log.reduce((n, x) => n + (x.p === p ? x.s : 0), 0)), cell = (x, p) => <span className={(p ? 'its' : 'mine') + (x && !isWord(x) ? ' idle' : '')}>{x && <><b>{x.w}</b><em>{x.s}</em></>}</span>;
  return <>
    <div className="views" role="group" aria-label="Show">{[['picture', 'Picture'], ['moves', 'Moves']].map(([k, t]) => <button key={k} aria-pressed={side === k} onClick={() => setSide(k)}>{t}</button>)}</div>
    <div className={'match show-' + side}><div className="pic">{bad ? <p>The picture didn’t work this time.</p> : <Drawing pen={pen} out={!!pic}>{pic ? '' : 'Making your picture'}</Drawing>}{pic && <img src={pic.url} alt="Your match as a picture, with the board, both scores and the words played" />}</div>
      <div className="moves"><p className="top2"><span>You<em>{g.scores[0]}</em></span><span>Subzero<em>{g.scores[1]}</em></span></p><ol tabIndex={0} aria-label="Every move, first to last">{rounds.map((r, i) => <li key={i}>{cell(r[0], 0)}{cell(r[1], 1)}</li>)}{g.over && (extra[0] || extra[1]) ? <li className="left">{extra.map((n, p) => <span key={p} className="idle"><b>Tiles left</b><em>{n > 0 ? '+' + n : String(n).replace('-', '−')}</em></span>)}</li> : null}</ol></div></div>
    {phone && pic && !share && side === 'picture' && <p className="hold">Or press and hold the picture.</p>}
    <div className="row"><button className="btn" disabled={!pic} onClick={send}>{share ? 'Share picture' : 'Save picture'}</button>{children}</div>
  </>;
}
