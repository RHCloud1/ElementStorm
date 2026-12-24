// 主动专精（ES-ACT-01，Codex 第四轮评审 docs/art/element-review-04.md）回归：
//   候选：风 / 冰满级时各出「自动专精」和「主动专精」两张；学了一个主动后另一个元素只剩自动专精（每局一个主动）
//   破阵风暴：按下进入冷却、冷却中按无效；站着时径向推开 1360、精英减半、首领不推；还在圈里的每 1/3 秒再推一下（负责人 12-24，力气一样、不叠加），中间不推；移动时往两侧推 875
//   寒潮封界：全场已生成的怪（含屏外）普通冻 3 秒、精英 1.5 秒、首领只减速；之后出生的不冻
//   快照：主动专精和剩余冷却续局保留；教学：首次学会后弹出，可关闭，暂停菜单可重看；HUD 按钮显示
// 用法（CI：tools/test/ci.sh）：node check-active.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M06
 * @feature ES-ACT-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends M06/systems/actives.js, M02/upgrades.specChoices, M07/HudScene ActiveTipScene, M08/run-save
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
  await page.evaluate(() => window.__ES.scene.getScene('Menu').startStage(1, true, 'flame'));
  await page.waitForFunction(() => window.__ES?.scene.getScene('Game')?.sys.isActive() && window.__ES.scene.getScene('Game').weapons, null, { timeout: 20000 });
  report.logic = await page.evaluate(async () => {
    const { snapshot, restore } = await import('./src/systems/run-save.js');
    const { SPECS, ACTIVE_SPECS } = await import('./src/config/specs.js');
    const { Save } = await import('./src/systems/save.js');
    const gs = window.__ES.scene.getScene('Game');
    gs.spawner.update = () => {};
    gs.openLevelUp = () => {};
    Save.data.seenActiveTips = {};
    gs.setRules(1); // 主动专精只在 12-24 以前开的局里还有（ES-MAIN-01）；新规则的按钮在 check-main-actives
    const w = gs.weapons, u = gs.upgrades, A = gs.actives, p = gs.player;
    gs.run.endless = true; // D16：无尽两项专精（闯关只有一项，主动学了以后就没有第二个专精了）
    p.stats.maxHp = p.hp = 1e6;
    gs.enemies.releaseAll();
    for (const id of ['tornado', 'orbit']) { w.add(id); w.owned.get(id).level = 5; w.owned.get(id).update = () => {}; } // 技能本身不出手，免得推动测试怪
    const specs = () => u.candidates().filter((c) => c.kind === 'spec').map((c) => c.spec.key).sort();
    const r = { before: specs() };
    const card = u.candidates().find((c) => c.kind === 'spec' && c.spec === ACTIVE_SPECS.tornado);
    r.apply = u.apply(card);
    r.after = specs();
    r.tip = gs.activeTip && gs.activeTip.key;
    gs.activeTip = null;
    r.cfg = A.cfg && A.cfg.key;
    // 破阵风暴：站着
    const sp = (dx, dy) => { const e = gs.enemies.spawn('slime', p.x + dx, p.y + dy, 1e6); e.speed = 0; return e; };
    const e1 = sp(90, 0), e2 = sp(-90, 0), e3 = sp(0, 90), boss = sp(0, -90);
    gs.update(0, 33); // 生成的怪下一帧才进网格
    e2.elite = true; // 标记放在推进之后，免得精英 / 首领的其他逻辑去找不存在的部件
    boss.boss = true;
    A.mvX = 0; A.mvY = 0; A.lastX = p.x; A.lastY = p.y;
    for (const e of [e1, e2, e3, boss]) { e.kbX = 0; e.kbY = 0; }
    r.trigger = A.trigger();
    r.cd = A.cd;
    r.again = A.trigger();
    A.lastX = p.x; A.lastY = p.y;
    A.update(0.02);
    r.stand = { e1: Math.round(e1.kbX), e2: Math.round(e2.kbX), e3: Math.round(e3.kbY), boss: Math.round(Math.hypot(boss.kbX, boss.kbY)), pushed: A.stats.pushed };
    for (const e of [e1, e2, e3]) { e.kbX = 0; e.kbY = 0; }
    A.lastX = p.x; A.lastY = p.y;
    A.update(0.02);
    for (let i = 0; i < 6; i++) { A.lastX = p.x; A.lastY = p.y; A.update(0.05); } // 第 0.34 秒：离第一下还不到 1/3 秒
    r.gap = { kb: Math.hypot(e1.kbX, e1.kbY) + Math.hypot(e3.kbX, e3.kbY), pushed: A.stats.pushed };
    A.lastX = p.x; A.lastY = p.y;
    A.update(0.05);
    r.second = { e1: Math.round(e1.kbX), e2: Math.round(e2.kbX), e3: Math.round(e3.kbY), boss: Math.round(Math.hypot(boss.kbX, boss.kbY)), pushed: A.stats.pushed };
    e2.elite = false; boss.boss = false;
    // 移动：向右走，前方偏下的怪往下推
    A.endGale(); A.cd = 0;
    gs.enemies.releaseAll();
    const e4 = sp(80, 12);
    gs.update(0, 33);
    e4.kbX = 0; e4.kbY = 0;
    A.trigger();
    A.mvX = 300; A.mvY = 0; A.lastX = p.x - 15; A.lastY = p.y;
    A.update(0.05);
    r.move = { kbX: Math.round(e4.kbX), kbY: Math.round(e4.kbY) };
    // 风暴结束
    for (let i = 0; i < 40; i++) A.update(0.05);
    r.galeEnded = A.galeT === 0;
    // 快照：主动专精 + 冷却
    A.cd = 3.25;
    const snap = snapshot(gs);
    A.cd = 0;
    restore(gs, snap);
    r.restored = { key: gs.weapons.owned.get('tornado').spec && gs.weapons.owned.get('tornado').spec.key, cd: gs.actives.cd };
    // 寒潮封界（换成冰的主动只为测机制）
    const t = gs.weapons.owned.get('tornado'); t.spec = null; t.specMods = null;
    const o = gs.weapons.owned.get('orbit'); o.spec = null; o.specMods = null; o.specWith(ACTIVE_SPECS.orbit);
    gs.actives.cd = 0;
    gs.enemies.releaseAll();
    const far = sp(1500, 0), near = sp(120, 0), elite = sp(-120, 0), b2 = sp(0, 160);
    elite.elite = true; elite.frostMax = 10;
    b2.boss = true; b2.frostMax = 10;
    r.frostTrigger = gs.actives.trigger();
    const late = sp(140, 40);
    r.frost = { far: far.frozen, near: near.frozen, elite: elite.frozen, boss: b2.frozen || 0, bossSlow: b2.fieldSlow, late: late.frozen || 0, cd: gs.actives.cd };
    r.stat = gs.actives.formStats();
    elite.elite = false; b2.boss = false;
    gs.enemies.releaseAll();
    return r;
  });
  // 教学：风的先拍一张（文字折行）；冰的 打开 → 截图 → 关闭后游戏继续
  await page.evaluate(async () => {
    const { ACTIVE_SPECS } = await import('./src/config/specs.js');
    window.__ES.scene.getScene('Game').openActiveTip(ACTIVE_SPECS.tornado);
  });
  await page.waitForFunction(() => { const s = window.__ES.scene.getScene('ActiveTip'); return s.sys.isActive() && s.time.now - s.openedAt > 300; }, null, { timeout: 20000 });
  await page.screenshot({ path: `${out}/active-tip-gale.png` });
  await page.evaluate(() => window.__ES.scene.getScene('ActiveTip').close());
  await page.waitForFunction(() => !window.__ES.scene.isActive('ActiveTip'), null, { timeout: 10000 });
  await page.evaluate(async () => {
    const { ACTIVE_SPECS } = await import('./src/config/specs.js');
    window.__ES.scene.getScene('Game').openActiveTip(ACTIVE_SPECS.orbit);
  });
  await page.waitForFunction(() => window.__ES.scene.isActive('ActiveTip'), null, { timeout: 30000 });
  await page.waitForFunction(() => { const s = window.__ES.scene.getScene('ActiveTip'); return s.time.now - s.openedAt > 300; }, null, { timeout: 20000 });
  await page.screenshot({ path: `${out}/active-tip.png` });
  report.tip = await page.evaluate(async () => {
    const { Save } = await import('./src/systems/save.js');
    const gs = window.__ES.scene.getScene('Game');
    const paused = gs.sys.isPaused();
    const hud = window.__ES.scene.getScene('Hud').actBtn.visible;
    window.__ES.scene.getScene('ActiveTip').close();
 return { paused, hud, seen: !!(Save.data.seenActiveTips && Save.data.seenActiveTips['orbit.active']) };
  });
  await page.waitForFunction(() => !window.__ES.scene.isActive('ActiveTip') && !window.__ES.scene.getScene('Game').sys.isPaused(), null, { timeout: 30000 });
  report.tip.resumed = true;
  await page.screenshot({ path: `${out}/active-hud.png` });
} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const L = report.logic || {};
A(L.before && L.before.join() === 'orbit,orbit.active,tornado,tornado.active', 'logic: 风 / 冰各出自动 + 主动两张专精卡');
A(L.apply !== false && L.after && L.after.join() === 'orbit', 'logic: 学了一个主动后，另一个元素只剩自动专精');
A(L.tip === 'tornado.active' && L.cfg === 'tornado.active', 'logic: 首次学会主动 → 待播放教学');
A(L.trigger === true && Math.abs(L.cd - 5.5) < 1e-6 && L.again === false, 'gale: 按下进入冷却、冷却中按无效');
A(L.stand && L.stand.e1 === 1360 && L.stand.e2 === -680 && L.stand.e3 === 1360 && L.stand.boss === 0, 'gale: 站着径向推 1360、精英减半、首领不推');
A(L.gap && L.gap.kb === 0 && L.gap.pushed === L.stand.pushed, `gale: 1/3 秒内不重复推（${JSON.stringify(L.gap)}）`);
A(L.second && L.second.e1 === 1360 && L.second.e2 === -680 && L.second.e3 === 1360 && L.second.boss === 0 && L.second.pushed === L.stand.pushed * 2, `gale: 还在圈里的 1/3 秒后再推一下，力气一样、不叠加，首领不推（${JSON.stringify(L.second)}）`);
A(L.move && L.move.kbX === 0 && L.move.kbY === 875, 'gale: 移动时往两侧推 875');
A(L.galeEnded, 'gale: 1.65 秒后结束');
A(L.restored && L.restored.key === 'tornado.active' && Math.abs(L.restored.cd - 3.25) < 1e-6, 'save: 主动专精和剩余冷却续局保留');
A(L.frostTrigger && L.frost && L.frost.far === 3 && L.frost.near === 3 && L.frost.elite === 1.5 && L.frost.boss === 0 && L.frost.bossSlow >= 0.2 && L.frost.late === 0 && L.frost.cd === 32, 'frost: 全场普通 3 秒（含屏外）、精英 1.5 秒、首领只减速、之后出生的不冻');
A(L.stat && L.stat.includes('寒潮封界'), 'frost: 统计');
const T = report.tip || {};
A(T.paused && T.seen && T.resumed && T.hud, 'tip: 教学暂停游戏、记已看、关闭后继续；HUD 显示主动按钮');
report.errors = errs;
console.log(JSON.stringify(report, null, 1));
await browser.close();
