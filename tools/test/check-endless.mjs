// 无尽模式回归（设计指导 v2 D3，ES-MODE-01）：
//   通关 → 结算页有「无尽模式」→ 进入后这一局继续；本关 Boss 按时间表轮流出现、打死不结束；
//   每分钟奖励（金币递增 + 宝箱）；快照恢复时间表和计时；死亡后战报有无尽一行、记录最好成绩。
// 用法（CI：tools/test/ci.sh）：node check-endless.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M12
 * @feature ES-MODE-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends GameScene.startEndless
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
const report = {};

try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').startStage(1, true, 'chain'); });
  await page.waitForFunction(() => window.__ES?.scene.getScene('Game')?.sys.isActive() && window.__ES.scene.getScene('Game').weapons, null, { timeout: 20000 });
  // 快进到关底 Boss 并打死它
  await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    gs.spawner.update = () => {};
    gs.openLevelUp = () => {};
    gs.player.stats.maxHp = gs.player.hp = 1e7;
    gs.bosses.schedule = [{ at: gs.run.time + 0.05, id: 'golem', final: true }];
    gs.bosses.bossIndex = 0;
  });
  await page.waitForFunction(() => !!window.__ES.scene.getScene('Game').bosses.boss, null, { timeout: 10000 });
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); const b = gs.bosses.boss; gs.combat.damage(b, b.hp + 1, {}); });
  await page.waitForFunction(() => window.__ES.scene.getScene('GameOver')?.sys.isActive() && window.__ES.scene.getScene('GameOver').endlessButton, null, { timeout: 10000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/endless-victory.png` });
  report.enter = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    const ok = gs.startEndless();
    const s = gs.bosses.schedule;
    return { ok, again: gs.startEndless(), endless: gs.run.endless, over: gs.run.over, victory: gs.run.victory, sched: s.length, first: +(s[0].at - gs.run.endlessAt).toFixed(1), gap: Math.round(s[1].at - s[0].at), final: s.some((x) => x.final) };
  });
  await page.waitForFunction(() => window.__ES.scene.getScene('Game').sys.isActive() && !window.__ES.scene.getScene('GameOver').sys.isActive(), null, { timeout: 10000 });

  report.reward = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    const run = gs.run;
    const chests0 = gs.pickups.pool.active.filter((it) => it.kind === 'chest').length;
    gs.endlessT = 0.001;
    gs.update(0, 33);
    const r1 = { n: run.endlessChests, gold: run.endlessGold };
    gs.endlessT = 0.001;
    gs.update(0, 33);
    const res = { r1, n: run.endlessChests, gold: run.endlessGold, chests: gs.pickups.pool.active.filter((it) => it.kind === 'chest').length - chests0 };
    // 收拾：宝箱别被捡到弹出遗物界面（会暂停游戏）
    gs.pickups.pool.releaseAll();
    gs.relicPending = 0;
    return res;
  });

  report.boss = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    gs.pickups.pool.releaseAll();
    gs.relicPending = 0;
    gs.xp.pending = 0;
    gs.run.time = gs.bosses.schedule[0].at + 0.01;
    gs.update(0, 33);
    const b = gs.bosses.boss;
    const r = { spawned: !!b, final: gs.bosses.bossFinal };
    if (b) gs.combat.damage(b, b.hp + 1, {});
    gs.update(0, 33);
    r.victory = gs.run.victory;
    r.over = gs.run.over;
    r.nextIndex = gs.bosses.bossIndex;
    return r;
  });

  report.snap = await page.evaluate(async () => {
    const { snapshot, restore } = await import('./src/systems/run-save.js');
    const gs = window.__ES.scene.getScene('Game');
    gs.endlessT = 37;
    const s = snapshot(gs);
    const first = gs.bosses.schedule[0].at;
    gs.bosses.schedule = null;
    gs.endlessT = 1;
    restore(gs, s);
    const r = { endless: s.run.endless, sched: gs.bosses.schedule && gs.bosses.schedule[0].at === first, t: gs.endlessT, idx: gs.bosses.bossIndex };
    // 时间表快用完时续排（Codex 评审）
    const idx0 = gs.bosses.bossIndex;
    r.lenBefore = gs.bosses.schedule.length;
    gs.bosses.bossIndex = gs.bosses.schedule.length - 1;
    gs.updateEndless(0.01);
    r.extended = gs.bosses.schedule.length;
    r.lastGap = Math.round(gs.bosses.schedule[gs.bosses.schedule.length - 1].at - gs.bosses.schedule[gs.bosses.schedule.length - 2].at);
    gs.bosses.bossIndex = idx0;
    // 最好成绩：死亡前把时间推到进入无尽后 157 秒（不在发奖时刻），结算时也要记上
    gs.run.time = gs.run.endlessAt + 157;
    gs.endlessT = 999;
    return r;
  });

  // 死亡 → 战报
  await page.evaluate(() => {
    const sm = window.__ES.scene;
    const gs = sm.getScene('Game');
    // 别让升级 / 遗物界面把游戏暂停住（宝箱、经验都可能触发）
    gs.relicPending = 0;
    gs.xp.pending = 0;
    gs.pickups.pool.releaseAll();
    if (sm.isActive('LevelUp')) sm.stop('LevelUp');
    if (gs.sys.isPaused()) gs.scene.resume();
    gs.player.invuln = 0; gs.player.shieldT = 0; gs.player.hp = 1; gs.player.takeDamage(10, 'contact');
  });
  try {
    await page.waitForFunction(() => window.__ES.scene.getScene('GameOver')?.sys.isActive() && window.__ES.scene.getScene('GameOver').reportButton, null, { timeout: 20000 });
  } catch (e) {
    report.endDiag = await page.evaluate(() => { const sm = window.__ES.scene; const gs = sm.getScene('Game'); return { scenes: sm.getScenes(true).map((x) => x.sys.settings.key), paused: gs.sys.isPaused(), alive: gs.player.alive, over: gs.run.over }; });
    throw e;
  }
  report.end = await page.evaluate(async () => {
    const { Save } = await import('./src/systems/save.js');
    const s = window.__ES.scene.getScene('GameOver');
    const gs = window.__ES.scene.getScene('Game');
    s.openReport(gs.battleReport());
    return { line: s.reportLines.find((l) => l.startsWith('无尽模式')) || null, best: (Save.data.endlessBest || {})[1], noEndlessBtn: !s.endlessButton || !s.endlessButton.active };
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/endless-report.png` });
} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}

