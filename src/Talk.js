// 話す：範囲を選び、要約（手がかりの語だけを見て）と、理解を問う質問に、英語で答える
// 言えないときは、ヒント1（必ず言う文を1つずつ思い出す）→ ヒント2（つなげる）と段階を踏んで、本番に戻る（Ladder.js）
import { useEffect, useMemo, useRef, useState } from 'react';
import { DRILL_PICKS, PICKS, grade, isDue, isFresh, wordCount } from './engine';
import { labelOf, ordered } from './range';
import { Cores, Join } from './Ladder';
import { TALK_MODES, talksFor } from './talks';
import { Picks, Range, firstPick, inRange, num, restore, useGo } from './PagePicker';
import { hush, dictate, canDictate, record, canRecord, keepAwake } from './speech';
import { Redline, Say, clock } from './ui';

const RECS = () => [['none', '残さない'], ...(canRecord ? [['audio', '録音']] : []), ...(canDictate ? [['text', '文字起こし']] : [])];
/** 本すべてから出すときの、次の1問。復習の日が来たものと、最近読んだページを先に */
const choose = (talks, prog, done) => {
  const open = talks.filter((t) => !(prog[t.k] && prog[t.k].x) && !done.includes(t.k));
  const due = open.filter((t) => isDue(prog[t.k])), fresh = open.filter((t) => isFresh(prog[t.k]));
  const dates = [...new Set(fresh.map((t) => t.src.date))].sort().slice(-5), recent = fresh.filter((t) => dates.includes(t.src.date));
  const list = due.length && Math.random() < 0.6 ? due : recent.length ? recent : due.length ? due : open;
  return list[Math.floor(Math.random() * list.length)] || null;
};

/* ---------- 選ぶ ---------- */
function Setup({ pages, talks, state, settings, setSettings, sel, change, onStart, onClose, plan }) {
  const { prog } = state, { what } = sel, [picked, setPicked] = useState((plan && plan.pick) || '');
  const by = useMemo(() => new Map(pages.map((p) => [p.id, talksFor(talks, [p], pages, what).length])), [pages, talks, what]);
  const usable = useMemo(() => pages.filter((p) => by.get(p.id)), [pages, by]), chosen = useMemo(() => ordered(inRange(usable, sel)), [usable, sel]), label = labelOf(chosen, usable);
  const all = useMemo(() => talksFor(talks, chosen, pages, what, label).filter((t) => DRILL_PICKS.all(prog[t.k])), [talks, chosen, pages, what, label, prog]);
  const n = Object.fromEntries(Object.keys(PICKS).map((k) => [k, all.filter((t) => DRILL_PICKS[k](prog[t.k])).length])), pick = firstPick(picked, n), out = all.filter((t) => DRILL_PICKS[pick](prog[t.k]));
  const go = () => onStart({ list: out, mixed: !sel.ids.length });   // ページを選んだときは読む順に、本すべてのときはおまかせで出す
  useGo(plan, n, pick, go);
  return (
    <main className="drill setup">
      <header><button className="plain" onClick={onClose}>戻る</button></header>
      <h1>話す</h1>
      <div className="modes line" role="group" aria-label="問題の種類">{Object.entries(TALK_MODES).map(([k, l]) => <button key={k} aria-pressed={what === k} onClick={() => change({ what: k })}>{l}</button>)}</div>
      <p className="small lead3">手がかりの語だけを見て要約し、理解を問う質問に英語で答えます。文にできないときは、ヒントで、必ず言う文を1つずつ思い出し、つなげてから話せます。2〜8ページを選ぶと、通しの要約も出ます。</p>
      <section className="volume"><h2>声の残し方</h2><div className="modes line" role="group" aria-label="声の残し方">{RECS().map(([v, l]) => <button key={v} aria-pressed={settings.rec === v} onClick={() => setSettings({ rec: v })}>{l}</button>)}</div></section>
      <div className="cols">
        <section><h2>範囲</h2><Range pages={usable} count={(id) => `${by.get(id)}問`} sel={sel} change={change} /></section>
        <section><h2>出す問題</h2><Picks n={n} pick={pick} onPick={setPicked} label="出す問題" /></section>
      </div>
      <div className="dock">
        <p>{label}{all.length > 0 && `　${num(all.length)}問のうち${num(all.filter((t) => (prog[t.k] || {}).n > 0).length)}問が学習ずみ`}</p>
        <button className="btn solid" disabled={!out.length} onClick={go}>{out.length ? `${num(out.length)}問で始める` : '出す問題がありません'}</button>
      </div>
    </main>
  );
}

