// T-040 未捡宝箱续局（Codex D19 §A，docs/design-review-d19.md）：
//   - 无尽分钟箱 / 精英箱 / 首领箱掉落当帧立刻写盘；快照存相对主角的位置、剩余寿命、遗物标记
//   - 刷新（重载）续局、暂停菜单「保存并退出」续局、二次续局：箱子还在，剩余寿命接着减，不重置成 60 秒
//   - 捡起当帧立刻写盘：续局不重生；捡了精英箱正在选遗物时退出 → 续局重新给遗物三选一，选完不再有箱子
//   - 过期的不重生；遗物满了捡精英箱照旧转成一次升级；旧快照没有字段 → 不放箱子
// 用法（CI：tools/test/ci.sh）：node check-chest-resume.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M08
 * @feature ES-CHEST-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends systems/pickups.saveChests / loadChests, systems/run-save, GameScene.update
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const report = {};

const menuUp = () => page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
const bindSave = () => page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); window.__ES.__Save = Save; });
// 续局后游戏在跑，或者被遗物三选一暂停着
const resumed = () => page.waitForFunction(() => {
  const g = window.__ES.scene.getScene('Game');
  const lv = window.__ES.scene.getScene('LevelUp');
  return g && g.run && g.run.endless && !g.run.over && !g.__old && (g.sys.isActive() || lv?.sys.isActive());
}, null, { timeout: 20000, polling: 100 });
// 开局 / 续局前先在场景实例上关掉升级弹窗（实例属性跨重开保留），免得等待期间被三选一暂停
const preCalm = () => page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); g.openLevelUp = () => {}; g.openRelic = () => {}; });
const calm = () => page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  gs.spawner.update = () => {};
  gs.bosses.update = () => {};
  gs.openLevelUp = () => {};
  gs.openRelic = () => {};
  gs.player.stats.maxHp = gs.player.hp = 1e7;
  gs.pickups.timer = 1e9; // 不刷普通道具
});
// 场上的宝箱（相对主角）
const live = () => page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  const out = [];
  gs.pickups.pool.forEachActive((it) => { if (it.kind === 'chest') out.push({ dx: Math.round(it.bx - gs.player.x), dy: Math.round(it.by - gs.player.y), life: +it.life.toFixed(2), relic: !!it.relic }); });
  return { chests: out, relicPending: gs.relicPending || 0, xpPending: gs.xp.pending, relics: gs.relics.owned.slice(), t: +(gs.run.time - gs.run.endlessAt).toFixed(2) };
});
// 磁盘上（localStorage）的快照：不 flush，看的是当帧写盘的结果
const disk = () => page.evaluate(() => {
  const d = JSON.parse(localStorage.getItem('es.save'));
  const s = d.run;
  return s ? { chests: s.chests, relicPending: s.relicPending, pending: s.pending, relics: s.relics, t: +(s.run.time - s.run.endlessAt).toFixed(2) } : null;
});
// 走 sec 秒游戏时间（每帧 1/30 秒）
const step = (sec) => page.evaluate((sec) => {
  const gs = window.__ES.scene.getScene('Game');
  for (let i = 0; i < Math.round(sec * 30); i++) gs.update(0, 1000 / 30);
}, sec);
const cross = (sec) => page.evaluate((sec) => {
  const gs = window.__ES.scene.getScene('Game');
  gs.run.time = gs.run.endlessAt + sec - 0.02;
  gs.update(0, 1000 / 30);
}, sec);
const reloadResume = async () => {
  await page.evaluate(() => window.__ES.__Save.flush());
  await page.reload();
  await menuUp();
  await bindSave();
  await preCalm();
  await page.evaluate(() => window.__ES.scene.getScene('Menu').continueRun());
  await resumed();
};
const quitResume = async () => {
  await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); g.saveAndQuit(); });
  await menuUp();
  await page.evaluate(() => { window.__ES.scene.getScene('Game').__old = true; window.__ES.scene.getScene('Menu').continueRun(); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.run && g.run.endless && g.run.time > 1 && g.weapons; }, null, { timeout: 20000, polling: 100 });
  await page.evaluate(() => { window.__ES.scene.getScene('Game').__old = false; });
};
// 把某个宝箱挪到主角脚下，走一帧（捡起）
const take = (pred) => page.evaluate((pred) => {
  const gs = window.__ES.scene.getScene('Game');
  const f = new Function('c', `return ${pred};`);
  let hit = null;
  gs.pickups.pool.forEachActive((it) => { if (!hit && it.kind === 'chest' && f({ relic: !!it.relic, life: it.life })) hit = it; });
  if (!hit) return false;
  hit.bx = gs.player.x; hit.by = gs.player.y;
  gs.update(0, 1000 / 30);
  return true;
}, pred);
const near = (a, b, tol) => Math.abs(a - b) <= tol;
// 到期时刻 = 当前无尽时间 + 剩余寿命：续局时间回到快照时刻，寿命也回到快照时刻，两者之和不变
const expiries = (L) => L.chests.map((c) => +(L.t + c.life).toFixed(1)).sort((a, b) => a - b);
const sameExpiry = (a, b) => { const x = expiries(a), y = expiries(b); return x.length === y.length && x.every((v, i) => near(v, y[i], 1.5)); };
const sameSet = (a, b) => JSON.stringify(a.map((c) => c.relic).sort()) === JSON.stringify(b.map((c) => c.relic).sort());

