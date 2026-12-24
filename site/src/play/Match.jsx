import { useEffect, useState } from 'react';
import { isWord, picture } from './picture.js';

// Every move as a scoresheet, you on the left and Subzero on the right, beside the picture you can send to friends
export function Match({ T, children }) {
  const [pic, setPic] = useState(null), [side, setSide] = useState('moves'), { log, g } = T;
  // made as soon as this opens: a phone only lets you share in the same instant you tap
  useEffect(() => { let url = '', gone = false; const id = setTimeout(() => picture(T).then((blob) => { if (gone || !blob) return; url = URL.createObjectURL(blob); setPic({ url, file: new File([blob], `subzero-${g.scores.join('-')}.png`, { type: 'image/png' }) }); }, () => {}), 350); return () => { gone = true; clearTimeout(id); if (url) setTimeout(() => URL.revokeObjectURL(url), 4000); }; }, [T]);
  const share = matchMedia('(pointer: coarse)').matches && !!pic && !!navigator.canShare?.({ files: [pic.file] });
  const save = () => { const a = document.createElement('a'); a.href = pic.url; a.download = pic.file.name; a.click(); }, send = () => (share ? navigator.share({ files: [pic.file] }).catch((e) => { if (e.name !== 'AbortError') save(); }) : save());
  const rounds = []; log.forEach((x) => { if (!rounds.length || x.p === T.first || rounds.at(-1)[x.p]) rounds.push([]); rounds.at(-1)[x.p] = x; });
  const extra = [0, 1].map((p) => g.scores[p] - log.reduce((n, x) => n + (x.p === p ? x.s : 0), 0)), cell = (x, p) => <span className={(p ? 'its' : 'mine') + (x && !isWord(x) ? ' idle' : '')}>{x && <><b>{x.w}</b><em>{x.s}</em></>}</span>;
  return <>
    <div className="views" role="group" aria-label="Show">{[['moves', 'Moves'], ['picture', 'Picture']].map(([k, t]) => <button key={k} aria-pressed={side === k} onClick={() => setSide(k)}>{t}</button>)}</div>
    <div className={'match show-' + side}><div className="pic">{pic ? <img src={pic.url} alt="Your match as a picture, with the board, both scores and the words played" /> : <p>Making your picture…</p>}</div>
      <div className="moves"><p className="top2"><span>You<em>{g.scores[0]}</em></span><span>Subzero<em>{g.scores[1]}</em></span></p><ol tabIndex={0} aria-label="Every move, first to last">{rounds.map((r, i) => <li key={i}>{cell(r[0], 0)}{cell(r[1], 1)}</li>)}{g.over && (extra[0] || extra[1]) ? <li className="left">{extra.map((n, p) => <span key={p} className="idle"><b>Tiles left</b><em>{n > 0 ? '+' + n : String(n).replace('-', '−')}</em></span>)}</li> : null}</ol></div></div>
    <div className="row"><button className="btn" disabled={!pic} onClick={send}>{share ? 'Share picture' : 'Save picture'}</button>{children}</div>
  </>;
}
