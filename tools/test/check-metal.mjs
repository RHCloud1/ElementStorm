// 毒的酸性伤害 + 金属锈蚀（ES-ACID-01，设计指导 D13 + Codex 评审 docs/design-review-d12-d14.md）回归：
//   金属怪：酸（毒）×1.30、电 ×0.75，其余 ×1；怪自己的 elementMul 优先于材质默认值（不重复相乘）
//   锈蚀：腐蚀叠到 3 层 → 锈蚀 3 秒，期间电回到 ×1；再叠浸透 ×1.3、3 层易伤 ×1.06 = 1.378；锈蚀到时恢复抗电
//   混入：第 1 关不出金属怪；第 2 关起按 METAL.share 混入；开场提示「怕酸、抗电」
// 用法（CI：tools/test/ci.sh）：node check-metal.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M05
 * @feature ES-ACID-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends M04/combat.damage MATERIALS, M04/status.poisonStack rust, M05/spawner metalShare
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
const start = async (n) => {
  await page.evaluate((n) => window.__ES.scene.getScene('Menu').startStage(n, true, 'flame'), n);
  await page.waitForFunction((n) => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.stageN === n; }, n, { timeout: 20000 });
};
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
  await start(2);
  await page.waitForFunction(() => window.__ES.scene.getScene('Hud')?.sys.isActive(), null, { timeout: 20000 });
  await page.waitForTimeout(500);
  report.stage1 = await page.evaluate(async () => {
    const { METAL } = await import('./src/config/elements.js');
    return { share: 1 >= METAL.fromStage ? METAL.share : 0 }; // GameScene：stageN >= METAL.fromStage 才混入
  });
  report.mul = await page.evaluate(async () => {
    const { ENEMIES } = await import('./src/config/enemies.js');
    const gs = window.__ES.scene.getScene('Game');
    gs.spawner.update = () => {};
    for (const inst of gs.weapons.owned.values()) inst.update = () => {}; // 只测结算，不让技能出手
    gs.enemies.releaseAll();
    const p = gs.player;
    const c = gs.combat;
    gs.combat.elementBias = null; // 去掉关卡元素环境，只看材质
    const e = gs.enemies.spawn('riveter', p.x + 200, p.y, 1);
    e.hp = e.maxHp = 1e6;
    const dmg = (fx) => { const h = e.hp; c.damage(e, 100, { fx, small: true }); return +(h - e.hp).toFixed(3); };
    const r = { metal: ENEMIES.riveter.material, thunder: dmg('thunder'), poison: dmg('poison'), fire: dmg('fire') };
    // 自己的 elementMul 优先
    ENEMIES.riveter.elementMul = { thunder: 0.9 };
    r.own = dmg('thunder');
    delete ENEMIES.riveter.elementMul;
    // 锈蚀
    for (let i = 0; i < 3; i++) c.status.poisonStack(e, 1, 4, 10);
    r.rustT = e.rustT;
    r.rustThunder = dmg('thunder'); // 1 × 易伤 1.06
    e.soakT = 5;
    r.soakRust = dmg('thunder');    // × 浸透 1.3 = 137.8
    e.soakT = 0;
    c.status.clearPoison(e);
    for (let i = 0; i < 40; i++) c.status.update(0.1); // 4 秒后锈蚀结束
    r.rustAfter = e.rustT;
    r.thunderAfter = dmg('thunder');
    // 普通史莱姆不受材质影响
    const s = gs.enemies.spawn('slime', p.x - 200, p.y, 1);
    s.hp = s.maxHp = 1e6;
    const h = s.hp; c.damage(s, 100, { fx: 'thunder', small: true });
    r.slime = +(h - s.hp).toFixed(3);
    // 混入
    gs.enemies.releaseAll();
    const seg = gs.spawner.segmentAt(100).seg; // 开局 90 秒是敌情那一类怪（ES-INTEL-01），不混金属怪
    gs.spawner.metalSpawned = 0;
    for (let i = 0; i < 200; i++) gs.spawner.spawnFrom(seg, 1);
    r.share = gs.spawner.metalShare;
    r.mixed = gs.spawner.metalSpawned;
    r.tips = window.__ES.scene.getScene('Hud').stageTips;
    gs.enemies.releaseAll();
    return r;
  });
} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const M = report.mul || {};
const near = (a, b) => Math.abs(a - b) < 0.01;
A(report.stage1 && report.stage1.share === 0, 'stage1: 第 1 关不混金属怪');
A(M.metal === 'metal' && near(M.thunder, 75) && near(M.poison, 130) && near(M.fire, 100), 'metal: 电 ×0.75、酸 ×1.3、其余 ×1');
A(near(M.own, 90), 'metal: 怪自己的 elementMul 优先于材质默认值');
A(M.rustT === 3 && near(M.rustThunder, 106) && near(M.soakRust, 137.8), 'rust: 3 层腐蚀锈蚀 3 秒，电回到 ×1，叠浸透和易伤 = 1.378');
A(M.rustAfter === 0 && near(M.thunderAfter, 75), 'rust: 锈蚀结束恢复抗电');
A(near(M.slime, 100), 'metal: 普通怪不受影响');
A(M.share > 0 && M.mixed > 5 && M.mixed < 100, 'mix: 第 2 关起按比例混入');
A(M.tips && M.tips[0] && M.tips[0].includes('怕酸') && M.tips.some((t) => t.includes('水蛭')), 'tips: 开场提示金属怪怕酸抗电，原提示保留');
report.errors = errs;
console.log(JSON.stringify(report, null, 1));
await browser.close();
