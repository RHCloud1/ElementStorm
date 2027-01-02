// 九种元素拿满「咏唱加速」各多打死多少（ES-HASTE-01，手动跑，只量不判定）：站着打、走圈打，怪会死，每格 6 种站位
// 四份分开派、同时跑（measure-haste、-b、-c、-d）：gh workflow run check.yml --ref 分支 -f only="measure-haste"。报告里「每秒」= 每秒打死的血 ÷ 1.5
/**
 * @module M03
 * @feature ES-HASTE-01.m
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends tools/test/measure-gain.mjs
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
globalThis.SEEDS = [1, 2, 3, 4, 5, 6];
globalThis.GAINS = [[null, 1], ['cooldownMul', 0.84], ['cooldownMul', 0.6]];
globalThis.ARENAS = ['kill', 'run'];
globalThis.ONLY = [
  [['lv5', 'light'], ['lv5', 'poison'], ['lv5', 'fire'], ['lv5', 'wind']],
  [['lv5', 'ice'], ['lv5', 'thunder'], ['lv5', 'void'], ['lv5', 'water'], ['lv5', 'earth']],
  [['spec', 'light', 0], ['spec', 'light', 1], ['spec', 'poison', 0], ['spec', 'poison', 1]],
  [['fuse', 'light+thunder'], ['fuse', 'light+wind'], ['fuse', 'light+poison']],
][globalThis.HASTE_PART || 0];
await import('./measure-gain.mjs');
