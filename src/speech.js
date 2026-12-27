// 読み上げ（音声合成）・声の文字起こし・画面を消さない設定

/* ---------- 読み上げ ---------- */
// Mac / iPhone には効果音のような声も入っているので、使える声だけを名前で選ぶ
const GOOD = /Samantha|Alex|Ava|Allison|Susan|Tom|Evan|Nathan|Joelle|Noelle|Zoe|Daniel|Kate|Serena|Oliver|Stephanie|Jamie|Karen|Lee|Matilda|Moira|Fiona|Tessa|Rishi|Aaron|Nicky|Google (US|UK)|Microsoft/;
const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
if (synth && synth.addEventListener) synth.addEventListener('voiceschanged', () => synth.getVoices());

export const englishVoices = () => {
  const v = synth ? synth.getVoices().filter((x) => /^en[-_]/.test(x.lang)) : [];
  const good = v.filter((x) => GOOD.test(x.name));
  return good.length ? good : v.slice(0, 1);
};
const japaneseVoice = () => {
  const v = synth ? synth.getVoices().filter((x) => /^ja/.test(x.lang)) : [];
  return v.find((x) => /Premium|Enhanced|拡張|プレミアム/.test(x.name)) || v.find((x) => /Kyoko|Otoya|Google/.test(x.name)) || v[0];
};
let current = 0;
export const canSpeak = !!synth;
export const hush = () => { current++; if (synth) synth.cancel(); };

/** 読み終わると解決する。途中で hush() や次の speak() が呼ばれたら false を返す */
export function speak(text, { lang = 'en', rate = 1, voice = '', vary = false } = {}) {
  if (!synth || !text) return Promise.resolve(true);
  hush();
  const id = current;
  return new Promise((done) => {
    const u = new SpeechSynthesisUtterance(text.replace(/[*〜～…]/g, ' '));
    u.lang = lang === 'ja' ? 'ja-JP' : 'en-US'; u.rate = rate;
    if (lang === 'ja') { const v = japaneseVoice(); if (v) u.voice = v; }
    else {
      const all = englishVoices();
      const v = vary && all.length > 1 ? all[Math.floor(Math.random() * all.length)] : all.find((x) => x.name === voice) || all[0];
      if (v) { u.voice = v; u.lang = v.lang; }
    }
    let over = false;
    const end = () => { if (over) return; over = true; clearTimeout(guard); done(id === current); };
    const guard = setTimeout(end, 4000 + (text.length * (lang === 'ja' ? 320 : 130)) / rate);   // 終了の合図が来ない端末がある
    u.onend = end; u.onerror = end;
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