export default function Talk({ pages, talks, state, settings, setSettings, onAnswer, onEnd, onClose, plan }) {
  const [set, setSet] = useState(null);
  const sel = useMemo(() => { const x = restore(settings.talk, pages); return { ...x, what: TALK_MODES[x.what] ? x.what : 'all' }; }, [settings.talk, pages]);
  if (!talks.length) return <main className="page"><h1>話す問題がまだありません</h1><p className="lead">設定から、ハブの concepts.js を読み込んでください。</p><button className="btn" onClick={onClose}>戻る</button></main>;
  if (!set) return <Setup {...{ pages, talks, state, settings, setSettings, sel, onClose, plan }} change={(x) => setSettings({ talk: { ...sel, ...x } })} onStart={(o) => { setSet(o); window.scrollTo(0, 0); }} />;
  return <Speak {...{ set, state, settings, setSettings, onAnswer, onEnd, onClose }} onSetup={() => { setSet(null); window.scrollTo(0, 0); }} />;
}

/* ---------- 1問ずつ話す ---------- */
function Speak({ set, state, settings, onAnswer, onEnd, onClose, onSetup, setSettings }) {
  const pickNext = (skip) => (set.mixed ? choose(set.list, state.prog, skip) : set.list.find((x) => !skip.includes(x.k)) || null);
  const [t, setT] = useState(() => pickNext([]));
  const [phase, setPhase] = useState('ready');                // ready → on → check。ヒントは core（必ず言う文）→ join（つなげる）→ on
  const [first, setFirst] = useState([]);                      // ヒント1で出す文の番号（言えなかった文だけにしぼることがある）
  const [aided, setAided] = useState(false);                   // この問題でヒントを使ったか
  const [sec, setSec] = useState(0);
  const [text, setText] = useState('');
  const [audio, setAudio] = useState('');
  const [note, setNote] = useState('');
  const [ticks, setTicks] = useState({});
  const [ja, setJa] = useState(false);
  const [tally, setTally] = useState({ c: 0, k: 0, fk: 0, sec: 0 });
  const from = useRef(0), dev = useRef(null), done = useRef([]);
  const line = t.line || (t.type === 'sum' ? 60 : 75), mode = settings.rec;

  useEffect(() => { let off = () => {}, dead = false; keepAwake().then((f) => { if (dead) f(); else off = f; }); return () => { dead = true; off(); hush(); if (dev.current) dev.current.stop(); }; }, []);
  useEffect(() => { if (phase !== 'on') return undefined; const i = setInterval(() => setSec((Date.now() - from.current) / 1000), 250); return () => clearInterval(i); }, [phase]);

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
  const hint = (to, list) => {                                 // 話している途中でも使える。時計と録音は止める
    hush(); if (dev.current) { dev.current.stop(); dev.current = null; }
    setText(''); setAudio(''); setNote(''); setAided(true); setFirst(list && list.length ? list : t.cores.map((_, i) => i)); setPhase(to); window.scrollTo(0, 0);
  };
  const save = (more) => {
    const hit = t.points.filter((_, i) => ticks[i]).length, ok = hit / t.points.length >= 0.6, sure = hit === t.points.length && !aided;
    const r = { ok, sure, fast: sec <= line, sec };
    onAnswer({ it: t, fmt: 'talk' }, grade(state.prog[t.k], r), r);
    const n = { c: tally.c + 1, k: tally.k + (ok ? 1 : 0), fk: 0, sec: tally.sec + sec };
    setTally(n);
    done.current.push(t.k);
    const to = more && pickNext(done.current);
    if (to) { setT(to); setPhase('ready'); setAided(false); setJa(false); setText(''); setAudio(''); setNote(''); window.scrollTo(0, 0); }
    else { onEnd(n); onClose(); }
  };
  const used = t.type === 'sum' && text ? t.cues.filter((c) => c.toLowerCase().split(/\s+/).some((w) => w.length > 3 && text.toLowerCase().includes(w.slice(0, 5)))) : [];
  const n = wordCount(text), last = done.current.length >= set.list.length - 1, sum = t.type === 'sum', climb = phase === 'core' || phase === 'join';
  const name = sum ? '要約' : '答え', fits = t.cores.length === t.points.length, missed = t.points.map((_, i) => i).filter((i) => !ticks[i]);
  const STEPS = [['ready', sum ? '手がかりだけ' : '問いだけ'], ['core', '必ず言う文'], ...(t.cores.length > 1 ? [['join', 'つなげる']] : [])];

  return (
    <main className="drill">
      <header>
        <button className="plain" onClick={() => { if (tally.c) { onEnd(tally); onClose(); } else onSetup(); }}>終わる</button>
        <span className="num">{phase === 'ready' ? `${line}秒で` : climb ? 'ヒント' : clock(sec)}</span>
        <span className="num">{set.mixed ? `${tally.c + 1}問目` : `${tally.c + 1} / ${set.list.length}問`}</span>
      </header>
      {phase === 'ready' || climb ? <div className="redline idle"><b /></div> : <Redline key={t.k + from.current} line={line} stopped={phase === 'check'} />}

      {(phase === 'ready' || climb) && <nav className="steps" aria-label="段階">{STEPS.map(([k, l]) => <button key={k} aria-current={phase === k ? 'step' : undefined} onClick={() => { if (k === phase) return; if (k === 'ready') { hush(); setPhase(k); } else hint(k); }}>{l}</button>)}</nav>}

      {climb ? (
        <section className="ask">
          {sum ? <p className="src">{t.title}</p> : <p className="en long" lang="en">{t.q}</p>}
          {phase === 'core' ? <Cores key={t.k + first.join()} {...{ cores: t.cores, first, settings, name }} onJoin={() => (t.cores.length > 1 ? hint('join') : start())} />
            : <Join key={t.k} {...{ cores: t.cores, settings, name }} last={sum ? '手がかりの語だけで、本番を話す' : '問いだけを見て、本番を話す'} onSpeak={start} />}
        </section>
      ) : <section className="ask">
        <p className="task">{t.type === 'sum' ? (t.range ? '手がかりの語だけを見て、ページをまたいで要約する' : '手がかりの語だけを見て、要約する') : `質問に答える（${t.kind}）`}</p>
        {t.type === 'sum' ? <><p className="cue">{t.title}</p><ul className="cues en" lang="en">{t.cues.map((c) => <li key={c} className={used.includes(c) ? 'used' : ''}>{c}</li>)}</ul></>
          : <><p className="en big" lang="en">{t.q}<Say text={t.q} settings={settings} /></p>{ja ? <p className="ja">{t.qJa}</p> : <button className="plain" onClick={() => setJa(true)}>日本語で見る</button>}<p className="src">{t.src.title}</p></>}

        {phase === 'ready' && (
          <>
            <button className="btn solid wide" onClick={start}>話し始める</button>
            <button className="btn wide" onClick={() => hint('core')}>ヒント1　必ず言う文を思い出す</button>
            <fieldset className="pick"><legend>残し方</legend>
              {RECS().map(([v, l]) => <label key={v}><input type="radio" name="rec" checked={mode === v} onChange={() => setSettings({ rec: v })} />{l}</label>)}
            </fieldset>
            <p className="small">録音と文字は、この画面を離れると消えます。</p>
          </>
        )}
        {phase === 'on' && <><button className="btn solid wide" onClick={stop}>話し終えた</button><button className="btn wide" onClick={() => hint('core')}>ヒント1　必ず言う文を思い出す</button><p className="small">ヒントを押すと時計が止まり、あとで初めから話せます。</p></>}
        {note && <p className="small red">{note}</p>}
        {phase !== 'ready' && text && <p className="en transcript" lang="en">{text}</p>}
      </section>}

      {phase === 'check' && (
        <section className="answer">
          <p className="verdict">{sec.toFixed(0)}秒{sec > line && <em>レッドラインを{(sec - line).toFixed(0)}秒超えました</em>}{n > 0 && sec > 3 && <em className="calm">{n}語、1分あたり{Math.round((n / sec) * 60)}語</em>}</p>
          {audio && <audio controls src={audio} />}
          <h2>言えた要点</h2>
          <ul className="ticks">{t.points.map((p, i) => <li key={i}><label><input type="checkbox" checked={!!ticks[i]} onChange={(e) => setTicks({ ...ticks, [i]: e.target.checked })} /><span>{p}{fits && <em className="en" lang="en">{t.cores[i].en}</em>}</span></label></li>)}</ul>
          <h2>答えの例</h2>
          <p className="en big model" lang="en">{t.model}<Say text={t.range ? t.model.replace(/^\S+　/gm, '') : t.model} settings={settings} /></p>
          {last ? <button className="btn solid wide" onClick={() => save(false)}>記録して終わる</button> : <div className="two"><button className="btn solid" onClick={() => save(true)}>記録して次へ</button><button className="btn" onClick={() => save(false)}>記録して終わる</button></div>}
          <div className="minor"><button className="plain" onClick={() => { hush(); setPhase('ready'); }}>同じ問題をもう一度話す</button><button className="plain" onClick={() => hint('core', fits ? missed : [])}>{fits && missed.length > 0 && missed.length < t.points.length ? '言えなかった文だけ思い出す' : '必ず言う文を思い出す'}</button></div>
        </section>
      )}
    </main>
  );
}
