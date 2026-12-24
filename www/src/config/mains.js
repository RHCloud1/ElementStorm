// 起始元素（用户 12-12：光变成普通元素，所有元素都可以作为"主武器"= 开局自带的技能，选了以后永久生效、推关解锁；
// 起始技能不能融合，改成只有选它开局才有的专属强化"觉醒"；其余元素照常融合；一局 = 起始技能 + 三个组合技，最多学七个）。
// 文件名沿用 mains.js（MAIN_WEAPONS = 可选的起始元素）。
//   id 技能 id / el 元素 / tag 一句话玩法 / unlock：null = 一开始就有，{ stage: n } = 通关第 n 关解锁（以后可加游戏外等级 { level }）
//   awaken：起始技能满级后依次出现的两档觉醒卡（只有这个元素开局时才出现）：mods 合并进技能（Mul 相乘、Add 相加、其余覆盖）、dmgMul 伤害倍数
export const MAIN_WEAPONS = [
  { id: 'laser', route: 'offense', el: 'light', tag: '单体 · 持续照射', unlock: null,
    awaken: [
      // 用户 12-12：光不能给穿透（太强、比光电还强）；光的特点是目标离开范围专注就重算，所以射程和专注对光最重要
      // 用户 12-12 第二次：光的单独强化改成大幅强化单体伤害（其他射线都没有纯光高），略微加射程，打 Boss 用
      { name: '聚能', desc: '单体伤害 ×2.2，专注上限 ×4 → ×6，射程 +10%', mods: { rampMaxMul: 1.5, rangeMul: 1.1, widthMul: 1.2 }, dmgMul: 2.2 },
      { name: '歼星', desc: '单体伤害再 ×2（合计 ×4.4），专注叠得快一倍，换目标保留一半专注，射程再 +10%', mods: { rangeMul: 1.1, rampRateMul: 2, focusKeep: 0.5 }, dmgMul: 2 },
    ],
    // 设计指导 §2 光的守势 + §8 ES-PILOT-01（试验值）
    alt: { route: 'defense', offer: true, awaken: [
      // 第六轮评审（docs/art/element-review-06.md）：光守加「截光」——每 0.22 秒自动打掉预计最早命中你的敌方子弹（首测值）
      { name: '警戒', desc: '敌人靠近到 150 以内时光束转火打它 0.6 秒，原目标留光印、保留一半专注，打完锁回；另外每 0.22 秒自动打掉一颗快要打中你的敌方子弹（截光），伤害 ×1.2', mods: { guardRange: 150, guardTime: 0.6, guardEvery: 1.2, guardKeep: 0.5, interceptEvery: 0.22 }, dmgMul: 1.2 },
      { name: '折返', desc: '转火打近敌的伤害 ×1.5，锁回原目标时专注全部保留，伤害 ×1.2', mods: { guardMul: 1.5, guardKeep: 1 }, dmgMul: 1.2 },
    ] } },
  { id: 'voidorb', route: 'offense', el: 'void', tag: '群体 · 吸引 · 百分比伤害', unlock: { stage: 1 },
    awaken: [
      { name: '扩张奇点', desc: '黑洞范围 ×1.1，伤害 ×1.2', mods: { radiusMul: 1.1 }, dmgMul: 1.2 }, // 用户：暗只要一个，强化在范围和吸力。基础放大后 ×1.1 = 180，和极寒奇点一样大
      // 负责人 12-24：「是吸力太强」→ 吸力 ×1.6 改 ×1.3（黑球里 544 → 338）。伤害收回到黑洞改小之前的 ×1.2 / ×1.4：改小时为了补偿加到过 1.3 / 1.6，现在圈又大了，打到的怪多（REVIEW）
      { name: '事件视界', desc: '吸力 ×1.3、持续 ×1.4，伤害 ×1.4', mods: { pullMul: 1.3, lifeMul: 1.4 }, dmgMul: 1.4 },
    ],
    // 设计指导 §2 暗的守势（框架，试验值；offer: false = 正式版先不出，测试面板可试）
    alt: { route: 'defense', offer: false, awaken: [
      { name: '偏转', desc: '黑洞不再追敌群，而是落在威胁方向、离你 230 的安全距离外，挡在你和怪之间，伤害 ×1.2', mods: { deflectDist: 230 }, dmgMul: 1.2 },
      { name: '守界', desc: '你走得离黑洞太近时，黑洞向外挪一次，重新拉开距离，伤害 ×1.2', mods: { deflectShift: 1 }, dmgMul: 1.2 },
    ] } },
  { id: 'flame', route: 'offense', el: 'fire', tag: '扇形 · 高频灼烧', unlock: { stage: 1 },
    awaken: [
      { name: '烈焰长龙', desc: '火焰更长更宽（×1.15 / ×1.2），伤害 ×1.3', mods: { lengthMul: 1.15, angleMul: 1.2 }, dmgMul: 1.3 },
      { name: '双向喷射', desc: '身后同时喷出第二道火焰，伤害 ×1.2', mods: { twinCone: true }, dmgMul: 1.2 },
    ],
    // 设计指导 §3 火守（试验值）
    alt: { route: 'defense', offer: true, awaken: [
      { name: '留烬', desc: '每 2.4 秒在喷射方向留下一道余烬弧，敌人穿过就被烧一次，伤害 ×1.2', mods: { emberEvery: 2.4, emberLife: 1.6, emberHalf: 0.873, emberDist: 0.5, emberMul: 4 }, dmgMul: 1.2 },
      { name: '回燃', desc: '第一只从外往里越过余烬弧的敌人引爆整道弧，向外爆燃击退，伤害 ×1.2', mods: { emberBlast: 10, emberBlastBand: 110, emberBlastKnock: 280 }, dmgMul: 1.2 },
    ] } },
  { id: 'nova', route: 'defense', el: 'water', tag: '范围 · 击退 · 潮湿', unlock: { stage: 2 },
    awaken: [
      { name: '连绵潮汐', desc: '每轮多一道水波，范围 ×1.08，伤害 ×1.2', mods: { wavesAdd: 1, radiusMul: 1.08 }, dmgMul: 1.2 },
      { name: '怒涛', desc: '击退 ×1.6、范围 ×1.05，伤害 ×1.6', mods: { knockMul: 1.6, radiusMul: 1.05 }, dmgMul: 1.6 },
    ],
    // 设计指导 §2 水的攻势（框架）
    alt: { route: 'offense', offer: false, awaken: [
      { name: '聚流', desc: '第一道水波照常一整圈挂潮湿，后面的水波集中成扇形，冲向潮湿敌人最多的方向，更远更痛，伤害 ×1.2', mods: { surgeHalf: 0.6, surgeRange: 1.35, surgeMul: 1.6 }, dmgMul: 1.2 },
      { name: '破浪', desc: '扇形水波到头时在波峰炸开水压爆裂，伤害 ×1.3', mods: { crestBurst: 2.5, crestR: 60 }, dmgMul: 1.3 },
    ] } },
  { id: 'chain', route: 'offense', el: 'thunder', tag: '远程 · 多目标弹跳', unlock: { stage: 2 },
    awaken: [
      { name: '雷网', desc: '弹跳 +2，伤害 ×1.4', mods: { targetsAdd: 2 }, dmgMul: 1.4 },
      // 用户 12-12：电的大招没看出效果；12-13：终极形态保留普通闪电，并随即召唤天雷
      { name: '天雷', desc: '连锁闪电照常释放，每放一次随即从天上劈下 3 道天雷，每道都重新选目标：屏幕内有首领先劈首领，其次精英，再随机普通怪（范围伤害 + 感电）；另外每 0.6 秒还有一道天雷，伤害 ×1.3', mods: { skyStrike: 0.6, skyPerCast: 3, skyRadius: 75, skyMul: 1.1 }, dmgMul: 1.3 },
    ],
    // 设计指导 §3 电守（试验值）
    alt: { route: 'defense', offer: true, awaken: [
      { name: '蓄电', desc: '留下最后一跳存成 1 格电荷：敌人靠近时立刻劈向它，2 秒没用就劈屏幕内的敌人，伤害 ×1.2', mods: { chargeStore: 1, chargeHold: 2, chargeGuard: 160, chargeMul: 1.6 }, dmgMul: 1.2 },
      { name: '回路', desc: '电荷放出后沿附近感电的敌人折返一次，伤害 ×1.2', mods: { chargeLoop: 1, chargeLoopRange: 220 }, dmgMul: 1.2 },
    ] } },
  { id: 'tornado', route: 'offense', el: 'wind', tag: '控制 · 击飞 · 吹开', unlock: { stage: 3 },
    awaken: [
      { name: '风暴群', desc: '龙卷风 +1、变大 ×1.1，伤害 ×1.7', mods: { countAdd: 1, radiusMul: 1.1 }, dmgMul: 1.7 },
      { name: '风暴眼', desc: '龙卷风更大（×1.15）、吹得更远，结束时分裂成两个小龙卷风继续推进，伤害 ×1.8', mods: { radiusMul: 1.15, pushMul: 1.3, split: true }, dmgMul: 1.8 }, // 用户：风的和普通区别不大
    ],
    // 风的守势 · D25（负责人确认，T-076）：第一次觉醒就给主动「破阵风暴」（和副技能主动专精同一套按钮 / 冷却 / 教学），
    // 第二次只强化同一个按钮（持续 1.65 → 2 秒，冷却不变）。旧的自动路线「侧风 → 开路」只留给更新前开的局续玩（legacy）。
    alt: { route: 'defense', offer: false, awaken: [
      { name: '破阵风暴', desc: '获得主动按钮「破阵」：身边狂风 1.65 秒，不断推开靠近的敌人，每秒三下（移动时往两侧分开），冷却 5.5 秒；旋风伤害 ×1.2', active: 'tornado.active', mods: {}, dmgMul: 1.2 },
      { name: '风暴延长', desc: '破阵风暴同一个按钮：每次狂风持续 1.65 → 2 秒，多推一下，冷却不变；旋风伤害 ×1.2', activeMods: { dur: 2 }, mods: {}, dmgMul: 1.2 },
    ], legacy: [
      { name: '侧风', desc: '每 1.2 秒沿移动方向两侧各刮一道侧风，把两边的怪往外吹开（正后方护不到），伤害 ×1.2', mods: { sideEvery: 1.2, sideReach: 200, sideLen: 130, sidePush: 260, sideMul: 0.8 }, dmgMul: 1.2 },
      { name: '开路', desc: '侧风之后在前方缺口两边再推一次，把挡路的怪推出路线，伤害 ×1.2', mods: { openPath: 1, openPush: 240 }, dmgMul: 1.2 },
    ] } },
  { id: 'orbit', route: 'defense', el: 'ice', tag: '贴身 · 减速冻结', unlock: { stage: 3 },
    awaken: [
      // ES-BAL-13：纯冰满级伤害 40 → 28，觉醒加成 ×1.2 / ×1.3 → ×1.4 / ×1.6，觉醒以后和原来一样（28 × 1.4 × 1.6 ≈ 40 × 1.2 × 1.3）
      { name: '冰锥环阵', desc: '冰锥 +2、变大，伤害 ×1.4', mods: { countAdd: 2, sizeMul: 1.2 }, dmgMul: 1.4 },
      { name: '极寒新星', desc: '每 3 秒爆出一圈寒潮，把周围的敌人冻住，伤害 ×1.6', mods: { frostNova: 3, novaRadius: 210 }, dmgMul: 1.6 },
    ],
    // 冰的攻势 · D25（负责人确认，T-077）：第一次觉醒就给主动「寒潮封界」（同副技能主动专精），第二次只强化同一个按钮
    // （冷却 32 → 28 秒，冻结时长不变）。基础冰锥挡弹照旧，不叠裂晶 / 棱枪 / 冰守新星。旧的「裂晶 → 棱枪」只留给更新前开的局续玩（legacy）。
    alt: { route: 'offense', offer: false, awaken: [
      { name: '寒潮封界', desc: '获得主动按钮「寒潮」：冻住战场上已出现的普通敌人 3 秒、精英 1.5 秒，首领只减速，冷却 32 秒；冰锥伤害 ×1.2', active: 'orbit.active', mods: {}, dmgMul: 1.2 },
      { name: '寒潮加速', desc: '寒潮封界同一个按钮：冷却 32 → 28 秒，冻结时长不变；冰锥伤害 ×1.2', activeMods: { cd: 28 }, mods: {}, dmgMul: 1.2 },
    ], legacy: [
      { name: '裂晶', desc: '每 2 秒取一枚外轨冰锥射向冻住的敌人，命中后碎裂、向前扇射碎晶，伤害 ×1.2', mods: { lanceEvery: 2, lanceRange: 320, lanceMul: 2.5, fanCount: 5, fanLen: 170, fanMul: 0.8 }, dmgMul: 1.2 },
      { name: '棱枪', desc: '冰锥变成棱枪，穿透路上的敌人，碎晶更多更远，伤害 ×1.3', mods: { lancePierce: 1, fanCount: 7, fanLen: 220 }, dmgMul: 1.3 },
    ] } },
  { id: 'trail', route: 'offense', el: 'poison', tag: '走位 · 毒沼 · 易伤', unlock: { stage: 4 },
    awaken: [
      { name: '蔓延毒沼', desc: '毒沼更宽（×1.15）、更持久（×1.3），伤害 ×1.4', mods: { radiusMul: 1.15, lifeMul: 1.3 }, dmgMul: 1.4 },
      { name: '剧毒', desc: '毒沼再宽一点，伤害 ×2', mods: { radiusMul: 1.1 }, dmgMul: 2 },
    ],
    // 设计指导 §2 毒的守势（框架）：依赖走位，站桩收益低
    alt: { route: 'defense', offer: false, awaken: [
      { name: '蚀足', desc: '追兵在毒沼里连续待 0.8 秒后被黏住减速 35%，离开后很快恢复，伤害 ×1.2', mods: { mireDelay: 0.8, mireSlow: 0.35 }, dmgMul: 1.2 },
      { name: '迟滞带', desc: '黏得更快（0.4 秒）、减速 55%，伤害 ×1.2', mods: { mireDelay: 0.4, mireSlow: 0.55 }, dmgMul: 1.2 },
    ] } },
  { id: 'guard', route: 'defense', el: 'earth', tag: '防御 · 震地', unlock: { stage: 4 },
    awaken: [
      // 用户 12-13：震地范围太大 → 范围加成收紧（×1.3 → ×1.12、×1.15 → ×1.08），换成更频繁 / 更高伤害
      // ES-BAL-13：纯土伤害翻倍，觉醒加成 ×1.4 / ×1.6 → ×1.2 / ×1.2：土被动点满后涨得最多，不收就又肉又痛
      { name: '山岳', desc: '震地范围 ×1.08、更频繁，伤害 ×1.2', mods: { quakeRadiusMul: 1.08, pulseMul: 0.75 }, dmgMul: 1.2 },
      { name: '不动如山', desc: '碰撞减伤再 +15%，震地范围 ×1.05，伤害 ×1.2', mods: { drAdd: 0.15, quakeRadiusMul: 1.05 }, dmgMul: 1.2 },
    ],
    // 设计指导 §3 土攻（试验值）
    alt: { route: 'offense', offer: true, awaken: [
      { name: '断层', desc: '第三震不再是一整圈，改成朝敌人最密的方向推出一道三段岩脊，伤害 ×1.3', mods: { ridgeSegs: 3, ridgeStep: 70, ridgeR: 55, ridgeMul: 1.6, ridgeGap: 0.09, ridgeKnock: 170 }, dmgMul: 1.3 },
      { name: '地脊', desc: '岩脊末端隆起岩峰重击，只有一只怪也吃满，伤害 ×1.3', mods: { ridgePeak: 4, ridgePeakR: 70 }, dmgMul: 1.3 },
    ] } },
];

