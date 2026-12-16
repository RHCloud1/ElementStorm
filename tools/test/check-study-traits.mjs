// 研修 Lv11～15 元素特性（Codex D19 §B，docs/design-review-d19.md）：每组单独验证后开放。
//   T-043 水 基础潮湿维持 / 冰 寒冷层保留时间，每级 +2%（Lv15：4 → 4.4 秒、3 → 3.3 秒）
//   研修页：Lv10 结晶不够 → 第二次突破不扣任何东西；突破后 Lv11 倍率 1.02、金币不够不扣结晶；Lv15 倍率 1.10、最终突破仍禁用
//   局内（Lv10 / 11 / 15 各开一局，跑实际技能）：
//     水：潮汐环命中的潮湿时长；蚀潮（水毒融合，保留潮湿）一次；冰潮环寒潮范围内 / 外；反例：浸透（显式 6 秒）不变、火焰命中不挂潮湿
//     冰：霜棱环命中的寒冷保留时间；3 次命中冻结、冻结时长不变；毒冰棱（融合保留寒冷）一次；反例：潮汐环命中不挂寒冷
//   重开 / 续局：保存退出再继续，倍率照旧
// 用法（CI：tools/test/ci.sh）：node check-study-traits.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M11
 * @feature ES-STUDY-03.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends config/study STUDY_TRAITS / studyTraitMul, systems/status wet / chill, StudyScene.buy
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const near = (a, b) => typeof a === 'number' && Math.abs(a - b) < 1e-6;
const report = {};
const GROUPS = ['water', 'ice'];

const menuUp = () => page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
const gameUp = () => page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run && !g.run.over && !g.__old; }, null, { timeout: 20000 });
const calm = () => page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  gs.spawner.update = () => {};
  gs.bosses.update = () => {};
  gs.openLevelUp = () => {};
  gs.openRelic = () => {};
  gs.player.stats.maxHp = gs.player.hp = 1e7;
  gs.enemies.pool.forEachActive((e) => { e.dead = true; gs.enemies.pool.release(e); });
});
const startRun = async (lv) => {
  await page.evaluate((lv) => {
    const S = window.__S;
    S.data.study = { water: lv, ice: lv };
    S.data.studyBreak = { water: lv >= 10 ? 2 : 1, ice: lv >= 10 ? 2 : 1 };
    S.flush();
    const g = window.__ES.scene.getScene('Game'); if (g) g.__old = true;
    const scn = window.__ES.scene.getScenes(true)[0];
    scn.scene.start('Game', { stage: 1, main: 'laser' });
  }, lv);
  await gameUp();
  await calm();
};

