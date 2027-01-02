// 訓練エンジンの確認（npm test）
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from './App';
import { DRILL_PICKS, addLog, buildItems, buildTalks, cardDue, cardNew, cardWeak, cardsOf, createSession, dayOf, emptyState, formatFor, formatsOf, gapped, grade, gradeCard, isDue, isWeak, markup, mergeState, nextPace, parseHubFile, sameText, segments, sumLog, answerOf, heardOf, lineFor } from './engine';
import { booksOf, buildPages, groupsOf, labelOf, onPage, pageQuery } from './range';
import { linkSettings, parseLink, planOf } from './link';
import { buildHears, gradeOf, holesOf, namesIn, scoreOf } from './hearing';
import { clipFor, clipsOf, parseTiming, runsOf, setNarration, tracksOf, unitsOf, voicedPages } from './narration';
import { filesOf, importShelf, standalone } from './papers';
import { askLink, askText, askable } from './ask';
import { talksFor } from './talks';
import { coresOf, cuesIn, frameOf, openingOf, sentencesOf } from './cores';
import Talk from './Talk';
import * as store from './store';
import { LINE, bottomOf, rowsFor, touches, widthOf } from './ink';
import { VOLUMES, buildPassages, countOf, makeChoice, makeCloze, pickOpen, proofOf } from './reading';

const entry = {
  id: 'x-p1', title: 'Book p.1（見出し）', date: '2026-12-27', series: 'Book 本文', page: 1,
  cards: [
    { t: 'sentence', en: 'But much evidence has shown that the principle applies to cognitive learning as well.', ja: 'その原理は頭を使う学習にも当てはまる。', speak: '多くの証拠からわかっている ／ その原理は ／ 頭を使う学習にも当てはまると。' },
    { t: 'phrase', en: 'apply to X（自動詞）', ja: 'X に当てはまる', ex: 'This rule applies to all students. ／ この規則はすべての生徒に適用される。', s: 0, h: [[47, 57]] },
    { t: 'phrase', en: 'bummer', ja: '残念なこと', ex: 'くだけた口語。' },
  ],
};
const items = buildItems([entry]), phrase = items.find((i) => i.en.startsWith('apply')), day = dayOf();

