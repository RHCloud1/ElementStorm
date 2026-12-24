// T-033（Codex docs/art/hud-v5 三选一）：普通选卡显示选前 / 选后差异。两种视口 360×640 / 390×844，截图 draft-diff-<场景>-<视口>.png
//   A 在场 4/4：水 Lv3→4 卡（标签「Lv.3 → 4」，正文 = 现在打多少 → 选了以后打多少，乘上研修，和战斗里飘的数字一样；12-24 负责人要求，原来写基础值）、多配方融合分组入口（不预设结果：仍是「融」字图标）、
//     新被动生命水晶（「新被动」「不占技能格」，被动图标）；点开分组 → 单个融合卡写「腾出 1 格（在场 4/4 → 3/4）」，用融合图标；返回不扣工具次数、不扣升级
//   B 在场 2/4：水 Lv4→5（附满级说明）、新技能冰（「占 1 个在场格」）、被动元素之力 Lv1→2（「所有伤害 +10% → 所有伤害 +20%」）
//   选水卡后真的升到 Lv4（选项对象没被改）；容量说明分开写「在场已满」
// 用法（CI：tools/test/ci.sh）：node check-draft-diff.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M07
 * @feature ES-DRAFT-04.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends scenes/LevelUpScene viewOf / cardIcon, systems/skill-numbers
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [];
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const report = {};

async function start(page, build) {
  await page.evaluate(() => {
    const sm = window.__ES.scene;
    for (const k of ['LevelUp', 'Pause', 'Hud']) { const s = sm.getScene(k); if (s && (s.sys.isActive() || s.sys.isPaused())) sm.stop(k); }
    const g = sm.getScene('Game');
    if (g && g.enemies) g.enemies.__old = true;
    sm.getScene('Menu').scene.start('Game', { stage: 1, main: 'chain', seed: 20261216 });
  });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.enemies && !g.enemies.__old && g.run.time < 2; }, null, { timeout: 20000 });
  await page.evaluate((build) => {
    const gs = window.__ES.scene.getScene('Game');
    gs.spawner.update = () => {};
    gs.bosses.update = () => {};
    gs.player.stats.maxHp = gs.player.hp = 1e7;
    const w = gs.weapons;
    for (const [id, lv] of build.skills) { w.add(id); w.owned.get(id).level = lv; }
    for (const [id, lv] of build.passives) gs.upgrades.passives.set(id, lv);
    gs.weapons.owned.forEach((x) => { x.update = () => {}; });
    gs.upgrades.recalcPlayer();
    // 指定三张卡（都从真实候选里取）
    const up = gs.upgrades;
    const cand = up.candidates();
    const pick = build.pick.map(([kind, id]) => {
      if (kind === 'group') return up.groupFusion(cand.filter((c) => c.kind === 'fusion'));
      return cand.find((c) => c.kind === kind && c.id === id);
    });
    window.__pick = pick;
    up.choices = () => window.__pick;
    gs.xp.pending = 1;
  }, build);
  await page.evaluate(() => window.__ES.scene.getScene('Game').openLevelUp());
  await page.waitForFunction(() => { const s = window.__ES.scene.getScene('LevelUp'); return s && s.sys.isActive() && s.layout && s.layout.length === 3; }, null, { timeout: 10000 });
  await page.waitForTimeout(500);
}

const readLayout = (page) => page.evaluate(() => {
  const s = window.__ES.scene.getScene('LevelUp');
  return { cards: s.layout.map((c) => ({ name: c.name, kind: c.kind, tag: c.tagText, desc: c.descText, hint: c.hintText, icon: c.icon })), cap: s.capInfo && s.capInfo.why };
});