// 一局最多学的元素技能数（不含起始技能）：6 个 = 两两融合成 3 个组合技（用户：主技能强化 + 三个组合技，最多学七个）
export const MAX_SKILLS = 6;

/**
 * 觉醒路线（攻势 / 守势）的数据与查询。
 * @module M01
 * @feature ES-FORM-01.a
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 路线 ID 稳定为 `元素.offense|defense`；原 awaken 数组 = 默认路线（route 字段标方向），alt = 另一条；
 *           只用 awakenDef/routesOf/defaultRoute 取定义，不复制两份；offer=false 时不再发新分支卡，但旧存档仍能读取
 * @depends —
 * @verify tools/test/check-forms.mjs（routes）
 * @evidence pending
 * @completed pending
 */
export const ROUTE_NAMES = { offense: '攻势', defense: '守势' };

// 某个起始技能的全部路线：[{ id, dir, star, offer, tiers }]（star = 原来的两档觉醒）
export function routesOf(skillId) {
  const m = mainDef(skillId);
  if (!m || !m.awaken) return [];
  const out = [{ id: `${m.el}.${m.route}`, dir: m.route, star: true, offer: true, tiers: m.awaken }];
  if (m.alt) out.push({ id: `${m.el}.${m.alt.route}`, dir: m.alt.route, star: false, offer: m.alt.offer !== false, tiers: m.alt.awaken, legacy: m.alt.legacy || null });
  return out;
}

