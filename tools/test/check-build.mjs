// 路线图 B 局内构筑回归（设计指导 v2 第 20 章）：
//   draft      ES-DRAFT-02  刷新 / 锁定 / 放逐 / 跳过：次数、规则、快照；升级界面工具栏（放逐模式点卡、跳过）
//   relics     ES-RELIC-01  三选一、6 个遗物各自生效、上限、精英宝箱 → 遗物界面、快照
//   resonance  ES-RES-01    共鸣点来源（技能 / 起始 2 点 / 觉醒 +1 / 融合两个元素）、阶数、伤害倍数、HUD
//   report     ES-REPORT-02 每分钟伤害、构筑路径、遗物贡献、共鸣、最高连锁；战报浮层显示
// 用法（CI：tools/test/ci.sh）：node check-build.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M12
 * @feature ES-DRAFT-02.t, ES-RELIC-01.t, ES-RES-01.t, ES-REPORT-02.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends M02/upgrades, M12/relics, M03/resonance, M07/LevelUpScene GameOverScene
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
const gsOk = () => page.waitForFunction(() => window.__ES?.scene.getScene('Game')?.sys.isActive() && window.__ES.scene.getScene('Game').weapons, null, { timeout: 20000 });

try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').startStage(1, true, 'chain'); });
  await gsOk();
  await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    gs.spawner.update = () => {};
    gs.bosses.update = () => {};
    window.__open = gs.openLevelUp.bind(gs);
    gs.openLevelUp = () => {};
    gs.player.stats.maxHp = gs.player.hp = 1e6;
    window.__step = (n) => { for (let i = 0; i < n; i++) { gs.player.hp = Math.max(gs.player.hp, 1000); gs.update(0, 33); } };
  });

  // ---------------- draft ----------------
  report.draft = await page.evaluate(async () => {
    const { Save } = await import('./src/systems/save.js');
    const { snapshot, restore } = await import('./src/systems/run-save.js');
    const gs = window.__ES.scene.getScene('Game');
    const u = gs.upgrades;
    const key = (c) => (c.kind === 'weapon' || c.kind === 'passive' ? `${c.kind}:${c.id}` : null);
    const r = { tools0: { ...u.tools } };
    // 放逐
    let list = u.choices(3);
    const victim = list.find((c) => key(c) && u.canUse('banish', c)); // T-079：已学没满的技能升级卡不能放逐
    const nl = u.banish(victim, list);
    r.banished = key(victim);
    r.banishGone = !nl.some((c) => key(c) === r.banished) && nl.length === list.length;
    let seen = 0;
    for (let i = 0; i < 60; i++) if (u.choices(3).some((c) => key(c) === r.banished)) seen++;
    r.banishSeen = seen;
    // 锁定：锁一张被动，选另一张 → 下一轮一定出现；出现那一轮选完后解除
    list = u.choices(3);
    let L = list.find((c) => c.kind === 'passive');
    if (!L) { const all = u.candidates().filter((c) => c.kind === 'passive' && key(c) !== r.banished); L = all[0]; }
    r.lockOk = u.lock(L);
    r.lockKey = u.lockKey;
    const other = u.candidates().find((c) => c.kind === 'weapon' && key(c) !== key(L) && key(c) !== r.banished);
    u.apply(other);
    const next = u.choices(3);
    r.lockedShown = next.some((c) => key(c) === key(L) && c.lockedCard);
    const afterRefresh = u.refresh();
    r.lockedAfterRefresh = !!afterRefresh && afterRefresh.some((c) => key(c) === key(L));
    u.apply(afterRefresh.find((c) => key(c) !== key(L) && key(c)) || afterRefresh[0]);
    r.lockCleared = u.lockKey === null;
    // 刷新次数用完
    r.refreshLeft = u.tools.refresh;
    u.refresh();
    r.refreshAtZero = u.refresh() === null;
    // 不能锁 / 放逐的卡
    r.noLockHeal = !u.canUse('lock', u.healCard()) && !u.canUse('banish', { kind: 'awaken', id: 'chain' });
    // 跳过
    const g0 = Save.gold, rg0 = gs.run.gold;
    u.apply({ kind: 'skip', id: 'skip' });
    r.skipGold = [Save.gold - g0, gs.run.gold - rg0];
    // 快照
    u.tools.lock = 1;
    u.lock(u.candidates().find((c) => c.kind === 'passive' && key(c) !== r.banished));
    const snap = snapshot(gs);
    const saved = { tools: { ...u.tools }, banned: [...u.banned], lockKey: u.lockKey, hist: u.history.length };
    u.tools.banish = 9; u.banned = new Set(); u.lockKey = null; u.history = [];
    restore(gs, snap);
    r.restored = JSON.stringify(saved) === JSON.stringify({ tools: { ...u.tools }, banned: [...u.banned], lockKey: u.lockKey, hist: u.history.length });
    r.history = u.history.map((h) => h.kind).join(',');
    return r;
  });

  // 升级界面工具栏：放逐模式点一张卡 → 换卡；跳过 → 关闭
  await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    const u = gs.upgrades;
    u.tools.banish = 2; u.tools.refresh = 1; u.tools.lock = 1;
    gs.xp.pending = 1;
    window.__open();
  });
  await page.waitForFunction(() => window.__ES.scene.getScene('LevelUp')?.sys.isActive() && window.__ES.scene.getScene('LevelUp').footButtons, null, { timeout: 30000 });
  await page.waitForFunction(() => { const s = window.__ES.scene.getScene('LevelUp'); return s.time.now - s.openedAt > 450; }, null, { timeout: 20000 }); // 按游戏时间等过防误触延迟
  await page.screenshot({ path: `${out}/build-levelup-tools.png` });
  report.ui = await page.evaluate(async () => {
    const ui = window.__ES.scene.getScene('LevelUp');
    const r = { tools: Object.keys(ui.footButtons), cardsBottom: Math.max(...ui.layout.map((l) => l.card.y + l.card.h)), toolsTop: ui.footButtons.roll.y - ui.footButtons.roll.h / 2 };
    const before = ui.choices.map((c) => c.name);
    // T-081：更多 → 选卡 → 本局排除（T-079：已学没满的升级卡不能排除）
    ui.tool('more');
    r.sheet = ui.sheet && ui.sheet.kind;
    const target = ui.choices.find((c) => (c.kind === 'weapon' || c.kind === 'passive') && ui.draft.canUse('banish', c));
    ui.openManage(target);
    r.manage = ui.sheet && ui.sheet.rows.map((x) => x.name);
    r.done = ui.manage(target, 'banish');
    r.changed = ui.choices.map((c) => c.name).join() !== before.join();
    r.mode = ui.sheet ? ui.sheet.kind : null;
    r.banishLeft = ui.draft.tools.banish;
    r.undo = !!ui.undoState;
    return r;
  });
  await page.waitForFunction(() => { const s = window.__ES.scene.getScene('LevelUp'); return s.time.now - s.openedAt > 450; }, null, { timeout: 20000 });
  await page.screenshot({ path: `${out}/build-levelup-banished.png` });
  await page.evaluate(() => { window.__ES.scene.getScene('LevelUp').tool('skip'); });
  await page.waitForFunction(() => !window.__ES.scene.getScene('LevelUp').sys.isActive() && window.__ES.scene.getScene('Game').sys.isActive(), null, { timeout: 30000 });
  report.ui.pendingAfterSkip = await page.evaluate(() => window.__ES.scene.getScene('Game').xp.pending);

  // ---------------- relics ----------------
  report.relics = await page.evaluate(async () => {
    const { RelicSystem } = await import('./src/systems/relics.js');
    const { PLAYER_BASE } = await import('./src/config/game.js');
    const { MAX_SKILLS } = await import('./src/config/mains.js');
    const gs = window.__ES.scene.getScene('Game');
    const u = gs.upgrades;
    const p = gs.player;
    const mk = (ids) => {
      gs.relics.destroy();
      const r = new RelicSystem({ player: p, weapons: gs.weapons, upgrades: u, combat: gs.combat });
      gs.relics = r;
      for (const id of ids) r.add(id);
      u.recalcPlayer();
      return r;
    };
    const out = {};
    let r = mk([]);
    const offer = r.offer(3);
    out.offer = offer.map((c) => c.kind + ':' + c.id);
    const base = { ...p.stats };
    r = mk(['glass']);
    out.glass = { hp: +(p.stats.maxHp / base.maxHp).toFixed(2), dmg: +(p.stats.damageMul - base.damageMul).toFixed(2) };
    r = mk(['crown']);
    const empty = MAX_SKILLS - u.usedSlots();
    out.crown = { dmg: +(p.stats.damageMul - base.damageMul).toFixed(3), expect: +(0.08 * empty).toFixed(3) };
    u.passives.set('boots', 5);
    r = mk([]);
    const cd0 = p.stats.cooldownMul;
    r = mk(['runner']);
    out.runner = { cdRatio: +(p.stats.cooldownMul / cd0).toFixed(3), speed: +(p.stats.moveSpeed / PLAYER_BASE.moveSpeed).toFixed(2) };
    u.passives.delete('boots');
    // 静止之眼：站 2.5 秒 → +25%；一动就清零
    r = mk(['still']);
    const a0 = p.stats.areaMul;
    window.__step(80);
    const aStill = p.stats.areaMul;
    p.sprite.x += 30; window.__step(1);
    out.still = { gain: +(aStill - a0).toFixed(2), afterMove: +(p.stats.areaMul - a0).toFixed(2) };
    // 永动核心：反应 → 随机技能冷却缩短
    r = mk(['perpetual']);
    const ch = gs.weapons.owned.get('chain');
    for (const w of gs.weapons.owned.values()) { if (w.timer > 0) w.timer = 0; if (w.pulseT > 0) w.pulseT = 0; } // 只留电一个能缩的
    ch.timer = 5;
    const e = gs.enemies.spawn('slime', p.x + 150, p.y, 1e6); e.speed = 0;
    gs.combat.status.wet(e);
    ch.hit(e, 10, p.x, p.y, 0);
    out.perpetual = { timer: +ch.timer.toFixed(2), triggers: r.stats.perpetual.triggers };
    // 元素棱镜：亮起时命中附带另一种元素状态
    r = mk(['prism']);
    r.update(0.01);
    if (r.prismEl === 'thunder') r.prismEl = 'fire'; // 和电技能同元素时不附带，测试换一个
    const e2 = gs.enemies.spawn('slime', p.x - 150, p.y, 1e6); e2.speed = 0;
    ch.hit(e2, 10, p.x, p.y, 0);
    out.prism = { el: r.prismEl, triggers: r.stats.prism.triggers };
    r.update(5); // 关掉的那 6 秒
    out.prism.offEl = r.prismEl;
    // 上限 3、不重复
    r = mk(['glass', 'crown', 'still']);
    out.cap = { addFourth: r.add('runner'), dup: r.add('glass'), offerFull: r.offer(3).length };
    gs.enemies.releaseAll();
    r = mk([]);
    return out;
  });

  // 精英宝箱 → 遗物三选一界面
  await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    gs.pickups.dropChest(gs.player.x, gs.player.y, true);
  });
  await page.waitForFunction(() => window.__ES.scene.getScene('LevelUp')?.sys.isActive(), null, { timeout: 30000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/build-relic-pick.png` });
  report.chest = await page.evaluate(async () => {
    const { snapshot, restore } = await import('./src/systems/run-save.js');
    const ui = window.__ES.scene.getScene('LevelUp');
    const gs = window.__ES.scene.getScene('Game');
    const kinds = ui.choices.map((c) => c.kind);
    const tools = !!ui.footButtons;
    const pick = ui.choices.find((c) => c.kind === 'relic');
    ui.confirm(pick);
    const owned = [...gs.relics.owned];
    const snap = snapshot(gs);
    gs.relics.destroy();
    gs.relics.owned = [];
    restore(gs, snap);
    return { kinds, tools, picked: pick.id, owned, restored: gs.relics.owned.join() === owned.join(), pathHasRelic: gs.upgrades.history.some((h) => h.kind === 'relic') };
  });
  await page.waitForFunction(() => window.__ES.scene.getScene('Game').sys.isActive(), null, { timeout: 30000 });

  // ---------------- resonance ----------------
  report.resonance = await page.evaluate(async () => {
    const { awakenDef, defaultRoute } = await import('./src/config/mains.js');
    const { PAIRS } = await import('./src/config/fusions.js');
    const gs = window.__ES.scene.getScene('Game');
    const w = gs.weapons;
    const R = gs.resonance;
    const out = {};
    for (const inst of [...w.owned.values()]) if (inst.id !== 'chain') { inst.destroy(); w.owned.delete(inst.id); }
    w.consumed.clear();
    R.refresh();
    out.starter = { ...R.tiers };
    w.add('flame');
    R.refresh();
    out.withFlame = { ...R.tiers };
    const ch = w.owned.get('chain');
    ch.level = 5;
    ch.route = ch.route || defaultRoute('chain');
    for (let i = 0; i < 2; i++) ch.awakenWith(awakenDef('chain', ch.route || defaultRoute('chain'), i));
    R.refresh();
    out.awakened = { ...R.tiers };
    out.chainDmg = +ch.resDmg.toFixed(2);
    // 融合：火 + 风 → 两个元素各 1 点，材料被消耗不再算
    w.add('tornado');
    w.owned.get('flame').level = 5;
    w.owned.get('tornado').level = 5;
    const pair = PAIRS.find((p) => p.els.includes('fire') && p.els.includes('wind') && !p.reserved);
    const host = w.owned.get(pair.host) ? pair.host : (pair.host === 'flame' ? 'flame' : 'tornado');
    w.fuse(host, host === 'flame' ? 'tornado' : 'flame', pair);
    R.refresh();
    out.fused = { ...R.tiers };
    out.text = R.tiersText();
    return out;
  });
  // HUD 下一帧才刷共鸣文字（CI 无头帧率低时 400ms 不一定够）：最多等 3 秒
  await page.waitForFunction(() => window.__ES.scene.getScene('Hud').resText.text.includes('电4'), null, { timeout: 3000 }).catch(() => {});
  report.resonance.hud = await page.evaluate(() => window.__ES.scene.getScene('Hud').resText.text);
  if (!report.resonance.hud.includes('电4')) {
    // 诊断：HUD 场景状态、签名，手动跑一帧 update 看是否抛错
    report.resonance.diag = await page.evaluate(() => {
      const h = window.__ES.scene.getScene('Hud');
      const gs = window.__ES.scene.getScene('Game');
      const d = { frame: window.__ES.loop.frame, now: Math.round(performance.now()), active: h.sys.isActive(), paused: h.sys.isPaused(), sleeping: h.sys.isSleeping(), status: h.sys.settings.status, resSig: String(h.resSig), sig: String(gs.resonance && gs.resonance.sig), gameActive: gs.sys.isActive(), scenes: window.__ES.scene.scenes.map((x) => `${x.sys.settings.key}:${x.sys.settings.status}`).join(' ') };
      try { h.update(window.performance.now(), 16); d.manual = 'ok'; } catch (e) { d.manual = String(e.stack || e).slice(0, 600); }
      d.after = h.resText.text;
      return d;
    });
  }

  // ---------------- report ----------------
  report.report = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    const e = gs.enemies.spawn('slime', gs.player.x + 100, gs.player.y, 0.2); e.speed = 0;
    gs.weapons.owned.get('chain').hit(e, 1e4, gs.player.x, gs.player.y, 0);
    const r = gs.battleReport();
    return { perMin: r.perMin, path: r.path.length, relics: r.relics.map((x) => x.name), bestChain: r.bestChain, resonanceText: r.resonanceText };
  });
  await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    gs.scene.pause();
    gs.scene.launch('GameOver', { victory: false, time: 100, kills: 5, level: 3, gold: 1, stage: gs.stage, reward: null, hasNext: false, reviveCost: null, wallet: 0, report: gs.battleReport(), onRestart: () => {}, onMenu: () => {} });
  });
  await page.waitForFunction(() => window.__ES.scene.getScene('GameOver')?.reportButton, null, { timeout: 20000 });
  report.reportUi = await page.evaluate(() => {
    const s = window.__ES.scene.getScene('GameOver');
    s.openReport(window.__ES.scene.getScene('Game').battleReport());
    return { lines: s.reportLines, scale: s.reportScale };
  });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/build-report.png` });
} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}

