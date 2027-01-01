// 書庫：ハブの分析ページを、本ごとに並べて読む。読んだページから、そのまま問題へ進む
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { dress, filesOf, readPage } from './papers';
import { booksOf, groupsOf, labelOf, onPage, ordered, pageQuery } from './range';
import { Check, GroupName } from './PagePicker';
import Plan from './Plan';
import { tracksOf } from './narration';
import { canSpeak } from './speech';
import { SoundToggle } from './ui';
import { Reel, useReel } from './Reel';
import { LoadMaterial } from './Settings';
import LoadShelf from './LoadShelf';
import LoadNarration from './LoadNarration';

/* ---------- 一覧 ---------- */
export default function Shelf({ pages, catalog, shelf, onShelf, material, onFiles, message, settings, setSettings, onOpen, narration, onNarration, ask, setAsk, can, onPlan }) {
  const [text, setText] = useState(''), typed = useDeferredValue(text.trim().toLowerCase()), key = ask ? '' : typed, mark = useRef(null);   // ask: 問題を設定するページ（選んでいるときだけ、id の並び。空なら本すべて）
  const files = useMemo(() => filesOf(catalog), [catalog]);
  const all = useMemo(() => pages.filter((p) => files.has(p.id)), [pages, files]);
  const cards = useMemo(() => new Map((catalog || []).map((e) => [e.id, e.cards || []])), [catalog]);
  const has = (id) => !!shelf && files.get(id) in shelf.sizes;
  const sel = settings.shelf, last = all.find((p) => p.id === sel.last && has(p.id));
  const book = all.some((p) => p.book === sel.book) ? sel.book : '';
  const list = useMemo(() => all.filter((p) => !book || p.book === book), [all, book]);
  const hits = useMemo(() => {
    if (!key) return [];
    const want = pageQuery(key), paged = want ? ordered(list).filter((p) => onPage(p, want)) : [];
    if (paged.length) return paged.map((p) => ({ p }));        // ページか章が見つかったときは、それだけを出す
    return ordered(list).map((p) => {
      if (`${p.book} ${p.badge} ${p.name}`.toLowerCase().includes(key)) return { p };
      const c = cards.get(p.id).find((x) => x.en.toLowerCase().includes(key) || (x.ja || '').includes(key)); return c && { p, c };
    }).filter(Boolean);
  }, [key, list, cards]);
  useEffect(() => { if (mark.current) mark.current.scrollIntoView({ block: 'center' }); }, []);   // 読んでいたページの所から始める

  if (!material) return <main className="page"><h1>書庫</h1><p className="lead">ハブの分析ページを、この端末で読めるようにします。先に教材を読み込みます。</p><LoadMaterial material={material} onFiles={onFiles} message={message} first /></main>;
  if (!shelf && !ask) return <main className="page"><h1>書庫</h1><p className="lead">ハブの分析ページを、この端末で読めるようにします。</p><LoadShelf catalog={catalog} shelf={shelf} onLoaded={onShelf} first /></main>;

  const lack = all.filter((p) => !has(p.id)).length, silent = narration ? tracksOf(narration.timing).length - narration.have.length : -1;   // silent: 足りない朗読の数。-1 はまだ読み込んでいない
  const chosen = ask ? ordered(all.filter((p) => ask.includes(p.id))) : [];
  const flip = (ids, on) => setAsk(on ? [...new Set([...ask, ...ids])] : ask.filter((x) => !ids.includes(x)));
  const some = (g) => g.items.filter((p) => ask.includes(p.id)).length;
  const row = (p, c, withBook) => (ask ? (
    <label className="pkr" key={p.id} ref={p.id === ask[0] ? mark : null}><input type="checkbox" checked={ask.includes(p.id)} onChange={(e) => flip([p.id], e.target.checked)} /><span>{p.badge && <b>{p.badge}</b>}{p.name}</span></label>
  ) : (
    <button className="pkr go" key={p.id} disabled={!has(p.id)} aria-current={p.id === sel.last ? 'true' : undefined} ref={!key && p.id === sel.last ? mark : null} onClick={() => onOpen(p.id)}>
      <span>{withBook && <i>{p.book}</i>}{p.badge && <b>{p.badge}</b>}{p.name}{c && <em className="en" lang="en">{c.en}</em>}</span>
      {!has(p.id) ? <small>未読み込み</small> : p.id === sel.last && <small>前回</small>}
    </button>
  ));
  const groups = groupsOf(list), shelves = booksOf(all), pick = (b) => { setSettings({ shelf: { ...sel, book: b } }); if (ask) setAsk([]); window.scrollTo(0, 0); };
  return (
    <main className="page shelf">
      <div className="head"><h1>書庫</h1><SoundToggle settings={settings} setSettings={setSettings} label /></div>
      {last && !ask && <button className="btn wide resume" onClick={() => onOpen(last.id)}>続きから読む<small>{last.book} {last.badge} {last.name}</small></button>}
      <div className="selects">
        <label>本<select value={book} onChange={(e) => pick(e.target.value)}>
          <option value="">すべての本（{all.length}ページ）</option>
          {shelves.map((b) => <option key={b.name} value={b.name}>{b.name}（{b.items.length}ページ）</option>)}
        </select></label>
        {!ask && <label>探す<input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="p.102・題名・英語・日本語" autoCapitalize="off" autoComplete="off" /></label>}
      </div>
      {!ask && !key && <button className="btn wide askin" onClick={() => setAsk(sel.last && list.some((p) => p.id === sel.last) ? [sel.last] : [])}>ページを選んで、問題を設定する<small>4択・一問一答・読解・聞き取り・話す・総合訓練を、ここから始めます</small></button>}
      {ask && <p className="lead asklead">{book ? 'ページにチェックを入れて、下で問題を設定します。チェックがなければ、この本すべてです。' : '本を選びます。'}</p>}
      {silent !== 0 && !settings.mute && !ask && (
        <details className="pkg loadaudio">
          <summary><span>{silent > 0 ? `朗読が${silent}トラック足りません` : '朗読はまだ入っていません'}<em>{silent > 0 ? '読み込み直すと、足りない分が入ります' : '開いて読み込むと、朗読のある本は人の声で流れます。今は端末の声で読みます'}</em></span></summary>
          <LoadNarration narration={narration} onLoaded={onNarration} />
        </details>
      )}
      {lack > 0 && !ask && <p className="small red">{lack}ページの分析が入っていません。設定の「書庫」から読み込み直してください。</p>}
      {key ? (
        <><p className="small">{hits.length}ページ{hits.length > 60 && '（先頭の60ページ）'}</p><div className="pklist">{hits.slice(0, 60).map((h) => row(h.p, h.c, !book))}</div></>
      ) : !book && shelves.length > 1 ? (
        <div className="pklist">{shelves.map((b) => <button className="pkr go" key={b.name} onClick={() => pick(b.name)}><span><b>{b.name}</b></span><small>{b.items.length}ページ</small></button>)}</div>
      ) : (
        <div className="pklist">
          {groups.map((g) => (g.name ? (
            <details key={book + g.name} className="pkg" open={groups.length === 1 || g.items.some((p) => p.id === sel.last || (ask && ask.includes(p.id)))}>
              <summary>{ask && <Check on={some(g) === g.items.length} some={some(g) > 0 && some(g) < g.items.length} aria-label={`${g.name}をすべて選ぶ`} onChange={(e) => flip(g.items.map((p) => p.id), e.target.checked)} onClick={(e) => e.stopPropagation()} />}<GroupName g={g} /><small>{g.range && <i>{g.range}</i>}{ask && some(g) ? `${some(g)} / ` : ''}{g.items.length}ページ</small></summary>
              {g.items.map((p) => row(p))}
            </details>
          ) : g.items.map((p) => row(p))))}
        </div>
      )}
      {ask && !!book && <Plan {...{ book, catalog, can, settings, setSettings }} list={chosen.length ? chosen : ordered(list)} whole={!chosen.length} label={chosen.length ? labelOf(chosen, all) : `${book} すべて`} onStart={(l) => { setAsk(null); onPlan(l); }} onClear={() => setAsk([])} onClose={() => setAsk(null)} />}
    </main>
  );
}

