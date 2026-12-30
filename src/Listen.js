// 聞き取り：朗読を聞いて、英語の問いに答える／書き取る
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PICKS, gradeCard } from './engine';
import { FILLS, FILL_UNIT, HEAR_MODES, dictKey, gradeOf, hearKey, holesOf, namesIn, sameWord, scoreOf } from './hearing';
import { labelOf, ordered } from './range';
import { makeChoice } from './reading';
import { Picks, Range, firstPick, inRange, num, restore, useGo, when } from './PagePicker';
import { SPEEDS, clipsOf, playClips, stopClip, unitsOf, warm } from './narration';
import { keepAwake } from './speech';
import { RedPen, Seg, sourceOf } from './ui';
import Pen, { isWriting } from './Pen';
import LoadNarration from './LoadNarration';

const SIZES = [5, 10, 0];
const Row = ({ label, options, value, onPick }) => (
  <section className="volume"><h2>{label}</h2><div className="modes line" role="group" aria-label={label}>{options.map(([v, l]) => <button key={String(v)} aria-pressed={value === v} onClick={() => onPick(v)}>{l}</button>)}</div></section>
);

/* ---------- 選ぶ ---------- */
function Setup({ pages, items, hears, voiced, state, settings, setSettings, sel, change, narration, onNarration, stale, onStart, onClose, plan }) {
  const { prog } = state, { mode } = sel, [picked, setPicked] = useState((plan && plan.pick) || '');
  const byPage = useMemo(() => { const m = new Map(); items.forEach((it) => { if (it.type !== 'sentence' || !voiced.has(it.src.id) || it.n < 4) return; if (!m.has(it.src.id)) m.set(it.src.id, []); m.get(it.src.id).push(it); }); return m; }, [items, voiced]);
  const has = useCallback((id) => (mode === 'q' ? hears.has(id) : byPage.has(id)), [mode, hears, byPage]);
  const usable = useMemo(() => pages.filter((p) => has(p.id)), [pages, has]), chosen = useMemo(() => ordered(inRange(usable, sel)), [usable, sel]);
  const all = useMemo(() => (mode === 'q' ? chosen.map((p) => ({ key: hearKey(p.id), hear: hears.get(p.id), page: p })) : chosen.flatMap((p) => byPage.get(p.id)).map((it) => ({ key: dictKey(it), it }))), [mode, chosen, hears, byPage]);
  const n = Object.fromEntries(Object.entries(PICKS).map(([k, [, f]]) => [k, all.filter((x) => f(prog[x.key])).length])), pick = firstPick(picked, n);
  const pool = all.filter((x) => PICKS[pick][1](prog[x.key])), out = mode === 'd' && sel.size ? pool.slice(0, sel.size) : pool, label = labelOf(chosen, usable), u = mode === 'q' ? '本' : '文';
  useEffect(() => { if (out[0]) warm(mode === 'q' ? out[0].hear.clips[0].t : voiced.get(out[0].it.src.id)[0].t); });
  useGo(plan, narration && narration.have.length ? n : {}, pick, () => onStart({ mode, list: out, first: sel.first, fill: sel.fill, label }));
  if (!narration || !narration.have.length) return (
    <main className="drill setup"><header><button className="plain" onClick={onClose}>戻る</button></header><h1>聞き取り</h1><p className="lead">はじめに、朗読をこの端末に読み込みます。1度だけです。</p><LoadNarration narration={narration} onLoaded={onNarration} first /></main>
  );
  return (
    <main className="drill setup">
      <header><button className="plain" onClick={onClose}>戻る</button></header>
      <h1>聞き取り</h1>
      <div className="modes line" role="group" aria-label="問題の種類">{Object.entries(HEAR_MODES).map(([k, l]) => <button key={k} aria-pressed={mode === k} onClick={() => change({ mode: k })}>{l}</button>)}</div>
      <p className="small lead3">{mode === 'q' ? '50秒ほどの朗読を1度聞いて、英語の問いに3つ答えます。TOEIC の説明文と同じ形です。' : sel.fill === 'pen' ? '朗読をくり返し聞きながら、Apple Pencil か指で書きます。原文と見比べて、自分で採点します。' : '朗読を聞いて書き取ります。長い文は、息つぎの所で区切って流します。'}</p>
      {stale && mode === 'q' && <p className="small red">聞き取り用の問いがまだ入っていません。設定の「教材を読み込み直す」で concepts.js を選んでください。それまでは、読解の問いで代わりをします。</p>}
      {mode === 'q' ? <Row label="問いを見るとき" options={[[true, '聞く前（TOEIC と同じ）'], [false, '聞いたあと（難しい）']]} value={sel.first} onPick={(first) => change({ first })} />
        : <div className="pairrow"><Row label="書く所" options={Object.entries(FILLS)} value={sel.fill} onPick={(fill) => change({ fill })} /><Row label="文の数" options={SIZES.map((x) => [x, x ? `${x}文` : 'すべて'])} value={sel.size} onPick={(size) => change({ size })} /></div>}
      <Row label="朗読の速さ" options={SPEEDS.map((v) => [v, `${v.toFixed(1)}倍`])} value={settings.nrate} onPick={(nrate) => setSettings({ nrate })} />
      <div className="cols">
        <section><h2>範囲</h2><Range pages={usable} count={(id) => (mode === 'q' ? `${hears.get(id).sec}秒・${hears.get(id).qs.length}問` : `${byPage.get(id).length}文`)} sel={sel} change={change} /></section>
        <section><h2>出す{mode === 'q' ? '朗読' : '文'}</h2><Picks n={n} pick={pick} onPick={setPicked} label="出す問題" /></section>
      </div>
      <div className="dock">
        <p>{label}{all.length > 0 && `　${num(all.length)}${u}のうち${num(all.filter((x) => (prog[x.key] || {}).n > 0).length)}${u}ができています`}</p>
        <button className="btn solid" disabled={!out.length} onClick={() => onStart({ mode, list: out, first: sel.first, fill: sel.fill, label })}>{out.length ? `${num(out.length)}${u}で始める` : '出す問題がありません'}</button>
      </div>
    </main>
  );
}

