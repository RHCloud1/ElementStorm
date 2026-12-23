// 无尽压力分段（Codex D18 §3，config/endless.js PRESSURE，systems/endless-pressure.js）。逻辑由脚本按 1/30 秒推进（场景暂停），
// 玩家无敌、升级 / 遗物弹窗关掉；每秒清掉非首领 / 非精英的普通怪（不然同屏满了就不再刷，看不出刷怪构成）。
//   A 独立无尽（新档、第 1 关、固定种子）：
//     0～60 秒不刷精英、不混怪；第 60 秒首领，血量 = 基础 × enemyHpMul × 0.6（早期校准）
//     4:40～5:30：5:00 前没有精英 / 远程；5:00 弹「远程怪和精英加入」，之后出现远程怪（份额约 10%）和精英；同屏远程不超过 14
//     9:50～10:40：10:00 弹提醒，金属（铆甲爬虫）和突进（冰狼）混入
//     14:50～16:30：15:00 起精英成对出现、词缀按顺序轮换（同一对词缀不同）
//     19:50～22:10：20:00、22:00 各一波特殊怪群（18 格空 3 格 = 15 只，围成一圈、有缺口）；首领同屏最多 1 名（≤ 2）
//     29:50～32:00：30:00 起不再有怪群；高压波（刷怪 ×1.6）/ 喘息期（×0.45）交替，高压段刷怪明显多于喘息段
//   B 读档：独立无尽 16:00 的快照恢复 → 直接在「精英成对」段，不重弹阶段提醒
//   C 通关续战（第 3 关，主线打了 400 秒转无尽）：起始在第 0 段、精英照旧；远程用本关自己的火焰小鬼，金属不另加（本关已混金属）；
//     首领血量不打折；按无尽时间 5:00（战斗时间 700 秒）弹提醒，主线时间不算进分段
//   D 主线（非无尽）不受影响：没有混怪、spawner.waveMul = 1、首领血量不打折
// 用法（CI：tools/test/ci.sh）：node check-endless-pressure.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M12
 * @feature ES-ENDPRESS-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends systems/endless-pressure.js, config/endless.js PRESSURE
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
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const report = {};

// 开一局，暂停实时循环，装好记录器
async function start(data) {
  await page.evaluate((data) => {
    const sm = window.__ES.scene;
    for (const k of ['LevelUp', 'Pause', 'ActiveTip', 'GameOver', 'Hud']) { const s = sm.getScene(k); if (s && (s.sys.isActive() || s.sys.isPaused())) sm.stop(k); }
    const g = sm.getScene('Game');
    if (g && g.enemies) g.enemies.__old = true;
    if (g && g.sys.isActive()) g.scene.restart(data); else sm.getScene('Menu').scene.start('Game', data);
  }, data);
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.enemies && !g.enemies.__old && g.pressure; }, null, { timeout: 20000 });
  await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    gs.scene.pause();
    const hud = window.__ES.scene.getScene('Hud');
    window.__said = [];
    if (hud) {
      hud.scene.pause();
      const sd = hud.showDiscovery.bind(hud);
      hud.showDiscovery = (t) => { window.__said.push({ t: +(gs.run.time - (gs.run.endlessAt || 0)).toFixed(1), text: t }); return sd(t); };
    }
    gs.openLevelUp = () => {};
    gs.openRelic = () => {};
    gs.openActiveTip = () => { gs.activeTip = null; };
    gs.endRun = () => {};
    gs.player.stats.maxHp = gs.player.hp = 1e9;
    gs.player.takeDamage = () => {};
    gs.weapons.owned.forEach((x) => { x.update = () => {}; });
    gs.snapT = 1e9;
    // 刷怪记录：[战斗时间, 类型, 是否精英]
    const log = (window.__log = []);
    const sp0 = gs.enemies.spawn.bind(gs.enemies);
    gs.enemies.spawn = (id, x, y, h, d) => { const e = sp0(id, x, y, h, d); if (e) log.push({ t: gs.run.time, id, x: e.x - gs.player.x, y: e.y - gs.player.y }); return e; };
    const el0 = gs.bosses.spawnElite.bind(gs.bosses);
    window.__elites = [];
    // 对象池会复用敌人对象：用 serial（每次生成唯一）认新刷出来的，不在对象上留标记
    gs.bosses.spawnElite = (ids) => { const s0 = gs.enemies.serialSeq || 0; el0(ids); let last = null; gs.enemies.pool.forEachActive((e) => { if (e.elite && e.serial > s0) last = e; }); window.__elites.push({ t: +gs.run.time.toFixed(2), type: last && last.typeId, affixes: last && last.affixes ? last.affixes.slice() : null }); };
    window.__bosses = [];
    const sb0 = gs.bosses.spawnBoss.bind(gs.bosses);
    gs.bosses.spawnBoss = (id) => { sb0(id); const b = gs.bosses.boss; if (b) window.__bosses.push({ t: +gs.run.time.toFixed(1), id: gs.bosses.bossId, maxHp: Math.round(b.maxHp), index: gs.bosses.bossIndex }); };
    window.__maxRanged = 0;
    window.__maxBosses = 0;
  });
}

