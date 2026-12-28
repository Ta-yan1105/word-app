// 聞き取り：朗読から、英語の問い（TOEIC の説明文の形）とディクテーションを組み立てる（画面に依存しない）
import { hash, markup, sameText, words } from './engine';

export const HEAR_MODES = { q: '英語の問い', d: 'ディクテーション' };
export const FILLS = { part: '空所だけ', all: '全文', pen: '全文を手書き' };
export const FILL_UNIT = { part: 'か所', all: '語', pen: '文' };      // 結果を数える単位（手書きは自分で採点するので、文の数）
export const hearKey = (id) => `h${hash(id)}:q`;
export const dictKey = (it) => it.k + ':d';

/** ページごとの、流す範囲と問い。聞き取り用の問い（concepts.js の ls）がなければ、読解の四択をページ全体の朗読で出す */
export function buildHears(voiced, concepts) {
  const ls = (concepts && concepts.ls) || {}, mc = (concepts && concepts.mc) || {}, out = new Map();
  voiced.forEach((clips, id) => {
    const l = ls[id], q = l ? l.q : mc[id]; if (!q || !q.length) return;
    const [a, z] = l ? l.r : [0, clips.length - 1]; if (!clips[a] || !clips[z]) return;
    const part = clips.slice(a, z + 1);
    out.set(id, { id, clips: part, first: a, qs: q, sec: Math.round(part.reduce((n, c, i) => n + c.to - c.from + (i && part[i - 1].t === c.t ? Math.min(3, c.from - part[i - 1].to) : 0), 0)) });
  });
  return out;
}

/* ---------- ディクテーション ---------- */
const tokens = (en) => [...en.matchAll(/\S+/g)].map((m) => ({ a: m.index, b: m.index + m[0].length, t: m[0] }));
const bare = (t) => t.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '');
const ABBR = /^(St|Dr|Mr|Mrs|Ms|Jr|[A-Z](\.[A-Z])*)\.,?$/;               // 文の終わりではないピリオド
/** 書けなくて当たり前の、名前と数。先に見せておく */
export function namesIn(en) {
  const out = [], ts = tokens(en);
  ts.forEach(({ t }, i) => {
    const w = bare(t).replace(/['’]s$/, '') + (ABBR.test(t) ? '.' : ''), prev = i ? ts[i - 1].t : '.';
    const name = /^[A-Z]/.test(w) && !/^I(['’]|$)/.test(w) && (ABBR.test(prev) || !/[.?!:—]["”’)]*$/.test(prev)) && !/^[“"‘(]/.test(t);
    if (!(name || /\d/.test(w))) return;
    const last = out[out.length - 1];
    if (last && last.i === i - 1 && /^[A-Z]/.test(w) && !/[,;)]$/.test(prev)) { last.w += ' ' + w; last.i = i; } else out.push({ w, i });
  });
  return [...new Set(out.map((x) => x.w))].filter((w) => !/^[A-Z]\.?$/.test(w));
}
const WEAK = new Set('of to have has had been be that than and as at for from in into it is was were are would could can them him her his their they you your our or but if on by with not an'.split(' '));
/** 空所だけのとき：重要語句と、弱く読まれて聞き落としやすい短い語を抜く */
export function holesOf(it) {
  const { en } = it, ts = tokens(en), n = Math.min(6, Math.max(2, Math.round(ts.length / 6))), used = new Set(), out = [], names = namesIn(en).join(' ').split(' ');
  const put = (i, j) => { for (let k = i - 1; k <= j + 1; k++) if (used.has(k)) return; const a = ts[i].a + ts[i].t.search(/[A-Za-z0-9]/), z = ts[j], b = z.b - (z.t.match(/[^A-Za-z0-9]*$/) || [''])[0].length; for (let k = i; k <= j; k++) used.add(k); out.push([a, b]); };
  const shuffled = (a) => a.map((x) => [Math.random(), x]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
  shuffled(it.keys.flatMap((k) => k.at)).forEach(([a, b]) => {
    const i = ts.findIndex((t) => t.b > a), j = ts.findIndex((t) => t.b >= b);
    if (i >= 0 && j >= i && j - i < 4 && out.length < Math.ceil(n / 2) + 1) put(i, j);
  });
  shuffled(ts.map((t, i) => i).filter((i) => WEAK.has(ts[i].t.toLowerCase()))).forEach((i) => { if (out.length < n) put(i, i); });
  shuffled(ts.map((t, i) => i).filter((i) => /^[a-z]{4,}$/.test(ts[i].t) && !names.includes(ts[i].t))).forEach((i) => { if (out.length < Math.min(n, 2)) put(i, i); });
  return out.sort((x, y) => x[0] - y[0]);
}
export const sameWord = (a, b) => sameText(a, b);
/** 書けた語数 */
export const scoreOf = (given, model) => ({ ok: given ? markup(given, model).filter((x) => x.t === 'same').length : 0, n: words(model).length });
/** 1文の出来：9割で「できた」、聞き直しなしの満点で「余裕」 */
export const gradeOf = (ok, n, extra) => (ok >= n && !extra ? 'easy' : ok >= n * 0.9 ? 'good' : 'again');
