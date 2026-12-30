// REDLINE：英語学習ハブで読んだものを、使えるまで鍛える自分専用の訓練アプリ
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import './App.css';
import { addLog, bookOf, buildItems, buildTalks, dayOf, dayParts, formatsOf, isDue, mergeState, nextPace, parseHubFile, sumLog } from './engine';
import { deviceId, getLocal, loadSettings, loadState, oldDecks, saveSettings, setLocal, signIn, signOut, sync, watchUser, writeStudyLog } from './store';
import { setSound } from './speech';
import { mins, SoundToggle } from './ui';
import { buildPages, labelOf } from './range';
import { buildPassages } from './reading';
import { linkSettings, parseLink, planOf } from './link';
import { buildHears } from './hearing';
import { clipFor, clipsOf, removeNarration, setNarration, voicedPages } from './narration';
import { filesOf, removeShelf } from './papers';
import { askable } from './ask';
import Cards from './Cards';
import Reader from './Reader';
import Training from './Training';
import Talk from './Talk';
import Drive from './Drive';
import Listen from './Listen';
import Shelf, { Page } from './Shelf';
import Browse from './Browse';
import Records from './Records';
import Settings, { LoadMaterial } from './Settings';

const TABS = [['home', '訓練'], ['shelf', '書庫'], ['browse', '引く'], ['records', '記録'], ['settings', '設定']];

