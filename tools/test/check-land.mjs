// 主线的草丛和水洼（T-119 / T-120 试验 land）：
//   off    没打开：不建地块；训练场 / 无尽没有（第 3～7 关的机关见 check-land-more）
//   place  时间到了放在前面、屏幕外；屏幕里的不挪；没用过又走远就挪到前面；第二处换掉第一处；烧光走远就收
//   grass  只有火直接打到草里的怪才点着；一段段传、每段只烧一次、传不回来；烧的伤害按血量、首领很少；不伤主角；地火穿过不会重点
//   water  一片水连着导电、站在交界也只电一次、冷却内不再放；一块结冰别的照样导电、到时间化开；干岸上的怪没事
//   save   烧到一半存档读回来接着烧；不同步随机数的局一样
// 用法（CI：tools/test/ci.sh）：node check-land.mjs [url] [outDir] → 打印 JSON（errors 为空即通过），截图 land-*.png。
/**
 * @module M05
 * @feature ES-LAND-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends systems/land.js, systems/terrain.js, config/land.js, systems/run-save.js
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
const start = async (trials, data) => {
  await page.evaluate(async ({ trials, data }) => {
    const { Save } = await import('./src/systems/save.js');
    Save.data.trials = trials;
    const sc = window.__ES.scene, g = sc.getScene('Game');
    g.__old = g.run;
    for (const k of ['Hud', 'Pause', 'LevelUp', 'ActiveTip', 'Debug', 'GameOver']) if (sc.isActive(k) || sc.isPaused(k)) sc.stop(k);
    if (sc.isActive('Game') || sc.isPaused('Game')) g.scene.start('Game', data); else sc.getScenes(true)[0].scene.start('Game', data);
  }, { trials, data });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return (g?.sys.isActive() || g?.sys.isPaused()) && g.run && g.run !== g.__old && g.weapons && g.land; }, null, { timeout: 60000, polling: 30 });
  await page.evaluate(() => {
    const g = window.__ES.scene.getScene('Game'), p = g.player;
    if (g.sys.isActive()) g.scene.pause();
    g.spawner.update = () => {}; g.bosses.update = () => {}; g.bosses.schedule = null; g.openLevelUp = () => {}; g.openRelic = () => {}; g.pickups.update = () => {}; if (g.encounters) g.encounters.update = () => {};
    for (const w of g.weapons.owned.values()) w.update = () => {};
    p.stats.maxHp = p.hp = 1e7; p.hurts = 0; p.takeDamage = () => { p.hurts++; };
    const T = (window.T = {
      g, p, land: g.land,
      go: (s) => { for (let i = 0; i < Math.round(s * 60); i++) { g.snapT = 1e9; g.step(0, 1000 / 60); } },
      mob: (x, y, o = {}) => { const e = g.enemies.spawn(o.type || 'beetle', x, y, 1); e.hp = e.maxHp = 1e6; e.speed = 0; e.kbResist = 1; e.stunned = 0; if (o.elite) e.elite = true; if (o.boss) e.boss = true; return e; },
      skill: (id) => { let w = g.weapons.owned.get(id); if (!w) { g.weapons.add(id); w = g.weapons.owned.get(id); w.level = 5; } w.update = () => {}; return w; },
      move: (x, y) => { p.sprite.setPosition(p.x + x, p.y + y); },
      states: () => g.terrain && g.terrain.tiles.map((t) => t.state[0] + t.state[1]).join(' '),
    });
    p.runX = 1; p.runY = 0;
    Object.defineProperty(p, 'runX', { value: 1, writable: true });
    T.keep = () => { p.runX = 1; p.runY = 0; };
  });
};
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 60000 });
  await page.evaluate(async () => { const { Energy } = await import('./src/systems/energy.js'); Energy.canStart = () => true; });

  // ---- 关着 / 不该有的地方 ----
  R.off = [];
  for (const [trials, data] of [[[], { stage: 1, main: 'flame' }], [['land'], { stage: 1, main: 'flame', endless: 'solo' }], [['land'], { stage: 1, main: 'flame', training: true, trial: true }]]) {
    await start(trials, data);
    R.off.push(await page.evaluate(async () => { const { T } = window, rng = (await import('./src/core/rng.js')).Rng; T.g.run.time = 56; const a = JSON.stringify(rng.state()); for (let i = 0; i < 4; i++) T.land.update(0.6); return { t: T.g.terrain === null, same: a === JSON.stringify(rng.state()), save: T.land.saveState() === undefined }; }));
  }
  A(R.off.every((x) => x.t && x.same && x.save), `没打开 / 无尽 / 训练场都没有 ${JSON.stringify(R.off)}`);

  // ---- 放在哪 ----
  await start(['land'], { stage: 1, main: 'flame' });
  R.place = await page.evaluate(() => {
    const { T } = window, { g, p, land } = T, o = {}, tick = (n = 1) => { for (let i = 0; i < n; i++) { T.keep(); land.update(0.6); } };
    const near = () => Math.round(Math.min(...g.terrain.tiles.map((t) => Math.hypot(t.x - p.x, t.y - p.y) - t.r)));
    g.run.time = 40; tick(2); o.early = g.terrain === null;
    g.run.time = 56; tick(); o.n = g.terrain.tiles.length; o.ahead = g.terrain.tiles.every((t) => t.x > p.x + 360 + t.r * 0.5); o.seen0 = land.seen(0); o.near = near();
    const tips = []; g.onDiscover = (x) => tips.push(x);
    T.move(420, 0); const x0 = g.terrain.tiles[0].x; tick(3); o.stay = g.terrain.tiles[0].x === x0 && land.seen(0); o.tips = tips.length;
    T.move(-3000, 400); tick(1); o.moved = [land.moves, g.terrain.tiles[0].x > p.x, near() < 700];
    for (let i = 0; i < 12; i++) { T.move(-3000, 0); tick(1); } o.max = land.moves;
    g.terrain.tiles.forEach((t) => { t.state = 'burnt'; }); T.move(-3000, 0); tick(1); o.gone = g.terrain === null; tick(5); o.no = g.terrain === null; // 只带真假回来：把整个地形对象带回来会把测试进程的内存撑爆

    g.run.time = 331; tick(1); o.second = [land.n, !!g.terrain && g.terrain.tiles.every((t) => t.state === 'idle')];
    g.run.time = 500; tick(9); o.last = land.n; o.tipsAll = tips.length;
    return o;
  });
  { const o = R.place; A(o.early && o.n === 6 && o.ahead && !o.seen0 && o.stay && o.tips === 1 && o.moved.join() === '1,true,true' && o.max === 6 && o.gone && o.no && o.second.join() === '2,true' && o.last === 2 && o.tipsAll === 1, `放置 ${JSON.stringify(o)}`); }

  // ---- 草 ----
  await start(['land'], { stage: 1, main: 'flame' });
  R.grass = await page.evaluate(() => {
    const { T } = window, { g, p, land } = T, o = {};
    p.runX = 1; p.runY = 0; land.n = 1; land.place(); land.t = 1e9; const t = g.terrain.tiles, S = g.terrain.stats, fire = T.skill('flame'), ice = T.skill('orbit'), storm = T.skill('tornado');
    const a = T.mob(t[0].x, t[0].y), el = T.mob(t[0].x + 30, t[0].y + 30, { elite: true }), boss = T.mob(t[0].x - 40, t[0].y, { boss: true }), out = T.mob(t[0].x, t[0].y - t[0].r - 60), bat = T.mob(t[0].x, t[0].y + 40, { type: 'bat' });
    T.go(1 / 60);
    ice.hit(a, 1, 0, 0, 0, { noTrait: true }); o.ice = T.states(); fire.hit(out, 1, 0, 0, 0, { noTrait: true }); fire.hit(bat, 1, 0, 0, 0, { noTrait: true }); o.outside = T.states();
    for (const e of [a, el, boss, out, bat]) { e.hp = e.maxHp = 1e6; e.burn = 0; }
    fire.hit(a, 1, 0, 0, 0, { noTrait: true }); o.lit = T.states(); const s0 = S.ignites;
    const seen = [T.states()]; for (let i = 0; i < 12 * 30; i++) { T.go(1 / 30); const s = T.states(); if (s !== seen[seen.length - 1]) seen.push(s); if (i % 15 === 0 && !a.dead) fire.hit(a, 1, 0, 0, 0, { noTrait: true }); }
    o.steps = seen.length; o.end = T.states(); o.ignites = S.ignites - s0; o.spreads = S.spreads; o.backs = seen.some((s, i) => i && s.split(' ').some((x, k) => seen[i - 1].split(' ')[k] === 'bu' && x === 'id'));
    o.hurt = p.hurts; o.hp = [el, boss].map((e) => Math.round(e.hp)); o.burnHits = S.burnHits;
    // 烧到头以后再打也点不着
    const x = T.mob(t[1].x, t[1].y); T.go(1 / 60); fire.hit(x, 1, 0, 0, 0, { noTrait: true }); storm.hit(x, 1, 0, 0, 0, { noTrait: true }); o.again = T.states();
    return o;
  });
  { const o = R.grass; A(!/bu/.test(o.ice + o.outside) && /^bu id/.test(o.lit) && o.steps >= 5 && !/id/.test(o.end) && o.ignites === 0 && o.spreads === 5 && !o.backs && o.hurt === 0 && o.hp[0] < 9e5 && o.hp[0] > 7e5 && o.hp[1] > 8.8e5 && !/id/.test(o.again), `草丛 ${JSON.stringify(o)}`); }
  // 截图：烧到一半
  await page.evaluate(() => { const { T } = window, { g, land, p } = T; g.enemies.releaseAll(); p.runX = 1; p.runY = 0; land.place(); for (const t of g.terrain.tiles) { t.x -= 720; t.y += 60; } const t = g.terrain.tiles, a = T.mob(t[0].x, t[0].y, { type: 'slime' }); for (let i = 1; i < 9; i++) T.mob(t[i % 6].x + (i * 37) % 60 - 30, t[i % 6].y + (i * 53) % 60 - 30, { type: 'slime' }); T.go(1 / 60); T.skill('flame').hit(a, 1, 0, 0, 0, { noTrait: true }); T.go(1.4); g.scene.resume(); });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}/land-grass.png` });
  // 存读：烧到一半
  R.save = await page.evaluate(async () => {
    const { T } = window, { g, land } = T; g.scene.pause();
    const save = await import('./src/systems/run-save.js'), before = T.states(), snap = JSON.parse(JSON.stringify(save.snapshot(g))), left = g.terrain.tiles.map((t) => +t.left.toFixed(3)).join();
    T.go(1); const later = T.states(); land.loadState(snap.land);
    return { before, back: T.states(), left: left === g.terrain.tiles.map((t) => +t.left.toFixed(3)).join(), after: (T.go(1), T.states()) === later, trials: snap.run.trials };
  });
  A(/bu/.test(R.save.before) && R.save.before === R.save.back && R.save.left && R.save.after, `烧到一半读回来 ${JSON.stringify(R.save)}`);

  // ---- 水 ----
  await start(['land'], { stage: 2, main: 'guard' });
  R.water = await page.evaluate(() => {
    const { T } = window, { g, p, land } = T, o = {};
    p.runX = 1; p.runY = 0; land.n = 1; land.place(); land.t = 1e9; for (const q of g.terrain.tiles) q.x -= 640; const t = g.terrain.tiles, S = g.terrain.stats, volt = T.skill('chain'), ice = T.skill('orbit');
    const mid = { x: (t[0].x + t[1].x) / 2, y: (t[0].y + t[1].y) / 2 }, both = [t[0], t[1]].every((q) => Math.hypot(mid.x - q.x, mid.y - q.y) < q.r);
    const a = T.mob(t[0].x, t[0].y), b = T.mob(t[5].x, t[5].y), c = T.mob(mid.x, mid.y), dry = T.mob((t[0].x + t[3].x) / 2, (t[0].y + t[3].y) / 2);
    T.go(1 / 60); const calls = new Map(), st = g.combat.status, real = st.shock.bind(st); st.shock = (e, x) => { calls.set(e, (calls.get(e) || 0) + 1); return real(e, x); };
    volt.hit(a, 1, 0, 0, 0, { noTrait: true }); o.shock = { both, n: S.shocks, hit: S.shocked, b: b.shock > 0, c: calls.get(c), dry: dry.shock > 0 };
    volt.hit(b, 1, 0, 0, 0, { noTrait: true }); o.cool = S.shocks; T.go(2.1); volt.hit(b, 1, 0, 0, 0, { noTrait: true }); o.again = S.shocks;
    T.go(2.1); ice.hit(a, 1, 0, 0, 0, { noTrait: true }); o.ice = T.states(); const n = S.shocks; for (const e of [a, b]) e.shock = 0; volt.hit(a, 1, 0, 0, 0, { noTrait: true }); o.onIce = S.shocks - n; for (const e of [a, b]) e.shock = 0; volt.hit(b, 1, 0, 0, 0, { noTrait: true }); o.rest = [S.shocks - n, b.shock > 0];
    T.go(3.1); o.thaw = T.states(); o.lane = Math.round(Math.min(...[0, 1, 2].flatMap((i) => [3, 4, 5].map((k) => Math.hypot(t[i].x - t[k].x, t[i].y - t[k].y) - t[i].r - t[k].r)))); o.hurt = p.hurts;
    return o;
  });
  { const o = R.water; A(o.shock.both && o.shock.n === 1 && o.shock.b && o.shock.c === 1 && !o.shock.dry && o.cool === 1 && o.again === 2 && /^ic id/.test(o.ice) && o.onIce === 0 && o.rest.join() === '1,true' && !/ic/.test(o.thaw) && o.lane >= 90 && o.hurt === 0, `水洼 ${JSON.stringify(o)}`); }
  await page.evaluate(() => { const { T } = window, { g, land, p } = T; g.enemies.releaseAll(); p.runX = 1; p.runY = 0; land.place(); for (const t of g.terrain.tiles) { t.x -= 640; } const t = g.terrain.tiles, a = T.mob(t[2].x, t[2].y, { type: 'slime' }); for (let i = 1; i < 7; i++) T.mob(t[i % 6].x + (i * 37) % 50 - 25, t[i % 6].y + (i * 53) % 50 - 25, { type: 'slime' }); T.go(1 / 60); T.skill('orbit').hit(a, 1, 0, 0, 0, { noTrait: true }); T.go(0.3); g.scene.resume(); });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}/land-water.png` });

  // ---- 噩梦混地形（试验 night）：只在噩梦关；草和水挨着；火传不过水、烤化冰；存读带种类 ----
  R.nightOff = [];
  for (const [trials, stage] of [[['night'], 1], [['land'], 8], [['night'], 8]]) { await start(trials, { stage, main: 'flame' }); R.nightOff.push(await page.evaluate(() => (window.T.land.cfg ? window.T.land.cfg.kind : 'none'))); }
  A(R.nightOff.join() === 'none,grass,mix', `噩梦混地形只在噩梦关 ${R.nightOff}`);
  R.night = await page.evaluate(async () => {
    const { T } = window, { g, p, land } = T, o = {}, { LAND_NIGHT } = await import('./src/config/land.js');
    const put = (n) => { p.runX = 1; p.runY = 0; land.n = n; land.place(); land.t = 1e9; for (const q of g.terrain.tiles) q.x -= 640; return g.terrain.tiles; };
    let t = put(1); const S = g.terrain.stats, fire = T.skill('flame'), ice = T.skill('orbit'), volt = T.skill('chain'), hit = (w, e) => w.hit(e, 1, 0, 0, 0, { noTrait: true });
    o.kinds = t.map((q) => q.kind[0]).join(''); const a = T.mob(t[0].x, t[0].y), b = T.mob(t[2].x, t[2].y), c = T.mob(t[4].x, t[4].y); T.go(1 / 60);
    hit(ice, b); o.ice = T.states(); hit(fire, a); T.go(1.4); o.burn = T.states(); o.melts = S.melts; T.go(6); o.gap = T.states(); hit(volt, b); o.shock = S.shocks; hit(fire, c); T.go(0.1); o.two = T.states();
    T.go(9); hit(ice, b); const froze = t[2].state; hit(fire, b); o.direct = [froze, t[2].state].join();
    const snap = JSON.parse(JSON.stringify(land.saveState())), before = JSON.stringify(g.terrain.view()); land.loadState(snap); o.save = JSON.stringify(g.terrain.view().map((q) => [q.kind, q.state])) === JSON.stringify(JSON.parse(before).map((q) => [q.kind, q.state]));
    o.max = Object.values(LAND_NIGHT.sets).every((x) => x.tiles.length <= 12); o.all = Object.values(LAND_NIGHT.by).length; o.hurt = p.hurts; return o;
  });
  { const o = R.night; A(o.kinds === 'ggwwgg' && /^id id ic/.test(o.ice) && /^bu bu id id id id$/.test(o.burn) && o.melts >= 1 && /^bu bu id id id id$/.test(o.gap) && o.shock === 1 && /bu id$|bu bu$/.test(o.two) && o.direct === 'ice,idle' && o.save && o.max && o.all === 7 && o.hurt === 0, `噩梦混地形 ${JSON.stringify(o)}`); }
  await start(['night'], { stage: 9, main: 'flame' });
  await page.evaluate(() => { const { T } = window, { g, land, p } = T; p.runX = 1; p.runY = 0; land.n = 1; land.place(); for (const t of g.terrain.tiles) t.x -= 660; const t = g.terrain.tiles, a = T.mob(t[0].x, t[0].y, { type: 'slime' }), b = T.mob(t[7].x, t[7].y, { type: 'slime' }); for (let i = 1; i < 9; i++) T.mob(t[i].x + (i * 37) % 50 - 25, t[i].y + (i * 53) % 50 - 25, { type: 'slime' }); T.go(1 / 60); T.skill('orbit').hit(a, 1, 0, 0, 0, { noTrait: true }); T.skill('flame').hit(b, 1, 0, 0, 0, { noTrait: true }); T.go(0.3); g.scene.resume(); });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}/land-night.png` });
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
