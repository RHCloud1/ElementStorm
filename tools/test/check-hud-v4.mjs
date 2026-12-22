// T-024B（Codex docs/art/hud-v4）：顶栏、经验槽、主动圆钮、清场胶囊、摇杆换皮。
//   - 主线 / 无尽 × 360×640 / 390×844：实际经验进度（填充按比例裁、末端高光跟随）、长数字压成「万」、100:00 时钟居中不超 168、
//     金币不足（灰胶囊 + 红价）、冰主动冷却（冷却底 + 图标 58% + 秒数）/ 风主动就绪；截图 hudv4-<模式>-<宽>x<高>.png
//   - 安全区：模拟顶部 40 / 底部 70 逻辑像素遮挡 → 顶栏和暂停热区下移 38，主线底板与右侧两键上移 36（超出预留 42 + 8）；热区跟着走
//   - 双指：左手拖摇杆不松，右手按主动 → 主动施放、摇杆仍在拖；左手拖到清场上松开不扣钱（T-029 回归）
//   - 清场价格 / 冷却规则不变：轻点扣 50，冷却 20 秒
// 用法（CI：tools/test/ci.sh）：node check-hud-v4.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M07
 * @feature ES-HUDV4-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends M07/HudScene topBar updateEconomy updateActive placeControls, systems/safe-area, systems/input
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
const errs = [];
const report = { shots: [] };
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };

async function start(page, opts) {
  await page.evaluate(async (o) => {
    const { Save } = await import('./src/systems/save.js');
    Save.data.perfHud = false;
    Save.data.gold = o.gold;
    window.__ES_SAFE = o.safe || null;
    const sm = window.__ES.scene;
    for (const k of ['LevelUp', 'Pause', 'ActiveTip', 'GameOver', 'Hud', 'Game']) { const s = sm.getScene(k); if (s && (s.sys.isActive() || s.sys.isPaused())) sm.stop(k); }
    sm.getScene('Menu').scene.start('Game', { stage: 1, main: 'laser', seed: 20261215 });
  }, opts);
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); const h = window.__ES.scene.getScene('Hud'); return g?.sys.isActive() && g.weapons && h?.sys.isActive() && h.clearBtn; }, null, { timeout: 20000 });
  await page.evaluate(async (o) => {
    const { ACTIVE_SPECS } = await import('./src/config/specs.js');
    const gs = window.__ES.scene.getScene('Game');
    gs.spawner.update = () => {};
    gs.bosses.update = () => {};
    gs.openLevelUp = () => {};
    gs.openRelic = () => {};
    gs.openActiveTip = () => { gs.activeTip = null; };
    gs.player.stats.maxHp = gs.player.hp = 1e7;
    if (o.endless) {
      Object.assign(gs.run, { endless: true, endlessMode: 'continue', endlessAt: gs.run.time, endlessGold: 0, endlessChests: 0 });
      gs.endlessT = 60;
      gs.setupEndlessBosses();
      gs.bosses.bossIndex = 0;
    }
    if (o.active) {
      const id = o.active === 'wind' ? 'tornado' : 'orbit';
      gs.weapons.add(id);
      const inst = gs.weapons.owned.get(id);
      inst.level = 5;
      inst.specWith(ACTIVE_SPECS[id]);
      gs.upgrades.recalcPlayer();
    }
  }, opts);
  await page.waitForFunction((o) => { const h = window.__ES.scene.getScene('Hud'); const gs = window.__ES.scene.getScene('Game'); return h.barMode === (o.endless ? 'endless' : 'stage') && (!o.active || gs.actives.cfg); }, opts, { timeout: 5000 });
}

