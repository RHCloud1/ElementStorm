// 无尽轮换（ES-SHIFT-01，试验 shift）：什么时候考、考什么、和首领错开、预告和收尾的话、每秒总血量不变、吐子弹的有上限、读档接得上、没打开时刷怪不变。
// 用法（CI：tools/test/ci.sh）：node check-shift.mjs [url] [outDir]
/**
 * @module M12
 * @feature ES-SHIFT-01.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends M12/ES-SHIFT-01, tools/test/lib/sandbox.js
 * @verify tools/test/check-shift.mjs
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
const solo = (trials, more = {}) => S.start(trials, { stage: 1, main: 'flame', endless: 'solo', ...more }).then(() => page.evaluate(() => {
  const { g } = window.T; window.__said = []; const hud = window.__ES.scene.getScene('Hud'); hud.showDiscovery = (t) => window.__said.push(t); g.shift.say = (t) => window.__said.push(t);
  g.run.endless = true; window.__to = (t) => { g.run.time = (g.run.endlessAt || 0) + t; g.shift.update(0.6); };
}));
try {
  await solo(['shift']);
  R.solo = await page.evaluate(async () => {
    const { ENDLESS, SHIFT } = await import('./src/config/endless.js'), { ENEMIES } = await import('./src/config/enemies.js'), { THEMES } = await import('./src/config/stages.js');
    const { g } = window.T, sp = g.spawner, o = { kinds: [], hp: [], bosses: [], maps: [] };
    const flow = (seg, rate) => { let w = 0, h = 0; for (const [id, k, q] of seg.types) { w += k; h += k * (q || ENEMIES[id].group || 1) * ENEMIES[id].hp; } return (rate * h * (seg.thick || 1)) / w; };
    window.__to(100); o.early = !!sp.force;
    for (let k = 0; k < 8; k++) {
      const a = SHIFT.from + k * SHIFT.every;
      window.__to(a - 5); o.warned = window.__said.length;
      window.__to(a + 0.5); o.kinds.push(g.shift.kind);
      const f = sp.force, { seg: b, next } = sp.segmentAt(g.run.time), span = b.span || (next ? next.time - b.time : 300), rate = b.rate + (b.rateEnd - b.rate) * Math.min(1, (g.run.time - b.time) / span), tough = k % 4 === 2 ? SHIFT.volley.tough : f.fears.tough;
      o.hp.push(+(flow(f, f.rate) / flow(b, rate) / tough).toFixed(2));
      o.maps.push(f.types.every(([id]) => ['slime', 'bat', 'beetle', 'riveter', 'exploder'].includes(id) || THEMES[k % 7].enemies.includes(id) || ENEMIES[id].behavior?.type === 'ranged'));
      g.run.kills += 40; window.__to(a + SHIFT.last + 0.5); o.after = !!sp.force;
      for (let i = 0; i < 40; i++) { const at = ENDLESS.firstBoss + i * ENDLESS.bossEvery; if (at > a - 10 && at < a + SHIFT.last + 10) o.bosses.push(at); }
    }
    o.passed = g.shift.passed; o.said = window.__said.slice(0, 4); o.n = window.__said.length;
    return o;
  });
  { const o = R.solo; A(!o.early && o.kinds.join() === 'swarm,armor,volley,rush,swarm,armor,volley,rush' && !o.after && o.passed === 8 && o.n === 16, `什么时候考什么 ${JSON.stringify(o)}`);
    A(o.bosses.length === 0, `和首领撞上 ${o.bosses}`); A(o.hp.every((x) => x > 0.93 && x < 1.07), `总血量 ${o.hp}`); A(o.maps.every(Boolean), `怪不是那张图的 ${o.maps}`);
    A(/下一考「虫潮」考铺场.*怕火、水、电、毒/.test(o.said[0]) && /顶住了「虫潮」，打死 40 只/.test(o.said[1]) && /考单体/.test(o.said[2]), `话 ${JSON.stringify(o.said)}`); }

  // 吐子弹的有上限；怕的伤害加成打得到
  R.volley = await page.evaluate(async () => {
    const { SHIFT } = await import('./src/config/endless.js'), { g } = window.T, o = {}; const a = SHIFT.from + 2 * SHIFT.every; g.enemies.releaseAll(); g.shift.n = -1; g.spawner.force = null; window.__to(a + 1); o.kind = g.shift.kind; o.types = g.spawner.force.types.length;
    for (let i = 0; i < SHIFT.volley.ranged; i++) g.enemies.spawn('imp', window.T.p.x + 300, window.T.p.y + i * 20, 1); g.shift.countT = 0; window.__to(a + 2); o.capped = g.spawner.force.types.map((x) => x[0]).join(); g.enemies.releaseAll(); g.shift.countT = 0; window.__to(a + 3); o.back = g.spawner.force.types.length;
    let made = 0; const was = g.enemies.spawn.bind(g.enemies); g.enemies.spawn = (...x) => { const e = was(...x); if (e) made++; return e; }; delete g.spawner.update; for (let i = 0; i < 60; i++) g.spawner.update(0.1, g.run.time); o.made = made; g.enemies.spawn = was; o.feared = g.enemies.list.filter((e) => !e.dead && e.fears).length; return o;
  });
  A(R.volley.kind === 'volley' && R.volley.types > 1 && R.volley.capped === 'slime' && R.volley.back > 1 && R.volley.made > 0 && R.volley.feared > 0, `齐射 ${JSON.stringify(R.volley)}`);
  await page.evaluate(() => { const g = window.T.g; const h = window.__ES.scene.getScene('Hud'); if (h.banner) h.banner.setVisible(false); g.scene.resume(); }); await S.shot('shift-volley', 3500); await page.evaluate(() => { window.T.g.scene.pause(); });

  // 读档：半截里接着考，次数还在
  const snap = await page.evaluate(() => { const { g } = window.T; g.shift.passed = 6; return window.T.snap(); });
  await S.start(['shift'], { resume: snap });
  R.back = await page.evaluate(() => { const { g } = window.T; g.shift.say = () => {}; g.shift.update(0.1); return [g.shift.on, g.shift.passed, g.shift.kind, !!g.spawner.force, g.shift.whole].join(); });
  A(R.back === 'true,6,volley,true,false', `读档 ${R.back}`);

  // 没打开：不换
  await solo([]);
  R.off = await page.evaluate(() => { window.__to(240); const { g } = window.T; return [g.shift.on, !!g.spawner.force, window.__said.length, g.shift.saveState() === undefined].join(); });
  A(R.off === 'false,false,0,true', `没打开 ${R.off}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
