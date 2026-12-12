// 金币 / 一键清场 / 复活 + 激光挑血厚目标 + 疾风射线 + 烈焰喷射 回归与截图。用法：node check-economy.mjs [url] [outDir]
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
await page.goto(url);
await page.waitForFunction(() => window.__ES?.scene.getScene('WeaponSelect')?.sys.isActive(), null, { timeout: 20000 });
await page.evaluate(() => window.__ES.scene.getScene('WeaponSelect').pick('laser'));
await page.waitForFunction(() => window.__ES?.scene.getScene('Game')?.sys.isActive(), null, { timeout: 20000 });
const R = {};

// 1) 激光：范围内挑血最多的
R.laserTarget = await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  gs.openLevelUp = () => {}; gs.spawner.update = () => {}; gs.bosses.update = () => {};
  gs.player.stats.maxHp = gs.player.hp = 1e6;
  gs.enemies.releaseAll();
  const px = gs.player.x, py = gs.player.y;
  const weak = gs.enemies.spawn('slime', px + 80, py, 1); weak.speed = 0;
  const tough = gs.enemies.spawn('slime', px - 220, py, 20); tough.speed = 0;
  for (let i = 0; i < 6; i++) gs.update(0, 33);
  const b = gs.weapons.owned.get('laser').beams[0];
  return { lockedTough: b.target === tough, toughHurt: tough.hp < tough.maxHp, weakHp: weak.hp === weak.maxHp };
});

// 2) 疾风射线：击飞 + 吹远；融合射程 ≥ ×1.3
R.gale = await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  gs.enemies.releaseAll();
  const w = gs.weapons;
  w.add('tornado'); while (w.levelOf('tornado') < 5) w.levelUp('tornado');
  const c = []; gs.upgrades.fusionChoices(c);
  gs.upgrades.apply(c.find((x) => x.id === 'laser' && x.material === 'tornado'));
  const L = w.owned.get('laser');
  const px = gs.player.x, py = gs.player.y;
  const list = [];
  for (let k = 0; k < 4; k++) { const e = gs.enemies.spawn('slime', px, py - 120 - k * 60, 30); e.speed = 0; list.push(e); }
  const y0 = list.map((e) => e.y);
  gs.combat.status.knockupCount = 0;
  for (let i = 0; i < 45; i++) gs.update(0, 33);
  return { name: L.fusion.name, knockups: gs.combat.status.knockupCount, pushed: list.map((e, i) => Math.round(y0[i] - e.y)), rangeMul: +(L.range / (L.stats.range * gs.player.stats.areaMul)).toFixed(2) };
});

