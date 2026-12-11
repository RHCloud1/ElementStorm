// 元素：颜色、元素核心（强化）、元素状态（STATUS）与元素反应（REACTIONS）的数值。
// 元素不是基础攻击：武器命中时按元素核心几率附带元素（或融合后 100% 附带），见 systems/traits.js。

import { HEX, CSS } from './palette.js';

// color 主色（光晕/拖尾），core 核心高光（弹体中心/火花），text 伤害数字颜色
export const ELEMENTS = {
  fire:    { name: '火', color: HEX.fire,    core: HEX.fireCore,    css: CSS.fire,    text: '#ffd27a' },
  water:   { name: '水', color: HEX.water,   core: HEX.waterCore,   css: CSS.water,   text: '#bfe6ff' },
  wind:    { name: '风', color: HEX.wind,    core: HEX.windCore,    css: CSS.wind,    text: '#c8ffe8' },
  thunder: { name: '电', color: HEX.thunder, core: HEX.thunderCore, css: CSS.thunder, text: '#e6ccff' },
  ice:     { name: '冰', color: HEX.ice,     core: HEX.iceCore,     css: CSS.ice,     text: '#d8f6ff' },
};

// 未融合武器的中性颜色
export const ARCANE = { color: HEX.arcane, core: HEX.arcaneCore, text: '#ffffff' };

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

// 元素核心：升级项，3 个槽位，Lv1～Lv5。拥有后所有武器命中有 chance 几率附带该元素。
export const CORE_MAX_LEVEL = 5;
export const CORE_CHANCE = [0.2, 0.35, 0.5, 0.65, 0.8];   // 按等级的触发几率
// 各元素特性（trait）的数值，lv 为核心等级（融合武器按 Lv5 算）
export const TRAITS = {
  fire:    { name: '灼烧', burnRatio: 0.12, burnPerLevel: 0.03, burnTime: 3, maxStacks: 5 },  // 每层 dps = 命中伤害 × (ratio + 每级加成)
  ice:     { name: '冰冻', stacks: 1 },                                   // 叠寒冷，3 层冻结（STATUS）
  thunder: { name: '连锁', targets: 2, mul: 0.5, range: 170 },            // 电弧跳到附近敌人
  water:   { name: '潮湿', knockbackMul: 1.6 },                           // 潮湿 + 击退加强
  wind:    { name: '扩散', knockbackMul: 2.2 },                           // 强击退；扩散反应见 reactions.js
};

// 升级卡片上的描述
export function coreDesc(element, lv) {
  const pct = Math.round(CORE_CHANCE[lv - 1] * 100);
  const desc = {
    fire: '持续灼烧，可叠 5 层',
    ice: '寒冷减速，叠 3 层冻结',
    thunder: '电弧连锁附近 2 个敌人',
    water: '潮湿并加强击退',
    wind: '强力击退，扩散敌人身上的状态',
  }[element];
  return `武器命中 ${pct}% 几率附带${TRAITS[element].name}：${desc}`;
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
