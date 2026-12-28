// 护体测试超时的对照实验（T-148，不进全套）：把 check-ward 卡住的那一步单独拿出来，同一颗种子在不同条件下走，看旧的 60 秒够不够、停在哪。
//   一次一个：normal 正常 / slow250 slow500 每帧多占 250、500 毫秒 / pause 中途暂停再继续 / hide 中途切后台再回来
//   together：四个 normal 同时跑
// 每次报：等了多少秒、画了多少帧、每秒几帧、旧规则（60 秒）会不会判失败、光点有没有真的出来。
// 用法：gh workflow run check.yml -f only="ward-probe"（派几次就是几台机器）
/**
 * @module M10
 * @feature ES-WATCH-01.p
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只读测量，不进全套；和 check-ward 同一套准备
 * @depends lib/watch.mjs, systems/ward, PauseScene.resumeGame
 * @verify 本文件
 * @evidence docs/design-v3/ward-timeout.md
 * @completed pending
 */
// page.evaluate 里别写成 () => 某某.start(...)：会把整个场景带回来，内存撑爆。要加花括号
import { chromium } from 'playwright';
import os from 'node:os';
import { watch } from './lib/watch.mjs';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const errs = [], runs = [];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function one(name, how, n) {
  const ctx = await browser.newContext({ viewport: { width: 405, height: 720 } });
  const page = await ctx.newPage(), W = await watch(page);
  const row = { name, n };
  page.on('pageerror', (e) => errs.push(`${name}：${e.stack || e}`));
  try {
    await page.goto(url, { timeout: 90000 });
    await W.until(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), { clock: 'frame', stall: 60000, label: '主界面' });
    await page.evaluate(() => { window.__ES.scene.getScene('Menu').scene.start('Game', { stage: 3, main: 'orbit', seed: 148 }); });
    await W.until(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.resonance && g.run && window.__ES.scene.getScene('Hud')?.gs === g; }, { clock: 'frame', label: '开局' });
    await page.evaluate(async (slow) => {
      const { pairByKey } = await import('./src/config/fusions.js');
      const g = window.__ES.scene.getScene('Game'), w = g.weapons;
      g.spawner.update = () => {}; g.bosses.update = () => {}; g.openLevelUp = () => {}; g.openRelic = () => {}; if (g.encounters) g.encounters.update = () => {};
      g.enemies.releaseAll();
      w.owned.get('orbit').level = 5;
      for (const id of ['flame', 'nova', 'chain', 'laser', 'guard']) { w.add(id); w.owned.get(id).level = 5; }
      w.fuse('chain', 'flame', pairByKey('fire+thunder'));
      w.fuse('laser', 'nova', pairByKey('light+water'));
      g.resonance.refresh();
      g.player.hp = g.player.stats.maxHp = 160;
      if (slow) { const u = g.update; g.sys.sceneUpdate = function (...a) { const t = performance.now(); while (performance.now() - t < slow); return u.apply(g, a); }; }
      window.t0 = g.run.time;
    }, how.slow || 0);
    const walk = (t) => W.until((t) => { const g = window.__ES.scene.getScene('Game'); return g.run.time - window.t0 > t && g.ward.show === 1; }, { arg: t, label: '光点' });
    const a = Date.now(), f0 = await page.evaluate(() => window.__ES.loop.frame);
    if (how.pause) { await walk(3); await page.evaluate(() => { window.__ES.scene.getScene('Hud').openPause(); }); await page.waitForTimeout(3000); await page.evaluate(() => { window.__ES.scene.getScene('Pause').resumeGame(); }); }
    if (how.hide) {
      const hide = (on) => page.evaluate((on) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => on }); document.dispatchEvent(new Event('visibilitychange')); }, on);
      await walk(3); await hide(true); await page.waitForTimeout(3000); await hide(false);
      await W.until(() => { const p = window.__ES.scene.getScene('Pause'); return p?.sys.isActive() && p.cells; }, { clock: 'frame', label: '暂停页' });
      await page.evaluate(() => { window.__ES.scene.getScene('Pause').resumeGame(); });
    }
    await walk(6);
    const s = (Date.now() - a) / 1000, frames = (await page.evaluate(() => window.__ES.loop.frame)) - f0;
    Object.assign(row, { s: +s.toFixed(1), frames, fps: +(frames / s).toFixed(1), old60: s <= 60 ? '过' : '超时', dots: await page.evaluate(() => window.__ES.scene.getScene('Game').ward.dots.filter((d) => d.visible).length) });
    if (row.dots !== 6) errs.push(`${name}：光点 ${row.dots} 颗`);
  } catch (e) { row.stuck = e.watch || String(e.stack || e); errs.push(`${name}：${e.message}`); }
  runs.push(row);
  console.error(JSON.stringify(row).slice(0, 400)); // 走一个报一个，中途断了也有数
  await ctx.close();
}
for (let n = 1; n <= 2; n++) for (const [k, how] of Object.entries({ normal: {}, slow250: { slow: 250 }, slow500: { slow: 500 }, pause: { pause: 1 }, hide: { hide: 1 } })) await one(k, how, n);
await Promise.all([1, 2, 3, 4].map((n) => one('together', {}, n)));
await browser.close();
console.log(JSON.stringify({ cpu: os.cpus()[0].model, cores: os.cpus().length, runs, errors: errs }, null, 1));
process.exit(errs.length ? 1 : 0);