// 默认路线 ID（旧存档没有 route 时映射到这里）
export function defaultRoute(skillId) {
  const r = routesOf(skillId)[0];
  return r ? r.id : null;
}

// 第 tier 档（0 起）觉醒定义；路线未知 / 档位越界返回 null。legacy = 更新前开的局（D25 之前的自动路线，只用于续局）
export function awakenDef(skillId, routeId, tier, legacy = false) {
  const r = routesOf(skillId).find((x) => x.id === routeId);
  if (!r) return null;
  return ((legacy && r.legacy ? r.legacy : r.tiers)[tier]) || null;
}

// 第一次觉醒时可选的路线（offer 关掉的不出）
// 局外解锁（元素研究院 ES-LAB-01，systems/research.js 启动时设置）：offer: false 的路线研究到等级后也会发卡
let routeUnlocked = () => false;
export function setRouteUnlock(fn) {
  routeUnlocked = fn;
}

export function offeredRoutes(skillId) {
  return routesOf(skillId).filter((r) => r.offer || routeUnlocked(r.id));
}

export function mainDef(id) {
  return MAIN_WEAPONS.find((m) => m.id === id) || null;
}

// save：systems/save.js 的 Save
export function isMainUnlocked(m, save) {
  if (!m.unlock) return true;
  if (m.unlock.stage) return !!save.best(m.unlock.stage)?.cleared;
  return false;
}

export function unlockText(m) {
  if (!m.unlock) return '';
  if (m.unlock.stage) return `通关第 ${m.unlock.stage} 关解锁`;
  return '未解锁';
}

// 当前选择的起始元素技能（没解锁 / 不存在时退回激光）
export function equippedMain(save) {
  const id = save.data.lastMain;
  const m = MAIN_WEAPONS.find((x) => x.id === id);
  return m && isMainUnlocked(m, save) ? m.id : 'laser';
}

// 已解锁的起始元素 id 列表（结算时对比前后，提示"解锁新的起始元素"）
export function unlockedMains(save) {
  return MAIN_WEAPONS.filter((m) => isMainUnlocked(m, save)).map((m) => m.id);
}
