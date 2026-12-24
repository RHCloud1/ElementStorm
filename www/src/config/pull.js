// 吸力怎么随距离变弱（黑洞、虚空龙卷共用；ES-PULL-01）。
// 负责人 12-24：「我发现其实不是吸取范围太大 是吸力太强」「增加离黑洞距离越远吸力越弱 感觉可以用万有引力公式来设计 … 线性的也行 看看哪个效果比较好」「吸取范围可以改回改动前的最初版本」。
//   吸得到的范围 = 看得见的外圈；中间的黑球（core）里最强，出了黑球按 law 变弱，出了外圈没有吸力。
//   gravity 万有引力：和距离的平方成反比（两倍远只剩四分之一）。linear 直线：从黑球边匀着减到外圈的 edge。
// 训练场的技能面板里可以切换，自己比；正式打用这里写的 law。
export const PULL = { law: 'gravity', edge: 0.1 };

// 离中心 d 处的吸力是最强时的几成（0～1）。core 黑球半径，R 外圈半径
export function pullAt(d, core, R) {
  if (d > R) return 0;
  if (d <= core) return 1;
  return PULL.law === 'linear' ? 1 - ((1 - PULL.edge) * (d - core)) / (R - core) : (core / d) ** 2;
}
