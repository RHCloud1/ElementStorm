// T-100 火焰近身判定：纯火 / 冥焰 / 腐炎 / 冰火 × 上下左右，锁定喷射方向，3 秒内数每个位置的直接命中，灼烧和毒地分开记；
// 另查扇形边缘、远端、正后方范围没变，双向喷射贴身不双算，冰火拦弹没变。用法：node check-flame-near.mjs [url] [outDir]
/**
 * @module M03
 * @feature ES-FIRE-03.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见 weapons/flame.js hitCone
 * @depends M03/flame.hitCone
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [], R = {};
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const start = async (main) => {
  await page.evaluate(() => { const g = window.__ES; g.loop.wake(); const sm = g.scene; for (const k of ['LevelUp', 'GameOver', 'Hud', 'Game', 'ActiveTip']) if (sm.isActive(k) || sm.isPaused(k)) sm.stop(k); sm.start('Menu'); });
  await page.waitForFunction(() => window.__ES.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 30000, polling: 100 });
  await page.evaluate((m) => window.__ES.scene.getScene('Menu').startStage(1, true, m), main);
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run && g.run.time < 1; }, null, { timeout: 30000, polling: 100 });
};
const run = (key, twin) => page.evaluate(async ({ key, twin }) => {
  const { pairByKey } = await import('./src/config/fusions.js');
  const g = window.__ES, gs = g.scene.getScene('Game'), p = gs.player, out = {};
  g.loop.sleep();
  gs.spawner.update = () => {}; gs.bosses.update = () => {}; if (gs.encounters) gs.encounters.update = () => {}; gs.openLevelUp = () => {};
  p.takeDamage = () => false;
  if (!gs.weapons.owned.has('flame')) gs.weapons.add('flame');
  for (const [id, w] of gs.weapons.owned) if (id !== 'flame') w.update = () => {};
  const f = gs.weapons.owned.get('flame');
  f.level = 5;
  if (key) f.fuse(key.split('+').find((x) => x !== 'fire'), pairByKey(key));
  if (twin) { const mod = f.mod.bind(f); f.mod = (k, d) => (k === 'twinCone' ? true : mod(k, d)); }
  let cone = false;
  const upd = f.update.bind(f); // 怪叠在一起会互相推开：火焰结算前放回原位，只量判定范围
  f.update = (dt) => { for (const r of rows) { r.e.x = r.x; r.e.y = r.y; r.e.kbX = r.e.kbY = 0; } upd(dt); };
  const hc = f.hitCone.bind(f), hit = f.hit.bind(f), dmg = gs.combat.damage.bind(gs.combat);
  let rows = [];
  const row = (e) => rows.find((r) => r.e === e && r.serial === e.serial);
  f.hitCone = (...a) => { cone = true; hc(...a); cone = false; };
  f.hit = (e, ...a) => { const r = row(e); if (r) r[cone ? 'direct' : 'pool']++; return hit(e, ...a); };
  gs.combat.damage = (e, amt, o = {}) => { const r = row(e); if (r && o.src && o.fx === 'fire') r.burn++; return dmg(e, amt, o); };
  const DIRS = { right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 };
  let t = performance.now();
  for (const [dir, a] of Object.entries(DIRS)) {
    gs.enemies.releaseAll();
    f.aim = () => { f.want = a; };
    f.angle = f.want = a;
    f.tickT = 0.05;
    const L = f.length, half = f.half, ox = Math.cos(a) * 14, oy = -8 + Math.sin(a) * 14;
    const along = (d) => [Math.cos(a) * d, Math.sin(a) * d], polar = (d, b) => [ox + Math.cos(a + b) * d, oy + Math.sin(a + b) * d];
    const slack = Math.atan2(14, 120);
    const at = { n0: along(0), n8: along(8), n14: along(14), n16: along(16), n22: along(22), mid: polar(120, 0), edgeIn: polar(120, half + slack * 0.5), edgeOut: polar(120, half + slack + 0.2),
      far: polar(L - 4, 0), farOut: polar(L + 24, 0), back10: along(-10), back16: along(-16), back40: along(-40), back120: polar(-120, 0) };
    rows = Object.entries(at).map(([name, [x, y]]) => { const e = gs.enemies.spawn('slime', p.x + x, p.y + y, 1); e.maxHp = e.hp = 1e9; e.speed = 0; e.kbResist = 1; e.radius = 14; return { name, e, serial: e.serial, x: p.x + x, y: p.y + y, direct: 0, pool: 0, burn: 0 }; });
    for (let i = 0; i < 180; i++) { t += 1000 / 60; g.scene.update(t, 1000 / 60); }
    out[dir] = Object.fromEntries(rows.map((r) => [r.name, [r.direct, r.pool, r.burn]]));
  }
  if (key === 'fire+ice') { // 拦弹：扇形里的打碎，贴身段和背后的照旧不拦
    const vis = { setVisible() {} };
    const mk = (x, y) => ({ life: 1, x: p.x + x, y: p.y + y, radius: 6, glow: vis, core: vis });
    f.aim = () => { f.want = 0; }; f.angle = f.want = 0;
    const shots = { front: mk(100, -8), core: mk(0, 0), back: mk(-60, 0) }, list = gs.behaviors.shots;
    list.push(...Object.values(shots)); f.tickT = 0; f.update(1 / 60);
    out.block = Object.fromEntries(Object.entries(shots).map(([k, s]) => [k, s.life === 0]));
    for (const s of Object.values(shots)) list.splice(list.indexOf(s), 1);
  }
  return out;
}, { key, twin });
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 30000, polling: 100 });
  for (const [name, key, twin] of [['纯火', null, false], ['冥焰', 'fire+void', false], ['腐炎', 'fire+poison', false], ['冰火', 'fire+ice', false], ['双向', null, true]]) {
    await start(twin || !key ? 'flame' : 'laser');
    const r = (R[name] = await run(key, twin));
    for (const dir of ['right', 'down', 'left', 'up']) {
      const d = r[dir], c = (k) => d[k][0], n = c('mid');
      A(n >= 15, `${name} ${dir} 正面命中 ${n}`);
      for (const k of ['n0', 'n8', 'n14', 'n16', 'n22', 'edgeIn', 'far']) A(Math.abs(c(k) - n) <= 1, `${name} ${dir} ${k} 和正面一样 ${c(k)} / ${n}`);
      for (const k of ['edgeOut', 'farOut']) A(c(k) === 0, `${name} ${dir} ${k} 不该打到 ${c(k)}`);
      if (!twin) for (const k of ['back16', 'back40', 'back120']) A(c(k) === 0, `${name} ${dir} ${k} 背后不该打到 ${c(k)}`);
      else for (const k of ['back16', 'back120']) A(Math.abs(c(k) - n) <= 1, `${name} ${dir} ${k} 第二股打一次 ${c(k)} / ${n}`);
    }
  }
  A(R['冰火'].block.front && !R['冰火'].block.core && !R['冰火'].block.back, `拦弹范围不变 ${JSON.stringify(R['冰火'].block)}`);
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); }
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }));
