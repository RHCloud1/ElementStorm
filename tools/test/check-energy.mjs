// T-013 主线元素能量（Codex D18 §2）：
//   - 新档 100/100；没通关过的关一直免费（不扣、不返）；每张图每天第一次通关免费，用掉以后再打扣 10（负责人 12-24；碎片那一半在 check-farm）
//   - 扣款在开局第一帧（可操作时），取消选关不扣；续局（保存退出再继续）、复活不再扣
//   - 扣过费的主线局最终战败返 5（结算页提示，离开结算页才返；复活不返）；免费局、主动放弃、胜利、通关后无尽死亡不返
//   - 恢复：每 6 分钟 1 点，359 / 360 秒边界，保留余量，离线补到上限后不存时间，时钟回拨不倒扣不多发
//   - 不够 10 点：选关弹说明（还差多久）+「照样开战」（不掉碎片）/「免费挑战无尽」；没通关过的关、训练场、独立无尽照样能进；结算页重试不够时回主菜单弹说明
//   - 耗尽统计：耗尽次数、转无尽、次日回访
//   截图 energy-menu.png（关卡卡片上的花费）、energy-short.png（能量不足）
// 用法（CI：tools/test/ci.sh）：node check-energy.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M08
 * @feature ES-ENERGY-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends systems/energy, MenuScene.startStage / showEnergyShort, GameScene.step / settle / restartRun
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const report = {};

const menuUp = () => page.waitForFunction(() => window.__ES.scene.getScene('Menu')?.sys.isActive() && window.__ES.scene.getScene('Menu').cards, null, { timeout: 20000 });
const val = () => page.evaluate(() => window.__EN.value);
// 从主菜单点关卡，等开局后跑过几帧
async function play(n) {
  const started = await page.evaluate((n) => { const m = window.__ES.scene.getScene('Menu'); const g = window.__ES.scene.getScene('Game'); if (g && g.enemies) g.enemies.__old = true; m.startStage(n, true); return !m.energyDialog; }, n);
  if (!started) return false;
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.enemies && !g.enemies.__old && g.run && g.run.energyDone && g.run.time > 0.2; }, null, { timeout: 20000 });
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.spawner.update = () => {}; gs.bosses.update = () => {}; gs.openLevelUp = () => {}; gs.openRelic = () => {}; });
  return true;
}
const die = async () => {
  await page.evaluate(() => { window.__ES.scene.getScene('Game').player.alive = false; });
  await page.waitForFunction(() => window.__ES.scene.getScene('GameOver')?.sys.isActive(), null, { timeout: 30000 });
  return page.evaluate(() => { const go = window.__ES.scene.getScene('GameOver'); return { line: go.energyLine ? go.energyLine.text : null }; });
};
// 关卡卡片在「全部关卡」页（ES-HUB-01：默认进主界面）
const stages = async () => { await page.evaluate(() => { const m = window.__ES.scene.getScene('Menu'); m.cards = null; m.scene.start('Menu', { view: 'stages' }); }); await menuUp(); };
const toMenu = async () => { await page.evaluate(() => { window.__ES.scene.getScene('Menu').cards = null; window.__ES.scene.getScene('Game').toMenu(); }); await menuUp(); };

