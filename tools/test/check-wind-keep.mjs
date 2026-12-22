// ES-FUSE-12 风融合保留原旋风：7 组以旋风为主体的配方，融合后纯旋风照放、单独记账、续局还在、清理干净；虚空龙卷旁边的纯旋风不外推。
// 对照：同一圈敌人 20 秒，关 / 开保留的总伤（纯旋风 Lv5 作参照）。逐帧推进，同一种子。用法：node check-wind-keep.mjs [url]
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const errs = [], R = {};
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 40000, polling: 100 });
  await page.evaluate(() => window.__ES.scene.getScene('Menu').startStage(1, true, 'laser'));
  await page.waitForFunction(() => window.__ES.scene.getScene('Game')?.weapons, null, { timeout: 30000, polling: 100 });
  const keys = await page.evaluate(async () => {
    const { PAIRS } = await import('./src/config/fusions.js');
    const { MAIN_WEAPONS } = await import('./src/config/mains.js');
    const { snapshot, restore } = await import('./src/systems/run-save.js');
    const { Rng } = await import('./src/core/rng.js');
    const game = window.__ES, id = Object.fromEntries(MAIN_WEAPONS.map((m) => [m.el, m.id]));
    game.loop.sleep();
    let t = 1e6;
    const B = (window.__B = {}), gs = () => game.scene.getScene('Game');
    B.step = (n) => { for (let i = 0; i < n; i++) { t += 1000 / 30; game.scene.update(t, 1000 / 30); } };
    B.run = (key, keep, secs) => {
      game.scene.stop('Hud');
      gs().scene.restart({ stage: 1, main: 'laser', seed: 7 }); t = 1e6; B.step(2);
      const g = gs(), w = g.weapons, r = {};
      Rng.seed(8601);
      g.spawner.update = () => {}; g.bosses.update = () => {}; if (g.encounters) g.encounters.update = () => {}; g.openLevelUp = () => {}; g.openRelic = () => {}; g.xp.add = () => {};
      g.player.takeDamage = () => false;
      g.enemies.releaseAll();
      for (const i of w.owned.values()) i.destroy();
      w.owned.clear(); w.consumed.clear(); w.starter = null;
      const p = PAIRS.find((x) => x.key === key);
      for (const x of p ? p.els.map((e) => id[e]) : ['tornado']) { w.add(x); w.owned.get(x).level = 5; }
      if (p) w.fuse('tornado', id[p.els.find((e) => id[e] !== 'tornado')], p);
      const inst = [...w.owned.values()][0];
      if (!keep && p) inst.gale = { resMods: null, pool: { size: 0, forEachActive() {} } }; // 对照：不建纯旋风
      const mobs = [];
      for (let i = 0; i < 12; i++) { const a = i * 0.524, d = 110 + (i % 3) * 45; const e = g.enemies.spawn('slime', g.player.x + Math.cos(a) * d, g.player.y + Math.sin(a) * d, 1); e.speed = 0; e.kbResist = 1; e.maxHp = e.hp = 2000; mobs.push([e, e.x, e.y]); }
      let maxGale = 0, both = 0;
      for (let i = 0; i < secs * 30; i++) {
        if (i % 30 === 0) for (const [e, x, y] of mobs) { e.x = x; e.y = y; } // 每秒归位：量的是输出，不是谁把怪吹跑了
        for (const [e] of mobs) e.hp = e.maxHp; // 2000 血、每帧回满：百分比伤害不会被超大血量放大，也打不死
        B.step(1);
        if (keep && p) { maxGale = Math.max(maxGale, inst.gale.pool.size); if (inst.gale.pool.size && inst.pool && inst.pool.size) both++; }
      }
      const src = Object.fromEntries([...g.combat.ledger.src].map(([k, v]) => [k, Math.round(v.eff)]));
      r.alive = mobs.filter(([e]) => !e.dead).length; r.total = Object.values(src).reduce((a, b) => a + b, 0); r.src = src; r.name = p && p.name; r.maxGale = maxGale; r.both = both;
      if (keep && p) {
        r.slots = w.skillCount(); r.pushMul = inst.gale.mod('pushMul', 1); r.pull = inst.mod('pull', 0);
        const snap = JSON.parse(JSON.stringify(snapshot(g))); restore(g, snap); B.step(3);
        const again = [...w.owned.values()].find((i) => i.fusion && i.fusion.key === key);
        r.resumed = !!(again && again.gale && again.gale.level === 5 && again.absorbed.length === 1);
        for (let i = 0; i < 90 && !again.gale.pool.size; i++) B.step(1);
        const had = again.gale.pool.size; again.destroy(); r.cleaned = had > 0 && again.gale.pool.size === 0;
      }
      return r;
    };
    return PAIRS.filter((x) => x.host === 'tornado' && !x.reserved).map((x) => x.key);
  });
  A(keys.length === 7, `旋风配方 ${keys}`);
  R.pure = (await page.evaluate(() => window.__B.run(null, false, 20))).total;
  for (const k of keys) {
    const off = await page.evaluate((x) => window.__B.run(x, false, 20), k), on = await page.evaluate((x) => window.__B.run(x, true, 20), k);
    R[k] = { name: on.name, off: off.total, on: on.total, gain: +(on.total / off.total).toFixed(2), gale: on.src['旋风'] || 0, maxGale: on.maxGale, alive: [off.alive, on.alive], src: on.src };
    A(on.maxGale >= 1 && on.src['旋风'] > 0, `${on.name} 纯旋风没有输出 ${JSON.stringify(on.src)}`);
    A(!off.src['旋风'], `${on.name} 对照组不该有纯旋风`);
    A(on.maxGale <= 4, `${on.name} 纯旋风数量 ${on.maxGale}`);
    A(on.slots === 1, `${on.name} 占格 ${on.slots}`);
    A(on.resumed, `${on.name} 续局后没有纯旋风`); A(on.cleaned, `${on.name} 清理残留`);
    A((on.pull > 0) === (on.pushMul === 0), `${on.name} 外推 ${on.pushMul} / 吸 ${on.pull}`);
  }
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); }
await browser.close();
console.log(JSON.stringify({ errors: [...new Set(errs)], report: R }, null, 1));
