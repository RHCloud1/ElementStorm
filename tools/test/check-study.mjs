// T-015 元素研修突破（Codex D18 §5）：
//   - 研修页先显示三种材料的库存和来源（新档全 0）；截图 study-fresh.png / study-fire.png
//   - 火：五阶基础 → 第一次突破（精华 30）→ Lv6～10（每级 250 金 + 火碎片 60～120，伤害每级 +1%，Lv10 = +15%）→ 第二次突破（结晶 3）
//     → Lv11～15（每级 300 金 + 火碎片 140～220，只加灼烧持续，每级 +2%）→ 最终突破（演出没做 → 禁用，不扣风暴之心）
//   - 材料 / 碎片 / 金币不够时不扣任何东西；特性未开放的元素第二次突破禁用、不扣结晶（D19 起水已开放 → 测试夹具临时去掉水的特性）
//   - 局内：火 Lv15 → 烈焰喷射伤害 ×1.15、灼烧持续 3 → 3.3 秒；水 Lv10 → 潮汐环 ×1.15
// 用法（CI：tools/test/ci.sh）：node check-study.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M11
 * @feature ES-STUDY-02.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends config/study studyNext, Save.studyStep, scenes/StudyScene, systems/traits 火特性
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const report = {};

try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); window.__S = Save; window.__ES.scene.getScene('Menu').scene.start('Study'); });
  await page.waitForFunction(() => window.__ES.scene.getScene('Study')?.sys.isActive() && window.__ES.scene.getScene('Study').rows, null, { timeout: 10000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/study-fresh.png` });
  report.fresh = await page.evaluate(() => {
    const s = window.__ES.scene.getScene('Study');
    return { mats: Object.fromEntries(Object.entries(s.matTexts).map(([k, t]) => [k, t.text])), source: s.sourceText.text, fire: s.rows[0] };
  });

  report.fire = await page.evaluate(() => {
    const S = window.__S;
    const s = window.__ES.scene.getScene('Study');
    S.data.gold = 20000;
    S.data.materials = { essence: 40, crystal: 5, heart: 3 };
    S.data.shards = { fire: 60 + 75 + 90 + 105, water: 450 };
    const st = () => { const r = s.rows.find((x) => x.el === 'fire'); return { lv: r.level, br: r.breaks, bonus: +r.bonus.toFixed(3), trait: +r.traitMul.toFixed(3), next: r.next.kind + ':' + r.next.label, enabled: r.next.enabled, gold: S.gold, mat: { ...S.data.materials }, shard: S.shards('fire') }; };
    const log = {};
    s.render();
    for (let i = 0; i < 5; i++) s.buy('fire');
    log.base = st();                                   // Lv5，下一步第一次突破
    log.break1 = [s.buy('fire'), st()];                // 精华 40 → 10
    for (let i = 0; i < 4; i++) s.buy('fire');         // Lv6～9：碎片 330 → 0
    log.lv9 = st();
    S.data.shards.fire = 119;
    log.short = [s.buy('fire'), st(), s.msg];          // 碎片差 1：不扣
    S.data.shards.fire = 120;
    log.lv10 = [s.buy('fire'), st()];
    log.break2 = [s.buy('fire'), st()];                // 结晶 5 → 2
    S.data.shards.fire = 140 + 160 + 180 + 200;
    for (let i = 0; i < 4; i++) s.buy('fire');         // Lv11～14：碎片用完，结晶不动
    log.lv14 = st();
    log.short2 = [s.buy('fire'), st()];
    S.data.shards.fire = 220;
    log.lv15 = [s.buy('fire'), st()];
    log.final = [s.buy('fire'), st(), s.msg];          // 演出未就绪：禁用、不扣心
    return log;
  });
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${out}/study-fire.png` });

  // 特性未开放的禁用检测：D19 起水已开放，用测试夹具临时去掉水的特性模拟「还没验证的元素」
  report.water = await page.evaluate(async () => {
    const S = window.__S;
    const s = window.__ES.scene.getScene('Study');
    const { STUDY_TRAITS } = await import('./src/config/study.js');
    const keep = STUDY_TRAITS.water;
    delete STUDY_TRAITS.water;
    try {
      S.data.materials.essence = 80;
      S.data.materials.crystal = 5;
      for (let i = 0; i < 11; i++) s.buy('water');       // 五阶 + 突破 + Lv6～10
      const r = () => s.rows.find((x) => x.el === 'water');
      const before = { lv: r().level, br: r().breaks, crystal: S.data.materials.crystal, gold: S.gold, next: r().next };
      const ok = s.buy('water');
      return { before, ok, after: { lv: r().level, br: r().breaks, crystal: S.data.materials.crystal, gold: S.gold } };
    } finally { if (keep) STUDY_TRAITS.water = keep; }
  });

  // 局内效果
  await page.evaluate(() => { window.__ES.scene.getScene('Study').scene.start('Game', { stage: 1, main: 'chain' }); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run.time < 2; }, null, { timeout: 20000 });
  report.run = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    gs.spawner.update = () => {};
    gs.bosses.update = () => {};
    gs.openLevelUp = () => {};
    gs.player.stats.maxHp = gs.player.hp = 1e7;
    const w = gs.weapons;
    for (const id of ['flame', 'nova']) { w.add(id); w.owned.get(id).level = 3; w.owned.get(id).update = () => {}; }
    const e = gs.enemies.spawn('slime', gs.player.x + 120, gs.player.y, 1); e.speed = 0; e.hp = e.maxHp = 1e9;
    gs.weapons.owned.get('flame').hit(e, 20, gs.player.x, gs.player.y, 0);
    return { flameMul: +w.owned.get('flame').studyMul().toFixed(3), novaMul: +w.owned.get('nova').studyMul().toFixed(3), chainMul: +w.owned.get('chain').studyMul().toFixed(3), burnTime: +e.burnTime.toFixed(3) };
  });
} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}