try {
  await page.goto(url);
  await menuUp();
  await page.evaluate(async () => { const { Energy } = await import('./src/systems/energy.js'); const { Save } = await import('./src/systems/save.js'); window.__EN = Energy; window.__S = Save; Save.data.gold = 50000; });
  await stages();
  report.fresh = await page.evaluate(() => ({ value: window.__EN.value, card1: window.__ES.scene.getScene('Menu').cards[0].energyCost }));

  // 第一关首通前：不扣、不返
  await play(1);
  report.s1 = { after: await val(), go: await die() };
  await toMenu();
  report.s1.menu = await val();

  // 第一关通关：今天那次免费还没用 → 0；用掉以后 10；第二关没通关过 → 0
  report.costs0 = await page.evaluate(() => { window.__S.record(1, { time: 400, kills: 10, cleared: true, stars: 1 }); const E = window.__EN, c = E.costFor(1); return [c, E.useFree(1), E.useFree(1), E.costFor(1)]; });
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').cards = null; window.__ES.scene.getScene('Menu').scene.start('Menu', { view: 'stages' }); }); // 场景复用实例：清掉旧卡片再等新的
  await menuUp();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/energy-menu.png` });
  report.costs = await page.evaluate(() => { const m = window.__ES.scene.getScene('Menu'); return { c1: m.cards[0].energyCost, c2: m.cards[1].energyCost, text: m.energyText && m.energyText.text }; });

  // 第二关没通关过：打几次都免费
  await play(2);
  report.s2free = { after: await val() };
  await toMenu();
  await play(2);
  report.s2free.again = await val();
  await toMenu();
  // 通关过、今天的免费也用掉了 → 每次 10
  await page.evaluate(() => { window.__S.record(2, { time: 400, kills: 10, cleared: true, stars: 1 }); window.__EN.useFree(2); });
  // 第二关重试：扣 10；死 → 提示返 5；复活（不返）；再死 → 离开结算页返 5
  const v0 = await val();
  await play(2);
  report.s2 = { charged: v0 - (await val()) };
  report.s2.go1 = await die();
  await page.evaluate(() => window.__ES.scene.getScene('Game').revive());
  await page.waitForFunction(() => !window.__ES.scene.getScene('GameOver').sys.isActive(), null, { timeout: 5000 });
  report.s2.afterRevive = v0 - (await val());
  report.s2.go2 = await die();
  await toMenu();
  report.s2.final = v0 - (await val());
  // 续局不再扣
  const v1 = await val();
  await play(2);
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').cards = null; window.__ES.scene.getScene('Game').saveAndQuit(); });
  await menuUp();
  await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); g.enemies.__old = true; window.__ES.scene.getScene('Menu').continueRun(); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.enemies && !g.enemies.__old && g.run.time > 0.2; }, null, { timeout: 20000 });
  report.resume = { spent: v1 - (await val()) };
  // 主动放弃（暂停页）不返
  await toMenu();
  report.resume.afterAbandon = v1 - (await val());

  // 胜利不返；通关后转无尽死亡不返
  const v2 = await val();
  await play(1);
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.bosses.update = Object.getPrototypeOf(gs.bosses).update.bind(gs.bosses); gs.bosses.schedule = [{ at: gs.run.time + 0.05, id: 'golem', final: true }]; gs.bosses.bossIndex = 0; });
  await page.waitForFunction(() => !!window.__ES.scene.getScene('Game').bosses.boss, null, { timeout: 30000 });
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); const b = gs.bosses.boss; gs.combat.damage(b, b.hp + 1, {}); });
  await page.waitForFunction(() => window.__ES.scene.getScene('GameOver')?.sys.isActive() && window.__ES.scene.getScene('GameOver').endlessButton, null, { timeout: 30000 });
  report.win = { goLine: await page.evaluate(() => { const go = window.__ES.scene.getScene('GameOver'); return go.energyLine ? go.energyLine.text : null; }) };
  await page.evaluate(() => window.__ES.scene.getScene('Game').startEndless());
  await page.waitForFunction(() => !window.__ES.scene.getScene('GameOver').sys.isActive(), null, { timeout: 5000 });
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.spawner.update = () => {}; gs.bosses.update = () => {}; });
  report.win.endlessGo = await die();
  await toMenu();
  report.win.spent = v2 - (await val());

  // 恢复：359 / 360 秒、余量、离线补满、时钟回拨
  report.regen = await page.evaluate(() => {
    const E = window.__EN;
    let T = 1.8e12;
    E.clock = () => T;
    const e = E.data();
    e.value = 50; e.at = T; e.last = e.at; e.gap = null;
    const at = (s) => { T = 1.8e12 + s * 1000; return E.value; };
    const r = { s359: at(359), s360: at(360), s719: at(719), s720: at(720), next: Math.round(E.nextIn() / 1000) };
    r.offline = at(720 + 6 * 3600); r.fullAt = e.at === T;
    e.value = 40; e.at = T; e.last = e.at; e.gap = null;
    r.back = (T -= 1000 * 1800, E.value); r.backAt = e.at === T + 1000 * 1800; // T-042：回拨基准不动
    E.clock = null;
    return r;
  });

  // 不够 10 点：说明 + 免费挑战无尽；没通关过的关照样免费进
  await page.evaluate(() => { const e = window.__EN.data(); e.value = 5; e.at = Date.now(); e.last = e.at; e.gap = null; window.__S.record(2, { time: 400, kills: 10, cleared: true, stars: 1 }); window.__ES.scene.getScene('Menu').cards = null; window.__ES.scene.getScene('Menu').scene.start('Menu', { view: 'stages' }); }); // 场景复用实例：清掉旧卡片再等新的
  await menuUp();
  report.short = await page.evaluate(() => {
    const m = window.__ES.scene.getScene('Menu');
    const r = { c2: m.cards[1].energyCost, c3: m.cards[2].energyCost };
    m.startStage(2);
    r.dialog = !!m.energyDialog; r.info = m.energyShortInfo; r.picked = m.picked; r.endlessBtn = !!m.energyEndlessBtn;
    return r;
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/energy-short.png` });
  await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); if (g && g.enemies) g.enemies.__old = true; window.__ES.scene.getScene('Menu').energyEndlessBtn.emit('pointerdown'); window.__ES.scene.getScene('Menu').energyEndlessBtn.emit('pointerup'); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.enemies && !g.enemies.__old && g.solo && g.run.time > 0.2; }, null, { timeout: 20000 });
  report.short.solo = { value: await val(), stats: await page.evaluate(() => ({ ...window.__S.data.energyStats })) };
  await toMenu();
  report.short.stage3 = await play(3);
  report.short.stage3Value = await val();
  // 训练场不扣
  await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); g.enemies.__old = true; window.__ES.scene.stop('Hud'); g.scene.restart({ stage: 2, main: 'laser', trial: true }); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.enemies && !g.enemies.__old && g.trial && g.run.time > 0.2; }, null, { timeout: 20000 });
  report.short.trialValue = await val();
  // 结算页重试不够 → 回主菜单弹说明
  await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); g.enemies.__old = true; window.__ES.scene.stop('Hud'); g.scene.restart({ stage: 2, main: 'laser' }); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.enemies && !g.enemies.__old && !g.trial && g.run.time > 0.2; }, null, { timeout: 20000 });
  await die();
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').cards = null; window.__ES.scene.getScene('Game').restartRun(); });
  await page.waitForFunction(() => window.__ES.scene.getScene('Menu')?.sys.isActive() && window.__ES.scene.getScene('Menu').energyDialog, null, { timeout: 10000 }).catch(() => {});
  report.short.retryDialog = await page.evaluate(() => { const m = window.__ES.scene.getScene('Menu'); return !!(m.sys.isActive() && m.energyDialog && m.energyShortInfo.n === 2); });
  // 次日回访
  report.revisit = await page.evaluate(() => {
    const s = window.__S.data.energyStats;
    s.lastExhaustDay = '2000-1-1';
    window.__ES.scene.getScene('Menu').noteRevisit();
    return s.revisits;
  });
} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}

