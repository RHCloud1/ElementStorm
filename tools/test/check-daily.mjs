// 每日挑战（ES-MODE-01）：日期键 → 固定的关卡 / 起始元素 / 灾变 / 种子（同一天一样、不同天会变）；主菜单按钮和面板；
// 开局不耗能量、按配置开、不能复活；快照续局还是每日挑战；结算不写主线成绩，当天第一次通关给奖励、第二次不给；结算页没有下一关 / 无尽；
// 领奖边界（Codex 12-21 复现旧日期重复领）：旧日期、回拨时钟、将来日期、太旧的续局都不发，跨零点没领过的续局发一次，旧档迁移。
// 用法（CI：tools/test/ci.sh）：node check-daily.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const R = {};
const toMenu = async () => {
  await page.evaluate(() => { const sm = window.__ES.scene; for (const k of ['LevelUp', 'GameOver', 'Hud', 'Game']) if (sm.isActive(k) || sm.isPaused(k)) sm.stop(k); sm.start('Menu'); });
  await page.waitForFunction(() => window.__ES.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  await page.waitForTimeout(150);
};
const waitGame = () => page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run && g.run.time > 0.2; }, null, { timeout: 20000, polling: 100 });
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });

  // 1) 日期键 → 配置：确定、补零、30 天里有变化、灾变两条不重复
  R.rules = await page.evaluate(async () => {
    const { Daily } = await import('./src/systems/daily.js');
    const { DAILY } = await import('./src/config/daily.js');
    const a = Daily.of('2026-12-20'), b = Daily.of('2026-12-20');
    const days = Array.from({ length: 30 }, (_, i) => Daily.of(Daily.key(Date.UTC(2027, 0, 1, 12) + i * 864e5)));
    return {
      same: JSON.stringify(a) === JSON.stringify(b), a,
      key: Daily.key(new Date(2027, 0, 5, 10).getTime()),
      stages: [...new Set(days.map((d) => d.stage))].length, mains: [...new Set(days.map((d) => d.main))].length, seeds: new Set(days.map((d) => d.seed)).size,
      calOk: days.every((d) => d.calamity.length === DAILY.calamities && new Set(d.calamity).size === d.calamity.length),
      stageOk: days.every((d) => DAILY.stages.includes(d.stage)),
    };
  });
  const ru = R.rules;
  A(ru.same && ru.key === '2027-01-05' && ru.stages >= 3 && ru.mains >= 4 && ru.seeds === 30 && ru.calOk && ru.stageOk, `日期 → 配置 ${JSON.stringify(ru)}`);

  // 1b) 领奖边界：直接调结算层（同一份存档按顺序）
  R.claims = await page.evaluate(async () => {
    const { Daily } = await import('./src/systems/daily.js');
    const { Save } = await import('./src/systems/save.js');
    const keep = Save.data.daily;
    const win = { victory: true, time: 200 };
    const go = (key, now, time = 200) => Daily.settle(Save, key, { ...win, time }, now).gold;
    const r = {};
    Save.data.daily = null;
    // Codex 的复现顺序：12-20、12-19、12-19（今天都是 12-20）→ 只有第一局发
    r.codex = [go('2026-12-20', '2026-12-20'), go('2026-12-19', '2026-12-20', 999), go('2026-12-19', '2026-12-20')];
    r.cur = { key: Save.data.daily.key, best: Save.data.daily.best }; // 旧日期不覆盖当前记录
    r.rollback = go('2026-12-19', '2026-12-19'); // 领过以后把时钟拨回前一天
    r.future = go('2026-12-25', '2026-12-20');
    r.next = go('2026-12-21', '2026-12-21'); // 正常的第二天
    // 跨零点续局：12-19 开局、12-20 结算、之前没领过 → 发一次，再结算不发；太旧的（前两天）不发
    Save.data.daily = { key: '2026-12-18', best: 50, cleared: true, claimed: true, plays: 1 }; // 旧档：没有 lastClaim
    r.cross = [go('2026-12-19', '2026-12-20'), go('2026-12-19', '2026-12-20')];
    Save.data.daily = { key: '2026-12-17', best: 0, cleared: false, claimed: false, plays: 0, lastClaim: '2026-12-16' };
    r.tooOld = go('2026-12-18', '2026-12-20');
    // 旧档迁移：当天 claimed 过、没有 lastClaim → 当天和更早的都不再发，第二天照发
    Save.data.daily = { key: '2026-12-20', best: 100, cleared: true, claimed: true, plays: 1 };
    r.migrate = [go('2026-12-20', '2026-12-20'), go('2026-12-19', '2026-12-20'), go('2026-12-21', '2026-12-21')];
    r.lost = Daily.settle(Save, '2026-12-22', { victory: false, time: 30 }, '2026-12-22').gold; // 失败不发
    Save.data.daily = keep;
    return r;
  });
  const cl = R.claims;
  A(cl.codex.join() === '300,0,0' && cl.cur.key === '2026-12-20' && cl.cur.best === 200, `旧日期不能重复领、不覆盖当前记录 ${JSON.stringify(cl)}`);
  A(cl.rollback === 0 && cl.future === 0 && cl.next === 300 && cl.cross.join() === '300,0' && cl.tooOld === 0 && cl.migrate.join() === '0,0,300' && cl.lost === 0, `回拨 / 将来 / 跨零点 / 太旧 / 旧档 ${JSON.stringify(cl)}`);

  // 2) 主菜单：第 1 关通关后有按钮，面板 5 行
  await page.evaluate(async () => {
    const { Save } = await import('./src/systems/save.js');
    const { Energy } = await import('./src/systems/energy.js');
    Save.data.best[1] = { ...(Save.data.best[1] || {}), cleared: true, time: 600, kills: 1 };
    Save.data.daily = null; Save.data.calamity = []; Save.setRun(null, true);
    Object.assign(Energy.data(), { value: 0, at: Energy.now() }); // 没能量也能开每日挑战
  });
  await toMenu();
  R.menu = await page.evaluate(() => { const m = window.__ES.scene.getScene('Menu'); if (!m.dailyBtn) return { btn: false }; m.openDaily(); return { btn: true, label: m.dailyBtn.text, rows: m.dailyRows }; });
  A(R.menu.btn && R.menu.label === '每日挑战' && R.menu.rows && R.menu.rows.length === 5, `主菜单每日挑战 ${JSON.stringify(R.menu)}`);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/daily-menu.png` });

  // 3) 开局：按今天的配置，不耗能量，不能复活
  await page.evaluate(() => { const m = window.__ES.scene.getScene('Menu'); m.closeSettings(); m.startDaily(); });
  await waitGame();
  await page.waitForTimeout(300);
  R.start = await page.evaluate(async () => {
    const { Daily } = await import('./src/systems/daily.js');
    const { Energy } = await import('./src/systems/energy.js');
    const gs = window.__ES.scene.getScene('Game');
    const d = Daily.of(Daily.key(Energy.now()));
    return { d, stage: gs.stageN, main: gs.mainWeapon, starter: gs.weapons.starter, cal: gs.calamity.ids, seed: gs.run.seed, key: gs.run.daily, revive: gs.reviveCost, energy: Energy.value, cost: gs.run.energyCost || 0 };
  });
  const s = R.start;
  A(s.stage === s.d.stage && s.main === s.d.main && s.starter === s.d.main && s.cal.join() === s.d.calamity.join() && s.seed === s.d.seed && s.key === s.d.key, `按今天的配置开局 ${JSON.stringify(s)}`);
  A(s.revive === null && s.energy === 0 && s.cost === 0, `不耗能量、不能复活 ${JSON.stringify(s)}`);
  await page.screenshot({ path: `${out}/daily-game.png` });

  // 4) 快照续局还是每日挑战
  R.resume = await page.evaluate(async () => {
    const { snapshot } = await import('./src/systems/run-save.js');
    const gs = window.__ES.scene.getScene('Game');
    const snap = JSON.parse(JSON.stringify(snapshot(gs)));
    window.__dailySnap = snap;
    return { daily: snap.run.daily, cal: snap.run.calamity };
  });
  await page.evaluate(() => { const sm = window.__ES.scene; for (const k of ['LevelUp', 'Hud', 'Game']) if (sm.isActive(k) || sm.isPaused(k)) sm.stop(k); sm.start('Game', { resume: window.__dailySnap }); });
  await waitGame();
  R.resume.after = await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); return { daily: gs.daily && gs.daily.key, run: gs.run.daily, stage: gs.stageN, main: gs.mainWeapon, cal: gs.calamity.ids }; });
  A(R.resume.daily === s.key && R.resume.after.daily === s.key && R.resume.after.run === s.key && R.resume.after.stage === s.stage && R.resume.after.main === s.main && R.resume.after.cal.join() === s.cal.join(), `续局还是每日挑战 ${JSON.stringify(R.resume)}`);

  // 5) 通关结算：不写主线成绩，当天第一次给奖励；结算页没有下一关 / 无尽
  R.settle = await page.evaluate(async () => {
    const { Save } = await import('./src/systems/save.js');
    const gs = window.__ES.scene.getScene('Game');
    const bestBefore = JSON.stringify(Save.data.best);
    const gold0 = Save.gold;
    gs.run.time = 321; gs.run.victory = true;
    gs.endRun(true);
    return { reward: gs.reward, gold: Save.gold - gold0, bestSame: JSON.stringify(Save.data.best) === bestBefore, rec: { ...Save.data.daily } };
  });
  await page.waitForFunction(() => window.__ES.scene.getScene('GameOver')?.sys.isActive(), null, { timeout: 8000, polling: 100 });
  await page.waitForTimeout(400);
  R.over = await page.evaluate(() => {
    const go = window.__ES.scene.getScene('GameOver');
    const texts = []; // 按钮文字在容器里，要往下翻
    const walk = (list) => { for (const o of list) { if (o.type === 'Text') texts.push(o.text); if (o.list) walk(o.list); } };
    walk(go.children.list);
    return { title: texts.filter((t) => t.includes('每日挑战')), endless: !!go.endlessButton, again: texts.includes('再来一局'), next: texts.includes('下一关'), gold: go.statTexts && go.statTexts['本局金币'] && go.statTexts['本局金币'].text };
  });
  await page.screenshot({ path: `${out}/daily-over.png` });
  const se = R.settle;
  A(se.reward && se.reward.daily && se.reward.daily.first && se.reward.clear === 300 && se.gold === 300 && se.bestSame && se.rec.claimed && se.rec.cleared && se.rec.best === 321, `第一次通关发奖励、不写主线 ${JSON.stringify(se)}`);
  A(R.over.title.length === 1 && R.over.title[0].includes('5:21') && !R.over.endless && R.over.again && !R.over.next && /每日首通 300/.test(R.over.gold || ''), `结算页 ${JSON.stringify(R.over)}`);

  // 6) 再打一次：同样的配置，通关不再给奖励
  await page.evaluate(() => window.__ES.scene.getScene('Game').restartRun());
  await waitGame();
  R.again = await page.evaluate(async () => {
    const { Save } = await import('./src/systems/save.js');
    const gs = window.__ES.scene.getScene('Game');
    const gold0 = Save.gold;
    const cfg = { key: gs.run.daily, stage: gs.stageN, seed: gs.run.seed };
    gs.run.time = 100; gs.run.victory = true;
    gs.settle();
    return { cfg, reward: gs.reward, gold: Save.gold - gold0, rec: { ...Save.data.daily } };
  });
  const ag = R.again;
  A(ag.cfg.key === s.key && ag.cfg.stage === s.stage && ag.cfg.seed === s.seed && ag.gold === 0 && ag.reward.clear === 0 && ag.rec.best === 321 && ag.rec.plays === 2, `第二次不给奖励 ${JSON.stringify(ag)}`);

  // 7) 回主菜单：按钮显示已完成
  await toMenu();
  R.done = await page.evaluate(() => { const m = window.__ES.scene.getScene('Menu'); return m.dailyBtn && m.dailyBtn.text; });
  A(R.done === '每日 ✓', `通关后按钮 ${R.done}`);
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
