// ES-BAL-13（负责人 12-24 同意改的五条单元素数值）：
//   1. 九个元素的纯技能表：1 → 5 级伤害只升不降（改 1 级或满级时中间几级要一起挪）
//   2. 融合不受影响：每个融合的主体仍读原来的 levels，毒沼融合照旧每团都打
//   3. 纯毒：五团叠在一起，同一只怪每 0.5 秒只吃一团
//   4. 冰的觉醒加成补回来：两条路线点满以后每下伤害和原来一样；水、光满级不变
//   5. 真的打一下：纯技能打出来的伤害 = 纯技能表，融合打出来的 = 融合表 × 融合倍数
// 用法（CI：tools/test/ci.sh）：node check-pure-tables.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [], A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
let R = {};
try {
  const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
  page.on('pageerror', (e) => errs.push(String(e.stack || e)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 30000, polling: 100 });
  await page.evaluate(async () => { const { Energy } = await import('./src/systems/energy.js'); Energy.canStart = () => true; window.__ES.scene.getScene('Menu').startStage(1, true, 'laser'); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run && g.run.time < 1; }, null, { timeout: 20000, polling: 100 });
  R = await page.evaluate(async () => {
    const { WEAPONS } = await import('./src/config/weapons.js');
    const { PAIRS, elementOfSkill } = await import('./src/config/fusions.js');
    const { awakenDef, routesOf } = await import('./src/config/mains.js');
    const game = window.__ES, gs = game.scene.getScene('Game'), w = gs.weapons, r = {};
    game.loop.sleep();
    gs.spawner.update = () => {}; gs.openLevelUp = () => {}; gs.openRelic = () => {}; gs.openActiveTip = () => {}; gs.xp.add = () => {};
    gs.player.takeDamage = () => false;
    const dmg = (L) => L.dps ?? L.damage;
    const NINE = ['laser', 'voidorb', 'flame', 'nova', 'chain', 'tornado', 'orbit', 'trail', 'guard'];
    const clear = () => { gs.enemies.releaseAll(); for (const i of w.owned.values()) i.destroy(); w.owned.clear(); w.consumed.clear(); };
    const pure = (id, lv) => { clear(); w.starter = 'none'; w.add(id); const i = w.owned.get(id); i.level = lv; return i; };
    const fused = (p) => { const i = pure(p.host, 5); i.fuse(p.els.find((e) => e !== elementOfSkill(WEAPONS[p.host])), p); return i; };

    r.tables = Object.fromEntries(NINE.map((id) => [id, [1, 2, 3, 4, 5].map((lv) => dmg(pure(id, lv).stats))]));
    // 黑洞：中间和边上分开看，每升一级两头都不能变少（ES-HOLE-01）
    for (const k of ['near', 'far']) r.tables[`voidorb ${k}`] = [1, 2, 3, 4, 5].map((lv) => { const i = pure('voidorb', lv), H = i.place({ x: 0, y: 0, r: 100, vx: 0, vy: 0 }, 130); return +(i.stats.damage * H[k]).toFixed(2); });
    r.fusions = [];
    for (const p of PAIRS) {
      if (p.reserved || p.result || !WEAPONS[p.host]) continue;
      const i = fused(p);
      r.fusions.push({ name: p.name, host: p.host, old: i.stats === WEAPONS[p.host].levels[4], stack: p.host === 'trail' ? i.dv('stack') : undefined });
    }
    // 五团毒沼叠在一只怪脚下 1.5 秒打几下
    const patches = (t) => {
      const e = gs.enemies.spawn('slime', gs.player.x + 60, gs.player.y, 1e6);
      gs.enemies.update(0); e.speed = 0;
      let n = 0;
      t.hit = (x) => { if (x === e) n++; };
      for (let k = 0; k < 5; k++) t.drop(e.x, e.y);
      for (let k = 0; k < 90; k++) t.updatePatches(1 / 60);
      return n;
    };
    r.patchPure = patches(pure('trail', 5));
    const bog = PAIRS.find((p) => p.host === 'trail' && !p.reserved);
    r.bog = bog && bog.name;
    r.patchFused = patches(fused(bog));
    // 觉醒两档的合计倍数
    r.awaken = Object.fromEntries(NINE.flatMap((id) => routesOf(id).map((x) => [x.id, +(awakenDef(id, x.id, 0).dmgMul * awakenDef(id, x.id, 1).dmgMul).toFixed(3)])));
    // 真的打一下：记 combat.hit 收到的伤害
    const seen = [], real = gs.combat.hit.bind(gs.combat);
    gs.combat.hit = (e, a, o) => { seen.push(a); return real(e, a, o); };
    const one = (inst) => { const e = gs.enemies.spawn('slime', gs.player.x + 40, gs.player.y, 1e6); seen.length = 0; inst.hit(e, inst.stats.damage, 0, 0, 0, { noTrait: true, noReact: true }); return +seen[0].toFixed(2); };
    const study = (i) => i.studyMul();
    r.real = {};
    for (const id of ['nova', 'tornado', 'orbit', 'guard', 'trail']) {
      const a = pure(id, 5), x = { pure: one(a), wantPure: +(a.stats.damage * study(a)).toFixed(2) };
      const p = PAIRS.find((q) => q.host === id && !q.reserved && !q.result), b = fused(p);
      x.fusion = p.name; x.fused = one(b); x.wantFused = +(WEAPONS[id].levels[4].damage * (p.dmgMul ?? 1) * study(b)).toFixed(2);
      r.real[id] = x;
    }
    clear();
    return r;
  });
  for (const [id, T] of Object.entries(R.tables)) A(T.every((v, i) => v > 0 && (!i || v >= T[i - 1])), `${id} 1～5 级伤害只升不降 ${T}`);
  const T = R.tables;
  A(T.laser.join() === '96,110,127,146,169' && T.nova.join() === '20,21,22,23,24' && T.tornado.join() === '12,16,20,26,36' && T.orbit.join() === '18,20,22,25,28' && T.guard.join() === '45,47,49,51,54', `五条数值 ${JSON.stringify(T)}`);
  A(R.fusions.length >= 20 && R.fusions.every((f) => f.old), `融合照旧读原来的表 ${JSON.stringify(R.fusions.filter((f) => !f.old))}`);
  A(R.fusions.filter((f) => f.host === 'trail').every((f) => f.stack === 'all'), '融合的毒沼照旧叠着算');
  A(R.patchPure >= 3 && R.patchPure <= 4 && R.patchFused >= 15, `五团叠在一起 1.5 秒打几下：纯毒 ${R.patchPure}、${R.bog} ${R.patchFused}`);
  const near = (a, b) => Math.abs(a / b - 1) < 0.02;
  A(near(28 * R.awaken['ice.defense'], 40 * 1.2 * 1.3) && near(28 * R.awaken['ice.offense'], 40), `冰觉醒以后和原来一样 ${JSON.stringify(R.awaken)}`);
  for (const [id, x] of Object.entries(R.real)) A(near(x.pure, x.wantPure) && near(x.fused, x.wantFused), `${id} 真的打一下 ${JSON.stringify(x)}`);
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
