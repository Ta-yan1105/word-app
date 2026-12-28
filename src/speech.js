// 読み上げ・声の文字起こし・録音・画面を消さない設定
// 朗読を取り込んである文は、人の朗読で流す。それ以外は、端末に入っている声だけを使う（料金はかからず、英文を外に送ることもない）
import { dayOf, hash } from './engine';
import { clipFor, playClips, setReadSpeed, stopClip } from './narration';

/* ---------- 読み上げ ---------- */
let conf = { mute: false, voice: '' }, current = 0, release = () => {};
const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
export const canSpeak = !!synth;
export const hush = () => { current++; stopClip(); if (synth) synth.cancel(); release(); release = () => {}; };
/** 画面が変わるたびに App.js から呼ばれる */
export const setSound = (c) => { conf = { ...conf, ...c }; if (c.read) setReadSpeed(c.read); if (conf.mute) hush(); };

// Mac / iPhone には効果音のような声も入っているので、使える声だけを名前で選び、自然なものを先に並べる
// Mac の Microsoft Edge で開くと、無料の自然な声（Online (Natural)）が使える
const GOOD = /Samantha|Alex|Ava|Allison|Susan|Tom|Evan|Nathan|Joelle|Noelle|Zoe|Daniel|Kate|Serena|Oliver|Stephanie|Jamie|Karen|Lee|Matilda|Moira|Fiona|Tessa|Rishi|Aaron|Nicky|Google (US|UK)|Microsoft/;
const rank = (v) => { const s = v.name + v.voiceURI; return /natural/i.test(s) ? 6 : /premium|プレミアム/i.test(s) ? 5 : /enhanced|拡張/i.test(s) ? 4 : /^Google/.test(v.name) ? 3 : /Samantha|Daniel/.test(v.name) ? 2 : 1; };
const near = (v) => (v.lang === 'en-US' ? 2 : /^en[-_](GB|AU|CA)/.test(v.lang) ? 1 : 0);
const list = (re) => (synth ? synth.getVoices().filter((x) => re.test(x.lang) && !/undefined/.test(x.name)).sort((a, b) => rank(b) - rank(a) || near(b) - near(a)) : []);
export const englishVoices = () => { const v = list(/^en[-_]/), good = v.filter((x) => GOOD.test(x.name)); return good.length ? good : v.slice(0, 1); };
if (synth && synth.addEventListener) synth.addEventListener('voiceschanged', () => synth.getVoices());

/** 聞き取りの声は、同じ日の同じ文では変えない（聞き直しで声が変わらないように） */
const pickBy = (a, text) => a[parseInt(hash(text + dayOf()).slice(-5), 36) % a.length];

/** 読み終わると解決する。途中で hush() や次の speak() が呼ばれたら false を返す */
export function speak(text, { lang = 'en', rate = 1, vary = false } = {}) {
  const t = String(text || '').replace(/[*〜～…]/g, ' ').replace(/\s+/g, ' ').trim();
  hush();
  const clip = lang === 'en' && !conf.mute && clipFor(text);
  if (clip) return playClips([clip]).catch(() => true);
  if (!synth || conf.mute || !t) return Promise.resolve(true);
  const id = current;
  return new Promise((done) => {
    const u = new SpeechSynthesisUtterance(t);
    u.lang = lang === 'ja' ? 'ja-JP' : 'en-US'; u.rate = lang === 'ja' ? 1 : rate;
    if (lang === 'ja') { const all = list(/^ja/), v = all.find((x) => rank(x) > 2) || all.find((x) => /Kyoko|Otoya/.test(x.name)) || all[0]; if (v) u.voice = v; }
    else {
      const all = englishVoices(), best = all.filter((v) => rank(v) === rank(all[0]) && near(v)).slice(0, 5);
      const v = vary && best.length > 1 ? pickBy(best, t) : all.find((x) => x.name === conf.voice) || all[0];
      if (v) { u.voice = v; u.lang = v.lang; }
    }
    let over = false;
    const end = () => { if (over) return; over = true; clearTimeout(guard); done(id === current); };
    const guard = setTimeout(end, 4000 + (t.length * (lang === 'ja' ? 320 : 130)) / rate);   // 終了の合図が来ない端末がある
    release = end; u.onend = end; u.onerror = end;
    synth.speak(u);
  });
}

/* ---------- 声の文字起こし ---------- */
const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
export const canDictate = !!SR;
export function dictate({ onText, onEnd, onError }) {
  const r = new SR(); let fixed = '', live = true;
  r.lang = 'en-US'; r.interimResults = true; r.continuous = true;
  r.onresult = (e) => {
    let now = '';
    for (let i = e.resultIndex; i < e.results.length; i++) { if (e.results[i].isFinal) fixed += e.results[i][0].transcript + ' '; else now += e.results[i][0].transcript; }
    onText((fixed + now).replace(/\s+/g, ' ').trim());
  };
  r.onerror = (e) => { live = false; if (e.error !== 'no-speech' && e.error !== 'aborted') onError(e.error); };
  r.onend = () => { live = false; onEnd(); };
  try { r.start(); } catch (e) { onError('start'); onEnd(); }
  return { stop: () => { if (live) r.stop(); } };
}

/* ---------- 録音 ---------- */
export const canRecord = typeof window !== 'undefined' && !!window.MediaRecorder && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
export async function record() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mr = new MediaRecorder(stream), parts = [];
  mr.ondataavailable = (e) => parts.push(e.data);
  mr.start();
  return {
    stop: () => new Promise((done) => {
      mr.onstop = () => { stream.getTracks().forEach((t) => t.stop()); done(URL.createObjectURL(new Blob(parts, { type: mr.mimeType }))); };
      mr.stop();
    }),
  };
}

/* ---------- 画面を消さない ---------- */
export async function keepAwake() {
  try { const lock = await navigator.wakeLock.request('screen'); return () => lock.release().catch(() => {}); } catch (e) { return () => {}; }
}