test('ハブのファイルを読める。違うファイルは断る', () => {
  expect(parseHubFile('window.CATALOG = [{"id":1}];\n')).toEqual({ kind: 'CATALOG', data: [{ id: 1 }] });
  expect(parseHubFile('window.CONCEPTS = {"sum":{},"q":[]};').kind).toBe('CONCEPTS');
  expect(() => parseHubFile('hello')).toThrow();
});
test('文 日→英：英文を語順の手がかりと同じ数に区切り、使う語句のところを空ける', () => {
  const en = 'In fact, he found that the principle applies to learning.', at = (w) => [en.indexOf(w), en.indexOf(w) + w.length];
  const card = { t: 'sentence', en, ja: '訳', speak: '実は ／ 彼は ／ 見つけた ／ 原理が当てはまると', cue: ['実は', '彼は見つけた', '原理が当てはまると', '学習に'], cut: [9, 18, 45], kw: [[...at('principle'), 'principle', '原理']] };
  const [it] = buildItems([{ ...entry, cards: [card, { t: 'phrase', en: 'apply to X', ja: 'X に当てはまる', ex: '', s: 0, h: [at('applies to')] }] }]);
  expect(segments(it).map((s) => [s.ja, s.en])).toEqual([['実は', 'In fact,'], ['彼は見つけた', 'he found'], ['原理が当てはまると', 'that the principle applies'], ['学習に', 'to learning.']]);
  expect(it.keys.map((k) => k.en)).toEqual(['principle', 'apply to X']);
  expect(gapped(it).map((p) => p.map(([t, hole]) => (hole ? `(${t.trim()})` : t)).join(''))).toEqual(['In fact, ', 'he found ', 'that the (principle) (applies)', '(to) learning.']);
  const [old] = buildItems([{ ...entry, cards: [{ ...card, cue: undefined, cut: undefined, kw: undefined }] }]);
  expect(segments(old)).toBe(null); expect(old.chunks.length).toBe(4);                      // 区切りの情報がない教材でも、手がかりは出る
  expect(gapped(old)[0].filter(([, hole]) => hole)).toEqual([['principle', true]]);
});
test('語句は正解するたびに形が変わる', () => {
  expect(formatsOf(phrase)).toEqual(['cloze', 'compose', 'listen', 'own']);
  expect([0, 1, 2, 3, 4].map((n) => formatFor(phrase, { n }))).toEqual(['cloze', 'compose', 'listen', 'own', 'cloze']);
  expect(formatsOf(items.find((i) => i.en === 'bummer'))).toEqual(['recall', 'own']);
});
test('文法書の非文は答えさせない', () => {
  const bad = '*They have eaten every cake, all of it.';
  const [sent, ph] = buildItems([{ ...entry, cards: [{ t: 'sentence', en: bad, ja: '（非文）', speak: '' }, { t: 'phrase', en: 'all of it', ja: '全部', ex: "Don't drink all of it. ／ 全部飲まないで。", s: 0, h: [[29, 38]] }] }]);
  expect(formatsOf(sent)).toEqual([]);
  expect(formatsOf(ph)).toEqual(['recall', 'compose', 'listen', 'own']);
});
test('表記のゆれは正解にし、語が違えば不正解にする', () => {
  expect(sameText('applies to', 'Applies  to.')).toBe(true);
  expect(sameText("It's not easy", 'It is not easy.')).toBe(true);
  expect(sameText("don’t know", 'do not know')).toBe(true);
  expect(sameText('risk taking', 'risk-taking')).toBe(true);
  expect(sameText('apply to', 'applies to')).toBe(false);
  expect(sameText('', '')).toBe(false);
});
test('赤ペンは書き直し・抜け・余分を分ける', () => {
  expect(markup('This rule apply to all the student', 'This rule applies to all students.').map((x) => x.t)).toEqual(['same', 'same', 'sub', 'same', 'same', 'sub']);
  expect(markup('I school', 'I go to school')).toEqual([{ t: 'same', a: 'I' }, { t: 'ins', b: 'go to' }, { t: 'same', a: 'school' }]);
});
test('復習間隔：即答は大きく、迷いは小さく、間違いは翌日', () => {
  const quick = grade(undefined, { ok: true, sure: true, fast: true, sec: 3 });
  const slow = grade(undefined, { ok: true, sure: true, fast: false, sec: 30 });
  const miss = grade(undefined, { ok: false, sure: true, fast: true, sec: 3 });
  expect(quick.i).toBe(14); expect(slow.i).toBe(1);
  expect(miss).toMatchObject({ i: 1, d: day + 1, w: 1, l: 1, n: 0 }); expect(isWeak(miss)).toBe(true);
  const later = grade({ ...quick, d: day, t: Date.now() - 14 * 86400000 }, { ok: true, sure: true, fast: true, sec: 3 });
  expect(later.i).toBeGreaterThan(28); expect(isWeak(grade(miss, { ok: true, sure: true, fast: true, sec: 3 }))).toBe(false);
});
test('間違えた問題は5問後に戻り、出さないと決めたものは出ない', () => {
  const many = buildItems(Array.from({ length: 12 }, (_, i) => ({ ...entry, id: 'x' + i })));
  const prog = { [many[1].k]: { x: 1 } }, s = createSession({ items: many, prog });
  const first = s.next(); prog[first.it.k] = grade(undefined, { ok: false, sure: false, fast: false, sec: 9 }); s.after(first, { ok: false }, prog[first.it.k]);
  const seen = []; for (let i = 0; i < 6; i++) seen.push(s.next().it.k);
  expect(seen.indexOf(first.it.k)).toBe(5);
  for (let q = s.next(); q; q = s.next()) expect(q.it.k).not.toBe(many[1].k);
});
test('予定日より前に解いて正解しても、次の予定は延びない', () => {
  const rec = { n: 2, i: 14, e: 2.3, d: day + 9, l: 0, t: Date.now() - 5 * 86400000 };
  expect(grade(rec, { ok: true, sure: true, fast: true, sec: 3 })).toMatchObject({ i: 14, d: day + 9, n: 3 });
  expect(grade(rec, { ok: false, sure: false, fast: false, sec: 9 })).toMatchObject({ i: 1, d: day + 1, l: 1 });
});
test('総合訓練は、選んだ種類の問題だけを出し切って終わる', () => {
  const many = buildItems(Array.from({ length: 6 }, (_, i) => ({ ...entry, id: 'x' + i }))), prog = {}, rec = (o) => ({ n: 1, i: 3, e: 2.3, l: 0, t: 1, ...o });
  prog[many[0].k] = rec({ d: day - 1 }); prog[many[1].k] = rec({ d: day + 5 }); prog[many[2].k] = rec({ d: day + 5, w: 1 }); prog[many[3].k] = rec({ d: day + 5, x: 1 });
  const all = (pick) => { const s = createSession({ items: many, prog, pick }), got = []; for (let q = s.next(); q; q = s.next()) got.push(q.it.k); expect(s.remaining()).toBe(0); return got.sort(); };
  const n = (k) => many.filter((it) => formatsOf(it).length && DRILL_PICKS[k](prog[it.k])).map((it) => it.k).sort();
  ['due', 'weak', 'fresh', 'all'].forEach((k) => expect(all(k)).toEqual(n(k)));
  expect(all('weak')).toEqual([many[2].k]); expect(all('due')).toContain(many[0].k); expect(all('due')).not.toContain(many[1].k); expect(all('all')).toContain(many[1].k); expect(all('all')).not.toContain(many[3].k);
});
test('期限が来たものを先に出す', () => {
  const prog = { [phrase.k]: { n: 1, i: 3, e: 2.3, d: day - 1, l: 0, t: 1 } };
  expect(isDue(prog[phrase.k])).toBe(true);
  expect(createSession({ items, prog }).next()).toMatchObject({ it: { k: phrase.k }, fmt: 'compose', isNew: false });
});
test('2台の記録を合わせても、二重に数えない', () => {
  const r = { ok: true, sure: true, fast: true, fmt: 'cloze', sec: 10 };
  const a = { ...emptyState(), prog: { p: { n: 1, t: 10, o: 'My sentence.' } }, log: addLog({}, 'mac', r) };
  const b = { ...emptyState(), prog: { p: { n: 2, t: 20 }, q: { n: 1, t: 5 } }, log: addLog(addLog(a.log, 'phone', r), 'phone', r), my: [{ k: 'my1', t: 1, del: 1 }] };
  const m = mergeState(mergeState(a, b), b);
  expect(sumLog(m.log, day)).toMatchObject({ c: 3, k: 3, s: 30 });
  expect(m.prog.p).toEqual({ n: 2, t: 20, o: 'My sentence.' }); expect(Object.keys(m.prog)).toHaveLength(2); expect(m.my).toHaveLength(1);
});
test('レッドラインは8割で短く、5割未満で長くなる', () => {
  expect(nextPace(1, 10, 8)).toBe(0.97); expect(nextPace(1, 10, 4)).toBe(1.04); expect(nextPace(1, 10, 6)).toBe(1); expect(nextPace(1, 5, 5)).toBe(1);
});
test('要約と問いを組み立てる', () => {
  const t = buildTalks([entry], { sum: { 'x-p1': { k: ['a'], p: ['b'], m: 'M' }, none: { k: [], p: [], m: '' } }, q: [{ id: 'z', ids: ['x-p1'], type: '説明', q: 'Q', j: 'J', p: ['b'], a: 'A' }] });
  expect(t.map((x) => x.type)).toEqual(['sum', 'q']);
});

