// 黑洞的规则数值（weapons/black-hole.js 用：普通暗、极寒奇点、虚空龙卷共用）。
// 一、吸力怎么随距离变弱。负责人 12-24：「我发现其实不是吸取范围太大 是吸力太强」「增加离黑洞距离越远吸力越弱 感觉可以用万有引力公式来设计 … 线性的也行 看看哪个效果比较好」「吸取范围可以改回改动前的最初版本」。
//   吸得到的范围 = 看得见的外圈；中间的黑球（core）里最强，出了黑球按 law 变弱，出了外圈没有吸力。黑洞的伤害也按这条曲线算。
//   gravity 万有引力：和距离的平方成反比（两倍远只剩四分之一）。linear 直线：从黑球边匀着减到外圈的 edge。
// 负责人 12-24 试过以后：「引力还可以」→ 定为 gravity。linear 只有训练场里还能换着比（负责人：训练场在完成开发之前都开着）。
/**
 * @module M01
 * @feature ES-PULL-01
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 吸得到的范围 = 看得见的外圈；挡弹 / 吸弹范围不归它管；没抓住的怪不免接触伤害
 * @depends M03/black-hole, M05/enemy-manager.setTenacity
 * @verify tools/test/check-pull.mjs
 * @evidence pending
 * @completed pending
 */
export const PULL = { law: 'gravity', edge: 0.1 };

// 离中心 d 处的吸力是最强时的几成（0～1）。core 黑球半径，R 外圈半径
export function pullAt(d, core, R) {
  if (d > R) return 0;
  if (d <= core) return 1;
  return PULL.law === 'linear' ? 1 - ((1 - PULL.edge) * (d - core)) / (R - core) : (core / d) ** 2;
}

// 二、被黑洞抓住的怪身子不占地方（ES-HOLE-01；负责人 12-24：「被引力捕获之后 小怪失去碰撞体积」），黑洞没了再长回来（systems/enemy-manager.js 读）：
//   back 几秒长回原来大小；长回来的时候和之后 rest 秒里，一堆怪散开的速度最多 spread（像素 / 秒），不会一下子弹开
export const BODY = { back: 1, rest: 0.6, spread: 240 };
