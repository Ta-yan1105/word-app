// 範囲の選び方：年月日 → 本 → ページ。Mac のハブ（index.html）と同じまとめ方・並び順にする
import { bookOf } from './engine';

const secOf = (e) => {
  if (/まとめ$/.test(e.series || '')) return 'まとめ';
  const m = (e.title || '').match(/序文|Prelude/); if (m) return m[0];
  const d = (e.title || '').match(/(\d+)月\d+日/); return d ? d[1] + '月' : '';
};
/** 題名を「p.110」と「物語を求める心と記憶」に分ける */
const partsOf = (e, book, sec) => {
  const base = e.series ? book : '', t0 = e.title || e.id;
  const t = base && t0.startsWith(base) && t0.length > base.length ? t0.slice(base.length).trim() : t0;
  if (sec === 'まとめ') return { badge: 'まとめ', name: t.replace(/^まとめ\s*/, '') || t };
  const m = t.match(/p\.\s?(?:\d+|[ivxlc]+)|\d+月\d+日/), badge = m ? m[0] : /^序文/.test(t) ? '序文' : '';
  let n = (m ? t.replace(m[0], '') : t).replace(/^(序文|Prelude)\s*/, '').replace(/（\s*）/, '').trim();
  if (/^（.*）$/.test(n)) n = n.slice(1, -1);
  return { badge, name: n || t };
};

/** 選べるページの一覧。旧版の束と、自分で足した語句も1ページとして並べる */
export function buildPages(catalog = [], decks = [], hasMine = false) {
  const pages = catalog.map((e) => {
    const book = bookOf(e), sec = secOf(e);
    return { id: e.id, book, sec, ...partsOf(e, book, sec), page: e.page, seq: e.seq || 0, date: e.date || '' };
  });
  decks.forEach((d, i) => pages.push({ id: 'deck' + d.id, book: '旧版の束', sec: '', badge: '', name: d.name, page: null, seq: i, date: '' }));
  if (hasMine) pages.push({ id: 'my', book: '自分で追加', sec: '', badge: '', name: '自分で追加した語句', page: null, seq: 0, date: '' });
  return pages;
}

const LAST = { '自分で追加': 1, '歌・生教材': 2, 'その他の英文': 3, '旧版の束': 4 };
/** 本ごとにまとめる。新しく足した本が先、歌・そのほかは後ろ */
export function booksOf(pages) {
  const B = new Map();
  pages.forEach((p) => { const b = B.get(p.book) || { name: p.book, items: [], q: 0 }; b.items.push(p); b.q = Math.max(b.q, p.seq); B.set(p.book, b); });
  return [...B.values()].sort((a, b) => (LAST[a.name] || 0) - (LAST[b.name] || 0) || b.q - a.q);
}
export const rangeLabel = (list) => {
  const a = list[0].badge, z = list[list.length - 1].badge;
  return !a || !z ? '' : a === z ? a : `${a}〜${z.replace(/^p\./, '')}`;
};
/** 1冊を まとめ → 序文 → 月 → 本文10ページごと に区切る */
export function chunks(list) {
  const G = new Map();
  [...list].sort((a, b) => (a.page ?? 1e9) - (b.page ?? 1e9) || a.seq - b.seq).forEach((p) => {
    const month = /^\d+月$/.test(p.sec);
    const k = p.sec === 'まとめ' ? 0 : month ? 10 + parseInt(p.sec, 10) : p.sec ? 1 : p.page == null || !p.badge ? 1e6 : 100 + Math.floor((p.page - 1) / 10);
    const g = G.get(k) || { k, sec: p.sec, items: [] }; g.items.push(p); G.set(k, g);
  });
  return [...G.values()].sort((a, b) => a.k - b.k).map((g) => ({ name: g.sec || rangeLabel(g.items) || 'そのほか', items: g.items }));
}
const inOrder = (list) => chunks(list).flatMap((g) => g.items);

/** 一覧の見出し。本が2冊以上なら本ごと、1冊なら10ページごと、少なければ見出しなし */
export function groupsOf(list) {
  const B = booksOf(list);
  if (B.length > 1) return B.map((b) => ({ name: b.name, items: inOrder(b.items) }));
  return list.length <= 12 ? [{ name: '', items: inOrder(list) }] : chunks(list);
}
export const ordered = (list) => booksOf(list).flatMap((b) => inOrder(b.items));

/** 選んだ範囲の呼び名（例：Make It Stick p.108〜110・113） */
export function labelOf(sel, all) {
  if (!sel.length) return '';
  const B = booksOf(sel);
  if (B.length > 1) return B.length <= 2 ? B.map((b) => b.name).join('、') : `${B.length}冊`;
  const book = B[0].name, list = inOrder(sel);
  if (sel.length === all.filter((p) => p.book === book).length) return book;
  if (list.length === 1) return `${book} ${list[0].badge || list[0].name}`;
  if (list.some((p) => p.sec || !/^p\.\d+$/.test(p.badge))) return `${book} ${rangeLabel(list) && list.every((p) => p.sec === list[0].sec) ? rangeLabel(list) : list.length + 'ページ'}`;
  const runs = [];
  list.forEach((p) => { const r = runs[runs.length - 1]; if (r && p.page <= r[1] + 1) r[1] = p.page; else runs.push([p.page, p.page]); });
  return runs.length > 4 ? `${book} ${list.length}ページ` : `${book} p.${runs.map(([a, z]) => (a === z ? a : `${a}〜${z}`)).join('・')}`;
}
