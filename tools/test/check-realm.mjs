// 秘境·潮汐神殿和领域传奇（ES-REALM-01，试验 realm）：入口和选目标、固定的怪和首领、退潮、掉落和第 8 次必得、只发一次、续局不重掷、两件传奇的效果、没打开时什么都没有
// 用法（CI：tools/test/ci.sh）：node check-realm.mjs [url] [outDir] → 打印 JSON（errors 为空即通过），截图 realm-*.png
/**
 * @module M12
 * @feature ES-REALM-01.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends M12/ES-REALM-01, config/realms.js, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
// 真的首领和刷怪都要用：把 sandbox 停掉的接回来
const wake = () => page.evaluate(() => { const { T } = window, { g } = T; T.still(); delete g.bosses.update; delete g.spawner.update; T.at = (t) => { g.run.time = t; }; T.says = []; g.onDiscover = (s) => T.says.push(s); g.storm.choose = () => { g.storm.due = false; }; }); // 选领域的弹窗没人点，会一步叠一层
const menu = async (trials, cleared, data) => {
  await page.evaluate(async ({ trials, cleared, data }) => {
    const { Save } = await import('./src/systems/save.js'); Save.data.trials = trials; Save.setRun(null, true); Save.data.unlocked = cleared + 1; Save.data.best = {}; for (let n = 1; n <= cleared; n++) Save.data.best[n] = { cleared: true, time: 600, kills: 1, stars: 1 }; if (data !== undefined) Save.data.realm = data;
    const sc = window.__ES.scene; for (const k of ['Hud', 'Pause', 'LevelUp', 'GameOver', 'Rune']) if (sc.isActive(k) || sc.isPaused(k)) sc.stop(k); const a = sc.getScenes(true)[0] || sc.getScene('Game'); a.scene.start('Menu');
  }, { trials, cleared, data });
  await page.waitForFunction(() => { const s = window.__ES.scene.getScene('Menu'); return s.sys.isActive() && s.sideBtns && s.sideBtns.daily; }, null, { timeout: 20000 });
  await page.waitForTimeout(300);
};
const daily = () => page.evaluate(() => { const s = window.__ES.scene.getScene('Menu'); s.closeSettings(); s.openDaily(); const b = s.realmBtn; return b ? [b.label ? b.label.text : '', b.alpha].join() : null; });
try {
  // ---- 入口 ----
  await menu([], 4); R.off = await daily();
  await menu(['realm'], 2); R.locked = await daily();
  await menu(['realm'], 3, null); R.open = await daily(); await S.shot('realm-daily', 300);
  A(R.off === null && /0\.5$/.test(R.locked) && /1$/.test(R.open), `入口 ${JSON.stringify([R.off, R.locked, R.open])}`);
  R.panel = await page.evaluate(async () => {
    const { Save } = await import('./src/systems/save.js'), { Realm } = await import('./src/systems/realm.js'), s = window.__ES.scene.getScene('Menu'), o = {};
    s.closeSettings(); s.openRealm(); o.cards = Object.keys(s.realmCards).join(); o.aim = Realm.aim('tide'); s.realmCards.eternal.emit('pointerdown', { x: 0, y: 0 }); s.realmCards.eternal.emit('pointerup', { x: 0, y: 0 }); o.tap = Realm.aim('tide'); Realm.setAim('eternal'); o.saved = Save.data.realm.aim; { const { Trials } = await import('./src/systems/trials.js'), tap = () => { s.realmChain.emit('pointerdown', { x: 0, y: 0 }); s.realmChain.emit('pointerup', { x: 0, y: 0 }); }; tap(); o.chain = Trials.picked().includes('chain'); tap(); o.chain += ',' + Trials.picked().includes('chain'); } o.lend = Realm.lend; o.left = Realm.left('eternal'); return o;
  });
  await page.evaluate(() => { const s = window.__ES.scene.getScene('Menu'); s.closeSettings(); s.openRealm(); }); await S.shot('realm-panel', 400);
  A(R.panel.cards === 'hourglass,eternal' && R.panel.aim === 'hourglass' && R.panel.chain === 'true,false' && R.panel.saved === 'eternal' && R.panel.lend && R.panel.left === 8, `面板 ${JSON.stringify(R.panel)}`);
  R.go = await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'), { Energy } = await import('./src/systems/energy.js'), s = window.__ES.scene.getScene('Menu'); window.__e0 = [Energy.data().value, JSON.stringify(Save.data.last || null)]; return s.startRealm('tide'); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g.sys.isActive() && g.run && g.run.time > 0.3; }, null, { timeout: 30000 });
  await page.waitForFunction(() => { const b = window.__ES.scene.getScene('Hud').banner; return b && b.alpha > 0.95; }, null, { timeout: 15000, polling: 50 }).catch(() => {}); await S.shot('realm-banner', 0);
  R.start = await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'), { Energy } = await import('./src/systems/energy.js'), g = window.__ES.scene.getScene('Game'), h = window.__ES.scene.getScene('Hud'); return { realm: g.realm, name: h.stageName.text, legend: g.run.legend, lend: g.run.realm.lend, trials: g.run.trials.join(), energy: Energy.data().value >= window.__e0[0], last: JSON.stringify(Save.data.last || null) === window.__e0[1], dur: g.stage.duration, domain: !!g.storm.domain, enc: g.encounters, loot: g.run.loot || null, intel: g.run.intel || null, revive: g.reviveCost }; });
  { const o = R.start; A(R.go && o.realm === 'tide' && /潮汐神殿/.test(o.name) && o.legend === 'eternal' && o.lend && o.trials === 'realm,domain,golem' && o.energy && o.last && o.dur === 165 && o.domain && o.enc === null && o.loot === null && o.intel === null && o.revive === null, `开局 ${JSON.stringify(o)}`); }
  // ---- 两边来怪、精英、首领、退潮 ----
  const begin = async (extra = {}) => { await S.start(['realm'], { main: 'laser', realm: 'tide', ...extra }); await wake(); };
  await begin();
  R.fight = await page.evaluate(() => {
    const { T } = window, { g, p } = T, Q = g.realmRun, o = { sides: [], n: [] }; g.spawner.update = () => {}; const make = g.enemies.spawn.bind(g.enemies); let list = []; g.enemies.spawn = (...a) => { const e = make(...a); if (e) list.push([a[0], Math.round(a[1] - p.x), Math.round(a[2] - p.y)]); return e; };
    for (const t of [12, 18, 24, 90, 95, 155]) { g.enemies.releaseAll(); Q.k = Q.list.findIndex((x) => x.t >= t); Q.e = 99; T.at(t - 0.02); list = []; T.go(0.05); o.sides.push(list.length ? Math.sign(list[0][1]) * (list.every((x) => Math.sign(x[1]) === Math.sign(list[0][1]) && Math.abs(x[1]) > 360) ? 1 : 0) : 9); o.n.push(list.length); }
    o.spread = Math.max(...list.map((x) => x[2])) - Math.min(...list.map((x) => x[2])); o.says = T.says.filter((s) => /波/.test(s)).length; g.enemies.releaseAll();
    Q.k = 99; Q.e = 0; o.elites = []; for (const t of [40, 62, 98, 118, 138]) { T.at(t - 0.02); T.go(0.05); const e = g.enemies.list.filter((x) => x.elite && !x.dead); o.elites.push(e.length); g.enemies.releaseAll(); }
    o.random = g.bosses.eliteFrom; return o;
  });
  { const o = R.fight; A(o.sides.filter((x) => x === 1).length >= 2 && o.sides.filter((x) => x === -1).length >= 2 && !o.sides.includes(0) && !o.sides.includes(9) && o.n[0] === 13 && o.n[5] === 25 && o.spread > 300 && o.says === 2 && o.elites.join() === '1,1,1,1,1' && o.random === Infinity, `来怪 ${JSON.stringify(o)}`); }
  await begin();
  R.boss = await page.evaluate(() => {
    const { T } = window, { g, p } = T, o = {}; g.spawner.update = () => {}; g.realmRun.k = g.realmRun.e = 99; p.stats.critChance = 0; T.at(164.9); T.go(0.3); const e = g.bosses.boss; o.id = e && e.typeId; o.final = g.bosses.bossFinal; e.hp = e.maxHp = 1e7; e.x = p.x + 300; e.y = p.y;
    const cut = () => { const h = e.hp; g.combat.damage(e, 100, {}); return Math.round(h - e.hp); }; o.before = cut(); let n = 0; while (!(g.bosses.driver && g.bosses.driver.state === 'rest') && n++ < 1500) T.go(1 / 60); T.go(1 / 60); o.low = cut(); o.say = T.says.filter((s) => /退潮/.test(s)).length; let m = 0; while (g.bosses.driver.state === 'rest' && m++ < 600) T.go(1 / 60); T.go(1 / 60); o.long = +(m / 60).toFixed(1); o.after = cut(); return o;
  });
  { const o = R.boss; A(o.id === 'tidejelly' && o.final && o.low === Math.round(o.before * 1.5) && o.after === o.before && o.say === 1 && o.long > 2.6 && o.long < 3.4, `首领退潮 ${JSON.stringify(o)}`); }
  await S.shot('realm-boss', 300);
  // ---- 掉什么 ----
  R.loot = await page.evaluate(async () => {
    const { Save } = await import('./src/systems/save.js'), { Realm } = await import('./src/systems/realm.js'), { Runes } = await import('./src/systems/runes.js'), { legendOf } = await import('./src/config/realms.js'), o = {};
    Save.data.runes = { list: [], on: [], next: 1, seen: 0 }; Save.data.realm = null; let id = 100; const run = (u, v = 0.1, w = 0.9, aim = 'eternal') => ({ id: ++id, realm: { id: 'tide', aim, u, v, w, lend: false } });
    const seq = []; for (let i = 0; i < 8; i++) { const r = Realm.settle(run(0.99)); seq.push(r.legend || `${r.rune.q > 0 && ['water', 'thunder'].includes(r.rune.el) ? r.left : 'bad'}`); } o.seq = seq.join(); o.miss = Realm.left('eternal');
    const one = run(0.01, 0.1); const a = Realm.settle(one); o.other = [a.legend, a.rune.q, a.rune.el, a.rune.lock, a.rune.d, a.left].join(); o.twice = Realm.settle(one); o.clears = Save.data.realm.clears; o.orange = Realm.settle(run(0.01, 0.9, 0.1)).rune.q; o.guard = Runes.guard(a.rune);
    let hit = 0, tar = 0; Save.data.realm = null; const { Rng } = await import('./src/core/rng.js'), { rand } = await import('./src/core/rng.js'); Rng.seed(11); let miss = 0, worst = 0; for (let i = 0; i < 4000; i++) { Save.data.runes.list.length = 0; const r = Realm.settle(run(rand(), rand(), rand())); if (r.legend) hit++; if (r.legend === 'eternal') { tar++; worst = Math.max(worst, miss + 1); miss = 0; } else miss++; }
    o.rate = [+(hit / 4000).toFixed(3), +(4000 / tar).toFixed(2), worst]; o.find = !!legendOf({ d: 'eternal' }) && !legendOf({ d: 'x' }) && !legendOf({}); Save.data.runes = { list: [], on: [], next: 1, seen: 0 }; return o;
  });
  { const o = R.loot; A(o.seq === '7,6,5,4,3,2,1,eternal' && o.miss === 8 && o.other === 'hourglass,4,water,1,hourglass,7' && o.twice === null && o.clears === 9 && o.orange === 5 && o.guard === 'lock' && o.rate[2] === 8 && o.rate[1] > 4.5 && o.rate[1] < 6.5 && o.find, `掉落 ${JSON.stringify(o)}`); }
  // ---- 打输、打赢真的走结算 ----
  const settle = async (won) => { await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); Save.data.runes = { list: [], on: [], next: 1, seen: 0 }; Save.data.realm = { aim: 'eternal', miss: { eternal: 3 }, got: {}, clears: 2, last: 0 }; window.__best = JSON.stringify(Save.data.best); }); await begin(); return page.evaluate(async (won) => { const { T } = window, { g } = T, { Save } = await import('./src/systems/save.js'); T.at(200); g.run.victory = won; g.run.realm.u = won ? 0.01 : 0.01; g.run.realm.v = 0.9; g.scene.resume(); g.endRun(won); g.settle(); await new Promise((ok) => setTimeout(ok, 2600)); const s = window.__ES.scene.getScene('GameOver'), txt = s.children.list.filter((c) => c.text).map((c) => c.text); return { n: Save.data.runes.list.length, d: (Save.data.runes.list[0] || {}).d || null, left: 8 - (Save.data.realm.miss.eternal || 0), clears: Save.data.realm.clears, best: JSON.stringify(Save.data.best) === window.__best, run: !!Save.run, over: s.sys.isActive(), note: txt.find((x) => /永恒刻印/.test(x)) || null, title: txt.find((x) => /秘境/.test(x)) || null }; }, won); };
  R.lose = await settle(false); R.win = await settle(true); await S.shot('realm-win', 500);
  A(R.lose.n === 0 && R.lose.left === 5 && R.lose.clears === 2 && R.lose.best && !R.lose.run && R.lose.over, `打输 ${JSON.stringify(R.lose)}`);
  A(R.win.n === 1 && R.win.d === 'eternal' && R.win.left === 8 && R.win.clears === 3 && R.win.best && !R.win.run && R.win.over && R.win.note && R.win.title, `打赢 ${JSON.stringify(R.win)}`);
  // ---- 续局：掉什么、哪件传奇、来过的队伍都不变 ----
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); Save.data.runes = { list: [{ id: 1, el: 'water', q: 4, l: [['dmg', 2], ['hp', 1]], d: 'hourglass' }], on: [1], next: 2, seen: 1 }; Save.data.realm = { aim: 'eternal', miss: {}, got: {}, clears: 2, last: 0 }; });
  await begin(); const snap = await page.evaluate(() => { const { T } = window, { g } = T; g.spawner.update = () => {}; T.at(70); T.go(0.2); const s = T.snap(); return [s, { realm: JSON.stringify(g.run.realm), legend: g.run.legend, k: g.realmRun.k, e: g.realmRun.e }]; });
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); Save.data.runes.on = []; }); await S.start(['realm'], { resume: snap[0] });
  R.resume = await page.evaluate(() => { const { g } = window.T; return { realm: JSON.stringify(g.run.realm), legend: g.run.legend, k: g.realmRun.k, e: g.realmRun.e, name: g.stage.title }; });
  A(R.resume.realm === snap[1].realm && R.resume.legend === 'hourglass' && snap[1].legend === 'hourglass' && R.resume.k === snap[1].k && R.resume.e === snap[1].e && R.resume.k > 5 && R.resume.name === '潮汐神殿', `续局 ${JSON.stringify([snap[1], R.resume])}`);
  // ---- 两件传奇在主线里的效果；没打开试验就没有 ----
  const legend = async (d, trials) => {
    await page.evaluate(async (d) => { const { Save } = await import('./src/systems/save.js'); Save.data.runes = { list: d ? [{ id: 1, el: 'water', q: 4, l: [['hp', 1]], d }] : [], on: d ? [1] : [], next: 2, seen: 1 }; Save.data.best = { 1: { cleared: true, time: 600, kills: 1, stars: 1 } }; Save.data.unlocked = 5; }, d);
    await S.start(trials, { stage: 3, main: 'laser' });
    return page.evaluate(() => {
      const { T } = window, { g } = T, D = g.storm, o = { legend: g.run.legend || null }; T.still(); D.choose = () => { D.due = false; }; D.due = false; D.times = [1e9, 1e9, 1e9]; T.go(0.3); D.charge = 0; const k = g.run.time; T.go(10); o.rate = +(D.charge / (g.run.time - k)).toFixed(2);
      D.d.main = 'light'; D.d.sub = 'light'; D.d.trait = 'long'; D.d.mode = 1; D.launch('light', 'light', 18, true); o.dur = D.act.dur; const kill = (x = {}) => { const e = T.mob(300, 0); Object.assign(e, { elite: true }, x); const l = D.act.left; g.combat.kill(e); return Math.round(D.act.left - l); };
      o.kills = [kill({ extra: true }), kill({ free: true }), kill({ elite: false }), kill(), kill(), kill(), kill()].join(); o.total = D.act.dur; const s = JSON.parse(JSON.stringify(D.saveState())); o.saved = s.longer; D.finish && D.finish(); D.launch('light', 'light', 18, true); o.again = kill(); o.bad = [D.act.left, D.act.dur].every(Number.isFinite); return o;
    });
  };
  R.none = await legend(null, ['realm', 'domain']); R.hour = await legend('hourglass', ['realm', 'domain']); R.etern = await legend('eternal', ['realm', 'domain']); R.shut = await legend('hourglass', ['domain']);
  A(R.none.legend === null && R.none.dur === 18 && R.none.kills === '0,0,0,0,0,0,0', `没有传奇 ${JSON.stringify(R.none)}`);
  A(R.hour.legend === 'hourglass' && Math.abs(R.hour.rate / R.none.rate - 1.4) < 0.03 && R.hour.dur === 13 && R.hour.kills === '0,0,0,0,0,0,0', `潮汐沙漏 ${JSON.stringify(R.hour)}`);
  A(R.etern.legend === 'eternal' && R.etern.rate === R.none.rate && R.etern.dur === 18 && R.etern.kills === '0,0,0,3,3,3,0' && R.etern.total === 27 && R.etern.saved === 9 && R.etern.again === 3 && R.etern.bad, `永恒刻印 ${JSON.stringify(R.etern)}`);
  A(R.shut.legend === null && R.shut.rate === R.none.rate && R.shut.dur === 18, `没打开试验 ${JSON.stringify(R.shut)}`);
  // 九种领域延长以后照常收场
  R.nine = await page.evaluate(() => { const { T } = window, { g } = T, D = g.storm, { LEGEND } = {}, out = {}; D.legend = { name: 'x', add: 3, cap: 9 }; for (const el of ['fire', 'water', 'wind', 'thunder', 'ice', 'poison', 'void', 'light', 'earth']) { if (D.act) D.finish(); g.enemies.releaseAll(); for (let i = 0; i < 10; i++) T.mob(120 * Math.cos(i), 120 * Math.sin(i)); D.d.main = D.d.sub = el; D.d.trait = 'long'; D.launch(el, el, 6, true); T.go(3); for (let i = 0; i < 3; i++) { const e = T.mob(200, 50); e.elite = true; g.combat.kill(e); } let n = 0; while (D.act && n++ < 1200) T.go(1 / 60); out[el] = [+(n / 60).toFixed(1), g.enemies.list.every((e) => Number.isFinite(e.x) && Number.isFinite(e.hp))].join(); } return out; });
  A(Object.values(R.nine).every((v) => /^(11\.[89]|12(\.[0-2])?),true$/.test(v)), `九种延长 ${JSON.stringify(R.nine)}`);
  // ---- 核心页的样子 ----
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); Save.data.trials = ['realm', 'seal']; Save.data.runes = { list: [{ id: 1, el: 'water', q: 5, l: [['dmg', 2], ['trait', 3], ['hp', 2], ['guard', 1], ['xp', 2]], d: 'eternal', lock: 1 }, { id: 2, el: 'thunder', q: 5, l: [['dmg', 2], ['hp', 2], ['guard', 1], ['xp', 2], ['speed', 2]] }], on: [1, 2], next: 3, seen: 2 }; const sc = window.__ES.scene; for (const k of ['Hud', 'GameOver']) sc.stop(k); sc.getScene('Game').scene.start('Rune', { stage: 1 }); });
  await page.waitForFunction(() => window.__ES.scene.getScene('Rune')?.sys.isActive(), null, { timeout: 15000 }); await page.waitForTimeout(600);
  await page.evaluate(async () => { const { Runes } = await import('./src/systems/runes.js'); const s = window.__ES.scene.getScene('Rune'); s.open(Runes.get(1)); }); await S.shot('realm-rune', 500);
  await menu(['realm', 'week'], 3); await daily(); await S.shot('realm-daily-both', 300);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
