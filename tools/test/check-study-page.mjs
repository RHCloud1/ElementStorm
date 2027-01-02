// T-047 研修页与材料来源（Codex D19 §B，docs/design-review-d19.md）：两种手机尺寸（360×640、390×844）各跑一遍
//   - 点一行只打开详情、不扣费；详情给前后值（伤害 / 特性）、花费 / 持有 / 缺口、材料首次产出分钟（读 config/endless.js）、不能做的原因
//   - 真实指针：按下后滑出再抬起不算；长按 1.2 秒只扣一次；快速连点两下只扣一次（确认后锁 0.4 秒）；返回先关详情、不扣
//   - 截图：新档、资源不足、Lv10（第二次突破）、满级（最终突破禁用）
// 用法（CI：tools/test/ci.sh）：node check-study-page.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M07
 * @feature ES-STUDY-04.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends scenes/StudyScene（select / detail / confirm / closeDetail）, config/study studyPreview, config/endless firstTierMinute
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

async function runSize(w, h) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.on('pageerror', (e) => errs.push(`[${w}] ` + String(e.stack || e)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(`[${w}] console: ` + m.text()); });
  const r = {};
  const shot = async (name) => { await page.waitForTimeout(250); await page.screenshot({ path: `${out}/study-${w}-${name}.png` }); };
  // 逻辑坐标（720×1280）→ 页面坐标
  const at = (lx, ly) => page.evaluate(([lx, ly]) => { const c = document.querySelector('canvas').getBoundingClientRect(); return { x: c.left + (lx * c.width) / 720, y: c.top + (ly * c.height) / 1280 }; }, [lx, ly]);
  // 新建的可点对象要到下一帧才进输入列表（CI 里一帧可能很慢）：每次点击 / 重画后等两帧
  const frames = async (n = 2) => { const f0 = await page.evaluate(() => window.__ES.loop.frame); await page.waitForFunction((f) => window.__ES.loop.frame >= f, f0 + n, { timeout: 30000, polling: 30 }); };
  const click = async (lx, ly) => { const p = await at(lx, ly); await page.mouse.click(p.x, p.y); await frames(); };
  const state = () => page.evaluate(() => { const S = window.__S; const s = window.__ES.scene.getScene('Study'); return { gold: S.gold, mat: { ...(S.data.materials || {}) }, fire: (S.data.study || {}).fire || 0, br: (S.data.studyBreak || {}).fire || 0, open: !!s.detail, detail: s.detail && JSON.parse(JSON.stringify(s.detail)), active: s.sys.isActive() }; });
  const setSave = async (fn) => { await page.evaluate((src) => { const S = window.__S; new Function('S', src)(S); S.flush(); const s = window.__ES.scene.getScene('Study'); s.closeDetail(); s.render(); }, fn); await frames(); };
  const CONFIRM = [230, 958], CLOSE = [490, 958], BACK = [70, 64], ROW_FIRE = [360, 401];
  try {
    await page.goto(url);
    await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
    await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); window.__S = Save; window.__ES.scene.getScene('Menu').scene.start('Study'); });
    await page.waitForFunction(() => window.__ES.scene.getScene('Study')?.sys.isActive() && window.__ES.scene.getScene('Study').rows, null, { timeout: 30000, polling: 100 });
    r.firstAt = await page.evaluate(async () => { const { firstTierMinute } = await import('./src/config/endless.js'); return { essence: firstTierMinute('essence'), crystal: firstTierMinute('crystal'), heart: firstTierMinute('heart') }; });

    // ---- 新档：点一行只开详情 ----
    await setSave("S.data.gold = 1000; S.data.materials = { essence: 0, crystal: 0, heart: 0 }; S.data.study = {}; S.data.studyBreak = {};");
    await shot('new');
    await click(...ROW_FIRE);
    r.newDetail = await state();
    await shot('new-detail');
    // 按下确认后滑出再抬起：不算
    const c = await at(...CONFIRM), away = await at(360, 1200);
    await page.mouse.move(c.x, c.y); await page.mouse.down(); await page.mouse.move(away.x, away.y, { steps: 4 }); await page.mouse.up();
    await frames();
    r.slideOut = await state();
    // 长按 1.2 秒：只扣一次
    await page.mouse.move(c.x, c.y); await page.mouse.down(); await page.waitForTimeout(1200); await page.mouse.up();
    await frames();
    r.longPress = await state();
    // 等长按那次的锁真的解开（机器慢时 0.5 秒不一定够，两下会都落在锁里），记下锁了多久
    r.lock = await page.evaluate(() => { const s = window.__ES.scene.getScene('Study'); return Math.round(s.lockUntil - s.time.now); });
    await page.waitForFunction(() => { const s = window.__ES.scene.getScene('Study'); return s.time.now >= s.lockUntil; }, null, { timeout: 20000, polling: 30 });
    // 快速连点两下：只扣一次（锁 0.4 秒）
    await page.mouse.click(c.x, c.y); await page.mouse.click(c.x, c.y);
    await frames();
    r.doubleTap = await state();
    // 返回：先关详情，不扣、不离开
    await click(...BACK);
    r.back = await state();
    // 关闭按钮
    await click(...ROW_FIRE);
    await click(...CLOSE);
    r.close = await state();

    // ---- 资源不足 ----
    await setSave("S.data.gold = 120; S.data.study = { fire: 2 };");
    await click(...ROW_FIRE);
    r.short = await state();
    await shot('short');
    await click(...CONFIRM);
    r.shortTap = await state();
    await click(...CLOSE);

    // ---- Lv10：第二次突破（缺结晶）----
    await setSave("S.data.gold = 5000; S.data.materials = { essence: 0, crystal: 1, heart: 0 }; S.data.study = { fire: 10 }; S.data.studyBreak = { fire: 1 };");
    await click(...ROW_FIRE);
    r.lv10 = await state();
    await shot('lv10');
    await click(...CLOSE);
    // Lv11 → 特性前后值
    await setSave("S.data.materials = { essence: 0, crystal: 5, heart: 0 }; S.data.study = { fire: 11 }; S.data.studyBreak = { fire: 2 };");
    await click(...ROW_FIRE);
    r.lv11 = await state();
    await click(...CLOSE);

    // ---- 满级：最终突破禁用 ----
    await setSave("S.data.materials = { essence: 0, crystal: 0, heart: 9 }; S.data.study = { fire: 15, water: 15 }; S.data.studyBreak = { fire: 2, water: 2 };");
    await click(...ROW_FIRE);
    r.max = await state();
    await shot('max');
    await click(...CONFIRM);
    r.maxTap = await state();
    await click(...CLOSE);
  } catch (e) {
    errs.push(`[${w}] EXCEPTION: ` + (e.stack || e));
  }
  await page.close();
  return r;
}

