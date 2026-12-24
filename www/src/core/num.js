// 玩家看到的数（负责人 12-24：数值没有概念，不要小数，也不能小到 1 和 2——一有区别就差两三倍）。
// 代码和配置里的伤害 / 生命还是原来的单位，显示时统一 ×10 取整：史莱姆 1140 血、主角 1600 血、火每下 60、毒每下 20 起，永远没有小数。
// 改强度时配置里可以写小数（例如 damage: 6.3），玩家看到的是 63，差别能做得很细，不会一改就差两三倍。
/**
 * @module M04
 * @feature ES-NUM-02
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只管显示，不改结算；所有给玩家看的伤害 / 生命 / 回血都走这里，百分比、秒数、个数不走
 * @depends -
 * @verify tools/test/check-num-cards.mjs, tools/test/check-numbers.mjs
 * @evidence pending
 * @completed pending
 */
export const NUM_SCALE = 10;

// 单次伤害、生命：整数，最小 1；十万以上写「12万」
export function num(v) {
  const n = Math.max(1, Math.round(v * NUM_SCALE));
  return n >= 100000 ? `${Math.round(n / 10000)}万` : String(n);
}

// 战报里的合计：可以是 0
export function numTotal(v) {
  const n = Math.max(0, Math.round(v * NUM_SCALE));
  return n >= 100000 ? `${Math.round(n / 10000)}万` : String(n);
}
