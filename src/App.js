// REDLINE：英語学習ハブで読んだものを、使えるまで鍛える自分専用の訓練アプリ
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import './App.css';
import { addLog, bookOf, buildItems, buildTalks, dayOf, dayParts, formatsOf, isDue, isWeak, mergeState, nextPace, parseHubFile, sumLog } from './engine';
import { deviceId, getLocal, loadSettings, loadState, oldDecks, saveSettings, setLocal, signIn, signOut, sync, watchUser, writeStudyLog } from './store';
import { setSound } from './speech';
import { mins, SoundToggle } from './ui';
import { buildPages, labelOf } from './range';
import { buildPassages } from './reading';
import Cards from './Cards';
import Reader from './Reader';
import Drill from './Drill';
import Talk from './Talk';
import Drive from './Drive';
import Browse from './Browse';
import Records from './Records';
import Settings, { LoadMaterial } from './Settings';

const TABS = [['home', '訓練'], ['browse', '引く'], ['records', '記録'], ['settings', '設定']];

export default function App() {
  const [ready, setReady] = useState(false);
  const [material, setMaterial] = useState(null);             // { catalog, concepts, at }
  const [state, setState] = useState(null);                   // 進捗・記録・自分で足した語句
  const [settings, setSet] = useState(loadSettings);
  const [decks, setDecks] = useState([]);
  const [user, setUser] = useState(null);
  const [syncInfo, setSyncInfo] = useState({ state: 'idle', at: 0 });
  const [message, setMessage] = useState(null);
  const [tab, setTab] = useState('home');
  const [run, setRun] = useState(null);                       // { kind: 'cards' | 'read' | 'drill' | 'talk' | 'drive', ... }
  const now = useRef(null), dev = useRef(deviceId()), who = useRef(null), busy = useRef(false);

  const update = useCallback((fn) => { now.current = fn(now.current); setState(now.current); setLocal('state', now.current).catch(() => setMessage({ bad: true, text: 'この端末に進捗を保存できませんでした。空き容量を確認してください。' })); }, []);
  const setSettings = useCallback((patch) => setSet((s) => { const n = { ...s, ...patch }; saveSettings(n); return n; }), []);

  useLayoutEffect(() => setSound({ mute: settings.mute, voice: settings.voice }), [settings.mute, settings.voice]);

  const syncNow = useCallback(async () => {
    if (!who.current || busy.current) return;
    busy.current = true; setSyncInfo((s) => ({ ...s, state: 'busy' }));
    try {
      const { merged, decks: d } = await sync(who.current.uid, now.current);
      update((s) => mergeState(s, merged));
      if (Array.isArray(d)) { const own = d.filter((x) => x && !x.nameKey && x.cards && x.cards.length); setDecks(own); setLocal('decks', own); }
      setSyncInfo({ state: 'idle', at: Date.now() });
    } catch (e) {
      setSyncInfo((s) => ({ ...s, state: 'error', text: navigator.onLine ? `同期できませんでした（${e.code || e.message}）。進捗はこの端末に残っています。` : '電波がないため同期していません。進捗はこの端末に残っています。' }));
    }
    busy.current = false;
  }, [update]);

  useEffect(() => {
    let off = () => {};
    (async () => {
      const [m, s, d] = await Promise.all([getLocal('material'), loadState(), getLocal('decks')]);
      now.current = s; setState(s); setMaterial(m || null); setDecks(d || oldDecks()); setReady(true);
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
      off = await watchUser((u) => { who.current = u; setUser(u); if (u) syncNow(); });
    })().catch(() => setReady(true));
    const vis = () => { if (!document.hidden) syncNow(); };
    document.addEventListener('visibilitychange', vis);
    return () => { off(); document.removeEventListener('visibilitychange', vis); };
  }, [syncNow]);

  /* 教材 */
  const onFiles = async (files) => {
    const next = { catalog: material ? material.catalog : null, concepts: material ? material.concepts : null, at: Date.now() }, got = [];
    try {
      for (const f of files) {
        if (/ \d+\.js$/.test(f.name)) throw new Error(`「${f.name}」は iCloud の競合コピーです。番号の付いていないほうを選んでください。`);
        const { kind, data } = parseHubFile(await f.text());
        if (kind === 'CATALOG') { next.catalog = data; got.push(`分析${data.length}ページ`); } else { next.concepts = data; got.push(`要約と問い${Object.keys(data.sum || {}).length + (data.q || []).length}問`); }
      }
      if (!got.length) return;
      if (!next.catalog) throw new Error('catalog.js も一緒に選んでください。');
      await setLocal('material', next); setMaterial(next); setMessage({ text: `読み込みました：${got.join('、')}` });
    } catch (e) { setMessage({ bad: true, text: e instanceof SyntaxError ? 'ファイルを最後まで読めませんでした。iCloud のダウンロードが終わってから、もう一度選んでください。' : e.message }); }
  };

  const catalog = material ? material.catalog : null, my = state ? state.my : null;
  const items = useMemo(() => buildItems(catalog || [], settings.decks ? decks : [], my || []), [catalog, decks, my, settings.decks]);
  const talks = useMemo(() => buildTalks(catalog || [], material && material.concepts), [catalog, material]);
  const books = useMemo(() => { const n = {}; (catalog || []).forEach((e) => { const b = bookOf(e); n[b] = (n[b] || 0) + e.cards.length; }); if (settings.decks) decks.forEach((d) => { n['旧版：' + d.name] = d.cards.length; }); return Object.entries(n).sort((a, b) => b[1] - a[1]); }, [catalog, decks, settings.decks]);
  const pages = useMemo(() => buildPages(catalog || [], settings.decks ? decks : [], (my || []).some((m) => !m.del)), [catalog, decks, my, settings.decks]);
  const passages = useMemo(() => buildPassages(catalog || [], material && material.concepts), [catalog, material]);
  const active = useMemo(() => items.filter((it) => !settings.off.includes(it.src.book)), [items, settings.off]);
  const activeTalks = useMemo(() => talks.filter((t) => !settings.off.includes(t.src.book)), [talks, settings.off]);

  if (!ready || !state) return null;

  /* 訓練の記録 */
  const setRec = (k, rec) => update((s) => ({ ...s, prog: { ...s.prog, [k]: rec } }));
  const onAnswer = (q, rec, r) => update((s) => ({ ...s, prog: { ...s.prog, [q.it.k]: rec }, log: r ? addLog(s.log, dev.current, { ...r, fmt: q.fmt }) : s.log }));
  const onPage = (recs, logs) => update((s) => ({ ...s, prog: { ...s.prog, ...recs }, log: logs.reduce((l, r) => addLog(l, dev.current, { ok: r.ok, sec: r.sec, judged: !r.reading, fmt: 'read' }), s.log) }));
  const onEnd = (t) => {
    if (t.k >= 8) update((s) => ({ ...s, pace: nextPace(s.pace, t.k, t.fk), paceT: Date.now() }));
    if (user && settings.logs && t.sec >= 30) writeStudyLog(user.uid, t.sec, t.c).catch(() => {});
    syncNow();
  };
  const close = () => { setRun(null); window.scrollTo(0, 0); };
  const drill = (minutes, more = {}) => setRun({ kind: 'drill', minutes, id: Date.now(), ...more });

  if (run) {
    const common = { state, settings, setSettings, onAnswer, onEnd, onClose: close };
    if (run.kind === 'cards') return <Cards pages={pages} items={items} {...common} setRec={setRec} />;
    if (run.kind === 'read') return <Reader pages={pages} passages={passages} {...common} onPage={onPage} />;
    if (run.kind === 'talk') return <Talk talks={activeTalks} {...common} />;
    if (run.kind === 'drive') return <Drive items={active} {...common} onHeard={(sec) => update((s) => ({ ...s, log: addLog(s.log, dev.current, { sec, judged: false }) }))} />;
    return <Drill key={run.id} items={active} opts={run} {...common} onAgain={() => drill(5, { only: run.only, weak: run.weak })} />;
  }

  const onExport = () => {
    const a = document.createElement('a'), p = dayParts(dayOf());
    a.href = URL.createObjectURL(new Blob([JSON.stringify(now.current)], { type: 'application/json' })); a.download = `redline-${p.y}-${p.m}-${p.d}.json`; a.click();
  };
  const onImport = async (f) => {
    try { const o = JSON.parse(await f.text()); if (!o.prog || !o.log) throw new Error(); update((s) => mergeState(s, o)); setMessage({ text: '進捗を取り込みました。' }); } catch (e) { setMessage({ bad: true, text: 'REDLINE から書き出したファイルではありません。' }); }
  };

  return (
    <>
      {tab === 'home' && <Home {...{ pages, items: active, talks: activeTalks, state, settings, setSettings, material, onFiles, message, drill, setRun }} />}
      {tab === 'browse' && <Browse items={items} state={state} settings={settings} setRec={setRec} setMine={(m) => update((s) => ({ ...s, my: [...s.my.filter((x) => x.k !== m.k), m] }))} />}
      {tab === 'records' && <Records items={items} state={state} />}
      {tab === 'settings' && <Settings {...{ material, books, settings, setSettings, onFiles, message, user, syncInfo, onSync: syncNow, onExport, onImport, deckCount: decks.length }}
        onSignIn={() => signIn().catch((e) => { if (e.code !== 'auth/popup-closed-by-user') setSyncInfo({ state: 'error', at: 0, text: `ログインできませんでした（${e.code || e.message}）。` }); })} onSignOut={signOut} />}
      <nav className="tabs">{TABS.map(([k, l]) => <button key={k} aria-current={tab === k ? 'page' : undefined} onClick={() => { setTab(k); setMessage(null); window.scrollTo(0, 0); }}>{l}</button>)}</nav>
    </>
  );
}

