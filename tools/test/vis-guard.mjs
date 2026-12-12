// 岩盾满级三段震地截图（三段的岩刺和冲击环定格在同一帧）。用法：node vis-guard.mjs [url] [outDir]
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
await page.goto(url);
await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
await page.evaluate(() => window.__ES.scene.getScene('Menu').startStage(1));
await page.waitForFunction(() => window.__ES?.scene.getScene('WeaponSelect')?.sys.isActive(), null, { timeout: 20000 });
await page.evaluate(() => window.__ES.scene.getScene('WeaponSelect').pick('laser'));
await page.waitForFunction(() => window.__ES?.scene.getScene('Game')?.sys.isActive(), null, { timeout: 20000 });
await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  gs.spawner.update = () => {};
  gs.enemies.releaseAll();
  const w = gs.weapons;
  for (const inst of w.owned.values()) inst.destroy();
  w.owned.clear();
  w.add('guard'); while (w.levelOf('guard') < 5) w.levelUp('guard');
  const g = w.owned.get('guard');
  g.pulseT = 99;
  const px = gs.player.x, py = gs.player.y;
  for (let k = 0; k < 30; k++) { const a = k * 0.7, r = 60 + (k % 6) * 50; const e = gs.enemies.spawn('slime', px + Math.cos(a) * r, py + Math.sin(a) * r, 50); e.speed = 0; }
  // 三段一起画出来：直接调用每一段，然后把岩刺定格在完全伸出的时刻
  g.wave(0); g.wave(1); g.wave(2);
  g.spikes.forEachActive((k) => { k.t = 0.15; k.setScale(k.base, k.base); });
  g.updateSpikes = () => {};
  gs.scene.pause();
});
await page.waitForTimeout(600);
await page.screenshot({ path: `${out}/guard-3waves.png` });
console.log(JSON.stringify({ errs }));
await browser.close();
