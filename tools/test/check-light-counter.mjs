// 光克制瞬移怪（ES-COUNTER-01，systems/behaviors.js；负责人 12-24：第五关那种「隐身」的怪，对应的机制需要有对应的克制方式）：
//   1. 没带光系技能：和原来一样，不亮落点，直接瞬移到身边
//   2. 带着光（起始技能 / 副技能融合进来的都算）：瞬移前 0.9 秒亮出落点，地点定死，真的落在那里；主角走开了它也不跟着改
//   3. 落地后光束优先转过去照它（正在打的小怪放一边）；精英 / 首领还是更优先
//   4. 被光打中：2 秒内不瞬移，亮出来的落点作废；一直照着就一直不能瞬移；别的元素打中不影响
//   5. 土打中：落点作废、重新计时；冻住的时候倒计时停下
//   6. 对象池复用：换成别的怪以后不留标记；第 5 / 7 关开场提示里写了；第一次被瞬移贴身时出一次说明
//   截图 light-aim.png / light-hold.png
// 用法（CI：tools/test/ci.sh）：node check-light-counter.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M04
 * @feature ES-COUNTER-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends M04/behaviors, M03/laser, M05/LIGHT_HOLD
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [], R = {};
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
// 开一局（不刷怪、主角不掉血），手动推进时间
const open = async (main, stage = 5) => {
  await page.evaluate(({ main, stage }) => { const sc = window.__ES.scene; window.__oldRun = sc.getScene('Game').run; window.__ES.loop.wake(); sc.getScenes(true)[0].scene.start('Game', { stage, main, trial: true, seed: 5 }); }, { main, stage });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run && g.run !== window.__oldRun; }, null, { timeout: 25000, polling: 50 });
  await page.evaluate(async () => {
    const { LIGHT_HOLD, ENEMIES } = await import('./src/config/enemies.js');
    const { pairByKey } = await import('./src/config/fusions.js');
    const game = window.__ES, g = game.scene.getScene('Game'), p = g.player;
    game.loop.sleep();
    g.spawner.update = () => {}; g.bosses.update = () => {}; g.enemies.releaseAll();
    g.openLevelUp = () => {}; g.xp.add = () => {}; p.takeDamage = () => false;
    let t = 1e6;
    const S = (window.__L = {
      g, p, W: LIGHT_HOLD, def: ENEMIES.wisp.behavior, pairByKey,
      step: (sec) => { for (let i = Math.round(sec * 60); i > 0; i--) { t += 1000 / 60; game.scene.update(t, 1000 / 60); } },
      draw: () => { const r = game.renderer; r.preRender(); game.scene.render(r); r.postRender(); },
      // 站着不动的靶子：type 种怪放在主角旁边 (dx, dy)，bT 秒后要瞬移
      put: (type, dx, dy, bT = 2) => { const e = g.enemies.spawn(type, p.x + dx, p.y + dy, 1000); e.speed = 0; e.bT = bT; return e; },
      quiet: () => { for (const w of g.weapons.owned.values()) w.update = () => {}; }, // 技能不出手
      clear: () => { g.enemies.releaseAll(); g.behaviors.clear(); },
    });
    S.step(0.5);
  });
};
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 30000, polling: 100 });

  // 1) 没有光：不亮落点
  await open('flame');
  R.none = await page.evaluate(() => {
    const L = window.__L, b = L.g.behaviors; L.quiet();
    const e = L.put('wisp', 300, 0, 1.5);
    let mark = 0; const t0 = b.stats.blinks;
    for (let i = 0; i < 40 && b.stats.blinks === t0; i++) { L.step(0.05); if (e.bState === 1) mark++; }
    const d = Math.hypot(e.x - L.p.x, e.y - L.p.y);
    // 首局提示：训练场不出，这里打开看一眼
    const ft = L.g.firstTips; ft.enabled = true; L.step(0.7);
    const tip = { on: ft.cur === 'blink' || ft.queue.includes('blink'), name: b.blinkName }; ft.enabled = false; ft.queue.length = 0;
    return { lit: b.lit, mark, blinks: b.stats.blinks - t0, d, near: L.def.near, spot: e.spotT, aimed: b.stats.aimed, tip };
  });
  A(!R.none.lit && R.none.mark === 0 && R.none.blinks === 1 && R.none.aimed === 0 && !(R.none.spot > 0) && R.none.d >= R.none.near[0] - 3 && R.none.d <= R.none.near[1] + 3, `没带光：不亮落点，照旧瞬移到身边 ${JSON.stringify(R.none)}`);
  A(R.none.tip.on && R.none.tip.name === '雷灵', `第一次被瞬移贴身时出说明 ${JSON.stringify(R.none.tip)}`);
  // 融合进来的光也算（炽光火：主体是激光；这里只看 hasElement）
  R.fused = await page.evaluate(() => {
    const L = window.__L, g = L.g; L.clear();
    g.weapons.add('laser'); L.quiet(); L.step(0.4); const plain = g.behaviors.lit;
    for (const w of [...g.weapons.owned.values()]) if (w.id === 'laser') g.weapons.owned.delete('laser');
    L.step(0.4); const gone = g.behaviors.lit;
    const w = g.weapons.owned.get('flame'), old = w.hasElement; w.hasElement = (el) => el === 'light' || old.call(w, el);
    L.step(0.4); const mixed = g.behaviors.lit; delete w.hasElement;
    return { plain, gone, mixed };
  });
  A(R.fused.plain && !R.fused.gone && R.fused.mixed, `带没带光随时更新，融合的也算 ${JSON.stringify(R.fused)}`);

  // 2) 有光：提前 0.9 秒亮出来，地点定死
  await open('laser');
  R.aim = await page.evaluate(() => {
    const L = window.__L, g = L.g, b = g.behaviors, p = L.p; L.quiet();
    const e = L.put('wisp', 420, 0, 1.6);
    let at = null, held = 0; const n0 = b.stats.blinks;
    for (let i = 0; i < 200 && b.stats.blinks === n0; i++) {
      L.step(1 / 60);
      if (e.bState === 1) { held += 1 / 60; if (!at) { at = { x: e.bX, y: e.bY, d: Math.hypot(e.bX - p.x, e.bY - p.y) }; } }
      if (at && held > 0.3 && !window.__shot) { window.__shot = true; p.sprite.setPosition(p.x + 160, p.y); } // 看到落点就走开
    }
    window.__shot = false;
    return { lit: b.lit, held, at, x: e.x, y: e.y, far: Math.hypot(e.x - p.x, e.y - p.y), spot: e.spotT, state: e.bState, moved: Math.round(p.x), harmless: e.harmlessT };
  });
  A(R.aim.lit && Math.abs(R.aim.held - 0.9) < 0.05, `提前 0.9 秒亮出落点（${R.aim.held}）`);
  A(R.aim.at && R.aim.at.d >= 125 && R.aim.at.d <= 195 && R.aim.moved > 100 && Math.hypot(R.aim.x - R.aim.at.x, R.aim.y - R.aim.at.y) < 4 && R.aim.spot > 1 && R.aim.state === 0 && R.aim.harmless > 0, `真的落在亮出来的地方，走开了不跟着改 ${JSON.stringify(R.aim)}`);

  // 截图：三只雷灵的落点（同一刻不同进度）
  await open('laser');
  await page.evaluate(() => {
    const L = window.__L; L.quiet();
    for (const [a, bT] of [[0.2, 0.95], [2.3, 1.25], [4.2, 1.6]]) L.put('wisp', Math.cos(a) * 250, Math.sin(a) * 300, bT);
    L.step(0.72); L.draw();
  });
  await page.waitForTimeout(120);
  await page.screenshot({ path: `${out}/light-aim.png` });

  // 3) 光束优先照刚落地的
  await open('laser');
  R.turn = await page.evaluate(() => {
    const L = window.__L, g = L.g, p = L.p, w = g.weapons.owned.get('laser');
    const near = L.put('slime', 60, 0); // 一直在打的小怪
    L.step(0.5);
    const before = w.beams[0].target === near;
    const e = L.put('wisp', 420, 60, 1.0);
    const b = g.behaviors, n0 = b.stats.blinks;
    let k = 0; while (b.stats.blinks === n0 && k++ < 200) L.step(1 / 60);
    let t = 0; while (w.beams[0].target !== e && t < 1.5) { L.step(1 / 60); t += 1 / 60; }
    const turned = w.beams[0].target === e;
    L.step(0.6);
    const lit = e.litT, exposed = b.stats.exposed;
    // 被照着就一直不能瞬移：搬远再推进 4 秒（原来 3.6 秒一次）
    const n1 = b.stats.blinks; for (let i = 0; i < 40; i++) { e.x = p.x + 150; e.y = p.y; L.step(0.1); }
    const kept = b.stats.blinks - n1, still = w.beams[0].target === e;
    // 精英还是更优先
    const el = L.put('slime', 100, 0); el.elite = true; L.step(0.4);
    return { before, turned, t: +t.toFixed(2), lit, exposed, kept, still, elite: w.beams[0].target === e || w.beams[0].target === el };
  });
  A(R.turn.before && R.turn.turned && R.turn.t <= 0.35, `落地后光束马上转过去 ${JSON.stringify(R.turn)}`);
  A(R.turn.lit > 1.5 && R.turn.exposed >= 1 && R.turn.kept === 0 && R.turn.still, `被光照着一直不能瞬移 ${JSON.stringify(R.turn)}`);
  await page.evaluate(() => window.__L.draw());
  await page.waitForTimeout(120);
  await page.screenshot({ path: `${out}/light-hold.png` });

  // 4) 光打中作废落点、2 秒内不瞬移；5) 别的元素不影响，土重新计时，冻住停表
  await open('laser');
  R.hit = await page.evaluate(() => {
    const L = window.__L, g = L.g, c = g.combat, b = g.behaviors, p = L.p; L.quiet();
    const las = g.weapons.owned.get('laser');
    g.weapons.add('flame'); g.weapons.add('guard'); L.quiet();
    const fl = g.weapons.owned.get('flame'), gd = g.weapons.owned.get('guard');
    const fresh = () => { L.clear(); const e = L.put('wisp', 420, 0, 0.95); L.step(0.2); return e; };
    const hit = (w, e) => { const old = b.combat; c.hit(e, 1, { weapon: w, element: w.def.element || w.def.mainElement, x: p.x, y: p.y }); return old; };
    const until = (e, max) => { const n = b.stats.blinks; let t = 0; while (b.stats.blinks === n && t < max) { L.step(1 / 60); t += 1 / 60; } return +t.toFixed(2); };
    const out = {};
    let e = fresh(); out.aimed = e.bState; las.hit(e, 1, p.x, p.y, 0); out.after = { state: e.bState, bT: +e.bT.toFixed(2), lit: e.litT }; out.wait = until(e, 4);
    e = fresh(); const s0 = e.bState; fl.hit(e, 1, p.x, p.y, 0); out.fire = { s0, s1: e.bState, lit: e.litT, wait: until(e, 4) };
    e = fresh(); gd.hit(e, 1, p.x, p.y, 0); out.earth = { state: e.bState, bT: +e.bT.toFixed(2) };
    e = fresh(); e.frozen = 1; const t0 = e.bT; L.step(0.5); out.frozen = { same: Math.abs(e.bT - t0) < 1e-9, state: e.bState }; e.frozen = 0; out.frozen.wait = until(e, 2);
    // 6) 对象池：带着标记死掉 → 换成史莱姆不留标记、也不会被画圈
    e = fresh(); las.hit(e, 1, p.x, p.y, 0); const ref = e; g.enemies.releaseAll();
    let again = null; for (let i = 0; i < 6 && again !== ref; i++) again = g.enemies.spawn('slime', p.x + 200, p.y, 1);
    out.reuse = { same: again === ref, lit: again.litT, spot: again.spotT, state: again.bState };
    return out;
  });
  A(R.hit.aimed === 1 && R.hit.after.state === 0 && R.hit.after.bT === 2 && R.hit.after.lit === 2 && Math.abs(R.hit.wait - 2) < 0.06, `被光打中：落点作废，2 秒后才瞬移 ${JSON.stringify(R.hit)}`);
  A(R.hit.fire.s0 === 1 && R.hit.fire.s1 === 1 && !(R.hit.fire.lit > 0) && R.hit.fire.wait < 0.95, `火打中不影响 ${JSON.stringify(R.hit.fire)}`);
  A(R.hit.earth.state === 0 && R.hit.earth.bT > 3, `土打中：作废并重新计时 ${JSON.stringify(R.hit.earth)}`);
  A(R.hit.frozen.same && R.hit.frozen.state === 1 && R.hit.frozen.wait < 0.95, `冻住时停表，解冻后接着来 ${JSON.stringify(R.hit.frozen)}`);
  A(R.hit.reuse.same && R.hit.reuse.lit === 0 && R.hit.reuse.spot === 0 && R.hit.reuse.state === 0, `换成别的怪不留标记 ${JSON.stringify(R.hit.reuse)}`);

  // 开场提示
  R.tips = await page.evaluate(async () => {
    const { stageTips } = await import('./src/scenes/HudScene.js'); const { stageAt } = await import('./src/config/stages.js'); const { MAIN_ELEMENTS } = await import('./src/config/elements.js');
    const names = Object.fromEntries(Object.entries(MAIN_ELEMENTS).map(([k, v]) => [k, v.name]));
    return [1, 2, 3, 4, 5, 6, 7].map((n) => stageTips(stageAt(n), names));
  });
  A(R.tips[4].some((t) => t.includes('雷灵') && t.includes('光')) && R.tips[6].some((t) => t.includes('暗影') && t.includes('光')) && !R.tips[0].some((t) => t.includes('瞬移')), `第 5 / 7 关开场提示 ${JSON.stringify(R.tips)}`);
} catch (e) { errs.push(String(e.stack || e)); }
console.log(JSON.stringify({ errors: errs, ...R }, null, 1));
await browser.close();
process.exit(errs.length ? 1 : 0);
