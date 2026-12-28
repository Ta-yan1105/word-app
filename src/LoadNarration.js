// 朗読の取り込み：audio フォルダごと選ぶ。iPhone・iPad は iOS 18.4 からフォルダを選べる。それより前なら、ファイルを選ぶ
import { useRef, useState } from 'react';
import { importNarration, tracksOf } from './narration';

const touch = typeof navigator !== 'undefined' && (/iPhone|iPad|Android/.test(navigator.userAgent) || navigator.maxTouchPoints > 1);
export const mb = (n) => `${Math.round(n / 1048576)}MB`;

export default function LoadNarration({ narration, onLoaded, first }) {
  const input = useRef(null), single = useRef(null), [note, setNote] = useState(null), [busy, setBusy] = useState('');
  const pick = async (files) => {
    if (!files.length) return;
    setNote(null); setBusy('読み込んでいます');
    try { const m = await importNarration(files, (a, b) => setBusy(`読み込んでいます ${a} / ${b}`)); await onLoaded(m); setNote({ text: `読み込みました：${m.have.length}トラック（${mb(m.size)}）` }); }
    catch (e) { setNote({ bad: true, text: e.name === 'QuotaExceededError' ? '端末の空き容量が足りません。' : e.message }); }
    setBusy('');
  };
  const lack = narration ? tracksOf(narration.timing).length - narration.have.length : 0;
  return (
    <div className="load">
      <p>{touch ? <>iCloud Drive →「デスクトップ」→「英語学習ハブ」の順に開き、<b>「audio」フォルダ</b>を選びます。</> : <>デスクトップの「英語学習ハブ」の中の、<b>「audio」フォルダ</b>を選びます。</>}</p>
      <button className={'btn' + (first ? ' solid' : '')} disabled={!!busy} onClick={() => input.current.click()}>{busy || (narration ? '朗読を読み込み直す' : '朗読を読み込む')}</button>
      <input ref={(el) => { input.current = el; if (el) el.webkitdirectory = true; }} type="file" multiple hidden onChange={(e) => { pick([...e.target.files]); e.target.value = ''; }} />
      {touch && <>
        <button className="plain" disabled={!!busy} onClick={() => single.current.click()}>フォルダを選べないときは、ファイルを選ぶ</button>
        <input ref={single} type="file" multiple hidden onChange={(e) => { pick([...e.target.files]); e.target.value = ''; }} />
        <p className="small">ファイルで選ぶときは、「audio」の中の timing.js を先に、次に「Make It Stick (1 of 1)」の中の MP3 を選びます。2回に分けてかまいません。</p>
      </>}
      {note && <p className={'small' + (note.bad ? ' red' : '')} role="status">{note.text}</p>}
      {lack > 0 && !busy && <p className="small red">あと{lack}トラック足りません。足りないページの問題は出ません。</p>}
      <p className="small">{!touch && 'ブラウザが「アップロードしますか」と聞くことがありますが、'}朗読はこの端末の中だけに保存し、ネットには送りません。</p>
    </div>
  );
}
