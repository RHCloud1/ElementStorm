// 元素碎片 + 每图每日免费（ES-FARM-01，config/farm.js、systems/farm.js、systems/energy.js deal）：
//   - 新档：第 1 关免费、不提碎片，「今日材料」锁着；通关后打开
//   - 没通关过的关一直免费；每张图每天第一次通关碎片 ×2 并用掉当天免费（普通和噩梦共用）；之后每次 10 点能量、碎片 ×1；能量不够照样能打、不掉碎片，说明当天只弹一次
//   - 战败 / 放弃不带走碎片、不算用掉免费次数；通关才入账；续战无尽、每日挑战、独立无尽、训练场不掉
//   - 掉落：精英两种元素轮流、中途首领各一份、关底算在通关里；碎片飞到身上 HUD 才加；灾变加成
//   - 换日重置、时钟回拨不多给（回拨着打也只有一次）、跨零点的旧局算昨天的；三星直接领（底数 ×2，一天一次，全部领取）；领过以后手上那局按一倍算；快照续局
//   - 研修：Lv6～15 用自己的碎片，不够不扣
//   截图 farm-home / farm-panel / farm-hud / farm-win / farm-lose / farm-short / farm-study / farm-study-detail / farm-stages.png
// 用法（CI：tools/test/ci.sh）：node check-farm.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M08
 * @feature ES-FARM-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends systems/farm, systems/energy, MenuScene.costOf / showEnergyShort, hub-panels.farmPanel, GameOverScene.lootRow, StudyScene
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [], R = {};
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const DAY = 864e5;

const active = (key) => page.waitForFunction((k) => window.__ES.scene.getScene(k)?.sys.isActive(), key, { timeout: 20000, polling: 100 });
const shot = async (name) => { await page.waitForTimeout(350); await page.screenshot({ path: `${out}/${name}.png` }); };
const menu = async (data = {}) => {
  await page.evaluate((data) => {
    const sc = window.__ES.scene, m = sc.getScene('Menu'), g = sc.getScene('Game');
    m.homeGroups = null; m.cards = null;
    if (g.sys.isActive() || g.sys.isPaused()) { g.settle(); sc.stop('GameOver'); sc.stop('Hud'); g.scene.start('Menu', data); } else sc.getScenes(true)[0].scene.start('Menu', data);
  }, data);
  await page.waitForFunction(() => { const m = window.__ES.scene.getScene('Menu'); return m.sys.isActive() && (m.homeGroups || (m.cards && m.cards.length)); }, null, { timeout: 20000, polling: 100 });
};
// 等一局真的开起来（第一帧已经定下碎片规则），关掉刷怪和弹窗，主角不会死
const playing = async () => {
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && !g.weapons.__old && g.run.energyDone && g.run.time > 0.05; }, null, { timeout: 20000, polling: 50 });
  return page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    gs.spawner.update = () => {}; gs.bosses.update = () => {}; gs.openLevelUp = () => {}; gs.openRelic = () => {};
    gs.weapons.owned.forEach((w) => { w.update = () => {}; });
    gs.player.takeDamage = () => {};
    window.__G = gs;
    return { loot: gs.run.loot ? JSON.parse(JSON.stringify(gs.run.loot)) : null, energy: window.__E.value, stage: gs.stageN };
  });
};
const mark = () => page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); if (g.weapons) g.weapons.__old = true; });
// 从主界面点出战
const go = async (n) => {
  await menu();
  await mark();
  const dlg = await page.evaluate((n) => { const m = window.__ES.scene.getScene('Menu'); m.startStage(n, true); return !!m.energyDialog; }, n);
  return dlg ? null : playing();
};
const win = async () => {
  await page.evaluate(() => { window.__G.run.sweep = true; window.__G.enemies.releaseAll(); });
  await active('GameOver');
  return page.evaluate(() => { const o = window.__ES.scene.getScene('GameOver'); return { loot: window.__G.reward.loot, row: o.lootInfo, shards: { ...window.__S.data.shards }, used: { ...window.__E.daily().used } }; });
};
const lose = async () => {
  await page.evaluate(() => { window.__G.player.alive = false; });
  await active('GameOver');
  return page.evaluate(() => { const o = window.__ES.scene.getScene('GameOver'); return { row: o.lootInfo, shards: { ...window.__S.data.shards }, used: { ...window.__E.daily().used } }; });
};
// 打死 k 只精英 / 一只中途首领
const kill = (k, boss = false) => page.evaluate(({ k, boss }) => {
  const gs = window.__G;
  for (let i = 0; i < k; i++) {
    const e = gs.bosses.makeElite('slime', { x: gs.player.x + 150, y: gs.player.y - 120 }, []);
    gs.combat.damage(e, e.hp + 1, {});
  }
  if (boss) { gs.bosses.schedule = [{ at: 0, id: 'golem' }, { at: 1e6, id: 'golem', final: true }]; const e = gs.enemies.spawn('golem', gs.player.x, gs.player.y - 260, 1); gs.bosses.boss = e; gs.bosses.bossFinal = false; gs.combat.damage(e, e.hp + 1, {}); }
  return { ...gs.run.loot?.got };
}, { k, boss });

