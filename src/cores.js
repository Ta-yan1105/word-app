// 話すの段階ヒント：必ず言う文（コアの文）を、手がかりの語・骨組み・つなぎに分ける（画面に依存しない）
//   ハブの concepts.js の c … "文" / "[However,] 文"（外しても文になるつなぎ）/ "{The second is} 文"（文の一部なので外せない出だし）
const FUNC = new Set(('a an the this that these those my your his her its our their one some any no not and or but so as than if when while because since although though until before after '
  + 'of to in on at for from with by into onto about over under between through during without within against toward like up out off back down away '
  + 'i we you he she it they me us him them who whom whose which what where how why there here '
  + 'is are was were be been being am do does did has have had can could will would may might must should '
  + 'more most less very too also even only just then now all both each every other another such same many much few').split(' '));
const WORD = /[A-Za-zÀ-ÿ0-9]+(?:[-'’.,][A-Za-zÀ-ÿ0-9]+)*/g;
const upper = (s) => s.replace(/[a-zà-ÿ]/, (c, i) => (/^["“‘'(]*$/.test(s.slice(0, i)) ? c.toUpperCase() : c));
/** 活用の違いをそろえる（studied / studies / studying → stud） */
const stem = (w) => { const s = w.toLowerCase().replace(/[’']s$/, '').replace(/[’']/g, ''), x = s.replace(/(ing|ies|ied|ed|es|s|y|e|ly)$/, '').replace(/(.)\1$/, '$1'); return x.length < 3 ? s : x; };
const like = (a, b) => a === b || (a.length > 4 && b.length > 4 && (a.startsWith(b) || b.startsWith(a)));
const wordsOf = (t) => [...t.matchAll(WORD)].flatMap((m) => {            // one-year のような語は、ハイフンでも分けて探す
  let at = m.index; return m[0].split('-').map((w) => { const x = { a: at, b: at + w.length, s: stem(w), w }; at += w.length + 1; return x; }); });

/** 英文の中で、手がかりの語が使われている所を探す。戻り値は { used: 使った手がかり, spans: 文字の位置 } */
export function cuesIn(en, cues) {
  const T = wordsOf(en), used = [], spans = [];
  (cues || []).forEach((cue) => {
    const all = wordsOf(cue), key = all.filter((x) => !FUNC.has(x.w.toLowerCase())), need = key.length * 2 > all.length - 1 ? key : all, hit = [];   // now it is the taxi のように短い語ばかりの手がかりは、全部の語で見分ける
    need.forEach((k) => { const i = T.findIndex((t, j) => !hit.includes(j) && like(t.s, k.s) && (!hit.length || Math.abs(j - hit[0]) <= all.length + 4)); if (i >= 0) hit.push(i); });
    if (!hit.length || hit.length < Math.ceil(need.length * 0.6)) return;
    hit.sort((a, b) => a - b); if (need === all && hit[hit.length - 1] - hit[0] > all.length) return;
    used.push([T[hit[0]].a, cue]);
    hit.forEach((i, n) => { const prev = hit[n - 1]; if (n && T.slice(prev + 1, i).every((t) => FUNC.has(t.w.toLowerCase())) && !/[,;:.?!]/.test(en.slice(T[prev].b, T[i].a))) spans[spans.length - 1][1] = T[i].b; else spans.push([T[i].a, T[i].b]); });
  });
  const out = []; spans.sort((x, y) => x[0] - y[0]).forEach(([a, b]) => { const l = out[out.length - 1]; if (l && a <= l[1] + 1) l[1] = Math.max(l[1], b); else out.push([a, b]); });
  return { used: used.sort((a, b) => a[0] - b[0]).map((x) => x[1]), spans: out };
}

const content = (en) => wordsOf(en).filter((x) => !FUNC.has(x.w.toLowerCase()) && x.w.length > 2);
/** 手がかりの語がない文では、意味の重い語を2つ選んで手がかりにする */
const ownCues = (en) => content(en).sort((a, b) => b.w.length - a.w.length || a.a - b.a).filter((x, i, L) => L.findIndex((y) => y.s === x.s) === i).slice(0, 2).sort((a, b) => a.a - b.a).map((x) => x.w);

/** 文の骨組み。手がかりの語とつなぎの語は見せ、残りの内容語は頭文字だけにする。戻り値は [文字, 種類] の並び（cue・hole・''） */
export function frameOf(en, spans, lead = '') {
  const inside = (x, S) => S.some(([a, b]) => x.a >= a && x.b <= b);
  let holes = content(en).filter((x) => x.a >= lead.length && !inside(x, spans)), cue = spans;
  if (!holes.length) { const big = content(en).filter((x) => x.a >= lead.length).sort((a, b) => b.w.length - a.w.length)[0]; if (big) { holes = [big]; cue = spans.flatMap(([a, b]) => (big.a >= a && big.b <= b ? [[a, big.a], [big.b, b]] : [[a, b]])).filter(([a, b]) => b > a); } }
  const marks = [...holes.map((x) => [x.a, x.b, 'hole']), ...cue.map(([a, b]) => [a, b, 'cue'])].sort((x, y) => x[0] - y[0]), out = [];
  let at = 0; marks.forEach(([a, b, k]) => { if (a > at) out.push([en.slice(at, a), '']); out.push([en.slice(a, b), k]); at = b; });
  if (at < en.length) out.push([en.slice(at), '']);
  return out;
}

/** 英文を文ごとに分ける（Dr. や U.K. では切らない） */
export const sentencesOf = (t) => String(t || '').replace(/\s+/g, ' ').trim().split(/(?<=[.?!]["”’)]?) (?=["“‘(]?[A-Z0-9])/).reduce((L, s) => { const l = L[L.length - 1]; if (l && /(^|\s)(Dr|Mr|Mrs|Ms|St|vs|p|[A-Z])\.$/.test(l)) L[L.length - 1] = l + ' ' + s; else L.push(s); return L; }, []);

/** 1問ぶんの「必ず言う文」。c がまだない問題は、答えの例を文ごとに分けて代わりにする
    ja 言うこと／link つなぎ（ない文は ''）／lead 外せない出だし／en その文だけで言う形／full つないだ形／cues この文で使う語句／spans en の中での位置 */
export function coresOf({ c, points, model, cues }) {
  const list = c && c.length ? c : sentencesOf(model), same = list.length === points.length;
  return list.map((raw, i) => {
    const m = /^(?:\[([^\]]+)\]|\{([^}]+)\}) ([\s\S]*)$/.exec(raw), link = (m && m[1]) || '', lead = (m && m[2]) || '', body = m ? m[3] : raw;
    const en = lead ? `${lead} ${body}` : link ? upper(body) : raw, hit = cuesIn(en, cues), own = hit.used.length ? null : ownCues(en.slice(lead.length));
    return { ja: same ? points[i] : '', link, lead, en, full: link ? `${link} ${body}` : en, cues: own || hit.used, spans: own ? cuesIn(en, own).spans : hit.spans };
  });
}
/** つないだ文の出だし。つなぎの言葉と、そのあとの2〜3語 */
export const openingOf = (x) => { const head = x.link || x.lead, rest = x.full.slice(head.length).trim().split(' '); return { head, next: rest.slice(0, head ? 2 : 3).join(' ').replace(/[,.;:]$/, '') }; };
