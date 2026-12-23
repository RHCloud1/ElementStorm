// 12-13 一批改动的回归：土系震地收紧 + 击退随距离衰减、测试技能面板第二版（筛选 / 不冲突）、电觉醒（普通闪电 + 天雷）、
// 4 个新 Boss（技能 / 狂暴）、新关卡 6 / 7、测试面板独立实例的存档恢复。
// 用法（测试服务器 /opt/elementstorm-test）：node check-1213.mjs [url] [outDir] → 打印 JSON，截图写到 outDir。约 2 分钟。
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
await page.goto(url);
await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
await page.evaluate(() => { window.__ES.scene.getScene('Menu').startStage(1, true, 'guard'); });
await page.waitForFunction(() => window.__ES?.scene.getScene('Game')?.sys.isActive(), null, { timeout: 20000 });

const report = {};
try {

// 1) 土：岩盾满级震地半径、贴身 / 中间 / 边缘的击退距离（应该近的远、远的近）
report.earth = await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  gs.openLevelUp = () => {};
  gs.spawner.update = () => {};
  gs.bosses.update = () => {};
  gs.player.stats.maxHp = gs.player.hp = 99999;
  gs.enemies.releaseAll();
  const w = gs.weapons;
  for (const inst of w.owned.values()) inst.destroy();
  w.owned.clear();
  w.add('guard');
  const g = w.owned.get('guard');
  g.level = 5;
  const px = gs.player.x, py = gs.player.y;
  const res = { radii: [0, 1, 2].map((i) => Math.round(g.radiusOf(i))) };
  const dists = [25, 55, 80];
  const es = dists.map((d, i) => {
    const a = (i / dists.length) * Math.PI * 2;
    const e = gs.enemies.spawn('slime', px + Math.cos(a) * d, py + Math.sin(a) * d, 1000);
    e.speed = 0; e.ccMul = 1; e.d0 = d;
    return e;
  });
  g.pulseT = 0;
  for (let i = 0; i < 40; i++) gs.update(0, 33); // 1.3 秒：三段都震完、击退衰减完
  res.pushed = es.map((e) => ({ from: e.d0, to: Math.round(Math.hypot(e.x - px, e.y - py)), moved: Math.round(Math.hypot(e.x - px, e.y - py) - e.d0) }));
  gs.enemies.releaseAll();
  return res;
});

