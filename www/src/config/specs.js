// 九元素普通专精（Codex 单系进化第一稿 docs/art/single-evolution-v1.md + 第四轮评审 element-review-04.md，负责人已确认方向）。
// 规则（M02 systems/upgrades.js specChoices）：
//   - 非起始技能满级、未融合、不是合成技能、没专精过 → 出专精卡；和融合共用一个候选位（点开后分页挑）
//   - 消耗一次升级，每个技能只能专精一次；专精后退出融合候选（不能当主体也不能当材料），元素反应照常
//   - 确认前列出本局因此放弃的融合配方，返回不消耗；满级时也可以不专精、继续等融合
//   - 起始技能仍走两档觉醒；角色、研究院不作为门槛
// mods 走 WeaponBase.mod() 的专精层（融合 → 觉醒 → 专精 → 共鸣）。数值是 Codex 首测值，REVIEW。
export const SPECS = {
  // 01 光 · 灼星：专注到顶用时 -30%，满专注后该束直伤 +25%；三枚金菱随专注 30% / 60% / 满值依次点亮
  laser: {
    name: '灼星', el: 'light',
    desc: '专注叠满快 30%，满专注后光束伤害 +25%',
    mods: { rampRateMul: 1 / 0.7, focusFullMul: 1.25 },
  },
  // 02 暗 · 坍缩：内圈吸力 +35%，消失前再收拢一次（不额外叠生命比例伤害，沿用控制抗性）
  voidorb: {
    name: '坍缩', el: 'void',
    desc: '黑洞内圈吸力 +35%，消失前再把视界里的敌人收拢一次',
    mods: { innerPullMul: 1.35, tightenAt: 0.45, tightenK: 0.45 },
  },
  // 03 火 · 焚潮：同一目标连续受火 1 秒后，每 0.5 秒本技能伤害 +15%，最多 +60%；断火逐层降温，每个敌人分别计时
  flame: {
    name: '焚潮', el: 'fire',
    desc: '持续烧同一个敌人 1 秒后逐渐升温，每 0.5 秒伤害 +15%（最多 +60%），断火逐层降温',
    mods: { heatStart: 1, heatStep: 0.5, heatAdd: 0.15, heatMax: 4 },
  },
  // 04 水 · 叠浪：每轮最后一波后 0.45 秒追加一道近浪（半径 65%、伤害一半、完整击退），近浪不再触发补浪
  nova: {
    name: '叠浪', el: 'water',
    desc: '每轮最后一道水波后 0.45 秒，脚边再冲出一道近浪（范围 65%、伤害一半、击退不减）',
    mods: { echoDelay: 0.45, echoRadius: 0.65, echoMul: 0.5 },
  },
  // 05 冰 · 凝霜：同一敌人每被冰锥命中 3 次额外叠 1 层寒冷，单敌冷却 1 秒
  orbit: {
    name: '凝霜', el: 'ice',
    desc: '同一个敌人每被冰锥打中 3 次，额外叠 1 层寒冷（同一敌人 1 秒一次）',
    mods: { frostEvery: 3, frostGap: 1 },
  },
  // 06 电 · 余震：多跳两次，末跳再分叉打最多两个没被打过的目标（各 60%），不递归
  chain: {
    name: '余震', el: 'thunder',
    desc: '弹跳 +2，最后一跳分叉打最多 2 个新目标（各 60% 伤害）',
    mods: { targetsAdd: 2, forkCount: 2, forkMul: 0.6 },
  },
  // 07 风 · 长风：每卷入一个新敌人延时 0.2 秒（最多 +1 秒），半径随之最多到 125%；同一敌人不重复续时
  tornado: {
    name: '长风', el: 'wind',
    desc: '龙卷风每卷入一个新敌人多持续 0.2 秒（最多 +1 秒），并逐渐变大（最多 +25%）',
    mods: { gustExtend: 0.2, gustExtendMax: 1, gustGrowMax: 0.25 },
  },
  // 08 土 · 磐心：每次被撞后加一层岩甲，每层让碰撞伤害再 ×0.92，最多 3 层；3 秒没被撞开始每秒掉一层；不挡远程弹
  guard: {
    name: '磐心', el: 'earth',
    desc: '每被撞一次叠一层岩甲（最多 3 层），每层碰撞伤害再 -8%；3 秒没被撞逐层消退，不挡子弹',
    mods: { plateMul: 0.92, plateMax: 3, plateHold: 3, plateDecay: 1 },
  },
  // 09 毒 · 深蚀：敌人每进入一团新的毒沼额外叠 1 层中毒（单敌间隔 ≥ 0.5 秒），中毒时间 +1 秒；上限仍是 10 层
  trail: {
    name: '深蚀', el: 'poison',
    desc: '敌人每踩进一团新的毒沼额外叠 1 层中毒（同一敌人 0.5 秒一次），中毒多持续 1 秒',
    mods: { patchStack: 1, patchGap: 0.5, patchLinger: 1 },
  },
};

export function specDef(id) {
  return SPECS[id] || null;
}
