// 九种元素拿满「咏唱加速」各多打死多少（ES-HASTE-01，手动跑，只量不判定）：站着打、走圈打，怪会死，每格 8 种站位
// 用法：gh workflow run check.yml --ref 分支 -f only="measure-haste"。报告里「每秒」= 每秒打死的血 ÷ 1.5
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
const ELS = ['fire', 'wind', 'light', 'thunder', 'ice', 'void', 'poison', 'water', 'earth'];
globalThis.SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
globalThis.GAINS = [[null, 1], ['cooldownMul', 0.84], ['cooldownMul', 0.6]];
globalThis.ARENAS = ['kill', 'run'];
globalThis.ONLY = [...ELS.map((el) => ['lv5', el]), ...['light', 'poison'].flatMap((el) => [['spec', el, 0], ['spec', el, 1]]), ['fuse', 'light+thunder'], ['fuse', 'light+wind'], ['fuse', 'light+poison']];
await import('./measure-gain.mjs');
