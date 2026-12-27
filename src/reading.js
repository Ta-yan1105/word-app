// 読解：1ページ分の本文から、内容の問い・穴埋め・抜けた文を戻す問題を組み立てる
import { bookOf, hash, sameText, wordCount } from './engine';

export const READ_MODES = { c: '内容の問い', b: '穴埋め', i: '抜けた文を戻す' };
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const letters = (t) => t.replace(/[^A-Za-z]/g, '').length;
const marked = (t) => /[*＊]/.test(t);

/** 続きもののページだけを本文として扱う（まとめ・歌・短い断片は除く） */
export function buildPassages(catalog = [], concepts) {
  const mc = (concepts && concepts.mc) || {}, open = (concepts && concepts.q) || [];
  return catalog.filter((e) => e.kind !== 'material' && !/まとめ$/.test(e.series || '')).map((e) => {
    const sents = e.cards.filter((c) => c.t === 'sentence').map((c) => ({ en: c.en, ja: c.ja }));
    const spans = e.cards.filter((c) => c.t === 'phrase' && c.s != null && c.h && c.h.length === 1 && sents[c.s]).map((c) => {
      const [a, b] = c.h[0], ans = sents[c.s].en.slice(a, b);
      return { key: 'p' + hash(e.id + '|' + c.en), s: c.s, a, b, ans, en: c.en, ja: c.ja };
    }).filter((x) => letters(x.ans) >= 3 && wordCount(x.ans) <= 5 && !marked(sents[x.s].en) && /^[A-Za-z]/.test(x.ans));
    return { id: e.id, book: bookOf(e), title: e.title, sents, spans, words: sents.reduce((n, s) => n + wordCount(s.en), 0),
      drill: /練習問題/.test(e.title), mc: mc[e.id] || [], open: open.filter((q) => q.ids.includes(e.id) && q.ids.length <= 3) };
  }).filter((p) => p.sents.length >= 4 && p.words >= 80);
}
/** その出し方で、何問出せるか */
export const countOf = (p, mode) => (mode === 'c' ? p.mc.length + Math.min(1, p.open.length) : mode === 'b' ? (distinct(p).length >= 3 ? blanksOf(p) : 0) : p.drill || !movable(p).length ? 0 : 1);
export const readKey = (p, mode) => `r${hash(p.id)}:${mode}`;

/* ---------- 穴埋め ---------- */
const distinct = (p) => p.spans.filter((x, i, all) => all.findIndex((y) => sameText(x.ans, y.ans)) === i);
const blanksOf = (p) => Math.min(7, Math.max(3, Math.round(p.words / 50)), distinct(p).length);
const shape = (t) => `${/^[A-Z]/.test(t) ? 'A' : 'a'}${Math.min(3, wordCount(t))}${(t.match(/(ing|ed|ly|s)\b/) || [''])[0]}`;

/** 穴の場所は毎回変える。苦手な語句と、まだ「できた」になっていない語句を先に選び、1文に1つまでにする */
export function makeCloze(p, others, prog) {
  const want = blanksOf(p), need = (x) => { const r = prog[x.key + ':j'], q = prog[x.key]; return ((r && r.w) || (q && q.w) ? 3 : 0) + (r && r.n ? 0 : 1) + Math.random() * 1.5; };
  const pool = distinct(p).map((x) => [need(x), x]).sort((a, b) => b[0] - a[0]).map((x) => x[1]), got = [];
  const clash = (x) => got.some((y) => y.s === x.s && x.a < y.b + 1 && y.a < x.b + 1);
  pool.forEach((x) => { if (got.length < want && !got.some((y) => y.s === x.s)) got.push(x); });
  pool.forEach((x) => { if (got.length < want && !got.includes(x) && !clash(x)) got.push(x); });
  got.sort((a, b) => a.s - b.s || a.a - b.a);
  const here = p.sents.map((s) => s.en).join(' ').toLowerCase(), extra = [];
  const far = shuffle(others.filter((o) => o.id !== p.id && o.book === p.book).flatMap((o) => o.spans));
  got.forEach((g) => { if (extra.length >= 3) return; const f = far.find((x) => shape(x.ans) === shape(g.ans) && !here.includes(x.ans.toLowerCase()) && !extra.some((y) => sameText(y, x.ans))); if (f) extra.push(f.ans); });
  return { blanks: got, bank: shuffle([...got.map((x) => x.ans), ...extra]) };
}

/* ---------- 抜けた文を戻す ---------- */
const LINK = /^[“"]?(But|However|Yet|Still|This|That|These|Those|It|They|He|She|His|Her|Their|Such|So|Then|Instead|Therefore|Thus|Nor|Also|Moreover|Similarly|Likewise|Conversely|Nonetheless|Nevertheless|In (other words|contrast|short|fact|addition|this|that|these|those|both|each)|For (example|instance|this|that)|On the other hand|As a result|By contrast|At (first|the same time)|After (that|this|all)|One|Another|Others|The (other|second|third|latter|former|same|result|researchers|students|participants))\b/;
const movable = (p) => p.sents.map((s, i) => i).filter((i) => i >= 1 && i <= p.sents.length - 2 && LINK.test(p.sents[i].en) && wordCount(p.sents[i].en) >= 7 && !marked(p.sents[i].en));
/** 前後のつながりを示す語で始まる文を1つ抜き、4か所の候補から元の場所を選ばせる。gaps は「何番目の文の前か」（抜いたあとの番号） */
export function makeInsert(p) {
  const all = movable(p), i = all[Math.floor(Math.random() * all.length)], rest = p.sents.filter((_, k) => k !== i);
  const spots = shuffle(rest.map((_, k) => k).filter((k) => k >= 1 && k !== i)), gaps = [i];
  spots.forEach((k) => { if (gaps.length < 4 && gaps.every((g) => Math.abs(g - k) >= 2)) gaps.push(k); });
  spots.forEach((k) => { if (gaps.length < 4 && !gaps.includes(k)) gaps.push(k); });
  return { at: i, sent: p.sents[i], rest, gaps: gaps.sort((a, b) => a - b) };
}

/* ---------- 四択 ---------- */
/** concepts.js では正解を先頭に書いてあるので、出すときに混ぜる。s は根拠の文の番号（0 から） */
export const makeChoice = (m) => { const o = shuffle(m.o.map((t, i) => ({ t, ok: i === 0 }))); return { q: m.q, options: o, why: m.w, from: m.s || [] }; };
