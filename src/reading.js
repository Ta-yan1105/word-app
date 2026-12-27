// 読解：1ページ分の本文から、内容の問いと穴埋めを組み立てる
import { bookOf, hash, sameText, wordCount } from './engine';

export const READ_MODES = { c: '内容の問い', b: '穴埋め' };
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
export const countOf = (p, mode, vol) => { if (mode === 'c') return p.mc.length + Math.min(1, p.open.length); const n = blanksOf(p, vol); return n >= 3 ? n : 0; };
export const readKey = (p, mode) => `r${hash(p.id)}:${mode}`;

/* ---------- 自分の言葉で答える問い ---------- */
/** このページで読み終わる問いを先に選ぶ（まだ読んでいないページを問わないように）。何問かあれば、毎回変える */
export const pickOpen = (p) => { const last = p.open.filter((q) => q.ids[q.ids.length - 1] === p.id), a = last.length ? last : p.open; return a[Math.floor(Math.random() * a.length)]; };
export const pageName = (p) => p.title.replace(/（.*$/, '');
/** 要点 i の根拠を、ページごとの文にして返す。q.b は要点ごとの [ページの id, 文の番号…] の並び */
export const proofOf = (q, i, p, by) => ((q.b && q.b[i]) || []).filter(([id]) => by.has(id)).map(([id, ...n]) => {
  const x = by.get(id), name = pageName(x);
  return { id, here: id === p.id, name: (x.book === p.book && name.startsWith(p.book) && name.slice(p.book.length).trim()) || name, sents: n.filter((k) => x.sents[k]).map((k) => ({ i: k, ...x.sents[k] })) };
});

/* ---------- 穴埋め ---------- */
/** 穴の量：何語に1か所抜くか */
export const VOLUMES = { 1: ['少なめ', 50], 2: ['ふつう', 25], 3: ['多め', 15], 4: ['最大', 8] };
const GROUP = 6;                                               // 語群は、空所6か所ぶんずつ出す
const distinct = (p) => p.spans.filter((x, i, all) => all.findIndex((y) => sameText(x.ans, y.ans)) === i);
const blanksOf = (p, vol) => { const n = Math.max(3, Math.round(p.words / (VOLUMES[vol] || VOLUMES[2])[1])); return p.drill ? Math.min(n, distinct(p).length) : n; };

