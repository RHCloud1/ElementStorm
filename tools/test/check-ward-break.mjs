// 精英的元素护盾能打碎（ES-KIN-02，试验 kin）：被挡的元素打掉三成血就碎、名字跟着改、提示一次；别的元素不算；没打开时一直挡
// 用法（CI：tools/test/ci.sh）：node check-ward-break.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M05
 * @feature ES-KIN-02.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends systems/kin.js, systems/affixes.js, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
// 一只带火护盾的精英，每下 50 点，数多少下打死、护盾在第几下碎
const fight = async (trials, els) => {
  await S.start(trials, { stage: 1, main: 'flame' });
  return page.evaluate((els) => {
    const { T } = window, { g, p } = T, X = g.bosses.affixes, o = {}, tips = []; if (T.enc) T.enc.update = () => {}; T.still(); g.enemies.releaseAll(); p.stats.critChance = 0; g.combat.elementBias = null; g.onDiscover = (s) => tips.push(s);
    const e = T.mob(150, -120, { hp: 2000, elite: true }); e.def = { ...e.def, elementMul: null, material: null }; X.apply(e, ['warded']); e.wardEl = 'fire'; e.affixName = '元素护盾（火）· 史莱姆'; X.labels.forEachActive((t) => { if (t.owner === e) t.setText(e.affixName); });
    let n = 0; const first = e.hp; g.combat.damage(e, 50, { fx: els[0] }); o.one = +(first - e.hp).toFixed(1); n++;
    while (!e.dead && n < 400) { g.combat.damage(e, 50, { fx: els[n % els.length] }); n++; if (!e.wardEl && !o.at) { o.at = n; o.lost = Math.round(first - e.hp); let label = ''; X.labels.forEachActive((t) => { if (t.owner === e) label = t.text; }); o.label = label; const h = e.hp; g.combat.damage(e, 50, { fx: els[0] }); n++; o.after = +(h - e.hp).toFixed(1); } }
    o.n = n; o.dead = e.dead; o.tips = tips.filter((s) => s.includes('护盾')); o.count = g.kin.stats.ward;
    // 对象池回收再用：新的一只从头算
    g.enemies.releaseAll(); const b = T.mob(150, -120, { hp: 2000, elite: true }); X.apply(b, ['warded']); b.wardEl = 'fire'; g.combat.damage(b, 50, { fx: 'fire' }); o.fresh = b.wardEl; g.enemies.releaseAll(); return o;
  }, els);
};
try {
  const on = R.打开 = await fight(['kin'], ['fire']), off = R.没打开 = await fight([], ['fire']), mix = R.别的元素 = await fight(['kin'], ['water']);
  A(on.one === 20 && off.one === 20, `护盾没挡到四成 ${on.one} ${off.one}`);
  A(on.at && Math.abs(on.lost - 600) <= 20 && on.after === 50 && on.count === 1, `火硬打没在三成血碎掉 ${JSON.stringify(on)}`);
  A(/护盾已碎/.test(on.label || '') && !/（火）/.test(on.label || ''), `头顶的名字没改：${on.label}`);
  A(on.tips.length === 1 && /火/.test(on.tips[0]), `提示不是正好一次 ${JSON.stringify(on.tips)}`); A(on.fresh === 'fire', '新的一只护盾一上来就没了');
  A(off.n === 100 && !off.at && !off.tips.length, `没打开时护盾也变了 ${JSON.stringify(off)}`); A(on.dead && on.n < 62, `打开后还要 ${on.n} 下`);
  A(mix.n === 40 && !mix.at && !mix.tips.length, `别的元素也在磨护盾 ${JSON.stringify(mix)}`);
  // 看一眼：碎的那一下
  await S.start(['kin'], { stage: 1, main: 'flame' });
  await page.evaluate(() => { const { T } = window, { g } = T, X = g.bosses.affixes; T.still(); g.enemies.releaseAll(); const mk = (x) => { const e = T.mob(x, -160, { hp: 2000, elite: true, type: 'beetle' }); X.apply(e, ['warded']); return e; }; mk(-150); const b = mk(150); T.go(0.1); while (b.wardEl) g.combat.damage(b, 50, { fx: b.wardEl }); T.go(0.1); });
  await S.shot('ward-break', 4500); // 等开局横幅收起来
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
