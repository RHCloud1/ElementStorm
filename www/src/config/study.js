// 元素研修（Codex D16 docs/design-review-modes.md §4，首测值）：花现有金币，九种元素分别强化，最高 5 阶，每阶该元素技能基础伤害 +2%（封顶 +10%）。
// 成本逐阶 100 / 200 / 350 / 550 / 800（单元素 2000，九元素 18000）。不花研究经验；不另设九种货币。
// 伤害口径：在单个伤害来源上应用一次；融合技能取两个元素研修百分比的平均（例如火 +10%、风 +4% → 火焰旋风 +7%）。
// D18 的突破（Lv6～15、精华 / 结晶 / 风暴之心）还没接。
export const STUDY = { maxTier: 5, perTier: 0.02, costs: [100, 200, 350, 550, 800] };
export const STUDY_ELEMENTS = ['fire', 'water', 'ice', 'thunder', 'wind', 'earth', 'poison', 'light', 'void'];

export function studyTier(save, el) {
  const s = save && save.data && save.data.study;
  return Math.max(0, Math.min(STUDY.maxTier, (s && s[el]) || 0));
}

export function studyBonus(save, els) {
  if (!els || !els.length) return 0;
  let sum = 0;
  for (const el of els) sum += studyTier(save, el) * STUDY.perTier;
  return sum / els.length;
}
