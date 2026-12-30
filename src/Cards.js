// 一問一答：本のページにチェックを付け、本文の文を使って1問ずつ確かめる
import { useEffect, useMemo, useRef, useState } from 'react';
import { CARD_MODES, PICKS, cardWeak, cardsOf, gapped, gradeCard, segments } from './engine';
import { labelOf, ordered } from './range';
import { Check, Picks, Range, firstPick, inRange, num, restore, status, useGo, when } from './PagePicker';
import { speak, hush } from './speech';
import { Marked, Links, Say, SoundToggle } from './ui';
import Slash from './Slash';
import Pen, { isWriting } from './Pen';

const unit = (mode) => (mode[0] === 'p' ? '語' : '文');
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/* ---------- 選ぶ ---------- */
const LISTMAX = 400;
function Setup({ pages, items, state, settings, setSettings, sel, change, setRec, onStart, onClose, plan }) {
  const { prog } = state, { mode } = sel, u = unit(mode), noun = u === '語' ? '語句' : '文';
  const byPage = useMemo(() => { const m = new Map(); items.forEach((it) => { if (!m.has(it.src.id)) m.set(it.src.id, []); m.get(it.src.id).push(it); }); return m; }, [items]);
  const counts = useMemo(() => new Map([...byPage].map(([id, l]) => [id, cardsOf(l, mode).length])), [byPage, mode]);
  const chosen = useMemo(() => inRange(pages, sel), [pages, sel]);
  const cards = useMemo(() => cardsOf(ordered(chosen).flatMap((p) => byPage.get(p.id) || []), mode), [chosen, byPage, mode]);
  const n = Object.fromEntries(Object.entries(PICKS).map(([k, [, f]]) => [k, cards.filter((c) => f(prog[c.key])).length]));
  const [picked, setPicked] = useState((plan && plan.pick) || '');
  const pick = firstPick(picked, n);
  const [drop, setDrop] = useState(() => new Set()), [peek, setPeek] = useState(false);
  const scope = `${mode}|${sel.date}|${sel.book}|${sel.ids.join()}|${pick}`, last = useRef(scope);
  if (last.current !== scope) { last.current = scope; if (drop.size) setDrop(new Set()); }
  const shown = cards.filter((c) => PICKS[pick][1](prog[c.key])), out = shown.filter((c) => !drop.has(c.key));
  const front = (it) => (mode[1] === 'e' ? it.en : it.ja), back = (it) => (mode[1] === 'e' ? it.ja : it.en);
  const label = labelOf(chosen, pages);
  useGo(plan, n, pick, () => onStart({ cards: out, all: cards, label, mode }));

  return (
    <main className="drill setup">
      <header><button className="plain" onClick={onClose}>戻る</button></header>
      <h1>一問一答</h1>
      <div className="modes" role="group" aria-label="出し方">{Object.entries(CARD_MODES).map(([k, l]) => <button key={k} aria-pressed={mode === k} onClick={() => change({ mode: k })}>{l}</button>)}</div>
      <div className="cols">
        <section><h2>範囲</h2><Range pages={pages} count={(id) => `${counts.get(id) || 0}${u}`} sel={sel} change={change} /></section>
        <section>
          <h2>出す{noun}</h2>
          <Picks n={n} pick={pick} onPick={setPicked} label={`出す${noun}`} />
          <label className="check"><input type="checkbox" checked={sel.mix} onChange={(e) => change({ mix: e.target.checked })} />順番を混ぜる</label>
          {mode[1] === 'j' && <label className="check"><input type="checkbox" checked={settings.pen} onChange={(e) => setSettings({ pen: e.target.checked })} />手書きで答える（Apple Pencil・指）</label>}
          <details className="pkg each">
            <summary><span>1{u}ずつ選ぶ</span><small>{num(out.length)} / {num(shown.length)}{u}</small></summary>
            {shown.length > LISTMAX ? <p className="small">範囲を{LISTMAX}{u}までにしぼると、1{u}ずつ選べます。</p> : (
              <>
                <label className="pkr all"><Check on={out.length > 0 && out.length === shown.length} some={out.length > 0 && out.length < shown.length} onChange={(e) => setDrop(new Set(e.target.checked ? [] : shown.map((c) => c.key)))} /><span>すべて選ぶ</span><button type="button" className="plain" onClick={(e) => { e.preventDefault(); setPeek(!peek); }}>{peek ? '答えを隠す' : '答えも見る'}</button></label>
                {shown.map(({ it, key }) => (
                  <div className="pkr" key={key}>
                    <label><input type="checkbox" checked={!drop.has(key)} onChange={(e) => { const s = new Set(drop); if (e.target.checked) s.delete(key); else s.add(key); setDrop(s); }} /><span className={mode[1] === 'e' ? 'en' : ''}>{front(it)}{peek && <em>{back(it)}</em>}</span><small>{status(prog[key])}</small></label>
                    <Star rec={prog[key]} onChange={(r) => setRec(key, r)} />
                  </div>
                ))}
              </>
            )}
          </details>
        </section>
      </div>
      <div className="dock">
        <p>{label}{cards.length > 0 && `　${num(cards.length)}${u}のうち${num(cards.filter((c) => (prog[c.key] || {}).n > 0).length)}${u}が学習ずみ`}</p>
        <button className="btn solid" disabled={!out.length} onClick={() => onStart({ cards: out, all: cards, label, mode })}>{out.length ? `${num(out.length)}${u}で始める` : `出す${noun}を選んでください`}</button>
      </div>
    </main>
  );
}

