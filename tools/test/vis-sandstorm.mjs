// 沙尘暴 / 毒雷网 截图（node vis-sandstorm.mjs url out toxnet → 毒雷网）（单独一页，避免长测试后无头浏览器内存不够）。用法：node vis-sandstorm.mjs [url] [outDir]
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const which = process.argv[4] || 'sandstorm';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('crash', () => errs.push('PAGE CRASH'));
await page.goto(url);
await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
await page.evaluate(() => window.__ES.scene.getScene('Menu').startStage(1));
await page.waitForFunction(() => window.__ES?.scene.getScene('WeaponSelect')?.sys.isActive(), null, { timeout: 20000 });
await page.evaluate(() => window.__ES.scene.getScene('WeaponSelect').pick('laser'));
await page.waitForFunction(() => window.__ES?.scene.getScene('Game')?.sys.isActive(), null, { timeout: 20000 });
const n = await page.evaluate((which) => {
  const gs = window.__ES.scene.getScene('Game');
  gs.openLevelUp = () => {}; gs.spawner.update = () => {}; gs.bosses.update = () => {};
  gs.player.stats.maxHp = gs.player.hp = 1e6;
  gs.enemies.releaseAll();
  const w = gs.weapons;
  for (const id of which === 'toxnet' ? ['chain', 'trail'] : ['tornado', 'guard']) { w.add(id); while (w.levelOf(id) < 5) w.levelUp(id); }
  const c = []; gs.upgrades.fusionChoices(c);
  gs.upgrades.apply(c.find((x) => x.fusion.result === which));
  w.owned.get('laser').update = () => {};
  const px = gs.player.x, py = gs.player.y;
  for (let k = 0; k < 24; k++) { const a = Math.random() * 6.28, r = 80 + Math.random() * 260; gs.enemies.spawn('slime', px + Math.cos(a) * r, py + Math.sin(a) * r, 50); }
  if (which === 'sandstorm') w.owned.get('sandstorm').timer = 0.01;
  for (let i = 0; i < (which === 'toxnet' ? 40 : 24); i++) gs.update(0, 33);
  if (which === 'toxnet') gs.enemies.list.forEach((e) => { e.speed = 0; });
  gs.scene.pause();
  return which === 'toxnet' ? w.owned.get('toxnet').links.length : gs.enemies.list.filter((e) => e.blindT > 0).length;
}, which);
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/vis-${which}.png` });
console.log(JSON.stringify({ which, n, errs }));
await browser.close();
