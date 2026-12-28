// ハブの分析ページからの入口。#cards=ページの id で一問一答、#hear= で聞き取り、#read= で読解、#drill= で総合訓練を、そのページだけを選んで開く
import { countOf } from './reading';

const SEL = { cards: 'card', read: 'read', drill: 'drill', hear: 'hear' };   // 種類ごとの、設定の中の「前回の範囲」の名前

export const parseLink = (hash) => {
  const m = /^#(cards|read|drill|hear)=(.+)$/.exec(hash || ''); if (!m) return null;
  try { return { kind: m[1], id: decodeURIComponent(m[2]) }; } catch (e) { return null; }
};

/** 行き先の範囲を設定に書く形で返す。読み込んである教材にないページなら null */
export function linkSettings({ kind, id }, { pages, passages, settings }) {
  const page = pages.find((p) => p.id === id); if (!page) return null;
  const key = SEL[kind], sel = { ...settings[key], date: '', book: page.book, ids: [id] };
  if (kind === 'read') {                                       // 選んでいた種類の問題がこのページになければ、もう一方を出す
    const p = passages.find((x) => x.id === id), has = (m) => p && countOf(p, m, 1) > 0, other = sel.mode === 'c' ? 'b' : 'c';
    if (!has(sel.mode) && has(other)) sel.mode = other;
  }
  return { [key]: sel };
}
