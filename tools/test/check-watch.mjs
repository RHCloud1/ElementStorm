// 带取证的等待自己的检查（ES-WATCH-01，T-148）：故意做出每一种「不动」，看它报得对不对；画面很慢但在走时不能误报。
//   slow     每帧多占 700 毫秒：60 秒走不满 6 秒局内时间，照样等得到          clock  局停着：20 秒内报 clock-stopped，写着开了哪些页面
//   loop     不画帧：loop-stopped      hidden 页面在后台：page-hidden        block  主线程死循环：page-blocked，写着卡在哪个函数，之前的采样还在
//   notyet   都在走、条件不成立：not-yet    error  页面报错：page-error        resume 切后台再回来、关掉暂停页：接着走
// 用法（CI：tools/test/ci.sh）：node check-watch.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M10
 * @feature ES-WATCH-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends lib/watch.mjs, GameScene, PauseScene.resumeGame
 * @verify 本文件
 * @evidence docs/design-v3/ward-timeout.md
 * @completed pending
 */
// page.evaluate 里别写成 () => 某某.start(...)：会把整个场景带回来，内存撑爆。要加花括号
import { chromium } from 'playwright';
import { watch } from './lib/watch.mjs';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const errs = [], R = {};
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function open(name) {
  const page = await (await browser.newContext({ viewport: { width: 270, height: 480 } })).newPage();
  const W = await watch(page);
  if (name !== 'error') page.on('pageerror', (e) => errs.push(`${name}：${e.stack || e}`));
  await page.goto(url, { timeout: 90000 });
  await W.until(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), { clock: 'frame', stall: 60000, label: '主界面' });
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').scene.start('Game', { stage: 1, main: 'orbit', seed: 148 }); });
  await W.until(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.run && window.__ES.scene.getScene('Hud')?.gs === g; }, { clock: 'frame', label: '开局' });
  await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); g.spawner.update = () => {}; g.bosses.update = () => {}; g.openLevelUp = () => {}; if (g.encounters) g.encounters.update = () => {}; });
  return { page, W };
}
const at = (t) => `() => window.__ES.scene.getScene('Game').run.time > ${t}`;
const fail = async (W, cond, o) => { try { return { ok: await W.until(cond, o) }; } catch (e) { if (!e.watch) throw e; const { kind, waited, stack, errors, last } = e.watch; return { kind, waited, stack, errors, n: last.length, last: last[last.length - 1] }; } };
const hide = (page, on) => page.evaluate((on) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => on }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (on ? 'hidden' : 'visible') }); document.dispatchEvent(new Event('visibilitychange')); }, on);

const cases = {
  async slow() {
    const { page, W } = await open('slow');
    await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'), u = g.update; g.sys.sceneUpdate = function (...a) { const t = performance.now(); while (performance.now() - t < 700); return u.apply(g, a); }; });
    const t = await page.evaluate(() => window.__ES.scene.getScene('Game').run.time);
    const r = (R.slow = await W.until(at(t + 2.5), { label: '慢帧走 2.5 秒' }));
    // 每秒不到 5 帧时引擎每帧只算 1/60 秒：2.5 秒要一百五十帧上下，走 6 秒会撞上 240 秒封顶
    A(r.ms > 60000, `慢帧要真的慢过旧的 60 秒上限 ${JSON.stringify(r)}`);
    await page.context().close();
  },
  async clock() {
    const { page, W } = await open('clock');
    await page.evaluate(() => { window.__ES.scene.getScene('Hud').openPause(); });
    const r = (R.clock = await fail(W, at(999), { stall: 8000 }));
    A(r.kind === 'clock-stopped' && r.last.open.includes('Pause') && r.last.paused && r.waited < 30000, `停在暂停页 ${JSON.stringify(r)}`);
    await page.evaluate(() => { window.__ES.scene.getScene('Pause').resumeGame(); });
    const t = await page.evaluate(() => window.__ES.scene.getScene('Game').run.time);
    R.unpause = await W.until(at(t + 1));
    await page.context().close();
  },
  async loop() {
    const { page, W } = await open('loop');
    await page.evaluate(() => { window.__ES.loop.stop(); });
    const r = (R.loop = await fail(W, at(999), { stall: 8000 }));
    A(r.kind === 'loop-stopped', `不画帧 ${JSON.stringify(r)}`);
    await page.context().close();
  },
  async hidden() {
    const { page, W } = await open('hidden');
    await hide(page, true);
    const r = (R.hidden = await fail(W, at(999), { stall: 8000 }));
    A(r.kind === 'page-hidden' && r.last.hidden, `在后台 ${JSON.stringify(r)}`);
    await hide(page, false);
    await W.until(() => { const p = window.__ES.scene.getScene('Pause'); return p?.sys.isActive() && p.cells; }, { clock: 'frame', label: '回来停在暂停页' });
    await page.evaluate(() => { window.__ES.scene.getScene('Pause').resumeGame(); });
    const t = await page.evaluate(() => window.__ES.scene.getScene('Game').run.time);
    R.resume = await W.until(at(t + 1), { label: '回来接着走' });
    await page.context().close();
  },
  async block() {
    const { page, W } = await open('block');
    await W.until(at(1));
    await page.evaluate(() => { window.stuckHere = function stuckHere() { const t = performance.now(); while (performance.now() - t < 60000); }; setTimeout(window.stuckHere, 1500); });
    const r = (R.block = await fail(W, at(999), { stall: 8000 }));
    A(r.kind === 'page-blocked' && r.n > 0 && r.last.t > 0 && r.stack.some((s) => s.startsWith('stuckHere')), `主线程卡死 ${JSON.stringify(r)}`);
  },
  async notyet() {
    const { page, W } = await open('notyet');
    const r = (R.notyet = await fail(W, () => false, { hard: 6000 }));
    A(r.kind === 'not-yet', `条件不成立 ${JSON.stringify(r)}`);
    await page.evaluate(() => setTimeout(() => { throw new Error('试一下报错'); }, 300));
    const e = (R.error = await fail(W, () => false, { hard: 6000 }));
    A(e.kind.startsWith('page-error') && e.errors.some((x) => x.includes('试一下报错')), `页面报错 ${JSON.stringify(e)}`);
    errs.splice(0, errs.length, ...errs.filter((x) => !x.includes('试一下报错')));
    await page.context().close();
  },
};
for (const [k, f] of Object.entries(cases)) { const t = Date.now(); try { await f(); } catch (e) { errs.push(`TEST ${k}: ${e.stack || e}`); } console.error(`${k} ${Math.round((Date.now() - t) / 1000)} 秒`); }
await Promise.race([browser.close(), new Promise((ok) => setTimeout(ok, 5000))]);
console.log(JSON.stringify({ ...R, errors: errs }, null, 1));
process.exit(errs.length ? 1 : 0);