// 推进 sec 秒（每秒清普通怪；首领 killBoss 秒后打死）
const advance = (sec, opt = {}) => page.evaluate(({ sec, opt }) => {
  const gs = window.__ES.scene.getScene('Game');
  const run = gs.run;
  const stop = run.time + sec;
  let clearT = 1;
  while (run.time < stop) {
    gs.step(0, 1000 / 30);
    clearT -= 1 / 30;
    if (clearT <= 0) {
      clearT = 1;
      let ranged = 0, bosses = 0;
      const set = gs.pressure.types.ranged;
      gs.enemies.pool.forEachActive((e) => { if (e.dead) return; if (set.includes(e.typeId)) ranged++; if (e.boss) bosses++; });
      window.__maxRanged = Math.max(window.__maxRanged, ranged);
      window.__maxBosses = Math.max(window.__maxBosses, bosses);
      if (!opt.keep) gs.enemies.pool.forEachActive((e) => { if (!e.boss && !e.elite && !e.dead) gs.enemies.release(e); });
      const b = gs.bosses.boss;
      const born = (e) => { if (e.__bs !== e.serial) { e.__bs = e.serial; e.__born = run.time; } return e.__born; };
      if (b && !b.dead && opt.killBoss !== undefined && run.time - born(b) >= opt.killBoss) {
        gs.bosses.onKill(b);
        gs.enemies.release(b);
      }
      // 精英也定期清掉（只看刷出来的节奏）
      gs.enemies.pool.forEachActive((e) => { if (e.elite && !e.dead && run.time - born(e) > 8) gs.enemies.release(e); });
    }
  }
  return +run.time.toFixed(2);
}, { sec, opt });
const jump = (t) => page.evaluate((t) => { const gs = window.__ES.scene.getScene('Game'); gs.run.time = (gs.run.endlessAt || 0) + t; window.__log.length = 0; }, t);
const counts = (from, to) => page.evaluate(({ from, to }) => {
  const gs = window.__ES.scene.getScene('Game');
  const at = gs.run.endlessAt || 0;
  const c = {};
  let n = 0;
  for (const r of window.__log) { const t = r.t - at; if (t < from || t >= to) continue; c[r.id] = (c[r.id] || 0) + 1; n++; }
  return { n, c };
}, { from, to });

