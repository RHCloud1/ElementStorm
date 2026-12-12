// 起始元素系统（任意元素开局、不能融合、两档觉醒、6 个技能名额）+ 光暗真空射线 + 光风极光旋刃 + 龙卷风吹开 回归与截图。
// 用法：node check-starter.mjs [url] [outDir]
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
await page.goto(url);
await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
await page.evaluate(() => { window.__ES.scene.getScene('Menu').scene.start('WeaponSelect'); });
await page.waitForFunction(() => window.__ES.scene.getScene('WeaponSelect').sys.isActive(), null, { timeout: 20000 });
await page.waitForTimeout(900);
await page.screenshot({ path: `${out}/starter-select.png` });
await page.evaluate(() => window.__ES.scene.getScene('WeaponSelect').pick('flame', true));
await page.waitForFunction(() => window.__ES.scene.getScene('Menu').sys.isActive(), null, { timeout: 20000 });
await page.evaluate(() => window.__ES.scene.getScene('Menu').startStage(1, true, 'flame'));
await page.waitForFunction(() => window.__ES.scene.getScene('Game').sys.isActive(), null, { timeout: 20000 });
const R = {};
R.starter = await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  gs.openLevelUp = () => {}; gs.spawner.update = () => {}; gs.bosses.update = () => {}; gs.bosses.schedule = null;
  gs.player.stats.maxHp = gs.player.hp = 1e6;
  const w = gs.weapons, up = gs.upgrades;
  const res = { starter: w.starter, owned: [...w.owned.keys()] };
  // 激光现在是普通技能，可以学
  res.laserOffered = up.choices(60).some((c) => c.kind === 'weapon' && c.id === 'laser');
  while (w.levelOf('flame') < 5) w.levelUp('flame');
  w.add('nova'); while (w.levelOf('nova') < 5) w.levelUp('nova');
  const f = []; up.fusionChoices(f);
  res.flameFusionOffered = f.some((c) => c.id === 'flame' || c.material === 'flame');
  // 觉醒两档
  const a1 = []; up.awakenChoice(a1); res.awaken1 = a1[0]?.name;
  up.apply(a1[0]);
  const a2 = []; up.awakenChoice(a2); res.awaken2 = a2[0]?.name;
  up.apply(a2[0]);
  const a3 = []; up.awakenChoice(a3); res.awaken3 = a3.length;
  const fl = w.owned.get('flame');
  res.flame = { awaken: fl.awaken, dmgMul: +fl.awakenDmg.toFixed(2), lengthMul: fl.mod('lengthMul', 1), twin: fl.mod('twinCone', false) };
  // 双向喷射：身后的怪也被烧到
  gs.enemies.releaseAll();
  const px = gs.player.x, py = gs.player.y;
  const front = gs.enemies.spawn('slime', px + 120, py, 50); front.speed = 0;
  const back = gs.enemies.spawn('slime', px - 120, py, 50); back.speed = 0;
  w.owned.get('nova').destroy(); w.owned.delete('nova');
  for (let i = 0; i < 40; i++) gs.update(0, 33);
  res.twinBothHurt = front.hp < front.maxHp && back.hp < back.maxHp;
  // 名额：再学 6 个元素后不再刷新技能
  for (const id of ['nova', 'chain', 'orbit', 'trail', 'guard', 'tornado']) w.add(id);
  res.used = up.usedSlots();
  res.newOfferedWhenFull = up.choices(60).filter((c) => c.kind === 'weapon' && c.isNew).map((c) => c.id);
  return res;
});
await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); for (let i = 0; i < 5; i++) gs.update(0, 33); gs.scene.pause(); });
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/starter-twin.png` });
await page.evaluate(() => { window.__ES.scene.getScene('Game').scene.resume(); });
// 光暗 真空射线（起始是火，所以激光 + 虚空可以合成）
R.vacuum = await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  const w = gs.weapons, up = gs.upgrades;
  for (const [k, inst] of [...w.owned]) if (k !== 'flame') { inst.destroy(); w.owned.delete(k); }
  w.consumed.clear();
  w.owned.get('flame').update = () => {};
  for (const id of ['laser', 'voidorb']) { w.add(id); while (w.levelOf(id) < 5) w.levelUp(id); }
  const f = []; up.fusionChoices(f);
  const c = f.find((x) => x.fusion.result === 'vacuum');
  if (!c) return { error: 'no vacuum', offers: f.map((x) => x.name) };
  up.apply(c);
  const V = w.owned.get('vacuum');
  gs.enemies.releaseAll();
  const px = gs.player.x, py = gs.player.y;
  const t = gs.enemies.spawn('slime', px, py - 200, 50); t.speed = 0;
  const side = gs.enemies.spawn('slime', px + 90, py - 300, 50); side.speed = 0;
  const sx = side.x;
  for (let i = 0; i < 30; i++) gs.update(0, 33);
  return { owned: [...w.owned.keys()], consumed: [...w.consumed], range: Math.round(V.range), targetHurt: Math.round(t.maxHp - t.hp), sidePulled: Math.round(Math.abs(side.x - sx)), used: up.usedSlots() };
});
await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.scene.pause(); });
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/starter-vacuum.png` });
await page.evaluate(() => { window.__ES.scene.getScene('Game').scene.resume(); });
// 光风 疾风射线（第三版：普通光束 + 学过的元素效果挂给被击中的目标）
R.blade = await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  const w = gs.weapons, up = gs.upgrades;
  for (const [k, inst] of [...w.owned]) if (k !== 'flame') { inst.destroy(); w.owned.delete(k); }
  w.consumed.clear();
  for (const id of ['laser', 'tornado']) { w.add(id); while (w.levelOf(id) < 5) w.levelUp(id); }
  const f = []; up.fusionChoices(f);
  up.apply(f.find((x) => x.id === 'laser' && x.material === 'tornado'));
  w.add('guard'); w.add('chain');
  const L = w.owned.get('laser');
  gs.enemies.releaseAll();
  const px = gs.player.x, py = gs.player.y;
  const t = gs.enemies.spawn('slime', px, py - 200, 1e3); t.speed = 0;
  let burning = false, shocked = false;
  for (let i = 0; i < 45; i++) { gs.update(0, 33); burning ||= t.burnTime > 0; shocked ||= t.shock > 0; }
  return { name: L.fusion.name, learned: L.learnedElements().slice(), infuses: L.infuseCount || 0, ringTicks: L.ringCount || 0, burning, shocked };
});
await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.scene.pause(); });
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/starter-blade.png` });
await page.evaluate(() => { window.__ES.scene.getScene('Game').scene.resume(); });
// 龙卷风：往周围吹开（不再带着走）
R.tornado = await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  const w = gs.weapons;
  for (const [k, inst] of [...w.owned]) if (k !== 'flame') { inst.destroy(); w.owned.delete(k); }
  w.add('tornado'); while (w.levelOf('tornado') < 5) w.levelUp('tornado');
  gs.enemies.releaseAll();
  const px = gs.player.x, py = gs.player.y;
  const list = [];
  for (let k = 0; k < 8; k++) { const e = gs.enemies.spawn('slime', px + 150 + (k % 2) * 30, py - 60 + k * 16, 50); e.speed = 0; list.push(e); }
  const T = w.owned.get('tornado'); T.timer = 0.01;
  const ys = list.map((e) => e.y);
  let air = 0;
  for (let i = 0; i < 40; i++) { gs.update(0, 33); air = Math.max(air, list.filter((e) => e.airborne > 0).length); }
  const spread = Math.round(list.reduce((s, e, i) => s + Math.abs(e.y - ys[i]), 0) / list.length);
  return { airborne: air, avgSideways: spread, hurt: list.filter((e) => e.hp < e.maxHp).length };
});
// 冰锥挡飞行道具：毒蟾朝主角吐毒，冰锥挡掉
R.iceBlock = await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  const w = gs.weapons;
  for (const [k, inst] of [...w.owned]) { if (k !== 'flame') { inst.destroy(); w.owned.delete(k); } }
  w.owned.get('flame').update = () => {};
  w.add('orbit'); while (w.levelOf('orbit') < 5) w.levelUp('orbit');
  gs.enemies.releaseAll();
  const p = gs.player; p.hp = 1000; p.stats.maxHp = 1000;
  const shooters = [];
  for (let k = 0; k < 4; k++) { const a = k * 1.57; const e = gs.enemies.spawn('toad', p.x + Math.cos(a) * 280, p.y + Math.sin(a) * 280, 1e3); e.speed = 0; e.bT = 0.05 + k * 0.3; shooters.push(e); }
  const shots0 = gs.behaviors.stats.shots;
  for (let i = 0; i < 150; i++) { gs.update(0, 33); p.invuln = 0; }
  return { shots: gs.behaviors.stats.shots - shots0, blocked: w.owned.get('orbit').blocked || 0, hpLost: Math.round(1000 - p.hp) };
});
// 暗 · 满级黑洞：一直把怪吸到中间；韧性（精英吸得慢）
R.blackHole = await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  const w = gs.weapons;
  for (const [k, inst] of [...w.owned]) { if (k !== 'flame') { inst.destroy(); w.owned.delete(k); } }
  w.add('voidorb'); while (w.levelOf('voidorb') < 5) w.levelUp('voidorb');
  gs.enemies.releaseAll();
  const p = gs.player;
  const V = w.owned.get('voidorb');
  const target = gs.enemies.spawn('slime', p.x + 200, p.y, 1e3); target.speed = 0;
  const ring = [];
  for (let k = 0; k < 8; k++) { const a = k * 0.785; const e = gs.enemies.spawn('slime', p.x + 200 + Math.cos(a) * 110, p.y + Math.sin(a) * 110, 1e3); e.speed = 0; ring.push(e); }
  gs.bosses.spawnElite();
  const el = gs.enemies.list.find((e) => e.elite); el.x = p.x + 200; el.y = p.y - 110; el.speed = 0; el.hp = el.maxHp = 1e7;
  V.timer = 0.01;
  let minAvg = 1e9, eliteMin = 1e9, orbs = 0;
  for (let i = 0; i < 100; i++) {
    gs.update(0, 33);
    orbs = Math.max(orbs, V.pool.size);
    const b = V.pool.active[0];
    if (!b) continue;
    const avg = ring.reduce((s, e) => s + Math.hypot(e.x - b.x, e.y - b.y), 0) / ring.length;
    minAvg = Math.min(minAvg, avg);
    eliteMin = Math.min(eliteMin, Math.hypot(el.x - b.x, el.y - b.y));
  }
  return { maxOrbs: orbs, ringAvgDistToCenter: Math.round(minAvg), eliteMinDist: Math.round(eliteMin), eliteCc: el.ccMul };
});
// 土：打断突进；冰（融合技能也有）：冷冻光束的光束挡子弹
R.elementExtras = await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  const w = gs.weapons;
  for (const [k, inst] of [...w.owned]) { if (k !== 'flame') { inst.destroy(); w.owned.delete(k); } }
  w.consumed.clear();
  gs.enemies.releaseAll();
  const p = gs.player;
  w.add('guard'); while (w.levelOf('guard') < 5) w.levelUp('guard');
  const wolf = gs.enemies.spawn('wolf', p.x + 300, p.y, 100); wolf.speed = 0;
  wolf.bState = 1; wolf.bT = 0.5; wolf.bX = -1; wolf.bY = 0;
  gs.combat.hit(wolf, 5, { weapon: w.owned.get('guard'), fromX: p.x, fromY: p.y });
  const interrupted = wolf.bState === 0;
  w.owned.get('guard').destroy(); w.owned.delete('guard');
  gs.enemies.releaseAll();
  return { interrupted, interrupts: gs.behaviors.stats.interrupts || 0 };
});
R.iceBeam = await page.evaluate(async () => {
  const { PAIRS } = await import('./src/config/fusions.js');
  const gs = window.__ES.scene.getScene('Game');
  const w = gs.weapons;
  for (const [k, inst] of [...w.owned]) { if (k !== 'flame') { inst.destroy(); w.owned.delete(k); } }
  w.consumed.clear();
  w.owned.get('flame').update = () => {};
  for (const id of ['laser', 'orbit']) { w.add(id); while (w.levelOf(id) < 5) w.levelUp(id); }
  w.fuse('laser', 'orbit', PAIRS.find((x) => x.name === '冷冻光束'));
  gs.enemies.releaseAll();
  const p = gs.player; p.hp = 1000; p.stats.maxHp = 1000;
  const toad = gs.enemies.spawn('toad', p.x, p.y - 280, 1e4); toad.speed = 0; toad.bT = 0.05;
  toad.frostMax = 0; toad.def = { ...toad.def, behavior: { ...toad.def.behavior } };
  const b0 = gs.shotsBlocked || 0, s0 = gs.behaviors.stats.shots;
  for (let i = 0; i < 120; i++) { gs.update(0, 33); p.invuln = 0; toad.frozen = 0; toad.stun = 0; }
  return { owned: [...w.owned.keys()], shots: gs.behaviors.stats.shots - s0, blocked: (gs.shotsBlocked || 0) - b0, hpLost: Math.round(1000 - p.hp) };
});
// 融合技能双属性伤害：一次命中两个数字、两种颜色（冰火两重天 = 冰 + 火；炎链 = 火 + 电；真空射线 = 暗 + 光）
R.dual = await page.evaluate(async () => {
  const { PAIRS } = await import('./src/config/fusions.js');
  const gs = window.__ES.scene.getScene('Game');
  const w = gs.weapons;
  const out = {};
  for (const name of ['冰火两重天', '炎链', '真空射线']) {
    for (const [k, inst] of [...w.owned]) { inst.destroy(); w.owned.delete(k); }
    w.consumed.clear(); w.starter = null;
    const p = PAIRS.find((x) => x.name === name);
    const hostEl = p.host;
    const ids = { flame: 'flame', chain: 'chain', laser: 'laser' };
    const mat = { '冰火两重天': 'orbit', '炎链': 'flame', '真空射线': 'voidorb' }[name];
    for (const id of [p.host, mat]) { w.add(id); while (w.levelOf(id) < 5) w.levelUp(id); }
    w.fuse(p.host, mat, p);
    const inst = w.owned.get(p.result || p.host);
    gs.enemies.releaseAll();
    const e = gs.enemies.spawn('slime', gs.player.x + 300, gs.player.y, 1e3); e.speed = 0;
    const nums = [];
    const orig = gs.combat.showNumber.bind(gs.combat);
    gs.combat.showNumber = (x, y, amount, color, small, crit) => { nums.push([Math.round(amount), color]); orig(x, y, amount, color, small, crit); };
    gs.combat.hit(e, 100, { weapon: inst, fromX: gs.player.x, fromY: gs.player.y });
    gs.combat.showNumber = orig;
    out[name] = nums.slice(0, 2);
  }
  return out;
});
// 电 天雷 / 风 风暴眼（第二档觉醒）；黑洞落点离主角至少 200
R.awaken2 = await page.evaluate(async () => {
  const { MAIN_WEAPONS } = await import('./src/config/mains.js');
  const gs = window.__ES.scene.getScene('Game');
  const w = gs.weapons;
  const res = {};
  const setup = (id) => {
    for (const [k, inst] of [...w.owned]) { inst.destroy(); w.owned.delete(k); }
    w.consumed.clear();
    w.add(id); while (w.levelOf(id) < 5) w.levelUp(id);
    const inst = w.owned.get(id);
    for (const a of MAIN_WEAPONS.find((m) => m.id === id).awaken) inst.awakenWith(a);
    gs.enemies.releaseAll();
    const p = gs.player;
    for (let k = 0; k < 20; k++) { const a = Math.random() * 6.28, r = 150 + Math.random() * 200; const e = gs.enemies.spawn('slime', p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, 1e3); e.speed = 0; }
    return inst;
  };
  let inst = setup('chain');
  for (let i = 0; i < 90; i++) gs.update(0, 33);
  res.skyStrikes3s = inst.skyCount || 0;
  inst = setup('tornado');
  let maxAlive = 0, children = 0;
  for (let i = 0; i < 150; i++) { gs.update(0, 33); maxAlive = Math.max(maxAlive, inst.pool.size); children = Math.max(children, inst.pool.active.filter((t) => t.child).length); }
  res.tornadoMaxAlive = maxAlive; res.splitChildren = children;
  inst = setup('voidorb');
  const p = gs.player; p.hp = 1000; p.stats.maxHp = 1000;
  for (const e of gs.enemies.list) e.speed = 70;
  inst.timer = 0.01;
  let minHoleDist = 1e9;
  for (let i = 0; i < 90; i++) { gs.update(0, 33); for (const b of inst.pool.active) if (!b.flying) minHoleDist = Math.min(minHoleDist, Math.hypot(b.x - p.x, b.y - p.y)); } // 只算展开后的黑洞
  res.holeMinDistFromPlayer = Math.round(minHoleDist);
  return res;
});
R.errs = errs;
console.log(JSON.stringify(R, null, 1));
await browser.close();
