// 話す問題の選び方：選んだページから、要約・通しの要約・理解の問いを、読む順に並べる（画面に依存しない）
import { hash } from './engine';

export const TALK_MODES = { all: '要約と問い', sum: '要約だけ', q: '問いだけ' };
const WHOLE = 8;                                               // 通しの要約は、2〜8ページを選んだときだけ

/** list: 選んだページ（読む順）／all: すべてのページ／label: 範囲の呼び名 */
export function talksFor(talks, list, all, what = 'all', label = '') {
  const has = new Set(list.map((p) => p.id)), at = new Map(list.map((p, i) => [p.id, i])), page = new Map(all.map((p) => [p.id, p])), out = [];
  if (what !== 'q') {
    const sums = new Map(talks.filter((t) => t.type === 'sum').map((t) => [t.ids[0], t])), L = list.filter((p) => sums.has(p.id));
    L.forEach((p) => out.push(sums.get(p.id)));
    if (L.length > 1 && L.length <= WHOLE && L.every((p) => p.book === L[0].book && p.badge)) {
      const T = L.map((p) => sums.get(p.id));
      out.push({ k: 'r' + hash(L.map((p) => p.id).join()), type: 'sum', range: true, ids: L.map((p) => p.id), title: `${label || L[0].book} を、一つの流れにして要約`, cues: T.map((t) => t.cues[0]), points: T.map((t, i) => `${L[i].badge}　${t.points[0]}`),
        model: T.map((t, i) => `${L[i].badge}　${t.gist}`).join('\n'), cores: T.map((t, i) => ({ ...t.cores[0], ja: `${L[i].badge}　${t.points[0]}` })), line: Math.min(180, 30 + L.length * 20), src: { title: label, book: L[0].book, date: '' } });
    }
  }
  if (what !== 'sum') {
    // 続いた3ページまでの問いは1ページでも、それより広い問いは半分以上のページが選ばれていれば出す。狭い範囲の問いを先に
    const near = (ids) => { const a = page.get(ids[0]), z = page.get(ids[ids.length - 1]); return ids.length <= 3 && !!a && !!z && Math.abs((z.page || 0) - (a.page || 0)) <= 3; };
    const Q = talks.filter((t) => t.type === 'q'), n = (t) => t.ids.filter((id) => has.has(id)).length, first = (t) => Math.min(...t.ids.filter((id) => has.has(id)).map((id) => at.get(id)));
    let hit = Q.filter((t) => n(t) >= (near(t.ids) ? 1 : t.ids.length / 2));
    if (!hit.length) hit = Q.filter((t) => t.ids.length <= WHOLE && n(t));   // 1つもなければ、そのページを含む問いを出す
    out.push(...hit.sort((a, b) => (a.ids.length > WHOLE) - (b.ids.length > WHOLE) || first(a) - first(b) || a.ids.length - b.ids.length));
  }
  return out;
}
