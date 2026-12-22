// T-086 纯风携带状态：来源只取技能直接打上的状态、同类刷新 / 过期再换、每股每目标一次、和原扩散去重、不递归、寒冷只减速不冻、潮湿能传导、
//   两股风能各带不同状态、融合旋风没有携带。
// 对照：火 Lv5 扇形 + 风 Lv5，扇形外敌人 10 秒的总伤 / 灼烧覆盖率 / 帧耗时：关携带、开携带、火焰旋风融合。
// 逐帧手动推进（33.3 ms），每组新页面、同一种子。无头桌面 Chromium，未测真机。
// 用法：node check-wind-carry.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [];
const R = {};
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
let page = null;
const fresh = async () => {
  if (page) await page.close();
  page = await browser.newPage({ viewport: { width: 405, height: 720 } });
  page.on('pageerror', (e) => errs.push(String(e.stack || e)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 30000, polling: 100 });
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').scene.start('Game', { stage: 1, main: 'laser' }); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.character; }, null, { timeout: 20000, polling: 100 });
  await page.evaluate(async () => {
    const { Rng } = await import('./src/core/rng.js');
    const { WEAPONS } = await import('./src/config/weapons.js');
    const { PAIRS } = await import('./src/config/fusions.js');
    const game = window.__ES;
    game.loop.sleep();
    const gs = game.scene.getScene('Game'), p = gs.player;
    Rng.seed(8601);
    gs.spawner.update = () => {}; gs.bosses.update = () => {}; gs.openLevelUp = () => {}; gs.openRelic = () => {}; gs.xp.add = () => {};
    p.takeDamage = () => false;
    gs.enemies.releaseAll();
    gs.weapons.owned.get('laser').update = () => {};
    const B = (window.__B = { t: 0, gs, p, WEAPONS, PAIRS, st: gs.combat.status });
    B.step = (n = 1, draw = false) => { for (let i = 0; i < n; i++) { B.t += 1000 / 30; game.scene.update(B.t, 1000 / 30); if (draw) { const r = game.renderer; r.preRender(); game.scene.render(r); r.postRender(); } } };
    B.dummy = (dx, dy, hp = 1e6) => { const e = gs.enemies.spawn('slime', p.x + dx, p.y + dy, 1); e.maxHp = e.hp = hp; e.speed = 0; e.kbResist = 1; return e; };
    B.add = (id) => { gs.weapons.add(id); const w = gs.weapons.owned.get(id); w.level = 5; return w; };
  });
};
try {
  await fresh();
  R.rules = await page.evaluate(() => {
    const B = window.__B, st = B.st, r = {};
    const tor = B.add('tornado');
    tor.update = () => {};
    const cfg = tor.dv('carryStatus');
    const wind = () => { const t = tor.spawn(0, 1); t.x = t.cx = B.p.x; return t; };
    // 直接走命中流程（和 updateTornados 里同一顺序）
    const strike = (t, e) => { const s = tor.carryTake(t, e, cfg); tor.carrying = t; tor.hit(e, 5, t.x, t.y, 0); tor.carrying = null; if (!s) tor.carryGive(t, e); };
    const src = B.dummy(60, 0), far = B.dummy(700, 0), far2 = B.dummy(-700, 0), near = B.dummy(130, 0);
    B.step(1);
    const prev = B.gs.combat.hitSrc;
    B.gs.combat.hitSrc = '测试火';
    for (let i = 0; i < 4; i++) st.burnStack(src, 10, 3, 5);
    B.gs.combat.hitSrc = prev;
    const t = wind();
    strike(t, src);
    r.take = { kind: t.carry.kind, layers: t.carry.layers, src: t.carry.src, srcStacks: src.burnStacks };
    r.nearSwirled = { burn: near.burnTime > 0, stacks: near.burnStacks };
    strike(t, near); // 扩散给过 → 携带不再加
    r.dedupe = { stacks: near.burnStacks, given: t.given.has(near.serial) };
    t.carry.t = 0.4;
    strike(t, far);
    r.give = { stacks: far.burnStacks, src: far.burnSrc, t: t.carry.t };
    r.farNative = st.nativeKinds(far, []).join();
    // 不递归：另一股风打 far，不能从它身上取，也不能把它扩散出去
    const beside = B.dummy(740, 60);
    B.step(1);
    const t2 = wind();
    strike(t2, far);
    r.recur = { carry: t2.carry, beside: beside.burnTime > 0 };
    // 再挂一次无效
    far.burnStacks = 1; strike(t, far); r.once = far.burnStacks;
    // 带着火时遇到毒：不换；过期后再换
    st.poisonStack(far2, 7, 4, 10);
    strike(t, far2);
    r.noSwitch = t.carry.kind;
    t.carry = null;
    strike(t, far2);
    r.switched = t.carry && t.carry.kind;
    const pz = B.dummy(0, 900); B.step(1); strike(t, pz); r.poison = pz.poison;
    // 寒冷：只减速、不叠层、反复不冻
    const cold = B.dummy(0, -900); st.chill(cold, 1); B.step(1);
    const t3 = wind(); strike(t3, cold); r.coldKind = t3.carry && t3.carry.kind;
    const c2 = B.dummy(900, 900); B.step(1);
    for (let i = 0; i < 6; i++) { const w = wind(); w.carry = { ...t3.carry }; strike(w, c2); }
    B.step(1);
    r.cold = { chill: c2.chill, frozen: c2.frozen > 0, slow: +c2.slowMul.toFixed(2) };
    // 潮湿：能触发传导
    const wet = B.dummy(-900, 900); st.wet(wet); B.step(1);
    const t4 = wind(); strike(t4, wet);
    const w2 = B.dummy(-900, -900); B.step(1); strike(t4, w2);
    r.wet = { kind: t4.carry.kind, wet: w2.wet > 0 };
    // 感电不带
    const zap = B.dummy(1200, 0); st.shock(zap); B.step(1);
    const t5 = wind(); strike(t5, zap); r.shock = t5.carry;
    // 两股风优先带不同的
    tor.pool.forEachActive((x) => tor.release(x));
    const both = B.dummy(0, 1300); st.burnStack(both, 5, 3, 5); st.wet(both); B.step(1);
    const a = wind(), b = wind();
    strike(a, both); strike(b, both);
    r.two = [a.carry && a.carry.kind, b.carry && b.carry.kind];
    // 融合后没有携带
    tor.fuse('fire', B.PAIRS.find((x) => x.els.includes('fire') && x.els.includes('wind')));
    r.fused = tor.dv('carryStatus') || null;
    return r;
  });
  const r = R.rules;
  A(r.take.kind === 'burn' && r.take.layers === 2 && r.take.src === '测试火' && r.take.srcStacks === 4, `带走灼烧、最多两层、保留来源、来源自己不变 ${JSON.stringify(r.take)}`);
  A(r.nearSwirled.burn && r.dedupe.stacks === r.nearSwirled.stacks && !r.dedupe.given, `和原扩散去重 ${JSON.stringify([r.nearSwirled, r.dedupe])}`);
  A(r.give.stacks === 2 && r.give.src === '测试火' && r.farNative === '', `挂给新目标，算传播产物 ${JSON.stringify([r.give, r.farNative])}`);
  A(r.recur.carry === null && r.recur.beside === false, `不递归 ${JSON.stringify(r.recur)}`);
  A(r.once === 1, `每股对每目标一次 ${r.once}`);
  A(r.noSwitch === 'burn' && r.switched === 'poison' && r.poison === 1, `没过期不换、过期再换、毒一层 ${JSON.stringify([r.noSwitch, r.switched, r.poison])}`);
  A(r.coldKind === 'chill' && r.cold.chill === 0 && !r.cold.frozen && r.cold.slow < 1, `寒冷只减速不冻 ${JSON.stringify([r.coldKind, r.cold])}`);
  A(r.wet.kind === 'wet' && r.wet.wet && r.shock === null, `潮湿能带、感电不带 ${JSON.stringify([r.wet, r.shock])}`);
  A(r.two[0] && r.two[1] && r.two[0] !== r.two[1], `两股风各带不同状态 ${JSON.stringify(r.two)}`);
  A(r.fused === null, '融合旋风没有携带');

  const scene = async (mode) => {
    await fresh();
    return page.evaluate((mode) => {
      const B = window.__B, gs = B.gs;
      const keep = B.WEAPONS.tornado.pure.carryStatus;
      if (mode === 'off') delete B.WEAPONS.tornado.pure.carryStatus;
      const flame = B.add('flame'), tor = B.add('tornado');
      if (mode === 'fusion') { gs.weapons.fuse('tornado', 'flame', B.PAIRS.find((x) => x.els.includes('fire') && x.els.includes('wind'))); }
      void flame;
      // 扇形内一团（右侧 120～210），扇形外沿同方向往外铺开（330～560），另一侧零散
      const inside = [], outside = [];
      for (let i = 0; i < 16; i++) inside.push(B.dummy(120 + (i % 4) * 30, -45 + Math.floor(i / 4) * 30));
      for (let i = 0; i < 30; i++) outside.push(B.dummy(330 + (i % 6) * 46, -110 + Math.floor(i / 6) * 55));
      const hp0 = outside.reduce((s, e) => s + e.hp, 0), in0 = inside.reduce((s, e) => s + e.hp, 0);
      const times = []; let burn = 0;
      for (let f = 0; f < 300; f++) {
        const t0 = performance.now(); B.step(1, true); times.push(performance.now() - t0);
        burn += outside.filter((e) => e.burnTime > 0).length / outside.length;
      }
      times.sort((a, b) => a - b);
      B.WEAPONS.tornado.pure.carryStatus = keep;
      return { mode, outside: Math.round(hp0 - outside.reduce((s, e) => s + e.hp, 0)), inside: Math.round(in0 - inside.reduce((s, e) => s + e.hp, 0)), burnCover: +(burn / 300).toFixed(3),
        gives: tor.carryGives || 0, picks: tor.carryPicks || 0, median: +times[150].toFixed(2), p95: +times[285].toFixed(2) };
    }, mode);
  };
  R.off = await scene('off');
  R.on = await scene('on');
  await page.screenshot({ path: `${out}/wind-carry.png`, timeout: 10000 }).catch(() => {}); // 循环睡着时偶尔截不到，不影响断言
  R.fusion = await scene('fusion');
  A(R.on.gives > 0 && R.on.outside > R.off.outside && R.on.burnCover > R.off.burnCover, `扇形外收益 ${JSON.stringify([R.off, R.on])}`);
  A(R.on.outside < R.fusion.outside, `不超过火焰旋风 ${JSON.stringify([R.on, R.fusion])}`);
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); }
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
