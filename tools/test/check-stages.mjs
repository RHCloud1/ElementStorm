// 关卡制 + 新怪行为 + 本地存档 / 继续游戏 回归与截图（P3）。
// 用法（测试服务器）：node check-stages.mjs [url] [outDir]
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const context = await browser.newContext({ viewport: { width: 405, height: 720 } });
let page = await context.newPage();
const errs = [];
const hook = (p) => p.on('pageerror', (e) => errs.push(String(e.stack || e)));
hook(page);
await page.goto(url);
await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
await page.evaluate(() => { localStorage.removeItem('es.save'); });
await page.reload();
await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/stage-menu.png` });
const R = {};

// 1) 每一关：地面贴图、刷出的怪种类、行为（远程弹 / 自爆 / 冲刺 / 瞬移）、元素环境
R.stages = [];
for (let n = 1; n <= 5; n++) {
  await page.evaluate((n) => { window.__ES.scene.getScene('Menu').scene.start('Game', { stage: n, main: 'laser' }); }, n);
  await page.waitForFunction((n) => { const g = window.__ES.scene.getScene('Game'); return g.sys.isActive() && g.stage?.n === n; }, n, { timeout: 20000 });
  const r = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    gs.openLevelUp = () => {}; gs.weapons.starter = null; // 测试：起始技能不能融合，这里放开以测试所有融合
    gs.player.stats.maxHp = gs.player.hp = 1e6;
    const seen = {};
    gs.run.time = 200; // 中段刷怪表
    for (let i = 0; i < 300; i++) {
      gs.update(0, 33);
      while (gs.xp.pending > 0) { gs.upgrades.apply(gs.upgrades.choices(3)[0]); gs.xp.pending--; }
      for (const e of gs.enemies.list) seen[e.typeId] = (seen[e.typeId] || 0) + 1;
    }
    // 元素环境：同一只怪分别吃 100 点各元素伤害
    gs.enemies.releaseAll();
    const e = gs.enemies.spawn('slime', gs.player.x + 300, gs.player.y, 100);
    const dmg = {};
    for (const el of ['fire', 'water', 'thunder', 'ice', 'wind', 'earth']) {
      const before = e.hp; e.wet = 0; e.burnTime = 0; e.frozen = 0; e.chill = 0; e.shock = 0;
      gs.combat.damage(e, 100, { fx: el, small: true });
      dmg[el] = Math.round(before - e.hp);
    }
    return { n: gs.stage.n, name: gs.stage.title, ground: gs.ground.texture.key, hpMul: gs.stage.hpMul, seen: Object.keys(seen), beh: { ...gs.behaviors.stats }, dmg, boss: gs.bosses.schedule.map((b) => b.id + '@' + b.at).join(',') };
  });
  R.stages.push(r);
  // 截图：正常推进几帧让画面有怪
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); for (let i = 0; i < 20; i++) gs.update(0, 33); gs.scene.pause(); });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/stage-${n}.png` });
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.scene.resume(); gs.scene.stop('Hud'); gs.scene.start('Menu'); });
  await page.waitForFunction(() => window.__ES.scene.getScene('Menu').sys.isActive(), null, { timeout: 20000 });
}