const useKeys = (f) => { const r = useRef(f); r.current = f; useEffect(() => { const h = (e) => { if (e.isComposing || e.repeat) return; r.current(e); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, []); };
const Line = ({ at, total }) => <div className="playline" role="presentation"><i style={{ transform: `scaleX(${total ? Math.min(1, at / total) : 0})` }} /></div>;

/** 聞き終えたあとの本文。文に触れると、その文が流れて訳が出る */
const Script = ({ clips, first = 0, hot = [], now, onTap }) => {
  const [show, setShow] = useState(() => new Set());
  const tap = (i) => { const s = new Set(show); if (s.has(i)) s.delete(i); else s.add(i); setShow(s); onTap(i); };
  return (
    <div className="passage en open" lang="en">
      {clips.map((c, i) => (
        <span key={i}><span className={'s' + (hot.includes(first + i) ? ' hot' : '') + (now === i ? ' now' : '')} role="button" tabIndex={0} onClick={() => tap(i)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); tap(i); } }}>{c.en}</span>{' '}{show.has(i) && <span className="tr" lang="ja">{c.ja}</span>}</span>
      ))}
    </div>
  );
};

/* ---------- 英語の問い ---------- */
function Ask({ x, set, last, onDone }) {
  const { hear, page } = x, [qs] = useState(() => hear.qs.map(makeChoice));
  const [phase, setPhase] = useState('ready'), [plays, setPlays] = useState(0), [at, setAt] = useState(0), [pick, setPick] = useState(() => qs.map(() => null)), [now, setNow] = useState(-1), [bad, setBad] = useState('');
  const from = useRef(0), top = useRef(null), done = phase === 'done', seeQ = set.first || phase === 'answer' || done, left = pick.filter((p) => p == null).length;
  useEffect(() => { window.scrollTo(0, 0); return stopClip; }, []);
  const listen = async () => {
    if (!from.current) from.current = Date.now();
    setBad(''); setAt(0); setPhase('play'); setPlays((n) => n + 1);
    try { await playClips(hear.clips, (t) => setAt(t)); } catch (e) { setBad('朗読を流せませんでした。もう一度押してください。'); setPlays((n) => n - 1); }
    setPhase((p) => (p === 'play' ? 'answer' : p));
  };
  const check = () => { stopClip(); setPhase('done'); setTimeout(() => top.current && top.current.scrollIntoView({ block: 'start' }), 30); };
  const again = async (i) => { setNow(i); await playClips(i < 0 ? hear.clips : [hear.clips[i]]).catch(() => {}); setNow((n) => (n === i ? -1 : n)); };
  const hits = qs.filter((q, i) => pick[i] != null && q.options[pick[i]].ok).length;
  const next = () => { stopClip(); onDone({ hits, n: qs.length, plays, sec: (Date.now() - from.current) / 1000 / qs.length, oks: qs.map((q, i) => pick[i] != null && q.options[pick[i]].ok) }); };
  useKeys((e) => {
    if (e.key !== 'Enter' || ['BUTTON', 'A'].includes(e.target.tagName)) return; e.preventDefault();
    if (phase === 'ready') listen(); else if (phase === 'answer' && !left) check(); else if (done) next();
  });
  return (
    <>
      <p className="src">{page.book} {page.badge}　約{hear.sec}秒</p>
      <Line at={phase === 'play' ? at : phase === 'ready' ? 0 : 1} total={phase === 'play' ? hear.sec : 1} />
      {bad && <p className="small red" role="alert">{bad}</p>}
      {done && <p className="verdict" ref={top}><strong className={hits === qs.length ? '' : 'ng'}>{qs.length}問中 {hits}問 正解</strong>{plays > 1 && <em className="calm">{plays}回聞きました</em>}</p>}
      {!seeQ && <p className="lead wait">{phase === 'ready' ? '問いは、聞き終わると出ます。' : '聞いています。'}</p>}
      {seeQ && qs.map((q, i) => (
        <section className="hq" key={i}>
          <p className="en ask-en" lang="en">{i + 1}. {q.q}</p>
          <ol className="options">{q.options.map((o, k) => <li key={k}><button aria-pressed={pick[i] === k} disabled={done} className={done ? (o.ok ? 'ok' : pick[i] === k ? 'ng' : '') : ''} onClick={(e) => { e.currentTarget.blur(); setPick(pick.map((p, j) => (j === i ? k : p))); }}><b>{'ABCD'[k]}</b><span className="en" lang="en">{o.t}</span></button></li>)}</ol>
          {done && <div className="why"><p>{q.why}</p></div>}
        </section>
      ))}
      {done && <section className="panel"><div className="phead"><h2>流れた英文</h2><button className="plain" onClick={() => (now === -2 ? stopClip() : (setNow(-2), playClips(hear.clips).catch(() => {}).then(() => setNow((n) => (n === -2 ? -1 : n)))))}>{now === -2 ? '止める' : '通して聞く'}</button></div><Script clips={hear.clips} first={hear.first} hot={qs.flatMap((q) => q.from)} now={now} onTap={again} /><p className="small">下線は、答えの根拠になる文です。文に触れると、その文が流れて訳が出ます。</p></section>}
      <div className="dock">
        {phase === 'ready' && <button className="btn solid" onClick={listen}>朗読を流す</button>}
        {phase === 'play' && <button className="btn" onClick={() => stopClip()}>止める</button>}
        {phase === 'answer' && <div className="two"><button className="btn" onClick={listen}>もう一度聞く</button><button className="btn solid" disabled={left > 0} onClick={check}>{left ? `あと${left}問` : '答え合わせ'}</button></div>}
        {done && <button className="btn solid" onClick={next}>{last ? '結果を見る' : '次の朗読へ'}</button>}
      </div>
    </>
  );
}

