// 書庫の音声：全文・1文ずつ流す、くり返す、速さを変える（朗読のないページは端末の声）
import { useCallback, useEffect, useRef, useState } from 'react';
import { playClips, runsOf, warm } from './narration';
import { hush, keepAwake, speak } from './speech';
import { SPEEDS } from './Listen';

const RATES = [0.9, 1.1, 1.3, 1.5];                            // 端末の声の速さ（設定の「音声」と同じ）
const LOOPS = [['', 'なし'], ['one', 'この文'], ['all', '全文']];
const rest = (ms) => new Promise((ok) => { setTimeout(ok, ms); });

/** voice: 流せる文（音なし・文のないページでは null）／clips: 朗読のあるページなら、その文。
 *  now は { i, all, on }：流している文の番号・全文を続けて流しているか・いま鳴っているか */
export function useReel({ id, voice, clips, rate, onBad }) {
  const [now, setNow] = useState(null), [loop, setLoop] = useState('');
  const turn = useRef(0), conf = useRef({ rate, loop }); conf.current = { rate, loop };
  const on = !!(now && now.on);

  const play = useCallback(async (from, whole) => {
    if (!voice || !voice[from]) return;
    const no = ++turn.current, gone = () => no !== turn.current; let i = from;
    const put = (n) => { setNow({ i: n, all: whole, on: true }); if (clips && voice[n + 1]) warm(voice[n + 1].t); };
    const read = (first, list) => {                            // 朗読は、続いている文を切らずに流し、いまの文に印を付ける
      const { starts } = runsOf(list); let n = 0;
      return playClips(list, (t) => { const was = n; while (n + 1 < starts.length && t >= starts[n + 1]) n++; if (n !== was && !gone()) put(first + n); });
    };
    onBad('');
    for (;;) {
      put(i);                                                  // くり返しと速さは、流している間に変えても次の文から効く
      if (clips) {
        const list = conf.current.loop !== 'one' && (whole || conf.current.loop === 'all') ? voice.slice(i) : [voice[i]];
        try { await read(i, list); }
        catch (e) { if (!gone()) { onBad('朗読を流せませんでした。もう一度押してください。'); setNow((x) => x && { ...x, on: false }); } return; }
        i += list.length - 1;
      } else await speak(voice[i].en, { rate: conf.current.rate });
      if (gone()) return;
      const again = conf.current.loop;
      if (again === 'one') await rest(600);
      else if ((whole || again === 'all') && i < voice.length - 1) i++;
      else if (again === 'all') { i = 0; await rest(900); }
      else break;
      if (gone()) return;
    }
    setNow((x) => x && { ...x, on: false });
  }, [voice, clips, onBad]);
  const quiet = useCallback(() => { turn.current++; hush(); }, []);
  const stop = useCallback(() => { quiet(); setNow((x) => x && { ...x, on: false }); }, [quiet]);
  const clear = useCallback(() => { quiet(); setNow(null); }, [quiet]);

  useEffect(() => { setNow(null); return quiet; }, [id, quiet]);   // ページを移ったら止める
  useEffect(() => { if (clips) warm(clips[0].t); }, [clips]);  // iPhone・iPad は、押してから間があくと鳴らないことがある
  useEffect(() => {                                            // 流している間は、画面を消さない
    if (!on) return undefined;
    let off = null, dead = false; keepAwake().then((f) => { if (dead) f(); else off = f; });
    return () => { dead = true; if (off) off(); };
  }, [on]);

  return {
    now, on, loop, play, stop, clear,
    /** 「この文」にしたら、いまの文の頭から流し直す（続けて流している途中でも、その文だけにする） */
    repeat(v) { conf.current.loop = v; setLoop(v); if (on && v === 'one') play(now.i, now.all); },
    /** 端末の声は途中で速さを変えられないので、いまの文を頭から読み直す */
    pace(v) { conf.current.rate = v; if (on && !clips) play(now.i, now.all); },
  };
}

const Seg = ({ label, options, value, onPick }) => (
  <div className="seg2" role="group" aria-label={label}><small>{label}</small><div>{options.map(([v, l]) => <button key={String(v)} aria-pressed={v === value} onClick={() => onPick(v)}>{l}</button>)}</div></div>
);

/** 画面の下に、いつも出しておく操作 */
export function Reel({ reel, count, clips, settings, setSettings, onStep }) {
  const { now, on } = reel, over = !now || (!on && now.all && now.i === count - 1);   // over: まだ流していないか、全文を流し終えた
  const step = (d) => { onStep(now.i + d, now.all); reel.play(now.i + d, now.all); };
  return (
    <div className="reel" role="group" aria-label="音声の操作">
      <div>
        <button className="btn" disabled={!now || now.i <= 0} onClick={() => step(-1)}>前の文</button>
        <button className="btn solid" onClick={() => (on ? reel.stop() : over ? reel.play(0, true) : reel.play(now.i, now.all))}>{on ? '止める' : over ? '全文を聞く' : '続ける'}</button>
        <button className="btn" disabled={!now || now.i >= count - 1} onClick={() => step(1)}>次の文</button>
        <small className="num">{now ? `文${now.i + 1} / ${count}` : `全${count}文`}</small>
      </div>
      <div>
        <Seg label="くり返し" options={LOOPS} value={reel.loop} onPick={reel.repeat} />
        {clips ? <Seg label="速さ" options={SPEEDS.map((v) => [v, v.toFixed(1)])} value={settings.nrate} onPick={(nrate) => setSettings({ nrate })} />
          : <Seg label="端末の声" options={RATES.map((v) => [v, v.toFixed(1)])} value={settings.rate} onPick={(rate) => { setSettings({ rate }); reel.pace(rate); }} />}
      </div>
    </div>
  );
}
