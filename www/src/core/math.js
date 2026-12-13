// 纯函数工具，不依赖 Phaser。

export function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function dist2(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  return dx * dx + dy * dy;
}

export function randRange(min, max) {
  return min + Math.random() * (max - min);
}

export function randInt(min, max) {
  return Math.floor(randRange(min, max + 1));
}

export function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

// 按 weight 字段加权随机抽取 count 个不重复元素
export function weightedSample(items, count) {
  const pool = items.slice();
  const out = [];
  while (out.length < count && pool.length > 0) {
    let total = 0;
    for (const it of pool) total += it.weight ?? 1;
    let r = Math.random() * total;
    let idx = 0;
    for (; idx < pool.length - 1; idx++) {
      r -= pool[idx].weight ?? 1;
      if (r <= 0) break;
    }
    out.push(pool[idx]);
    pool.splice(idx, 1);
  }
  return out;
}

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m < 10 ? '0' : ''}${m}:${r < 10 ? '0' : ''}${r}`;
}

// 土系击退的距离衰减（用户 12-13：击飞距离跟怪和中心的距离成反比——靠得近的飞得远，边缘的只轻轻推一下）
// d = 怪到震源的距离，r = 这次震地的半径；返回击退力度倍数：中心 1.2 → 边缘 0.15
export function knockFalloff(d, r) {
  const t = r > 0 ? clamp(d / r, 0, 1) : 1;
  return 0.15 + 1.05 * (1 - t);
}