try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 30000, polling: 100 });
  await page.evaluate(async () => {
    window.__S = (await import('./src/systems/save.js')).Save; window.__E = (await import('./src/systems/energy.js')).Energy; window.__F = (await import('./src/systems/farm.js')).Farm;
    window.__now = new Date(2026, 11, 24, 12).getTime();
    window.__E.clock = () => window.__now;
    window.__S.data.energy = null; // 从假日期重新记：进页面时已经按真实日期记过一次，真实日期晚于假日期就成了「时间往回拨」
    window.__ES.registry.set('storm-entered', true);
    window.__S.data.gold = 5000;
  });

  // 新档
  await menu();
  R.fresh = await page.evaluate(() => { const m = window.__ES.scene.getScene('Menu'); return { cost: m.costOf(1), intel: m.stageIntel, farm: !!m.sideBtns.farm.dot, panel: (m.sideBtns.farm.emit('pointerdown'), m.sideBtns.farm.emit('pointerup'), !!m.settingsLayer) }; });
  A(R.fresh.cost.label === '免费' && R.fresh.intel === null && !R.fresh.panel, `新档：第 1 关只写免费、今日材料锁着 ${JSON.stringify(R.fresh)}`);

  // 第 2 关第一次打：今天免费 ×2；精英轮流、首领各一份；HUD 等碎片飞到；战败不带走、免费还在
  await page.evaluate(() => { window.__S.record(1, { time: 360, kills: 1, cleared: true, stars: 3 }); window.__E.useFree(1); });
  await menu({ stage: 2 });
  R.home = await page.evaluate(() => { const m = window.__ES.scene.getScene('Menu'); return { cost: m.costOf(2), sub: m.fightBtn.sub.text, intel: m.stageIntel }; });
  await shot('farm-home');
  A(R.home.cost.why === 'free' && /今日免费 · 电水碎片 ×2/.test(R.home.sub) && R.home.intel === 'swarm', `出战按钮写清楚 ${JSON.stringify(R.home)}`);
  let g = await go(2);
  A(g.loot.why === 'free' && g.loot.mul === 2 && g.loot.els.join() === 'thunder,water' && g.energy === 100, `第 2 关今天免费 ${JSON.stringify(g)}`);
  const e1 = await kill(1);
  R.hud0 = await page.evaluate(() => window.__ES.scene.getScene('Hud').shardShown);
  await page.waitForTimeout(150);
  await shot('farm-hud');
  await page.waitForFunction(() => window.__G.shards.pool.size === 0, null, { timeout: 25000, polling: 50 });
  await page.waitForTimeout(80);
  const e3 = await kill(2, true);
  await page.waitForFunction(() => window.__G.shards.pool.size === 0, null, { timeout: 25000, polling: 50 });
  await page.waitForFunction(() => window.__ES.scene.getScene('Hud').shardShown === 'thunder29,water20', null, { timeout: 10000, polling: 50 }).catch(() => {}); // HUD 下一帧才刷新
  R.hud = await page.evaluate(() => window.__ES.scene.getScene('Hud').shardShown);
  // 第 2 关 ×1.1 ×2：精英 4 → 9，首领 5 → 11
  A(e1.thunder === 9 && !e1.water, `第一只精英给电 9 ${JSON.stringify(e1)}`);
  A(e3.thunder === 9 + 9 + 11 && e3.water === 9 + 11, `精英轮流、首领各一份 ${JSON.stringify(e3)}`);
  A(R.hud === 'thunder29,water20', `HUD 数字和掉的一样 ${R.hud}（飞行中 ${R.hud0}）`);
  R.lose = await lose();
  await shot('farm-lose');
  A(!Object.keys(R.lose.shards).length && !R.lose.used[1] && /今天的免费还在/.test(R.lose.row.note), `战败不带走、免费还在 ${JSON.stringify(R.lose)}`);

  // 再打一次：仍然免费 ×2 → 通关入账；再打：扣 10、×1
  g = await go(2);
  A(g.loot.why === 'free' && g.energy === 100, '战败后再打还是免费');
  await kill(2);
  R.win = await win();
  await shot('farm-win');
  // 底数 20 ×1.1 ×2 = 44，加精英各 9
  A(R.win.shards.thunder === 53 && R.win.shards.water === 53 && R.win.used[1] === 1 && R.win.loot.mul === 2 && /×2/.test(R.win.row.note), `通关入账、用掉免费 ${JSON.stringify(R.win)}`);
  g = await go(2);
  A(g.loot.why === 'paid' && g.loot.mul === 1 && g.energy === 90, `第二次扣 10、×1 ${JSON.stringify(g)}`);
  await kill(2, true);
  const w2 = await win();
  A(w2.shards.thunder === 53 + 22 + 4 + 6 && w2.row.note === '', `第二次一倍 ${JSON.stringify(w2)}`);
  // 通关后续战无尽：不再掉
  R.endless = await page.evaluate(() => { const gs = window.__G; gs.startEndless(); return { done: gs.run.loot.done }; });
  await page.waitForFunction(() => !window.__ES.scene.getScene('GameOver').sys.isActive(), null, { timeout: 5000 });
  R.endless.got = await kill(2);
  await page.waitForTimeout(150);
  R.endless.hud = await page.evaluate(() => window.__ES.scene.getScene('Hud').shardRow.visible);
  A(R.endless.done && R.endless.got.thunder === w2.loot.got.thunder - 22 && !R.endless.hud, `续战无尽不掉 ${JSON.stringify(R.endless)}`);
  // 灾变加成（潮涌 1 点 +15%）
  await page.evaluate(() => { window.__S.data.calamity = ['horde']; window.__now += 864e5; });
  g = await go(2);
  const cal = await kill(1);
  A(cal.thunder === Math.round(4 * 1.1 * 1.15 * 2), `灾变加成 ${JSON.stringify(cal)}`);
  await page.evaluate(() => { window.__S.data.calamity = []; });

  // 换日：又免费；回拨：不多给；昨天开的局今天通关 → 算昨天的，今天的还在
  R.days = await page.evaluate(() => {
    const E = window.__E, r = {};
    r.today = E.deal(2).why;
    E.useFree(2); r.after = E.deal(2).why;
    window.__now -= 864e5; r.back = E.deal(2).why; r.backUse = E.useFree(2);
    window.__now += 2 * 864e5; r.next = E.deal(2).why;
    return r;
  });
  A(R.days.today === 'free' && R.days.after === 'paid' && R.days.back === 'paid' && R.days.backUse === false && R.days.next === 'free', `换日、回拨 ${JSON.stringify(R.days)}`);
  // 手机时间往回拨一天再打：今天的免费照样只有一次（以前会被当成昨天开的局，×2 能一直刷）
  await page.evaluate(() => { window.__E.daily(); window.__now -= 864e5; });
  g = await go(2);
  const wb = await win();
  R.back = await page.evaluate(() => { const r = { again: window.__E.deal(2).why }; window.__now += 2 * 864e5; r.next = window.__E.deal(2).why; return r; });
  A(g.loot.why === 'free' && wb.used[1] === 1 && R.back.again === 'paid' && R.back.next === 'free', `回拨后免费只有一次 ${JSON.stringify([g.loot, wb.used, R.back])}`);
  g = await go(2);
  await kill(2);
  const before = await page.evaluate(async () => {
    const { snapshot } = await import('./src/systems/run-save.js');
    window.__snap = JSON.parse(JSON.stringify(snapshot(window.__G)));
    window.__now += 864e5;
    window.__G.weapons.__old = true;
    window.__G.scene.stop('Hud');
    window.__G.scene.start('Game', { resume: window.__snap });
    return { ...window.__S.data.shards };
  });
  g = await playing();
  const w3 = await win();
  A(g.loot.why === 'free' && g.loot.got.thunder === 9 && w3.shards.thunder - before.thunder === 53 && !w3.used[1], `昨天的局今天通关：碎片 ×2，今天的免费还在 ${JSON.stringify([g.loot, w3])}`);

  // 能量不够：弹说明 → 照样开战，不掉；同一天不再弹
  await page.evaluate(() => { const e = window.__E.data(); window.__E.useFree(2); e.value = 4; e.at = window.__now; e.gap = null; });
  const none = await go(2);
  await shot('farm-short');
  R.short = await page.evaluate(() => { const m = window.__ES.scene.getScene('Menu'); return { force: m.energyForceBtn.visible, go: m.energyGoBtn.visible, label: m.costOf(2).label }; });
  A(none === null && R.short.force && !R.short.go && R.short.label === '能量不足 · 不掉碎片', `能量不够先说明 ${JSON.stringify(R.short)}`);
  await page.evaluate(() => { const b = window.__ES.scene.getScene('Menu').energyForceBtn; b.emit('pointerdown'); b.emit('pointerup'); });
  g = await playing();
  const s0 = await page.evaluate(() => ({ ...window.__S.data.shards }));
  const noneGot = await kill(2, true);
  const w4 = await win();
  A(g.loot.why === 'none' && g.loot.mul === 0 && g.energy === 4 && !Object.keys(noneGot).length && w4.shards.thunder === s0.thunder && /不掉/.test(w4.row.note), `照样能打、不扣不掉 ${JSON.stringify([g, w4])}`);
  await mark();
  await page.evaluate(() => window.__G.restartRun());
  g = await playing();
  A(g.loot.why === 'none', '同一天再打不再弹说明');

  // 三星直接领 + 今日材料
  await page.evaluate(() => {
    const S = window.__S, e = window.__E.data();
    window.__now += 864e5; e.value = 60; e.at = window.__now;
    for (let n = 1; n <= 7; n++) S.record(n, { time: 400, kills: 1, cleared: n !== 5, stars: n === 3 ? 2 : n === 5 ? 0 : 3 });
    delete S.data.best[5];
    S.data.unlocked = 8;
    S.data.shards = { fire: 1234 };
  });
  await menu();
  R.panel = await page.evaluate(() => {
    const m = window.__ES.scene.getScene('Menu');
    const dot = !!m.sideBtns.farm.dot && m.sideBtns.farm.dot.visible;
    m.openFarm();
    return { dot, rows: m.farmRows.map((r) => ({ n: r.m.n, els: r.m.els.join('+'), take: r.m.take, go: !!r.go, takeBtn: !!r.take, sub: r.go && r.go.sub.text, intel: r.m.intel })), all: !!m.farmAll };
  });
  await shot('farm-panel');
  A(R.panel.dot && R.panel.all && R.panel.rows.length === 7, `今日材料 ${JSON.stringify(R.panel)}`);
  A(R.panel.rows.map((r) => r.take).join() === '1,2,0,4,0,6,7' && R.panel.rows.every((r) => r.go && r.takeBtn === !!r.take), `三星的能直接领、别的只能去打 ${JSON.stringify(R.panel.rows)}`);
  A(R.panel.rows[2].sub === '今日免费 · ×2' && R.panel.rows[4].els === 'thunder+wind', JSON.stringify(R.panel.rows[2]));
  R.claim = await page.evaluate(() => {
    const m = window.__ES.scene.getScene('Menu'), F = window.__F, r = {};
    const tap = (b) => { b.emit('pointerdown'); b.emit('pointerup'); };
    tap(m.farmRows[0].take);
    r.one = { shards: { ...window.__S.data.shards }, again: F.claim(0), row: [!!m.farmRows[0].take, m.farmRows[0].go.sub.text] };
    r.fight = m.fightBtn.sub.text;
    tap(m.farmAll);
    r.all = { shards: { ...window.__S.data.shards }, left: F.ready(), dot: m.sideBtns.farm.dot.visible, btn: !!m.farmAll };
    r.night = window.__E.deal(8).why;
    m.closeSettings();
    return r;
  });
  const C = R.claim;
  A(C.one.shards.wind === 40 && C.one.shards.poison === 40 && C.one.again === null && !C.one.row[0] && C.one.row[1] === '能量 10', `直接领一份、只能一次 ${JSON.stringify(C.one)}`);
  // 第 2/4/6/7 关：40 ×1.1 / 1.3 / 1.5 / 1.6
  A(C.all.shards.thunder === 44 && C.all.shards.water === 44 + 52 && C.all.shards.poison === 40 + 60 && C.all.shards.void === 64 && !C.all.left && !C.all.dot && !C.all.btn, `全部领取 ${JSON.stringify(C.all)}`);
  A(C.night === 'first', `噩梦草原没通关：免费但不翻倍（今天的已经领了）${C.night}`);
  await shot('farm-home-after');

  // 开局时免费 → 打到一半去领了 → 这一局按一倍
  g = await go(3);
  A(g.loot.why === 'free', JSON.stringify(g));
  await page.evaluate(() => { window.__E.useFree(3); window.__f0 = window.__S.shards('fire'); });
  const w5 = await win();
  A(w5.loot.mul === 1 && w5.loot.got.fire === 24 && w5.shards.fire === 1234 + 60 + 24, `领过以后手上那局按一倍 ${JSON.stringify(w5)}`);

  // 其他模式不掉
  R.modes = {};
  for (const [k, d] of [['solo', { endless: 'solo', main: 'laser' }], ['daily', { daily: '2026-12-25', stage: 1, main: 'laser' }], ['trial', { stage: 2, main: 'laser', trial: true }]]) {
    await mark();
    await page.evaluate((d) => { const s = window.__ES.scene; s.stop('Hud'); s.getScenes(true).find((x) => x.sys.settings.key !== 'Hud').scene.start('Game', d); }, d);
    const m = await playing();
    R.modes[k] = [m.loot, Object.keys(await kill(2)).length, await page.evaluate(() => window.__ES.scene.getScene('Hud').shardRow.visible)];
    A(m.loot === null && R.modes[k][1] === 0 && !R.modes[k][2], `${k} 不掉碎片 ${JSON.stringify(R.modes[k])}`);
  }

  // 关卡页 + 研修
  await menu({ view: 'stages' });
  await page.waitForTimeout(500);
  await shot('farm-stages');
  R.study = await page.evaluate(async () => {
    const S = window.__S, d = S.data;
    d.study = { fire: 5, ice: 10, water: 7 }; d.studyBreak = { fire: 1, ice: 2, water: 1 }; d.shards = { fire: 65, ice: 139, water: 300 }; d.gold = 2000; d.materials = { essence: 99, crystal: 9, heart: 0 };
    const r = { f1: S.studyStep('fire').ok, f2: S.studyStep('fire').reason, i1: S.studyStep('ice').reason };
    d.shards.ice = 140; r.i2 = S.studyStep('ice').ok;
    return { ...r, lv: { ...d.study }, shards: { ...d.shards }, gold: d.gold, mat: { ...d.materials } };
  });
  const U = R.study;
  A(U.f1 && U.f2 === '碎片不够' && U.i1 === '碎片不够' && U.i2 && U.lv.fire === 6 && U.lv.ice === 11 && U.shards.fire === 5 && U.shards.ice === 0 && U.gold === 2000 - 250 - 300 && U.mat.essence === 99 && U.mat.crystal === 9, `研修用碎片、不够不扣 ${JSON.stringify(U)}`);
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').scene.start('Study'); }); // 花括号：start 返回整个场景，别传回来
  await active('Study');
  await shot('farm-study');
  R.detail = await page.evaluate(() => { const s = window.__ES.scene.getScene('Study'); const d = s.select('water'); return { cost: d.cost, sources: d.sources, afford: d.afford, row: s.rows.find((r) => r.el === 'fire').button }; });
  await shot('farm-study-detail');
  A(R.detail.cost[1].key === 'shard' && R.detail.cost[1].need === 90 && R.detail.cost[1].have === 300 && R.detail.afford && R.detail.sources[0].maps.length === 2 && /碎片 75/.test(R.detail.row), `研修详情写碎片和来源 ${JSON.stringify(R.detail)}`);
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); }
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
