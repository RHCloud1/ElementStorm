// T-084（Codex 战斗指导 12-21「风如何把已有伤害送出去」）路径试验：纯风每 0.4 秒有限转向、优先带状态的密集目标、双风分路、空场保持原方向。
// 同一布局对照「转向开 / 关（原直线）」：命中的不同敌人数、空转时间（风身边没有怪的时长）、帧耗时（中位数 / P95，含渲染）。
// 逐帧手动推进（game.loop.sleep + scene.update 33.3 ms），同一种子。无头桌面 Chromium，未测真机。
// 用法（CI：tools/test/ci.sh）：node check-wind-path.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const R = {};

// 第一次开一局；之后不再回菜单重开（手动推进后切场景偶尔卡住），在同一局里重置：清敌人、技能换回 Lv1 激光、重设种子
const fresh = async () => {
  if (await page.evaluate(() => !!window.__B)) { await page.evaluate(() => window.__B.reset()); return; }
  await page.evaluate(() => { const g = window.__ES; g.loop.wake(); const sm = g.scene; for (const k of ['LevelUp', 'GameOver', 'Hud', 'Game', 'ActiveTip']) if (sm.isActive(k) || sm.isPaused(k)) sm.stop(k); sm.start('Menu'); });
  await page.waitForFunction(() => window.__ES.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  await page.evaluate(async () => { const { Energy } = await import('./src/systems/energy.js'); Energy.canStart = () => true; window.__ES.scene.getScene('Menu').startStage(1, true, 'laser'); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run && g.run.time < 1; }, null, { timeout: 20000, polling: 100 });
  await page.evaluate(async () => {
    const { Rng } = await import('./src/core/rng.js');
    const { WEAPONS } = await import('./src/config/weapons.js');
    const game = window.__ES;
    game.loop.sleep();
    const gs = game.scene.getScene('Game');
    Rng.seed(8401);
    gs.spawner.update = () => {};
    gs.openLevelUp = () => {};
    gs.openRelic = () => {};
    gs.xp.add = () => {};
    if (gs.bosses) gs.bosses.schedule = null;
    gs.enemies.releaseAll();
    const p = gs.player;
    p.stats.maxHp = p.hp = 1e8;
    p.takeDamage = () => false;
    gs.weapons.owned.get('laser').update = () => {};
    const B = (window.__B = { t: 0, gs, p, WEAPONS });
    B.render = () => { const r = game.renderer; r.preRender(); game.scene.render(r); r.postRender(); };
    B.step = (n = 1, draw = false) => { for (let i = 0; i < n; i++) { B.t += 1000 / 30; game.scene.update(B.t, 1000 / 30); if (draw) B.render(); } };
    B.reset = () => {
      gs.enemies.releaseAll();
      for (const i of gs.weapons.owned.values()) if (i.destroy) i.destroy();
      gs.weapons.owned.clear();
      gs.weapons.consumed.clear();
      gs.weapons.add('laser');
      gs.weapons.owned.get('laser').update = () => {};
      gs.actives.cd = 0;
      p.x !== undefined && p.sprite && p.sprite.setPosition(B.x0, B.y0);
      Rng.seed(8401);
    };
    B.x0 = p.x;
    B.y0 = p.y;
    B.dummy = (dx, dy) => { const e = gs.enemies.spawn('slime', p.x + dx, p.y + dy, 1e6); e.speed = 0; e.kbResist = 1; return e; };
  });
};

const run = async (steer) => {
  await fresh();
  return page.evaluate((steer) => {
    const B = window.__B, gs = B.gs, W = B.WEAPONS.tornado;
    const keep = W.pure;
    if (!steer) W.pure = undefined;
    try {
      const w = gs.weapons;
      w.add('tornado');
      const tor = w.owned.get('tornado');
      tor.level = 5; // 两股风
      // 布局：近处零散 4 只（原直线会朝它们去）；右上一团 12 只带灼烧；左下一团 12 只无状态；远处零散 6 只
      const scatter = [[90, 30], [-70, 60], [40, -95], [-60, -50]];
      for (const [x, y] of scatter) B.dummy(x, y);
      const A = [], Bc = [];
      for (let i = 0; i < 12; i++) { A.push(B.dummy(300 + (i % 4) * 26, -170 + Math.floor(i / 4) * 26)); Bc.push(B.dummy(-280 + (i % 4) * 26, 210 + Math.floor(i / 4) * 26)); }
      for (let i = 0; i < 6; i++) B.dummy(Math.cos(i) * 520, Math.sin(i) * 520);
      B.step(1);
      for (const e of A) gs.combat.status.burn(e, 1, 99);
      const hitSet = new Set();
      const real = tor.hit.bind(tor);
      tor.hit = (e, ...a) => { hitSet.add(e.serial); return real(e, ...a); };
      let idle = 0, alive = 0;
      const times = [];
      const aims = [];
      for (let f = 0; f < 30 * 12; f++) {
        const t0 = performance.now();
        B.step(1, true);
        times.push(performance.now() - t0);
        tor.pool.forEachActive((t) => {
          alive++;
          const near = gs.enemies.grid.queryCircle(t.x, t.y, t.radius * 1.3, []);
          if (!near.some((e) => !e.dead)) idle++;
        });
        if (f === 30 * 2) { const a = []; tor.pool.forEachActive((t) => { if (t.aimX !== undefined) a.push([Math.round(t.aimX), Math.round(t.aimY)]); }); aims.push(a); }
      }
      times.sort((a, b) => a - b);
      const inA = A.filter((e) => hitSet.has(e.serial)).length, inB = Bc.filter((e) => hitSet.has(e.serial)).length;
      return { steer, distinct: hitSet.size, inBurnPack: inA, inPlainPack: inB, idleShare: +(idle / Math.max(1, alive)).toFixed(3), median: +times[180].toFixed(2), p95: +times[341].toFixed(2), turns: tor.steerTurns || 0, aims };
    } finally {
      W.pure = keep;
    }
  }, steer);
};

try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  R.off = await run(false);
  R.on = await run(true);
  // 空场：转向开，周围没有怪 → 方向不变
  await fresh();
  R.empty = await page.evaluate(() => {
    const B = window.__B, gs = B.gs;
    gs.weapons.add('tornado');
    const tor = gs.weapons.owned.get('tornado');
    tor.level = 5;
    const far = B.dummy(0, -150); // 只为让风有个出发方向
    B.step(1);
    tor.timer = 0;
    B.step(2); // 放出两股风
    far.dead = true;
    gs.enemies.pool.release(far);
    let h0 = null, h1 = null;
    tor.pool.forEachActive((t) => { if (h0 === null) h0 = t.heading; });
    B.step(40);
    tor.pool.forEachActive((t) => { if (h1 === null) h1 = t.heading; });
    return { h0, h1, turns: tor.steerTurns || 0, idle: tor.steerIdle || 0 };
  });
  A(R.on.turns > 0 && R.on.distinct >= R.off.distinct, `转向后命中的不同敌人不少于直线 ${JSON.stringify({ on: R.on, off: R.off })}`);
  A(R.on.inBurnPack >= R.off.inBurnPack, `转向优先带状态的密集敌群 ${JSON.stringify([R.on.inBurnPack, R.off.inBurnPack])}`);
  const a = (R.on.aims[0] || []);
  A(a.length < 2 || Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]) > 140, `两股风分路 ${JSON.stringify(a)}`);
  A(R.empty.h0 !== null && R.empty.h0 === R.empty.h1, `空场保持原方向 ${JSON.stringify(R.empty)}`);
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
