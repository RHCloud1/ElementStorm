// 光的融合：按固定时间触发的效果（毒液、岩刺）不能因为冷却缩短而变弱；不减冷却时和原来一样
// 用法（CI：tools/test/ci.sh）：node check-ray-haste.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M03
 * @feature ES-LIGHT-01.h
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends weapons/laser.js, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
// 每滩毒液的伤害、每次岩刺打目标的伤害、20 秒总伤害
const cell = async (key, cd) => {
  await S.start([], { stage: 1, main: 'laser', seed: 3 });
  return page.evaluate(([key, cd]) => {
    const { T } = window, { g, p, w } = T, m = w.mainInst; if (T.enc) T.enc.update = () => {}; g.xp.drop = () => {}; g.coins.drop = () => {}; g.onDiscover = () => {}; g.firstTips.enabled = false; g.combat.showNumber = () => {};
    m.level = 5; T.learn(key.split('+').find((x) => x !== 'light')); if (!T.fuse(key)) return { skip: 1 };
    const x = [...w.owned.values()].find((i) => i.toxDrop && i.fusion), one = [], base = p.stats.cooldownMul; p.stats.critChance = 0; g.combat.elementBias = null; p.invuln = 1e9; T.Rng.seed(77);
    const tox = x.toxDrop.bind(x); x.toxDrop = (...a) => { const n = new Set(); if (x.pools) x.pools.forEachActive((q) => n.add(q)); tox(...a); if (x.pools) x.pools.forEachActive((q) => { if (!n.has(q)) one.push(q.dmg); }); };
    const rock = x.rockBurst.bind(x); x.rockBurst = (b, t, ...a) => { const k = x.rocks || 0, h = x.hit; let first; x.hit = (e, d, ...z) => { first ??= d; return h.call(x, e, d, ...z); }; rock(b, t, ...a); x.hit = h; if ((x.rocks || 0) > k) one.push(first); };
    const mobs = []; for (let i = 0; i < 20; i++) { const a = i * 2.399, d = 80 + (i * 53) % 200; mobs.push(T.mob(Math.cos(a) * d, Math.sin(a) * d, { hp: 3000 })); }
    for (let i = 0; i < 1200; i++) { g.snapT = 1e9; p.stats.cooldownMul = base * cd; p.hp = p.stats.maxHp; for (const e of mobs) if (!e.dead) e.hp = e.maxHp; g.step(0, 1000 / 60); }
    return { n: one.length, one: one.length ? one.reduce((a, b) => a + b, 0) / one.length : 0, want: x.stats.dps * x.dv('tick') * p.stats.damageMul, dmg: g.combat.ledger.summary().total };
  }, [key, cd]);
};
try {
  // least：20 秒至少几次（毒液每 0.6 秒、岩刺每 1 秒，说明里写的）
  for (const [key, mul, least] of [['light+poison', 'toxMul', 32], ['earth+light', 'rockMul', 19]]) {
    const a = await cell(key, 1), b = await cell(key, 0.7); if (a.skip) { A(false, `${key} 融不出来`); continue; }
    R[key] = { 次数: [a.n, b.n], 每次: [+a.one.toFixed(2), +b.one.toFixed(2)], 总伤害: [Math.round(a.dmg), Math.round(b.dmg)] };
    A(a.n >= least, `${key} 20 秒只触发 ${a.n} 次，比说明写的少`); A(a.one > 0 && Math.abs(b.one / a.one - 1) < 0.01, `${key} 冷却七折，每次的伤害变了：${a.one.toFixed(2)} → ${b.one.toFixed(2)}（${mul}）`);
    A(b.n >= a.n * 0.95, `${key} 冷却七折，触发得少了：${a.n} → ${b.n}`);
  }
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