// 一局里跑实际技能，记录每次挂潮湿 / 寒冷后的时长
const measure = () => page.evaluate(async () => {
  const { pairByKey } = await import('./src/config/fusions.js');
  const { STATUS } = await import('./src/config/elements.js');
  const gs = window.__ES.scene.getScene('Game');
  const w = gs.weapons, p = gs.player, st = gs.combat.status;
  const mk = (dx, dy = 0) => { const e = gs.enemies.spawn('slime', p.x + dx, p.y + dy, 1); e.speed = 0; e.hp = e.maxHp = 1e9; e.ccMul = 1; return e; };
  const fresh = (id) => { const old = w.owned.get(id); if (old) { old.destroy(); w.owned.delete(id); } w.add(id); const i = w.owned.get(id); i.level = 3; i.update = () => {}; return i; };
  const logW = [], logC = [];
  const W = st.wet, C = st.chill;
  st.wet = function (e, ...a) { W.call(this, e, ...a); logW.push({ s: e.serial, t: e.wet }); };
  st.chill = function (e, ...a) { C.call(this, e, ...a); logC.push({ s: e.serial, t: e.chillTime, n: e.chill }); };
  const wetOf = (e) => { const r = logW.filter((x) => x.s === e.serial); return r.length ? r[r.length - 1].t : null; };
  const chillOf = (e) => { const r = logC.filter((x) => x.s === e.serial); return r.length ? r[r.length - 1].t : null; };
  const r = { wetMul: st.wetMul, chillMul: st.chillMul };
  try {
    // ---- 水 ----
    const nova = fresh('nova');
    const a = mk(120); nova.hit(a, 10, p.x, p.y, 0); r.waterBase = wetOf(a);
    const soak = mk(140); st.wet(soak, 6); r.soak = wetOf(soak);
    const fl = fresh('flame');
    const f = mk(-120); fl.hit(f, 10, p.x, p.y, 0); r.flameWet = wetOf(f);
    nova.fuse('poison', pairByKey('poison+water'));
    const b = mk(160); nova.hit(b, 10, p.x, p.y, 0); r.waterFusion = wetOf(b); r.waterFusionCalls = logW.filter((x) => x.s === b.serial).length;
    const orbW = fresh('orbit');
    orbW.fuse('water', pairByKey('ice+water'));
    const R = orbW.mod('novaRadius', 220) * p.stats.areaMul;
    const inn = mk(0, R - 30), outE = mk(0, -(R + 60));
    orbW.frostNova(p);
    r.novaR = Math.round(R); r.novaIn = wetOf(inn); r.novaOut = wetOf(outE);
    // ---- 冰 ----
    const orb = fresh('orbit');
    const c = mk(-140, 40); orb.hit(c, 10, p.x, p.y, 0); r.iceBase = chillOf(c); r.iceStacks1 = c.chill;
    let hits = 1;
    while (!(c.frozen > 0) && hits < 6) { orb.hit(c, 10, p.x, p.y, 0); hits++; }
    r.freezeHits = hits; r.frozen = c.frozen; r.freezeTime = STATUS.freezeTime;
    const nv = mk(-160, -40); nova.hit(nv, 10, p.x, p.y, 0); r.waterChill = chillOf(nv);
    orb.fuse('poison', pairByKey('ice+poison'));
    const d = mk(-180, 80); orb.hit(d, 10, p.x, p.y, 0); r.iceFusion = chillOf(d); r.iceFusionCalls = logC.filter((x) => x.s === d.serial).length;
  } finally { st.wet = W; st.chill = C; }
  return r;
});

