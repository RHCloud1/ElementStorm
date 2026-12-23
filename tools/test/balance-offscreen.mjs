// 屏幕外的怪和「没露面就死了」的比例（负责人 12-24：技能等级上去之后经常还没看到怪，怪就已经死了）。
// 几套满级构筑 × 几个种子，第 3 关后段的刷怪密度，主角绕圈走（半径 120、速度 60%）、不会死，逻辑按 1/30 秒推进 SECONDS 秒，记录：
//   unseen  死的时候从来没进过屏幕的怪占全部击杀的百分比；offKill  死在屏幕外的百分比；
//   on / off 每一刻屏幕里 / 屏幕外平均多少只；hits 每分钟挨打次数（看难度有没有跟着变）；kills 每分钟击杀
// 只读游戏状态、不改数值；新旧版本都能跑（拿来比改动前后）。
// 用法（GitHub Actions check.yml，only=balance-offscreen）：node balance-offscreen.mjs [url] [outDir] [seconds=40] [seeds=2]
//   → 打印 JSON，另存 outDir/offscreen.json
import fs from 'node:fs';
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const SECONDS = +(process.argv[4] || 40);
const SEEDS = +(process.argv[5] || 2);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [];
// 构筑：main 起始技能（原版两档觉醒）、plain 满级副技能、fuse 融合配方 key；被动 法术范围 / 力量 / 咏唱加速 都满级
const BUILDS = [
  { id: '纯光', main: 'laser' },
  { id: '纯电', main: 'chain' },
  { id: '水火风', main: 'nova', plain: ['flame', 'tornado', 'orbit'] },
  { id: '融合', main: 'guard', fuse: ['light+thunder', 'ice+wind', 'fire+poison'] },
];
const run = async (b, seed) => {
  const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
  page.on('pageerror', (e) => errs.push(String(e.stack || e)));
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  await page.evaluate(({ main, seed }) => {
    const sm = window.__ES.scene;
    window.__upd = Object.getPrototypeOf(sm.getScene('Game')).update;
    sm.getScene('Game').update = function () {};
    sm.getScene('Menu').scene.start('Game', { stage: 3, main });
  }, { main: b.main, seed });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run; }, null, { timeout: 20000, polling: 100 });
  const r = await page.evaluate(async ({ b, seed, SECONDS }) => {
    const { Rng } = await import('./src/core/rng.js');
    const { routesOf } = await import('./src/config/mains.js');
    const { PAIRS } = await import('./src/config/fusions.js');
    const game = window.__ES, gs = game.scene.getScene('Game');
    game.loop.sleep();
    Rng.seed(seed * 7919);
    gs.openLevelUp = () => {}; gs.openRelic = () => {}; gs.openActiveTip = () => { gs.activeTip = null; };
    gs.xp.add = () => {}; gs.endRun = () => {};
    gs.bosses.schedule = null; gs.bosses.eliteFrom = 1e9; gs.encounters = null;
    const w = gs.weapons, u = gs.upgrades, p = gs.player;
    const lv5 = (id) => { if (!w.has(id)) w.add(id); w.owned.get(id).level = 5; };
    lv5(b.main);
    const m = w.owned.get(b.main);
    for (const t of routesOf(b.main)[0].tiers) m.awakenWith(t);
    for (const id of b.plain || []) lv5(id);
    const names = [];
    const SKILL = { light: 'laser', thunder: 'chain', wind: 'tornado', ice: 'orbit', water: 'nova', fire: 'flame', earth: 'guard', poison: 'trail', void: 'voidorb' };
    for (const key of b.fuse || []) {
      const pair = PAIRS.find((q) => q.key === key);
      const mats = pair.els.map((el) => SKILL[el]);
      for (const id of mats) lv5(id);
      w.fuse(pair.host, mats.find((id) => id !== pair.host), pair);
      names.push(pair.name);
    }
    for (const [id, lv] of [['area', 5], ['power', 5], ['haste', 5]]) u.passives.set(id, lv);
    u.recalcPlayer();
    const dur = gs.stage.duration || 420;
    gs.run.time = dur * 0.75;
    const HW = 360, HH = 640;
    const seenOf = new WeakMap(); // 敌人对象 → { ser, seen }
    const inside = (e) => Math.abs(e.x - p.x) < HW && Math.abs(e.y - p.y) < HH;
    const st = { kills: 0, unseen: 0, offKill: 0, on: 0, off: 0, frames: 0, hits: 0, dmg: 0 };
    const mark = (e) => { let o = seenOf.get(e); if (!o || o.ser !== e.serial) seenOf.set(e, (o = { ser: e.serial, seen: false })); if (!o.seen && inside(e)) o.seen = true; return o; };
    const kill = gs.combat.kill.bind(gs.combat);
    gs.combat.kill = (e) => { if (!e.dead) { const o = mark(e); st.kills++; if (!o.seen) st.unseen++; if (!inside(e)) st.offKill++; } return kill(e); };
    p.takeDamage = (n) => { if (p.invuln > 0) return false; st.hits++; st.dmg += n || 0; p.invuln = 0.6; return true; };
    const ox = p.x, oy = p.y;
    let dir = { x: 0, y: 0 };
    gs.inputCtl.getDirection = () => dir;
    const warm = 6 * 30, n = SECONDS * 30;
    for (let f = 0; f < warm + n; f++) {
      if (f === warm) for (const k of Object.keys(st)) st[k] = 0;
      const dx = p.x - ox, dy = p.y - oy, d = Math.hypot(dx, dy) || 1, rad = (120 - d) / 120;
      let mx = -dy / d + (dx / d) * rad, my = dx / d + (dy / d) * rad;
      if (d < 5) { mx = 1; my = 0; }
      const mm = Math.hypot(mx, my) || 1;
      dir = { x: (mx / mm) * 0.6, y: (my / mm) * 0.6 };
      gs.snapT = 1e9;
      window.__upd.call(gs, 0, 1000 / 30);
      gs.run.time = Math.min(gs.run.time, dur * 0.9);
      gs.xp.pending = 0; gs.relicPending = 0;
      let on = 0, off = 0;
      for (const e of gs.enemies.list) { if (e.dead) continue; mark(e); if (inside(e)) on++; else off++; }
      st.on += on; st.off += off; st.frames++;
    }
    const per = 60 / SECONDS;
    return { fused: names, kills: Math.round(st.kills * per), unseen: +((st.unseen / Math.max(1, st.kills)) * 100).toFixed(1), offKill: +((st.offKill / Math.max(1, st.kills)) * 100).toFixed(1),
      on: +(st.on / st.frames).toFixed(1), off: +(st.off / st.frames).toFixed(1), hits: +(st.hits * per).toFixed(1), dmg: Math.round(st.dmg * per) };
  }, { b, seed, SECONDS });
  await page.close();
  return { build: b.id, seed, ...r };
};
let rows = [];
try {
  const jobs = [];
  for (const b of BUILDS) for (let s = 1; s <= SEEDS; s++) jobs.push([b, s]);
  // 两页一组同时跑（CI 机器两核），全部约一分钟
  for (let i = 0; i < jobs.length; i += 2) rows.push(...(await Promise.all(jobs.slice(i, i + 2).map(([b, s]) => run(b, s)))));
} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}
await browser.close();
const avg = {};
for (const r of rows) { const a = (avg[r.build] = avg[r.build] || { n: 0 }); a.n++; for (const k of ['kills', 'unseen', 'offKill', 'on', 'off', 'hits', 'dmg']) a[k] = (a[k] || 0) + r[k]; }
for (const a of Object.values(avg)) { for (const k of Object.keys(a)) if (k !== 'n') a[k] = +(a[k] / a.n).toFixed(1); }
const res = { seconds: SECONDS, seeds: SEEDS, avg, rows, errors: errs };
fs.writeFileSync(`${out}/offscreen.json`, JSON.stringify(res, null, 1));
console.log(JSON.stringify(res, null, 1));
if (errs.length) process.exit(1);
