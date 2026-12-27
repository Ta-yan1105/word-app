// 耳だけ：画面を見ずに使う。日本語→間→英語、または英語→間（シャドーイング）
import { useEffect, useMemo, useRef, useState } from 'react';
import { isDue, isWeak, wordCount } from './engine';
import { speak, hush, keepAwake, canSpeak } from './speech';

const line = (items, prog) => {
  const ok = items.filter((it) => it.exEn && it.exJa && !(prog[it.k] && prog[it.k].x));
  const rank = (it) => { const r = prog[it.k]; return (isWeak(r) ? 3 : isDue(r) ? 2 : r ? 1 : 0) + Math.random() * 1.4; };
  return ok.map((it) => [rank(it), it]).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
};

const jaOf = (it) => it.exJa.replace(/（[^）]*）/g, '');

export default function Drive({ items, state, settings, setSettings, onHeard, onEnd, onClose }) {
  const list = useMemo(() => line(items, state.prog), []);      // eslint-disable-line react-hooks/exhaustive-deps
  const [i, setI] = useState(0), [on, setOn] = useState(false), [step, setStep] = useState('');
  const run = useRef(0), total = useRef({ c: 0, sec: 0 }), conf = useRef(settings);
  conf.current = settings;

  const stop = () => { run.current++; hush(); setOn(false); };
  const play = async (at) => {
    const me = ++run.current, live = () => me === run.current;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    setOn(true);
    for (let n = at; n < list.length && live(); n++) {
      const it = list[n], t0 = Date.now(), s = conf.current, gap = (wordCount(it.exEn) * 420 + 1200) * s.gap;
      const en = () => speak(it.exEn, { rate: s.rate, voice: s.voice, vary: s.vary });
      setI(n); setStep('ask');
      if (s.drive === 'ja') { await speak(jaOf(it), { lang: 'ja' }); if (!live()) return; await wait(gap); if (!live()) return; setStep('answer'); await en(); }
      else { setStep('answer'); await en(); }
      if (!live()) return;
      await wait(s.drive === 'ja' ? gap * 0.6 : gap); if (!live()) return;
      await en(); if (!live()) return;
      await wait(900); if (!live()) return;
      const sec = (Date.now() - t0) / 1000;
      total.current = { c: total.current.c + 1, sec: total.current.sec + sec }; onHeard(sec);
    }
    if (live()) setOn(false);
  };
  useEffect(() => { let off = () => {}, dead = false; keepAwake().then((f) => { if (dead) f(); else off = f; }); return () => { dead = true; off(); run.current++; hush(); }; }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  const close = () => { stop(); if (total.current.c) onEnd({ ...total.current, k: 0, fk: 0 }); onClose(); };
  const it = list[i];
  if (!it || !canSpeak) return <main className="page"><h1>{canSpeak ? '流せる例文がありません' : 'このブラウザでは音声を使えません'}</h1><button className="btn" onClick={onClose}>戻る</button></main>;
  return (
    <main className="drill drive">
      <header><button className="plain" onClick={close}>終わる</button><span className="num">{i + 1} / {list.length}</span></header>
      <section className="ear">
        <p className="cue big">{settings.drive === 'ja' || step === 'answer' ? it.exJa : ''}</p>
        <p className="en big" lang="en">{step === 'answer' ? it.exEn : ''}</p>
      </section>
      <button className="btn solid huge" onClick={() => (on ? stop() : play(i))}>{on ? '止める' : total.current.c || i ? '続ける' : '流す'}</button>
      <div className="two"><button className="btn" onClick={() => play(Math.max(0, i - 1))}>前へ</button><button className="btn" onClick={() => play(Math.min(list.length - 1, i + 1))}>次へ</button></div>
      <fieldset className="pick"><legend>流し方</legend>{[['ja', '日本語を聞いて英語で言う'], ['en', '英語を聞いてまねる']].map(([v, l]) => <label key={v}><input type="radio" name="drive" checked={settings.drive === v} onChange={() => setSettings({ drive: v })} />{l}</label>)}</fieldset>
      <fieldset className="pick"><legend>間の長さ</legend>{[[0.7, '短い'], [1, 'ふつう'], [1.5, '長い']].map(([v, l]) => <label key={v}><input type="radio" name="gap" checked={settings.gap === v} onChange={() => setSettings({ gap: v })} />{l}</label>)}</fieldset>
      <p className="small">画面が消えると音も止まるので、この画面を開いたままにしてください。運転中は、停車しているときに操作してください。</p>
    </main>
  );
}
