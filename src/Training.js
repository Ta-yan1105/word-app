// 総合訓練の入口：本とページ・形・時間を選んで始める
import { useMemo, useState } from 'react';
import { DRILL_FORMS, DRILL_PICKS, PICKS, formatFor } from './engine';
import { labelOf } from './range';
import { Picks, Range, firstPick, inRange, num, restore, useGo } from './PagePicker';
import Drill from './Drill';

const ABOUT = { mix: '空所・英作・聞き取り・組み立てを混ぜて、選んだ時間だけ出します。', compose: '日本語を見て、英文を作ります。', listen: '聞こえた英文を、そのまま再現します。' };

function Setup({ pages, items, state, settings, sel, change, setSettings, onStart, onClose, plan }) {
  const { prog } = state, { form } = sel, { mute, minutes } = settings, [picked, setPicked] = useState((plan && plan.pick) || '');
  const only = form === 'mix' ? null : form;
  const byPage = useMemo(() => { const m = new Map(); items.forEach((it) => { if (!formatFor(it, null, only, mute)) return; if (!m.has(it.src.id)) m.set(it.src.id, []); m.get(it.src.id).push(it); }); return m; }, [items, only, mute]);
  const usable = useMemo(() => pages.filter((p) => byPage.has(p.id)), [pages, byPage]);
  const chosen = useMemo(() => inRange(usable, sel), [usable, sel]);
  const all = useMemo(() => chosen.flatMap((p) => byPage.get(p.id)).filter((it) => DRILL_PICKS.all(prog[it.k])), [chosen, byPage, prog]);
  const n = Object.fromEntries(Object.keys(PICKS).map((k) => [k, all.filter((it) => DRILL_PICKS[k](prog[it.k])).length])), pick = firstPick(picked, n);
  const label = sel.date || sel.book || sel.ids.length ? labelOf(chosen, usable) : 'すべての本';
  useGo(plan, n, pick, () => onStart({ items: all, only, pick, minutes }));
  return (
    <main className="drill setup">
      <header><button className="plain" onClick={onClose}>戻る</button></header>
      <h1>総合訓練</h1>
      <div className="modes line" role="group" aria-label="問題の形">{Object.entries(DRILL_FORMS).filter(([k]) => !(mute && k === 'listen')).map(([k, l]) => <button key={k} aria-pressed={form === k} onClick={() => change({ form: k })}>{l}</button>)}</div>
      <p className="small lead3">{mute && form === 'mix' ? ABOUT.mix.replace('・聞き取り', '') : ABOUT[form]}</p>
      <section className="volume">
        <h2>時間</h2>
        <div className="modes line" role="group" aria-label="時間">{[5, 10, 20].map((m) => <button key={m} aria-pressed={minutes === m} onClick={() => setSettings({ minutes: m })}>{m}分</button>)}</div>
      </section>
      <div className="cols">
        <section><h2>範囲</h2><Range pages={usable} count={(id) => `${byPage.get(id).length}問`} sel={sel} change={change} /></section>
        <section><h2>出す問題</h2><Picks n={n} pick={pick} onPick={setPicked} label="出す問題" /></section>
      </div>
      <div className="dock">
        <p>{label}{all.length > 0 && `　${num(all.length)}問のうち${num(all.filter((it) => (prog[it.k] || {}).n > 0).length)}問が学習ずみ`}</p>
        <button className="btn solid" disabled={!n[pick]} onClick={() => onStart({ items: all, only, pick, minutes })}>{n[pick] ? `${minutes}分で始める` : '出す問題がありません'}</button>
      </div>
    </main>
  );
}

export default function Training({ pages, items, state, settings, setSettings, onAnswer, onEnd, onClose, plan }) {
  const [run, setRun] = useState(null);
  const sel = useMemo(() => { const r = restore(settings.drill, pages); return { ...r, form: DRILL_FORMS[r.form] && !(settings.mute && r.form === 'listen') ? r.form : 'mix' }; }, [settings.drill, settings.mute, pages]);
  const start = (o) => { setRun({ ...o, id: Date.now() }); window.scrollTo(0, 0); }, back = () => { setRun(null); window.scrollTo(0, 0); };
  if (run) return <Drill key={run.id} items={run.items} opts={run} {...{ state, settings, setSettings, onAnswer, onEnd, onClose }} onSetup={back} onAgain={() => start({ ...run, minutes: 5 })} />;
  return <Setup {...{ pages, items, state, settings, setSettings, sel, onClose, plan }} change={(x) => setSettings({ drill: { ...sel, ...x } })} onStart={start} />;
}