const F = report.fresh || {};
A(F.mats && F.mats.essence === '0' && F.mats.crystal === '0' && F.mats.heart === '0' && F.source && F.source.includes('无尽'), '研修页先显示三种材料（新档 0）和来源');
A(F.fire && F.fire.level === 0 && F.fire.next.kind === 'tier', '新档火 Lv0，下一步是金币升级');
const L = report.fire || {};
A(L.base && L.base.lv === 5 && L.base.bonus === 0.1 && L.base.next === 'break:第一次突破' && L.base.gold === 20000 - 2000, `基础五阶 2000 金币、伤害 +10%（${JSON.stringify(L.base)}）`);
A(L.break1 && L.break1[0] && L.break1[1].br === 1 && L.break1[1].mat.essence === 10 && L.break1[1].gold === 18000, '第一次突破扣精华 30、不扣金币');
A(L.lv9 && L.lv9.lv === 9 && L.lv9.mat.essence === 10 && L.lv9.shard === 0 && L.lv9.gold === 18000 - 1000 && L.lv9.bonus === 0.14, `Lv6～9 每级 250 金 + 碎片 60/75/90/105、精华不动、伤害每级 +1%（${JSON.stringify(L.lv9)}）`);
A(L.short && L.short[0] === false && L.short[1].lv === 9 && L.short[1].gold === L.lv9.gold && L.short[1].shard === 119 && L.short[2].includes('碎片不够'), '碎片不够：不扣、写原因');
A(L.lv10 && L.lv10[0] && L.lv10[1].lv === 10 && L.lv10[1].bonus === 0.15 && L.lv10[1].shard === 0 && L.lv10[1].next === 'break:第二次突破', 'Lv10 伤害封顶 +15%，下一步第二次突破');
A(L.break2 && L.break2[0] && L.break2[1].br === 2 && L.break2[1].mat.crystal === 2, '第二次突破扣结晶 3');
A(L.lv14 && L.lv14.lv === 14 && L.lv14.mat.crystal === 2 && L.lv14.shard === 0 && L.lv14.bonus === 0.15 && L.lv14.trait === 1.08, `Lv11～14 只加灼烧持续（${JSON.stringify(L.lv14)}）`);
A(L.short2 && L.short2[0] === false && L.short2[1].gold === L.lv14.gold, 'Lv15 碎片不够：不扣');
A(L.lv15 && L.lv15[0] && L.lv15[1].lv === 15 && L.lv15[1].shard === 0 && L.lv15[1].trait === 1.1 && L.lv15[1].next === 'break:最终突破' && L.lv15[1].enabled === false, 'Lv15：最终突破禁用（演出没做）');
A(L.final && L.final[0] === false && L.final[1].mat.heart === 3 && L.final[1].gold === L.lv15[1].gold && L.final[1].br === 2, '最终突破不扣风暴之心');
const W = report.water || {};
A(W.before && W.before.lv === 10 && W.before.br === 1 && W.before.next.kind === 'break' && W.before.next.enabled === false && W.before.next.reason, `水 Lv10：第二次突破禁用（特性未开放）（${JSON.stringify(W.before && W.before.next)}）`);
A(W.ok === false && W.after && W.after.crystal === W.before.crystal && W.after.gold === W.before.gold && W.after.br === 1, '水：点了不扣结晶 / 金币');
const R = report.run || {};
A(R.flameMul === 1.15 && R.novaMul === 1.15 && R.chainMul === 1, `局内伤害：火 / 水 ×1.15，电 ×1（${JSON.stringify(R)}）`);
A(Math.abs(R.burnTime - 3.3) < 1e-6, `火 Lv15：灼烧持续 3 → 3.3 秒（${R.burnTime}）`);
report.errors = errs;
console.log(JSON.stringify(report, null, 1));
await browser.close();
