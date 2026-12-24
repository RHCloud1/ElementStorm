// 12-24 起「专精」和起始技能的「觉醒」合成一个，叫觉醒（ES-MAIN-01，负责人：「觉醒两次有点多余 其实觉醒和专精可以合并」）：
//   每个技能满级后可以觉醒一次，两种里选一种：下面的 SPECS 是甲，AWAKEN_B 是乙；主角技能也一样。选了就不再参与融合。
//   line = 预选页上的一句话；desc = 选卡、暂停页的完整说明。
//   dmgMul = 觉醒后这个技能的伤害倍数（融合会并进第二个技能、伤害 ×2～3.5，觉醒只用一个元素，所以给得少一些；REVIEW）。
//   主动专精（ACTIVE_SPECS）改成主角按钮（config/actives.js），只在 12-24 以前开的局里还会出。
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
    line: '照同一只越久越疼，涨得更快、更高',
    desc: '专注更快、更高：第 7 秒到 6 倍，之后每秒再 +15%（换目标重置）',
    dmgMul: 2.3,
    mods: { rampRateMul: 1 / 0.7, rampMaxMul: 1.5, rampTail: 0.15 },
  },
  // 02 暗 · 坍缩：内圈吸力 +35%，消失前再收拢一次（不额外叠生命比例伤害，沿用控制抗性）
  voidorb: {
    name: '坍缩', el: 'void',
    line: '吸得更紧，消失前收拢再炸一下',
    desc: '黑洞内圈吸力 +35%，消失前把怪往中间猛收一次，再炸开',
    dmgMul: 1.05,
    mods: { innerPullMul: 1.35, tightenAt: 0.45, tightenK: 0.45, collapseMul: 2.2 }, // collapseMul：消失时那一炸乘几倍（voidorb.collapse）
  },
  // 03 火 · 焚潮：同一目标连续受火 1 秒后，每 0.5 秒本技能伤害 +15%，最多 +60%；断火逐层降温，每个敌人分别计时
  flame: {
    name: '焚潮', el: 'fire',
    line: '同一只越烧越热，最多多疼六成',
    desc: '持续烧同一个敌人 1 秒后逐渐升温，每半秒伤害 +15%（最多 +60%），断火逐层降温',
    dmgMul: 1.6,
    mods: { heatStart: 1, heatStep: 0.5, heatAdd: 0.15, heatMax: 4 },
  },
  // 04 水 · 叠浪：每轮最后一波后 0.45 秒追加一道近浪（半径 65%、不推怪），近浪不再触发补浪；觉醒后所有浪的推力 ×0.35。
  // 近浪基础半伤；同轮同目标已被三道普通水波命中时，这一击恢复到基础伤害的 100%（T-016，判定在 nova.surgeHit）
  nova: {
    name: '叠浪', el: 'water',
    line: '每轮最后在身边多补一道更疼的浪',
    desc: '每轮最后一道水波后紧跟着追加一道近浪（范围 65%，不推怪），伤害一半，本轮吃满三道水波的敌人打满全额；代价：浪推得近了',
    dmgMul: 1.8,
    mods: { echoDelay: 0.45, echoRadius: 0.65, echoMul: 0.5, echoPush: 0, knockMul: 0.35 }, // 近浪不推怪，其余的浪推得近：站着不动每分钟挨打 0 → 370（负责人 12-24：水「有个比较强的击退 几乎可以挂机」）
  },
  // 05 冰 · 凝霜：同一敌人每被冰锥命中 3 次额外叠 1 层寒冷，单敌冷却 1 秒
  orbit: {
    name: '凝霜', el: 'ice',
    line: '多两枚更大的冰锥，冻得更快',
    desc: '冰锥 +2、变大，同一只怪每被打中 3 次多叠 1 层寒冷，冻得更快',
    dmgMul: 1.9,
    mods: { countAdd: 2, sizeMul: 1.2, frostEvery: 3, frostGap: 1 },
  },
  // 06 电 · 余震：多跳两次，末跳再分叉打最多两个没被打过的目标（各 60%），不递归
  chain: {
    name: '余震', el: 'thunder',
    line: '多跳两次，最后再分叉打两只',
    desc: '弹跳 +2，最后一跳分叉打最多 2 个新目标（各 60% 伤害）',
    dmgMul: 1.9,
    mods: { targetsAdd: 2, forkCount: 2, forkMul: 0.6 },
  },
  // 07 风 · 长风：每卷入一个新敌人延时 0.2 秒（最多 +1 秒），半径随之最多到 125%；同一敌人不重复续时
  tornado: {
    name: '长风', el: 'wind',
    line: '卷进来的怪越多，转得越久越大',
    desc: '龙卷风卷入的新敌人越多，持续越久、越大（5 个就到顶：+1 秒、+25%）',
    dmgMul: 1.9,
    mods: { gustExtend: 0.2, gustExtendMax: 1, gustGrowMax: 0.25 },
  },
  // 08 土 · 磐心：每次被撞后加一层岩甲，每层让碰撞伤害再 ×0.92，最多 3 层；3 秒没被撞开始每秒掉一层；不挡远程弹
  guard: {
    name: '磐心', el: 'earth',
    line: '拦下冲过来的怪，越挨打越硬',
    desc: '冲向你的突进在身边 110 内被地刺截停（短晕并击退）；每被撞一次叠一层岩甲（最多 3 层），每层碰撞伤害再 -8%，3 秒没被撞逐层消退，不挡子弹',
    dmgMul: 1.8,
    // T-082 截停（REVIEW 试用值）：dashGuard 半径、dashGuardStun 眩晕秒数（× 韧性）、dashGuardKb 击退初速
    mods: { plateMul: 0.92, plateMax: 3, plateHold: 3, plateDecay: 1, dashGuard: 110, dashGuardStun: 0.6, dashGuardKb: 520 },
  },
  // 09 毒 · 深蚀：敌人每进入一团新的毒沼额外叠 1 层中毒（单敌间隔 ≥ 0.5 秒），中毒时间 +1 秒；上限仍是 10 层
  trail: {
    name: '深蚀', el: 'poison',
    line: '换着毒沼踩，毒叠得更快更久',
    desc: '敌人每踩进一团新的毒沼额外叠 1 层中毒（同一敌人每秒最多 2 次），中毒多持续 1 秒',
    dmgMul: 1.7,
    mods: { patchStack: 1, patchGap: 0.5, patchLinger: 1 },
  },
};