/* ---------- 一問一答 ---------- */
test('一問一答は、向きごとに別の記録で、ハブと同じ間隔で進む', () => {
  expect(cardsOf(items, 'pe').map((c) => c.key)).toEqual(items.filter((i) => i.type === 'phrase').map((i) => i.k + ':e'));
  expect(cardsOf(items, 'sj')).toHaveLength(1);
  const one = gradeCard(undefined, 'good'), two = gradeCard({ ...one, d: day }, 'good'), three = gradeCard({ ...two, d: day }, 'good');
  expect([one.i, two.i, three.i]).toEqual([1, 3, 8]); expect(one.d).toBe(day + 1);
  expect(gradeCard(undefined, 'easy').i).toBe(3);
  expect(gradeCard(one, 'good')).toMatchObject({ n: 1, d: day + 1 });                       // 予定日より前は動かさない
});
test('「もう一度」で苦手が付き、余裕か3回連続で外れる', () => {
  const miss = gradeCard(undefined, 'again');
  expect(miss).toMatchObject({ w: 1, d: day, l: 1, n: 0 }); expect(cardWeak(miss)).toBe(true); expect(cardNew(miss)).toBe(false); expect(cardDue(miss)).toBe(true);
  expect(cardWeak(gradeCard(miss, 'easy'))).toBe(false); expect(cardWeak(gradeCard(miss, 'easy', { redo: true }))).toBe(true);
  let r = miss; for (let i = 0; i < 3; i++) r = gradeCard({ ...r, d: day }, 'good'); expect(cardWeak(r)).toBe(false);
});
test('一問一答は自信の記録に数えない', () => {
  expect(sumLog(addLog({}, 'mac', { ok: true, fmt: 'card', sec: 4 }), day)).toMatchObject({ c: 1, k: 1, sn: 0, mn: 0, fk: 0, f: { card: [1, 1] } });
});
test('範囲は本ごと・10ページごとにまとまり、呼び名が付く', () => {
  const P = (n, s = '本文') => ({ id: `m${s}${n}`, title: s === '序文' ? `Make 序文 p.ix（前置き）` : `Make p.${n}（見出し${n}）`, series: `Make ${s}`, page: n, seq: n, date: '2026-12-27', cards: [] });
  const pages = buildPages([P(9, '序文'), ...Array.from({ length: 23 }, (_, i) => P(i + 1)), { id: 'song', kind: 'material', title: '歌', seq: 99, date: '2026-12-23', cards: [] }]);
  expect(booksOf(pages).map((b) => b.name)).toEqual(['Make', '歌・生教材']);
  const make = pages.filter((p) => p.book === 'Make');
  expect(groupsOf(make).map((g) => `${g.name}:${g.items.length}`)).toEqual(['序文:1', 'p.1〜10:10', 'p.11〜20:10', 'p.21〜23:3']);
  expect(make[1]).toMatchObject({ badge: 'p.1', name: '見出し1' });
  const pick = (...n) => make.filter((p) => !p.sec && n.includes(p.page));
  expect(labelOf(pick(3), pages)).toBe('Make p.3'); expect(labelOf(pick(1, 2, 3, 7), pages)).toBe('Make p.1〜3・7'); expect(labelOf(make, pages)).toBe('Make');
});
test('章のある本は章ごとにまとまり、ページ番号と章で探せる', () => {
  const A = [1, '第1章', 'One', '一'], B = [4, '第2章', 'Two', '二'], P = (n, ch, t = `p.${n}`) => ({ id: `m${n}`, title: `Make ${t}（見出し${n}）`, series: 'Make 本文', page: n, seq: n, date: '', ch, cards: [] });
  const pages = buildPages([{ id: 'pre', title: 'Make 序文 p.ix（前置き）', series: 'Make 序文', page: 9, seq: 0, cards: [] }, P(1, A), P(2, A, 'p.2〜3'), ...Array.from({ length: 12 }, (_, i) => P(i + 4, B))]);
  expect(groupsOf(pages).map((g) => [g.name, g.title, g.range, g.items.length])).toEqual([['序文', undefined, undefined, 1], ['第1章', 'One', 'p.1〜3', 2], ['第2章', 'Two', 'p.4〜15', 12]]);
  const of = (q) => pages.filter((p) => onPage(p, pageQuery(q))).map((p) => p.id);
  expect(labelOf(pages.filter((p) => p.ch === A), pages)).toBe('Make 第1章'); expect(labelOf(pages.filter((p) => p.page === 4 || p.page === 5), pages)).toBe('Make p.4〜5');
  expect(of('p.1')).toEqual(['m1']); expect(of('１２ページ')).toEqual(['m12']); expect(of('3')).toEqual(['m2']); expect(of('5-7')).toEqual(['m5', 'm6', 'm7']); expect(of('p.ix')).toEqual(['pre']); expect(of('第1章')).toEqual(['m1', 'm2']);
  expect(pageQuery('commit')).toBe(null); expect(pageQuery('civil')).toBe(null);
});

