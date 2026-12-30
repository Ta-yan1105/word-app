// 書庫の「問題の設定」：チェックを入れたページで、何を・どの条件で始めるかを決める（ハブの書庫の下の欄と同じ役目）
// 条件は、それぞれの選ぶ画面と同じ所（設定の card・read・hear・talk・drill）に書くので、どちらで変えてもそろう
import { CARD_MODES, DRILL_FORMS, PICKS } from './engine';
import { FILLS, HEAR_MODES } from './hearing';
import { SPEEDS } from './narration';
import { READ_MODES, VOLUMES } from './reading';
import { SEL } from './link';
import { canDictate, canRecord } from './speech';
import { TALK_MODES } from './talks';
import { ASK_MAX, askLink, askText, copyText } from './ask';

export const NAMES = { ask: '4択', cards: '一問一答', read: '読解', hear: '聞き取り', talk: '話す', drill: '総合訓練' };
const list = (o, f = (l) => l) => Object.entries(o).map(([k, l]) => [k, f(l)]);
/** 種類ごとの条件：[名前, 見出し, 選択肢, 出す場合, 全体の設定か]。値の型は選択肢のまま持つ */
const FORMS = {
  ask: [['n', '問いの数', [[3, '3問'], [5, '5問'], [8, '8問']]], ['kind', '問う内容', [['mix', 'まぜて'], ['fact', '内容の確認'], ['idea', '考え方']]], ['lang', '問いの言語', [['en', '英語'], ['ja', '日本語']]]],
  cards: [['mode', '出し方', list(CARD_MODES)], ['mix', '順番', [[true, '混ぜる'], [false, 'ページ順']]], ['pen', '答え方', [[false, '言う・思い出す'], [true, '手書き']], (s) => s.mode[1] === 'j', true]],
  read: [['mode', '問題', list(READ_MODES)], ['vol', '穴の量', list(VOLUMES, (l) => l[0]).map(([k, l]) => [+k, l]), (s) => s.mode === 'b']],
  hear: [['mode', '問題', list(HEAR_MODES)], ['first', '問いを見るとき', [[true, '聞く前'], [false, '聞いたあと']], (s) => s.mode === 'q'], ['fill', '書く所', list(FILLS), (s) => s.mode === 'd'], ['size', '文の数', [[5, '5文'], [10, '10文'], [0, 'すべて']], (s) => s.mode === 'd'], ['nrate', '朗読の速さ', SPEEDS.map((v) => [v, `${v.toFixed(1)}倍`]), null, true]],
  talk: [['what', '問題', list(TALK_MODES)], ['rec', '声の残し方', [['none', '残さない'], ...(canRecord ? [['audio', '録音']] : []), ...(canDictate ? [['text', '文字起こし']] : [])], null, true]],
  drill: [['form', '問題の形', list(DRILL_FORMS)], ['minutes', '時間', [[5, '5分'], [10, '10分'], [20, '20分']], null, true]],
};

/** list: 範囲のページ／whole: チェックがなく、本すべてを範囲にしているか／can: 種類ごとに、出せるページの id */
export default function Plan({ list: pages, whole, book, label, catalog, can, settings, setSettings, onStart, onClear, onClose }) {
  const kinds = Object.keys(NAMES).filter((k) => !(settings.mute && k === 'hear')), kind = kinds.includes(settings.plan.kind) ? settings.plan.kind : 'ask', name = kind === 'ask' ? 'quiz' : SEL[kind], sel = settings[name];
  const put = (k, v, all) => setSettings(all ? { [k]: v } : { [name]: { ...sel, [k]: v } });
  const stop = kind === 'ask' ? (whole || !pages.length ? `4択は、ページにチェックを入れて選びます（2〜4ページが目安・${ASK_MAX}ページまで）。` : !pages.every((p) => can.ask.has(p.id)) ? '歌・生教材は原文を載せていないので、4択を作れません。' : pages.length > ASK_MAX ? `4択は${ASK_MAX}ページまでです（いま${pages.length}ページ）。` : '')
    : !pages.some((p) => can[kind].has(p.id)) ? { read: '読解は、4文以上・80語以上のページだけです。この範囲にはありません。', hear: '朗読のあるページがないか、朗読をまだ読み込んでいません。', talk: 'この範囲には、要約と問いがまだありません。', cards: 'この範囲には、出せる問題がありません。', drill: 'この範囲には、出せる問題がありません。' }[kind] : '';
  const rows = [...FORMS[kind].filter(([, , , when]) => !when || when(sel)), ...(kind === 'ask' ? [] : [['pick', '出すもの', list(PICKS, (l) => l[0])]])];
  const quiz = (e) => { if (stop) { e.preventDefault(); return; } e.currentTarget.href = askLink(pages, sel); copyText(askText(label, pages, catalog)); };
  return (
    <div className="plan">
      <div className="planhead"><p><b>{label}</b><small>{pages.length}ページ</small></p>{!whole && <button className="plain" onClick={onClear}>チェックを外す</button>}<button className="plain" onClick={onClose}>やめる</button></div>
      <div className="plankinds" role="group" aria-label="問題の種類">{kinds.map((k) => <button key={k} aria-pressed={k === kind} onClick={() => setSettings({ plan: { ...settings.plan, kind: k } })}>{NAMES[k]}</button>)}</div>
      <div className="planrows">
        {rows.map(([k, title, options, , all]) => {
          const value = k === 'pick' ? settings.plan.pick : all ? settings[k] : sel[k], at = Math.max(0, options.findIndex(([v]) => v === value));
          return <label key={k}>{title}<select value={at} onChange={(e) => { const v = options[+e.target.value][0]; if (k === 'pick') setSettings({ plan: { ...settings.plan, pick: v } }); else put(k, v, all); }}>{options.map(([v, l], i) => <option key={String(v)} value={i}>{l}</option>)}</select></label>;
        })}
      </div>
      {stop && <p className="small red" role="status">{stop}</p>}
      {kind === 'ask' ? <a className="btn solid" href={askLink(pages, sel)} tabIndex={stop ? -1 : undefined} target="_blank" rel="noopener noreferrer" aria-disabled={!!stop} onClick={quiz}>4択を作る</a>
        : <button className="btn solid" disabled={!!stop} onClick={() => onStart({ kind, ids: whole ? [] : pages.map((p) => p.id), book: whole ? book : '', set: { pick: settings.plan.pick }, go: true, here: true })}>{kind === 'talk' ? '話し始める' : `${NAMES[kind]}を始める`}</button>}
    </div>
  );
}
