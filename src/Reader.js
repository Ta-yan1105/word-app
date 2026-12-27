// 読解：本文を1ページ読み、内容の問い・穴埋め・抜けた文を戻す問題に答える
import { useEffect, useMemo, useRef, useState } from 'react';
import { PICKS, gradeCard, sameText } from './engine';
import { labelOf, ordered } from './range';
import { READ_MODES, countOf, makeChoice, makeCloze, makeInsert, readKey } from './reading';
import { Picks, Range, firstPick, inRange, num, restore, when } from './PagePicker';
import { hush } from './speech';
import { Redline, Say, SoundToggle } from './ui';

const pageName = (p) => p.title.replace(/（.*$/, '');
const NUM = ['①', '②', '③', '④'];

/* ---------- 選ぶ ---------- */
function Setup({ pages, passages, state, sel, change, onStart, onClose }) {
  const { prog } = state, { mode } = sel, [picked, setPicked] = useState('');
  const by = useMemo(() => new Map(passages.map((p) => [p.id, p])), [passages]);
  const usable = useMemo(() => pages.filter((x) => by.has(x.id) && countOf(by.get(x.id), mode) > 0), [pages, by, mode]);
  const all = useMemo(() => ordered(inRange(usable, sel)).map((x) => by.get(x.id)), [usable, sel, by]);
  const rec = (p) => prog[readKey(p, mode)];
  const n = Object.fromEntries(Object.entries(PICKS).map(([k, [, f]]) => [k, all.filter((p) => f(rec(p))).length])), pick = firstPick(picked, n);
  const out = all.filter((p) => PICKS[pick][1](rec(p))), label = labelOf(inRange(usable, sel), usable);
  return (
    <main className="drill setup">
      <header><button className="plain" onClick={onClose}>戻る</button></header>
      <h1>読解</h1>
      <div className="modes three3" role="group" aria-label="問題の種類">{Object.entries(READ_MODES).map(([k, l]) => <button key={k} aria-pressed={mode === k} onClick={() => change({ mode: k })}>{l}</button>)}</div>
      <p className="small lead3">{{ c: '1ページ読んでから、英語の問いに答えます。読む速さも測ります。', b: '本文の語句が抜けています。流れを読んで埋めます。抜ける場所は毎回変わります。', i: '本文から1文抜けています。前後のつながりを読んで、元の場所を選びます。' }[mode]}</p>
      {mode === 'b' && <div className="pick">{[[false, '選んで埋める'], [true, '打って埋める']].map(([v, l]) => <label key={l}><input type="radio" name="fill" checked={sel.type === v} onChange={() => change({ type: v })} />{l}</label>)}</div>}
      <div className="cols">
        <section><h2>範囲</h2><Range pages={usable} count={(id) => `${countOf(by.get(id), mode)}${mode === 'b' ? 'か所' : '問'}`} sel={sel} change={change} /></section>
        <section><h2>出すページ</h2><Picks n={n} pick={pick} onPick={setPicked} label="出すページ" /></section>
      </div>
      <div className="dock">
        <p>{label}{all.length > 0 && `　${num(all.length)}ページのうち${num(all.filter((p) => (rec(p) || {}).n > 0).length)}ページがクリアずみ`}</p>
        <button className="btn solid" disabled={!out.length} onClick={() => onStart({ list: out, mode, label })}>{out.length ? `${num(out.length)}ページで始める` : '出すページがありません'}</button>
      </div>
    </main>
  );
}

