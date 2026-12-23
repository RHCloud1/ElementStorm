// 灼热射线扇形火焰 + 疾风射线（真空效果 + 学过的元素挂到目标）+ 沙尘暴（致盲）+ 连锁闪电冷却 回归与截图。
// 用法（测试服务器）：node check-round.mjs [url] [outDir]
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
await page.waitForFunction(() => window.__ES?.scene.getScene('Game')?.sys.isActive(), null, { timeout: 20000 });
const R = {};

// 公共：只留激光，把某元素技能满级后与激光融合
await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  gs.openLevelUp = () => {}; gs.weapons.starter = null; // 测试：起始技能不能融合，这里放开以测试所有融合 gs.spawner.update = () => {}; gs.bosses.update = () => {};
  gs.bosses.schedule = null; // 测试里打死的 Boss 不算关底（否则会直接通关结束）
  gs.player.stats.maxHp = gs.player.hp = 1e6;
  window.__fuseLaser = (id) => {
    const w = gs.weapons;
    for (const [k, inst] of [...w.owned]) if (k !== 'laser') { inst.destroy(); w.owned.delete(k); }
    w.consumed.clear();
    const L = w.owned.get('laser');
    L.fused = null; L.fusion = null; L._pal = null;
    while (w.levelOf('laser') < 5) w.levelUp('laser');
    w.add(id); while (w.levelOf(id) < 5) w.levelUp(id);
    const c = []; gs.upgrades.fusionChoices(c);
    const f = c.find((x) => x.id === 'laser' && x.material === id);
    gs.upgrades.apply(f);
    return L;
  };
});