try {
  await page.goto(url);
  await menuUp();
  await bindSave();
  await page.evaluate(() => { const S = window.__ES.__Save; S.data.gold = 5000; S.flush(); });

  // ---------- 无尽分钟箱：掉落当帧写盘，刷新 / 保存退出 / 二次续局寿命接着减 ----------
  await preCalm();
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').scene.start('Game', { stage: 1, main: 'laser', endless: 'solo' }); }); // 花括号：start 返回整个场景，别传回来
  await resumed();
  await calm();
  // 先到 4:59.8（一次跳过去会补发 1～4 分钟的箱子），清掉这些箱子，再跨 5:00 只掉一个
  await cross(299.8);
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.pickups.pool.forEachActive((it) => { if (it.kind === 'chest') gs.pickups.release(it); }); });
  await cross(300.01);
  report.drop = { live: await live(), disk: await disk() };
  const d0 = report.drop.disk;
  A(report.drop.live.chests.length === 1, `5:00 掉 1 个宝箱（${report.drop.live.chests.length}）`);
  A(d0 && d0.chests && d0.chests.length === 1 && d0.chests[0].life > 59 && d0.chests[0].relic === true, `掉落当帧写盘：快照里 1 个宝箱、寿命约 60、遗物箱（${JSON.stringify(d0 && d0.chests)}）`);
  await step(10);
  const L1 = await live();
  await reloadResume();
  await calm();
  const r1 = await live();
  report.reload1 = { before: L1, after: r1 };
  A(r1.chests.length === 1 && r1.chests[0].relic && near(r1.chests[0].dx, L1.chests[0].dx, 1) && near(r1.chests[0].dy, L1.chests[0].dy, 1), `刷新续局：宝箱位置 / 种类不变（${JSON.stringify(r1.chests)}）`);
  A(r1.chests.length === 1 && r1.chests[0].life < 55 && sameExpiry(r1, L1) && near(expiries(r1)[0], 360, 1.5), `刷新续局：剩余寿命接着算、到期时刻仍是 6:00（${expiries(L1)} → ${expiries(r1)}，剩 ${r1.chests[0] && r1.chests[0].life} 秒）`);
  await step(5);
  const L2 = await live();
  await quitResume();
  await calm();
  const r2 = await live();
  report.quit = { before: L2, after: r2 };
  A(r2.chests.length === 1 && near(r2.chests[0].life, L2.chests[0].life, 1) && r2.chests[0].life < 50 && sameExpiry(r2, L2), `保存退出后二次续局：寿命不重置（${L2.chests[0] && L2.chests[0].life} → ${r2.chests[0] && r2.chests[0].life}）`);

  // ---------- 精英箱、首领箱 ----------
  report.kills = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    gs.bosses.spawnElite();
    let elite = null;
    gs.enemies.pool.forEachActive((e) => { if (e.elite && !e.dead && (!elite || e.serial > elite.serial)) elite = e; });
    if (elite) gs.combat.damage(elite, elite.hp * 10 + 1, {});
    gs.update(0, 1000 / 30);
    gs.bosses.spawnBoss('golem');
    const b = gs.bosses.boss;
    if (b) gs.combat.damage(b, b.hp * 10 + 1, {});
    gs.update(0, 1000 / 30);
    return { elite: !!elite, boss: !!b };
  });
  const k1 = await live();
  const kd = await disk();
  report.kills.live = k1;
  report.kills.disk = kd;
  A(report.kills.elite && report.kills.boss, '刷出并击杀精英和首领');
  A(k1.chests.length === 3 && k1.chests.filter((c) => c.relic).length === 2, `场上 3 个宝箱：分钟箱 + 精英箱（遗物）+ 首领箱（升级）（${JSON.stringify(k1.chests)}）`);
  A(kd && kd.chests && kd.chests.length === 3 && sameSet(kd.chests, k1.chests), `击杀当帧写盘：快照里 3 个宝箱（${JSON.stringify(kd && kd.chests)}）`);
  await step(3);
  const L3 = await live();
  await reloadResume();
  await calm();
  const r3 = await live();
  report.kills.after = r3;
  A(r3.chests.length === 3 && sameSet(r3.chests, L3.chests) && r3.chests.every((c) => c.life < 60) && sameExpiry(r3, L3), `刷新续局：3 个宝箱、种类不变、寿命没重置（${expiries(L3)} → ${expiries(r3)}）`);

  // ---------- 捡起当帧写盘，续局不重生 ----------
  const xp0 = r3.xpPending;
  A(await take('!c.relic'), '捡首领箱');
  const t1 = await live();
  const td1 = await disk();
  report.takeBoss = { live: t1, disk: td1 };
  A(t1.xpPending === xp0 + 1 && t1.chests.length === 2, `首领箱 = 一次升级（待选 ${xp0} → ${t1.xpPending}）`);
  A(td1 && td1.chests.length === 2 && td1.pending === xp0 + 1, `捡起当帧写盘：快照 2 个箱子、待选升级 +1（${JSON.stringify(td1)}）`);
  A(await take('c.relic && c.life < 55'), '捡精英箱');
  const t2 = await live();
  const td2 = await disk();
  report.takeElite = { live: t2, disk: td2 };
  A(t2.relicPending === 1 && t2.chests.length === 1, `精英箱 = 遗物三选一待开（${t2.relicPending}）`);
  A(td2 && td2.chests.length === 1 && td2.relicPending === 1, `捡起当帧写盘：快照 1 个箱子、待选遗物 1（${JSON.stringify(td2)}）`);
  // 正在选遗物时关应用 → 续局重新给三选一，箱子不重生
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); delete gs.openRelic; gs.openRelic(); });
  await page.waitForFunction(() => window.__ES.scene.getScene('LevelUp')?.sys.isActive(), null, { timeout: 30000, polling: 100 });
  await page.reload();
  await menuUp();
  await bindSave();
  await page.evaluate(() => window.__ES.scene.getScene('Menu').continueRun());
  await resumed();
  await page.waitForFunction(() => window.__ES.scene.getScene('LevelUp')?.sys.isActive(), null, { timeout: 10000, polling: 100 }).catch(() => {});
  const relicOpen = await page.evaluate(() => {
    const lv = window.__ES.scene.getScene('LevelUp');
    const d = lv && lv.sys.isActive() ? lv.sys.settings.data : null;
    const gs = window.__ES.scene.getScene('Game');
    let n = 0;
    gs.pickups.pool.forEachActive((it) => { if (it.kind === 'chest') n++; });
    const card = d && d.choices.find((c) => c.kind === 'relic');
    if (card) d.onPick(card);
    return { open: !!d, title: d && d.title, chests: n, picked: card && card.id };
  });
  await calm();
  const r4 = await live();
  report.relicResume = { open: relicOpen, after: r4 };
  A(relicOpen.open && relicOpen.title === '遗 物' && relicOpen.picked, `选遗物时退出 → 续局重新三选一（${JSON.stringify(relicOpen)}）`);
  A(relicOpen.chests === 1 && r4.chests.length === 1 && r4.relicPending === 0 && r4.relics.includes(relicOpen.picked), `精英箱不重生、选完遗物到手（${JSON.stringify(r4)}）`);

  // ---------- 过期不重生 ----------
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.pickups.pool.forEachActive((it) => { if (it.kind === 'chest') it.life = 0.5; }); });
  await step(1);
  await quitResume();
  await calm();
  const r5 = await live();
  report.expired = r5;
  A(r5.chests.length === 0, `过期的宝箱续局不重生（${r5.chests.length}）`);

  // ---------- 遗物满了：精英箱照旧转升级 ----------
  report.full = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    for (const id of ['glass', 'perpetual', 'still', 'runner', 'crown', 'prism']) { if (gs.relics.full) break; gs.relics.add(id); }
    gs.pickups.dropChest(gs.player.x + 200, gs.player.y, true);
    gs.update(0, 1000 / 30);
    return { full: gs.relics.full };
  });
  await reloadResume();
  await calm();
  const f0 = await live();
  A(report.full.full && f0.chests.length === 1 && f0.chests[0].relic, `遗物满时的遗物箱续局还在（${JSON.stringify(f0.chests)}）`);
  A(await take('c.relic'), '捡遗物满时的精英箱');
  const f1 = await live();
  report.full.after = { before: f0, after: f1 };
  A(f1.relicPending === 0 && f1.xpPending === f0.xpPending + 1, `遗物满了转成一次升级（待选 ${f0.xpPending} → ${f1.xpPending}，遗物待选 ${f1.relicPending}）`);

  // ---------- 旧快照没有 chests 字段：不放箱子 ----------
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.pickups.dropChest(gs.player.x + 200, gs.player.y, false); gs.update(0, 1000 / 30); });
  await page.evaluate(() => { const S = window.__ES.__Save; S.flush = () => {}; S.markDirty = () => {}; const d = JSON.parse(localStorage.getItem('es.save')); delete d.run.chests; localStorage.setItem('es.save', JSON.stringify(d)); });
  await page.reload();
  await menuUp();
  await bindSave();
  await page.evaluate(() => window.__ES.scene.getScene('Menu').continueRun());
  await resumed();
  const o1 = await live();
  report.legacy = o1;
  A(o1.chests.length === 0, `旧快照不猜宝箱数量（${o1.chests.length}）`);
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}
await browser.close();
console.log(JSON.stringify({ errors: errs, report }, null, 1));
