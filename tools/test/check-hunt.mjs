// 定向刷核心（T-125 试验，systems/hunt.js）：
//   off     没打开：不抽随机数、不写存档、结算没有那一行
//   odds    头两次 25%、第三次必得，平均约 2.31 次；不同种子的分布；拆掉多出来的核心能换多少碎片
//   keep    跨图同系累计、换目标不清、过夜不清、普通和噩梦分开、普通掉落不影响、写进云存档再读回来一样
//   run     真打：开局定下目标和运气，续局不重掷，赢了只结一次；战败、换目标、直接领、没能量、训练、无尽都不动次数
//   ui      今日材料里选元素、金边、次数说明；结算页那一行
// 用法（CI：tools/test/ci.sh）：node check-hunt.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M08
 * @feature ES-HUNT-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends systems/hunt.js, systems/farm.js, systems/energy.js, scenes/hub-panels.js, scenes/GameOverScene.js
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
const active = (key) => page.waitForFunction((k) => window.__ES.scene.getScene(k)?.sys.isActive(), key, { timeout: 20000, polling: 100 });
const play = async (data) => {
  await page.evaluate((data) => {
    const sc = window.__ES.scene, g = sc.getScene('Game');
    g.__old = g.run;
    for (const k of ['Hud', 'Pause', 'LevelUp', 'GameOver', 'ActiveTip', 'Debug']) if (sc.isActive(k) || sc.isPaused(k)) sc.stop(k);
    if (sc.isActive('Game') || sc.isPaused('Game')) g.scene.start('Game', data); else sc.getScenes(true)[0].scene.start('Game', data);
  }, data);
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return (g.sys.isActive() || g.sys.isPaused()) && g.run && g.run !== g.__old && g.weapons && (g.run.energyDone || g.sys.isPaused()); }, null, { timeout: 30000, polling: 50 });
  return page.evaluate(() => {
    const g = (window.__G = window.__ES.scene.getScene('Game'));
    g.spawner.update = () => {}; g.bosses.update = () => {}; g.openLevelUp = () => {}; g.openRelic = () => {}; g.player.takeDamage = () => {};
    g.weapons.owned.forEach((w) => { w.update = () => {}; });
    return g.run.loot ? JSON.parse(JSON.stringify(g.run.loot)) : null;
  });
};
const end = async (won) => {
  await page.evaluate((won) => { if (won) { window.__G.run.sweep = true; window.__G.enemies.releaseAll(); } else window.__G.player.alive = false; }, won);
  await active('GameOver');
  return page.evaluate(() => { const o = window.__ES.scene.getScene('GameOver'); return { row: o.lootInfo && o.lootInfo.hunt && { el: o.lootInfo.hunt.el, rune: !!o.lootInfo.hunt.rune, left: o.lootInfo.hunt.left }, hunt: JSON.parse(JSON.stringify(window.__S.data.hunt || null)), cores: window.__R.data().list.length }; });
};
const set = (u) => page.evaluate((u) => { window.__G.run.loot.hunt.u = u; }, u); // 这一局的运气