// 1) 灼热射线：目标身后扇形里的敌人受伤 + 灼烧；扇形外（侧面）的不受影响
R.scorch = await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  gs.enemies.releaseAll();
  const L = window.__fuseLaser('flame');
  const px = gs.player.x, py = gs.player.y;
  const t = gs.enemies.spawn('slime', px, py - 200, 1e4); t.speed = 0;
  const behind = [];
  for (let k = 0; k < 4; k++) { const e = gs.enemies.spawn('slime', px + (k - 1.5) * 30, py - 270 - k * 25, 50); e.speed = 0; behind.push(e); }
  const side = gs.enemies.spawn('slime', px + 220, py - 200, 50); side.speed = 0; // 目标旁边、不在扇形里
  L.coneHits = 0;
  for (let i = 0; i < 20; i++) gs.update(0, 33);
  const b = L.beams[0];
  return { name: L.fusion.name, target: b.target === t, coneTicks: L.coneHits,
    behindHurt: behind.filter((e) => e.hp < e.maxHp).length, behindBurning: behind.filter((e) => e.burnTime > 0).length,
    sideHurt: side.hp < side.maxHp, coneVisible: b.cone.visible };
});
await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.scene.pause(); });
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/round-scorch.png` });
await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.scene.resume(); });

// 2) 疾风射线：吸到光束上（真空效果恢复）+ 学过的元素（电 / 土 / 火）挂给被击中的目标
R.windBeam = await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  gs.enemies.releaseAll();
  const w = gs.weapons;
  const L = window.__fuseLaser('tornado');
  w.add('chain'); w.add('guard'); w.add('flame');
  const px = gs.player.x, py = gs.player.y;
  const t = gs.enemies.spawn('slime', px, py - 150, 1e4); t.speed = 0;
  const off = gs.enemies.spawn('slime', px + 90, py - 260, 1e4); off.speed = 0; // 光束旁边，应被吸过来
  const x0 = off.x;
  const nearby = gs.enemies.spawn('slime', px - 120, py - 160, 1e4); nearby.speed = 0; // 电弧目标
  let stunned = false, shocked = false, burning = false, arcHurt = false;
  L.infuseCount = 0;
  for (let i = 0; i < 30; i++) {
    gs.update(0, 33);
    stunned ||= t.stun > 0; shocked ||= t.shock > 0; burning ||= t.burnTime > 0; arcHurt ||= nearby.hp < nearby.maxHp;
  }
  return { name: L.fusion.name, dmgMul: L.fusion.dmgMul, learned: L.learnedElements().slice(), infuses: L.infuseCount,
    stunned, shocked, burning, arcHurt, pulledPx: Math.round(Math.abs(off.x - x0)) };
});

// 3) 沙尘暴：扫过屏幕，敌人致盲（乱走、不造成碰撞伤害、受伤 +15%）；Boss 免疫
R.sandstorm = await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  gs.enemies.releaseAll();
  const w = gs.weapons;
  for (const [k, inst] of [...w.owned]) if (k !== 'laser') { inst.destroy(); w.owned.delete(k); }
  w.consumed.clear();
  const lz = w.owned.get('laser'); lz.update = () => {}; // 排除激光干扰
  for (const id of ['tornado', 'guard']) { w.add(id); while (w.levelOf(id) < 5) w.levelUp(id); }
  const c = []; gs.upgrades.fusionChoices(c);
  const f = c.find((x) => x.fusion.result === 'sandstorm');
  if (!f) return { error: 'no sandstorm', choices: c.map((x) => x.fusion?.name) };
  gs.upgrades.apply(f);
  const S = w.owned.get('sandstorm');
  const px = gs.player.x, py = gs.player.y;
  const list = [];
  for (let k = 0; k < 20; k++) { const a = (k / 20) * Math.PI * 2, r = 120 + (k % 4) * 70; const e = gs.enemies.spawn('slime', px + Math.cos(a) * r, py + Math.sin(a) * r, 50); list.push(e); }
  gs.bosses.spawnElite();
  const elite = gs.enemies.list.find((x) => x.elite); elite.x = px + 60; elite.y = py - 120; elite.hp = elite.maxHp = 1e6;
  S.timer = 0.01;
  list.forEach((e) => { e.speed = 0; e.d0 = Math.hypot(e.x - px, e.y - py); });
  let maxBlind = 0, eliteBlind = 0;
  for (let i = 0; i < 90; i++) {
    gs.update(0, 33);
    maxBlind = Math.max(maxBlind, list.filter((e) => !e.dead && e.blindT > 0).length);
    eliteBlind = Math.max(eliteBlind, elite.blindT || 0);
  }
  const pushed = Math.round(list.filter((e) => !e.dead).reduce((a, e) => a + Math.hypot(e.x - px, e.y - py) - e.d0, 0) / Math.max(1, list.filter((e) => !e.dead).length));
  // 致盲的怪不朝主角走、不造成碰撞伤害
  gs.enemies.releaseAll();
  const e = gs.enemies.spawn('slime', px, py, 50); e.damage = 10;
  gs.combat.status.blind(e, 2);
  const p = gs.player; p.hp = 100; p.invuln = 0; p.shieldT = 0;
  gs.enemies.update(0.016);
  const contact = 100 - p.hp;
  const before = e.hp; gs.combat.damage(e, 100, { small: true }); const vuln = Math.round(before - e.hp);
  // Boss 免疫
  gs.enemies.releaseAll();
  gs.bosses.spawnBoss('golem'); const b = gs.bosses.boss; gs.combat.status.blind(b, 2);
  const bossBlind = b.blindT || 0; gs.combat.kill(b); gs.bosses.boss = null; gs.bosses.clearAttacks();
  return { sweeps: S.sweeps, total: list.length, avgPushedOut: pushed, maxBlind, eliteBlind: +eliteBlind.toFixed(2), contact, vulnDmg: vuln, bossBlind };
});
// 3b) 毒雷网：播种中毒 → 结网；30 只怪 5 秒的总伤害（对比：同样条件下满级连锁闪电）
R.toxnet = await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  const w = gs.weapons;
  const run = (setup) => {
    gs.enemies.releaseAll();
    for (const [k, inst] of [...w.owned]) if (k !== 'laser') { inst.destroy(); w.owned.delete(k); }
    w.consumed.clear();
    setup();
    const px = gs.player.x, py = gs.player.y;
    const list = [];
    for (let k = 0; k < 30; k++) { const a = (k / 30) * Math.PI * 2 + (k % 3), r = 90 + (k % 5) * 55; const e = gs.enemies.spawn('slime', px + Math.cos(a) * r, py + Math.sin(a) * r, 1e3); e.speed = 0; list.push(e); }
    for (let i = 0; i < 150; i++) gs.update(0, 33);
    return { dmg: Math.round(list.reduce((s, e) => s + (e.maxHp - e.hp), 0) / 5), poisoned: list.filter((e) => e.poison > 0).length };
  };
  gs.weapons.owned.get('laser').update = () => {};
  let T = null;
  const net = run(() => {
    for (const id of ['chain', 'trail']) { w.add(id); while (w.levelOf(id) < 5) w.levelUp(id); }
    const c = []; gs.upgrades.fusionChoices(c);
    gs.upgrades.apply(c.find((x) => x.fusion.result === 'toxnet'));
    T = w.owned.get('toxnet');
  });
  const chainOnly = run(() => { w.add('chain'); while (w.levelOf('chain') < 5) w.levelUp('chain'); });
  const trailOnly = run(() => { w.add('trail'); while (w.levelOf('trail') < 5) w.levelUp('trail'); });
  return { name: T && T.fusion?.name, pulses: T.pulses, linkHits: T.linkHits, net, chainOnly, trailOnly };
});

// 3c) 元素累积：每种元素加满后触发的效果；Boss 的替代效果；实战里自然触发的次数
R.buildup = await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  const bu = gs.combat.buildup;
  const w = gs.weapons;
  for (const [k, inst] of [...w.owned]) if (k !== 'laser') { inst.destroy(); w.owned.delete(k); }
  w.owned.get('laser').update = () => {};
  gs.bosses.update = () => {}; gs.spawner.update = () => {};
  gs.run.over = false; gs.run.victory = false; gs.run.sweep = false;
  const px = gs.player.x, py = gs.player.y;
  const res = {};
  const fill = (e, el) => { let n = 0; while (n < 200 && e.bu[el] < 99 && e.buCd[el] <= 0) { bu.add(e, el, 1); n++; } if (e.buCd[el] <= 0) bu.add(e, el, 1); return n + 1; };
  for (const el of ['poison', 'thunder', 'fire', 'water', 'wind', 'earth']) {
    gs.enemies.releaseAll();
    const e = gs.enemies.spawn('slime', px + 200, py, 20); e.speed = 60;
    const nb = gs.enemies.spawn('slime', px + 240, py, 20); nb.speed = 0;
    if (el === 'poison') gs.combat.status.poisonStack(e, 10, 4, 5);
    if (el === 'fire') gs.combat.status.burn(e, 20, 3);
    gs.enemies.update(0.001); // 建网格（爆燃要查周围）
    const hp0 = e.hp, nb0 = nb.hp, x0 = e.x;
    const hits = fill(e, el);
    const r = { hits, dmg: Math.round(hp0 - e.hp) };
    if (el === 'thunder') { const b = e.hp; gs.combat.damage(e, 100, { small: true }); r.after100 = Math.round(b - e.hp); r.brittleT = +e.brittleT.toFixed(1); }
    if (el === 'fire') { r.neighborHurt = Math.round(nb0 - nb.hp); r.neighborBurning = nb.burnTime > 0; }
    if (el === 'water') { r.soakT = +e.soakT.toFixed(1); r.wet = +e.wet.toFixed(1); r.slow = e.fieldSlow; const b = e.hp; gs.combat.damage(e, 100, { fx: 'thunder', small: true }); r.thunder100 = Math.round(b - e.hp); }
    if (el === 'wind') { r.airborne = e.airborne > 0; r.landDmg = e.airDamage; }
    if (el === 'earth') { r.stun = e.stun; r.neighborPushed = Math.round(Math.hypot(nb.kbX, nb.kbY)); }
    res[el] = r;
  }
  // Boss：土 → 破甲、水 → 浸透、风 → 失衡
  gs.enemies.releaseAll();
  gs.bosses.spawnBoss('golem');
  const b = gs.bosses.boss; b.speed = 0;
  const bh0 = b.hp; fill(b, 'earth'); res.bossEarth = { dmgPct: +((bh0 - b.hp) / b.maxHp * 100).toFixed(1), brittle: b.brittleT > 0 };
  fill(b, 'water'); res.bossWater = { slow: b.fieldSlow, soak: b.soakT > 0 };
  const t0 = { ...gs.bosses.timers };
  const bossHits = fill(b, 'wind');
  res.bossWind = Object.keys(t0).map((k) => +(gs.bosses.timers[k] - t0[k]).toFixed(1));
  res.bossHitsToFill = bossHits;
  gs.combat.kill(b); gs.bosses.boss = null; gs.bosses.clearAttacks();
  // 实战：满级烈焰喷射 + 连锁闪电打一群怪 6 秒，看自然触发
  gs.enemies.releaseAll();
  for (const id of ['flame', 'chain']) { w.add(id); while (w.levelOf(id) < 5) w.levelUp(id); }
  const before = { ...bu.triggers };
  for (let k = 0; k < 25; k++) { const a = Math.random() * 6.28, r = 60 + Math.random() * 200; const e = gs.enemies.spawn('slime', px + Math.cos(a) * r, py + Math.sin(a) * r, 6); e.speed = 0; }
  for (let i = 0; i < 180; i++) gs.update(0, 33);
  const delta = {};
  for (const k in bu.triggers) delta[k] = bu.triggers[k] - (before[k] || 0);
  res.natural = delta;
  const L = gs.enemies.list;
  res.naturalDbg = { alive: L.length, hurt: L.filter((e) => e.hp < e.maxHp).length, maxFire: Math.round(Math.max(0, ...L.map((e) => e.bu.fire))), maxThunder: Math.round(Math.max(0, ...L.map((e) => e.bu.thunder))), over: gs.run.over, owned: [...w.owned.keys()], kills: gs.run.kills };
  for (const id of ['flame', 'chain']) { w.owned.get(id).destroy(); w.owned.delete(id); }
  return res;
});

// 沙尘暴截图见 vis-sandstorm.mjs（长测试后在 1G 内存的测试机上截图会把无头浏览器撑崩）
// 4) 连锁闪电冷却
R.chain = await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  const w = gs.weapons;
  if (!w.has('chain')) w.add('chain');
  const out = [];
  for (let lv = 1; lv <= 5; lv++) { while (w.levelOf('chain') < lv) w.levelUp('chain'); out.push(w.owned.get('chain').stats.cooldown); }
  return out;
});
R.errs = errs;
console.log(JSON.stringify(R, null, 1));
await browser.close();
