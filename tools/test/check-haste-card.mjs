// 冷却对九种元素都有用（ES-HASTE-01）：选卡里都有「咏唱加速」；光和毒冷却七折要真的多打，每一下不变，卡上的每秒伤害跟着变；万一手上没有吃冷却的技能就不发（ES-DRAFT-06）
// 用法（CI：tools/test/ci.sh）：node check-haste-card.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M02
 * @feature ES-HASTE-01.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends systems/upgrades.js, weapons/laser.js, weapons/trail.js, systems/skill-numbers.js, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
const IDS = { fire: 'flame', wind: 'tornado', light: 'laser', thunder: 'chain', ice: 'orbit', void: 'voidorb', poison: 'trail', water: 'nova', earth: 'guard' };
const has = () => page.evaluate(() => { const ids = window.T.u.candidates().filter((c) => c.kind === 'passive').map((c) => c.id); return { haste: ids.includes('haste'), power: ids.includes('power') }; });
// 20 秒走圈打一圈打不死的怪：总伤害、主角技能打了几下、每一下多重、卡上写的每秒伤害。fuse = 先融合
const dmg = (cd, fuse) => page.evaluate(async ([cd, fuse]) => {
  const { T } = window, { g, p, w } = T, { nowNumber } = await import('./src/systems/skill-numbers.js'); if (T.enc) T.enc.update = () => {}; g.xp.drop = () => {}; g.coins.drop = () => {}; g.onDiscover = () => {}; g.firstTips.enabled = false; g.combat.showNumber = () => {};
  w.mainInst.level = 5; if (fuse) { T.learn(fuse.split('+').find((x) => x !== 'light' && x !== 'poison')); if (!T.fuse(fuse)) return null; }
  const it = fuse ? [...w.owned.values()].find((i) => i.fusion) : w.mainInst, hit = it.hit; let n = 0, sum = 0; it.hit = (e, d, ...z) => { n++; sum += d; return hit.call(it, e, d, ...z); };
  p.invuln = 1e9; p.stats.critChance = 0; g.combat.elementBias = null; T.Rng.seed(77); const base = p.stats.cooldownMul, mobs = []; let t = 0; g.inputCtl.getDirection = () => ({ x: Math.cos(t * 1.3), y: Math.sin(t * 1.3) });
  for (let i = 0; i < 20; i++) { const a = i * 2.399, d = 80 + (i * 53) % 200; mobs.push(T.mob(Math.cos(a) * d, Math.sin(a) * d, { hp: 3000 })); }
  for (let i = 0; i < 1200; i++) { g.snapT = 1e9; p.stats.cooldownMul = base * cd; for (const e of mobs) if (!e.dead) e.hp = e.maxHp; g.step(0, 1000 / 60); t += 1 / 60; }
  return { total: Math.round(g.combat.ledger.summary().total), n, one: +(sum / n).toFixed(2), card: Math.round(nowNumber(g, it)?.v || 0) };
}, [cd, fuse]);
const pair = async (id, fuse) => { const o = []; for (const cd of [1, 0.7]) { await S.start([], { stage: 1, main: id, seed: 3 }); o.push(await dmg(cd, fuse)); } return o; };
try {
  for (const [el, id] of Object.entries(IDS)) {
    await S.start([], { stage: 1, main: id, seed: 3 });
    const one = await has(); A(one.power && one.haste, `${el} 起手不发「咏唱加速」 ${JSON.stringify(one)}`);
    const [a, b] = await pair(id); R[el] = { 平常: a, 冷却七折: b, 多打: `${Math.round((b.total / a.total - 1) * 100)}%` };
    if (el !== 'light' && el !== 'poison') continue;
    const want = el === 'poison' ? 1 + (1 / 0.7 - 1) / 2 : 1 / 0.7, k = b.total / a.total; // 毒只吃一半（ES-HASTE-03）
    A(k > want - 0.13 && k < want + 0.15, `${el} 冷却七折，伤害 ${a.total} → ${b.total}，该是 ${want.toFixed(2)} 倍左右`);
    A(b.n > a.n * (want - 0.13), `${el} 没有打得更勤 ${a.n} → ${b.n}`); A(Math.abs(b.card / a.card - want) < 0.03, `${el} 卡上的每秒伤害没跟着变 ${a.card} → ${b.card}`);
  }
  // 冰：站着不动，一圈怪钉在冰棱的圈上。冷却六折要真的多打；推、寒冷、冻结的次数不超过 0.45 秒一次；不减冷却时每一下都是完整的
  const ring = async (cd) => { await S.start([], { stage: 1, main: 'orbit', seed: 3 }); return page.evaluate((cd) => {
    const { T } = window, { g, p, w } = T, it = w.mainInst; if (T.enc) T.enc.update = () => {}; g.onDiscover = () => {}; g.combat.showNumber = () => {}; it.level = 5; p.invuln = 1e9; p.stats.critChance = 0; g.combat.elementBias = null; g.inputCtl.getDirection = () => ({ x: 0, y: 0 });
    const base = p.stats.cooldownMul, r = it.stats.orbit * it.area, mobs = []; for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, e = T.mob(Math.cos(a) * r, Math.sin(a) * r, { hp: 3000 }); e.kbResist = 1; mobs.push(e); }
    const hit = it.hit; let n = 0, full = 0; it.hit = (e, d, x, y, k, o) => { n++; if (!(o && o.noTrait)) full++; return hit.call(it, e, d, x, y, k, o); };
    for (let i = 0; i < 1200; i++) { g.snapT = 1e9; p.stats.cooldownMul = base * cd; for (const e of mobs) e.hp = e.maxHp; g.step(0, 1000 / 60); }
    return { n, full, total: Math.round(g.combat.ledger.summary().total), most: Math.ceil(20 / 0.45 + 1) * 8 };
  }, cd); };
  const i0 = await ring(1), i1 = await ring(0.6); R.冰站着 = { 平常: i0, 冷却六折: i1 };
  A(i0.full === i0.n, `不减冷却时冰有几下缺了寒冷 ${JSON.stringify(i0)}`); A(i1.total / i0.total > 1.4 && i1.total / i0.total < 2, `冰站着打，冷却六折伤害 ${i0.total} → ${i1.total}，该多五六成`);
  A(i1.full >= i0.full && i1.full <= i1.most && i1.full < i1.n, `冰的控制次数不对 ${JSON.stringify(R.冰站着)}`);
  // 普通小怪自己走过来、会被冻会被推：站着打，冷却六折要明显死得更快，冻结次数不能更密
  const walk = async (cd) => { await S.start([], { stage: 1, main: 'orbit', seed: 3 }); return page.evaluate((cd) => {
    const { T } = window, { g, p, w } = T, it = w.mainInst; if (T.enc) T.enc.update = () => {}; g.onDiscover = () => {}; g.combat.showNumber = () => {}; g.xp.drop = () => {}; g.coins.drop = () => {}; it.level = 5; p.stats.critChance = 0; g.combat.elementBias = null; g.inputCtl.getDirection = () => ({ x: 0, y: 0 });
    const base = p.stats.cooldownMul, mobs = []; for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3 + 0.2, e = T.mob(Math.cos(a) * 260, Math.sin(a) * 260, { hp: 560 }); e.speed = e.def.speed; e.kbResist = 0; mobs.push(e); }
    const f0 = g.combat.status.freezes || 0, died = []; let t = 0; while (t < 40 && died.length < 6) { g.snapT = 1e9; p.stats.cooldownMul = base * cd; p.hp = p.stats.maxHp; g.step(0, 1000 / 60); t += 1 / 60; for (let i = mobs.length - 1; i >= 0; i--) if (mobs[i].dead) { mobs.splice(i, 1); died.push(t); } }
    return { died: died.length, avg: +(died.reduce((a, b) => a + b, 0) / died.length).toFixed(1), freezePerSec: +(((g.combat.status.freezes || 0) - f0) / t).toFixed(2) };
  }, cd); };
  const w0 = await walk(1), w1 = await walk(0.6); R.冰站着小怪 = { 平常: w0, 冷却六折: w1 };
  A(w0.died === 6 && w1.died === 6 && w1.avg < w0.avg * 0.8, `冰站着打小怪，冷却六折没有明显更快 ${JSON.stringify(R.冰站着小怪)}`);
  A(w1.freezePerSec <= w0.freezePerSec * 1.15, `冰冻得更密了 ${JSON.stringify(R.冰站着小怪)}`);
  A(Math.abs(R.poison.冷却七折.one / R.poison.平常.one - 1) < 0.02, `毒每一下变了 ${JSON.stringify(R.poison)}`);
  // 变慢照样全算：毒的卡上数字按整数比掉
  await S.start([], { stage: 1, main: 'trail', seed: 3 });
  R.毒变慢 = await page.evaluate(async () => { const { nowNumber } = await import('./src/systems/skill-numbers.js'), { T } = window, a = nowNumber(T.g, T.w.mainInst).v; T.p.stats.cooldownMul *= 1.25; return +(nowNumber(T.g, T.w.mainInst).v / a).toFixed(3); });
  A(R.毒变慢 === 0.8, `毒被拖慢没有全算 ${R.毒变慢}`);
  // 各滩毒的结算时刻要错开：哪一档冷却都不许挤在几个时刻（以前 28 帧一次时只有四个时刻，怪穿过去漏吃）
  R.错开 = {};
  for (const cd of [1, 0.92, 0.84, 0.76, 0.6]) {
    await S.start([], { stage: 1, main: 'trail', seed: 3 });
    const r = (R.错开[cd] = await page.evaluate((cd) => { const { T } = window, { g, p, w } = T, it = w.mainInst; if (T.enc) T.enc.update = () => {}; it.level = 5; p.invuln = 1e9; const base = p.stats.cooldownMul; let t = 0; g.inputCtl.getDirection = () => ({ x: Math.cos(t * 1.3), y: Math.sin(t * 1.3) });
      for (let i = 0; i < 480; i++) { g.snapT = 1e9; p.stats.cooldownMul = base * cd; g.step(0, 1000 / 60); t += 1 / 60; }
      const old = it.pool.active.filter((f) => !f.fresh), tick = Math.max(...old.map((f) => f.tickT)), at = old.map((f) => f.tickT).sort((a, b) => a - b); let gap = at[0] + tick - at[at.length - 1]; for (let i = 1; i < at.length; i++) gap = Math.max(gap, at[i] - at[i - 1]); return { 几滩: old.length, 最长空档: +(gap / tick).toFixed(3) }; }, cd));
    A(r.几滩 > 25 && r.最长空档 < 0.12, `冷却 ${cd} 时各滩毒挤在一起结算 ${JSON.stringify(r)}`);
  }
  // 融合以后也不能反而吃不到
  for (const [id, key] of [['laser', 'light+thunder'], ['laser', 'light+void'], ['laser', 'light+wind'], ['trail', 'poison+void']]) {
    const [a, b] = await pair(id, key) ; if (!a || !b) { A(false, `${key} 融不出来`); continue; }
    R[key] = { 平常: a, 冷却七折: b, 多打: `${Math.round((b.total / a.total - 1) * 100)}%` }; A(b.total > a.total * 1.15, `${key} 冷却七折只从 ${a.total} 到 ${b.total}`);
  }
  // 手上要是真的没有吃冷却的技能，就不发；拿过的等级留着，学了别的马上回来
  await S.start([], { stage: 1, main: 'laser', seed: 3 });
  const more = await page.evaluate(() => { const { T } = window, list = () => T.u.candidates().filter((c) => c.kind === 'passive' && c.id === 'haste'); Object.defineProperty(T.w.mainInst, 'usesCooldown', { value: false }); T.u.apply({ kind: 'passive', id: 'haste', level: 1 }); const off = list().length; T.learn('ice', 1); const on = list(); return { cd: T.p.stats.cooldownMul, off, on: on.length, lv: on[0]?.level }; });
  A(more.cd < 0.93 && !more.off && more.on === 1 && more.lv === 2, `没用时不发、有用时回来 ${JSON.stringify(more)}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