/* ---------- ディクテーション ---------- */
const Names = ({ en }) => { const n = useMemo(() => namesIn(en), [en]); return n.length > 0 && <p className="small names">名前と数：<span className="en" lang="en">{n.join('、')}</span></p>; };
const WriteBox = ({ value, onChange, box }) => <textarea ref={box} className="en" lang="en" rows={2} value={value} onChange={(e) => onChange(e.target.value.replace(/\n/g, ' '))} aria-label="聞こえた英語" autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck="false" autoFocus />;

function Dictate({ x, set, last, onDone }) {
  const { it } = x, clip = useMemo(() => (clipsOf(it.src.id) || []).find((c) => c.en === it.en), [it]);
  const units = useMemo(() => (set.fill === 'all' ? unitsOf(clip) : [{ en: clip.en, t: clip.t, from: clip.from, to: clip.to }]), [clip, set.fill]);
  const [holes] = useState(() => (set.fill === 'part' ? holesOf(it) : [])), [fills, setFills] = useState(() => holes.map(() => ''));
  const [at, setAt] = useState(0), [text, setText] = useState(''), [phase, setPhase] = useState('write'), [got, setGot] = useState([]), [extra, setExtra] = useState(0), [bad, setBad] = useState('');
  const from = useRef(Date.now()), plays = useRef(0), box = useRef(null), ins = useRef([]), stamp = useRef(0), u = units[at], whole = phase === 'done';
  const hear = useCallback(async (c, count = true) => {
    if (count) { plays.current++; if (plays.current > 1) setExtra((n) => n + 1); }
    setBad(''); try { await playClips([c]); } catch (e) { setBad('「もう一度聞く」を押すと流れます。'); }
  }, []);
  useEffect(() => { window.scrollTo(0, 0); return stopClip; }, []);
  useEffect(() => { plays.current = 0; hear(units[at]); if (box.current) box.current.focus(); }, [at]);   // eslint-disable-line react-hooks/exhaustive-deps
  const total = (list) => list.reduce((a, r) => ({ ok: a.ok + r.ok, n: a.n + r.n }), { ok: 0, n: 0 });

  const check = (given = text.trim()) => { stopClip(); stamp.current = Date.now(); setGot([...got, { given, ...scoreOf(given, u.en) }]); setPhase('look'); if (box.current) box.current.blur(); };
  const checkHoles = () => { stopClip(); stamp.current = Date.now(); setGot(holes.map(([a, b], i) => { const m = clip.en.slice(a, b), ok = sameWord(fills[i], m); return { given: fills[i], n: 1, ok: ok ? 1 : 0 }; })); setPhase('done'); hear(clip, false); };
  const forward = () => { if (at < units.length - 1) { setText(''); setPhase('write'); setAt(at + 1); } else { stamp.current = Date.now(); setPhase('done'); hear(clip, false); } };
  const t = total(got), g = whole ? gradeOf(t.ok, t.n, extra) : '';
  const next = () => { stopClip(); onDone({ g, ok: t.ok, n: t.n, sec: (Date.now() - from.current) / 1000 }); };
  useKeys((e) => {
    if (e.key !== 'Enter' || Date.now() - stamp.current < 250 || ['BUTTON', 'A'].includes(e.target.tagName)) return; e.preventDefault();
    if (phase === 'write' && set.fill === 'part') { const i = ins.current.indexOf(e.target), k = fills.findIndex((f, j) => !f.trim() && j !== i); if (k >= 0 && i >= 0) ins.current[k].focus(); else checkHoles(); }
    else if (phase === 'write') { if (text.trim()) check(); else hear(u); }
    else if (phase === 'look') forward(); else next();
  });

  const cloze = () => {
    const out = []; let p = 0;
    holes.forEach(([a, b], i) => {
      const m = clip.en.slice(a, b), ok = whole && got[i].ok;
      out.push(clip.en.slice(p, a), whole
        ? <span key={i} className={'gap ' + (ok ? 'ok' : 'ng')}>{ok ? m : <><ins>{m}</ins>{got[i].given && <del>{got[i].given}</del>}</>}</span>
        : <input key={i} ref={(el) => { ins.current[i] = el; }} className="hole-in en" lang="en" value={fills[i]} style={{ width: `${Math.max(3, m.length * 0.62 + 1)}em` }} onChange={(e) => setFills(fills.map((f, j) => (j === i ? e.target.value : f)))} aria-label={`空所${i + 1}`} autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck="false" autoFocus={i === 0} />);
      p = b;
    });
    return <p className="en big dict" lang="en">{out}{clip.en.slice(p)}</p>;
  };
  return (
    <>
      <p className="src">{sourceOf(it)}{units.length > 1 && !whole && `　区切り ${at + 1} / ${units.length}`}</p>
      {bad && <p className="small red" role="status">{bad}</p>}
      {!whole && <Names en={it.en} />}
      {set.fill === 'all' && got.map((r, i) => <div key={i} className="written">{r.given ? <RedPen user={r.given} model={units[i].en} /> : <p className="redpen en" lang="en"><span className="ins"><ins>{units[i].en}</ins></span></p>}</div>)}
      {set.fill === 'all' && phase === 'write' && <div className="answerbox"><WriteBox value={text} onChange={setText} box={box} /></div>}
      {set.fill === 'part' && cloze()}
      {whole && (
        <section className="answer">
          <p className="verdict"><strong className={g === 'again' ? 'ng' : ''}>{t.n}{set.fill === 'all' ? '語' : 'か所'}中 {t.ok}{set.fill === 'all' ? '語' : 'か所'}</strong>{g === 'again' && <em>もう一度出します</em>}</p>
          {set.fill === 'all' && <p className="en big" lang="en">{it.en}</p>}
          <p className="ja">{it.ja}</p>
          {it.keys.length > 0 && <ul className="words">{it.keys.map((k, i) => <li key={i}><span className="en" lang="en">{k.en}</span><span>{k.ja}</span></li>)}</ul>}
        </section>
      )}
      <div className="dock">
        {phase === 'write' && set.fill === 'all' && <div className="three"><button className="btn" onClick={() => { hear(u); box.current.focus(); }}>もう一度聞く</button><button className="btn solid" disabled={!text.trim()} onClick={() => check()}>確かめる</button><button className="btn" onClick={() => check('')}>わからない</button></div>}
        {phase === 'write' && set.fill === 'part' && <div className="two"><button className="btn" onClick={() => hear(u)}>もう一度聞く</button><button className="btn solid" onClick={checkHoles}>答え合わせ</button></div>}
        {phase === 'look' && <div className="two"><button className="btn" onClick={() => hear(u, false)}>もう一度聞く</button><button className="btn solid" onClick={forward}>{at < units.length - 1 ? '次の区切りへ' : '文を通して聞く'}</button></div>}
        {whole && <div className="two"><button className="btn" onClick={() => hear(clip, false)}>もう一度聞く</button><button className="btn solid" onClick={next}>{last ? '結果を見る' : '次の文へ'}</button></div>}
        {phase === 'write' && <p className="keyhint">Enter：{set.fill === 'all' ? '確かめる（書く前なら、もう一度聞く）' : '次の空所へ・答え合わせ'}</p>}
      </div>
    </>
  );
}

