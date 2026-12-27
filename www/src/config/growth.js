// 成品成长（T-116 / T-117，V3.1 第 07 章「合成后还要不要继续养」；试验玩法 grow，默认关）：
//   五种融合成品还能再长 GROW_MAX 次，每次从两个来源元素里选一边，消耗和普通选卡一样。混着选 = 两边已有的变化都留着，没有额外的双份奖励。
//   mods 是每选一次加多少（叠在融合配方的数上面），没有写的数一律不动，所以一次都没长 = 和现在的成品完全一样。数值 REVIEW。
//   没有加号的键是觉醒（专精键）的深化（T-118 同成本对照）：同样一次选卡、最多三次，只有一个方向，不直接加伤害。
//   不许做的：多一个常驻黑洞、无限扩散、改已经认可的画面、扩大极寒奇点的吸弹范围（负责人 12-24 定过不变）。
export const GROW_MAX = 3;

export const GROWTHS = {
  'fire+wind': [
    { el: 'fire', name: '余焰', desc: '地上的火多烧 1 秒', mods: { trailLifeAdd: 1 } },
    { el: 'wind', name: '远行', desc: '旋风多刮三成时间，能走到后一批怪', mods: { lifeMul: 0.3 } },
  ],
  'light+thunder': [
    { el: 'light', name: '稳焦', desc: '主光束换目标时，多留住三成专注', mods: { mainKeep: 0.3 } },
    { el: 'thunder', name: '追猎', desc: '分出去的光束转向精英、首领时，多留住三成专注', mods: { sideKeep: 0.3 } },
  ],
  'ice+void': [
    { el: 'ice', name: '残寒', desc: '黑洞散掉以后，原地再吸 0.4 秒子弹', mods: { absorbAfter: 0.4 } },
    { el: 'void', name: '收束', desc: '黑洞靠里一半的吸力再加三成', mods: { innerPullMul: 0.3 } },
  ],
  'poison+water': [
    { el: 'poison', name: '久毒', desc: '毒潭多留 1.2 秒，能等到下一批怪', mods: { poolLifeAdd: 1.2 } },
    { el: 'water', name: '远浪', desc: '炸开的毒浪多冲两成远', mods: { jetFar: 0.2 } },
  ],
  'light+void': [
    { el: 'light', name: '聚光', desc: '照着同一只怪，伤害上限再加两成', mods: { rampMaxMul: 0.2 } },
    { el: 'void', name: '牵引', desc: '光束两边吸得更宽、更快，贴着你的不吸', mods: { pullToBeam: 50, pullWidth: 25, pullCalm: 1 } },
  ],
  laser: [{ el: 'light', name: '守焦', desc: '照着的怪跑开又回来，1 秒内专注不清零；换别的怪照旧清零', mods: { relock: 1 } }],
  guard: [{ el: 'earth', name: '重铸', desc: '岩甲掉了以后，2 秒内再挨一下就补回原来的层数', mods: { plateBack: 2 } }],
};
