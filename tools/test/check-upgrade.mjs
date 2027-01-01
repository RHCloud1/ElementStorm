// 升级旧档与异常中断（T-134）：先用 v0.1.19 的游戏文件真的玩出一份旧档（从 git 标签取，同一个网址下换文件），再换成现在的版本打开：
//   旧档       金币、晶核、材料、碎片、元素核心、研修、关卡、充值单号、能量、玩了多久，一样都不少、不多；连开两次也不变
//   旧的一局   接着打：时间、等级、技能、本局金币、复活次数、能量都对得上；就算把试验全打开，也不给它补新规则
//   切后台     打到一半切走、页面被系统杀掉：回来从切走那一刻接着打
//   领奖       领之前退出：还能领；领完马上退出：钱在、不能再领
//   结算       通关那一刻页面没了：奖励只有一份，也没有能续的局；倒下时没点就退出：能量只返一次
//   离线       开局不需要任何外部网址
// 断网重连、重复同步、充值只到账一次由 check-cloud 用假服务器测，这里不重复。
// 用法（CI：tools/test/ci.sh）：node check-upgrade.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M08
 * @feature ES-UPGRADE-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends git 标签 v0.1.19, M08/save migrate, M08/run-save, systems/quests, systems/energy
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
import { execSync } from 'node:child_process';
import { readFileSync, existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname } from 'node:path';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const OLD = 'v0.1.19';
const errs = [], R = {};
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const eq = (a, b, msg) => A(JSON.stringify(a) === JSON.stringify(b), `${msg}：旧 ${JSON.stringify(a)}，新 ${JSON.stringify(b)}`);
const dir = mkdtempSync(join(tmpdir(), 'es-old-'));
try { execSync(`git rev-parse -q --verify ${OLD}^{commit}`, { stdio: 'ignore' }); } catch { execSync(`git fetch -q --depth=1 origin refs/tags/${OLD}:refs/tags/${OLD}`); }
execSync(`git -C "$(git rev-parse --show-toplevel)" archive ${OLD} www | tar x -C "${dir}"`, { shell: '/bin/bash' });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.woff2': 'font/woff2' };

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 360, height: 640 } });
const page = await ctx.newPage();
const outside = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
page.on('request', (r) => { if (/^https?:/.test(r.url()) && !r.url().startsWith(url)) outside.push(r.url()); });
const oldFiles = async (route) => { const p = decodeURIComponent(new URL(route.request().url()).pathname).replace(/\/$/, '/index.html'), f = join(dir, 'www', p); if (!existsSync(f)) return route.fulfill({ status: 404, body: '' }); return route.fulfill({ status: 200, contentType: MIME[extname(f)] || 'application/octet-stream', body: readFileSync(f) }); };
const wait = (fn, arg, ms = 30000) => page.waitForFunction(fn, arg, { timeout: ms, polling: 40 });
const open = async () => {
  await page.goto('about:blank'); await page.goto(url);
  await wait(() => window.__ES?.scene.getScene('Menu')?.homeGroups, null, 60000);
  await page.evaluate(async () => { const f = (n) => import(`./src/systems/${n}.js`); window.__S = (await f('save')).Save; window.__EN = (await f('energy')).Energy; window.__Q = (await f('quests')).Quests; window.__R = (await f('runes')).Runes; window.__snap = (await f('run-save')).snapshot; });
};
const inGame = () => wait(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.run && !g.run.over && g.weapons && g.weapons.owned.size && g.run.time > 0.05; });
// 该一样都不少的东西
const purse = () => page.evaluate(() => {
  const d = window.__S.data, q = d.quests || {};
  return { gold: Math.floor(d.gold), cores: d.cores, coreClears: d.coreClears, unlocked: d.unlocked, best: d.best, study: d.study, breaks: d.studyBreak, shards: d.shards, materials: d.materials, firsts: d.endlessFirsts, soloBest: d.soloBest, characters: d.characters, topups: d.topups, played: Math.floor(d.played),
    runes: d.runes.list.map((r) => [r.id, r.el, r.q, JSON.stringify(r.lines || r.stats || r.mods || null)]), on: d.runes.on, next: d.runes.next, got: q.got, life: q.life, ach: Object.keys(q.ach || {}), energy: Math.floor(window.__EN.value), free: d.energy.free, fx: d.settings.fx };
});
const brief = (g) => ({ time: Math.round(g.time), kills: g.kills, level: g.level, gold: Math.floor(g.gold), revives: g.revives, id: g.id });
const live = () => page.evaluate(() => { const g = window.__ES.scene.getScene('Game'), r = g.run; return { run: { time: r.time, kills: r.kills, level: r.level, gold: r.gold, revives: r.revives, id: r.id }, own: [...g.weapons.owned].map(([k, i]) => k + i.level).sort().join(), passives: [...g.upgrades.passives].map(([k, v]) => k + v).sort().join(), stage: g.stageN, cost: g.reviveCost, trials: r.trials || null, on: { storm: !!(g.storm && g.storm.on), pace: !!g.xp.pace, land: !!(g.land && g.land.on), kin: !!(g.kin && g.kin.on), clear: !!g.combat.clear, fall: !!(g.fall && g.fall.on) }, energy: Math.floor(window.__EN.value) }; });
const press = async (scene, expr) => { const p = await page.evaluate(([k, e]) => { const s = window.__ES.scene.getScene(k), t = new Function('s', `return ${e}`)(s).getWorldTransformMatrix(), c = window.__ES.canvas.getBoundingClientRect(); return { x: c.left + (t.tx * c.width) / 720, y: c.top + (t.ty * c.height) / 1280 }; }, [scene, expr]); await page.mouse.click(p.x, p.y); };
const title = async () => { // 标题页要真的点一下「开始游戏」
  await page.waitForTimeout(500);
  const p = await page.evaluate(() => { const c = window.__ES.canvas.getBoundingClientRect(); return { x: c.left + c.width / 2, y: c.top + (1070 * c.height) / 1280 }; });
  await page.mouse.click(p.x, p.y);
  await wait(() => !window.__ES.scene.getScene('Menu').children.list.some((o) => o.depth >= 8999)); await page.waitForTimeout(500);
};