const Star = ({ rec, onChange, word }) => {
  const on = cardWeak(rec);
  return <button type="button" className={'star' + (on ? ' on' : '')} aria-pressed={on} aria-label="苦手" onClick={(e) => { e.currentTarget.blur(); const { w, ...r } = rec || {}; onChange({ ...r, ...(on ? {} : { w: 1 }), t: Date.now() }); }}>{on ? '★' : '☆'}{word && ' 苦手'}</button>;
};

/* ---------- 1問ずつ ---------- */
const Sentence = ({ ctx, hide, filled, small }) => {
  const cls = 'en ' + (ctx.en.length > 260 || small ? 'long' : 'big');
  if (!hide) return <p className={cls} lang="en"><Marked {...ctx} /></p>;
  const out = []; let at = 0;
  ctx.spans.forEach(([a, b], i) => { out.push(ctx.en.slice(at, a), filled ? <ins key={i} className="fill">{ctx.en.slice(a, b)}</ins> : <span key={i} className="blank" style={{ minWidth: `${Math.max(3, (b - a) * 0.62)}em` }} />); at = b; });
  return <p className={cls} lang="en">{out}{ctx.en.slice(at)}</p>;
};

/** 文 日→英 の手がかり：語順 → 使う語句 → （ ）つきの英文。下へ行くほど答えに近い */
const stepsOf = (it) => [...(it.keys.length ? ['使う語句'] : []), ...(gapped(it).some((p) => p.some(([, hole]) => hole)) ? ['（ ）つきの英文'] : [])];
function Hints({ it, step, onNext }) {
  const steps = stepsOf(it), shown = steps.slice(0, step), parts = useMemo(() => gapped(it), [it]), box = useRef(null);
  useEffect(() => { if (step && box.current) box.current.lastElementChild.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [step]);
  return (
    <div className="hints" ref={box}>
      {it.chunks.length > 1 && <p className="small">語順の手がかり：{it.chunks.join('／')}</p>}
      {shown.includes('使う語句') && <ul className="words">{it.keys.map((k, i) => <li key={i}><span className="en" lang="en">{k.en}</span><span>{k.ja}</span></li>)}</ul>}
      {shown.includes('（ ）つきの英文') && <p className="gaps en" lang="en">{parts.map((p, i) => <span key={i}>{p.map(([t, hole], j) => (hole ? <span key={j} className="hole">（<i style={{ width: `${Math.max(2, t.length * 0.5)}em` }} />）</span> : t))}{i < parts.length - 1 && <b>/ </b>}</span>)}</p>}
      {step < steps.length && <button className="btn" onClick={(e) => { e.currentTarget.blur(); onNext(); }}>ヒント{step + 1}　{steps[step]}</button>}
    </div>
  );
}

function Front({ it, mode, open, ja, hint, onHint }) {
  if (mode === 'se') return <p className={'en ' + (it.en.length > 260 ? 'long' : 'big')} lang="en">{it.en}</p>;
  if (mode === 'sj') return <><p className="cue big">{it.ja}</p>{!open && <Hints it={it} step={hint} onNext={onHint} />}</>;
  if (mode === 'pe') return <><p className="headword en" lang="en">{it.en}</p>{it.ctx && <Sentence ctx={it.ctx} />}</>;
  const blank = it.ctx && it.ctx.spans.length > 0;
  return <><p className="cue big">{it.ja}</p>{blank && <Sentence ctx={it.ctx} hide filled={open} />}{it.ctx && (ja || !blank) && !open && <p className="ja">{it.ctx.ja}</p>}</>;
}
/** 読み上げる英語。語句は、本文に出てきた形で読む */
const aloud = (it, mode) => (mode[0] === 's' ? it.en : it.ctx && it.ctx.spans.length ? it.ctx.spans.map(([a, b]) => it.ctx.en.slice(a, b)).join(' ') : it.say);

function Back({ it, mode, settings, pad }) {
  const say = aloud(it, mode) || it.en;
  if (mode === 'sj' && segments(it)) return <Slash it={it} settings={settings} pad={pad} />;
  if (mode[0] === 's') return <>{mode === 'se' ? <p className="cue big">{it.ja}</p> : <p className="en big" lang="en">{it.en}</p>}<Say text={it.en} settings={settings} /></>;
  return (
    <>
      {mode === 'pe' ? <p className="cue big">{it.ja}</p> : <p className="headword en" lang="en">{it.en}</p>}
      {it.ctx && <p className="ja">{it.ctx.ja}{mode === 'pj' && !it.ctx.spans.length && <><br /><span className="en" lang="en">{it.ctx.en}</span></>}</p>}
      {!settings.mute && <p className="hear"><Say text={say} settings={settings} />語句{it.ctx && <><Say text={it.ctx.en} settings={settings} />文</>}</p>}
      {it.exEn && <div className="pair"><p className="cap">ほかの例文</p><p className="en" lang="en">{it.exEn}</p><p className="ja">{it.exJa}</p></div>}
      {it.note && <p className="ja note">{it.note}</p>}
      <Links it={it} />
    </>
  );
}

function Run({ set, state, settings, setSettings, setRec, onCard, onDone }) {
  const { mode } = set, u = unit(mode), total = set.cards.length;
  const [queue, setQueue] = useState(() => set.cards.map((c, no) => ({ ...c, no })));
  const [open, setOpen] = useState(false), [hint, setHint] = useState(0);
  const [res, setRes] = useState([]);                          // 番号ごとの結果（good / easy / again）
  const [redo, setRedo] = useState(() => new Set());
  const from = useRef(Date.now()), at = useRef(0), sum = useRef({ c: 0, sec: 0 });
  const ans = useRef(null), pad = useRef(null);                // pad：答えの欄の練習（Slash.js）につながるキー操作
  const cur = queue[0], rec = cur && state.prog[cur.key], pen = settings.pen && mode[1] === 'j';

  useEffect(() => { from.current = Date.now(); at.current = Date.now(); window.scrollTo(0, 0); }, [cur]);
  useEffect(() => {
    let away = 0;
    const vis = () => { if (document.hidden) away = Date.now(); else if (away) from.current += Date.now() - away; };
    document.addEventListener('visibilitychange', vis);
    return () => { hush(); document.removeEventListener('visibilitychange', vis); };
  }, []);

  useEffect(() => {                                            // 本文が長くても、意味が下に隠れないように。ヒントが消えて行き過ぎたときは、答えの先頭へ戻す
    const el = open && ans.current; if (!el) return;
    window.scrollTo(0, window.scrollY);                        // ヒントを追うスクロールが残っていれば止める
    if (el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: 'start' }); else el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [open]);

  const end = (r = res, s = redo) => { hush(); onDone({ ...sum.current, res: r, redo: s }); };
  const reveal = () => {
    if (open) return;
    at.current = Date.now(); setOpen(true);
    if (settings.auto) speak(aloud(cur.it, mode), { rate: settings.rate, voice: settings.voice });
  };
  const answer = (g) => {
    if (!open) return;
    const sec = (Date.now() - from.current) / 1000, again = g === 'again';
    onCard(cur.key, gradeCard(rec, g, { redo: redo.has(cur.no) }), { ok: !again, sec });
    sum.current = { c: sum.current.c + 1, sec: sum.current.sec + sec };
    const r = [...res]; r[cur.no] = g; setRes(r);
    const s = again ? new Set(redo).add(cur.no) : redo; setRedo(s);
    const rest = queue.slice(1); if (again) rest.splice(Math.min(6, rest.length), 0, { ...cur });     // 「もう一度」は6問あとに戻す
    hush(); setOpen(false); setHint(0); setQueue(rest);
    if (!rest.length) end(r, s);
  };

  const keys = useRef(null);
  keys.current = (e) => {
    if (!cur || e.isComposing || e.repeat || Date.now() - at.current < 150) return;
    if (e.key === 'Escape') { end(); return; }
    if (['Enter', ' '].includes(e.key) && /BUTTON|A/.test(e.target.tagName)) return;
    if (open && pad.current && pad.current(e.key)) { e.preventDefault(); return; }
    if (!open && mode === 'sj' && e.key.toLowerCase() === 'h') { setHint((n) => Math.min(n + 1, stepsOf(cur.it).length)); return; }
    if (!open && ['Enter', ' '].includes(e.key)) { e.preventDefault(); reveal(); }
    else if (open) { const g = { 1: 'again', 2: 'good', 3: 'easy', Enter: 'good', ' ': 'good' }[e.key]; if (g) { e.preventDefault(); answer(g); } }
  };
  useEffect(() => { const f = (e) => keys.current(e); window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }, []);
  if (!cur) return null;

  const { it } = cur, done = res.filter(Boolean).length, next = (g) => (g === 'again' ? 'すぐ' : when(gradeCard(rec, g, { redo: redo.has(cur.no) }).d));
  return (
    <main className={'drill cards' + (pen ? ' hand' : '')}>
      <header><button className="plain" onClick={() => end()}>終わる</button><span className="num">{cur.no + 1} / {num(total)}{u}{res[cur.no] === 'again' && '　やり直し'}</span><span className="right"><Star rec={rec} onChange={(r) => setRec(cur.key, r)} word /><SoundToggle settings={settings} setSettings={setSettings} /></span></header>
      {total <= 60 ? <div className="seg" aria-hidden="true">{Array.from({ length: total }, (_, i) => <i key={i} className={(res[i] || '') + (i === cur.no ? ' cur' : '')} />)}</div>
        : <div className="seg bar" aria-hidden="true"><i className="good" style={{ width: `${(done / total) * 100}%` }} /></div>}
      <section className="ask" onClick={(e) => { if (!open && !pen && !e.target.closest('button, .hints')) reveal(); }}>
        <p className="src">{it.src.title.replace(/（.*$/, '')}</p>
        <Front it={it} mode={mode} open={open} ja={settings.cardJa} hint={hint} onHint={() => setHint(hint + 1)} />
        {mode === 'pj' && it.ctx && it.ctx.spans.length > 0 && !open && <button className="plain" onClick={() => setSettings({ cardJa: !settings.cardJa })}>{settings.cardJa ? '文の訳を隠す' : '文の訳も見る'}</button>}
        {mode[1] === 'j' && !open && <button className="plain" onClick={(e) => { e.currentTarget.blur(); setSettings({ pen: !settings.pen }); }}>{pen ? '手書きをやめる' : '手書きで答える'}</button>}
      </section>
      {pen && <Pen key={sum.current.c} red={open} text={aloud(it, mode) || it.en} label="答えを書く欄" />}
      {open && <section className="answer" aria-live="polite"><i ref={ans} className="peekline" /><Back it={it} mode={mode} settings={settings} pad={pad} /></section>}
      <div className="dock">
        {open ? <div className="three">{[['again', 'もう一度'], ['good', 'できた'], ['easy', '余裕']].map(([g, l]) => <button key={g} className={'btn ' + (g === 'good' ? 'solid' : g)} onClick={() => { if (!isWriting()) answer(g); }}>{l}<small>{next(g)}</small></button>)}</div>
          : <button className="btn solid" onClick={() => { if (!isWriting()) reveal(); }}>{pen ? '書けたら答えを見る' : '答えを見る'}</button>}
      </div>
    </main>
  );
}

/* ---------- 終わり ---------- */
function Done({ set, out, state, onAgain, onSetup, onClose }) {
  const u = unit(set.mode), { prog } = state, answered = out.res.filter(Boolean).length;
  const weak = set.all.filter((c) => cardWeak(prog[c.key])), learned = set.all.filter((c) => (prog[c.key] || {}).n > 0).length;
  const redo = set.cards.filter((_, i) => out.redo.has(i));
  return (
    <main className="page result">
      <h1>{num(answered)}{u}終わりました</h1>
      <p className="lead">{set.label}は、全{num(set.all.length)}{u}のうち{num(learned)}{u}が学習ずみです。</p>
      {redo.length > 0 && <><h2>「もう一度」にしたもの</h2><ul className="rows">{redo.map(({ it, key }) => <li key={key} className="row"><div><p className="en" lang="en">{it.en}</p><p className="ja">{it.ja}</p></div></li>)}</ul></>}
      <div className="stack">
        {weak.length > 0 && <button className="btn solid" onClick={() => onAgain(weak)}>苦手だけ練習する（{num(weak.length)}{u}）</button>}
        <button className={'btn' + (weak.length ? '' : ' solid')} onClick={onSetup}>範囲を選び直す</button>
        <button className="btn" onClick={onClose}>終わる</button>
      </div>
    </main>
  );
}

export default function Cards({ pages, items, state, settings, setSettings, setRec, onAnswer, onEnd, onClose, plan }) {
  const [set, setSet] = useState(null), [out, setOut] = useState(null);
  const sel = useMemo(() => restore(settings.card, pages), [settings.card, pages]);
  const start = (s) => { hush(); setOut(null); setSet({ ...s, id: Date.now(), cards: sel.mix ? shuffle([...s.cards]) : s.cards }); };
  if (set && out) return <Done set={set} out={out} state={state} onAgain={(cards) => start({ ...set, cards })} onSetup={() => { setSet(null); setOut(null); window.scrollTo(0, 0); }} onClose={onClose} />;
  if (set) return <Run key={set.id} set={set} state={state} settings={settings} setSettings={setSettings} setRec={setRec} onCard={(key, rec, r) => onAnswer({ it: { k: key }, fmt: 'card' }, rec, r)} onDone={(o) => { if (!o.c) { setSet(null); return; } setOut(o); onEnd({ c: o.c, sec: o.sec, k: 0, fk: 0 }); window.scrollTo(0, 0); }} />;
  return <Setup pages={pages} items={items} state={state} settings={settings} setSettings={setSettings} sel={sel} change={(p) => setSettings({ card: { ...sel, ...p } })} setRec={setRec} onStart={start} onClose={onClose} plan={plan} />;
}
