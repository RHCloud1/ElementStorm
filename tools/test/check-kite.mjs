// 走位空间（ES-SPAWN-02；负责人 12-24：「不能在主角逃跑的方向上大量刷怪 要给一点操作空间 要能稍微拉怪 我现在明显感觉我往哪跑 哪里怪就刷的多」）：
//   主角朝一个方向一直跑 25 秒，数怪从哪边出现（新刷的 + 被甩掉又拉回来的），以及画面里前面、后面各有多少只：
//   1) 正前方那条路（左右各 34 度）上出现的怪不到一成，画面里正前方的怪比原来少一多半；斜前方还有怪来，屏幕不空
//   SWEEP=1 时把 flank 换几个数都跑一遍，挑数用
//   2) 站着不动：四周照旧，哪一边都不少
//   3) 被甩掉的怪不会挪到正前方；首领、精英从自己那一侧回来
//   同时跑一遍原来的规则（前方照刷、甩掉的挪到前面）做对照，只打印
// 用法（CI：tools/test/ci.sh）：node check-kite.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M05
 * @feature ES-SPAWN-02.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends M05/spawner, entities/player.runX
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
const errs = [], R = {};
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 25000, polling: 100 });
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').scene.start('Game', { stage: 1, main: 'laser', trial: true, seed: 20261224 }); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run; }, null, { timeout: 25000, polling: 100 });
  R.rows = await page.evaluate(async (sweep) => {
    const { SPAWN } = await import('./src/config/enemies.js'), { stageAt } = await import('./src/config/stages.js'), { Rng } = await import('./src/core/rng.js');
    const game = window.__ES, g = game.scene.getScene('Game'), p = g.player, sp = g.spawner, dt = 1 / 30, keep = SPAWN.ahead, flank = SPAWN.flank, out = [];
    g.scene.pause(); game.scene.getScene('Hud')?.scene.pause();
    g.bosses.update = () => {}; g.openLevelUp = () => { g.xp.pending = 0; }; g.openRelic = () => {}; g.openActiveTip = () => {}; g.encounters && (g.encounters.update = () => {});
    p.takeDamage = () => false;
    for (const w of g.weapons.owned.values()) w.update = () => {};
    let dir = { x: 0, y: 0 };
    g.inputCtl.getDirection = () => dir;
    const now = sp.recycle.bind(sp), old = (e) => { const a = Math.atan2(p.facingY, p.facingX) + (Math.random() * 1.8 - 0.9), q = sp.edgePoint(a, SPAWN.margin); e.x = q.x; e.y = q.y; e.kbX = e.kbY = 0; };
    const spawn = g.enemies.spawn.bind(g.enemies);
    for (const [name, stage] of [['草原', 1], ['冰原', 4], ['深渊', 7]]) for (const rule of ['原来', '现在', ...sweep]) for (const [way, x, y] of [['往右', 1, 0], ['往上', 0, -1], ['斜着', 0.7, 0.7], ['站着', 0, 0]]) {
      g.enemies.releaseAll();
      SPAWN.ahead = rule === '原来' ? 1 : keep; SPAWN.flank = typeof rule === 'number' ? rule : flank;
      const back = rule === '原来' ? old : now;
      sp.table = stageAt(stage).spawn; Object.assign(sp, { acc: 0, seg: null, t: 0, dashNext: 0 });
      Rng.seed(77 + stage);
      dir = { x, y }; p.runX = p.runY = 0;
      let front = 0, side = 0, rear = 0, pulled = 0, pulledFront = 0, inFront = 0, inRear = 0, lane = 0, inLane = 0, seen = 0, frames = 0, touch = 0;
      const ux = x || (y ? 0 : 1), uy = y, len = Math.hypot(ux, uy);
      const cos = (o) => ((o.x - p.x) * ux + (o.y - p.y) * uy) / (Math.hypot(o.x - p.x, o.y - p.y) || 1) / len;
      const note = (o) => { const c = cos(o); if (c > 0.829) lane++; if (c > 0.5) front++; else if (c < -0.5) rear++; else side++; };
      let on = false;
      g.enemies.spawn = (...a) => { const e = spawn(...a); if (e && on) note(e); return e; };
      g.enemies.onRecycle = (e) => { const c0 = cos(e); back(e); if (on) { pulled++; note(e); if (cos(e) > 0.829 && c0 <= 0.829) pulledFront++; } };
      g.run.time = 100;
      for (let f = 0; f < 30 * 25; f++) {
        on = f > 60;
        g.snapT = 1e9;
        g.update(0, dt * 1000);
        if (!on) continue;
        frames++;
        for (const e of g.enemies.list) {
          if (e.dead || Math.abs(e.x - p.x) > 360 || Math.abs(e.y - p.y) > 640) continue;
          const c = cos(e); seen++; if (c > 0.829) inLane++; if (c > 0.5) inFront++; else if (c < -0.5) inRear++;
          if (Math.hypot(e.x - p.x, e.y - p.y) < e.radius + 26) touch++;
        }
      }
      const n = front + side + rear;
      out.push({ map: name, rule, way, n, lane: +(lane / n).toFixed(2), front: +(front / n).toFixed(2), rear: +(rear / n).toFixed(2), pulled, pulledFront, seen: +(seen / frames).toFixed(1), seenLane: +(inLane / frames).toFixed(1), seenFront: +(inFront / frames).toFixed(1), seenRear: +(inRear / frames).toFixed(1), touch: +(touch / frames).toFixed(2) });
    }
    g.enemies.spawn = spawn; g.enemies.onRecycle = now; SPAWN.ahead = keep; SPAWN.flank = flank;
    // 开局 90 秒：小怪也只从自己那一侧回来，不绕前
    let early = 0;
    g.enemies.releaseAll(); p.runX = 1; p.runY = 0; sp.t = 30;
    for (let i = 0; i < 60; i++) { const e = g.enemies.spawn('slime', p.x - 900, p.y, 1); now(e); if (e.x > p.x) early++; g.enemies.release(e); }
    sp.t = 100;
    // 首领、精英被甩掉：也从自己那一侧回来
    g.enemies.releaseAll(); dir = { x: 1, y: 0 }; p.runX = 1; p.runY = 0; p.facingX = 1; p.facingY = 0;
    const big = [];
    for (const kind of ['elite', 'boss']) { const e = spawn('slime', p.x - 2000, p.y, 1); e[kind] = true; now(e); big.push(Math.round(e.x - p.x)); e[kind] = false; }
    return { out, big, early };
  }, process.env.SWEEP ? [0, 0.15, 0.5] : []);
  const run = R.rows.out.filter((r) => r.rule === '现在' && r.way !== '站着'), stand = R.rows.out.filter((r) => r.rule === '现在' && r.way === '站着');
  const was = (r) => R.rows.out.find((q) => q.rule === '原来' && q.map === r.map && q.way === r.way);
  A(run.every((r) => r.n > 30 && r.lane <= 0.1 && r.pulledFront === 0), `正前方出现的怪不到一成，被甩掉的不会挪到正前方 ${JSON.stringify(run)}`);
  A(run.every((r) => r.seenLane <= was(r).seenLane * 0.5), `画面里正前方的怪比原来少一多半 ${JSON.stringify(run.map((r) => [r.map, r.way, was(r).seenLane, r.seenLane]))}`);
  A(run.every((r) => r.seen >= 8), `一直跑，屏幕上也不空 ${JSON.stringify(run.map((r) => [r.map, r.way, r.seen]))}`);
  A(R.rows.early === 0, `开局 90 秒不从前面绕过来 ${R.rows.early}/60`);
  A(stand.every((r) => r.front > 0.15 && r.front < 0.55), `站着不动四周都来 ${JSON.stringify(stand)}`);
  A(R.rows.big.every((x) => x < -300), `精英、首领也从自己那一侧回来 ${JSON.stringify(R.rows.big)}`);
} catch (e) { errs.push('TEST: ' + String(e.stack || e)); }
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
process.exit(errs.length ? 1 : 0);