/* ---------- 本文 ---------- */
/** open になると、文に触れるたびに訳が出る。hot は根拠の文 */
const Text = ({ sents, hot = [], open, body, before, settings }) => {
  const [show, setShow] = useState(() => new Set());
  const flip = (i) => { const s = new Set(show); if (s.has(i)) s.delete(i); else s.add(i); setShow(s); };
  return (
    <div className={'passage en' + (open ? ' open' : '')} lang="en">
      {sents.map((s, i) => (
        <span key={i}>
          {before && before(i)}
          <span id={'s' + i} className={'s' + (hot.includes(i) ? ' hot' : '')} {...(open ? { role: 'button', tabIndex: 0, onClick: () => flip(i), onKeyDown: (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); flip(i); } } } : {})}>{body ? body(s, i) : s.en}</span>{' '}
          {show.has(i) && <span className="tr" lang="ja">{s.ja}<Say text={s.en} settings={settings} /></span>}
        </span>
      ))}
    </div>
  );
};
const useEnter = (f) => { const r = useRef(f); r.current = f; useEffect(() => { const h = (e) => { if (e.isComposing || e.repeat) return; r.current(e); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, []); };
const jump = (id) => { const el = document.getElementById(id); if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); };

/* ---------- 内容の問い ---------- */
function Content({ p, settings, last, hold, onDone }) {
  const [qs] = useState(() => [...p.mc.map(makeChoice), ...p.open.slice(0, 1).map((o) => ({ open: true, ...o }))]);
  const [at, setAt] = useState(-1), [pick, setPick] = useState(null), [done, setDone] = useState(false), [ticks, setTicks] = useState({}), [ja, setJa] = useState(false);
  const [log, setLog] = useState([]), [wpm, setWpm] = useState(0);
  const from = useRef(Date.now()), panel = useRef(null), q = qs[at], end = done && at === qs.length - 1;
  const step = () => { setAt(at + 1); setPick(null); setDone(false); setJa(false); setTicks({}); from.current = Date.now(); setTimeout(() => panel.current && panel.current.scrollIntoView({ block: 'start', behavior: 'smooth' }), 30); };
  const go = () => { const sec = (Date.now() - from.current) / 1000, w = Math.round((p.words / sec) * 60); setWpm(w >= 40 && w <= 600 ? w : 0); setLog([{ sec, reading: true }]); step(); };
  const judge = (ok) => { const r = [...log, { ok, sec: (Date.now() - from.current) / 1000 }]; setLog(r); setDone(true); if (!q.open) { if (at === qs.length - 1) hold.current = { log: r, wpm }; setTimeout(() => jump('why'), 40); } return r; };
  const next = (r = log) => (at === qs.length - 1 ? onDone({ log: r, wpm }) : step());
  useEnter((e) => {
    if (e.target.tagName === 'BUTTON' && e.key === 'Enter') return;
    if (q && !q.open && !done && /^[1-4]$/.test(e.key)) setPick(+e.key - 1);
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (at < 0) go(); else if (q.open && !done) setDone(true); else if (!q.open && !done) { if (pick != null) judge(q.options[pick].ok); } else if (!q.open) next();
  });
  return (
    <>
      <div className="reader">
        <div>{at < 0 && <Redline line={p.words * 0.3} />}<Text sents={p.sents} hot={done && q.from ? q.from : []} open={end} settings={settings} />{end && <p className="small">文に触れると、訳が出ます。</p>}</div>
        {q && (
          <section className="panel" ref={panel}>
            {wpm > 0 && at === 0 && !done && <p className="small">{p.words}語を1分あたり{wpm}語で読みました。</p>}
            <p className="task">{q.open ? `自分の言葉で答える（${q.type}）` : `内容の問い ${at + 1}`}</p>
            <p className="en ask-en" lang="en">{q.q}</p>
            {q.open ? (
              <>
                {ja ? <p className="ja">{q.j}</p> : <button className="plain" onClick={() => setJa(true)}>日本語で見る</button>}
                {done && <><h2>要点</h2><ul className="ticks">{q.p.map((x, i) => <li key={i}><label><input type="checkbox" checked={!!ticks[i]} onChange={(e) => setTicks({ ...ticks, [i]: e.target.checked })} /><span>{x}</span></label></li>)}</ul><h2>答えの例</h2><p className="en" lang="en">{q.a}<Say text={q.a} settings={settings} /></p></>}
              </>
            ) : (
              <ol className="options">{q.options.map((o, i) => <li key={i}><button aria-pressed={pick === i} disabled={done} className={done ? (o.ok ? 'ok' : pick === i ? 'ng' : '') : ''} onClick={() => setPick(i)}><b>{i + 1}</b><span className="en" lang="en">{o.t}</span></button></li>)}</ol>
            )}
            {done && !q.open && <div className="why" id="why"><p className="verdict"><strong className={q.options[pick].ok ? '' : 'ng'}>{q.options[pick].ok ? '正解' : '不正解'}</strong></p><p>{q.why}</p>{q.from.length > 0 && <button className="plain" onClick={() => jump('s' + q.from[0])}>根拠の文を見る</button>}</div>}
          </section>
        )}
      </div>
      <div className="dock">
        {at < 0 ? <button className="btn solid" onClick={go}>読み終えた（問いに進む）</button>
          : !done ? <div className="two"><button className="btn" onClick={() => jump('s0')}>本文に戻る</button>{q.open ? <button className="btn solid" onClick={() => setDone(true)}>答えを見る</button> : <button className="btn solid" disabled={pick == null} onClick={() => judge(q.options[pick].ok)}>答える</button>}</div>
            : q.open ? <div className="two"><button className="btn solid" onClick={() => next(judge(true))}>言えた</button><button className="btn" onClick={() => next(judge(false))}>言えなかった</button></div>
              : <button className="btn solid" onClick={() => next()}>{at < qs.length - 1 ? '次の問いへ' : last ? '結果を見る' : '次のページへ'}</button>}
      </div>
    </>
  );
}

/* ---------- 穴埋め ---------- */
function Cloze({ p, passages, state, settings, typing, last, hold, onDone, onAgain }) {
  const [{ blanks, bank }] = useState(() => makeCloze(p, passages, state.prog));
  const [fill, setFill] = useState(() => blanks.map(() => (typing ? '' : null))), [on, setOn] = useState(0), [done, setDone] = useState(false), [res, setRes] = useState(null);
  const from = useRef(Date.now()), box = useRef(null), text = (i) => (typing ? fill[i] : fill[i] == null ? '' : bank[fill[i]]);
  const empty = (f, after = -1) => { const k = f.findIndex((x, i) => i > after && (x == null || x === '')); return k >= 0 ? k : f.findIndex((x) => x == null || x === ''); };
  const put = (i, v, move) => { const f = [...fill]; f[i] = v; setFill(f); if (move) { const k = empty(f, i); setOn(k < 0 ? i : k); } };
  const full = empty(fill) < 0;
  const check = () => { const sec = (Date.now() - from.current) / 1000, r = blanks.map((b, i) => ({ b, given: text(i), ok: sameText(text(i), b.ans) })); setRes({ r, sec }); setDone(true); hush(); hold.current = { log: r.map((x) => ({ ok: x.ok, sec: sec / r.length })), blanks: r, typed: typing }; };
  const finish = (f) => f(hold.current);
  useEffect(() => {                                            // iPhone でキーボードが出ても、入力欄が隠れないようにする
    const v = window.visualViewport, root = document.documentElement; if (!typing || !v) return undefined;
    const fit = () => root.style.setProperty('--kb', `${Math.max(0, window.innerHeight - v.height - v.offsetTop)}px`);
    v.addEventListener('resize', fit); v.addEventListener('scroll', fit);
    return () => { v.removeEventListener('resize', fit); v.removeEventListener('scroll', fit); root.style.removeProperty('--kb'); };
  }, [typing]);
  const pickBlank = (i) => { if (!typing && fill[i] != null) put(i, null); setOn(i); if (typing && box.current) box.current.focus(); };
  useEnter((e) => {
    if (e.key !== 'Enter' || (e.target.tagName === 'BUTTON')) return;
    e.preventDefault();
    if (done) finish(onDone); else if (typing && !full && text(on).trim()) setOn(empty(fill, on)); else if (full) check();
  });
  const body = (s, i) => {
    const out = []; let at = 0;
    blanks.forEach((b, k) => {
      if (b.s !== i) return;
      const t = text(k), r = done && res.r[k];
      out.push(s.en.slice(at, b.a), done
        ? <span key={k} className={'gap ' + (r.ok ? 'ok' : 'ng')}><sup>{k + 1}</sup>{r.ok ? b.ans : <><ins>{b.ans}</ins>{t && <del>{t}</del>}</>}</span>
        : <button key={k} type="button" className={'gap' + (on === k ? ' on' : '')} onClick={() => pickBlank(k)} aria-label={`空所${k + 1}`}><sup>{k + 1}</sup>{t || <i />}</button>);
      at = b.b;
    });
    return <>{out}{s.en.slice(at)}</>;
  };
  useEffect(() => { if (done) window.scrollTo({ top: 0, behavior: 'smooth' }); }, [done]);
  const good = done && res.r.filter((x) => x.ok).length;
  return (
    <>
      <div className="reader">
        <div>{done && <p className="verdict"><strong>{blanks.length}か所中 {good}か所 正解</strong></p>}<Text sents={p.sents} body={body} open={done} settings={settings} />{done && <p className="small">文に触れると、訳が出ます。</p>}</div>
        {done && <section className="panel"><h2>抜けていた語句</h2><ul className="rows">{res.r.map(({ b, ok }, i) => <li key={i} className="row"><div><p className="en" lang="en">{i + 1}　{b.en}<Say text={b.ans} settings={settings} /></p><p className="ja">{b.ja}</p></div><span>{ok ? '正解' : <b className="red">不正解</b>}</span></li>)}</ul></section>}
      </div>
      <div className="dock">
        {done ? <div className="two"><button className="btn" onClick={() => finish(onAgain)}>別の穴でもう一度</button><button className="btn solid" onClick={() => finish(onDone)}>{last ? '結果を見る' : '次のページへ'}</button></div> : (
          <>
            {typing ? <div className="answerbox"><textarea ref={box} className="en" lang="en" rows={1} value={text(on)} onChange={(e) => put(on, e.target.value.replace(/\n/g, ''))} aria-label={`空所${on + 1}の答え`} placeholder={`(${on + 1})`} autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck="false" /></div>
              : <div className="bank" role="group" aria-label="語群">{bank.map((w, i) => { const used = fill.indexOf(i); return <button key={i} type="button" className={'en' + (used >= 0 ? ' used' : '')} onClick={() => (used >= 0 ? (put(used, null), setOn(used)) : put(on, i, true))}>{w}</button>; })}</div>}
            <div className="two">{typing && <button className="btn" onClick={() => { const k = (on + 1) % blanks.length; setOn(k); if (box.current) box.current.focus(); }}>次の空所</button>}<button className="btn solid" disabled={!typing && !full} onClick={check}>答え合わせ</button></div>
          </>
        )}
      </div>
    </>
  );
}

/* ---------- 抜けた文を戻す ---------- */
function Insert({ p, settings, last, hold, onDone, onAgain }) {
  const [m] = useState(() => makeInsert(p)), [pick, setPick] = useState(null), [done, setDone] = useState(false), from = useRef(Date.now());
  const ok = pick === m.at;
  const check = () => { hold.current = { log: [{ ok, sec: (Date.now() - from.current) / 1000 }] }; setDone(true); setTimeout(() => jump('s' + m.at), 40); };
  const out = (f) => f(hold.current);
  useEnter((e) => { if (/^[1-4]$/.test(e.key) && !done) setPick(m.gaps[+e.key - 1]); if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') { e.preventDefault(); if (done) out(onDone); else if (pick != null) check(); } });
  const spot = (i) => { const k = m.gaps.indexOf(i); return k >= 0 && <button type="button" className={'spot' + (pick === i ? ' on' : '')} aria-pressed={pick === i} onClick={() => setPick(i)}>{NUM[k]}</button>; };
  return (
    <>
      <div className="reader one">
        {done && <p className="verdict"><strong className={ok ? '' : 'ng'}>{ok ? '正解' : '不正解'}</strong>　正しい場所は {NUM[m.gaps.indexOf(m.at)]} でした。{!ok && `選んだのは ${NUM[m.gaps.indexOf(pick)]} です。`}</p>}
        {done ? <Text sents={p.sents} hot={[m.at]} open settings={settings} /> : <Text sents={m.rest} before={spot} settings={settings} />}
        {done && <p className="small">文に触れると、訳が出ます。</p>}
      </div>
      <div className="dock">
        {done ? <div className="two"><button className="btn" onClick={() => out(onAgain)}>別の文でもう一度</button><button className="btn solid" onClick={() => out(onDone)}>{last ? '結果を見る' : '次のページへ'}</button></div>
          : <><p>この文が入る場所を、①〜④から選ぶ</p><p className="en missing" lang="en">{m.sent.en}</p><button className="btn solid" disabled={pick == null} onClick={check}>答える</button></>}
      </div>
    </>
  );
}

/* ---------- 進行 ---------- */
export default function Reader({ pages, passages, state, settings, setSettings, onPage, onEnd, onClose }) {
  const sel = useMemo(() => restore(settings.read, pages), [settings.read, pages]);
  const [set, setSet] = useState(null), [no, setNo] = useState(0), [turn, setTurn] = useState(0), [out, setOut] = useState([]), [over, setOver] = useState(false);
  const total = useRef({ c: 0, sec: 0 }), hold = useRef(null);   // hold：答え合わせがすんで、まだ記録していないページの結果
  useEffect(() => { window.scrollTo(0, 0); }, [no, turn, set, over]);
  useEffect(() => () => hush(), []);

  const save = (r) => {
    hold.current = null;
    const p = set.list[no], asked = r.log.filter((x) => !x.reading), hit = asked.filter((x) => x.ok).length, key = readKey(p, set.mode), recs = {};
    recs[key] = { ...gradeCard(state.prog[key], hit === asked.length ? 'good' : 'again'), ...(r.wpm ? { v: r.wpm } : {}) };
    (r.blanks || []).forEach(({ b, ok }) => { const k = b.key + ':j'; if (!ok) recs[k] = gradeCard(state.prog[k], 'again'); else if (r.typed) recs[k] = gradeCard(state.prog[k], 'good'); });   // 間違えた語句は、一問一答の日→英の苦手に入る
    onPage(recs, r.log);
    total.current = { c: total.current.c + asked.length, sec: total.current.sec + r.log.reduce((a, x) => a + x.sec, 0) };
    const line = { p, hit, n: asked.length, wpm: r.wpm, miss: (r.blanks || []).filter((x) => !x.ok).map((x) => x.b) };
    setOut((o) => [...o, line]);
  };
  const close = (all) => { onEnd({ ...total.current, k: 0, fk: 0 }); total.current = { c: 0, sec: 0 }; setOver(all ? 'all' : 'mid'); };
  const quit = () => {
    const r = hold.current, end = no === set.list.length - 1;
    if (r) { save(r); if (!end) setNo(no + 1); close(end); } else if (out.length) close(false); else setSet(null);
  };
  if (!set) return <Setup pages={pages} passages={passages} state={state} sel={sel} change={(x) => setSettings({ read: { ...sel, ...x } })} onStart={(s) => { total.current = { c: 0, sec: 0 }; setOut([]); setNo(0); setTurn(0); setOver(false); setSet(s); }} onClose={onClose} />;
  if (over) return <Done out={out} mode={set.mode} more={over === 'all' ? 0 : set.list.length - no} prog={state.prog} onNext={() => { setOver(false); setTurn(turn + 1); }} onSetup={() => setSet(null)} onClose={onClose} />;

  const p = set.list[no], last = no === set.list.length - 1;
  const common = { key: `${p.id}/${turn}`, p, settings, last, hold, onDone: (r) => { save(r); if (last) close(true); else setNo(no + 1); }, onAgain: (r) => { save(r); setTurn(turn + 1); } };
  const { key, ...rest } = common;
  return (
    <main className={'drill read ' + set.mode}>
      <header><button className="plain" onClick={quit}>終わる</button><span className="num">{no + 1} / {num(set.list.length)}ページ</span><SoundToggle settings={settings} setSettings={setSettings} /></header>
      <p className="src">{pageName(p)}　{p.words}語</p>
      {set.mode === 'c' && <Content key={key} {...rest} />}
      {set.mode === 'b' && <Cloze key={key} {...rest} passages={passages} state={state} typing={sel.type} />}
      {set.mode === 'i' && <Insert key={key} {...rest} />}
    </main>
  );
}

function Done({ out, mode, more, prog, onNext, onSetup, onClose }) {
  const hit = out.reduce((a, x) => a + x.hit, 0), n = out.reduce((a, x) => a + x.n, 0), w = out.filter((x) => x.wpm).map((x) => x.wpm), miss = out.flatMap((x) => x.miss).filter((b, i, a) => a.findIndex((y) => y.key === b.key) === i);
  return (
    <main className="page result">
      <h1>{n}問中 {hit}問 正解</h1>
      {w.length > 0 && <p className="lead">読む速さは、1分あたり平均{Math.round(w.reduce((a, b) => a + b, 0) / w.length)}語でした。</p>}
      <ul className="rows">{out.map((x, i) => { const r = prog[readKey(x.p, mode)]; return <li key={i} className="row"><div><p>{pageName(x.p)}</p><p className="src">{(x.p.title.match(/（(.*)）/) || [])[1]}</p></div><span>{x.hit === x.n ? <b>全問正解</b> : <b className="red">{x.n}問中{x.hit}問</b>}{r && (when(r.d) === '今日' ? '今日もう一度' : `次は${when(r.d)}`)}</span></li>; })}</ul>
      {miss.length > 0 && <><h2>埋められなかった語句</h2><p className="small">一問一答の「日→英」の苦手に入れました。</p><ul className="rows">{miss.map((b) => <li key={b.key} className="row"><div><p className="en" lang="en">{b.en}</p><p className="ja">{b.ja}</p></div></li>)}</ul></>}
      <div className="stack">
        {more > 0 && <button className="btn solid" onClick={onNext}>続きのページを読む（残り{more}ページ）</button>}
        <button className={'btn' + (more > 0 ? '' : ' solid')} onClick={onSetup}>範囲を選び直す</button>
        <button className="btn" onClick={onClose}>終わる</button>
      </div>
    </main>
  );
}
