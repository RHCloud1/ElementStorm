// 暗水「退潮」+ 火焰贴身判定。用法（CI：check.yml only=check-ebb）：node check-ebb.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M03
 * @feature ES-FUSE-11.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见 weapons/nova.js startEbb
 * @depends M03/nova.updateEbb, M03/flame.hitCone
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const launch = () => chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [], R = {};
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const browsers = [];
const open = async () => { // 每页一个浏览器：并行时谁都不在后台
  const browser = await launch();
  browsers.push(browser);
  const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
  page.on('pageerror', (e) => errs.push(String(e.stack || e)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 30000, polling: 100 });
  await page.evaluate(() => window.__ES.scene.getScene('Menu').startStage(1, true, 'flame'));
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.player; }, null, { timeout: 20000, polling: 100 }).catch(async (err) => {
    throw new Error(`${err.message} ${await page.evaluate(() => JSON.stringify(window.__ES.scene.scenes.filter((x) => x.sys.settings.status > 1 && x.sys.settings.status < 8).map((x) => [x.sys.settings.key, x.sys.settings.status])))}`);
  });
  await page.evaluate(() => {
    const g = window.__ES, gs = g.scene.getScene('Game');
    g.loop.sleep();
    gs.spawner.update = () => {}; gs.bosses.update = () => {}; if (gs.encounters) gs.encounters.update = () => {}; gs.openLevelUp = () => {};
    gs.player.takeDamage = () => false;
    let t = performance.now();
    window.step = (s) => { for (let i = 0; i < Math.round(s * 60); i++) { t += 1000 / 60; g.scene.update(t, 1000 / 60); } };
    window.mk = (dx, dy, o = {}) => { const e = gs.enemies.spawn('slime', gs.player.x + dx, gs.player.y + dy, 1); e.maxHp = e.hp = 1e6; e.speed = 0; Object.assign(e, o); return e; };
    window.dist = (e) => Math.round(Math.hypot(e.x - gs.player.x, e.y - gs.player.y));
  });
  return page;
};
try {
  const [a, b] = await Promise.all([open(), open()]);
  [R.ebb, R.flame] = await Promise.all([a.evaluate(async () => {
    const { pairByKey } = await import('./src/config/fusions.js');
    const { eliteTenacity } = await import('./src/config/bosses.js');
    const gs = window.__ES.scene.getScene('Game'), w = gs.weapons, out = {};
    w.owned.get('flame').update = () => {};
    w.add('nova');
    const n = w.owned.get('nova');
    n.level = 5; n.timer = 99;
    n.fuse('void', pairByKey('void+water'));
    out.C = { ...n.mod('ebb', null) };
    out.pctOnWave = n.mod('pctHp', 0);
    const orig = n.hit.bind(n);
    let log = [];
    n.hit = (e, amount, x, y, kb, extra) => { log.push({ s: e.serial, pct: extra && extra.pctHp, waves: n.pool.activeCount ?? null }); return orig(e, amount, x, y, kb, extra); };
    const cast = () => { n.timer = 0; window.step(1 / 60); n.timer = 99; };
    // kbResist = 1：浪推不动，位移只来自退潮
    const far = window.mk(250, 0, { kbResist: 1 }), near = window.mk(0, 120, { kbResist: 1 }), elite = window.mk(-250, 0, { kbResist: 1, elite: true }), boss = window.mk(0, -250, { kbResist: 1, boss: true }), outside = window.mk(600, 600, { kbResist: 1 });
    gs.enemies.setTenacity(elite, eliteTenacity(elite.def)); // 真精英有自己的韧性（ES-TOUGH-01），只贴标记不够
    cast();
    window.step(1.2);
    out.before = [far, near, elite, boss, outside].map(window.dist);
    const hp = [far, boss].map((e) => e.hp);
    log = [];
    window.step(0.9);
    out.after = [far, near, elite, boss, outside].map(window.dist);
    out.ebbs = n.ebbCount;
    out.ebbHits = log.map((l) => [l.s === far.serial ? 'far' : l.s === near.serial ? 'near' : l.s === elite.serial ? 'elite' : l.s === boss.serial ? 'boss' : '?', l.pct]);
    out.lost = [hp[0] - far.hp, hp[1] - boss.hp].map(Math.round);
    window.step(3);
    out.once = n.ebbCount;
    // 普通怪：先被浪推开，再收回来
    gs.enemies.releaseAll();
    const free = Array.from({ length: 12 }, (_, i) => window.mk(Math.cos(i * 0.5236) * 150, Math.sin(i * 0.5236) * 150));
    cast();
    let max = 0;
    for (let i = 0; i < 126; i++) { window.step(1 / 60); max = Math.max(max, ...free.map(window.dist)); }
    out.free = { max, min: Math.min(...free.map(window.dist)), end: Math.max(...free.map(window.dist)) };
    // 只有一道浪也完整
    gs.enemies.releaseAll();
    n.level = 1;
    const one = window.mk(180, 0, { kbResist: 1 }), c0 = n.ebbCount;
    cast();
    out.waves1 = n.roundWaves;
    window.step(1.6);
    out.one = { ebbs: n.ebbCount - c0, d: window.dist(one) };
    // 途中死掉、对象被复用的怪不受影响
    gs.enemies.releaseAll();
    window.mk(180, 0, { kbResist: 1 });
    cast(); window.step(0.62); gs.enemies.releaseAll();
    const reuse = window.mk(300, 0, { kbResist: 1 }); const h0 = reuse.hp;
    window.step(0.7);
    out.reuse = { d: window.dist(reuse), same: reuse.hp === h0 };
    out.left = n.ebbs.length;
    return out;
  }), b.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game'), f = gs.weapons.owned.get('flame'), out = {};
    f.level = 5;
    const run = (list) => {
      gs.enemies.releaseAll();
      const es = list.map(([x, y]) => window.mk(x, y, { kbResist: 1 })), n = es.map(() => 0);
      const orig = f.hit.bind(f);
      f.hit = (e, ...r) => { const i = es.indexOf(e); if (i >= 0) n[i]++; return orig(e, ...r); };
      window.step(2);
      delete f.hit;
      return n;
    };
    for (const p of [[0, 0], [8, 0], [-8, 0], [0, 12], [44, 0], [160, 0]]) out[p.join()] = run([p])[0];
    out.behind = run([[120, 0], [130, 10], [140, -10], [-45, 0]]); // 前面三只引住方向，背后 45 的不该被打到
    return out;
  })]);
  const e = R.ebb, f = R.flame;
  A(e.pctOnWave === 0, '浪本身不再带百分比伤害');
  A(e.ebbs === 1 && e.once === 1, `每轮一次退潮 ${e.ebbs}/${e.once}`);
  A(Math.abs(e.after[0] - e.C.ring) <= 3, `普通怪停在圈上 ${e.before[0]} → ${e.after[0]}`);
  A(Math.abs(e.after[1] - e.before[1]) <= 3, `圈内的不动 ${e.before[1]} → ${e.after[1]}`);
  A(Math.abs(e.before[2] - e.after[2] - e.C.maxMove / 2) <= 4, `精英拽一半 ${e.before[2]} → ${e.after[2]}`);
  A(e.after[3] === e.before[3] && e.after[4] === e.before[4], `首领、没被浪打中的不动 ${e.after}`);
  A(e.ebbHits.length === 4 && e.ebbHits.every((h) => h[1] === e.C.pct), `退潮结算 ${JSON.stringify(e.ebbHits)}`);
  A(e.lost[0] >= 6e4 && e.lost[0] < 6.6e4 && e.lost[1] >= 1.5e4 && e.lost[1] < 2.1e4, `百分比：普通 6%，首领 1.5% ${e.lost}`);
  A(e.free.max > 200 && e.free.end <= e.C.ring + 8 && e.free.min >= 120, `推开再收拢，不拽到身边 ${JSON.stringify(e.free)}`);
  A(e.waves1 === 1 && e.one.ebbs === 1 && Math.abs(e.one.d - e.C.ring) <= 3, `一道浪 ${JSON.stringify(e.one)}`);
  A(e.reuse.d === 300 && e.reuse.same && e.left === 0, `复用的怪 ${JSON.stringify(e.reuse)}`);
  for (const k of ['0,0', '8,0']) A(f[k] >= 10, `贴身 ${k} 命中 ${f[k]}`);
  A(f['-8,0'] >= 8, `身后 8 像素：转过身来就能打到 ${f['-8,0']}`); // 背后不算命中，要先转半圈，少几下
  A(Math.abs(f['0,0'] - f['160,0']) <= 1, `贴身和正面命中次数一样 ${f['0,0']} / ${f['160,0']}`); // 44,0 那只要先从正下方转过来，少几下，不拿来比
  A(f.behind[0] > 5 && f.behind[3] === 0, `背后的打不到 ${f.behind}`);
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); }
await Promise.all(browsers.map((x) => x.close()));
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