// 3) 烈焰喷射：朝敌群转向、扇形内受伤
R.flame = await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  const w = gs.weapons;
  for (const inst of w.owned.values()) inst.destroy();
  w.owned.clear(); w.consumed.clear();
  gs.enemies.releaseAll();
  w.add('flame'); while (w.levelOf('flame') < 5) w.levelUp('flame');
  const f = w.owned.get('flame');
  const px = gs.player.x, py = gs.player.y;
  const group = []; for (let k = 0; k < 8; k++) { const e = gs.enemies.spawn('slime', px + 120 + (k % 4) * 30, py + 60 + Math.floor(k / 4) * 30, 20); e.speed = 0; group.push(e); }
  const lone = gs.enemies.spawn('slime', px - 150, py - 40, 20); lone.speed = 0;
  for (let i = 0; i < 40; i++) gs.update(0, 33);
  const deg = Math.round((f.angle * 180) / Math.PI);
  return { angleDeg: deg, groupHurt: group.filter((e) => e.dead || e.hp < e.maxHp).length, loneHurt: lone.hp < lone.maxHp, burning: group.filter((e) => !e.dead && e.burnTime > 0).length };
});
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/flame.png` });

// 4) 金币：清场、掉落拾取、复活
R.economy = await page.evaluate(async () => {
  const { Save } = await import('./src/systems/save.js');
  const gs = window.__ES.scene.getScene('Game');
  const g0 = Save.gold;
  gs.enemies.releaseAll();
  const px = gs.player.x, py = gs.player.y;
  for (let k = 0; k < 20; k++) gs.enemies.spawn('slime', px + Math.cos(k) * 250, py + Math.sin(k) * 250, 50);
  const ok1 = gs.clearScreen();
  const alive = gs.enemies.list.filter((e) => !e.dead).length;
  const ok2 = gs.clearScreen(); // 冷却中
  const g1 = Save.gold;
  // 精英掉金币并拾取
  gs.bosses.spawnElite();
  const el = gs.enemies.list.find((e) => e.elite);
  el.x = px + 50; el.y = py;
  gs.combat.kill(el);
  const coins = gs.coins.pool.size;
  for (let i = 0; i < 40; i++) gs.update(0, 33);
  const g2 = Save.gold;
  // 死亡 → 复活
  gs.run.clearCd = 0;
  gs.player.invuln = 0; gs.player.shieldT = 0;
  gs.player.takeDamage(1e9);
  return { g0, ok1, alive, ok2, g1, coins, g2, runGold: gs.run.gold };
});
await page.waitForFunction(() => window.__ES.scene.getScene('GameOver')?.sys.isActive(), null, { timeout: 30000 });
await page.waitForTimeout(600);
await page.screenshot({ path: `${out}/gameover-revive.png` });
R.revive = await page.evaluate(async () => {
  const { Save } = await import('./src/systems/save.js');
  const gs = window.__ES.scene.getScene('Game');
  const before = Save.gold;
  const ok = gs.revive();
  return { ok, alive: gs.player.alive, hp: gs.player.hp === gs.player.stats.maxHp, over: gs.run.over, spent: before - Save.gold, nextCost: gs.reviveCost };
});
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/hud-gold.png` });
// 5) 漩涡：生成在前方、被吸的怪不造成碰撞伤害、结束时抛远
R.vortex = await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  gs.run.over = false;
  const w = gs.weapons;
  for (const inst of w.owned.values()) inst.destroy();
  w.owned.clear(); w.consumed.clear();
  gs.enemies.releaseAll();
  for (const id of ['tornado', 'nova']) { w.add(id); while (w.levelOf(id) < 5) w.levelUp(id); }
  const c = []; gs.upgrades.fusionChoices(c);
  gs.upgrades.apply(c.find((x) => x.id === 'tornado' && x.material === 'nova'));
  const p = gs.player; p.stats.maxHp = p.hp = 1e6; p.invuln = 0; p.shieldT = 0;
  const px = p.x, py = p.y;
  const list = [];
  for (let k = 0; k < 14; k++) { const e = gs.enemies.spawn('slime', px + 150 + Math.cos(k) * 140, py + Math.sin(k) * 140, 200); e.speed = 0; list.push(e); }
  const T = w.owned.get('tornado');
  T.timer = 0;
  const hp0 = p.hp;
  let minD = 1e9, harmless = 0, firstSpawnD = null;
  for (let i = 0; i < 160; i++) {
    gs.update(0, 33);
    if (firstSpawnD === null && T.pool.size > 0) { const t = T.pool.active[0]; firstSpawnD = Math.round(Math.hypot(t.x - px, t.y - py)); }
    for (const e of list) if (!e.dead) { minD = Math.min(minD, Math.hypot(e.x - p.x, e.y - p.y)); if (e.harmlessT > 0) harmless++; }
  }
  const alive = list.filter((e) => !e.dead);
  const avgD = Math.round(alive.reduce((a, e) => a + Math.hypot(e.x - p.x, e.y - p.y), 0) / Math.max(1, alive.length));
  return { name: T.fusion.name, firstSpawnD, minDist: Math.round(minD), harmlessFrames: harmless, avgDistAfter: avgD, hpLost: Math.round(hp0 - p.hp) };
});
R.errs = errs;
console.log(JSON.stringify(R, null, 1));
await browser.close();