/* ---------- 音 ---------- */
test('音なしのときは、聞き取りを出さない', () => {
  expect([0, 1, 2, 3].map((n) => formatFor(phrase, { n }, null, true))).toEqual(['cloze', 'compose', 'own', 'cloze']);
  const many = buildItems(Array.from({ length: 8 }, (_, i) => ({ ...entry, id: 'x' + i }))), prog = {};
  many.forEach((it) => { prog[it.k] = { n: 2, i: 1, e: 2.3, l: 0, d: day, t: 1 }; });
  let quiet = false; const s = createSession({ items: many, prog, muted: () => quiet });
  let q = s.next(); while (q.fmt !== 'listen') q = s.next();
  s.after(q, { ok: false }, prog[q.it.k]); quiet = true;      // 途中で音を消しても、間違えた聞き取りは別の形で戻る
  for (q = s.next(); q; q = s.next()) expect(q.fmt).not.toBe('listen');
});

/* ---------- 読解 ---------- */
const story = (id, n = 8) => {
  const S = Array.from({ length: n }, (_, i) => `${i % 2 ? 'However, the' : 'The'} careful student number ${i} in class ${id} will quickly recall item${id}x${i} and then carry on with the lesson.`);
  return { id, title: `Book p.${id}`, series: 'Book 本文', page: 1, date: '', cards: [...S.map((en) => ({ t: 'sentence', en, ja: '訳' })),
    ...S.map((en, s) => { const w = `item${id}x${s}`, a = en.indexOf(w); return { t: 'phrase', en: w, ja: '語', ex: '', s, h: [[a, a + w.length]] }; })] };
};
const books = buildPassages([story('a'), story('b'), { ...story('c'), kind: 'material' }, { ...story('d'), series: 'Book まとめ' }], { sum: {}, q: [{ ids: ['a'], q: 'Q' }], mc: { a: [{ q: 'Why?', o: ['right', 'w1', 'w2', 'w3'], s: [2], w: '理由' }] } });
test('読解の本文は、続きもののページだけから作る', () => {
  expect(books.map((p) => p.id)).toEqual(['a', 'b']);
  expect(countOf(books[0], 'c')).toBe(2); expect(countOf(books[0], 'b', 1)).toBe(3); expect(countOf(books[0], 'b', 4)).toBeGreaterThan(countOf(books[0], 'b', 2)); expect(countOf(books[1], 'c')).toBe(0);
});
test('穴埋めは、語群に答えがそろい、穴が重ならず、本文にある語をまぎれさせない', () => {
  const text = books[0].sents.map((s) => s.en).join(' ').toLowerCase();
  Object.keys(VOLUMES).forEach((vol) => { for (let k = 0; k < 15; k++) {
    const { blanks, groups } = makeCloze(books[0], books, {}, +vol);
    blanks.forEach((b, i) => { expect(books[0].sents[b.s].en.slice(b.a, b.b)).toBe(b.ans); const n = blanks[i + 1]; if (n && n.s === b.s) expect(n.a).toBeGreaterThan(b.b); });
    expect(groups[0].from).toBe(0); expect(groups[groups.length - 1].to).toBe(blanks.length);
    groups.forEach((g, i) => {
      const need = blanks.slice(g.from, g.to).map((b) => b.word); if (i) expect(g.from).toBe(groups[i - 1].to);
      expect(need.length).toBeLessThanOrEqual(6); need.forEach((w) => expect(g.bank).toContain(w)); expect(new Set(g.bank).size).toBe(g.bank.length);
      g.bank.filter((w) => /^item/.test(w) && !need.includes(w)).forEach((w) => expect(text).not.toContain(w));
    });
  } });
});
test('穴は重要語句の苦手から選び、量を増やすと、ほかの語も抜く', () => {
  const weak = books[0].spans[5], few = makeCloze(books[0], books, { [weak.key + ':j']: { w: 1, l: 1 } }, 1).blanks, many = makeCloze(books[0], books, {}, 4).blanks;
  expect(few.map((b) => b.key)).toContain(weak.key); expect(few.every((b) => b.key)).toBe(true);
  expect(many.length).toBeGreaterThan(few.length); expect(many.some((b) => !b.key)).toBe(true);
});
test('四択は混ぜても正解が1つ', () => {
  const c = makeChoice(books[0].mc[0]); expect(c.options.filter((o) => o.ok).map((o) => o.t)).toEqual(['right']); expect(c.options).toHaveLength(4); expect(c.from).toEqual([2]);
});
test('要点の根拠は、同じページと別のページを分けて返す', () => {
  const q = { ids: ['a', 'b'], p: ['ア', 'イ', 'ウ'], v: ['A', 'B', 'C'], b: [[['b', 1], ['a', 0, 2]], [], [['zz', 0], ['a', 99]]] }, by = new Map(books.map((p) => [p.id, p]));
  const [there, here] = proofOf(q, 0, books[0], by);
  expect(there).toMatchObject({ id: 'b', here: false }); expect(there.sents).toEqual([{ i: 1, ...books[1].sents[1] }]);
  expect(here.here).toBe(true); expect(here.sents.map((s) => s.i)).toEqual([0, 2]);
  expect(proofOf(q, 1, books[0], by)).toEqual([]); expect(proofOf(q, 2, books[0], by)).toEqual([{ id: 'a', here: true, name: expect.any(String), sents: [] }]); expect(proofOf({ p: ['ア'] }, 0, books[0], by)).toEqual([]);
});
test('自分の言葉で答える問いは、このページで読み終わるものを先に選ぶ', () => {
  const p = { id: 'b', open: [{ id: 1, ids: ['a', 'b', 'c'] }, { id: 2, ids: ['a', 'b'] }] };
  for (let k = 0; k < 20; k++) expect(pickOpen(p).id).toBe(2);
  expect(pickOpen({ id: 'a', open: [{ id: 3, ids: ['a', 'c'] }] }).id).toBe(3);
});
test('ハブの分析ページから、そのページだけを選んで開ける', () => {
  expect(parseLink('#cards=make-it-stick-p25')).toEqual({ kind: 'cards', ids: ['make-it-stick-p25'], book: '', set: {}, go: false });
  expect(parseLink('#classic')).toBe(null); expect(parseLink('')).toBe(null); expect(parseLink('#read=%')).toBe(null);
  const pages = books.map((p) => ({ id: p.id, book: p.book })), sel = { mode: 'c', date: '2026-01', book: 'x', ids: ['zz'], vol: 3 }, at = { pages, passages: books, settings: { card: { mode: 'sj', date: '', book: null, ids: [], mix: true }, read: sel, drill: { form: 'mix', date: '', book: '', ids: [] } } };
  expect(linkSettings({ kind: 'cards', ids: ['a'] }, at)).toEqual({ card: { mode: 'sj', date: '', book: books[0].book, ids: ['a'], mix: true } });
  expect(linkSettings({ kind: 'read', ids: ['a'] }, at).read).toMatchObject({ mode: 'c', ids: ['a'], date: '', vol: 3 });
  const bare = [{ ...books[0], mc: [], open: [] }];
  expect(linkSettings({ kind: 'read', ids: ['a'] }, { ...at, passages: bare }).read.mode).toBe('b');
  expect(linkSettings({ kind: 'drill', ids: ['ない'] }, at)).toBe(null);
});

