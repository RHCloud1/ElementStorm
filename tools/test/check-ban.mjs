// 本局屏蔽融合（ES-DRAFT-03，Codex 第四轮评审 docs/art/element-review-04.md）回归：
//   屏蔽一组 → 融合组里只去掉这一组；全屏蔽 → 这一格换成普通卡；之后刷新 / 抽卡都不再出现；被屏蔽的融合提交会被拒；
//   撤销恢复；快照恢复；升级界面卡上按钮 → 「本局已屏蔽 … · 点这里撤销」
// 用法（CI：tools/test/ci.sh）：node check-ban.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M02
 * @feature ES-DRAFT-03.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends M02/upgrades.blockPair, M07/LevelUpScene.banPair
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
    const gs = window.__ES.scene.getScene('Game');
    gs.spawner.update = () => {};
    window.__open = gs.openLevelUp.bind(gs);
    gs.openLevelUp = () => {};
    const w = gs.weapons, u = gs.upgrades;
    for (const id of ['chain', 'guard', 'nova']) { w.add(id); w.owned.get(id).level = 5; }
    const group = () => { const c = []; u.fusionChoices(c); return c; };
    const r = { pairs0: group().map((c) => c.fusion.key) };
    let list = u.choices(3);
    const g = list.find((c) => c.pairs);
    const fus = (x) => (x ? x.pairs.filter((p) => p.kind === 'fusion').length : 0); // 组里也有专精卡（ES-SPEC-01），只数融合
    r.groupSize = fus(g);
    const target = g.pairs.find((p) => p.kind === 'fusion');
    list = u.blockPair(target.fusion, list);
    const g2 = list.find((c) => c.pairs);
    r.afterOne = { size: fus(g2), has: !!(g2 && g2.pairs.some((p) => p.fusion === target.fusion)), len: list.length };
    let seen = 0;
    for (let i = 0; i < 80; i++) if (u.choices(3).some((c) => c.pairs && c.pairs.some((p) => p.fusion && p.fusion.key === target.fusion.key))) seen++;
    r.seenAfter = seen;
    r.applyBlocked = u.apply(target); // 旧卡提交：被拒
    // 全部屏蔽 → 这一格换成普通卡
    list = u.choices(3);
    const g3 = list.find((c) => c.pairs);
    for (const p of [...g3.pairs].filter((x) => x.kind === 'fusion')) list = u.blockPair(p.fusion, list);
    r.allBlocked = { group: list.some((c) => c.pairs && fus(c) > 0), len: list.length, kinds: list.map((c) => c.kind) };
    r.materials = ['chain', 'guard', 'nova'].every((id) => w.owned.get(id) && w.owned.get(id).level === 5);
    // 撤销一组
    u.unblockPair(r.pairs0[1]);
    r.afterUndo = group().map((c) => c.fusion.key);
    // 快照
    const snap = snapshot(gs);
    const saved = [...u.blockedPairs].sort().join();
    u.blockedPairs = new Set();
    restore(gs, snap);
    r.restored = [...gs.upgrades.blockedPairs].sort().join() === saved && saved.length > 0;
    gs.upgrades.blockedPairs = new Set();
    // 光守截光（第六轮评审）：预计命中的子弹被打掉，远离的不管
    const { awakenDef } = await import('./src/config/mains.js');
    w.add('laser');
    const L = w.owned.get('laser');
    L.level = 5; L.route = 'light.defense'; L.awakenWith(awakenDef('laser', 'light.defense', 0));
    const p = gs.player;
    p.stats.maxHp = p.hp = 1e6;
    const free = () => gs.behaviors.shots.find((q) => q.life <= 0);
    const mkShot = (x, y, vx, vy) => { const q = free(); q.x = x; q.y = y; q.vx = vx; q.vy = vy; q.life = 3; q.damage = 1; q.radius = 8; q.glow.setVisible(true); q.core.setVisible(true); return q; };
    const toward = mkShot(p.x + 260, p.y, -300, 0);
    const away = mkShot(p.x + 120, p.y + 40, 300, 0);
    const i0 = gs.shotsIntercepted || 0;
    for (let i = 0; i < 6; i++) gs.update(0, 33);
    r.intercept = { toward: toward.life <= 0, awayAlive: away.life > 0, n: (gs.shotsIntercepted || 0) - i0, stat: L.formStats() };
    return r;
  });
  // 界面：打开升级 → 点融合组 → 卡上「本局屏蔽」→ 撤销
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.xp.pending = 1; window.__open(); });
  await page.waitForFunction(() => window.__ES.scene.getScene('LevelUp')?.sys.isActive(), null, { timeout: 30000 });
  await page.waitForFunction(() => { const s = window.__ES.scene.getScene('LevelUp'); return s.time.now - s.openedAt > 450; }, null, { timeout: 20000 });
  report.ui = await page.evaluate(() => {
    const s = window.__ES.scene.getScene('LevelUp');
    const g = s.choices.find((c) => c.pairs);
    if (!g) return { noGroup: true };
    s.choose(g);
    const before = g.pairs.length;
    const card = g.pairs.find((c) => c.kind === 'fusion');
    s.inspect(card, null); // T-081：屏蔽只在融合详情里
    const minors = s.sheet ? s.sheet.minors : [];
    s.banPair(card);
    const g2 = s.choices.find((c) => c.pairs);
    const r = { before, after: g2 ? g2.pairs.length : 0, subtitle: s.subtitle.text, undoBtn: !!(s.hits.undo && s.hits.undo.enabled), sheet: s.sheet && s.sheet.kind, minors };
    return r;
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/ban-fusion.png` });
  report.ui.undo = await page.evaluate(() => {
    const s = window.__ES.scene.getScene('LevelUp');
    s.undoBan();
    const g = s.choices.find((c) => c.pairs);
    return { size: g ? g.pairs.length : 0, blocked: window.__ES.scene.getScene('Game').upgrades.blockedPairs.size, subtitle: s.subtitle.text };
  });
} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const L = report.logic || {};
A(L.pairs0 && L.pairs0.length === 3 && L.groupSize === 3, 'logic: 三组融合候选');
A(L.afterOne && L.afterOne.size === 2 && !L.afterOne.has && L.afterOne.len === 3, 'logic: 屏蔽一组 → 只去掉这一组、其余卡不动');
A(L.seenAfter === 0 && L.applyBlocked === false, 'logic: 之后不再出现，旧卡提交被拒');
A(L.allBlocked && !L.allBlocked.group && L.allBlocked.len === 3, 'logic: 全部屏蔽 → 这一格换成普通卡');
A(L.materials, 'logic: 材料技能不受影响');
A(L.afterUndo && L.afterUndo.length === 1, 'logic: 撤销一组后它回到候选');
A(L.restored, 'logic: 屏蔽进快照');
A(L.intercept && L.intercept.toward && L.intercept.awayAlive && L.intercept.n >= 1 && L.intercept.stat.includes('截光'), 'intercept: 光守截光打掉预计命中的子弹，远离的不管');
const U = report.ui || {};
A(U.before >= 2 && U.after === U.before - 1 && U.subtitle && U.subtitle.includes('本局已屏蔽') && U.undoBtn && !U.sheet && U.minors.some((m) => m.includes('本局屏蔽此配方')), 'ui: 融合详情「本局屏蔽此配方」→ 去掉一组、回到手牌、提示可撤销');
A(U.undo && U.undo.size === U.before && U.undo.blocked === 0, 'ui: 撤销恢复');
report.errors = errs;
console.log(JSON.stringify(report, null, 1));
await browser.close();
