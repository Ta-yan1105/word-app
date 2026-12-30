// ハブからの入口と、書庫で決めた条件の受け取り
//   #cards=ページの id            … 一問一答を、そのページを選んだ状態で開く（分析ページの「問題を解く」）
//   #cards=id,id&mode=pj&pick=weak&go=1 … ページと条件を決めて始める（ハブの書庫の「問題の設定」）
//   #cards=*&book=本の名前&…       … その本すべて
// 種類は cards（一問一答）・read（読解）・hear（聞き取り）・talk（話す）・drill（総合訓練）。形を変えるときは、ハブの index.html の dockLink も直す
import { CARD_MODES, DRILL_FORMS, PICKS } from './engine';
import { FILLS, HEAR_MODES } from './hearing';
import { SPEEDS } from './narration';
import { READ_MODES, VOLUMES, countOf } from './reading';
import { TALK_MODES } from './talks';

export const SEL = { cards: 'card', read: 'read', drill: 'drill', hear: 'hear', talk: 'talk' };   // 種類ごとの、設定の中の「前回の範囲」の名前
const yes = { 1: true, 0: false }, of = (list) => (v) => (list.includes(+v) ? +v : undefined), key = (o) => (v) => (o[v] ? v : undefined), flag = (v) => yes[v];
/** 受け取れる条件。sel は種類ごとの設定、all は全体の設定に入る。書いていない条件・知らない値は無視する */
const TAKES = {
  cards: { sel: { mode: key(CARD_MODES), mix: flag }, all: { pen: flag } },
  read: { sel: { mode: key(READ_MODES), vol: (v) => (VOLUMES[v] ? +v : undefined) }, all: {} },
  hear: { sel: { mode: key(HEAR_MODES), first: flag, fill: key(FILLS), size: of([5, 10, 0]) }, all: { nrate: of(SPEEDS) } },
  talk: { sel: { what: key(TALK_MODES) }, all: { rec: key({ none: 1, audio: 1, text: 1 }) } },
  drill: { sel: { form: key(DRILL_FORMS) }, all: { minutes: of([5, 10, 20]) } },
};

export const parseLink = (hash) => {
  const m = /^#(cards|read|drill|hear|talk)=([^&]+)(?:&(.*))?$/.exec(hash || ''); if (!m) return null;
  try {
    const set = Object.fromEntries((m[3] || '').split('&').filter(Boolean).map((x) => { const i = x.indexOf('='); return [x.slice(0, i), decodeURIComponent(x.slice(i + 1))]; })), { book = '', go, ...rest } = set;
    return { kind: m[1], ids: m[2] === '*' ? [] : m[2].split(',').map(decodeURIComponent), book, set: rest, go: go === '1' };
  } catch (e) { return null; }
};

/** 行き先の範囲と条件を、設定に書く形で返す。読み込んである教材にないページがあれば null */
export function linkSettings({ kind, ids, book = '', set = {} }, { pages, passages, settings }) {
  const list = ids.map((id) => pages.find((p) => p.id === id));
  if (list.length ? list.some((p) => !p) : !pages.some((p) => p.book === book)) return null;
  const name = SEL[kind], one = new Set(list.map((p) => p.book)).size === 1, sel = { ...settings[name], date: '', book: list.length ? (one ? list[0].book : '') : book, ids }, all = {};
  Object.entries(TAKES[kind].sel).forEach(([k, f]) => { const v = f(set[k]); if (v !== undefined) sel[k] = v; });
  Object.entries(TAKES[kind].all).forEach(([k, f]) => { const v = f(set[k]); if (v !== undefined) all[k] = v; });
  if (kind === 'read') {                                       // 選んでいた種類の問題がこの範囲になければ、もう一方を出す
    const inside = new Set((list.length ? list : pages.filter((p) => p.book === book)).map((p) => p.id)), has = (m) => passages.some((x) => inside.has(x.id) && countOf(x, m, 1) > 0), other = sel.mode === 'c' ? 'b' : 'c';
    if (!has(sel.mode) && has(other)) sel.mode = other;
  }
  return { [name]: sel, ...all };
}

/** 選ぶ画面を飛ばして始めるか。別のタブから来たときは、開いたとたんに音や時計が動くもの（総合訓練・ディクテーション）は、始めるボタンを押してもらう */
export const planOf = (link, patch) => ({ pick: PICKS[(link.set || {}).pick] ? link.set.pick : '', go: !!link.go && (!!link.here || !(link.kind === 'drill' || (link.kind === 'hear' && patch.hear.mode === 'd'))) });
