// 破阵风暴推几次合适（负责人 12-24：「风的主动技能应该能短时间内重复触发击退 不然实在太弱了」）。
// 被围住时按一次，比四种规则：once 每只怪只推一下（改之前）/ 圈里的怪每 0.5、0.33、0.2 秒推一下。旋风本身不出手，只看按钮的效果。
//   stand  站着：40 只怪铺在 50～260 的圈里，全都朝主角走
//   walk   往右跑：60 只怪铺在前面一大片（宽 850、高 500），跑着按
// 怪的走路速度、韧性都是自己的，打不死。每格 40 局，按下后看 3 秒：
//   in   第 0.4 / 0.8 / 1.2 / 1.6 / 2.4 秒时圈里（138）还有几只；hits 被碰到几次；hurt 掉多少血；push 每只怪平均被推几下
// 只看不断言。用法（check.yml，only=balance-gale）：node balance-gale.mjs [url] [outDir] → JSON
/**
 * @module M06
 * @feature ES-ACT-01.b
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只读：不写存档、不改数值
 * @depends M06/actives, M01/specs
 * @verify 本文件
 * @evidence docs/balance-single-elements.md
 * @completed 2026-12-24
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const SEEDS = 40, PAGES = 4;
const RULES = { once: 1e9, 'every0.5': 0.5, 'every0.33': 1 / 3, 'every0.2': 0.2 };
const KINDS = ['slime', 'wolf', 'beetle', 'gargoyle', 'elite'];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [], rows = {};
const install = async () => {
  const { ACTIVE_SPECS } = await import('./src/config/specs.js');
  const { eliteTenacity } = await import('./src/config/bosses.js');
  const { ENEMIES } = await import('./src/config/enemies.js');
  const { Rng } = await import('./src/core/rng.js');
  for (const e of Object.values(ENEMIES)) delete e.behavior; // 冰狼只比韧性，不冲刺
  const gs = window.__ES.scene.getScene('Game'), p = gs.player, A = gs.actives, w = gs.weapons;
  gs.scene.pause();
  window.__ES.scene.getScene('Hud')?.scene.pause();
  gs.spawner.update = () => {}; gs.bosses.update = () => {}; if (gs.encounters) gs.encounters.update = () => {};
  gs.openLevelUp = () => {}; gs.openActiveTip = () => {}; gs.endRun = () => {};
  gs.combat.showNumber = () => {}; gs.combat.showReaction = () => {};
  let dir = { x: 0, y: 0 };
  gs.inputCtl.getDirection = () => dir;
  const inst = w.owned.get('tornado');
  inst.level = 5; inst.update = () => {};
  const spec = { ...ACTIVE_SPECS.tornado, act: { ...ACTIVE_SPECS.tornado.act } };
  inst.specWith(spec);
  let M = null;
  const td = p.takeDamage.bind(p);
  p.takeDamage = (a, k) => { const h = p.hp, ok = td(a, k); if (ok && M) { M.hits++; M.hurt += h - p.hp; } p.hp = 1000; p.alive = true; return ok; };
  window.__gale = (kind, move, every, seed) => {
    Rng.seed(seed * 0x9e3779b9);
    let s0 = seed * 7919;
    const rnd = () => { s0 |= 0; s0 = (s0 + 0x6d2b79f5) | 0; let t = Math.imul(s0 ^ (s0 >>> 15), 1 | s0); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    spec.act.every = every;
    gs.enemies.releaseAll(); gs.run.time = 240;
    p.stats.maxHp = p.hp = 1000; p.invuln = 0;
    A.cd = 0; A.galeT = 0; A.lastX = A.lastY = null; A.mvX = A.mvY = 0; A.stats.pushed = 0;
    const type = kind === 'elite' ? 'slime' : kind, n = move === 'walk' ? 60 : 40;
    for (let i = 0; i < n; i++) {
      const a = rnd() * 6.2832, r = Math.sqrt(50 * 50 + rnd() * (260 * 260 - 50 * 50));
      const x = move === 'walk' ? -150 + rnd() * 850 : Math.cos(a) * r, y = move === 'walk' ? -250 + rnd() * 500 : Math.sin(a) * r;
      const e = gs.enemies.spawn(type, p.x + (Math.hypot(x, y) < 50 ? 60 : x), p.y + y, 1e6, 1);
      if (kind === 'elite') { e.elite = true; gs.enemies.setTenacity(e, eliteTenacity(e.def)); e.kbResist = 0.6; }
    }
    dir = move === 'walk' ? { x: 1, y: 0 } : { x: 0, y: 0 };
    const dt = 1 / 60, at = [0.4, 0.8, 1.2, 1.6, 2.4], got = [];
    for (let t = 0; t < 0.15; t += dt) gs.update(0, dt * 1000); // 先走起来，方向才算得出来
    M = { hits: 0, hurt: 0 };
    p.invuln = 0;
    A.trigger();
    for (let t = 0; t < 3; t += dt) {
      gs.update(0, dt * 1000);
      if (got.length < at.length && t + dt >= at[got.length]) { let k = 0; gs.enemies.pool.forEachActive((e) => { if (!e.dead && Math.hypot(e.x - p.x, e.y - p.y) < spec.act.radius) k++; }); got.push(k); }
    }
    const r = { in: got, hits: M.hits, hurt: M.hurt, push: A.stats.pushed / n };
    M = null;
    return r;
  };
};
try {
  const queue = [];
  for (const k of KINDS) for (const m of ['stand', 'walk']) for (const [r, v] of Object.entries(RULES)) queue.push([k, m, r, v]);
  await Promise.all(Array.from({ length: PAGES }, async () => {
    const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
    page.on('pageerror', (e) => errs.push(String(e.stack || e)));
    await page.goto(url);
    await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 30000 });
    await page.evaluate(() => { window.__ES.scene.getScene('Menu').scene.start('Game', { stage: 1, main: 'tornado', trial: true }); });
    await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run; }, null, { timeout: 30000 });
    await page.evaluate(install);
    for (let q = queue.shift(); q; q = queue.shift()) {
      const L = await page.evaluate(([k, m, v, n]) => Array.from({ length: n }, (_, i) => window.__gale(k, m, v, i + 1)), [q[0], q[1], q[3], SEEDS]);
      const avg = (f) => +(L.reduce((s, x) => s + f(x), 0) / L.length).toFixed(1);
      rows[`${q[0]} ${q[1]} ${q[2]}`] = { in: [0, 1, 2, 3, 4].map((i) => avg((x) => x.in[i])), hits: avg((x) => x.hits), hurt: avg((x) => x.hurt), push: avg((x) => x.push) };
    }
  }));
} catch (e) { errs.push('TEST: ' + String(e.stack || e)); }
await browser.close();
console.log(JSON.stringify({ errors: errs, rows: Object.fromEntries(Object.entries(rows).sort()) }, null, 1));
