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

// 韧性（用户：精英怪韧性应该更强）：
//   ccMul 眩晕 / 浮空时长倍数；slowResist 减速抵抗（减速效果 × (1 - slowResist)）；
//   frostMax 冻结条上限：冻结效果不直接冻住，按"冻结秒数"累计（冷冻光束照射每秒 +frostRate），满了冻结 frostFreeze 秒，冻结结束后从 0 重新累计
export const TENACITY = {
  elite: { ccMul: 0.5, slowResist: 0.35, frostMax: 3, frostFreeze: 1.0 },
  boss:  { ccMul: 0.3, slowResist: 0.6,  frostMax: 6, frostFreeze: 0.8 },
};

export const BOSS = {
  every: 300,               // 每 5 分钟一个 Boss
  warnTime: 3,              // 出现前多少秒显示"BOSS 来袭"
  order: ['golem', 'tidejelly', 'magmafiend'], // 依次出现的 Boss（循环；关卡制后由关卡配置）
  gemCount: 24,             // 死亡时爆出的经验水晶数量
  gemValue: 12,
};

// 各 Boss 的技能（systems/bosses.js 按有哪些键来执行，每个技能独立计时）：
//   slam   在玩家脚下画预警圈，warn 秒后落下（圈内受伤）
//   summon 在身边召唤一圈小怪
//   volley 朝玩家扇形发射 count 发弹幕（spread = 扇形总角度，弧度），碰到玩家受伤
//   pools  在玩家附近 scatter 范围内画 count 个预警圈，落下后变成持续 life 秒的伤害地面（每 0.6 秒结算一次）
export const BOSS_SKILLS = {
  golem: {
    slam: { every: 4.5, warn: 1.0, radius: 170, damage: 26 },
    summon: { every: 10, count: 6, type: 'slime', radius: 90 },
  },
  // 潮渊水母：扇形水弹 + 大范围潮汐冲击 + 召唤蝙蝠群
  tidejelly: {
    volley: { every: 3.2, count: 7, spread: 1.0, speed: 230, damage: 14, radius: 16, life: 4 },
    slam: { every: 6.5, warn: 1.3, radius: 230, damage: 22 },
    summon: { every: 12, count: 8, type: 'bat', radius: 110 },
  },
  // 熔岩魔：熔岩池（持续伤害地面）+ 火球扇射 + 召唤史莱姆
  magmafiend: {
    pools: { every: 5, count: 3, warn: 0.9, radius: 95, life: 4.5, damage: 10, scatter: 170 },
    volley: { every: 4.2, count: 5, spread: 0.7, speed: 290, damage: 16, radius: 14, life: 3.5 },
    summon: { every: 12, count: 6, type: 'slime', radius: 90 },
  },
};