export default function App() {
  const [ready, setReady] = useState(false);
  const [material, setMaterial] = useState(null);             // { catalog, concepts, at }
  const [state, setState] = useState(null);                   // 進捗・記録・自分で足した語句
  const [narration, setNarr] = useState(null);                // 朗読（{ timing, have, size, at }）。音声そのものは IndexedDB にある
  const [ask, setAsk] = useState(null);                       // 書庫で、問題を設定するページを選んでいるとき（id の並び）
  const [shelf, setShelf] = useState(null);                   // 書庫（{ sizes, at }）。分析ページそのものは IndexedDB にある
  const [paper, setPaper] = useState('');                     // 書庫で開いているページの id。問題を解いたあと、ここに戻る
  const spot = useRef(null);                                  // そのページの、読んでいた位置
  const [settings, setSet] = useState(loadSettings);
  const [decks, setDecks] = useState([]);
  const [user, setUser] = useState(null);
  const [syncInfo, setSyncInfo] = useState({ state: 'idle', at: 0 });
  const [message, setMessage] = useState(null);
  const [tab, setTab] = useState('home');
  const [run, setRun] = useState(null);                       // { kind: 'cards' | 'hear' | 'read' | 'drill' | 'talk' | 'drive', ... }
  const [link, setLink] = useState(() => parseLink(window.location.hash));   // ハブの分析ページから来たときの行き先
  const now = useRef(null), dev = useRef(deviceId()), who = useRef(null), busy = useRef(false);

  const update = useCallback((fn) => { now.current = fn(now.current); setState(now.current); setLocal('state', now.current).catch(() => setMessage({ bad: true, text: 'この端末に進捗を保存できませんでした。空き容量を確認してください。' })); }, []);
  const setSettings = useCallback((patch) => setSet((s) => { const n = { ...s, ...patch }; saveSettings(n); return n; }), []);

  useLayoutEffect(() => setSound({ mute: settings.mute, voice: settings.voice, read: settings.nrate }), [settings.mute, settings.voice, settings.nrate]);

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
      const [m, s, d, a, h] = await Promise.all([getLocal('material'), loadState(), getLocal('decks'), getLocal('audio'), getLocal('shelf')]);
      now.current = s; setState(s); setMaterial(m || null); setNarr(a || null); setShelf(h || null); setDecks(d || oldDecks());
      if (m && h && loadSettings().start === 'shelf' && !parseLink(window.location.hash)) setTab('shelf');   // 書庫の入った端末では、書庫から始める（ハブの「問題を解く」から来たときは、そちらが先）
      setReady(true);
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
      off = await watchUser((u) => { who.current = u; setUser(u); if (u) syncNow(); });
    })().catch(() => setReady(true));
    // 戻ってきたら、ほかのタブで進めた分を先に取り込む（古い進捗で上書きしないように）
    const vis = async () => {
      if (document.hidden || !now.current) return;
      try { const s = await loadState(); update((m) => mergeState(m, s)); } catch (e) { /* 読めなくても、この画面の分で続ける */ }
      syncNow();
    };
    document.addEventListener('visibilitychange', vis);
    return () => { off(); document.removeEventListener('visibilitychange', vis); };
  }, [syncNow, update]);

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
  // 朗読のある文は、ここから先のどの画面でも人の声で流れる（speech.js が、文の文字から朗読を探す）
  const voiced = useMemo(() => { setNarration(narration, catalog || []); return voicedPages(); }, [narration, catalog]);
  const items = useMemo(() => { const l = buildItems(catalog || [], settings.decks ? decks : [], my || []); return voiced.size ? l.map((it) => (it.type === 'phrase' && it.blank && clipFor(it.ctx.en) ? { ...it, voiced: true } : it)) : l; }, [catalog, decks, my, settings.decks, voiced]);
  const hears = useMemo(() => buildHears(voiced, material && material.concepts), [voiced, material]);
  const talks = useMemo(() => buildTalks(catalog || [], material && material.concepts), [catalog, material]);
  const books = useMemo(() => { const n = {}; (catalog || []).forEach((e) => { const b = bookOf(e); n[b] = (n[b] || 0) + e.cards.length; }); if (settings.decks) decks.forEach((d) => { n['旧版：' + d.name] = d.cards.length; }); return Object.entries(n).sort((a, b) => b[1] - a[1]); }, [catalog, decks, settings.decks]);
  const pages = useMemo(() => buildPages(catalog || [], settings.decks ? decks : [], (my || []).some((m) => !m.del)), [catalog, decks, my, settings.decks]);
  const passages = useMemo(() => buildPassages(catalog || [], material && material.concepts), [catalog, material]);
  const active = useMemo(() => items.filter((it) => !settings.off.includes(it.src.book)), [items, settings.off]);
  const activeTalks = useMemo(() => talks.filter((t) => !settings.off.includes(t.src.book)), [talks, settings.off]);

  /* ハブの分析ページから来たら、そのページを選んだ状態で開く。教材がまだなら、読み込んだあとに開く */
  useEffect(() => {
    const go = () => { const l = parseLink(window.location.hash); if (l) setLink(l); };
    window.addEventListener('hashchange', go);
    return () => window.removeEventListener('hashchange', go);
  }, []);
  useEffect(() => {
    if (!link || !ready) return;
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    if (!catalog) return;
    const patch = linkSettings(link, { pages, passages, settings });
    setPaper((x) => (link.ids.length === 1 && x === link.ids[0] ? x : ''));                  // ほかの所から来たときは、書庫で開いていたページを閉じる
    if (patch) { setSettings(patch); setMessage(null); setRun({ kind: link.kind, at: Date.now(), linked: true, plan: planOf(link, patch) }); setLink(null); window.scrollTo(0, 0); }
    else { setRun(null); setTab('settings'); setMessage({ bad: true, text: 'このページは、まだ REDLINE に入っていません。「教材を読み込み直す」から2つのファイルを選ぶと、続けて問題が開きます。' }); }
  }, [link, ready, catalog, pages, passages]);                 // eslint-disable-line react-hooks/exhaustive-deps

  if (!ready || !state) return null;

  /* 訓練の記録 */
  const setRec = (k, rec) => update((s) => ({ ...s, prog: { ...s.prog, [k]: rec } }));
  const onAnswer = (q, rec, r) => update((s) => ({ ...s, prog: { ...s.prog, [q.it.k]: rec }, log: r ? addLog(s.log, dev.current, { ...r, fmt: q.fmt }) : s.log }));
  const onPage = (recs, logs, fmt = 'read') => update((s) => ({ ...s, prog: { ...s.prog, ...recs }, log: logs.reduce((l, r) => addLog(l, dev.current, { ok: r.ok, sec: r.sec, judged: !r.reading, fmt }), s.log) }));
  const onEnd = (t) => {
    if (t.k >= 8) update((s) => ({ ...s, pace: nextPace(s.pace, t.k, t.fk), paceT: Date.now() }));
    if (user && settings.logs && t.sec >= 30) writeStudyLog(user.uid, t.sec, t.c).catch(() => {});
    syncNow();
  };
  const close = () => { setRun(null); window.scrollTo(0, 0); };
  const files = filesOf(catalog), onShelfHas = (id) => !!shelf && files.get(id) in shelf.sizes;
  const openPaper = (id) => { setPaper(id); setTab('shelf'); setMessage(null); const p = pages.find((x) => x.id === id); setSettings({ shelf: { ...settings.shelf, book: p ? p.book : '', last: id } }); };

  if (run) {
    const common = { state, settings, setSettings, onAnswer, onEnd, onClose: close, plan: run.plan };
    if (run.kind === 'cards') return <Cards key={run.at} pages={pages} items={items} {...common} setRec={setRec} />;
    if (run.kind === 'read') return <Reader key={run.at} pages={pages} passages={passages} {...common} onPage={onPage} />;
    if (run.kind === 'hear') return <Listen key={run.at} {...{ pages, items, hears, voiced, narration, onPage }} onNarration={setNarr} stale={!!material && !(material.concepts && material.concepts.ls)} {...common} />;
    if (run.kind === 'talk') return <Talk pages={pages} talks={run.linked ? talks : activeTalks} {...common} />;
    if (run.kind === 'drive') return <Drive items={active} {...common} onHeard={(sec) => update((s) => ({ ...s, log: addLog(s.log, dev.current, { sec, judged: false }) }))} />;
    return <Training key={run.at} pages={pages} items={run.linked ? items : active} {...common} />;
  }

  if (paper && onShelfHas(paper)) {
    const kinds = [items.some((it) => it.src.id === paper) && 'cards', passages.some((x) => x.id === paper) && 'read', !settings.mute && hears.has(paper) && 'hear', talks.some((t) => t.ids.includes(paper)) && 'talk', 'drill'].filter(Boolean);
    const lines = ((catalog.find((e) => e.id === paper) || {}).cards || []).filter((c) => c.t === 'sentence');
    return <Page id={paper} lines={lines} {...{ spot, pages, catalog, shelf, kinds, settings, setSettings }} clips={voiced.size ? clipsOf(paper) : null} onOpen={openPaper} onClose={() => setPaper('')} onStart={(kind) => setLink({ kind, ids: [paper] })} onAsk={() => { setAsk([paper]); setPaper(''); }} />;
  }

  // 書庫で、種類ごとに出せるページ
  const can = { ask: askable(catalog), cards: new Set(items.map((it) => it.src.id)), read: new Set(passages.map((x) => x.id)), hear: new Set(narration && narration.have.length ? voiced.keys() : []), talk: new Set(talks.flatMap((t) => t.ids)), drill: new Set(items.map((it) => it.src.id)) };
  const onExport = () => {
    const a = document.createElement('a'), p = dayParts(dayOf());
    a.href = URL.createObjectURL(new Blob([JSON.stringify(now.current)], { type: 'application/json' })); a.download = `redline-${p.y}-${p.m}-${p.d}.json`; a.click();
  };
  const onImport = async (f) => {
    try { const o = JSON.parse(await f.text()); if (!o.prog || !o.log) throw new Error(); update((s) => mergeState(s, o)); setMessage({ text: '進捗を取り込みました。' }); } catch (e) { setMessage({ bad: true, text: 'REDLINE から書き出したファイルではありません。' }); }
  };

  return (
    <>
      {tab === 'home' && <Home {...{ pages, items: active, talks: activeTalks, state, settings, setSettings, material, onFiles, message, setRun }} onAsk={() => { setAsk([]); setSettings({ plan: { ...settings.plan, kind: 'ask' } }); setTab('shelf'); window.scrollTo(0, 0); }} />}
      {tab === 'shelf' && <Shelf {...{ pages, catalog, shelf, material, onFiles, message, settings, setSettings, narration, ask, setAsk, can }} onPlan={setLink} onNarration={setNarr} onShelf={setShelf} onOpen={openPaper} />}
      {tab === 'browse' && <Browse onPaper={(id) => (onShelfHas(id) ? () => openPaper(id) : null)} items={items} state={state} settings={settings} setRec={setRec} setMine={(m) => update((s) => ({ ...s, my: [...s.my.filter((x) => x.k !== m.k), m] }))} />}
      {tab === 'records' && <Records items={items} state={state} />}
      {tab === 'settings' && <Settings {...{ material, books, settings, setSettings, onFiles, message, user, syncInfo, onSync: syncNow, onExport, onImport, deckCount: decks.length, narration, shelf }}
        onShelf={setShelf} onDropShelf={async () => { await removeShelf(shelf); setShelf(null); }}
        onNarration={setNarr} onDropNarration={async () => { await removeNarration(); setNarr(null); }}
        onSignIn={() => signIn().catch((e) => { if (e.code !== 'auth/popup-closed-by-user') setSyncInfo({ state: 'error', at: 0, text: `ログインできませんでした（${e.code || e.message}）。` }); })} onSignOut={signOut} />}
      <nav className="tabs">{TABS.map(([k, l]) => <button key={k} aria-current={tab === k ? 'page' : undefined} onClick={() => { setTab(k); setMessage(null); setAsk(null); window.scrollTo(0, 0); }}>{l}</button>)}</nav>
    </>
  );
}

