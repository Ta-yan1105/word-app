// 読解：本文を1ページ読み、内容の問いか穴埋めに答える
import { useEffect, useMemo, useRef, useState } from 'react';
import { PICKS, gradeCard, sameText } from './engine';
import { labelOf, ordered } from './range';
import { READ_MODES, VOLUMES, countOf, makeChoice, makeCloze, pageName, pickOpen, proofOf, readKey } from './reading';
import { Picks, Range, firstPick, inRange, num, restore, useGo, when } from './PagePicker';
import { hush } from './speech';
import Points from './Points';
import { Redline, Say, SoundToggle } from './ui';

const PASS = 0.9;                                              // 9割できたらページはクリア
const took = (sec) => { const s = Math.max(1, Math.round(sec)), m = Math.floor(s / 60); return m ? `${m}分${s % 60 ? `${s % 60}秒` : ''}` : `${s}秒`; };   // かかった時間（3分25秒）
const readSec = (log) => log.reduce((a, x) => a + (x.reading ? x.sec : 0), 0);   // 本文を読んでいた秒数（問いに答えた時間は入れない）
const span = (a) => { const lo = Math.min(...a), hi = Math.max(...a); return lo === hi ? lo : `${lo}〜${hi}`; };

/* ---------- 選ぶ ---------- */
function Setup({ pages, passages, state, sel, change, onStart, onClose, plan }) {
  const { prog } = state, { mode, vol } = sel, [picked, setPicked] = useState((plan && plan.pick) || '');
  const by = useMemo(() => new Map(passages.map((p) => [p.id, p])), [passages]);
  const count = (id) => countOf(by.get(id), mode, vol), usable = useMemo(() => pages.filter((x) => by.has(x.id) && countOf(by.get(x.id), mode, 1) > 0), [pages, by, mode]);
  const all = useMemo(() => ordered(inRange(usable, sel)).map((x) => by.get(x.id)), [usable, sel, by]);
  const rec = (p) => prog[readKey(p, mode)];
  const n = Object.fromEntries(Object.entries(PICKS).map(([k, [, f]]) => [k, all.filter((p) => f(rec(p))).length])), pick = firstPick(picked, n);
  const out = all.filter((p) => PICKS[pick][1](rec(p))), label = labelOf(inRange(usable, sel), usable);
  useGo(plan, n, pick, () => onStart({ list: out, mode, vol, label }));
  return (
    <main className="drill setup">
      <header><button className="plain" onClick={onClose}>戻る</button></header>
      <h1>読解</h1>
      <div className="modes line" role="group" aria-label="問題の種類">{Object.entries(READ_MODES).map(([k, l]) => <button key={k} aria-pressed={mode === k} onClick={() => change({ mode: k })}>{l}</button>)}</div>
      <p className="small lead3">{{ c: '1ページ読んでから、英語の問いに答えます。読む速さも測ります。', b: '本文の語句が抜けています。流れを読んで、語群から選びます。抜ける場所は毎回変わります。' }[mode]}</p>
      {mode === 'b' && (
        <section className="volume">
          <h2>穴の量</h2>
          <div className="modes line" role="group" aria-label="穴の量">{Object.entries(VOLUMES).map(([k, [l]]) => <button key={k} aria-pressed={vol === +k} onClick={() => change({ vol: +k })}>{l}</button>)}</div>
          <p className="small lead3">{all.length ? `選んだ範囲では、1ページに約${span(all.map((p) => count(p.id)))}か所抜けます。` : '範囲を選ぶと、抜ける数が出ます。'}</p>
        </section>
      )}
      <div className="cols">
        <section><h2>範囲</h2><Range pages={usable} count={(id) => (mode === 'b' ? `約${count(id)}か所` : `${count(id)}問`)} sel={sel} change={change} /></section>
        <section><h2>出すページ</h2><Picks n={n} pick={pick} onPick={setPicked} label="出すページ" /></section>
      </div>
      <div className="dock">
        <p>{label}{all.length > 0 && `　${num(all.length)}ページのうち${num(all.filter((p) => (rec(p) || {}).n > 0).length)}ページがクリアずみ`}</p>
        <button className="btn solid" disabled={!out.length} onClick={() => onStart({ list: out, mode, vol, label })}>{out.length ? `${num(out.length)}ページで始める` : '出すページがありません'}</button>
      </div>
    </main>
  );
}

