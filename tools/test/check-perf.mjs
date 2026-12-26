// 性能项回归（设计指导 v2 §15，ES-PERF-02～05）：
//   budget     一帧里大量潮湿怪被电：范围反应每帧 / 每区域有上限，超出的计入 skipped；下一帧恢复
//   merge      同一只怪同一时间的同色伤害数字合并成一个，暴击单独显示
//   offscreen  镜头外的怪隐藏，回到镜头内显示
//   monitor    性能监控有数据；测试版 HUD 性能面板（暂停菜单开关）；战报性能行
// 用法（CI：tools/test/ci.sh）：node check-perf.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M09
 * @feature ES-PERF-02.t, ES-PERF-03.t, ES-PERF-04.t, ES-PERF-05.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends M09/reactions.areaOk perf, M04/combat.showNumber, enemy-manager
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
  await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    gs.spawner.update = () => {};
    gs.bosses.update = () => {};
    gs.openLevelUp = () => {};
    gs.player.stats.maxHp = gs.player.hp = 1e7;
  });

  report.budget = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    const p = gs.player;
    const R = gs.combat.reactions;
    const list = [];
    for (let i = 0; i < 60; i++) { const e = gs.enemies.spawn('slime', p.x + 300 + (i % 8) * 12, p.y + Math.floor(i / 8) * 12, 1e6); e.speed = 0; list.push(e); }
    gs.update(0, 1); // 进网格
    for (const e of list) gs.combat.status.wet(e, 99);
    const ch = gs.weapons.owned.get('chain');
    const s0 = R.skipped;
    const frame = gs.combat.frame;
    for (const e of list) ch.hit(e, 10, p.x, p.y, 0);
    const r = { sameFrame: gs.combat.frame === frame, skipped: R.skipped - s0, total: R.areaTotal };
    gs.combat.update(0.016);
    ch.hit(list[0], 10, p.x, p.y, 0);
    r.nextFrameTotal = R.areaTotal;
    gs.enemies.releaseAll();
    return r;
  });

  report.numDiag = await page.evaluate(() => { const c = window.__ES.scene.getScene('Game').combat; const lifes = []; c.texts.forEachActive((t) => lifes.push(+(t.life || 0).toFixed(2))); return { frame: c.frame, active: lifes.length, lifes: lifes.slice(0, 8) }; });
  await page.waitForTimeout(1200); // 等上一项的伤害数字飘完（数字对象池有上限）
  report.numDiag.after = await page.evaluate(() => { const c = window.__ES.scene.getScene('Game').combat; const lifes = []; c.texts.forEachActive((t) => lifes.push(+(t.life || 0).toFixed(2))); return { frame: c.frame, active: lifes.length, lifes: lifes.slice(0, 8), paused: window.__ES.scene.getScene('Game').sys.isPaused(), scenes: window.__ES.scene.getScenes(true).map((x) => x.sys.settings.key) }; });
  await page.evaluate(async () => { const { Settings } = await import('./src/systems/settings.js'); window.__numbersOn = Settings.numbers; });
  report.merge = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    const p = gs.player;
    const c = gs.combat;
    const e = gs.enemies.spawn('slime', p.x + 100, p.y, 1e6); e.speed = 0;
    const count = () => { let k = 0; c.texts.forEachActive(() => k++); return k; };
    const diag = { activeBefore: count(), numbers: c.texts.max, poolActive: c.texts.active ? c.texts.active.length : null };
    c.texts.releaseAll(); // 和前面的测试隔开
    const m0 = c.mergedNumbers;
    const t0 = count();
    for (let i = 0; i < 5; i++) c.damage(e, 10, { color: '#ffffff' });
    const r = { added: count() - t0, merged: c.mergedNumbers - m0, text: e.numText && e.numText.text, diag, settingsNumbers: window.__numbersOn };
    c.showNumber(e.x, e.y, 99, '#ffffff', false, true, e); // 暴击：单独一个
    r.critAdded = count() - t0 - r.added;
    gs.enemies.releaseAll();
    return r;
  });

  // 画面清爽（T-105 试验）：同一只怪的暴击合成一个还带感叹号，叠在一起的字错开，贴身的光斑变暗，主角盖在自己的特效上面；关掉 = 和原来一样
  report.clear = await page.evaluate(async () => {
    const { Clarity } = await import('./src/systems/clarity.js');
    const { DEPTH } = await import('./src/config/game.js');
    const gs = window.__ES.scene.getScene('Game'), p = gs.player, c = gs.combat, r = {};
    const e = gs.enemies.spawn('slime', p.x + 100, p.y, 1e6), e2 = gs.enemies.spawn('slime', p.x + 104, p.y + 4, 1e6); e.speed = e2.speed = 0;
    const list = () => { const a = []; c.texts.forEachActive((t) => a.push(t)); return a; };
    const crits = () => { c.texts.releaseAll(); for (let i = 0; i < 3; i++) c.showNumber(e.x, e.y, 100, '#ffffff', false, true, e); return list().map((t) => t.text); };
    r.off = crits();
    c.clear = new Clarity(gs, p);
    r.on = crits();
    c.showNumber(e2.x, e2.y, 100, '#ffffff', false, true, e2); c.showNumber(e2.x, e2.y, 7, '#ffffff', false, false, e2);
    const ys = list().map((t) => t.y).sort((a, b) => a - b); r.gap = Math.min(...ys.slice(1).map((y, i) => y - ys[i])); r.n = ys.length;
    r.dim = [c.clear.dim(p.x, p.y), c.clear.dim(p.x + 60, p.y), c.clear.dim(p.x + 200, p.y)].map((x) => +x.toFixed(2));
    c.clear.update(); r.body = [c.clear.body.visible, c.clear.body.x === p.x, c.clear.body.depth > DEPTH.effect && c.clear.body.depth < DEPTH.effect + 1];
    c.clear.rim.destroy(); c.clear.body.destroy(); c.clear = null; c.texts.releaseAll(); gs.enemies.releaseAll();
    return r;
  });

  report.offscreen = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    const p = gs.player;
    const far = gs.enemies.spawn('slime', p.x + 600, p.y, 1e6); far.speed = 0;
    const near = gs.enemies.spawn('slime', p.x + 100, p.y, 1e6); near.speed = 0;
    gs.update(0, 16);
    const r = { far: far.visible, near: near.visible, count: gs.enemies.offscreen };
    far.x = p.x + 150;
    gs.update(0, 16);
    r.back = far.visible;
    gs.enemies.releaseAll();
    return r;
  });

  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); Save.data.perfHud = true; });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/perf-hud.png` });
  report.monitor = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    const hud = window.__ES.scene.getScene('Hud');
    const s = gs.perf.summary();
    return { fps: s.fps, frameP95: s.frameP95, logicP95: s.logicP95, hud: hud.perfText.visible && hud.perfText.text, report: !!gs.battleReport().perf };
  });
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.scene.pause(); gs.scene.launch('Pause'); });
  await page.waitForFunction(() => window.__ES.scene.getScene('Pause')?.sys.isActive(), null, { timeout: 30000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/perf-pause.png` });
  report.monitor.toggle = await page.evaluate(() => { const ps = window.__ES.scene.getScene('Pause'); return ps.perfToggle ? ps.perfToggle.text : null; });
} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}