/* ---------- 1ページを読む ---------- */
const KINDS = { cards: ['一問一答', '本文の文で、語句を1つずつ'], read: ['読解', '内容の問いと穴埋め'], hear: ['聞き取り', '朗読を聞いて、英語の問いと書き取り'], talk: ['話す', '要約と、理解を問う質問に英語で答える'], drill: ['総合訓練', '穴埋め・英作・聞き取りを混ぜて'] };

/** spot: 読んでいた位置（{ id, y }）。問題から戻ったときに同じ所を見せる／clips: 朗読のある文／lines: 朗読がないページの文（端末の声で読む） */
export function Page({ id, spot, pages, catalog, shelf, clips, lines, kinds, settings, setSettings, onOpen, onClose, onStart, onAsk }) {
  const files = useMemo(() => filesOf(catalog), [catalog]);
  const p = pages.find((x) => x.id === id), name = files.get(id);
  const line = useMemo(() => ordered(pages.filter((x) => p && x.book === p.book && files.get(x.id) in shelf.sizes)), [pages, files, shelf, p]);
  const at = line.findIndex((x) => x.id === id), prev = line[at - 1], next = line[at + 1];
  const [url, setUrl] = useState(''), [bad, setBad] = useState(''), [menu, setMenu] = useState(false), [fit, setFit] = useState(false);   // fit: 音声を流せるページか
  const frame = useRef(null), page = useRef(null), live = useRef({});
  const said = clips || (canSpeak && lines.length ? lines : null), voice = settings.mute ? null : said;
  const reel = useReel({ id, voice, clips, rate: settings.rate, onBad: setBad }), { now, on, play, stop, clear } = reel, follow = !!now && (now.all || reel.loop === 'all');

  useEffect(() => {
    let dead = false, u = '';
    setUrl(''); setBad(''); setFit(false); page.current = null;
    readPage(name).then((html) => {
      if (dead) return; if (!html) { setBad('このページの分析が、端末に見つかりません。設定の「書庫」から読み込み直してください。'); return; }
      u = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' })); setUrl(u);
    }).catch(() => { if (!dead) setBad('分析を開けませんでした。もう一度開いてください。'); });
    return () => { dead = true; if (u) URL.revokeObjectURL(u); };
  }, [name]);
  useEffect(() => { if (page.current) page.current.mute(settings.mute); if (settings.mute) clear(); }, [settings.mute, clear]);
  useEffect(() => { if (page.current) page.current.mark(now ? now.i : -1, follow); }, [now && now.i, follow]);   // eslint-disable-line react-hooks/exhaustive-deps

  // 枠の中からは、いつも最新の動きを呼ぶ
  live.current = {
    onPlay: (i, whole) => (on && now.all === whole && (whole || now.i === i) ? stop() : play(i, whole)),
    onPage: (file) => { const x = pages.find((q) => files.get(q.id) === file); if (x && file in shelf.sizes) onOpen(x.id); else setBad('リンク先のページは、まだ読み込んでいません。'); },
    onScroll: (y) => { spot.current = { id, y }; setMenu(false); },
  };
  const ready = () => {
    const win = frame.current && frame.current.contentWindow; if (!win || !url) return;
    try {
      page.current = dress(win, {
        voiced: said ? said.length : 0, onPlay: (...a) => live.current.onPlay(...a), onPage: (f) => live.current.onPage(f), onScroll: (y) => live.current.onScroll(y),
        onApp: (href) => { const a = document.createElement('a'); a.href = href; document.body.append(a); a.click(); a.remove(); },   // 物書堂などは、枠の外から開く
      });
      page.current.mute(settings.mute); setFit(page.current.ok);
      win.document.addEventListener('click', () => setMenu(false));
      win.document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setMenu(false); });
    } catch (e) { setBad('ページの一部の機能が動いていません。読むことはできます。'); }
    if (spot.current && spot.current.id === id && spot.current.y) win.scrollTo(0, spot.current.y); else spot.current = { id, y: 0 };
  };
  const label = p ? `${p.badge ? p.badge + ' ' : ''}${p.name}` : '';
  return (
    <main className="sheet">
      <header>
        <button className="plain" onClick={onClose}>← 書庫</button>
        <p title={label}>{label}</p>
        <button className="turn" disabled={!prev} aria-label="前のページ" onClick={() => onOpen(prev.id)}>‹</button>
        <button className="turn" disabled={!next} aria-label="次のページ" onClick={() => onOpen(next.id)}>›</button>
        {settings.mute && said && <SoundToggle settings={settings} setSettings={setSettings} />}
        <div className="solve">
          <button className="btn solid" aria-expanded={menu} onClick={() => setMenu(!menu)}>問題を解く</button>
          {menu && <div>{Object.entries(KINDS).filter(([k]) => kinds.includes(k)).map(([k, [t, about]]) => <button key={k} onClick={() => onStart(k)}><b>{t}</b><span>{about}</span></button>)}
            <button onClick={onAsk}><b>前後のページも選ぶ</b><span>4択なども、書庫で範囲と条件を決めて始める</span></button></div>}
        </div>
      </header>
      <div className="frame">{url && <iframe key={url} ref={frame} src={url} title={label} onLoad={ready} />}</div>
      {(bad || (voice && fit)) && (
        <footer>
          {bad && <p className="small red" role="status">{bad}</p>}
          {voice && fit && <Reel {...{ reel, clips, settings, setSettings }} count={voice.length} onStep={(i, all) => { if (!all && page.current) page.current.show(i); }} />}
        </footer>
      )}
    </main>
  );
}
