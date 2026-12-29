// 真空射线的打法（ES-AIM-02，负责人 2026-12-29），不用开试验：
//   line   整条线都打：屏幕边上的也掉血，屏幕外、线外的不掉
//   pull   两侧往线上吸，比黑洞最强的地方还快；贴身 150 以内不吸；韧性高的吸得少
//   aim    没有精英时朝怪多的直线；怪差不多多就不换方向；明显更多才换；精英、首领一来就先打
//   seek   瞬移怪落地：小激光照住它，主光束不转；照着就不能再瞬移；怪没了、技能拆了，小激光收干净；最多两道
//   flow   试验 backflow 只换光流的方向，伤害一样
// 用法（CI：tools/test/ci.sh）：node check-vacuum.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M03
 * @feature ES-AIM-02.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends weapons/laser.js（Vacuum）, config/weapons.js（vacuum.aim / seeker）, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
const open = async (trials) => {
  await S.start(trials, { stage: 3, main: 'laser' });
  return page.evaluate(() => {
    const { T } = window, { g, p } = T;
    T.steps = [T.learn('light'), T.learn('void'), T.fuse('light+void')].join();
    T.v = T.w.owned.get('vacuum');
    for (const w of T.w.owned.values()) if (w !== T.v) w.update = () => {};
    if (T.w.kept && T.w.kept !== T.v) T.w.kept.update = () => {};
    p.stats.critChance = 0;
    T.reset = () => { g.enemies.releaseAll(); T.v.destroy(); T.v.turns = 0; T.v.seeks = 0; for (const b of T.v.beams) { b.tickT = 0; b.focusT = 0; b.ux = b.uy = undefined; } T.Rng.seed(5); };
    T.lost = (e) => Math.round(1e6 - e.hp); T.main = () => T.v.beams[0].target;
    T.lit = () => T.v.seekers.filter((k) => k.e).length; T.drawn = () => T.v.seekers.reduce((n, k) => n + (k.parts ? k.parts.filter((o) => o.visible).length : 0), 0);
    return { v: !!T.v, steps: T.steps };
  });
};
try {
  R.open = await open([]); A(R.open.v, `光暗融合 ${JSON.stringify(R.open)}`);
  R.line = await page.evaluate(() => {
    const { T } = window; T.reset(); const at = [80, 130, 180, 230, 280, 330].map((x) => T.mob(x, -14)), off = T.mob(420, -14), wide = T.mob(200, 330), back = T.mob(-300, -14);
    T.go(0.7); return { at: at.map(T.lost), off: T.lost(off), wide: T.lost(wide), back: T.lost(back) };
  });
  A(R.line.at.every((x) => x > 0) && R.line.off === 0 && R.line.wide === 0 && R.line.back === 0, `整条线都打 ${JSON.stringify(R.line)}`);
  R.pull = await page.evaluate(async () => {
    const { T } = window, { WEAPONS } = await import('./src/config/weapons.js'); T.reset();
    const t = T.mob(200, -14, { elite: true }), side = T.mob(260, 126), hard = T.mob(300, -154), close = T.mob(100, 76); hard.ccMul = 0.5; T.go(0.05);
    const a = [side.y, hard.y, close.y]; T.go(0.2); return { side: Math.round((a[0] - side.y) / 0.2), hard: Math.round((hard.y - a[1]) / 0.2), close: Math.round(a[2] - close.y), hole: WEAPONS.voidorb.levels[4].pull, hit: !!t };
  });
  A(R.pull.side > R.pull.hole && Math.abs(R.pull.hard / R.pull.side - 0.5) < 0.08 && R.pull.close === 0, `吸力 ${JSON.stringify(R.pull)}`);
  R.aim = await page.evaluate(() => {
    const { T } = window, o = {}, dir = () => { const t = T.main(), a = Math.atan2(t.y - T.p.y + 14, t.x - T.p.x); return Math.abs(a) < 0.5 ? '右' : Math.abs(a) > 2.6 ? '左' : a > 0 ? '下' : '上'; };
    T.reset(); T.mob(-90, -14); for (let i = 0; i < 5; i++) T.mob(140 + i * 40, -14); T.go(0.1); o.many = dir(); // 左边一只更近，右边一排
    for (let i = 0; i < 5; i++) T.mob(-130 - i * 40, -14); T.go(1); o.even = dir(); o.turns = T.v.turns; // 左边变成六只：多得不够，不换
    for (let i = 0; i < 9; i++) T.mob(0, 90 + i * 45); T.go(0.6); o.more = dir(); // 下面九只：换
    const el = T.mob(-60, -300, { elite: true }); T.go(0.4); o.elite = T.main() === el; T.go(1); o.stay = T.main() === el; el.hp = 0; T.g.combat.kill(el); T.go(0.3); o.after = !!T.main() && !T.main().elite;
    // 周围不停刷怪：两秒里最多转两次
    T.reset(); for (let i = 0; i < 24; i++) T.mob(Math.cos(i * 2.4) * (120 + i * 8), Math.sin(i * 2.4) * (120 + i * 8)); T.go(0.3); const n = T.v.turns; for (let i = 0; i < 20; i++) { T.mob(Math.cos(i * 1.7) * 110, Math.sin(i * 1.7) * 110); T.go(0.1); } o.busy = T.v.turns - n; return o;
  });
  A(R.aim.many === '右' && R.aim.even === '右' && R.aim.turns === 0 && R.aim.more === '下' && R.aim.elite && R.aim.stay && R.aim.after && R.aim.busy <= 2, `挑方向 ${JSON.stringify(R.aim)}`);
  // 一边不断有怪挤过来，光束不跟着歪
  R.steady = await page.evaluate(() => {
    const { T } = window; T.reset(); const t = T.mob(200, -14, { elite: true }); t.ccMul = 0.5; T.go(0.1); const s = T.v.beams[0].steer, a = Math.atan2(s.y, s.x);
    for (let i = 0; i < 10; i++) T.mob(180 + (i % 5) * 34, -14 - 70 - (i * 37) % 80); T.go(2); return { turn: Math.round(Math.abs(Math.atan2(s.y, s.x) - a) * 57.3), at: Math.round(t.y - T.p.y), main: T.main() === t };
  });
  A(R.steady.main && R.steady.turn <= 12, `挤过来也不歪 ${JSON.stringify(R.steady)}`);
  R.seek = await page.evaluate(() => {
    const { T } = window, o = {}, B = T.g.behaviors; T.reset(); T.p.invuln = 0;
    const row = [150, 200, 250].map((x) => T.mob(x, -14)), w = T.mob(-300, 60, { type: 'wisp' }); w.bT = 99; T.go(0.3);
    o.far = T.lit(); o.main = row.includes(T.main()); const h = w.hp; T.go(1); o.hurt = h - w.hp > 0; o.lit = w.litT > 1.5; o.same = row.includes(T.main()); o.drawn = T.drawn(); o.turns = T.v.turns;
    w.spotT = 1; T.go(0.5); o.spot = row.includes(T.main()); // 刚落地的也不抢主光束
    w.bT = 0.1; const n = B.stats.blinks; T.go(3); o.blinks = B.stats.blinks - n;
    const more = [0, 1, 2].map((i) => { const e = T.mob(-120 - i * 50, 200, { type: 'wisp' }); e.bT = 99; return e; }); T.go(0.3); o.max = T.lit();
    for (const e of [w, ...more]) { e.x += 5000; } T.go(0.2); o.gone = [T.lit(), T.drawn()];
    const again = T.mob(-200, 60, { type: 'wisp' }); again.bT = 99; T.go(0.2); o.again = T.lit(); T.v.destroy(); o.end = [T.lit(), T.drawn()]; return o;
  });
  const k = R.seek; A(k.far === 1 && k.main && k.hurt && k.lit && k.same && k.drawn === 3 && k.turns === 0 && k.spot && k.blinks === 0 && k.max === 2 && k.gone.join() === '0,0' && k.again === 1 && k.end.join() === '0,0', `小激光 ${JSON.stringify(k)}`);
  const flow = () => page.evaluate(() => { const { T } = window; T.reset(); const t = T.mob(200, -14); T.go(0.2); const art = T.v.beams[0].vacuumArt, a = art.flow; T.go(0.5); return { d: +(art.flow - a).toFixed(2), lost: T.lost(t) }; });
  R.out = await flow(); await open(['backflow']); R.back = await flow();
  A(R.out.d > 0.4 && R.back.d < -0.4 && Math.abs(R.out.lost - R.back.lost) < R.out.lost * 0.01, `倒流只换样子 ${JSON.stringify([R.out, R.back])}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
