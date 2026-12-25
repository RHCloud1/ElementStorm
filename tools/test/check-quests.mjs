// 每日任务 + 成就（ES-QUEST-01，config/quests.js、systems/quests.js、scenes/quest-panel.js）：
//   1) 规则：同一天任务一样、每天每栏一件；换天重置、往回拨不重置；没做到不能领、领过不能再领；三件领完给核心、记一天
//   2) 计数：一局里击败 / 精英 / 首领 / 反应 / 融合 / 觉醒 / 连杀 / 时间 / 通关记得对，拍快照和结束各调一次也不重复；训练场不记
//   3) 旧档：击败数、首领数用每关最好成绩打底；成就按存档算
//   4) 界面：第 1 关通关前锁着；红点、弹窗、领取、翻页、全部领取；文字不出框、互不重叠
//   截图 quest-home / quest-panel / quest-panel2 / quest-lock.png
// 用法（CI：tools/test/ci.sh）：node check-quests.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M08
 * @feature ES-QUEST-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends systems/quests, scenes/quest-panel, scenes/HomeView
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
const shot = async (name) => { await page.waitForTimeout(400); await page.screenshot({ path: `${out}/${name}.png` }); };
const menu = async () => {
  await page.evaluate(() => {
    const sc = window.__ES.scene, m = sc.getScene('Menu'), g = sc.getScene('Game');
    m.homeGroups = null;
    if (g.sys.isActive() || g.sys.isPaused()) { g.settle(); sc.stop('GameOver'); sc.stop('Hud'); g.scene.start('Menu', {}); } else sc.getScenes(true)[0].scene.start('Menu', {});
  });
  await page.waitForFunction(() => { const m = window.__ES.scene.getScene('Menu'); return m.sys.isActive() && m.homeGroups; }, null, { timeout: 20000, polling: 100 });
  await page.waitForTimeout(900); // 进场动画
};
const play = async (data) => {
  await page.evaluate((data) => { const g = window.__ES.scene.getScene('Game'); if (g.weapons) g.weapons.__old = true; window.__ES.scene.getScenes(true).find((s) => s.sys.settings.key !== 'Hud').scene.start('Game', data); }, data);
  if (data.training) { // 训练场一进来先开技能面板、战斗停着：关掉面板再接着
    await page.waitForFunction(() => window.__ES.scene.getScene('Debug')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
    await page.evaluate(() => { window.__ES.scene.stop('Debug'); window.__ES.scene.resume('Game'); });
  }
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && !g.weapons.__old && g.run.energyDone && g.run.time > 0.05; }, null, { timeout: 20000, polling: 100 });
  await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    gs.scene.pause();
    gs.spawner.update = () => {}; gs.bosses.update = () => {}; gs.openLevelUp = () => {}; gs.openRelic = () => {}; gs.openEncounter = () => {};
    gs.weapons.owned.forEach((w) => { w.update = () => {}; });
    gs.player.takeDamage = () => {};
    window.__G = gs;
    window.__step = (n) => { for (let i = 0; i < n; i++) gs.step(0, 1000 / 30); };
  });
};
// 当前弹窗里的字：有没有画到面板外、有没有互相压住
const texts = () => page.evaluate(() => {
  const s = window.__ES.scene.getScene('Menu'), list = [], bad = [];
  const walk = (o) => { if (o.list) o.list.forEach(walk); else if (o.type === 'Text' && o.text.trim() && o.visible) { const b = o.getBounds(); list.push({ t: o.text.replace(/\n/g, '/'), x0: b.x + 3, x1: b.right - 3, y0: b.y + 6, y1: b.bottom - 6 }); } };
  walk(s.settingsLayer);
  for (const a of list) if (a.x0 < 24 || a.x1 > 696) bad.push(`出框 ${a.t}`);
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { const a = list[i], b = list[j]; if (a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1) bad.push(`压住 ${a.t} × ${b.t}`); }
  return bad;
});
const tapBtn = (expr) => page.evaluate((expr) => { const s = window.__ES.scene.getScene('Menu'); const b = expr === 'all' ? s.questAll : (s.questRows.find((r) => `${r.kind}:${r.id}` === expr) || {}).btn; if (!b) return false; b.emit('pointerdown', { id: 1 }); b.emit('pointerup', { id: 1 }); return true; }, expr);
const rows = () => page.evaluate(() => { const s = window.__ES.scene.getScene('Menu'); return { rows: s.questRows.map((r) => `${r.kind}:${r.id}${r.btn ? '!' : ''}`), all: !!s.questAll, page: s.questPage, gold: s.wallet.goldText.text, dot: !!(s.sideBtns.quest.dot && s.sideBtns.quest.dot.visible) }; });

