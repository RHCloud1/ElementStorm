// 冰吃冷却吃到多少（ES-HASTE-02，手动跑，只量不判定）：一只怪走进冰圈，记每一下的时间、离主角多远；再看站着 / 走圈各 40 秒打死几只、同一只怪隔多久挨一下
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
for (const arena of ['站', '走']) for (const cd of [1, 0.84, 0.6]) for (const seed of [1, 2, 3, 4]) jobs.push(['kill', cd, arena, seed]);
const run = ([kind, cd, kb, seed]) => {
  const { T } = window, { g, p, w } = T, it = w.mainInst; if (T.enc) T.enc.update = () => {}; g.xp.drop = () => {}; g.coins.drop = () => {}; g.onDiscover = () => {}; g.firstTips.enabled = false; g.combat.showNumber = () => {}; g.combat.showReaction = () => {};
  it.level = 5; p.stats.critChance = 0; g.combat.elementBias = null; T.Rng.seed(seed * 7919); let t = 0; g.inputCtl.getDirection = () => (kb === '走' ? { x: Math.cos(t * 1.3), y: Math.sin(t * 1.3) } : { x: 0, y: 0 });
  const base = p.stats.cooldownMul, mod = it.mod; it.mod = function (k, f) { return mod.call(this, k, f); };
  const one = kind === 'one', mobs = [], log = []; let born = 0, kills = 0;
  const add = () => { const a = born++ * 2.399 + seed * 0.71, d = one ? 260 : (born <= 30 ? 220 + born * 20 : 380 + ((born * 37) % 80)), e = T.mob(Math.cos(a) * d, Math.sin(a) * d, { hp: one ? 1e6 : 300 }); e.speed = e.def.speed; e.kbResist = 0; return e; };
  for (let i = 0; i < (one ? 1 : 30); i++) mobs.push(add());
  if (one) { const hit = it.hit; it.hit = (e, d, x, y, k, o) => { log.push([+t.toFixed(2), Math.round(Math.hypot(e.x - p.x, e.y - p.y)), o && o.noTrait ? '少' : '全']); return hit.call(it, e, d, x, y, k, o); }; }
  const life = new Map(), gaps = [], froze = []; if (!one) { const hit = it.hit; it.hit = (e, d, x, y, k, o) => { const L = life.get(e.serial) || life.set(e.serial, { t0: t, n: 0, last: null, d0: Math.hypot(e.x - p.x, e.y - p.y) }).get(e.serial); if (L.last !== null) gaps.push(t - L.last); L.last = t; L.n++; L.hp = e.hp; L.dmg = d; const r = hit.call(it, e, d, x, y, k, o); if (e.dead) L.end = t; return r; }; }
  const line = [], where = [];
  for (let i = 0; i < (one ? 1200 : 2400); i++) { g.snapT = 1e9; p.stats.cooldownMul = base * cd; p.hp = p.stats.maxHp; g.step(0, 1000 / 60); t += 1 / 60; if (!one) for (let k = 0; k < mobs.length; k++) if (mobs[k].dead) { kills++; line.push(+t.toFixed(1)); mobs[k] = add(); } if (!one && i % 300 === 299) where.push(mobs.map((e) => Math.round(Math.hypot(e.x - p.x, e.y - p.y))).sort((a, b) => a - b).filter((_, k) => k % 5 === 2).join(' ')); }
  return one ? { 圈: Math.round(it.stats.orbit * it.area), n: log.length, log: log.slice(0, 14).map((x) => x.join(' ')) } : (() => { const med = (L) => L.slice().sort((a, b) => a - b)[L.length >> 1], D = [...life.values()].filter((x) => x.end); return { 每秒: +(kills / 40).toFixed(2), 打死用几下: med(D.map((x) => x.n)), 第一下到死: +(med(D.map((x) => x.end - x.t0)) || 0).toFixed(1), 第一下离多远: Math.round(med([...life.values()].map((x) => x.d0))), 隔多久挨一下: gaps.length ? [0.1, 0.5, 0.9].map((q) => +gaps.sort((a, b) => a - b)[Math.floor(gaps.length * q)].toFixed(2)) : 0, 每下: Math.round([...life.values()][0].dmg), 场上: g.enemies.active ? g.enemies.active.length : null }; })();
};
const work = async (S) => {
  while (jobs.length) { const j = jobs.shift(); try { await S.start([], { stage: 1, main: 'orbit', seed: j[3] }); const r = await S.page.evaluate(run, j); if (j[0] === 'one') R.一只[`冷却×${j[1]}`] = r; else (R.打死[`${j[2]} 冷却×${j[1]}`] ||= []).push(r); } catch (e) { errs.push(`EXCEPTION: ${j} ${String(e.message || e).slice(0, 200)}`); } }
  errs.push(...S.errs); await S.page.context().browser().close();
};
await Promise.all((await Promise.all([1, 2, 3, 4].map(() => sandbox(process.argv)))).map(work));
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
