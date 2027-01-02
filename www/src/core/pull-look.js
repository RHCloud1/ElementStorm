// 掉落物被吸过来的样子：先轻轻抬一下，飞到身边时缩小收进去（大纲第 14 章「磁吸先轻抬、再加速、最后收束」）
/**
 * @module M07
 * @feature ES-PULL-02
 * @owner Claude（设计 Codex 第 14 章；外观 Codex）
 * @status REVIEW
 * @contract 只给画面用：k = 大小倍数，up = 抬高多少像素；不碰位置、速度和什么时候拿到
 * @depends 无
 * @verify tools/test/check-pull-look.mjs
 * @evidence pending
 * @completed pending
 */
export const PULL_LOOK = { lift: 0.18, up: 16, grow: 0.3, near: 110, small: 0.45 }; // 抬多久（秒）、多高、大多少；离身边多近开始缩、缩到几成

// t = 被吸住多久（秒），d = 离主角多远
export function pullLook(t, d) {
  const P = PULL_LOOK, a = t < P.lift ? Math.sin((t / P.lift) * Math.PI) : 0;
  const c = d < P.near ? P.small + (1 - P.small) * (d / P.near) : 1;
  return { k: (1 + P.grow * a) * c, up: P.up * a };
}