function Home({ pages, items, talks, state, settings, setSettings, material, onFiles, message, setRun, onAsk }) {
  const day = dayOf(), p = dayParts(day), { prog, log } = state;
  const due = items.filter((it) => formatsOf(it).length && isDue(prog[it.k])).length;
  const today = sumLog(log, day, day);
  const last = (sel, more = '') => { const name = sel.ids.length ? labelOf(pages.filter((x) => sel.ids.includes(x.id)), pages) : sel.book || '', t = [name && `前回：${name}`, more].filter(Boolean).join('　'); return t && <small>{t}</small>; };
  return (
    <main className="home">
      <div className="brush" role="img" aria-label="限界突破" />
      <div className="col">
        <p className="date">{p.m}月{p.d}日（{p.w}）{today.s > 0 && `　今日は${mins(today.s)}`}</p>
        <SoundToggle settings={settings} setSettings={setSettings} label />
        {!material && !items.length ? <><h1>まず教材を読み込む</h1><LoadMaterial material={material} onFiles={onFiles} message={message} first /></> : (
          <>
            <button className="quiz" onClick={() => setRun({ kind: 'cards' })}><b>一問一答</b><span>本文の文で、語句を1つずつ覚える</span>{last(settings.card)}</button>
            {material && <button className="quiz alt" onClick={() => setRun({ kind: 'read' })}><b>読解</b><span>本文を読んで、内容の問いと穴埋めに答える</span>{last(settings.read)}</button>}
            {material && <button className="quiz alt" onClick={() => setRun({ kind: 'hear' })}><b>聞き取り</b><span>朗読を聞いて、英語の問いに答える・書き取る</span>{last(settings.hear)}</button>}
            <button className="quiz alt" onClick={() => setRun({ kind: 'drill' })}><b>総合訓練</b><span>空所・英作・組み立てを混ぜて、時間を決めて解く</span>{last(settings.drill, due ? `復習が${due}問` : '')}</button>
            <ul className="menu">
              {material && <li><button onClick={onAsk}>4択で確かめる<span>読んだページの問いを、その場で作る</span></button></li>}
              {talks.length > 0 && <li><button onClick={() => setRun({ kind: 'talk' })}>話す<span>ページを選んで、要約と問いに英語で答える</span></button></li>}
              {!settings.mute && <li><button onClick={() => setRun({ kind: 'drive' })}>耳だけ<span>画面を見ずに練習する</span></button></li>}
            </ul>
          </>
        )}
      </div>
    </main>
  );
}
