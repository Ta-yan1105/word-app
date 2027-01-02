// 話すの段階ヒント：手がかりの語だけでは文にならないときに使う
//   ヒント1 Cores … 必ず言う文を、1つずつ思い出す（言うこと＋使う語句 → 骨組み → 英語）
//   ヒント2 Join … その文をつないで、要約にする（文を見ながら → 出だしだけ → つなぎと語句）
import { useEffect, useRef, useState } from 'react';
import { frameOf, openingOf } from './cores';
import { hush, speak } from './speech';
import { Marked, Say } from './ui';

const blur = (f) => (e) => { e.currentTarget.blur(); f(); };
/** キー操作。ボタンや入力欄にいるときは、そちらを優先する */
const useKeys = (on) => {
  const f = useRef(on); f.current = on;
  useEffect(() => {
    const go = (e) => { if (e.isComposing || e.repeat || e.metaKey || e.ctrlKey || (['Enter', ' '].includes(e.key) && /BUTTON|A|INPUT/.test(e.target.tagName))) return; if (f.current(e.key)) e.preventDefault(); };
    window.addEventListener('keydown', go); return () => window.removeEventListener('keydown', go);
  }, []);
};

/** 骨組み：手がかりの語とつなぎの語は見せ、残りは頭文字だけ */
const Frame = ({ x }) => (
  <p className="gaps en" lang="en">
    {frameOf(x.en, x.spans, x.lead).map(([t, k], i) => (k === 'hole' ? <span key={i} className="stub">{t[0]}<i style={{ width: `${Math.max(1, (t.length - 1) * 0.46)}em` }} /></span> : k === 'cue' ? <u key={i}>{t}</u> : t))}
  </p>
);

/* ---------- ヒント1 ---------- */
export function Cores({ cores, first, settings, name, onJoin }) {
  const [queue, setQueue] = useState(first);                   // まだ言えていない文の番号
  const [open, setOpen] = useState(false), [bone, setBone] = useState(false), [res, setRes] = useState({});
  const at = queue[0], x = cores[at], box = useRef(null);
  useEffect(() => { if ((open || bone) && box.current) box.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [open, bone]);

  const show = () => { setOpen(true); if (settings.auto) speak(x.en, { rate: settings.rate, voice: settings.voice }); };
  const mark = (ok) => { hush(); setRes({ ...res, [at]: ok ? 'good' : 'again' }); setQueue(ok ? queue.slice(1) : [...queue.slice(1), at]); setOpen(false); setBone(false); };
  const again = () => { setRes({}); setQueue(cores.map((_, i) => i)); };
  useKeys((k) => {
    if (!x) { if (k === 'Enter') { onJoin(); return true; } return false; }
    if (!open) { if (k === ' ' || k === 'Enter') { show(); return true; } if (k.toLowerCase() === 'h') { setBone(true); return true; } return false; }
    if (k === '1') { mark(false); return true; } if (['2', ' ', 'Enter'].includes(k)) { mark(true); return true; } return false;
  });

  return (
    <>
      <p className="task">{cores.length > 1 ? `ヒント1　この${cores.length}文は必ず言う` : 'ヒント1　この文は必ず言う'}</p>
      <div className="seg" aria-hidden="true">{cores.map((_, i) => <i key={i} className={(res[i] || '') + (i === at ? ' cur' : '')} />)}</div>
      {x ? (
        <div className="core" key={at + '-' + queue.length}>
          <p className="cue big">{x.ja || '次の語句を使って、1文で言う'}</p>
          <div><p className="small">使う語句</p><ul className="cues en" lang="en">{x.cues.map((c) => <li key={c}>{c}</li>)}</ul></div>
          <div ref={box} className="shown" aria-live="polite">
            {open ? <p className="en big" lang="en"><Marked en={x.en} spans={x.spans} /><Say text={x.en} settings={settings} /></p> : bone && <Frame x={x} />}
          </div>
          {open ? <div className="two"><button className="btn" onClick={blur(() => mark(false))}>もう一度</button><button className="btn solid" onClick={blur(() => mark(true))}>言えた</button></div>
            : <div className={bone ? '' : 'two ask2'}>{!bone && <button className="btn" onClick={blur(() => setBone(true))}>骨組みを見る</button>}<button className={'btn solid' + (bone ? ' wide' : '')} onClick={blur(show)}>言えたら英語を出す</button></div>}
        </div>
      ) : (
        <div className="core">
          <ol className="joined">{cores.map((y, i) => <li key={i}><p className="en" lang="en">{y.en}<Say text={y.en} settings={settings} /></p></li>)}</ol>
          <button className="btn solid wide" onClick={onJoin}>ヒント2　つなげて{name}にする</button>
          <button className="plain" onClick={again}>もう一度、1文ずつ思い出す</button>
        </div>
      )}
    </>
  );
}

/* ---------- ヒント2 ---------- */
const LEVELS = ['文を見ながら', '出だしだけ', 'つなぎと語句'];

const Row = ({ x, level }) => {
  const head = x.link || x.lead;
  if (!level) return <>{head && <b>{head}</b>}{x.full.slice(head.length)}</>;
  const o = openingOf(x);
  return <>{o.head && <b>{o.head}</b>}{level === 1 ? <>{o.head && ' '}{o.next} <i>…</i></> : <>{o.head && ' '}<i>…</i> {x.cues.join(' … ')}</>}</>;
};

export function Join({ cores, settings, name, last, onSpeak }) {
  const [level, setLevel] = useState(0), [peek, setPeek] = useState([]);
  const pick = (v) => { hush(); setLevel(v); setPeek([]); }, next = () => (level < 2 ? pick(level + 1) : onSpeak());
  const linked = cores.some((x) => x.link || x.lead);
  useKeys((k) => { if (k === ' ' || k === 'Enter') { next(); return true; } const n = '123'.indexOf(k); if (n >= 0) { pick(n); return true; } return false; });
  return (
    <>
      <p className="task">ヒント2　つなげて、{name}を通して言う</p>
      <div className="modes line three3" role="group" aria-label="見せる量">{LEVELS.map((l, i) => <button key={l} aria-pressed={level === i} onClick={blur(() => pick(i))}>{l}</button>)}</div>
      <ol className="joined">
        {cores.map((x, i) => {
          const full = !level || peek.includes(i);
          return <li key={i}>{full ? <p className="en" lang="en"><Row x={x} level={0} /></p> : <button className="en" lang="en" aria-label={`${i + 1}文目を見る`} onClick={blur(() => setPeek([...peek, i]))}><Row x={x} level={level} /></button>}</li>;
        })}
      </ol>
      {!level ? <p className="hear"><Say text={cores.map((x) => x.full).join(' ')} settings={settings} />{!settings.mute && '通して聞く'}</p> : <p className="small">出てこない文は、押すと見えます。</p>}
      {!linked && cores.length > 1 && <p className="small">つなぎの言葉は自分で足します。例：Then, ／ However, ／ As a result, ／ In short,</p>}
      <button className="btn solid wide" onClick={blur(next)}>{level < 2 ? `言えたら「${LEVELS[level + 1]}」へ` : last}</button>
    </>
  );
}