/* ---------- 本文 ---------- */
/** open になると、文に触れるたびに訳が出る。hot は根拠の文 */
const Text = ({ sents, hot = [], open, body, settings }) => {
  const [show, setShow] = useState(() => new Set());
  const flip = (i) => { const s = new Set(show); if (s.has(i)) s.delete(i); else s.add(i); setShow(s); };
  return (
    <div className={'passage en' + (open ? ' open' : '')} lang="en">
      {sents.map((s, i) => (
        <span key={i}>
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
function Content({ p, passages, settings, setSettings, last, hold, onDone }) {
  const [qs] = useState(() => [...p.mc.map(makeChoice), ...(p.open.length ? [{ open: true, ...pickOpen(p) }] : [])]);
  const by = useMemo(() => new Map(passages.map((x) => [x.id, x])), [passages]);
  const [at, setAt] = useState(-1), [pick, setPick] = useState(null), [done, setDone] = useState(false), [ticks, setTicks] = useState({}), [ja, setJa] = useState(false);
  const [log, setLog] = useState([]), [wpm, setWpm] = useState(0);
  const from = useRef(Date.now()), panel = useRef(null), q = qs[at], end = done && at === qs.length - 1;
  const hot = !done || !q ? [] : q.open ? Object.keys(ticks).filter((i) => ticks[i]).flatMap((i) => proofOf(q, i, p, by).filter((x) => x.here).flatMap((x) => x.sents.map((s) => s.i))) : q.from;
  const step = () => { setAt(at + 1); setPick(null); setDone(false); setJa(false); setTicks({}); from.current = Date.now(); setTimeout(() => panel.current && panel.current.scrollIntoView({ block: 'start', behavior: 'smooth' }), 30); };
  const go = () => { const sec = (Date.now() - from.current) / 1000, w = Math.round((p.words / sec) * 60); setWpm(w >= 40 && w <= 600 ? w : 0); setLog([{ sec, reading: true }]); step(); };
  const judge = (ok) => { const r = [...log, { ok, sec: (Date.now() - from.current) / 1000 }]; setLog(r); setDone(true); if (!q.open) { if (at === qs.length - 1) hold.current = { log: r, wpm }; setTimeout(() => jump('why'), 40); } return r; };
  const reveal = () => { setDone(true); setTimeout(() => jump('points'), 40); };
  const next = (r = log) => (at === qs.length - 1 ? onDone({ log: r, wpm }) : step());
  useEnter((e) => {
    if (e.target.tagName === 'BUTTON' && e.key === 'Enter') return;
    if (q && !q.open && !done && /^[1-4]$/.test(e.key)) setPick(+e.key - 1);
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (at < 0) go(); else if (q.open && !done) reveal(); else if (!q.open && !done) { if (pick != null) judge(q.options[pick].ok); } else if (!q.open) next();
  });
  return (
    <>
      <div className="reader">
        <div>{at < 0 && <Redline line={p.words * 0.3} />}<Text sents={p.sents} hot={hot} open={end} settings={settings} />{end && <p className="small">文に触れると、訳が出ます。</p>}</div>
        {q && (
          <section className="panel" ref={panel}>
            {at === 0 && !done && <p className="small">{p.words}語を{took(readSec(log))}で読みました。{wpm > 0 && `1分あたり${wpm}語の速さです。`}</p>}
            <p className="task">{q.open ? `自分の言葉で答える（${q.type}）` : `内容の問い ${at + 1}`}</p>
            <p className="en ask-en" lang="en">{q.q}</p>
            {q.open ? (
              <>
                {ja ? <p className="ja">{q.j}</p> : <button className="plain" onClick={() => setJa(true)}>日本語で見る</button>}
                {done && <><Points q={q} p={p} by={by} ticks={ticks} onTick={(i, v) => setTicks({ ...ticks, [i]: v })} settings={settings} setSettings={setSettings} onSee={(i) => jump('s' + i)} /><h2>答えの例</h2><p className="en" lang="en">{q.a}<Say text={q.a} settings={settings} /></p></>}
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
          : !done ? <div className="two"><button className="btn" onClick={() => jump('s0')}>本文に戻る</button>{q.open ? <button className="btn solid" onClick={reveal}>答えを見る</button> : <button className="btn solid" disabled={pick == null} onClick={() => judge(q.options[pick].ok)}>答える</button>}</div>
            : q.open ? <div className="two"><button className="btn solid" onClick={() => next(judge(true))}>言えた</button><button className="btn" onClick={() => next(judge(false))}>言えなかった</button></div>
              : <button className="btn solid" onClick={() => next()}>{at < qs.length - 1 ? '次の問いへ' : last ? '結果を見る' : '次のページへ'}</button>}
      </div>
    </>
  );
}

/* ---------- 穴埋め ---------- */
/** 語群は空所6か所ぶんずつ。いま選んでいる空所に合わせて入れ替わる */
function Cloze({ p, passages, state, settings, vol, last, hold, busy, onDone, onAgain }) {
  const [{ blanks, groups }] = useState(() => makeCloze(p, passages, state.prog, vol));
  const [fill, setFill] = useState(() => blanks.map(() => null)), [on, setOn] = useState(0), [done, setDone] = useState(false), [res, setRes] = useState(null);
  const from = useRef(Date.now()), dock = useRef(null), group = groups.find((g) => on < g.to), left = fill.filter((x) => x == null).length;
  const groupOf = (i) => groups.find((g) => i < g.to), word = (i) => (fill[i] == null ? '' : groupOf(i).bank[fill[i]]), shown = (i, w) => (blanks[i].top && w ? w[0].toUpperCase() + w.slice(1) : w);
  /** 次の空所：同じ語群の後ろ → 同じ語群の前 → 後ろの語群 → 前の語群 */
  const nextOf = (f, i) => { const g = groupOf(i), open = f.map((x, k) => (x == null ? k : -1)).filter((k) => k >= 0), here = open.filter((k) => k >= g.from && k < g.to); return [here.find((k) => k > i), here[0], open.find((k) => k > i), open[0], i].find((k) => k != null); };
  const put = (i, v) => { const f = [...fill]; f[i] = v; setFill(f); busy.current = f.filter((x) => x != null).length; setOn(v == null ? i : nextOf(f, i)); };
  const pickBlank = (i) => { if (fill[i] != null) put(i, null); else setOn(i); };
  const check = () => { const sec = (Date.now() - from.current) / 1000, r = blanks.map((b, i) => ({ b, given: word(i), ok: sameText(word(i), b.ans) })); setRes(r); setDone(true); hush(); busy.current = 0; hold.current = { log: r.map((x) => ({ ok: x.ok, sec: sec / r.length })), blanks: r }; };
  useEnter((e) => { if (e.key !== 'Enter' || e.target.tagName === 'BUTTON') return; e.preventDefault(); if (done) onDone(hold.current); else if (!left) check(); });
  useEffect(() => {                                            // いま埋める空所が語群の下や画面の外にあれば、見える所まで送る
    const el = document.getElementById('g' + on); if (!el || done) return;
    const r = el.getBoundingClientRect(); if (r.top < 50 || r.bottom > window.innerHeight - dock.current.offsetHeight - 40) window.scrollBy({ top: r.top - window.innerHeight * 0.28, behavior: 'smooth' });
  }, [on, done]);
  useEffect(() => { if (done) window.scrollTo({ top: 0, behavior: 'smooth' }); }, [done]);
  const body = (s, i) => {
    const out = []; let at = 0;
    blanks.forEach((b, k) => {
      if (b.s !== i) return;
      const r = done && res[k], w = shown(k, word(k)), mark = (s.en.slice(b.b).match(/^[^\sA-Za-z0-9—–-]+/) || [''])[0];   // すぐ後ろの句読点は、空所と離れて次の行に落ちないようにする
      out.push(s.en.slice(at, b.a), <span key={k} className="keep">{done
        ? <span className={'gap ' + (r.ok ? 'ok' : 'ng')}><sup>{k + 1}</sup>{r.ok ? b.ans : <><ins>{b.ans}</ins><del>{w}</del></>}</span>
        : <button id={'g' + k} type="button" className={'gap' + (on === k ? ' on' : '')} onClick={() => pickBlank(k)} aria-label={`空所${k + 1}${w ? ` ${w}` : ''}`}><sup>{k + 1}</sup>{w || <i />}</button>}{mark}</span>);
      at = b.b + mark.length;
    });
    return <>{out}{s.en.slice(at)}</>;
  };
  const rows = done ? res.map((x, i) => ({ ...x, i })).filter((x) => x.b.key || !x.ok) : [];
  return (
    <>
      <div className="reader">
        <div>{done && <p className="verdict"><strong>{blanks.length}か所中 {res.filter((x) => x.ok).length}か所 正解</strong></p>}<Text sents={p.sents} body={body} open={done} settings={settings} />{done && <p className="small">文に触れると、訳が出ます。</p>}</div>
        {rows.length > 0 && <section className="panel"><h2>重要語句と、間違えた語</h2><ul className="rows">{rows.map(({ b, ok, i }) => <li key={i} className="row"><div><p className="en" lang="en">{i + 1}　{b.en}<Say text={b.ans} settings={settings} /></p>{b.ja && <p className="ja">{b.ja}</p>}</div><span>{ok ? '正解' : <b className="red">不正解</b>}</span></li>)}</ul></section>}
      </div>
      <div className="dock" ref={dock}>
        {done ? <div className="two"><button className="btn" onClick={() => onAgain(hold.current)}>別の穴でもう一度</button><button className="btn solid" onClick={() => onDone(hold.current)}>{last ? '結果を見る' : '次のページへ'}</button></div> : (
          <>
            {groups.length > 1 && <p aria-live="polite">空所{group.from + 1}〜{group.to}の語群</p>}
            <div className="bank" role="group" aria-label="語群">{group.bank.map((w, i) => { const k = fill.findIndex((x, n) => x === i && n >= group.from && n < group.to); return <button key={group.from + w} type="button" className={'en' + (k >= 0 ? ' used' : '')} onClick={() => (k >= 0 ? put(k, null) : put(on, i))}>{w}</button>; })}</div>
            <button className="btn solid" disabled={left > 0} onClick={check}>{left ? `あと${left}か所` : '答え合わせ'}</button>
          </>
        )}
      </div>
    </>
  );
}

/* ---------- 進行 ---------- */
export default function Reader({ pages, passages, state, settings, setSettings, onPage, onEnd, onClose, plan }) {
  const sel = useMemo(() => { const r = restore(settings.read, pages); return { ...r, mode: READ_MODES[r.mode] ? r.mode : 'b', vol: r.vol || 2 }; }, [settings.read, pages]);
  const [set, setSet] = useState(null), [no, setNo] = useState(0), [turn, setTurn] = useState(0), [out, setOut] = useState([]), [over, setOver] = useState(false);
  const total = useRef({ c: 0, sec: 0 }), hold = useRef(null), busy = useRef(0);   // hold：答え合わせがすんで、まだ記録していないページの結果。busy：答え合わせ前に埋めた数
  useEffect(() => { window.scrollTo(0, 0); }, [no, turn, set, over]);
  useEffect(() => () => hush(), []);

  const save = (r) => {
    hold.current = null; busy.current = 0;
    const p = set.list[no], asked = r.log.filter((x) => !x.reading), hit = asked.filter((x) => x.ok).length, key = readKey(p, set.mode), recs = {};
    recs[key] = { ...gradeCard(state.prog[key], hit >= asked.length * PASS ? 'good' : 'again'), ...(r.wpm ? { v: r.wpm } : {}) };
    (r.blanks || []).forEach(({ b, ok }) => { if (b.key && !ok) recs[b.key + ':j'] = gradeCard(state.prog[b.key + ':j'], 'again'); });   // 間違えた重要語句は、一問一答の日→英の苦手に入る
    onPage(recs, r.log);
    total.current = { c: total.current.c + asked.length, sec: total.current.sec + r.log.reduce((a, x) => a + x.sec, 0) };
    const line = { p, hit, n: asked.length, wpm: r.wpm, sec: readSec(r.log), miss: (r.blanks || []).filter((x) => !x.ok && x.b.key).map((x) => x.b) };
    setOut((o) => [...o, line]);
  };
  const close = (all) => { onEnd({ ...total.current, k: 0, fk: 0 }); total.current = { c: 0, sec: 0 }; setOver(all ? 'all' : 'mid'); };
  const quit = () => {
    const r = hold.current, end = no === set.list.length - 1;
    if (busy.current >= 3 && !window.confirm('まだ答え合わせをしていません。ここまでに埋めた分は残りませんが、終わりますか。')) return;
    busy.current = 0;
    if (r) { save(r); if (!end) setNo(no + 1); close(end); } else if (out.length) close(false); else setSet(null);
  };
  if (!set) return <Setup pages={pages} passages={passages} state={state} sel={sel} change={(x) => setSettings({ read: { ...sel, ...x } })} onStart={(s) => { total.current = { c: 0, sec: 0 }; setOut([]); setNo(0); setTurn(0); setOver(false); setSet(s); }} onClose={onClose} plan={plan} />;
  if (over) return <Done out={out} mode={set.mode} more={over === 'all' ? 0 : set.list.length - no} prog={state.prog} onNext={() => { setOver(false); setTurn(turn + 1); }} onSetup={() => setSet(null)} onClose={onClose} />;

  const p = set.list[no], last = no === set.list.length - 1;
  const common = { key: `${p.id}/${turn}`, p, settings, last, hold, busy, onDone: (r) => { save(r); if (last) close(true); else setNo(no + 1); }, onAgain: (r) => { save(r); setTurn(turn + 1); } };
  const { key, ...rest } = common;
  return (
    <main className={'drill read ' + set.mode}>
      <header><button className="plain" onClick={quit}>終わる</button><span className="num">{no + 1} / {num(set.list.length)}ページ</span><SoundToggle settings={settings} setSettings={setSettings} /></header>
      <p className="src">{pageName(p)}　{p.words}語</p>
      {set.mode === 'c' && <Content key={key} {...rest} passages={passages} setSettings={setSettings} />}
      {set.mode === 'b' && <Cloze key={key} {...rest} passages={passages} state={state} vol={set.vol} />}
    </main>
  );
}

function Done({ out, mode, more, prog, onNext, onSetup, onClose }) {
  const unit = mode === 'b' ? 'か所' : '問', hit = out.reduce((a, x) => a + x.hit, 0), n = out.reduce((a, x) => a + x.n, 0), w = out.filter((x) => x.wpm).map((x) => x.wpm), sec = out.reduce((a, x) => a + x.sec, 0), miss = out.flatMap((x) => x.miss).filter((b, i, a) => a.findIndex((y) => y.key === b.key) === i);
  return (
    <main className="page result">
      <h1>{n}{unit}中 {hit}{unit} 正解</h1>
      {sec > 0 && <p className="lead">本文を読むのに{out.length > 1 && `${out.length}ページで`}{took(sec)}かかりました。{w.length > 0 && `読む速さは、1分あたり${w.length > 1 ? '平均' : ''}${Math.round(w.reduce((a, b) => a + b, 0) / w.length)}語でした。`}</p>}
      <ul className="rows">{out.map((x, i) => { const r = prog[readKey(x.p, mode)]; return <li key={i} className="row"><div><p>{pageName(x.p)}</p><p className="src">{(x.p.title.match(/（(.*)）/) || [])[1]}</p></div><span>{x.hit === x.n ? <b>全問正解</b> : <b className={x.hit >= x.n * PASS ? '' : 'red'}>{x.n}{unit}中{x.hit}{unit}</b>}{r && (when(r.d) === '今日' ? '今日もう一度' : `次は${when(r.d)}`)}</span></li>; })}</ul>
      {miss.length > 0 && <><h2>埋められなかった語句</h2><p className="small">一問一答の「日→英」の苦手に入れました。</p><ul className="rows">{miss.map((b) => <li key={b.key} className="row"><div><p className="en" lang="en">{b.en}</p><p className="ja">{b.ja}</p></div></li>)}</ul></>}
      <div className="stack">
        {more > 0 && <button className="btn solid" onClick={onNext}>続きのページを読む（残り{more}ページ）</button>}
        <button className={'btn' + (more > 0 ? '' : ' solid')} onClick={onSetup}>範囲を選び直す</button>
        <button className="btn" onClick={onClose}>終わる</button>
      </div>
    </main>
  );
}