// 摆出「长数字 / 100:00 / 经验 60% / 主动冷却」的状态，读回 HUD 对象
const pose = (page, o) => page.evaluate((o) => {
  const gs = window.__ES.scene.getScene('Game');
  const h = window.__ES.scene.getScene('Hud');
  gs.run.kills = o.kills;
  gs.run.time = o.time;
  if (o.xp) { gs.run.xpNext = o.xp[1]; gs.run.xp = o.xp[0]; } else gs.run.xp = 0; // 固定 6/10、2/4，不改升级曲线（只摆这一帧）
  if (o.cd) gs.actives.cd = gs.actives.cfg.act.cd * 0.5;
  // 等 300 毫秒，并且 HUD 真的又画过几帧（测试机卡到几帧每秒时，只等固定时间会读到旧数字）
  const loop = window.__ES.loop, f0 = loop.frame, t0 = Date.now();
  const drawn = () => new Promise((ok) => { const w = () => ((Date.now() - t0 >= 300 && loop.frame - f0 >= 4) || Date.now() - t0 > 20000 ? ok() : setTimeout(w, 30)); w(); });
  return new Promise((res) => drawn().then(() => {
    const t = h.timeText;
    res({
      kills: h.killText.text, killW: Math.round(h.killText.displayWidth), gold: h.goldText.text, time: t.text, timeX: Math.round(t.x), timeW: Math.round(t.displayWidth),
      level: h.levelText.text, xpK: Math.max(0, Math.min(1, gs.run.xp / gs.run.xpNext)), xpCrop: Math.round(h.xpFill._crop ? h.xpFill._crop.width : -1), xpTexW: h.xpFillTexW, tipX: Math.round(h.xpTip.x), tipOn: h.xpTip.visible,
      clearBg: h.clearBg.texture.key, clearState: h.clearBgState, costColor: h.clearCostText.style.color, cost: h.clearCostText.text,
      actBg: h.actBtn.visible ? h.actBg.texture.key : null, actIconAlpha: Math.round(h.actIcon.alpha * 100) / 100, actCd: h.actCd.visible ? h.actCd.text : null, actCdY: h.actCd.y,
      pause: [h.pauseBtn.x, h.pauseBtn.y], clear: [h.clearBtn.x, h.clearBtn.y], act: [h.actBtn.x, h.actBtn.y], topDy: h.topDy, barDy: h.barDy,
      plateY: h.skillBar.layout.plate.y, stick: [h.gs.inputCtl.base.texture?.key || 'circle', h.gs.inputCtl.knob.texture?.key || 'circle'],
    });
  }));
}, o);

