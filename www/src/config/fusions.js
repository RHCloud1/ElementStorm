// 融合：主体（激光或某个元素技能）× 另一个元素，共 5 + 5×4 = 25 种。
// 条件：主体满级 + 该元素的技能满级，升级时随机刷出融合卡片；每个技能只能作为主体融合一次。
// 通用效果：主体保留自己的攻击方式，命中改为附带新元素、变成新元素颜色、伤害 × dmgMul（默认 1.5）。
// mods：数值调整/专属效果，由各技能类读取（weapon.mod(key, 默认值)），支持的键：
//   laser   beamsAdd widthMul freezeOnHit(冻结秒数) frozenBonus(打冻结目标的伤害倍数)
//   tornado countAdd radiusMul speedMul pull trailFire(1=沿途留下火焰)
//   nova    wavesAdd radiusMul
//   aura    radiusMul tickMul
//   orbit   countAdd orbitMul sizeMul
//   chain   targetsAdd chainsAdd
// 还没有专属代码的融合先只有通用效果 + mods，后续逐个补。

export const FUSION_WEIGHT = 4;    // 融合卡片的出现权重（随机刷出，不是必出）
export const FUSION_DMG_MUL = 1.5;

export const FUSIONS = {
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

export function fusionOf(hostId, element) {
  return FUSIONS[`${hostId}:${element}`] || null;
}