const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const B = report.budget || {};
A(B.sameFrame && B.total <= 40 && B.skipped > 0, 'budget: 同一帧范围反应有上限，超出的计入 skipped');
A(B.nextFrameTotal === 1, 'budget: 下一帧重新计数');
const M = report.merge || {};
A(M.added === 1 && M.merged === 4 && M.text === '500', 'merge: 同一只怪 5 次同色伤害（内部 10）合并成一个，显示 ×10 =「500」（ES-NUM-02）');
A(M.critAdded === 1, 'merge: 暴击单独显示');
const C = report.clear || {};
A(C.off.length === 3 && C.on.length === 1 && C.on[0] === '3000!', `clear: 暴击合并还带感叹号 ${JSON.stringify(C)}`);
A(C.n === 3 && C.gap >= 24 && C.dim[0] < C.dim[1] && C.dim[1] < 1 && C.dim[2] === 1 && C.body.every(Boolean), `clear: 错开、调暗、主角在特效上面 ${JSON.stringify(C)}`);
const O = report.offscreen || {};
A(O.far === false && O.near === true && O.count >= 1 && O.back === true, 'offscreen: 镜头外隐藏、回来显示');
const P = report.monitor || {};
A(P.fps > 0 && P.logicP95 > 0, 'monitor: 有帧数据');
A(typeof P.hud === 'string' && P.hud.includes('fps'), 'monitor: 测试版 HUD 性能面板');
A(P.report, 'monitor: 战报性能汇总');
A(P.toggle && P.toggle.includes('性能面板'), 'monitor: 暂停菜单开关');
report.errors = errs;
console.log(JSON.stringify(report, null, 1));
await browser.close();
