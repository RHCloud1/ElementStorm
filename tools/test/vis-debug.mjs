// 测试技能面板 + 用面板直接合成的组合技截图（毒冰棱 / 裂地光束 / 蚀骨射线）。用法：node vis-debug.mjs [url] [outDir]
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
await page.goto(url);
await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
await page.evaluate(() => window.__ES.scene.getScene('Menu').startStage(1, true, 'guard'));
await page.waitForFunction(() => window.__ES.scene.getScene('Game').sys.isActive(), null, { timeout: 20000 });
await page.waitForTimeout(4500);
await page.evaluate(() => { window.__ES.scene.getScene('Hud').openDebug(); });
await page.waitForFunction(() => window.__ES.scene.getScene('Debug').sys.isActive(), null, { timeout: 10000 });
await page.waitForTimeout(800);
const R = { shots: [] };
// 觉醒版：点一下学会（满级 + 两档觉醒、锁定）、清空后还能从第一行加回来
R.awakened = await page.evaluate(async () => {
  const { MAIN_WEAPONS } = await import('./src/config/mains.js');
  const dbg = window.__ES.scene.getScene('Debug');
  const w = window.__ES.scene.getScene('Game').weapons;
  dbg.clearAll();
  const afterClear = w.owned.size;
  dbg.toggleAwakened(MAIN_WEAPONS.find((m) => m.id === 'flame'));
  dbg.toggleAwakened(MAIN_WEAPONS.find((m) => m.id === 'laser'));
  dbg.draw();
  const f = w.owned.get('flame');
  return { afterClear, owned: [...w.owned.keys()], flameAwaken: f.awaken, flameLocked: f.locked, twin: f.mod('twinCone', false) };
});
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/debug-panel.png` });
for (const name of ['毒冰棱', '磐石射线', '蚀骨射线', '真空射线', '极光旋刃']) {
  const r = await page.evaluate((name) => {
    const dbg = window.__ES.scene.getScene('Debug');
    const gs = window.__ES.scene.getScene('Game');
    dbg.clearAll();
    const { PAIRS } = window.__pairs || {};
    return name;
  }, name);
  const info = await page.evaluate(async (name) => {
    const { PAIRS } = await import('./src/config/fusions.js');
    const dbg = window.__ES.scene.getScene('Debug');
    const gs = window.__ES.scene.getScene('Game');
    const p = PAIRS.find((x) => x.name === name);
    dbg.makePair(p);
    dbg.draw();
    gs.openLevelUp = () => {}; gs.spawner.update = () => {}; gs.bosses.update = () => {};
    gs.player.stats.maxHp = gs.player.hp = 1e6;
    gs.enemies.releaseAll();
    const px = gs.player.x, py = gs.player.y;
    for (let k = 0; k < 26; k++) { const a = Math.random() * 6.28, r = 60 + Math.random() * 260; const e = gs.enemies.spawn('slime', px + Math.cos(a) * r, py + Math.sin(a) * r, 40); e.speed = 0; }
    for (let i = 0; i < 40; i++) gs.update(0, 33);
    const L = gs.enemies.list;
    const owned = [...gs.weapons.owned.entries()].map(([id, w]) => id + (w.fusion ? ':' + w.fusion.name : ''));
    return { name, owned, hurt: L.filter((e) => e.hp < e.maxHp).length, poisoned: L.filter((e) => e.poison > 0).length, stunned: L.filter((e) => e.stun > 0).length };
  }, name);
  R.shots.push(info);
  await page.waitForTimeout(400);
  await page.evaluate(() => { const d = window.__ES.scene.getScene('Debug'); d.scene.setVisible(false); });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/debug-${R.shots.length}.png` });
  await page.evaluate(() => { const d = window.__ES.scene.getScene('Debug'); d.scene.setVisible(true); });
}
R.errs = errs;
console.log(JSON.stringify(R));
await browser.close();
