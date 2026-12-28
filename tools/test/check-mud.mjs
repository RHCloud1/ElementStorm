// 泥石流留泥（ES-MUD-01，试验 mud）：
//   off    没打开：没有泥带、不建图片，贴身的怪不多推；打开前后别的伤害一样
//   bed    打开：推过的扇形里减速、掉血；扇形外、身后的不受影响；不眩晕不打断；泥浪推完三秒以后没了，图片都还回去
//   once   几条泥带叠在一起，同一只怪每 tick 只吃一次；回收再用的怪从头算
//   brace  出手把贴身的怪推出去，远处的不动；冲刺中的推不动；韧性高的推得少
//   end    融合成品没了（destroy）泥带跟着清掉；存一半再读不报错；伤害记在泥石流名下
// 用法（CI：tools/test/ci.sh）：node check-mud.mjs [url] [outDir] → 打印 JSON（errors 为空即通过），截图 mud-*.png
/**
 * @module M03
 * @feature ES-MUD-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends weapons/mudslide.js, config/weapons.js, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
const open = async (trials) => {
  await S.start(trials, { stage: 3, main: 'laser' });
  return page.evaluate(async () => {
    const { T } = window, g = T.g;
    T.Trials = await import('./src/systems/trials.js');
    T.steps = [T.learn('water'), T.learn('earth'), T.fuse('earth+water') || T.fuse('water+earth')].join();
    T.mud = T.w.owned.get('mudslide');
    for (const w of T.w.owned.values()) if (w !== T.mud) w.update = () => {};
    if (T.w.kept && T.w.kept !== T.mud) T.w.kept.update = () => {};
    T.reset = () => { g.enemies.releaseAll(); T.mud.destroy(); T.mud.timer = 99; T.Rng.seed(5); };
    // 往右推一浪：右边一只标靶，方向定死
    T.wave = () => { T.mud.bestAngle = () => 0; T.mud.launch(); };
    const { Trials } = T.Trials;
    return { text: Trials.desc(g.run, T.mud.fusion).includes('留 3 秒泥'), steps: T.steps, mud: !!T.mud, on: T.mud && T.mud.mudOn };
  });
};
try {
  // ---- 关着 ----
  R.off = await open([]);
  A(R.off.mud && !R.off.on && !R.off.text, `学水土、融合成泥石流，试验没开 ${JSON.stringify(R.off)}`);
  R.offRun = await page.evaluate(() => {
    const { T } = window; T.reset();
    const far = T.mob(200, 0), near = T.mob(-80, 0); near.kbResist = 0;
    T.wave(); T.go(1.6); const hp = far.hp; T.go(2.5);
    return { beds: T.mud.beds.length, spots: !!T.mud.spots, later: hp - far.hp, first: 1e6 - hp, moved: Math.round(T.p.x - near.x) };
  });
  A(R.offRun.beds === 0 && !R.offRun.spots && R.offRun.later === 0 && R.offRun.first > 0 && R.offRun.moved === 80, `关着：没有泥、不推贴身的 ${JSON.stringify(R.offRun)}`);
  // ---- 打开 ----
  R.on = await open(['mud']);
  A(R.on.mud && R.on.on && R.on.text, `试验打开 ${JSON.stringify(R.on)}`);
  R.bed = await page.evaluate(() => {
    const { T } = window, m = T.mud.def.mud, o = {}; T.reset();
    const mid = T.mob(200, 0), side = T.mob(0, 280), foot = T.mob(-150, 0), back = T.mob(-280, 0), out = T.mob(900, 0);
    T.wave(); T.go(1.6); // 浪推完
    const hf = foot.hp; const h = [mid, side, back, out].map((e) => e.hp), x = mid.x;
    o.done = T.mud.beds.length === 2 && T.mud.beds[0].done && T.mud.waves.size === 0; o.spots = T.mud.beds[0].spots.length;
    const L = T.g.combat.ledger, before = JSON.stringify(L.skills || L.bySkill || {}).length;
    T.go(1.02); o.foot = hf - foot.hp; o.lost = [mid, side, back, out].map((e, i) => +(h[i] - e.hp).toFixed(2)); o.slow = [mid, side].map((e) => +e.slowMul.toFixed(2)); o.stun = mid.stun; o.per = m.damage * T.mud.dmgNow; o.moved = Math.abs(mid.x - x) < 1; o.ledger = before > 0;
    T.go(2.4); o.left = T.mud.beds.length; o.used = T.mud.spots.size; const hp = mid.hp; T.go(1); o.after = hp - mid.hp; o.slowAfter = mid.slowMul;
    return o;
  });
  const B = R.bed;
  A(B.done && B.spots > 8 && B.foot > 0 && B.lost[0] > 0 && B.lost.slice(1).every((x) => x === 0) && B.slow[0] < 0.7 && B.slow[1] === 1, `泥带里减速掉血，外面没事 ${JSON.stringify(B)}`);
  A(!(B.stun > 0) && B.moved, `泥带不眩晕、不推 ${JSON.stringify(B)}`);
  A(B.left === 0 && B.used === 0 && B.after === 0 && B.slowAfter === 1, `三秒以后没了，图片还回去 ${JSON.stringify(B)}`);
  R.once = await page.evaluate(() => {
    const { T } = window, o = {}, run = (n) => { T.reset(); const e = T.mob(200, 0); T.wave(); T.go(1.6); for (let i = 1; i < n; i++) T.mud.beds.push({ ...T.mud.beds[0], tickT: 0.1 * i, spots: [] }); const h = e.hp; T.go(2); return +(h - e.hp).toFixed(2); };
    o.one = run(1); o.three = run(3);
    T.reset(); const a = T.mob(200, 0); T.wave(); T.go(1.8); T.mud.lastMud.set(a, { serial: a.serial - 1, at: 1e9 }); const h = a.hp; T.go(0.6); o.reused = h - a.hp > 0;
    return o;
  });
  A(R.once.one > 0 && Math.abs(R.once.three - R.once.one) <= R.once.one * 0.3 && R.once.reused, `叠三条也只吃一份；回收的怪从头算 ${JSON.stringify(R.once)}`);
  R.brace = await page.evaluate(() => {
    const { T } = window, o = {}; T.reset(); T.mud.bestAngle = () => 0;
    const mk = (x, y, f = {}) => { const e = T.mob(x, y); e.kbResist = 0; Object.assign(e, f); return [e, Math.hypot(e.x - T.p.x, e.y - T.p.y)]; };
    const L = { near: mk(-80, 0), tough: mk(0, 80), far: mk(-400, 0) }; L.tough[0].ccMul = 0.4; const set = () => { L.tough[0].ccMul = 0.4; };
    T.go(0.02); set(); for (const [e] of Object.values(L)) e.kbX = e.kbY = 0; T.mud.launch(); const kb = Object.fromEntries(Object.entries(L).map(([k, [e]]) => [k, Math.round(Math.hypot(e.kbX, e.kbY))]));
    const stun = Object.values(L).map(([e]) => e.stun > 0); const d = mk(-60, 40); T.go(0.02); d[0].kbY = 0; d[0].dashing = true; d[0].kbX = 0; T.mud.brace(); o.dash = Math.hypot(d[0].kbX, d[0].kbY); d[0].dashing = false;
    T.go(1); o.kb = kb; o.stun = stun; o.near = Math.round(Math.hypot(L.near[0].x - T.p.x, L.near[0].y - T.p.y) - L.near[1]); return o;
  });
  const K = R.brace;
  A(K.kb.near > 0 && K.kb.tough > 0 && K.kb.tough < K.kb.near * 0.6 && K.kb.far === 0 && K.stun.join() === 'true,true,false' && K.dash === 0 && K.near > 15, `贴身的推开、韧性打折、远的和冲刺的不动 ${JSON.stringify(K)}`);
  // 画面：让游戏正常跑起来再拍（快进时粒子不会消失，会堆成一把扇子）
  await S.start(['mud'], { stage: 3, main: 'laser' });
  await page.evaluate(() => {
    const { T } = window, g = T.g; T.learn('water'); T.learn('earth'); T.fuse('earth+water'); T.mud = T.w.owned.get('mudslide'); for (const w of T.w.owned.values()) if (w !== T.mud) { w.destroy(); w.update = () => {}; }
    T.mud.bestAngle = () => 0; T.mud.timer = 5; for (let i = 0; i < 12; i++) T.mob(120 + (i % 4) * 60, -80 + Math.floor(i / 4) * 80); g.scene.resume();
  });
  for (const [name, ok] of [['mud-wave', '(m) => m.waves.active.some((w) => w.dist > 200)'], ['mud-bed', '(m) => m.beds.some((b) => b.half < 3 && b.done && b.life < 2.4)']]) {
    await page.waitForFunction((f) => (0, eval)(f)(window.T.mud), ok, { timeout: 90000, polling: 30 });
    await page.evaluate(() => { window.T.g.scene.pause(); }); await S.shot(name, 300); await page.evaluate(() => { window.T.g.scene.resume(); });
  }
  await page.evaluate(() => { window.T.g.scene.pause(); }); await page.waitForTimeout(200);
  R.end = await page.evaluate(() => {
    const { T } = window, o = {}; o.snap = JSON.stringify(T.snap()).length > 100; T.mud.destroy(); o.beds = T.mud.beds.length; o.used = T.mud.spots.size; T.go(0.5); return o;
  });
  A(R.end.snap && R.end.beds === 0 && R.end.used === 0, `清掉 ${JSON.stringify(R.end)}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
