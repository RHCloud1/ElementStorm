// 元素与元素技能数值表。每一级写完整数值（不继承），方便直接调平衡。
// 另含元素状态（STATUS）与元素反应（REACTIONS）的数值。

import { HEX, CSS } from './palette.js';

// color 主色（光晕/拖尾），core 核心高光（弹体中心/火花）
export const ELEMENTS = {
  fire:    { name: '火', color: HEX.fire,    core: HEX.fireCore,    css: CSS.fire },
  water:   { name: '水', color: HEX.water,   core: HEX.waterCore,   css: CSS.water },
  wind:    { name: '风', color: HEX.wind,    core: HEX.windCore,    css: CSS.wind },
  thunder: { name: '电', color: HEX.thunder, core: HEX.thunderCore, css: CSS.thunder },
  ice:     { name: '冰', color: HEX.ice,     core: HEX.iceCore,     css: CSS.ice },
};

export const WEAPONS = {
  fireball: {
    element: 'fire',
    name: '烈焰弹',
    desc: '向最近的敌人发射火球，命中后爆炸并灼烧',
    range: 700,              // 索敌距离
    projectileSpeed: 540,
    projectileLife: 1.6,
    knockback: 140,
    levels: [
      { damage: 14, cooldown: 1.2, count: 1, blastRadius: 60, burnDps: 4,  burnTime: 3, desc: '向最近的敌人发射火球，爆炸并灼烧' },
      { damage: 18, cooldown: 1.1, count: 1, blastRadius: 66, burnDps: 5,  burnTime: 3, desc: '伤害 +4，冷却缩短' },
      { damage: 20, cooldown: 1.1, count: 2, blastRadius: 72, burnDps: 6,  burnTime: 3, desc: '火球 +1' },
      { damage: 26, cooldown: 1.0, count: 2, blastRadius: 82, burnDps: 8,  burnTime: 3, desc: '伤害 +6，爆炸范围扩大' },
      { damage: 32, cooldown: 0.9, count: 3, blastRadius: 92, burnDps: 10, burnTime: 4, desc: '火球 +1，灼烧更强更久' },
    ],
  },
  tide: {
    element: 'water',
    name: '潮汐环',
    desc: '以自身为中心扩散水波，击退并使敌人潮湿',
    expandTime: 0.55,        // 水波从 0 扩到最大半径的时间
    waveGap: 0.3,            // 多道水波之间的间隔
    levels: [
      { damage: 10, cooldown: 3.0, radius: 200, waves: 1, knockback: 220, desc: '以自身为中心扩散水波，击退并潮湿' },
      { damage: 13, cooldown: 2.8, radius: 220, waves: 1, knockback: 240, desc: '伤害 +3，范围扩大' },
      { damage: 15, cooldown: 2.6, radius: 240, waves: 2, knockback: 250, desc: '水波 +1' },
      { damage: 19, cooldown: 2.4, radius: 270, waves: 2, knockback: 270, desc: '伤害 +4，范围扩大，冷却缩短' },
      { damage: 24, cooldown: 2.2, radius: 300, waves: 3, knockback: 300, desc: '水波 +1，击退更强' },
    ],
  },
  windblade: {
    element: 'wind',
    name: '疾风刃',
    desc: '向移动方向发射穿透旋风，多段伤害并击退',
    projectileSpeed: 380,
    hitInterval: 0.3,        // 同一个敌人被同一道旋风再次命中的间隔
    spread: 0.24,            // 多道旋风之间的夹角（弧度）
    levels: [
      { damage: 8,  cooldown: 1.4, count: 1, radius: 34, life: 1.1, knockback: 110, desc: '向移动方向发射穿透旋风，多段伤害' },
      { damage: 10, cooldown: 1.3, count: 1, radius: 36, life: 1.1, knockback: 120, desc: '伤害 +2，冷却缩短' },
      { damage: 11, cooldown: 1.3, count: 2, radius: 38, life: 1.2, knockback: 120, desc: '旋风 +1' },
      { damage: 14, cooldown: 1.2, count: 2, radius: 46, life: 1.3, knockback: 140, desc: '伤害 +3，旋风变大' },
      { damage: 17, cooldown: 1.1, count: 3, radius: 50, life: 1.5, knockback: 150, desc: '旋风 +1，飞得更远' },
    ],
  },
  chain: {
    element: 'thunder',
    name: '连锁闪电',
    desc: '闪电击中最近的敌人并在敌人之间弹跳，使其感电',
    range: 600,              // 第一个目标的索敌距离
    bounceRange: 200,        // 每次弹跳的最大距离
    falloff: 0.85,           // 每弹跳一次伤害 ×0.85
    levels: [
      { damage: 12, cooldown: 1.6, targets: 3, chains: 1, desc: '闪电击中最近的敌人并弹跳 3 个目标，感电' },
      { damage: 15, cooldown: 1.5, targets: 4, chains: 1, desc: '伤害 +3，弹跳 +1' },
      { damage: 17, cooldown: 1.4, targets: 5, chains: 1, desc: '弹跳 +1，冷却缩短' },
      { damage: 21, cooldown: 1.3, targets: 6, chains: 1, desc: '伤害 +4，弹跳 +1' },
      { damage: 26, cooldown: 1.1, targets: 7, chains: 2, desc: '同时释放 2 道闪电，弹跳 +1' },
    ],
  },
  frost: {
    element: 'ice',
    name: '霜棱环',
    desc: '冰锥环绕自身旋转，接触造成伤害并叠加寒冷，叠满冻结',
    hitInterval: 0.5,        // 同一个敌人被冰锥再次命中的间隔
    shardRadius: 18,         // 冰锥的命中半径（按 1 倍贴图）
    levels: [
      { damage: 8,  count: 2, orbit: 90,  spin: 2.6, desc: '2 枚冰锥环绕自身，寒冷减速，叠 3 层冻结' },
      { damage: 10, count: 3, orbit: 90,  spin: 2.6, desc: '冰锥 +1，伤害 +2' },
      { damage: 12, count: 3, orbit: 105, spin: 2.9, desc: '伤害 +2，环绕半径扩大、转得更快' },
      { damage: 15, count: 4, orbit: 105, spin: 2.9, desc: '冰锥 +1，伤害 +3' },
      { damage: 18, count: 5, orbit: 120, spin: 3.2, desc: '冰锥 +1，环绕半径扩大' },
    ],
  },
};

