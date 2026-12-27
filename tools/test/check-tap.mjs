// T-029（Codex 2026-12-15）：清场 / 暂停按钮只在「同一根手指在热区内按下、没取消、在热区内松开」时成交。
//   用真实浏览器触摸事件（CDP Input.dispatchTouchEvent，hasTouch 页面），不直接调业务函数。
//   每个用例都从独立新局开始（新局清场价格回到 50），初始 100 金币。
//   反例（金币 / 清场次数 / 冷却都不变）：从区外划入、Codex 复现路径 (80,470)→(313,505)、按下后滑出再入、
//     旧矩形角落 (340,533)、双指交叉（A 摇杆划到按钮上松开、B 在按钮上按着滑走）、touchcancel、按住时窗口失焦。
//   T-024B：清场换成胶囊后热区跟胶囊（外扩 6），旧矩形角落 (340,533) 仍在热区外。
//   正例：新局中心轻点只扣 50 一次、进冷却；冷却内再点不扣。
//   暂停按钮：划入不打开，轻点打开。主动按钮：热区和摇杆排除同一个圆。
//   主线（四格）和续战无尽（八格，按钮挪位）各测一遍。
//   修复前日志：legacy 段把清场按钮换回旧绑定（矩形热区 + 只听 pointerup），同样的手势应能复现误扣，证明本测试抓得到。
// 用法（CI：tools/test/ci.sh）：node check-tap.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M07
 * @feature ES-TAP-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends M07/HudScene bindTap hitButton, M12/GameScene clearScreen, M01/input blocker
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import fs from 'node:fs';
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
// touchcancel 不可取消时 Chrome 的提示（Phaser 对 touchcancel 调 preventDefault），不是游戏错误
page.on('console', (m) => { if (m.type() === 'error' && !/Ignored attempt to cancel a touchcancel/.test(m.text())) errs.push('console: ' + m.text()); });
const report = { log: [] };

// 游戏坐标（720×1280）→ 页面 CSS 坐标
let rect;
const css = (gx, gy) => ({ x: rect.x + (gx * rect.w) / 720, y: rect.y + (gy * rect.h) / 1280 });
// 触点：{id, x, y}（CSS）。CDP 语义：touchStart / touchMove 列出当前所有按着的点；touchEnd 列出这次抬起的点（空 = 全部抬起）
const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p) => ({ x: p.x, y: p.y, id: p.id, radiusX: 4, radiusY: 4, force: 1 })) });
const frame = () => page.waitForTimeout(40);
async function drag(id, from, to, steps = 8, others = []) {
  for (let i = 1; i <= steps; i++) {
    const p = { id, x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps };
    await touch('touchMove', [p, ...others]);
    await frame();
  }
}

