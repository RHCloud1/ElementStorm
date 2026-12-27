// 另外六种风暴（V3.1 第 08 章，试验 storm，默认关）。直接推进逻辑，不依赖机器帧率：
//   焚世：只烧亮着的几道、隔两秒换一批；烧死的会炸，每秒有上限，炸死的不再炸
//   洪流：水洼里的怪一直湿；浪只往外推，不会把怪推近；浪碰到水洼，所有水洼一起挨、一浪只连一次
//   飓境：怪和子弹往一边偏，没有一只被吹近；首领不动、精英少动；状态顺风带给后面的，算传播产物
//   地鸣：先找正在蓄力冲锋的方向、打断它；晕住；首领伤害减半、不晕
//   瘟疫：死在哪留在哪，边上有就续上、不叠；最多几处；叠着的两处同一只只挨一下
//   极昼：先照首领、精英；越照越疼；被照的别的伤害也更高，首领减半；结束立刻没了
//   九种都有：领先的元素够 4 点就出它自己的风眼；续局方向 / 水洼 / 毒源照旧；刮完没有残余
// 截图 six-*.png
// 用法（CI：tools/test/ci.sh）：node check-storm-six.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M10
 * @feature ES-STORM-06.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends config/storm, systems/storm, systems/storm-fields2, systems/storm-art2, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
