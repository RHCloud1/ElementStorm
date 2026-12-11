// 用法（测试服务器 /opt/elementstorm-test）：node vis-laser-bolt.mjs  → 截图/JSON 输出到当前目录。游戏需已部署在 127.0.0.1:8080。
import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 }, deviceScaleFactor: 2 });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
await page.goto('http://127.0.0.1:8080/');
await page.waitForFunction(() => window.__ES?.scene.getScene('Game')?.sys.isActive(), null, { timeout: 20000 });
await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  gs.spawner.update = () => {};
  gs.player.stats.maxHp = gs.player.hp = 99999;
  const w = gs.weapons;
  w.add('chain'); while (w.levelOf('chain') < 5) w.levelUp('chain');
  while (w.levelOf('laser') < 5) w.levelUp('laser');
  for (let k = 0; k < 14; k++) { const a = k * 0.45; const r = 140 + (k % 4) * 60; gs.enemies.spawn('slime', Math.cos(a) * r, Math.sin(a) * r - 40, 200); }
  for (const e of gs.enemies.list) e.speed = 0;
});
await page.waitForTimeout(2500);
await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  gs.weapons.owned.get('chain').fire();
  for (const g of gs.combat.bolts.active) { gs.tweens.killTweensOf(g); g.setAlpha(1); } // 定格闪电方便截图
});
await page.waitForTimeout(800);
await page.screenshot({ path: 'vis1.png' });
console.log(JSON.stringify(errs));
await browser.close();
