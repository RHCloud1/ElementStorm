// 设计指导里功能项的回归（ES-BAL-02 / ES-SAVE-01 / ES-REACT-01 / ES-FORM-02 / ES-PILOT-01）：
//   ledger     战斗记账：有效 + 溢出 = 结算前伤害；同一只怪只算一次击杀；直接 / 次级分开；事件日志带 cast 和 target serial
//   taken      玩家受伤分碰撞 / 弹幕
//   report     结算战报数据 + GameOver 浮层显示形态数字
//   labels     反应飘字：第一次一定飘，之后同种反应全屏限频，次数照常记
//   hints      扩散提示和实际结算一致（风 + 光 / 暗 / 电 / 冰 / 土不提示）
//   pairKeys   融合配方稳定 ID：唯一；新档按 key、旧档按序号恢复；不存在的 key 提示
//   tips       关卡开场：第 2 关提示"水蛭常湿，适合导电"
//   awakenStats 觉醒出现时间统计写进存档
//   lightDefense 光守：近敌越线转火、原目标保留专注、锁回
// 用法（CI：tools/test/ci.sh）：node check-ledger.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M10
 * @feature ES-BAL-02.c, ES-SAVE-01.b, ES-REACT-01.c, ES-FORM-02.b, ES-PILOT-01.b
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见上；断言失败写进 errors
 * @depends M01 M04 M07 M08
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
await page.evaluate(() => { window.__ES.scene.getScene('Menu').startStage(2, true, 'chain'); });
await page.waitForFunction(() => window.__ES?.scene.getScene('Game')?.sys.isActive() && window.__ES.scene.getScene('Hud')?.sys.isActive(), null, { timeout: 20000 });
await page.waitForTimeout(800);

const report = {};
try {

report.tips = await page.evaluate(() => window.__ES.scene.getScene('Hud').stageTips || null);

await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  gs.spawner.update = () => {};
  gs.bosses.update = () => {};
  gs.bosses.schedule = null;
  gs.openLevelUp = () => {};
  gs.player.stats.maxHp = gs.player.hp = 1e7;
  window.__slime = (x, y, hp = 1e6) => { const e = gs.enemies.spawn('slime', x, y, hp); e.speed = 0; return e; };
  window.__clear = () => {
    gs.enemies.releaseAll();
    const w = gs.weapons;
    for (const inst of w.owned.values()) inst.destroy();
    w.owned.clear();
    w.consumed.clear();
  };
});

// ledger
report.ledger = await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  const L = gs.combat.ledger;
  window.__clear();
  L.log = true;
  L.events.length = 0;
  gs.weapons.add('chain');
  const c = gs.weapons.owned.get('chain');
  c.level = 5;
  const px = gs.player.x, py = gs.player.y;
  // 一只血很少的怪（必然溢出）+ 一只血厚的
  const weak = window.__slime(px + 120, py, 0.001);
  window.__slime(px + 200, py, 1e6);
  const weakSerial = weak.serial;
  const before = L.summary();
  const killsBefore = gs.run.kills;
  c.timer = 0;
  gs.update(0, 33);
  const after = L.summary();
  // 同一只已经死掉的怪再打一次：不应再记击杀
  gs.combat.kill(weak);
  const row = after.rows.find((r) => r.name === '连锁闪电');
  const evs = L.events.filter((e) => e.src === '连锁闪电');
  const sumAmt = evs.reduce((a, e) => a + e.amt, 0);
  const b0 = before.rows.find((r) => r.name === '连锁闪电');
  const effPlusOver = (row ? row.eff + row.over : 0) - (b0 ? b0.eff + b0.over : 0);
  return {
    hasRow: !!row, over: row && row.over, kills: after.kills - before.kills, runKills: gs.run.kills - killsBefore, killsAfterRepeat: L.kills - before.kills,
    events: evs.length, castIds: [...new Set(evs.map((e) => e.cast))].length, hasTargetSerial: evs.some((e) => e.target === weakSerial),
    sumMatches: Math.abs(sumAmt - effPlusOver) < 2, direct: row && row.direct > 0,
  };
});

// taken：碰撞 / 弹幕
report.taken = await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  const p = gs.player;
  p.taken = null;
  p.invuln = 0; p.shieldT = 0;
  p.takeDamage(10, 'contact');
  p.invuln = 0;
  p.takeDamage(7, 'shot');
  p.invuln = 0;
  return { ...p.taken };
});

// labels：满屏潮湿 + 风 → 扩散很多次，但飘字限频
report.labels = await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  window.__clear();
  const c = gs.combat;
  c.reactionCount = 0;
  c.reactionLabels = 0;
  const firstBefore = c.ledger.reactions['扩散'];
  const px = gs.player.x, py = gs.player.y;
  const es = [];
  for (let i = 0; i < 40; i++) { const e = window.__slime(px + (i % 8) * 30 - 100, py + Math.floor(i / 8) * 30 - 60); c.status.wet(e, 99); es.push(e); }
  gs.weapons.add('tornado');
  gs.weapons.owned.get('tornado').level = 5;
  for (let i = 0; i < 60; i++) gs.update(0, 33);
  return { firstSeenBefore: firstBefore !== undefined, swirls: c.ledger.reactions['扩散'] || 0, count: c.reactionCount, labels: c.reactionLabels };
});
await page.screenshot({ path: `${out}/ledger-labels.png` });

