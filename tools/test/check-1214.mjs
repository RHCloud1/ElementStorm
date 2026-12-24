// 12-14 一批改动的回归：土系击退反比例（贴身震到第二环外、远的只小眩晕）+ 冻土玄冰阵、黑洞（碰到第一只怪展开、只吸视界内、越近越狠）、
// 暴风雨（全图潮湿 + 范围内随机龙卷风 + 雨）、正式版融合照常消耗、新音效全部能合成（不报错）。
// 用法（CI：tools/test/ci.sh）：node check-1214.mjs [url] [outDir] → 打印 JSON，截图写到 outDir。
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
await page.goto(url);
await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
await page.evaluate(() => { window.__ES.scene.getScene('Menu').startStage(1, true, 'guard'); });
await page.waitForFunction(() => window.__ES?.scene.getScene('Game')?.sys.isActive() && window.__ES.scene.getScene('Game').player, null, { timeout: 20000 });

// 公共：清场、只留指定技能
await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  gs.openLevelUp = () => {};
  gs.spawner.update = () => {};
  gs.bosses.update = () => {};
  gs.player.stats.maxHp = gs.player.hp = 99999;
  window.__reset = (ids) => {
    gs.enemies.releaseAll();
    const w = gs.weapons;
    for (const inst of w.owned.values()) inst.destroy();
    w.owned.clear();
    w.consumed.clear();
    for (const id of ids) { w.add(id); w.owned.get(id).level = 5; }
  };
});

