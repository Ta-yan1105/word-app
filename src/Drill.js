// 訓練の本体：1問ずつ出し、レッドラインと自信の両方で答えを測る
import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { createSession, answerOf, heardOf, lineFor, sameText, grade, nextPace, dayOf, dayParts } from './engine';
import { speak, hush, dictate, canDictate, keepAwake } from './speech';
import { Redline, RedPen, Reveal, Say, SoundToggle, clock, sourceOf } from './ui';

const nextDay = (rec) => { const n = rec.d - dayOf(); if (n <= 1) return '明日'; const p = dayParts(rec.d); return `${p.m}/${p.d}`; };

/* ---------- 問いの見せ方 ---------- */
const initials = (s) => s.split(/\s+/).map((w) => w[0] + '＿').join(' ');

const Holes = ({ it, hint }) => {
  const { en } = it.ctx, out = []; let at = 0;
  it.blank.forEach(([a, b], i) => {
    out.push(en.slice(at, a), <span key={i} className="blank" style={{ minWidth: `${Math.max(3, (b - a) * 0.62)}em` }}>{hint ? initials(en.slice(a, b)) : ''}</span>); at = b;
  });
  return <p className={'en ' + (en.length > 260 ? 'long' : 'big')} lang="en">{out}{en.slice(at)}</p>;
};
const Cloze = ({ it, hint }) => <><p className="cue">{it.ja}</p><Holes it={it} hint={hint} />{hint && <p className="ja">{it.ctx.ja}</p>}</>;
const Question = ({ q, hint, plays, onPlay }) => {
  const { it, fmt } = q;
  if (fmt === 'cloze') return <Cloze it={it} hint={hint} />;
  if (fmt === 'recall') return <><p className="cue big">{it.ja}</p>{hint && <p className="hintline en">{initials(it.say)}</p>}</>;
  if (fmt === 'compose') return <><p className="cue big">{it.exJa}</p>{hint && <p className="hintline"><span className="en" lang="en">{it.en}</span>{it.ja}</p>}</>;
  if (fmt === 'rebuild') return <><ol className="chunks">{(it.chunks.length ? it.chunks : [it.ja]).map((c, i) => <li key={i}>{c}</li>)}</ol>{hint && <p className="hintline en">{initials(it.en)}</p>}</>;
  if (fmt === 'listen') return (
    <>
      <button className="replay" onClick={onPlay}>もう一度聞く{plays > 1 ? `（${plays}回）` : ''}</button>
      {it.voiced && it.type === 'phrase' && <Holes it={it} hint={hint} />}
      {hint && <p className="hintline">{it.type === 'sentence' ? it.ja : it.voiced ? it.ja : it.exJa}</p>}
    </>
  );
  return <><p className="cue big en" lang="en">{it.en}</p><p className="cue">{it.ja}</p>{hint && it.exEn && <p className="hintline en" lang="en">{it.exEn}</p>}</>;
};
const ORDER = {
  type: { cloze: '空所に入る英語を打つ', recall: 'この意味の英語を打つ', compose: '英語にして打つ', listen: '聞こえた英文を打つ', rebuild: 'この順のまま、英文に組み立てて打つ', own: 'この語句で、今日のことを1文書く' },
  voice: { cloze: '空所を埋めて、文ごと声に出す', recall: 'この意味の英語を声に出す', compose: '英語にして声に出す', listen: '聞こえた英文をそのまま声に出す', rebuild: 'この順のまま、英文に組み立てて声に出す', own: 'この語句で、今日のことを1文言う' },
};
const JUDGE = { compose: '伝わる英文になりましたか。', rebuild: '意味と形を再現できましたか。', own: '自然な英文になりましたか。' };

/** 答え合わせで読み上げる英文 */
const aloud = ({ it, fmt }) => (fmt === 'own' ? '' : fmt === 'listen' ? heardOf(it) : fmt === 'cloze' && it.ctx.en.length < 120 ? it.ctx.en : answerOf(it, fmt));