// 觉醒：技能 Lv5 + 配对被动（passive）后出现在升级选项里，选中后在原技能之外追加效果（weapons/awaken.js）
export const AWAKENINGS = {
  fireball: {
    name: '陨火雨', passive: 'power',
    desc: '每隔一段时间在敌群中落下陨石，大范围爆炸并灼烧',
    interval: 2.4, count: 3, radius: 130, damage: 60, warnTime: 0.55, fallTime: 0.3, burnDps: 12, burnTime: 3,
  },
  tide: {
    name: '漩涡', passive: 'vitality',
    desc: '在敌群中生成持续吸怪的漩涡，持续伤害并潮湿',
    interval: 5, duration: 3, radius: 160, pull: 170, damage: 7, tick: 0.4,
  },
  windblade: {
    name: '风暴领域', passive: 'boots',
    desc: '三个龙卷风环绕自身，持续切割靠近的敌人',
    count: 3, orbit: 170, spin: 1.8, radius: 46, damage: 12, hitInterval: 0.4, knockback: 160,
  },
  chain: {
    name: '雷暴', passive: 'haste',
    desc: '天降落雷，持续劈向屏幕内随机敌人并感电',
    interval: 0.6, damage: 40, radius: 70,
  },
  frost: {
    name: '冰封领域', passive: 'area',
    desc: '每 8 秒冻结屏幕内所有敌人 1.5 秒',
    interval: 8, freezeTime: 1.5, damage: 20,
  },
};

// 哪两种元素能触发哪种反应（升级卡片上提示"可触发 XX"用）。风可以扩散任何有状态的元素。
const REACTION_PAIRS = [
  ['fire', 'ice', 'melt'],
  ['fire', 'water', 'vaporize'],
  ['ice', 'water', 'freeze'],
  ['thunder', 'water', 'conduct'],
  ['fire', 'thunder', 'overload'],
];

export function reactionsBetween(a, b) {
  if (a === b) return [];
  if (a === 'wind' || b === 'wind') return ['swirl'];
  return REACTION_PAIRS.filter(([x, y]) => (x === a && y === b) || (x === b && y === a)).map((p) => p[2]);
}

export const BURN_TICK = 0.5; // 灼烧每隔多少秒结算一次

// 元素状态：被对应元素命中后挂在敌人身上（风没有状态，负责扩散）
export const STATUS = {
  wetTime: 4,          // 潮湿（水）持续秒数
  chillTime: 3,        // 寒冷（冰）持续秒数，每次命中刷新
  chillSlow: 0.3,      // 寒冷减速 30%
  chillMaxStacks: 3,   // 叠满 3 层 → 冻结
  freezeTime: 1.5,     // 叠层冻结的时长
  shockTime: 2,        // 感电（电）持续秒数
};

// 元素反应：敌人带状态时被另一元素命中触发（规则见 systems/reactions.js）
export const REACTIONS = {
  melt:      { name: '融化', css: CSS.fireCore,    mul: 2 },                          // 火 ↔ 冰
  vaporize:  { name: '蒸发', css: CSS.waterCore,   mul: 1.5 },                        // 火 ↔ 水
  freeze:    { name: '冻结', css: CSS.ice,         time: 2 },                         // 冰 → 潮湿
  conduct:   { name: '传导', css: CSS.thunderCore, radius: 180, mul: 0.6, max: 6 },   // 电 → 潮湿
  overload:  { name: '超载', css: CSS.fire,        radius: 90, mul: 0.8, knockback: 280 }, // 火 ↔ 电
  swirl:     { name: '扩散', css: CSS.windCore,    radius: 150, mul: 0.5, max: 6 },   // 风 → 任意状态
};
