// T-090 元素地块：水洼（电 → 同片地面敌人感电一次、2 秒冷却；冰 → 结冰 3 秒减速 25%、期间不导电、到期还原）、草丛（火 → 烧 4 秒 8 跳、烧尽不复燃）。
//   边界进出、飞行怪、浮空、冲刺免疫、同时命中、派生伤害不再触发 / 不扩散、连锁多跳去重、关掉地块 = 没有地块、离场清理；密集怪群帧耗时对照。
// 用法：node check-terrain.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [];
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const R = {};
let page = null;
const start = async (scene, terrain, main = 'laser') => {
  if (page) await page.close();
  page = await browser.newPage({ viewport: { width: 405, height: 720 } });
  page.on('pageerror', (e) => errs.push(String(e.stack || e)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 30000, polling: 100 });
  await page.evaluate(({ scene, terrain, main }) => { window.__ES.scene.getScene('Menu').scene.start('Game', { trial: true, stage: scene === 'swamp' ? 2 : 1, main, seed: 5, lab: { v: 1, scene, seed: 5, terrain, main, char: 'wanderer', load: null } }); }, { scene, terrain, main });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g.sys.isActive() && g.lab; }, null, { timeout: 20000, polling: 50 });
  await page.evaluate(() => {
    const g = window.__ES; g.loop.sleep();
    const gs = g.scene.getScene('Game');
    const B = (window.__B = { t: performance.now(), gs, p: gs.player, T: gs.terrain, st: gs.combat.status });
    B.step = (n = 1, draw = false) => { for (let i = 0; i < n; i++) { B.t += 1000 / 60; g.scene.update(B.t, 1000 / 60); if (draw) { const r = g.renderer; r.preRender(); g.scene.render(r); r.postRender(); } } };
    B.quiet = () => { for (const i of gs.weapons.owned.values()) i.update = () => {}; };
    B.mk = (x, y, type = 'slime') => { const e = gs.enemies.spawn(type, x, y, 1); e.maxHp = e.hp = 1e6; e.speed = 0; e.kbResist = 1; return e; };
    B.add = (id) => { gs.weapons.add(id); const w = gs.weapons.owned.get(id); w.level = 5; w.update = () => {}; return w; };
  });
};
try {
  await start('swamp', true);
  R.water = await page.evaluate(() => {
    const B = window.__B, { gs, T, st } = B, r = {};
    B.quiet(); gs.enemies.releaseAll();
    const t = T.tiles[0], t1 = T.tiles[1];
    r.view = Object.keys(T.view()[0]).join();
    const ch = B.add('chain'), orb = B.add('orbit');
    const a = B.mk(t.x, t.y), b = B.mk(t.x + 60, t.y), edge = B.mk(t.x + t.r - 2, t.y), outE = B.mk(t.x + t.r + 6, t.y), bat = B.mk(t.x, t.y + 50, 'bat'), far = B.mk(t1.x, t1.y);
    B.step(1);
    const shockCalls = []; const real = st.shock.bind(st); st.shock = (e, x) => { shockCalls.push(e.serial); return real(e, x); };
    let changes = 0; T.onChange = () => { changes++; };
    // 飞行怪在水面上被电：不触发
    ch.hit(bat, 1, 0, 0, 0, { noTrait: true }); r.bat = T.stats.shocks;
    ch.hit(a, 1, 0, 0, 0, { noTrait: true }); ch.hit(b, 1, 0, 0, 0, { noTrait: true }); ch.hit(a, 1, 0, 0, 0, { noTrait: true }); // 连锁多跳同片去重
    r.shock = { shocks: T.stats.shocks, a: a.shock > 0, b: b.shock > 0, edge: edge.shock > 0, out: outE.shock > 0, bat: bat.shock > 0, far: far.shock > 0, calls: shockCalls.length, cd: t.cd, changes };
    B.step(60); ch.hit(a, 1, 0, 0, 0, { noTrait: true }); r.at1 = T.stats.shocks;
    B.step(62); ch.hit(a, 1, 0, 0, 0, { noTrait: true }); r.at2 = T.stats.shocks;
    // 结冰：同一帧先冰后电 → 不导电
    B.step(130);
    const n = T.stats.shocks;
    orb.hit(a, 1, 0, 0, 0, { noTrait: true }); ch.hit(b, 1, 0, 0, 0, { noTrait: true });
    r.ice = { state: t.state, left: t.left, conduct: T.stats.shocks - n };
    for (const e of [a, b, edge, outE, bat]) { e.chill = 0; e.shock = 0; e.frozen = 0; }
    B.step(2);
    r.slow = { a: +b.slowMul.toFixed(2), out: outE.slowMul, bat: bat.slowMul };
    b.x = t.x + t.r + 30; B.step(14); r.leave = b.slowMul; // 离开冰面恢复
    const w = B.mk(t.x - 80, t.y - 40, 'wolf'); /* 旁边没有别的怪，免得推挤影响测速 */ w.speed = 100; B.step(1); w.bState = 2; w.bT = 0.3; w.dashing = true; w.dashPX = null; w.bX = 0; w.bY = 1; const y0 = w.y; B.step(6); r.dash = +((w.y - y0) / 6 * 60).toFixed(0); // 冲刺 640 不减速
    w.dead = true; gs.enemies.pool.release(w);
    B.step(180); r.thaw = { state: t.state, left: t.left };
    b.x = t.x; B.step(1); ch.hit(b, 1, 0, 0, 0, { noTrait: true }); r.again = T.stats.shocks - n;
    a.airborne = 0.5; a.airTime = 0.5; r.air = T.grounded(a);
    return r;
  });
  const w = R.water;
  A(w.view === 'id,kind,x,y,r,state,left,cd', `演出接口 ${w.view}`);
  A(w.bat === 0 && w.shock.shocks === 1 && w.shock.a && w.shock.b && w.shock.edge && !w.shock.out && !w.shock.bat && !w.shock.far && w.shock.calls === 3 && w.shock.cd === 2, `水洼放电一次、边界、飞行、去重 ${JSON.stringify([w.bat, w.shock])}`);
  A(w.at1 === 1 && w.at2 === 2, `放电冷却 2 秒 ${w.at1} ${w.at2}`);
  A(w.ice.state === 'ice' && w.ice.conduct === 0 && w.slow.a === 0.75 && w.slow.out === 1 && w.slow.bat === 1 && w.leave === 1, `结冰减速 25%、不导电、离开恢复 ${JSON.stringify([w.ice, w.slow, w.leave])}`);
  A(Math.abs(w.dash - 640) < 12, `冲刺不吃冰面减速 ${w.dash}`);
  A(w.thaw.state === 'idle' && w.again === 1 && w.air === false, `到期还原、又能导电、浮空不算 ${JSON.stringify([w.thaw, w.again, w.air])}`);

  await start('meadow', true);
  R.grass = await page.evaluate(() => {
    const B = window.__B, { gs, T, st } = B, r = {};
    B.quiet(); gs.enemies.releaseAll();
    const t = T.tiles[0], t1 = T.tiles[1];
    const fl = B.add('flame'), ch = B.add('chain');
    const a = B.mk(t.x, t.y), b = B.mk(t.x + 50, t.y), bat = B.mk(t.x, t.y + 40, 'bat'), far = B.mk(t1.x, t1.y);
    B.step(1);
    ch.hit(a, 1, 0, 0, 0, { noTrait: true }); r.notFire = t.state;
    st.burn(b, 5, 2); r.dot = t.state; B.step(40); r.dot2 = t.state; // 灼烧跳伤害不点燃
    const hits = [];
    gs.bus.on('damage', (ev) => { if (ev.src === '草丛燃烧（地块）') hits.push([ev.e.serial, ev.amount, gs.run.time]); });
    fl.hit(a, 1, 0, 0, 0, { noTrait: true }); fl.hit(b, 1, 0, 0, 0, { noTrait: true }); // 同一帧两次命中
    r.lit = { state: t.state, ignites: T.stats.ignites, left: t.left };
    const t0 = gs.run.time;
    B.step(250);
    const ha = hits.filter((h) => h[0] === a.serial);
    r.burn = { ticks: ha.length, dmg: ha[0] && ha[0][1], first: +(ha[0][2] - t0).toFixed(2), last: +(ha[ha.length - 1][2] - t0).toFixed(2), bat: hits.some((h) => h[0] === bat.serial), far: hits.some((h) => h[0] === far.serial), other: T.tiles.slice(1).map((x) => x.state).join(), burnA: a.burnTime > 0 };
    r.after = t.state;
    fl.hit(a, 1, 0, 0, 0, { noTrait: true }); r.reburn = t.state;
    r.src = gs.combat.ledger.summary().rows.some((x) => x.name === '草丛燃烧（地块）');
    fl.hit(far, 1, 0, 0, 0, { noTrait: true });
    const g = window.__ES.renderer; g.preRender(); window.__ES.scene.render(g); g.postRender();
    return r;
  });
  await page.screenshot({ path: `${out}/terrain-meadow.png`, timeout: 10000 }).catch(() => {});
  const g = R.grass;
  A(g.notFire === 'idle' && g.dot === 'idle' && g.dot2 === 'idle', `电和灼烧跳伤害不点燃 ${JSON.stringify(g)}`);
  A(g.lit.state === 'burning' && g.lit.ignites === 1 && g.lit.left === 4, `火直接命中点燃一次 ${JSON.stringify(g.lit)}`);
  A(g.burn.ticks === 8 && g.burn.dmg === 10 && Math.abs(g.burn.first - 0.5) < 0.05 && Math.abs(g.burn.last - 4) < 0.05 && !g.burn.bat && !g.burn.far && g.burn.other === 'idle,idle,idle' && !g.burn.burnA, `4 秒 8 跳、不打飞行、不扩散、不挂状态 ${JSON.stringify(g.burn)}`);
  A(g.after === 'burnt' && g.reburn === 'burnt' && g.src, `烧尽不复燃、有记账 ${JSON.stringify([g.after, g.reburn, g.src])}`);

  // 关掉地块：没有地块对象；离场后不残留
  await start('swamp', false);
  R.off = await page.evaluate(() => ({ terrain: window.__B.gs.terrain, wave: window.__B.gs.lab.wave.length }));
  A(R.off.terrain === null && R.off.wave === 34, `关掉地块 ${JSON.stringify(R.off)}`);

  // 帧耗时：160 只怪，火 + 冰 + 电 Lv5 全开，240 步含渲染；开 / 关交替各两次取中位
  const perf = async (on) => {
    await start('swamp', on, 'flame');
    return page.evaluate(() => {
      const B = window.__B, gs = B.gs;
      for (const id of ['flame', 'orbit', 'chain']) { if (!gs.weapons.has(id)) gs.weapons.add(id); gs.weapons.owned.get(id).level = 5; }
      const at = [[-210, -230], [230, 200], [260, -250], [-250, 220]]; // 126 只都站在四片水洼里
      for (let i = 0; i < 126; i++) { const a = i * 2.39996, r = 10 + (i % 30) * 3.4, c = at[i % 4]; const e = gs.enemies.spawn('slime', B.p.x + c[0] + Math.cos(a) * r, B.p.y + c[1] + Math.sin(a) * r, 1); e.maxHp = e.hp = 1e7; e.speed = 0; }
      for (const e of gs.enemies.list) e.maxHp = e.hp = 1e7;
      B.step(30, true);
      const ts = [];
      for (let f = 0; f < 240; f++) {
        if (gs.terrain && f % 60 === 0) for (const t of gs.terrain.tiles) if (t.state === 'idle') gs.terrain.set(t, 'ice', 3); // 四片一直结冰 = 最费的情况（每帧四次局部查询）
        const t0 = performance.now(); B.step(1, true); ts.push(performance.now() - t0); }
      ts.sort((a, b) => a - b);
      return { median: +ts[120].toFixed(2), p95: +ts[228].toFixed(2), stats: gs.terrain && { ...gs.terrain.stats } };
    });
  };
  R.perf = { off: [], on: [] };
  for (let i = 0; i < 2; i++) { R.perf.off.push(await perf(false)); R.perf.on.push(await perf(true)); }
  A(R.perf.on.every((x) => x.median < 12), `帧耗时 ${JSON.stringify(R.perf)}`);
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); }
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
