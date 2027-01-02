// 黑洞隔多久打一下和帧率无关（ES-HOLE-01，T-187）：一只怪一直待在满级黑洞里 30 秒，30 / 45 / 60 / 120 帧挨的下数一样（差不超过 1 下），也正好是 30 秒 ÷ 间隔
// 用法（CI：tools/test/ci.sh）：node check-hole-tick.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M03
 * @feature ES-HOLE-01.t
 * @owner Claude（任务 T-187）
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends weapons/voidorb.js, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
try {
  for (const fps of [30, 45, 60, 120]) {
    await S.start([], { stage: 1, main: 'voidorb', seed: 2 });
    R[fps] = await page.evaluate((f) => {
      const { g, p, w } = T, it = w.mainInst; T.still(); if (T.enc) T.enc.update = () => {}; it.level = 5; const e = T.mob(200, 0, { hp: 1e9 }); let b = null;
      const go = () => { g.snapT = 1e9; p.hp = p.stats.maxHp; e.hp = e.maxHp; if (b) { e.x = b.x; e.y = b.y; } g.step(0, 1000 / f); };
      for (let i = 0; i < 10 * f && !b; i++) { go(); it.pool.forEachActive((o) => { if (!o.flying) b = o; }); }
      if (!b) return { 没展开: true }; b.life = 1e3; b.vx = b.vy = 0; for (let i = 0; i < f; i++) go(); const n0 = it.ticks || 0; for (let i = 0; i < 30 * f; i++) go();
      return { 下数: it.ticks - n0, 该有: Math.round(30 / it.dv('tick')) };
    }, fps);
  }
  for (const [f, r] of Object.entries(R)) A(r.下数 && Math.abs(r.下数 - r.该有) <= 1, `${f} 帧挨的下数不对 ${JSON.stringify(R)}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
