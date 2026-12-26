// 单局容量与专精预选（Codex D16 docs/design-review-modes.md，ES-MODE-02）回归：
//   闯关：在场小技能 4 个（满了不再出新元素，融合后让出位置）、主角之外累计 5 种、觉醒 2 个、融合 2 组（ES-MAIN-01，12-24 起）
//   无尽：8 / 8 / 觉醒 3 个 / 融合 3 组
//   预选：Save.data.specPref 对应的专精在融合 / 专精组里排第一；专精卡带名额提示和确认页预告
//   界面：专精预选页能选、能清空
//   T-026：截图前重建合法构筑（闯关两融合 + 一个技能 3/4、5/5；续战无尽 3/8、5/8），两页分别对照预期数值和原因；强制越界的候选断言保留
//   T-020：容量说明（在场 / 累计元素 / 专精 / 融合，起始单列；在场满 → 融合可腾格，累计满 → 腾格也不出新元素），选卡页 = 暂停页
// 用法（CI：tools/test/ci.sh）：node check-modes.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M02
 * @feature ES-MODE-02.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends M02/upgrades.caps activeSlots specChoices fusionChoices draft, M07/SpecPrefScene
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
    const { PAIRS } = await import('./src/config/fusions.js');
    const { Save } = await import('./src/systems/save.js');
    const gs = window.__ES.scene.getScene('Game');
    gs.spawner.update = () => {};
    window.__open = gs.openLevelUp.bind(gs);
    gs.openLevelUp = () => {};
    const w = gs.weapons, u = gs.upgrades;
    const newOffers = () => u.candidates().filter((c) => c.kind === 'weapon' && c.isNew).length;
    const specs = () => u.candidates().filter((c) => c.kind === 'spec').map((c) => c.spec.key).sort().join();
    const r = {};
    // 在场位
    for (const id of ['chain', 'nova', 'orbit']) w.add(id);
    r.three = newOffers();
    w.add('tornado');
    r.four = newOffers();
    r.caps = u.caps();
    r.capFour = { st: u.capStatus(), why: u.capText().why, line: u.capText().line }; // T-020
    // 融合让出一个位置
    for (const id of ['chain', 'nova']) w.owned.get(id).level = 5;
    w.fuse('chain', 'nova', PAIRS.find((p) => p.key === 'thunder+water'));
    r.afterFuse = { slots: u.activeSlots(), used: u.usedSlots(), offers: newOffers(), st: u.capStatus() };
    // 专精：闯关一项
    for (const id of ['orbit', 'tornado']) w.owned.get(id).level = 5;
    r.specsBefore = specs();
    Save.data.specPref = 'tornado';
    const grouped = u.draft(u.candidates(), 0).find((c) => c.pairs);
    r.prefFirst = grouped && grouped.pairs[0].kind === 'spec' && grouped.pairs[0].spec.key === 'tornado';
    r.capNote = (u.candidates().find((c) => c.kind === 'spec') || {}).capNote || '';
    Save.data.specPref = null;
    u.apply(u.candidates().find((c) => c.kind === 'spec' && c.spec.key === 'orbit'));
    r.specsOne = specs();
    u.apply(u.candidates().find((c) => c.kind === 'spec' && c.spec.key === 'tornado.b'));
    w.add('guard'); w.owned.get('guard').level = 5;
    r.specsStage = specs();
    gs.run.endless = true;
    r.specsEndless = specs();
    r.capsEndless = u.caps();
    gs.run.endless = false;
    // 融合上限 2
    for (const inst of [...w.owned.values()]) if (inst.id !== w.starter) { inst.destroy(); w.owned.delete(inst.id); }
    w.consumed.clear();
    const fuse = (a, b, key) => { for (const id of [a, b]) { w.add(id); w.owned.get(id).level = 5; } w.fuse(a, b, PAIRS.find((p) => p.key === key)); };
    fuse('chain', 'orbit', 'ice+thunder');
    fuse('guard', 'trail', 'earth+poison');
    w.add('nova');
    r.fusions = u.fusionCount();
    // T-020：累计 5/5（在场只有 3/4）→ 腾了格也不出新元素；转无尽放宽到 8 / 8 / 3
    r.sixSix = { st: u.capStatus(), offers: newOffers(), why: u.capText().why };
    gs.run.endless = true;
    r.sixEndless = { st: u.capStatus(), offers: newOffers(), line: u.capText().line };
    gs.run.endless = false;
    for (const id of ['laser', 'voidorb']) { w.add(id); w.owned.get(id).level = 5; }
    const fc = []; u.fusionChoices(fc);
    r.fourthStage = fc.length;
    gs.run.endless = true;
    const fe = []; u.fusionChoices(fe);
    r.fourthEndless = fe.length;
    gs.run.endless = false;
    // 关卡缩时（D16 §2）
    const { stageAt } = await import('./src/config/stages.js');
    r.dur = [1, 2, 3, 4, 5, 6, 7].map((n) => stageAt(n).duration);
    r.xpMul = stageAt(1).xpMul;
    r.mid2 = stageAt(2).bosses[0].at;
    // 元素研修（D16 §4）
    const { STUDY } = await import('./src/config/study.js');
    Save.data.gold = 1000; Save.data.study = {};
    r.study = [Save.buyStudy('fire', STUDY.costs, STUDY.maxTier), Save.buyStudy('fire', STUDY.costs, STUDY.maxTier), Save.gold];
    const fl = w.owned.get('flame');
    fl._studyAt = undefined;
    r.flameMul = +fl.studyMul().toFixed(4);
    Save.data.study = {}; Save.data.gold = 300;
    return r;
  });
  // T-106：为什么没有新元素、接下来还能做什么，每种情况说的都要做得到
  report.t106 = await page.evaluate(async () => {
    const { PAIRS } = await import('./src/config/fusions.js');
    const { SPECS } = await import('./src/config/specs.js');
    const { snapshot, restore } = await import('./src/systems/run-save.js');
    const gs = window.__ES.scene.getScene('Game'), w = gs.weapons, u = gs.upgrades, out = {};
    const reset = () => { for (const inst of [...w.owned.values()]) if (inst.id !== w.starter) { inst.destroy(); w.owned.delete(inst.id); } w.consumed.clear(); const m = w.owned.get(w.starter); m.level = 1; m.spec = null; };
    const add = (ids, lv) => { for (const id of ids) { w.add(id); w.owned.get(id).level = lv; } };
    const fuse = (a, b) => { const p = PAIRS.find((x) => x.host === a && !x.reserved && x.els.includes(el(b))) || PAIRS.find((x) => x.host === b && !x.reserved && x.els.includes(el(a))); w.fuse(p.host, p.host === a ? b : a, p); };
    const el = (id) => { const d = w.owned.get(id).def; return d.element || d.mainElement; };
    const say = () => { const c = u.capText(); return { why: c.why, next: c.next, short: c.short, blocked: c.st.blocked }; };
    reset(); add(['chain'], 1);
    out.room = say();
    reset(); add(['chain', 'nova', 'orbit', 'guard'], 5);
    out.slots = say(); // 四个满级：融合能腾
    for (const id of ['chain', 'nova']) w.owned.get(id).specWith(SPECS[id]);
    out.slotsTwo = say(); // 还剩两个没觉醒：能融合，能腾
    for (const id of ['chain', 'nova', 'orbit', 'guard']) w.owned.get(id).specWith(SPECS[id]);
    out.stuck = say(); // 都觉醒了：腾不出来
    out.stuckFrees = u.candidates().some((c) => c.kind === 'fusion' && c.frees > 0);
    reset(); add(['chain', 'orbit', 'nova', 'tornado', 'guard'], 5); w.owned.get(w.starter).level = 5;
    fuse('chain', 'orbit');
    out.elements = say(); // 5 种，融了一组
    const snap = JSON.parse(JSON.stringify(snapshot(gs)));
    restore(gs, snap);
    out.resumed = say();
    gs.run.endless = true;
    out.endless = say();
    gs.run.endless = false;
    fuse('nova', 'tornado');
    for (const id of ['guard', w.starter]) w.owned.get(id).specWith(SPECS[id]);
    out.done = say(); // 两组融合、两个觉醒
    out.doneCards = u.candidates().filter((c) => c.kind === 'fusion' || c.kind === 'spec' || (c.kind === 'weapon')).length;
    reset();
    return out;
  });
  // T-020 / T-026：选卡页和暂停页的容量说明。上面的融合上限测试为了测越界强行塞了 laser / voidorb（候选断言保留在上面），
  // 截图前重建合法构筑：主角烈焰 + 两组融合（电冰 / 土毒）+ 潮汐 → 闯关 3/4、5/5、觉醒 0/2、融合 2/2；续战无尽 3/8、5/8、0/3、2/3
  await page.evaluate(async () => {
    const { PAIRS } = await import('./src/config/fusions.js');
    const gs = window.__ES.scene.getScene('Game');
    const w = gs.weapons;
    for (const inst of [...w.owned.values()]) if (inst.id !== w.starter) { inst.destroy(); w.owned.delete(inst.id); }
    w.consumed.clear();
    const fuse = (a, b, key) => { for (const id of [a, b]) { w.add(id); w.owned.get(id).level = 5; } w.fuse(a, b, PAIRS.find((p) => p.key === key)); };
    fuse('chain', 'orbit', 'ice+thunder');
    fuse('guard', 'trail', 'earth+poison');
    w.add('nova');
    gs.run.endless = false;
  });
  const capShots = async (tag) => {
    await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.xp.pending = 1; window.__open(); });
    await page.waitForFunction(() => window.__ES.scene.getScene('LevelUp')?.sys.isActive(), null, { timeout: 30000 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${out}/levelup-caps${tag}.png` });
    const r = await page.evaluate(async () => {
      const sm = window.__ES.scene;
      const lu = sm.getScene('LevelUp');
      const gs = sm.getScene('Game');
      lu.openLoad(); // T-081：容量说明在技能摘要展开页
      const r = { levelUp: lu.capLabel && lu.capLabel.raw, newOffers: gs.upgrades.candidates().filter((c) => c.kind === 'weapon' && c.isNew).length };
      sm.stop('LevelUp');
      gs.xp.pending = 0;
      gs.scene.pause();
      gs.scene.launch('Pause');
      const ps = sm.getScene('Pause');
      for (let i = 0; i < 150 && !(ps.sys.isActive() && ps.detail); i++) await new Promise((res) => setTimeout(res, 100)); // 慢的机器要隔好几帧才建好，等真的建好
      r.pause = (() => { const c = ps.capInfo; return c ? `${c.line}\n${c.why}` : null; })(); // T-032：暂停页用同一份 capText（三栏计数 + 原因）
      return r;
    });
    await page.screenshot({ path: `${out}/pause-caps${tag}.png` });
    await page.evaluate(() => { const sm = window.__ES.scene; sm.stop('Pause'); sm.getScene('Game').scene.resume(); });
    await page.waitForTimeout(100);
    return r;
  };
  report.capUi = { stage: await capShots('') };
  await page.evaluate(() => { // 通关续打无尽：和 startEndless 一样设好计时（只改 run.endless 会让每分钟奖励算出 NaN）
    const gs = window.__ES.scene.getScene('Game');
    Object.assign(gs.run, { endless: true, endlessMode: 'continue', endlessAt: gs.run.time, endlessGold: 0, endlessChests: 0 });
    gs.endlessT = 60;
  });
  report.capUi.endless = await capShots('-endless');
  await page.evaluate(() => { const sm = window.__ES.scene; sm.stop('Pause'); sm.stop('Hud'); sm.getScene('Game').scene.start('SpecPref'); });
  await page.waitForFunction(() => window.__ES.scene.getScene('SpecPref')?.sys.isActive(), null, { timeout: 30000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/spec-pref.png` });
  report.ui = await page.evaluate(async () => {
    const { Save } = await import('./src/systems/save.js');
    const s = window.__ES.scene.getScene('SpecPref');
    const rows = s.rows.length;
    s.pick('chain');
    const picked = Save.data.specPref;
    return { rows, picked };
  });
  await page.waitForFunction(() => window.__ES.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 30000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/menu-pref.png` });
} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const L = report.logic || {};
A(L.three > 0 && L.four === 0, 'stage: 在场 3 个还出新元素，4 个满了不出');
A(L.caps && L.caps.slots === 4 && L.caps.elements === 5 && L.caps.specs === 2 && L.caps.fusions === 2, 'stage: 闯关 4 / 5 / 2 / 2');
A(L.afterFuse && L.afterFuse.slots === 3 && L.afterFuse.used === 4 && L.afterFuse.offers > 0, 'stage: 融合让出位置、累计仍算 4 种');
A(L.specsBefore === 'orbit,orbit.b,tornado,tornado.b' && L.prefFirst && L.capNote.includes('选一种'), 'pref: 预选的觉醒排第一、确认页写明两种选一种');
A(L.specsOne === 'tornado,tornado.b' && L.specsStage === '' && L.specsEndless === 'guard,guard.b', 'specs: 闯关两个觉醒用完就不出；无尽还有第三个');
A(L.capsEndless && L.capsEndless.slots === 8 && L.capsEndless.specs === 3 && L.capsEndless.fusions === 3, 'endless: 8 / 8 / 3 / 3');
A(L.fusions === 2 && L.fourthStage === 0 && L.fourthEndless >= 1, 'fusions: 闯关 2 组封顶，无尽第 3 组');
A(L.dur && L.dur.join() === '300,360,360,420,420,450,450' && L.xpMul === 1.15 && L.mid2 === 180, 'time: 关底 5 / 6 / 6 / 7 / 7 / 7.5 / 7.5 分，中途首领同比前移，经验 ×1.15');
A(L.study && L.study.join() === 'true,true,700' && L.flameMul === 1.04, 'study: 两阶 100 + 200 金币，火技能基础伤害 ×1.04');
const c4 = L.capFour || {}, cf = (L.afterFuse || {}).st || {}, c6 = L.sixSix || {}, ce = L.sixEndless || {};
A(c4.st && c4.st.slots.join() === '4,4' && c4.st.elements.join() === '4,5' && c4.st.blocked === 'slots' && c4.why.includes('融合可腾出') && c4.line.includes('觉醒 0/2'), 'T-020: 主线 4/4、累计 4/5 → 提示融合可腾格');
A(cf.slots && cf.slots.join() === '3,4' && cf.elements.join() === '4,5' && cf.blocked === null && L.afterFuse.offers > 0, 'T-020: 融合后 3/4、4/5，能再学');
A(c6.st && c6.st.slots.join() === '3,4' && c6.st.elements.join() === '5,5' && c6.st.blocked === 'elements' && c6.offers === 0 && c6.why.includes('累计元素已满'), 'T-020: 累计 5/5 时腾格也不发新元素，并写明原因');
A(ce.st && ce.st.elements.join() === '5,8' && ce.st.slots.join() === '3,8' && ce.st.specs[1] === 3 && ce.offers > 0 && ce.line.startsWith('无尽'), 'T-020: 转无尽上限同步到 8 / 8 / 3，能再学');
const Q = report.t106 || {};
A(Q.room && Q.room.blocked === null && Q.room.short === '', `T-106: 有空格时不啰嗦 ${JSON.stringify(Q.room)}`);
A(Q.slots && Q.slots.blocked === 'slots' && Q.slots.why.includes('融合可腾出一格') && Q.slots.next.includes('融合 2 组'), `T-106: 格子满、能腾 ${JSON.stringify(Q.slots)}`);
A(Q.slotsTwo && Q.slotsTwo.why.includes('融合可腾出一格') && Q.slotsTwo.next.includes('融合 1 组') && !Q.slotsTwo.next.includes('觉醒'), `T-106: 觉醒用完只说融合 ${JSON.stringify(Q.slotsTwo)}`);
A(Q.stuck && Q.stuck.why.includes('腾不出格子') && !Q.stuck.short.includes('可腾出') && !Q.stuckFrees && Q.stuck.next.includes('无尽'), `T-106: 腾不出来就不说能腾 ${JSON.stringify(Q.stuck)}`);
A(Q.elements && Q.elements.blocked === 'elements' && Q.elements.why.includes('学过 5 种') && Q.elements.next.includes('融合 1 组') && Q.elements.next.includes('觉醒 2 个'), `T-106: 元素满 ${JSON.stringify(Q.elements)}`);
A(JSON.stringify(Q.resumed) === JSON.stringify(Q.elements), `T-106: 续局说的一样 ${JSON.stringify(Q.resumed)}`);
A(Q.endless && Q.endless.blocked === null, `T-106: 无尽放宽 ${JSON.stringify(Q.endless)}`);
A(Q.done && Q.done.next.startsWith('技能都成型了') && Q.done.short.includes('成型') && Q.doneCards === 0, `T-106: 都用完 ${JSON.stringify(Q.done)} ${Q.doneCards}`);
const CU = report.capUi || {};
// T-026：两页分别对照预期数值和原因（不只比较两页相等）
const CS = CU.stage || {}, CE = CU.endless || {};
for (const [name, t] of [['选卡页', CS.levelUp], ['暂停页', CS.pause]]) {
  A(t && t.startsWith('闯关 · 在场 3/4 · 累计元素 5/5 · 觉醒 0/2 · 融合 2/2') && t.includes('累计元素已满') && t.includes('不再出新元素'), `T-026: 闯关两融合 ${name}显示 3/4、5/5 和「累计元素已满」：${t}`);
}
A(CS.newOffers === 0, 'T-026: 闯关 5/5 时腾了格也不出新元素');
for (const [name, t] of [['选卡页', CE.levelUp], ['暂停页', CE.pause]]) {
  A(t && t.startsWith('无尽 · 在场 3/8 · 累计元素 5/8 · 觉醒 0/3 · 融合 2/3') && t.includes('另算'), `T-026: 续战无尽 ${name}显示 3/8、5/8、0/3、2/3：${t}`);
}
A(CE.newOffers > 0, 'T-026: 续战无尽 5/8 还能学新元素');
const U = report.ui || {};
A(U.rows === 19 && U.picked === 'chain', 'ui: 觉醒预选页 19 项（含不预选），选择写存档');
report.errors = errs;
console.log(JSON.stringify(report, null, 1));
await browser.close();