// 2) 行为细节：爆裂虫引信爆炸伤主角、冰狼蓄力冲刺、雷灵瞬移、毒蟾射击
await page.evaluate(() => { window.__ES.scene.getScene('Menu').scene.start('Game', { stage: 3, main: 'laser' }); });
await page.waitForFunction(() => window.__ES.scene.getScene('Game').sys.isActive() && window.__ES.scene.getScene('Game').stage?.n === 3, null, { timeout: 20000 });
R.behaviors = await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  gs.openLevelUp = () => {}; gs.spawner.update = () => {}; gs.bosses.update = () => {};
  gs.weapons.owned.get('laser').update = () => {};
  const p = gs.player;
  p.stats.maxHp = p.hp = 1000;
  const px = p.x, py = p.y;
  const res = {};
  gs.enemies.releaseAll();
  const ex = gs.enemies.spawn('exploder', px + 200, py, 1);
  let hp0 = p.hp, t = 0;
  while (!ex.dead && t < 6) { gs.update(0, 33); t += 0.033; p.invuln = 0; }
  res.exploder = { exploded: gs.behaviors.stats.explosions, after: +t.toFixed(1), playerHurt: Math.round(hp0 - p.hp) };
  // 冰狼
  gs.enemies.releaseAll();
  const w = gs.enemies.spawn('wolf', px + 300, py, 100);
  let maxSpeed = 0, windup = false; let last = { x: w.x, y: w.y };
  for (let i = 0; i < 150; i++) {
    gs.update(0, 33); p.invuln = 1;
    windup ||= w.bState === 1;
    maxSpeed = Math.max(maxSpeed, Math.hypot(w.x - last.x, w.y - last.y) / 0.033);
    last = { x: w.x, y: w.y };
  }
  res.wolf = { windup, dashes: gs.behaviors.stats.dashes, maxSpeed: Math.round(maxSpeed) };
  // 雷灵
  gs.enemies.releaseAll();
  const wi = gs.enemies.spawn('wisp', px + 500, py, 100);
  wi.bT = 0.05;
  for (let i = 0; i < 10; i++) gs.update(0, 33);
  res.wisp = { blinks: gs.behaviors.stats.blinks, dist: Math.round(Math.hypot(wi.x - p.x, wi.y - p.y)) };
  // 毒蟾
  gs.enemies.releaseAll();
  const td = gs.enemies.spawn('toad', px + 280, py, 100); td.bT = 0.05;
  const shots0 = gs.behaviors.stats.shots; hp0 = p.hp;
  for (let i = 0; i < 90; i++) { gs.update(0, 33); p.invuln = 0; }
  res.toad = { shots: gs.behaviors.stats.shots - shots0, dist: Math.round(Math.hypot(td.x - p.x, td.y - p.y)), playerHurt: Math.round(hp0 - p.hp) };
  return res;
});
await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.scene.stop('Hud'); gs.scene.start('Menu'); });
await page.waitForFunction(() => window.__ES.scene.getScene('Menu').sys.isActive(), null, { timeout: 20000 });

// 3) 通关：第 1 关打死关底 Boss → 通关结算、解锁第 2 关、发通关金币（首通 ×2）
await page.evaluate(() => window.__ES.scene.getScene('Menu').startStage(1, true));
await page.waitForFunction(() => window.__ES.scene.getScene('Game').sys.isActive(), null, { timeout: 20000 });
R.clear = await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  gs.openLevelUp = () => {};
  gs.player.stats.maxHp = gs.player.hp = 1e6;
  const g0 = JSON.parse(localStorage.getItem('es.save') || '{}').gold ?? null;
  gs.run.time = gs.bosses.nextBossAt - 0.5;
  for (let i = 0; i < 30; i++) gs.update(0, 33);
  const b = gs.bosses.boss;
  if (!b) return { error: 'no boss' };
  const mob = gs.enemies.spawn('slime', gs.player.x + 300, gs.player.y + 300, 1e6); mob.speed = 0;
  gs.combat.damage(b, b.hp + 1, {});
  gs.update(0, 33);
  const held = { sweep: gs.run.sweep, victory: gs.run.victory, left: gs.enemies.count > 0 }; // 首领死了还有怪：不通关（ES-SWEEP-01）
  while (gs.enemies.count > 0) { const e = gs.enemies.list.find((x) => !x.dead); gs.combat.damage(e, e.hp + 1, {}); }
  gs.update(0, 33);
  const save = JSON.parse(localStorage.getItem('es.save'));
  return { held, victory: gs.run.victory, over: gs.run.over, unlocked: save.unlocked, best1: save.best[1], reward: gs.reward, run: save.run };
});
await page.waitForTimeout(1500);
await page.screenshot({ path: `${out}/stage-clear.png` });
R.unlockLine = await page.evaluate(() => { const t = window.__ES.scene.getScene('GameOver').unlockText; if (!t) return null; const b = t.getBounds(); return { text: t.text, x0: Math.round(b.x), x1: Math.round(b.right) }; });
if (!R.unlockLine || !R.unlockLine.text.includes('技能') || R.unlockLine.x0 < 20 || R.unlockLine.x1 > 700) errs.push('ASSERT: 首通解锁那行写全、不出屏 ' + JSON.stringify(R.unlockLine));

