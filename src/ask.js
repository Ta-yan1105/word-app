// 4択の問い：選んだページを、claude.ai の自分専用ページ「4択で確かめる」に渡して、その場で問いを作らせる
// 問いを作るのは自分の Claude（Pro プランの利用枠）。API キーも追加料金もいらない。このページは持ち主のログインでしか開かない
// アドレスで渡すのはページの通し番号（seq）だけ。向こうに教材がまだ入っていないときのために、英文もコピーしておき、貼り付ければ始まるようにする
export const QUIZ = 'https://claude.ai/artifact/EinNFUGyaJ6e1Eaoc4ewUM';
export const ASK_MAX = 8;

const lines = (e) => (e.cards || []).filter((c) => c.t === 'sentence');
/** 問いを作れるページの id。歌・生教材は原文を載せていないので出さない */
export const askable = (catalog) => new Set((catalog || []).filter((e) => e.kind !== 'material' && e.seq != null && lines(e).length).map((e) => e.id));
export const askLink = (list, { n, kind, lang }, now = Date.now()) => `${QUIZ}#q-${list.map((p) => p.seq).join('-')}-n${n}-${kind}-${lang}-t${now.toString(36)}`;
/** ハブの書庫（index.html の askText・dockLink）と同じ形にする。「4択で確かめる」がこの形を読む */
export function askText(title, list, catalog) {
  const by = new Map((catalog || []).map((e) => [e.id, e]));
  return `【4択】${title}\n` + list.map((p) => `\n■ ${p.badge || p.name}\n` + lines(by.get(p.id)).map((c, i) => `[${i + 1}] ${c.en.replace(/\s+/g, ' ').trim()}`).join('\n')).join('\n');
}
export function copyText(text) {
  const old = () => { const a = document.createElement('textarea'); a.value = text; a.style.cssText = 'position:fixed;top:0;opacity:0'; document.body.append(a); a.select(); try { document.execCommand('copy'); } catch (e) { /* 写せなくても、教材を読み込んであれば始まる */ } a.remove(); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(old); else old();
}
