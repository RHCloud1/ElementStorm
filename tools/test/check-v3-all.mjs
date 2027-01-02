// V3.1 整版回归（T-130）：所有试验一起打开，用机器人从开局打到结束 / 到点：
//   新档第 1 关、养过的档第 4 关、噩梦（第 8 关）、独立无尽都不报错、有结算；同样参数打两遍逐段一样；
//   打到一半存下来再读：试验、风暴、地块、成长、遗物、刻印都接上，再存一次和读之前一样；
//   全关着：没有风暴量表、没有地块、没有新事件，快照里也没有这些字段。
// 用法（CI：tools/test/ci.sh）：node check-v3-all.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M10
 * @feature ES-V3-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends config/trials.js, tools/test/lib/run-bot.js, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
import { playRun } from './lib/run-bot.js';
import { sandbox } from './lib/sandbox.js';
const url = process.argv[2] || 'http://127.0.0.1:8080/', S = await sandbox(process.argv), { page, A } = S, R = {};
try {
  const all = await page.evaluate(async () => { const { TRIALS } = await import('./src/config/trials.js'); return Object.keys(TRIALS).filter((k) => TRIALS[k].ready && k !== 'domain'); }); // 元素领域和元素风暴二选一，领域另有 check-domain
  A(all.length === 33, `试验个数 ${all}`);
  // ---- 存一半再读 ----
  await S.start(all, { stage: 1, main: 'flame' });
  R.resume = await page.evaluate(async () => {
    const { T } = window, { g } = T, o = {};
    T.w.owned.get('flame').level = 5; o.steps = [T.learn('wind'), T.learn('ice'), T.wake('ice'), T.fuse('fire+wind'), T.take('grow'), T.take('grow')].join(); g.relics.add('feast'); g.storm.charge = 63; g.run.time = 56; T.go(1.2); o.land = !!g.terrain;
    window.__snap = T.snap(); const s = window.__snap; o.trials = s.run.trials.length; o.has = ['storm', 'land'].map((k) => !!s[k]).join(); o.grown = s.weapons.filter((w) => w.grown).length + (s.kept && s.kept.grown ? 1 : 0); return o;
  });
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); Save.data.trials = []; const sc = window.__ES.scene, g = sc.getScene('Game'); g.__old = g.run; sc.stop('Hud'); g.scene.start('Game', { resume: window.__snap }); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g.run && g.run !== g.__old && g.sys.isActive() && g.storm && g.land; }, null, { timeout: 30000, polling: 30 });
  R.back = await page.evaluate(async () => {
    const g = window.__ES.scene.getScene('Game'); g.scene.pause(); const { snapshot } = await import('./src/systems/run-save.js'), a = window.__snap, b = JSON.parse(JSON.stringify(snapshot(g))), o = { bad: [] };
    const same = (k, x, y) => { if (JSON.stringify(x) !== JSON.stringify(y)) o.bad.push(`${k} ${JSON.stringify(x)} → ${JSON.stringify(y)}`.slice(0, 260)); };
    same('trials', a.run.trials, b.run.trials); same('relics', a.relics, b.relics); same('runes', a.run.runes, b.run.runes); same('charge', Math.round(a.storm.charge), Math.round(b.storm.charge));
    same('tiles', a.land.tiles && a.land.tiles.map((t) => [t.x, t.y, t.state]), b.land.tiles && b.land.tiles.map((t) => [t.x, t.y, t.state])); same('grown', a.weapons.map((w) => w.grown || 0), b.weapons.map((w) => w.grown || 0)); o.caps = g.upgrades.caps().fusions; return o;
  });
  A(R.resume.steps === 'true,true,true,true,true,true' && R.resume.grown === 1 && R.resume.trials === all.length && R.resume.has === 'true,true' && R.resume.land && R.back.bad.length === 0 && R.back.caps === 3, `存一半再读 ${JSON.stringify([R.resume, R.back])}`);
  // ---- 全关着 ----
  await S.start([], { stage: 1, main: 'flame' });
  R.off = await page.evaluate(() => { const { T } = window, { g } = T; T.w.owned.get('flame').level = 5; T.learn('wind'); const fused = T.fuse('fire+wind'); g.run.time = 56; T.go(1.2); const s = T.snap(); return { fused, trials: s.run.trials || null, storm: g.storm.on, land: !!g.terrain, snap: ['storm', 'land'].filter((k) => s[k]).join(), grow: T.u.candidates().some((c) => c.kind === 'grow'), relics: g.relics.pool().some((id) => id === 'feast' || id === 'vow'), kinds: [0, 1, 2, 3].map((n) => { g.encounters.count = n; return g.encounters.nextKind(); }).join() }; });
  A(R.off.fused && !R.off.trials && !R.off.storm && !R.off.land && R.off.snap === '' && !R.off.grow && !R.off.relics && !/trial|merchant|rift/.test(R.off.kinds), `全关着 ${JSON.stringify(R.off)}`);

  // ---- 整局 ----
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const base = { trials: all, seed: 5, render: false };
  const runs = await Promise.all([
    ['新档第 1 关', { stage: 1, main: 'flame' }], ['养过的第 4 关', { stage: 4, main: 'chain', grow: 8 }], ['噩梦', { stage: 8, main: 'orbit', grow: 12, limit: 200 }], ['无尽', { stage: 1, main: 'voidorb', solo: true, grow: 6, limit: 240 }],
    ['重放一', { stage: 2, main: 'nova', limit: 130 }], ['重放二', { stage: 2, main: 'nova', limit: 130 }],
  ].map(async ([name, o]) => [name, await playRun(browser, url, { ...base, ...o })]));
  await browser.close();
  R.runs = Object.fromEntries(runs.map(([name, r]) => [name, { result: r.result, sec: r.time, level: r.level, build: r.build, storms: r.stats.storm && r.stats.storm.starts.length, land: r.stats.land && r.stats.land.n, errors: r.errors.length }]));
  for (const [name, r] of runs) { A(r.errors.length === 0, `${name} 报错 ${r.errors.slice(0, 2)}`); A(r.level > 3 && r.digest.length >= 2, `${name} 没打起来 ${JSON.stringify(R.runs[name])}`); }
  const [x, y] = runs.slice(-2).map(([, r]) => r.digest.join('\n'));
  A(x === y, `全开着重放不一样\n${x}\n${y}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
