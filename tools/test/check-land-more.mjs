// 另外五张图地上的机关（ES-LAND-03，试验 land）：地缝分组轮着喷、敌我都伤；冰面让怪滑过头、火能烤化；雷柱一根根劈、电能叫来；孢子踩到 / 火点会炸、风吹走；
// 引力井拽怪、弯子弹。先亮后发作；总有地方站；首领只吃零头；存档接得上；没打开时一样都没有。用法（CI：tools/test/ci.sh）：node check-land-more.mjs [url] [outDir]
/**
 * @module M05
 * @feature ES-LAND-03.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends M05/ES-LAND-03, tools/test/lib/sandbox.js
 * @verify tools/test/check-land-more.mjs
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
const begin = async (trials, stage) => {
  await S.start(trials, { stage, main: 'flame' });
  await page.evaluate(async () => {
    const { T } = window, { g, p } = T, { LAND } = await import('./src/config/land.js');
    for (const el of ['thunder', 'wind']) T.learn(el);
    T.still(); if (T.enc) T.enc.update = () => {}; g.bosses.schedule = null; T.hurt = 0; p.takeDamage = (n, k, from) => { if (k !== 'skill') return false; T.hurt++; T.from = from; return true; }; // 只数地上的机关，怪碰到的不算
    // 把这张图的机关摆在主角左上角往右一排（不靠时间）
    T.lay = (dx = -250, dy = -260) => { const c = LAND[g.stage.key]; g.enemies.releaseAll(); g.land.t = 1e9; g.land.lay(c.tiles.map(([u, v, r]) => ({ kind: c.kind, x: p.x + dx + u, y: p.y + dy + v, r }))); T.G = g.terrain; T.C = c; return T.G; };
    T.at = (t, dx = 0, dy = 0, o = {}) => T.mob(t.x - p.x + dx, t.y - p.y + dy, { hp: 1000, ...o });
    T.hit = (el, e) => g.weapons.owned.get(T.ids[el]).hit(e, 1, p.x, p.y, 0);
    T.until = (f, max = 20) => { let n = 0; while (!f() && n++ < max * 60) T.go(1 / 60); return !!f(); };
    T.show = () => { g.step = () => {}; g.scene.resume(); }; T.hide = () => { g.scene.pause(); delete g.step; };
  });
};
const snap = async (name) => { await page.evaluate(() => { window.T.show(); }); await S.shot(name, 350); await page.evaluate(() => { window.T.hide(); }); };
try {
  await begin([], 3); R.off = await page.evaluate(() => { const { T } = window; T.g.run.time = 60; T.g.land.t = 0; T.go(1.2); return [!!T.g.land.cfg, T.g.terrain === null].join(); }); A(R.off === 'false,true', `没打开 ${R.off}`);

  await begin(['land'], 3); // 地缝
  R.when = await page.evaluate(() => { const { T } = window, { g } = T; g.run.time = 56; T.go(0.7); const G = g.terrain; return { kind: G && G.tiles[0].kind, off: G && G.tiles.every((t) => Math.abs(t.x - T.p.x) > 300 || Math.abs(t.y - T.p.y) > 560), n: g.land.n }; });
  A(R.when.kind === 'vent' && R.when.off && R.when.n === 1, `按时间放在前面 ${JSON.stringify(R.when)}`);
  R.vent = await page.evaluate(() => {
    const { T } = window, { p } = T, G = T.lay(), a = G.tiles[0], b = G.tiles[1], o = {}, e = T.at(a), el = T.at(a, 20, 10, { elite: true }), boss = T.at(a, -30, 0); boss.boss = true; p.sprite.setPosition(a.x, a.y + 30);
    T.until(() => a.state === 'warn'); o.warn = e.hp === e.maxHp && T.hurt === 0; let both = false; T.until(() => { if (b.state === 'hot' && a.state === 'hot') both = true; return a.state === 'hot'; }); T.go(0.02);
    o.foe = +(e.hp / e.maxHp).toFixed(2); o.elite = +(el.hp / el.maxHp).toFixed(2); o.boss = +(boss.hp / boss.maxHp).toFixed(3); o.me = T.hurt; o.from = T.from; const hp = e.hp; T.go(0.3); o.once = e.hp === hp; T.go(8); for (let i = 0; i < 600; i++) { T.go(1 / 60); if (b.state === 'hot' && a.state === 'hot') both = true; } o.both = both; o.risky = G.risky(a.x, a.y, 0) === ['warn', 'hot'].includes(a.state); boss.boss = false; return o;
  });
  A(R.vent.warn && R.vent.foe === 0.78 && R.vent.elite === 0.93 && R.vent.boss > 0.98 && R.vent.me === 1 && R.vent.from === '地缝' && R.vent.once && !R.vent.both && R.vent.risky, `地缝 ${JSON.stringify(R.vent)}`);
  await page.evaluate(() => { const { T } = window; T.p.sprite.setPosition(T.p.x, T.p.y + 200); const G = T.lay(-240, -330); T.at(G.tiles[0], 10, 0); T.at(G.tiles[3], 0, 10); T.until(() => G.tiles[0].state === 'warn'); T.go(0.8); }); await snap('land-vent');
  R.save = await page.evaluate(() => { const { T } = window, { g } = T, a = JSON.parse(JSON.stringify(g.land.saveState())); g.land.loadState(a); const b = g.land.saveState(); return JSON.stringify(a.tiles) === JSON.stringify(JSON.parse(JSON.stringify(b)).tiles) && g.terrain.constructor.name === 'Ground'; }); A(R.save, '存档接得上');
  R.far = await page.evaluate(() => { const { T } = window, { p } = T, G = T.lay(-3000, 0), e = T.at(G.tiles[0]); const s = T.until(() => G.tiles[0].state === 'hot'); T.go(0.05); return s && e.hp === e.maxHp; }); A(R.far, '屏幕外的不伤怪');

  await begin(['land'], 4); // 冰面
  R.rime = await page.evaluate(() => {
    const { T } = window, { g, p } = T, G = T.lay(-100, -100), t = G.tiles[0], o = {};
    // 两只一样的怪从左边来，主角忽然跑到上面：冰上的那只还往前滑
    const run = (ice) => { g.enemies.releaseAll(); const e = T.at(t, ice ? 0 : -600, 0); e.speed = 200; p.sprite.setPosition(e.x + 400, e.y); T.go(0.25); const x = e.x; p.sprite.setPosition(e.x, e.y - 400); T.go(0.2); const s = e.x - x; e.dead || g.enemies.releaseAll(); return s; };
    const px = p.x, py = p.y; o.ice = run(true); p.sprite.setPosition(px, py); o.dry = run(false); p.sprite.setPosition(px, py);
    const e = T.at(t); T.hit('fire', e); o.pool = t.state; T.go(0.1); o.wet = e.wet > 0; T.until(() => t.state === 'idle', 12); o.back = t.state; o.melts = G.stats.melts; return o;
  });
  A(R.rime.ice > R.rime.dry + 12 && R.rime.pool === 'pool' && R.rime.wet && R.rime.back === 'idle' && R.rime.melts === 1, `冰面 ${JSON.stringify(R.rime)}`);
  await page.evaluate(() => { const { T } = window, G = T.lay(-240, -330); const e = T.at(G.tiles[1]); T.hit('fire', e); T.go(0.2); }); await snap('land-rime');

  await begin(['land'], 5); // 雷柱
  R.pillar = await page.evaluate(() => {
    const { T } = window, { p } = T, G = T.lay(-240, -200), o = { order: [], most: 0 }; p.sprite.setPosition(p.x, p.y + 330); const e = T.at(G.tiles[0], 40, 0); let last = -1;
    for (let i = 0; i < 60 * 13; i++) { T.go(1 / 60); const w = G.tiles.filter((t) => t.state === 'warn'); o.most = Math.max(o.most, w.length); if (w.length && w[0].id !== last) { last = w[0].id; o.order.push(last); } }
    o.foe = +(e.hp / e.maxHp).toFixed(2); o.shock = G.stats.burnHits >= 1; const k = G.tiles[3]; const m = T.at(k, 30, 0); T.until(() => !G.tiles.some((t) => t.state !== 'idle')); T.hit('thunder', m); o.call = k.state; return o;
  });
  A(R.pillar.order.slice(0, 5).join() === '0,1,2,3,4' && R.pillar.most === 1 && R.pillar.foe <= 0.8 && R.pillar.shock && R.pillar.call === 'warn', `雷柱 ${JSON.stringify(R.pillar)}`);
  await page.evaluate(() => { const { T } = window, G = T.lay(-240, -330); T.until(() => G.tiles[1].state === 'warn'); T.go(0.9); }); await snap('land-pillar');

  await begin(['land'], 6); // 孢子
  R.spore = await page.evaluate(() => {
    const { T } = window, { p } = T, G = T.lay(-250, -300), o = {}, [a, b, c] = G.tiles, e = T.at(a, 30, 0); T.go(1); o.calm = a.state; T.hit('fire', e); o.lit = a.state; T.go(0.3); o.wait = e.hp === e.maxHp - 0 || e.hp > e.maxHp * 0.95; T.go(0.4); o.foe = +(e.hp / e.maxHp).toFixed(1); o.gone = a.state;
    const f = T.at(b, 20, 0); T.hit('wind', f); o.blown = b.state; T.go(0.8); o.safe = f.hp > f.maxHp * 0.95; T.hurt = 0; p.sprite.setPosition(c.x + 20, c.y); T.go(0.05); o.step = c.state; T.go(0.7); o.me = T.hurt; o.from = T.from; return o;
  });
  A(R.spore.calm === 'idle' && R.spore.lit === 'warn' && R.spore.wait && R.spore.foe === 0.7 && R.spore.gone === 'burnt' && R.spore.blown === 'burnt' && R.spore.safe && R.spore.step === 'warn' && R.spore.me === 1 && R.spore.from === '孢子', `孢子 ${JSON.stringify(R.spore)}`);
  await page.evaluate(() => { const { T } = window, G = T.lay(-240, -400); const e = T.at(G.tiles[1], 20, 0); T.hit('fire', e); T.go(0.4); }); await snap('land-spore');

  await begin(['land'], 7); // 引力井
  R.well = await page.evaluate(() => {
    const { T } = window, { g, p } = T, G = T.lay(-100, -200), t = G.tiles[0], o = {}, e = T.at(t, 110, 0), boss = T.at(t, -110, 0); boss.boss = true; const d0 = 110, bx = boss.x; T.until(() => t.state === 'warn'); o.before = Math.abs(Math.hypot(e.x - t.x, e.y - t.y) - d0) < 3; T.until(() => t.state === 'hot'); T.go(0.5);
    o.pulled = Math.round(d0 - Math.hypot(e.x - t.x, e.y - t.y)); o.boss = Math.abs(boss.x - bx) < 1; boss.boss = false; const px = p.x; T.go(0.2); o.me = p.x === px;
    const fly = (y) => { const s = g.behaviors.shots.find((q) => q.life <= 0); Object.assign(s, { x: t.x - 140, y: t.y + y, vx: 200, vy: 0, life: 4, radius: 8, damage: 1, from: '测试', bent: false }); return s; }, s = fly(-70), v = 200; T.go(0.6); o.bent = Math.abs(s.vy) > 20 || s.life <= 0; o.speed = s.life <= 0 || Math.abs(Math.hypot(s.vx, s.vy) - v) < 1; fly(0); T.go(0.9); o.eaten = G.stats.eaten || 0; return o;
  });
  A(R.well.before && R.well.pulled >= 15 && R.well.boss && R.well.me && R.well.bent && R.well.speed && R.well.eaten >= 1, `引力井 ${JSON.stringify(R.well)}`);
  await page.evaluate(() => { const { T } = window, G = T.lay(-160, -300); T.until(() => G.tiles[0].state === 'hot'); T.go(0.4); }); await snap('land-well');
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
