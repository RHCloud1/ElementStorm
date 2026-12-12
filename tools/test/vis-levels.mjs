// 技能等级底色截图：HUD 技能栏（Lv1～5 白 绿 蓝 紫 橙、融合红）+ 升级卡片。用法：node vis-levels.mjs [url] [outDir]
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
  const lv = { aura: 1, nova: 2, tornado: 3, trail: 4, guard: 5, chain: 5, orbit: 5 };
  for (const [id, n] of Object.entries(lv)) { w.add(id); while (w.levelOf(id) < n) w.levelUp(id); }
  const c = []; gs.upgrades.fusionChoices(c);
  const f = c.find((x) => x.id === 'chain' && x.material === 'orbit');
  gs.upgrades.apply(f);
});
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/levels-hud.png` });
await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  const mk = (level, isNew, name, color, icon) => ({ kind: 'weapon', id: 'x', level, isNew, name, desc: `测试：Lv${level}`, color, icon });
  const cards = [
    mk(1, true, '旋风', 0x3ee07a, '风'),
    mk(2, false, '潮汐环', 0x3a86ff, '水'),
    mk(4, false, '连锁闪电', 0x6a5cff, '电'),
    mk(5, false, '毒沼路径', 0x6aa61c, '毒'),
    { kind: 'fusion', id: 'laser', material: 'guard', level: 0, name: '岩爆射线', desc: '测试：融合红色', color: 0xc98a3d, icon: '土' },
  ];
  gs.scene.pause();
  gs.scene.launch('LevelUp', { choices: cards, level: 12, onPick: () => {} });
});
await page.waitForTimeout(1200);
await page.screenshot({ path: `${out}/levels-cards.png` });
console.log(JSON.stringify({ errs }));
await browser.close();
