// 話す：要約（手がかりの語だけを見て60秒）と、理解を問う質問への即答
import { useEffect, useRef, useState } from 'react';
import { grade, isDue, isFresh, wordCount } from './engine';
import { hush, dictate, canDictate, record, canRecord, keepAwake } from './speech';
import { Redline, Say, clock } from './ui';

const choose = (talks, prog, done) => {
  const open = talks.filter((t) => !(prog[t.k] && prog[t.k].x) && !done.includes(t.k));
  const due = open.filter((t) => isDue(prog[t.k])), fresh = open.filter((t) => isFresh(prog[t.k]));
  const dates = [...new Set(fresh.map((t) => t.src.date))].sort().slice(-5), recent = fresh.filter((t) => dates.includes(t.src.date));
  const list = due.length && Math.random() < 0.6 ? due : recent.length ? recent : due.length ? due : open;
  return list[Math.floor(Math.random() * list.length)] || null;
};

export default function Talk({ talks, state, settings, onAnswer, onEnd, onClose, setSettings }) {
  const [t, setT] = useState(() => choose(talks, state.prog, []));
  const [phase, setPhase] = useState('ready');                // ready → on → check
  const [sec, setSec] = useState(0);
  const [text, setText] = useState('');
  const [audio, setAudio] = useState('');
  const [note, setNote] = useState('');
  const [ticks, setTicks] = useState({});
  const [ja, setJa] = useState(false);
  const [tally, setTally] = useState({ c: 0, k: 0, fk: 0, sec: 0 });
  const from = useRef(0), dev = useRef(null), done = useRef([]);
  const line = t && t.type === 'sum' ? 60 : 75, mode = settings.rec;

  useEffect(() => { let off = () => {}, dead = false; keepAwake().then((f) => { if (dead) f(); else off = f; }); return () => { dead = true; off(); hush(); if (dev.current) dev.current.stop(); }; }, []);
  useEffect(() => { if (phase !== 'on') return undefined; const i = setInterval(() => setSec((Date.now() - from.current) / 1000), 250); return () => clearInterval(i); }, [phase]);

  if (!t) return <main className="page"><h1>話す問題がまだありません</h1><p className="lead">設定から、ハブの concepts.js を読み込んでください。</p><button className="btn" onClick={onClose}>戻る</button></main>;

  const start = async () => {
    hush(); setNote(''); setText(''); setAudio('');
    try {
      if (mode === 'audio' && canRecord) dev.current = await record();
      if (mode === 'text' && canDictate) dev.current = dictate({ onText: setText, onEnd: () => {}, onError: () => setNote('この画面では声を文字にできませんでした。録音に切り替えてください。') });
    } catch (e) { setNote('マイクを使えません。ブラウザの設定で許可してください。'); }
    from.current = Date.now(); setSec(0); setPhase('on');
  };
  const stop = async () => {
    setSec((Date.now() - from.current) / 1000); setPhase('check'); setTicks({});
    const d = dev.current; dev.current = null;
    if (d) { const url = await d.stop(); if (url) setAudio(url); }
  };
  const save = (more) => {
    const hit = t.points.filter((_, i) => ticks[i]).length, ok = hit / t.points.length >= 0.6, sure = hit === t.points.length;
    const r = { ok, sure, fast: sec <= line, sec };
    onAnswer({ it: t, fmt: 'talk' }, grade(state.prog[t.k], r), r);
    const n = { c: tally.c + 1, k: tally.k + (ok ? 1 : 0), fk: 0, sec: tally.sec + sec };
    setTally(n);
    done.current.push(t.k);
    if (more) { setT(choose(talks, state.prog, done.current)); setPhase('ready'); setJa(false); setText(''); setAudio(''); setNote(''); window.scrollTo(0, 0); }
    else { onEnd(n); onClose(); }
  };
  const used = t.type === 'sum' && text ? t.cues.filter((c) => c.toLowerCase().split(/\s+/).some((w) => w.length > 3 && text.toLowerCase().includes(w.slice(0, 5)))) : [];
  const n = wordCount(text);

  return (
    <main className="drill">
      <header>
        <button className="plain" onClick={() => { if (tally.c) onEnd(tally); onClose(); }}>終わる</button>
        <span className="num">{phase === 'ready' ? `${line}秒で` : clock(sec)}</span>
        <span className="num">{tally.c + 1}問目</span>
      </header>
      {phase === 'ready' ? <div className="redline idle"><b /></div> : <Redline key={t.k + from.current} line={line} stopped={phase === 'check'} />}

      <section className="ask">
        <p className="task">{t.type === 'sum' ? '手がかりの語だけを見て、要約する' : `質問に答える（${t.kind}）`}</p>
        {t.type === 'sum' ? <><p className="cue">{t.title}</p><ul className="cues en" lang="en">{t.cues.map((c) => <li key={c} className={used.includes(c) ? 'used' : ''}>{c}</li>)}</ul></>
          : <><p className="en big" lang="en">{t.q}<Say text={t.q} settings={settings} /></p>{ja ? <p className="ja">{t.qJa}</p> : <button className="plain" onClick={() => setJa(true)}>日本語で見る</button>}<p className="src">{t.src.title}</p></>}

        {phase === 'ready' && (
          <>
            <button className="btn solid wide" onClick={start}>話し始める</button>
            <fieldset className="pick"><legend>残し方</legend>
              {[['none', '残さない'], ...(canRecord ? [['audio', '録音']] : []), ...(canDictate ? [['text', '文字起こし']] : [])].map(([v, l]) => <label key={v}><input type="radio" name="rec" checked={mode === v} onChange={() => setSettings({ rec: v })} />{l}</label>)}
            </fieldset>
            <p className="small">録音と文字は、この画面を離れると消えます。</p>
          </>
        )}
        {phase === 'on' && <button className="btn solid wide" onClick={stop}>話し終えた</button>}
        {note && <p className="small red">{note}</p>}
        {phase !== 'ready' && text && <p className="en transcript" lang="en">{text}</p>}
      </section>

      {phase === 'check' && (
        <section className="answer">
          <p className="verdict">{sec.toFixed(0)}秒{sec > line && <em>レッドラインを{(sec - line).toFixed(0)}秒超えました</em>}{n > 0 && sec > 3 && <em className="calm">{n}語、1分あたり{Math.round((n / sec) * 60)}語</em>}</p>
          {audio && <audio controls src={audio} />}
          <h2>言えた要点</h2>
          <ul className="ticks">{t.points.map((p, i) => <li key={i}><label><input type="checkbox" checked={!!ticks[i]} onChange={(e) => setTicks({ ...ticks, [i]: e.target.checked })} /><span>{p}</span></label></li>)}</ul>
          <h2>答えの例</h2>
          <p className="en big model" lang="en">{t.model}<Say text={t.model} settings={settings} /></p>
          <div className="two"><button className="btn solid" onClick={() => save(true)}>記録して次へ</button><button className="btn" onClick={() => save(false)}>記録して終わる</button></div>
          <button className="plain" onClick={() => { hush(); setPhase('ready'); }}>同じ問題をもう一度話す</button>
        </section>
      )}
    </main>
  );
}