const begin = async (stage, main) => {
  await S.start(['storm'], { stage, main });
  await page.evaluate(async () => {
    const { T } = window, { g, p } = T, { STORMS, STORM } = await import('./src/config/storm.js');
    const b = window.__ES.scene.getScene('Hud').banner; for (const x of [b].flat()) if (x && x.setVisible) x.setVisible(false);
    T.still(); if (T.enc) T.enc.update = () => {};
    Object.assign(T, {
      STORMS, STORM, st: g.storm, C: g.combat,
      clear: () => g.enemies.releaseAll(),
      ring: (n, r, o) => Array.from({ length: n }, (_, i) => T.mob(Math.cos((i / n) * 6.283) * r, Math.sin((i / n) * 6.283) * r, o)),
      lost: (e) => e.maxHp - e.hp, d: (e) => Math.hypot(e.x - p.x, e.y - p.y),
      blow: (el, tier = 8) => { g.storm.test(el, tier); return g.storm.act.s; },
    });
  });
};
// 画一帧看看：逻辑停在这一刻
const look = async (el) => {
  const f = await page.evaluate(() => { const { g } = window.T; g.scene.resume(); g.__step = g.sys.sceneUpdate; g.sys.sceneUpdate = () => { g.elementArt.update(g); }; return window.__ES.loop.frame; });
  await page.waitForFunction((f) => window.__ES.loop.frame >= f + 3, f, { timeout: 60000, polling: 30 });
  await page.screenshot({ path: `${S.out}/six-${el}.png` });
  await page.evaluate(() => { const { g } = window.T; g.sys.sceneUpdate = g.__step; g.scene.pause(); });
};
try {
  // ---- 焚世 ----
  await begin(3, 'flame');
  R.fire = await page.evaluate(() => {
    const { T } = window, { STORMS, st } = T, c = STORMS.fire, o = {};
    const es = []; for (let x = -300; x <= 300; x += 60) for (let y = -540; y <= 540; y += 90) es.push(T.mob(x, y));
    const s = T.blow('fire'), def = st.act.def; let bad = 0; const phases = new Set(), hit = new Set(), src = st.act.src, real = src.hit.bind(src); src.hit = (e, ...k) => { hit.add(e); if (!def.lit(st.act, def.lane(st.act, e.x, e.y))) bad++; return real(e, ...k); };
    for (let i = 0; i < 60 * 9; i++) { T.go(1 / 60); phases.add(s.phase); }
    o.all = hit.size / es.length; o.bad = bad; o.phases = phases.size; o.burn = es.filter((e) => e.burnTime > 0).length > 0;
    st.finish(); T.go(3); const h2 = es.map((e) => e.hp); T.go(1); o.after = es.every((e, k) => e.hp === h2[k]);
    // 血很少、挤成一团：炸的次数有上限
    T.clear(); const s2 = T.blow('fire'); let most = 0; for (let i = 0; i < 60 * 6; i++) { if (i % 6 === 0) for (let k = 0; k < 4; k++) T.mob(-300 + ((i * 7 + k * 151) % 600), -200 + ((i * 13 + k * 97) % 400), { hp: 20 }); T.go(1 / 60); most = Math.max(most, s2.boomed || 0); } o.booms = most; o.cap = c.booms * 7;
    st.finish(); T.clear(); T.ring(26, 230); T.ring(14, 330); T.blow('fire'); T.go(1.2); return o;
  });
  { const o = R.fire; A(o.all === 1 && o.bad === 0 && o.phases >= 4 && o.burn && o.after, `焚世：只烧亮着的道、轮一遍都烧到、结束没残余 ${JSON.stringify(o)}`); A(o.booms >= 5 && o.booms <= o.cap, `焚世：爆燃有上限 ${JSON.stringify(o)}`); }
  await look('fire');

  // ---- 洪流 ----
  await begin(2, 'nova');
  R.water = await page.evaluate(() => {
    const { T } = window, { STORMS, st } = T, c = STORMS.water, o = {}, es = [...T.ring(10, 180), ...T.ring(16, 300)]; for (const e of es) e.kbResist = 0;
    const s = T.blow('water'); T.go(0.6); o.pools = s.pools.length; o.apart = s.pools.every((a, i) => s.pools.every((b, k) => k === i || Math.hypot(a.x - b.x, a.y - b.y) >= c.R * 1.7));
    const inPool = (e) => s.pools.some((q) => Math.hypot(q.x - e.x, q.y - e.y) < c.R); o.wet = es.filter(inPool).every((e) => e.wet > 0) && es.some(inPool);
    for (let i = 0; i < 90 && !s.wave; i++) T.go(1 / 60); const w = s.wave; o.wave = !!w && !w.linked; const d0 = es.map((e) => T.d(e)), h0 = es.map((e) => T.lost(e));
    for (let i = 0; i < 110 && s.wave; i++) T.go(1 / 60);
    const back = (e, i) => Math.cos(w.a) * (e.x - w.x) + Math.sin(w.a) * (e.y - w.y) <= 0; o.near = Math.min(...es.map((e, i) => T.d(e) - d0[i])) > -2; o.pushed = es.filter((e, i) => T.d(e) - d0[i] > 15).length; o.linked = s.linked;
    o.behind = es.filter((e, i) => back(e, i) && T.lost(e) > h0[i]).length; o.front = es.filter((e, i) => !back(e, i)).every((e, i) => T.lost(e) > 0);
    const l = s.linkAt; T.go(1); o.once = s.linkAt === l; st.finish(); T.go(0.2); const h = es.map((e) => e.hp); T.go(1); o.after = es.every((e, i) => e.hp === h[i]);
    T.clear(); T.ring(10, 180); T.ring(18, 300); T.blow('water'); T.go(1.55); return o;
  });
  { const o = R.water; A(o.pools === 5 && o.apart && o.wet && o.wave && o.linked > 0 && o.linked <= 24 && o.once && o.front && o.after, `洪流 ${JSON.stringify(o)}`); A(o.near && o.pushed > 0, `洪流：只往外推 ${JSON.stringify(o)}`); A(o.behind > 0, `洪流：浪后面的水洼也连上 ${JSON.stringify(o)}`); }
  await look('water');

  // ---- 飓境 ----
  await begin(1, 'tornado');
  R.wind = await page.evaluate(() => {
    const { T } = window, { STORMS, st, g, p } = T, c = STORMS.wind, o = {}, es = [...T.ring(16, 200), T.mob(240, 60), T.mob(260, -60), T.mob(280, 10)], boss = T.mob(-150, 200), elite = T.mob(150, 200, { elite: true }); boss.boss = true; elite.ccMul = 0.5; const same = T.mob(150, 230);
    const s = T.blow('wind'); o.dir = s.dir; const all = [...es, boss, elite, same], at = all.map((e) => [e.x, e.y, T.d(e)]);
    const sh = g.behaviors.shots.find((q) => q.life <= 0); Object.assign(sh, { x: p.x - 200, y: p.y - 60, vx: 0, vy: 0, life: 4, damage: 1, radius: 8 }); const far = Math.hypot(sh.x - p.x, sh.y - p.y), sx = sh.x, sy = sh.y;
    T.go(2); const mv = (e) => { const i = all.indexOf(e); return Math.hypot(e.x - at[i][0], e.y - at[i][1]); };
    o.near = Math.min(...all.map((e, i) => T.d(e) - at[i][2])) > -1.5; o.moved = Math.round(mv(es[16])); o.boss = mv(boss) < 1; o.elite = +(mv(elite) / mv(same)).toFixed(2); o.shot = [Math.hypot(sh.x - p.x, sh.y - p.y) >= far - 1, Math.hypot(sh.x - sx, sh.y - sy) > 10].join(); sh.life = 0.01;
    // 顺风带状态
    T.clear(); st.finish(); const s2 = T.blow('wind'); s2.dir = 1; const a = T.mob(100, 300), b = T.mob(210, 300), up = T.mob(0, 300); T.C.hitSrc = '试'; g.combat.status.burn(a, 5, 9); T.C.hitSrc = null; T.go(1.2); o.carry = [b.burnTime > 0, g.combat.status.isCarried(b, 'burn'), up.burnTime > 0, b.burnSrc].join();
    st.finish(); T.clear(); T.ring(24, 240).forEach((e, i) => { if (i % 4 === 0) g.combat.status.burn(e, 3, 9); }); T.ring(14, 320); T.blow('wind'); T.go(1.55); return o;
  });
  { const o = R.wind; A(o.dir === 1 && o.near && o.moved > 80 && o.boss && Math.abs(o.elite - 0.5) < 0.12 && o.shot === 'true,true', `飓境：都偏、没有一只被吹近 ${JSON.stringify(o)}`); A(o.carry === 'true,true,false,试', `飓境：顺风带状态 ${o.carry}`); }
  await look('wind');

  // ---- 地鸣 ----
  await begin(6, 'guard');
  R.earth = await page.evaluate(() => {
    const { T } = window, { STORMS, st, g } = T, c = STORMS.earth, o = {}, crowd = Array.from({ length: 8 }, (_, i) => T.mob(-200 - (i % 4) * 30, (i >> 2) * 30 - 15)), wolf = T.mob(230, 0, { type: 'wolf' });
    o.type = wolf.def.behavior.type; wolf.bState = 1; wolf.bT = 9; const s = T.blow('earth', 4); T.go(0.32); o.ridges = s.ridges.length; o.to = Math.abs(Math.sin(s.ridges[0].a)) < 0.2 && Math.cos(s.ridges[0].a) > 0; T.go(1); o.cut = wolf.bState; o.stun = wolf.stun > 0 || T.lost(wolf) > 0; o.left = crowd.every((e) => T.lost(e) === 0);
    st.finish(); T.clear(); const boss = T.mob(150, 20), m = T.mob(150, -20); boss.boss = true; T.blow('earth', 4); T.go(1.1); o.half = +(T.lost(boss) / T.lost(m)).toFixed(2); o.bossStun = boss.stun > 0;
    T.go(1); st.finish(); const h = m.hp; T.go(2); o.after = m.hp === h; T.clear(); T.ring(12, 200); T.ring(20, 320); T.blow('earth'); T.go(1.35); o.two = st.act.s.ridges.length; return o;
  });
  { const o = R.earth; A(o.type === 'charger' && o.ridges === 1 && o.to && o.cut === 0 && o.stun && o.left && o.after && o.two === 2, `地鸣：找冲锋的、打断 ${JSON.stringify(o)}`); A(Math.abs(o.half - 0.5) < 0.08 && !o.bossStun, `地鸣：首领减半不晕 ${JSON.stringify(o)}`); }
  await look('earth');

  // ---- 瘟疫 ----
  await begin(2, 'trail');
  R.poison = await page.evaluate(() => {
    const { T } = window, { STORMS, st, C } = T, c = STORMS.poison, o = {}, s = T.blow('poison'); o.none = s.pools.length; const kill = (x, y) => C.kill(T.mob(x, y));
    kill(200, 0); o.one = s.pools.length; T.go(1); kill(240, 0); o.again = [s.pools.length, s.pools[0].life === c.life].join(); kill(200 + c.apart + 5, 0); o.two = s.pools.length;
    const mid = T.mob(200 + c.apart / 2, 0); s.next = s.t; T.go(1 / 60); o.once = Math.round(T.lost(mid)); o.poison = mid.poison; for (let i = 0; i < 20; i++) kill(-300 + (i % 5) * 120, -500 + Math.floor(i / 5) * 120); o.most = s.pools.length; o.cap = c.most[2];
    T.go(c.life + 0.2); o.gone = s.pools.length; st.finish(); T.clear(); T.ring(12, 200); T.ring(16, 300); const s2 = T.blow('poison'); o.seeds = s2.pools.length; T.go(0.5); for (const [x, y] of [[-200, 140], [150, 260], [-60, -280], [230, -120]]) kill(x, y); T.go(0.6); return o;
  });
  { const o = R.poison; A(o.none === 0 && o.one === 1 && o.again === '1,true' && o.two === 2 && o.most === o.cap && o.gone === 0 && o.seeds === 2, `瘟疫：毒源 ${JSON.stringify(o)}`); A(o.once > 0 && o.once < 16 * 2.2 && o.poison === 1, `瘟疫：两处叠着只挨一下 ${JSON.stringify(o)}`); }
  await look('poison');

  // ---- 极昼 ----
  await begin(7, 'laser');
  R.light = await page.evaluate(() => {
    const { T } = window, { STORMS, st, C, w } = T, c = STORMS.light, o = {}, boss = T.mob(200, -200), el = T.mob(-200, -200, { elite: true }), big = T.mob(0, 260, { hp: 5e6 }), small = T.ring(8, 200); boss.boss = true;
    T.p.stats.critChance = 0; const s = T.blow('light'); T.go(0.6); o.on = s.beams.map((b) => [boss, el, big].indexOf(b.e)).sort().join(); o.rest = small.every((e) => T.lost(e) === 0);
    const tick = (e) => { const h = e.hp; for (let i = 0; i < 20; i++) { T.go(1 / 60); if (e.hp < h) return h - e.hp; } return 0; }; const early = tick(big); T.go(3.2); o.ramp = +(tick(big) / early).toFixed(1);
    const hit = (e) => { const h = e.hp; C.damage(e, 100, { fx: 'light', small: true }); return h - e.hp; }; const base = hit(small[0]); o.bare = [hit(el) / base, hit(boss) / base].map((x) => +x.toFixed(3)); o.map = C.bared.size;
    C.kill(el); T.go(0.6); o.next = s.beams.filter((b) => b.e).length; o.other = s.beams.some((b) => small.includes(b.e)); st.finish(); o.end = C.bared === null; o.after = +(hit(big) / base).toFixed(3); void w;
    T.clear(); T.mob(180, -240, { elite: true }); T.mob(-190, -120, { type: 'beetle' }); T.mob(120, 220, { type: 'beetle' }); T.ring(14, 280); T.blow('light'); T.go(2.6); return o;
  });
  { const o = R.light; A(o.on === '0,1,2' && o.rest && o.ramp > 1.5 && o.ramp <= 2.6 && o.map === 3 && o.next === 3 && o.other && o.end, `极昼：盯最难打的三只、越照越疼 ${JSON.stringify(o)}`); A(Math.abs(o.bare[0] - 1.25) < 0.02 && Math.abs(o.bare[1] - 1.125) < 0.02 && Math.abs(o.after - 1) < 0.02, `极昼：弱点 ${JSON.stringify(o)}`); }
  await look('light');

  // ---- 自己的风眼、续局 ----
  R.eye = await page.evaluate(() => {
    const { T } = window, { STORMS, STORM, st, g } = T, o = {}; T.clear(); st.finish(); o.names = Object.keys(STORMS).length;
    o.eyes = Object.keys(STORMS).filter((el) => { st.eye = null; st.state = 'wait'; st.t = 0; g.resonance.extra = { [el]: STORM.tier + 1 }; g.resonance.refresh(); T.go(0.1); return st.eye && st.eye.el === el; }).length; st.eye = null;
    o.back = {}; T.ring(20, 260);
    for (const el of ['fire', 'water', 'wind', 'earth', 'poison', 'light']) {
      T.blow(el, 6); T.go(1.3); const key = () => { const s = st.act.s; return JSON.stringify([st.act.el, Math.round(st.act.left * 10), s.dir, s.ang, s.phase, (s.pools || []).map((q) => [Math.round(q.x - T.p.x), Math.round(q.y - T.p.y)])]); };
      const a = key(), snap = JSON.parse(JSON.stringify(st.saveState())); st.finish(); st.loadState(snap); const b = key(); T.go(1); o.back[el] = a === b && st.state === 'active' ? 'ok' : `${a} → ${b}`; T.go(20); o.back[el] += st.state === 'charge' ? '' : st.state;
    }
    return o;
  });
  A(R.eye.names === 9 && R.eye.eyes === 9, `九种都出自己的风眼 ${JSON.stringify(R.eye)}`);
  A(Object.values(R.eye.back).every((x) => x === 'ok'), `续局照旧 ${JSON.stringify(R.eye.back)}`);
  // ---- 变体（研究 Lv6）：九种都刮得起来，总伤害和原来的差不多 ----
  R.alts = {};
  for (const [el, main] of Object.entries({ thunder: 'chain', ice: 'orbit', void: 'voidorb', fire: 'flame', water: 'nova', wind: 'tornado', earth: 'guard', poison: 'trail', light: 'laser' })) {
    await begin(1, main);
    R.alts[el] = await page.evaluate((el) => {
      const { T } = window, { st } = T, sum = (alt) => { T.clear(); const HP = 4000, es = [...T.ring(10, 170, { hp: HP }), ...T.ring(16, 270, { hp: HP }), ...T.ring(12, 360, { hp: HP })]; for (const e of es) e.speed = 45; // 会走动：站着不动的话，定火这种不换地方的会一直烧同几只
        // 血量接近后半局的怪：百万血会把爆燃、中毒这些按血量百分比扣的放大几百倍
         st.alts = alt ? { [el]: true } : {}; st.test(el, 6); const name = st.act.cfg.name;
        for (let i = 0; i < 19; i++) { T.go(0.5); if (el !== 'poison') continue; const a = i * 2.4; T.C.kill(T.mob(Math.cos(a) * 200, Math.sin(a) * 200)); } // 瘟疫靠死的怪留毒：每半秒死一只
        const v = es.reduce((n, e) => n + Math.min(HP, T.lost(e)), 0); st.finish(); return [name, Math.round(v), es.filter((e) => T.lost(e) > 0).length]; };
      // 火道的角度每场不一样，一场看不准：火取六场平均
      const many = (alt) => { const r = [...Array(el === 'fire' ? 6 : 1)].map(() => sum(alt)), avg = (k) => Math.round(r.reduce((n, x) => n + x[k], 0) / r.length); return [r[0][0], avg(1), avg(2)]; };
      const a = many(false), b = many(true); return { names: [a[0], b[0]].join('/'), raw: [a.slice(1), b.slice(1)].join(' | '), ratio: +(b[1] / Math.max(1, a[1])).toFixed(2) };
    }, el);
  }
  // 定火：主角脚下那道一定空着，整场不换
  await begin(1, 'flame');
  R.stay = await page.evaluate(() => { const { T } = window, { st } = T, o = { under: 0, near: 0, moved: 0 }; st.alts = { fire: true };
    for (let i = 0; i < 8; i++) { T.clear(); st.test('fire', i % 2 ? 6 : 8); const a = st.act, d = a.def, k = d.lane(a, T.p.x, T.p.y), was = a.s.phase; if (d.lit(a, k)) o.under++; if (d.lit(a, k - 1) || d.lit(a, k + 1)) o.near++; T.go(5); if (a.s.phase !== was) o.moved++; st.finish(); } return [o.under, o.near, o.moved].join(); });
  A(R.stay === '0,8,0', `定火脚下不烧、旁边有火、不换地方 ${R.stay}`);
  for (const [el, o] of Object.entries(R.alts)) A(o.ratio > 0.55 && o.ratio < 1.8, `变体 ${el} 伤害差太多 ${JSON.stringify(o)}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
