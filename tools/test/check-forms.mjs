// ES-FORM-01 / ES-FIRE-01 / ES-EARTH-01 / ES-BAL-01 回归（设计指导 §2 §3 §6 check-forms + check-resume-forms）：
//   routes   路线数据：九条原路线 = 原 awaken、路线 ID 唯一、新增三条（火守 / 土攻 / 电守）
//   flow     正式流程：满级出一张二选一卡 → 点开形态面板 → 返回恢复原三张卡（不重抽、不扣升级）→ 选守势确认 →
//            二觉只出同一路线 → 没有第三档；越级 / 换路线的确认被拒绝
//   fire     火守：余烬弧每个目标只烧一次、高速一帧穿过也算；回燃：第一个从外往里越线的引爆、弧消失、外侧的被往外推
//   earth    土攻：第三震变成朝密集方向的岩脊（侧面的怪少挨打）、末峰对单体补满差额、没目标时退回第三圈
//   thunder  电守：最后一跳存成电荷、近敌越界立刻放电、放电不充能；回路折返一次
//   resume   读档：路线 + 档数原样恢复（倍率不翻倍）、储能 / 冷却保留；旧档（无路线）映射到原路线；未知路线保留记录 + 提示
//   debug    测试面板：觉醒版按钮依次 原路线 → 另一路线 → 移除，独立实例不影响正式起始技能
// 用法（CI：tools/test/ci.sh）：node check-forms.mjs [url] [outDir] → 打印 JSON（errors 为空即通过），截图 forms-*.png。
/**
 * @module M10
 * @feature ES-FORM-01.e, ES-FIRE-01.b, ES-EARTH-01.b, ES-BAL-01.b
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见上；断言失败写进 errors
 * @depends M01 M02 M03 M07 M08
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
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
await page.evaluate(() => { window.__ES.scene.getScene('Menu').startStage(1, true, 'flame'); });
await page.waitForFunction(() => window.__ES?.scene.getScene('Game')?.sys.isActive() && window.__ES.scene.getScene('Game').player, null, { timeout: 20000 });

await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  gs.setRules(1); // 两档觉醒 × 攻守路线：只在 12-24 以前开的局里还有（ES-MAIN-01）；新的觉醒在 check-main-rules
  gs.spawner.update = () => {};
  gs.bosses.update = () => {};
  gs.bosses.schedule = null;
  gs.player.stats.maxHp = gs.player.hp = 1e7;
  // 只留一个起始技能（满级），可选路线 / 档数
  window.__only = async (id, route, tiers) => {
    const { awakenDef } = await import('./src/config/mains.js');
    gs.enemies.releaseAll();
    const w = gs.weapons;
    for (const inst of w.owned.values()) inst.destroy();
    w.owned.clear();
    w.consumed.clear();
    w.starter = id;
    w.add(id);
    const inst = w.owned.get(id);
    inst.level = 5;
    for (let i = 0; i < (tiers || 0); i++) { inst.route = route; inst.awakenWith(awakenDef(id, route, i)); }
    return null;
  };
  window.__slime = (x, y, hp = 1e6) => { const e = gs.enemies.spawn('slime', x, y, hp); e.speed = 0; e.ccMul = 1; e.kbResist = 0; return e; };
});

const report = {};
try {

// routes
report.routes = await page.evaluate(async () => {
  const { MAIN_WEAPONS, routesOf } = await import('./src/config/mains.js');
  const ids = [];
  let starOk = true;
  for (const m of MAIN_WEAPONS) {
    const r = routesOf(m.id);
    ids.push(...r.map((x) => x.id));
    if (r[0].tiers !== m.awaken || !r[0].star) starOk = false;
  }
  return { ids, unique: new Set(ids).size === ids.length, starOk, alt: ids.filter((x) => !MAIN_WEAPONS.some((m) => `${m.el}.${m.route}` === x)) };
});

// flow：正式流程（GameScene.openLevelUp → LevelUpScene）
report.flow = await page.evaluate(async () => {
  const gs = window.__ES.scene.getScene('Game');
  await window.__only('flame');
  const up = gs.upgrades;
  const a = []; up.awakenChoice(a);
  const res = { cards: a.length, routes: a[0] && a[0].routes ? a[0].routes.map((r) => r.id) : null };
  const others = up.choices(5).filter((c) => c.kind !== 'awaken').slice(0, 2);
  const three = [a[0], ...others];
  gs.upgrades.choices = () => three;
  gs.xp.pending = 1;
  gs.openLevelUp();
  window.__three = three.map((c) => c.name);
  return res;
});
await page.waitForFunction(() => { const s = window.__ES.scene.getScene('LevelUp'); return s && s.sys.isActive() && s.layout && s.layout.length === 3; }, null, { timeout: 20000 });
Object.assign(report.flow, await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  const s = window.__ES.scene.getScene('LevelUp');
  const res = {};
  s.choose(s.choices[0]);
  res.panel = s.sheet && s.sheet.kind === 'routes' ? s.sheet.rows.map((r) => r.name) : null; // T-081：觉醒方向在底部面板
  res.panelBack = !!s.backButton;
  res.pendingInPanel = gs.xp.pending;
  s.closeRoutes();
  res.backSame = JSON.stringify(s.layout.map((c) => c.name)) === JSON.stringify(window.__three);
  res.pendingAfterBack = gs.xp.pending;
  s.choose(s.choices[0]);
  res.panelItems = s.sheet ? s.sheet.rows.length : 0; // 两个方向
  return res;
}));
await page.waitForTimeout(1200); // 入场动画
await page.screenshot({ path: `${out}/forms-panel.png` });
Object.assign(report.flow, await page.evaluate(async () => {
  const gs = window.__ES.scene.getScene('Game');
  const s = window.__ES.scene.getScene('LevelUp');
  s.openedAt = -1e9;
  // 点"守势"形态卡（第二张）
  const routeCards = s.routeCard.routes;
  const k = routeCards.findIndex((r) => r.id === 'fire.defense');
  s.confirm({ ...s.routeCard, routes: undefined, route: routeCards[k].id, awaken: routeCards[k].cfg });
  delete gs.upgrades.choices; // 恢复原来的选项生成
  gs.openLevelUp = () => {};
  const inst = gs.weapons.owned.get('flame');
  const res = { route: inst.route, awaken: inst.awaken, pendingAfterPick: gs.xp.pending, ember: inst.mod('emberEvery', 0) };
  const up = gs.upgrades;
  const a2 = []; up.awakenChoice(a2);
  res.second = a2.map((c) => `${c.route}:${c.awaken && c.awaken.name}:${!!c.routes}`);
  // 越级 / 换路线的确认被拒绝
  res.rejectWrongRoute = up.applyAwaken({ ...a2[0], route: 'fire.offense' }) === false;
  res.rejectSkip = up.applyAwaken({ ...a2[0], tier: 3 }) === false;
  up.apply(a2[0]);
  res.awaken2 = inst.awaken;
  res.blast = inst.mod('emberBlast', 0);
  const a3 = []; up.awakenChoice(a3);
  res.third = a3.length;
  return res;
}));

// fire：火守
report.fire = await page.evaluate(async () => {
  const gs = window.__ES.scene.getScene('Game');
  const step = (n, ms = 33) => { for (let i = 0; i < n; i++) gs.update(0, ms); };
  await window.__only('flame', 'fire.defense', 1);
  const f = gs.weapons.owned.get('flame');
  const px = gs.player.x, py = gs.player.y;
  window.__slime(px + 150, py); // 让火朝右喷
  f.angle = 0; f.want = 0; f.emberT = 0.05;
  for (let i = 0; i < 20 && !f.emberArc; i++) step(1);
  const arc = f.emberArc;
  const res = { dropped: !!arc, r: arc && Math.round(arc.r) };
  if (!arc) return res;
  arc.life = 99; // 测试期间别熄灭
  const ax = arc.x, ay = arc.y, r = arc.r;
  // 慢慢穿过（往里），再穿出去：只算一次
  const e1 = window.__slime(ax + (r + 40) * Math.cos(arc.a + 0.3), ay + (r + 40) * Math.sin(arc.a + 0.3));
  const h0 = f.emberHits;
  for (let k = 0; k <= 8; k++) { const d = r + 40 - k * 10; e1.x = ax + d * Math.cos(arc.a + 0.3); e1.y = ay + d * Math.sin(arc.a + 0.3); step(1); }
  for (let k = 0; k <= 8; k++) { const d = r - 40 + k * 10; e1.x = ax + d * Math.cos(arc.a + 0.3); e1.y = ay + d * Math.sin(arc.a + 0.3); step(1); }
  res.slowCrossHits = f.emberHits - h0;
  // 高速：一帧跳过
  const e2 = window.__slime(ax + (r + 60) * Math.cos(arc.a - 0.3), ay + (r + 60) * Math.sin(arc.a - 0.3));
  step(1);
  const h1 = f.emberHits;
  e2.x = ax + (r - 60) * Math.cos(arc.a - 0.3); e2.y = ay + (r - 60) * Math.sin(arc.a - 0.3);
  step(1);
  res.fastCrossHits = f.emberHits - h1;
  // 弧外角度外穿过：不算
  const e3 = window.__slime(ax + (r + 40) * Math.cos(arc.a + 2.5), ay + (r + 40) * Math.sin(arc.a + 2.5));
  step(1);
  const h2 = f.emberHits;
  e3.x = ax + (r - 40) * Math.cos(arc.a + 2.5); e3.y = ay + (r - 40) * Math.sin(arc.a + 2.5);
  step(1);
  res.outsideAngleHits = f.emberHits - h2;

  // 回燃
  const { awakenDef } = await import('./src/config/mains.js');
  f.awakenWith(awakenDef('flame', 'fire.defense', 1));
  gs.enemies.releaseAll();
  window.__slime(px + 150, py);
  f.emberArc = null; f.emberT = 0.05; f.angle = 0; f.want = 0;
  for (let i = 0; i < 20 && !f.emberArc; i++) step(1);
  const b = f.emberArc;
  res.blastArc = !!b;
  if (!b) return res;
  b.life = 99;
  const by = window.__slime(b.x + (b.r + 50) * Math.cos(b.a - 0.2), b.y + (b.r + 50) * Math.sin(b.a - 0.2));
  const byD0 = Math.hypot(by.x - b.x, by.y - b.y);
  const runner = window.__slime(b.x + (b.r + 30) * Math.cos(b.a + 0.2), b.y + (b.r + 30) * Math.sin(b.a + 0.2));
  step(1);
  const blasts0 = f.emberBlasts || 0;
  const hitsBefore = f.emberHits;
  runner.x = b.x + (b.r - 20) * Math.cos(b.a + 0.2); runner.y = b.y + (b.r - 20) * Math.sin(b.a + 0.2);
  step(1);
  res.blasts = (f.emberBlasts || 0) - blasts0;
  res.arcConsumed = f.emberArc === null || f.emberArc !== b;
  res.runnerAlsoArcHit = f.emberHits - hitsBefore; // 越线者只吃爆燃
  step(15);
  res.bystanderPushed = Math.round(Math.hypot(by.x - b.x, by.y - b.y) - byD0);
  return res;
});
await page.screenshot({ path: `${out}/forms-fire.png` });

// earth：土攻
report.earth = await page.evaluate(async () => {
  const gs = window.__ES.scene.getScene('Game');
  const step = (n, ms = 33) => { for (let i = 0; i < n; i++) gs.update(0, ms); };
  const run = async (route, tiers) => {
    await window.__only('guard', route, tiers);
    const g = gs.weapons.owned.get('guard');
    const px = gs.player.x, py = gs.player.y;
    const cluster = [];
    for (let i = 0; i < 6; i++) cluster.push(window.__slime(px + (Math.random() - 0.5) * 30, py + 175 + i * 12));
    const side = window.__slime(px + 138, py); // 第三圈（满级约 144）以内、第二圈以外
    const hp0 = cluster.map((e) => e.hp);
    const s0 = side.hp;
    g.pulseT = 0;
    step(40);
    return {
      ridge: g.ridgeCount || 0, dir: g.ridgeDir !== undefined ? +g.ridgeDir.toFixed(2) : null,
      clusterHurt: cluster.filter((e, i) => e.hp < hp0[i]).length,
      clusterDmg: Math.round(cluster.reduce((a, e, i) => a + hp0[i] - e.hp, 0)),
      sideDmg: Math.round(s0 - side.hp),
    };
  };
  const res = { star: await run('earth.defense', 0), offense: await run('earth.offense', 1) };
  // 末峰：只有一只怪也吃满（岩脊 + 末峰合计 = ridgePeak × 基础伤害）
  await window.__only('guard', 'earth.offense', 2);
  const g = gs.weapons.owned.get('guard');
  const lone = window.__slime(gs.player.x + 230, gs.player.y);
  g.pulseT = 0;
  step(40);
  const base = g.stats.damage * gs.player.stats.damageMul;
  res.peakHits = g.peakHits || 0;
  res.loneRidgeTotal = g.ridgeHit ? Math.round(g.ridgeHit.get(lone.serial) || 0) : null;
  res.loneExpect = Math.round(base * g.mod('ridgePeak', 4));
  // 没目标：退回基础第三震
  gs.enemies.releaseAll();
  const rc = g.ridgeCount;
  const qc = g.quakeCount;
  g.pulseT = 0;
  step(30);
  res.noTargetRidge = g.ridgeCount - rc;
  res.noTargetQuake = g.quakeCount - qc;
  return res;
});
await page.screenshot({ path: `${out}/forms-earth.png` });

// thunder：电守
report.thunder = await page.evaluate(async () => {
  const gs = window.__ES.scene.getScene('Game');
  const step = (n, ms = 33) => { for (let i = 0; i < n; i++) gs.update(0, ms); };
  await window.__only('chain', 'thunder.defense', 1);
  const c = gs.weapons.owned.get('chain');
  const px = gs.player.x, py = gs.player.y;
  for (let i = 0; i < 18; i++) window.__slime(px + 190 + (i % 6) * 30, py - 60 + Math.floor(i / 6) * 50); // 都在屏幕里（只打看得见的怪）
  c.timer = 0;
  step(1);
  const res = { stored: c.chargeStored || 0, charge: c.charge || 0 };
  // 近敌越界 → 立刻放电
  const near = window.__slime(px - 100, py);
  const hp0 = near.hp;
  c.timer = 99; // 这段时间不放普通连锁
  step(2);
  res.used = c.chargeUsed || 0;
  res.guardHits = c.chargeGuardHits || 0;
  res.nearHurt = near.hp < hp0;
  res.chargeAfter = c.charge || 0; // 放电不充能
  // 没人靠近：2 秒后自己放掉
  gs.enemies.releaseAll();
  for (let i = 0; i < 6; i++) window.__slime(px + 190 + i * 30, py);
  c.charge = 1; c.chargeT = 2;
  step(20);
  res.heldAfter0_6s = c.charge;
  step(60);
  res.releasedAfterHold = c.charge === 0;
  // 回路
  const { awakenDef } = await import('./src/config/mains.js');
  c.awakenWith(awakenDef('chain', 'thunder.defense', 1));
  gs.enemies.releaseAll();
  const t1 = window.__slime(px - 100, py);
  const t2 = window.__slime(px - 200, py + 40);
  gs.combat.status.shock(t2, 5);
  c.charge = 1; c.chargeT = 2;
  const loops0 = c.chargeLoops || 0;
  const h2 = t2.hp;
  step(2);
  res.loops = (c.chargeLoops || 0) - loops0;
  res.loopHurt = t2.hp < h2;
  return res;
});

// resume：读档
report.resume = await page.evaluate(async () => {
  const gs = window.__ES.scene.getScene('Game');
  const { snapshot, restore } = await import('./src/systems/run-save.js');
  gs.mainWeapon = 'flame';
  await window.__only('flame', 'fire.defense', 2);
  const f = gs.weapons.owned.get('flame');
  f.emberT = 1.23;
  f.emberG = f.emberG || null;
  const dmg0 = f.awakenDmg;
  const snap = JSON.parse(JSON.stringify(snapshot(gs)));
  restore(gs, snap);
  const r = gs.weapons.owned.get('flame');
  const res = {
    route: r.route, awaken: r.awaken, dmgSame: Math.abs(r.awakenDmg - dmg0) < 1e-9, blast: r.mod('emberBlast', 0), emberT: r.emberT,
    warn: (gs.restoreWarnings || []).length,
  };
  // 旧档：有档数、没有路线 → 原路线
  const old = JSON.parse(JSON.stringify(snap));
  for (const s of old.weapons) { delete s.route; delete s.state; }
  restore(gs, old);
  const o = gs.weapons.owned.get('flame');
  res.oldRoute = o.route;
  res.oldTwin = o.mod('twinCone', false);
  res.oldEmber = o.mod('emberEvery', 0);
  // 未知路线：保留记录 + 提示，不应用效果
  const bad = JSON.parse(JSON.stringify(snap));
  for (const s of bad.weapons) if (s.id === 'flame') s.route = 'fire.sideways';
  restore(gs, bad);
  const u = gs.weapons.owned.get('flame');
  res.unknownKept = u.route === 'fire.sideways' && u.awaken === 2 && u.routeUnknown === true;
  res.unknownWarn = (gs.restoreWarnings || []).length;
  res.unknownNoEffect = u.mod('emberBlast', 0) === 0 && u.awakenDmg === 1;
  res.unknownRoundTrip = snapshot(gs).weapons.find((s) => s.id === 'flame').route === 'fire.sideways';
  const ac = []; gs.upgrades.awakenChoice(ac);
  res.unknownNoCard = ac.length === 0;
  // 电荷保留
  gs.mainWeapon = 'chain';
  await window.__only('chain', 'thunder.defense', 1);
  const c = gs.weapons.owned.get('chain');
  c.charge = 1; c.chargeT = 0.7;
  restore(gs, JSON.parse(JSON.stringify(snapshot(gs))));
  const c2 = gs.weapons.owned.get('chain');
  res.charge = c2.charge;
  res.chargeT = c2.chargeT;
  gs.mainWeapon = 'flame';
  return res;
});

// debug：测试面板路线切换
report.debug = await page.evaluate(async () => {
  const { MAIN_WEAPONS } = await import('./src/config/mains.js');
  const gs = window.__ES.scene.getScene('Game');
  await window.__only('flame');
  const dbg = window.__ES.scene.getScene('Debug');
  dbg.gs = gs; // 面板没打开过时 create() 还没跑
  const m = MAIN_WEAPONS.find((x) => x.id === 'flame');
  const seq = [];
  for (let i = 0; i < 3; i++) {
    dbg.toggleAwakened(m);
    const a = gs.weapons.owned.get('awk:flame');
    seq.push(a ? `${a.route}:${a.awaken}` : 'none');
  }
  const starter = gs.weapons.owned.get('flame');
  return { seq, starterUntouched: !!starter && starter.awaken === 0 && !starter.route };
});

} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}

const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg + ' ' + JSON.stringify(report)); };
const R = report;
A(R.routes && R.routes.unique && R.routes.starOk && R.routes.ids.length === 18, '路线：9 条原路线 + 9 条新路线（4 条开放 + 5 条框架），ID 唯一');
A(R.routes && ['fire.defense', 'thunder.defense', 'earth.offense', 'light.defense'].every((x) => R.routes.alt.includes(x)), '新路线应为火守 / 电守 / 土攻 / 光守');
const F = R.flow || {};
A(F.cards === 1 && F.routes && F.routes.length === 2, '第一次觉醒只出一张二选一卡');
A(F.panel && F.panel.length === 2 && F.panelBack && F.panelItems === 2, '觉醒方向面板：两个方向 + 返回');
A(F.backSame && F.pendingInPanel === 1 && F.pendingAfterBack === 1, '返回恢复原三张卡，不重抽、不扣升级');
A(F.route === 'fire.defense' && F.awaken === 1 && F.pendingAfterPick === 0 && F.ember > 0, '确认守势后才消耗升级并生效');
A(F.second && F.second.length === 1 && F.second[0].startsWith('fire.defense:回燃:false'), '二觉只出同一路线的下一档');
A(F.rejectWrongRoute && F.rejectSkip, '换路线 / 越级的确认应被拒绝');
A(F.awaken2 === 2 && F.blast > 0 && F.third === 0, '二觉生效后不再出觉醒卡');
const Fi = R.fire || {};
A(Fi.dropped && Fi.slowCrossHits === 1, '余烬弧：慢慢穿进穿出只烧一次');
A(Fi.fastCrossHits === 1, '余烬弧：一帧跳过也算穿过');
A(Fi.outsideAngleHits === 0, '余烬弧：角度外不算');
A(Fi.blasts === 1 && Fi.arcConsumed && Fi.runnerAlsoArcHit === 0, '回燃：第一个往里越线的引爆一次、弧消失、越线者不双算');
A(Fi.bystanderPushed > 15, '回燃：弧外侧的敌人被往外推');
const E = R.earth || {};
A(E.offense && E.offense.ridge === 1 && E.star && E.star.ridge === 0, '土攻第三震是岩脊，原路线不是');
A(E.offense && Math.abs(E.offense.dir - Math.PI / 2) < 0.45, '岩脊朝敌人最密的方向（下方）');
A(E.offense && E.offense.clusterHurt >= 4 && E.offense.clusterDmg > E.star.clusterDmg, '岩脊打到远处的密集怪群，比整圈打得多');
A(E.offense && E.star && E.offense.sideDmg < E.star.sideDmg, '攻势侧面覆盖更薄（侧面的怪少挨打）');
A(E.peakHits >= 1 && E.loneRidgeTotal === E.loneExpect, '末峰：单体也吃满，已被岩脊打过的只补差额');
A(E.noTargetRidge === 0 && E.noTargetQuake === 1, '没有目标时退回基础第三震');
const T = R.thunder || {};
A(T.stored === 1 && T.charge === 1, '电守：最后一跳存成 1 格电荷');
A(T.used === 1 && T.guardHits === 1 && T.nearHurt && T.chargeAfter === 0, '电守：近敌越界立刻放电，放电不充能');
A(T.heldAfter0_6s === 1 && T.releasedAfterHold, '电守：没人靠近时 2 秒后自己放掉');
A(T.loops === 1 && T.loopHurt, '回路：沿感电的敌人折返一次');
const Re = R.resume || {};
A(Re.route === 'fire.defense' && Re.awaken === 2 && Re.dmgSame && Re.blast > 0 && Math.abs(Re.emberT - 1.23) < 1e-6 && Re.warn === 0, '读档：路线、档数、倍率、冷却原样恢复');
A(Re.oldRoute === 'fire.offense' && Re.oldTwin === true && Re.oldEmber === 0, '旧档（无路线）映射到原路线');
A(Re.unknownKept && Re.unknownWarn === 1 && Re.unknownNoEffect && Re.unknownRoundTrip && Re.unknownNoCard, '未知路线：保留记录、提示、不应用、不再出卡');
A(Re.charge === 1 && Math.abs(Re.chargeT - 0.7) < 1e-6, '读档保留电荷和计时');
const D = R.debug || {};
A(D.seq && D.seq.join() === 'fire.offense:2,fire.defense:2,none' && D.starterUntouched, '测试面板：原路线 → 守势 → 移除，不影响正式起始技能');

report.errors = errs;
console.log(JSON.stringify(report, null, 1));
await browser.close();
