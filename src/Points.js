// 要点の一覧：英語と日本語を切り替え、チェックを入れると、根拠になる本文の文とページを出す
import { useState } from 'react';
import { proofOf } from './reading';
import { Say } from './ui';

const LANGS = { en: 'English', ja: '日本語' };

function Proof({ list, guess, ja, settings, onSee }) {
  const [show, setShow] = useState(false);
  if (!list.length) return <div className="proof"><p className="small">本文に直接の記述はありません。自分で考える要点です。</p></div>;
  return (
    <div className="proof">
      {list.map((x, i) => (
        <div key={x.id}>
          <p className="where">{!i && <span>{guess ? '推論のもとになる文' : '根拠'}</span>}<b>{x.here ? 'このページ' : x.name}</b>{x.here && <button type="button" className="plain" onClick={() => onSee(x.sents[0].i)}>本文で見る</button>}</p>
          {x.sents.map((s) => <div key={s.i}><p className="en" lang="en">{s.en}<Say text={s.en} settings={settings} /></p>{(ja || show) && <p className="ja">{s.ja}</p>}</div>)}
        </div>
      ))}
      {!ja && !show && <button type="button" className="plain" onClick={() => setShow(true)}>訳を見る</button>}
    </div>
  );
}

export default function Points({ q, p, by, ticks, onTick, settings, setSettings, onSee }) {
  const lang = q.v ? settings.pointLang : 'ja', list = lang === 'en' ? q.v : q.p;
  return (
    <>
      <div className="phead" id="points">
        <h2>要点</h2>
        {q.v && <div className="langs" role="group" aria-label="要点の言語">{Object.entries(LANGS).map(([k, l]) => <button key={k} type="button" aria-pressed={lang === k} onClick={() => setSettings({ pointLang: k })}>{l}</button>)}</div>}
      </div>
      {q.b && <p className="small">チェックを入れると、根拠の文が出ます。</p>}
      <ul className="ticks points">
        {list.map((x, i) => (
          <li key={i}>
            <label><input type="checkbox" checked={!!ticks[i]} onChange={(e) => onTick(i, e.target.checked)} /><span className={lang === 'en' ? 'en' : ''} lang={lang}>{x}</span></label>
            {ticks[i] && q.b && <Proof list={proofOf(q, i, p, by)} guess={/推論/.test(q.p[i])} ja={lang === 'ja'} settings={settings} onSee={onSee} />}
          </li>
        ))}
      </ul>
    </>
  );
}