export default function Drill({ items, state, settings, setSettings, opts, onAnswer, onEnd, onClose, onSetup, onAgain }) {
  const [prog] = useState(() => ({ ...state.prog }));
  const [startPace] = useState(state.pace);
  const quiet = useRef(settings.mute); quiet.current = settings.mute;
  const [session] = useState(() => createSession({ items, prog, only: opts.only, pick: opts.pick, muted: () => quiet.current }));
  const [q, setQ] = useState(() => session.next());
  const [phase, setPhase] = useState('ask');                 // ask 出題中 → judge 自分で判定 / done 採点ずみ
  const [res, setRes] = useState(null);
  const [text, setText] = useState('');
  const [hint, setHint] = useState(false);
  const [plays, setPlays] = useState(0);
  const [mic, setMic] = useState(null);
  const [micNote, setMicNote] = useState('');
  const [left, setLeft] = useState(opts.minutes * 60);
  const [tally, setTally] = useState({ c: 0, k: 0, fk: 0, sec: 0, missed: [] });
  const endAt = useRef(Date.now() + opts.minutes * 60000), from = useRef(Date.now()), phaseAt = useRef(0);
  const box = useRef(null), top = useRef(null);
  const typing = settings.style === 'type';
  const line = q ? lineFor(q.it, q.fmt, settings.style, startPace) : 10;
  const answer = q ? answerOf(q.it, q.fmt) : '';

  const play = useCallback(() => { setPlays((n) => n + 1); speak(q ? heardOf(q.it) : '', { rate: settings.rate, voice: settings.voice, vary: settings.vary }); }, [q, settings]);

  /* 出題のたびに時計を合わせる */
  useEffect(() => {
    from.current = Date.now(); phaseAt.current = Date.now();
    if (q && q.fmt === 'listen') play();
    if (top.current) top.current.scrollTop = 0;
  }, [q]);                                                    // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const t = setInterval(() => setLeft(Math.ceil((endAt.current - Date.now()) / 1000)), 500);
    let off = () => {}, dead = false, away = 0;
    keepAwake().then((f) => { if (dead) f(); else off = f; });
    const vis = () => { if (document.hidden) away = Date.now(); else if (away) { const d = Date.now() - away; from.current += d; endAt.current += d; } };
    document.addEventListener('visibilitychange', vis);        // 別のアプリに移っていた時間は数えない
    return () => { dead = true; clearInterval(t); off(); hush(); document.removeEventListener('visibilitychange', vis); };
  }, []);

  const go = (p, r) => { phaseAt.current = Date.now(); setRes(r); setPhase(p); if (box.current) box.current.blur(); };
  const submit = (sure) => {
    if (phase !== 'ask') return;
    if (mic) mic.stop();
    const sec = (Date.now() - from.current) / 1000, given = text.trim();
    const r = { sec, sure: sure && !hint, fast: sec <= line && !hint && plays <= 2, given };
    const same = given && q.fmt !== 'own' && sameText(given, answer);
    if (typing && !given) go('done', { ...r, sure: false, ok: false });
    else if (same) go('done', { ...r, ok: true });
    else if (typing && ['cloze', 'recall', 'listen'].includes(q.fmt)) go('done', { ...r, ok: false });
    else go('judge', r);
    if (settings.auto) speak(aloud(q), { rate: settings.rate, voice: settings.voice });
  };

  const commit = (r) => {                                     // 「次へ」を押した時点で記録する（それまでは採点を直せる）
    const own = q.fmt === 'own' && r.ok && r.given ? r.given : '';
    const rec = grade(prog[q.it.k], { ...r, own });
    prog[q.it.k] = rec; session.after(q, r, rec);
    onAnswer(q, rec, r);
    const t = { c: tally.c + 1, k: tally.k + (r.ok ? 1 : 0), fk: tally.fk + (r.ok && r.fast ? 1 : 0), sec: tally.sec + r.sec, missed: r.ok || tally.missed.some((m) => m.it.k === q.it.k) ? tally.missed : [...tally.missed, { it: q.it, sure: r.sure }] };
    setTally(t);
    return t;
  };
  const advance = (r) => {
    const t = commit(r), over = Date.now() >= endAt.current, nx = over ? null : session.next();
    hush();
    flushSync(() => { setPhase('ask'); setRes(null); setText(''); setHint(false); setPlays(0); setMicNote(''); setQ(nx); });
    if (nx && typing && box.current) box.current.focus();      // 押した流れの中で合わせないと iPhone ではキーボードが出ない
    if (!nx) onEnd(t);
  };
  const quit = () => { const t = phase === 'done' ? commit(res) : tally; if (t.c) { setQ(null); onEnd(t); } else onSetup(); };
  const hide = () => {                                        // 記録はつけずに、この先出さない
    const rec = { ...(prog[q.it.k] || {}), x: 1, t: Date.now() };
    prog[q.it.k] = rec; onAnswer(q, rec, null); hush();
    const nx = session.next();
    setPhase('ask'); setRes(null); setText(''); setHint(false); setPlays(0); setQ(nx);
    if (!nx) { if (tally.c) onEnd(tally); else onSetup(); }
  };

  const toggleMic = () => {
    if (mic) { mic.stop(); return; }
    setMicNote('');
    setMic(dictate({ onText: setText, onEnd: () => setMic(null), onError: () => { setMic(null); setMicNote('この画面では声を拾えません。キーボードのマイクを使ってください。'); } }));
  };

  /* キーボード */
  const keys = useRef(null);
  keys.current = (e) => {
    if (!q || e.isComposing || e.repeat) return;
    if (e.key === 'Escape') { e.preventDefault(); quit(); return; }
    if (Date.now() - phaseAt.current < 250) return;            // 答えた Enter で、そのまま次へ進んでしまわないように
    const onBtn = e.target.tagName === 'BUTTON' || e.target.tagName === 'A';
    if (e.key === 'Enter' && !onBtn) {
      e.preventDefault();
      if (phase === 'ask') submit(!e.shiftKey);
      else if (phase === 'done') advance(res);
      else advance({ ...res, ok: !e.shiftKey });
    }
  };
  useEffect(() => { const f = (e) => keys.current(e); window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }, []);

  if (!q) return tally.c ? <Result tally={tally} before={startPace} prog={prog} rest={session.remaining()} onClose={onClose} onSetup={onSetup} onAgain={onAgain} /> : (
    <main className="page"><h1>出せる問題がありません</h1><p className="lead">選んだ範囲の問題は、出し終えています。</p><button className="btn" onClick={onSetup}>範囲を選び直す</button></main>
  );

  const ask = phase === 'ask', { it, fmt } = q;
  return (
    <main className="drill" ref={top}>
      <header>
        <button className="plain" onClick={quit}>終わる</button>
        <span className="num">{left > 0 ? clock(left) : '時間です。この問題で終わり'}</span>
        <span className="right"><span className="num">{tally.c + 1}問目</span>{fmt !== 'listen' && <SoundToggle settings={settings} setSettings={setSettings} />}</span>
      </header>
      <Redline key={q.no} line={line} stopped={!ask} />

      <section className="ask">
        <p className="task">{fmt === 'listen' && it.voiced && it.type === 'phrase' ? `聞こえた語句を、空所に${typing ? '打つ' : '入れて声に出す'}` : ORDER[settings.style][fmt]}{q.again && <span>もう一度</span>}{q.isNew && <span>初めて</span>}</p>
        {ask && <Question q={q} hint={hint} plays={plays} onPlay={play} />}
        {!ask && fmt === 'compose' && <p className="cue">{it.exJa}</p>}

        {ask && (typing || (canDictate && fmt !== 'listen')) && (
          <div className="answerbox">
            {(typing || mic || text) && <textarea ref={box} className="en" lang="en" rows={fmt === 'cloze' || fmt === 'recall' || (fmt === 'listen' && it.voiced && it.type === 'phrase') ? 1 : 3} value={text} onChange={(e) => setText(e.target.value)}
              placeholder={typing ? '' : '声がここに出ます'} aria-label="答え" autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck="false" autoFocus={typing} />}
            {canDictate && <button className={'mic' + (mic ? ' on' : '')} onClick={toggleMic}>{mic ? '止める' : '声で入れる'}</button>}
          </div>
        )}
        {micNote && <p className="small">{micNote}</p>}

        {ask && (
          <>
            <div className="two">
              <button className="btn solid" onClick={() => submit(true)}>自信あり</button>
              <button className="btn" onClick={() => submit(false)}>たぶん</button>
            </div>
            <div className="minor">
              {!hint && <button className="plain" onClick={() => setHint(true)}>ヒント</button>}
              {typing && <button className="plain" onClick={() => { const sec = (Date.now() - from.current) / 1000; go('done', { sec, sure: false, fast: false, given: '', ok: false }); }}>わからない</button>}
              <span className="keys">Enter＝自信あり　Shift＋Enter＝たぶん</span>
            </div>
          </>
        )}
      </section>

      {!ask && (
        <section className="answer" aria-live="polite">
          <Verdict phase={phase} res={res} line={line} />
          {res.given && phase === 'done' && !res.ok && <RedPen user={res.given} model={answer} />}
          {phase === 'judge' && fmt !== 'own' && (res.given ? <RedPen user={res.given} model={answer} /> : <p className="en big model" lang="en">{fmt === 'cloze' ? it.blank.map(([a, b]) => it.ctx.en.slice(a, b)).join(' … ') : answer}<Say text={answer} settings={settings} /></p>)}
          {phase === 'judge' && fmt === 'own' && res.given && <p className="en big" lang="en">{res.given}</p>}
          {phase === 'judge' && (
            <>
              <p className="ask-self">{fmt === 'compose' ? <>{JUDGE.compose}ねらいは <span className="en" lang="en">{it.en}</span> です。</> : JUDGE[fmt] || '合っていましたか。'}</p>
              <div className="two">
                <button className="btn solid" onClick={() => advance({ ...res, ok: true })}>できた</button>
                <button className="btn" onClick={() => advance({ ...res, ok: false })}>できなかった</button>
              </div>
            </>
          )}
          {phase === 'done' && (
            <div className="two">
              <button className="btn solid" onClick={() => advance(res)}>次へ</button>
              {!res.ok && res.given && <button className="btn" onClick={() => setRes({ ...res, ok: true })}>正解扱いにする</button>}
            </div>
          )}
          <Reveal it={it} rec={prog[it.k]} settings={settings} omit={phase === 'judge' && !res.given ? fmt : ''} />
          <button className="plain" onClick={hide}>この{it.type === 'sentence' ? '文' : '語句'}はもう出さない</button>
        </section>
      )}
    </main>
  );
}

