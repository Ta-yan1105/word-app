// 画面の部品：レッドライン・赤ペン・答えの欄
import { Fragment } from 'react';
import { markup } from './engine';
import { speak, canSpeak } from './speech';

/** 横に伸びる線。赤い目盛りを越えたら時間切れ（続けて答えてよいが、間隔は伸びにくくなる） */
export const Redline = ({ line, stopped }) => (
  <div className={'redline' + (stopped ? ' stopped' : '')} role="presentation">
    <i className="in" style={{ animationDuration: line + 's' }} />
    <i className="over" style={{ animationDuration: line / 3 + 's', animationDelay: line + 's' }} />
    <b />
  </div>
);

/** 自分の英文に赤ペンを入れて見せる */
export const RedPen = ({ user, model }) => (
  <p className="redpen en" lang="en">
    {markup(user, model).map((x, i) => (
      <Fragment key={i}><span className={x.t}>
        {x.t === 'same' && x.a}
        {x.t === 'del' && <del>{x.a}</del>}
        {x.t === 'ins' && <ins>{x.b}</ins>}
        {x.t === 'sub' && <><ins>{x.b}</ins><del>{x.a}</del></>}
      </span>{' '}</Fragment>
    ))}
  </p>
);

export const Marked = ({ en, spans }) => {
  const out = []; let at = 0;
  (spans || []).forEach(([a, b], i) => { out.push(en.slice(at, a), <u key={i}>{en.slice(a, b)}</u>); at = b; });
  return <>{out}{en.slice(at)}</>;
};

/** 音の出る・出ないを、その場で切り替える（押したあとに選択を外すのは、次のスペースキーで「答えを見る」に戻れるように） */
export const SoundToggle = ({ settings, setSettings, label }) => (
  <button className={'sound' + (settings.mute ? ' off' : '')} aria-pressed={!settings.mute} aria-label={settings.mute ? '音を出す' : '音を消す'} onClick={(e) => { setSettings({ mute: !settings.mute }); e.currentTarget.blur(); }}>
    <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M3 7.5h3L10.5 4v12L6 12.5H3z" fill="currentColor" />{settings.mute ? <path d="M13.5 7.5l5 5M18.5 7.5l-5 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /> : <path d="M13 7.2a4 4 0 0 1 0 5.6M15 5a7 7 0 0 1 0 10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />}</svg>
    {label && (settings.mute ? '音なし' : '音あり')}
  </button>
);

/** 横に並べた選択肢（くり返し・速さなど） */
export const Seg = ({ label, options, value, onPick }) => (
  <div className="seg2" role="group" aria-label={label}><small>{label}</small><div>{options.map(([v, l]) => <button key={String(v)} aria-pressed={v === value} onClick={() => onPick(v)}>{l}</button>)}</div></div>
);

export const Say = ({ text, settings }) => canSpeak && !settings.mute && (
  <button className="say" aria-label="読み上げる" onClick={(e) => { e.stopPropagation(); speak(text, { rate: settings.rate, voice: settings.voice }); }}>
    <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M3 7.5h3L10.5 4v12L6 12.5H3z" fill="currentColor" /><path d="M13 7.2a4 4 0 0 1 0 5.6M15 5a7 7 0 0 1 0 10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
  </button>
);

const lookup = (it) => it.say || it.en.replace(/（[^）]*）|\([^)]*\)/g, ' ').replace(/\b[XYZABCSVO]\b|[…〜~]/g, ' ').replace(/\s+/g, ' ').trim();
export const Links = ({ it }) => {
  const q = encodeURIComponent(lookup(it));
  return (
    <p className="links">
      <a href={`mkdictionaries:///?text=${q}`}>物書堂</a>
      <a href={`https://eow.alc.co.jp/search?q=${q}`} target="_blank" rel="noreferrer">英辞郎</a>
      <a href={`https://youglish.com/pronounce/${q}/english`} target="_blank" rel="noreferrer">YouGlish</a>
    </p>
  );
};

export const sourceOf = (it) => it.src.title.replace(/（.*$/, '');

/** 答え・原文・例文をまとめて見せる欄（訓練の答え合わせと「引く」で共通） */
export const Reveal = ({ it, rec, settings, omit = '' }) => (
  <div className="reveal">
    {it.type === 'phrase' && <>{omit !== 'head' && <h3 className="en" lang="en">{it.en}<Say text={lookup(it)} settings={settings} /></h3>}<p className="gloss">{it.ja}</p></>}
    {it.type === 'sentence' && <>{!['rebuild', 'listen', 'head'].includes(omit) && <p className="en big" lang="en">{it.en}<Say text={it.en} settings={settings} /></p>}<p className="ja">{it.ja}</p></>}
    {it.exEn && omit !== 'compose' && omit !== 'listen' && <div className="pair"><p className="en" lang="en">{it.exEn}<Say text={it.exEn} settings={settings} /></p><p className="ja">{it.exJa}</p></div>}
    {it.ctx && it.ctx.en !== it.exEn && <div className="pair ctx"><p className="en" lang="en"><Marked {...it.ctx} /><Say text={it.ctx.en} settings={settings} /></p><p className="ja">{it.ctx.ja}</p></div>}
    {it.note && <p className="ja note">{it.note}</p>}
    {rec && rec.o && <div className="pair mine"><p className="cap">自分の文</p><p className="en" lang="en">{rec.o}</p></div>}
    <p className="src">{sourceOf(it)}</p>
    <Links it={it} />
  </div>
);

export const clock = (sec) => `${Math.floor(Math.max(0, sec) / 60)}:${String(Math.floor(Math.max(0, sec) % 60)).padStart(2, '0')}`;
export const mins = (sec) => (sec > 0 && sec < 60 ? '1分未満' : `${Math.round(sec / 60)}分`);
