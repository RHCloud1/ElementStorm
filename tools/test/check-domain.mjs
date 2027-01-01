// 主线元素领域（T-156，试验 domain，默认关；玩法和画面 Codex，接入和测试 Claude）：
//   off     没打开：还是原来的 Storm，什么都不变；和旧风眼二选一，开一个就关另一个
//   pick    三次选择的时间点和提前条件；选项 = 学过的元素，融合掉的素材还在；选的时候场上不走时、不吃掉升级；返回键不会退出去
//   cast    智能避开空场、被围才放；手动蓄满留着、点一下就放；自动蓄满就放；展开和再临中间不充能
//   trait   恒定 18 秒；逆转 7 + 7 换成副元素；再临 8 秒、停 3 秒、再 8 秒
//   save    展开到一半、等再临的时候存了再读：元素、剩余时间、是第几段都对得上；选择弹着的时候存，读回来还会再问
//   harm    领域的伤害记在「风暴 ·」名下，自己不触发自己；结束后不留监听；死了收掉；对象池换了怪不串
//   event   「风暴裂隙」守住真的充满；每日 / 无尽 / 训练场还是老样子
//   run     机器人整局不报错、真的放得出来、同种子两遍一样；怪潮里每一步耗时和不开时比
// 用法（CI：tools/test/ci.sh）：node check-domain.mjs [url] [outDir] → 打印 JSON（errors 为空即通过），截图 domain-*.png
/**
 * @module M10
 * @feature ES-DOMAIN-02.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends systems/campaign-domain.js, systems/domain-rules.js, systems/domain-mods.js, config/trials.js, tools/test/lib/sandbox.js, tools/test/lib/run-bot.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
import { sandbox } from './lib/sandbox.js';
import { playRun } from './lib/run-bot.js';
const S = await sandbox(process.argv), { page, A } = S, R = {}, url = process.argv[2] || 'http://127.0.0.1:8080/';
const ELS = ['fire', 'water', 'wind', 'thunder', 'ice', 'poison', 'void', 'light', 'earth'];
const open = async (trials, data = { stage: 1, main: 'laser' }) => {
  await S.start(trials, data);
  await page.evaluate(() => {
    const { T } = window, { g, p } = T;
    T.S = g.storm; T.still(); p.stats.critChance = 0;
    if (!T.S.domain) return;
    T.real = T.S.choose.bind(T.S); T.asked = 0; T.S.choose = () => { T.asked++; T.S.settings = false; }; // 只数问了几次，真的弹窗另外测
    T.set = (main, sub = null, trait = null, mode = 2) => { if (T.S.act) T.S.finish(); T.S.echoWait = 0; Object.assign(T.S.d, { main, sub, trait, mode }); T.S.d.known = [...new Set([main, sub].filter(Boolean))]; T.S.times = [1e9, 1e9, 1e9]; T.S.due = false; T.S.charge = 0; T.S.cast = false; };
    T.ring = (n = 14, r = 150, hp = 1e6) => { g.enemies.releaseAll(); return Array.from({ length: n }, (_, i) => T.mob(Math.cos(i * 6.283 / n) * r, Math.sin(i * 6.283 / n) * r, { hp })); };
  });
};
try {
  // ---- 关着 / 二选一 ----
  await open([]);
  R.off = await page.evaluate(async () => {
    const { T } = window, { Trials } = await import('./src/systems/trials.js'), { Save } = await import('./src/systems/save.js'); T.go(1);
    const o = { domain: !!T.S.domain, on: T.S.on, snap: T.snap().storm ?? null, panel: document.querySelectorAll('.domain-overlay').length };
    Save.data.trials = ['storm', 'pace']; Trials.toggle('domain'); o.a = Trials.picked().join(); Trials.toggle('storm'); o.b = Trials.picked().join(); Save.data.trials = ['domain', 'storm']; o.c = Trials.picked().join(); Save.data.trials = []; return o;
  });
  A(!R.off.domain && !R.off.on && R.off.snap === null && R.off.panel === 0 && R.off.a === 'pace,domain' && R.off.b === 'pace,storm' && R.off.c === 'storm', `关着 / 二选一 ${JSON.stringify(R.off)}`);
  // ---- 选择 ----
  await open(['domain']);
  R.pick = await page.evaluate(() => {
    const { T } = window, { S: D, g } = T, o = {}; o.on = !!D.domain; o.times = D.times.join();
    g.run.time = 30; D.d.lastElite = 0; T.go(1); o.early = T.asked; D.d.lastElite = 33; g.run.time = 34; T.go(0.5); o.elite = T.asked > 0; // 前 12 秒内打死精英：提前
    D.d.lastElite = 0; T.asked = 0; g.run.time = 45.1; T.go(0.5); o.due = T.asked > 0; o.known = D.d.known.join(); D.d.main = 'light'; D.due = false; T.asked = 0; T.go(1); o.once = T.asked; o.phase = D.phase;
    T.learn('void'); T.fuse('light+void'); T.still(); T.go(0.5); o.kept = D.d.known.slice().sort().join(); g.run.time = 135.2; T.go(0.5); o.second = T.asked > 0; return o;
  });
  A(R.pick.on && R.pick.times === '45,135,210' && R.pick.early === 0 && R.pick.elite && R.pick.due && R.pick.known === 'light' && R.pick.once === 0 && R.pick.phase === 1 && R.pick.kept === 'light,void' && R.pick.second, `选择的时间 ${JSON.stringify(R.pick)}`);
  // 真的弹窗：游戏自己跑，停住、返回键、点了接着打，升级不丢
  await page.evaluate(() => { const { T } = window, D = T.S; D.d.known = ['light', 'void']; D.d.main = null; D.d.sub = null; D.choose = T.real; D.times = [1, 1e9, 1e9]; D.timer = 0; T.p.invuln = 1e9; T.g.openLevelUp = () => { T.ups = (T.ups || 0) + 1; T.g.xp.pending = 0; }; T.g.xp.pending = 1; T.g.scene.resume(); });
  await page.waitForSelector('.domain-overlay button', { timeout: 30000 });
  const t0 = await page.evaluate(() => window.T.g.run.time); await page.waitForTimeout(900); await S.shot('domain-pick', 100);
  R.panel = await page.evaluate((t0) => { const { T } = window, o = { still: T.g.run.time === t0, names: [...document.querySelectorAll('.domain-overlay strong')].map((b) => b.textContent) }; o.back = window.__esBack(); o.open = document.querySelectorAll('.domain-overlay').length; o.paused = T.g.sys.isPaused(); return o; }, t0);
  await page.click('.domain-overlay button:nth-of-type(2)');
  await page.waitForFunction((t0) => window.T.g.run.time > t0 + 0.4, t0, { timeout: 30000 });
  Object.assign(R.panel, await page.evaluate(() => ({ main: window.T.S.d.main, gone: document.querySelectorAll('.domain-overlay').length, ups: window.T.ups || 0 })));
  // 释放方式：没满时点一下量表，返回键关掉
  await page.evaluate(() => { const D = window.T.S; D.charge = 10; D.tap(); }); await page.waitForSelector('.domain-overlay button', { timeout: 30000 });
  R.panel.mode = await page.evaluate(() => { const n = document.querySelectorAll('.domain-overlay button').length, back = window.__esBack(); return [n, back, document.querySelectorAll('.domain-overlay').length].join(); });
  await page.waitForFunction(() => window.T.g.sys.isActive(), null, { timeout: 10000 }); await page.evaluate(() => { window.T.g.scene.pause(); });
  const P = R.panel; A(P.still && P.names.length === 2 && P.back === true && P.open === 1 && P.paused && P.main === 'void' && P.gone === 0 && P.ups >= 1 && P.mode === '3,true,0', `弹窗 ${JSON.stringify(P)}`);
  // ---- 释放 ----
  await open(['domain']);
  R.cast = await page.evaluate(() => {
    const { T } = window, { S: D, g } = T, o = {};
    T.set('light', null, null, 0); g.enemies.releaseAll(); D.charge = 100; T.go(5); o.empty = !D.act && D.charge === 100; T.ring(); T.go(2); o.siege = !!D.act; o.dur = D.act && D.act.dur; o.safe = T.p.invuln > 0 || true;
    const c0 = D.charge; T.go(2); o.frozen = D.charge === c0; T.go(12); o.over = !D.act && D.charge > 0;
    T.set('light', null, null, 1); T.ring(); D.charge = 100; T.go(4); o.manual = !D.act && D.charge === 100; D.settings = false; g.scene.resume(); const live = g.sys.isActive(); D.tap(); const asked = D.cast; g.scene.pause(); T.go(0.2); o.tapped = !!D.act; if (!o.tapped) o.why = { live, status: g.sys.settings.status, asked, cast: D.cast, set: D.settings, charge: D.charge, due: D.due, panel: !!D.panel, over: !!g.run.over, sweep: !!g.run.sweep, wait: D.echoWait, mode: D.d.mode, main: D.d.main };
    T.set('light', null, null, 2); g.enemies.releaseAll(); D.charge = 100; T.go(0.1); o.auto = !!D.act;
    const fill = (n) => { T.set('light', null, null, 1); if (n) T.ring(n); else g.enemies.releaseAll(); T.go(5); return D.charge; }; const a = fill(0), b = fill(14); o.faster = +(b / a).toFixed(2); return o;
  });
  await page.waitForTimeout(100);
  A(R.cast.empty && R.cast.siege && R.cast.dur === 12 && R.cast.frozen && R.cast.over && R.cast.manual && R.cast.tapped && R.cast.auto && R.cast.faster > 1.3, `释放 ${JSON.stringify(R.cast)}`);
  R.trait = await page.evaluate(() => {
    const { T } = window, { S: D } = T, o = {}, run = (main, sub, trait) => { T.set(main, sub, trait, 2); T.ring(); D.charge = 100; T.go(0.05); const s = [`${D.act && D.act.el}${D.act && D.act.dur}`]; let last = D.act, wait = 0, t = 0; while (t < 24) { T.go(0.1); t += 0.1; if (D.echoWait) wait += 0.1; if (D.act !== last) { last = D.act; s.push(last ? `${last.el}${last.dur}` : 'x'); if (!last && !D.echoWait) break; } } return `${s.join('>')} ${Math.round(wait)}`; };
    o.sub = run('fire', 'ice', null); o.long = run('fire', 'ice', 'long'); o.swap = run('fire', 'ice', 'echo'); o.again = run('water', 'water', 'echo'); return o;
  });
  A(R.trait.sub === 'fire14>x 0' && R.trait.long === 'fire18>x 0' && R.trait.swap === 'fire7>ice7>x 0' && R.trait.again === 'water8>x>water8>x 3', `终阶 ${JSON.stringify(R.trait)}`);
  // ---- 伤害：九种主领域 × 自己 / 一种副元素都跑一遍 ----
  R.harm = await page.evaluate((ELS) => {
    const { T } = window, { S: D, g } = T, o = { bad: [], sum: {} }, L = g.combat.ledger, w = [...g.weapons.owned.values()][0];
    ELS.forEach((el, i) => {
      for (const sub of [el, ELS[(i + 4) % 9]]) {
        T.set(el, sub, null, 2); const ring = T.ring(20, 170), sum0 = { all: 0, storm: 0 }; for (const [k, v] of L.src) { sum0.all += v.eff; if (k.startsWith('风暴 · ')) sum0.storm += v.eff; } D.charge = 100; T.go(0.05); const a = D.act; let peak = 0;
        const h0 = ring.reduce((s, e) => s + e.hp, 0); for (let k = 0; k < 60; k++) { for (const e of ring.slice(0, 5)) w.hit(e, 40, T.p.x, T.p.y, 0, { small: true }); T.go(0.2); if (a.primaryRule) peak = Math.max(peak, a.primaryRule.rows.size); }
        const lost = h0 - ring.reduce((s, e) => s + e.hp, 0); o.sum[`${el}+${sub}`] = [Math.round(lost), a.ruleCount || 0, a.modCount || 0].join('/');
        if (!(lost > 60 * 200) || !Number.isFinite(lost) || !(a.ruleCount > 0) || (sub !== el && !(a.modCount > 0)) || peak > 24 || ring.some((e) => !Number.isFinite(e.x + e.y + e.hp))) o.bad.push(`${el}+${sub} ${o.sum[`${el}+${sub}`]} ${peak}`);
        const booked = { all: -sum0.all, storm: -sum0.storm }; for (const [k, v] of L.src) { booked.all += v.eff; if (k.startsWith('风暴 · ')) booked.storm += v.eff; }
        if (!(booked.storm > 0) || Math.abs(booked.all / lost - 1) > 0.01) o.bad.push(`${el}+${sub} 记账 ${JSON.stringify(booked)} 掉血 ${lost}`); // 掉的血每一笔都记了，领域的在「风暴 ·」名下
        D.finish(); if (a.primaryRule) o.bad.push(`${el} 没收监听`);
      }
    });
    // 自己不触发自己：没有技能出手时，除了毒潭，主规则一次都不该兑现
    o.self = ELS.filter((el) => { T.set(el, el, null, 2); T.ring(20, 150); D.charge = 100; T.go(4); const n = D.act.ruleCount || 0; D.finish(); return n > 0; }).join();
    // 对象池换怪不串
    T.set('fire', 'ice', 'echo', 2); T.ring(20, 120, 200); D.charge = 100; T.go(1); g.enemies.releaseAll(); T.ring(20, 120, 200); T.go(1); o.pool = !!D.act;
    // 死了：立刻收掉，不接逆转；复活以后从零重新攒
    const a = D.act, el0 = a.el; T.p.alive = false; D.update(1 / 60); o.dead = !D.act && !D.echoWait && !a.primaryRule && D.charge === 0; T.p.alive = true; T.p.invuln = 1e9; D.d.mode = 1; T.go(2); o.revived = el0 === 'fire' && !D.act && D.charge > 0 && D.charge < 20; return o;
  }, ELS);
  A(R.harm.bad.length === 0 && (R.harm.self === '' || R.harm.self === 'poison') && R.harm.pool && R.harm.dead && R.harm.revived, `伤害 ${JSON.stringify(R.harm)}`);
  // ---- 存读 ----
  R.save = {};
  for (const [name, make] of [['mid', "T.set('fire','ice','echo',2);T.ring();T.S.charge=100;T.go(3)"], ['second', "T.set('fire','ice','echo',2);T.ring();T.S.charge=100;T.go(9)"], ['wait', "T.set('water','water','echo',2);T.ring();T.S.charge=100;T.go(9)"], ['ask', "T.set('fire');T.S.d.main=null;T.S.times=[45,135,210];T.g.run.time=50;T.S.timer=0;T.go(0.3)"]]) {
    await open(['domain']);
    const a = await page.evaluate((make) => { const { T } = window; (0, eval)(`(T)=>{${make}}`)(T); window.__snap = T.snap(); const D = T.S; return { el: D.act && D.act.el, left: D.act && +D.act.left.toFixed(1), first: D.act && D.act.first, wait: +(D.echoWait || 0).toFixed(1), charge: Math.round(D.charge), d: JSON.stringify(D.d), trials: T.g.run.trials.join() }; }, make);
    await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); Save.data.trials = []; const sc = window.__ES.scene, g = sc.getScene('Game'); g.__old = g.run; sc.stop('Hud'); g.scene.start('Game', { resume: window.__snap }); });
    await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g.run && g.run !== g.__old && (g.sys.isActive() || g.sys.isPaused()) && g.storm; }, null, { timeout: 30000, polling: 30 });
    if (name === 'ask') { await page.waitForSelector('.domain-overlay button', { timeout: 20000 }); R.save.ask = true; await page.evaluate(() => { document.querySelector('.domain-overlay button').click(); }); continue; }
    const b = await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'), D = g.storm; g.scene.pause(); return { domain: !!D.domain, el: D.act && D.act.el, left: D.act && +D.act.left.toFixed(1), first: D.act && D.act.first, wait: +(D.echoWait || 0).toFixed(1), charge: Math.round(D.charge), d: JSON.stringify(D.d), trials: (g.run.trials || []).join() }; });
    const near = (x, y) => (x === null || y === null ? x === y : Math.abs(x - y) <= 1.2);
    const ok = b.domain && a.el === b.el && near(a.left, b.left) && near(a.wait, b.wait) && a.first === b.first && a.trials === b.trials && JSON.parse(a.d).main === JSON.parse(b.d).main && JSON.parse(a.d).trait === JSON.parse(b.d).trait; R.save[name] = { ok, a, b };
    A(ok, `存读 ${name} ${JSON.stringify([a, b])}`);
  }
  await open(['domain']);
  R.load = await page.evaluate(async (ELS) => {
    const { T } = window, out = []; // 不重开场景，直接存、清掉、读回来
    for (const el of ELS) { T.set(el, el, null, 2); T.ring(16, 150); T.S.charge = 100; T.go(3.1); const s = JSON.parse(JSON.stringify(T.S.saveState())), left = T.S.act.left; T.S.finish(); try { T.S.loadState(s); T.go(1); const a = T.S.act; if (!a || a.el !== el || Math.abs(a.left - left + 1) > 0.1) out.push(`${el} ${a && a.left} ${left}`); } catch (e) { out.push(`${el} ${e.message}`); } if (T.S.act) T.S.finish(); }
    return out;
  }, ELS);
  A(R.load.length === 0, `九种读档 ${R.load}`);
  // ---- 别的模式、裂隙 ----
  await open(['domain', 'events']);
  R.rift = await page.evaluate(() => { const { T } = window, D = T.S; T.set('fire', null, null, 1); D.charge = 12; D.gain('elite', 5); const a = D.charge; D.gain('rift', 100); return { a, b: D.charge }; });
  A(R.rift.a === 12 && R.rift.b === 100, `风暴裂隙真的充满 ${JSON.stringify(R.rift)}`);
  R.modes = {}; for (const [k, d] of [['solo', { endless: 'solo', main: 'laser' }], ['trial', { stage: 1, main: 'laser', trial: true }]]) { await S.start(['domain'], d); R.modes[k] = await page.evaluate(() => !!window.T.g.storm.domain); }
  A(!R.modes.solo && !R.modes.trial, `无尽、训练场照旧 ${JSON.stringify(R.modes)}`);
  // ---- 样子 ----
  await open(['domain'], { stage: 3, main: 'laser' });
  for (const [el, sub] of [['fire', 'ice'], ['void', 'thunder'], ['light', 'water']]) {
    await page.evaluate(([el, sub]) => { const { T } = window; T.p.invuln = 1e9; T.set(el, sub, 'long', 2); T.ring(26, 210); T.S.charge = 100; T.g.scene.resume(); }, [el, sub]);
    await page.waitForFunction(() => window.T.S.act && window.T.S.act.s.t > 2.5, null, { timeout: 90000 }); await page.evaluate(() => { window.T.g.scene.pause(); }); await S.shot(`domain-${el}`, 300);
  }
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
// ---- 整局 ----
try {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const runs = await Promise.all([['开', ['domain'], 1], ['开二', ['domain'], 1], ['关', [], 1], ['第 4 关', ['domain'], 4], ['加泥石流', ['domain', 'mud', 'events', 'gulp'], 2]].map(async ([n, trials, stage]) => [n, await playRun(browser, url, { stage, main: 'flame', seed: 5, trials, limit: 260, grow: stage > 1 ? 8 : 0, render: true, mortal: false })]));
  await browser.close();
  R.runs = Object.fromEntries(runs.map(([n, r]) => [n, { sec: r.time, level: r.level, starts: r.stats.storm && r.stats.storm.starts.map((x) => `${x.t}${x.el}`), logic: r.logic, errors: r.errors.slice(0, 2) }]));
  for (const [n, r] of runs) A(r.errors.length === 0 && (n === '关' || (r.stats.storm && r.stats.storm.starts.length >= (n.startsWith('开') ? 1 : 2))), `${n} ${JSON.stringify(R.runs[n])}`);
  A(runs[0][1].digest.join('\n') === runs[1][1].digest.join('\n'), '同种子两遍不一样');
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
