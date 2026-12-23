// T-088 冷启动流程（Codex 动态标题 storm-title）：真实触控走 冷启动标题 → 开始游戏 → 主界面（ES-HUB-01）→ 出战；
// 标题和收起动画期间连点不穿透到主界面的按钮；回主界面不重复弹标题。
// 用法：node check-title.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）；截图 title-*.png
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const R = {};
const cdp = await ctx.newCDPSession(page);
const tap = async (x, y, hold = 120) => {
  const p = await page.evaluate(([x, y]) => { const r = window.__ES.canvas.getBoundingClientRect(); return { x: r.left + x * r.width / 720, y: r.top + y * r.height / 1280 }; }, [x, y]);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...p, id: 1 }] });
  await page.waitForTimeout(hold);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
// 标题层：depth 9000 的容器；遮罩：depth 8999 的 zone
const state = () => page.evaluate(() => {
  const g = window.__ES, m = g.scene.getScene('Menu');
  return { menu: m.sys.isActive(), game: g.scene.isActive('Game'), title: m.sys.isActive() && m.children.list.some((o) => o.depth === 9000), shield: m.sys.isActive() && m.children.list.some((o) => o.depth === 8999) };
});
const at = (k) => page.evaluate((k) => { const t = window.__ES.scene.getScene('Menu')[k].getWorldTransformMatrix(); return { x: t.tx, y: t.ty }; }, k);
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive() && window.__ES.scene.getScene('Menu').fightBtn, null, { timeout: 30000, polling: 100 });
  await page.waitForTimeout(900);
  R.cold = await state();
  await page.screenshot({ path: `${out}/title-cold.png` });
  const c = await at('stageCard');
  await tap(c.x, c.y); // 标题还在：点下面关卡卡片的位置不能穿透
  await page.waitForTimeout(300);
  R.through = await state();
  await tap(360, 1070);
  await tap(360, 1045, 40); // 过渡动画期间在同一处连点：下面正好是「出战」
  await page.waitForTimeout(150);
  R.during = await state();
  await page.waitForFunction(() => !window.__ES.scene.getScene('Menu').children.list.some((o) => o.depth >= 8999), null, { timeout: 15000, polling: 50 });
  await page.waitForTimeout(500);
  R.select = await state();
  await page.screenshot({ path: `${out}/title-select.png` });
  const c1 = await at('fightBtn');
  await tap(c1.x, c1.y);
  await page.waitForFunction(() => window.__ES.scene.isActive('Game'), null, { timeout: 15000, polling: 100 });
  R.battle = await state();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/title-battle.png` });
  await page.evaluate(() => { const sm = window.__ES.scene; for (const k of ['Hud', 'LevelUp', 'Pause']) if (sm.isActive(k)) sm.stop(k); sm.getScene('Game').scene.start('Menu'); });
  await page.waitForFunction(() => window.__ES.scene.getScene('Menu').sys.isActive(), null, { timeout: 15000, polling: 100 });
  await page.waitForTimeout(500);
  R.back = { ...await state(), view: await page.evaluate(() => window.__ES.scene.getScene('Menu').view) };
  A(R.cold.title && R.cold.shield && !R.cold.game, `冷启动出标题 ${JSON.stringify(R.cold)}`);
  A(R.through.menu && !R.through.game && !R.during.game, `标题和过渡期间不穿透 ${JSON.stringify([R.through, R.during])}`);
  A(R.select.menu && !R.select.title && !R.select.shield, `开始游戏后进主界面 ${JSON.stringify(R.select)}`);
  A(R.battle.game, `点出战开战 ${JSON.stringify(R.battle)}`);
  A(R.back.menu && !R.back.title && R.back.view === 'home', `回主界面不重复弹标题 ${JSON.stringify(R.back)}`);
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); }
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
