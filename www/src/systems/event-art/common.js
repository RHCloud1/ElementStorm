// 随机事件的美术（Claude，T-093～095）：公用画法。全部用 Graphics 画，不用贴图、不取逻辑随机数。
export function poly(g, pts, color, alpha = 1) {
  g.fillStyle(color, alpha).beginPath().moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  g.closePath().fillPath();
}

export function line(g, pts, w, color, alpha = 1, close = false) {
  g.lineStyle(w, color, alpha).beginPath().moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  if (close) g.closePath();
  g.strokePath();
}

export function mix(a, b, t) {
  const k = Math.max(0, Math.min(1, t));
  const m = (s) => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * k) << s;
  return m(16) | m(8) | m(0);
}

export const clamp01 = (v) => Math.max(0, Math.min(1, v));

// 触发后的一次性小动画：跟着战斗场景的 update 走（选卡时场景暂停，动画等回来再放，不拖延选卡），放完自己销毁
export function burst(gs, depth, time, draw) {
  const g = gs.add.graphics().setDepth(depth);
  let t = 0;
  const tick = (_, ms) => {
    t += Math.min(ms, 50) / 1000;
    g.clear();
    if (t >= time) { stop(); return; }
    draw(g, t / time);
  };
  const stop = () => { gs.events.off('update', tick); gs.events.off('shutdown', stop); if (g.scene) g.destroy(); };
  gs.events.on('update', tick);
  gs.events.once('shutdown', stop);
  return stop;
}

// 贴地的范围纹：断续弧段依次发亮，半径就是实际触发半径
export function rangeRing(g, r, t, near, color, bright) {
  g.fillStyle(color, 0.05 + 0.05 * near).fillCircle(0, 0, r);
  const n = 12;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2 + t * 0.12;
    const wave = 0.5 + 0.5 * Math.sin(t * 2.2 - i * (Math.PI * 2 / n) * 2);
    g.lineStyle(i % 3 === 0 ? 4 : 2.5, mix(color, bright, wave * 0.6 + near * 0.4), 0.3 + 0.4 * wave + 0.3 * near);
    g.beginPath().arc(0, 0, r, a0, a0 + (Math.PI * 2 / n) * 0.62).strokePath();
  }
}
