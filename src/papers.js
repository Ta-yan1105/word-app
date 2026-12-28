// 書庫の中身：ハブの analyses フォルダ（分析ページの HTML）を端末の中に取り込んで、アプリの中で開く
// 本文も解説も、この端末の IndexedDB だけに置く（ネットには送らない）
import { delLocal, getLocal, setLocal } from './store';

const keyOf = (name) => 'page:' + name;
const nameOf = (path) => String(path || '').split('/').pop().normalize('NFC');   // Mac の濁点は2文字に分かれていることがあるので、そろえる
/** ページの id から、分析ページのファイル名を引く */
export const filesOf = (catalog) => new Map((catalog || []).filter((e) => e.file).map((e) => [e.id, nameOf(e.file)]));

/* ---------- 取り込む ---------- */
/** 選ばれたファイルのうち、教材に載っている分析ページだけを保存する。戻り値は { shelf: { sizes, at }, count, broken } */
export async function importShelf(files, catalog, old, onProgress = () => {}) {
  const want = new Set(filesOf(catalog).values()), found = new Map();
  files.forEach((f) => {                                        // 同じ名前のファイルがほかの場所にもあれば、analyses の中のものを使う
    const n = nameOf(f.name); if (!want.has(n)) return;
    if (!found.has(n) || /(^|\/)analyses\//.test(f.webkitRelativePath || '')) found.set(n, f);
  });
  if (!found.size) throw new Error('分析ページが見つかりません。「英語学習ハブ」の中の「analyses」フォルダを選んでください。');
  const sizes = {}, broken = []; let done = 0;
  for (const [n, s] of Object.entries((old && old.sizes) || {})) { if (want.has(n)) sizes[n] = s; else await delLocal(keyOf(n)); }   // ハブから消したページは、ここからも消す
  for (const [n, f] of found) {
    const html = await f.text();
    if (/<\/html>\s*$/i.test(html)) { await setLocal(keyOf(n), html); sizes[n] = f.size; } else broken.push(n);   // iCloud から落ちきっていないものは入れない
    onProgress(++done, found.size);
  }
  if (broken.length === found.size) throw new Error('ファイルを最後まで読めませんでした。iCloud のダウンロードが終わってから、もう一度選んでください。');
  const shelf = { sizes, at: Date.now() };
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  await setLocal('shelf', shelf);
  return { shelf, count: found.size - broken.length, broken };
}
export async function removeShelf(shelf) {
  for (const n of Object.keys((shelf && shelf.sizes) || {})) await delLocal(keyOf(n));
  await delLocal('shelf');
}

/* ---------- 開く ---------- */
/** ハブのほかのファイルを読む行（朗読・問題の入口）を外す。アプリの中では、同じ役目をアプリが受け持つ */
export const standalone = (html) => html.replace(/<script src="\.\.\/[^"]*"[^>]*><\/script>\s*/g, '');
export const readPage = async (name) => { const html = await getLocal(keyOf(name)); return html ? standalone(html) : null; };

const CSS = `
  header a[href="../index.html"]{display:none !important;}
  .htop .hright,.htop .nav{min-width:0;} .hright>.printbtn,.nav .nv{flex:none;}
  .htop .nav{overflow-x:auto;scrollbar-width:none;} .htop .nav::-webkit-scrollbar{display:none;}
  #sentences>section{scroll-margin-top:58px;}
  @media (max-width:480px){.htop h1:has(+ .hright){display:none;} .htop .hright{flex:1;}}
  h2.rl-h{display:flex;align-items:center;}
  .rl-b{margin:-6px 0 -6px auto;flex-shrink:0;font:600 12px/1 -apple-system,BlinkMacSystemFont,"Hiragino Sans","Noto Sans JP",sans-serif;letter-spacing:0;color:var(--accent);background:var(--card);border:1px solid #cdd7e2;border-radius:6px;padding:10px 13px;cursor:pointer;white-space:nowrap;}
  .ps.rl-on{background:#e4eaf2;border-radius:3px;-webkit-box-decoration-break:clone;box-decoration-break:clone;}
  section.rl-now{border-color:var(--accent);box-shadow:0 0 0 1px var(--accent);}
  @media print{.rl-b{display:none !important;}.ps.rl-on{background:none;}section.rl-now{box-shadow:none;}}`;

/** 開いた分析ページに、朗読のボタンを足し、リンクの行き先をアプリに合わせる。
 *  voiced: 音声を流せる文の数（0 ならボタンを足さない）／onPlay(文の番号, 続けて流すか)／onPage(ファイル名)／onApp(ほかのアプリの URL)／onScroll(位置) */
export function dress(win, { voiced = 0, onPlay, onPage, onApp, onScroll }) {
  const doc = win.document, style = doc.createElement('style'); style.textContent = CSS; doc.head.append(style);
  doc.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href]'); if (!a) return;
    const to = a.getAttribute('href');
    if (/^https?:/i.test(to)) { a.target = '_blank'; a.rel = 'noopener'; return; }   // 外のページは別のタブへ（枠の中では開かない）
    e.preventDefault();
    if (to[0] === '#') { const el = to.length > 1 && doc.getElementById(decodeURIComponent(to.slice(1))); if (el) el.scrollIntoView({ block: 'start' }); }
    else if (/^mkdictionaries:/i.test(to)) onApp(to);
    else if (/\.html(#|$)/.test(to)) onPage(nameOf(to.split('#')[0]));
  });
  win.addEventListener('scroll', () => onScroll(win.scrollY), { passive: true });

  const text = doc.getElementById('ptrans'), secs = [...doc.querySelectorAll('#sentences > section[id^="sec"]')];
  const real = secs.length === voiced && voiced > 0;  // 文の数が合わなければ、ずれた音を流さない（全文の欄がない古い形のページもある）
  let cur = -1, buttons = [];
  const paint = () => {
    if (text) text.querySelectorAll('.ps').forEach((el) => el.classList.toggle('rl-on', +el.dataset.go === cur));
    secs.forEach((s, i) => s.classList.toggle('rl-now', i === cur));
  };
  if (real) {
    const add = (h, label, i, all) => {
      const b = doc.createElement('button'); b.type = 'button'; b.className = 'rl-b'; b.textContent = label;
      if (!all) b.setAttribute('aria-label', `文${i + 1}の朗読を聞く`);
      b.onclick = () => onPlay(i, all); h.classList.add('rl-h'); h.append(b); return b;
    };
    buttons = secs.map((s, i) => add(s.querySelector('h2'), '聞く', i, false));
    if (text) buttons.unshift(add(text.parentElement.querySelector('h2'), '全文を聞く', 0, true));
    if (text) new win.MutationObserver(paint).observe(text, { childList: true });   // 原文・訳のタブを切り替えると書き直されるので、色を付け直す
  }
  return {
    ok: real,
    /** 流れている文に色を付ける。follow なら、画面の外に出たときに追いかける */
    mark(i, follow) {
      if (!real) return;
      cur = i; paint(); const el = follow && text && text.querySelector(`.ps[data-go="${i}"]`); if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.top < 60 || r.bottom > win.innerHeight - 16) win.scrollBy({ top: r.top - win.innerHeight * 0.25, behavior: 'smooth' });
    },
    show(i) { if (secs[i]) secs[i].scrollIntoView({ block: 'start', behavior: 'smooth' }); },
    mute(on) { buttons.forEach((b) => { b.hidden = on; }); },
  };
}