const report = {};
try {

// 1) 土：满级岩盾，不同距离的怪被推开多远、眩晕多久
for (const fused of [false, true]) {
  report[fused ? 'frostEarth' : 'earth'] = await page.evaluate(async (fused) => {
    const { PAIRS } = await import('./src/config/fusions.js');
    const { Sound } = await import('./src/systems/sound.js');
    const gs = window.__ES.scene.getScene('Game');
    window.__reset(fused ? ['guard', 'orbit'] : ['guard']);
    const w = gs.weapons;
    if (fused) w.fuse('guard', 'orbit', PAIRS.find((p) => p.name === '冻土'));
    const g = w.owned.get('guard');
    const played = [];
    const orig = Sound.play.bind(Sound);
    Sound.play = (n, a) => { played.push(n); return orig(n, a); };
    const px = gs.player.x, py = gs.player.y;
    const ring2 = Math.round(g.radiusOf(1));
    const contact = gs.player.radius + 20; // 史莱姆半径 20：贴身距离
    const dists = [contact, contact + 10, 60, 72, 86];
    const es = dists.map((d, i) => {
      const a = (i / dists.length) * Math.PI * 2 + 0.3;
      const e = gs.enemies.spawn('slime', px + Math.cos(a) * d, py + Math.sin(a) * d, 1000);
      e.speed = 0; e.ccMul = 1; e.kbResist = 0; e.d0 = d;
      return e;
    });
    g.pulseT = 0;
    gs.update(0, 33);
    const stun = es.map((e) => +e.stun.toFixed(2));
    for (let i = 0; i < 45; i++) gs.update(0, 33); // 1.5 秒：三段震完、击退衰减完
    const pushed = es.map((e) => ({ from: e.d0, to: Math.round(Math.hypot(e.x - gs.player.x, e.y - gs.player.y)) }));
    Sound.play = orig;
    const res = { ring2, pushed, stun, sounds: [...new Set(played)], array: !!(g.array && g.array.visible) };
    return res;
  }, fused);
  await page.screenshot({ path: `${out}/1214-${fused ? 'frost' : 'earth'}.png` });
}

// 2) 黑洞：一只单独的怪挡在路上（离主角 150），远处 400 有一堆怪（最密）。小球应在单独那只怪处展开；
//    视界外的怪不被吸，视界内的被吸进去
report.core = await page.evaluate(() => { // 整个外圈（包括上下没有吸积盘的地方）都吸，越靠近黑球越狠，圈外不动（ES-PULL-01，负责人 12-24）
  const gs = window.__ES.scene.getScene('Game');
  window.__reset(['voidorb']);
  const v = gs.weapons.owned.get('voidorb'), px = gs.player.x, py = gs.player.y;
  v.timer = 1e9;
  v.spawn(0, px + 300, py);
  let b = null; v.pool.forEachActive((x) => { b = x; });
  b.x = b.tx; b.y = b.ty; b.vx = 0; b.vy = 0; b.r = 120;
  v.open(b);
  b.age = 1; b.life = b.maxLife = 30;
  const h = b.r * v.def.horizon, R = 20;
  const mk = (ang, d) => { const e = gs.enemies.spawn('slime', b.x + Math.cos(ang) * d, b.y + Math.sin(ang) * d, 1e6); e.speed = 0; e.radius = R; return { e, x: e.x, y: e.y, hp: e.hp }; };
  const all = { core: mk(0.4, h * 0.34), above: mk(-Math.PI / 2, h * 0.65), edge: mk(2.4, h * 0.95), out: mk(4.2, h + R + 6) };
  for (let i = 0; i < 2; i++) gs.update(0, 33); // 只看一瞬间：时间长了近的已经到中心
  return Object.fromEntries(Object.entries(all).map(([k, q]) => [k, { moved: +Math.hypot(q.e.x - q.x, q.e.y - q.y).toFixed(1), hurt: Math.round(q.hp - q.e.hp) }]));
});
report.hole = await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  window.__reset(['voidorb']);
  const v = gs.weapons.owned.get('voidorb');
  v.timer = 0;
  const px = gs.player.x, py = gs.player.y - 10;
  const mk = (x, y) => { const e = gs.enemies.spawn('slime', x, y, 1e6); e.speed = 0; return e; };
  const first = mk(px + 150, py);
  for (let i = 0; i < 10; i++) mk(px + 400 + (Math.random() - 0.5) * 40, py + (Math.random() - 0.5) * 40);
  // 在单独那只怪附近放两只"见证者"：一只在黑洞正中，一只在视界外（放在右下角：离主角太远、黑洞不会去瞄准它，也不挨着那一堆怪、不会被挤开）
  const h = v.stats.radius * v.area * v.def.horizon;
  const inside = mk(px + 150, py + 12);
  const outside = mk(px + 360, py + 130);
  const out0 = { x: outside.x, y: outside.y };
  let openAt = null;
  for (let i = 0; i < 60 && !openAt; i++) {
    gs.update(0, 16);
    v.pool.forEachActive((b) => { if (!b.flying && !openAt) openAt = { x: Math.round(b.x - px), y: Math.round(b.y - py) }; });
  }
  for (let i = 0; i < 30; i++) gs.update(0, 33);
  const hole = []; v.pool.forEachActive((b) => hole.push(b));
  const b = hole[0];
  return {
    horizon: Math.round(h), openAt, opened: v.opened || 0,
    insideDist: b ? Math.round(Math.hypot(inside.x - b.x, inside.y - b.y)) : null,
    outsideMoved: Math.round(Math.hypot(outside.x - out0.x, outside.y - out0.y)),
    firstDist: b ? Math.round(Math.hypot(first.x - b.x, first.y - b.y)) : null,
  };
});
await page.screenshot({ path: `${out}/1214-hole.png` });
// 2b) 虚空龙卷（暗 + 风）：同一个规则，半径 × 1.9 以内都吸，出了龙卷风越远越弱（ES-PULL-01，负责人 12-24）
report.voidGale = await page.evaluate(async () => {
  const { PAIRS } = await import('./src/config/fusions.js');
  const gs = window.__ES.scene.getScene('Game');
  window.__reset(['tornado', 'voidorb']);
  gs.weapons.fuse('tornado', 'voidorb', PAIRS.find((p) => p.key === 'void+wind'));
  const v = gs.weapons.owned.get('tornado'), sway = v.def.sway;
  v.timer = 1e9;
  gs.update(0, 16); // 这一帧建出保留的普通旋风，也停掉它
  v.gale.timer = 1e9;
  v.def.sway = 0;
  v.spawn(0, 1);
  let t = null; v.pool.forEachActive((x) => { t = x; });
  Object.assign(t, { speed: 0, radius: 100, life: 30, maxLife: 30 });
  t.x = t.cx = gs.player.x + 260; t.y = t.cy = gs.player.y;
  const R = 20;
  const mk = (ang, d) => { const e = gs.enemies.spawn('slime', t.x + Math.cos(ang) * d, t.y + Math.sin(ang) * d, 1e6); e.speed = 0; e.radius = R; return { e, x: e.x, y: e.y, d }; };
  const all = { touch: mk(0.4, 96), near: mk(2.4, 130), far: mk(-Math.PI / 2, 180), out: mk(4, 190 + R + 6) };
  const res = {};
  gs.update(0, 33); // 只看第一帧：碰到龙卷风的随后会被卷上天，浮空时不吸
  for (const [k, q] of Object.entries(all)) res[k] = { in: +(q.d - Math.hypot(q.e.x - t.x, q.e.y - t.y)).toFixed(1), moved: +Math.hypot(q.e.x - q.x, q.e.y - q.y).toFixed(1) };
  v.def.sway = sway;
  return { ...res, gale: v.gale.pool.size, pools: v.pool.size };
});

