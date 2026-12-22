// 事件美术截图（手动跑，不进 ALL）：用 tools/event-art 的同一套动作出图，检查没有报错、触发半径一致、触发不拖延选卡、清理无残留。
// 用法：node event-art-shots.mjs [url] [outDir]（自己起一个仓库根目录的静态服务）
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
const out = process.argv[3] || '.';
const PORT = 18706;
const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: '../..', stdio: 'ignore' });
const errs = [];
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const R = {};
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  await new Promise((r) => setTimeout(r, 1200));
  const page = await browser.newPage({ viewport: { width: 720, height: 1280 } });
  page.on('pageerror', (e) => errs.push(String(e.stack || e)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.goto(`http://127.0.0.1:${PORT}/www/index.html`);
  await page.evaluate(async () => { const { makeActions } = await import('/tools/event-art/panel.js'); window.__A = makeActions(window); await window.__A.enter(); });
  const kinds = await page.evaluate(async () => { const { ENCOUNTERS } = await import('./src/config/encounters.js'); return Object.keys(ENCOUNTERS); });
  const shot = async (name, clip = { x: 160, y: 380, width: 480, height: 420 }) => { await page.waitForTimeout(350); await page.screenshot({ path: `${out}/event-${name}.png`, clip, timeout: 20000 }); };
  await page.waitForTimeout(3500); // 开局横幅
  for (const k of kinds) {
    await page.evaluate(async (k) => { window.__A.select(k); await window.__A.painted(false); window.__A.near(80); }, k);
    await shot(`${k}-drawn`);
    await page.evaluate(async (k) => { window.__A.reset(); await window.__A.painted(true); }, k);
    A(await page.evaluate(() => { const a = window.__ES.scene.getScene('Game').encounters.active.art; return !!(a.crystal || a.lid); }), `${k} 用的是原画版`);
    await shot(`${k}-idle`);
    await page.evaluate(() => window.__A.near(80));
    await shot(`${k}-near`);
    await page.evaluate(async () => { window.__A.reset(); await window.__A.fx('low'); });
    await shot(`${k}-low`);
    await page.evaluate(async () => { await window.__A.fx('high'); });
    // 触发半径：71 不触发，69 触发；触发后同一帧就打开选卡
    R[k] = await page.evaluate(async () => {
      const gs = window.__ES.scene.getScene('Game'), a = gs.encounters.active;
      gs.player.sprite.setPosition(a.x + 71, a.y); gs.encounters.update(0.016); const at71 = !!gs.encounters.pending;
      gs.player.sprite.setPosition(a.x + 69, a.y); gs.encounters.update(0.016); const at69 = !!gs.encounters.pending;
      const t0 = performance.now();
      while (!window.__ES.scene.isActive('LevelUp') && performance.now() - t0 < 5000) await new Promise((r) => setTimeout(r, 10));
      return { at71, at69, ui: window.__ES.scene.isActive('LevelUp'), gone: !gs.encounters.active };
    });
    A(!R[k].at71 && R[k].at69 && R[k].ui && R[k].gone, `${k} 触发 ${JSON.stringify(R[k])}`);
    const n0 = await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); const n = gs.children.length; gs.player.sprite.setPosition(0, 0); window.__ES.scene.getScene('LevelUp').onPick({ kind: 'event', id: 'leave' }); return n; });
    await page.waitForTimeout(180);
    await shot(`${k}-after`, { x: 0, y: 0, width: 720, height: 1280 });
    await page.waitForTimeout(700);
    R[k].left = await page.evaluate((n0) => { const gs = window.__ES.scene.getScene('Game'); return { before: n0, after: gs.children.length, listeners: gs.events.listenerCount('update') }; }, n0);
  }
  await page.evaluate(() => { window.__A.select('altar'); window.__A.crowd(); });
  await shot('crowd', { x: 0, y: 200, width: 720, height: 800 });
  await page.evaluate(() => { window.__A.select('cursed'); window.__A.gray(true); });
  await shot('crowd-gray', { x: 0, y: 200, width: 720, height: 800 });
  await page.evaluate(() => { window.__A.gray(false); });
  for (let i = 0; i < 7; i++) { await page.evaluate(([i, k]) => { window.__A.kind = k; window.__A.corner(i); }, [i, i % 2 ? 'cursed' : 'altar']); await page.waitForTimeout(900); await shot(`corner-${i}`, { x: 0, y: 0, width: 720, height: 1280 }); }
  R.arrow = await page.evaluate(async () => { const gs = window.__ES.scene.getScene('Game'); gs.encounters.clear(); return gs.encounters.arrow.commandBuffer.length; });
  A(R.arrow === 0, '事件消失后没有残影');
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); }
await browser.close();
srv.kill();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
