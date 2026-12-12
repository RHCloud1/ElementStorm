// 主武器（用户：主武器不是每局开局选，而是选了以后永久生效；推关 / 游戏外等级解锁新主武器）。
// unlock：null = 一开始就有；{ stage: n } = 通关第 n 关解锁（以后 P4 有游戏外等级可加 { level: n }）。
// 主武器之间不分强弱，只是玩法不同。
export const MAIN_WEAPONS = [
  { id: 'laser', tag: '单体 · 持续照射', unlock: null },
  { id: 'voidorb', tag: '群体 · 吸引 · 百分比伤害', unlock: { stage: 1 } }, // 暂定通关第 1 关（方便测试，之后按用户意见调）
];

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

// 当前装备的主武器（没解锁 / 不存在时退回激光）
export function equippedMain(save) {
  const id = save.data.lastMain;
  const m = MAIN_WEAPONS.find((x) => x.id === id);
  return m && isMainUnlocked(m, save) ? m.id : 'laser';
}

// 已解锁的主武器 id 列表（结算时对比前后，提示"解锁新主武器"）
export function unlockedMains(save) {
  return MAIN_WEAPONS.filter((m) => isMainUnlocked(m, save)).map((m) => m.id);
}