for (const [w, h] of [[360, 640], [390, 844]]) {
  const r = report[w] = await runSize(w, h);
  const F = r.firstAt || {};
  const nd = r.newDetail && r.newDetail.detail;
  A(r.newDetail && r.newDetail.open && r.newDetail.gold === 1000 && r.newDetail.fire === 0, `[${w}] 点一行只开详情、不扣（${JSON.stringify(r.newDetail && { gold: r.newDetail.gold, fire: r.newDetail.fire })}）`);
  A(nd && nd.label === 'Lv1' && nd.lines[0] && nd.lines[0].name === '伤害' && nd.lines[0].before === '+0%' && nd.lines[0].after === '+2%', `[${w}] 详情前后值 伤害 +0% → +2%（${JSON.stringify(nd && nd.lines)}）`);
  A(nd && nd.cost.length === 1 && nd.cost[0].need === 100 && nd.cost[0].have === 1000 && nd.cost[0].gap === 0 && nd.afford, `[${w}] 花费 100 金、持有 1000（${JSON.stringify(nd && nd.cost)}）`);
  A(r.slideOut && r.slideOut.gold === 1000 && r.slideOut.fire === 0, `[${w}] 按下滑出再抬起：不扣（${r.slideOut && r.slideOut.gold}）`);
  A(r.longPress && r.longPress.gold === 900 && r.longPress.fire === 1, `[${w}] 长按只扣一次（${r.longPress && r.longPress.gold} / Lv${r.longPress && r.longPress.fire}）`);
  A(r.lock <= 400, `[${w}] 确认后最多锁 0.4 秒（还剩 ${r.lock}）`);
  A(r.doubleTap && r.doubleTap.gold === 700 && r.doubleTap.fire === 2, `[${w}] 快速连点两下只扣一次（${r.doubleTap && r.doubleTap.gold} / Lv${r.doubleTap && r.doubleTap.fire}）`);
  A(r.back && !r.back.open && r.back.active && r.back.gold === 700, `[${w}] 返回先关详情、不扣、不离开`);
  A(r.close && !r.close.open && r.close.gold === 700, `[${w}] 关闭按钮关详情`);
  const sd = r.short && r.short.detail;
  A(sd && !sd.afford && sd.cost[0].gap === 230 && sd.reason && sd.reason.includes('金币 230'), `[${w}] 资源不足：缺口 230 金、写原因（${JSON.stringify(sd && { cost: sd.cost, reason: sd.reason })}）`);
  A(r.shortTap && r.shortTap.gold === 120 && r.shortTap.fire === 2, `[${w}] 资源不足点确认不扣`);
  const ld = r.lv10 && r.lv10.detail;
  const cr = ld && ld.cost.find((x) => x.key === 'crystal');
  A(ld && ld.kind === 'break' && cr && cr.need === 3 && cr.have === 1 && cr.gap === 2 && !ld.afford, `[${w}] Lv10 第二次突破：结晶 3、持有 1、差 2（${JSON.stringify(ld && ld.cost)}）`);
  A(ld && ld.sources.length === 1 && ld.sources[0].key === 'crystal' && ld.sources[0].minute === F.crystal && F.crystal === 10, `[${w}] 结晶首次产出 ${F.crystal} 分钟（读配置）（${JSON.stringify(ld && ld.sources)}）`);
  const l11 = r.lv11 && r.lv11.detail;
  A(l11 && l11.lines[0] && l11.lines[0].name === '灼烧持续' && l11.lines[0].before === '+2%' && l11.lines[0].after === '+4%', `[${w}] Lv11 → Lv12 特性前后值（${JSON.stringify(l11 && l11.lines)}）`);
  const md = r.max && r.max.detail;
  A(md && md.kind === 'break' && !md.enabled && md.reason && md.reason.includes('演出') && md.sources[0] && md.sources[0].key === 'heart' && md.sources[0].minute === F.heart, `[${w}] 满级：最终突破禁用、写原因、风暴之心来源（${JSON.stringify(md && { reason: md.reason, sources: md.sources })}）`);
  A(r.maxTap && r.maxTap.mat.heart === 9 && r.maxTap.br === 2, `[${w}] 最终突破点确认不扣风暴之心`);
}

await browser.close();
console.log(JSON.stringify({ errors: errs, report }, null, 1));
