// 清场通关（ES-SWEEP-01，负责人 12-24：所有的怪都死了再通关，不是关底首领一死就通关）：
//   关底首领死了场上还有怪 → 不通关，不再刷普通怪和精英，顶上血条的位置显示剩下几只；最后一只死的那一帧通关；
//   甩到屏幕外很远的怪会挪回屏幕边（不会有找不到的最后一只）；清场时主角会死、死了算失败；
//   中途退出再继续：剩下的怪（种类、数量、精英词缀）还在，不会白捡通关；场上本来就没怪 → 首领一死直接通关；
//   通关后接着打无尽：照常刷怪。
// 用法（CI：tools/test/ci.sh）：node check-sweep.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const R = {};

// 开第 1 关，关掉升级弹窗，主角不受伤、技能不自动打，把关底首领叫出来；场上放 mobs 只史莱姆 + 可选一只精英
const start = async (mobs, elite) => {
  await page.evaluate(() => {
    const sm = window.__ES.scene;
    for (const k of ['GameOver', 'Hud', 'Pause', 'LevelUp']) { const s = sm.getScene(k); if (s && (s.sys.isActive() || s.sys.isPaused())) sm.stop(k); }
    const g = sm.getScene('Game');
    if (g) g.run = null;
    if (g && (g.sys.isActive() || g.sys.isPaused())) g.scene.start('Game', { stage: 1, main: 'laser' });
    else sm.getScene('Menu').scene.start('Game', { stage: 1, main: 'laser' });
  });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.run && g.weapons && g.sweep; }, null, { timeout: 20000, polling: 100 });
  return page.evaluate(({ mobs, elite }) => {
    const gs = window.__ES.scene.getScene('Game');
    gs.openLevelUp = () => {}; gs.openRelic = () => {}; gs.openActiveTip = () => { gs.activeTip = null; };
    gs.weapons.update = () => {};
    gs.encounters = null;
    const p = gs.player;
    p.stats.maxHp = p.hp = 1e7;
    gs.enemies.releaseAll();
    gs.bosses.eliteFrom = 1e9;
    gs.bosses.schedule = [{ at: gs.run.time + 0.02, id: 'golem', final: true }];
    gs.bosses.bossIndex = 0;
    gs.update(0, 33);
    const b = gs.bosses.boss;
    // 首领留着，只清小怪
    for (const e of [...gs.enemies.list]) if (!e.boss) { e.dead = true; gs.enemies.pool.release(e); }
    for (let i = 0; i < mobs; i++) { const e = gs.enemies.spawn('slime', p.x + 120 + i * 24, p.y + 160, 1e6); e.speed = 0; }
    if (elite) { const e = gs.bosses.makeElite('slime', { x: p.x - 200, y: p.y - 200 }, ['swift']); e.speed = 0; }
    return { boss: !!b, final: gs.bosses.bossFinal, n: gs.enemies.count };
  }, { mobs, elite });
};
const killBoss = () => page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  const b = gs.bosses.boss;
  gs.combat.damage(b, b.hp + 1, {});
  for (const e of [...gs.enemies.list]) if (!e.boss && !['slime'].includes(e.typeId)) { e.dead = true; gs.enemies.pool.release(e); } // 首领召唤物不算在这次检查里
  gs.update(0, 33);
  return { sweep: gs.run.sweep, victory: gs.run.victory, over: gs.run.over, left: gs.sweep.left, total: gs.sweep.total };
});