// 3b) 主武器：通关第 1 关解锁虚空 → 主菜单"主武器"→ 装备虚空 → 选关直接用虚空开局
R.mains = await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  const unlocks = gs.reward?.unlocks;
  gs.scene.stop('GameOver'); gs.scene.stop('Hud'); gs.scene.start('Menu');
  return { unlocks };
});
await page.waitForFunction(() => window.__ES.scene.getScene('Menu').sys.isActive(), null, { timeout: 20000 });
await page.evaluate(() => { window.__ES.scene.getScene('Menu').scene.start('WeaponSelect'); });
await page.waitForFunction(() => window.__ES.scene.getScene('WeaponSelect').sys.isActive(), null, { timeout: 20000 });
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/stage-mains.png` });
await page.evaluate(() => window.__ES.scene.getScene('WeaponSelect').pick('voidorb'));
await page.waitForFunction(() => window.__ES.scene.getScene('Menu').sys.isActive(), null, { timeout: 20000 });
await page.waitForTimeout(600);
await page.screenshot({ path: `${out}/stage-menu-void.png` });
await page.evaluate(() => window.__ES.scene.getScene('Menu').startStage(1, true));
await page.waitForFunction(() => window.__ES.scene.getScene('Game').sys.isActive(), null, { timeout: 20000 });
R.mains.started = await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); return { main: gs.mainWeapon, has: [...gs.weapons.owned.keys()] }; });

// 4) 继续游戏：第 2 关打一会（带技能 / 融合 / 被动）→ 存快照 → 刷新页面 → 主菜单"继续" → 恢复
await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.scene.stop('GameOver'); gs.scene.stop('Hud'); gs.scene.start('Game', { stage: 2, main: 'laser' }); });
await page.waitForFunction(() => window.__ES.scene.getScene('Game').sys.isActive() && window.__ES.scene.getScene('Game').stage?.n === 2, null, { timeout: 20000 });
const before = await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  gs.openLevelUp = () => {};
  gs.player.stats.maxHp = gs.player.hp = 1e6;
  const w = gs.weapons;
  for (const id of ['flame', 'chain', 'trail']) { w.add(id); while (w.levelOf(id) < 5) w.levelUp(id); }
  const c = []; gs.upgrades.fusionChoices(c);
  gs.upgrades.apply(c.find((x) => x.fusion.result === 'toxnet'));
  gs.upgrades.apply({ kind: 'passive', id: 'power' });
  gs.upgrades.apply({ kind: 'passive', id: 'power' });
  gs.run.time = 123; gs.run.kills = 456; gs.run.level = 17;
  for (let i = 0; i < 160; i++) gs.update(0, 33); // 跨过一次快照（每 5 秒）
  const pas = [...gs.upgrades.passives];
  return { weapons: [...w.owned.keys()].sort(), consumed: [...w.consumed].sort(), time: Math.floor(gs.run.time), kills: gs.run.kills, level: gs.run.level, passives: pas };
});
await page.evaluate(() => { try { window.__ES.scene.getScene('Game').scene.pause(); } catch (e) {} });
await page.waitForTimeout(2500); // 存档延迟写盘 2 秒
page.close();
page = await context.newPage();
hook(page);
await page.goto(url);
await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/stage-menu-continue.png` });
const hasRun = await page.evaluate(() => !!JSON.parse(localStorage.getItem('es.save')).run);
await page.evaluate(() => window.__ES.scene.getScene('Menu').continueRun());
await page.waitForFunction(() => window.__ES.scene.getScene('Game').sys.isActive(), null, { timeout: 20000 });
const after = await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  const w = gs.weapons;
  return { stage: gs.stage.n, weapons: [...w.owned.keys()].sort(), consumed: [...w.consumed].sort(), time: Math.floor(gs.run.time), kills: gs.run.kills, level: gs.run.level, passives: [...gs.upgrades.passives], toxnetLocked: !!w.owned.get('toxnet')?.locked };
});
R.resume = { hasRun, before, after };
await page.waitForTimeout(1200);
await page.screenshot({ path: `${out}/stage-resumed.png` });
R.errors = errs; // ci.sh 按 errors 判定
console.log(JSON.stringify(R, null, 1));
await browser.close();