// 3) 暴风雨（正式流程的融合：旋风 + 潮汐环 → 暴风雨，两个都被消耗）
report.tempest = await page.evaluate(async () => {
  const { PAIRS } = await import('./src/config/fusions.js');
  const gs = window.__ES.scene.getScene('Game');
  window.__reset(['tornado', 'nova']);
  const w = gs.weapons;
  w.fuse('tornado', 'nova', PAIRS.find((p) => p.name === '暴风雨'));
  const t = w.owned.get('tempest');
  const px = gs.player.x, py = gs.player.y;
  // 远处（屏幕外）的怪也要被打湿
  const far = [];
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; const e = gs.enemies.spawn('slime', px + Math.cos(a) * 900, py + Math.sin(a) * 900, 1e6); e.speed = 0; far.push(e); }
  for (let i = 0; i < 20; i++) { const e = gs.enemies.spawn('slime', px + (Math.random() - 0.5) * 500, py + (Math.random() - 0.5) * 600, 1e6); e.speed = 0; }
  const spawnedAt = [];
  const orig = t.spawnRandom.bind(t);
  t.spawnRandom = () => { const n0 = t.pool.size; orig(); t.pool.forEachActive((o) => { if (!o.seen) { o.seen = 1; spawnedAt.push(Math.round(Math.hypot(o.x - gs.player.x, o.y - gs.player.y))); } }); return n0; };
  for (let i = 0; i < 120; i++) gs.update(0, 33); // 4 秒
  return {
    keys: [...w.owned.keys()], consumed: [...w.consumed],
    farWet: far.filter((e) => e.wet > 0).length, farTotal: far.length,
    spawned: t.spawned || 0, spawnedAt, alive: t.pool.size,
    rain: t.rain.getAliveParticleCount(),
  };
});
await page.screenshot({ path: `${out}/1214-tempest.png` });

// 4) 音效：所有新音效 / 持续音都能合成（直接调用合成函数，有异常就记下）
report.sound = await page.evaluate(async () => {
  const { Sound } = await import('./src/systems/sound.js');
  Sound.unlock();
  for (let i = 0; i < 20 && Sound.ctx && Sound.ctx.state !== 'running'; i++) { await Sound.ctx.resume(); await new Promise((r) => setTimeout(r, 50)); }
  const bad = [];
  const now = Sound.ctx ? Sound.ctx.currentTime : 0;
  for (const n of ['zap', 'arc', 'thunder', 'whoosh', 'quake', 'rock', 'icequake', 'hole', 'implode', 'hit', 'kill', 'explode']) {
    try { Sound.v = 1; Sound.voice(n, 1, now); } catch (e) { bad.push(n + ': ' + e.message); }
  }
  for (const n of ['rain', 'howl', 'vortex']) {
    try { if (!Sound.makeHold(n)) bad.push(n + ': null'); } catch (e) { bad.push(n + ': ' + e.message); }
  }
  return { state: Sound.ctx ? Sound.ctx.state : 'none', bad };
});

} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}

// 断言
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
for (const k of ['earth', 'frostEarth']) {
  const E = report[k];
  A(E && E.pushed[0].to >= E.ring2 - 3, `${k}：贴身的怪应被震到第二环（${E && E.ring2}）以外：${JSON.stringify(E && E.pushed)}`);
  A(E && E.pushed[0].to - E.pushed[0].from > E.pushed[4].to - E.pushed[4].from + 40, `${k}：越远推得越少：${JSON.stringify(E && E.pushed)}`);
  A(E && E.stun[0] > E.stun[4] * 2 && E.stun[4] > 0, `${k}：越远眩晕越短但仍有小眩晕：${E && E.stun}`);
}
A(report.earth && report.earth.sounds.includes('quake'), '岩盾应播放震地音效');
A(report.frostEarth && report.frostEarth.sounds.includes('icequake') && report.frostEarth.array, '冻土应播放冰震音效并显示玄冰阵');
const H = report.hole;
A(H && H.openAt && H.openAt.x > 95 && H.openAt.x < 165 && Math.abs(H.openAt.y) < 30, `黑洞应在碰到的第一只怪（150, 0）处展开：${JSON.stringify(H && H.openAt)}`);
const Q = report.core;
A(Q && Q.core.moved > Q.above.moved * 1.5 && Q.above.moved > Q.edge.moved * 1.5 && Q.edge.moved > 1 && Q.edge.hurt > 0 && Q.above.hurt > 0 && Q.out.moved < 1 && Q.out.hurt === 0, `整个外圈都吸，越近越狠，圈外不动：${JSON.stringify(Q)}`);
A(H && H.outsideMoved <= 2, `视界外的怪不应被吸：${JSON.stringify(H)}`);
A(H && H.insideDist !== null && H.insideDist < 32, `视界内的怪应被吸到中心：${JSON.stringify(H)}`);
const V = report.voidGale;
A(V && V.touch.in > V.near.in * 1.2 && V.near.in > V.far.in * 1.2 && V.far.in > 1 && V.out.moved < 1, `虚空龙卷：两侧都吸，越近越狠，1.9 倍以外不动：${JSON.stringify(V)}`);
const T = report.tempest;
A(T && T.keys.join() === 'tempest' && T.consumed.length === 2, `正式流程融合应消耗旋风和潮汐环：${JSON.stringify(T && T.keys)} ${T && T.consumed}`);
A(T && T.farWet === T.farTotal, `暴风雨应让全图（屏幕外）的怪潮湿：${T && T.farWet}/${T && T.farTotal}`);
A(T && T.spawned >= 4 && T.spawnedAt.every((d) => d >= 70 && d <= 340), `龙卷风应在范围内随机刷：${JSON.stringify(T && T.spawnedAt)}`);
A(T && T.rain > 50, `应有雨丝：${T && T.rain}`);
A(report.sound && report.sound.bad.length === 0, `音效合成出错：${JSON.stringify(report.sound)}`);

report.errors = errs;
console.log(JSON.stringify(report, null, 1));
await browser.close();
