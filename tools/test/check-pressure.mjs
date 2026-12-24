// M09 运行与性能（设计指导 §5 第 6 条、§6 回归与性能）：
//   tiers    同屏 60 / 150 / 260 只怪（30% 远程怪 = 密集弹幕），9 个元素技能满级，逐帧计逻辑耗时（gs.update，不含渲染）：
//            P50 / P95 / 最大，以及这段时间的对象池丢弃数（core/pool.js Pool.drops）
//   restarts 连续重开 3 局，每局同样的配置跑 2 秒后数场景里的显示对象 / tween / 计时器，确认没有逐局增长
//   T-023    每档另记：合并掉的伤害数字、池快满没显示的数字、超限没开的小光斑、敌方子弹发射 / 丢弃、有效伤害（显示限量不改结算）；
//            池丢弃里伤害数字应接近 0；截图 pressure-60（普通）/ pressure-260（极端）和改动前的 CI 截图对比
// 数字是 CI 机器上的（无头 + 软件渲染），只做横向对比；真机帧耗时另测（设计指导：60 FPS 约 16.7 ms、30 FPS 约 33.3 ms）。
// 用法（CI：tools/test/ci.sh）：node check-pressure.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M10
 * @feature ES-PERF-01.a
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 三档负载都不报错；重开不逐局增长（显示对象数第 3 局 ≤ 第 1 局 × 1.05 + 20）；耗时只记录不设硬门槛
 * @depends M09/GameScene Pool
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
await page.goto(url);
await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
await page.evaluate(() => { window.__ES.scene.getScene('Menu').startStage(1, true, 'laser'); });
const ready = () => page.waitForFunction(() => window.__ES?.scene.getScene('Game')?.sys.isActive() && window.__ES.scene.getScene('Game').player && window.__ES.scene.getScene('Game').weapons, null, { timeout: 20000 });
await ready();

const SETUP = `(() => {
  const gs = window.__ES.scene.getScene('Game');
  gs.spawner.update = () => {};
  gs.bosses.update = () => {};
  gs.bosses.schedule = null;
  gs.openLevelUp = () => {};
  gs.player.stats.maxHp = gs.player.hp = 1e9;
  const w = gs.weapons;
  for (const id of ['laser', 'flame', 'nova', 'chain', 'tornado', 'orbit', 'trail', 'guard', 'voidorb']) {
    if (!w.owned.has(id)) w.add(id);
    w.owned.get(id).level = 5;
  }
  window.__fill = (n) => {
    const px = gs.player.x, py = gs.player.y;
    while (gs.enemies.list.filter((e) => !e.dead).length < n) {
      const a = Math.random() * Math.PI * 2;
      const d = 160 + Math.random() * 380;
      const type = Math.random() < 0.3 ? (Math.random() < 0.5 ? 'toad' : 'imp') : 'slime';
      const e = gs.enemies.spawn(type, px + Math.cos(a) * d, py + Math.sin(a) * d, 1e5);
      if (!e) break;
    }
  };
})()`;

