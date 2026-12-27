// 改名额的两件遗物（T-121 试验 vows）：
//   off     没打开：遗物池和随机数和原来一样，图鉴不列
//   offer   互斥；已觉醒不出暴食、两组融合不出誓约；排除掉的配方、放逐的技能、格子凑不齐就不出；无尽不出；卡上写一套凑得齐的
//   build   同样六系：暴食真能做完三组融合、誓约真能做完一融四醒；主角留在场上；名额到了就不再给
//   save    读档名额还在、不回收已有的；进无尽按无尽名额
// 用法（CI：tools/test/ci.sh）：node check-vows.mjs [url] [outDir] → 打印 JSON（errors 为空即通过），截图 vows-*.png。
/**
 * @module M12
 * @feature ES-VOW-01.t, ES-PLAN-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends systems/relics.js（pool / vowPlan）, systems/plan.js, systems/upgrades.js（caps）, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
try {
  await S.start([], { stage: 3, main: 'flame' });
  R.off = await page.evaluate(async () => { const { T } = window, { Codex } = await import('./src/systems/codex.js'); return { pool: T.g.relics.pool(), caps: T.u.caps(), codex: Codex.entries('relics').length }; });
  A(R.off.pool.length === 6 && !R.off.pool.some((x) => x === 'feast' || x === 'vow') && R.off.caps.fusions === 2 && R.off.caps.specs === 2 && R.off.codex === 6, `没打开 ${JSON.stringify(R.off)}`);

  await S.start(['vows'], { stage: 3, main: 'flame' });
  R.offer = await page.evaluate(() => {
    const { T } = window, { g, u, w, p } = T, r = g.relics, has = () => r.pool().filter((x) => x === 'feast' || x === 'vow').join(), o = {};
    o.start = has(); o.text = [r.vowText('feast'), r.vowText('vow')];
    // 五个元素全排除掉配方：暴食凑不齐，誓约要一组也没有 → 都不出
    const all = T.PAIRS.map((x) => x.key); for (const k of all) u.blockedPairs.add(k); o.blocked = has();
    // 只留一组：誓约行、暴食不行
    u.blockedPairs.delete('fire+wind'); o.one = has(); u.blockedPairs.clear();
    // 放逐到只剩三个能学：凑不够六种
    for (const id of ['orbit', 'chain', 'trail', 'voidorb', 'guard']) u.banned.add(`weapon:${id}`); o.banned = has(); u.banned.clear();
    // 四个格子都占着、只剩 火+风 一组：暴食不行；誓约多一格，学得进风，能凑齐
    for (const el of ['water', 'light', 'thunder', 'ice']) T.learn(el); for (const k of all) u.blockedPairs.add(k); u.blockedPairs.delete('fire+wind'); o.full = has(); u.blockedPairs.clear(); o.mid = has();
    T.wake('light'); o.woke = has();
    g.run.endless = true; o.endless = has(); g.run.endless = false;
    return o;
  });
  { const o = R.offer; A(o.start === 'feast,vow' && /能凑成：/.test(o.text[0]) && o.text[0].split('、').length === 3 && o.text[1].split('、').length === 5 && o.blocked === '' && o.one === 'vow' && o.banned === '' && o.full === 'vow' && o.mid === 'feast,vow' && o.woke === 'vow' && o.endless === '', `什么时候出 ${JSON.stringify(o)}`); }

  // 同样六系（火 + 风 水 毒 光 电），两套成品
  const six = ['wind', 'water', 'poison', 'light', 'thunder'];
  await S.start(['vows'], { stage: 3, main: 'flame' });
  R.feast = await page.evaluate((six) => {
    const { T } = window, { g, u, w } = T, o = {}, r = g.relics;
    w.owned.get('flame').level = 5; o.add = r.add('feast'); o.other = r.pool().includes('vow'); o.caps = u.caps();
    T.learn('wind'); T.learn('water'); T.learn('poison'); T.learn('light'); o.noWake = u.candidates().some((c) => c.kind === 'spec');
    o.a = T.fuse('fire+wind'); o.kept = !!w.kept; o.b = T.fuse('poison+water'); T.learn('thunder'); o.c = T.fuse('light+thunder');
    o.n = [u.fusionCount(), u.specCount(), u.usedSlots(), u.activeSlots()].join(); o.line = u.capText().line; o.more = u.candidates().some((c) => c.kind === 'fusion' || c.kind === 'spec');
    const snap = T.snap(); T.save.rebuildWeapons(g, snap.weapons, []); r.owned = []; r.caps = null; for (const id of snap.relics) r.add(id); o.back = [u.caps().fusions, u.caps().specs, u.fusionCount()].join();
    g.run.endless = true; o.endless = u.caps(); g.run.endless = false;
    return o;
  }, six);
  { const o = R.feast; A(o.add && !o.other && o.caps.fusions === 3 && o.caps.specs === 0 && !o.noWake && o.a && o.kept && o.b && o.c && o.n.startsWith('3,0,5') && !o.more && o.back === '3,0,3' && o.endless.fusions === 3 && o.endless.specs === 3, `暴食 ${JSON.stringify(o)}`); }
  await S.start(['vows'], { stage: 3, main: 'flame' });
  R.vow = await page.evaluate(() => {
    const { T } = window, { g, u, w } = T, o = {}, r = g.relics;
    w.owned.get('flame').level = 5; o.add = r.add('vow'); o.other = r.pool().includes('feast');
    for (const el of ['wind', 'water', 'poison', 'light']) T.learn(el);
    o.a = T.fuse('fire+wind'); o.more = u.candidates().some((c) => c.kind === 'fusion'); T.learn('thunder');
    o.wakes = ['water', 'poison', 'light', 'thunder'].map((el) => T.wake(el)).join();
    o.n = [u.fusionCount(), u.specCount(), u.usedSlots()].join(); o.left = u.candidates().some((c) => c.kind === 'spec' || c.kind === 'fusion');
    o.slots = [u.activeSlots(), u.caps().slots].join(); const snap = T.snap(); T.save.rebuildWeapons(g, snap.weapons, []); o.back = [u.fusionCount(), u.specCount()].join(); g.scene.resume();
    return o;
  });
  await S.shot('vows-bar', 700);
  { const o = R.vow; A(o.add && !o.other && o.a && !o.more && o.wakes === 'true,true,true,true' && o.n === '1,4,5' && !o.left && o.back === '1,4' && o.slots === '5,5', `誓约 ${JSON.stringify(o)}`); }
  // 卡面
  await S.start(['vows'], { stage: 3, main: 'flame' });
  await page.evaluate(() => { const { T } = window, r = T.g.relics; T.w.owned.get('flame').level = 5; T.learn('wind'); T.learn('water', 2); const real = r.pool.bind(r); r.pool = () => real().filter((x) => ['feast', 'vow', 'glass'].includes(x)); delete T.g.openRelic; T.g.relicPending = 1; T.g.scene.resume(); T.g.openRelic(); });
  await S.cards(); await S.shot('vows-cards');
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
