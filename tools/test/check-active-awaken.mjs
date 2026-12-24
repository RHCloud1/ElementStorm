// T-076 / T-077（Codex D23～D25，负责人确认）：冰攻 ice.offense、风守 wind.defense 第一次觉醒就给主动（寒潮封界 / 破阵风暴），
// 第二次觉醒只强化同一个按钮（寒潮冷却 32 → 28、破阵持续 1.65 → 2），不新增按钮、不刷新剩余冷却；旧自动路线（裂晶 / 侧风）新局不再出现。
//   A 主风：真实起局（起始旋风），研究院解锁风守 → 觉醒卡二选一 → 选风守：按钮出现、教学排队、能放、冷却 5.5；二觉持续 2 秒；没有侧风
//   B 主冰：同样走到冰攻：寒潮冷却 32 → 二觉 28，冻住怪；不放裂晶
//   C 副技能先占主动（副冰寒潮），主风觉醒：风守不出现、卡上写明被占用；硬选风守不生效；默认路线照常能选（不死选）
//   D 主冰先有寒潮，副风满级：只出自动专精（长风），卡上写明主动位被占；没有破阵专精卡
//   E 闯关已有一个专精（副冰凝霜）：主风照样能走风守拿主动（觉醒不占专精名额）
//   F 无尽第二专精：主风风守之后，副冰只能选自动专精，能拿第二个专精
//   G 续局：风守 + 冷却中保存退出再继续，按钮和剩余冷却接上、不重播教学
//   H 更新前开的局（快照没有 formVer）：风守按旧「侧风」续玩、没有主动按钮；下一档觉醒是「开路」
//   截图 active-awaken-wind.png / active-awaken-ice.png（按钮 + 冷却圈）
// 用法（CI：tools/test/ci.sh）：node check-active-awaken.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M02
 * @feature ES-ACT-02.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends config/mains（wind.defense / ice.offense、legacy）, systems/upgrades（awakenChoice / applyAwaken / activeHolder）, systems/actives, systems/run-save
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
const R = {};

const frames = async (n = 3) => { const f0 = await page.evaluate(() => window.__ES.loop.frame); await page.waitForFunction((f) => window.__ES.loop.frame >= f, f0 + n, { timeout: 30000, polling: 30 }); };
// HUD 自己每帧刷新按钮：等几帧真实循环再读
const hudBtn = async () => { await frames(3); return page.evaluate(() => { const h = window.__ES.scene.getScene('Hud'); return { visible: !!h.actBtn.visible, label: h.actLabel ? h.actLabel.text : null }; }); };
const start = async (data) => {
  await page.evaluate((data) => { const sm = window.__ES.scene; for (const k of ['GameOver', 'Hud', 'Game', 'Menu', 'ActiveTip']) if (sm.isActive(k) || sm.isPaused(k)) sm.stop(k); const g = sm.getScene('Game'); if (g.weapons) g.weapons.__old = true; g.openLevelUp = () => {}; g.openRelic = () => {}; sm.start('Game', data); }, data);
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && !g.weapons.__old && g.run && window.__ES.scene.getScene('Hud')?.sys.isActive(); }, null, { timeout: 20000, polling: 100 });
  await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    gs.setRules(1); // 起始觉醒给主动：只在 12-24 以前开的局里还有（ES-MAIN-01）
    gs.spawner.update = () => {}; gs.bosses.update = () => {}; gs.player.stats.maxHp = gs.player.hp = 1e7;
    gs.openActiveTip = (cfg) => { gs.__tip = cfg.key; gs.activeTip = null; }; // 只记教学排没排上，不真开
    window.__step = (n) => { for (let i = 0; i < n; i++) gs.update(0, 1000 / 30); };
    window.__card = () => { const out = []; gs.upgrades.awakenChoice(out); return out[0] || null; };
    window.__awaken = (route) => { const w = gs.weapons, inst = w.owned.get(w.starter); return gs.upgrades.apply({ kind: 'awaken', id: inst.id, tier: inst.awaken + 1, route }); };
    window.__add = (id, lv = 5) => { const w = gs.weapons; if (!w.owned.has(id)) w.add(id); const i = w.owned.get(id); i.level = lv; return i; };
    window.__specs = () => { const out = []; gs.upgrades.specChoices(out); return out.map((c) => ({ id: c.id, name: c.spec.name, active: !!c.spec.active, hint: c.hint })); };
  });
};

