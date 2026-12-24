// 路线图 C 探索与长期回归（设计指导 v2 第 20 章）：
//   talents   ES-TALENT-01  点数（首通 + 研究等级）、上限、重置、开局生效（伤害 / 生命 / 命运线工具次数 / 元素线反应倍数）
//   codex     ES-CODEX-01   反应 / 怪物 / 融合 / 形态 / 印记 / 遗物第一次发现记录 + HUD 提示，只记一次
//   research  ES-LAB-01     元素有效伤害 → 研究经验（只发增量）、等级、Lv3 解锁框架路线进正式卡池
//   ui        图鉴（含研究标签）、天赋界面、战报的新发现 / 研究行
// 用法（CI：tools/test/ci.sh）：node check-meta.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M11
 * @feature ES-CODEX-01.t, ES-LAB-01.t, ES-TALENT-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends M11/codex research talents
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
const menuUp = () => page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });

try {
  await page.goto(url);
  await menuUp();
  // ---------------- talents（局外） ----------------
  report.talents = await page.evaluate(async () => {
    const { Save } = await import('./src/systems/save.js');
    const { Talents } = await import('./src/systems/talents.js');
    const { Research } = await import('./src/systems/research.js');
    const r = { earned0: Talents.earned() };
    Save.data.best = { 1: { time: 300, kills: 1, cleared: true }, 2: { time: 300, kills: 1, cleared: true } };
    Research.grant({ ice: 150000 }); // 冰 Lv3
    r.earned = Talents.earned();
    let n = 0;
    for (let i = 0; i < 7; i++) if (Talents.add('power')) n++;
    r.powerAdded = n; // 上限 5
    let f = 0;
    for (let i = 0; i < 3; i++) if (Talents.add('fate')) f++;
    r.fateAdded = f; // 只剩 2 点
    r.free = Talents.free();
    Talents.reset();
    r.afterReset = Talents.spent();
    Talents.add('power'); Talents.add('power'); Talents.add('survival'); Talents.add('fate'); Talents.add('fate'); Talents.add('element');
    r.alloc = { ...Talents.data().alloc };
    return r;
  });

  await page.evaluate(() => { window.__ES.scene.getScene('Menu').startStage(1, true, 'chain'); });
  await page.waitForFunction(() => window.__ES?.scene.getScene('Game')?.sys.isActive() && window.__ES.scene.getScene('Game').weapons, null, { timeout: 20000 });
  report.applied = await page.evaluate(async () => {
    const { PLAYER_BASE } = await import('./src/config/game.js');
    const gs = window.__ES.scene.getScene('Game');
    gs.spawner.update = () => {};
    gs.bosses.update = () => {};
    gs.openLevelUp = () => {};
    const s = gs.player.stats;
    return { dmg: +(s.damageMul - PLAYER_BASE.damageMul).toFixed(2), hp: s.maxHp - PLAYER_BASE.maxHp, full: gs.player.hp === s.maxHp, tools: { ...gs.upgrades.tools }, reactionMul: gs.combat.reactionMul };
  });

  // ---------------- codex ----------------
  report.codex = await page.evaluate(async () => {
    const { Codex } = await import('./src/systems/codex.js');
    const { awakenDef } = await import('./src/config/mains.js');
    const { PAIRS } = await import('./src/config/fusions.js');
    const gs = window.__ES.scene.getScene('Game');
    const p = gs.player;
    p.stats.maxHp = p.hp = 1e6;
    const w = gs.weapons;
    const ch = w.owned.get('chain');
    const r = { before: Codex.has('reactions', 'conduct') };
    const e = gs.enemies.spawn('slime', p.x + 150, p.y, 1e6); e.speed = 0;
    gs.combat.status.wet(e);
    ch.hit(e, 10, p.x, p.y, 0);
    ch.hit(e, 10, p.x, p.y, 0);
    r.conduct = Codex.has('reactions', 'conduct');
    const k = gs.enemies.spawn('bat', p.x - 150, p.y, 0.1); k.speed = 0;
    ch.hit(k, 1e4, p.x, p.y, 0);
    r.bat = Codex.has('enemies', 'bat');
    // 融合
    w.starter = 'chain';
    w.add('flame'); w.add('tornado');
    w.owned.get('flame').level = 5; w.owned.get('tornado').level = 5;
    const pair = PAIRS.find((x) => x.els.includes('fire') && x.els.includes('wind') && !x.reserved);
    w.fuse(pair.host, pair.host === 'flame' ? 'tornado' : 'flame', pair);
    // 形态 + 印记
    ch.level = 5;
    ch.route = 'thunder.defense';
    ch.awakenWith(awakenDef('chain', 'thunder.defense', 0));
    ch.chargeUsed = 10;
    gs.relics.add('glass');
    gs.codex.update(1);
    gs.codex.update(1);
    r.fusion = Codex.has('fusions', pair.key);
    r.route = Codex.has('routes', 'thunder.defense');
    // 新规则的觉醒（ES-MAIN-01）：十八种，更新前点亮过的对应形态也算
    const { specDef } = await import('./src/config/specs.js');
    w.add('guard'); w.owned.get('guard').level = 5; w.owned.get('guard').specWith(specDef('guard.b')); w.owned.get('guard').peakEliteKills = 1;
    gs.codex.update(1);
    const list = Codex.entries('routes'), at = (id) => list.find((x) => x.id === id);
    r.awaken = { n: list.length, guard: at('guard.b').found, old: at('chain.b').found, none: at('laser').found, mark: at('guard.b').sub };
    r.mark = Codex.has('marks', 'thunder.defense');
    r.relic = Codex.has('relics', 'glass');
    r.found = gs.codex.found.map((f) => f.cat + ':' + f.id);
    r.foundOnce = new Set(r.found).size === r.found.length;
    r.progress = Codex.progress('fusions');
    gs.enemies.releaseAll();
    return r;
  });
  await page.waitForTimeout(600);
  report.codex.hud = await page.evaluate(() => window.__ES.scene.getScene('Hud').discoverText.text);

  // ---------------- research ----------------
  report.research = await page.evaluate(async () => {
    const { Research } = await import('./src/systems/research.js');
    const { offeredRoutes } = await import('./src/config/mains.js');
    const gs = window.__ES.scene.getScene('Game');
    const th0 = Research.xp('thunder');
    const by = gs.combat.ledger.byEl.thunder || 0;
    const g1 = gs.grantResearch();
    const g2 = gs.grantResearch();
    return {
      byThunder: Math.round(by), gained: Research.xp('thunder') - th0, second: g2.length, iceLv: Research.level('ice'),
      iceRoutes: offeredRoutes('orbit').map((x) => x.id), waterRoutes: offeredRoutes('nova').length,
      first: g1.map((x) => x.el),
    };
  });

  // 战报
  await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    gs.scene.pause();
    gs.scene.launch('GameOver', { victory: false, time: 100, kills: 5, level: 3, gold: 1, stage: gs.stage, reward: null, hasNext: false, reviveCost: null, wallet: 0, report: gs.battleReport(), onRestart: () => {}, onMenu: () => {} });
  });
  await page.waitForFunction(() => window.__ES.scene.getScene('GameOver')?.reportButton, null, { timeout: 20000 });
  report.reportUi = await page.evaluate(() => {
    const s = window.__ES.scene.getScene('GameOver');
    s.openReport(window.__ES.scene.getScene('Game').battleReport());
    return { lines: s.reportLines.filter((l) => l.startsWith('新发现') || l.startsWith('元素研究')) };
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/meta-report.png` });

  // ---------------- ui ----------------
  await page.evaluate(() => {
    const sm = window.__ES.scene;
    sm.getScene('GameOver').scene.stop();
    sm.getScene('Game').toMenu();
  });
  await menuUp();
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').scene.start('Codex', { tab: 'fusions' }); }); // 花括号：start 返回整个场景，别传回来
  await page.waitForFunction(() => window.__ES.scene.getScene('Codex')?.sys.isActive(), null, { timeout: 30000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/meta-codex.png` });
  report.ui = await page.evaluate(() => {
    const c = window.__ES.scene.getScene('Codex');
    const fus = { rows: c.rows.length, pages: c.pages, hidden: c.rows.filter((r) => r.title === '？？？').length, found: c.rows.filter((r) => r.found).length };
    c.turn(1);
    const page2 = c.page;
    c.showTab('research');
    const res = c.rows.map((r) => r.title);
    return { fus, page2, res };
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/meta-research.png` });
  await page.evaluate(() => { window.__ES.scene.getScene('Codex').scene.start('Talent'); }); // 花括号：start 返回整个场景，别传回来
  await page.waitForFunction(() => window.__ES.scene.getScene('Talent')?.sys.isActive(), null, { timeout: 30000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/meta-talents.png` });
  report.ui.talent = await page.evaluate(() => {
    const t = window.__ES.scene.getScene('Talent');
    const r0 = t.rows.find((r) => r.id === 'arcane').rank;
    const ok = t.tap('arcane', 1);
    const r1 = t.rows.find((r) => r.id === 'arcane').rank;
    t.tap('arcane', -1);
    return { rows: t.rows.length, r0, ok, r1, back: t.rows.find((r) => r.id === 'arcane').rank, points: t.points.text };
  });
} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}

