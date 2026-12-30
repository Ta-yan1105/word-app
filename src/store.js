// 端末の中の保存（IndexedDB）と、端末どうしの同期（Firestore）
// 教材の本文はこの端末の中だけに置く。送るのは進捗・記録・自分で足した語句だけ
import { emptyState, mergeState, dayOf, dayParts } from './engine';

/* ---------- 端末の中 ---------- */
const open = () => new Promise((ok, ng) => {
  const r = indexedDB.open('redline', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result); r.onerror = () => ng(r.error);
});
let dbp = null;
const store = async (mode) => { dbp = dbp || open(); return (await dbp).transaction('kv', mode).objectStore('kv'); };
const wrap = (r) => new Promise((ok, ng) => { r.onsuccess = () => ok(r.result); r.onerror = () => ng(r.error); });
export const getLocal = async (k) => wrap((await store('readonly')).get(k));
export const setLocal = async (k, v) => wrap((await store('readwrite')).put(v, k));
export const delLocal = async (k) => wrap((await store('readwrite')).delete(k));

export const loadState = async () => mergeState(emptyState(), await getLocal('state'));

export const deviceId = () => {
  let d = localStorage.getItem('redline_device');
  if (!d) { d = Math.random().toString(36).slice(2, 7); localStorage.setItem('redline_device', d); }
  return d;
};

/* ---------- 端末ごとの設定 ---------- */
const DEFAULTS = { start: 'shelf', style: 'type', rate: 1.1, mute: false, vary: true, voice: '', auto: true, off: [], minutes: 10, gap: 1, drive: 'ja', rec: 'none', logs: true, decks: false, card: { mode: 'pe', date: '', book: null, ids: [], mix: true }, cardJa: false, pen: false, pointLang: 'en', read: { mode: 'c', date: '', book: null, ids: [], vol: 2 }, drill: { form: 'mix', date: '', book: '', ids: [] }, hear: { mode: 'q', date: '', book: null, ids: [], first: true, fill: 'all', size: 5 }, talk: { what: 'all', date: '', book: null, ids: [] }, nrate: 1, shelf: { book: '', last: '' }, plan: { kind: 'ask', pick: 'due' }, quiz: { n: 5, kind: 'mix', lang: 'en' } };
export const loadSettings = () => { try { const s = { ...DEFAULTS, ...JSON.parse(localStorage.getItem('redline_settings') || '{}') }; if (s.nrate === 1.4) s.nrate = 1.5; return s; } catch (e) { return DEFAULTS; } };   // 1.4倍はなくしたので、近い速さにする
export const saveSettings = (s) => localStorage.setItem('redline_settings', JSON.stringify(s));

/** 旧版の束。この端末に残っているものを読む（書き換えはしない） */
export const oldDecks = () => {
  try { return (JSON.parse(localStorage.getItem('redline_decks') || '[]') || []).filter((d) => d && !d.nameKey && Array.isArray(d.cards) && d.cards.length); } catch (e) { return []; }
};

/* ---------- 同期 ---------- */
const pipe = async (data, stream) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(stream)).arrayBuffer());
const pack = (o) => pipe(new TextEncoder().encode(JSON.stringify(o)), new CompressionStream('gzip'));
const unpack = async (b) => JSON.parse(new TextDecoder().decode(await pipe(b, new DecompressionStream('gzip'))));

let fb = null;
const firebase = async () => {
  if (!fb) { const [f, a, s] = await Promise.all([import('./firebase'), import('firebase/auth'), import('firebase/firestore')]); fb = { ...f, a, s }; }
  return fb;
};
export const watchUser = async (cb) => { const f = await firebase(); return f.a.onAuthStateChanged(f.auth, cb); };
export const signIn = async () => { const f = await firebase(); return f.a.signInWithPopup(f.auth, f.provider); };
export const signOut = async () => { const f = await firebase(); return f.a.signOut(f.auth); };

/** 置いてある進捗と合流させて、書き戻す。旧版の箱・束（boxes / decks）には触れない */
export async function sync(uid, state) {
  const f = await firebase(), ref = f.s.doc(f.db, 'users', uid);
  const snap = await f.s.getDoc(ref), data = snap.exists() ? snap.data() : {};
  const theirs = data.solo ? await unpack(data.solo.toUint8Array()) : null;
  const merged = mergeState(state, theirs);
  await f.s.setDoc(ref, { solo: f.s.Bytes.fromUint8Array(await pack(merged)), soloAt: Date.now() }, { merge: true });
  return { merged, decks: data.decks };
}

/** これまでどおり、学習ログ（logs）にも1回分を残す */
export async function writeStudyLog(uid, seconds, count) {
  const f = await firebase(), now = Date.now(), p = dayParts(dayOf(now)), z = (n) => String(n).padStart(2, '0');
  await f.s.addDoc(f.s.collection(f.db, 'logs'), {
    uid, date: `${p.y}-${z(p.m)}-${z(p.d)}`, minutes: Math.max(1, Math.round(seconds / 60)), categories: ['Vocabulary'],
    content: 'App: REDLINE', reflection: `${count}問`, quality: 100, timestamp: now,
  });
}
