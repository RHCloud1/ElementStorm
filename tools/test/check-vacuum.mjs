// 会吸怪的两条射线（疾风射线 光 + 风、真空射线 光 + 暗；ES-AIM-02，负责人 2026-12-29），不用开试验，两条各跑一遍：
//   line   整条线都打：屏幕边上的也掉血，屏幕外、线外的不掉
//   pull   两侧往线上吸，比黑洞最强的地方还快；贴身 150 以内不吸；韧性高的吸得少
//   aim    打近的，转得少的优先（两样一起算）；盯上的打到死才换；精英、首领一来就先打
//   turn   亮着的时候每一步转的角度不超过限速：换目标、目标死了、精英来了、周围一直刷怪都不跳；转到了准、不来回晃；路过的照打，没转到的那只不掉血
//   seek   瞬移怪落地：小激光照住它，主光束不转；照着就不能再瞬移；怪没了、技能拆了，小激光收干净；最多两道
//   infuse 疾风射线：学过的元素一次只挂给最近的 4 只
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
const open = async (trials, other = 'void', id = 'vacuum') => {
  await S.start(trials, { stage: 3, main: 'laser' });
  return page.evaluate(([other, id]) => {
    const { T } = window, { g, p } = T;
    T.steps = [T.learn('light'), T.learn(other), T.fuse(`light+${other}`)].join();
    T.v = T.w.owned.get(id);
    for (const w of T.w.owned.values()) if (w !== T.v) w.update = () => {};
    if (T.w.kept && T.w.kept !== T.v) T.w.kept.update = () => {};
    p.stats.critChance = 0;
    T.reset = () => { g.enemies.releaseAll(); T.v.destroy(); T.v.seeks = 0; for (const b of T.v.beams) { b.tickT = 0; b.focusT = 0;  } T.Rng.seed(5); };
    T.lost = (e) => Math.round(1e6 - e.hp); T.main = () => T.v.beams[0].target;
    T.lit = () => T.v.seekers.filter((k) => k.e).length; T.drawn = () => T.v.seekers.reduce((n, k) => n + (k.parts ? k.parts.filter((o) => o.visible).length : 0), 0);
    return { v: !!T.v && T.v.glides, steps: T.steps };
  }, [other, id]);
};
try {
  for (const [other, id] of [['wind', 'laser'], ['void', 'vacuum']]) {
  const Q = (R[id] = {});
  Q.open = await open([], other, id); A(Q.open.v, `${other} 融合 ${JSON.stringify(Q.open)}`);
  Q.line = await page.evaluate(() => {
    const { T } = window; T.reset(); const at = [80, 130, 180, 230, 280, 330].map((x) => T.mob(x, -14)), off = T.mob(420, -14), wide = T.mob(200, 330), back = T.mob(-300, -14);
    T.go(0.7); return { at: at.map(T.lost), off: T.lost(off), wide: T.lost(wide), back: T.lost(back) };
  });
  A(Q.line.at.every((x) => x > 0) && Q.line.off === 0 && Q.line.wide === 0 && Q.line.back === 0, `${id} 整条线都打 ${JSON.stringify(Q.line)}`);
  Q.pull = await page.evaluate(async () => {
    const { T } = window, { WEAPONS } = await import('./src/config/weapons.js'); T.reset();
    const t = T.mob(200, -14, { elite: true }), side = T.mob(260, 126), hard = T.mob(300, -154), close = T.mob(100, 76); hard.ccMul = 0.5; T.go(0.05);
    const a = [side.y, hard.y, close.y]; T.go(0.2); return { side: Math.round((a[0] - side.y) / 0.2), hard: Math.round((hard.y - a[1]) / 0.2), close: Math.round(a[2] - close.y), hole: WEAPONS.voidorb.levels[4].pull, hit: !!t };
  });
  A(Q.pull.side > Q.pull.hole && Math.abs(Q.pull.hard / Q.pull.side - 0.5) < 0.08 && Q.pull.close === 0, `${id} 吸力 ${JSON.stringify(Q.pull)}`);
  Q.aim = await page.evaluate(() => {
    const { T } = window, o = {}, at = (deg, d, more) => T.mob(Math.cos(deg / 57.2958) * d, Math.sin(deg / 57.2958) * d - 14, more), die = (e) => { e.hp = 0; T.g.combat.kill(e); };
    T.reset(); const a = at(0, 200), b = at(180, 120); T.go(0.1); o.first = T.main() === b; // 刚亮起来：就打最近的
    T.reset(); b.x += 5000; a.x += 5000; const f = at(0, 150); T.go(0.2); const back = at(180, 130), side = at(25, 230); T.go(0.5); o.stay = T.main() === f; die(f); T.go(0.1); o.small = T.main() === side; // 身后的更近，斜前方的转得少：打斜前方
    T.reset(); const g = at(0, 150); T.go(0.2); const close = at(180, 60), far = at(10, 330); die(g); T.go(0.1); o.near = T.main() === close; // 身后的贴脸了：还是打近的
    T.reset(); const h = at(0, 150); T.go(0.2); const el = at(120, 300, { elite: true }); T.go(0.4); o.elite = T.main() === el; T.go(1.5); o.kept = T.main() === el; die(el); T.go(0.1); o.after = !!T.main() && !T.main().elite; void [back, close, far, h]; return o;
  });
  A(Object.values(Q.aim).every((x) => x === true), `${id} 挑目标 ${JSON.stringify(Q.aim)}`);
  Q.turn = await page.evaluate(async () => {
    const { T } = window, { WEAPONS } = await import('./src/config/weapons.js'), o = { limit: WEAPONS.vacuum.aim.turn }, B = T.v.beams[0], wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x));
    const at = (deg, d, more) => T.mob(Math.cos(deg / 57.2958) * d, Math.sin(deg / 57.2958) * d - 14, more), die = (e) => { e.hp = 0; T.g.combat.kill(e); };
    // 一步一步走，记最快转多快（度 / 秒）、有没有灭过
    const real = T.v.update.bind(T.v); let last = null, top = 0, dark = 0;
    T.v.update = (dt) => { real(dt); const s = B.steer; if (!s || !(B.vacuumArt ? B.vacuumArt.nose : B.inner).visible) { dark++; last = null; return; } if (last !== null) top = Math.max(top, Math.abs(wrap(s.a - last)) * 57.2958 / dt); last = s.a; };
    const run = (sec) => { top = 0; dark = 0; T.go(sec); return [Math.round(top), dark]; }, off = (e) => Math.round(Math.abs(wrap(Math.atan2(e.y - T.p.y + 14, e.x - T.p.x) - B.steer.a)) * 57.2958);
    T.reset(); last = null; const a = at(0, 160); T.go(0.3); const mid = at(75, 200), b = at(150, 160, { elite: true }); T.go(0.3); // 精英在 150 度：转过去
    const h0 = T.lost(b); o.not = h0 === 0; o.swing = run(1.2); o.on = off(b); o.hurt = T.lost(b) > 0; o.mid = T.lost(mid) > 0; let worst = 0; for (let i = 0; i < 20; i++) { T.go(0.05); worst = Math.max(worst, off(b)); } o.calm = worst;
    die(b); o.kill = run(1); // 死了换下一只：不灭、不跳
    T.reset(); last = null; T.Rng.seed(9); const k0 = T.g.run.kills; for (let i = 0; i < 24; i++) at(i * 137, 120 + i * 8, { hp: 250 }); T.go(0.3); let t2 = 0, d2 = 0; for (let i = 0; i < 40; i++) { at(i * 97, 130 + (i * 31) % 160, { hp: 250 }); const [x, y] = run(0.1); t2 = Math.max(t2, x); d2 += y; } o.busy = [t2, d2]; o.kills = T.g.run.kills - k0;
    T.v.update = real; void a; return o;
  });
  const U = Q.turn; A(U.not && U.swing[0] <= U.limit + 1 && U.swing[0] > U.limit * 0.6 && U.swing[1] === 0 && U.on <= 2 && U.hurt && U.mid && U.calm <= 2 && U.kill[0] <= U.limit + 1 && U.kill[1] === 0 && U.busy[0] > 60 && U.busy[0] <= U.limit + 1 && U.busy[1] === 0 && U.kills > 10, `${id} 转向 ${JSON.stringify(U)}`);
  // 一边不断有怪挤过来，光束不跟着歪
  Q.steady = await page.evaluate(() => {
    const { T } = window; T.reset(); const t = T.mob(200, -14, { elite: true }); t.ccMul = 0.5; T.go(0.1); const s = T.v.beams[0].steer, a = Math.atan2(s.y, s.x);
    for (let i = 0; i < 10; i++) T.mob(180 + (i % 5) * 34, -14 - 70 - (i * 37) % 80); T.go(2); return { turn: Math.round(Math.abs(Math.atan2(s.y, s.x) - a) * 57.3), at: Math.round(t.y - T.p.y), main: T.main() === t };
  });
  A(Q.steady.main && Q.steady.turn <= 12, `${id} 挤过来也不歪 ${JSON.stringify(Q.steady)}`);
  Q.seek = await page.evaluate(() => {
    const { T } = window, o = {}, B = T.g.behaviors; T.reset(); T.p.invuln = 0;
    const row = [150, 200, 250].map((x) => T.mob(x, -14)), w = T.mob(-300, 60, { type: 'wisp' }); w.bT = 99; T.go(0.3);
    o.far = T.lit(); o.main = row.includes(T.main()); const h = w.hp; T.go(1); o.hurt = h - w.hp > 0; o.lit = w.litT > 1.5; o.same = row.includes(T.main()); o.drawn = T.drawn();
    w.spotT = 1; T.go(0.5); o.spot = row.includes(T.main()); // 刚落地的也不抢主光束
    w.bT = 0.1; const n = B.stats.blinks; T.go(3); o.blinks = B.stats.blinks - n;
    const more = [0, 1, 2].map((i) => { const e = T.mob(-120 - i * 50, 200, { type: 'wisp' }); e.bT = 99; return e; }); T.go(0.3); o.max = T.lit();
    for (const e of [w, ...more]) { e.x += 5000; } T.go(0.2); o.gone = [T.lit(), T.drawn()];
    const again = T.mob(-200, 60, { type: 'wisp' }); again.bT = 99; T.go(0.2); o.again = T.lit(); T.v.destroy(); o.end = [T.lit(), T.drawn()]; return o;
  });
  const k = Q.seek; A(k.far === 1 && k.main && k.hurt && k.lit && k.same && k.drawn === 3 && k.spot && k.blinks === 0 && k.max === 2 && k.gone.join() === '0,0' && k.again === 1 && k.end.join() === '0,0', `${id} 小激光 ${JSON.stringify(k)}`);
  if (id === 'laser') {
    Q.infuse = await page.evaluate(() => { const { T } = window; T.learn('ice'); for (const w of T.w.owned.values()) if (w !== T.v) w.update = () => {}; T.reset(); const row = [80, 120, 160, 200, 240, 280, 320].map((x) => T.mob(x, -14)); T.go(0.4); return { n: T.v.infused, cold: row.map((e) => (e.chill || e.frost || e.cold || e.coldStacks || 0) > 0 || e.frozen > 0), hurt: row.every((e) => T.lost(e) > 0) }; });
    A(Q.infuse.n === 4 && Q.infuse.hurt, `元素只挂最近 4 只 ${JSON.stringify(Q.infuse)}`); await S.shot('gale', 300);
  }
  }
  const flow = () => page.evaluate(() => { const { T } = window; T.reset(); const t = T.mob(200, -14); T.go(0.2); const art = T.v.beams[0].vacuumArt, a = art.flow; T.go(0.5); return { d: +(art.flow - a).toFixed(2), lost: T.lost(t) }; });
  R.out = await flow(); await open(['backflow']); R.back = await flow();
  A(R.out.d > 0.4 && R.back.d < -0.4 && Math.abs(R.out.lost - R.back.lost) < R.out.lost * 0.01, `倒流只换样子 ${JSON.stringify([R.out, R.back])}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
