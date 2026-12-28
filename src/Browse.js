// 引く：読んできた語句と文を探す。気になったものをその場で今日の訓練に回す
import { useDeferredValue, useMemo, useState } from 'react';
import { hash, isDue, isFresh, isWeak, dayParts } from './engine';
import { Reveal, sourceOf } from './ui';

const status = (r) => {
  if (r && r.x) return '出さない';
  if (isFresh(r)) return '';
  if (r.w) return '自信ありで不正解';
  if (isDue(r)) return '今日';
  const p = dayParts(r.d); return `次は${p.m}/${p.d}`;
};
const FILTERS = [['all', 'すべて'], ['weak', '苦手'], ['own', '自分の文'], ['mine', '自分で追加'], ['hidden', '出さない']];
const EMPTY = { en: '', ja: '', exEn: '', exJa: '' };

export default function Browse({ items, state, settings, setRec, setMine, onPaper }) {
  const [text, setText] = useState(''), [filter, setFilter] = useState('all'), [open, setOpen] = useState('');
  const [form, setForm] = useState(null);
  const key = useDeferredValue(text.trim().toLowerCase());
  const { prog } = state;

  const hits = useMemo(() => {
    const pass = { all: () => true, weak: (it) => isWeak(prog[it.k]), own: (it) => prog[it.k] && prog[it.k].o, mine: (it) => it.mine, hidden: (it) => prog[it.k] && prog[it.k].x }[filter];
    if (!key && filter === 'all') return items.filter((it) => !isFresh(prog[it.k])).sort((a, b) => (prog[b.k].t || 0) - (prog[a.k].t || 0));
    const rank = (it) => { const e = it.en.toLowerCase(); return e === key ? 0 : it.type === 'phrase' && e.includes(key) ? 1 : it.type === 'phrase' ? 2 : 3; };
    return items.filter((it) => pass(it) && (!key || it.en.toLowerCase().includes(key) || it.ja.includes(key) || (it.exEn || '').toLowerCase().includes(key))).sort((a, b) => rank(a) - rank(b));
  }, [items, prog, key, filter]);

  const add = (e) => {
    e.preventDefault();
    const m = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v.trim()]));
    if (!m.en || !m.ja) return;
    setMine({ ...m, k: 'my' + hash(m.en + Date.now()), t: Date.now() }); setForm(null); setFilter('mine'); setText('');
  };

  return (
    <main className="page">
      <div className="head"><h1>引く</h1><button className="plain" onClick={() => setForm(form ? null : EMPTY)}>{form ? '追加をやめる' : '語句を追加'}</button></div>
      {form && (
        <form className="add" onSubmit={add}>
          {[['en', '英語', 'en'], ['ja', '意味', 'ja'], ['exEn', '例文（あれば）', 'en'], ['exJa', '例文の訳（あれば）', 'ja']].map(([k, l, lang]) => (
            <label key={k}>{l}<input lang={lang} className={lang === 'en' ? 'en' : ''} value={form[k]} required={k === 'en' || k === 'ja'} onChange={(e) => setForm({ ...form, [k]: e.target.value })} autoCapitalize="off" autoComplete="off" /></label>
          ))}
          <button className="btn solid">追加する</button>
          <p className="small">例文と訳の両方を入れると、英作と聞き取りの問題にもなります。</p>
        </form>
      )}
      <input className="search" type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="英語か日本語で探す" aria-label="語句を探す" autoCapitalize="off" autoComplete="off" />
      <div className="chips" role="group" aria-label="絞り込み">{FILTERS.map(([v, l]) => <button key={v} aria-pressed={filter === v} onClick={() => setFilter(v)}>{l}</button>)}</div>
      <p className="small">{!key && filter === 'all' ? (hits.length ? `最近の訓練で出たもの ${hits.length}件` : '訓練で出たものが、ここに新しい順に並びます。') : `${hits.length}件${hits.length > 80 ? '（先頭の80件）' : ''}`}</p>
      <ul className="rows">
        {hits.slice(0, 80).map((it) => {
          const r = prog[it.k], is = open === it.k;
          return (
            <li key={it.k} className={is ? 'open' : ''}>
              <button className="row" aria-expanded={is} onClick={() => setOpen(is ? '' : it.k)}><div><p className="en" lang="en">{it.en}</p>{!is && <><p className="ja">{it.ja}</p><p className="src">{sourceOf(it)}</p></>}</div><span>{status(r)}</span></button>
              {is && (
                <div className="detail">
                  <Reveal it={it} rec={r} settings={settings} omit="head" />
                  <div className="minor">
                    {onPaper(it.src.id) && <button className="plain" onClick={onPaper(it.src.id)}>分析を開く</button>}
                    {!(r && r.x) && !(r && r.s) && <button className="plain" onClick={() => setRec(it.k, { ...(r || {}), s: 1, t: Date.now() })}>今日の訓練に入れる</button>}
                    {r && r.s && <span className="small">今日の訓練に入っています</span>}
                    <button className="plain" onClick={() => { const { x, ...rest } = r || {}; setRec(it.k, x ? { ...rest, t: Date.now() } : { ...rest, x: 1, t: Date.now() }); }}>{r && r.x ? 'また出す' : 'もう出さない'}</button>
                    {it.mine && <button className="plain red" onClick={() => { if (window.confirm(`「${it.en}」を削除しますか。`)) setMine({ k: it.k, del: 1, t: Date.now() }); }}>削除する</button>}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </main>
  );
}
