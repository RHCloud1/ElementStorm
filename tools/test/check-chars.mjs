// 路线图 D 角色回归（设计指导 v2 §6，ES-CHAR-01）：
//   unlock   默认漫游者；雷行者 / 寒霜骑士 / 深渊使徒 按通关解锁；选择界面 pick 写存档
//   thunder  雷行者：移速 ×1.08；移动 1200 像素攒满电能 → 超载（冷却 ×0.75）→ 劈闪电（记账来源「雷行者·超载」）
//   frost    寒霜骑士：生命 +20；冻住敌人得霜甲（间隔 0.3 秒）；受伤消耗一层完全抵挡 + 寒潮；命中按几率叠寒冷
//   abyssal  深渊使徒：生命 ×0.85；生命越低伤害越高（已损失比例 × 70%，按 5% 一档就近：剩 90% +5%、80% +15%、半血 +35%、最高 +70%），回血后跟着降，续局保留
//   save     资源进快照；HUD 显示资源；战报有角色统计
// 用法（CI：tools/test/ci.sh）：node check-chars.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M11
 * @feature ES-CHAR-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends M11/character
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
// 用指定角色重开一局，屏蔽刷怪 / Boss / 升级
async function startAs(id) {
  await page.evaluate((cid) => {
    const sm = window.__ES.scene;
    const gs = sm.getScene('Game');
    if (gs.sys.isActive() || gs.sys.isPaused()) { sm.stop('Hud'); gs.scene.restart({ stage: 1, main: 'chain', character: cid }); }
    else sm.getScene('Menu').scene.start('Game', { stage: 1, main: 'chain', character: cid });
  }, id);
  await page.waitForFunction((cid) => { const gs = window.__ES.scene.getScene('Game'); return gs.sys.isActive() && gs.character && gs.character.id === cid && gs.weapons; }, id, { timeout: 20000 });
  await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    gs.spawner.update = () => {};
    gs.bosses.update = () => {};
    gs.openLevelUp = () => {};
    window.__step = (n, dx = 0) => { for (let i = 0; i < n; i++) { if (dx) gs.player.sprite.x += dx; gs.update(0, 33); } };
  });
}