// 2) 测试面板第二版：筛选高亮、组合技不冲突同时存在、再点移除
await page.evaluate(() => { window.__ES.scene.getScene('Hud').openDebug(); });
await page.waitForTimeout(600);
// PAIRS 从页面模块里拿（用 import 动态加载）
report.debug = await page.evaluate(async () => {
  const { PAIRS } = await import('./src/config/fusions.js');
  const { MAIN_WEAPONS } = await import('./src/config/mains.js');
  const dbg = window.__ES.scene.getScene('Debug');
  const gs = window.__ES.scene.getScene('Game');
  const w = gs.weapons;
  const res = {};
  dbg.clearAll();
  dbg.sel = [];
  dbg.toggleFilter('wind');
  res.oneSel = [...dbg.sel];
  res.oneLitPairs = PAIRS.filter((p) => !p.reserved && dbg.litPair(p)).map((p) => p.name).length;
  res.oneLitSkill = dbg.litSkill('wind');
  dbg.toggleFilter('fire');
  res.twoLit = PAIRS.filter((p) => !p.reserved && dbg.litPair(p)).map((p) => p.name);
  dbg.toggleFilter('ice'); // 第三个顶掉最早的
  res.afterThird = [...dbg.sel];
  dbg.sel = [];
  dbg.draw();
  // 不冲突：旋风 + 火焰旋风 + 雷暴旋风 + 暴风雨 + 沙尘暴 同时存在（12-14：漩涡换成暴风雨）
  dbg.toggleSkill('tornado');
  for (const n of ['火焰旋风', '雷暴旋风', '暴风雨', '沙尘暴', '炎链']) dbg.togglePair(PAIRS.find((p) => p.name === n));
  dbg.toggleSkill('chain'); // 炎链之后再拿普通连锁闪电
  dbg.toggleAwakened(MAIN_WEAPONS.find((m) => m.id === 'chain')); // 觉醒版也同时存在
  res.keys = [...w.owned.keys()];
  res.names = [...w.owned.values()].map((i) => (i.fusion ? i.fusion.name : i.def.name) + (i.awaken ? '·觉醒' : ''));
  // 元素技能没有被消耗
  res.consumed = [...w.consumed];
  dbg.draw();
  return res;
});
await page.screenshot({ path: `${out}/dbg-filter-none.png` });
await page.evaluate(() => { const d = window.__ES.scene.getScene('Debug'); d.toggleFilter('wind'); d.draw(); });
await page.waitForTimeout(200);
await page.screenshot({ path: `${out}/dbg-filter-wind.png` });
await page.evaluate(() => { const d = window.__ES.scene.getScene('Debug'); d.toggleFilter('fire'); d.draw(); });
await page.waitForTimeout(200);
await page.screenshot({ path: `${out}/dbg-filter-wind-fire.png` });
// 跑 4 秒（全部同时生效）+ 存档 / 恢复（独立实例按原来的键恢复）+ 再点移除
report.debugRun = await page.evaluate(async () => {
  const { PAIRS } = await import('./src/config/fusions.js');
  const { snapshot, restore } = await import('./src/systems/run-save.js');
  const dbg = window.__ES.scene.getScene('Debug');
  dbg.sel = [];
  dbg.scene.stop();
  const gs = window.__ES.scene.getScene('Game');
  gs.scene.resume();
  gs.spawner.update = () => {};
  const px = gs.player.x, py = gs.player.y;
  for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; const e = gs.enemies.spawn('slime', px + Math.cos(a) * 200, py + Math.sin(a) * 200, 5); }
  for (let i = 0; i < 120; i++) gs.update(0, 33);
  const w = gs.weapons;
  const before = [...w.owned.keys()];
  const snap = JSON.parse(JSON.stringify(snapshot(gs)));
  restore(gs, snap);
  const after = [...w.owned.keys()];
  const fused = [...w.owned.values()].filter((i) => i.fusion).map((i) => i.fusion.name);
  for (let i = 0; i < 30; i++) gs.update(0, 33);
  // 再点移除
  dbg.togglePair(PAIRS.find((p) => p.name === '火焰旋风'));
  const removed = !dbg.hasPair(PAIRS.find((p) => p.name === '火焰旋风'));
  return { sameKeys: JSON.stringify(before) === JSON.stringify(after), after, fused, removed, kills: gs.run.kills };
});

// 3) 电觉醒：普通连锁闪电照常放 + 每次放完随即天雷
report.thunder = await page.evaluate(async () => {
  const { MAIN_WEAPONS } = await import('./src/config/mains.js');
  const gs = window.__ES.scene.getScene('Game');
  const dbg = window.__ES.scene.getScene('Debug');
  dbg.clearAll();
  gs.enemies.releaseAll();
  dbg.toggleAwakened(MAIN_WEAPONS.find((m) => m.id === 'chain'));
  const inst = gs.weapons.owned.get('awk:chain');
  let casts = 0;
  const f = inst.fire.bind(inst);
  inst.fire = () => { const r = f(); if (r) casts++; return r; };
  const px = gs.player.x, py = gs.player.y;
  for (let i = 0; i < 16; i++) { const e = gs.enemies.spawn('slime', px + (Math.random() - 0.5) * 500, py + (Math.random() - 0.5) * 700, 50); e.speed = 0; }
  inst.skyCount = 0;
  for (let i = 0; i < 90; i++) gs.update(0, 33); // 3 秒
  return { casts, sky: inst.skyCount, perCast: inst.mod('skyPerCast', 0), bg: inst.mod('skyStrike', 0) };
});
await page.screenshot({ path: `${out}/thunder-awaken.png` });