const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const T = report.talents || {};
A(T.earned0 === 0 && T.earned === 7, 'talents: 点数 = 首通 2 关 × 2 + 研究 3 级 = 7');
A(T.powerAdded === 5 && T.fateAdded === 2 && T.free === 0, 'talents: 每条上限 5、点数用完不能再加');
A(T.afterReset === 0, 'talents: 重置免费');
const P = report.applied || {};
A(P.dmg === 0.06 && P.hp === 10 && P.full, 'talents: 开局生效 力量 2 级 +6%、生存 1 级 +10 生命（满血）');
A(P.tools && P.tools.refresh === 3 && P.tools.banish === 3 && P.tools.lock === 1, 'talents: 命运 2 级 → 刷新 +1、放逐 +1');
A(P.reactionMul === 1.04, 'talents: 元素 1 级 → 增伤反应 ×1.04');
const C = report.codex || {};
A(C.before === false && C.conduct && C.bat, 'codex: 反应 / 怪物第一次发现');
A(C.fusion && C.route && C.mark && C.relic, 'codex: 融合 / 形态 / 印记 / 遗物');
A(C.awaken && C.awaken.n === 18 && C.awaken.guard && C.awaken.old && !C.awaken.none && /已点亮/.test(C.awaken.mark), `codex: 十八种觉醒，更新前点亮过的照算 ${JSON.stringify(C.awaken)}`);
A(C.foundOnce && C.found && C.found.length >= 6, 'codex: 每项只记一次');
A(C.hud && C.hud.startsWith('图鉴新发现'), 'codex: HUD 提示');
A(C.progress && C.progress.found >= 1 && C.progress.total >= 30, 'codex: 融合图鉴进度');
const R = report.research || {};
A(R.byThunder > 0 && R.gained === R.byThunder && R.second === 0, 'research: 电的有效伤害 → 研究经验，只发一次');
A(R.iceLv === 3 && R.iceRoutes && R.iceRoutes.includes('ice.offense') && R.iceRoutes.length === 2, 'research: 冰研究 Lv3 → 冰攻进正式卡池');
A(R.waterRoutes === 1, 'research: 水没研究 → 水攻仍不发');
const RU = report.reportUi || {};
A(RU.lines && RU.lines.some((l) => l.startsWith('新发现')), 'report: 战报有新发现');
const U = report.ui || {};
A(U.fus && U.fus.rows === 10 && U.fus.pages >= 3 && U.fus.hidden >= 1 && U.fus.found >= 0, 'ui: 图鉴融合分页、未发现显示 ？？？');
A(U.page2 === 1, 'ui: 翻页');
A(U.res && U.res.length === 9 && U.res.some((t) => t.includes('Lv3')), 'ui: 研究标签 9 个元素');
A(U.talent && U.talent.rows === 6 && U.talent.ok === true && U.talent.r1 === U.talent.r0 + 1 && U.talent.back === U.talent.r0, 'ui: 天赋界面 + / −');
report.errors = errs;
console.log(JSON.stringify(report, null, 1));
await browser.close();
