// 公共黑洞类（ES-HOLE-01；负责人 12-24：「被引力捕获之后 小怪失去碰撞体积 现在明显感觉吸到的怪都被卡在外面进不去了…那种把怪慢慢吸的动不了的感觉还是要有」
// 「黑洞的伤害…按离黑洞中心的距离改动」「做成一个类…后续这种黑洞形态的技能其实都可以继承」）：
//   1. 装得下：70 只怪围着黑洞，圈里的史莱姆七成以上掉进黑球（其余是在靠主角那一边的外圈边上，自己走掉的），不会被先进去的挡在外面；5 级和 1 级都量
//   2. 慢慢吸：抓住的走不动、绕着黑球一圈圈往里沉，不是一瞬间全进去；掉进去的停住不动，每只有自己的位置，不全叠在一个点上；黑洞飘的时候跟着走
//   3. 没有抓住的照样有身子、照样走；首领不会被抓住；冲刺中的不算抓住
//   4. 黑洞没了：一堆怪慢慢散开（一帧最多几像素），两秒后不再叠着；主角没有因此多挨打
//   5. 伤害：黑球里最疼，越往外越少，圈外沿最少；首领贴着黑球就吃满；坍缩也按远近
//   6. 极寒奇点、虚空龙卷用的是同一个类
//   7. 掉进黑球的小怪不画血条，精英照画
//   截图 hole-*.png：史莱姆群被吸的四个时刻（普通暗 / 极寒奇点），黑洞没了以后的两个时刻
// 用法（CI：tools/test/ci.sh）：node check-hole.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M03
 * @feature ES-HOLE-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends weapons/black-hole, weapons/voidorb, weapons/tornado, systems/enemy-manager
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 720, height: 1280 } });
const errs = [], R = {};
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 25000, polling: 100 });
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').scene.start('Game', { stage: 1, main: 'voidorb', trial: true, seed: 20261224 }); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run; }, null, { timeout: 25000, polling: 100 });
  await page.evaluate(async () => {
    const { pairByKey } = await import('./src/config/fusions.js');
    const { BlackHole } = await import('./src/weapons/black-hole.js').catch(() => ({})); // 拿旧版本来比的时候没有这个文件
    const game = window.__ES, DT = 1000 / 60;
    game.loop.sleep();
    const P = (window.__P = { t: 1e6, hits: 0, BlackHole });
    P.tick = (n = 1) => { for (let i = 0; i < n; i++) { P.t += DT; game.scene.update(P.t, DT); } };
    P.render = () => { const r = game.renderer; r.preRender(); game.scene.render(r); r.postRender(); };
    // 每次重开一局：lv 级的暗，ice = 融合成极寒奇点，gale = 虚空龙卷
    P.make = ({ lv = 5, ice = false, gale = false } = {}) => {
      game.scene.stop('Hud');
      game.scene.getScene('Game').scene.restart({ stage: 1, main: 'voidorb', trial: true, seed: 20261224 });
      P.t += 1000; game.scene.update(P.t, DT); P.tick();
      game.scene.stop('Hud');
      const g = (P.g = game.scene.getScene('Game')), p = g.player, w = g.weapons;
      g.spawner.update = () => {}; g.bosses.update = () => {}; g.openLevelUp = () => { g.xp.pending = 0; }; g.openRelic = () => {}; g.openActiveTip = () => { g.activeTip = null; };
      g.inputCtl.getDirection = () => ({ x: 0, y: 0 });
      P.hits = 0; p.takeDamage = () => { P.hits++; return false; };
      g.enemies.releaseAll();
      let v = w.owned.get('voidorb');
      v.level = lv;
      if (ice) { w.add('orbit'); w.owned.get('orbit').level = 5; w.fuse('voidorb', 'orbit', pairByKey('ice+void')); v = w.owned.get('voidorb'); }
      if (gale) { w.add('tornado'); w.owned.get('tornado').level = 5; w.starter = null; w.fuse('tornado', 'voidorb', pairByKey('void+wind')); /* starter = null：暗当主角会留在场上接着吸（ES-MAIN-01），这里只看虚空龙卷 */ v = w.owned.get('tornado'); }
      v.timer = 1e9;
      return (P.v = v);
    };
    // 在主角右边 dx、下边 dy 处直接展开一个不动的黑洞；life 不写 = 正常寿命
    P.open = (dx, dy = 0, life = 0) => {
      const { g, v } = P, p = g.player;
      v.spawn(0, p.x + dx, p.y + dy);
      let b = null; v.pool.forEachActive((q) => { b = q; });
      b.x = b.tx = p.x + dx; b.y = b.ty = p.y + dy;
      v.open(b); b.vx = b.vy = 0; b.age = 1; // 外圈刚展开时是从小长到大的，直接看长好的
      if (life) b.life = b.maxLife = life;
      P.h = b.r * v.def.horizon; P.core = P.h * 0.35;
      return (P.b = b);
    };
    P.foe = (x, y, type = 'slime', o = {}) => { const e = P.g.enemies.spawn(type, x, y, 1); e.behavior = null; e.hp = e.maxHp = 1e9; return Object.assign(e, o); };
    P.d = (e) => Math.hypot(e.x - P.b.x, e.y - P.b.y);
    P.crowd = (n, R, x, y) => { const L = [], T = Math.PI * (3 - Math.sqrt(5)); for (let i = 0; i < n; i++) { const d = R * Math.sqrt((i + 0.5) / n); L.push(P.foe(x + Math.cos(i * T + 0.7) * d, y + Math.sin(i * T + 0.7) * d)); } return L; };
    P.look = (x, y) => { const c = P.g.cameras.main; c.stopFollow(); c.centerOn(x, y); P.render(); }; // 画一次，镜头数据才是新的（怪在镜头外会隐藏）
  });
  const shot = async (name) => { await page.evaluate(() => window.__P.render()); await page.screenshot({ path: `${out}/hole-${name}.png` }); };

  // 1、2、4) 70 只史莱姆围着黑洞朝主角走
  const crowd = async (name, o, shots) => {
    const r = await page.evaluate(([o, n]) => {
      const P = window.__P; P.make(o);
      const p = P.g.player, X = p.x + 300, Y = p.y;
      P.open(300);
      P.L = P.crowd(n, P.h * 1.05, X, Y);
      for (const e of P.L) e.d0 = P.d(e);
      P.look(X - 60, Y); P.t0 = P.b.life;
      return { h: Math.round(P.h), core: Math.round(P.core), life: P.b.life, foes: P.L.length, ring: P.L.filter((e) => e.d0 <= P.h).length };
    }, [o, 70]);
    const go = (sec) => page.evaluate((sec) => {
      const P = window.__P;
      for (let i = Math.round(sec * 60); i > 0 && P.b.life > 0.06; i--) P.tick();
      const inside = P.L.filter((e) => P.d(e) < P.core), still = inside.filter((e) => e.pin);
      const x0 = still.map((e) => [e, e.x - P.b.x, e.y - P.b.y]);
      if (P.b.life > 0.06) P.tick();
      const spot = new Set(still.map((e) => `${Math.round((e.x - P.b.x) / 4)},${Math.round((e.y - P.b.y) / 4)}`));
      return { t: +(P.t0 - P.b.life).toFixed(2), inside: inside.length, still: still.length, spots: spot.size, move: x0.length ? +Math.max(...x0.map(([e, x, y]) => Math.hypot(e.x - P.b.x - x, e.y - P.b.y - y))).toFixed(1) : 0, bite: P.L.filter((e) => P.d(e) < P.h && !(e.harmlessT > 0)).length, orbit: P.L.filter((e) => e.pin && !e.covered).length };
    }, sec);
    r.at = [];
    for (const s of [0.3, 0.7, 1, 1]) { r.at.push(await go(s)); if (shots) await shot(`${name}-${r.at.length}`); }
    r.end = await go(9);
    // 黑洞没了：两秒里每帧最多挪多远、多久散开
    r.free = await page.evaluate(() => {
      const P = window.__P, F = P.L.filter((e) => P.d(e) < P.core), x = P.b.x, y = P.b.y, o = { n: F.length, hop: 0, at: {} };
      P.hits = 0;
      const half = () => { let k = 0; for (const e of F) if (P.g.enemies.list.some((q) => q !== e && Math.hypot(q.x - e.x, q.y - e.y) < (q.radius + e.radius) * 0.6)) k++; return Math.round((k / F.length) * 100); };
      for (let i = 1; i <= 150; i++) {
        const was = F.map((e) => [e.x, e.y]);
        P.tick();
        if (i > 6) F.forEach((e, j) => { o.hop = Math.max(o.hop, Math.hypot(e.x - was[j][0], e.y - was[j][1])); }); // 头几帧是坍缩自己拽的
        if (i % 30 === 0) o.at[i / 60] = { wide: Math.round(F.map((e) => Math.hypot(e.x - x, e.y - y)).sort((a, b) => a - b)[Math.floor(F.length * 0.9)]), on: half() };
      }
      o.hop = +o.hop.toFixed(1);
      return o;
    });
    return r;
  };
  R.five = await crowd('dark', {}, true);
  R.one = await crowd('dark1', { lv: 1 }, false);
  R.ice = await crowd('ice', { ice: true }, true);
  for (const [k, r, min, ring] of [['5 级', R.five, 0.7, 8], ['极寒奇点', R.ice, 0.7, 8], ['1 级', R.one, 0.3, 4]]) {
    A(r.end.inside >= r.ring * min, `${k}：圈里的 ${r.ring} 只，消失前掉进黑球 ${r.end.inside} 只 ${JSON.stringify(r.at)}`);
    A(r.at[0].inside < r.end.inside * 0.65 && r.at[0].orbit >= ring, `${k}：慢慢吸进去，不是一下子，外面看得见一圈正在往里沉的 ${JSON.stringify(r.at)}`);
    A(r.end.spots >= Math.min(12, r.end.still * 0.4) && r.end.still >= r.end.inside * 0.9 && r.end.move < 1.5, `${k}：掉进去的停住不动，各有各的位置 ${JSON.stringify(r.end)}`);
    A(r.free.hop <= 10, `${k}：黑洞没了，一堆怪慢慢散开，一帧最多挪 ${r.free.hop}`);
    A(r.free.at[2].on <= 10, `${k}：两秒后不再叠着 ${JSON.stringify(r.free)}`);
  }

  // 散开时的样子
  await page.evaluate(() => { const P = window.__P; P.make(); const p = P.g.player; P.open(300, 0, 1.6); P.L = P.crowd(70, P.h * 1.05, p.x + 300, p.y); P.look(p.x + 240, p.y); P.tick(Math.ceil(1.6 * 60) + 20); });
  await shot('after-1'); await page.evaluate(() => window.__P.tick(60)); await shot('after-2');

  // 2b) 1 级黑洞会飘：掉进去的跟着走
  R.drift = await page.evaluate(() => {
    const P = window.__P; P.make({ lv: 3 }); P.open(300); P.b.vx = 40; P.b.vy = -25; P.b.life = P.b.maxLife = 9;
    const L = P.crowd(10, P.core * 0.8, P.b.x, P.b.y);
    P.tick(40);
    const o = L.map((e) => [e.x - P.b.x, e.y - P.b.y]), x = P.b.x;
    P.tick(120);
    return { went: Math.round(P.b.x - x), slip: +Math.max(...L.map((e, i) => Math.hypot(e.x - P.b.x - o[i][0], e.y - P.b.y - o[i][1]))).toFixed(1) };
  });
  A(R.drift.went >= 75 && R.drift.slip < 3, `黑洞飘走，掉进去的跟着 ${JSON.stringify(R.drift)}`);

  // 3) 身子大小：抓住的没有；没抓住的（圈外、外圈边上）、首领、冲刺中的不变
  R.body = await page.evaluate(() => {
    const P = window.__P; P.make(); P.open(330, 0, 9);
    const at = (k, a, type, o) => P.foe(P.b.x + Math.cos(a) * P.h * k, P.b.y + Math.sin(a) * P.h * k, type, o);
    const L = { out: at(1.3, 1), edge: at(0.95, 2), held: at(0.45, 3), boss: at(0.5, 4.2, 'golem'), dash: at(0.5, 5.4) };
    P.tick(2);
    L.dash.dashing = true; L.dash.dashPX = null; L.dash.room = L.dash.roomTo = 2;
    P.tick(1);
    const r = {}; for (const k in L) r[k] = +Math.min(1, L[k].room).toFixed(2);
    r.bossCalm = L.boss.harmlessT > 0; r.dashCalm = L.dash.harmlessT;
    // 一只被抓住的和一只路过的叠在一起：谁也不推谁
    const p = L.held, q = P.foe(p.x + 4, p.y, 'slime', { speed: 0 });
    q.roomTo = q.room = 2;
    r.near = Math.round(Math.hypot(q.x - p.x, q.y - p.y));
    P.g.enemies.update(1 / 60);
    r.after = Math.round(Math.hypot(q.x - p.x, q.y - p.y));
    return r;
  });
  const B = R.body;
  A(B.out === 1 && B.edge === 1 && B.held === 0 && B.boss === 1 && B.dash === 1 && !B.bossCalm, `身子：抓住 0，圈外、边上没抓住的、首领和冲刺中 1 ${JSON.stringify(B)}`);
  A(Math.abs(B.after - B.near) <= 3, `抓住的不占地方 ${JSON.stringify(B)}`);

  // 4) 快到抓不住的怪（1 级对蝙蝠）：到了黑球正中间也照样往回拉，要逆着吸力走出去，不会一到自己的位置就松手
  R.fast = await page.evaluate(() => {
    const P = window.__P, v = P.make({ lv: 1 }); P.open(330, 0, 9);
    const e = P.foe(P.b.x - 8, P.b.y, 'bat'); e.speed = 0;
    P.g.enemies.update(1 / 60);
    const H = v.place(P.b, P.h);
    e.speed = 1000; e.x = P.b.x - 8; e.y = P.b.y;
    H.suck(1 / 60, P.b.pull);
    return { back: +(8 - Math.hypot(e.x - P.b.x, e.y - P.b.y)).toFixed(2), want: +(P.b.pull / 60).toFixed(2), seat: Math.round(H.seat(e)), room: +e.roomTo.toFixed(2) };
  });
  A(Math.abs(R.fast.back - R.fast.want) < 0.1 && R.fast.room > 1, `抓不住的快怪：正中间照样往回拉，身子照旧 ${JSON.stringify(R.fast)}`);

  // 5) 伤害按远近
  R.hurt = await page.evaluate(() => {
    const P = window.__P, res = {};
    for (const [name, o] of [['普通暗', {}], ['极寒奇点', { ice: true }]]) {
      const v = P.make(o); P.open(330, 0, 9);
      const H = v.place(P.b, P.h), row = {};
      for (const k of [0, 0.3, 0.5, 0.7, 1]) { const e = P.foe(P.b.x + P.h * k, P.b.y); e.radius = 0; row[k] = +H.hurtK(e).toFixed(2); P.g.enemies.pool.release(e); }
      const g = P.foe(P.b.x + P.core + 50, P.b.y, 'golem'); g.radius = 60; row.boss = +H.hurtK(g).toFixed(2); P.g.enemies.pool.release(g);
      // 真的打：一跳、坍缩各打掉多少（黑球里 / 外圈边上）
      const near = P.foe(P.b.x, P.b.y), rim = P.foe(P.b.x, P.b.y - P.h * 0.97);
      for (const e of [near, rim]) { e.speed = 0; e.maxHp = 100; }
      P.g.enemies.update(1 / 60);
      const hit = (f) => { const a = [near.hp, rim.hp]; f(); return [a[0] - near.hp, a[1] - rim.hp].map((x) => +x.toFixed(1)); };
      const pos = [near.x, near.y, rim.x, rim.y];
      row.tick = hit(() => { for (const e of [near, rim]) v.bite(P.b, e, P.h, v.hole.hurtK(e), true); });
      [near.x, near.y, rim.x, rim.y] = pos;
      row.last = hit(() => v.collapse(P.b));
      row.set = [H.near, H.far];
      res[name] = row;
    }
    return res;
  });
  for (const [name, h] of Object.entries(R.hurt)) {
    A(h['0'] === h.set[0] && h['0.3'] === h['0'] && h['0.5'] < h['0.3'] && h['0.7'] < h['0.5'] && h['1'] < h['0.7'] && h['1'] >= h.set[1], `${name}：黑球里最疼，越往外越少 ${JSON.stringify(h)}`);
    A(h.boss === h['0'], `${name}：首领的身体碰到黑球就吃满 ${h.boss}`);
    A(h.tick[0] > h.tick[1] * 1.3 && h.last[0] > h.last[1] * 1.3, `${name}：真的打出来也是近的疼 ${JSON.stringify([h.tick, h.last])}`);
  }

  // 6) 虚空龙卷用同一个类；普通旋风不吸
  R.gale = await page.evaluate(() => {
    const P = window.__P, v = P.make({ gale: true }), p = P.g.player;
    const sway = v.def.sway; v.def.sway = 0;
    P.tick(2); if (v.gale) v.gale.timer = 1e9;
    v.spawn(0, 1);
    let t = null; v.pool.forEachActive((q) => { t = q; });
    Object.assign(t, { speed: 0, radius: 90, baseR: 90, life: 30, maxLife: 30, dmg: 0 });
    t.x = t.cx = p.x + 300; t.y = t.cy = p.y;
    v.hit = () => {}; const up = P.g.combat.status.knockup; P.g.combat.status.knockup = () => {}; // 只看吸，不看卷上天
    const L = P.crowd(50, 165, t.x, t.y);
    P.tick(150);
    const d = L.map((e) => Math.hypot(e.x - t.x, e.y - t.y));
    P.g.combat.status.knockup = up; v.def.sway = sway;
    return { same: v.hole instanceof P.BlackHole, dark: P.make().hole instanceof P.BlackHole, foes: L.length, inside: d.filter((x) => x < 90).length, covered: L.some((e) => e.covered) };
  });
  A(R.gale.same && R.gale.dark && R.gale.inside >= R.gale.foes * 0.75 && !R.gale.covered, `虚空龙卷用同一个类，也装得下 ${JSON.stringify(R.gale)}`);

  // 7) 掉进黑球的小怪不画血条，精英照画
  R.bars = await page.evaluate(() => {
    const P = window.__P; P.make(); P.open(300, 0, 9);
    const E = P.g.enemies, x = P.b.x, y = P.b.y;
    const small = P.foe(x + 6, y), elite = P.foe(x - 8, y), out = P.foe(x, y - P.h - 60), all = [small, elite, out];
    elite.elite = true; for (const e of all) e.speed = 0;
    P.look(x, y); P.tick(20);
    const bar = (e) => { // 这一帧画了几笔在它头上
      for (const q of all) q.hp = q.maxHp * 0.5;
      let n = 0; const f = E.bars.fillRect;
      E.bars.fillRect = function (a, b, w, h) { if (Math.abs(a + w / 2 - e.x) < 2 && Math.abs(b - (e.y - e.radius - 10)) < 3) n++; return f.call(this, a, b, w, h); };
      E.drawBars(); delete E.bars.fillRect; return n;
    };
    const r = { small: bar(small), elite: bar(elite), out: bar(out) };
    P.b.life = 0.01; P.tick(30); r.half = bar(small); // 黑洞没了半秒：还叠着，先不画
    P.tick(45); r.later = bar(small);
    return r;
  });
  A(R.bars.small === 0 && R.bars.elite >= 1 && R.bars.out >= 1 && R.bars.half === 0 && R.bars.later >= 1, `黑球盖住的小怪不画血条，精英和外面的照画；黑洞没了一秒后画回来 ${JSON.stringify(R.bars)}`);
} catch (e) { errs.push('TEST: ' + String(e.stack || e)); try { await page.screenshot({ path: `${out}/hole-error.png` }); } catch { /* 页面已经没了 */ } }
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
process.exit(errs.length ? 1 : 0);
