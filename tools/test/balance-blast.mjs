// 爆炸推怪改弱以后，火毒 / 火电会不会更容易死（ES-BLAST-01；负责人 12-24 要求减弱以怪为中心的爆炸击退）。
//   old = 原来的推法：毒爆 120、超载 280，从爆心往外推，几个一起炸会叠加，也会推向主角
//   new = 现在的推法：毒爆 60、超载 120，不推向主角、不叠加
// 同一个会躲的机器人、同一批种子，从第 100 秒的局面打 60 秒，每格 40 局。只看不断言。
// （先试过从第 4 分钟开始：两种推法 40 局都撑不到 60 秒，看不出差别，所以换成轻一点的局面）
// 用法（check.yml，only=balance-blast）：node balance-blast.mjs [url] [outDir] → JSON
/**
 * @module M04
 * @feature ES-BLAST-01.b
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只读：不改数值；只写浏览器自己的临时存档
 * @depends M05/enemy-manager.blastReact, M04/reactions
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const LIMIT = 60, SEEDS = 40, PAGES = 4;
const BUILDS = [{ name: '火毒 腐炎喷射', stage: 3, fuse: ['flame', 'trail', 'fire+poison'], subs: ['nova'] }, { name: '火 + 电（超载）', stage: 3, fuse: null, subs: ['flame', 'chain'] }];
const queue = [];
for (const b of BUILDS) for (let seed = 1; seed <= SEEDS; seed++) for (const rule of ['old', 'new']) queue.push({ b, seed, rule });
const errs = [], T = {};
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const run = async (page, c) => {
  await page.evaluate((c) => {
    const sm = window.__ES.scene, G = sm.getScene('Game'); window.__old = G.run;
    window.__real = window.__real || Math.random;
    let a = c.seed * 0x9e3779b9; Math.random = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    window.__ES.loop.wake(); sm.getScenes(true)[0].scene.start('Game', { stage: c.b.stage, main: 'laser', trial: true, seed: c.seed });
  }, c);
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run && g.run !== window.__old; }, null, { timeout: 30000, polling: 60 });
  const r = await page.evaluate(async ({ c, LIMIT }) => {
    const { PASSIVES } = await import('./src/config/upgrades.js');
    const { pairByKey } = await import('./src/config/fusions.js');
    const { xpToNext } = await import('./src/config/game.js');
    const game = window.__ES, g = game.scene.getScene('Game'), p = g.player, u = g.upgrades, w = g.weapons;
    game.loop.sleep(); game.scene.pause('Hud');
    g.openRelic = () => { g.relicPending = 0; }; g.openActiveTip = () => { g.activeTip = null; }; g.openLevelUp = () => { g.xp.pending = 0; };
    let end = null; g.endRun = () => { end = g.run.time; }; g.settle = () => {};
    w.owned.get('laser').update = () => {}; // 只看爆炸这套
    for (const id of [...(c.b.fuse ? c.b.fuse.slice(0, 2) : []), ...c.b.subs]) { if (!w.owned.has(id)) w.add(id); w.owned.get(id).level = 5; }
    if (c.b.fuse) w.fuse(c.b.fuse[0], c.b.fuse[1], pairByKey(c.b.fuse[2]));
    for (const id of Object.keys(PASSIVES)) u.passives.set(id, 3);
    if (c.rule === 'old') { const E = g.enemies, R = g.combat.reactions; E.blastReact = (e, x, y, f) => E.hitReact(e, x, y, f * (f === 60 ? 2 : f === 120 ? 280 / 120 : 1)); const hr = R.overload.bind(R); R.overload = (e, a) => { const kx = e.kbX, ky = e.kbY; hr(e, a); e.kbX = kx + 280 * (1 - (e.kbResist || 0)); e.kbY = ky; }; }
    g.run.level = 24; g.run.xpNext = xpToNext(24); u.recalcPlayer(); p.hp = p.stats.maxHp; g.run.time = 100;
    let dir = { x: 0, y: 0 }; g.inputCtl.getDirection = () => dir;
    let hurt = 0, boom = 0, closer = 0; const td = p.takeDamage.bind(p);
    p.takeDamage = (a, k) => { const h = p.hp, ok = td(a, k); hurt += Math.max(0, h - p.hp); return ok; };
    for (const k of ['toxic', 'overload']) { const f = g.combat.reactions[k].bind(g.combat.reactions); g.combat.reactions[k] = (e, a) => { boom++; return f(e, a); }; }
    // 会躲：往 16 个方向里身边怪最少的走，两成时间站着
    let wait = 0; const near = [];
    const steer = () => {
      if (wait-- > 0) return; wait = 6;
      near.length = 0; for (const e of g.enemies.list) if (!e.dead && Math.abs(e.x - p.x) < 420 && Math.abs(e.y - p.y) < 420) near.push(e);
      let best = 1e9, bk = -1;
      for (let k = -1; k < 16; k++) { const a = (k / 16) * Math.PI * 2, s = k < 0 ? 0 : 90, x = p.x + Math.cos(a) * s, y = p.y + Math.sin(a) * s; let v = k < 0 ? 0.002 : 0; for (const e of near) { const d = Math.hypot(e.x - x, e.y - y); if (d < 200) v += (1 / Math.max(12, d - e.radius)) ** 2; } if (v < best) { best = v; bk = k; } }
      dir = bk < 0 ? { x: 0, y: 0 } : { x: Math.cos((bk / 16) * Math.PI * 2) * 0.7, y: Math.sin((bk / 16) * Math.PI * 2) * 0.7 };
    };
    let t = 1e6, close = 0, frames = 0; const t0 = g.run.time;
    while (p.alive && end === null && g.run.time - t0 < LIMIT) {
      steer(); t += 1000 / 30; g.snapT = 1e9;
      // 这一帧里被推着往主角这边飞的怪（速度朝主角的分量 > 60 像素 / 秒）
      for (const e of g.enemies.list) if (!e.dead && (e.kbX || e.kbY)) { const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1; if (d < 320 && (e.kbX * dx + e.kbY * dy) / d > 60) closer++; }
      game.scene.update(t, 1000 / 30);
      for (const e of g.enemies.list) if (!e.dead && Math.hypot(e.x - p.x, e.y - p.y) < 110) close++;
      frames++;
    }
    Math.random = window.__real;
    return { dead: !p.alive, sec: Math.round(g.run.time - t0), hurt: Math.round(hurt), kills: g.run.kills, boom, closer: +(closer / frames).toFixed(2), close: +(close / frames).toFixed(2) };
  }, { c, LIMIT });
  ((T[c.b.name] || (T[c.b.name] = {}))[c.rule] || (T[c.b.name][c.rule] = [])).push(r);
};
const med = (v) => { const s = [...v].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
try {
  await Promise.all(Array.from({ length: PAGES }, async () => {
    const page = await browser.newPage({ viewport: { width: 180, height: 320 } });
    page.on('pageerror', (e) => errs.push(String(e.stack || e)));
    await page.goto(url);
    await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 30000, polling: 100 });
    for (let c = queue.shift(); c; c = queue.shift()) { try { await run(page, c); } catch (e) { errs.push(`${c.b.name} ${c.rule} ${c.seed}: ${String(e.stack || e).slice(0, 300)}`); if (errs.length > 5) return; } }
  }));
} catch (e) { errs.push(String(e.stack || e)); }
await browser.close();
const table = {};
for (const b in T) for (const r of ['old', 'new']) { const L = T[b][r] || []; (table[b] || (table[b] = {}))[r] = { games: L.length, deaths: L.filter((x) => x.dead).length, sec: med(L.map((x) => x.sec)), hurt: med(L.map((x) => x.hurt)), kills: med(L.map((x) => x.kills)), booms: med(L.map((x) => x.boom)), pushedAtMe: med(L.map((x) => x.closer)), close: med(L.map((x) => x.close)) }; }
console.log(JSON.stringify({ errors: errs, table }, null, 1));
process.exit(errs.length ? 1 : 0);
