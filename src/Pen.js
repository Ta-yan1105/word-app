// 手書きの欄：Apple Pencil・指・マウスで書く。答え合わせのあとは、赤で書き直せる
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { LINE, bottomOf, drawEnd, drawPoint, rowsFor, touches, widthOf } from './ink';

const KEY = 'redline_pencil';
let pencil = false; try { pencil = localStorage.getItem(KEY) === '1'; } catch (e) { /* 覚えられなくても書ける */ }   // 1度でもペンで書いたら、手のひらや指の線は入れない
let busy = 0;                                                  // 最後に書いた時刻
/** 書いている最中か。手のひらがボタンに当たって答えが開かないように、画面側で確かめる */
export const isWriting = () => Date.now() - busy < 350;

/** red: 答え合わせのあと（元の字は残し、赤で書き足す）／text: 行数の見当を付けるための英文 */
export default function Pen({ red = false, text = '', label = '手書きの欄' }) {
  const canvas = useRef(null), box = useRef(null), ink = useRef([]), past = useRef([]), size = useRef({ w: 0, base: 0, k: 1 }), live = useRef(null);
  const [rows, setRows] = useState(0), [erase, setErase] = useState(false), [n, setN] = useState(0), [back, setBack] = useState(0);   // n: 線の数／back: 戻せる回数
  const mode = useRef({}); mode.current = { red, erase };

  const paint = useCallback(() => {
    const c = canvas.current; if (!c || !size.current.w) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1), w = size.current.w, h = c.clientHeight, css = getComputedStyle(c), ctx = c.getContext('2d');
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c.width, c.height); ctx.setTransform(dpr * size.current.k, 0, 0, dpr * size.current.k, 0, 0);
    size.current.ink = css.color; size.current.red = css.getPropertyValue('--red').trim() || '#d3132f';
    ink.current.forEach((s) => { ctx.strokeStyle = ctx.fillStyle = s.red ? size.current.red : size.current.ink; s.p.forEach((_, i) => drawPoint(ctx, s.p, i)); drawEnd(ctx, s.p); });
  }, []);
  const put = useCallback((next) => { past.current.push(ink.current); ink.current = next; setN(next.length); setBack(past.current.length); }, []);

  // 向きを変えて欄がせまくなったら、書いた字を縮めて収める
  useLayoutEffect(() => {
    const el = box.current, fit = () => {
      const w = el.clientWidth; if (!w) return;
      size.current.w = w; size.current.k = size.current.base ? Math.min(1, w / size.current.base) : 1;
      setRows((r) => Math.max(r || rowsFor(text, w), Math.ceil((bottomOf(ink.current) * size.current.k) / LINE))); paint();
    };
    fit(); const ro = new ResizeObserver(fit); ro.observe(el);
    const dark = window.matchMedia('(prefers-color-scheme: dark)'); dark.addEventListener('change', paint);
    return () => { ro.disconnect(); dark.removeEventListener('change', paint); };
  }, [paint, text]);
  useLayoutEffect(paint, [rows, paint]);
  useEffect(() => { past.current = []; setBack(0); setErase(false); }, [red]);   // 答え合わせのあとは、元の字を消したり戻したりしない

  useEffect(() => {
    const c = canvas.current, ctx = c.getContext('2d');
    const at = (e) => { const r = c.getBoundingClientRect(), { k } = size.current; return [(e.clientX - r.left) / k, (e.clientY - r.top) / k]; };
    const rub = (e) => { const [x, y] = at(e), left = ink.current.filter((s) => (mode.current.red && !s.red) || !touches(s, x, y, 12 / size.current.k)); if (left.length !== ink.current.length) { if (!live.current.rubbed) { live.current.rubbed = true; put(left); } else { ink.current = left; setN(left.length); } paint(); } };
    const add = (e) => {
      const s = live.current.s, [x, y] = at(e), last = s.p[s.p.length - 1];
      if (last && Math.hypot(x - last[0], y - last[1]) < 0.8) return;
      const w = widthOf(e.pointerType, e.pressure); s.p.push([x, y, last ? last[2] * 0.6 + w * 0.4 : w]);   // 太さは急に変えない
      ctx.strokeStyle = ctx.fillStyle = s.red ? size.current.red : size.current.ink; drawPoint(ctx, s.p, s.p.length - 1);
    };
    const down = (e) => {
      if (e.button > 0) return;
      if (e.pointerType === 'pen') { if (!pencil) { pencil = true; try { localStorage.setItem(KEY, '1'); } catch (x) { /* 同上 */ } } if (live.current && live.current.type !== 'pen') { live.current = null; paint(); } }   // 先に触れていた手のひらの線は捨てる
      else if (e.pointerType === 'touch' && pencil) return;
      if (live.current) return;
      e.preventDefault(); busy = Date.now(); try { c.setPointerCapture(e.pointerId); } catch (x) { /* なくても書ける */ }
      live.current = { id: e.pointerId, type: e.pointerType, erase: mode.current.erase || (e.buttons & 32) > 0 };
      if (live.current.erase) { rub(e); return; }
      size.current.base = Math.max(size.current.base, size.current.w / size.current.k);
      live.current.s = { red: mode.current.red, p: [] }; add(e);
    };
    const move = (e) => {
      const l = live.current; if (!l || l.id !== e.pointerId) return; e.preventDefault(); busy = Date.now();
      const all = e.getCoalescedEvents ? e.getCoalescedEvents() : []; (all.length ? all : [e]).forEach(l.erase ? rub : add);
    };
    const up = (e) => {
      const l = live.current; if (!l || l.id !== e.pointerId) return; live.current = null; busy = Date.now();
      if (l.erase) return;
      if (e.type === 'pointercancel' && l.type !== 'pen') { paint(); return; }
      drawEnd(ctx, l.s.p); put([...ink.current, l.s]);
      setRows((r) => (r < 16 && bottomOf([l.s]) * size.current.k > (r - 1) * LINE ? r + 1 : r));   // いちばん下の行に書いたら、1行足す
    };
    const hold = (e) => e.preventDefault();                    // Safari が、ペンの動きをスクロールや文字の選択に使わないように
    c.addEventListener('pointerdown', down); c.addEventListener('pointermove', move); c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('touchstart', hold, { passive: false }); c.addEventListener('touchmove', hold, { passive: false });
    return () => { c.removeEventListener('pointerdown', down); c.removeEventListener('pointermove', move); c.removeEventListener('pointerup', up); c.removeEventListener('pointercancel', up); c.removeEventListener('touchstart', hold); c.removeEventListener('touchmove', hold); c.width = 0; };
  }, [paint, put]);

  const undo = () => { ink.current = past.current.pop() || []; setN(ink.current.length); setBack(past.current.length); paint(); };
  const own = red ? ink.current.filter((s) => s.red).length : n;
  const clear = () => { put(red ? ink.current.filter((s) => !s.red) : []); paint(); };
  const tap = (f) => (e) => { e.currentTarget.blur(); f(); };
  return (
    <div className={'pen' + (red ? ' red-ink' : '')}>
      <div className="pentools">
        <small>{red ? '赤で直せます' : pencil ? 'ペンで書く' : 'ペンか指で書く'}</small>
        <button aria-pressed={erase} onClick={tap(() => setErase(!erase))}>消しゴム</button>
        <button disabled={!back} onClick={tap(undo)}>一つ戻す</button>
        <button disabled={!own} onClick={tap(clear)}>{red ? '赤を消す' : '全部消す'}</button>
      </div>
      <div ref={box} className={'paper' + (erase ? ' erasing' : '')}><canvas ref={canvas} role="img" aria-label={label} style={{ height: (rows || 2) * LINE }} /></div>
    </div>
  );
}
