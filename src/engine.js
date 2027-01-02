// 訓練エンジン：教材の読み込み・出題・採点・復習間隔・同期の合流
// 画面にも通信にも依存しない関数だけを置く（src/App.test.js で確かめている）
import { coresOf } from './cores';

const DAY = 86400000;

/* ---------- 日付（端末の現地時間で数えた通し日） ---------- */
export const dayOf = (ms = Date.now()) =>
  Math.floor((ms - new Date(ms).getTimezoneOffset() * 60000) / DAY);
export const dayParts = (day) => {
  const d = new Date(day * DAY);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), w: '日月火水木金土'[d.getUTCDay()] };
};

/* ---------- 小道具 ---------- */
export const hash = (s) => {                       // cyrb53
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
};
/** 文法書の非文（*They have eaten …）と、発音記号つきの辞書の見出し。見せるのはよいが、答えさせない */
const badForm = (en) => /[*＊]|\/\S*[ˈˌəɪʊæʃ]\S*\/|(^|\s)[?？]{1,2}(?=[A-Z“"])/.test(en || '');
const JA = /[\u3040-\u30ff\u3400-\u9fff]/;
export const wordCount = (s) => (s || '').trim().split(/\s+/).filter(Boolean).length;
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/* ---------- 教材（英語学習ハブの catalog.js / concepts.js） ---------- */
export function parseHubFile(text) {
  const m = /window\.(CATALOG|CONCEPTS)\s*=\s*/.exec(text.slice(0, 4000));
  if (!m) throw new Error('ハブの catalog.js か concepts.js ではありません。');
  const data = JSON.parse(text.slice(m.index + m[0].length).trim().replace(/;$/, ''));
  if (m[1] === 'CATALOG' && !Array.isArray(data)) throw new Error('catalog.js の形が読み取れません。');
  return { kind: m[1], data };
}

export const bookOf = (e) =>
  e.series ? e.series.replace(/\s*(本文|序文|まとめ)$/, '') : e.kind === 'material' ? '歌・生教材' : 'その他の英文';

const splitExample = (ex = '') => {
  const i = ex.indexOf('／');
  const en = i < 0 ? '' : ex.slice(0, i).trim(), ja = i < 0 ? '' : ex.slice(i + 1).trim();
  if (!en || JA.test(en) || badForm(en) || en.includes(' / ') || wordCount(en) < 3) return { note: ex };
  return { exEn: en, exJa: ja };
};
const usableSpans = (en, spans) => {
  if (!en || badForm(en) || !spans || !spans.length || spans.length > 3) return null;
  const text = spans.map(([a, b]) => en.slice(a, b)).join(' ');
  return text.replace(/[^A-Za-z]/g, '').length >= 4 && text.length <= 48 ? spans : null;
};
/** 「matter（自動詞）」のような見出しから、答えとして打てる英語だけを取り出す。型の表記（X / … / 〜）は打てないので空にする */
const typable = (en) => {
  const s = en.trim();
  return JA.test(s) || /[（()…〜~＋+⇔/／–,]|-$|\b(X|Y|Z|A|B|C|S|V|O|N)\b|\b(do|doing)$/.test(s) || s.length < 3 ? '' : s;
};

/** その文で使う語句を、出てくる順に並べる。at は英文での位置（場所のわからない語句は最後に置く） */
const keysOf = (c, phrases) => [
  ...phrases.map((p) => ({ en: p.en, ja: p.ja, at: p.h || [] })),
  ...(c.kw || []).map(([a, b, en, ja]) => ({ en, ja, at: [[a, b]] })),
].sort((x, y) => (x.at.length ? x.at[0][0] : 1e9) - (y.at.length ? y.at[0][0] : 1e9));

export function buildItems(catalog = [], decks = [], my = []) {
  const items = [], seen = new Set();
  const push = (it) => { while (seen.has(it.k)) it.k += '_'; seen.add(it.k); items.push(it); };

  catalog.forEach((e) => {
    const src = { id: e.id, title: e.title, book: bookOf(e), page: e.page, date: e.date || '' };
    const sents = e.cards.filter((c) => c.t === 'sentence');
    const uses = sents.map(() => []);
    e.cards.forEach((c) => { if (c.t === 'phrase' && uses[c.s]) uses[c.s].push(c); });
    sents.forEach((c, i) => {
      const n = wordCount(c.en);
      if (n) push({ k: 's' + hash(e.id + '|' + c.en), type: 'sentence', en: c.en, ja: c.ja, chunks: c.cue || (c.speak || '').split('／').map((x) => x.trim()).filter(Boolean), cut: c.cut || [], keys: keysOf(c, uses[i]), n, src });
    });
    e.cards.filter((c) => c.t === 'phrase').forEach((c) => {
      const sent = c.s != null ? sents[c.s] : null;
      push({
        k: 'p' + hash(e.id + '|' + c.en), type: 'phrase', en: c.en, ja: c.ja, ...splitExample(c.ex),
        ctx: sent ? { en: sent.en, ja: sent.ja, spans: c.h || [] } : null,
        blank: sent ? usableSpans(sent.en, c.h) : null, say: typable(c.en), src,
      });
    });
  });

  decks.forEach((d) => (d.cards || []).forEach((c) => {   // 旧版 REDLINE の束
    if (!c.word) return;
    const spans = []; let plain = '';
    String(c.example || '').split('**').forEach((part, i) => { if (i % 2) spans.push([plain.length, plain.length + part.length]); plain += part; });
    const exJa = String(c.translation || '').replace(/\*\*/g, '');
    push({
      k: 'd' + hash(c.word + '|' + (c.meaning || '')), type: 'phrase', en: c.word, ja: c.meaning || '', note: c.memo || '',
      ...(plain && exJa ? { exEn: plain, exJa } : {}), ctx: plain && spans.length ? { en: plain, ja: exJa, spans } : null,
      blank: usableSpans(plain, spans), say: typable(c.word), src: { id: 'deck' + d.id, title: d.name, book: '旧版：' + d.name, date: '' },
    });
  }));

  my.filter((m) => !m.del).forEach((m) => push({
    k: m.k, type: 'phrase', en: m.en, ja: m.ja, ...(m.exEn && m.exJa ? { exEn: m.exEn, exJa: m.exJa } : {}),
    ctx: null, blank: null, say: typable(m.en), src: { id: 'my', title: '自分で追加', book: '自分で追加', date: '' }, mine: true,
  }));
  return items;
}

const firstSentence = (t) => (t.match(/^.*?[a-z0-9]{3}["')]*[.?!]["']?(?=\s|$)/) || [t])[0];
export function buildTalks(catalog = [], concepts) {
  if (!concepts) return [];
  const by = new Map(catalog.map((e) => [e.id, e])), out = [];
  Object.entries(concepts.sum || {}).forEach(([id, s]) => {
    const e = by.get(id);
    if (e) out.push({ k: 'm' + hash(id), type: 'sum', ids: [id], title: e.title, cues: s.k, points: s.p, model: s.m, gist: s.g || firstSentence(s.m), cores: coresOf({ c: s.c, points: s.p, model: s.m, cues: s.k }), src: { title: e.title, book: bookOf(e), date: e.date || '' } });
  });
  (concepts.q || []).forEach((q) => {
    const e = by.get(q.ids[0]), z = by.get(q.ids[q.ids.length - 1]);
    if (e) out.push({ k: 'q' + q.id, type: 'q', ids: q.ids, kind: q.type, q: q.q, qJa: q.j, points: q.p, model: q.a, cores: coresOf({ c: q.c, points: q.p, model: q.a }), src: { title: e.title.replace(/（.*$/, '') + (z && z !== e && z.page ? ` 〜 p.${z.page}` : ''), book: bookOf(e), date: e.date || '' } });
  });
  return out;
}

/* ---------- 文を英語で言うための手がかり ---------- */
/** 英文を、語順の手がかりと同じ区切りに分ける。区切りの位置（cut）が教材にない文は null */
export function segments(it) {
  if (it.chunks.length < 2 || it.cut.length !== it.chunks.length - 1) return null;
  const e = [0, ...it.cut, it.en.length];
  return it.chunks.map((ja, i) => ({ ja, a: e[i], b: e[i + 1], en: it.en.slice(e[i], e[i + 1]).trim() }));
}
/** （ ）つきの英文。使う語句のところを空ける。戻り値は区切りごとの [文字, 空所か] の並び */
export function gapped(it) {
  const parts = segments(it) || [{ a: 0, b: it.en.length }];
  let holes = it.keys.flatMap((k) => k.at);
  if (!holes.length) holes = parts.flatMap(({ a, b }) => {      // 語句の情報がない文は、区切りごとにいちばん長い語を空ける
    const w = [...it.en.slice(a, b).matchAll(/[A-Za-z]+(?:[-'’][A-Za-z]+)*/g)].sort((x, y) => y[0].length - x[0].length)[0];
    return w && w[0].length > 3 ? [[a + w.index, a + w.index + w[0].length]] : [];
  });
  holes = [...holes].sort((x, y) => x[0] - y[0]);
  return parts.map(({ a, b }) => {
    const out = []; let at = a;
    holes.forEach(([x, y]) => { const s = Math.max(x, at), e = Math.min(y, b); if (e <= s) return; if (s > at) out.push([it.en.slice(at, s), false]); out.push([it.en.slice(s, e), true]); at = e; });
    if (at < b) out.push([it.en.slice(at, b), false]);
    return out;
  });
}

/* ---------- 出題の形 ---------- */
export const FORMATS = {
  cloze: '原文の穴を埋める', recall: '英語で言う', compose: '英語にする', listen: '聞き取る',
  own: '自分の文で使う', rebuild: '原文を組み立てる', talk: '話す', card: '一問一答', read: '読解', hear: '聞いて答える', dict: 'ディクテーション',
};
export function formatsOf(it) {
  if (it.type === 'sentence') return it.n >= 5 && it.n <= 24 && !badForm(it.en) ? ['rebuild', ...(it.n <= 16 ? ['listen'] : [])] : [];
  const f = [];
  if (it.blank) f.push('cloze'); else if (it.say) f.push('recall');
  if (it.exEn) f.push('compose');
  if (it.voiced || (it.exEn && wordCount(it.exEn) <= 14)) f.push('listen');   // 朗読のある語句は、本文の文を聞いて空所を埋める
  f.push('own');
  return f;
}
export const formatFor = (it, rec, only, mute = false) => {              // 音なしのときは、聞き取りを飛ばす
  const f = formatsOf(it).filter((x) => !(mute && x === 'listen'));
  if (only) return f.includes(only) ? only : null;
  return f.length ? f[((rec && rec.n) || 0) % f.length] : null;       // 正解するたびに次の形へ進む
};
export const answerOf = (it, fmt) =>
  fmt === 'cloze' ? it.blank.map(([a, b]) => it.ctx.en.slice(a, b)).join(' ')
    : fmt === 'recall' ? it.say
      : fmt === 'compose' ? it.exEn
        : fmt === 'listen' ? (it.type === 'sentence' ? it.en : it.voiced ? it.blank.map(([a, b]) => it.ctx.en.slice(a, b)).join(' ') : it.exEn)
          : fmt === 'rebuild' ? it.en : '';

/** 聞き取りで流す英文 */
export const heardOf = (it) => (it.type === 'sentence' ? it.en : it.voiced ? it.ctx.en : it.exEn);

/** レッドライン（この秒数までに答える）。pace が小さいほど厳しい */
export function lineFor(it, fmt, style, pace = 1) {
  const ans = answerOf(it, fmt), w = wordCount(ans);
  const out = style === 'type' ? ans.length * 0.25 : w * 0.45;
  const base = fmt === 'cloze' ? wordCount(it.ctx.en) / 3.5 + 3 + out
    : fmt === 'recall' ? 3 + out
      : fmt === 'compose' ? 4 + w * 0.8 + out
        : fmt === 'listen' ? 2 + wordCount(heardOf(it)) / 2.6 + out
          : fmt === 'rebuild' ? 4 + it.ja.length / 9 + w * 0.6 + out
            : style === 'type' ? 40 : 20;
  return Math.max(4, base * pace);
}

/* ---------- 採点 ---------- */
const SHORT = { "i'm": 'i am', "it's": 'it is', "that's": 'that is', "he's": 'he is', "she's": 'she is', "you're": 'you are', "we're": 'we are', "they're": 'they are', "can't": 'cannot', "won't": 'will not', "i've": 'i have', "you've": 'you have', "we've": 'we have', "they've": 'they have', "i'll": 'i will', "you'll": 'you will', "we'll": 'we will', "they'll": 'they will', "he'll": 'he will', "she'll": 'she will', "it'll": 'it will', "there's": 'there is', "let's": 'let us', "what's": 'what is', "who's": 'who is' };
const clean = (w) => w.toLowerCase().replace(/[’‘ʼ]/g, "'").replace(/^[^a-z0-9$%&]+|[^a-z0-9$%&]+$/g, '');
export const words = (s) => (s || '').replace(/[-‐‑–—/]/g, ' ').split(/\s+/).map((raw) => ({ raw, n: clean(raw) })).filter((w) => w.n);
const flat = (s) => words(s).map((w) => SHORT[w.n] || w.n.replace(/n't$/, ' not')).join(' ');
export const sameText = (a, b) => !!flat(a) && flat(a) === flat(b);

/** 赤ペン用の差分。same＝合っている／sub＝書き直し／del＝余分／ins＝抜け */
export function markup(user, model) {
  const a = words(user), b = words(model), m = a.length, n = b.length;
  const L = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) L[i][j] = a[i].n === b[j].n ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = []; let i = 0, j = 0, del = [], ins = [];
  const flush = () => {
    const k = Math.min(del.length, ins.length);
    if (k) out.push({ t: 'sub', a: del.join(' '), b: ins.join(' ') });
    else if (del.length) out.push({ t: 'del', a: del.join(' ') });
    else if (ins.length) out.push({ t: 'ins', b: ins.join(' ') });
    del = []; ins = [];
  };
  while (i < m || j < n) {
    if (i < m && j < n && a[i].n === b[j].n) { flush(); out.push({ t: 'same', a: a[i].raw }); i++; j++; }
    else if (j >= n || (i < m && L[i + 1][j] >= L[i][j + 1])) del.push(a[i++].raw);
    else ins.push(b[j++].raw);
  }
  flush();
  return out;
}

/* ---------- 復習間隔 ----------
   n 正解した回数 / i 間隔(日) / e 伸び率 / d 次に出す日 / l 間違えた回数 / t 最後に答えた時刻
   w 自信ありで間違えた / s 今日やりたい / x 出さない / o 自分で書いた文 / r 最後の秒数                       */
export function grade(rec, { ok, sure, fast, sec, own }, now = Date.now()) {
  const day = dayOf(now), r = { n: 0, i: 0, e: 2.3, l: 0, ...rec };
  const first = !rec || (!rec.n && !rec.l), sameDay = rec && rec.t && dayOf(rec.t) === day;
  const good = ok && sure && fast, early = !first && r.d > day && r.i > 1;   // 予定日より前の自主練習で正解しても、次の予定は動かさない
  if (!ok) {
    r.l++; r.i = 1; r.e = Math.max(1.3, r.e - 0.2);
    if (sure) r.w = 1;
  } else {
    if (early) { r.n++; if (sure) delete r.w; r.t = now; r.r = Math.round(sec * 10) / 10; if (own) r.o = own; delete r.s; return r; }
    if (first) r.i = good ? 14 : 1;                                  // 迷わず即答できた語句は、もう身についている
    else if (sameDay && r.i <= 1) r.i = good && !rec.l ? 3 : 1;        // その日のうちの出し直し
    else r.i = good ? Math.max(4, Math.round(r.i * r.e)) : Math.max(2, Math.round(r.i * 1.3));
    r.i = Math.min(365, r.i);
    r.e = Math.min(2.8, Math.max(1.3, r.e + (good ? 0.03 : -0.05)));
    r.n++;
    if (sure) delete r.w;
  }
  const fuzz = r.i >= 7 ? Math.round((Math.random() - 0.5) * r.i * 0.2) : 0;
  r.d = day + r.i + fuzz; r.t = now; r.r = Math.round(sec * 10) / 10;
  delete r.s;
  if (own) r.o = own;
  return r;
}
export const isDue = (rec, day = dayOf()) => !!rec && !rec.x && (!!rec.s || (rec.d != null && rec.d <= day));
export const isWeak = (rec) => !!rec && !rec.x && (!!rec.w || (rec.l >= 2 && rec.i < 10));
export const isFresh = (rec) => !rec || (rec.d == null && !rec.x && !rec.s);

/* ---------- 一問一答 ----------
   記録は「語句の目印＋向き」ごとに持つ。間隔の決め方は、Mac のハブの想起テストと同じ                         */
export const CARD_MODES = { pe: '語句 英→日', pj: '語句 日→英', se: '文 英→日', sj: '文 日→英' };
export const cardsOf = (items, mode) =>
  items.filter((it) => (mode[0] === 'p' ? it.type === 'phrase' : it.type === 'sentence') && !(mode === 'sj' && badForm(it.en)))
    .map((it) => ({ it, key: it.k + (mode[1] === 'e' ? ':e' : ':j') }));
export const cardNew = (r) => !r || (!r.n && !r.l);
export const cardDue = (r, day = dayOf()) => !r || r.d == null || r.d <= day;
export const cardWeak = (r) => !!r && !!r.w;
export const PICKS = { due: ['今日の分', cardDue], weak: ['苦手', cardWeak], fresh: ['まだ', cardNew], all: ['すべて', () => true] };

/** g は again（もう一度）/ good（できた）/ easy（余裕）。redo はこの回で一度「もう一度」にしたもの */
export function gradeCard(rec, g, { redo = false } = {}, now = Date.now()) {
  const day = dayOf(now), r = { n: 0, i: 0, e: 2.5, l: 0, ...rec }, early = r.n > 0 && r.d > day;   // 予定日より前の自主練習では、次の予定を動かさない
  if (g === 'again') { r.l++; r.w = 1; r.n = 0; r.i = 0; r.e = Math.max(1.3, r.e - 0.2); r.d = day; }
  else {
    const easy = g === 'easy';
    if (!early) {
      r.n++; if (easy) r.e += 0.15;
      r.i = Math.min(365, Math.max(1, r.n === 1 ? (easy ? 3 : 1) : r.n === 2 ? (easy ? 7 : 3) : Math.round(r.i * r.e * (easy ? 1.4 : 1))));
      r.d = day + r.i;
    }
    if ((easy && !redo) || (!early && r.n >= 3)) delete r.w;
  }
  r.t = now;
  return r;
}

/* ---------- 1回の訓練 ---------- */
/** 総合訓練で選べる形と、出す問題のしぼり方（見出しは PICKS と共通） */
export const DRILL_FORMS = { mix: 'すべての形', compose: '英作だけ', listen: '聞き取りだけ' };
export const DRILL_PICKS = { due: (r) => isDue(r) || isFresh(r), weak: isWeak, fresh: isFresh, all: (r) => !(r && r.x) };

export function createSession({ items, prog, only = null, pick: kind = 'due', muted = () => false }) {
  const day = dayOf(), can = (it) => formatFor(it, prog[it.k], only, muted());
  const pool = items.filter((it) => can(it) && !(prog[it.k] && prog[it.k].x));
  const urgency = (r) => (r.s ? 50 : 0) + (r.w ? 20 : 0) + (day - r.d) / Math.max(1, r.i) + Math.random() * 0.5;
  const due = pool.filter((it) => (kind === 'weak' ? isWeak(prog[it.k]) : kind !== 'fresh' && isDue(prog[it.k], day)))
    .map((it) => [urgency(prog[it.k]), it]).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
  const dates = [...new Set(pool.map((it) => it.src.date))].sort().slice(-14);
  const fresh = kind === 'weak' ? [] : shuffle(pool.filter((it) => isFresh(prog[it.k])));
  const recent = fresh.filter((it) => dates.includes(it.src.date) || it.mine), rest = fresh.filter((it) => !recent.includes(it));
  const back = [], tries = {}; let no = 0, lastF = [], lastSrc = '';
  const ahead = kind === 'all' ? shuffle(pool.filter((it) => prog[it.k] && !isDue(prog[it.k], day) && !isFresh(prog[it.k]))) : [];

  const pick = (list, depth, wantSentence) => {                      // 形と出典が続かないように、先頭付近から選ぶ
    let best = -1, score = -9;
    for (let i = 0; i < Math.min(depth, list.length); i++) {
      const it = list[i], f = can(it);
      const s = (f === lastF[0] ? -2 : 0) + (f === lastF[1] ? -1 : 0) + (it.src.id === lastSrc ? -2 : 0)
        + (wantSentence != null && (it.type === 'sentence') !== wantSentence ? -4 : 0) - i * 0.02;
      if (s > score) { score = s; best = i; }
    }
    return best < 0 ? null : list.splice(best, 1)[0];
  };
  const take = () => {
    const b = back.findIndex((x) => x.at <= no);
    if (b >= 0) return back.splice(b, 1)[0];
    const newEvery = due.length > 60 ? 5 : 3, hasNew = recent.length + rest.length > 0;
    let it = null;
    if (due.length && (!hasNew || no % newEvery !== newEvery - 1)) it = pick(due, 8);
    if (!it && hasNew) {
      const list = recent.length && (Math.random() < 0.6 || !rest.length) ? recent : rest;
      it = pick(list, 40, no % 5 === 4);                              // 新しいものは語句4に文1
    }
    if (!it) it = pick(due, 8) || (back.length ? back.shift() : null) || pick(ahead, 8);
    return it && (it.it ? it : { it });
  };
  return {
    remaining: () => due.length + recent.length + rest.length + back.length + ahead.length,
    next() {
      const x = take();
      if (!x) return null;
      const fmt = (x.fmt === 'listen' && muted() ? null : x.fmt) || can(x.it) || formatFor(x.it, prog[x.it.k], null, muted());
      no++; lastF = [fmt, lastF[0]]; lastSrc = x.it.src.id;
      return { it: x.it, fmt, again: !!x.again, isNew: isFresh(prog[x.it.k]) && !x.again, no };
    },
    /** 間違えた問題は5問後に同じ形で（3回まで）、初めて正解した語句は7問後に次の形で出し直す */
    after(q, res, rec) {
      if (!res.ok) { tries[q.it.k] = (tries[q.it.k] || 0) + 1; if (tries[q.it.k] <= 3) back.push({ it: q.it, fmt: q.fmt, again: true, at: no + 5 }); }
      else if (q.isNew && rec.i <= 1 && !only) back.push({ it: q.it, again: true, at: no + 7 });
    },
  };
}

/* ---------- 記録（日ごと・端末ごと） ---------- */
export function addLog(log, dev, { ok, sure, fast, fmt, sec, judged = true }, now = Date.now()) {
  const day = dayOf(now), d = { ...(log[day] || {}) }, x = { s: 0, c: 0, k: 0, sn: 0, sk: 0, mn: 0, mk: 0, fk: 0, f: {}, ...(d[dev] || {}) };
  x.s = Math.round((x.s + Math.min(sec, 240)) * 10) / 10;
  if (judged) {
    x.c++; if (ok) x.k++; if (ok && fast) x.fk++;
    if (sure === true) { x.sn++; if (ok) x.sk++; } else if (sure === false) { x.mn++; if (ok) x.mk++; }   // 一問一答は自信を聞かないので数えない
    const f = x.f[fmt] || [0, 0]; x.f = { ...x.f, [fmt]: [f[0] + (ok ? 1 : 0), f[1] + 1] };
  }
  return { ...log, [day]: { ...d, [dev]: x } };
}
export function sumLog(log, from, to = Infinity) {
  const t = { s: 0, c: 0, k: 0, sn: 0, sk: 0, mn: 0, mk: 0, fk: 0, f: {} };
  Object.keys(log).forEach((day) => {
    if (+day < from || +day > to) return;
    Object.values(log[day]).forEach((x) => {
      ['s', 'c', 'k', 'sn', 'sk', 'mn', 'mk', 'fk'].forEach((q) => { t[q] += x[q] || 0; });
      Object.entries(x.f || {}).forEach(([f, [a, b]]) => { const y = t.f[f] || [0, 0]; t.f[f] = [y[0] + a, y[1] + b]; });
    });
  });
  return t;
}

/** レッドラインの調整。線の内側で答えられるようになったら3%きつく、苦しければ4%ゆるめる */
export function nextPace(pace, okCount, fastCount) {
  if (okCount < 8) return pace;
  const rate = fastCount / okCount;
  const p = rate >= 0.8 ? pace * 0.97 : rate < 0.5 ? pace * 1.04 : pace;
  return Math.round(Math.min(1.5, Math.max(0.5, p)) * 1000) / 1000;
}

/* ---------- 端末どうしの合流 ---------- */
export const emptyState = () => ({ v: 1, prog: {}, log: {}, my: [], pace: 1, paceT: 0 });
export function mergeState(a, b) {
  if (!a) return b || emptyState();
  if (!b) return a;
  const prog = { ...a.prog };
  Object.entries(b.prog || {}).forEach(([k, r]) => {
    const p = prog[k];
    if (!p) { prog[k] = r; return; }
    const [neu, old] = (r.t || 0) > (p.t || 0) ? [r, p] : [p, r];
    prog[k] = old.o && !neu.o ? { ...neu, o: old.o } : neu;
  });
  const log = { ...a.log };
  Object.entries(b.log || {}).forEach(([day, devs]) => {
    const d = { ...(log[day] || {}) };
    Object.entries(devs).forEach(([dev, x]) => { if (!d[dev] || x.s > d[dev].s) d[dev] = x; });
    log[day] = d;
  });
  const my = new Map((a.my || []).map((m) => [m.k, m]));
  (b.my || []).forEach((m) => { const p = my.get(m.k); if (!p || m.t > p.t) my.set(m.k, m); });
  const newer = (b.paceT || 0) > (a.paceT || 0) ? b : a;
  return { v: 1, prog, log, my: [...my.values()], pace: newer.pace, paceT: newer.paceT };
}
