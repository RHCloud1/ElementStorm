// 技能点回血 + 坦度会不会让人站着不动也死不了（ES-POTION-01；设计红线：站着不动要会死）。
// 后期满配置（5 个满级技能 + 被动全满），主角一步不走，看能撑多久：
//   old 改之前：升级选药水，立刻回 30% / packs 手里 3 点、半血以下用 / stock 手里存满 30 点 / tank 生命上限和减伤都换满 + 回血
// 场景：第 3 / 7 关 5 分钟时（30 级）、无尽 10 分钟时（45 级）；每种场景两套技能（贴身硬扛流 / 远程流）。
// 只看不断言。用法（check.yml，only=balance-potion）：node balance-potion.mjs [url] [outDir] → JSON（每格 = 站着撑了几秒，limit = 没死）
/**
 * @module M02
 * @feature ES-POTION-01.b
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只读：不改数值；只写浏览器自己的临时存档
 * @depends systems/potions, M12/GameScene
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const LIMIT = 120, PAGES = 4;
const SCENES = [{ name: '第3关 5分钟', stage: 3, at: 300, lv: 30 }, { name: '第7关 5分钟', stage: 7, at: 300, lv: 30 }, { name: '无尽 10分钟', stage: 1, at: 600, lv: 45, endless: true }];
const BUILDS = [{ name: '贴身', main: 'flame', subs: ['nova', 'orbit', 'guard', 'trail'] }, { name: '远程', main: 'chain', subs: ['tornado', 'nova', 'voidorb', 'trail'] }];
const queue = [];
for (const s of SCENES) for (const b of BUILDS) for (const kind of ['old', 'packs', 'stock', 'tank']) queue.push({ s, b, kind });
const errs = [], T = {};
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const run = async (c) => {
  const page = await browser.newPage({ viewport: { width: 180, height: 320 } });
  page.on('pageerror', (e) => errs.push(String(e.stack || e)));
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 30000, polling: 100 });
  await page.evaluate(async (c) => { const { Energy } = await import('./src/systems/energy.js'); Energy.canStart = () => true; window.__ES.scene.getScene('Menu').scene.start('Game', { stage: c.s.stage, main: c.b.main, endless: c.s.endless ? 'solo' : undefined, seed: 77 }); }, c);
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run; }, null, { timeout: 30000, polling: 100 });
  const r = await page.evaluate(async ({ c, LIMIT }) => {
    const { routesOf } = await import('./src/config/mains.js');
    const { PASSIVES } = await import('./src/config/upgrades.js');
    const { xpToNext } = await import('./src/config/game.js');
    const game = window.__ES, g = game.scene.getScene('Game'), p = g.player, u = g.upgrades;
    game.loop.sleep(); game.scene.pause('Hud');
    g.openRelic = () => {}; g.openActiveTip = () => { g.activeTip = null; }; g.openLevelUp = () => { g.xp.pending = 0; };
    let end = null; g.endRun = () => { end = g.run.time; }; g.settle = () => {};
    g.inputCtl.getDirection = () => ({ x: 0, y: 0 });
    for (const id of c.b.subs) if (!g.weapons.owned.has(id)) g.weapons.add(id);
    for (const w of g.weapons.owned.values()) w.level = 5;
    for (const t of routesOf(c.b.main)[0].tiers) g.weapons.owned.get(c.b.main).awakenWith(t);
    for (const id of Object.keys(PASSIVES)) u.passives.set(id, 5);
    u.onlyPotions = () => true;
    if (c.kind === 'old') g.potions.add = () => g.potions.heal(); // 改之前：每次升级都选药水，当场回 30%
    if (c.kind === 'tank') g.potions.lv = { hp: 10, dr: 10 };
    if (c.kind !== 'old') { g.potions.on = true; g.potions.n = c.kind === 'stock' ? 30 : 3; }
    g.run.level = c.s.lv; g.run.xpNext = xpToNext(c.s.lv); g.xp.pending = 0;
    u.recalcPlayer(); p.hp = p.stats.maxHp;
    g.run.time = c.s.at;
    let t = 1e6, most = 0, hurt = 0; const t0 = g.run.time, td = p.takeDamage.bind(p);
    p.takeDamage = (a, k) => { const h = p.hp, ok = td(a, k); hurt += Math.max(0, h - p.hp); return ok; };
    while (p.alive && !end && g.run.time - t0 < LIMIT) {
      t += 1000 / 30; game.scene.update(t, 1000 / 30);
      if (c.kind !== 'old' && p.hp < p.stats.maxHp * 0.5) g.potions.drink();
      most = Math.max(most, g.enemies.list.length);
    }
    return { sec: Math.round(g.run.time - t0), dead: !p.alive, end: !!end && p.alive, most, hp: Math.round(p.stats.maxHp), dps: Math.round(hurt / Math.max(1, g.run.time - t0)), used: g.potions.used, left: g.potions.n, lv: g.run.level };
  }, { c, LIMIT });
  await page.close();
  const k = `${c.s.name} ${c.b.name}`;
  (T[k] || (T[k] = {}))[c.kind] = r;
};
try {
  await Promise.all(Array.from({ length: PAGES }, async () => { for (let c = queue.shift(); c; c = queue.shift()) { try { await run(c); } catch (e) { errs.push(`${c.s.name} ${c.b.name} ${c.kind}: ${String(e.stack || e).slice(0, 300)}`); } } }));
} catch (e) { errs.push(String(e.stack || e)); }
await browser.close();
console.log(JSON.stringify({ errors: errs, limit: LIMIT, table: T }, null, 1));
process.exit(errs.length ? 1 : 0);
