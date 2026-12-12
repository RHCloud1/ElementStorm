// 用法（测试服务器 /opt/elementstorm-test）：node vis-skills.mjs  → 截图/JSON 输出到当前目录。游戏需已部署在 127.0.0.1:8080。
import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 }, deviceScaleFactor: 2 });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
await page.goto('http://127.0.0.1:8080/');
await page.waitForFunction(() => window.__ES?.scene.getScene('Game')?.sys.isActive(), null, { timeout: 20000 });
const info = await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  gs.openLevelUp = () => {};
  gs.spawner.update = () => {};
  gs.player.stats.maxHp = gs.player.hp = 99999;
  const w = gs.weapons;
  for (const id of ['meteor', 'trail', 'guard']) { w.add(id); while (w.levelOf(id) < 5) w.levelUp(id); }
  w.owned.get('laser').update = () => {};
  for (let k = 0; k < 22; k++) { const a = k * 0.29; const r = 150 + (k % 5) * 50; const e = gs.enemies.spawn(k % 3 ? 'slime' : 'bat', Math.cos(a) * r, Math.sin(a) * r * 1.3, 40); e.speed = 0; }
  // 移动画出毒沼
  gs.inputCtl.getDirection = () => ({ x: Math.cos(gs.run.time * 1.5), y: Math.sin(gs.run.time * 1.5) });
  for (let i = 0; i < 70; i++) gs.update(0, 33);
  gs.inputCtl.getDirection = () => ({ x: 0, y: 0 });
  // 冻住几只、点燃几只
  const L = gs.enemies.list;
  for (let i = 0; i < 4 && i < L.length; i++) gs.combat.status.freeze(L[i], 5);
  for (let i = 4; i < 10 && i < L.length; i++) { gs.combat.status.burnStack(L[i], 1, 5, 5); L[i].burnStacks = 5; L[i].burnTime = 5; }
  gs.combat.emitters.forEach((em) => em.killAll());
  return { quakes: w.owned.get('guard').quakeCount || 0, enemies: L.length };
});
await page.waitForTimeout(2200);
await page.screenshot({ path: 'vis4.png' });
console.log(JSON.stringify({ info, errs }));
await browser.close();
