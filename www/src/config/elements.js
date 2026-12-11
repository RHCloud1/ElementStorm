// 元素：颜色、元素特性（TRAITS）、元素状态（STATUS）与元素反应（REACTIONS）的数值。
// 每个元素技能命中必定附带本元素（融合后改为融合元素），见 systems/traits.js。

import { HEX, CSS } from './palette.js';

// color 主色（光晕/拖尾），core 核心高光（弹体中心/火花），text 伤害数字颜色
export const ELEMENTS = {
  fire:    { name: '火', color: HEX.fire,    core: HEX.fireCore,    css: CSS.fire,    text: '#ffb38a' },
  water:   { name: '水', color: HEX.water,   core: HEX.waterCore,   css: CSS.water,   text: '#bfe6ff' },
  wind:    { name: '风', color: HEX.wind,    core: HEX.windCore,    css: CSS.wind,    text: '#c8ffe8' },
  thunder: { name: '电', color: HEX.thunder, core: HEX.thunderCore, css: CSS.thunder, text: '#d6d0ff' },
  ice:     { name: '冰', color: HEX.ice,     core: HEX.iceCore,     css: CSS.ice,     text: '#e6f7ff' },
};

// 光：激光主武器（未融合时）的颜色，黄色
export const LIGHT = { name: '光', color: HEX.light, core: HEX.lightCore, css: CSS.light, text: '#fff1a0' };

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

// 各元素特性（trait）的数值：元素技能命中必定附带本元素特性，lv 为技能等级（融合按 Lv5 算）
export const TRAITS = {
  fire:    { name: '灼烧', burnRatio: 0.25, burnPerLevel: 0.05, burnTime: 3, maxStacks: 5 },  // 每层 dps = 命中伤害 × (ratio + 每级加成)
  ice:     { name: '冰冻', stacks: 1 },                                   // 叠寒冷，3 层冻结（STATUS）
  thunder: { name: '连锁', targets: 2, mul: 0.5, range: 170 },            // 电弧跳到附近敌人（连锁闪电自己弹跳，不再额外放电弧）
  water:   { name: '潮湿', knockbackMul: 1.2 },                           // 潮湿 + 击退加强
  wind:    { name: '扩散', knockbackMul: 1.5 },                           // 击退加强；扩散反应见 reactions.js
};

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