const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const E = report.enter || {};
A(E.ok === true && E.again === false && E.endless && !E.over && !E.victory, 'enter: 通关后能进无尽、只能进一次');
A(E.sched >= 20 && E.first === 60 && E.gap === 120 && !E.final, 'enter: Boss 时间表 60 秒后开始、每 120 秒一个、都不是关底');
const R = report.reward || {};
A(R.r1 && R.r1.n === 1 && R.r1.gold === 20 && R.n === 2 && R.gold === 45 && R.chests === 2, 'reward: 每分钟金币递增（20、25，D17）+ 宝箱');
const B = report.boss || {};
A(B.spawned && B.final === false && B.victory === false && B.over === false && B.nextIndex === 1, 'boss: 无尽 Boss 按时间表出现，打死不结束');
const S = report.snap || {};
A(S.endless === true && S.sched && S.t === 37, 'snap: 快照恢复无尽时间表和奖励计时');
A(S.extended === S.lenBefore + 60 && S.lastGap === 120, 'snap: Boss 时间表快用完时续排');
const N = report.end || {};
A(N.line && N.best === 157, 'end: 死亡后战报有无尽一行、结算时按最大值记最好成绩（157 秒，不只在发奖时记）');
report.errors = errs;
console.log(JSON.stringify(report, null, 1));
await browser.close();
