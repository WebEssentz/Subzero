import { useEffect, useRef, useState } from 'react';
import { Drawing } from './Drawing.jsx';
import { gather, isWord, picture } from './picture.js';

// Every move as a scoresheet, you on the left and Subzero on the right, beside the picture you can send to friends
export function Match({ T, children }) {
  const [pic, setPic] = useState(null), [side, setSide] = useState('moves'), [bad, setBad] = useState(false), pen = useRef(null), { log, g } = T;
  // made as soon as this opens: a phone only lets you share in the same instant you tap. There the moves show first, so it need not wait for the pen
  useEffect(() => {
    let url = '', gone = false; const parts = gather(), make = async () => {
      await Promise.all([parts, new Promise((r) => setTimeout(r, 350))]); if (gone) return; await pen.current?.rest(); if (gone) return; // the mark is whole and still from here on
      const blob = await picture(T, parts); if (gone) return; if (!blob) throw 0; url = URL.createObjectURL(blob); const i = new Image(); i.src = url; await i.decode().catch(() => {}); if (!gone) setPic({ url, file: new File([blob], `subzero-${g.scores.join('-')}.png`, { type: 'image/png' }) });
    };
    make().catch(() => { if (!gone) setBad(true); }); return () => { gone = true; if (url) setTimeout(() => URL.revokeObjectURL(url), 4000); };
  }, [T]);
  const share = matchMedia('(pointer: coarse)').matches && !!pic && !!navigator.canShare?.({ files: [pic.file] });
  const save = () => { const a = document.createElement('a'); a.href = pic.url; a.download = pic.file.name; a.click(); }, send = () => (share ? navigator.share({ files: [pic.file] }).catch((e) => { if (e.name !== 'AbortError') save(); }) : save());
  const rounds = []; log.forEach((x) => { if (!rounds.length || x.p === T.first || rounds.at(-1)[x.p]) rounds.push([]); rounds.at(-1)[x.p] = x; });
  const extra = [0, 1].map((p) => g.scores[p] - log.reduce((n, x) => n + (x.p === p ? x.s : 0), 0)), cell = (x, p) => <span className={(p ? 'its' : 'mine') + (x && !isWord(x) ? ' idle' : '')}>{x && <><b>{x.w}</b><em>{x.s}</em></>}</span>;
  return <>
    <div className="views" role="group" aria-label="Show">{[['moves', 'Moves'], ['picture', 'Picture']].map(([k, t]) => <button key={k} aria-pressed={side === k} onClick={() => setSide(k)}>{t}</button>)}</div>
    <div className={'match show-' + side}><div className="pic">{bad ? <p>The picture didn’t work this time.</p> : <Drawing pen={pen} out={!!pic}>{pic ? '' : 'Making your picture'}</Drawing>}{pic && <img src={pic.url} alt="Your match as a picture, with the board, both scores and the words played" />}</div>
      <div className="moves"><p className="top2"><span>You<em>{g.scores[0]}</em></span><span>Subzero<em>{g.scores[1]}</em></span></p><ol tabIndex={0} aria-label="Every move, first to last">{rounds.map((r, i) => <li key={i}>{cell(r[0], 0)}{cell(r[1], 1)}</li>)}{g.over && (extra[0] || extra[1]) ? <li className="left">{extra.map((n, p) => <span key={p} className="idle"><b>Tiles left</b><em>{n > 0 ? '+' + n : String(n).replace('-', '−')}</em></span>)}</li> : null}</ol></div></div>
    <div className="row"><button className="btn" disabled={!pic} onClick={send}>{share ? 'Share picture' : 'Save picture'}</button>{children}</div>
  </>;
}