const F = report.fresh || {};
A(F.value === 100 && F.card1 === 0, '新档 100/100，第一关首通前免费');
const S1 = report.s1 || {};
A(S1.after === 100 && S1.go && S1.go.line === null && S1.menu === 100, '第一关首通前：不扣、结算页不提示返还');
const C = report.costs || {};
A(report.costs0 && report.costs0.join() === '0,true,false,10', `今天的免费只有一次 ${report.costs0}`);
A(C.c1 === 10 && C.c2 === 0 && C.text && C.text.startsWith('能量 100/100'), `首通后：第一关 10、第二关免费，主菜单显示能量（${JSON.stringify(C)}）`);
A(report.s2free && report.s2free.after === 100 && report.s2free.again === 100, `没通关过的关打几次都免费 ${JSON.stringify(report.s2free)}`);
const S2 = report.s2 || {};
A(S2.charged === 10, `重试扣 10（${S2.charged}）`);
A(S2.go1 && S2.go1.line && S2.go1.line.includes('+5'), '战败结算页提示离开时返 5');
A(S2.afterRevive === 10, '复活不再扣、也不返');
A(S2.final === 5, `最终战败离开结算页返 5（净扣 ${S2.final}）`);
const R = report.resume || {};
A(R.spent === 10 && R.afterAbandon === 10, `续局不再扣；主动放弃不返（${JSON.stringify(R)}）`);
const W = report.win || {};
A(W.goLine === null && W.endlessGo && W.endlessGo.line === null && W.spent === 10, `胜利 / 通关后无尽死亡不返（${JSON.stringify(W)}）`);
const G = report.regen || {};
A(G.s359 === 50 && G.s360 === 51 && G.s719 === 51 && G.s720 === 52 && G.next === 360, `6 分钟恢复 1 点、保留余量（${JSON.stringify(G)}）`);
A(G.offline === 100 && G.fullAt, '离线补到上限，满了不存时间');
A(G.back === 40 && G.backAt, '时钟回拨：不倒扣、不多发、基准不动');
const SH = report.short || {};
A(SH.c2 === 10 && SH.c3 === 0 && SH.dialog && !SH.picked && SH.endlessBtn && SH.info && SH.info.cost === 10 && SH.info.value === 5 && SH.info.wait > 0, `不够 10 点：弹说明、不开局，默认给免费无尽（${JSON.stringify(SH.info)}）`);
A(SH.solo && SH.solo.value === 5 && SH.solo.stats.exhausted >= 1 && SH.solo.stats.toEndless === 1, '转无尽：不耗能量，统计记下');
A(SH.stage3 === true && SH.stage3Value === 5, '没通关过的关照样免费进');
A(SH.trialValue === 5, '训练场不扣');
A(SH.retryDialog === true, '结算页重试能量不够 → 回主菜单弹说明');
A(report.revisit === 1, '耗尽后次日回访记一次');
report.errors = errs;
console.log(JSON.stringify(report, null, 1));
await browser.close();
