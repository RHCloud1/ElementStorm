// T-087 拾荒者·磁环：基础拾取 150、每实际移动 600 一次脉冲（静止 / 瞬移不涨）、半径 300 每 5 级 +20 封顶 450 且不受磁石影响、只吸经验和金币、
//   不加经验倍率 / 生命、过载（一次新吸 12 枚经验晶体，移速 +15% 2 秒、不叠加、空放和已被吸住的不算）、地图磁铁不重复计数、快照续局、旧档 / 招募。
// 对照：同一路线、同一批掉落，漫游者 / 磁环 5 分钟的拾取经验和等级（掉落固定，只比较拾取时机）。
// 用法：node check-magnet.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [];
const R = {};
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
let page = null;
const start = async (id) => {
  if (page) await page.close();
  page = await browser.newPage({ viewport: { width: 405, height: 720 } });
  page.on('pageerror', (e) => errs.push(String(e.stack || e)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 30000, polling: 100 });
  await page.evaluate((id) => { window.__ES.scene.getScene('Menu').scene.start('Game', { stage: 1, main: 'laser', character: id }); }, id);
  await page.waitForFunction((id) => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.character && g.character.id === id && g.coins && g.xp; }, id, { timeout: 20000, polling: 100 });
  await page.evaluate(async () => {
    const { Rng } = await import('./src/core/rng.js');
    const game = window.__ES;
    game.loop.sleep();
    const gs = game.scene.getScene('Game');
    Rng.seed(8701);
    gs.spawner.update = () => {}; gs.bosses.update = () => {}; gs.openLevelUp = () => {}; gs.inputCtl.getDirection = () => ({ x: 0, y: 0 });
    gs.pickups.update = () => {};
    gs.enemies.releaseAll();
    const B = (window.__B = { t: 0, gs, p: gs.player, c: gs.character });
    B.step = (n = 1, dx = 0, dy = 0) => { for (let i = 0; i < n; i++) { gs.player.sprite.x += dx; gs.player.sprite.y += dy; B.t += 1000 / 30; game.scene.update(B.t, 1000 / 30); } };
    B.step(2);
  });
};
try {
  await start('wanderer');
  R.base = await page.evaluate(() => { const s = window.__B.p.stats; return { pick: s.pickupRadius, hp: s.maxHp, xp: s.xpMul, speed: s.moveSpeed }; });
  await start('magnetar');
  R.unit = await page.evaluate(async () => {
    const B = window.__B, { gs, p, c } = B, r = {};
    const S = () => p.stats;
    r.stats = { pick: S().pickupRadius, hp: S().maxHp, xp: S().xpMul, speed: S().moveSpeed };
    B.step(60); r.still = c.res;
    p.sprite.x += 500; B.step(1); r.jump = c.res; // 瞬移不算
    B.step(59, 10); r.at590 = [Math.round(c.res), c.stats.pulses];
    B.step(1, 10); r.at600 = [Math.round(c.res), c.stats.pulses, c.overT]; // 空放：有脉冲、不过载
    r.radii = [1, 4, 5, 10, 35, 60].map((l) => { const k = gs.run.level; gs.run.level = l; const v = c.pulseRadius; gs.run.level = k; return v; });
    gs.upgrades.passives.set('magnet', 5); gs.upgrades.recalcPlayer();
    r.withMagnet = { pick: +S().pickupRadius.toFixed(1), pulse: c.pulseRadius };
    gs.upgrades.passives.delete('magnet'); gs.upgrades.recalcPlayer();
    const ring = (n, d) => { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; gs.xp.drop(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, 1); } };
    const clear = () => gs.xp.pool.forEachActive((g) => gs.xp.pool.release(g));
    // 11 枚不过载、12 枚过载、圈外不吸、宝箱等道具不动
    ring(11, 250); c.pulse(); r.n11 = [c.overT, c.stats.gems]; clear();
    ring(12, 250); ring(5, 420); const g0 = c.stats.gems; c.pulse();
    r.n12 = { over: c.overT, got: c.stats.gems - g0, speed: +(S().moveSpeed / r.stats.speed).toFixed(3) }; clear();
    B.step(30); ring(12, 250); c.pulse(); r.again = { over: c.overT, speed: +(S().moveSpeed / r.stats.speed).toFixed(3) }; clear(); // 刷新、不叠加
    B.step(65); r.end = { over: c.overT, speed: +(S().moveSpeed / r.stats.speed).toFixed(3) };
    // 地图磁铁先吸住 → 脉冲不重复计数、不过载
    ring(20, 250); gs.xp.magnetAll(); const g1 = c.stats.gems; c.pulse(); r.mapMagnet = [c.stats.gems - g1, c.overT]; clear();
    // 金币：吸、但不算进过载
    gs.coins.releaseAll(); for (let i = 0; i < 15; i++) gs.coins.drop(p.x + 260, p.y, 1, 1); const k0 = c.stats.coins; c.pulse(); r.coins = [c.stats.coins - k0, c.overT]; gs.coins.releaseAll();
    // 快照续局
    const { snapshot, restore } = await import('./src/systems/run-save.js');
    c.res = 321; ring(12, 250); c.pulse(); clear();
    const snap = JSON.parse(JSON.stringify(snapshot(gs)));
    c.res = 0; c.overT = 0; gs.upgrades.recalcPlayer();
    restore(gs, snap);
    r.snap = { id: snap.character, res: c.res, over: c.overT > 0, speed: +(S().moveSpeed / r.stats.speed).toFixed(3) };
    r.hud = c.hudText(); r.report = c.summary().text;
    // 旧档：没有这个角色 → 未拥有；招募后可用
    const { Save, migrate } = await import('./src/systems/save.js');
    const { isCharUnlocked } = await import('./src/config/characters.js');
    const old = migrate({ v: 2, gold: 5, characters: ['abyssal'], best: {} });
    r.old = old.characters.includes('magnetar');
    Save.data.characters = []; Save.data.cores = 100; Save.data.gold = 0;
    r.locked = isCharUnlocked('magnetar', Save); r.buy = Save.buyChar('magnetar', false).ok; r.owned = isCharUnlocked('magnetar', Save);
    ring(12, 250); c.pulse(); B.step(3);
    const g = window.__ES.renderer; g.preRender(); window.__ES.scene.render(g); g.postRender();
    return r;
  });
  await page.screenshot({ path: `${out}/magnet-pulse.png` });
  const u = R.unit, b = R.base;
  A(b.pick === 120 && u.stats.pick === 150 && u.stats.hp === b.hp && u.stats.xp === b.xp && u.stats.speed === b.speed, `基础拾取 150，生命 / 经验倍率 / 移速不变 ${JSON.stringify([b, u.stats])}`);
  A(u.still === 0 && u.jump === 0 && u.at590[1] === 0 && u.at600[1] === 1 && u.at600[2] === 0, `静止和瞬移不涨，600 放一次，空放不过载 ${JSON.stringify([u.still, u.jump, u.at590, u.at600])}`);
  A(u.radii.join() === '300,300,320,340,440,450', `脉冲半径成长和封顶 ${u.radii}`);
  A(u.withMagnet.pick === 337.5 && u.withMagnet.pulse === 300, `磁石只放大基础拾取 ${JSON.stringify(u.withMagnet)}`);
  A(u.n11[0] === 0 && u.n11[1] === 11 && u.n12.over === 2 && u.n12.got === 12 && u.n12.speed === 1.15, `12 枚才过载、圈外不吸 ${JSON.stringify([u.n11, u.n12])}`);
  A(u.again.over === 2 && u.again.speed === 1.15 && u.end.over === 0 && u.end.speed === 1, `过载刷新不叠加、结束恢复 ${JSON.stringify([u.again, u.end])}`);
  A(u.mapMagnet.join() === '0,0' && u.coins.join() === '15,0', `地图磁铁不重复计数、金币不算过载 ${JSON.stringify([u.mapMagnet, u.coins])}`);
  A(u.snap.id === 'magnetar' && Math.abs(u.snap.res - 321) < 1 && u.snap.over && u.snap.speed === 1.15, `快照续局 ${JSON.stringify(u.snap)}`);
  A(!u.old && !u.locked && u.buy && u.owned && /磁/.test(u.hud) && /磁脉冲/.test(u.report), `旧档、招募、HUD、战报 ${JSON.stringify([u.old, u.locked, u.buy, u.owned, u.hud, u.report])}`);

  // 5 分钟拾取对照：随机游走（同一种子），怪死在玩家身边 60～320，每秒固定掉 3 枚经验。只比较拾取，不含「升级更快 → 杀得更快」
  const pace = async (id) => {
    await start(id);
    return page.evaluate(() => {
      const B = window.__B, { gs, p, c } = B;
      const marks = {};
      let got = 0, over = 0, seed = 1;
      const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      const add = gs.xp.add.bind(gs.xp);
      gs.xp.add = (v) => { got += v; add(v); };
      let ang = 0, turn = 0, dropped = 0;
      for (let f = 1; f <= 30 * 300; f++) {
        if (f % 30 === 0) turn = (rnd() - 0.5) * 2.4; // 每秒换一次转向
        ang += turn / 30;
        if (f % 10 === 0) { const a = rnd() * Math.PI * 2, d = 60 + rnd() * 260; gs.xp.drop(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, 2); dropped += 2; }
        const v = p.stats.moveSpeed / 30;
        B.step(1, Math.cos(ang) * v, Math.sin(ang) * v);
        if (c.overT > 0) over++;
        if (f % 1800 === 0) marks[f / 1800] = { lv: gs.run.level, xp: Math.round(got), of: dropped, left: gs.xp.pool.size };
      }
      return { marks, overShare: +(over / 9000).toFixed(3), stats: c.stats.pulses ? { pulses: c.stats.pulses, gems: c.stats.gems, overloads: c.stats.overloads } : null };
    });
  };
  R.pace = { wanderer: await pace('wanderer'), magnetar: await pace('magnetar') };
  A(R.pace.magnetar.stats && R.pace.magnetar.marks[5].xp >= R.pace.wanderer.marks[5].xp, `磁环拾取不少于漫游者 ${JSON.stringify(R.pace)}`);
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); }
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