/* ---------- 手書きの書き取り ---------- */
function Handwrite({ x, last, settings, setSettings, rec, onDone }) {
  const { it } = x, clip = useMemo(() => (clipsOf(it.src.id) || []).find((c) => c.en === it.en), [it]), units = useMemo(() => unitsOf(clip), [clip]);
  const [open, setOpen] = useState(false), [part, setPart] = useState(-1), [loop, setLoop] = useState(false), [on, setOn] = useState(false), [bad, setBad] = useState('');   // part: 流す区切り（-1 は文ぜんぶ）
  const from = useRef(Date.now()), turn = useRef(0), again = useRef(loop), top = useRef(null); again.current = loop;
  const play = useCallback(async (i) => {
    const no = ++turn.current, c = i < 0 ? clip : units[i]; setPart(i); setOn(true); setBad('');
    try {
      do {
        if (!(await playClips([c])) || no !== turn.current) return;
        if (again.current) await new Promise((ok) => { setTimeout(ok, Math.max(1500, (c.to - c.from) * 700)); });   // くり返すときは、書く間をあける
        if (no !== turn.current) return;
      } while (again.current);
    } catch (e) { if (no === turn.current) setBad('「流す」を押すと聞けます。'); }
    if (no === turn.current) setOn(false);
  }, [clip, units]);
  const stop = () => { turn.current++; stopClip(); setOn(false); };
  useEffect(() => { const t = turn; window.scrollTo(0, 0); play(-1); return () => { t.current++; stopClip(); }; }, [play]);
  const show = () => { if (isWriting()) return; stop(); setLoop(false); again.current = false; setOpen(true); play(-1); setTimeout(() => top.current && top.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 60); };
  const done = (g) => { if (isWriting()) return; stop(); onDone({ g, ok: g === 'again' ? 0 : 1, n: 1, sec: (Date.now() - from.current) / 1000 }); };
  useKeys((e) => { if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); if (on) stop(); else play(part); } });
  return (
    <>
      <p className="src">{sourceOf(it)}</p>
      {bad && <p className="small red" role="status">{bad}</p>}
      {!open && <Names en={it.en} />}
      <div className="reel left">
        <div><button className="btn solid" onClick={() => (on ? stop() : play(part))}>{on ? '止める' : '流す'}</button><button className="btn" aria-pressed={loop} onClick={() => { const v = !loop; setLoop(v); again.current = v; if (v && !on) play(part); }}>くり返す{loop ? '：入' : ''}</button></div>
        <div>
          {units.length > 1 && <Seg label="流す所" options={[[-1, '全体'], ...units.map((_, i) => [i, String(i + 1)])]} value={part} onPick={play} />}
          <Seg label="速さ" options={SPEEDS.map((v) => [v, v.toFixed(1)])} value={settings.nrate} onPick={(nrate) => setSettings({ nrate })} />
        </div>
      </div>
      <Pen red={open} text={it.en} label="聞こえた英語を書く欄" />
      {open && (
        <section className="answer" ref={top}>
          <p className="en big" lang="en">{it.en}</p>
          <p className="ja">{it.ja}</p>
          {it.keys.length > 0 && <ul className="words">{it.keys.map((k, i) => <li key={i}><span className="en" lang="en">{k.en}</span><span>{k.ja}</span></li>)}</ul>}
        </section>
      )}
      <div className="dock">
        {open ? <><p>書いた字と原文を見比べて選びます。{last && '選ぶと結果が出ます。'}</p><div className="three">{[['again', 'もう一度'], ['good', 'できた'], ['easy', '余裕']].map(([g, l]) => <button key={g} className={'btn ' + (g === 'good' ? 'solid' : g)} onClick={() => done(g)}>{l}<small>{g === 'again' ? '今日' : when(gradeCard(rec, g).d)}</small></button>)}</div></>
          : <button className="btn solid" onClick={show}>書けたら原文を見る</button>}
      </div>
    </>
  );
}