try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  await page.evaluate(async () => { const { Energy } = await import('./src/systems/energy.js'); Energy.canStart = () => true; });

  // ---------- 1) 还有怪 → 不通关；不出新怪；显示剩几只；最后一只死掉才通关 ----------
  R.setup = await start(5, true);
  R.after = await killBoss();
  R.hold = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    const n0 = gs.enemies.count, spawned = [];
    const sp = gs.enemies.spawn.bind(gs.enemies);
    gs.enemies.spawn = (...a) => { spawned.push(a[0]); return sp(...a); };
    gs.bosses.eliteFrom = 0; gs.bosses.eliteT = 0.1; // 精英到点也不出
    for (let i = 0; i < 300; i++) gs.update(0, 33); // 约 10 秒
    gs.enemies.spawn = sp;
    // 一只被甩到很远 → 挪回屏幕边
    const e = gs.enemies.list.find((x) => !x.elite);
    e.x = gs.player.x + 2500; e.y = gs.player.y + 1800;
    gs.update(0, 33);
    return { n0, n1: gs.enemies.count, spawned: spawned.length, victory: gs.run.victory, over: gs.run.over, back: [Math.round(Math.abs(e.x - gs.player.x)), Math.round(Math.abs(e.y - gs.player.y))] };
  });
  await page.waitForTimeout(400);
  R.hud = await page.evaluate(() => { const h = window.__ES.scene.getScene('Hud'); return { on: h.bossName.visible && h.bossFill.visible, name: h.bossName.text, info: h.bossInfo.text, bar: +h.bossFill.scaleX.toFixed(2) }; });
  await page.screenshot({ path: `${out}/sweep-left.png` });

  // ---------- 2) 存档：退出再继续，剩下的怪还在 ----------
  R.save = await page.evaluate(async () => {
    const { snapshot, restore } = await import('./src/systems/run-save.js');
    const gs = window.__ES.scene.getScene('Game');
    const s = JSON.parse(JSON.stringify(snapshot(gs)));
    const n = gs.enemies.count;
    gs.enemies.releaseAll();
    gs.run.sweep = false;
    restore(gs, s);
    const el = gs.enemies.list.find((e) => e.elite);
    const r = { kept: s.sweep, sweep: gs.run.sweep, n, back: gs.enemies.count, elite: el && el.affixes, victory: gs.run.victory };
    gs.update(0, 33);
    r.victoryAfter = gs.run.victory;
    // 旧快照（没有清场字段）：不进清场、不报错
    const old = JSON.parse(JSON.stringify(s)); delete old.sweep; delete old.run.sweep;
    gs.enemies.releaseAll(); gs.run.sweep = false;
    restore(gs, old);
    r.oldSweep = !!gs.run.sweep;
    gs.enemies.releaseAll(); gs.run.sweep = false;
    restore(gs, s);
    return r;
  });

  // ---------- 3) 打到只剩一只 → 还没通关；最后一只死 → 同一帧通关、发奖励 ----------
  R.last = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    while (gs.enemies.count > 1) { const e = gs.enemies.list.find((x) => !x.dead); gs.combat.damage(e, e.hp + 1, {}); }
    gs.update(0, 33);
    const one = { n: gs.enemies.count, victory: gs.run.victory };
    const e = gs.enemies.list[0];
    gs.combat.damage(e, e.hp + 1, {});
    gs.update(0, 33);
    return { one, victory: gs.run.victory, over: gs.run.over, reward: !!gs.reward };
  });
  await page.waitForFunction(() => window.__ES.scene.getScene('GameOver')?.sys.isActive() && window.__ES.scene.getScene('GameOver').endlessButton, null, { timeout: 10000, polling: 100 });
  // 接着打无尽：照常刷怪
  R.endless = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    const ok = gs.startEndless();
    for (let i = 0; i < 240; i++) gs.update(0, 33);
    return { ok, sweep: gs.run.sweep, n: gs.enemies.count, victory: gs.run.victory };
  });

  // ---------- 4) 场上没有别的怪 → 首领一死就通关 ----------
  await start(0, false);
  R.empty = await killBoss();

  // ---------- 5) 清场时主角死了 → 算失败（没有通关奖励） ----------
  await start(3, false);
  await killBoss();
  R.death = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    const p = gs.player;
    p.invuln = 0; p.shieldT = 0;
    p.hp = 1; p.alive = true;
    let ended = null;
    const end = gs.endRun.bind(gs);
    gs.endRun = (v) => { ended = v; return end(v); };
    for (let i = 0; i < 10 && ended === null; i++) { p.invuln = 0; p.takeDamage(1e9); gs.update(0, 33); }
    return { ended, victory: gs.run.victory };
  });
} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}
await browser.close();
A(R.setup && R.setup.boss && R.setup.final && R.setup.n === 7, `布置：首领 + 5 只 + 1 只精英 ${JSON.stringify(R.setup)}`);
A(R.after && R.after.sweep && !R.after.victory && !R.after.over && R.after.left === 6, `首领死了、还有 6 只：不通关 ${JSON.stringify(R.after)}`);
A(R.hold && R.hold.n1 === R.hold.n0 && R.hold.spawned === 0 && !R.hold.victory && !R.hold.over, `10 秒内不出新怪、不通关 ${JSON.stringify(R.hold)}`);
A(R.hold && R.hold.back[0] <= 460 && R.hold.back[1] <= 740, `甩远的怪挪回屏幕边 ${JSON.stringify(R.hold && R.hold.back)}`);
A(R.hud && R.hud.on && R.hud.name === '首领已击败' && R.hud.info === '剩下的敌人 6' && R.hud.bar === 1, `顶部显示剩下几只 ${JSON.stringify(R.hud)}`);
A(R.save && R.save.sweep && R.save.back === R.save.n && R.save.elite && R.save.elite[0] === 'swift' && !R.save.victoryAfter && R.save.oldSweep === false, `退出再继续：剩下的怪还在 ${JSON.stringify(R.save)}`);
A(R.last && R.last.one.n === 1 && !R.last.one.victory && R.last.victory && R.last.over && R.last.reward, `最后一只死了才通关 ${JSON.stringify(R.last)}`);
A(R.endless && R.endless.ok && R.endless.sweep === false && R.endless.n > 0 && !R.endless.victory, `接着打无尽照常刷怪 ${JSON.stringify(R.endless)}`);
A(R.empty && R.empty.victory && R.empty.over, `没有别的怪：首领一死就通关 ${JSON.stringify(R.empty)}`);
A(R.death && R.death.ended === false && !R.death.victory, `清场时死了算失败 ${JSON.stringify(R.death)}`);
console.log(JSON.stringify({ ...R, errors: errs }, null, 1));
if (errs.length) process.exit(1);
