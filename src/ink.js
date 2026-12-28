// 手書きの線：形の計算だけ（画面に依存しない）。1本の線は { red, p: [[x, y, 太さ], …] }
export const LINE = 56;                                        // 罫線の間隔（px）

/** 筆圧から線の太さを決める。指とマウスは、いつも同じ太さ */
export const widthOf = (type, pressure) => (type === 'pen' ? 1.1 + Math.min(1, pressure || 0) * 2.8 : 2.3);
/** 英文の長さと欄の幅から、はじめに出す行数を決める（1文字およそ19px。広い画面では、ゆったり4行から） */
export const rowsFor = (text, width) => Math.min(9, Math.max(width > 560 ? 4 : 3, Math.ceil((String(text || '').length * 19) / Math.max(200, width)) + 1));
export const bottomOf = (strokes) => strokes.reduce((m, s) => s.p.reduce((n, q) => Math.max(n, q[1]), m), 0);

const near = (x, y, [ax, ay], [bx, by]) => {
  const dx = bx - ax, dy = by - ay, d = dx * dx + dy * dy, t = d ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / d)) : 0;
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
};
/** 消しゴムが線に触れたか */
export const touches = (s, x, y, r) => (s.p.length === 1 ? Math.hypot(x - s.p[0][0], y - s.p[0][1]) <= r : s.p.some((q, i) => i > 0 && near(x, y, s.p[i - 1], q) <= r));

/** 線の i 番目の点までを描き足す。点と点のまん中をなめらかにつなぐ */
export function drawPoint(ctx, p, i) {
  const [x, y, w] = p[i];
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath();
  if (!i) { ctx.arc(x, y, w / 2, 0, Math.PI * 2); ctx.fill(); return; }
  const [ax, ay, aw] = p[i - 1], mx = (ax + x) / 2, my = (ay + y) / 2;
  ctx.lineWidth = (aw + w) / 2;
  if (i === 1) { ctx.moveTo(ax, ay); ctx.lineTo(mx, my); }
  else { const [bx, by] = p[i - 2]; ctx.moveTo((bx + ax) / 2, (by + ay) / 2); ctx.quadraticCurveTo(ax, ay, mx, my); }
  ctx.stroke();
}
/** 最後の点まで線を伸ばす */
export function drawEnd(ctx, p) {
  const n = p.length; if (n < 2) return;
  const [ax, ay] = p[n - 2], [x, y, w] = p[n - 1];
  ctx.lineCap = 'round'; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo((ax + x) / 2, (ay + y) / 2); ctx.lineTo(x, y); ctx.stroke();
}
