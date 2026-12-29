// 日蚀（光 + 暗，ES-SOL-01，负责人 2026-12-29）：
//   fuse   激光 + 虚空合成日蚀，不再出真空射线；两个旧开关藏起来了；存着真空射线的旧局读回来变成日蚀
//   spot   有精英落在精英身上（在一堆小怪旁边也一样），没有就落在最密的地方；离主角不近于 minDist；没怪不放
//   sweep  光扫过一只打一下，转半圈每只刚好一下；够不到的、黑洞外没扫到的不掉血；场上只有一个，收了隔 cooldown 再放
//   hole   碰到黑洞的被拽住、持续掉血；没碰到的一点不动；首领拽不动但掉血；精英走开它慢慢跟着，但不贴近主角
//   clean  收了、拆了，画面不留东西；一局两遍一样
// 用法（CI：tools/test/ci.sh）：node check-eclipse.mjs [url] [outDir] → 打印 JSON（errors 为空即通过），截图 eclipse-live.png
/**
 * @module M03
 * @feature ES-SOL-01.t
 * @owner Claude（负责人直接点名）
 * @status REVIEW
 * @contract 见文件头
 * @depends weapons/eclipse.js, systems/eclipse-art.js, config/weapons.js（eclipse）, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence docs/art/eclipse-v1.md
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
const open = async () => {
  await S.start([], { stage: 3, main: 'laser' });
  return page.evaluate(async () => {
    const { T } = window, { g, p } = T, { WEAPONS } = await import('./src/config/weapons.js'), { TRIALS } = await import('./src/config/trials.js');
    const steps = [T.learn('light'), T.learn('void'), T.fuse('light+void')].join();
    T.v = T.w.owned.get('eclipse'); T.D = WEAPONS.eclipse;
    for (const w of T.w.owned.values()) if (w !== T.v) w.update = () => {};
    if (T.w.kept && T.w.kept !== T.v) T.w.kept.update = () => {};
    p.stats.critChance = 0; p.invuln = 1e9;
    T.reset = () => { for (const e of g.enemies.list) e.x += 9000; g.enemies.releaseAll(); T.v.destroy(); T.v.timer = 0; T.Rng.seed(5); };
    T.lost = (e) => Math.round(1e6 - e.hp); T.at = (x, y, o) => T.mob(x, y, o);
    T.shown = () => (T.v.art ? T.v.art.all.filter((o) => o.visible).length : 0);
    T.until = (f, max = 8) => { for (let t = 0; t < max && !f(); t += 1 / 60) T.go(1 / 60); return f(); };
    return { v: !!T.v, old: T.w.owned.has('vacuum'), steps, hid: !TRIALS.gulp.ready && !TRIALS.backflow.ready };
  });
};
try {
  R.fuse = await open(); A(R.fuse.v && !R.fuse.old && R.fuse.hid, `合成 ${JSON.stringify(R.fuse)}`);
  R.spot = await page.evaluate(() => {
    const { T } = window, o = {}, near = (s, x, y) => Math.hypot(s.tx - T.p.x - x, s.ty - T.p.y - y);
    T.reset(); T.go(0.5); o.none = !T.v.sun && T.v.casts === 0;
    for (let i = 0; i < 8; i++) T.at(200 + (i % 3) * 30, -200 + i * 12); T.at(-180, 100); T.until(() => T.v.sun); o.dense = near(T.v.sun, 230, -160) < 80;
    T.reset(); for (let i = 0; i < 8; i++) T.at(200 + (i % 3) * 30, -200 + i * 12); T.at(-220, 100, { elite: true }); T.until(() => T.v.sun); o.elite = near(T.v.sun, -220, 100) < 2 && T.v.sun.vip;
    T.reset(); T.at(50, 0); T.until(() => T.v.sun); o.off = Math.round(Math.hypot(T.v.sun.tx - T.p.x, T.v.sun.ty - T.p.y)) === T.D.minDist && T.v.sun.tx > T.p.x; return o;
  });
  A(Object.values(R.spot).every((x) => x === true), `落点 ${JSON.stringify(R.spot)}`);
  R.sweep = await page.evaluate(() => {
    const { T } = window, o = {}, { D } = T; T.reset(); T.at(0, -250, { elite: true }); T.until(() => T.v.sun && !T.v.sun.fly); const s = T.v.sun;
    const ring = Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * Math.PI * 2, e = T.at(0, 0); e.x = s.x + Math.cos(a) * 190; e.y = s.y + Math.sin(a) * 190; return e; }), far = T.at(0, 0); far.x = s.x; far.y = s.y - D.arm - 80;
    const n = new Map(), real = T.v.hit.bind(T.v); T.v.hit = (e, ...a) => { n.set(e, (n.get(e) || 0) + 1); real(e, ...a); };
    T.until(() => s.age >= D.open + 0.05); n.clear(); const a0 = s.a; T.until(() => s.a - a0 >= Math.PI - 0.001); T.v.hit = real;
    const k = ring.map((e) => n.get(e) || 0); o.min = Math.min(...k); o.max = Math.max(...k); o.all = k.reduce((x, y) => x + y, 0); o.far = T.lost(far); o.still = ring.every((e, i) => Math.hypot(e.x - s.x - Math.cos((i / 24) * Math.PI * 2) * 190, e.y - s.y - Math.sin((i / 24) * Math.PI * 2) * 190) < 1);
    o.casts = T.v.casts; T.until(() => !T.v.sun); o.shown = T.shown(); const t0 = T.g.run.time; T.until(() => T.v.sun); o.gap = +(T.g.run.time - t0).toFixed(2); o.again = T.v.casts - o.casts; return o;
  });
  const W = R.sweep; A(W.min >= 1 && W.max <= 2 && W.all <= 27 && W.far === 0 && W.still && W.shown === 0 && Math.abs(W.gap - 0.6) < 0.06 && W.again === 1, `扫 ${JSON.stringify(W)}`);
  R.hole = await page.evaluate(() => {
    const { T } = window, o = {}, { D } = T; T.reset(); const el = T.at(0, -260, { elite: true }); T.until(() => T.v.sun && !T.v.sun.fly); T.go(0.4); const s = T.v.sun, put = (dx, dy, more) => { const e = T.at(0, 0, more); e.x = s.x + dx; e.y = s.y + dy; return e; };
    const touch = put(-60, 0), out = put(0, -120), boss = put(40, 40); boss.boss = true; const ox = out.x - s.x, bx = boss.x; T.go(1); o.held = Math.hypot(touch.x - s.x, touch.y - s.y) < 45; o.hurt = T.lost(touch) > 0; o.out = Math.abs(out.x - s.x - ox) < 1; o.boss = Math.abs(boss.x - bx) < 1 && T.lost(boss) > 0; boss.boss = false;
    const x0 = s.x; el.x += 200; T.go(0.5); o.follow = s.x - x0 > 20 && s.x - x0 < D.follow * 0.6; el.x = T.p.x + 10; el.y = T.p.y; let min = 1e9; T.until(() => { if (T.v.sun === s) min = Math.min(min, Math.hypot(s.x - T.p.x, s.y - T.p.y)); return T.v.sun !== s; }); o.min = min >= D.minDist - 1; o.casts = T.v.casts > 0;
    T.until(() => T.v.sun && !T.v.sun.fly); T.go(0.3); o.on = T.shown() > 5; T.v.destroy(); o.clean = T.shown() === 0; return o;
  });
  A(Object.values(R.hole).every((x) => x === true), `黑洞 ${JSON.stringify(R.hole)}`);
  R.twice = await page.evaluate(() => { const { T } = window, go = () => { T.reset(); const l = Array.from({ length: 20 }, (_, i) => T.at(Math.cos(i * 2.4) * (120 + i * 9), Math.sin(i * 2.4) * (120 + i * 9))); T.go(5); return l.map(T.lost).join(); }; const a = go(), b = go(); return { same: a === b, some: a.split(',').filter((x) => +x > 0).length }; });
  A(R.twice.same && R.twice.some >= 8, `两遍一样 ${JSON.stringify(R.twice)}`);
  R.old = await page.evaluate(async () => {
    const { T } = window, { restore } = await import('./src/systems/run-save.js'), s = JSON.parse(JSON.stringify(T.snap())), w = s.weapons.find((x) => x.id === 'eclipse'); w.id = 'vacuum'; restore(T.g, s); return [...T.g.weapons.owned.keys()].join();
  });
  A(R.old.includes('eclipse') && !R.old.includes('vacuum'), `旧局 ${R.old}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
