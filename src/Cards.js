// 一問一答：本のページにチェックを付け、本文の文を使って1問ずつ確かめる
import { useEffect, useMemo, useRef, useState } from 'react';
import { CARD_MODES, PICKS, cardDue, cardNew, cardWeak, cardsOf, dayOf, dayParts, gradeCard } from './engine';
import { booksOf, groupsOf, labelOf, ordered } from './range';
import { speak, hush } from './speech';
import { Marked, Links, Say } from './ui';

const num = (n) => n.toLocaleString('ja-JP');
const unit = (mode) => (mode[0] === 'p' ? '語' : '文');
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const dateLabel = (d) => d.split('-').map(Number).slice(1).join('/');
const monthLabel = (m) => { const [y, n] = m.split('-').map(Number); return `${y}年${n}月`; };
const when = (d) => { const n = d - dayOf(); if (n <= 0) return '今日'; if (n === 1) return '明日'; const p = dayParts(d); return n < 7 ? `${n}日後` : `${p.m}/${p.d}`; };
const status = (r) => (cardNew(r) ? 'まだ' : [r.l ? `もう一度 ${r.l}回` : '', cardDue(r) ? '今日' : `次は${when(r.d)}`].filter(Boolean).join('、'));

/* ---------- 選ぶ ---------- */
const Check = ({ on, some, ...rest }) => <input type="checkbox" checked={on} ref={(el) => { if (el) el.indeterminate = !!some; }} {...rest} />;

function Range({ pages, count, sel, change }) {
  const okDate = (p) => !sel.date || p.date.startsWith(sel.date), okBook = (p) => !sel.book || p.book === sel.book;
  const list = pages.filter((p) => okDate(p) && okBook(p)), ids = new Set(sel.ids);
  const [opened] = useState(() => new Set(groupsOf(list).filter((g) => g.items.some((p) => ids.has(p.id)) && !g.items.every((p) => ids.has(p.id))).map((g) => sel.book + g.name)));   // 前回チェックしたページは、開いた状態で見せる
  const days = {}; pages.filter(okBook).forEach((p) => { if (p.date) days[p.date] = (days[p.date] || 0) + 1; });
  const months = {}; Object.keys(days).sort().reverse().forEach((d) => (months[d.slice(0, 7)] = months[d.slice(0, 7)] || []).push(d));
  const put = (items, on) => { const s = new Set(sel.ids); items.forEach((p) => (on ? s.add(p.id) : s.delete(p.id))); change({ ids: [...s] }); };
  const row = (p) => (
    <label className="pkr" key={p.id}><Check on={ids.has(p.id)} onChange={(e) => put([p], e.target.checked)} /><span>{p.badge && <b>{p.badge}</b>}{p.name}</span><small>{count(p.id)}</small></label>
  );
  return (
    <>
      <div className="selects">
        <label>登録した日<select value={sel.date} onChange={(e) => change({ date: e.target.value, ids: [] })}>
          <option value="">すべての日</option>
          {Object.entries(months).map(([m, ds]) => <optgroup key={m} label={monthLabel(m)}>{ds.length > 1 && <option value={m}>{monthLabel(m)}のすべて</option>}{ds.map((d) => <option key={d} value={d}>{dateLabel(d)}（{days[d]}ページ）</option>)}</optgroup>)}
        </select></label>
        <label>本<select value={sel.book} onChange={(e) => change({ book: e.target.value, ids: [] })}>
          <option value="">すべての本</option>
          {booksOf(pages.filter(okDate)).map((b) => <option key={b.name} value={b.name}>{b.name}（{b.items.length}ページ）</option>)}
        </select></label>
      </div>
      <div className="pklist">
        <label className="pkr all"><Check on={!sel.ids.length} onChange={() => change({ ids: [] })} /><span>この範囲すべて</span><small>{list.length}ページ</small></label>
        {groupsOf(list).map((g) => {
          const n = g.items.filter((p) => ids.has(p.id)).length;
          return g.name ? (
            <details key={sel.book + g.name} className="pkg" open={opened.has(sel.book + g.name)}>
              <summary><Check on={n === g.items.length} some={n > 0 && n < g.items.length} aria-label={`${g.name}をすべて選ぶ`} onChange={(e) => put(g.items, e.target.checked)} onClick={(e) => e.stopPropagation()} /><span>{g.name}</span><small>{n ? `${n} / ` : ''}{g.items.length}ページ</small></summary>
              {g.items.map(row)}
            </details>
          ) : g.items.map(row);
        })}
      </div>
    </>
  );
}

