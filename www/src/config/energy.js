// 主线元素能量（Codex D18 §2 docs/design-review-endless.md，T-013 首测值）。
// 100 / 100，每 6 分钟恢复 1（含离线），主线开战扣 10，最终战败返 5。首关首通前不限重试；之后每个新关卡编号首次开战免费。
// 独立无尽、通关续战、训练场都不耗。主角跨局等级还没有 → 上限固定 100（以后 Lv5 / 10 / 15 / 20 / 25 各 +10，最高 150）。
// enabled = false 时整套不扣（首测保留关闭选项）。
export const ENERGY = {
  enabled: true,
  max: 100,
  regenMs: 6 * 60 * 1000,
  cost: 10,
  refund: 5,
};
