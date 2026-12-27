// 答えの英文を語順の手がかりと同じ区切りで見せて、そのまま音読の練習に使う
import { useEffect, useMemo, useRef, useState } from 'react';
import { segments, wordCount } from './engine';
import { canSpeak, hush, speak } from './speech';
import { Say } from './ui';

const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

export default function Slash({ it, settings, pad }) {
  const segs = useMemo(() => segments(it), [it]);
  const [now, setNow] = useState(-1);                          // いま読んでいる（言おうとしている）区切り
  const [self, setSelf] = useState(false);                     // 英語を隠して、日本語だけを見て言う
  const [seen, setSeen] = useState(() => new Set());
  const run = useRef(0), box = useRef(null);
  const sound = canSpeak && !settings.mute, voice = { rate: settings.rate, voice: settings.voice };

  useEffect(() => { const r = run; return () => { r.current++; }; }, []);
  useEffect(() => { const el = now >= 0 && box.current && box.current.children[now]; if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [now]);

  const stop = () => { run.current++; hush(); setNow(-1); setSelf(false); };
  /** 1区切り読む → まねる間をとる → 次へ。音なしのときは、自分で読む間だけをとって進む */
  const read = async () => {
    const id = ++run.current; hush(); setSelf(false);
    for (let i = 0; i < segs.length; i++) {
      setNow(i);
      const from = Date.now(), go = await speak(segs[i].en, voice);
      if (id !== run.current) return;
      if (!go) break;                                          // 途中で「通して聞く」などが押された
      await wait(sound ? Math.max(1300, (Date.now() - from) * 1.2 + 400) : (800 + wordCount(segs[i].en) * 420) / settings.rate);
      if (id !== run.current) return;
    }
    setNow(-1);
  };
  const cover = () => { run.current++; hush(); setSeen(new Set()); setSelf(true); setNow(0); };
  const show = (i) => {                                        // 言えたかどうか、英語を出して確かめる
    const s = new Set(seen).add(i); setSeen(s); speak(segs[i].en, voice);
    const rest = segs.findIndex((_, k) => !s.has(k)); setNow(rest);
    if (rest < 0) setSelf(false);
  };
  const tap = (i) => { if (self && !seen.has(i)) show(i); else { if (!self) { run.current++; setNow(-1); } speak(segs[i].en, voice); } };

  useEffect(() => {
    if (!pad) return undefined;
    pad.current = (key) => { if (self && [' ', 'Enter'].includes(key)) { show(now); return true; } if (key.toLowerCase() === 'r') { if (now >= 0) stop(); else read(); return true; } return false; };
    return () => { pad.current = null; };
  });

  const blur = (f) => (e) => { e.currentTarget.blur(); f(); };
  return (
    <>
      <div className={'slash' + (self ? ' self' : '')} ref={box}>
        {segs.map((s, i) => {
          const off = self && !seen.has(i);
          return <button key={i} className={'unit' + (i === now ? ' on' : '') + (off ? ' off' : '')} onClick={blur(() => tap(i))}><span className="ja">{s.ja}</span><span className="en" lang="en"><span aria-hidden={off}>{s.en}</span>{i < segs.length - 1 && <b aria-hidden="true">/</b>}</span></button>;
        })}
      </div>
      <div className="tools">
        {self ? <><button className="btn" onClick={blur(stop)}>やめる</button><button className="btn solid" onClick={blur(() => show(now))}>言えたら英語を出す</button></>
          : now >= 0 ? <button className="btn solid" onClick={blur(stop)}>止める</button>
            : <><button className="btn" onClick={blur(read)}>{sound ? '区切ってまねる' : '区切って音読'}</button><button className="btn" onClick={blur(cover)}>日本語だけ見て言う</button><Say text={it.en} settings={settings} /></>}
      </div>
    </>
  );
}
