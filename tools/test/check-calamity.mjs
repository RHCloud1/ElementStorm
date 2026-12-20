// 灾变（ES-DIFF-01）：主菜单勾选 → 主线开局生效（刷怪 / 移速 / 精英间隔 / 两个选项 / 不回血）→ 进快照、续局不变 → 结算金币加成；
// 没勾选时一切照旧；主菜单面板能打开。
// 用法（CI：tools/test/ci.sh）：node check-calamity.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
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
const startGame = async (main = 'laser') => {
  await page.evaluate((main) => window.__ES.scene.getScene('Menu').startStage(1, true, main), main);
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run && g.run.time < 1; }, null, { timeout: 20000, polling: 100 });
};
const probe = () => page.evaluate(async () => {
  const { stageMods } = await import('./src/config/enemies.js');
  const gs = window.__ES.scene.getScene('Game');
  gs.spawner.update = () => {};
  const lens = new Set();
  for (let i = 0; i < 60; i++) lens.add(gs.upgrades.choices(3).length);
  const p = gs.player;
  p.hp = p.stats.maxHp * 0.5;
  const before = p.hp;
  p.heal(p.stats.maxHp * 0.3);
  const e = gs.enemies.spawn(Object.keys((await import('./src/config/enemies.js')).ENEMIES)[0], p.x + 400, p.y, 1, 1);
  const sp = e ? e.speed / e.def.speed : null;
  if (e) e.dead = true;
  return {
    ids: gs.calamity.ids, run: gs.run.calamity || null, pts: gs.calamity.pts,
    rateMul: gs.spawner.rateMul / gs.stage.spawnMul, speed: stageMods.speed, enemySpeed: sp, eliteMul: gs.bosses.eliteMul,
    choiceLens: [...lens], healed: p.hp - before,
  };
});
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  await page.evaluate(async () => { const { Energy } = await import('./src/systems/energy.js'); Energy.canStart = () => true; });

  // 0) 合并规则
  R.combine = await page.evaluate(async () => {
    const { calamityOf, CALAMITIES } = await import('./src/config/calamity.js');
    const all = calamityOf(CALAMITIES.map((c) => c.id));
    return { none: calamityOf([]), all, junk: calamityOf(['nope', 'horde']) };
  });
  A(R.combine.none.pts === 0 && R.combine.none.goldMul === 1 && R.combine.none.choices === 3, `空勾选不加难度 ${JSON.stringify(R.combine.none)}`);
  A(R.combine.all.pts === 7 && Math.abs(R.combine.all.goldMul - 2.05) < 1e-9 && R.combine.all.choices === 2 && R.combine.all.noHeal, `全勾 7 点、金币 ×2.05 ${JSON.stringify(R.combine.all)}`);
  A(R.combine.junk.ids.length === 1, '未知条目忽略');

  // 1) 没勾选：照旧
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); Save.data.calamity = []; });
  await toMenu();
  await startGame();
  R.off = await probe();
  A(R.off.pts === 0 && !R.off.run && R.off.rateMul === 1 && R.off.speed === 1 && R.off.choiceLens.join() === '3' && R.off.healed > 0, `没勾选时照旧 ${JSON.stringify(R.off)}`);

  // 2) 全勾：各项生效
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); const { CALAMITIES } = await import('./src/config/calamity.js'); Save.data.calamity = CALAMITIES.map((c) => c.id); });
  await toMenu();
  await startGame();
  R.on = await probe();
  A(R.on.pts === 7 && R.on.run && R.on.run.length === 5, `全勾进 run ${JSON.stringify(R.on)}`);
  A(Math.abs(R.on.rateMul - 1.3) < 1e-9 && Math.abs(R.on.speed - 1.15) < 1e-9 && Math.abs(R.on.enemySpeed - 1.15) < 1e-6 && R.on.eliteMul === 0.65, `刷怪 / 移速 / 精英 ${JSON.stringify(R.on)}`);
  A(R.on.choiceLens.join() === '2', `窄选只给两张 ${JSON.stringify(R.on.choiceLens)}`);
  A(R.on.healed === 0, `断愈不回血 ${R.on.healed}`);
  // 升级界面两张卡能正常显示
  await page.evaluate(() => { window.__ES.scene.getScene('Game').xp.pending = 1; });
  await page.waitForFunction(() => { const s = window.__ES.scene.getScene('LevelUp'); return s && s.sys.isActive() && s.cardLayer && s.cardLayer.length; }, null, { timeout: 8000, polling: 50 });
  await page.waitForTimeout(400);
  R.levelUpCards = await page.evaluate(() => window.__ES.scene.getScene('LevelUp').choices.length);
  A(R.levelUpCards === 2, `升级界面两张卡（${R.levelUpCards}）`);
  await page.screenshot({ path: `${out}/calamity-levelup.png` });
  await page.evaluate(() => { const s = window.__ES.scene.getScene('LevelUp'); s.onPick(s.choices[0]); });
  await page.waitForFunction(() => !window.__ES.scene.getScene('LevelUp')?.sys.isActive(), null, { timeout: 8000, polling: 50 });

  // 3) 续局：主菜单勾选改掉也不影响进行中的一局
  await page.evaluate(async () => {
    const { Save } = await import('./src/systems/save.js');
    const { snapshot } = await import('./src/systems/run-save.js');
    const gs = window.__ES.scene.getScene('Game');
    Save.setRun(JSON.parse(JSON.stringify(snapshot(gs))), true);
    Save.data.calamity = [];
  });
  await toMenu();
  await page.evaluate(() => window.__ES.scene.getScene('Menu').continueRun());
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.resumeSnap && g.weapons; }, null, { timeout: 20000, polling: 100 });
  R.resume = await probe();
  A(R.resume.pts === 7 && R.resume.choiceLens.join() === '2' && R.resume.healed === 0, `续局保留灾变 ${JSON.stringify(R.resume)}`);

  // 4) 结算：存活 + 通关金币 ×2.05
  R.settle = await page.evaluate(async () => {
    const { GOLD } = await import('./src/config/economy.js');
    const gs = window.__ES.scene.getScene('Game');
    gs.run.time = 125; gs.run.victory = true;
    gs.settle();
    const r = gs.reward;
    return { r, expectSurvive: Math.round(2 * GOLD.perMinute * 2.05), stageReward: gs.stage.reward };
  });
  A(R.settle.r.calamity === 7 && R.settle.r.survive === R.settle.expectSurvive && R.settle.r.clear >= Math.round(R.settle.stageReward * 2.05), `结算金币加成 ${JSON.stringify(R.settle)}`);

  // 5) 主菜单面板（第 1 关通关后才有按钮）
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); Save.data.best[1] = { ...(Save.data.best[1] || {}), cleared: true, time: 600, kills: 1 }; Save.data.calamity = ['horde', 'noheal']; Save.setRun(null, true); });
  await toMenu();
  R.menu = await page.evaluate(() => { const m = window.__ES.scene.getScene('Menu'); if (!m.calBtn) return { btn: false }; m.openCalamity(); return { btn: true, label: m.calBtn.text, layer: !!m.settingsLayer }; });
  A(R.menu.btn && R.menu.label === '灾变 3' && R.menu.layer, `主菜单灾变按钮和面板 ${JSON.stringify(R.menu)}`);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/calamity-menu.png` });
  await page.evaluate(async () => { const m = window.__ES.scene.getScene('Menu'); m.closeSettings(); const { Save } = await import('./src/systems/save.js'); Save.data.calamity = []; });
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
