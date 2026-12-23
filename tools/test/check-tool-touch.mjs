// 升级界面触控（Codex 12-21 复现 + T-081 验收 2）：所有控件都要同一根手指在同一个控件上按下、抬起才触发。
//   单卡（只剩虚空 Lv3→4）：从底栏外滑到「跳过」上抬手不跳过；之后点卡只升级一次。
//   三张：空白滑入「更多」、卡面滑到「换一批」、按下「更多」滑出、按下卡片滑出、第二根手指干扰都不触发；
//   正常点「更多」→ 选卡 → 返回 → 返回逐层回到手牌，不扣次数；「更多」→ 本局排除 → 撤销恢复手牌 / 次数 / 名单；最后点卡只升级一次。
// 真实触控事件（CDP Input.dispatchTouchEvent，360×640 触屏），不是直接调方法。
// 用法（CI：tools/test/ci.sh）：node check-tool-touch.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, recordVideo: { dir: out, size: { width: 360, height: 640 } } });
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const R = {};
const pt = (p, id = 1) => ({ x: p.x, y: p.y, id });
const touch = async (type, pts) => { await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : pts }); await page.waitForTimeout(60); };
const drag = async (a, b) => { await touch('touchStart', [pt(a)]); for (let i = 1; i <= 4; i++) await touch('touchMove', [pt({ x: a.x + (b.x - a.x) * i / 4, y: a.y + (b.y - a.y) * i / 4 })]); await touch('touchEnd', [pt(b)]); };
const tap = async (p) => { await touch('touchStart', [pt(p)]); await touch('touchEnd', [pt(p)]); };
// 游戏坐标 → 页面坐标
const toPage = (g) => page.evaluate((g) => { const r = window.__ES.canvas.getBoundingClientRect(); const s = window.__ES.scale; return { x: r.left + g.x * r.width / s.gameSize.width, y: r.top + g.y * r.height / s.gameSize.height }; }, g);
const hit = (id) => page.evaluate((id) => window.__ES.scene.getScene('LevelUp').hits[id] || null, id);
const at = async (id) => { const h = await hit(id); if (!h) throw Error('no control ' + id); return toPage(h); };
// 等过防误触延迟和进场动画（按游戏时间）
const ready = () => page.waitForFunction(() => { const s = window.__ES.scene.getScene('LevelUp'); return s && s.sys.isActive() && s.time.now - s.openedAt > 480 && s.cardObjs.every((o) => !o.active || o.alpha > 0.9); }, null, { timeout: 8000, polling: 50 });
const tapId = async (id) => { await ready(); await tap(await at(id)); };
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
  await page.waitForFunction(() => { const s = window.__ES.scene.getScene('LevelUp'); return s && s.sys.isActive() && s.layout && s.layout.length && s.hits && s.hits.skip; }, null, { timeout: 8000, polling: 50 });
  await ready();
};
const state = () => page.evaluate(() => {
  const s = window.__ES.scene.getScene('LevelUp'); const gs = window.__ES.scene.getScene('Game'); const u = gs.upgrades;
  const on = !!(s && s.sys.isActive());
  return { open: on, sheet: on && s.sheet ? s.sheet.kind : null, picked: on ? s.picked : null, hand: on ? s.choices.map((c) => `${c.kind}:${c.id}`) : null, note: on && s.subtitle ? s.subtitle.text : '',
    lv: gs.weapons.levelOf('voidorb'), pending: gs.xp.pending, tools: { ...u.tools }, banned: [...u.banned], undo: on ? !!s.undoState : null };
});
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

  // 1) 单卡：只有「跳过」；从底栏外滑到「跳过」抬手 → 不跳过；点卡 → 升到 Lv4，只升一次
  await openLevelUp('only');
  R.only = { foot: await page.evaluate(() => Object.keys(window.__ES.scene.getScene('LevelUp').footButtons)) };
  const skip = await hit('skip');
  await drag(await toPage({ x: skip.x, y: skip.y - skip.h / 2 - 40 }), await toPage(skip));
  R.only.afterDrag = await state();
  await page.screenshot({ path: `${out}/tool-touch-only.png` });
  await tapId('card0');
  R.only.closed = await waitClosed();
  await page.waitForTimeout(400);
  R.only.after = await state();
  A(R.setup === 3 && R.only.foot.join() === 'skip', `单卡只留跳过 ${JSON.stringify(R.only.foot)}`);
  A(R.only.afterDrag.open && !R.only.afterDrag.picked && R.only.afterDrag.pending === 1, `滑入跳过不触发 ${JSON.stringify(R.only.afterDrag)}`);
  A(R.only.closed && R.only.after.lv === 4 && R.only.after.pending === 0 && !R.only.after.open, `滑入后点卡只升级一次 ${JSON.stringify(R.only.after)}`);

  // 2) 三张：各种滑入 / 滑出 / 第二根手指都不触发
  await openLevelUp('mixed');
  R.mixed = { s0: await state() };
  const more = await hit('more'), roll = await hit('roll'), card0 = await hit('card0'), card2 = await hit('card2');
  await drag(await toPage({ x: more.x, y: more.y - more.h / 2 - 40 }), await toPage(more));
  R.mixed.blankToMore = await state();
  await drag(await toPage({ x: roll.x, y: card2.y + card2.h / 2 - 12 }), await toPage(roll)); // 从最下面那张卡滑到「换一批」
  R.mixed.cardToRoll = await state();
  await drag(await toPage(more), await toPage({ x: more.x, y: more.y - more.h / 2 - 80 })); // 按下「更多」滑出
  R.mixed.moreOut = await state();
  await drag(await toPage(card0), await toPage({ x: card0.x, y: card0.y + card0.h / 2 + 60 })); // 按下卡片滑出
  R.mixed.cardOut = await state();
  // 第二根手指：手指 1 按住卡片，手指 2 按在别处，一起抬起 → 不选
  const c0 = await toPage(card0), other = await toPage({ x: 360, y: 200 });
  await touch('touchStart', [pt(c0, 1)]);
  await touch('touchStart', [pt(c0, 1), pt(other, 2)]);
  await touch('touchEnd', []);
  R.mixed.twoFingers = await state();
  const quiet = (s) => s.open && !s.picked && s.sheet === null && s.tools.refresh === R.mixed.s0.tools.refresh && s.pending === 1;
  A(quiet(R.mixed.blankToMore) && quiet(R.mixed.cardToRoll) && quiet(R.mixed.moreOut) && quiet(R.mixed.cardOut) && quiet(R.mixed.twoFingers), `滑入 / 滑出 / 第二根手指都不触发 ${JSON.stringify(R.mixed)}`);

  // 正常点「更多」→ 选被动 → 返回 → 返回：逐层回到手牌，不扣次数
  await tapId('more');
  R.mixed.more = await page.evaluate(() => { const s = window.__ES.scene.getScene('LevelUp'); return s.sheet && { kind: s.sheet.kind, rows: s.sheet.rows.map((r) => r.name) }; });
  const pIdx = await page.evaluate(() => { const s = window.__ES.scene.getScene('LevelUp'); const p = s.choices.find((c) => c.kind === 'passive'); return s.sheet.rows.findIndex((r) => r.name === s.viewOf(p).name); });
  await tapId('row' + pIdx);
  R.mixed.manage = await page.evaluate(() => { const s = window.__ES.scene.getScene('LevelUp'); return s.sheet && { kind: s.sheet.kind, rows: s.sheet.rows.map((r) => r.name) }; });
  await page.screenshot({ path: `${out}/tool-touch-manage.png` });
  await tapId('back');
  R.mixed.back1 = await state();
  await tapId('back');
  R.mixed.back2 = await state();
  A(R.mixed.more && R.mixed.more.kind === 'more' && R.mixed.more.rows.length === 3, `「更多」先选目标卡 ${JSON.stringify(R.mixed.more)}`);
  A(R.mixed.manage && R.mixed.manage.kind === 'manage' && R.mixed.manage.rows.join() === '下次保留,本局排除', `选卡后只显示合法动作 ${JSON.stringify(R.mixed.manage)}`);
  A(R.mixed.back1.sheet === 'more' && R.mixed.back2.sheet === null && JSON.stringify(R.mixed.back2.tools) === JSON.stringify(R.mixed.s0.tools) && R.mixed.back2.hand.join() === R.mixed.s0.hand.join(), `返回逐层回到手牌、不扣次数 ${JSON.stringify([R.mixed.back1, R.mixed.back2])}`);

  // 「更多」→ 被动 → 本局排除 → 撤销
  await tapId('more');
  await tapId('row' + pIdx);
  await tapId('row1');
  R.mixed.banished = await state();
  await page.screenshot({ path: `${out}/tool-touch-undo.png` });
  await tapId('undo');
  R.mixed.undone = await state();
  const pKey = R.mixed.s0.hand.find((k) => k.startsWith('passive:'));
  A(R.mixed.banished.sheet === null && !R.mixed.banished.hand.includes(pKey) && R.mixed.banished.tools.banish === R.mixed.s0.tools.banish - 1 && R.mixed.banished.undo && /本局已排除/.test(R.mixed.banished.note), `本局排除：补卡、扣次数、可撤销 ${JSON.stringify(R.mixed.banished)}`);
  A(R.mixed.undone.hand.join() === R.mixed.s0.hand.join() && JSON.stringify(R.mixed.undone.tools) === JSON.stringify(R.mixed.s0.tools) && R.mixed.undone.banned.join() === R.mixed.s0.banned.join() && !R.mixed.undone.undo, `撤销恢复手牌 / 次数 / 名单 ${JSON.stringify(R.mixed.undone)}`);

  // 最后点虚空卡 → 升到 Lv5，只升一次
  const vi = await page.evaluate(() => window.__ES.scene.getScene('LevelUp').choices.findIndex((c) => c.kind === 'weapon' && c.id === 'voidorb'));
  await tapId('card' + vi);
  R.mixed.closed = await waitClosed();
  await page.waitForTimeout(400);
  R.mixed.after = await state();
  A(R.mixed.closed && R.mixed.after.lv === 5 && R.mixed.after.pending === 0 && !R.mixed.after.open, `点卡正常升级一次 ${JSON.stringify(R.mixed.after)}`);
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}
await ctx.close(); // 录像写盘（outDir/*.webm）
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