try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); window.__S = Save; const d = Save.data; d.research = d.research || {}; d.research.xp = { ...(d.research.xp || {}), ice: 1e9, wind: 1e9 }; Save.data.seenActiveTips = {}; Save.flush(); });

  // ---- A 主风 ----
  await start({ stage: 1, main: 'tornado' });
  R.wind = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game'), A = gs.actives, t = gs.weapons.owned.get('tornado');
    t.level = 5;
    const card = window.__card();
    const r = { routes: card && card.routes ? card.routes.map((x) => `${x.id}:${x.cfg.name}`) : null };
    r.applied = window.__awaken('wind.defense');
    r.cfg = A.cfg && { name: A.cfg.name, cd: A.cfg.act.cd, dur: A.cfg.act.dur };
    r.tip = gs.activeTip ? gs.activeTip.key : gs.__tip || null;
    r.sideEvery = t.mod('sideEvery', 0);
    for (let i = 0; i < 6; i++) { const e = gs.enemies.spawn('slime', gs.player.x + Math.cos(i) * 100, gs.player.y + Math.sin(i) * 100, 1); e.speed = 0; e.hp = e.maxHp = 1e9; }
    window.__step(3);
    r.trig = A.trigger();
    r.galeT = +A.galeT.toFixed(2); r.cd = +A.cd.toFixed(2);
    window.__step(20);
    r.pushed = A.stats.pushed;
    r.sideGusts = t.sideGusts || 0;
    const cdBefore = A.cd;
    r.applied2 = window.__awaken('wind.defense');
    r.cfg2 = A.cfg && { cd: A.cfg.act.cd, dur: A.cfg.act.dur };
    r.cdKept = Math.abs(A.cd - cdBefore) < 1e-6;
    A.cd = 0;
    r.trig2 = A.trigger(); r.galeT2 = +A.galeT.toFixed(2);
    r.specCardForStarter = window.__specs().some((c) => c.id === 'tornado');
    window.__step(4);
    return r;
  });
  R.wind.btn = await hudBtn();
  await page.screenshot({ path: `${out}/active-awaken-wind.png` });

  // ---- B 主冰 ----
  await start({ stage: 1, main: 'orbit' });
  R.ice = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game'), A = gs.actives, o = gs.weapons.owned.get('orbit');
    o.level = 5;
    const card = window.__card();
    const r = { routes: card && card.routes ? card.routes.map((x) => `${x.id}:${x.cfg.name}`) : null };
    r.applied = window.__awaken('ice.offense');
    r.cfg = A.cfg && { name: A.cfg.name, cd: A.cfg.act.cd };
    r.lanceEvery = o.mod('lanceEvery', 0);
    const foes = []; for (let i = 0; i < 4; i++) { const e = gs.enemies.spawn('slime', gs.player.x + 200 + i * 30, gs.player.y, 1); e.speed = 0; e.hp = e.maxHp = 1e9; foes.push(e); }
    window.__step(2);
    r.trig = A.trigger();
    r.frozen = foes.filter((e) => e.frozen > 0).length;
    window.__step(10);
    r.lances = o.lances || 0;
    r.applied2 = window.__awaken('ice.offense');
    r.cd2 = A.cfg && A.cfg.act.cd;
    window.__step(3);
    return r;
  });
  R.ice.btn = await hudBtn();
  await page.screenshot({ path: `${out}/active-awaken-ice.png` });

  // ---- C 副冰先占主动，主风觉醒 ----
  await start({ stage: 1, main: 'tornado' });
  R.occupied = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game'), u = gs.upgrades;
    window.__add('orbit');
    const cands = []; u.specChoices(cands);
    const act = cands.find((c) => c.id === 'orbit' && c.spec.active);
    const okSpec = !!act && u.applySpec(act);
    gs.weapons.owned.get('tornado').level = 5;
    const card = window.__card();
    const r = { okSpec, cardRoutes: card && card.routes ? card.routes.map((x) => x.id) : null, cardRoute: card && card.route, hint: card && card.hint };
    r.forced = window.__awaken('wind.defense');
    r.def = window.__awaken('wind.offense');
    r.holder = u.activeHolder();
    return r;
  });

  // ---- D 主冰有寒潮，副风满级 ----
  await start({ stage: 1, main: 'orbit' });
  R.starterFirst = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    gs.weapons.owned.get('orbit').level = 5;
    window.__awaken('ice.offense');
    window.__add('tornado');
    return { specs: window.__specs() };
  });

  // ---- E 闯关已有专精（副冰凝霜），主风风守 ----
  await start({ stage: 1, main: 'tornado' });
  R.stageSpec = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game'), u = gs.upgrades;
    window.__add('orbit');
    const out = []; u.specChoices(out);
    const c = out.find((x) => x.id === 'orbit' && !x.spec.active);
    const ok = u.applySpec(c);
    gs.weapons.owned.get('tornado').level = 5;
    const r = { specOk: ok, specs: u.capStatus().specs.join('/') };
    r.applied = window.__awaken('wind.defense');
    r.active = gs.actives.cfg && gs.actives.cfg.name;
    return r;
  });

  // ---- F 无尽第二专精 ----
  await start({ stage: 1, main: 'tornado', endless: 'solo' });
  R.endless = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game'), u = gs.upgrades;
    gs.weapons.owned.get('tornado').level = 5;
    const applied = window.__awaken('wind.defense');
    window.__add('orbit'); window.__add('trail');
    const specs = window.__specs();
    const c1 = (() => { const out = []; u.specChoices(out); return out.find((x) => x.id === 'orbit' && !x.spec.active); })();
    const ok1 = c1 && u.applySpec(c1);
    const c2 = (() => { const out = []; u.specChoices(out); return out.find((x) => x.id === 'trail' && !x.spec.active); })();
    const ok2 = c2 && u.applySpec(c2);
    return { applied, specs, ok1, ok2, specCount: u.capStatus().specs.join('/'), active: gs.actives.cfg && gs.actives.cfg.name };
  });

  // ---- G 续局 ----
  await start({ stage: 1, main: 'tornado' });
  R.resume = await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.weapons.owned.get('tornado').level = 5; window.__awaken('wind.defense'); gs.__tip = null; gs.actives.trigger(); window.__step(3); return { cd: +gs.actives.cd.toFixed(2) }; });
  await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); g.weapons.__old = true; g.saveAndQuit(); });
  await page.waitForFunction(() => window.__ES.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); g.openActiveTip = (cfg) => { g.__tip2 = cfg.key; }; window.__ES.scene.getScene('Menu').continueRun(); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && !g.weapons.__old; }, null, { timeout: 20000, polling: 100 });
  R.resume.after = await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.spawner.update = () => {}; gs.bosses.update = () => {}; gs.update(0, 1000 / 30); return { cfg: gs.actives.cfg && gs.actives.cfg.name, cd: +gs.actives.cd.toFixed(2), tip: gs.__tip2 || (gs.activeTip && gs.activeTip.key) || null }; });
  R.resume.after.btn = (await hudBtn()).visible;

  // ---- H 更新前开的局（快照没有 formVer）----
  R.legacy = await page.evaluate(async () => {
    const { snapshot, restore } = await import('./src/systems/run-save.js');
    const gs = window.__ES.scene.getScene('Game');
    const s = snapshot(gs);
    const st = s.weapons.find((x) => x.id === 'tornado');
    st.awaken = 1; st.route = 'wind.defense'; delete st.formVer; delete st.legacy;
    s.active = undefined;
    restore(gs, s);
    const t = gs.weapons.owned.get('tornado');
    const out = []; gs.upgrades.awakenChoice(out);
    const s2 = snapshot(gs);
    return { legacy: !!t.legacyForm, active: !!gs.actives.cfg, sideEvery: t.mod('sideEvery', 0), next: out[0] && out[0].awaken && out[0].awaken.name, keepsLegacy: s2.weapons.find((x) => x.id === 'tornado').legacy === true };
  });
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}