for (const view of [{ width: 360, height: 640 }, { width: 390, height: 844 }]) {
  const ctx = await browser.newContext({ viewport: view, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(String(e.stack || e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Ignored attempt to cancel a touchcancel/.test(m.text())) errs.push('console: ' + m.text()); });
  const tag = `${view.width}x${view.height}`;
  try {
    await page.goto(url);
    await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
    // 主线：冰主动冷却、金币不足（7）
    await start(page, { gold: 7, active: 'ice' });
    await page.waitForTimeout(4600); // 等开局横幅消失
    const s = await pose(page, { kills: 123456, time: 6000, xp: [6, 10], cd: true });
    await page.screenshot({ path: `${out}/hudv4-stage-${tag}.png` });
    report.shots.push(`hudv4-stage-${tag}.png`);
    report[`stage-${tag}`] = s;
    A(s.kills === '12.3万' && s.killW <= 76, `${tag} 击杀压成万且不超 76：${s.kills} ${s.killW}`);
    A(s.gold === '7', `${tag} 金币 ${s.gold}`);
    A(s.time === '100:00' && s.timeX === 360 && s.timeW <= 168, `${tag} 100:00 居中不超 168：${s.time} x${s.timeX} w${s.timeW}`);
    A(s.xpK === 0.6 && Math.abs(s.xpCrop - s.xpTexW * 0.6) <= 2 && s.tipOn && Math.abs(s.tipX - (116 + 576 * 0.6)) <= 2, `${tag} 经验 6/10：裁 ${s.xpCrop}/${s.xpTexW}、高光 x ${s.tipX}`);
    const s2 = await pose(page, { kills: 123456, time: 6000, xp: [2, 4], cd: true });
    A(s2.xpK === 0.5 && Math.abs(s2.xpCrop - s2.xpTexW * 0.5) <= 2 && Math.abs(s2.tipX - (116 + 288)) <= 2, `${tag} 经验 2/4：裁 ${s2.xpCrop}/${s2.xpTexW}、高光 x ${s2.tipX}`);
    A(s.clearState === 'poor' && s.clearBg === 'hud4-clear-off' && s.costColor === '#ff7a7a' && s.cost === '50', `${tag} 金币不足：灰胶囊红价 ${s.clearBg} ${s.costColor}`);
    A(s.actBg === 'hud4-active-cd' && s.actIconAlpha === 0.58 && s.actCd && s.actCdY === 31, `${tag} 冰主动冷却：${s.actBg} ${s.actIconAlpha} ${s.actCd}`);
    A(s.pause.join() === '676,40' && s.clear.join() === '625,1010' && s.act.join() === '628,890' && s.topDy === 0 && s.barDy === 0, `${tag} 主线坐标 ${s.pause} ${s.clear} ${s.act}`);
    A(s.stick.join() === 'hud4-stick-base,hud4-stick-cap', `${tag} 摇杆皮 ${s.stick}`);
    // 无尽：风主动就绪、金币够
    await start(page, { gold: 500, active: 'wind', endless: true });
    await page.waitForTimeout(4600);
    const e = await pose(page, { kills: 9999, time: 754, xp: null, cd: false });
    await page.screenshot({ path: `${out}/hudv4-endless-${tag}.png` });
    report.shots.push(`hudv4-endless-${tag}.png`);
    report[`endless-${tag}`] = e;
    A(e.kills === '9999' && e.gold === '500' && e.time === '12:34', `${tag} 无尽数字 ${e.kills} ${e.gold} ${e.time}`);
    A(!e.tipOn, `${tag} 经验 0 时隐藏高光`);
    A(e.clearState === 'ready' && e.clearBg === 'hud4-clear-ready' && e.actBg === 'hud4-active-wind' && e.actIconAlpha === 1 && e.actCd === null, `${tag} 无尽就绪：${e.clearBg} ${e.actBg}`);
    A(e.clear.join() === '625,938' && e.act.join() === '628,822' && e.plateY === 1078, `${tag} 无尽坐标 ${e.clear} ${e.act}`);
    // 双指：左手拖摇杆，右手按主动；然后左手拖到清场上松开
    if (view.width === 360) {
      const cdp = await ctx.newCDPSession(page);
      const rect = await page.evaluate(() => { const r = window.__ES.canvas.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
      const css = (gx, gy) => ({ x: rect.x + (gx * rect.w) / 720, y: rect.y + (gy * rect.h) / 1280 });
      const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p) => ({ ...p, radiusX: 4, radiusY: 4, force: 1 })) });
      const a0 = css(160, 900), a1 = css(240, 820), act = css(e.act[0], e.act[1]), clr = css(e.clear[0], e.clear[1]);
      await touch('touchStart', [{ id: 1, ...a0 }]); await page.waitForTimeout(60);
      await touch('touchMove', [{ id: 1, ...a1 }]); await page.waitForTimeout(60);
      await touch('touchStart', [{ id: 1, ...a1 }, { id: 2, ...act }]); await page.waitForTimeout(60);
      const mid = await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); return { cd: gs.actives.cd > 0, joy: gs.inputCtl.pointerId, dir: gs.inputCtl.getDirection() }; });
      await touch('touchEnd', [{ id: 2, ...act }]); await page.waitForTimeout(60);
      for (let i = 1; i <= 6; i++) { const p = { x: a1.x + ((clr.x - a1.x) * i) / 6, y: a1.y + ((clr.y - a1.y) * i) / 6 }; await touch('touchMove', [{ id: 1, ...p }]); await page.waitForTimeout(50); }
      await touch('touchEnd', []); await page.waitForTimeout(30);
      const after = await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); const gs = window.__ES.scene.getScene('Game'); return { gold: Save.gold, clears: gs.run.clears, joy: gs.inputCtl.pointerId }; });
      report.twoHands = { mid, after };
      A(mid.cd && mid.joy !== null && (mid.dir.x !== 0 || mid.dir.y !== 0), `双指：拖摇杆时右手施放主动，摇杆不断 ${JSON.stringify(mid)}`);
      A(after.gold === 500 && after.clears === 0 && after.joy === null, `双指：摇杆手指拖到清场松开不扣钱、摇杆立即释放 ${JSON.stringify(after)}`);
      // T-036：单指拖到暂停 / 主动 / 清场上松开、拖动中取消 → 摇杆立即释放、隐藏、方向归零；之后正常按下仍能拖
      const stick = () => page.evaluate(() => { const c = window.__ES.scene.getScene('Game').inputCtl; const d = c.getDirection(); return { id: c.pointerId, shown: c.base.visible, dir: [d.x, d.y] }; });
      const rel = {};
      for (const [name, tgt, end] of [['pause', [676, 40], 'touchEnd'], ['active', e.act, 'touchEnd'], ['clear', e.clear, 'touchEnd'], ['cancel', [300, 700], 'touchCancel'], ['edge', [719, 700], 'touchEnd']]) {
        const t = css(tgt[0], tgt[1]);
        await touch('touchStart', [{ id: 1, ...a0 }]); await page.waitForTimeout(50);
        for (let i = 1; i <= 5; i++) { await touch('touchMove', [{ id: 1, x: a0.x + ((t.x - a0.x) * i) / 5, y: a0.y + ((t.y - a0.y) * i) / 5 }]); await page.waitForTimeout(40); }
        await touch(end, []); await page.waitForTimeout(30);
        rel[name] = await stick();
        A(rel[name].id === null && !rel[name].shown && rel[name].dir.join() === '0,0', `T-036 ${name} 松手后摇杆释放 ${JSON.stringify(rel[name])}`);
        if (await page.evaluate(() => window.__ES.scene.isActive('Pause'))) await page.evaluate(() => { window.__ES.scene.stop('Pause'); window.__ES.scene.getScene('Game').scene.resume(); });
      }
      await touch('touchStart', [{ id: 1, ...a0 }]); await page.waitForTimeout(50);
      await touch('touchMove', [{ id: 1, ...a1 }]); await page.waitForTimeout(60);
      rel.next = await stick();
      await touch('touchEnd', []); await page.waitForTimeout(30);
      A(rel.next.id !== null && rel.next.shown && (rel.next.dir[0] !== 0 || rel.next.dir[1] !== 0), `T-036 之后正常按下仍能拖 ${JSON.stringify(rel.next)}`);
      report.release = rel;
      // 正例：轻点清场仍是 50、冷却 20
      await touch('touchStart', [{ id: 1, ...clr }]); await page.waitForTimeout(50);
      await touch('touchEnd', []); await page.waitForTimeout(80);
      const tap = await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); const gs = window.__ES.scene.getScene('Game'); return { gold: Save.gold, clears: gs.run.clears, cd: gs.run.clearCd }; });
      report.tap = tap;
      A(tap.gold === 450 && tap.clears === 1 && tap.cd > 19, `轻点清场 50、冷却 20：${JSON.stringify(tap)}`);
    }
    // 安全区：顶 40 / 底 70
    await start(page, { gold: 500, safe: { top: 40, bottom: 70 } });
    await page.waitForTimeout(4600);
    const sa = await pose(page, { kills: 5, time: 30, xp: [1, 4], cd: false });
    await page.screenshot({ path: `${out}/hudv4-safe-${tag}.png` });
    report.shots.push(`hudv4-safe-${tag}.png`);
    report[`safe-${tag}`] = sa;
    const hits = await page.evaluate(() => { const h = window.__ES.scene.getScene('Hud'); return [h.hitButton(676, 78), h.hitButton(676, 20), h.hitButton(625, 974)]; });
    A(sa.topDy === 38 && sa.pause.join() === '676,78' && sa.barDy === 36 && sa.clear.join() === '625,974' && sa.plateY === 1170 - 36, `${tag} 安全区挪位 top ${sa.topDy} bar ${sa.barDy} pause ${sa.pause} clear ${sa.clear} plate ${sa.plateY}`);
    A(hits.join() === 'true,false,true', `${tag} 安全区热区跟着挪 ${hits}`);
    await page.evaluate(() => { window.__ES_SAFE = null; });
  } catch (e) {
    errs.push(String(e.stack || e));
  }
  await ctx.close();
}
await browser.close();
report.errors = errs;
console.log(JSON.stringify(report, null, 1));
