// 极寒奇点（冰暗融合）吸怪（ES-FUSE-09；负责人 12-24：冻在黑洞外圈的怪吸不到、还有点往外推）：
//   1. 整个外圈都往里拖，越近拖得越狠（ES-PULL-01）；冰环以外只拖、只受伤，不冻（身上潮湿也不冻），拖进冰环待够了才冻
//   2. 冻结的一瞬间、坍缩的时候都不往外推；坍缩后没冻住的怪身上不留冰壳
//   3. 一群怪走过来：不会在黑洞外面冻成一圈墙；坍缩前大部分冻住的怪都贴着黑球
//   4. 范围满级 + 巨大化：冰环半径 131 左右（只跟着涨一半）
//   截图 frosthole-*.png（展开 / 冻住 / 坍缩前 / 坍缩后 / 全满）
// 用法（CI：tools/test/ci.sh）：node check-frosthole.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M03
 * @feature ES-FUSE-09.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends weapons/voidorb, systems/fx-ports darkIce, M04/status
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
// 冲击环是按真实时间走的补间：等一下再推进一帧，让它播完，不然手动推帧时会一直停在画面上
const shot = async (name) => { await page.waitForTimeout(360); await page.evaluate(() => {
  const F = window.__fh, cam = F.g.cameras.main; F.tick(1);
  const b = F.hole(); if (b) F.at = [b.x, b.y];
  cam.stopFollow(); cam.centerOn(F.at[0], F.at[1]); // 镜头对准黑洞
  F.render();
}); await page.screenshot({ path: `${out}/frosthole-${name}.png` }); };
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 25000, polling: 100 });
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').scene.start('Game', { stage: 1, main: 'laser', trial: true, seed: 20261224 }); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run; }, null, { timeout: 25000, polling: 100 });
  await page.evaluate(async () => {
    const { pairByKey } = await import('./src/config/fusions.js');
    const game = window.__ES, g = game.scene.getScene('Game'), p = g.player, w = g.weapons, DT = 1000 / 30;
    game.loop.sleep(); game.scene.stop('Hud');
    g.spawner.update = () => {}; g.bosses.update = () => {}; g.openLevelUp = () => { g.xp.pending = 0; }; g.openRelic = () => {}; g.openActiveTip = () => { g.activeTip = null; };
    g.inputCtl.getDirection = () => window.__fh.dir;
    p.stats.maxHp = p.hp = 1e9; p.takeDamage = () => false;
    w.owned.get('laser').update = () => {}; // 只看黑洞
    for (const id of ['voidorb', 'orbit']) { if (!w.owned.has(id)) w.add(id); w.owned.get(id).level = 5; }
    w.fuse('voidorb', 'orbit', pairByKey('ice+void'));
    const vo = w.owned.get('voidorb');
    const F = (window.__fh = { g, vo, t: 1e6, seed: 7, dir: { x: 0, y: 0 } });
    F.rnd = () => { F.seed = (F.seed * 16807) % 2147483647; return F.seed / 2147483647; };
    F.render = () => { const r = game.renderer; r.preRender(); game.scene.render(r); r.postRender(); };
    F.tick = (n = 1) => { for (let i = 0; i < n; i++) { F.t += DT; game.scene.update(F.t, DT); } };
    F.hole = () => { let b = null; vo.pool.forEachActive((x) => { b = x; }); return b; };
    F.clear = () => { g.enemies.releaseAll(); vo.pool.forEachActive((b) => vo.release(b)); vo.frostTrails = []; vo.frostShards = []; vo.frostBursts = []; F.tick(2); };
    F.foe = (x, y, o = {}) => { const e = g.enemies.spawn(o.type || 'slime', x, y, 1); e.maxHp = e.hp = 1e7; if (o.still) e.speed = 0; return e; };
    // 在主角右边固定一个位置开洞（不找敌群）
    F.open = (x, y) => { vo.timer = 99; vo.spawn(Math.atan2(y - p.y, x - p.x), x, y); let b = F.hole(); b.noEarlyOpen = true; for (let i = 0; i < 90 && b.flying; i++) F.tick(); return b; };
  });

  // 1、2) 摆好的几只怪：冰环里 / 冰环边 / 外圈 / 外圈且潮湿
  R.rule = await page.evaluate(() => {
    const F = window.__fh, { g, vo } = F, p = g.player;
    F.clear();
    const X = p.x + 300, Y = p.y - 40;
    const b = F.open(X, Y);
    const h = b.r * vo.def.horizon, rad = 24;
    const at = (d, a, o) => { const e = F.foe(b.x + Math.cos(a) * d, b.y + Math.sin(a) * d, { still: true }); if (o) Object.assign(e, o); e.d0 = d; e.x0 = e.x; e.y0 = e.y; return e; };
    const foes = { inner: at(h * 0.5, 0.4), edge: at(h * 0.6 + 14, 2.2), outer: at(h * 0.9, 3.9), wet: at(h * 0.92, 5.3, { wet: 30 }) };
    const D = (e) => Math.hypot(e.x - b.x, e.y - b.y);
    const seen = {};
    for (const k in foes) seen[k] = { frozen: false, max: 0, wall: 0 };
    let end = null;
    for (let i = 0; i < 200 && !end; i++) {
      F.tick();
      if (b.life <= 0) end = true;
      for (const k in foes) { const e = foes[k]; if (e.frozen > 0) { seen[k].frozen = true; if (D(e) > h * 0.6 + e.radius + 2) seen[k].wall++; } seen[k].max = Math.max(seen[k].max, D(e)); }
      if (!end) for (const k in foes) seen[k].last = D(foes[k]);
    }
    const x = b.x, y = b.y, push = {}; // 坍缩那一刻身上还有没有往外的力
    for (const k in foes) push[k] = +Math.hypot(foes[k].kbX, foes[k].kbY).toFixed(1);
    F.tick(12);
    const res = { h: Math.round(h), core: Math.round(h * 0.35) };
    for (const k in foes) {
      const e = foes[k];
      res[k] = { from: Math.round(e.d0), max: Math.round(seen[k].max), last: Math.round(seen[k].last), after: Math.round(Math.hypot(e.x - x, e.y - y)), frozen: seen[k].frozen, wall: seen[k].wall, hurt: e.hp < e.maxHp, shell: e.ice.visible && !(e.frozen > 0), r: Math.round(e.radius) };
      res[k].push = push[k];
      res[k].moved = Math.round(Math.hypot(e.x - e.x0, e.y - e.y0)); // 黑洞自己会慢慢飘，外圈的怪看它自己动没动
    }
    return res;
  });
  const { inner, edge, outer, wet } = R.rule;
  for (const [k, e] of [['冰环里', inner], ['冰环边上', edge]]) {
    A(e.frozen && e.last <= R.rule.core, `${k}的怪冻住并被拖进黑洞 ${JSON.stringify(e)}`);
    A(e.max <= e.from + 4 && e.push <= 5, `${k}的怪从头到尾没被往外推 ${JSON.stringify(e)}`);
  }
  for (const [k, e] of [['外圈', outer], ['外圈潮湿', wet]]) A(e.hurt && !e.wall && e.last < e.from * 0.7 && e.max <= e.from + 4 && e.push <= 5, `${k}的怪慢慢被拖进来，在外圈不冻、不往外推 ${JSON.stringify(e)}`);
  A([inner, edge, outer, wet].every((e) => !e.shell), `坍缩后不留冰壳 ${JSON.stringify(R.rule)}`);

  // 3) 一群怪朝主角走，黑洞自己找位置，连开几轮
  R.crowd = await page.evaluate(() => {
    const F = window.__fh, { g, vo } = F, p = g.player;
    F.clear();
    vo.timer = 0;
    const kinds = ['slime', 'slime', 'bat', 'beetle'];
    for (let i = 0; i < 44; i++) { const a = -0.9 + F.rnd() * 1.8, d = 260 + F.rnd() * 300; F.foe(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, { type: kinds[i % 4] }).maxHp = 4000; }
    F.dir = { x: -0.32, y: 0 }; // 主角慢慢往左退，怪一直跟着
    F.rounds = []; F.near = 1e9; F.wallT = 0; F.frames = 0; F.shells = 0; F.wait = 0;
    F.sample = () => {
      for (const e of g.enemies.list) if (!e.dead) e.hp = e.maxHp * 0.6; // 打不死，数字大小接近真实
      F.tick();
      const b = F.hole();
      F.frames++;
      for (const e of g.enemies.list) { if (e.dead) continue; F.near = Math.min(F.near, Math.hypot(e.x - p.x, e.y - p.y)); if (e.ice.visible && !(e.frozen > 0)) F.shells++; }
      if (b && !b.flying && b.life > 0) {
        const h = b.r * vo.def.horizon, s = { core: 0, ring: 0, wall: 0, frozen: 0, all: 0 };
        for (const e of g.enemies.list) {
          if (e.dead) continue;
          const d = Math.hypot(e.x - b.x, e.y - b.y);
          if (d > h + e.radius) continue;
          s.all++;
          if (e.frozen > 0) s.frozen++;
          if (d <= h * 0.35 + e.radius) s.core++;
          else if (e.frozen > 0) s.wall++;
          if (d <= h * 0.6 + e.radius) s.ring++;
        }
        F.wallT += s.wall;
        F.cur = { ...s, left: +b.life.toFixed(2) };
      } else if (F.cur) { F.rounds.push(F.cur); F.cur = null; }
      return b;
    };
    F.till = (f, n = 400) => { for (let i = 0; i < n; i++) if (f(F.sample())) return true; return false; };
    return { foes: g.enemies.list.length };
  });
  const till = (src) => page.evaluate((s) => window.__fh.till(new Function('b', `return ${s}`)), src);
  await till('b && !b.flying && b.age > 0.45'); await shot('open');
  await till('b && !b.flying && b.age > 1.5'); await shot('freeze');
  await till('b && !b.flying && b.life < 0.5 && b.life > 0'); await shot('hold');
  await till('!b || b.flying'); await page.evaluate(() => window.__fh.till(() => ++window.__fh.wait > 4, 6)); await shot('burst');
  await till('b && !b.flying && b.age > 2.4'); await shot('second');
  R.crowd = { ...R.crowd, ...await page.evaluate(() => { const F = window.__fh; F.till(() => F.rounds.length >= 5, 900); return { rounds: F.rounds, nearest: Math.round(F.near), wallAvg: +(F.wallT / F.frames).toFixed(2), shells: F.shells }; }) };
  const sum = (k) => R.crowd.rounds.reduce((a, r) => a + r[k], 0);
  A(R.crowd.rounds.length >= 5, `连开五轮 ${R.crowd.rounds.length}`);
  A(sum('wall') <= sum('frozen') * 0.35, `坍缩前冻在黑洞外面的不超过三分之一 ${JSON.stringify(R.crowd.rounds)}`);
  A(R.crowd.shells === 0, `没冻住的怪身上没有冰壳 ${R.crowd.shells}`);
  // 4) 范围满级 + 巨大化：冰环只涨一半，不会又吸半个屏幕
  R.max = await page.evaluate(() => {
    const F = window.__fh, { g, vo } = F, p = g.player;
    F.clear(); F.dir = { x: 0, y: 0 };
    vo.setAffix('giant'); g.upgrades.passives.set('area', 5); g.upgrades.recalcPlayer();
    p.stats.maxHp = p.hp = 1e9;
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; F.foe(p.x + 250 + Math.cos(a) * 330, p.y + Math.sin(a) * 330, { still: true }); }
    vo.timer = 0;
    let b = null;
    for (let i = 0; i < 200 && !(b && !b.flying && b.age > 1.2); i++) { F.tick(); b = F.hole(); }
    return b && { ring: Math.round(b.r * vo.def.horizon * b.ice), outer: Math.round(b.r * vo.def.horizon) };
  });
  await shot('max');
  A(R.max && R.max.outer >= 250 && R.max.ring >= 125 && R.max.ring <= 135, `全满时冰环约 131（外圈 259） ${JSON.stringify(R.max)}`);
} catch (e) { errs.push('TEST: ' + String(e.stack || e)); try { await page.screenshot({ path: `${out}/frosthole-error.png` }); } catch { /* 页面已经没了 */ } }
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
process.exit(errs.length ? 1 : 0);