try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 60000, polling: 100 });
  await page.evaluate(async () => {
    window.__S = (await import('./src/systems/save.js')).Save; window.__E = (await import('./src/systems/energy.js')).Energy; window.__F = (await import('./src/systems/farm.js')).Farm;
    window.__H = (await import('./src/systems/hunt.js')).Hunt; window.__R = (await import('./src/systems/runes.js')).Runes; window.__C = { ...(await import('./src/config/farm.js')), ...(await import('./src/config/runes.js')) };
    window.__now = new Date(2026, 11, 24, 12).getTime(); window.__E.clock = () => window.__now; window.__S.data.energy = null;
    window.__ES.registry.set('storm-entered', true);
    for (let n = 1; n <= 9; n++) window.__S.record(n, { time: 400, kills: 1, cleared: true, stars: 3 });
    window.__S.data.lastMain = 'chain';
  });

  // ---- 关着 ----
  let L = await play({ stage: 2, main: 'chain' });
  const off = await end(true);
  A(L.mul > 0 && !L.hunt && off.row === null && off.hunt === null, `没打开：没有这回事 ${JSON.stringify([L, off])}`);

  // ---- 概率 ----
  R.odds = await page.evaluate(() => {
    const H = window.__H, C = window.__C, d = window.__S.data, keep = JSON.stringify([d.runes, d.shards, d.hunt]);
    let s = 7; const rnd = () => { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return s / 0x80000000; };
    const hits = [0, 0, 0], N = 12000, by = [], tiers = [0, 0, 0, 0, 0]; let wins = 0, run = 0, cores = 0, scrap = 0;
    for (let i = 0; i < N; i++) {
      if (i % 3000 === 0) by.push(0);
      d.runes = { list: [], on: [], next: 1, seen: 0 };
      const r = H.settle({ hunt: { el: 'thunder', u: rnd() } }, 2, rnd);
      wins++; run++;
      if (r.rune) { hits[run - 1]++; run = 0; cores++; by[by.length - 1]++; tiers[r.rune.q - 1]++; scrap += C.TIERS[r.rune.q - 1].scrap; }
    }
    [d.runes, d.shards, d.hunt] = JSON.parse(keep);
    return { avg: +(wins / cores).toFixed(3), hits: hits.map((h) => +(h / cores).toFixed(3)), seeds: by.map((n) => +(3000 / n).toFixed(2)), tiers: tiers.map((t) => +(t / cores).toFixed(3)), scrap: +(scrap / wins).toFixed(1), base: 20 * 1.1 };
  });
  const O = R.odds;
  A(Math.abs(O.avg - 2.3125) < 0.05 && Math.abs(O.hits[0] - 0.25) < 0.02 && Math.abs(O.hits[1] - 0.1875) < 0.02 && Math.abs(O.hits[2] - 0.5625) < 0.02 && O.seeds.every((v) => Math.abs(v - 2.31) < 0.12), `平均 2.31 次，25 / 18.75 / 56.25% ${JSON.stringify(O)}`);

  // 第三次必得的那枚有保底：普通至少绿、噩梦至少蓝；前两次碰运气的照原来的概率（负责人 12-28）
  R.floor = await page.evaluate(() => {
    const H = window.__H, C = window.__C, d = window.__S.data, keep = JSON.stringify([d.runes, d.shards, d.hunt]), o = {};
    let s = 11; const rnd = () => { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return s / 0x80000000; };
    for (const [name, n, had] of [['normal', 2, 2], ['hard', 9, 2], ['luck', 2, 0], ['luckHard', 9, 1]]) {
      const t = [0, 0, 0, 0, 0], k = n > 7 ? 'thunder+' : 'thunder', N = 4000; let lines = true;
      for (let i = 0; i < N; i++) { d.runes = { list: [], on: [], next: 1, seen: 0 }; d.hunt = { el: 'thunder', wins: { [k]: had }, got: {} }; const r = H.settle({ hunt: { el: 'thunder', u: had === 2 ? 0.99 : 0.1 } }, n, rnd); t[r.rune.q - 1]++; if (r.rune.l.length !== C.TIERS[r.rune.q - 1].lines) lines = false; }
      const odds = C.oddsAt(n), all = odds.reduce((a, b) => a + b, 0); o[name] = { t: t.map((x) => +(x / N).toFixed(3)), want: odds.map((x) => +(x / all).toFixed(3)), lines };
    }
    [d.runes, d.shards, d.hunt] = JSON.parse(keep); return o;
  });
  const FL = R.floor, close = (a, b) => Math.abs(a - b) < 0.03;
  A(FL.normal.t[0] === 0 && close(FL.normal.t[1], FL.normal.want[0] + FL.normal.want[1]) && FL.hard.t[0] === 0 && FL.hard.t[1] === 0 && close(FL.hard.t[2], FL.hard.want[0] + FL.hard.want[1] + FL.hard.want[2]) && [2, 3, 4].every((i) => close(FL.normal.t[i], FL.normal.want[i])) && [3, 4].every((i) => close(FL.hard.t[i], FL.hard.want[i])), `必得那枚的保底：低的抬上来，高的机会不变 ${JSON.stringify(FL)}`);
  A(['luck', 'luckHard'].every((k) => FL[k].t.every((v, i) => close(v, FL[k].want[i]))) && Object.values(FL).every((x) => x.lines), `碰运气得到的照原来的概率 ${JSON.stringify(FL)}`);

  // ---- 记在哪 ----
  R.keep = await page.evaluate(() => {
    const H = window.__H, d = window.__S.data, r = {}, lose = (el, n) => H.settle({ hunt: { el, u: 0.9 } }, n);
    delete d.hunt; r.auto = H.el;                                     // 没选过 = 主角元素
    lose('thunder', 2); r.a = lose('thunder', 5).left;                 // 第 2 关、第 5 关都掉电：同一个数
    H.aim('water'); lose('water', 4); r.other = [H.wins('thunder', false), H.wins('water', false)];
    lose('thunder', 9); r.hard = [H.wins('thunder', false), H.wins('thunder', true)]; // 第 9 关 = 噩梦第 2 张图
    window.__now += 864e5; window.__E.daily(); r.day = H.wins('thunder', false);
    window.__R.drop(2, ['thunder']); r.drop = H.wins('thunder', false);
    const back = JSON.parse(JSON.stringify(d.hunt)); d.hunt = back; r.back = [H.el, H.odds('thunder', false), H.odds('thunder', true)];
    const got = H.settle({ hunt: { el: 'thunder', u: 0.99 } }, 5); r.sure = !!got.rune && got.rune.el === 'thunder'; r.after = [H.wins('thunder', false), H.got('thunder', false), H.wins('thunder', true)];
    delete d.hunt;
    return r;
  });
  const K = R.keep;
  A(K.auto === 'thunder' && K.a === 1 && K.other.join() === '2,1' && K.hard.join() === '2,1' && K.day === 2 && K.drop === 2, `跨图同系累计、换目标 / 过夜 / 普通掉落不清、噩梦单独算 ${JSON.stringify(K)}`);
  A(K.back.join() === 'water,1,0.25' && K.sure && K.after.join() === '0,1,1', `存档读回来一样；第三次运气再差也有，只清这一档 ${JSON.stringify(K)}`);

  // ---- 真打 ----
  await page.evaluate(() => { window.__S.data.trials = ['hunt']; window.__H.aim('thunder'); });
  L = await play({ stage: 2, main: 'flame' });
  R.start = L;
  A(L.hunt && L.hunt.el === 'thunder' && L.hunt.u >= 0 && L.hunt.u < 1, `开局定下目标和运气 ${JSON.stringify(L)}`);
  // 打到一半在外面换目标、续局：还是这一局开局定的
  await set(0.9);
  await page.evaluate(async () => { const { snapshot } = await import('./src/systems/run-save.js'); window.__snap = JSON.parse(JSON.stringify(snapshot(window.__G))); window.__H.aim('ice'); });
  await page.evaluate(() => { const g = window.__G; g.__old = g.run; });
  L = await play(await page.evaluate(() => ({ resume: window.__snap })));
  A(L.hunt && L.hunt.el === 'thunder' && L.hunt.u === 0.9, `续局不重掷 ${JSON.stringify(L)}`);
  let e = await end(true);
  R.first = e;
  A(e.row && e.row.el === 'thunder' && !e.row.rune && e.row.left === 2 && e.hunt.wins.thunder === 1, `第一次没掉，写清还要几次 ${JSON.stringify(e)}`);
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}/hunt-miss.png` });
  R.twice = await page.evaluate(() => { const g = window.__G, before = JSON.stringify(window.__S.data.hunt); window.__F.settle(g); return before === JSON.stringify(window.__S.data.hunt); });
  A(R.twice, '同一局再结一次什么都不变');
  // 战败、目标不在这张图、没能量、训练、独立无尽：都不算
  await page.evaluate(() => { window.__H.aim('thunder'); window.__E.data().value = 100; });
  await play({ stage: 2, main: 'flame' }); e = await end(false);
  A(e.hunt.wins.thunder === 1, `战败不加不减 ${JSON.stringify(e)}`);
  L = await play({ stage: 1, main: 'flame' }); A(L && !L.hunt, `这张图不出电 ${JSON.stringify(L)}`);
  await page.evaluate(() => { window.__E.useFree(2); window.__E.data().value = 0; window.__E.data().at = window.__now; });
  L = await play({ stage: 2, main: 'flame' }); e = await end(true);
  A(L.mul === 0 && !L.hunt && e.hunt.wins.thunder === 1 && e.row === null, `没能量的白打不算 ${JSON.stringify([L, e])}`);
  L = await play({ stage: 2, main: 'flame', training: true, trial: true }); A(!L, '训练场没有');
  L = await play({ endless: 'solo', main: 'flame' }); A(!L, '独立无尽没有');
  // 直接领：普通的那份照给，次数不动
  R.claim = await page.evaluate(() => { window.__now += 864e5; const n = window.__R.data().list.length, r = window.__F.claim(1); return { got: !!r, rune: window.__R.data().list.length - n, wins: window.__H.wins('thunder', false) }; });
  A(R.claim.got && R.claim.rune === 1 && R.claim.wins === 1, `直接领不算次数 ${JSON.stringify(R.claim)}`);
  // 拿到：额外一枚，普通的那份照发
  await page.evaluate(() => { window.__E.data().value = 100; window.__now += 864e5; });
  const n0 = await page.evaluate(() => window.__R.data().list.length);
  L = await play({ stage: 5, main: 'flame' }); await set(0.1); e = await end(true);
  R.hit = e;
  A(e.row.rune && e.hunt.wins.thunder === 0 && e.hunt.got.thunder === 1 && e.cores - n0 === 2, `另一张图拿到：普通一枚 + 定向一枚，次数清零 ${JSON.stringify([e, n0])}`);
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}/hunt-hit.png` });

  // ---- 今日材料 ----
  await page.evaluate(() => { const sc = window.__ES.scene; sc.stop('GameOver'); sc.stop('Hud'); window.__G.scene.start('Menu', {}); });
  await page.waitForFunction(() => { const m = window.__ES.scene.getScene('Menu'); return m.sys.isActive() && m.sideBtns && m.sideBtns.farm; }, null, { timeout: 20000, polling: 100 });
  R.ui = await page.evaluate(() => {
    const m = window.__ES.scene.getScene('Menu'), T = (b) => { b.emit('pointerdown'); b.emit('pointerup'); }, r = {};
    T(m.sideBtns.farm); r.open = !!m.settingsLayer && m.huntBtns.length; r.info = m.huntBtns.info.text;
    window.__H.data().wins.ice = 2; T(m.huntBtns.find((x) => x.el === 'ice').box); r.el = window.__H.el; r.info2 = m.huntBtns.info.text; r.bosses = m.huntBtns.bosses.text; r.gold = m.farmRows.filter((x) => x.m.els.includes('ice')).length;
    return r;
  });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/hunt-panel.png` });
  A(R.ui.open === 9 && /想要电核心/.test(R.ui.info) && /第 3 次必得/.test(R.ui.info) && /噩梦/.test(R.ui.info) && R.ui.el === 'ice' && /下一次必得/.test(R.ui.info2) && R.ui.gold > 0 && R.ui.bosses.split('、').length === R.ui.gold, `选元素、写清次数 ${JSON.stringify(R.ui)}`);

  // ---- 换了关提醒一句（ES-HUNT-02）----
  R.nudge = await page.evaluate(() => {
    const m = window.__ES.scene.getScene('Menu'), H = window.__H, d = window.__S.data, o = {}, T = (b) => { b.emit('pointerdown'); b.emit('pointerup'); };
    m.closeSettings(); H.aim('thunder');
    const at = (n, wins, on = true) => { d.trials = on ? ['hunt'] : []; H.data().wins = wins; m.selectStage(n === 3 ? 4 : 3); m.selectStage(n); return m.nudgeBtn ? m.nudgeBtn.list.slice(1).map((t) => t.text).join('') : null; };
    o.none = at(9, { thunder: 1 }); o.off = at(9, { thunder: 2 }, false); o.same = at(2, { thunder: 2 });
    o.map = at(1, { thunder: 2 }); o.back = at(2, { 'thunder+': 2 }); o.hard = at(9, { thunder: 2 });
    const run = m.picked; T(m.nudgeBtn); o.sel = m.sel; o.gone = m.nudgeBtn; o.started = !!m.picked || !!run;
    at(9, { thunder: 2 }); const a = m.nudgeBtn.getBounds(), hit = (b) => { const r = b.getBounds(); return r.right > a.left && r.left < a.right && r.bottom > a.top && r.top < a.bottom; };
    o.over = [m.heroBtn, m.stageCard, m.sideBtns.training, m.fightBtn].map(hit).join(); o.scale = m.nudgeBtn.list.slice(1).map((t) => +t.scaleX.toFixed(2)); return o;
  });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/hunt-nudge.png` });
  const N = R.nudge;
  A(N.none === null && N.off === null && N.same === null, `没到必得、没打开、选着的就是：不提 ${JSON.stringify(N)}`);
  A(/^普通第 2 关下一场必得电核心/.test(N.hard) && /^普通第 \d 关/.test(N.map) && /^噩梦第 9 关/.test(N.back) && N.sel === 2 && N.gone === null && !N.started, `写清去哪，点了只换关 ${JSON.stringify(N)}`);
  A(N.over === 'false,false,false,false' && N.scale.every((x) => x > 0.9), `不压着别的按钮、字没缩小 ${JSON.stringify(N)}`);
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
