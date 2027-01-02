// 击退推多远和帧率无关（ES-KNOCK-01，T-187）：同样一下击退，30 / 45 / 60 / 120 帧推开的距离差不到 1%，60 帧时和原来的算法一样；帧长忽长忽短也一样
// 用法（CI：tools/test/ci.sh）：node check-knock-same.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M05
 * @feature ES-KNOCK-01.t
 * @owner Claude（任务 T-187）
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends systems/enemy-manager.js, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
try {
  await S.start([], { stage: 1, main: 'flame', seed: 2 });
  R.推开 = await page.evaluate(() => {
    const { g, p } = T, o = {}; T.still(); if (T.enc) T.enc.update = () => {}; const go = (steps) => { const e = T.mob(900, 0, { hp: 1e6 }), x = e.x; e.speed = 0; e.kbX = 500; e.kbY = 0; for (const ms of steps) { g.snapT = 1e9; p.hp = p.stats.maxHp; g.step(0, ms); } const d = e.x - x; g.enemies.releaseAll(); return +d.toFixed(2); };
    for (const fps of [30, 45, 60, 120]) o[fps] = go(Array(Math.round(fps * 1.5)).fill(1000 / fps)); o.忽快忽慢 = go(Array.from({ length: 60 }, (_, i) => [1000 / 60, 1000 / 30, 1000 / 40, 1000 / 90][i % 4]));
    let d = 0, v = 500; for (let i = 0; i < 90; i++) { d += v / 60; v *= Math.exp(-8 / 60); } o.原来六十帧 = +d.toFixed(2); return o;
  });
  const r = R.推开; A(Math.abs(r[60] - r.原来六十帧) < 0.2, `60 帧和原来不一样 ${JSON.stringify(r)}`); A([30, 45, 120, '忽快忽慢'].every((k) => Math.abs(r[k] / r[60] - 1) < 0.01), `不同帧率推得不一样远 ${JSON.stringify(r)}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