const Verdict = ({ phase, res, line }) => {
  const t = `${res.sec.toFixed(1)}秒`;
  if (phase === 'judge') return <p className="verdict">{t}{res.sec > line && <em>レッドラインを{(res.sec - line).toFixed(1)}秒超えました</em>}</p>;
  if (res.ok) return <p className="verdict"><strong>正解</strong> {t}{res.sec > line && <em>レッドラインを{(res.sec - line).toFixed(1)}秒超えました</em>}</p>;
  return <p className="verdict"><strong className={res.given ? 'ng' : ''}>{res.given ? '不正解' : '答え'}</strong>{res.sure && <em>自信ありで外しました。優先して出します</em>}</p>;
};

/* ---------- 1回分の結果 ---------- */
function Result({ tally, before, prog, rest, onClose, onSetup, onAgain }) {
  const after = nextPace(before, tally.k, tally.fk);
  const inLine = tally.k ? Math.round((tally.fk / tally.k) * 100) : 0;
  return (
    <main className="page result">
      <h1>{tally.c}問中 {tally.k}問 正解</h1>
      <p className="lead">
        {!rest && '選んだ範囲の問題は、すべて出し終えました。'}
        {tally.k ? `正解のうち${inLine}%がレッドラインの内側でした。` : '間違えたものは明日もう一度出ます。'}
        {after < before && '次から制限時間を3%短くします。'}
        {after > before && '次から制限時間を4%長くします。'}
      </p>
      {tally.missed.length > 0 && (
        <>
          <h2>間違えたもの</h2>
          <ul className="rows">
            {tally.missed.map(({ it, sure }) => (
              <li key={it.k} className="row"><div><p className="en" lang="en">{it.en}</p><p className="ja">{it.ja}</p><p className="src">{sourceOf(it)}</p></div><span>{sure && <b className="red">自信ありで不正解</b>}{prog[it.k] && `次は${nextDay(prog[it.k])}`}</span></li>
            ))}
          </ul>
        </>
      )}
      <div className="stack">
        {rest > 0 && <button className="btn solid" onClick={onAgain}>同じ範囲でもう5分</button>}
        <button className={'btn' + (rest > 0 ? '' : ' solid')} onClick={onSetup}>範囲を選び直す</button>
        <button className="btn" onClick={onClose}>終わる</button>
      </div>
    </main>
  );
}
