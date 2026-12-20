// 升级界面底栏触控（Codex 12-21 复现）：手指从空白处按下、滑到「放逐」上抬手，不能进入放逐模式；之后正常点升级卡要真的升级。
// 也测：从卡面滑到按钮上抬手、按下按钮再滑出抬手都不触发；正常点按钮照常；当前没有能放逐的卡时「放逐」置灰；模式下点了不能放逐的卡会退出模式。
// 真实触控事件（CDP Input.dispatchTouchEvent，360×640 触屏），不是直接调 banish()。
// 用法（CI：tools/test/ci.sh）：node check-tool-touch.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const R = {};
const touch = async (type, p) => { await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: p.x, y: p.y, id: 1 }] }); await page.waitForTimeout(60); };
const drag = async (a, b) => { await touch('touchStart', a); for (let i = 1; i <= 4; i++) await touch('touchMove', { x: a.x + (b.x - a.x) * i / 4, y: a.y + (b.y - a.y) * i / 4 }); await touch('touchEnd', b); };
const tap = async (p) => { await touch('touchStart', p); await touch('touchEnd', p); };
// 游戏坐标 → 页面坐标
const toPage = (g) => page.evaluate((g) => { const r = window.__ES.canvas.getBoundingClientRect(); const s = window.__ES.scale; return { x: r.left + g.x * r.width / s.gameSize.width, y: r.top + g.y * r.height / s.gameSize.height }; }, g);
// 打开升级界面：hand = 'only'（只有虚空升级）/ 'mixed'（虚空 + 一张被动 + 一张新技能）
const openLevelUp = async (hand) => {
  await page.evaluate((hand) => {
    const gs = window.__ES.scene.getScene('Game'), u = gs.upgrades;
    const real = u.choices.bind(u);
    u.choices = () => {
      u.choices = real;
      const c = u.candidates();
      const vo = c.find((x) => x.kind === 'weapon' && x.id === 'voidorb');
      return hand === 'only' ? [vo] : [vo, c.find((x) => x.kind === 'passive'), c.find((x) => x.kind === 'weapon' && x.isNew)].filter(Boolean);
    };
    gs.xp.pending = 1;
  }, hand);
  await page.waitForFunction(() => { const s = window.__ES.scene.getScene('LevelUp'); return s && s.sys.isActive() && s.layout && s.layout.length && s.toolButtons && s.toolButtons.banish; }, null, { timeout: 8000, polling: 50 });
  await page.waitForTimeout(700); // 防误触延迟
  return page.evaluate(() => {
    const s = window.__ES.scene.getScene('LevelUp');
    const b = s.toolButtons.banish;
    const vi = s.choices.findIndex((c) => c.kind === 'weapon' && c.id === 'voidorb');
    const card = s.layout[vi].card;
    return { banish: { x: b.x, y: b.y, w: b.w, h: b.h, enabled: b.enabled }, lock: { ...s.toolButtons.lock }, card: { x: card.x + card.w / 2, y: card.y + card.h / 2, top: card.y, h: card.h }, cards: s.layout.map((l) => l.card) };
  });
};
const state = () => page.evaluate(() => { const s = window.__ES.scene.getScene('LevelUp'); const gs = window.__ES.scene.getScene('Game'); return { open: !!(s && s.sys.isActive()), mode: s ? s.mode : null, sub: s && s.subtitle ? s.subtitle.text : '', lv: gs.weapons.levelOf('voidorb'), banned: [...gs.upgrades.banned], banish: gs.upgrades.tools.banish }; });
const waitClosed = () => page.waitForFunction(() => !window.__ES.scene.getScene('LevelUp')?.sys.isActive(), null, { timeout: 5000, polling: 50 }).then(() => true, () => false);
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  await page.evaluate(async () => { const { Energy } = await import('./src/systems/energy.js'); Energy.canStart = () => true; });
  await page.evaluate(() => window.__ES.scene.getScene('Menu').startStage(1, true, 'laser'));
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run && g.run.time < 1; }, null, { timeout: 20000, polling: 100 });
  R.setup = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game'), u = gs.upgrades;
    gs.spawner.update = () => {};
    gs.player.takeDamage = () => false;
    for (let i = 0; i < 3; i++) { const c = u.candidates().find((x) => x.kind === 'weapon' && x.id === 'voidorb'); if (c) u.apply(c); }
    return gs.weapons.levelOf('voidorb');
  });

  // 1) 只剩虚空 Lv3→4：放逐置灰；空白处按下 → 滑到放逐上抬手 → 点虚空卡 → 升到 Lv4
  R.only = { ui: await openLevelUp('only') };
  const L1 = R.only.ui;
  const blank1 = await toPage({ x: L1.banish.x, y: L1.banish.y - L1.banish.h / 2 - 24 }); // 按钮上方空白
  await drag(blank1, await toPage({ x: L1.banish.x, y: L1.banish.y }));
  R.only.afterDrag = await state();
  await page.screenshot({ path: `${out}/tool-touch-only.png` });
  await tap(await toPage(L1.card));
  R.only.closed = await waitClosed();
  R.only.after = await state();
  A(R.setup === 3 && L1.banish.enabled === false, `只剩已学升级卡时放逐置灰 ${JSON.stringify(L1)}`);
  A(R.only.afterDrag.mode === null && R.only.closed && R.only.after.lv === 4 && !R.only.after.banned.includes('weapon:voidorb'), `滑入放逐后点卡正常升级 ${JSON.stringify(R.only)}`);

  // 2) 有能放逐的卡（放逐可用）：空白滑入、卡面滑入、按下按钮滑出都不进模式；之后点虚空卡正常升级
  R.mixed = { ui: await openLevelUp('mixed') };
  const L2 = R.mixed.ui;
  const btn = await toPage({ x: L2.banish.x, y: L2.banish.y });
  await drag(await toPage({ x: L2.banish.x, y: L2.banish.y - L2.banish.h / 2 - 24 }), btn);
  R.mixed.blank = await state();
  await drag(await toPage({ x: L2.card.x, y: L2.cards[L2.cards.length - 1].y + L2.cards[L2.cards.length - 1].h - 10 }), btn); // 从最下面那张卡滑下来
  R.mixed.fromCard = await state();
  await drag(btn, await toPage({ x: L2.banish.x, y: L2.banish.y - L2.banish.h / 2 - 60 })); // 按下按钮滑出
  R.mixed.slideOut = await state();
  A(L2.banish.enabled === true && R.mixed.blank.mode === null && R.mixed.fromCard.mode === null && R.mixed.slideOut.mode === null && R.mixed.slideOut.banish === R.mixed.blank.banish, `滑入 / 滑出都不触发 ${JSON.stringify(R.mixed)}`);
  // 正常点按钮 → 进放逐模式；点已学的虚空卡 → 退出模式、提示、不放逐
  await tap(btn);
  R.mixed.tapMode = await state();
  await page.waitForTimeout(600); // 换模式会重画卡片，过了防误触延迟再点
  await tap(await toPage(L2.card));
  R.mixed.invalid = await state();
  A(R.mixed.tapMode.mode === 'banish' && R.mixed.invalid.mode === null && R.mixed.invalid.open && /不能放逐/.test(R.mixed.invalid.sub) && !R.mixed.invalid.banned.includes('weapon:voidorb'), `正常点按钮进模式，点不能放逐的卡退出模式 ${JSON.stringify({ tap: R.mixed.tapMode, inv: R.mixed.invalid })}`);
  await page.screenshot({ path: `${out}/tool-touch-mixed.png` });
  // 退出模式后再点虚空卡 → 升到 Lv5
  await page.waitForTimeout(600);
  const L2b = await page.evaluate(() => { const s = window.__ES.scene.getScene('LevelUp'); const vi = s.choices.findIndex((c) => c.kind === 'weapon' && c.id === 'voidorb'); const c = s.layout[vi].card; return { x: c.x + c.w / 2, y: c.y + c.h / 2 }; });
  await tap(await toPage(L2b));
  R.mixed.closed = await waitClosed();
  R.mixed.after = await state();
  A(R.mixed.closed && R.mixed.after.lv === 5, `退出模式后点卡正常升级 ${JSON.stringify(R.mixed.after)}`);
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