const W = R.wind || {}, I = R.ice || {}, C = R.occupied || {}, D = R.starterFirst || {}, E = R.stageSpec || {}, F = R.endless || {}, G = R.resume || {}, H = R.legacy || {};
A(W.routes && W.routes.join() === 'wind.offense:风暴群,wind.defense:破阵风暴', `主风：觉醒二选一 风暴群 / 破阵风暴（${W.routes}）`);
A(W.applied && W.cfg && W.cfg.name === '破阵风暴' && W.cfg.cd === 5.5 && W.cfg.dur === 1.65 && W.tip === 'tornado.active', `主风一觉：破阵风暴、冷却 5.5、持续 1.65、教学排上（${JSON.stringify(W.cfg)} / ${W.tip}）`);
A(W.btn && W.btn.visible && W.trig && W.galeT > 0 && W.cd === 5.5 && W.pushed > 0, `主风：按钮显示、能放、推开怪（${JSON.stringify({ btn: W.btn, trig: W.trig, galeT: W.galeT, cd: W.cd, pushed: W.pushed })}）`);
A(W.sideEvery === 0 && W.sideGusts === 0, '主风新局：没有自动侧风');
A(W.applied2 && W.cfg2 && W.cfg2.dur === 2 && W.cfg2.cd === 5.5 && W.cdKept && W.trig2 && W.galeT2 === 2, `主风二觉：持续 2 秒、冷却不变、不刷新剩余冷却（${JSON.stringify(W.cfg2)}）`);
A(W.specCardForStarter === false, '起始技能不出专精卡');
A(I.routes && I.routes.join() === 'ice.defense:冰锥环阵,ice.offense:寒潮封界', `主冰：觉醒二选一 冰锥环阵 / 寒潮封界（${I.routes}）`);
A(I.applied && I.cfg && I.cfg.name === '寒潮封界' && I.cfg.cd === 32 && I.trig && I.frozen === 4 && I.lanceEvery === 0 && I.lances === 0, `主冰一觉：寒潮封界冷却 32、冻住、没有裂晶（${JSON.stringify(I)}）`);
A(I.applied2 && I.cd2 === 28 && I.btn && I.btn.visible, `主冰二觉：冷却 28、按钮在（${I.cd2}）`);
A(C.okSpec && (!C.cardRoutes || !C.cardRoutes.includes('wind.defense')) && C.hint && C.hint.includes('主动位已被「寒潮封界」占用'), `副冰占主动：风守不出现、写明被占用（${JSON.stringify(C)}）`);
A(C.forced === false && C.def === true && C.holder === '寒潮封界', '副冰占主动：硬选风守不生效，默认风暴群照常能选');
A(D.specs && D.specs.some((s) => s.id === 'tornado' && !s.active && s.hint.includes('主动位已被「寒潮封界」占用')) && !D.specs.some((s) => s.active), `主冰有寒潮：副风只出自动专精、写明主动位被占（${JSON.stringify(D.specs)}）`);
A(E.specOk && E.specs === '1/1' && E.applied && E.active === '破阵风暴', `闯关已有专精：主风照样拿到破阵（觉醒不占专精名额）（${JSON.stringify(E)}）`);
A(F.applied && F.ok1 && F.ok2 && F.specCount === '2/2' && F.active === '破阵风暴' && !F.specs.some((s) => s.active), `无尽：主风破阵 + 两个自动专精，没有第二个主动（${JSON.stringify({ ok1: F.ok1, ok2: F.ok2, specCount: F.specCount })}）`);
A(G.after && G.after.cfg === '破阵风暴' && Math.abs(G.after.cd - G.cd) < 0.2 && !G.after.tip && G.after.btn, `续局：按钮和剩余冷却接上、不重播教学（${JSON.stringify(G)}）`);
A(H.legacy && !H.active && H.sideEvery === 1.2 && H.next === '开路' && H.keepsLegacy, `旧局续玩：按旧侧风、没有主动、下一档开路、再存还是旧局（${JSON.stringify(H)}）`);
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
