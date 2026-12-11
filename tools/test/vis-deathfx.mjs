// 用法（测试服务器 /opt/elementstorm-test）：node vis-deathfx.mjs  → 截图/JSON 输出到当前目录。游戏需已部署在 127.0.0.1:8080。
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
  gs.weapons.owned.get('laser').update = () => {};
  gs.player.stats.maxHp = gs.player.hp = 99999;
});
await page.waitForTimeout(1000);
const shotAt = async (name, delay) => {
  await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    const kinds = ['thunder', 'fire', 'ice', 'water', 'wind', 'light'];
    kinds.forEach((k, i) => {
      const e = gs.enemies.spawn(i % 2 ? 'bat' : 'slime', -150 + (i % 3) * 150, -260 + Math.floor(i / 3) * 200, 1);
      e.lastElement = k; e.lastFromX = e.x - 60; e.lastFromY = e.y;
      gs.combat.kill(e);
    });
    const f = gs.enemies.spawn('slime', 0, 180, 50); f.speed = 0;
    gs.combat.status.freeze(f, 3);
    for (const g of gs.combat.bolts.active) { gs.tweens.killTweensOf(g); g.setAlpha(1); }
  });
  await page.waitForTimeout(delay);
  await page.screenshot({ path: name });
};
await shotAt('fx1.png', 300);
await page.waitForTimeout(2500);
await shotAt('fx2.png', 650);
console.log(JSON.stringify(errs));
await browser.close();