async function fresh(mode) {
  await page.evaluate(async (mode) => {
    const { Save } = await import('./src/systems/save.js');
    Save.data.perfHud = false;
    Save.data.gold = 100;
    const sm = window.__ES.scene;
    const h0 = sm.getScene('Hud');
    if (h0 && Object.prototype.hasOwnProperty.call(h0, 'hitButton')) delete h0.hitButton; // legacy 段的替换不带到下一局
    for (const k of ['LevelUp', 'Pause', 'ActiveTip', 'GameOver', 'Hud', 'Game']) { const s = sm.getScene(k); if (s && (s.sys.isActive() || s.sys.isPaused())) sm.stop(k); }
    sm.getScene('Menu').scene.start('Game', { stage: 1, main: 'laser', seed: 20261215 });
    window.__tapMode = mode;
  }, mode);
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); const h = window.__ES.scene.getScene('Hud'); return g?.sys.isActive() && g.run && h?.sys.isActive() && h.clearBtn; }, null, { timeout: 20000 });
  await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    gs.spawner.update = () => {};
    gs.bosses.update = () => {};
    gs.openLevelUp = () => {};
    gs.openRelic = () => {};
    gs.openActiveTip = () => { gs.activeTip = null; };
    gs.player.stats.maxHp = gs.player.hp = 1e7;
    if (window.__tapMode === 'endless') {
      Object.assign(gs.run, { endless: true, endlessMode: 'continue', endlessAt: gs.run.time, endlessGold: 0, endlessChests: 0 });
      gs.endlessT = 60;
      gs.setupEndlessBosses();
      gs.bosses.bossIndex = 0;
    }
  });
  // 事件日志：DOM 触摸（标识 / CSS 坐标）+ Phaser 指针（HUD 场景、清场按钮、摇杆）
  await page.evaluate(() => {
    const log = (window.__tapLog = []);
    const cv = window.__ES.canvas;
    const t0 = performance.now();
    const ms = () => Math.round(performance.now() - t0);
    if (!window.__tapDom) {
      window.__tapDom = true;
      for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) {
        cv.addEventListener(type, (e) => window.__tapLog && window.__tapLog.push(`${ms()} dom ${type} ${[...e.changedTouches].map((t) => `#${t.identifier}@${Math.round(t.clientX)},${Math.round(t.clientY)}`).join(' ')} cancelable=${e.cancelable}`), { capture: true });
      }
    }
    const h = window.__ES.scene.getScene('Hud');
    const g = window.__ES.scene.getScene('Game');
    for (const type of ['pointerdown', 'pointerup', 'pointerupoutside']) {
      h.input.on(type, (p) => log.push(`${ms()} hud ${type} id=${p.id} @${Math.round(p.x)},${Math.round(p.y)} down=${Math.round(p.downTime)} cancel=${p.wasCanceled}`));
      g.input.on(type, (p) => log.push(`${ms()} game ${type} id=${p.id} @${Math.round(p.x)},${Math.round(p.y)} joy=${g.inputCtl.pointerId}`));
    }
    for (const type of ['pointerdown', 'pointerup', 'pointerout']) h.clearBtn.on(type, (p) => log.push(`${ms()} clearBtn ${type} id=${p.id} @${Math.round(p.x)},${Math.round(p.y)} armed=${JSON.stringify(h.clearBtn.tap && h.clearBtn.tap.armed)}`));
    const cs = g.clearScreen.bind(g);
    g.clearScreen = () => { log.push(`${ms()} clearScreen`); return cs(); };
    log.push(`order ${window.__ES.scene.scenes.filter((x) => x.sys.isActive()).map((x) => x.sys.settings.key).join('>')}`);
  });
  // 等底栏按模式摆好按钮
  await page.waitForFunction((m) => window.__ES.scene.getScene('Hud').barMode === m, mode, { timeout: 5000 });
  rect = await page.evaluate(() => { const r = window.__ES.canvas.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  return page.evaluate(() => {
    const h = window.__ES.scene.getScene('Hud');
    return { clear: [h.clearBtn.x, h.clearBtn.y], pause: [h.pauseBtn.x, h.pauseBtn.y] };
  });
}

const tapLog = () => page.evaluate(() => window.__tapLog || []);
const state = () => page.evaluate(async () => {
  const { Save } = await import('./src/systems/save.js');
  const g = window.__ES.scene.getScene('Game');
  return { gold: Save.gold, clears: g.run.clears, cd: Math.round(g.run.clearCd * 10) / 10, pause: window.__ES.scene.isActive('Pause'), joy: g.inputCtl.pointerId !== null };
});

// 修复前的清场绑定（HudScene 863012f 原样：容器矩形热区 + 只听 pointerup）
const legacy = () => page.evaluate(() => {
  const h = window.__ES.scene.getScene('Hud');
  const cb = h.clearBtn;
  cb.removeAllListeners('pointerdown'); cb.removeAllListeners('pointerup'); cb.removeAllListeners('pointerout');
  // 不能 removeInteractive 再 setInteractive（Phaser 下一帧才真正移除，会把新热区一起清掉）：直接换回 120×120 矩形
  cb.setSize(120, 120);
  cb.input.hitArea = new Phaser.Geom.Rectangle(0, 0, 120, 120);
  cb.input.hitAreaCallback = Phaser.Geom.Rectangle.Contains;
  cb.on('pointerup', () => { const gs = h.gs; if (gs && gs.clearScreen) gs.clearScreen(); });
  h.tapButtons = h.tapButtons.filter((t) => t.btn !== cb);
  // 旧摇杆排除：圆半径 70
  h.hitButton = (x, y) => (x - cb.x) ** 2 + (y - cb.y) ** 2 <= 70 * 70;
});

const CASES = {
  // 从左下摇杆区划到按钮中心松开
  swipeIn: async (b) => {
    const a = css(160, 940), c = css(b.clear[0], b.clear[1]);
    await touch('touchStart', [{ id: 1, ...a }]); await frame();
    await drag(1, a, c);
    await touch('touchEnd', []); await frame();
  },
  // Codex 原复现路径（360×640 CSS 坐标）
  codexPath: async () => {
    const a = { x: 80, y: 470 }, c = { x: 313, y: 505 };
    await touch('touchStart', [{ id: 1, ...a }]); await frame();
    await drag(1, a, c);
    await touch('touchEnd', []); await frame();
  },
  // 在按钮上按下 → 滑出 → 滑回中心松开
  outIn: async (b) => {
    const c = css(b.clear[0], b.clear[1]), o = css(b.clear[0] - 220, b.clear[1] - 60);
    await touch('touchStart', [{ id: 1, ...c }]); await frame();
    await drag(1, c, o);
    await drag(1, o, c);
    await touch('touchEnd', []); await frame();
  },
  // 旧矩形热区的角落（圆外）：直接点
  corner: async (b) => {
    const k = css(b.clear[0] + 55, b.clear[1] + 56);
    await touch('touchStart', [{ id: 1, ...k }]); await frame();
    report.cornerJoy = report.cornerJoy || [];
    report.cornerJoy.push((await state()).joy); // 角落不在热区 → 这次按下归摇杆
    await touch('touchEnd', []); await frame();
  },
  // 双指交叉：A 在摇杆区按下，B 按在按钮上；A 划到按钮中心松开；B 滑走后松开
  twoFinger: async (b) => {
    const a = css(160, 940), c = css(b.clear[0], b.clear[1]), o = css(b.clear[0] - 200, b.clear[1] + 120);
    await touch('touchStart', [{ id: 1, ...a }]); await frame();
    await touch('touchStart', [{ id: 1, ...a }, { id: 2, ...c }]); await frame();
    await drag(1, a, c, 8, [{ id: 2, ...c }]);
    await touch('touchEnd', [{ id: 1, ...c }]); await frame(); // A 在按钮上抬起（B 还按着）
    await drag(2, c, o);
    await touch('touchEnd', []); await frame();
  },
  // 按住按钮时系统取消触摸
  cancel: async (b) => {
    const c = css(b.clear[0], b.clear[1]);
    await touch('touchStart', [{ id: 1, ...c }]); await frame();
    await touch('touchCancel', []); await frame();
  },
  // 按住按钮时窗口失焦，再在原地松开
  blur: async (b) => {
    const c = css(b.clear[0], b.clear[1]);
    await touch('touchStart', [{ id: 1, ...c }]); await frame();
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await frame();
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await touch('touchEnd', []); await frame();
  },
};
const tap = async (gx, gy) => {
  const c = css(gx, gy);
  await touch('touchStart', [{ id: 1, ...c }]); await frame();
  await touch('touchEnd', []); await frame();
};

try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
  const same = (s) => s.gold === 100 && s.clears === 0 && s.cd === 0;

  // 修复前（旧绑定）：同样的手势会误扣
  report.legacy = {};
  for (const name of ['swipeIn', 'codexPath', 'corner', 'cancel']) {
    const b = await fresh('stage');
    await legacy();
    await CASES[name](b);
    report.legacy[name] = await state();
    report.legacy[name].log = await tapLog();
  }
  delete report.cornerJoy;
  // 旧绑定的事件日志另存一份，下面 same() 只看数值
  const legacyHits = Object.values(report.legacy).filter((s) => !same(s)).length;
  report.log.push(`legacy: ${legacyHits}/4 gestures charged gold`);
  if (legacyHits < 3) errs.push('legacy binding did not reproduce the misfire (test not sensitive): ' + JSON.stringify(report.legacy));

  for (const mode of ['stage', 'endless']) {
    const r = (report[mode] = { neg: {} });
    for (const [name, fn] of Object.entries(CASES)) {
      if (name === 'codexPath' && mode === 'endless') continue; // Codex 路径是主线坐标
      const b = await fresh(mode);
      r.pos = b;
      await fn(b);
      const s = await state();
      r.neg[name] = s;
      if (!same(s) || name === 'twoFinger' || name === 'swipeIn') s.log = await tapLog();
      if (!same(s)) errs.push(`${mode} ${name}: gold/clears/cd changed ${JSON.stringify(s)}`);
      // 手指松开后摇杆一定复位（松开在按钮上时 Game 收不到 pointerup，靠 InputController 每帧检查）
      const joyGone = await page.waitForFunction(() => window.__ES.scene.getScene('Game').inputCtl.pointerId === null, null, { timeout: 3000 }).then(() => true, () => false);
      if (!joyGone) errs.push(`${mode} ${name}: joystick still held after all fingers lifted`);
      if (s.pause) errs.push(`${mode} ${name}: pause opened`);
    }
    // 正例：新局中心轻点 → 只扣 50 一次，进冷却；冷却内再点不扣
    const b = await fresh(mode);
    await tap(b.clear[0], b.clear[1]);
    const s1 = await state();
    await tap(b.clear[0], b.clear[1]);
    const s2 = await state();
    r.tap = [s1, s2];
    if (!(s1.gold === 50 && s1.clears === 1 && s1.cd > 15)) errs.push(`${mode} tap: expected 50 gold / 1 clear / cooldown, got ${JSON.stringify(s1)}`);
    if (!(s2.gold === 50 && s2.clears === 1)) errs.push(`${mode} tap during cooldown charged again ${JSON.stringify(s2)}`);
    // 暂停按钮：从摇杆区划入松开不打开；轻点打开
    const a = css(300, 400), pc = css(b.pause[0], b.pause[1]);
    await touch('touchStart', [{ id: 1, ...a }]); await frame();
    await drag(1, a, pc);
    await touch('touchEnd', []); await frame();
    const p1 = (await state()).pause;
    await tap(b.pause[0], b.pause[1]);
    // 暂停页在下一帧才启动（CI 无头帧率低时要等几百毫秒）
    await page.waitForFunction(() => window.__ES.scene.isActive('Pause'), null, { timeout: 3000 }).catch(() => {});
    const p2 = (await state()).pause;
    r.pauseBtn = { swipeIn: p1, tap: p2 };
    if (p1) errs.push(`${mode} pause opened by swipe-in`);
    if (!p2) errs.push(`${mode} pause tap did not open`);
    if (report.cornerJoy) { r.cornerJoy = report.cornerJoy.pop(); if (!r.cornerJoy) errs.push(`${mode} corner: joystick should own the press outside the hit circle`); }
    report.log.push(`${mode}: ${Object.keys(r.neg).length} negative gestures unchanged=${Object.values(r.neg).every(same)}, tap ${s1.gold}/${s1.clears}, cooldown tap ${s2.gold}/${s2.clears}, pause swipe ${p1} tap ${p2}`);
  }
  delete report.cornerJoy;

  // 主动按钮：热区 = 摇杆排除（同一个圆），圆外一点归摇杆
  const geo = await page.evaluate(() => {
    const h = window.__ES.scene.getScene('Hud');
    // 每个按钮：右边缘和上边缘内外各 1 像素，hitButton（摇杆排除）和按钮自己的热区回调结论一致
    return h.tapButtons.map((t) => {
      const b = t.btn;
      const ex = t.r || t.w / 2, ey = t.r || t.h / 2;
      const own = (dx, dy) => !!b.input.hitAreaCallback(b.input.hitArea, dx + b.width / 2, dy + b.height / 2);
      const pts = [[ex - 1, 0, true], [ex + 1, 0, false], [0, -(ey - 1), true], [0, -(ey + 1), false]];
      // 圆外一点要是正好落在隔壁按钮里（测试版的两个按钮贴着，T-137 放大热区后），那一点归隔壁，也不归摇杆
      const next = (dx, dy) => h.tapButtons.some((o) => o !== t && o.btn.visible && o.btn.input.hitAreaCallback(o.btn.input.hitArea, b.x + dx - o.btn.x + o.btn.width / 2, b.y + dy - o.btn.y + o.btn.height / 2));
      const bad = pts.filter(([dx, dy, want]) => h.hitButton(b.x + dx, b.y + dy) !== ((want && b.visible) || next(dx, dy)) || own(dx, dy) !== want || (want && next(dx, dy)));
      return { x: b.x, y: b.y, r: t.r, w: t.w, h: t.h, visible: b.visible, bad };
    });
  });
  report.geometry = geo;
  for (const g of geo) if (g.bad.length) errs.push('hitButton / button hit area disagree ' + JSON.stringify(g));
} catch (e) {
  errs.push(String(e.stack || e));
}
await browser.close();
report.errors = errs;
console.log(JSON.stringify(report, null, 1));