// hints：扩散提示与实际一致
report.hints = await page.evaluate(async () => {
  const { reactionsBetween } = await import('./src/config/elements.js');
  const res = {};
  for (const o of ['fire', 'poison', 'water', 'thunder', 'ice', 'earth', 'light', 'void']) res[o] = reactionsBetween('wind', o).includes('swirl');
  return res;
});

// pairKeys
report.pairKeys = await page.evaluate(async () => {
  const { PAIRS, pairByKey } = await import('./src/config/fusions.js');
  const { snapshot, restore } = await import('./src/systems/run-save.js');
  const gs = window.__ES.scene.getScene('Game');
  const keys = PAIRS.map((p) => p.key);
  window.__clear();
  gs.weapons.starter = 'chain';
  gs.mainWeapon = 'chain';
  gs.weapons.add('chain');
  gs.weapons.owned.get('chain').level = 5;
  for (const id of ['tornado', 'flame']) { gs.weapons.add(id); gs.weapons.owned.get(id).level = 5; }
  const pair = PAIRS.find((p) => p.name === '火焰旋风');
  gs.weapons.fuse('tornado', 'flame', pair);
  const snap = JSON.parse(JSON.stringify(snapshot(gs)));
  const ws = snap.weapons.find((s) => s.id === 'tornado');
  const res = { unique: new Set(keys).size === keys.length, count: keys.length, savedKey: ws.pairKey, lookup: pairByKey(ws.pairKey) === pair };
  // 新档：故意把序号写错，按 key 仍恢复对
  ws.pair = 0;
  restore(gs, JSON.parse(JSON.stringify(snap)));
  res.byKey = gs.weapons.owned.get('tornado').fusion === pair;
  // 旧档：没有 key，按序号
  const old = JSON.parse(JSON.stringify(snap));
  for (const s of old.weapons) { s.pair = s.pairKey ? PAIRS.indexOf(pairByKey(s.pairKey)) : -1; delete s.pairKey; }
  restore(gs, old);
  res.byIndex = gs.weapons.owned.get('tornado').fusion === pair;
  // 不存在的 key：提示、按未融合恢复
  const bad = JSON.parse(JSON.stringify(snap));
  for (const s of bad.weapons) if (s.pairKey) s.pairKey = 'fire+nothing';
  restore(gs, bad);
  res.badWarn = (gs.restoreWarnings || []).length;
  res.badUnfused = !gs.weapons.owned.get('tornado').fusion;
  return res;
});