const LISTMAX = 400;
function Setup({ pages, items, state, sel, change, setRec, onStart, onClose }) {
  const { prog } = state, { mode } = sel, u = unit(mode), noun = u === '語' ? '語句' : '文';
  const byPage = useMemo(() => { const m = new Map(); items.forEach((it) => { if (!m.has(it.src.id)) m.set(it.src.id, []); m.get(it.src.id).push(it); }); return m; }, [items]);
  const counts = useMemo(() => new Map([...byPage].map(([id, l]) => [id, cardsOf(l, mode).length])), [byPage, mode]);
  const chosen = useMemo(() => {
    const ids = new Set(sel.ids);
    return pages.filter((p) => (ids.size ? ids.has(p.id) : (!sel.date || p.date.startsWith(sel.date)) && (!sel.book || p.book === sel.book)));
  }, [pages, sel.ids, sel.date, sel.book]);
  const cards = useMemo(() => cardsOf(ordered(chosen).flatMap((p) => byPage.get(p.id) || []), mode), [chosen, byPage, mode]);
  const n = Object.fromEntries(Object.entries(PICKS).map(([k, [, f]]) => [k, cards.filter((c) => f(prog[c.key])).length]));
  const [picked, setPicked] = useState('');
  const pick = picked && n[picked] ? picked : n.due ? 'due' : n.weak ? 'weak' : 'all';   // 今日の分がなければ、苦手を先に出す
  const [drop, setDrop] = useState(() => new Set()), [peek, setPeek] = useState(false);
  const scope = `${mode}|${sel.date}|${sel.book}|${sel.ids.join()}|${pick}`, last = useRef(scope);
  if (last.current !== scope) { last.current = scope; if (drop.size) setDrop(new Set()); }
  const shown = cards.filter((c) => PICKS[pick][1](prog[c.key])), out = shown.filter((c) => !drop.has(c.key));
  const front = (it) => (mode[1] === 'e' ? it.en : it.ja), back = (it) => (mode[1] === 'e' ? it.ja : it.en);
  const label = labelOf(chosen, pages);

  return (
    <main className="drill setup">
      <header><button className="plain" onClick={onClose}>戻る</button></header>
      <h1>一問一答</h1>
      <div className="modes" role="group" aria-label="出し方">{Object.entries(CARD_MODES).map(([k, l]) => <button key={k} aria-pressed={mode === k} onClick={() => change({ mode: k })}>{l}</button>)}</div>
      <div className="cols">
        <section><h2>範囲</h2><Range pages={pages} count={(id) => `${counts.get(id) || 0}${u}`} sel={sel} change={change} /></section>
        <section>
          <h2>出す{noun}</h2>
          <div className="picks" role="group" aria-label={`出す${noun}`}>{Object.entries(PICKS).map(([k, [l]]) => <button key={k} aria-pressed={pick === k} disabled={!n[k]} onClick={() => setPicked(k)}>{l}<b>{num(n[k])}</b></button>)}</div>
          <label className="check"><input type="checkbox" checked={sel.mix} onChange={(e) => change({ mix: e.target.checked })} />順番を混ぜる</label>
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
  return <button type="button" className={'star' + (on ? ' on' : '')} aria-pressed={on} aria-label="苦手" onClick={() => { const { w, ...r } = rec || {}; onChange({ ...r, ...(on ? {} : { w: 1 }), t: Date.now() }); }}>{on ? '★' : '☆'}{word && ' 苦手'}</button>;
};

/* ---------- 1問ずつ ---------- */
const Sentence = ({ ctx, hide, filled, small }) => {
  const cls = 'en ' + (ctx.en.length > 260 || small ? 'long' : 'big');
  if (!hide) return <p className={cls} lang="en"><Marked {...ctx} /></p>;
  const out = []; let at = 0;
  ctx.spans.forEach(([a, b], i) => { out.push(ctx.en.slice(at, a), filled ? <ins key={i} className="fill">{ctx.en.slice(a, b)}</ins> : <span key={i} className="blank" style={{ minWidth: `${Math.max(3, (b - a) * 0.62)}em` }} />); at = b; });
  return <p className={cls} lang="en">{out}{ctx.en.slice(at)}</p>;
};

function Front({ it, mode, open, ja }) {
  if (mode === 'se') return <p className={'en ' + (it.en.length > 260 ? 'long' : 'big')} lang="en">{it.en}</p>;
  if (mode === 'sj') return <><p className="cue big">{it.ja}</p>{it.chunks.length > 1 && !open && <p className="small">語順の手がかり：{it.chunks.join('／')}</p>}</>;
  if (mode === 'pe') return <><p className="headword en" lang="en">{it.en}</p>{it.ctx && <Sentence ctx={it.ctx} />}</>;
  const blank = it.ctx && it.ctx.spans.length > 0;
  return <><p className="cue big">{it.ja}</p>{blank && <Sentence ctx={it.ctx} hide filled={open} />}{it.ctx && (ja || !blank) && !open && <p className="ja">{it.ctx.ja}</p>}</>;
}
function Back({ it, mode, settings }) {
  const say = it.ctx && it.ctx.spans.length ? it.ctx.spans.map(([a, b]) => it.ctx.en.slice(a, b)).join(' ') : it.say || it.en;
  if (mode[0] === 's') return <>{mode === 'se' ? <p className="cue big">{it.ja}</p> : <p className="en big" lang="en">{it.en}</p>}<Say text={it.en} settings={settings} /></>;
  return (
    <>
      {mode === 'pe' ? <p className="cue big">{it.ja}</p> : <p className="headword en" lang="en">{it.en}</p>}
      {it.ctx && <p className="ja">{it.ctx.ja}{mode === 'pj' && !it.ctx.spans.length && <><br /><span className="en" lang="en">{it.ctx.en}</span></>}</p>}
      <p className="hear"><Say text={say} settings={settings} />語句{it.ctx && <><Say text={it.ctx.en} settings={settings} />文</>}</p>
      {it.exEn && <div className="pair"><p className="cap">ほかの例文</p><p className="en" lang="en">{it.exEn}</p><p className="ja">{it.exJa}</p></div>}
      {it.note && <p className="ja note">{it.note}</p>}
      <Links it={it} />
    </>
  );
}

function Run({ set, state, settings, setSettings, setRec, onCard, onDone }) {
  const { mode } = set, u = unit(mode), total = set.cards.length;
  const [queue, setQueue] = useState(() => set.cards.map((c, no) => ({ ...c, no })));
  const [open, setOpen] = useState(false);
  const [res, setRes] = useState([]);                          // 番号ごとの結果（good / easy / again）
  const [redo, setRedo] = useState(() => new Set());
  const from = useRef(Date.now()), at = useRef(0), sum = useRef({ c: 0, sec: 0 });
  const ans = useRef(null);
  const cur = queue[0], rec = cur && state.prog[cur.key];

  useEffect(() => { from.current = Date.now(); at.current = Date.now(); window.scrollTo(0, 0); }, [cur]);
  useEffect(() => {
    let away = 0;
    const vis = () => { if (document.hidden) away = Date.now(); else if (away) from.current += Date.now() - away; };
    document.addEventListener('visibilitychange', vis);
    return () => { hush(); document.removeEventListener('visibilitychange', vis); };
  }, []);

  useEffect(() => { if (open && ans.current) ans.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [open]);   // 本文が長くても、意味が下に隠れないように

  const end = (r = res, s = redo) => { hush(); onDone({ ...sum.current, res: r, redo: s }); };
  const reveal = () => {
    if (open) return;
    at.current = Date.now(); setOpen(true);
    const { it } = cur;
    if (settings.auto) speak(mode[0] === 's' ? it.en : it.ctx && it.ctx.spans.length ? it.ctx.spans.map(([a, b]) => it.ctx.en.slice(a, b)).join(' ') : it.say, { rate: settings.rate, voice: settings.voice });
  };
  const answer = (g) => {
    if (!open) return;
    const sec = (Date.now() - from.current) / 1000, again = g === 'again';
    onCard(cur.key, gradeCard(rec, g, { redo: redo.has(cur.no) }), { ok: !again, sec });
    sum.current = { c: sum.current.c + 1, sec: sum.current.sec + sec };
    const r = [...res]; r[cur.no] = g; setRes(r);
    const s = again ? new Set(redo).add(cur.no) : redo; setRedo(s);
    const rest = queue.slice(1); if (again) rest.splice(Math.min(6, rest.length), 0, { ...cur });     // 「もう一度」は6問あとに戻す
    hush(); setOpen(false); setQueue(rest);
    if (!rest.length) end(r, s);
  };

  const keys = useRef(null);
  keys.current = (e) => {
    if (!cur || e.isComposing || e.repeat || Date.now() - at.current < 150) return;
    if (e.key === 'Escape') { end(); return; }
    if (['Enter', ' '].includes(e.key) && /BUTTON|A/.test(e.target.tagName)) return;
    if (!open && ['Enter', ' '].includes(e.key)) { e.preventDefault(); reveal(); }
    else if (open) { const g = { 1: 'again', 2: 'good', 3: 'easy', Enter: 'good', ' ': 'good' }[e.key]; if (g) { e.preventDefault(); answer(g); } }
  };
  useEffect(() => { const f = (e) => keys.current(e); window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }, []);
  if (!cur) return null;

  const { it } = cur, done = res.filter(Boolean).length, next = (g) => (g === 'again' ? 'すぐ' : when(gradeCard(rec, g, { redo: redo.has(cur.no) }).d));
  return (
    <main className="drill cards">
      <header><button className="plain" onClick={() => end()}>終わる</button><span className="num">{cur.no + 1} / {num(total)}{u}{res[cur.no] === 'again' && '　やり直し'}</span><Star rec={rec} onChange={(r) => setRec(cur.key, r)} word /></header>
      {total <= 60 ? <div className="seg" aria-hidden="true">{Array.from({ length: total }, (_, i) => <i key={i} className={(res[i] || '') + (i === cur.no ? ' cur' : '')} />)}</div>
        : <div className="seg bar" aria-hidden="true"><i className="good" style={{ width: `${(done / total) * 100}%` }} /></div>}
      <section className="ask" onClick={(e) => { if (!open && !e.target.closest('button')) reveal(); }}>
        <p className="src">{it.src.title.replace(/（.*$/, '')}</p>
        <Front it={it} mode={mode} open={open} ja={settings.cardJa} />
        {mode === 'pj' && it.ctx && it.ctx.spans.length > 0 && !open && <button className="plain" onClick={() => setSettings({ cardJa: !settings.cardJa })}>{settings.cardJa ? '文の訳を隠す' : '文の訳も見る'}</button>}
      </section>
      {open && <section className="answer" aria-live="polite"><i ref={ans} className="peekline" /><Back it={it} mode={mode} settings={settings} /></section>}
      <div className="dock">
        {open ? <div className="three">{[['again', 'もう一度'], ['good', 'できた'], ['easy', '余裕']].map(([g, l]) => <button key={g} className={'btn ' + (g === 'good' ? 'solid' : g)} onClick={() => answer(g)}>{l}<small>{next(g)}</small></button>)}</div>
          : <button className="btn solid" onClick={reveal}>答えを見る</button>}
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

export default function Cards({ pages, items, state, settings, setSettings, setRec, onAnswer, onEnd, onClose }) {
  const [set, setSet] = useState(null), [out, setOut] = useState(null);
  const saved = settings.card, known = useMemo(() => new Set(pages.map((p) => p.id)), [pages]);
  const sel = useMemo(() => ({
    ...saved, ids: saved.ids.filter((id) => known.has(id)),
    book: saved.book == null ? (booksOf(pages)[0] || { name: '' }).name : pages.some((p) => p.book === saved.book) ? saved.book : '',
  }), [saved, known, pages]);
  const start = (s) => { hush(); setOut(null); setSet({ ...s, id: Date.now(), cards: sel.mix ? shuffle([...s.cards]) : s.cards }); };
  if (set && out) return <Done set={set} out={out} state={state} onAgain={(cards) => start({ ...set, cards })} onSetup={() => { setSet(null); setOut(null); window.scrollTo(0, 0); }} onClose={onClose} />;
  if (set) return <Run key={set.id} set={set} state={state} settings={settings} setSettings={setSettings} setRec={setRec} onCard={(key, rec, r) => onAnswer({ it: { k: key }, fmt: 'card' }, rec, r)} onDone={(o) => { if (!o.c) { setSet(null); return; } setOut(o); onEnd({ c: o.c, sec: o.sec, k: 0, fk: 0 }); window.scrollTo(0, 0); }} />;
  return <Setup pages={pages} items={items} state={state} sel={sel} change={(p) => setSettings({ card: { ...sel, ...p } })} setRec={setRec} onStart={start} onClose={onClose} />;
}