try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });

  // ---------- A 独立无尽 ----------
  await start({ stage: 1, main: 'chain', endless: 'solo', seed: 20261216 });
  const a = (report.solo = {});
  await advance(70, { killBoss: 5 });
  a.early = await page.evaluate(async () => {
    const { ENEMIES, enemyHpMul } = await import('./src/config/enemies.js');
    const gs = window.__ES.scene.getScene('Game');
    const b = window.__bosses[0];
    return { elites: window.__elites.length, mixed: { ...gs.pressure.stats.mixed }, phase: gs.pressure.phase, boss: b, expect: b ? Math.round(ENEMIES[b.id].hp * enemyHpMul(b.t) * 0.6) : null, eliteFrom: gs.bosses.eliteFrom };
  });
  a.early.counts = await counts(0, 70);

  await jump(280);
  await page.evaluate(() => { window.__elites.length = 0; window.__said.length = 0; window.__maxRanged = 0; });
  await advance(19.5, { killBoss: 1 }); // 停在 5:00 之前（推进按整帧，20 秒会多走一帧跨进 5:00）
  a.pre5 = { elites: await page.evaluate(() => window.__elites.length), counts: await counts(280, 300), phase: await page.evaluate(() => window.__ES.scene.getScene('Game').pressure.phase) };
  await advance(60, { killBoss: 1, keep: true });
  a.p5 = await page.evaluate(() => ({ phase: window.__ES.scene.getScene('Game').pressure.phase, said: window.__said.map((s) => s.text), elites: window.__elites.map((e) => e.t), maxRanged: window.__maxRanged }));
  a.p5.counts = await counts(300, 360);
  await advance(40, { killBoss: 1 });
  a.p5.counts2 = await counts(360, 400);

  await jump(590);
  await page.evaluate(() => { window.__said.length = 0; });
  await advance(50, { killBoss: 1 });
  a.p10 = { said: await page.evaluate(() => window.__said.map((s) => s.text)), before: await counts(590, 600), after: await counts(600, 640) };

  await jump(890);
  await page.evaluate(() => { window.__said.length = 0; window.__elites.length = 0; });
  await advance(130, { killBoss: 1 });
  a.p15 = await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); return { said: window.__said.map((s) => s.text), elites: window.__elites.slice(), pairs: gs.pressure.stats.pairs, pairFlag: gs.bosses.elitePair }; });

  await jump(1190);
  await page.evaluate(() => { window.__said.length = 0; window.__maxBosses = 0; });
  const sw0 = await page.evaluate(() => window.__ES.scene.getScene('Game').pressure.stats.swarms);
  await advance(140, { killBoss: 30 });
  a.p20 = await page.evaluate((sw0) => {
    const gs = window.__ES.scene.getScene('Game');
    const at = gs.run.endlessAt || 0;
    // 怪群那一帧刷出来的：同一时刻、同类型、方向是 20° 的整数倍（贴着屏幕边一圈，离玩家远近不一）
    const groups = {};
    for (const r of window.__log) { const g = Math.atan2(r.y, r.x) * 9 / Math.PI; if (Math.abs(g - Math.round(g)) > 0.01) continue; const k = r.t.toFixed(3) + '|' + r.id; (groups[k] = groups[k] || []).push(r); }
    const rings = Object.entries(groups).filter(([, v]) => v.length >= 10).map(([k, v]) => {
      const angs = v.map((r) => Math.atan2(r.y, r.x)).sort((p, q) => p - q);
      let gap = 0;
      for (let i = 0; i < angs.length; i++) gap = Math.max(gap, ((angs[(i + 1) % angs.length] - angs[i]) + Math.PI * 2) % (Math.PI * 2) || Math.PI * 2);
      return { t: +(+k.split('|')[0] - at).toFixed(1), id: k.split('|')[1], n: v.length, maxGapDeg: Math.round(gap * 180 / Math.PI) };
    });
    return { said: window.__said.map((s) => s.text), swarms: gs.pressure.stats.swarms - sw0, rings, maxBosses: window.__maxBosses };
  }, sw0);

  await jump(1790);
  await advance(0.05, {}); // 从 22:00 直接跳到 29:50 会先来一波 22:00 之后的怪群（跳时间才有，实际不会），先走掉这一帧
  await page.evaluate(() => { window.__said.length = 0; });
  const sw1 = await page.evaluate(() => window.__ES.scene.getScene('Game').pressure.stats.swarms);
  await advance(130, { killBoss: 1 });
  a.p30 = await page.evaluate((sw1) => { const gs = window.__ES.scene.getScene('Game'); return { said: window.__said.map((s) => s.text), swarms: gs.pressure.stats.swarms - sw1, waveMul: gs.spawner.waveMul, phase: gs.pressure.phase }; }, sw1);
  a.p30.high = await counts(1800, 1840);
  a.p30.low = await counts(1842, 1860);
  a.p30.high2 = await counts(1860, 1900);

  // ---------- B 读档：独立无尽 16:00 ----------
  await jump(960);
  await advance(1, {});
  const snapOk = await page.evaluate(async () => {
    const { snapshot } = await import('./src/systems/run-save.js');
    const gs = window.__ES.scene.getScene('Game');
    window.__snap = JSON.parse(JSON.stringify(snapshot(gs)));
    return window.__snap.run.endlessMode;
  });
  await start({ resume: await page.evaluate(() => window.__snap) });
  await advance(2, {});
  report.resume = await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); return { snapMode: gs.run.endlessMode, t: Math.round(gs.run.time), phase: gs.pressure.phase, pair: gs.bosses.elitePair, said: window.__said.map((s) => s.text), eliteFrom: gs.bosses.eliteFrom }; });
  report.resume.snapOk = snapOk;

  // ---------- C 通关续战（第 3 关） ----------
  await start({ stage: 3, main: 'chain', seed: 7 });
  await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    gs.run.time = 400;
    gs.run.victory = true;
    gs.startEndless();
    gs.scene.pause();
  });
  await advance(2, {});
  report.cont = await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); const p = gs.pressure; return { phase: p.phase, types: p.types, eliteFrom: gs.bosses.eliteFrom, endlessAt: gs.run.endlessAt, mix: p.mix }; });
  await page.evaluate(() => { window.__said.length = 0; window.__bosses.length = 0; });
  await advance(70, { killBoss: 1 });
  report.cont.boss = await page.evaluate(async () => { const { ENEMIES, enemyHpMul } = await import('./src/config/enemies.js'); const b = window.__bosses[0]; return b ? { ...b, expect: Math.round(ENEMIES[b.id].hp * enemyHpMul(b.t)) } : null; });
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.run.time = gs.run.endlessAt + 290; window.__said.length = 0; window.__log.length = 0; });
  await advance(40, { killBoss: 1 });
  report.cont.p5 = await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); return { said: window.__said.map((s) => `${s.t}|${s.text}`), phase: gs.pressure.phase, mixed: { ...gs.pressure.stats.mixed } }; });
  report.cont.p5.counts = await counts(300, 330);

  // ---------- D 主线不受影响 ----------
  await start({ stage: 1, main: 'chain', seed: 11 });
  await advance(130, { killBoss: 5 });
  report.main = await page.evaluate(async () => {
    const { ENEMIES, enemyHpMul } = await import('./src/config/enemies.js');
    const gs = window.__ES.scene.getScene('Game');
    const b = window.__bosses[0];
    return { phase: gs.pressure.phase, mixed: { ...gs.pressure.stats.mixed }, waveMul: gs.spawner.waveMul, eliteFrom: gs.bosses.eliteFrom, elites: window.__elites.length, boss: b ? { ...b, expect: Math.round(ENEMIES[b.id].hp * enemyHpMul(b.t)) } : null };
  });
} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}