/* ---------- 進行 ---------- */
export default function Listen({ pages, items, hears, voiced, narration, onNarration, stale, state, settings, setSettings, onPage, onEnd, onClose, plan }) {
  const [set, setSet] = useState(null), [no, setNo] = useState(0), [out, setOut] = useState([]), [over, setOver] = useState(false), sum = useRef({ c: 0, sec: 0 });
  const sel = useMemo(() => { const r = restore(settings.hear, pages.filter((p) => voiced.has(p.id))); return { ...r, mode: HEAR_MODES[r.mode] ? r.mode : 'q', fill: FILLS[r.fill] ? r.fill : 'all' }; }, [settings.hear, pages, voiced]);
  useEffect(() => { let off = () => {}, dead = false; keepAwake().then((f) => { if (dead) f(); else off = f; }); return () => { dead = true; off(); stopClip(); }; }, []);
  const finish = () => { stopClip(); if (sum.current.c) onEnd({ ...sum.current, k: 0, fk: 0 }); setOver(true); window.scrollTo(0, 0); };
  const start = (s) => { sum.current = { c: 0, sec: 0 }; setOut([]); setNo(0); setOver(false); setSet({ ...s, id: Date.now() }); };
  if (!set) return <Setup {...{ pages, items, hears, voiced, narration, onNarration, stale, state, settings, setSettings, sel, onClose, plan }} change={(x) => setSettings({ hear: { ...sel, ...x } })} onStart={start} />;
  if (over) return <Done out={out} set={set} rest={set.list.length - no} prog={state.prog} onAgain={(list) => start({ ...set, list })} onNext={() => { setOver(false); }} onSetup={() => { setSet(null); window.scrollTo(0, 0); }} onClose={onClose} />;
  const x = set.list[no], last = no === set.list.length - 1;
  const save = (r) => {
    const g = set.mode === 'q' ? (r.hits === r.n ? 'good' : 'again') : r.g;
    const logs = set.mode === 'q' ? r.oks.map((ok) => ({ ok, sec: r.sec })) : [{ ok: g !== 'again', sec: r.sec }];
    onPage({ [x.key]: gradeCard(state.prog[x.key], g) }, logs, set.mode === 'q' ? 'hear' : 'dict');
    sum.current = { c: sum.current.c + logs.length, sec: sum.current.sec + logs.reduce((a, l) => a + l.sec, 0) };
    setOut((o) => [...o, { x, g, a: set.mode === 'q' ? r.hits : r.ok, n: r.n, plays: r.plays }]); setNo(no + 1);
    if (last) finish(); else window.scrollTo(0, 0);
  };
  const Body = set.mode === 'q' ? Ask : set.fill === 'pen' ? Handwrite : Dictate;
  return (
    <main className={'drill read listen' + (set.mode === 'd' && set.fill === 'pen' ? ' hand' : '')}>
      <header><button className="plain" onClick={() => (out.length ? finish() : (stopClip(), setSet(null)))}>終わる</button><span className="num">{no + 1} / {num(set.list.length)}{set.mode === 'q' ? '本' : '文'}</span></header>
      <Body key={set.id + '/' + no} x={x} set={set} last={last} rec={state.prog[x.key]} settings={settings} setSettings={setSettings} onDone={save} />
    </main>
  );
}

