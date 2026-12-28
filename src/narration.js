// 朗読：ハブの audio フォルダ（MP3 と timing.js）を端末の中に取り込んで、文ごとに流す
// 音声も対応表も、この端末の IndexedDB だけに置く（ネットには送らない）
import { delLocal, getLocal, setLocal } from './store';

export const SPEEDS = [0.8, 1, 1.2, 1.5, 2];                  // 選べる朗読の速さ
let meta = null, texts = new Map(), pages = new Map();
const same = (s) => (s || '').replace(/\s+/g, ' ').trim();
const keyOf = (book, t) => `audio:${book}:${t}`;

/* ---------- 取り込む ---------- */
export function parseTiming(text) {
  const m = /window\.AUDIO_TIMING\s*=\s*/.exec(text.slice(0, 4000));
  if (!m) throw new Error('timing.js の形が読み取れません。');
  return JSON.parse(text.slice(m.index + m[0].length).trim().replace(/;$/, ''));
}
export const tracksOf = (timing) => [...new Set(Object.values(timing.pages).flatMap((p) => p.map((x) => x[0])))].sort((a, b) => a - b);

/** 選ばれたファイルから、使うトラックだけを保存する。戻り値は { timing, have, size, at } */
export async function importNarration(files, onProgress = () => {}) {
  const t = files.find((f) => f.name === 'timing.js'), timing = t ? parseTiming(await t.text()) : meta && meta.timing;
  if (!timing) throw new Error('timing.js が見つかりません。「audio」フォルダの中の timing.js も一緒に選んでください。');
  const need = tracksOf(timing), [head, tail] = timing.file.split('###'), old = meta && meta.timing.book === timing.book ? meta : { have: [], sizes: {} };
  const list = need.map((n) => [n, files.find((f) => f.name === head + String(n).padStart(3, '0') + tail)]).filter(([, f]) => f);
  if (!list.length && !t) throw new Error('朗読のMP3が見つかりません。「Make It Stick - Track 001.mp3」のような名前のファイルを選んでください。');
  const sizes = { ...(old.sizes || {}) }; let done = 0;
  for (const [n, f] of list) {
    await setLocal(keyOf(timing.book, n), new Blob([await f.arrayBuffer()], { type: 'audio/mpeg' }));   // 元のファイルを動かしても鳴るように、中身を写す
    sizes[n] = f.size; onProgress(++done, list.length);
  }
  const have = [...new Set([...old.have, ...list.map(([n]) => n)])].filter((n) => need.includes(n)).sort((a, b) => a - b);
  const next = { timing, have, sizes, size: have.reduce((a, n) => a + (sizes[n] || 0), 0), at: Date.now() };
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});   // ブラウザが勝手に消さないように頼む
  await setLocal('audio', next); urls.forEach((u) => URL.revokeObjectURL(u)); urls.clear();
  return next;
}
export async function removeNarration() {
  if (!meta) return;
  for (const n of meta.have) await delLocal(keyOf(meta.timing.book, n));
  await delLocal('audio');
}

/* ---------- 文と音を結ぶ ---------- */
/** 教材か朗読が変わるたびに呼ぶ。文の数が合わないページは使わない（ずれた音を流さないため） */
export function setNarration(m, catalog = []) {
  meta = m || null; texts = new Map(); pages = new Map(); if (!meta) return;
  const have = new Set(meta.have);
  catalog.forEach((e) => {
    const t = meta.timing.pages[e.id]; if (!t) return;
    const s = e.cards.filter((c) => c.t === 'sentence'); if (s.length !== t.length) return;
    const list = s.map((c, i) => ({ id: e.id, i, en: c.en, ja: c.ja, t: t[i][0], from: t[i][1], to: t[i][2], cuts: t[i][3] || [] }));
    if (list.every((x) => have.has(x.t))) pages.set(e.id, list);
    list.forEach((x) => { if (have.has(x.t) && !texts.has(same(x.en))) texts.set(same(x.en), x); });
  });
}
export const clipFor = (text) => texts.get(same(text));
export const clipsOf = (id) => pages.get(id) || null;
export const voicedPages = () => pages;

/** 1文を、朗読の息つぎで区切る。戻り値は [{ en, t, from, to }] */
export function unitsOf(clip) {
  const w = clip.en.split(/\s+/).filter(Boolean), at = [0, ...clip.cuts.map((c) => c[0]), w.length], sec = [clip.from, ...clip.cuts.map((c) => c[1]), clip.to];
  return at.slice(0, -1).map((a, i) => ({ en: w.slice(a, at[i + 1]).join(' '), t: clip.t, from: sec[i], to: sec[i + 1] })).filter((u) => u.en);
}

/* ---------- 流す ---------- */
let audio = null, turn = 0, release = null, track = '', speed = 1;
const urls = new Map();
export const setReadSpeed = (v) => { speed = v || 1; if (audio) audio.playbackRate = speed; };
const urlOf = async (n) => {
  if (!urls.has(n)) { const b = await getLocal(keyOf(meta.timing.book, n)); if (!b) throw new Error('この端末に朗読がありません。'); urls.set(n, URL.createObjectURL(b)); }
  return urls.get(n);
};
/** 押してすぐ鳴るように、先に読んでおく（iPhone は、押してから間があくと鳴らないことがある） */
export const warm = (n) => { if (meta) urlOf(n).catch(() => {}); };
export const stopClip = () => { turn++; if (audio && !audio.paused) audio.pause(); if (release) { const f = release; release = null; f(false); } };

/** 続いている文をまとめて、流す区間（runs）にする。starts は、流し始めから数えた各文の始まりの秒 */
export function runsOf(list) {
  const runs = [], starts = []; let past = 0;
  list.forEach((c) => {
    const r = runs[runs.length - 1];
    if (r && r.t === c.t && c.from >= r.to - 0.1 && c.from - r.to < 3) { starts.push(past + c.from - r.from); r.to = c.to; }
    else { if (r) past += r.to - r.from; starts.push(past); runs.push({ t: c.t, from: c.from, to: c.to }); }
  });
  return { runs, starts };
}
/** 区間を順に流す。最後まで流れたら true、途中で止められたら false */
export async function playClips(list, onTime) {
  stopClip(); const id = turn, { runs } = runsOf(list);
  const len = (a) => a.reduce((n, r) => n + r.to - r.from, 0);
  for (let i = 0; i < runs.length; i++) {
    const past = len(runs.slice(0, i)), tell = (x) => onTime && onTime(past + x, len(runs));
    if (!(await playRun(runs[i], id, tell))) return false;
  }
  return id === turn;
}
async function playRun(r, id, onTime) {
  if (!audio) { audio = new Audio(); audio.preload = 'auto'; }
  const url = await urlOf(r.t); if (id !== turn) return false;
  if (track !== url) {
    track = url; audio.src = url;
    await new Promise((ok, ng) => { audio.onloadedmetadata = ok; audio.onerror = () => { track = ''; ng(new Error('朗読を読めませんでした。')); }; });
    if (id !== turn) return false;
  }
  audio.currentTime = r.from; audio.playbackRate = speed;
  await audio.play(); if (id !== turn) return false;
  return new Promise((done) => {
    const end = (v) => { clearInterval(clock); if (release === end) release = null; done(v); };
    release = end;
    const clock = setInterval(() => {
      if (id !== turn) return end(false);
      onTime(Math.max(0, audio.currentTime - r.from));
      if (audio.currentTime >= r.to || audio.ended) { audio.pause(); return end(true); }
      return undefined;
    }, 20);
  });
}
