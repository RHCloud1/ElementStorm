// T-049 能量不足弹窗实时更新（Codex D19 §C，docs/design-review-d19.md）：
//   - 弹窗开着时每秒按当前时间刷新（受控时钟 Energy.clock）：9 → 10 时出现「继续挑战第 n 关」，不自动开战；文字里的恢复周期读配置
//   - 切回前台（game 'visible' 事件）立刻刷新，不等下一秒
//   - 「继续挑战」快速连点两次只开一局、扣一次 10 点；免费无尽和取消照旧
//   - 遮罩挡住底下的关卡卡片；关掉再开不留重复计时器（scene.energyTimers）
// 用法（CI：tools/test/ci.sh）：node check-energy-dialog.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M07
 * @feature ES-ENERGY-02.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends scenes/MenuScene.showEnergyShort, systems/energy
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const report = {};

const menuUp = () => page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive() && window.__ES.scene.getScene('Menu').cards, null, { timeout: 20000, polling: 100 });
const info = () => page.evaluate(() => { const m = window.__ES.scene.getScene('Menu'); return { open: !!m.energyDialog, info: m.energyShortInfo, go: !!(m.energyGoBtn && m.energyGoBtn.visible), timers: m.energyTimers || 0, text: m.energyDialog ? m.energyDialog.list.find((o) => o.type === 'Text' && o.text.includes('点能量才掉碎片'))?.text : null, game: !!window.__ES.scene.getScene('Game')?.sys.isActive(), value: window.__EN.value }; });
const at = (lx, ly) => page.evaluate(([lx, ly]) => { const c = document.querySelector('canvas').getBoundingClientRect(); return { x: c.left + (lx * c.width) / 720, y: c.top + (ly * c.height) / 1280 }; }, [lx, ly]);

try {
  await page.goto(url);
  await menuUp();
  await page.evaluate(async () => {
    const { Energy } = await import('./src/systems/energy.js');
    const { Save } = await import('./src/systems/save.js');
    const { ENERGY } = await import('./src/config/energy.js');
    window.__EN = Energy; window.__S = Save; window.__ENC = ENERGY;
    Save.record(1, { time: 400, kills: 10, cleared: true, stars: 1 });
    window.__T = 2e12;
    Energy.clock = () => window.__T;
    Energy.useFree(1); // 今天那次免费用掉了，再打要 10 点
    const e = Energy.data(); e.value = 9; e.at = window.__T - (ENERGY.regenMs - 2000); e.last = e.at; e.gap = null; // 再过 2 秒到 10
    Save.flush();
  });
  await page.evaluate(() => { const m = window.__ES.scene.getScene('Menu'); m.cards = null; m.scene.start('Menu', { view: 'stages' }); });
  await menuUp();

  // ---- 打开：9 点，没有继续按钮 ----
  await page.evaluate(() => window.__ES.scene.getScene('Menu').startStage(1));
  report.open = await info();
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${out}/energy-dialog-wait.png` });
  // 遮罩挡住底下的卡片：点第一关卡片位置
  const card = await page.evaluate(() => { const m = window.__ES.scene.getScene('Menu'); const c = m.cards[0]; return { x: c.x, y: c.y }; });
  const cp = await at(card.x, card.y);
  await page.mouse.click(cp.x, cp.y);
  await page.waitForTimeout(200);
  report.blocked = await info();
  // ---- 停留跨过 9 → 10：每秒刷新出现「继续挑战」，不自动开战 ----
  await page.evaluate(() => { window.__T += 3000; });
  await page.waitForFunction(() => window.__ES.scene.getScene('Menu').energyShortInfo?.ready, null, { timeout: 30000, polling: 100 }).catch(() => {});
  report.ready = await info();
  await page.waitForTimeout(1500);
  report.stillMenu = await info();
  await page.screenshot({ path: `${out}/energy-dialog-ready.png` });
  // ---- 后台回来：立刻刷新 ----
  await page.evaluate(() => { window.__T += 6 * 60 * 1000; window.__ES.events.emit('visible'); });
  report.visible = await info();
  // ---- 继续挑战：快速连点两次只开一局 ----
  const gb = await page.evaluate(() => { const b = window.__ES.scene.getScene('Menu').energyGoBtn; return { x: b.x, y: b.y }; });
  const gp = await at(gb.x, gb.y);
  const v0 = report.visible.value;
  await page.mouse.click(gp.x, gp.y);
  await page.mouse.click(gp.x, gp.y);
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.run && g.run.energyDone; }, null, { timeout: 20000, polling: 100 });
  report.started = await page.evaluate(() => ({ value: window.__EN.value, stats: { ...window.__S.data.energyStats }, timers: window.__ES.scene.getScene('Menu').energyTimers || 0 }));
  report.v0 = v0;
  // ---- 关掉再开：不留重复计时器 ----
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').cards = null; window.__ES.scene.getScene('Game').toMenu(); });
  await menuUp();
  await page.evaluate(() => { const e = window.__EN.data(); e.value = 3; e.at = window.__T; e.last = e.at; e.gap = null; });
  const timers = [];
  for (let k = 0; k < 3; k++) {
    await page.evaluate(() => window.__ES.scene.getScene('Menu').startStage(1));
    timers.push((await info()).timers);
    await page.evaluate(() => { const b = window.__ES.scene.getScene('Menu').energyCancelBtn; b.emit('pointerdown'); b.emit('pointerup'); b.emit('pointerup'); });
    timers.push((await info()).timers);
  }
  report.timers = timers;
  report.regenText = await page.evaluate(() => `每 ${Math.round(window.__ENC.regenMs / 60000)} 分钟`);
  await page.evaluate(() => { window.__EN.clock = null; });
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}

const O = report.open || {};
A(O.open && O.info && O.info.value === 9 && O.info.cost === 10 && !O.info.ready && !O.go, `打开时 9 点、没有继续按钮（${JSON.stringify(O.info)}）`);
A(O.text && report.regenText && O.text.includes(report.regenText), `恢复周期读配置（${O.text}）`);
A(report.blocked && report.blocked.open && !report.blocked.game, '遮罩挡住底下的关卡卡片');
A(report.ready && report.ready.info && report.ready.info.value === 10 && report.ready.info.ready && report.ready.go, `停留跨过 9 → 10：出现继续挑战（${JSON.stringify(report.ready && report.ready.info)}）`);
A(report.stillMenu && report.stillMenu.open && !report.stillMenu.game, '够了也不自动开战');
A(report.visible && report.visible.info && report.visible.info.value === 11, `切回前台立刻刷新（${JSON.stringify(report.visible && report.visible.info)}）`);
A(report.started && report.started.value === report.v0 - 10 && report.started.stats.resumed === 1, `继续挑战连点两次只开一局、扣一次（${JSON.stringify(report.started)}，原 ${report.v0}）`);
A(report.started && report.started.timers === 0, '开战后弹窗计时器已清');
A(report.timers && report.timers.join() === '1,0,1,0,1,0', `关掉再开不留重复计时器（${report.timers}）`);

await browser.close();
console.log(JSON.stringify({ errors: errs, report }, null, 1));
