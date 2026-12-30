// 設定：教材の読み込み・答え方・音声・同期・控え
import { useRef, useState } from 'react';
import { englishVoices, speak } from './speech';
import LoadNarration, { mb } from './LoadNarration';
import LoadShelf, { sizeOf } from './LoadShelf';
import { filesOf } from './papers';
import { SPEEDS } from './narration';

const time = (ms) => { if (!ms) return ''; const d = new Date(ms); return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
const Choice = ({ name, value, options, onPick }) => <div className="pick">{options.map(([v, l]) => <label key={String(v)}><input type="radio" name={name} checked={value === v} onChange={() => onPick(v)} />{l}</label>)}</div>;

export const LoadMaterial = ({ material, onFiles, message, first }) => {
  const input = useRef(null);
  return (
    <div className="load">
      <p>デスクトップの「英語学習ハブ」フォルダから、<b>catalog.js</b> と <b>concepts.js</b> の2つを選びます。{first && 'iPhone・iPad では、ファイルアプリの iCloud Drive →「デスクトップ」→「英語学習ハブ」にあります。'}</p>
      <button className={'btn' + (first ? ' solid' : '')} onClick={() => input.current.click()}>{material ? '教材を読み込み直す' : '教材を読み込む'}</button>
      <input ref={input} type="file" multiple hidden onChange={(e) => { onFiles([...e.target.files]); e.target.value = ''; }} />
      {message && <p className={'small' + (message.bad ? ' red' : '')} role="status">{message.text}</p>}
      <p className="small">本文はこの端末の中だけに保存し、ネットには送りません。</p>
    </div>
  );
};

const SAMPLE = 'Easy learning is like writing in sand: here today and gone tomorrow.';
function Sound({ settings, setSettings }) {
  const [voices] = useState(englishVoices);
  const test = (rate = settings.rate) => setTimeout(() => speak(SAMPLE, { rate }), 60);   // 設定が行き渡ってから鳴らす
  return (
    <section>
      <h2>音声</h2>
      <Choice name="sound" value={settings.mute} options={[[false, '音あり'], [true, '音なし']]} onPick={(mute) => { setSettings({ mute }); if (!mute) test(); }} />
      {settings.mute ? <p className="small">読み上げを止め、聞き取りの問題と「耳だけ」を出しません。</p> : (
        <>
          {voices.length > 1 && <label className="field">声<select value={settings.voice} onChange={(e) => { setSettings({ voice: e.target.value }); test(); }}><option value="">おまかせ（いちばん自然なもの）</option>{voices.map((v) => <option key={v.voiceURI} value={v.name}>{v.name}（{v.lang}）</option>)}</select></label>}
          <p className="cap">速さ</p>
          <Choice name="rate" value={settings.rate} options={[[0.9, 'ゆっくり'], [1.1, 'ふつう'], [1.3, '速い'], [1.5, 'とても速い']]} onPick={(rate) => { setSettings({ rate }); test(rate); }} />
          <label className="check"><input type="checkbox" checked={settings.vary} onChange={(e) => setSettings({ vary: e.target.checked })} />聞き取りでは、文ごとに声を変える</label>
          <label className="check"><input type="checkbox" checked={settings.auto} onChange={(e) => setSettings({ auto: e.target.checked })} />答え合わせのときに読み上げる</label>
          <button className="btn" onClick={() => test()}>試しに聞く</button>
          <p className="small">Mac では Microsoft Edge で開くと、無料の自然な声を選べます。iPhone・iPad では端末の標準の声だけです。人の発音は、各語句の YouGlish で聞けます。</p>
        </>
      )}
    </section>
  );
}

export default function Settings({ material, books, settings, setSettings, onFiles, message, user, syncInfo, onSignIn, onSignOut, onSync, onExport, onImport, deckCount, narration, onNarration, onDropNarration, shelf, onShelf, onDropShelf }) {
  const restore = useRef(null);
  const toggle = (b) => setSettings({ off: settings.off.includes(b) ? settings.off.filter((x) => x !== b) : [...settings.off, b] });
  return (
    <main className="page">
      <h1>設定</h1>
      <section>
        <h2>教材</h2>
        {material && <p>{material.catalog.length}ページ分を読み込みずみ（{time(material.at)}）。ハブに分析を足したら、読み込み直してください。</p>}
        <LoadMaterial material={material} onFiles={onFiles} message={message} />
        {books.length > 0 && <fieldset className="books"><legend>訓練に出す本</legend>{books.map(([b, n]) => <label key={b}><input type="checkbox" checked={!settings.off.includes(b)} onChange={() => toggle(b)} /><span>{b}</span><small>{n}</small></label>)}</fieldset>}
        {deckCount > 0 && <label className="check"><input type="checkbox" checked={settings.decks} onChange={(e) => setSettings({ decks: e.target.checked })} />旧版で作った束（{deckCount}束）も教材に加える</label>}
      </section>
      {material && <section>
        <h2>書庫</h2>
        {shelf && <p>{Object.keys(shelf.sizes).length}ページの分析（{sizeOf(shelf)}）を読み込みずみ（{time(shelf.at)}）。ハブに分析を足したら、教材を読み込み直したあとに、こちらも読み込み直してください。</p>}
        {shelf && <><p className="cap">開いたときの画面</p><Choice name="start" value={settings.start} options={[['shelf', '書庫'], ['home', '訓練']]} onPick={(start) => setSettings({ start })} /></>}
        <LoadShelf catalog={material.catalog} shelf={shelf} onLoaded={onShelf} lack={shelf ? [...filesOf(material.catalog).values()].filter((n) => !(n in shelf.sizes)).length : 0} />
        {shelf && <div className="minor"><button className="plain" onClick={() => { if (window.confirm('分析ページをこの端末から消しますか。ハブのファイルと記録は残ります。')) onDropShelf(); }}>分析ページをこの端末から消す</button></div>}
      </section>}
      <section>
        <h2>朗読</h2>
        {narration && <><p>『{narration.timing.book}』の{narration.have.length}トラック（{mb(narration.size)}）を読み込みずみ。この本の文は、どの問題でも人の朗読で流れます。</p>
          <p className="cap">朗読の速さ</p><Choice name="nrate" value={settings.nrate} options={SPEEDS.map((v) => [v, `${v.toFixed(1)}倍`])} onPick={(nrate) => setSettings({ nrate })} /></>}
        <LoadNarration narration={narration} onLoaded={onNarration} />
        {narration && <div className="minor"><button className="plain" onClick={() => { if (window.confirm('朗読をこの端末から消しますか。記録は残ります。')) onDropNarration(); }}>朗読をこの端末から消す</button></div>}
      </section>
      <section>
        <h2>答え方</h2>
        <Choice name="style" value={settings.style} options={[['type', '打って答える（自動採点）'], ['voice', '声に出して答える（自分で判定）']]} onPick={(style) => setSettings({ style })} />
      </section>
      <Sound settings={settings} setSettings={setSettings} />
      <section>
        <h2>ほかの端末と同期</h2>
        {user ? (
          <>
            <p>{user.email} でログインしています。{syncInfo.state === 'busy' ? '同期しています。' : syncInfo.at ? `最後の同期は${time(syncInfo.at)}。` : ''}</p>
            {syncInfo.state === 'error' && <p className="small red" role="status">{syncInfo.text}</p>}
            <label className="check"><input type="checkbox" checked={settings.logs} onChange={(e) => setSettings({ logs: e.target.checked })} />訓練した時間を、これまでどおり学習ログにも残す</label>
            <div className="minor"><button className="btn" onClick={onSync}>今すぐ同期する</button><button className="plain" onClick={onSignOut}>ログアウト</button></div>
          </>
        ) : (
          <>
            <p>ログインすると、進捗・記録・自分で足した語句を Mac・iPad・iPhone で共有できます。教材は端末ごとに読み込みます。</p>
            <button className="btn" onClick={onSignIn}>Google でログインする</button>
            {syncInfo.state === 'error' && <p className="small red" role="status">{syncInfo.text}</p>}
          </>
        )}
      </section>
      <section>
        <h2>控え</h2>
        <div className="minor"><button className="btn" onClick={onExport}>進捗を書き出す</button><button className="btn" onClick={() => restore.current.click()}>書き出した進捗を取り込む</button></div>
        <input ref={restore} type="file" hidden onChange={(e) => { if (e.target.files[0]) onImport(e.target.files[0]); e.target.value = ''; }} />
      </section>
      <section>
        <h2>旧版</h2>
        <p>生徒向けに作った単語カード・印刷・共有の画面です。束はそのまま残っています。</p>
        <button className="btn" onClick={() => { window.location.hash = '#classic'; window.location.reload(); }}>旧版を開く</button>
      </section>
    </main>
  );
}
