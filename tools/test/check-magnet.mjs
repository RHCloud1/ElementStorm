// 拾荒者·磁环：
// 1) 全图自动吸（负责人 12-24：一击杀就能吃到经验，无限距离）：掉出来就飞、屏幕边上 0.45 秒内到手、2000 像素外也来；真杀一只远处的怪，站着不动也拿到；
//    金币同样；宝箱和道具不吸；每吃满 40 枚过载（移速 +15% 2 秒，过载期间不攒）；不出「磁石」卡、地上不刷磁铁；快照续局、旧快照；漫游者不受影响
// 2) 旧的脉冲方案（full: false，代码保留）：T-087 基础拾取 150、每实际移动 600 一次脉冲（静止 / 瞬移不涨）、半径 300 每 5 级 +20 封顶 450 且不受磁石影响、只吸经验和金币、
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
const start = async (id, full = true) => {
  if (page) await page.close();
  page = await browser.newPage({ viewport: { width: 405, height: 720 } });
  page.on('pageerror', (e) => errs.push(String(e.stack || e)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 30000, polling: 100 });
  await page.evaluate(async ({ id, full }) => {
    const { CHARACTERS } = await import('./src/config/characters.js');
    CHARACTERS.magnetar.full = full;
    window.__ES.scene.getScene('Menu').scene.start('Game', { stage: 1, main: 'laser', character: id });
  }, { id, full });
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
  R.baseCards = await page.evaluate(() => { const { gs } = window.__B; return { stone: gs.upgrades.candidates().some((c) => c.id === 'magnet'), item: gs.pickups.list.some((x) => x.id === 'magnet') }; });

  // ---- 1) 全图自动吸 ----
  await start('magnetar');
  R.full = await page.evaluate(async () => {
    const B = window.__B, { gs, p, c } = B, r = {};
    const S = () => p.stats;
    r.stats = { pick: S().pickupRadius, hp: S().maxHp, xp: S().xpMul, speed: S().moveSpeed };
    r.cards = { stone: gs.upgrades.candidates().some((x) => x.id === 'magnet'), item: gs.pickups.list.some((x) => x.id === 'magnet') };
    let got = 0;
    const add = gs.xp.add.bind(gs.xp);
    gs.xp.add = (v) => { got += v; add(v); };
    // 站着不动：经验放在多远，几秒到手
    r.fly = [150, 420, 700, 2000].map((d) => { got = 0; gs.xp.drop(p.x + d, p.y, 3); let n = 0; while (!got && n < 120) { B.step(1); n++; } return [d, +(n / 30).toFixed(2), got]; });
    // 真打死一只远处的怪
    got = 0;
    const e = gs.enemies.spawn('slime', p.x - 380, p.y - 560, 1);
    gs.combat.damage(e, e.hp + 1, {});
    r.kill = { dead: !!e.dead };
    let n = 0; while (!got && n < 60) { B.step(1); n++; }
    Object.assign(r.kill, { after: +(n / 30).toFixed(2), got: +got.toFixed(1) });
    // 金币同样；宝箱不动
    gs.coins.releaseAll();
    const g0 = gs.run.gold, k0 = c.stats.coins;
    for (let i = 0; i < 5; i++) gs.coins.drop(p.x + 700, p.y + i * 30, 1, 1);
    gs.pickups.dropChest(p.x + 300, p.y, false);
    const chest = gs.pickups.pool.active[0], at = [chest.bx, chest.by];
    B.step(18);
    r.coins = [gs.run.gold - g0, c.stats.coins - k0, gs.coins.pool.size];
    r.chest = chest.bx === at[0] && chest.by === at[1];
    // 过载：吃满 40 枚；过载期间不攒；结束后移速恢复
    c.res = 0; c.overT = 0; const o0 = c.stats.overloads;
    const eat = (k) => { for (let i = 0; i < k; i++) gs.xp.drop(p.x + 200, p.y, 0.001); B.step(16); };
    eat(39); r.n39 = [c.res, c.overT > 0];
    eat(1); r.n40 = { over: c.overT > 1, res: c.res, speed: +(S().moveSpeed / r.stats.speed).toFixed(3), hud: c.hudText() };
    eat(20); r.during = [c.res, c.stats.overloads - o0];
    B.step(65); r.end = { over: c.overT, speed: +(S().moveSpeed / r.stats.speed).toFixed(3) };
    // 快照续局；旧快照（磁能按走路攒，数字大）不会显示成百分之一千多
    const { snapshot, restore } = await import('./src/systems/run-save.js');
    c.res = 25; const snap = JSON.parse(JSON.stringify(snapshot(gs))); c.res = 0; restore(gs, snap);
    r.snap = [c.res, c.hudText()];
    snap.charState.res = 580; restore(gs, snap); r.oldSnap = c.hudText(); c.res = 0;
    r.report = c.summary().text;
    // 一圈经验正在飞的画面
    for (let i = 0; i < 26; i++) { const a = (i / 26) * Math.PI * 2, d = 330 + (i % 3) * 60; gs.xp.drop(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d * 1.3, 2); }
    B.step(5);
    const g = window.__ES.renderer; g.preRender(); window.__ES.scene.render(g); g.postRender();
    return r;
  });
  await page.screenshot({ path: `${out}/magnet-full.png` });
  {
    const f = R.full, b = R.base;
    A(f.stats.pick === b.pick && f.stats.hp === b.hp && f.stats.xp === b.xp && f.stats.speed === b.speed, `拾取半径、生命、经验倍率、移速不变 ${JSON.stringify([b, f.stats])}`);
    A(f.fly.every(([, , v]) => v > 0) && f.fly[2][1] <= 0.45 && f.fly[3][1] <= 1.2, `多远都自己飞来，700 像素 0.45 秒内 ${JSON.stringify(f.fly)}`);
    A(f.kill.dead && f.kill.got > 0 && f.kill.after <= 0.5, `打死远处的怪，站着不动半秒内拿到经验 ${JSON.stringify(f.kill)}`);
    A(f.coins.join() === '5,5,0' && f.chest, `金币一样、宝箱不吸 ${JSON.stringify([f.coins, f.chest])}`);
    A(f.n39.join() === '39,false' && f.n40.over && f.n40.res === 0 && f.n40.speed === 1.15 && /过载/.test(f.n40.hud), `40 枚过载 ${JSON.stringify([f.n39, f.n40])}`);
    A(f.during.join() === '0,1' && f.end.over === 0 && f.end.speed === 1, `过载期间不攒、结束恢复 ${JSON.stringify([f.during, f.end])}`);
    A(!f.cards.stone && !f.cards.item && R.baseCards.stone && R.baseCards.item, `磁环不出磁石卡、不刷磁铁，漫游者照常 ${JSON.stringify([f.cards, R.baseCards])}`);
    A(f.snap[0] === 25 && /62%/.test(f.snap[1]) && /100%/.test(f.oldSnap) && /吸来经验/.test(f.report) && !/磁脉冲/.test(f.report), `快照、旧快照、战报 ${JSON.stringify([f.snap, f.oldSnap, f.report])}`);
  }

  // ---- 2) 旧的脉冲方案 ----
  await start('magnetar', false);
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
  A(R.pace.magnetar.marks[5].left <= 3 && R.pace.magnetar.marks[5].xp >= R.pace.wanderer.marks[5].xp, `磁环拾取不少于漫游者 ${JSON.stringify(R.pace)}`);
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); }
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