const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const D = report.draft || {};
A(D.tools0 && D.tools0.refresh === 2 && D.tools0.lock === 1 && D.tools0.banish === 2, 'draft: 每局初始次数（试验值 2 / 1 / 2）');
A(D.banishGone && D.banishSeen === 0, 'draft: 放逐的卡当场换掉、之后 60 次抽卡都不出现');
A(D.lockOk && D.lockedShown && D.lockedAfterRefresh && D.lockCleared, 'draft: 锁定的卡下一轮出现（刷新也保留），出现那轮选完后解除');
A(D.refreshAtZero, 'draft: 刷新次数用完返回 null');
A(D.noLockHeal, 'draft: 药水 / 觉醒卡不能锁定 / 放逐');
A(D.skipGold && D.skipGold[0] === 2 && D.skipGold[1] === 2, 'draft: 跳过给 2 金币（D17）');
A(D.restored, 'draft: 次数 / 放逐名单 / 锁定 / 构筑路径进快照');
const U = report.ui || {};
A(U.tools && U.tools.join() === 'more,roll,skip', 'ui: 底栏 更多 / 换一批 / 跳过');
A(U.cardsBottom <= U.toolsTop, 'ui: 卡片不压底栏');
A(U.sheet === 'more' && U.manage && U.manage.includes('本局排除') && U.done && U.changed && U.mode === null && U.banishLeft === 1 && U.undo, 'ui: 更多 → 本局排除 → 换卡、扣次数、回到手牌、可撤销');
A(U.pendingAfterSkip === 0, 'ui: 跳过消耗这次升级');
const L = report.relics || {};
A(L.offer && L.offer.length === 3 && new Set(L.offer).size === 3 && L.offer.every((x) => x.startsWith('relic:')), 'relics: 三选一不重复');
A(L.glass && L.glass.hp === 0.6 && L.glass.dmg === 0.3, 'relics: 玻璃之心 生命 ×0.6、伤害 +30%');
A(L.crown && L.crown.dmg === L.crown.expect && L.crown.expect > 0, 'relics: 孤独王冠 每个空名额 +8%');
A(L.runner && L.runner.cdRatio < 1 && L.runner.speed > 1, 'relics: 狂奔者之靴 移速加成转冷却缩减');
A(L.still && L.still.gain === 0.15 && L.still.afterMove === 0, 'relics: 静止之眼 站定 +15% 范围、移动清零');
A(L.perpetual && L.perpetual.triggers === 1 && Math.abs(L.perpetual.timer - 4.7) < 0.05, 'relics: 永动核心 反应缩冷却 0.3 秒');
A(L.prism && L.prism.el && L.prism.triggers >= 1 && L.prism.offEl === null, 'relics: 元素棱镜 亮起时附带元素、熄灭后不附带');
A(L.cap && L.cap.addFourth === false && L.cap.dup === false && L.cap.offerFull === 0, 'relics: 最多 3 件、不重复');
const C = report.chest || {};
A(C.kinds && C.kinds.filter((k) => k === 'relic').length === 3 && C.kinds.includes('upgrade') && !C.tools, 'chest: 精英宝箱 = 3 件遗物 + 改为免费升级，没有工具栏');
A(C.owned && C.owned.includes(C.picked) && C.restored && C.pathHasRelic, 'chest: 选中的遗物生效、进快照、进构筑路径');
const S = report.resonance || {};
A(S.starter && S.starter.thunder === 2, 'resonance: 起始元素 2 点 = 2 阶');
A(S.withFlame && S.withFlame.fire === 1, 'resonance: 学一个火技能 = 火 1 阶');
A(S.awakened && S.awakened.thunder === 4 && S.chainDmg === 1.12, 'resonance: 两次觉醒各 +1 → 电 4 阶、伤害 ×1.12');
A(S.fused && S.fused.fire === 1 && S.fused.wind === 1, 'resonance: 融合技两个元素各 1 点，材料不重复算');
A(S.hud && S.hud.includes('电4'), 'resonance: HUD 显示共鸣阶数');
const P = report.report || {};
A(P.perMin && P.perMin.length >= 1 && P.perMin[0] > 0, 'report: 每分钟伤害');
A(P.path > 0, 'report: 构筑路径');
A(typeof P.bestChain === 'number', 'report: 最高连锁');
const RU = report.reportUi || {};
A(RU.lines && RU.lines.includes('构筑分析') && RU.lines.some((l) => l.startsWith('每分钟伤害')) && RU.lines.some((l) => l.startsWith('构筑路径')), 'report: 战报浮层有构筑分析');
report.errors = errs;
console.log(JSON.stringify(report, null, 1));
await browser.close();
