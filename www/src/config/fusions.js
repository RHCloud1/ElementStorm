// 融合：六个元素（光=激光、火、水、风、电、冰）两两组合，共 15 组（用户指定），先每组一个方向。
// 条件：两个技能都满级，升级时随机刷出融合卡片。
// 结果：主体（host）升级成融合技能；材料技能被"吸收"——从技能栏移除、不再刷出、不能再升级，
//       但它的效果保留（由主体代为运行），所以融合后一定不比原来弱（用户要求）。
// 通用效果：主体保留自己的攻击方式，命中附带材料的元素、伤害 × dmgMul（默认 2，旋风 2.5）；配色主体为主、材料点缀。
// 用户要求：合成后的伤害至少是原来两者之和——材料技能被吸收后照常释放 + 主体伤害翻倍，总输出一定超过两者之和。
// dual：命中时额外施加主体自身元素的特性（例如冰潮环既潮湿又叠寒冷）。
// reserved：不搭的组合，先预留不开放。以后"风强化电"和"电强化风"可以做成不同效果：同一组 els 加第二条、host 不同即可。
// mods：数值调整/专属效果，由各技能类读取（weapon.mod(key, 默认值)），支持的键：
//   laser   rangeMul beamsAdd pierceAdd widthMul slowTarget noTrait pushback frozenBonus
//           splashRadius splashMul splashSlow freezeAfter freezeTime（冷冻光束：目标周围溅射减速、持续照射短暂冻结）
//           pullToBeam pullWidth（真空射线：把光束两侧的敌人吸到光束上）
//   tornado countAdd radiusMul speedMul pull trailFire(1=沿途留下火焰) airTimeMul(浮空时间倍数) lifeMul(持续时间倍数)
//   nova    wavesAdd radiusMul
//   orbit   countAdd orbitMul sizeMul
//   chain   targetsAdd chainsAdd

export const FUSION_WEIGHT = 4;    // 融合卡片的出现权重（随机刷出，不是必出）
export const FUSION_DMG_MUL = 2;   // 融合技能本身的伤害倍数（被吸收的材料技能还会照常释放，所以总输出 ≥ 两者之和）
const LOW_DMG_HOST = 2.5;          // 旋风本体伤害低（以控制为主），它的融合给更高倍数，明显增伤

export const PAIRS = [
  // 风
  { els: ['wind', 'fire'],    host: 'tornado', name: '火焰旋风', desc: '燃烧的龙卷风（伤害大幅提升），沿途留下火焰地面', mods: { trailFire: 1, radiusMul: 1.15 }, dmgMul: LOW_DMG_HOST },
  { els: ['wind', 'thunder'], host: 'tornado', name: '雷暴旋风', desc: '带电的龙卷风（伤害大幅提升），命中放出电弧连锁，数量 +1', mods: { countAdd: 1 }, dmgMul: LOW_DMG_HOST },
  { els: ['wind', 'water'],   host: 'tornado', name: '漩涡', desc: '巨大的漩涡（伤害大幅提升），强力吸引周围敌人', mods: { radiusMul: 1.5, pull: 200, speedMul: 0.6 }, dmgMul: LOW_DMG_HOST },
  { els: ['wind', 'ice'],     host: 'tornado', name: '暴雪旋风', desc: '怪受风暴影响更久：浮空时间 ×1.8、龙卷风持续更久，叠寒冷减速（伤害大幅提升）', mods: { radiusMul: 1.2, airTimeMul: 1.8, lifeMul: 1.3 }, dmgMul: LOW_DMG_HOST },
  { els: ['wind', 'light'],   host: 'laser',   name: '真空射线', desc: '光束两侧的敌人被吸到光束上，穿透 +2、传染状态；龙卷风照常推出', mods: { pierceAdd: 2, pullToBeam: 170, pullWidth: 140 } },
  // 电
  { els: ['thunder', 'ice'],   host: 'chain', name: '冰链', desc: '每跳叠寒冷，同时释放闪电 +1', mods: { chainsAdd: 1 }, dual: true },
  { els: ['thunder', 'water'], host: 'chain', name: '水雷链', desc: '每跳潮湿敌人（可触发传导），弹跳 +3', mods: { targetsAdd: 3 }, dual: true },
  { els: ['thunder', 'fire'],  host: 'chain', name: '炎链', desc: '每跳灼烧并可触发超载，弹跳 +2', mods: { targetsAdd: 2 }, dual: true },
  { els: ['thunder', 'light'], host: 'laser', name: '闪电束', desc: '射程大幅增加，同时照射 3 个目标（连锁闪电照常释放）', mods: { rangeMul: 2.2, beamsAdd: 2, noTrait: true } },
  // 冰
  { els: ['ice', 'water'], host: 'orbit', name: '冰潮环', desc: '冰锥 +2 并变大，潮湿同时叠寒冷', mods: { countAdd: 2, sizeMul: 1.25 }, dual: true },
  { els: ['ice', 'fire'], reserved: true },
  { els: ['ice', 'light'], host: 'laser', name: '冷冻光束', desc: '目标减速 60%，目标周围的敌人受到较低伤害并减速，持续被照会短暂冻结；冰锥照常环绕',
    mods: { slowTarget: 0.6, noTrait: true, frozenBonus: 1.5, rangeMul: 1.2, splashRadius: 90, splashMul: 0.35, splashSlow: 0.4, freezeAfter: 1.2, freezeTime: 0.45 } },
  // 水
  { els: ['water', 'fire'], reserved: true },
  { els: ['water', 'light'], host: 'laser', name: '高压水炮', desc: '更粗的水柱，穿透 +2，潮湿并推开目标', mods: { widthMul: 1.8, pierceAdd: 2, pushback: 35 } },
  // 火
  { els: ['fire', 'light'], host: 'laser', name: '灼热射线', desc: '伤害大幅提升，持续灼烧叠层', mods: { widthMul: 1.2 }, dmgMul: 2.4 },
];