// 4) 新 Boss：技能（6 秒）、打到半血触发狂暴（再 4 秒）、抗性 / 弱点
for (const id of ['frostwitch', 'stormlord', 'broodmother', 'voideye']) {
  report[id] = await page.evaluate((id) => {
    const gs = window.__ES.scene.getScene('Game');
    const dbg = window.__ES.scene.getScene('Debug');
    dbg.clearAll();
    gs.weapons.add('laser');
    gs.enemies.releaseAll();
    const bd = gs.bosses;
    bd.boss = null;
    bd.clearAttacks();
    bd.schedule = null;
    bd.update = Object.getPrototypeOf(bd).update.bind(bd);
    bd.eliteT = 999;
    gs.player.stats.maxHp = gs.player.hp = 99999;
    gs.player.invuln = 0;
    bd.spawnBoss(id);
    const b = bd.boss;
    b.x = gs.player.x + 40; b.y = gs.player.y - 300;
    const hp0 = b.hp;
    const dmg = {};
    for (const el of ['fire', 'ice', 'thunder', 'earth', 'poison', 'void', 'light']) {
      const before = b.hp;
      b.wet = 0; b.burnTime = 0; b.frozen = 0; b.shock = 0;
      gs.combat.damage(b, 100, { fx: el, small: true });
      dmg[el] = Math.round(before - b.hp);
    }
    b.hp = hp0;
    const p0 = { x: gs.player.x, y: gs.player.y };
    let maxShots = 0, maxSlams = 0, maxPools = 0, minPlayerDist = 1e9;
    let slowSeen = false;
    for (let i = 0; i < 300; i++) { // 10 秒
      gs.player.invuln = 0;
      gs.update(0, 33);
      if (i === 180) b.hp = b.maxHp * 0.45; // 6 秒后打到半血以下 → 狂暴
      else if (i < 180) b.hp = hp0;
      maxShots = Math.max(maxShots, bd.shots.filter((s) => s.life > 0).length);
      maxSlams = Math.max(maxSlams, bd.slams.filter((s) => s.t >= 0).length);
      maxPools = Math.max(maxPools, bd.pools.filter((p) => p.life > 0).length);
      if (gs.player.slowT > 0) slowSeen = true;
      minPlayerDist = Math.min(minPlayerDist, Math.hypot(b.x - gs.player.x, b.y - gs.player.y));
    }
    const hud = window.__ES.scene.getScene('Hud');
    return {
      name: bd.bossName, dmg, stats: { ...bd.stats }, enraged: bd.enraged, maxShots, maxSlams, maxPools, slowSeen,
      playerMoved: Math.round(Math.hypot(gs.player.x - p0.x, gs.player.y - p0.y)), minPlayerDist: Math.round(minPlayerDist),
      summoned: gs.enemies.list.filter((e) => !e.boss).map((e) => e.def.name).filter((v, i, a) => a.indexOf(v) === i),
    };
  }, id);
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); for (let i = 0; i < 20; i++) gs.update(0, 33); });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/boss-${id}.png` });
}

// 5) 新关卡 6 / 7：地面、刷怪种类、关底 Boss、元素环境
for (const n of [6, 7]) {
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.run.over = true; gs.scene.stop('Hud'); gs.scene.stop('Debug'); gs.scene.start('Menu'); });
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
  await page.evaluate((n) => { window.__ES.scene.getScene('Menu').startStage(n, true, 'laser'); }, n);
  await page.waitForFunction((n) => { const g = window.__ES?.scene.getScene('Game'); return g?.sys.isActive() && g.stage?.n === n && g.player; }, n, { timeout: 20000 });
  report['stage' + n] = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    gs.openLevelUp = () => {};
    gs.player.stats.maxHp = gs.player.hp = 99999;
    gs.bosses.update = () => {};
    gs.run.time = 300;
    const seen = {};
    for (let i = 0; i < 300; i++) {
      gs.update(0, 33);
      for (const e of gs.enemies.list) seen[e.def.name] = (seen[e.def.name] || 0) + 1;
    }
    const st = gs.stage;
    return {
      title: st.title, ground: gs.textures.exists(st.ground) ? st.ground : 'MISSING ' + st.ground, bias: st.elementBias, hpMul: st.hpMul, duration: st.duration,
      final: st.bosses[st.bosses.length - 1].id, seen: Object.keys(seen), enemies: gs.enemies.list.length,
    };
  });
  await page.screenshot({ path: `${out}/stage${n}.png` });
}

// 6) 关卡列表第二页（第 8～14 关）
await page.evaluate(async () => {
  const { Save } = await import('./src/systems/save.js');
  Save.data.unlocked = 8; Save.data.run = null;
  const gs = window.__ES.scene.getScene('Game'); gs.run.over = true; gs.scene.stop('Hud'); gs.scene.start('Menu', { view: 'stages' });
});
await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive() && window.__ES.scene.getScene('Menu').view === 'stages', null, { timeout: 20000 });
await page.evaluate(() => { const m = window.__ES.scene.getScene('Menu'); m.page = 1; m.drawPage(); });
await page.waitForTimeout(900);
await page.screenshot({ path: `${out}/menu-page2.png` });
report.menu = await page.evaluate(() => { const m = window.__ES.scene.getScene('Menu'); return { maxPage: m.maxPage, cards: m.cards.length }; });

} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}

// 断言：关键行为不对就记成错误（CI 据此判定失败）
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const E = report.earth;
A(E && E.radii[2] <= 170, `岩盾满级第三段半径应 ≤ 170（12-13 从 262 缩小；12-24 基础放大到 110 / 138 / 165），实际 ${E && E.radii}`);
A(E && E.pushed[0].moved > E.pushed[2].moved, `贴身的应该比边缘的震得远：${JSON.stringify(E && E.pushed)}`);
const D = report.debug;
A(D && D.oneLitPairs === 8 && D.oneLitSkill, `选一个元素应高亮 8 个组合 + 元素技能：${D && D.oneLitPairs}`);
A(D && D.twoLit.length === 1 && D.twoLit[0] === '火焰旋风', `风 + 火应只高亮火焰旋风：${D && D.twoLit}`);
A(D && D.afterThird.join() === 'fire,ice', `第三个元素应顶掉最早的：${D && D.afterThird}`);
A(D && D.keys.length === 8 && D.consumed.length === 0, `技能应全部同时存在且不消耗：${D && D.keys}`);
const R = report.debugRun;
A(R && R.sameKeys && R.removed, `存档恢复后键应一致、再点应移除：${JSON.stringify(R)}`);
const T = report.thunder;
A(T && T.casts > 0 && T.sky >= T.casts * 3 - 3, `天雷觉醒应照常放连锁闪电且每次 3 道天雷：${JSON.stringify(T)}`);
for (const id of ['frostwitch', 'stormlord', 'broodmother', 'voideye']) {
  const b = report[id];
  A(b && b.enraged, `${id} 半血后应狂暴`);
  A(b && Object.values(b.dmg).some((v) => v !== 100), `${id} 应有元素抗性 / 弱点`);
}
A(report.frostwitch && report.frostwitch.slowSeen && report.frostwitch.stats.rings > 0, '霜冠女巫应放寒冰弹（减速）');
A(report.stormlord && report.stormlord.stats.bolts > 0 && report.stormlord.stats.blinks > 0, '雷霆君主应放天雷和瞬移');
A(report.broodmother && report.broodmother.maxPools > 0, '腐沼毒母应放毒池');
A(report.voideye && report.voideye.stats.pulls > 0 && report.voideye.stats.rings > 0, '虚空之眼应放引力和螺旋弹');
A(report.stage6 && report.stage6.ground === 'ground_blight' && report.stage6.seen.includes('毒蛛') && report.stage6.final === 'broodmother', '第 6 关');
A(report.stage7 && report.stage7.ground === 'ground_abyss' && report.stage7.seen.includes('暗影') && report.stage7.final === 'voideye', '第 7 关');
A(report.menu && report.menu.maxPage >= 1, '关卡列表应有第二页');

report.errors = errs;
console.log(JSON.stringify(report, null, 1));
await browser.close();
