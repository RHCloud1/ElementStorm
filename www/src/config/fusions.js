// 融合：武器 × 元素，共 6 × 5 = 30 种。
// 条件：武器 Lv5 + 该元素核心 Lv5，升级时随机刷出融合卡片；每把武器只能融合一种元素。
// 通用效果（所有融合都有）：武器变成元素色、命中 100% 附带该元素、伤害 × dmgMul（默认 1.5）。
// mods：数值调整，由各武器类读取（weapon.mod(key, 默认值)），支持的键：
//   laser   beamsAdd widthMul freezeOnHit(冻结秒数) frozenBonus(打冻结目标的伤害倍数)
//   missile countAdd pierceAdd
//   tornado countAdd radiusMul speedMul pull trailFire(1=沿途留下火焰)
//   nova    wavesAdd radiusMul
//   aura    radiusMul tickMul
//   orbit   countAdd orbitMul sizeMul
// 还没有专属代码的融合先只有通用效果 + mods，后续逐个补（见 PROJECT_GUIDE 6.4 R.6+）。

export const FUSION_WEIGHT = 4;    // 融合卡片的出现权重（随机刷出，不是必出）
export const FUSION_DMG_MUL = 1.5;

export const FUSIONS = {
  // 激光
  'laser:fire':    { name: '熔火射线', desc: '光束灼烧叠层更快，伤害提升', mods: { widthMul: 1.3 } },
  'laser:ice':     { name: '冷冻光束', desc: '光束命中立即冻结目标，对冻结目标伤害 +50%', mods: { freezeOnHit: 1.2, frozenBonus: 1.5 } },
  'laser:thunder': { name: '雷光束', desc: '光束每次结算都向周围放出电弧，并多锁定 1 个目标', mods: { beamsAdd: 1 } },
  'laser:water':   { name: '高压水炮', desc: '更粗的水柱，潮湿并击退目标', mods: { widthMul: 1.8 } },
  'laser:wind':    { name: '真空射线', desc: '多锁定 2 个目标，扩散目标身上的状态', mods: { beamsAdd: 2 } },
  // 飞刃
  'missile:fire':    { name: '炎刃', desc: '飞刃附带灼烧，数量 +1', mods: { countAdd: 1 } },
  'missile:ice':     { name: '冰棱', desc: '飞刃穿透更多敌人并叠寒冷', mods: { pierceAdd: 3 } },
  'missile:thunder': { name: '雷刃', desc: '飞刃命中连锁电弧，数量 +1', mods: { countAdd: 1 } },
  'missile:water':   { name: '水刃', desc: '飞刃数量 +2，潮湿并击退', mods: { countAdd: 2 } },
  'missile:wind':    { name: '风刃', desc: '飞刃穿透 +2、数量 +1，扩散状态', mods: { countAdd: 1, pierceAdd: 2 } },
  // 旋风
  'tornado:fire':    { name: '火焰旋风', desc: '燃烧的龙卷风，沿途留下火焰地面', mods: { trailFire: 1 } },
  'tornado:ice':     { name: '暴雪旋风', desc: '卷入的敌人被冻结，龙卷风变大', mods: { radiusMul: 1.25 } },
  'tornado:thunder': { name: '雷暴旋风', desc: '龙卷风持续放出电弧，数量 +1', mods: { countAdd: 1 } },
  'tornado:water':   { name: '漩涡', desc: '巨大的漩涡，强力吸引周围敌人', mods: { radiusMul: 1.5, pull: 200, speedMul: 0.6 } },
  'tornado:wind':    { name: '风暴', desc: '龙卷风体积巨大、数量翻倍', mods: { radiusMul: 1.6, countAdd: 3 } },
  // 新星
  'nova:fire':    { name: '炎爆新星', desc: '冲击波附带灼烧，范围扩大', mods: { radiusMul: 1.2 } },
  'nova:ice':     { name: '霜冻新星', desc: '冲击波叠寒冷，冻结一圈敌人', mods: { radiusMul: 1.1 } },
  'nova:thunder': { name: '雷霆新星', desc: '冲击波带电弧连锁', mods: { wavesAdd: 1 } },
  'nova:water':   { name: '潮汐', desc: '多重水波，击退更强', mods: { wavesAdd: 2 } },
  'nova:wind':    { name: '飓风新星', desc: '把敌人远远吹飞，范围扩大', mods: { radiusMul: 1.3 } },
  // 领域
  'aura:fire':    { name: '烈焰领域', desc: '范围持续灼烧（火的招牌），领域扩大', mods: { radiusMul: 1.3, tickMul: 0.8 } },
  'aura:ice':     { name: '冰封领域', desc: '领域内敌人不断叠寒冷直到冻结', mods: { radiusMul: 1.15 } },
  'aura:thunder': { name: '雷域', desc: '领域内电弧乱窜', mods: { tickMul: 0.8 } },
  'aura:water':   { name: '净水领域', desc: '潮湿领域内敌人，范围扩大', mods: { radiusMul: 1.25 } },
  'aura:wind':    { name: '风域', desc: '持续推开敌人，扩散状态', mods: { radiusMul: 1.2 } },
  // 星环
  'orbit:fire':    { name: '火轮', desc: '环绕的火轮附带灼烧，数量 +1', mods: { countAdd: 1 } },
  'orbit:ice':     { name: '冰晶环', desc: '冰晶叠寒冷冻结敌人，冰晶变大', mods: { sizeMul: 1.3 } },
  'orbit:thunder': { name: '电环', desc: '接触时连锁电弧，数量 +1', mods: { countAdd: 1 } },
  'orbit:water':   { name: '水环', desc: '环绕半径扩大，潮湿并击退', mods: { orbitMul: 1.3 } },
  'orbit:wind':    { name: '风暴环', desc: '环绕半径和体积大幅扩大', mods: { orbitMul: 1.4, sizeMul: 1.4 } },
};

export function fusionOf(weaponId, element) {
  return FUSIONS[`${weaponId}:${element}`] || null;
}