/* 朗読と聞き取り */
const spoken = { id: 'n-p1', title: 'N p.1', series: 'N 本文', page: 1, cards: [
  { t: 'sentence', en: 'In 2002, the foundation gave a grant to Roediger and nine others.', ja: '一' }, { t: 'sentence', en: "It's a story of hard work.", ja: '二' },
  { t: 'phrase', en: 'grant', ja: '助成金', ex: '', s: 0, h: [[31, 36]] }] };
const timing = { book: 'N', dir: 'd', file: 'N ###.mp3', pages: { 'n-p1': [[1, 2, 6, [[4, 3.1], [8, 4.4]]], [2, 0.5, 2.5]] } };
test('朗読の対応表を読み、文と音を結ぶ。文の数が合わないページは使わない', () => {
  expect(parseTiming(`// 説明\nwindow.AUDIO_TIMING = ${JSON.stringify(timing)};\n`)).toEqual(timing); expect(() => parseTiming('x')).toThrow(); expect(tracksOf(timing)).toEqual([1, 2]);
  setNarration({ timing, have: [1, 2] }, [spoken]);
  expect(clipFor("  It's a story   of hard work. ")).toMatchObject({ t: 2, from: 0.5, to: 2.5 }); expect([...voicedPages().keys()]).toEqual(['n-p1']);
  const u = unitsOf(clipsOf('n-p1')[0]);
  expect(u.map((x) => x.en)).toEqual(['In 2002, the foundation', 'gave a grant to', 'Roediger and nine others.']); expect(u.map((x) => [x.from, x.to])).toEqual([[2, 3.1], [3.1, 4.4], [4.4, 6]]);
  setNarration({ timing, have: [1] }, [spoken]); expect(clipFor("It's a story of hard work.")).toBe(undefined); expect(voicedPages().size).toBe(0);
  setNarration({ timing, have: [1, 2] }, [{ ...spoken, cards: spoken.cards.slice(1) }]); expect(voicedPages().size).toBe(0);
});
test('聞き取りの問いは、専用の問いを使い、なければ読解の四択で代わりをする', () => {
  setNarration({ timing, have: [1, 2] }, [spoken]); const q = { q: 'Q', o: ['a', 'b', 'c', 'd'], s: [1], w: '理由' };
  const own = buildHears(voicedPages(), { ls: { 'n-p1': { r: [1, 1], q: [q, q] } }, mc: { 'n-p1': [q] } }).get('n-p1');
  expect(own).toMatchObject({ first: 1, sec: 2 }); expect(own.qs).toHaveLength(2); expect(own.clips).toHaveLength(1);
  expect(buildHears(voicedPages(), { mc: { 'n-p1': [q] } }).get('n-p1')).toMatchObject({ first: 0, sec: 6 }); expect(buildHears(voicedPages(), {}).size).toBe(0);
});
test('ディクテーション：名前と数を先に見せ、空所は重ならず、9割で「できた」', () => {
  expect(namesIn('In 2002, the James S. McDonnell Foundation of St. Louis, Missouri, gave it.')).toEqual(['2002', 'James S. McDonnell Foundation', 'St. Louis', 'Missouri']);
  expect(namesIn('But I know that. “We do,” she said.')).toEqual([]);
  const [it] = buildItems([spoken]);
  for (let k = 0; k < 40; k++) { const h = holesOf(it); expect(h.length).toBeGreaterThanOrEqual(2); h.forEach(([a, b], i) => { expect(it.en.slice(a, b)).toMatch(/^[A-Za-z0-9].*[A-Za-z0-9]$|^a$/); if (h[i + 1]) expect(h[i + 1][0]).toBeGreaterThan(b); }); expect(h.some(([a, b]) => it.en.slice(a, b) === 'grant')).toBe(true); }
  expect(scoreOf('the foundation give grant', 'the foundation gave a grant')).toEqual({ ok: 3, n: 5 }); expect(scoreOf('', 'a b')).toEqual({ ok: 0, n: 2 });
  expect([gradeOf(10, 10, 0), gradeOf(10, 10, 1), gradeOf(9, 10, 0), gradeOf(8, 10, 0)]).toEqual(['easy', 'good', 'good', 'again']);
});
test('朗読のある語句は、総合訓練の聞き取りで、本文の文を聞いて空所を埋める', () => {
  const it = { ...buildItems([spoken]).find((x) => x.type === 'phrase'), voiced: true };
  expect(formatsOf(it)).toContain('listen'); expect(answerOf(it, 'listen')).toBe('grant'); expect(heardOf(it)).toBe(spoken.cards[0].en); expect(lineFor(it, 'listen', 'type')).toBeGreaterThan(4);
  expect(formatsOf({ ...it, voiced: undefined })).not.toContain('listen');
});