/* 重要語句だけでは足りない分は、本文のほかの語を抜く。同じ組の語は入れ替わっても通じやすいので、1つの語群に1つまでにする */
const list = (o) => Object.fromEntries(Object.entries(o).flatMap(([c, t]) => t.split(' ').map((w) => [w, c])));
const FLOW = list({
  sub: 'although though while whereas because since if unless when once until whether', adv: 'however therefore thus instead moreover nevertheless nonetheless otherwise consequently hence', co: 'but yet nor',
  rel: 'who whom whose which where how why what', pair: 'both either neither rather',
  prep: 'without through between against within beyond despite during across among toward towards throughout upon behind in on at for from with by into about over under',
});
const EASY = new Set('in on at for from with by into about over under who what'.split(' '));
const OPPOSITE = { because: 'although', since: 'although', although: 'because', though: 'because', whereas: 'because', if: 'unless', unless: 'because', however: 'therefore', nevertheless: 'therefore', nonetheless: 'therefore', therefore: 'however', thus: 'however', consequently: 'however', hence: 'however', instead: 'therefore', moreover: 'instead', but: 'because', yet: 'because', both: 'neither', neither: 'both', either: 'both', without: 'through', despite: 'through', during: 'despite', against: 'within', between: 'despite', beyond: 'during' };
const PLAIN = new Set('about above after again almost along already always another anyone anything around asked became become becomes been before being below called cannot comes could doing during either enough every everyone everything first found getting given gives going great having itself known later least likely little makes making maybe means might myself never nothing often other others ought indeed inside ourselves perhaps place quite really right second seems shall should shown since something sometimes start still taken takes their theirs themselves there these thing things think third those three times today together twelve twenty thirty forty fifty hundred seven eight under until using usually wants where which while whole within would years yourself'.split(' '));
const LEAD = list({ d: 'a an the this that these those his her their its our your my each every some any no', v: 'to can could will would should may might must cannot do does did not', p: 'of in on at for from with by into about over under between through without as than' });
const tokens = (en) => [...en.matchAll(/[A-Za-z]+(?:[-'’][A-Za-z]+)*/g)].map((m) => ({ a: m.index, b: m.index + m[0].length, t: m[0] }));
const kindOf = (t, prev) => FLOW[t] || `${LEAD[prev] || 'o'}:${(t.match(/(ing|ed|ly|s)$/) || [''])[0]}`;
const starts = (en, a) => !/[A-Za-z0-9]/.test(en.slice(0, a));

const seen = new WeakMap();                                    // 語ごとの、出てくるページの数（人名や外国語を抜かないため）
const pagesWith = (all) => {
  if (!seen.has(all)) { const n = {}; all.forEach((p) => new Set(p.sents.flatMap((s) => tokens(s.en).map((x) => x.t))).forEach((w) => { n[w] = (n[w] || 0) + 1; })); seen.set(all, n); }
  return seen.get(all);
};
function spares(p, all) {
  if (p.drill) return [];
  const n = pagesWith(all), out = [];
  p.sents.forEach(({ en }, s) => {
    if (marked(en)) return;
    tokens(en).forEach(({ a, b, t }, i, ts) => {
      const w = t.toLowerCase(), flow = FLOW[w], prev = i ? ts[i - 1].t.toLowerCase() : '';
      if (flow ? t !== w && !starts(en, a) : t !== w || t.length < 5 || PLAIN.has(w) || /['’]/.test(t) || (n[w] || 0) < 2) return;
      out.push({ s, a, b, ans: t, en: w, kind: kindOf(w, prev), rank: Math.random() + (flow ? (EASY.has(w) ? 0 : 0.5) : n[w] <= 12 ? 0.4 : 0.1) });
    });
  });
  return out;
}
const shape = (t) => `${Math.min(3, wordCount(t))}${(t.match(/(ing|ed|ly|s)\b/) || [''])[0]}`;
const split = (a) => { const n = Math.ceil(a.length / GROUP); return Array.from({ length: n }, (_, i) => a.slice(Math.round((i * a.length) / n), Math.round(((i + 1) * a.length) / n))); };

/** 穴の場所は毎回変える。重要語句（苦手と、まだ「できた」になっていないものが先）→ ほかの語 の順に、本文全体に散らす。
 *  返す groups は、空所6か所までの組ごとの語群。word は語群に出す形（文頭の語は小文字にして、手がかりにしない） */
export function makeCloze(p, all, prog, vol = 2) {
  const want = blanksOf(p, vol), need = (x) => { const r = prog[x.key + ':j'], q = prog[x.key]; return ((r && r.w) || (q && q.w) ? 3 : 0) + (r && r.n ? 0 : 1) + Math.random() * 1.5; };
  const size = p.sents.map((s) => Math.max(1, wordCount(s.en))), order = (a, b) => a.s - b.s || a.a - b.a;
  const known = distinct(p).map((x) => ({ ...x, n: need(x) })).sort((a, b) => b.n - a.n).map((x) => {
    const en = p.sents[x.s].en, ts = tokens(en), i = ts.findIndex((t) => t.a === x.a); return { ...x, kind: wordCount(x.ans) === 1 ? kindOf(x.ans.toLowerCase(), i > 0 ? ts[i - 1].t.toLowerCase() : '') : '' };
  });
  let got = [], rest = spares(p, all);
  const free = (x) => got.every((y) => (y.s !== x.s || wordCount(p.sents[x.s].en.slice(Math.min(x.b, y.b), Math.max(x.a, y.a))) >= 2) && !sameText(x.ans, y.ans));
  const load = (s) => got.filter((y) => y.s === s).length / size[s];
  known.forEach((x) => { if (got.length < want && !got.some((y) => y.s === x.s)) got.push(x); });
  known.forEach((x) => { if (got.length < want && !got.includes(x) && free(x)) got.push(x); });
  const fill = () => { while (got.length < want) { const x = rest.filter(free).sort((a, b) => load(a.s) * 20 - a.rank - load(b.s) * 20 + b.rank)[0]; if (!x) break; got.push(x); } got.sort(order); };
  const clash = () => split(got).flatMap((g) => g.filter((x) => !x.key && g.some((y) => y !== x && y.kind === x.kind && (y.key || y.rank > x.rank || (y.rank === x.rank && order(y, x) < 0)))));
  fill();
  for (let k = 0; ; k++) { const bad = new Set(clash()); if (!bad.size) break; got = got.filter((x) => !bad.has(x)); rest = rest.filter((x) => !bad.has(x)); if (k < 12) fill(); }

  const blanks = got.map((x) => { const top = starts(p.sents[x.s].en, x.a) && /^[a-z]/.test(x.en); return { ...x, top, word: top ? x.ans[0].toLowerCase() + x.ans.slice(1) : x.ans }; });
  const here = p.sents.map((s) => s.en).join(' ').toLowerCase(), used = new Set();
  const far = [...shuffle(all.filter((o) => o.id !== p.id && o.book === p.book)), ...shuffle(all.filter((o) => o.book !== p.book))].slice(0, 40).flatMap((o) => shuffle([...o.spans])).filter((x) => /^[a-z]/.test(x.ans) && !here.includes(x.ans.toLowerCase()));
  let from = 0;
  const groups = split(blanks).map((g) => {
    const extra = [], add = (w) => { if (w && extra.length < 2 && !used.has(w) && !g.some((x) => sameText(x.word, w))) { used.add(w); extra.push(w); } };
    add(g.map((x) => OPPOSITE[x.word]).find((w) => w && !g.some((x) => x.kind === FLOW[w] && OPPOSITE[x.word] !== w)));   // つなぎの語には、逆の働きの語を1つまぎれさせる
    shuffle([...g]).forEach((x) => add((far.find((f) => shape(f.ans) === shape(x.word) && !used.has(f.ans)) || {}).ans));
    const r = { from, to: from + g.length, bank: shuffle([...g.map((x) => x.word), ...extra]) }; from = r.to; return r;
  });
  return { blanks, groups };
}

/* ---------- 四択 ---------- */
/** concepts.js では正解を先頭に書いてあるので、出すときに混ぜる。s は根拠の文の番号（0 から） */
export const makeChoice = (m) => { const o = shuffle(m.o.map((t, i) => ({ t, ok: i === 0 }))); return { q: m.q, options: o, why: m.w, from: m.s || [] }; };
