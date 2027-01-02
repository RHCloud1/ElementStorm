// 「咏唱加速」只在手上有技能吃冷却时才发（大纲第 6 章）：单光、单毒不发，学了别的、觉醒截光、融合以后照发；还要核对「没用」是真的没用
// 用法（CI：tools/test/ci.sh）：node check-haste-card.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M02
 * @feature ES-DRAFT-06.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends systems/upgrades.js, weapons/weapon-base.js, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
const IDS = { fire: 'flame', wind: 'tornado', light: 'laser', thunder: 'chain', ice: 'orbit', void: 'voidorb', poison: 'trail', water: 'nova', earth: 'guard' };
const has = () => page.evaluate(() => { const ids = window.T.u.candidates().filter((c) => c.kind === 'passive').map((c) => c.id); return { haste: ids.includes('haste'), power: ids.includes('power') }; });
// 20 秒走圈打一圈打不死的怪，量总伤害和命中次数
const dmg = (cd) => page.evaluate((cd) => {
  const { T } = window, { g, p } = T; if (T.enc) T.enc.update = () => {}; g.xp.drop = () => {}; g.coins.drop = () => {}; g.onDiscover = () => {}; g.firstTips.enabled = false; g.combat.showNumber = () => {};
  p.stats.critChance = 0; g.combat.elementBias = null; T.Rng.seed(77); const base = p.stats.cooldownMul, mobs = []; let t = 0; g.inputCtl.getDirection = () => ({ x: Math.cos(t * 1.3), y: Math.sin(t * 1.3) });
  for (let i = 0; i < 20; i++) { const a = i * 2.399, d = 80 + (i * 53) % 200; mobs.push(T.mob(Math.cos(a) * d, Math.sin(a) * d, { hp: 3000 })); }
  for (let i = 0; i < 1200; i++) { g.snapT = 1e9; p.stats.cooldownMul = base * cd; for (const e of mobs) if (!e.dead) e.hp = e.maxHp; g.step(0, 1000 / 60); t += 1 / 60; }
  return g.combat.ledger.summary().total;
}, cd);
try {
  for (const [el, id] of Object.entries(IDS)) {
    await S.start([], { stage: 1, main: id, seed: 3 });
    const one = await has(), dull = el === 'light' || el === 'poison';
    A(one.power, `${el} 起手连「元素之力」都没有`); A(one.haste === !dull, `${el} 起手${dull ? '还在发' : '不发'}「咏唱加速」`);
    R[el] = one.haste ? '发' : '不发';
    if (!dull) continue;
    // 拿过的等级留着；再学一个吃冷却的技能就又出现
    const more = await page.evaluate(() => { const { T } = window, list = () => T.u.candidates().filter((c) => c.kind === 'passive' && c.id === 'haste'); T.u.apply({ kind: 'passive', id: 'haste', level: 1 }); const cd = T.p.stats.cooldownMul, off = list().length; T.learn('ice', 1); const on = list(); return { cd, off, on: on.length, lv: on[0]?.level }; });
    A(more.cd < 0.93, `${el} 已经拿到的冷却缩短没了（${more.cd}）`); A(!more.off, `${el} 拿过一级以后又开始发`); A(more.on === 1 && more.lv === 2, `${el} 学了冰以后「咏唱加速」没回来（${JSON.stringify(more)}）`);
    // 「没用」要是真的：满级时冷却七折，总伤害不变
    const d = []; for (const cd of [1, 0.7]) { await S.start([], { stage: 1, main: id, seed: 3 }); await page.evaluate(() => { window.T.w.mainInst.level = 5; }); d.push(await dmg(cd)); }
    R[el + ' 满级伤害'] = d.map(Math.round); A(d[0] > 0 && Math.abs(d[1] / d[0] - 1) < 0.02, `${el} 冷却七折伤害从 ${Math.round(d[0])} 变成 ${Math.round(d[1])}，这张卡其实有用`);
  }
  // 两条觉醒：只有截光吃冷却；毒两条都不吃
  for (const [el, want] of [['light', 1], ['poison', 0]]) {
    const on = []; for (const i of [0, 1]) { await S.start([], { stage: 1, main: IDS[el], seed: 3 }); on.push(await page.evaluate((i) => { const { T } = window, w = T.w.mainInst; w.level = 5; const c = T.u.candidates().filter((x) => x.kind === 'spec' && x.id === w.id)[i]; if (!c) return null; T.u.apply(c); return { guard: w.mod('guardRange', 0) > 0, haste: T.u.candidates().some((x) => x.kind === 'passive' && x.id === 'haste') }; }, i)); }
    A(on.every(Boolean), `${el} 少了一条觉醒`); A(on.filter((x) => x?.haste).length === want && on.every((x) => !x || x.haste === x.guard), `${el} 觉醒后发得不对 ${JSON.stringify(on)}`); R[el + ' 觉醒'] = on;
  }
  // 融合以后（光 + 电）要发
  await S.start([], { stage: 1, main: 'laser', seed: 3 });
  const f = await page.evaluate(() => { const { T } = window; T.w.mainInst.level = 5; T.learn('thunder'); const ok = T.fuse('light+thunder'); return { ok, haste: T.u.candidates().some((x) => x.kind === 'passive' && x.id === 'haste') }; });
  A(f.ok && f.haste, `光电融合后不发「咏唱加速」 ${JSON.stringify(f)}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
