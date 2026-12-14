// 精英词缀（ES-ELITE-01）+ 关卡 3 星评价（ES-STAR-01）回归：
//   affixes  第 1～4 关 1 个、第 5 关起 2 个不重复；迅捷 / 坚甲 / 元素护盾 / 再生 / 狂乱 / 分裂 按说明；头顶名字；对象池复用不带旧词缀
//   stars    通关 / 不复活 / 不用清场 → 1～3 星；存最高；结算页和主菜单显示
// 用法（CI：tools/test/ci.sh）：node check-elite.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M05
 * @feature ES-ELITE-01.t, ES-STAR-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends M05/affixes, config/stages.starsOf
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
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').startStage(1, true, 'laser'); });
  await page.waitForFunction(() => window.__ES?.scene.getScene('Game')?.sys.isActive() && window.__ES.scene.getScene('Game').weapons, null, { timeout: 20000 });
  report.affix = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    gs.spawner.update = () => {};
    gs.openLevelUp = () => {};
    gs.player.stats.maxHp = gs.player.hp = 1e7;
    for (const inst of gs.weapons.owned.values()) inst.destroy();
    gs.weapons.owned.clear(); // 不让技能打到测试怪
    const A = gs.bosses.affixes;
    const p = gs.player;
    const r = {};
    // 正常生成：第 1 关 1 个，第 5 关 2 个
    gs.bosses.spawnElite();
    const e1 = gs.enemies.list.find((e) => e.elite);
    r.stage1 = e1 ? e1.affixes.length : -1;
    A.ctx.stageN = 5;
    gs.bosses.spawnElite();
    const e5 = gs.enemies.list.filter((e) => e.elite).pop();
    r.stage5 = e5 ? [e5.affixes.length, new Set(e5.affixes).size] : null;
    A.ctx.stageN = 1;
    gs.enemies.releaseAll();
    const mk = (ids) => { const e = gs.enemies.spawn('slime', p.x + 200, p.y, 10); e.elite = true; A.apply(e, ids); return e; };
    gs.combat.elementBias = null; // 关卡元素环境会干扰元素护盾的比例
    let e = gs.enemies.spawn('slime', p.x + 200, p.y, 10); const sp0 = e.def.speed; gs.enemies.release(e);
    e = mk([]); const spBase = e.speed; A.apply(e, ['swift']); r.swift = +(e.speed / spBase).toFixed(2);
    e = mk([]); const hp0 = e.maxHp; A.apply(e, ['armored']); r.armored = +(e.maxHp / hp0).toFixed(2);
    e = mk(['warded']);
    const other = Object.keys({ fire: 1, water: 1, wind: 1, thunder: 1, ice: 1, poison: 1, earth: 1 }).find((x) => x !== e.wardEl);
    let h = e.hp; gs.combat.damage(e, 100, { fx: e.wardEl }); const dw = h - e.hp;
    h = e.hp; gs.combat.damage(e, 100, { fx: other }); const doth = h - e.hp;
    r.warded = { el: e.wardEl, ratio: +(dw / doth).toFixed(2), name: e.affixName };
    e = mk(['regen']);
    gs.combat.damage(e, e.maxHp * 0.5, {});
    A.update(0.1);
    const hA = e.hp;
    for (let i = 0; i < 30; i++) A.update(0.1); // 3 秒
    r.regen = { healed: e.hp > hA, after: +(e.hp / e.maxHp).toFixed(2) };
    e = mk(['frenzy']);
    const s0 = e.speed, d0 = e.damage;
    A.update(0.1);
    r.frenzyBefore = e.frenzied;
    gs.combat.damage(e, e.maxHp * 0.6, {});
    A.update(0.1);
    r.frenzy = { on: e.frenzied, speed: +(e.speed / s0).toFixed(2), dmg: +(e.damage / d0).toFixed(2) };
    // 分裂
    gs.enemies.releaseAll();
    e = mk(['splitter']);
    const n0 = gs.enemies.list.filter((x) => !x.dead).length;
    gs.combat.kill(e);
    const kids = gs.enemies.list.filter((x) => !x.dead);
    r.split = { added: kids.length - (n0 - 1), elite: kids.some((x) => x.elite || x.affixes) };
    // 名字标签：死了就收回
    A.update(0.016);
    let labels = 0;
    A.labels.forEachActive(() => labels++);
    r.labelsAfter = labels;
    // 对象池复用：新生成的怪没有旧词缀
    gs.enemies.releaseAll();
    const fresh = gs.enemies.spawn('slime', p.x + 100, p.y, 1);
    r.fresh = { affixes: fresh.affixes, ward: fresh.wardEl };
    return r;
  });
  // 星数
  report.stars = await page.evaluate(async () => {
    const { starsOf } = await import('./src/config/stages.js');
    return {
      s3: starsOf({ victory: true, revives: 0, clears: 0 }), s2: starsOf({ victory: true, revives: 0, clears: 1 }),
      s1: starsOf({ victory: true, revives: 1, clears: 0 }), s0: starsOf({ victory: false }),
    };
  });
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.enemies.releaseAll(); gs.run.revives = 0; gs.run.clears = 0; gs.run.victory = true; });
  await page.waitForFunction(() => window.__ES.scene.getScene('GameOver')?.sys.isActive() && window.__ES.scene.getScene('GameOver').starLine, null, { timeout: 10000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/elite-stars.png` });
  report.starsUi = await page.evaluate(async () => {
    const { Save } = await import('./src/systems/save.js');
    return { line: window.__ES.scene.getScene('GameOver').starLine.text, saved: Save.best(1).stars };
  });
  await page.evaluate(() => window.__ES.scene.getScene('Game').toMenu());
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 10000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/elite-menu.png` });
} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const F = report.affix || {};
A(F.stage1 === 1 && F.stage5 && F.stage5[0] === 2 && F.stage5[1] === 2, 'affix: 第 1 关 1 个、第 5 关 2 个不重复');
A(F.swift === 1.35 && F.armored === 1.5, 'affix: 迅捷 ×1.35、坚甲生命 ×1.5');
A(F.warded && F.warded.ratio === 0.4 && F.warded.name.includes('元素护盾'), 'affix: 元素护盾对一种元素只受 40%');
A(F.regen && F.regen.healed, 'affix: 再生 2 秒没挨打开始回血');
A(F.frenzyBefore === false && F.frenzy && F.frenzy.on && F.frenzy.speed === 1.4 && F.frenzy.dmg === 1.3, 'affix: 狂乱半血以下变快变痛');
A(F.split && F.split.added === 3 && !F.split.elite, 'affix: 分裂出 3 只普通小怪');
A(F.labelsAfter === 0, 'affix: 精英死后头顶名字收回');
A(F.fresh && !F.fresh.affixes && !F.fresh.ward, 'affix: 对象池复用不带旧词缀');
const S = report.stars || {};
A(S.s3 === 3 && S.s2 === 2 && S.s1 === 1 && S.s0 === 0, 'stars: 通关 / 不复活 / 不用清场');
const U = report.starsUi || {};
A(U.line === '★★★' && U.saved === 3, 'stars: 结算页显示、存档记最高');
report.errors = errs;
console.log(JSON.stringify(report, null, 1));
await browser.close();
