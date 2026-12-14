// 冰的特殊效果：挡飞行道具（用户 12-12：冰的特殊效果给打断飞行道具；融合后的新技能也都具备）。
// 带冰元素的技能（冰锥、冷冻光束、冰链、暴雪旋风、冰火两重天、冻土、永冻奇点……）的攻击范围碰到敌方子弹
// （远程怪 systems/behaviors.js、Boss 弹幕 systems/bosses.js）就把子弹打碎。
// 各技能按自己的形状调用：圆 blockCircle / 线段 blockSegment / 扇形 blockCone。返回打碎的数量。
import { HEX } from '../config/palette.js';

function lists(scene) {
  return [scene.behaviors?.shots, scene.bosses?.shots];
}

function shatter(scene, s) {
  s.life = 0;
  s.glow.setVisible(false);
  s.core.setVisible(false);
  scene.combat.burst(s.x, s.y, HEX.ice, 6, 'shard', { speed: 160, life: 300, scale: 0.18 });
  scene.shotsBlocked = (scene.shotsBlocked || 0) + 1; // 测试脚本读取
}

export function blockCircle(scene, x, y, r) {
  let n = 0;
  for (const list of lists(scene)) {
    if (!list) continue;
    for (const s of list) {
      if (!(s.life > 0)) continue;
      const rr = (s.radius ?? s.r ?? 10) + r;
      if ((s.x - x) ** 2 + (s.y - y) ** 2 > rr * rr) continue;
      shatter(scene, s);
      n++;
    }
  }
  return n;
}

export function blockSegment(scene, x1, y1, x2, y2, halfW) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const L2 = dx * dx + dy * dy || 1;
  let n = 0;
  for (const list of lists(scene)) {
    if (!list) continue;
    for (const s of list) {
      if (!(s.life > 0)) continue;
      const t = Math.max(0, Math.min(1, ((s.x - x1) * dx + (s.y - y1) * dy) / L2));
      const qx = x1 + dx * t - s.x;
      const qy = y1 + dy * t - s.y;
      const rr = (s.radius ?? s.r ?? 10) + halfW;
      if (qx * qx + qy * qy > rr * rr) continue;
      shatter(scene, s);
      n++;
    }
  }
  return n;
}

export function blockCone(scene, ox, oy, angle, L, half) {
  let n = 0;
  for (const list of lists(scene)) {
    if (!list) continue;
    for (const s of list) {
      if (!(s.life > 0)) continue;
      const d = Math.hypot(s.x - ox, s.y - oy);
      if (d > L) continue;
      let da = Math.atan2(s.y - oy, s.x - ox) - angle;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      if (Math.abs(da) > half) continue;
      shatter(scene, s);
      n++;
    }
  }
  return n;
}

// 光守「截光」（第六轮评审 docs/art/element-review-06.md）：找预计最早命中主角的敌方子弹（任意方向；远离 / 擦身而过的不算），
// 返回 { shot, t }；没有返回 null。只看会飞的子弹（射线、地面技能、预警圈不在这两张表里，本来就拦不了）。
export function soonestThreat(scene, player, maxT = 1.5) {
  let best = null;
  let bestT = maxT;
  for (const list of lists(scene)) {
    if (!list) continue;
    for (const s of list) {
      if (!(s.life > 0)) continue;
      const rx = s.x - player.x;
      const ry = s.y - player.y;
      const vv = (s.vx || 0) ** 2 + (s.vy || 0) ** 2;
      if (vv < 1) continue;
      const tc = -(rx * s.vx + ry * s.vy) / vv; // 最近点的时间
      if (tc < 0 || tc > s.life || tc >= bestT) continue; // 已经在远离 / 飞不到
      const cx = rx + s.vx * tc;
      const cy = ry + s.vy * tc;
      const hitR = (s.radius ?? s.r ?? 10) + player.radius;
      if (cx * cx + cy * cy > hitR * hitR) continue; // 擦身而过
      bestT = tc;
      best = s;
    }
  }
  return best ? { shot: best, t: bestT } : null;
}

export function shatterLight(scene, s, color) {
  s.life = 0;
  s.glow.setVisible(false);
  s.core.setVisible(false);
  scene.combat.burst(s.x, s.y, color, 6, 'spark', { speed: 200, life: 260, scale: 0.5 });
  scene.shotsIntercepted = (scene.shotsIntercepted || 0) + 1; // 测试脚本读取
}
