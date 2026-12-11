// 精英怪与 Boss 的节奏和技能数值（逻辑在 systems/bosses.js）。
// 精英 = 普通怪的强化版（更大、金色描边、血量/伤害更高、难击退），必掉宝箱（宝箱 = 一次免费升级）。
// Boss 每 5 分钟一个（P3 关卡制后改为按关卡配置）；第一个是石巨人：砸地（预警圈）+ 召唤小怪。

export const ELITE = {
  firstAt: 60,              // 第几秒开始出精英
  interval: [35, 50],       // 之后每隔多少秒一个（随机）
  hpMul: 8,
  dmgMul: 1.5,
  sizeMul: 1.45,            // 体型放大
  knockbackResist: 0.6,
  xpMul: 5,
};

export const BOSS = {
  every: 300,               // 每 5 分钟一个 Boss
  warnTime: 3,              // 出现前多少秒显示"BOSS 来袭"
  order: ['golem'],         // 依次出现的 Boss（循环）
  gemCount: 24,             // 死亡时爆出的经验水晶数量
  gemValue: 12,
};

// 各 Boss 的技能
export const BOSS_SKILLS = {
  golem: {
    slam: { every: 4.5, warn: 1.0, radius: 170, damage: 26 },   // 在玩家脚下画预警圈，1 秒后砸地
    summon: { every: 10, count: 6, type: 'slime', radius: 90 },  // 召唤一圈小怪
  },
};