try {
  await page.goto(url);
  await menuUp();
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); window.__S = Save; });

  // ---------- 研修页：Lv10 → 突破 → Lv11 → Lv15 ----------
  await page.evaluate(() => window.__ES.scene.getScene('Menu').scene.start('Study'));
  await page.waitForFunction(() => window.__ES.scene.getScene('Study')?.sys.isActive() && window.__ES.scene.getScene('Study').rows, null, { timeout: 10000 });
  report.ladder = {};
  for (const el of GROUPS) {
    report.ladder[el] = await page.evaluate((el) => {
      const S = window.__S;
      const s = window.__ES.scene.getScene('Study');
      S.data.study = { ...(S.data.study || {}), [el]: 10 };
      S.data.studyBreak = { ...(S.data.studyBreak || {}), [el]: 1 };
      S.data.materials = { essence: 0, crystal: 0, heart: 0 };
      S.data.gold = 100000;
      s.render();
      const row = () => { const x = s.rows.find((q) => q.el === el); return { lv: x.level, br: x.breaks, mul: +x.traitMul.toFixed(4), next: x.next.kind + ':' + x.next.label, enabled: x.next.enabled, effect: x.next.effect, gold: S.gold, crystal: S.data.materials.crystal }; };
      const out = { lv10: row() };
      out.short = [s.buy(el), row()];                       // 结晶 0：不扣
      S.data.materials.crystal = 8;
      out.break2 = [s.buy(el), row()];                      // 结晶 8 → 5
      out.lv11 = [s.buy(el), row()];                        // 300 金 + 结晶 1
      S.data.gold = 0;
      out.noGold = [s.buy(el), row()];                      // 金币不够：结晶不扣
      S.data.gold = 100000;
      for (let i = 0; i < 4; i++) s.buy(el);
      out.lv15 = row();
      out.final = [s.buy(el), row()];
      return out;
    }, el);
  }
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${out}/study-traits.png` });

  // ---------- 局内：Lv10 / 11 / 15 ----------
  report.run = {};
  for (const lv of [10, 11, 15]) {
    await startRun(lv);
    report.run[lv] = await measure();
  }
  // 续局：Lv15 保存退出再继续
  await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); g.saveAndQuit(); });
  await menuUp();
  await page.evaluate(() => { window.__ES.scene.getScene('Game').__old = true; window.__ES.scene.getScene('Menu').continueRun(); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run && g.run.time > 0.5; }, null, { timeout: 20000 });
  await page.evaluate(() => { window.__ES.scene.getScene('Game').__old = false; });
  await calm();
  report.run.resume = await measure();
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}

const L = report.ladder || {};
for (const el of GROUPS) {
  const x = L[el];
  if (!x) { A(false, `${el} 研修页没跑完`); continue; }
  A(x.lv10.mul === 1 && x.lv10.next === 'break:第二次突破' && x.lv10.enabled, `${el} Lv10：倍率 1、第二次突破可用（${JSON.stringify(x.lv10)}）`);
  A(x.short[0] === false && x.short[1].crystal === 0 && x.short[1].gold === 100000 && x.short[1].br === 1, `${el} 结晶不够：不扣任何东西`);
  A(x.break2[0] && x.break2[1].br === 2 && x.break2[1].crystal === 5, `${el} 第二次突破扣结晶 3`);
  A(x.lv11[0] && x.lv11[1].lv === 11 && x.lv11[1].mul === 1.02 && x.lv11[1].crystal === 4 && x.lv11[1].gold === 100000 - 300, `${el} Lv11：倍率 1.02、扣 300 金 + 结晶 1（${JSON.stringify(x.lv11[1])}）`);
  A(x.noGold[0] === false && x.noGold[1].lv === 11 && x.noGold[1].crystal === 4, `${el} 金币不够：结晶不扣`);
  A(x.lv15.lv === 15 && x.lv15.mul === 1.1 && x.lv15.next === 'break:最终突破' && x.lv15.enabled === false, `${el} Lv15：倍率 1.10、最终突破仍禁用（${JSON.stringify(x.lv15)}）`);
  A(x.final[0] === false && x.final[1].lv === 15, `${el} 最终突破不扣材料`);
}
const R = report.run || {};
for (const [lv, mul] of [[10, 1], [11, 1.02], [15, 1.1], ['resume', 1.1]]) {
  const r = R[lv];
  if (!r) { A(false, `Lv${lv} 局内没跑完`); continue; }
  const wet = 4 * mul, chill = 3 * mul;
  A(near(r.wetMul, mul) && near(r.chillMul, mul), `Lv${lv}：开局读到倍率 ${mul}（${r.wetMul} / ${r.chillMul}）`);
  A(near(r.waterBase, wet), `Lv${lv} 水：潮汐环命中潮湿 ${wet} 秒（${r.waterBase}）`);
  A(near(r.waterFusion, wet) && r.waterFusionCalls === 1, `Lv${lv} 水：蚀潮保留潮湿 ${wet} 秒、只挂一次（${r.waterFusion}，${r.waterFusionCalls} 次）`);
  A(near(r.novaIn, wet) && r.novaOut === null, `Lv${lv} 水：冰潮环寒潮半径 ${r.novaR} 内 ${wet} 秒、外面不挂（${r.novaIn} / ${r.novaOut}）`);
  A(near(r.soak, 6) && r.flameWet === null, `Lv${lv} 水反例：浸透 6 秒不变、火焰不挂潮湿（${r.soak} / ${r.flameWet}）`);
  A(near(r.iceBase, chill) && r.iceStacks1 === 1, `Lv${lv} 冰：霜棱环命中寒冷保留 ${chill} 秒（${r.iceBase}）`);
  A(r.freezeHits === 3, `Lv${lv} 冰：3 次命中冻结（${r.freezeHits}）`);
  A(near(r.iceFusion, chill) && r.iceFusionCalls === 1, `Lv${lv} 冰：毒冰棱保留寒冷 ${chill} 秒、只挂一次（${r.iceFusion}，${r.iceFusionCalls} 次）`);
  A(r.waterChill === null, `Lv${lv} 冰反例：潮汐环不挂寒冷（${r.waterChill}）`);
}
if (R[10] && R[15]) A(near(R[10].frozen, R[15].frozen), `冻结时长不随研修变（Lv10 ${R[10].frozen} / Lv15 ${R[15].frozen}）`);

await browser.close();
console.log(JSON.stringify({ errors: errs, report }, null, 1));