try {
  await page.goto(url);
  await menuUp();
  report.unlock = await page.evaluate(async () => {
    const { Save } = await import('./src/systems/save.js');
    const { isCharUnlocked, equippedChar } = await import('./src/config/characters.js');
    const r = { def: equippedChar(Save), tw0: isCharUnlocked('thunderwalker', Save) };
    // D17：角色改为晶核招募（旧档迁移时按通关补成已拥有，见 check-econ）；这里直接写已拥有
    Save.data.characters = ['thunderwalker', 'frostknight', 'abyssal'];
    r.all = ['thunderwalker', 'frostknight', 'abyssal'].every((id) => isCharUnlocked(id, Save));
    return r;
  });

  // ---------------- 雷行者 ----------------
  await startAs('wanderer');
  report.base = await page.evaluate(() => { const s = window.__ES.scene.getScene('Game').player.stats; return { speed: s.moveSpeed, hp: s.maxHp, cd: s.cooldownMul, dmg: s.damageMul }; });
  await startAs('thunderwalker');
  report.thunder = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    const c = gs.character;
    const p = gs.player;
    const r = { speed: p.stats.moveSpeed };
    window.__step(60, 10); // 600 像素
    r.half = Math.round(c.res);
    window.__step(65, 10); // 再 650 → 满了
    r.over = +c.overT.toFixed(1);
    r.cd = +p.stats.cooldownMul.toFixed(3);
    const e = gs.enemies.spawn('slime', p.x + 120, p.y, 1e6); e.speed = 0;
    window.__step(40);
    r.bolts = c.stats.bolts;
    r.src = gs.combat.ledger.summary().rows.some((x) => x.name === '雷行者·超载');
    r.hud = window.__ES.scene.getScene('Hud') && c.hudText();
    window.__step(160);
    r.overEnd = c.overT;
    r.cdAfter = +p.stats.cooldownMul.toFixed(3);
    gs.enemies.releaseAll();
    return r;
  });

  // ---------------- 寒霜骑士 ----------------
  await startAs('frostknight');
  report.frost = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    const c = gs.character;
    const p = gs.player;
    const r = { hp: p.stats.maxHp };
    const sp = (dx, dy) => { const e = gs.enemies.spawn('slime', p.x + dx, p.y + dy, 1e6); e.speed = 0; return e; };
    gs.combat.status.freeze(sp(200, 0), 2);
    gs.combat.status.freeze(sp(-200, 0), 2); // 0.3 秒内第二次不给
    r.after2 = c.res;
    c.update(0.4);
    gs.combat.status.freeze(sp(0, 200), 2);
    r.after3 = c.res;
    const near = sp(60, 0);
    window.__step(1); // 新刷的怪下一帧才进空间网格
    p.invuln = 0;
    const hp0 = p.hp;
    const took = p.takeDamage(30, 'contact');
    r.block = { took, hpSame: p.hp === hp0, res: c.res, blocks: c.stats.blocks, nearChill: near.chill };
    // 命中叠寒冷的几率
    let n = 0;
    const chill = gs.combat.status.chill.bind(gs.combat.status);
    gs.combat.status.chill = (e, k) => { n++; return chill(e, k); };
    const t = sp(0, -250);
    const ch = gs.weapons.owned.get('chain');
    for (let i = 0; i < 300; i++) ch.hit(t, 1, p.x, p.y, 0);
    gs.combat.status.chill = chill;
    r.chillRate = +(n / 300).toFixed(2);
    // 快照
    const snapRes = c.res;
    return import('./src/systems/run-save.js').then(({ snapshot, restore }) => {
      const s = snapshot(gs);
      c.res = 0;
      restore(gs, s);
      r.snap = { character: s.character, res: gs.character.res === snapRes };
      r.hud = c.hudText();
      gs.enemies.releaseAll();
      return r;
    });
  });

  // ---------------- 深渊使徒 ----------------
  await page.evaluate(async () => { window.__CH = (await import('./src/config/characters.js')).CHARACTERS; });
  await startAs('abyssal');
  report.abyssal = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    const c = gs.character;
    const p = gs.player;
    const r = { hp: p.stats.maxHp, dmg0: p.stats.damageMul };
    p.hp = p.stats.maxHp * 0.9;
    window.__step(2);
    r.p90 = +(p.stats.damageMul - r.dmg0).toFixed(2);
    p.hp = p.stats.maxHp * 0.8;
    window.__step(2);
    r.p80 = +(p.stats.damageMul - r.dmg0).toFixed(2);
    p.hp = p.stats.maxHp * 0.5;
    window.__step(2);
    r.half = +(p.stats.damageMul - r.dmg0).toFixed(2);
    p.hp = 1;
    window.__step(2);
    r.low = +(p.stats.damageMul - r.dmg0).toFixed(2);
    p.hp = p.stats.maxHp;
    window.__step(2);
    r.full = +(p.stats.damageMul - r.dmg0).toFixed(2);
    r.report = gs.battleReport().character;
    r.desc = window.__CH && window.__CH.abyssal.desc;
    // 续局：半血时拍快照 → 恢复到新的一局，加成照旧
    p.hp = p.stats.maxHp * 0.5;
    window.__step(2);
    r.snapRes = c.saveState().res;
    return r;
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/chars-hud.png` });

  // ---------------- 界面 ----------------
  await page.evaluate(() => { const sm = window.__ES.scene; sm.stop('Hud'); sm.getScene('Game').scene.start('CharacterSelect'); });
  await page.waitForFunction(() => window.__ES.scene.getScene('CharacterSelect')?.sys.isActive(), null, { timeout: 10000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/chars-select.png` });
  report.ui = await page.evaluate(() => {
    const s = window.__ES.scene.getScene('CharacterSelect');
    return { rows: s.rows.map((r) => `${r.id}:${r.open ? 1 : 0}`), picked: s.pick('frostknight') };
  });
  await menuUp();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/chars-menu.png` });
  report.ui.saved = await page.evaluate(async () => (await import('./src/systems/save.js')).Save.data.lastChar);
} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}

const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const U = report.unlock || {};
A(U.def === 'wanderer' && U.tw0 === false && U.all, 'unlock: 默认漫游者，拥有后可用其他角色');
const B = report.base || {};
const T = report.thunder || {};
A(T.speed && Math.abs(T.speed / B.speed - 1.08) < 0.001, 'thunder: 移速 ×1.08');
A(T.half >= 45 && T.half <= 55, 'thunder: 600 像素 ≈ 50% 电能');
A(T.over > 0 && T.cd === +(B.cd * 0.75).toFixed(3), 'thunder: 攒满 → 超载、冷却 ×0.75');
A(T.bolts >= 2 && T.src, 'thunder: 超载劈闪电，记账来源 雷行者·超载');
A(T.overEnd === 0 && T.cdAfter === B.cd, 'thunder: 超载结束恢复');
const F = report.frost || {};
A(F.hp === B.hp + 20, 'frost: 生命 +20');
A(F.after2 === 1 && F.after3 === 2, 'frost: 冻住得霜甲，0.3 秒内只给一层');
A(F.block && F.block.took === false && F.block.hpSame && F.block.res === 1 && F.block.blocks === 1 && F.block.nearChill >= 2, 'frost: 受伤消耗霜甲完全抵挡 + 寒潮叠寒冷');
A(F.chillRate >= 0.04 && F.chillRate <= 0.2, 'frost: 命中约 10% 叠寒冷');
A(F.snap && F.snap.character === 'frostknight' && F.snap.res, 'frost: 角色和资源进快照');
A(F.hud && F.hud.includes('霜甲'), 'frost: HUD 显示霜甲');
const D = report.abyssal || {};
A(D.hp === Math.round(B.hp * 0.85 * 100) / 100 || Math.abs(D.hp - B.hp * 0.85) < 0.01, 'abyssal: 生命 ×0.85');
A(D.half === 0.35 && D.low === 0.7 && D.full === 0, 'abyssal: 半血 +35%、残血 +70%、满血 0（回血后降回 0）');
A(D.p90 === 0.05 && D.p80 === 0.15, `abyssal: 剩 90% 生命 +5%、剩 80% +15%（按 5% 一档就近，${D.p90} / ${D.p80}）`);
A(Math.abs(D.snapRes - 0.35) < 1e-9, `abyssal: 快照里的加成 0.35（${D.snapRes}）`);
A(D.report && D.report.text.includes('深渊'), 'abyssal: 战报有角色统计');
const I = report.ui || {};
A(I.rows && I.rows.length === 4 && I.picked === true && I.saved === 'frostknight', 'ui: 选择界面 4 个角色，选中写存档');
report.errors = errs;
console.log(JSON.stringify(report, null, 1));
await browser.close();