/* 話す：範囲の選び方 */
test('選んだページの要約・通しの要約・問いを、読む順に出す。離れた章をつなぐ問いは、半分以上のページを選んだときだけ', () => {
  const cat = [1, 2, 3, 4, 5, 6].map((n) => ({ ...entry, id: 'p' + n, title: `Book p.${n}（題${n}）`, page: n, seq: n })), sum = Object.fromEntries(cat.map((e) => [e.id, { k: ['cue' + e.page], p: ['要点' + e.page], m: `Model text ${e.page} here. More.` }]));
  const q = [{ id: 'far', ids: ['p1', 'p3', 'p5', 'p6'], type: '比較', q: 'Far?', p: ['a'], a: 'A' }, { id: 'near', ids: ['p2', 'p3'], type: '理由', q: 'Near?', p: ['a'], a: 'A' }];
  const talks = buildTalks(cat, { sum, q }), pages = buildPages(cat), of = (...n) => pages.filter((p) => n.includes(p.page));
  expect(talksFor(talks, of(3), pages).map((t) => t.ids.join())).toEqual(['p3', 'p2,p3']);
  const r = talksFor(talks, of(2, 3, 5), pages, 'all', 'Book p.2・3・5'); expect(r.map((t) => t.q || t.title)).toEqual(['Book p.2（題2）', 'Book p.3（題3）', 'Book p.5（題5）', 'Book p.2・3・5 を、一つの流れにして要約', 'Near?', 'Far?']);
  expect(r[3]).toMatchObject({ range: true, cues: ['cue2', 'cue3', 'cue5'], points: ['p.2　要点2', 'p.3　要点3', 'p.5　要点5'], model: 'p.2　Model text 2 here.\np.3　Model text 3 here.\np.5　Model text 5 here.', line: 90 });
  expect(talksFor(talks, of(1), pages, 'q').map((t) => t.q)).toEqual(['Far?']); expect(talksFor(talks, of(4), pages, 'q')).toEqual([]);
  expect(talksFor(talks, of(2, 3), pages, 'sum').every((t) => t.type === 'sum')).toBe(true);
});

/* 話す：段階ヒント */
const deer = { k: ['deer hunter', 'gunshot wound', 'neurosurgeon Mike Ebersold', 'unconscious in a cornfield'], p: ['猟師を診る', '銃創だと見抜く', '弾は遠くから'], m: 'A hunter is found. Dr. Ebersold sees it. A slug did it.',
  c: ['A deer hunter was found unconscious in a cornfield.', '[At once,] neurosurgeon Mike Ebersold saw that it was a gunshot wound.', '{The cause was} a bullet from far away.'] };
