// 元素与元素技能数值表。每一级写完整数值（不继承），方便直接调平衡。
// P1 只实现火（烈焰弹），P2 补齐水/风/电/冰。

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
};

export const BURN_TICK = 0.5; // 灼烧每隔多少秒结算一次
