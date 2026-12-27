// 潮渊水母新打法（ES-JELLY-01，试验 golem）：三段各出什么；先预警再伤人；中间的道走得通、砸的圈盖不满；小水母从空着的那边来；电 / 冰打中就缩回去；
// 出招时不放弹幕、不挪窝；死了收干净；没打开时还是老样子。用法（CI：tools/test/ci.sh）：node check-jelly.mjs [url] [outDir]
/**
 * @module M05
 * @feature ES-JELLY-01.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends M05/ES-JELLY-01, tools/test/lib/sandbox.js
 * @verify tools/test/check-jelly.mjs
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
const begin = async (trials) => {
  await S.start(trials, { stage: 2, main: 'flame' });
  await page.evaluate(async () => {
    const { T } = window, { g, p } = T, { JELLY } = await import('./src/config/bosses.js'), b = window.__ES.scene.getScene('Hud').banner;
    for (const x of [b].flat()) if (x && x.setVisible) x.setVisible(false);
    T.still(); if (T.enc) T.enc.update = () => {};
    const B = g.bosses; delete B.update; B.schedule = []; B.eliteT = 1e9; T.J = JELLY; T.B = B; T.hurt = []; p.takeDamage = (n, k, from) => { T.hurt.push(from); return true; };
    T.boss = (hp) => { g.enemies.releaseAll(); if (B.boss) { B.boss = null; B.update(0); } B.spawnBoss('tidejelly'); const e = B.boss; e.maxHp = 1e5; e.hp = 1e5 * hp; e.x = p.x + 300; e.y = p.y; return e; };
    T.until = (f, max = 20) => { let n = 0; while (!f() && n++ < max * 60) T.go(1 / 60); return f(); };
    T.adds = () => g.enemies.list.filter((x) => !x.dead && x.typeId === JELLY.pack.type);
  });
};
try {
  await begin(['golem']);
  R.sets = await page.evaluate(() => {
    const { T } = window, { B, p, J } = T, out = {};
    for (const [k, hp] of [['full', 1], ['mid', 0.5], ['low', 0.2]]) {
      const e = T.boss(hp), D = B.driver, o = {}; o.skills = Object.keys(B.skills).join();
      T.until(() => D.state === 'warn'); o.walls = D.walls.length; o.side = D.side; T.hurt.length = 0; const w0 = D.walls.map((w) => [w.x, w.y].join()).join('|'), x0 = e.x, home = [p.x, p.y];
      p.sprite.setPosition(D.walls[0].x, D.walls[0].y); T.go(0.4); o.early = T.hurt.length; T.until(() => D.state === 'beat'); T.go(0.3); o.touch = T.hurt.length;
      p.sprite.setPosition(...home); T.go(0.05); T.hurt.length = 0; o.shots = 0; T.until(() => D.state === 'rest' || D.state === 'slam'); o.adds = T.adds().length;
      const a = T.adds(), mx = a.reduce((n, x) => n + x.x, 0) / a.length - p.x, my = a.reduce((n, x) => n + x.y, 0) / a.length - p.y; o.from = Math.abs(mx) > Math.abs(my) ? (mx < 0 ? 'behind' : 'front') : Math.sign(my) === Math.sign(D.walls[0].y - p.y) ? 'wall' : 'open';
      o.lane = T.hurt.length; o.slams = D.stats.slams; if (D.state === 'slam') { p.sprite.setPosition(p.x - J.slam.radius - 40, p.y); for (const x of T.adds()) x.dead = false; T.hurt.length = 0; T.until(() => D.state === 'rest'); o.dodge = T.hurt.filter((f) => f === '潮渊水母').length; p.sprite.setPosition(...home); }
      o.still = [w0 === D.walls.map((w) => [w.x, w.y].join()).join('|') || !D.walls.length, Math.abs(e.x - x0) < 40].join(); T.until(() => D.state === 'walk'); o.done = D.stats.sets; out[k] = o;
    }
    return out;
  });
  { const o = R.sets; for (const k of ['full', 'mid', 'low']) A(o[k].skills === 'volley' && o[k].early === 0 && o[k].touch >= 1 && o[k].lane === 0 && o[k].adds === 6 && o[k].still === 'true,true' && o[k].done === 1, `${k} ${JSON.stringify(o[k])}`);
    A(o.full.walls === 1 && o.full.from === 'open' && o.mid.walls === 2 && o.mid.from === 'behind' && o.low.walls === 2 && o.low.slams === 1 && o.low.dodge === 0 && o.mid.slams === 0, `三段不一样 ${JSON.stringify(o)}`); }
  R.width = await page.evaluate(() => { const { J } = window.T; return [J.wall.off - J.wall.half - J.slam.radius, J.wall.life + J.wall.warn].join(); });

  // 电 / 冰打中就缩回去；别的元素不行；预警时打不算
  R.cut = await page.evaluate(() => {
    const { T } = window, { B, g } = T, o = {}; let e = T.boss(0.5), D = B.driver; T.learn('thunder'); T.learn('ice'); T.still(); const hit = (el) => g.weapons.owned.get(T.ids[el]).hit(e, 5, T.p.x, T.p.y, 0);
    T.until(() => D.state === 'warn'); hit('thunder'); o.warn = D.stats.cuts; T.until(() => D.state === 'beat'); hit('fire'); o.fire = D.stats.cuts; hit('thunder'); o.thunder = D.stats.cuts; T.go(0.4); o.gone = D.walls.length; T.until(() => D.state === 'walk'); T.until(() => D.state === 'beat'); hit('ice'); o.ice = D.stats.cuts; return o;
  });
  A(R.cut.warn === 0 && R.cut.fire === 0 && R.cut.thunder === 1 && R.cut.gone === 0 && R.cut.ice === 2, `缩回去 ${JSON.stringify(R.cut)}`);
  // 出招时不放弹幕
  R.quiet = await page.evaluate(() => { const { T } = window, { B } = T; T.boss(1); const D = B.driver; let n = 0, during = 0; const was = B.volley.bind(B); B.volley = (...a) => { n++; if (D.state !== 'walk') during++; return was(...a); }; for (let i = 0; i < 60 * 25; i++) T.go(1 / 60); delete B.volley; return [n > 0, during].join(); });
  A(R.quiet === 'true,0', `弹幕 ${R.quiet}`);
  // 截图：两排触须 + 小水母
  await page.evaluate(() => { const { T } = window; T.boss(0.5); const D = T.B.driver; T.until(() => D.state === 'warn'); T.go(0.6); T.g.step = () => {}; T.g.scene.resume(); }); await S.shot('jelly-warn', 400);
  await page.evaluate(() => { const { T } = window; T.g.scene.pause(); delete T.g.step; const D = T.B.driver; T.until(() => D.state === 'rest'); T.go(0.3); T.g.step = () => {}; T.g.scene.resume(); }); await S.shot('jelly-walls', 400);
  R.dead = await page.evaluate(() => { const { T } = window, { B, g } = T; g.scene.pause(); delete g.step; const D = B.driver, e = B.boss; g.combat.kill(e); T.go(0.1); return [B.driver === null, D.walls.length, D.g.active === false || !D.g.scene, !e.lure].join(); });
  A(/^true,0,true/.test(R.dead), `死了收干净 ${R.dead}`);

  await begin([]);
  R.off = await page.evaluate(() => { const { T } = window; T.boss(1); return [!!T.B.driver, Object.keys(T.B.skills).join()].join('|'); });
  A(R.off === 'false|volley,slam,summon', `没打开 ${R.off}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
