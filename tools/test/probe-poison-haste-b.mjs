// 毒减冷却减多少、杀得快多少的曲线（ES-HASTE-03，手动跑，只量不判定）：lv5 换着走圈，每格 8 种站位，怪 300 血
/**
 * @module M03
 * @feature ES-HASTE-03.n
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends tools/test/measure-gain.mjs
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
globalThis.SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
globalThis.MOB_HP = 300;
globalThis.HITS = true;
globalThis.SPINS = [0.8, 1, 1.15, 1.3, 1.5, 1.7, 2, 2.4];
globalThis.GAINS = [[null, 1], ['cooldownMul', 0.95], ['cooldownMul', 0.9], ['cooldownMul', 0.84], ['cooldownMul', 0.76], ['cooldownMul', 0.68], ['cooldownMul', 0.6]];
globalThis.ARENAS = ['run'];
globalThis.ONLY = [[['lv5', 'poison']]].flat();
await import('./measure-gain.mjs');