test('必ず言う文は、つなぎを外した形と、つないだ形の両方で出せる', () => {
  const [a, b, c] = coresOf({ c: deer.c, points: deer.p, model: deer.m, cues: deer.k });
  expect(a).toMatchObject({ ja: '猟師を診る', link: '', lead: '', en: deer.c[0], full: deer.c[0], cues: ['deer hunter', 'unconscious in a cornfield'] });
  expect(a.spans.map(([x, y]) => a.en.slice(x, y))).toEqual(['deer hunter', 'unconscious in a cornfield']);
  expect(b).toMatchObject({ link: 'At once,', en: 'Neurosurgeon Mike Ebersold saw that it was a gunshot wound.', full: 'At once, neurosurgeon Mike Ebersold saw that it was a gunshot wound.' });
  expect(c).toMatchObject({ link: '', lead: 'The cause was', en: 'The cause was a bullet from far away.', full: 'The cause was a bullet from far away.' }); expect(c.cues).toHaveLength(2);
  expect([openingOf(a), openingOf(b), openingOf(c)]).toEqual([{ head: '', next: 'A deer hunter' }, { head: 'At once,', next: 'neurosurgeon Mike' }, { head: 'The cause was', next: 'a bullet' }]);
});
test('骨組みは、手がかりの語とつなぎの語を見せ、残りの内容語を頭文字にする。つなげると元の文に戻る', () => {
  const [a, , c] = coresOf({ c: deer.c, points: deer.p, model: deer.m, cues: deer.k }), f = frameOf(a.en, a.spans);
  expect(f.filter((x) => x[1] === 'hole').map((x) => x[0])).toEqual(['found']); expect(f.map((x) => x[0]).join('')).toBe(a.en);
  expect(frameOf(c.en, c.spans, c.lead).map((x) => x[0]).join('')).toBe(c.en); expect(frameOf(c.en, c.spans, c.lead)[0][0].startsWith('The cause was')).toBe(true);
  const all = frameOf('Deep practice.', [[0, 13]]); expect(all.some((x) => x[1] === 'hole')).toBe(true); expect(all.map((x) => x[0]).join('')).toBe('Deep practice.');
  expect(cuesIn('Students studied hard.', ['study']).used).toEqual(['study']); expect(cuesIn('Nothing here.', ['study'])).toEqual({ used: [], spans: [] });
});
test('コアの文がまだない問題は、答えの例を文ごとに分けて代わりにする', () => {
  expect(sentencesOf('Dr. Lee came. He said "No." Then he left.')).toEqual(['Dr. Lee came.', 'He said "No."', 'Then he left.']);
  expect(coresOf({ points: deer.p, model: deer.m, cues: [] }).map((x) => x.ja)).toEqual(deer.p); expect(coresOf({ points: ['1つ'], model: deer.m, cues: [] }).map((x) => x.ja)).toEqual(['', '', '']);
});
test('通しの要約では、各ページのはじめのコアの文を、要点と組にする', () => {
  const cat = [1, 2].map((n) => ({ ...entry, id: 'p' + n, title: `Book p.${n}`, page: n, seq: n })), talks = buildTalks(cat, { sum: { p1: deer, p2: deer }, q: [] }), pages = buildPages(cat);
  const r = talksFor(talks, pages, pages, 'sum').find((t) => t.range); expect(r.cores.map((x) => [x.ja, x.en])).toEqual([['p.1　猟師を診る', deer.c[0]], ['p.2　猟師を診る', deer.c[0]]]); expect(r.cores).toHaveLength(r.points.length);
});
test('話す：ヒント1で1文ずつ言い、ヒント2でつなげ、本番で話す。ヒントを使った回は「即答できた」にしない', async () => {
  window.scrollTo = () => {}; window.HTMLElement.prototype.scrollIntoView = () => {};
  const talks = buildTalks([entry], { sum: { 'x-p1': deer }, q: [] }), onAnswer = jest.fn(), press = (name) => act(async () => { fireEvent.click(screen.getByRole('button', { name })); });
  const settings = { rec: 'none', rate: 1, voice: '', mute: true, auto: false, talk: { what: 'all', date: '', book: 'Book', ids: [] } };
  render(<Talk {...{ pages: buildPages([entry]), talks, state: emptyState(), settings, setSettings: () => {}, onAnswer, onEnd: () => {}, onClose: () => {} }} />);
  await press(/問で始める/); await press(/^話し始める/); await press(/^ヒント1/);
  expect(screen.getByText('猟師を診る')).toBeTruthy(); expect(screen.queryByText(/was found/)).toBeNull();
  await press('骨組みを見る'); await press('言えたら英語を出す'); await press('もう一度');                 // 1文目は、ほかの2文のあとに戻る
  for (const ja of ['銃創だと見抜く', '弾は遠くから', '猟師を診る']) { expect(screen.getByText(ja)).toBeTruthy(); await press('言えたら英語を出す'); await press('言えた'); }   // eslint-disable-line no-await-in-loop
  await press(/^ヒント2/); expect(screen.getByText('At once,')).toBeTruthy();
  await press(/「出だしだけ」へ/); await press('2文目を見る'); expect(screen.getByText(/saw that it was/)).toBeTruthy();
  await press(/「つなぎと語句」へ/); await press(/本番を話す/); await press('話し終えた');
  expect(screen.getAllByRole('checkbox')).toHaveLength(3); for (const c of screen.getAllByRole('checkbox')) fireEvent.click(c);
  await press('記録して終わる'); expect(onAnswer.mock.calls[0][2]).toMatchObject({ ok: true, sure: false });
});

/* 書庫で決めた条件 */
test('書庫で決めたページと条件を受け取る。知らない値は無視し、音や時計がすぐ動くものは、別のタブからは自動で始めない', () => {
  const pages = buildPages([{ ...entry, id: 'a', seq: 1 }, { ...entry, id: 'b', page: 2, seq: 2 }]), at = { pages, passages: [], settings: { card: { mode: 'pe', mix: true, ids: [], date: '2026-12', book: '' }, hear: { mode: 'q', first: true, fill: 'all', size: 5 }, drill: { form: 'mix' } } };
  const go = (h) => { const l = parseLink(h), p = linkSettings(l, at); return [p, p && planOf(l, p)]; };
  expect(go('#cards=a,b&mode=sj&pick=weak&mix=0&pen=1&go=1')).toEqual([{ card: { mode: 'sj', mix: false, date: '', book: 'Book', ids: ['a', 'b'] }, pen: true }, { pick: 'weak', go: true }]);
  expect(go('#cards=*&book=Book&mode=zz&pick=zz')).toEqual([{ card: { mode: 'pe', mix: true, date: '', book: 'Book', ids: [] } }, { pick: '', go: false }]);
  expect(go('#cards=*&book=Nope')[0]).toBe(null); expect(go('#cards=a,zz')[0]).toBe(null);
  expect(go('#hear=a&mode=d&fill=part&size=0&first=0&nrate=1.5&go=1')).toEqual([{ hear: { mode: 'd', first: false, fill: 'part', size: 0, date: '', book: 'Book', ids: ['a'] }, nrate: 1.5 }, { pick: '', go: false }]);
  expect(go('#hear=a&mode=q&go=1')[1].go).toBe(true);
  expect(go('#talk=a,b&what=sum&rec=audio&pick=all&go=1')).toEqual([{ talk: { what: 'sum', date: '', book: 'Book', ids: ['a', 'b'] }, rec: 'audio' }, { pick: 'all', go: true }]);
  const [p, plan] = go('#drill=a&form=compose&minutes=20&go=1'); expect(p).toMatchObject({ drill: { form: 'compose' }, minutes: 20 }); expect(plan.go).toBe(false);
  expect(planOf({ kind: 'drill', set: {}, go: true, here: true }, p).go).toBe(true);
});