// 技能的元素（激光算"光"）
export function elementOfSkill(def) {
  return def.element || 'light';
}

// R2 的"主体:元素"融合表：R3 起不再随机刷出，保留留作角色特殊能力（例如某角色可以多融合一次）。
export const LEGACY_FUSIONS = {
  // 激光（主武器）
  'laser:fire':    { name: '熔火射线', desc: '光束叠加灼烧，变粗', mods: { widthMul: 1.3 } },
  'laser:ice':     { name: '冷冻光束', desc: '光束命中立即冻结目标，对冻结目标伤害 +50%', mods: { freezeOnHit: 1.2, frozenBonus: 1.5 } },
  'laser:thunder': { name: '雷光束', desc: '光束不断向周围放出电弧，多照射 1 个目标', mods: { beamsAdd: 1 } },
  'laser:water':   { name: '高压水炮', desc: '更粗的水柱，潮湿目标', mods: { widthMul: 1.8 } },
  'laser:wind':    { name: '真空射线', desc: '多照射 2 个目标，扩散目标身上的状态', mods: { beamsAdd: 2 } },
  // 烈焰领域（火）
  'aura:ice':     { name: '冰封领域', desc: '领域内敌人不断叠寒冷直到冻结', mods: { radiusMul: 1.15 } },
  'aura:thunder': { name: '雷域', desc: '领域内电弧乱窜，结算更快', mods: { tickMul: 0.8 } },
  'aura:water':   { name: '沸腾领域', desc: '领域扩大，潮湿并推开敌人', mods: { radiusMul: 1.25 } },
  'aura:wind':    { name: '风域', desc: '领域扩大，扩散敌人身上的状态', mods: { radiusMul: 1.3 } },
  // 潮汐环（水）
  'nova:fire':    { name: '炎爆新星', desc: '水波化为炎浪，附带灼烧，范围扩大', mods: { radiusMul: 1.2 } },
  'nova:ice':     { name: '霜冻新星', desc: '寒潮叠加寒冷，冻结一圈敌人', mods: { radiusMul: 1.1, wavesAdd: 1 } },
  'nova:thunder': { name: '雷霆新星', desc: '波上带电弧连锁，波数 +1', mods: { wavesAdd: 1 } },
  'nova:wind':    { name: '飓风新星', desc: '把敌人远远吹开，范围扩大', mods: { radiusMul: 1.3 } },
  // 旋风（风）
  'tornado:fire':    { name: '火焰旋风', desc: '燃烧的龙卷风，沿途留下火焰地面', mods: { trailFire: 1 } },
  'tornado:ice':     { name: '暴雪旋风', desc: '卷入的敌人被冻结，龙卷风变大', mods: { radiusMul: 1.25 } },
  'tornado:thunder': { name: '雷暴旋风', desc: '龙卷风带电弧连锁，数量 +1', mods: { countAdd: 1 } },
  'tornado:water':   { name: '漩涡', desc: '巨大的漩涡，强力吸引周围敌人', mods: { radiusMul: 1.5, pull: 200, speedMul: 0.6 } },
  // 连锁闪电（电）
  'chain:fire':  { name: '炎链', desc: '闪电化为火链，每跳附带灼烧，弹跳 +2', mods: { targetsAdd: 2 } },
  'chain:ice':   { name: '冰链', desc: '每跳叠加寒冷，同时释放闪电 +1', mods: { chainsAdd: 1 } },
  'chain:water': { name: '水雷链', desc: '每跳潮湿敌人，弹跳 +3', mods: { targetsAdd: 3 } },
  'chain:wind':  { name: '风雷链', desc: '扩散状态，同时释放闪电 +1，弹跳 +1', mods: { chainsAdd: 1, targetsAdd: 1 } },
  // 霜棱环（冰）
  'orbit:fire':    { name: '火轮', desc: '环绕的火轮附带灼烧，数量 +1', mods: { countAdd: 1 } },
  'orbit:thunder': { name: '电环', desc: '接触时连锁电弧，数量 +1', mods: { countAdd: 1 } },
  'orbit:water':   { name: '水环', desc: '环绕半径扩大，潮湿并击退', mods: { orbitMul: 1.3 } },
  'orbit:wind':    { name: '风暴环', desc: '环绕半径和体积大幅扩大', mods: { orbitMul: 1.4, sizeMul: 1.4 } },
};

