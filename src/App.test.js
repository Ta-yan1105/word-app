// 訓練エンジンの確認（npm test）
import { addLog, buildItems, buildTalks, createSession, dayOf, emptyState, formatFor, formatsOf, grade, isDue, isWeak, markup, mergeState, nextPace, parseHubFile, sameText, sumLog } from './engine';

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
  const later = grade({ ...quick, t: Date.now() - 14 * 86400000 }, { ok: true, sure: true, fast: true, sec: 3 });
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