/**
 * 觉醒的第二种（乙）：从原来起始技能的觉醒里挑出一眼看得出不一样的（config/mains.js），数值沿用、两档合成一次。
 * 没搬过来的旧形态（歼星、极寒新星、留烬、偏转……）隐藏，不删，只在 12-24 以前开的局里还有。
 * @module M01
 * @feature ES-MAIN-01.c
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * from = 对应的旧路线（config/mains.js routesOf 的 id）：图鉴里以前点亮过的照算
 * @contract 每个技能只能觉醒一次；甲乙看得出、玩起来都不一样，不是只换数字；键 = 技能 id + '.b'，存进快照
 * @depends M02/upgrades.specChoices, M03/WeaponBase.specWith
 * @verify tools/test/check-main-rules.mjs
 * @evidence pending
 * @completed pending
 */
export const AWAKEN_B = {
  laser: {
    name: '截光', el: 'light', from: 'light.defense',
    line: '自动打掉飞来的子弹，先打贴身的怪',
    desc: '一颗接一颗地打掉快要打中你的子弹（每秒最多四颗）；怪贴到身边时光束先转过去打它，打完再回来，专注不丢',
    dmgMul: 1.9,
    mods: { guardRange: 150, guardTime: 0.6, guardEvery: 1.2, guardKeep: 1, guardMul: 1.5, interceptEvery: 0.22 },
  },
  voidorb: {
    name: '事件视界', el: 'void', from: 'void.offense',
    line: '黑洞更大，多留四成时间',
    desc: '黑洞更大，多留四成时间，吸得更紧',
    dmgMul: 1.35,
    mods: { radiusMul: 1.15, pullMul: 1.3, lifeMul: 1.4 },
  },
  flame: {
    name: '双向喷射', el: 'fire', from: 'fire.offense',
    line: '身后也喷一道火，前后都烧',
    desc: '身后同时喷出第二道火焰，前后都烧',
    dmgMul: 1.6,
    mods: { twinCone: true },
  },
  nova: {
    name: '聚流', el: 'water', from: 'water.offense',
    line: '后面的浪收成一股，冲向怪多的一边',
    desc: '每轮第一道水波照常一整圈，后面的收成一道扇形大浪，冲向怪最多的一边，更远更疼，浪头再炸开；身后不再推怪',
    dmgMul: 1.4,
    mods: { surgeHalf: 0.6, surgeRange: 1.35, surgeMul: 1.6, crestBurst: 2.5, crestR: 60 },
  },
  orbit: {
    name: '裂晶', el: 'ice', from: 'ice.offense',
    line: '把冰锥射出去，碎成一片冰晶',
    desc: '每 2 秒把一枚冰锥射向冻住的怪，穿过一路上的怪，碎成一片冰晶',
    dmgMul: 1.7,
    mods: { lanceEvery: 2, lanceRange: 320, lanceMul: 2.5, lancePierce: 1, fanCount: 7, fanLen: 220, fanMul: 0.8 },
  },
  chain: {
    name: '蓄电', el: 'thunder', from: 'thunder.defense',
    line: '存一格电，谁靠近先劈谁',
    desc: '每次留一格电：怪一靠近立刻劈它，再沿着附近带电的怪跳一圈；2 秒没用上就劈远处的',
    dmgMul: 1.8,
    mods: { chargeStore: 1, chargeHold: 2, chargeGuard: 160, chargeMul: 1.6, chargeLoop: 1, chargeLoopRange: 220 },
  },
  tornado: {
    name: '风暴群', el: 'wind', from: 'wind.offense',
    line: '多一个龙卷风，都更大一点',
    desc: '多一个龙卷风，都变大一成',
    dmgMul: 1.8,
    mods: { countAdd: 1, radiusMul: 1.1 },
  },
  guard: {
    name: '断层', el: 'earth', from: 'earth.offense',
    line: '朝怪多的一边推出一排石脊',
    desc: '第三次震地改成朝怪最多的一边推出一排石脊，末端隆起一座石峰重砸',
    dmgMul: 1.5,
    mods: { ridgeSegs: 3, ridgeStep: 70, ridgeR: 55, ridgeMul: 1.6, ridgeGap: 0.09, ridgeKnock: 170, ridgePeak: 4, ridgePeakR: 70 },
  },
  trail: {
    name: '迟滞带', el: 'poison', from: 'poison.defense',
    line: '毒沼变黏，踩进去走不动',
    desc: '毒沼变黏：怪踩进去一眨眼就走不动，慢一半多',
    dmgMul: 1.7,
    mods: { mireDelay: 0.4, mireSlow: 0.55 },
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
    desc: '主动：按下后身边刮一阵狂风，不断推开靠近的敌人，每秒三下（移动时往两侧分开），冷却 5 秒半',
    tip: '按右下的「破阵」按钮：身边刮起一阵狂风，圈里的怪每秒被推三下，直到出圈。移动中施放会把前方的怪往两边分开，适合冲出包围。精英每下只推一半，首领推不动。冷却 5 秒半。',
    act: { dur: 1.65, cd: 5.5, radius: 138, push: 1360, side: 875, eliteMul: 0.5, every: 1 / 3 },
  },
  // 冰守 · 寒潮封界：冷却 32 秒；按下瞬间冻住战场上所有活着的敌人（含屏外已生成的）：普通 3 秒（× 韧性）、精英 1.5 秒；
  // 首领只减速 20% 1 秒；只结算一次，之后出生的不补冻。冻结期间敌人不动、不攻击，已经飞出的子弹照常飞。
  orbit: {
    name: '寒潮封界', el: 'ice', active: 'frost', short: '寒潮',
    desc: '主动：按下瞬间冻住全场敌人（普通最多 3 秒、精英 1 秒半，首领只减速），冷却 32 秒',
    tip: '按右下的「寒潮」按钮：全场已经出现的敌人立刻冻住，普通怪最多 3 秒、精英 1 秒半，首领只减速 1 秒。之后才出生的怪不受影响，已经飞出的子弹照常飞。冷却 32 秒，留到被围或首领召唤时用。',
    act: { cd: 32, freeze: 3, eliteFreeze: 1.5, bossSlow: 0.2, bossSlowT: 1, passT: 0.8 }, // passT：T-082 施放后穿行免伤秒数（试用）
  },
};
for (const [id, c] of Object.entries(SPECS)) c.key = id;
for (const [id, c] of Object.entries(AWAKEN_B)) c.key = id + '.b';
for (const [id, c] of Object.entries(ACTIVE_SPECS)) { c.key = id + '.active'; c.mods = c.mods || {}; c.skill = id; }

// 存档里的专精键：普通专精 = 技能 id，主动 = 技能 id + '.active'
export function specDef(key) {
  if (!key) return null;
  if (key.endsWith('.active')) return ACTIVE_SPECS[key.slice(0, -7)] || null;
  if (key.endsWith('.b')) return AWAKEN_B[key.slice(0, -2)] || null;
  return SPECS[key] || null;
}