function Home({ pages, items, talks, state, settings, setSettings, material, onFiles, message, drill, setRun }) {
  const day = dayOf(), p = dayParts(day), { prog, log } = state;
  const usable = items.filter((it) => formatsOf(it).length);
  const due = usable.filter((it) => isDue(prog[it.k])).length, weak = usable.filter((it) => isWeak(prog[it.k])).length;
  const today = sumLog(log, day, day);
  const last = settings.card.ids.length ? labelOf(pages.filter((x) => settings.card.ids.includes(x.id)), pages) : settings.card.book || '';
  const start = (m) => { setSettings({ minutes: m }); drill(m); };
  return (
    <main className="home">
      <div className="brush" role="img" aria-label="限界突破" />
      <div className="col">
        <p className="date">{p.m}月{p.d}日（{p.w}）{today.s > 0 && `　今日は${mins(today.s)}`}</p>
        <SoundToggle settings={settings} setSettings={setSettings} label />
        {!material && !items.length ? <><h1>まず教材を読み込む</h1><LoadMaterial material={material} onFiles={onFiles} message={message} first /></> : (
          <>
            <button className="quiz" onClick={() => setRun({ kind: 'cards' })}><b>一問一答</b><span>ページを選んで、本文の文で覚える</span>{last && <small>前回：{last}</small>}</button>
            {material && <button className="quiz alt" onClick={() => setRun({ kind: 'read' })}><b>読解</b><span>本文を読んで、内容の問いと穴埋めに答える</span></button>}
            <h1>総合訓練</h1>
            <p className="lead">{due ? `復習が${due}問あります。` : ''}選んだ時間だけ、形を変えて出ます。</p>
            <div className="start" role="group" aria-label="時間を選んで始める">{[5, 10, 20].map((m) => <button key={m} onClick={() => start(m)}><b>{m}</b>分</button>)}</div>
            <ul className="menu">
              {weak > 0 && <li><button onClick={() => drill(settings.minutes, { weak: true })}>苦手だけ<span>{weak}問</span></button></li>}
              <li><button onClick={() => drill(settings.minutes, { only: 'compose' })}>英作だけ<span>日本語を英語にする</span></button></li>
              {!settings.mute && <li><button onClick={() => drill(settings.minutes, { only: 'listen' })}>聞き取りだけ<span>聞いて再現する</span></button></li>}
              {talks.length > 0 && <li><button onClick={() => setRun({ kind: 'talk' })}>話す<span>要約と問い {talks.length}問</span></button></li>}
              {!settings.mute && <li><button onClick={() => setRun({ kind: 'drive' })}>耳だけ<span>画面を見ずに練習する</span></button></li>}
            </ul>
          </>
        )}
      </div>
    </main>
  );
}
