// 起始元素（用户 12-12：光变成普通元素，所有元素都可以作为"主武器"= 开局自带的技能，选了以后永久生效、推关解锁；
// 起始技能不能融合，改成只有选它开局才有的专属强化"觉醒"；其余元素照常融合；一局 = 起始技能 + 三个组合技，最多学七个）。
// 文件名沿用 mains.js（MAIN_WEAPONS = 可选的起始元素）。
//   id 技能 id / el 元素 / tag 一句话玩法 / unlock：null = 一开始就有，{ stage: n } = 通关第 n 关解锁（以后可加游戏外等级 { level }）
//   awaken：起始技能满级后依次出现的两档觉醒卡（只有这个元素开局时才出现）：mods 合并进技能（Mul 相乘、Add 相加、其余覆盖）、dmgMul 伤害倍数
export const MAIN_WEAPONS = [
  { id: 'laser', el: 'light', tag: '单体 · 持续照射', unlock: null,
    awaken: [
      // 用户 12-12：光不能给穿透（太强、比光电还强）；光的特点是目标离开范围专注就重算，所以射程和专注对光最重要
      // 用户 12-12 第二次：光的单独强化改成大幅强化单体伤害（其他射线都没有纯光高），略微加射程，打 Boss 用
      { name: '聚能', desc: '单体伤害 ×2.2，专注上限 ×4 → ×6，射程 +10%', mods: { rampMaxMul: 1.5, rangeMul: 1.1, widthMul: 1.2 }, dmgMul: 2.2 },
      { name: '歼星', desc: '单体伤害再 ×2（合计 ×4.4），专注叠得快一倍，换目标保留一半专注，射程再 +10%', mods: { rangeMul: 1.1, rampRateMul: 2, focusKeep: 0.5 }, dmgMul: 2 },
    ] },
  { id: 'voidorb', el: 'void', tag: '群体 · 吸引 · 百分比伤害', unlock: { stage: 1 },
    awaken: [
      { name: '扩张奇点', desc: '黑洞范围 ×1.3，伤害 ×1.2', mods: { radiusMul: 1.3 }, dmgMul: 1.2 }, // 用户：暗只要一个，强化在范围和吸力
      { name: '事件视界', desc: '吸力 ×1.6、持续 ×1.4、范围 ×1.15，伤害 ×1.4', mods: { pullMul: 1.6, lifeMul: 1.4, radiusMul: 1.15 }, dmgMul: 1.4 },
    ] },
  { id: 'flame', el: 'fire', tag: '扇形 · 高频灼烧', unlock: { stage: 1 },
    awaken: [
      { name: '烈焰长龙', desc: '火焰更长更宽（×1.3 / ×1.2），伤害 ×1.3', mods: { lengthMul: 1.3, angleMul: 1.2 }, dmgMul: 1.3 },
      { name: '双向喷射', desc: '身后同时喷出第二道火焰，伤害 ×1.2', mods: { twinCone: true }, dmgMul: 1.2 },
    ] },
  { id: 'nova', el: 'water', tag: '范围 · 击退 · 潮湿', unlock: { stage: 2 },
    awaken: [
      { name: '连绵潮汐', desc: '每轮多一道水波，范围 ×1.2，伤害 ×1.2', mods: { wavesAdd: 1, radiusMul: 1.2 }, dmgMul: 1.2 },
      { name: '怒涛', desc: '击退 ×1.6、范围 ×1.15，伤害 ×1.6', mods: { knockMul: 1.6, radiusMul: 1.15 }, dmgMul: 1.6 },
    ] },
  { id: 'chain', el: 'thunder', tag: '远程 · 多目标弹跳', unlock: { stage: 2 },
    awaken: [
      { name: '雷网', desc: '弹跳 +2，伤害 ×1.3', mods: { targetsAdd: 2 }, dmgMul: 1.3 },
      // 用户 12-12：电的大招没看出效果；12-13：终极形态保留普通闪电，并随即召唤天雷
      { name: '天雷', desc: '连锁闪电照常释放，每放一次随即从天上劈下 3 道天雷，劈向屏幕内随机的敌人（范围伤害 + 感电）；另外每 0.6 秒还有一道天雷，伤害 ×1.2', mods: { skyStrike: 0.6, skyPerCast: 3, skyRadius: 75, skyMul: 1.1 }, dmgMul: 1.2 },
    ] },
  { id: 'tornado', el: 'wind', tag: '控制 · 击飞 · 吹开', unlock: { stage: 3 },
    awaken: [
      { name: '风暴群', desc: '龙卷风 +1、变大 ×1.2，伤害 ×1.3', mods: { countAdd: 1, radiusMul: 1.2 }, dmgMul: 1.3 },
      { name: '风暴眼', desc: '龙卷风更大（×1.35）、吹得更远，结束时分裂成两个小龙卷风继续推进，伤害 ×1.4', mods: { radiusMul: 1.35, pushMul: 1.3, split: true }, dmgMul: 1.4 }, // 用户：风的和普通区别不大
    ] },
  { id: 'orbit', el: 'ice', tag: '贴身 · 减速冻结', unlock: { stage: 3 },
    awaken: [
      { name: '冰锥环阵', desc: '冰锥 +2、变大，伤害 ×1.2', mods: { countAdd: 2, sizeMul: 1.2 }, dmgMul: 1.2 },
      { name: '极寒新星', desc: '每 3 秒爆出一圈寒潮，把周围的敌人冻住，伤害 ×1.3', mods: { frostNova: 3, novaRadius: 210 }, dmgMul: 1.3 },
    ] },
  { id: 'trail', el: 'poison', tag: '走位 · 毒沼 · 易伤', unlock: { stage: 4 },
    awaken: [
      { name: '蔓延毒沼', desc: '毒沼更宽、更持久（×1.3），伤害 ×1.3', mods: { radiusMul: 1.3, lifeMul: 1.3 }, dmgMul: 1.3 },
      { name: '剧毒', desc: '毒沼再宽一点，伤害 ×1.8', mods: { radiusMul: 1.15 }, dmgMul: 1.8 },
    ] },
  { id: 'guard', el: 'earth', tag: '防御 · 震地', unlock: { stage: 4 },
    awaken: [
      // 用户 12-13：震地范围太大 → 范围加成收紧（×1.3 → ×1.12、×1.15 → ×1.08），换成更频繁 / 更高伤害
      { name: '山岳', desc: '震地范围 ×1.12、更频繁，伤害 ×1.4', mods: { quakeRadiusMul: 1.12, pulseMul: 0.75 }, dmgMul: 1.4 },
      { name: '不动如山', desc: '碰撞减伤再 +15%，震地范围 ×1.08，伤害 ×1.6', mods: { drAdd: 0.15, quakeRadiusMul: 1.08 }, dmgMul: 1.6 },
    ] },
];

// 一局最多学的元素技能数（不含起始技能）：6 个 = 两两融合成 3 个组合技（用户：主技能强化 + 三个组合技，最多学七个）
export const MAX_SKILLS = 6;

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