const S = report.solo || {};
const E = S.early || {};
A(E.elites === 0 && E.phase === 0 && E.eliteFrom === 300 && Object.values(E.mixed || {}).every((v) => v === 0), `独立无尽 0～70 秒：不刷精英、不混怪（${JSON.stringify(E)}）`);
A(E.boss && Math.abs(E.boss.t - 60) < 0.2 && Math.abs(E.boss.maxHp - E.expect) / E.expect < 0.005, `第 60 秒首领，血量按早期校准 ×0.6（${JSON.stringify(E.boss)} 期望 ${E.expect}）`);
const P5 = S.pre5 || {};
const ranged = (c) => ((c && c.c) ? (c.c.toad || 0) + (c.c.imp || 0) : 0);
A(P5.elites === 0 && ranged(P5.counts) === 0 && P5.phase === 0, `4:40～5:00 没有精英和远程（${JSON.stringify(P5)}）`);
const Q = S.p5 || {};
A(Q.phase === 1 && (Q.said || []).some((t) => t.includes('5:00') && t.includes('远程怪和精英加入')), `5:00 进第 2 段并弹提醒（${JSON.stringify(Q.said)}）`);
A(Q.elites && Q.elites.length >= 1 && Q.elites[0] >= 300 && Q.elites[0] < 310, `5:00 后马上有精英（${JSON.stringify(Q.elites)}）`);
const share = (c) => (c && c.n ? ranged(c) / c.n : 0);
A(share(Q.counts2) > 0.04 && share(Q.counts2) < 0.2, `远程怪份额约 10%（${JSON.stringify(Q.counts2)}）`);
A(Q.maxRanged > 0 && Q.maxRanged <= 14, `同屏远程不超过 14（最多 ${Q.maxRanged}）`);
const T = S.p10 || {};
A((T.said || []).some((t) => t.includes('10:00') && t.includes('金属')), `10:00 提醒（${JSON.stringify(T.said)}）`);
A(T.before && !(T.before.c.riveter || T.before.c.wolf) && T.after && T.after.c.riveter > 0 && T.after.c.wolf > 0, `10:00 起混入铆甲爬虫和冰狼（前 ${JSON.stringify(T.before)} / 后 ${JSON.stringify(T.after)}）`);
const F = S.p15 || {};
const el15 = (F.elites || []).filter((e) => e.t >= 900);
A(F.pairFlag && F.pairs >= 1 && (F.said || []).some((t) => t.includes('15:00') && t.includes('精英成对')), `15:00 精英成对（${JSON.stringify(F.said)} pairs ${F.pairs}）`);
const pairs = [];
for (let i = 0; i + 1 < el15.length; i++) if (el15[i].t === el15[i + 1].t) { pairs.push([el15[i], el15[i + 1]]); i++; }
A(pairs.length >= 1 && pairs.every(([x, y]) => x.affixes && y.affixes && x.affixes.join() !== y.affixes.join()), `成对精英同一时刻刷出、词缀不同（${JSON.stringify(pairs.map((p) => p.map((e) => e.affixes)))}）`);
const flat = pairs.flat().map((e) => e.affixes && e.affixes[0]);
A(flat.length >= 4 && new Set(flat.slice(0, 4)).size >= Math.min(4, flat.length) - 1, `词缀按顺序轮换（${JSON.stringify(flat)}）`);
const W = S.p20 || {};
A(W.swarms === 2 && (W.said || []).filter((t) => t.startsWith('特殊怪群：')).length === 2 && (W.said || []).some((t) => t.includes('20:00')), `20:00、22:00 两波特殊怪群（${JSON.stringify(W.said)}）`);
A(W.rings && W.rings.length === 2 && W.rings.every((r) => r.n === 15 && r.maxGapDeg >= 70 && r.maxGapDeg <= 90), `怪群一圈 15 只、留一个 80° 缺口（${JSON.stringify(W.rings)}）`);
A(W.rings && W.rings.length === 2 && Math.abs(W.rings[0].t - 1200) < 0.2 && Math.abs(W.rings[1].t - 1320) < 0.2, '怪群在两次首领之间（20:00 / 22:00）');
A(W.maxBosses >= 1 && W.maxBosses <= 2, `首领同屏最多 2 名（实测 ${W.maxBosses}）`);
const H = S.p30 || {};
A(H.phase === 5 && H.swarms === 0 && (H.said || []).some((t) => t.includes('30:00') && t.includes('高压波')), `30:00 进最后一段、不再有怪群（${JSON.stringify(H)}）`);
A(H.said && H.said.includes('高压波来袭') && H.said.includes('喘息期'), '高压波 / 喘息期提醒');
const rate = (c, s) => (c ? c.n / s : 0);
A(H.high && H.low && rate(H.high, 40) > rate(H.low, 18) * 2 && rate(H.high2, 40) > rate(H.low, 18) * 2, `高压段刷怪明显多于喘息段（${rate(H.high, 40).toFixed(1)} / ${rate(H.low, 18).toFixed(1)} / ${rate(H.high2, 40).toFixed(1)} 只每秒）`);
const R = report.resume || {};
A(R.snapOk === 'solo' && R.snapMode === 'solo' && R.phase === 3 && R.pair === true && R.eliteFrom === 300 && !(R.said || []).some((t) => t.includes('精英成对')), `读档 16:00 直接在精英成对段、不重弹提醒（${JSON.stringify(R)}）`);
const C = report.cont || {};
A(C.phase === 0 && C.endlessAt === 400 && C.eliteFrom === 60 && C.types && C.types.ranged.join() === 'imp' && C.types.metal.length === 0 && C.types.dash.join() === 'wolf', `续战：第 0 段、精英照旧、远程用本关火焰小鬼、金属不另加（${JSON.stringify(C)}）`);
A(C.boss && Math.abs(C.boss.maxHp - C.boss.expect) / C.boss.expect < 0.005, `续战首领血量不打折（${JSON.stringify(C.boss)}）`);
A(C.p5 && C.p5.phase === 1 && C.p5.said.some((s) => s.startsWith('300|') && s.includes('5:00')) && C.p5.mixed.ranged > 0, `续战按无尽时间 5:00 进第 2 段（${JSON.stringify(C.p5)}）`);
const M = report.main || {};
A(M.phase === -1 && Object.values(M.mixed || {}).every((v) => v === 0) && M.waveMul === 1 && M.eliteFrom === 60 && M.elites >= 1, `主线不受影响（${JSON.stringify(M)}）`);
A(M.boss === null || Math.abs(M.boss.maxHp - M.boss.expect) / M.boss.expect < 0.005, `主线首领血量不打折（${JSON.stringify(M.boss)}）`);
report.errors = errs;
console.log(JSON.stringify(report, null, 1));
await browser.close();
