// 冷冻光束重做 + 韧性（冻结条）+ 元素 Boss 回归。
// 用法（测试服务器 /opt/elementstorm-test）：node check-bosses.mjs [url] [outDir] → 打印 JSON，截图写到 outDir。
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

const report = {};

// 1) 冷冻光束：小怪被照直接冻结；精英累计冻结条 → 冻结 → 结束后重新累计
report.freezeBeam = await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  gs.openLevelUp = () => {}; gs.weapons.starter = null; // 测试：起始技能不能融合，这里放开以测试所有融合
  gs.spawner.update = () => {};
  gs.bosses.update = () => {};
  gs.bosses.schedule = null; // 用旧的每 5 分钟轮换（这个测试只看 Boss 本身）
  gs.player.stats.maxHp = gs.player.hp = 99999;
  gs.enemies.releaseAll();
  const w = gs.weapons;
  for (const id of ['laser', 'orbit']) { w.add(id); while (w.levelOf(id) < 5) w.levelUp(id); }
  const c = []; gs.upgrades.fusionChoices(c);
  gs.upgrades.apply(c.find((x) => x.id === 'laser' && x.material === 'orbit'));
  for (const id of [...w.owned.keys()]) if (id !== 'laser') w.owned.delete(id); // 只留光束，排除冰锥干扰
  const px = gs.player.x, py = gs.player.y;
  const res = {};
  // 小怪
  const s = gs.enemies.spawn('slime', px, py - 150, 200); s.speed = 0;
  let t = 0;
  while (!(s.frozen > 0) && t < 2) { gs.update(0, 33); t += 0.033; }
  res.slimeFrozenAfter = +t.toFixed(2);
  gs.enemies.releaseAll();
  // 精英
  gs.bosses.spawnElite();
  const e = gs.enemies.list.find((x) => x.elite);
  e.x = px; e.y = py - 150; e.speed = 40; e.hp = e.maxHp = 1e8;
  t = 0;
  const log = [];
  let freezes = 0, wasFrozen = false, maxFrost = 0, slowSeen = 1;
  while (t < 6 && !e.dead) {
    gs.update(0, 33); t += 0.033;
    e.x = px; e.y = py - 150; // 固定位置
    maxFrost = Math.max(maxFrost, e.frost);
    if (!(e.frozen > 0)) slowSeen = Math.min(slowSeen, e.slowMul);
    const fr = e.frozen > 0;
    if (fr && !wasFrozen) { freezes++; log.push(+t.toFixed(2)); }
    wasFrozen = fr;
  }
  res.elite = { freezes, firstFreezeAt: log, maxFrost: +maxFrost.toFixed(2), frostMax: e.frostMax, minSlowMul: +slowSeen.toFixed(2), ccMul: e.ccMul };
  // 精英眩晕减半
  e.stun = 0; gs.combat.status.stun(e, 1); res.elite.stun1s = +e.stun.toFixed(2);
  gs.enemies.releaseAll();
  w.owned.clear(); w.consumed.clear(); w.add('laser');
  return res;
});

