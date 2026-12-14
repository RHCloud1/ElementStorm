// 纯函数工具，不依赖 Phaser。
import { rand } from './rng.js';

export function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function dist2(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  return dx * dx + dy * dy;
}

export function randRange(min, max) {
  return min + rand() * (max - min);
}

export function randInt(min, max) {
  return Math.floor(randRange(min, max + 1));
}

export function pick(arr) {
  return arr[Math.floor(rand() * arr.length)];
}

// 按 weight 字段加权随机抽取 count 个不重复元素
export function weightedSample(items, count) {
  const pool = items.slice();
  const out = [];
  while (out.length < count && pool.length > 0) {
    let total = 0;
    for (const it of pool) total += it.weight ?? 1;
    let r = rand() * total;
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

// 土系击退的距离衰减（用户 12-13：击飞距离跟怪和中心的距离成反比——靠得近的飞得远，边缘的只轻轻推一下；
// 12-14：近距离再远一点，做成反比例函数，越远效果越不明显）。t = d / r（0 中心 → 1 边缘）：
//   inverseFalloff = (1 - t) / (1 + k·t)，k = 3：中心 1 → t=0.1 0.69 → t=0.3 0.37 → t=0.5 0.2 → 边缘 0
//   d0：从这个距离开始算衰减（岩盾用"贴身"距离 = 主角半径 + 怪的半径，贴着主角的怪 t = 0）
export function inverseFalloff(d, r, d0 = 0, k = 3) {
  const t = r > d0 ? clamp((d - d0) / (r - d0), 0, 1) : 1;
  return (1 - t) / (1 + k * t);
}
// 击退力度倍数：中心 1.45 → 边缘 0.08
export function knockFalloff(d, r) {
  return 0.08 + 1.37 * inverseFalloff(d, r);
}
// 眩晕倍数：中心 1（完整眩晕）→ 边缘 0.25（只有个小眩晕）
export function stunFalloff(d, r) {
  return 0.25 + 0.75 * inverseFalloff(d, r);
}
// 击退速度 → 实际被推开的距离：enemy-manager 里击退速度每秒 ×e^-8 衰减，60 帧下总位移 ≈ 速度 × 0.1335；
// 想把怪推开 px 像素，给的击退速度 = px × KB_PER_PX（再 × 敌人的击退抗性 / 韧性）
export const KB_PER_PX = 7.5;

// 第三轮对照实验（Codex 设计复核 docs/design-review-v2.md）用：敌人预计多久撞上主角（秒）。不动 / 被控的怪返回 Infinity
export function timeToContact(e, p) {
  const d = Math.hypot(e.x - p.x, e.y - p.y) - (e.radius + p.radius);
  if (d <= 0) return 0;
  const sp = (e.speed || 0) * (e.slowMul ?? 1);
  if (sp <= 1 || e.frozen > 0 || e.stun > 0 || e.airborne > 0) return Infinity;
  return d / sp;
}