/* 4択の問い */
test('4択の問いには、ページの通し番号と、ハブと同じ形の英文を渡す。歌は出さない', () => {
  const cat = [{ ...entry, seq: 94 }, { ...entry, id: 'x-p2', title: 'Book p.2（次）', page: 2, seq: 95 }, { ...entry, id: 'song', kind: 'material', seq: 3 }], list = buildPages(cat).slice(0, 2);
  expect([...askable(cat)]).toEqual(['x-p1', 'x-p2']);
  expect(askLink(list, { n: 5, kind: 'mix', lang: 'en' }, 36)).toMatch(/^https:\/\/claude\.ai\/artifact\/\w+#q-94-95-n5-mix-en-t10$/);
  expect(askText('Book p.1〜2', list, cat)).toBe('【4択】Book p.1〜2\n\n■ p.1\n[1] ' + entry.cards[0].en + '\n\n■ p.2\n[1] ' + entry.cards[0].en);
});

/* 書庫 */
test('書庫のファイルは、教材に載っている分析ページだけを選び、読みきれないものは入れない', async () => {
  const file = (name, html, dir = 'analyses/') => ({ name, size: html.length, webkitRelativePath: dir + name, text: async () => html }), ok = '<html>1</html>\n';
  const cat = [{ id: 'a', file: 'analyses/が1.html' }, { id: 'b', file: 'analyses/b.html' }, { id: 'c' }], kv = new Map();
  jest.spyOn(store, 'setLocal').mockImplementation(async (k, v) => { kv.set(k, v); }); jest.spyOn(store, 'delLocal').mockImplementation(async (k) => { kv.delete(k); });
  expect([...filesOf(cat)]).toEqual([['a', 'が1.html'], ['b', 'b.html']]);
  kv.set('page:old.html', 'x');
  const r = await importShelf([file('が1.html'.normalize('NFD'), ok), file('b.html', '<html>途中'), file('index.html', ok), file('が1.html', '<html>別</html>', 'Claude outputs/')], cat, { sizes: { 'old.html': 1 } });
  expect(r).toMatchObject({ count: 1, broken: ['b.html'] }); expect(Object.keys(r.shelf.sizes)).toEqual(['が1.html']); expect(kv.get('page:が1.html')).toBe(ok); expect(kv.has('page:old.html')).toBe(false);
  await expect(importShelf([file('index.html', ok)], cat, null)).rejects.toThrow('analyses'); await expect(importShelf([file('b.html', '<html>')], cat, null)).rejects.toThrow('iCloud');
  jest.restoreAllMocks();
});
test('分析ページは、ハブのほかのファイルを読む行を外して開く', () => {
  const own = '<script>const A = 1;</script>';
  expect(standalone(`<body>${own}\n<script src="../audio/timing.js"></script>\n<script src="../practice.js" data-page="x" data-kind="page"></script>\n</body>`)).toBe(`<body>${own}\n</body>`);
});
test('続けて流すとき、各文の始まりがわかる', () => {
  const c = (t, from, to) => ({ t, from, to });
  expect(runsOf([c(1, 2, 6), c(1, 6.5, 9), c(1, 20, 22), c(2, 0.5, 2.5)])).toEqual({ runs: [c(1, 2, 9), c(1, 20, 22), c(2, 0.5, 2.5)], starts: [0, 4.5, 7, 9] });
});

/* 手書き */
test('手書き：行数・太さ・消しゴムの当たり', () => {
  expect([rowsFor('', 600), rowsFor('a'.repeat(100), 600), rowsFor('a'.repeat(900), 600), rowsFor('ab', 335)]).toEqual([4, 5, 9, 3]);
  expect(widthOf('pen', 1)).toBeGreaterThan(widthOf('pen', 0.1)); expect(widthOf('touch', 0)).toBe(widthOf('mouse', 0.5));
  const s = { p: [[0, 0, 2], [100, 0, 2]] };
  expect([touches(s, 50, 8, 12), touches(s, 50, 20, 12), touches({ p: [[5, 5, 2]] }, 10, 5, 12)]).toEqual([true, false, true]);
  expect(bottomOf([s, { p: [[1, LINE, 2]] }])).toBe(LINE); expect(bottomOf([])).toBe(0);
});

/* 開いたときの画面 */
test('分析を読み込んだ端末では書庫から始まる。設定・分析の有無・ハブからの入口に合わせて変わる', async () => {
  const cat = [{ ...entry, file: 'analyses/x.html' }], kept = { material: { catalog: cat, concepts: null, at: 1 }, shelf: { sizes: { 'x.html': 1 }, at: 1 } };
  Element.prototype.scrollIntoView = () => {}; window.scrollTo = () => {};
  const first = async ({ has = kept, start, hash = '' } = {}) => {
    jest.spyOn(store, 'getLocal').mockImplementation(async (k) => has[k]); jest.spyOn(store, 'setLocal').mockResolvedValue(); jest.spyOn(store, 'loadState').mockResolvedValue(emptyState()); jest.spyOn(store, 'watchUser').mockResolvedValue(() => {});
    localStorage.clear(); if (start) store.saveSettings({ start }); window.location.hash = hash;
    const { unmount } = render(<App />); await waitFor(() => expect(document.querySelector('main')).not.toBeNull());
    const now = document.querySelector('nav.tabs [aria-current="page"]'), text = now ? now.textContent : '問題'; unmount(); window.location.hash = ''; jest.restoreAllMocks(); return text;
  };
  expect(await first()).toBe('書庫');
  expect(await first({ start: 'home' })).toBe('訓練');
  expect(await first({ has: { material: kept.material } })).toBe('訓練');
  expect(await first({ has: {} })).toBe('訓練');
  expect(await first({ hash: '#cards=x-p1' })).not.toBe('書庫');
});
