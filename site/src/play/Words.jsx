import { useEffect, useRef, useState } from 'react';

// The word list, open to everyone: type anything to see if it counts, or read through the short and awkward ones
const SETS = [['two', '2 letters'], ['three', '3 letters'], ['q', 'Q without U']];
export function Words({ ask, touch, first = '', val }) {
  const [text, setText] = useState(first), [set, setSet] = useState('two'), [got, setGot] = useState(null), box = useRef(null), page = useRef(null);
  useEffect(() => { if (!touch) box.current.focus(); }, []);
  useEffect(() => { let gone = false; ask('words', text ? { start: text } : { set }).then((r) => { if (gone) return; setGot({ ...r, text }); if (page.current) page.current.scrollTop = 0; }, () => {}); return () => { gone = true; }; }, [text, set]);
  const now = got && got.text === text, worth = [...text].reduce((a, c) => a + val[c.charCodeAt(0) - 65], 0), groups = []; if (got && !got.text) got.list.forEach((w) => { if (groups.at(-1)?.[0] !== w[0]) groups.push([w[0], []]); groups.at(-1)[1].push(w); });
  return <>
    <label className="ask"><input ref={box} value={text} maxLength={15} placeholder="Type a word" aria-label="Type a word to check it" autoComplete="off" autoCorrect="off" autoCapitalize="characters" spellCheck="false" enterKeyHint="done" onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }} onChange={(e) => setText(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} />
      {text.length > 1 && now && <span key={text + got.ok} className={got.ok ? 'yes' : 'nope'} role="status">{got.ok ? <>Counts<em> for {worth}</em></> : 'Doesn’t count'}</span>}</label>
    {!text && <div className="sets" role="group" aria-label="Lists">{SETS.map(([k, t]) => <button key={k} aria-pressed={set === k} onClick={() => setSet(k)}>{t}</button>)}</div>}
    <div className="page" ref={page} tabIndex={0} aria-label="Words">{!got ? <p>Opening the list…</p> : got.text ? (got.list.length ? <><p className="about">{got.total === 1 ? 'One word starts' : `${got.total.toLocaleString()} words start`} with {got.text}</p><p className="flow">{got.list.map((w) => <span key={w}><b>{got.text}</b>{w.slice(got.text.length)}</span>)}</p>{got.total > got.list.length && <p className="about">Keep typing to narrow it down.</p>}</> : <p className="about">No word starts with {got.text}.</p>)
      : groups.map(([l, ws]) => <div className="letter" key={l}><b>{l}</b><p className="flow">{ws.map((w) => <span key={w}>{w}</span>)}</p></div>)}</div>
  </>;
}
