// 每周风暴（ES-WEEK-01，试验 week）：周一换题、同一周哪天都一样；成绩怎么比；分享码来回、抄错、别的周、别的版本；称号按通关周数；
// 开局不带核心 / 天赋 / 研修，规则生效，续局不变；结算不写主线、不给金币；入口默认没有；面板能打开、填码、戴称号。
// 用法（CI：tools/test/ci.sh）：node check-weekly.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M12
 * @feature ES-WEEK-01.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码；种子固定
 * @depends M12/ES-WEEK-01, tools/test/lib/sandbox.js
 * @verify tools/test/check-weekly.mjs
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
const menu = async () => {
  await page.evaluate(() => { const sm = window.__ES.scene; for (const k of ['LevelUp', 'GameOver', 'Hud', 'Pause', 'Game']) if (sm.isActive(k) || sm.isPaused(k)) sm.stop(k); sm.start('Menu'); });
  await page.waitForFunction(() => window.__ES.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  await page.waitForTimeout(200);
};
try {
  // ---- 题、成绩、分享码、称号：直接调 ----
  R.rules = await page.evaluate(async () => {
    const { Weekly, rate } = await import('./src/systems/weekly.js'), { WEEKLY, WEEK_RULES } = await import('./src/config/weekly.js'), { Save } = await import('./src/systems/save.js'), o = {};
    const at = (y, m, d, h = 9) => new Date(y, m - 1, d, h).getTime();
    o.keys = [at(2026, 12, 28, 0), at(2026, 12, 31), at(2027, 1, 3, 23), at(2027, 1, 4, 0)].map((t) => Weekly.key(t)).join();
    o.left = [at(2026, 12, 28), at(2027, 1, 3)].map((t) => Weekly.left(t)).join();
    o.no = Weekly.no('W2027-01-04') - Weekly.no('W2026-12-28');
    const list = Array.from({ length: 60 }, (_, i) => Weekly.of(Weekly.key(at(2027, 1, 4) + i * 7 * 864e5)));
    o.same = JSON.stringify(Weekly.of('W2026-12-28')) === JSON.stringify(Weekly.of('W2026-12-28'));
    o.spread = [new Set(list.map((w) => w.stage)).size === WEEKLY.stages.length, new Set(list.map((w) => w.main)).size >= 7, new Set(list.map((w) => w.rule.id)).size === WEEK_RULES.length, new Set(list.map((w) => w.calamity[0])).size === 5, new Set(list.map((w) => w.seed)).size === 60].join();
    const r = (cleared, kills, time) => ({ cleared, kills, time });
    o.rate = [rate(r(true, 10, 400), r(false, 9000, 400)) > 0, rate(r(true, 2000, 400), r(true, 1999, 300)) > 0, rate(r(true, 2000, 390), r(true, 2000, 400)) > 0].join();
    // 分享码
    const key = Weekly.key(), me = r(true, 2310, 398), code = Weekly.code(key, me), next = Weekly.code('W2099-01-05', me), old = Weekly.code('W2026-12-21' < key ? 'W2026-12-21' : 'W2026-12-14', me);
    Save.data.weekly = null;
    o.code = code; o.form = /^ES-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/.test(code);
    const back = Weekly.read(`我打的 ${code.toLowerCase()} 来比`); o.back = back && back.cleared && back.kills === 2310 && back.time === 398 && back.week === Weekly.no(key);
    o.bad = [code.slice(0, -1) + (code.endsWith('A') ? 'B' : 'A'), 'ES-1234', '', null].map((t) => Weekly.addPal(key, t).ok).join();
    o.why = [next, old, Weekly.code(key, me, 'other')].map((t) => Weekly.addPal(key, t).message);
    o.none = Save.data.weekly.pals.length;
    o.add = [Weekly.addPal(key, code).message, Weekly.addPal(key, code).ok, Save.data.weekly.pals.length].join();
    // 结算：好的留下，差的不盖；通关周数一周一次；旧周、将来的周不算；换版本成绩重来、周数留着
    const run = (victory, kills, time) => ({ victory, kills, time }), go = (k, x, now = key) => Weekly.settle(k, x, now);
    const a = go(key, run(false, 900, 200)); const b = go(key, run(true, 800, 390)), c = go(key, run(true, 700, 380)), d = Save.data.weekly;
    o.settle = [a.better, b.better, c.better, d.best.kills, d.wins, d.plays, b.title, c.title === undefined, a.gold + b.gold].join();
    go('W2026-01-05', run(true, 5000, 300)); go('W2099-01-05', run(true, 5000, 300)); o.guard = [d.best.kills, d.wins, d.key === key].join();
    o.wear = [Weekly.title(), Weekly.wear(true), Weekly.title()].join(); Save.data.trials = ['week']; o.shown = Weekly.title();
    d.ver = 'old'; const e = Weekly.record(key); o.ver = [e.best === null, e.pals.length, e.wins, e.worn].join();
    d.wins = 3; o.t4 = [Weekly.titleOf(), (d.wins = 4, Weekly.titleOf()), (d.wins = 30, Weekly.titleOf())].join();
    Save.data.weekly = null; Save.data.trials = []; return o;
  });
  { const r = R.rules;
    A(r.keys === 'W2026-12-28,W2026-12-28,W2026-12-28,W2027-01-04' && r.left === '7,1' && r.no === 1 && r.same && r.spread === 'true,true,true,true,true' && r.rate === 'true,true,true', `周、题、比成绩 ${JSON.stringify(r)}`);
    A(r.form && r.back && r.bad === 'false,false,false,false' && /还没开始/.test(r.why[0]) && /以前那一周/.test(r.why[1]) && /版本不一样/.test(r.why[2]) && r.none === 0 && r.add === '记下了，去打一局比比,true,1', `分享码 ${JSON.stringify(r)}`);
    A(r.settle === 'true,true,false,800,1,3,追风客,true,0' && r.guard === '800,1,true' && r.wear === ',true,' && r.shown === '追风客' && r.ver === 'true,0,1,true' && r.t4 === '追风客,乘风客,御风客', `结算和称号 ${JSON.stringify(r)}`); }

  // ---- 五条规则都落得下去；不带养成；续局一样 ----
  R.runs = {};
  const prep = () => page.evaluate(async () => {
    const { Save } = await import('./src/systems/save.js'), { TALENT_LINES } = await import('./src/config/talents.js');
    Save.data.study = { fire: 15, wind: 15, earth: 15, thunder: 15, light: 15, void: 15, ice: 15, water: 15, poison: 15 };
    window.__weekKeys = window.__weekKeys || {}; return TALENT_LINES.length;
  });
  await prep();
  const keys = await page.evaluate(async () => { const { Weekly } = await import('./src/systems/weekly.js'), { WEEK_RULES } = await import('./src/config/weekly.js'), o = {}; for (let i = 0; i < 300 && Object.keys(o).length < WEEK_RULES.length; i++) { const k = Weekly.key(new Date(2027, 0, 4, 9).getTime() + i * 7 * 864e5), w = Weekly.of(k); o[w.rule.id] = o[w.rule.id] || k; } return o; });
  A(Object.keys(keys).length === 5, `五条规则都抽得到 ${JSON.stringify(keys)}`);
  for (const [id, key] of Object.entries(keys)) {
    await S.start([], { daily: key });
    R.runs[id] = await page.evaluate(async (key) => {
      const { T } = window, { g } = T, { Weekly } = await import('./src/systems/weekly.js'), { studyBonus } = await import('./src/config/study.js'), { Save } = await import('./src/systems/save.js'), w = Weekly.of(key), o = {};
      o.set = g.stageN === w.stage && g.mainWeapon === w.main && g.run.seed === w.seed && g.calamity.ids.join() === w.calamity.join() && g.run.daily === key;
      o.trials = g.run.trials.join(); o.plain = [g.character.id, !g.talentInfo, !(g.run.runes || []).length, studyBonus(Save, ['fire']), g.reviveCost, !!g.run.energyCost].join();
      T.still(); const m = T.mob(200, 0); T.go(0.1); o.wet = m.wet > 0; o.charge = g.storm.gainMul || 1; o.elites = g.bosses.moreElites || 0; o.relics = g.relics.owned.join(); o.caps = [g.relics.caps && g.relics.caps.fusions, g.relics.caps && g.relics.caps.specs].join();
      if (g.storm.gainMul) { g.storm.state = 'charge'; g.storm.charge = 0; g.storm.gain('elite', 5); o.gain = g.storm.charge; }
      window.__snap = T.snap(); return o;
    }, key);
    await S.start([], { resume: await page.evaluate(() => window.__snap) });
    R.runs[id].back = await page.evaluate(() => { const { T } = window, { g } = T; T.still(); g.enemies.releaseAll(); const m = T.mob(200, 0); T.go(0.1); return [g.daily.key, m.wet > 0, g.storm.gainMul || 1, g.bosses.moreElites || 0, g.relics.owned.join(), g.run.trials.join('+'), g.character.id].join(); });
    const o = R.runs[id];
    A(o.set && o.trials === 'storm,why' && o.plain === 'wanderer,true,true,0,,false', `${id} 开局 ${JSON.stringify(o)}`);
    A(o.wet === (id === 'wet') || id !== 'wet', `${id} 潮湿 ${JSON.stringify(o)}`);
    A(o.charge === (id === 'gale' ? 2 : 1) && o.elites === (id === 'pack' ? 1 : 0) && o.relics === (id === 'feast' || id === 'vow' ? id : '') && (id !== 'gale' || o.gain === 10), `${id} 规则 ${JSON.stringify(o)}`);
    A(o.back === [key, o.wet, o.charge, o.elites, o.relics, 'storm+why', 'wanderer'].join(), `${id} 续局 ${JSON.stringify(o)}`);
  }

  // ---- 结算：不写主线、不给通关金币；结算页写本周最佳和称号；研修在局外照旧 ----
  await page.evaluate(async () => { const { Weekly } = await import('./src/systems/weekly.js'); window.__wk = Weekly.key(); });
  await S.start([], { daily: await page.evaluate(() => window.__wk) });
  await page.waitForFunction(() => window.__ES.scene.getScene('Hud')?.banner, null, { timeout: 20000, polling: 50 });
  R.banner = await page.evaluate(() => { const h = window.__ES.scene.getScene('Hud'); return [h.stageName.text, ...h.stageLines]; });
  await S.shot('week-start', 700);
  R.over = await page.evaluate(async () => { const { T } = window, { g } = T, { Save } = await import('./src/systems/save.js'), best = JSON.stringify(Save.data.best), gold = Save.gold; g.run.time = 398; g.run.kills = 2310; g.run.victory = true; g.scene.resume(); g.endRun(true); return { same: JSON.stringify(Save.data.best) === best, gold: Save.gold - gold, clear: g.reward.clear, wins: Save.data.weekly.wins, best: Save.data.weekly.best }; });
  await page.waitForFunction(() => window.__ES.scene.getScene('GameOver')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  await S.shot('week-over', 600);
  R.over.text = await page.evaluate(() => { const t = [], walk = (l) => { for (const o of l) { if (o.type === 'Text') t.push(o.text); if (o.list) walk(o.list); } }; walk(window.__ES.scene.getScene('GameOver').children.list); return t.filter((x) => /每周|称号|下一关|无尽/.test(x)); });
  A(/^每周风暴 · 第 \d 关$/.test(R.banner[0]) && R.banner.length === 4, `开场横幅 ${JSON.stringify(R.banner)}`);
  A(R.over.same && R.over.gold === 0 && R.over.clear === 0 && R.over.wins === 1 && R.over.best.kills === 2310 && R.over.text.some((x) => x === '每周风暴 · 本周最佳 通关 · 2310 只 · 06:38') && R.over.text.some((x) => /称号「追风客」/.test(x)) && !R.over.text.some((x) => /下一关|无尽/.test(x)), `结算 ${JSON.stringify(R.over)}`);

  // ---- 入口：默认没有；打开以后在每日挑战里 ----
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); Save.data.best[1] = { cleared: true, time: 400, kills: 1 }; Save.data.trials = []; Save.setRun(null, true); });
  await menu();
  R.menu = await page.evaluate(async () => { const m = window.__ES.scene.getScene('Menu'), { studyBonus } = await import('./src/config/study.js'), { Save } = await import('./src/systems/save.js'); m.weekBtn = null; m.openDaily(); const off = !m.weekBtn; m.closeSettings(); Save.data.trials = ['week']; return { off, title: m.heroTitle ? m.heroTitle.text : '', study: studyBonus(Save, ['fire']) > 0 }; });
  await page.waitForTimeout(500);
  await page.evaluate(() => window.__ES.scene.getScene('Menu').openDaily()); await S.shot('week-entry', 500);
  await page.evaluate(() => { const m = window.__ES.scene.getScene('Menu'); m.closeSettings(); }); await page.waitForTimeout(500);
  await page.evaluate(() => window.__ES.scene.getScene('Menu').openWeekly()); await page.waitForTimeout(500);
  R.menu.rows = await page.evaluate(() => window.__ES.scene.getScene('Menu').weekRows.map((r) => r.join('：')));
  // 填好友的码：先填错的，再填对的
  await page.evaluate(() => window.__ES.scene.getScene('Menu').weekPal.emit('pointerdown', { x: 0, y: 0, getDistance: () => 0 }));
  await page.evaluate(async () => { const { TextEntry } = await import('./src/scenes/text-entry.js'); if (!TextEntry.open) window.__ES.scene.getScene('Menu').weekPal.emit('pointerup', { x: 0, y: 0, getDistance: () => 0 }); });
  await page.waitForSelector('#es-entry input', { timeout: 10000 });
  await page.fill('#es-entry input', 'ES-AAAA-BBBB-CCCC'); await page.click('#es-entry .main'); R.menu.wrong = await page.textContent('#es-entry p'); await S.shot('week-code', 200);
  await page.fill('#es-entry input', await page.evaluate(async () => { const { Weekly } = await import('./src/systems/weekly.js'); return Weekly.code(Weekly.key(), { cleared: true, kills: 2500, time: 401 }); })); await page.click('#es-entry .main');
  R.menu.after = await page.evaluate(() => [!document.querySelector('#es-entry'), window.__ES.scene.getScene('Menu').weekRows[5][1]]);
  await page.evaluate(async () => { const { Weekly } = await import('./src/systems/weekly.js'), m = window.__ES.scene.getScene('Menu'); Weekly.wear(true); m.drawTitle(); m.redrawPanel((await import('./src/scenes/hub-panels.js')).weeklyPanel); });
  await S.shot('week-panel', 500);
  R.menu.worn = await page.evaluate(() => { const m = window.__ES.scene.getScene('Menu'); m.closeSettings(); return m.heroTitle && m.heroTitle.text; });
  await S.shot('week-home', 500);
  // 返回键先关填码的表单
  R.menu.esc = await page.evaluate(async () => { const { TextEntry } = await import('./src/scenes/text-entry.js'); TextEntry.ask({ title: 't', hint: '', ok: 'o', go: () => ({ ok: true }) }); const a = TextEntry.open; window.__esBack(); return [a, TextEntry.open].join(); });
  { const m = R.menu; A(m.off && m.title === '' && m.study && m.rows.length === 6 && /2310 只/.test(m.rows[4]) && /没认出来/.test(m.wrong) && m.after[0] && /2500 只.*领先你/.test(m.after[1]) && m.worn === '追风客' && m.esc === 'true,false', `入口和面板 ${JSON.stringify(m)}`); }
  // 从面板开一局
  await page.evaluate(() => window.__ES.scene.getScene('Menu').startWeekly());
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.daily && g.daily.week; }, null, { timeout: 30000, polling: 100 });
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