const report = { tiers: [], restarts: [] };
try {
  await page.evaluate(SETUP);
  for (const n of [60, 150, 260]) {
    report.tiers.push(await page.evaluate(async (n) => {
      const { Pool } = await import('./src/core/pool.js');
      const gs = window.__ES.scene.getScene('Game');
      gs.enemies.releaseAll();
      window.__fill(n);
      for (let i = 0; i < 30; i++) { window.__fill(n); gs.update(0, 16.7); } // 预热
      const drops0 = Pool.drops;
      const by0 = { ...Pool.dropsBy };
      const c = gs.combat, bh = gs.behaviors;
      const k0 = { merged: c.mergedNumbers, numThrottled: c.numbersThrottled || 0, flashThrottled: c.flashesThrottled || 0, shots: bh.stats.shots, shotsDropped: bh.stats.shotsDropped || 0, dmg: c.ledger.summary().total };
      const ts = [];
      for (let i = 0; i < 150; i++) {
        window.__fill(n);
        const t0 = performance.now();
        gs.update(0, 16.7);
        ts.push(performance.now() - t0);
      }
      ts.sort((a, b) => a - b);
      const q = (p) => +ts[Math.min(ts.length - 1, Math.floor(ts.length * p))].toFixed(2);
      // T-023：分类计数 —— 合并掉的数字 / 池快满没显示的数字 / 超限没开的小光斑 / 敌方子弹发射与丢弃 / 有效伤害（显示改动不影响结算）
      const fx = { merged: c.mergedNumbers - k0.merged, numThrottled: (c.numbersThrottled || 0) - k0.numThrottled, flashThrottled: (c.flashesThrottled || 0) - k0.flashThrottled,
        enemyShots: bh.stats.shots - k0.shots, enemyShotsDropped: (bh.stats.shotsDropped || 0) - k0.shotsDropped, dmg: Math.round(c.ledger.summary().total - k0.dmg) };
      return { fx, enemies: gs.enemies.list.filter((e) => !e.dead).length, p50: q(0.5), p95: q(0.95), max: +ts[ts.length - 1].toFixed(2), poolDrops: Pool.drops - drops0, dropsBy: Object.fromEntries(Object.entries(Pool.dropsBy).map(([k, v]) => [k, v - (by0[k] || 0)]).filter(([, v]) => v > 0)), bullets: gs.behaviors && gs.behaviors.shots ? gs.behaviors.shots.size : null };
    }, n));
    await page.screenshot({ path: `${out}/pressure-${n}.png` });
  }
  // 连续重开
  for (let k = 0; k < 3; k++) {
    await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.run.__old = true; gs.restartRun(); });
    // 重开要到下一帧才真的发生：等新的一局建好再布置（原来只等 300 毫秒，慢机器上九个技能装到了旧的那局，量到的是只有一个技能的新局）
    await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g.sys.isActive() && g.run && !g.run.__old && g.player && g.weapons; }, null, { timeout: 20000 });
    await ready();
    await page.evaluate(SETUP);
    report.restarts.push(await page.evaluate(() => {
      const gs = window.__ES.scene.getScene('Game');
      gs.enemies.releaseAll();
      window.__fill(100);
      for (let i = 0; i < 60; i++) gs.update(0, 33);
      gs.enemies.releaseAll();
      for (let i = 0; i < 20; i++) gs.update(0, 33);
      return {
        skills: gs.weapons.owned.size,
        children: gs.children.list.length,
        tweens: gs.tweens.getTweens ? gs.tweens.getTweens().length : null,
        timers: gs.time._active ? gs.time._active.length : null,
        hudChildren: window.__ES.scene.getScene('Hud') ? window.__ES.scene.getScene('Hud').children.list.length : null,
      };
    }));
  }
} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}

const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg + ' ' + JSON.stringify(report)); };
A(report.tiers.length === 3 && report.tiers.every((t) => t.enemies >= 0.9 * [60, 150, 260][report.tiers.indexOf(t)]), '三档负载都跑完、敌人数接近目标');
const T260 = report.tiers[2] || {};
// 改动前（CI 49499097306）极端档 150 帧伤害数字池丢弃 2337 次；现在普通数字池快满时并进同一只怪的数字，只剩暴击可能挤掉
A(T260.fx && T260.fx.merged > 0 && ((T260.dropsBy || {}).damageTexts || 0) < 100, 'T-023: 极端档伤害数字合并、基本不再因池满丢弃');
// 敌方子弹丢弃只记录（上限 64 发是原有设定，和特效限量无关）
const R0 = report.restarts[0];
const R2 = report.restarts[2];
A(report.restarts.length === 3 && report.restarts.every((r) => r.skills === 9), '每次重开后量的都是九个技能都装上的新局');
A(R0 && R2 && R2.children <= R0.children * 1.05 + 20, `重开后显示对象不应逐局增长：${R0 && R0.children} → ${R2 && R2.children}`);
A(R0 && R2 && (R2.hudChildren === null || R2.hudChildren <= R0.hudChildren + 5), 'HUD 对象不应逐局增长');

report.errors = errs;
console.log(JSON.stringify(report, null, 1));
await browser.close();
