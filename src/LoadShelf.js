// 分析ページの取り込み：analyses フォルダごと選ぶ（選び方は朗読と同じ）
import { useRef, useState } from 'react';
import { importShelf } from './papers';
import { mb } from './LoadNarration';

const touch = typeof navigator !== 'undefined' && (/iPhone|iPad|Android/.test(navigator.userAgent) || navigator.maxTouchPoints > 1);
export const sizeOf = (shelf) => mb(Object.values(shelf.sizes).reduce((a, n) => a + n, 0));

export default function LoadShelf({ catalog, shelf, onLoaded, lack = 0, first }) {
  const input = useRef(null), single = useRef(null), [note, setNote] = useState(null), [busy, setBusy] = useState('');
  const pick = async (files) => {
    if (!files.length) return;
    setNote(null); setBusy('読み込んでいます');
    try {
      const r = await importShelf(files, catalog, shelf, (a, b) => setBusy(`読み込んでいます ${a} / ${b}`));
      setNote(r.broken.length ? { bad: true, text: `${r.count}ページを読み込みました。${r.broken.length}ページは最後まで読めませんでした。iCloud のダウンロードが終わってから、もう一度選んでください。` } : { text: `読み込みました：${r.count}ページ` });
      onLoaded(r.shelf);
    } catch (e) { setNote({ bad: true, text: e.name === 'QuotaExceededError' ? '端末の空き容量が足りません。' : e.message }); }
    setBusy('');
  };
  return (
    <div className="load">
      <p>{touch ? <>iCloud Drive →「デスクトップ」→「英語学習ハブ」の順に開き、<b>「analyses」フォルダ</b>を選びます。</> : <>デスクトップの「英語学習ハブ」の中の、<b>「analyses」フォルダ</b>を選びます。</>}</p>
      <button className={'btn' + (first ? ' solid' : '')} disabled={!!busy} onClick={() => input.current.click()}>{busy || (shelf ? '分析ページを読み込み直す' : '分析ページを読み込む')}</button>
      <input ref={(el) => { input.current = el; if (el) el.webkitdirectory = true; }} type="file" multiple hidden onChange={(e) => { pick([...e.target.files]); e.target.value = ''; }} />
      {touch && <>
        <button className="plain" disabled={!!busy} onClick={() => single.current.click()}>フォルダを選べないときは、ファイルを選ぶ</button>
        <input ref={single} type="file" multiple hidden onChange={(e) => { pick([...e.target.files]); e.target.value = ''; }} />
      </>}
      {note && <p className={'small' + (note.bad ? ' red' : '')} role="status">{note.text}</p>}
      {shelf && lack > 0 && !busy && <p className="small red">あと{lack}ページ、分析が入っていません。</p>}
      <p className="small">{!touch && 'ブラウザが「アップロードしますか」と聞くことがありますが、'}分析はこの端末の中だけに保存し、ネットには送りません。</p>
    </div>
  );
}
