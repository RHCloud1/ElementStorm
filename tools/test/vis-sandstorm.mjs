// 沙尘暴 / 灼热射线 截图（单独一页，避免长测试后无头浏览器内存不够）。用法：node vis-sandstorm.mjs [url] [outDir]
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('crash', () => errs.push('PAGE CRASH'));
await page.goto(url);
await page.waitForFunction(() => window.__ES?.scene.getScene('WeaponSelect')?.sys.isActive(), null, { timeout: 20000 });
await page.evaluate(() => window.__ES.scene.getScene('WeaponSelect').pick('laser'));
await page.waitForFunction(() => window.__ES?.scene.getScene('Game')?.sys.isActive(), null, { timeout: 20000 });
const n = await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  gs.openLevelUp = () => {}; gs.spawner.update = () => {}; gs.bosses.update = () => {};
  gs.player.stats.maxHp = gs.player.hp = 1e6;
  gs.enemies.releaseAll();
  const w = gs.weapons;
  for (const id of ['tornado', 'guard']) { w.add(id); while (w.levelOf(id) < 5) w.levelUp(id); }
  const c = []; gs.upgrades.fusionChoices(c);
  gs.upgrades.apply(c.find((x) => x.fusion.result === 'sandstorm'));
  const px = gs.player.x, py = gs.player.y;
  for (let k = 0; k < 24; k++) { const a = Math.random() * 6.28, r = 80 + Math.random() * 260; gs.enemies.spawn('slime', px + Math.cos(a) * r, py + Math.sin(a) * r, 50); }
  const S = w.owned.get('sandstorm'); S.timer = 0.01;
  for (let i = 0; i < 24; i++) gs.update(0, 33);
  gs.scene.pause();
  return gs.enemies.list.filter((e) => e.blindT > 0).length;
});
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/vis-sandstorm.png` });
console.log(JSON.stringify({ blinded: n, errs }));
await browser.close();
