// 第三轮对照的实验开关（默认关，只有 balance-forms groups=r3 会打开）能跑、能触发、不报错：
//   火守 expEmberThreat、宽弧参数；土攻 expRidgeLock；电守 expChargeStun；光守 expGuardTTC；电攻一觉 skyPerCast（没有背景天雷也处理队列）
// 用法（CI：tools/test/ci.sh）：node check-exp.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M10
 * @feature ES-BAL-03.c
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 实验开关打开时机制生效（计数 > 0），关闭时不影响正式游戏
 * @depends M03/flame guard chain laser
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const report = {};
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').startStage(1, true, 'laser'); });
  await page.waitForFunction(() => window.__ES?.scene.getScene('Game')?.sys.isActive() && window.__ES.scene.getScene('Game').weapons, null, { timeout: 20000 });
  report.r = await page.evaluate(async () => {
    const { awakenDef } = await import('./src/config/mains.js');
    const gs = window.__ES.scene.getScene('Game');
    gs.spawner.update = () => {};
    gs.bosses.update = () => {};
    gs.openLevelUp = () => {};
    gs.player.stats.maxHp = gs.player.hp = 1e7;
    const p = gs.player;
    const only = (id, route, tiers, exp) => {
      gs.enemies.releaseAll();
      const w = gs.weapons;
      for (const inst of w.owned.values()) inst.destroy();
      w.owned.clear();
      w.starter = id;
      w.add(id);
      const inst = w.owned.get(id);
      inst.level = 5;
      for (let i = 0; i < tiers; i++) { inst.route = route; inst.awakenWith(awakenDef(id, route, i)); }
      inst.awakenMods = { ...(inst.awakenMods || {}), ...exp };
      return inst;
    };
    const step = (n) => { for (let i = 0; i < n; i++) { p.hp = 1e7; gs.update(0, 33); } };
    // 追兵：从右边冲过来
    const chasers = (n, hp = 1e5) => { for (let k = 0; k < n; k++) gs.enemies.spawn('bat', p.x + 260 + k * 18, p.y - 60 + (k % 5) * 30, hp); };
    const out = {};
    let w = only('flame', 'fire.defense', 2, { expEmberThreat: 1 });
    chasers(10);
    step(150);
    out.ember = { aims: w.emberThreatAims || 0, drops: w.emberDrops || 0 };
    w = only('flame', 'fire.defense', 2, { emberHalf: 1.222, emberLife: 2.1 });
    chasers(6);
    step(90);
    out.wide = { drops: w.emberDrops || 0, half: w.mod('emberHalf', 0) };
    w = only('guard', 'earth.offense', 2, { expRidgeLock: 1 });
    gs.bosses.spawnElite && gs.bosses.spawnElite();
    const el = gs.enemies.spawn('slime', p.x + 230, p.y, 50); el.elite = true; el.speed = 0;
    step(200);
    out.ridge = { locks: w.ridgeLocks || 0, ridges: w.ridgeCount || 0 };
    w = only('chain', 'thunder.defense', 2, { expChargeStun: 0.35 });
    const nearE = gs.enemies.spawn('slime', p.x - 100, p.y, 1e5); nearE.speed = 0;
    w.charge = 1; w.chargeT = 2; w.timer = 99; // 有一格电荷、这段时间不放普通连锁（同 check-forms）
    step(2);
    const s1 = w.chargeStuns || 0;
    w.charge = 1; w.chargeT = 2;
    step(2); // 同一只 1.5 秒内不再打断
    out.charge = { stuns: s1, again: w.chargeStuns || 0, used: w.chargeUsed || 0, stunned: nearE.stun > 0 };
    w = only('laser', 'light.defense', 2, { expGuardTTC: 1 });
    const boss = gs.enemies.spawn('slime', p.x - 300, p.y, 1e6); boss.speed = 0;
    chasers(8);
    step(150);
    out.guard = { switches: w.guardSwitches || 0 };
    w = only('chain', 'thunder.offense', 1, { skyPerCast: 1 });
    let bolts = 0;
    const sb = w.skyBolt.bind(w);
    w.skyBolt = () => { bolts++; return sb(); };
    for (let k = 0; k < 6; k++) { const e = gs.enemies.spawn('slime', p.x + 150 + k * 20, p.y, 1e5); e.speed = 0; }
    step(120);
    out.sky = { bolts, every: w.mod('skyStrike', 0) };
    gs.enemies.releaseAll();
    return out;
  });
} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const R = report.r || {};
A(R.ember && R.ember.aims > 0, '火守 expEmberThreat：余烬弧按来敌方向放');
A(R.wide && R.wide.drops > 0 && R.wide.half === 1.222, '火守宽弧参数生效');
A(R.ridge && R.ridge.locks > 0, '土攻 expRidgeLock：锁定精英');
A(R.charge && R.charge.stuns === 1 && R.charge.again === 1 && R.charge.used === 2, '电守 expChargeStun：近敌放电打断，同一只 1.5 秒内只打断一次');
A(R.guard && R.guard.switches > 0, '光守 expGuardTTC：按撞上时间转火');
A(R.sky && R.sky.bolts > 0 && R.sky.every === 0, '电攻一觉 skyPerCast：没有背景天雷也劈预雷');
report.errors = errs;
console.log(JSON.stringify(report, null, 1));
await browser.close();