// report：结算战报（数据 + 浮层）
report.report = await page.evaluate(async () => {
  const { awakenDef } = await import('./src/config/mains.js');
  const gs = window.__ES.scene.getScene('Game');
  window.__clear();
  gs.weapons.starter = 'chain';
  gs.weapons.add('chain');
  const c = gs.weapons.owned.get('chain');
  c.level = 5;
  c.route = 'thunder.defense';
  c.awakenWith(awakenDef('chain', 'thunder.defense', 0));
  const px = gs.player.x, py = gs.player.y;
  for (let i = 0; i < 18; i++) window.__slime(px + 240 + (i % 6) * 35, py - 60 + Math.floor(i / 6) * 50);
  c.timer = 0;
  gs.update(0, 33);
  window.__slime(px - 100, py);
  c.timer = 99;
  gs.update(0, 33); gs.update(0, 33);
  const r = gs.battleReport();
  return { rows: r.rows.length, total: r.total > 0, forms: r.forms, taken: r.taken, hasReactions: typeof r.reactions === 'object' };
});
await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  gs.scene.pause();
  gs.scene.launch('GameOver', { victory: false, time: 100, kills: 5, level: 3, gold: 1, stage: gs.stage, reward: null, hasNext: false, reviveCost: null, wallet: 0, report: gs.battleReport(), onRestart: () => {}, onMenu: () => {} });
});
await page.waitForFunction(() => window.__ES.scene.getScene('GameOver')?.reportButton, null, { timeout: 20000 });
report.reportUi = await page.evaluate(() => {
  const s = window.__ES.scene.getScene('GameOver');
  s.openReport(window.__ES.scene.getScene('Game').battleReport());
  return { lines: s.reportLines };
});
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/ledger-report.png` });
await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  gs.scene.stop('GameOver');
  gs.scene.resume();
});

// awakenStats：endRun 写进存档
report.awakenStats = await page.evaluate(async () => {
  const { Save } = await import('./src/systems/save.js');
  const gs = window.__ES.scene.getScene('Game');
  const n0 = (Save.data.runStats || []).length;
  gs.run.awakenAt = 123;
  const id = gs.run.id;
  Save.recordRunStats({ id, main: 'chain', stage: 2, victory: false, time: 200, awakenAt: 123 });
  Save.recordRunStats({ id, main: 'chain', stage: 2, victory: true, time: 300, awakenAt: 123 }); // 同一局覆盖
  const list = Save.data.runStats;
  return { added: list.length - n0, last: list[list.length - 1], summary: Save.awakenSummary() };
});

// lightDefense：光守
report.lightDefense = await page.evaluate(async () => {
  const { awakenDef } = await import('./src/config/mains.js');
  const gs = window.__ES.scene.getScene('Game');
  window.__clear();
  gs.weapons.starter = 'laser';
  gs.weapons.add('laser');
  const L = gs.weapons.owned.get('laser');
  L.level = 5;
  L.route = 'light.defense';
  L.awakenWith(awakenDef('laser', 'light.defense', 0));
  const px = gs.player.x, py = gs.player.y;
  const far = window.__slime(px + 260, py);
  for (let i = 0; i < 30; i++) gs.update(0, 33); // 1 秒：锁定远处的怪、叠专注
  const b = L.beams[0];
  const res = { lockedFar: b.target === far, focusBefore: +(b.focusT || 0).toFixed(2) };
  const near = window.__slime(px - 90, py, 1e6);
  gs.update(0, 33);
  res.switched = b.target === near && b.guarding === true;
  gs.update(0, 33);
  res.mark = !!(L.guardMark && L.guardMark.visible);
  for (let i = 0; i < 24; i++) gs.update(0, 33); // 0.8 秒：转火结束
  res.returned = b.target === far;
  res.focusAfter = +(b.focusT || 0).toFixed(2);
  res.switches = L.guardSwitches || 0;
  res.returns = L.guardReturns || 0;
  return res;
});

} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}

const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg + ' ' + JSON.stringify(report)); };
const R = report;
A(R.tips && R.tips.some((t) => t.includes('水蛭') && t.includes('导电')), '第 2 关开场应提示水蛭常湿、适合导电');
const Lg = R.ledger || {};
A(Lg.hasRow && Lg.over > 0 && Lg.direct, '记账：连锁闪电有一行，打残血怪有溢出，直接伤害记在直接');
A(Lg.kills === Lg.runKills && Lg.killsAfterRepeat === Lg.kills, '记账：击杀和 run.kills 一致，重复 kill 不再计');
A(Lg.events > 0 && Lg.castIds === 1 && Lg.hasTargetSerial && Lg.sumMatches, '事件日志：同一次施放一个 cast ID、目标用 serial、伤害合计 = 有效 + 溢出');
A(R.taken && R.taken.contact === 10 && R.taken.shot === 7 && R.taken.hits === 2, '玩家受伤分碰撞 / 弹幕');
const Lb = R.labels || {};
A(Lb.swirls >= 6 && Lb.labels < Lb.swirls / 2 && Lb.labels >= 1, `反应飘字限频：扩散 ${Lb.swirls} 次、飘字 ${Lb.labels} 次`);
const H = R.hints || {};
A(H.fire && H.poison && H.water && !H.thunder && !H.ice && !H.earth && !H.light && !H.void, '扩散提示只对火 / 毒 / 水');
const P = R.pairKeys || {};
A(P.unique && P.count === 36 && P.savedKey === 'fire+wind' && P.lookup, '配方 ID 唯一、存档写 key');
A(P.byKey && P.byIndex, '新档按 key、旧档按序号恢复');
A(P.badWarn === 1 && P.badUnfused, '不存在的 key：提示 + 按未融合恢复');
const Rp = R.report || {};
A(Rp.rows > 0 && Rp.total && Rp.forms && Rp.forms.some((f) => f.includes('蓄电')), '战报：有技能输出行和电守形态数据');
A(R.reportUi && R.reportUi.lines.some((l) => l.includes('受到的伤害')) && R.reportUi.lines.some((l) => l.includes('蓄电')), '结算浮层显示受伤和形态数字');
A(R.reportUi && !R.reportUi.lines.some((l) => l.startsWith('风·')), '扩散这类命中引起的反应伤害应算给触发它的技能（旋风），不单列"风·其他"');
const As = R.awakenStats || {};
A(As.added === 1 && As.last && As.last.victory === true && As.last.awakenAt === 123 && As.summary.runs >= 1, '觉醒统计：同一局覆盖、写进存档');
const Ld = R.lightDefense || {};
A(Ld.lockedFar && Ld.switched && Ld.mark && Ld.returned && Ld.switches === 1 && Ld.returns === 1, '光守：近敌越线转火、原目标光印、锁回');
A(Ld.focusAfter >= Ld.focusBefore * 0.5 - 0.05 && Ld.focusAfter > 0, '光守：锁回后保留一半专注');

report.errors = errs;
console.log(JSON.stringify(report, null, 1));
await browser.close();