for (const view of [{ width: 360, height: 640 }, { width: 390, height: 844 }]) {
  const tag = `${view.width}x${view.height}`;
  const page = await browser.newPage({ viewport: view });
  page.on('pageerror', (e) => errs.push(String(e.stack || e)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  const r = (report[tag] = {});
  try {
    await page.goto(url);
    await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
    // 研修把水练高 5 级（+10%）：卡上的数字要乘上它
    await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); Save.data.study = { ...(Save.data.study || {}), water: 5 }; });

    // ---------- A：在场 4/4 ----------
    await start(page, { skills: [['nova', 3], ['flame', 5], ['tornado', 5], ['guard', 5]], passives: [], pick: [['weapon', 'nova'], ['group'], ['passive', 'vitality']] });
    await page.screenshot({ path: `${out}/draft-diff-满格-${tag}.png` });
    r.a = await readLayout(page);
    r.a.tools0 = await page.evaluate(() => JSON.stringify(window.__ES.scene.getScene('Game').upgrades.tools));
    // 打开分组
    await page.evaluate(() => { const s = window.__ES.scene.getScene('LevelUp'); s.choose(window.__pick[1]); });
    // T-081：分组打开底部方向清单；点一项看详情（材料、腾出的格子）
    await page.waitForFunction(() => { const s = window.__ES.scene.getScene('LevelUp'); return s.sheet && s.sheet.kind === 'list'; }, null, { timeout: 5000 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${out}/draft-diff-融合组-${tag}.png` });
    r.group = await page.evaluate(() => {
      const s = window.__ES.scene.getScene('LevelUp');
      const rows = s.sheet.rows.map((x) => ({ name: x.name, sub: x.sub, go: x.go }));
      const f = window.__pick[1].pairs.find((p) => p.kind === 'fusion');
      s.inspect(f, () => s.openFusions(window.__pick[1], 0));
      const ins = { kind: s.sheet.kind, desc: s.sheet.desc, ok: s.sheet.ok, minors: s.sheet.minors };
      s.back();
      return { rows, inspect: ins, backTo: s.sheet && s.sheet.kind };
    });
    // 返回
    await page.evaluate(() => { const s = window.__ES.scene.getScene('LevelUp'); s.closeRoutes(); });
    await page.waitForFunction(() => { const s = window.__ES.scene.getScene('LevelUp'); return s.layout && s.layout.length === 3 && s.layout[0].name === '潮汐环'; }, null, { timeout: 5000 });
    r.back = await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); const s = window.__ES.scene.getScene('LevelUp'); return { tools: JSON.stringify(gs.upgrades.tools), pending: gs.xp.pending, picked: s.picked, count: s.layout.length }; });
    // 选水卡
    r.pick = await page.evaluate(() => { const s = window.__ES.scene.getScene('LevelUp'); s.confirm(window.__pick[0]); const gs = window.__ES.scene.getScene('Game'); return { level: gs.weapons.owned.get('nova').level, pending: gs.xp.pending, keys: Object.keys(window.__pick[0]).filter((k) => k.startsWith('_')) }; });

    // ---------- B：在场 2/4 ----------
    await start(page, { skills: [['nova', 4], ['flame', 2]], passives: [['power', 1]], pick: [['weapon', 'nova'], ['weapon', 'orbit'], ['passive', 'power']] });
    await page.screenshot({ path: `${out}/draft-diff-升级-${tag}.png` });
    r.b = await readLayout(page);
  } catch (e) {
    errs.push(`TEST ${tag}: ` + String(e.stack || e));
  }
  await page.close();
}

for (const tag of ['360x640', '390x844']) {
  const r = report[tag] || {};
  const a = (r.a && r.a.cards) || [];
  const items = (d) => (d || '').split(/\n|　/);
  A(a[0] && a[0].tag === 'Lv.3 → 4' && items(a[0].desc)[0] === '每下伤害 165 → 209 ▲27%' && a[0].desc.includes('范围 +4%') && a[0].icon === 'skill', `${tag} 水 Lv3→4：现在打多少 → 选了以后打多少（${a[0] && a[0].desc}）`);
  A(a[1] && a[1].tag === '查看 ›' && a[1].desc.includes('融合') && a[1].desc.includes('腾出 1 格') && a[1].icon === 'fusion', `${tag} 多配方分组入口只写种数和代价方向（${a[1] && a[1].tag} / ${a[1] && a[1].desc}）`);
  A(a[2] && a[2].tag === '新被动' && a[2].hint === '不占技能格' && a[2].icon === 'passive', `${tag} 新被动：不占技能格、被动图标`);
  A(r.a && r.a.cap && r.a.cap.includes('在场已满'), `${tag} 满格原因单独说明（${r.a && r.a.cap}）`);
  const g = (r.group && r.group.rows) || [];
  const ins = (r.group && r.group.inspect) || {};
  A(g.length >= 2 && g.every((x) => x.go === '融合 ›' && / \+ /.test(x.sub)), `${tag} 方向清单：每项写两项材料（${g.map((x) => x.sub).join(' | ')}）`);
  A(ins.kind === 'inspect' && ins.desc.includes('腾出 1 格（在场 4/4 → 3/4）') && ins.ok === '确认融合' && ins.minors.some((m) => m.includes('本局屏蔽此配方')) && r.group.backTo === 'list', `${tag} 融合详情：材料、腾出 1 格、确认融合、屏蔽此配方；返回回到清单（${JSON.stringify(r.group && r.group.inspect)}）`);
  A(r.back && r.back.tools === r.a.tools0 && r.back.pending === 1 && !r.back.picked && r.back.count === 3, `${tag} 返回不扣工具次数、不扣升级`);
  A(r.pick && r.pick.level === 4 && r.pick.pending === 0 && r.pick.keys.length === 0, `${tag} 选卡真的升级、选项对象没被写字段`);
  const b = (r.b && r.b.cards) || [];
  A(b[0] && b[0].tag === 'Lv.4 → 满级' && b[0].desc.includes('每下伤害 230 → 290 ▲26%') && b[0].desc.includes('水波 2 → 3') && b[0].desc.split('\n').length >= 2, `${tag} 水 Lv4→5：伤害前后 + 水波多一道（${b[0] && b[0].desc}）`);
  A(b[1] && b[1].tag === '新技能 · 占 1 格' && b[1].icon === 'skill', `${tag} 新技能：占 1 格`);
  A(b[2] && b[2].tag === '被动 Lv.1 → 2' && b[2].desc.endsWith('所有伤害 +10% → 所有伤害 +20%') && /^连锁闪电每下伤害 209 → 228 ▲9%/.test(b[2].desc) && b[2].hint === '不占技能格', `${tag} 被动升级：选前 → 选后`);
}
report.errors = errs;
console.log(JSON.stringify(report, null, 1));
await browser.close();
