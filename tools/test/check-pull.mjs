// 黑洞的大小和吸力（ES-PULL-01；负责人 12-24：「普通暗元素有点小…大小同步一下」「增加离黑洞距离越远吸力越弱」「吸取范围可以改回改动前的最初版本」「是吸力太强」）：
//   1. 大小：普通暗两档觉醒以后和极寒奇点一样大（180），范围 + 巨大化全满也一样（259）；1～5 级一级比一级大
//   2. 吸力：外圈里到处都吸、离得越远越弱（平方反比，外圈边上只剩一成多），圈外没有；满级黑球里 260，比以前整圈 340 弱
//   3. 走着的怪：靠近中间的走不掉、掉进黑球；外圈边上的只被拖慢，照样走得出去
//   4. 被吸住的不咬人，没吸住的照样咬人；主角站在黑洞的外圈里，挨的打不比没有黑洞时多（不会把怪拽到脸上）
//   5. 直线那种规则也能用（训练场里切换）
//   截图 pull-plain.png（普通暗全满）、pull-ice.png（极寒奇点全满）：同一群怪、同一时刻
// 用法（CI：tools/test/ci.sh）：node check-pull.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M03
 * @feature ES-PULL-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends weapons/voidorb, config/pull
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 720, height: 1280 } });
const errs = [], R = {};
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 25000, polling: 100 });
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').scene.start('Game', { stage: 1, main: 'voidorb', trial: true, seed: 20261224 }); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run; }, null, { timeout: 25000, polling: 100 });
  await page.evaluate(async () => {
    const { pairByKey } = await import('./src/config/fusions.js');
    const { routesOf } = await import('./src/config/mains.js');
    const { PULL, pullAt } = await import('./src/config/pull.js');
    const game = window.__ES, DT = 1000 / 60;
    game.loop.sleep();
    const P = (window.__P = { t: 1e6, PULL, pullAt, hits: 0 });
    P.tick = (n = 1) => { for (let i = 0; i < n; i++) { P.t += DT; game.scene.update(P.t, DT); } };
    P.render = () => { const r = game.renderer; r.preRender(); game.scene.render(r); r.postRender(); };
    // 每次重开一局：lv 级的暗，tiers 档觉醒，ice = 融合成极寒奇点，full = 范围满 + 巨大化
    P.make = ({ lv = 5, tiers = 0, ice = false, full = false } = {}) => {
      game.scene.stop('Hud');
      game.scene.getScene('Game').scene.restart({ stage: 1, main: 'voidorb', trial: true, seed: 20261224 });
      P.t += 1000; game.scene.update(P.t, DT); P.tick();
      game.scene.stop('Hud');
      const g = (P.g = game.scene.getScene('Game')), p = g.player, w = g.weapons;
      g.spawner.update = () => {}; g.bosses.update = () => {}; g.openLevelUp = () => { g.xp.pending = 0; }; g.openRelic = () => {}; g.openActiveTip = () => { g.activeTip = null; };
      g.inputCtl.getDirection = () => ({ x: 0, y: 0 });
      P.hits = 0; p.takeDamage = () => { P.hits++; return false; };
      g.enemies.releaseAll();
      let v = w.owned.get('voidorb');
      v.level = lv;
      for (const t of routesOf('voidorb')[0].tiers.slice(0, tiers)) v.awakenWith(t);
      if (ice) { w.add('orbit'); w.owned.get('orbit').level = 5; w.fuse('voidorb', 'orbit', pairByKey('ice+void')); v = w.owned.get('voidorb'); }
      if (full) { v.setAffix('giant'); g.upgrades.passives.set('area', 5); }
      g.upgrades.recalcPlayer();
      v.timer = 1e9;
      return (P.v = v);
    };
    // 在主角右边 dx、下边 dy 处直接展开一个不动的黑洞
    P.open = (dx, dy = 0) => {
      const { g, v } = P, p = g.player;
      const base = p.stats; p.stats = v.ownStats(base); // 和正常出手一样：这个技能自己的词缀（巨大化）算进去
      v.spawn(0, p.x + dx, p.y + dy);
      p.stats = base;
      let b = null; v.pool.forEachActive((q) => { b = q; });
      b.x = b.tx = p.x + dx; b.y = b.ty = p.y + dy; b.vx = b.vy = 0;
      v.open(b); b.vx = b.vy = 0; b.age = 1; // 外圈刚展开时是从小长到大的，直接看长好的
      P.h = b.r * v.def.horizon;
      return (P.b = b);
    };
    P.foe = (x, y, speed) => { const e = P.g.enemies.spawn('slime', x, y, 1); e.hp = e.maxHp = 1e9; if (speed !== undefined) e.speed = speed; return e; };
    P.at = (a, k, speed) => P.foe(P.b.x + Math.cos(a) * P.h * k, P.b.y + Math.sin(a) * P.h * k, speed);
    P.d = (e) => Math.hypot(e.x - P.b.x, e.y - P.b.y);
  });

  // 1) 大小
  R.size = await page.evaluate(() => {
    const P = window.__P, h = (o) => { P.make(o); P.open(330); return Math.round(P.h); };
    return { lv: [1, 2, 3, 4, 5].map((lv) => h({ lv })), one: h({ tiers: 1 }), two: h({ tiers: 2 }), ice: h({ ice: true }), full: h({ tiers: 2, full: true }), iceFull: h({ ice: true, full: true }) };
  });
  const z = R.size;
  A(z.lv.every((x, i) => !i || x > z.lv[i - 1]) && z.lv[0] >= 95, `1～5 级越来越大 ${z.lv}`);
  A(Math.abs(z.two - z.ice) <= 2 && Math.abs(z.full - z.iceFull) <= 3, `普通暗和极寒奇点一样大 ${JSON.stringify(z)}`);

  // 2) 站着不动的怪每秒被拉多快
  R.force = await page.evaluate(() => {
    const P = window.__P, res = {};
    for (const [name, o] of [['普通暗', {}], ['极寒奇点', { ice: true }]]) {
      const v = P.make(o); P.open(330);
      const foes = [0.3, 0.5, 0.7, 0.98, 1.06].map((k, i) => { const e = P.at(0.5 + i * 1.25, k, 0); e.k = k; e.d0 = P.d(e); return e; });
      P.tick(3);
      const near = {}; for (const e of foes) near[e.k] = Math.round((e.d0 - P.d(e)) / 0.05 / v.hole.sink); // 站着不动的都算抓住了，按 sink 慢慢沉；除掉它就是吸力
      res[name] = near;
    }
    return res;
  });
  for (const [name, f] of Object.entries(R.force)) {
    A(f['0.3'] > f['0.5'] && f['0.5'] > f['0.7'] && f['0.7'] > f['0.98'] && f['0.98'] > 10 && Math.abs(f['1.06']) <= 1, `${name}：越远越弱，圈外没有 ${JSON.stringify(f)}`);
    A(Math.abs(f['0.7'] / 65 - 1) < 0.25 && Math.abs(f['0.98'] / 33 - 1) < 0.3, `${name}：平方反比，0.7 圈处约 65、边上约 33 ${JSON.stringify(f)}`);
  }

  // 3) 朝主角走的怪（黑洞在主角右边）：里面的掉进去，边上的走得出去
  R.walk = await page.evaluate(() => {
    const P = window.__P;
    P.make(); P.open(420);
    const inner = [2.6, 3.14, 3.7].map((a) => P.at(a, 0.55)), edge = [2.8, 3.14, 3.5].map((a) => P.at(a, 0.93));
    const e0 = edge[1].x;
    let bite = 0, slow = null, t = 0;
    const held = new Set();
    for (; P.b.life > 0.05; t++) {
      P.tick();
      for (const e of inner) if (e.harmlessT > 0) held.add(e);
      for (const e of edge) if (P.d(e) < P.h && !(e.harmlessT > 0)) bite++;
      if (t === 8) slow = { edge: +(e0 - edge[1].x).toFixed(1), free: +((edge[1].speed * 9) / 60).toFixed(1) }; // 没有黑洞时能走多远
    }
    return { h: Math.round(P.h), inner: inner.map((e) => Math.round(P.d(e))), edge: edge.map((e) => Math.round(P.d(e))), held: held.size, bite, slow };
  });
  A(R.walk.inner.every((d) => d < R.walk.h * 0.35), `靠近中间的掉进黑球 ${JSON.stringify(R.walk)}`);
  A(R.walk.edge.every((d) => d > R.walk.h), `外圈边上的走得出去 ${JSON.stringify(R.walk)}`);
  A(R.walk.held === 3 && R.walk.bite > 0, `吸住的不咬人，没吸住的照样咬 ${JSON.stringify(R.walk)}`);
  A(R.walk.slow.edge < R.walk.slow.free * 0.85 && R.walk.slow.edge > 0, `外圈边上也被拖慢 ${JSON.stringify(R.walk.slow)}`);

  // 4) 最大的黑洞开在主角身边 200（最近的落点），主角站在外圈里：挨的打不能比没有黑洞时多
  R.near = await page.evaluate(() => {
    const P = window.__P, run = (on) => {
      P.make({ tiers: 2, full: true });
      const p = P.g.player, TURN = Math.PI * (3 - Math.sqrt(5));
      if (on) P.open(200); else P.h = 259;
      for (let i = 0; i < 60; i++) { const d = 90 + 260 * Math.sqrt((i + 0.5) / 60), a = i * TURN; P.foe(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d); }
      P.hits = 0; P.tick(200);
      return P.hits;
    };
    return { without: run(false), withHole: run(true) };
  });
  A(R.near.without > 0 && R.near.withHole <= R.near.without, `黑洞开在身边不会招来更多挨打 ${JSON.stringify(R.near)}`);

  // 5) 直线规则：边上比引力强，圈外一样没有
  R.law = await page.evaluate(() => {
    const { PULL, pullAt } = window.__P, f = (law) => { PULL.law = law; return [0.2, 0.35, 0.675, 1, 1.01].map((d) => +pullAt(d, 0.35, 1).toFixed(3)); };
    const r = { linear: f('linear'), gravity: f('gravity') };
    return r;
  });
  const like = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 0.002);
  A(like(R.law.gravity, [1, 1, 0.269, 0.1225, 0]) && like(R.law.linear, [1, 1, 0.55, 0.1, 0]), `两种规则的样子 ${JSON.stringify(R.law)}`);

  // 截图：两个全满的黑洞，同一群怪正在被吸
  for (const [name, o] of [['plain', { tiers: 2, full: true }], ['ice', { ice: true, full: true }]]) {
    await page.evaluate((o) => {
      const P = window.__P; P.make(o); P.open(0, 420);
      for (let i = 0; i < 46; i++) { const a = i * 2.4, d = 40 + i * 6.6; P.foe(P.b.x + Math.cos(a) * d, P.b.y + Math.sin(a) * d); }
      const cam = P.g.cameras.main; cam.stopFollow(); cam.centerOn(P.b.x, P.b.y);
      P.render(); P.tick(50); P.render(); // 先画一次，镜头数据才是新的（怪在镜头外会隐藏）
    }, o);
    await page.screenshot({ path: `${out}/pull-${name}.png` });
  }
} catch (e) { errs.push('TEST: ' + String(e.stack || e)); try { await page.screenshot({ path: `${out}/pull-error.png` }); } catch { /* 页面已经没了 */ } }
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
process.exit(errs.length ? 1 : 0);
