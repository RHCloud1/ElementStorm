// 真空射线吞光吐光（ES-GULP-01，试验 gulp）和第四版画面（ES-VFX-26）：
//   off    没打开：不攒不吐，说明还是原来那句，状态照旧沿光束扩散
//   same   打开：锁定的那只，打出去的 + 还攒着的 = 没打开时打出去的（总伤害不变）
//   line   吐的时候整条线上的怪都挨（不限只数），线外、身后的不挨；不推、不眩晕；不再扩散状态
//   keep   换目标、目标没了一会儿，攒的不丢
//   art    画面：起止都收得干净，光束挪开后没有图片留着；怪站在黑缝上面；低特效光丝变少
// 用法（CI：tools/test/ci.sh）：node check-gulp.mjs [url] [outDir] → 打印 JSON（errors 为空即通过），截图 gulp-*.png
/**
 * @module M03
 * @feature ES-GULP-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends weapons/laser.js（Vacuum）, systems/vacuum-art.js, config/weapons.js, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
const open = async (trials) => {
  await S.start(trials, { stage: 3, main: 'laser' });
  return page.evaluate(async () => {
    const { T } = window, { g, p } = T, { Trials } = await import('./src/systems/trials.js');
    T.steps = [T.learn('light'), T.learn('void'), T.fuse('light+void')].join();
    T.v = T.w.owned.get('vacuum');
    for (const w of T.w.owned.values()) if (w !== T.v) w.update = () => {};
    if (T.w.kept && T.w.kept !== T.v) T.w.kept.update = () => {};
    p.stats.critChance = 0;
    T.reset = () => { g.enemies.releaseAll(); T.v.destroy(); T.v.gulpT = 0; T.v.gulpDmg = 0; T.v.spits = 0; for (const b of T.v.beams) { b.tickT = 0; b.focusT = 0; } T.Rng.seed(5); };
    // 只看射线自己的伤害：百分比生命先关掉
    T.noPct = (f) => { const m = T.v.fusion.mods, k = m.pctHp; m.pctHp = 0; try { return f(); } finally { m.pctHp = k; } };
    T.lost = (e) => Math.round(1e6 - e.hp);
    return { steps: T.steps, v: !!T.v, on: T.v && T.v.gulpOn, text: T.v && Trials.desc(g.run, T.v.fusion), crit: Object.keys(p.stats).filter((k) => /crit/i.test(k)).join() };
  });
};
// 锁定正前方那只，线上再站六只，线外一只，身后一只
const scene = () => page.evaluate(() => {
  const { T } = window, o = {}; T.reset();
  T.noPct(() => {
    const t = T.mob(120, -14, { elite: true }), line = [160, 200, 240, 280, 320].map((x) => T.mob(x, -14)), out = T.mob(200, 320), back = T.mob(-200, -14);
    for (const e of [...line, out, back]) e._laserLock = true;
    line[0].x = T.p.x + 160; T.go(0.05); const x0 = t.x;
    T.go(4.95); o.t = T.lost(t); o.held = Math.round(T.v.gulpDmg * T.v.dmgNow); o.spits = T.v.spits; o.line = line.map(T.lost); o.out = T.lost(out); o.back = T.lost(back);
    o.stun = Math.max(t.stun || 0, ...line.map((e) => e.stun || 0)); o.push = Math.round(t.x - x0); o.n = T.v.lastSpit && T.v.lastSpit.n;
  });
  return o;
});
const spread = () => page.evaluate(() => {
  const { T } = window; T.reset(); const t = T.mob(150, -14, { elite: true }), side = T.mob(200, 60), st = T.g.combat.status; side._laserLock = true;
  side.burnTime = 5; side.burnDps = 1; T.go(0.6); return { from: side.burnTime > 0, to: t.burnTime > 0 };
});
try {
  R.off = await open([]);
  A(R.off.v && !R.off.on && R.off.text.includes('路径上的状态扩散'), `学光暗、融合，试验没开 ${JSON.stringify(R.off)}`);
  R.offRun = await scene(); R.offSpread = await spread();
  A(R.offRun.spits === 0 && R.offRun.held === 0 && R.offRun.line.every((x) => x > 0) && R.offRun.out === 0, `关着：不攒不吐，整条线都挨 ${JSON.stringify(R.offRun)}`);
  A(R.offSpread.from && R.offSpread.to, `关着：状态照旧扩散 ${JSON.stringify(R.offSpread)}`);
  R.on = await open(['gulp']);
  A(R.on.v && R.on.on && R.on.text.startsWith('一道吞光的黑缝') && !R.on.text.includes('扩散'), `试验打开 ${JSON.stringify(R.on)}`);
  R.onRun = await scene(); R.onSpread = await spread();
  const a = R.offRun, b = R.onRun;
  A(b.spits === 2 && Math.abs(b.t + b.held - a.t) <= a.t * 0.03, `锁定的那只总伤害不变 ${JSON.stringify([a, b])}`);
  A(b.n === 6 && b.line.every((x) => x > 0) && b.out === 0 && b.back === 0 && b.stun === 0 && b.push === a.push, `整条线都挨，线外身后不挨，不推不眩晕 ${JSON.stringify(b)}`);
  A(R.onSpread.from && !R.onSpread.to, `打开：不再扩散状态 ${JSON.stringify(R.onSpread)}`);
  R.keep = await page.evaluate(() => {
    const { T } = window, o = {}; T.reset(); const t = T.mob(150, -14); T.go(1.2); o.one = Math.round(T.v.gulpDmg); o.t = +T.v.gulpT.toFixed(2);
    t.x += 5000; T.go(0.05); o.one = Math.round(T.v.gulpDmg); T.go(1); o.none = Math.round(T.v.gulpDmg); const n = T.mob(0, -150); T.go(0.4); o.two = Math.round(T.v.gulpDmg); o.lost = T.lost(n) > 0; return o;
  });
  A(R.keep.one > 0 && R.keep.none === R.keep.one && R.keep.two > R.keep.none && R.keep.lost, `换目标不丢 ${JSON.stringify(R.keep)}`);
  R.art = await page.evaluate(async () => {
    const { T } = window, o = {}, { Settings } = await import('./src/systems/settings.js'); T.reset(); const t = T.mob(200, -14); T.go(0.5);
    const art = T.v.beams[0].vacuumArt, seen = () => art.all.filter((x) => x.visible).length, wisps = () => art.wisps.filter((x) => x.visible).length;
    o.under = art.core.depth < t.depth && art.rims.every((r) => r.depth > t.depth); o.high = wisps(); const fx = Settings.fxMul;
    Settings.setFx('low'); T.go(0.1); o.low = [Settings.fxMul < fx, wisps()]; Settings.setFx('high'); T.go(0.1); o.len = Math.round(art.core.displayWidth);
    t.x += 5000; T.go(0.1); o.gone = seen(); T.mob(200, -14); T.go(0.1); o.again = seen() > 0; T.v.destroy(); o.end = seen(); return o;
  });
  A(R.art.under && R.art.high === 16 && R.art.low[0] && R.art.low[1] === 6 && R.art.len > 200 && R.art.gone === 0 && R.art.again && R.art.end === 0, `画面收得干净 ${JSON.stringify(R.art)}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