// 2) 三个元素 Boss：抗性 / 弱点、技能、截图
for (const id of ['golem', 'tidejelly', 'magmafiend']) {
  report[id] = await page.evaluate((id) => {
    const gs = window.__ES.scene.getScene('Game');
    gs.enemies.releaseAll();
    gs.bosses.boss = null;
    gs.bosses.clearAttacks();
    gs.bosses.update = Object.getPrototypeOf(gs.bosses).update.bind(gs.bosses);
    gs.bosses.spawnBoss(id);
    const b = gs.bosses.boss;
    b.x = gs.player.x; b.y = gs.player.y - 260; b.speed = 0;
    const hp0 = b.hp;
    const dmg = {};
    for (const el of ['thunder', 'fire', 'water', 'ice']) {
      const before = b.hp;
      b.wet = id === 'tidejelly' ? 1 : 0; b.burnTime = 0; b.frozen = 0; b.shock = 0;
      gs.combat.damage(b, 100, { fx: el, small: true });
      dmg[el] = Math.round(before - b.hp);
    }
    b.hp = hp0;
    // 跑 6 秒看技能
    let shots = 0, pools = 0, slams = 0;
    for (let i = 0; i < 180; i++) {
      gs.update(0, 33);
      b.hp = hp0;
      shots = Math.max(shots, gs.bosses.shots.filter((s) => s.life > 0).length);
      pools = Math.max(pools, gs.bosses.pools.filter((p) => p.life > 0).length);
      slams = Math.max(slams, gs.bosses.slams.filter((s) => s.t >= 0).length);
    }
    const hud = window.__ES.scene.getScene('Hud');
    return { name: gs.bosses.bossName, dmg, wet: b.wet > 0, shots, pools, slams, info: hud.bossInfo.text, ccMul: b.ccMul, frostMax: b.frostMax };
  }, id);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/boss-${id}.png` });
}

// 3) 预告：下一个 Boss 的名字与弱点
report.warn = await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  const bd = gs.bosses;
  const b = bd.boss; if (b) gs.combat.kill(b);
  gs.enemies.releaseAll();
  gs.run.time = bd.nextBossAt - 2;
  gs.update(0, 33);
  const hud = window.__ES.scene.getScene('Hud');
  hud.update(0, 16);
  return { warnT: +bd.warnT.toFixed(1), sub: hud.warnSub.text };
});
await page.screenshot({ path: `${out}/boss-warn.png` });
// 4) 雷霆风暴：区域内所有敌人潮湿
report.storm = await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  gs.bosses.update = () => {};
  gs.run.over = false; gs.run.time = 30; // 上一步把时间拨到了 Boss 前，可能已触发结算
  gs.enemies.releaseAll();
  const w = gs.weapons;
  for (const id of ['chain', 'nova']) { w.add(id); while (w.levelOf(id) < 5) w.levelUp(id); }
  const c = []; gs.upgrades.fusionChoices(c);
  const f = c.find((x) => x.fusion.result === 'storm' || (x.material && ['chain', 'nova'].includes(x.material) && ['chain', 'nova'].includes(x.id)));
  if (!f) return { error: 'no storm choice', choices: c.map((x) => x.name || x.id) };
  gs.upgrades.apply(f);
  const px = gs.player.x, py = gs.player.y;
  const list = [];
  for (let k = 0; k < 16; k++) { const a = k * 0.9, r = 60 + (k % 4) * 45; const e = gs.enemies.spawn('slime', px + Math.cos(a) * r, py + Math.sin(a) * r, 400); e.speed = 0; list.push(e); }
  const edge = [];
  for (let k = 0; k < 6; k++) { const a = k * 1.05; const e = gs.enemies.spawn('slime', px + Math.cos(a) * 232, py + Math.sin(a) * 232, 400); e.speed = 0; edge.push(e); }
  const st = w.owned.get('storm');
  let strikes = 0; const orig = st.strike.bind(st); st.strike = (t) => { strikes++; orig(t); };
  let total = 0; const od = gs.combat.damage.bind(gs.combat); gs.combat.damage = (e, a, o) => { const h = e.hp; od(e, a, o); total += Math.max(0, h - e.hp); };
  for (let i = 0; i < 45; i++) { gs.update(0, 33); for (const e of [...list, ...edge]) { e.hp = Math.max(e.hp, 1); } }
  const hurt = (L) => L.filter((e) => !e.dead && e.hp < e.maxHp).length;
  return { owned: [...w.owned.keys()], wet: list.filter((e) => !e.dead && e.wet > 0).length, inner: list.length, innerHurt: hurt(list), edgeHurt: hurt(edge), strikesPerSec: +(strikes / 1.5).toFixed(1), dps: Math.round(total / 1.5) };
});
// 5) 土 · 岩盾改版：碰撞减伤 + 定期多段震地；升级回血 20%
report.guard = await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  gs.run.over = false; gs.run.time = 30;
  gs.enemies.releaseAll();
  const w = gs.weapons;
  for (const inst of w.owned.values()) inst.destroy();
  w.owned.clear(); w.consumed.clear();
  w.add('guard');
  const res = [];
  for (let lv = 1; lv <= 5; lv++) {
    while (w.levelOf('guard') < lv) w.levelUp('guard');
    const g = w.owned.get('guard');
    g.pulseT = 0.05; g.waveHits = 0; g.quakeCount = 0;
    gs.enemies.releaseAll();
    const px = gs.player.x, py = gs.player.y;
    for (let k = 0; k < 24; k++) { const a = k * 0.8, r = 40 + (k % 6) * 45; const e = gs.enemies.spawn('slime', px + Math.cos(a) * r, py + Math.sin(a) * r, 500); e.speed = 0; }
    for (let i = 0; i < 40; i++) { gs.update(0, 33); for (const e of gs.enemies.list) e.kbX = e.kbY = 0; }
    res.push({ lv, dr: gs.player.contactDR, quakes: g.quakeCount, waveHits: g.waveHits, r: g.stats.waves });
  }
  // 升级回血
  const p = gs.player; p.hp = p.stats.maxHp * 0.3;
  const before = p.hp;
  gs.xp.add(gs.run.xpNext - gs.run.xp + 0.1);
  const healed = +((p.hp - before) / p.stats.maxHp).toFixed(2);
  // 接触伤害减免
  gs.enemies.releaseAll(); p.hp = 100; p.invuln = 0; p.shieldT = 0;
  const e = gs.enemies.spawn('slime', p.x, p.y, 1); e.speed = 0; e.damage = 10;
  w.owned.get('guard').pulseT = 99;
  gs.enemies.update(0.016);
  return { res, healed, contactTaken: +(100 - p.hp).toFixed(1) };
});
report.errs = errs;
console.log(JSON.stringify(report, null, 1));
await browser.close();