try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 30000, polling: 100 });
  await page.evaluate(async () => {
    window.__S = (await import('./src/systems/save.js')).Save;
    window.__Q = (await import('./src/systems/quests.js')).Quests;
    window.__C = await import('./src/config/quests.js');
    const { Energy } = await import('./src/systems/energy.js');
    window.__day = (d) => { window.__now = new Date(2026, 11, d, 12).getTime(); };
    window.__day(26);
    Energy.clock = () => window.__now;
    // 没有首次提示挡着
    window.__S.data.tips = window.__S.data.tips || {};
  });

  // ---- 新档锁着 ----
  await menu();
  R.lock = await page.evaluate(() => { const s = window.__ES.scene.getScene('Menu'); s.sideBtns.quest.emit('pointerdown', { id: 1 }); s.sideBtns.quest.emit('pointerup', { id: 1 }); return { panel: !!s.settingsLayer, toast: s.toastT && s.toastT.text, ready: window.__Q.ready() }; });
  A(!R.lock.panel && /通关第 1 关后开放/.test(R.lock.toast || '') && R.lock.ready === 0, `新档锁着 ${JSON.stringify(R.lock)}`);
  await shot('quest-lock');

  // ---- 1) 规则 ----
  R.rules = await page.evaluate(() => {
    const Q = window.__Q, C = window.__C, S = window.__S, r = {}, seen = [new Set(), new Set(), new Set()];
    for (let i = 1; i <= 60; i++) { const k = `2027-0${1 + Math.floor((i - 1) / 28)}-${String(1 + ((i - 1) % 28)).padStart(2, '0')}`, a = Q.tasksOf(k), b = Q.tasksOf(k); if (a.map((t) => t.id).join() !== b.map((t) => t.id).join()) r.unstable = k; a.forEach((t, j) => { if (!C.DAILY_QUEST.pools[j].includes(t)) r.wrongPool = k; seen[j].add(t.id); }); }
    r.kinds = seen.map((s) => s.size);
    r.ids = new Set([...C.DAILY_QUEST.pools.flat().map((t) => t.id), ...C.ACHIEVEMENTS.map((a) => a.id)]).size === C.DAILY_QUEST.pools.flat().length + C.ACHIEVEMENTS.length;
    // 旧档：没有 quests → 用最好成绩打底
    S.data.best = { 1: { cleared: true, kills: 3000, time: 300, stars: 3 }, 2: { cleared: true, kills: 4200, time: 360, stars: 2 }, 3: { cleared: false, kills: 900, time: 200 } };
    S.data.unlocked = 3; S.data.quests = null; S.data.gold = 0;
    r.life = { ...Q.data().life };
    const f = Q.facts();
    r.facts = [f.cleared, f.nightmare, f.stars, f.kills, f.bosses];
    const t = Q.tasks()[1];
    r.no = [Q.claim(t.id), Q.claim('nope'), Q.claimBonus(), Q.claimAch('clear7')];
    Q.add({ [t.key]: t.need - 1 }); r.almost = Q.claim(t.id);
    Q.add({ [t.key]: 1 }); r.yes = [Q.claim(t.id), Q.claim(t.id), S.data.gold];
    for (const x of Q.tasks()) Q.add({ [x.key]: x.need });
    r.bonusEarly = Q.claimBonus();
    for (const x of Q.tasks()) Q.claim(x.id);
    const n0 = (S.data.runes.list || []).length;
    const b = Q.claimBonus(); r.bonus = [b && b.length, S.data.runes.list.length - n0, Q.claimBonus(), Q.data().days, S.data.gold];
    // 取最大的计数不累加
    Q.add({ streak: 120 }); Q.add({ streak: 90 }); r.streak = [Q.data().n.streak >= 120, Q.data().life.streak];
    window.__day(25); r.back = [Q.data().day, Q.tasks().every((x) => x.got)];
    window.__day(27); r.next = [Q.data().day, Q.tasks().some((x) => x.got || x.now), Q.data().days, Q.data().life.kills >= 7200];
    return r;
  });
  const U = R.rules;
  A(!U.unstable && !U.wrongPool && U.kinds.every((n) => n === 3) && U.ids, `每天三件、都抽得到、id 不重 ${JSON.stringify([U.unstable, U.wrongPool, U.kinds, U.ids])}`);
  A(U.life.kills === 8100 && U.life.bosses === 2 && U.facts.join() === '2,0,5,8100,2', `旧档打底 ${JSON.stringify([U.life, U.facts])}`);
  A(U.no.every((x) => !x) && U.almost === 0 && U.yes[0] === 60 && U.yes[1] === 0 && U.yes[2] === 60, `没做到 / 领过不能领 ${JSON.stringify([U.no, U.almost, U.yes])}`);
  A(U.bonusEarly === null && U.bonus[0] === 1 && U.bonus[1] === 1 && U.bonus[2] === null && U.bonus[3] === 1 && U.bonus[4] === 180, `三件领完给一枚核心 ${JSON.stringify([U.bonusEarly, U.bonus])}`);
  A(U.streak[0] && U.streak[1] >= 120 && U.back[0] === '2026-12-26' && U.back[1] && U.next[0] === '2026-12-27' && !U.next[1] && U.next[2] === 1 && U.next[3], `换天 / 回拨 / 连杀取最大 ${JSON.stringify([U.streak, U.back, U.next])}`);

  // ---- 2) 计数 ----
  await page.evaluate(() => { window.__S.data.quests = null; });
  await play({ stage: 2, main: 'laser' });
  R.count = await page.evaluate(async () => {
    const Q = window.__Q, gs = window.__G, r = {}, S = window.__S;
    const base = { ...Q.data().life };
    const said = []; gs.onDiscover = (t) => said.push(t);
    const put = (o = {}) => { const e = gs.enemies.spawn('slime', gs.player.x + 200, gs.player.y, 1); Object.assign(e, o); return e; };
    for (let i = 0; i < 30; i++) gs.combat.kill(put(), null);
    gs.combat.kill(put({ elite: true }), null);
    window.__step(1);
    gs.bus.emit('reaction', { e: put(), id: 'steam', name: 'x', src: null });
    gs.upgrades.note('fusion', '测试融合'); gs.upgrades.note('spec', '觉醒 测试'); gs.upgrades.note('weapon', '学新的');
    window.__step(60);
    gs.quests.flush(); gs.quests.flush();
    const a = Q.data();
    r.n = { kills: a.n.kills, elites: a.n.elites, reacts: a.n.reacts >= 1, fuse: a.n.fuse, awake: a.n.awake, streak: a.n.streak, time: a.n.time > 1.9 && a.n.time < 2.4 };
    r.life = a.life.kills - base.kills;
    // 做完的提示只说一次
    const todo = Q.tasks().find((t) => !t.done && t.key !== 'time');
    gs.quests.up(todo.key, todo.need); window.__step(40); window.__step(40);
    r.said = said.filter((x) => x === `每日任务完成：${todo.text}`).length;
    gs.endRun(true);
    r.clears = Q.data().n.clears;
    gs.quests.flush(); gs.settle();
    r.again = Q.data().n.clears;
    r.kills = Q.data().n.kills;
    return r;
  });
  const N = R.count;
  A(N.n.kills === 31 && N.n.elites === 1 && N.n.reacts && N.n.fuse === 1 && N.n.awake === 1 && N.n.streak === 31 && N.n.time && N.life === 31, `一局的计数 ${JSON.stringify(N)}`);
  A(N.said === 1 && N.clears === 1 && N.again === 1, `完成提示一次、通关记一次 ${JSON.stringify(N)}`);
  await menu();
  await play({ stage: 2, main: 'laser', training: true });
  R.train = await page.evaluate(() => { const a = JSON.stringify(window.__S.data.quests); for (let i = 0; i < 5; i++) window.__G.combat.kill(window.__G.enemies.spawn('slime', 300, 0, 1), null); window.__step(30); return { tracker: window.__G.quests, same: a === JSON.stringify(window.__S.data.quests) }; });
  A(R.train.tracker === null && R.train.same, `训练场不记 ${JSON.stringify(R.train)}`);
  await page.evaluate(() => { const sc = window.__ES.scene; sc.stop('Hud'); window.__G.scene.start('Menu', {}); });

  // ---- 4) 界面 ----
  await page.evaluate(() => {
    const S = window.__S, Q = window.__Q;
    S.data.quests = null; S.data.gold = 500; S.data.soloBest = 700; S.data.study = { fire: 10 };
    window.__day(28);
    const [a, b] = Q.tasks();
    Q.add({ [a.key]: a.need, [b.key]: Math.floor(b.need / 3), kills: 5200, streak: 700 });
  });
  await menu();
  await shot('quest-home');
  R.home = await page.evaluate(() => { const s = window.__ES.scene.getScene('Menu'), y = Object.values(s.sideBtns).filter((b) => b.x < 100).map((b) => b.y).sort((a, b) => a - b); return { dot: !!s.sideBtns.quest.dot, left: y, ready: window.__Q.ready() }; });
  A(R.home.dot && R.home.left.length === 5 && R.home.left.every((y, i) => !i || y - R.home.left[i - 1] >= 118) && R.home.ready > 2, `主界面按钮和红点 ${JSON.stringify(R.home)}`);
  await page.evaluate(() => { const b = window.__ES.scene.getScene('Menu').sideBtns.quest; b.emit('pointerdown', { id: 1 }); b.emit('pointerup', { id: 1 }); });
  R.open = await rows();
  R.text1 = await texts();
  await shot('quest-panel');
  A(R.open.rows.length === 9 && R.open.rows[0].endsWith('!') && !R.open.rows[1].endsWith('!') && !R.open.rows[3].endsWith('!') && R.open.rows[4].endsWith('!') && R.open.all, `打开的样子 ${JSON.stringify(R.open)}`);
  const first = R.open.rows[0].slice(0, -1), ach = R.open.rows[4].slice(0, -1);
  A(await tapBtn(first), '点得到第一件');
  R.took = await rows();
  A(!R.took.rows[0].endsWith('!') && R.took.gold === '560', `领一件 +60、钱包跟着变 ${JSON.stringify(R.took)}`);
  await tapBtn(ach);
  R.ach = await rows();
  A(!R.ach.rows.includes(ach + '!') && Number(R.ach.gold) > 560, `领一个成就 ${JSON.stringify(R.ach)}`);
  R.pages = await page.evaluate(() => { const s = window.__ES.scene.getScene('Menu'), seen = []; for (let i = 0; i < 4; i++) { s.questTurn(1); seen.push(...s.questRows.filter((r) => r.kind === 'ach').map((r) => r.id)); } return { n: new Set(seen).size, all: window.__C.ACHIEVEMENTS.length, at: s.questPage }; });
  A(R.pages.n === R.pages.all && R.pages.at === 0, `翻一圈看得到全部成就 ${JSON.stringify(R.pages)}`);
  for (let i = 0; i < 4; i++) { const bad = await texts(); if (bad.length) R.text1.push(...bad); await page.evaluate(() => window.__ES.scene.getScene('Menu').questTurn(1)); }
  A(R.text1.length === 0, `文字 ${R.text1.slice(0, 6).join('；')}`);
  await page.evaluate(() => window.__ES.scene.getScene('Menu').questTurn(1));
  A(await tapBtn('all'), '点得到全部领取');
  R.after = await rows();
  await shot('quest-panel2');
  A(!R.after.all && !R.after.dot && !R.after.rows.some((r) => r.endsWith('!')) && R.after.page === 1, `全部领取之后没有能领的、红点没了、还在第 2 页 ${JSON.stringify(R.after)}`);
  R.back = await page.evaluate(() => { const s = window.__ES.scene.getScene('Menu'); const r = s.back(); return [r, !!s.settingsLayer]; });
  A(R.back[0] && !R.back[1], '返回键关掉弹窗');
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); }
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