try {
  // ---------------- 旧版：真的玩出一份 ----------------
  await page.route(url + '**', oldFiles);
  await open();
  R.oldVersion = await page.evaluate(() => ({ js: document.querySelector('script[type=module]').src.split('?')[1], trials: 'trials' in window.__S.data }));
  A(!R.oldVersion.trials, `确实是旧版 ${JSON.stringify(R.oldVersion)}`);
  await page.evaluate(() => {
    const S = window.__S, d = S.data; let n = 7; const rnd = () => (n = (n * 16807) % 2147483647) / 2147483647;
    d.gold = 4321; d.cores = 57; d.unlocked = 4; d.lastStage = 2; d.lastMain = 'flame'; d.soloBest = 512; d.played = 3600;
    for (const [k, stars] of [[1, 3], [2, 2], [3, 1]]) { d.best[k] = { cleared: true, time: 420, kills: 900, stars }; d.coreClears[k] = 3; }
    d.study = { fire: 5, ice: 3, void: 1 }; d.shards = { fire: 12, thunder: 4 }; d.materials = { essence: 30, crystal: 4, heart: 1 }; d.endlessFirsts = { 5: 1766000000000 }; d.characters = ['thunderwalker']; d.topups = { t100: 60, t101: 300 };
    for (let i = 0; i < 6; i++) window.__R.drop(3, ['fire', 'ice', 'void'], rnd);
    window.__R.equip(window.__R.data().list[0].id); d.settings.fx = 'mid';
    window.__Q.data(); window.__Q.add({ kills: 1500, bosses: 6 }); window.__Q.claimAch(window.__Q.achievements()[0].id);
    window.__EN.useFree(2); S.markDirty(); S.flush();
    window.__ES.scene.getScene('Menu').startStage(2, true, 'flame');
  });
  await inGame();
  await page.evaluate(() => {
    const g = window.__ES.scene.getScene('Game'), p = g.player; p.immortal = true; g.openLevelUp = () => {}; g.scene.pause();
    g.weapons.add('laser'); for (let i = 0; i < 2; i++) g.weapons.levelUp('laser'); g.weapons.levelUp('flame'); g.upgrades.passives.set('power', 2);
    for (let i = 0; i < 30 * 25; i++) { g.snapT = 1e9; g.step(0, 1000 / 30); }
    g.run.revives = 1; g.run.gold = 77; g.run.level = 9;
  });
  R.oldRun = await live();
  await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); window.__S.setRun(window.__snap(g), true); window.__S.flush(); });
  R.old = await purse();
  A(R.old.runes.length === 6 && R.old.on.length === 1 && R.old.energy < 100 && R.old.ach.length === 1, `旧档里该有的都有 ${JSON.stringify([R.old.runes.length, R.old.on, R.old.energy, R.old.ach])}`);

  // ---------------- 换成现在的版本 ----------------
  await page.unroute(url + '**');
  outside.length = 0;
  await open();
  A(await page.evaluate(() => 'trials' in window.__S.data && Array.isArray(window.__S.data.trials) && !window.__S.data.trials.length && window.__S.data.trialsBefore === null), '升上来以后试验默认全关');
  const same = async (what) => { const n = await purse(); for (const k of Object.keys(R.old)) if (k !== 'energy') eq(R.old[k], n[k], `${what}：${k}`); A(Math.abs(n.energy - R.old.energy) <= 1, `${what}：能量 ${R.old.energy} → ${n.energy}`); };
  await same('升级');
  await page.evaluate(() => window.__S.flush()); await open(); await same('再开一次');

  // 旧的一局：试验全打开再续
  await page.evaluate(async () => { const { TRIALS } = await import('./src/config/trials.js'); window.__S.data.trials = Object.keys(TRIALS); window.__S.flush(); });
  await title(); await page.screenshot({ path: `${out}/upgrade-home.png` });
  await page.evaluate(() => { window.__ES.scene.getScene('Game').openLevelUp = () => {}; }); // 旧的一局可能还欠一次选卡，一进去就弹出来，下面就等不到开打
  await press('Menu', 's.contBtn'); await inGame();
  await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); g.player.immortal = true; g.openLevelUp = () => {}; });
  R.newRun = await live();
  const a = brief(R.oldRun.run), b = brief(R.newRun.run);
  A(Math.abs(a.time - b.time) <= 4 && b.kills - a.kills <= 30 && b.kills >= a.kills && b.level >= a.level && b.gold >= a.gold && b.gold <= a.gold + 60 && a.revives === b.revives && a.id === b.id, `旧的一局接着打 ${JSON.stringify([a, b])}`);
  A(R.newRun.own === R.oldRun.own && R.newRun.passives === R.oldRun.passives && R.newRun.stage === 2 && R.newRun.cost === R.oldRun.cost && Math.abs(R.newRun.energy - R.oldRun.energy) <= 1, `技能、复活价、能量都对得上 ${JSON.stringify([R.oldRun, R.newRun])}`);
  A(R.newRun.trials === null && Object.values(R.newRun.on).every((v) => !v), `不给旧局补新规则 ${JSON.stringify([R.newRun.trials, R.newRun.on])}`);
  await page.evaluate(() => { window.__S.data.trials = []; });

  // ---------------- 切后台被杀 ----------------
  await page.waitForTimeout(1500);
  // 三种时候切走：正在打、正弹着升级选择、正在选地图事件。读回来时间不倒退，该选的还欠着、卡还是那几张
  const hide = () => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange', { bubbles: true })); };
  const saved = () => page.evaluate(() => { const r = window.__S.run; return r && { time: +r.run.time.toFixed(1), id: r.run.id, stage: r.stage, pending: r.pending || 0, event: (r.encounters && r.encounters.pending) || null }; });
  const cards = () => wait(() => { const s = window.__ES.scene.getScene('LevelUp'); return s && s.sys.isActive() && s.cardLayer && s.cardLayer.length; });
  const names = () => page.evaluate(() => window.__ES.scene.getScene('LevelUp').choices.map((c) => c.id).join());
  const closeCards = () => page.evaluate(() => { const s = window.__ES.scene.getScene('LevelUp'); s.onPick(s.choices.find((c) => c.id === 'leave') || s.choices[0]); });
  const go = async () => { await open(); const r = await saved(); await title(); await press('Menu', 's.contBtn'); return r; };
  const step = (sec, freeze) => page.evaluate(([sec, freeze]) => { const g = window.__ES.scene.getScene('Game'); g.player.immortal = true; g.spawner.update = () => {}; if (freeze) { g.encounters.update = () => {}; g.pickups.update = () => {}; g.xp.pending = 0; } for (let i = 0; i < sec * 30 && g.sys.isActive(); i++) g.step(0, 1000 / 30); return { time: +g.run.time.toFixed(1), id: g.run.id, active: g.sys.isActive() }; }, [sec, freeze]);
  const near = (a, b) => a && b && a.id === b.id && Math.abs(a.time - b.time) <= 0.3;
  // 旧局里可能正欠着选择、弹着提示：先收掉，回到正在打的样子
  R.before = await page.evaluate(() => { const G = window.__ES.scene, g = G.getScene('Game'), up = ['LevelUp', 'ActiveTip', 'Pause'].filter((k) => G.isActive(k)); g.relicPending = 0; g.xp.pending = 0; g.activeTip = null; for (const k of up) G.stop(k); if (g.sys.isPaused()) g.scene.resume(); return up; });
  await inGame();
  R.play = await step(8.5, true); await page.evaluate(hide); R.playBack = await go(); await inGame();
  A(R.play.active && near(R.play, R.playBack) && R.playBack.stage === 2, `正在打的时候切走 ${JSON.stringify([R.play, R.playBack])}`);
  await step(3.3, true);
  R.cards = await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); let open = false; const f = g.openLevelUp.bind(g); g.openLevelUp = (...a) => { open = true; return f(...a); }; g.xp.pending = 1; for (let i = 0; i < 90 && !open; i++) g.step(0, 1000 / 30); return { time: +g.run.time.toFixed(1), id: g.run.id }; });
  await cards(); R.cards.names = await names(); await page.evaluate(hide); R.cardsBack = await go(); await cards(); R.cardsBack.names = await names();
  A(near(R.cards, R.cardsBack) && R.cardsBack.pending === 1 && R.cards.names === R.cardsBack.names, `弹着升级卡切走，回来还是这几张 ${JSON.stringify([R.cards, R.cardsBack])}`);
  await page.screenshot({ path: `${out}/upgrade-cards.png` }); await closeCards(); await inGame();
  await step(3.3, true);
  R.event = await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); g.encounters.pending = 'altar'; for (let i = 0; i < 30 && g.encounters.pending; i++) g.step(0, 1000 / 30); return { time: +g.run.time.toFixed(1), id: g.run.id }; });
  await cards(); R.event.names = await names(); await page.evaluate(hide); R.eventBack = await go(); await cards(); R.eventBack.names = await names();
  A(near(R.event, R.eventBack) && R.eventBack.event === 'altar' && R.event.names === R.eventBack.names, `走进祭坛正在选时切走，回来接着选 ${JSON.stringify([R.event, R.eventBack])}`);
  await closeCards(); await inGame();

  // ---------------- 领奖前后退出 ----------------
  R.quest = await page.evaluate(() => { const Q = window.__Q; Q.add({ kills: 9e4, bosses: 99, clears: 9, fusions: 9, elites: 99, awakens: 9 }); window.__S.flush(); const t = Q.tasks().filter((x) => x.done && !x.got); return { id: t[0] && t[0].id, n: t.length, gold: window.__S.gold }; });
  A(R.quest.id, `有能领的每日任务 ${JSON.stringify(R.quest)}`);
  await open();
  R.claim = await page.evaluate((id) => { const Q = window.__Q, was = window.__S.gold, got = Q.claim(id); return { was, got, now: window.__S.gold }; }, R.quest.id);
  await open();
  R.claimed = await page.evaluate((id) => ({ gold: window.__S.gold, again: window.__Q.claim(id), after: window.__S.gold }), R.quest.id);
  A(R.claim.was === R.quest.gold && R.claim.got > 0 && R.claim.now === R.claim.was + R.claim.got, `领之前退出还能领 ${JSON.stringify([R.quest, R.claim])}`);
  A(R.claimed.gold === R.claim.now && R.claimed.again === 0 && R.claimed.after === R.claimed.gold, `领完马上退出：钱在、不能再领 ${JSON.stringify(R.claimed)}`);

  // ---------------- 结算那一刻没了 ----------------
  const play = async (n) => { await page.evaluate((n) => window.__ES.scene.getScene('Menu').startStage(n, true, 'flame'), n); await inGame(); await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); g.player.immortal = true; g.openLevelUp = () => {}; }); await page.waitForTimeout(300); };
  await play(4);
  R.win = await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'), was = window.__S.gold, cores = window.__S.data.cores; g.run.time = 400; g.run.victory = true; g.step(0, 1000 / 60); return { was, cores, id: g.run.id, reward: g.reward && g.reward.total, given: g.reward && g.reward.cores, now: window.__S.gold, coresNow: window.__S.data.cores }; });
  await open();
  R.won = await page.evaluate(() => ({ gold: window.__S.gold, cores: window.__S.data.cores, run: !!window.__S.run, unlocked: window.__S.data.unlocked, best: !!(window.__S.data.best[4] || {}).cleared }));
  A(R.win.reward > 0 && R.win.now === R.win.was + R.win.reward && R.won.gold === R.win.now && R.won.cores === R.win.cores + R.win.given && !R.won.run && R.won.unlocked === 5 && R.won.best, `通关那一刻退出：奖励一份、没有能续的局 ${JSON.stringify([R.win, R.won])}`);

  await page.evaluate(() => { window.__EN.useFree(4); window.__S.flush(); });
  const e0 = await page.evaluate(() => Math.floor(window.__EN.value));
  await play(4);
  const e1 = await page.evaluate(() => Math.floor(window.__EN.value));
  await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'), p = g.player; g.scene.pause(); p.immortal = false; p.alive = false; g.step(0, 1000 / 60); });
  await open(); await page.waitForTimeout(300);
  const e2 = await page.evaluate(() => Math.floor(window.__EN.value)); await open(); await page.waitForTimeout(300);
  const e3 = await page.evaluate(() => Math.floor(window.__EN.value));
  R.energy = [e0, e1, e2, e3];
  A(e0 - e1 === 10 && e2 - e1 >= 4 && e2 - e1 <= 6 && e3 - e2 <= 1, `倒下没点就退出：能量只返一次 ${JSON.stringify(R.energy)}`);

  A(!outside.length, `不需要任何外部网址 ${JSON.stringify([...new Set(outside)].slice(0, 5))}`);
} catch (e) { errs.push('THROW ' + (e.stack || e)); await page.screenshot({ path: `${out}/upgrade-throw.png` }).catch(() => {}); }
R.errors = errs;
console.log(JSON.stringify(R, null, 1));
await browser.close();