function Done({ out, set, rest, prog, onAgain, onNext, onSetup, onClose }) {
  const q = set.mode === 'q', a = out.reduce((s, r) => s + r.a, 0), n = out.reduce((s, r) => s + r.n, 0), miss = out.filter((r) => r.g === 'again'), u = q ? '本' : '文', hu = FILL_UNIT[set.fill], hand = !q && set.fill === 'pen';
  return (
    <main className="page result">
      <h1>{q ? `${n}問中 ${a}問 正解` : `${n}${hu}中 ${a}${hu}${hand ? ' できました' : `（${n ? Math.round((a / n) * 100) : 0}%）`}`}</h1>
      <ul className="rows">{out.map(({ x, g, a: h, n: m, plays }, i) => <li key={i} className="row"><div>{q ? <p>{x.page.badge}　{x.page.name}</p> : <p className="en" lang="en">{x.it.en}</p>}{plays > 1 && <p className="src">{plays}回聞きました</p>}</div><span><b className={g === 'again' ? 'red' : ''}>{hand ? { again: 'もう一度', good: 'できた', easy: '余裕' }[g] : `${h} / ${m}`}</b>{prog[x.key] && when(prog[x.key].d) === '今日' ? '今日もう一度' : prog[x.key] ? `次は${when(prog[x.key].d)}` : ''}</span></li>)}</ul>
      <div className="stack">
        {rest > 0 && <button className="btn solid" onClick={onNext}>続ける（残り{rest}{u}）</button>}
        {miss.length > 0 && <button className={'btn' + (rest > 0 ? '' : ' solid')} onClick={() => onAgain(miss.map((r) => r.x))}>間違えた{q ? '朗読' : '文'}だけ、もう一度（{miss.length}{u}）</button>}
        <button className={'btn' + (rest > 0 || miss.length ? '' : ' solid')} onClick={onSetup}>範囲を選び直す</button>
        <button className="btn" onClick={onClose}>終わる</button>
      </div>
    </main>
  );
}
