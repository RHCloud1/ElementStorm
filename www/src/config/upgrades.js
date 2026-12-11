// 被动道具：每个最多 5 级。apply(stats, level) 在玩家基础属性上叠加效果（每次从基础属性重新计算）。
// pair：与之配对觉醒的元素技能（技能 Lv5 + 拥有该被动 → 可觉醒，见 config/elements.js AWAKENINGS）。
import { HEX } from './palette.js';

export const PASSIVES = {
  power: {
    name: '元素之力', color: HEX.fire, pair: 'fireball',
    levelDesc: (lv) => `所有伤害 +${lv * 10}%`,
    apply: (s, lv) => { s.damageMul += 0.1 * lv; },
  },
  vitality: {
    name: '生命水晶', color: HEX.hp, pair: 'tide',
    levelDesc: (lv) => `最大生命 +${lv * 20}，每秒回复 ${(lv * 0.3).toFixed(1)}`,
    apply: (s, lv) => { s.maxHp += 20 * lv; s.regen += 0.3 * lv; },
  },
  boots: {
    name: '轻灵之靴', color: HEX.wind, pair: 'windblade',
    levelDesc: (lv) => `移动速度 +${lv * 8}%`,
    apply: (s, lv) => { s.moveSpeed *= 1 + 0.08 * lv; },
  },
  haste: {
    name: '咏唱加速', color: HEX.thunder, pair: 'chain',
    levelDesc: (lv) => `技能冷却 -${lv * 8}%`,
    apply: (s, lv) => { s.cooldownMul *= 1 - 0.08 * lv; },
  },
  area: {
    name: '法术范围', color: HEX.ice, pair: 'frost',
    levelDesc: (lv) => `技能范围 +${lv * 10}%`,
    apply: (s, lv) => { s.areaMul += 0.1 * lv; },
  },
  multicast: {
    name: '多重施法', color: HEX.uiAccent, pair: null,
    levelDesc: (lv) => `投射物数量 +${multicastBonus(lv)}`,
    apply: (s, lv) => { s.projectileBonus += multicastBonus(lv); },
  },
  luck: {
    name: '幸运星', color: HEX.gold, pair: null,
    levelDesc: (lv) => `暴击率 +${lv * 5}%，经验获取 +${lv * 5}%`,
    apply: (s, lv) => { s.critChance += 0.05 * lv; s.xpMul += 0.05 * lv; },
  },
  magnet: {
    name: '磁石', color: HEX.xp, pair: null,
    levelDesc: (lv) => `拾取范围 +${lv * 25}%`,
    apply: (s, lv) => { s.pickupRadius *= 1 + 0.25 * lv; },
  },
};

export const PASSIVE_MAX_LEVEL = 5;

function multicastBonus(lv) {
  return lv >= 5 ? 3 : lv >= 3 ? 2 : 1;
}

// 升级选项权重：越大越容易出现
export const CHOICE_WEIGHTS = {
  awaken: 6,
  weaponUpgrade: 3,
  weaponNew: 2.5,
  passiveUpgrade: 2,
  passiveNew: 1.5,
};

export const HEAL_FALLBACK = 0.3; // 全部满级时的选项：回复 30% 生命
