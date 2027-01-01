// 範囲の選び方の部品：登録した日 → 本 → ページのチェック（一問一答と読解で共通）
import { useEffect, useState } from 'react';
import { PICKS, cardDue, cardNew, dayOf, dayParts } from './engine';
import { booksOf, groupsOf } from './range';

export const num = (n) => n.toLocaleString('ja-JP');
const dateLabel = (d) => d.split('-').map(Number).slice(1).join('/');
const monthLabel = (m) => { const [y, n] = m.split('-').map(Number); return `${y}年${n}月`; };
export const when = (d) => { const n = d - dayOf(); if (n <= 0) return '今日'; if (n === 1) return '明日'; const p = dayParts(d); return n < 7 ? `${n}日後` : `${p.m}/${p.d}`; };
export const status = (r) => (cardNew(r) ? 'まだ' : [r.l ? `もう一度 ${r.l}回` : '', cardDue(r) ? '今日' : `次は${when(r.d)}`].filter(Boolean).join('、'));

/* ---------- 選ぶ ---------- */
export const Check = ({ on, some, ...rest }) => <input type="checkbox" checked={on} ref={(el) => { if (el) el.indeterminate = !!some; }} {...rest} />;

/** 一覧の見出し。章には題を添える */
export const GroupName = ({ g }) => <span>{g.name}{g.title && <em className="gt">{g.title}</em>}</span>;

export function Range({ pages, count, sel, change }) {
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
              <summary><Check on={n === g.items.length} some={n > 0 && n < g.items.length} aria-label={`${g.name}をすべて選ぶ`} onChange={(e) => put(g.items, e.target.checked)} onClick={(e) => e.stopPropagation()} /><GroupName g={g} /><small>{g.range && <i>{g.range}</i>}{n ? `${n} / ` : ''}{g.items.length}ページ</small></summary>
              {g.items.map(row)}
            </details>
          ) : g.items.map(row);
        })}
      </div>
    </>
  );
}


/** 選んだ範囲に入るページ。1つもチェックがなければ、日付と本に合うものすべて */
export const inRange = (pages, sel) => {
  const ids = new Set(sel.ids);
  return pages.filter((p) => (ids.size ? ids.has(p.id) : (!sel.date || p.date.startsWith(sel.date)) && (!sel.book || p.book === sel.book)));
};
/** 書庫で条件を決めて来たときは、選ぶ画面を飛ばして始める（1度だけ）。n は「出すもの」ごとの数。頼まれたものが1つもないときは、別の問題で始めずに、選ぶ画面で止まる */
export const useGo = (plan, n, pick, start) => useEffect(() => { if (plan && plan.go) { plan.go = false; if (n[pick] && (!plan.pick || plan.pick === pick)) start(); } }, []);   // eslint-disable-line react-hooks/exhaustive-deps
/** 前回の範囲を、いま選べるページに合わせて読み直す。初めてなら、いちばん新しい本 */
export const restore = (saved, pages) => {
  const known = new Set(pages.map((p) => p.id));
  return { ...saved, ids: saved.ids.filter((id) => known.has(id)), book: saved.book == null ? (booksOf(pages)[0] || { name: '' }).name : pages.some((p) => p.book === saved.book) ? saved.book : '' };
};
export const Picks = ({ n, pick, onPick, label }) => (
  <div className="picks" role="group" aria-label={label}>{Object.entries(PICKS).map(([k, [l]]) => <button key={k} aria-pressed={pick === k} disabled={!n[k]} onClick={() => onPick(k)}>{l}<b>{num(n[k])}</b></button>)}</div>
);
/** 今日の分がなければ、苦手を先に出す */
export const firstPick = (picked, n) => (picked && n[picked] ? picked : n.due ? 'due' : n.weak ? 'weak' : 'all');
