// 冰站着打为什么不吃冷却（ES-HASTE-02，手动跑，只量不判定）：一只怪走进冰圈，记每一下的时间、离主角多远；再看推力改小以后 20 秒打死几只
// 用法：gh workflow run check.yml --ref 分支 -f only="probe-ice-ring"
/**
 * @module M03
 * @feature ES-HASTE-02.m
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends weapons/orbit.js, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const errs = [], R = { 一只: {}, 打死: {} }, jobs = [];
for (const cd of [1, 0.6]) jobs.push(['one', cd, 1, 1]);
for (const kb of ['1', 'cd', '0']) for (const cd of [1, 0.84, 0.6]) for (const seed of [1, 2, 3, 4, 5, 6]) if (!(cd === 1 && kb === 'cd')) jobs.push(['kill', cd, kb, seed]);
const run = ([kind, cd, kb, seed]) => {
  const { T } = window, { g, p, w } = T, it = w.mainInst; if (T.enc) T.enc.update = () => {}; g.xp.drop = () => {}; g.coins.drop = () => {}; g.onDiscover = () => {}; g.firstTips.enabled = false; g.combat.showNumber = () => {}; g.combat.showReaction = () => {};
  it.level = 5; p.stats.critChance = 0; g.combat.elementBias = null; T.Rng.seed(seed * 7919); g.inputCtl.getDirection = () => ({ x: 0, y: 0 });
  const base = p.stats.cooldownMul, mod = it.mod; it.mod = function (k, f) { const v = mod.call(this, k, f); return k === 'knockback' ? v * (kb === 'cd' ? cd : +kb) : v; };
  const one = kind === 'one', mobs = [], log = []; let born = 0, kills = 0, t = 0;
  const add = () => { const a = born++ * 2.399 + seed * 0.71, d = one ? 260 : 380 + ((born * 37) % 80), e = T.mob(Math.cos(a) * d, Math.sin(a) * d, { hp: one ? 1e6 : 300 }); e.speed = e.def.speed; e.kbResist = 0; return e; };
  for (let i = 0; i < (one ? 1 : 30); i++) mobs.push(add());
  if (one) { const hit = it.hit; it.hit = (e, d, x, y, k, o) => { log.push([+t.toFixed(2), Math.round(Math.hypot(e.x - p.x, e.y - p.y)), o && o.noTrait ? '少' : '全']); return hit.call(it, e, d, x, y, k, o); }; }
  for (let i = 0; i < 1200; i++) { g.snapT = 1e9; p.stats.cooldownMul = base * cd; p.hp = p.stats.maxHp; g.step(0, 1000 / 60); t += 1 / 60; if (!one) for (let k = 0; k < mobs.length; k++) if (mobs[k].dead) { kills++; mobs[k] = add(); } }
  return one ? { 圈: Math.round(it.stats.orbit * it.area), n: log.length, log: log.slice(0, 14).map((x) => x.join(' ')) } : kills;
};
const work = async (S) => {
  while (jobs.length) { const j = jobs.shift(); try { await S.start([], { stage: 1, main: 'orbit', seed: j[3] }); const r = await S.page.evaluate(run, j); if (j[0] === 'one') R.一只[`冷却×${j[1]}`] = r; else (R.打死[`推力 ${j[2]} 冷却×${j[1]}`] ||= []).push(r); } catch (e) { errs.push(`EXCEPTION: ${j} ${String(e.message || e).slice(0, 200)}`); } }
  errs.push(...S.errs); await S.page.context().browser().close();
};
await Promise.all((await Promise.all([1, 2, 3, 4].map(() => sandbox(process.argv)))).map(work));
for (const k of Object.keys(R.打死)) R.打死[k] = `${(R.打死[k].reduce((a, b) => a + b, 0) / R.打死[k].length / 20).toFixed(2)} 只/秒`;
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
