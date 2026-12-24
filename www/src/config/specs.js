// 九元素普通专精（Codex 单系进化第一稿 docs/art/single-evolution-v1.md + 第四轮评审 element-review-04.md，负责人已确认方向）。
// 规则（M02 systems/upgrades.js specChoices）：
//   - 非起始技能满级、未融合、不是合成技能、没专精过 → 出专精卡；和融合共用一个候选位（点开后分页挑）
//   - 消耗一次升级，每个技能只能专精一次；专精后退出融合候选（不能当主体也不能当材料），元素反应照常
//   - 确认前列出本局因此放弃的融合配方，返回不消耗；满级时也可以不专精、继续等融合
//   - 起始技能仍走两档觉醒；角色、研究院不作为门槛
// mods 走 WeaponBase.mod() 的专精层（融合 → 觉醒 → 专精 → 共鸣）。数值是 Codex 首测值，REVIEW。
export const SPECS = {
  // 01 光 · 灼星：T-083（Codex 12-21）专注每秒 +0.5 ÷ 0.7 倍，第 7 秒到 6 倍，之后每秒再 +0.15 倍、暂不封顶；换目标重置；
  // 取消原满层额外 ×1.25；三枚金菱随专注 30% / 60% / 满值依次点亮，亮度 / 宽度按 6 倍封顶
  laser: {
    name: '灼星', el: 'light',
    desc: '专注更快、更高：第 7 秒到 6 倍，之后每秒再 +0.15 倍（换目标重置）',
    mods: { rampRateMul: 1 / 0.7, rampMaxMul: 1.5, rampTail: 0.15 },
  },
  // 02 暗 · 坍缩：内圈吸力 +35%，消失前再收拢一次（不额外叠生命比例伤害，沿用控制抗性）
  voidorb: {
    name: '坍缩', el: 'void',
    desc: '黑洞内圈吸力 +35%，消失前再把敌人往中间收拢一次',
    mods: { innerPullMul: 1.35, tightenAt: 0.45, tightenK: 0.45 },
  },
  // 03 火 · 焚潮：同一目标连续受火 1 秒后，每 0.5 秒本技能伤害 +15%，最多 +60%；断火逐层降温，每个敌人分别计时
  flame: {
    name: '焚潮', el: 'fire',
    desc: '持续烧同一个敌人 1 秒后逐渐升温，每 0.5 秒伤害 +15%（最多 +60%），断火逐层降温',
    mods: { heatStart: 1, heatStep: 0.5, heatAdd: 0.15, heatMax: 4 },
  },
  // 04 水 · 叠浪：每轮最后一波后 0.45 秒追加一道近浪（半径 65%、完整击退），近浪不再触发补浪。
  // 近浪基础半伤；同轮同目标已被三道普通水波命中时，这一击恢复到基础伤害的 100%（T-016，判定在 nova.surgeHit）
  nova: {
    name: '叠浪', el: 'water',
    desc: '每轮最后一道水波后 0.45 秒追加一道近浪（范围 65%、击退不减），伤害一半；本轮吃满三道水波的敌人打满全额',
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
    desc: '冲向你的突进在身边 110 内被地刺截停（短晕并击退）；每被撞一次叠一层岩甲（最多 3 层），每层碰撞伤害再 -8%，3 秒没被撞逐层消退，不挡子弹',
    // T-082 截停（REVIEW 试用值）：dashGuard 半径、dashGuardStun 眩晕秒数（× 韧性）、dashGuardKb 击退初速
    mods: { plateMul: 0.92, plateMax: 3, plateHold: 3, plateDecay: 1, dashGuard: 110, dashGuardStun: 0.6, dashGuardKb: 520 },
  },
  // 09 毒 · 深蚀：敌人每进入一团新的毒沼额外叠 1 层中毒（单敌间隔 ≥ 0.5 秒），中毒时间 +1 秒；上限仍是 10 层
  trail: {
    name: '深蚀', el: 'poison',
    desc: '敌人每踩进一团新的毒沼额外叠 1 层中毒（同一敌人 0.5 秒一次），中毒多持续 1 秒',
    mods: { patchStack: 1, patchGap: 0.5, patchLinger: 1 },
  },
};

// 主动专精（Codex 第四轮评审 docs/art/element-review-04.md ES-ACT-01，首测值）：和该元素的自动专精二选一（占用这个技能的专精机会），
// 每局最多一个主动位；按 HUD 按钮施放，按下即进入冷却，暂停时冻结，续局保留剩余时间。自动路线（上面的 SPECS）保留。
// 假设（待 Codex 确认）：主动只走普通专精入口；风 / 冰作为起始技能时仍是两档觉醒，不出主动。
export const ACTIVE_SPECS = {
  // 风守 · 破阵风暴：持续 1.65 秒，冷却 5.5 秒，半径 138，随身强推；移动时向两侧分流；
  // 圈里的怪每 every 秒再推一次，直到出圈（负责人 12-24，REVIEW；原来每次施放每只只推一次，走动时推到两侧又贴回来）；
  // 直推初速 1360、侧推 875；精英减半，首领不位移。替代旧的全局触发和常驻备选。
  tornado: {
    name: '破阵风暴', el: 'wind', active: 'gale', short: '破阵',
    desc: '主动：按下后 1.65 秒内身边狂风不断推开靠近的敌人，每秒三下（移动时往两侧分开），冷却 5.5 秒',
    tip: '按右下的「破阵」按钮：身边刮起 1.65 秒的狂风，圈里的怪每秒被推三下，直到出圈。移动中施放会把前方的怪往两边分开，适合冲出包围。精英每下只推一半，首领推不动。冷却 5.5 秒。',
    act: { dur: 1.65, cd: 5.5, radius: 138, push: 1360, side: 875, eliteMul: 0.5, every: 1 / 3 },
  },
  // 冰守 · 寒潮封界：冷却 32 秒；按下瞬间冻住战场上所有活着的敌人（含屏外已生成的）：普通 3 秒（× 韧性）、精英 1.5 秒；
  // 首领只减速 20% 1 秒；只结算一次，之后出生的不补冻。冻结期间敌人不动、不攻击，已经飞出的子弹照常飞。
  orbit: {
    name: '寒潮封界', el: 'ice', active: 'frost', short: '寒潮',
    desc: '主动：按下瞬间冻住全场敌人（普通最多 3 秒、精英 1.5 秒，首领只减速），冷却 32 秒',
    tip: '按右下的「寒潮」按钮：全场已经出现的敌人立刻冻住，普通怪最多 3 秒、精英 1.5 秒，首领只减速 1 秒。之后才出生的怪不受影响，已经飞出的子弹照常飞。冷却 32 秒，留到被围或首领召唤时用。',
    act: { cd: 32, freeze: 3, eliteFreeze: 1.5, bossSlow: 0.2, bossSlowT: 1, passT: 0.8 }, // passT：T-082 施放后穿行免伤秒数（试用）
  },
};
for (const [id, c] of Object.entries(SPECS)) c.key = id;
for (const [id, c] of Object.entries(ACTIVE_SPECS)) { c.key = id + '.active'; c.mods = c.mods || {}; c.skill = id; }

// 存档里的专精键：普通专精 = 技能 id，主动 = 技能 id + '.active'
export function specDef(key) {
  if (!key) return null;
  if (key.endsWith('.active')) return ACTIVE_SPECS[key.slice(0, -7)] || null;
  return SPECS[key] || null;
}
