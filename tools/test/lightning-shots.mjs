// 闪电外观（ES-VFX-28）：普通连锁、天雷、炎链、雷霆风暴，各截出手后第 1、3、5 帧，拼成 lightning.png。只截图 + 报错检查，新旧版本都能跑。
// 用法：node lightning-shots.mjs [url] [outDir]
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/', out = process.argv[3] || '.';
const errs = [], cells = [], R = {};
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
page.on('pageerror', (e) => errs.push(String(e.stack || e).slice(0, 400)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 300)); });
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 40000, polling: 100 });
  await page.evaluate(() => window.__ES.scene.getScene('Menu').startStage(1, true, 'laser'));
  await page.waitForFunction(() => window.__ES.scene.getScene('Game')?.weapons, null, { timeout: 30000, polling: 100 });
  await page.evaluate(async () => {
    const { PAIRS } = await import('./src/config/fusions.js');
    const { snapshot, restore } = await import('./src/systems/run-save.js');
    const { Settings } = await import('./src/systems/settings.js');
    const game = window.__ES, gs = () => game.scene.getScene('Game'), DT = 1000 / 30;
    game.loop.sleep();
    let t = 1e6;
    const L = (window.__L = {});
    L.gl = !!game.renderer.gl;
    const render = () => { const r = game.renderer; r.preRender(); game.scene.render(r); r.postRender(); };
    L.tick = (n) => { for (let i = 0; i < n; i++) { t += DT; game.scene.update(t, DT); render(); } };
    L.setup = (key, fx) => {
      Settings.setFx(fx);
      game.scene.stop('Hud'); gs().scene.restart({ stage: 1, main: 'laser', seed: 7 }); t = 1e6; L.tick(2);
      const g = gs();
      g.spawner.update = () => {}; g.bosses.update = () => {}; if (g.encounters) g.encounters.update = () => {}; g.openLevelUp = () => {}; g.player.takeDamage = () => false;
      for (const i of g.weapons.owned.values()) i.destroy();
      g.weapons.owned.clear(); g.weapons.consumed.clear();
      const p = key && PAIRS.find((x) => x.key.split('+').sort().join() === key), base = snapshot(g);
      base.weapons = [!p ? { id: 'chain', level: 5, formVer: 2 } : p.result ? { id: p.result, level: 5, formVer: 2, pairKey: p.key, result: true } : { id: p.host, level: 5, formVer: 2, pairKey: p.key, fused: p.els.find((e) => e !== 'thunder') }];
      restore(g, base);
      for (let i = 0; i < 8; i++) { const a = i * 0.8 - 1.4, d = 110 + (i % 3) * 55, e = g.enemies.spawn('slime', g.player.x + Math.cos(a) * d, g.player.y + Math.sin(a) * d, 1); e.speed = 0; e.kbResist = 1; e.maxHp = e.hp = 1e7; }
      const w = [...g.weapons.owned.values()][0];
      if (w.fire) w.timer = 1e9; // 手动出手，方便定格
      L.tick(6);
      return w.id;
    };
    L.shoot = (sky) => { const g = gs(), w = [...g.weapons.owned.values()][0]; if (sky) { w.skyBolt(); w.skyBolt(); } else if (w.fire) w.fire(); };
  });
  for (const [name, key, sky, fx] of [['普通连锁', '', 0, 'high'], ['天雷', '', 1, 'high'], ['炎链', 'fire,thunder', 0, 'high'], ['雷霆风暴', 'thunder,water', 0, 'high'], ['普通连锁 低特效', '', 0, 'low']]) {
    R[name] = await page.evaluate(([k, fx]) => window.__L.setup(k, fx), [key, fx]);
    if (R[name] === 'storm') await page.evaluate(() => window.__L.tick(12));
    await page.evaluate((s) => window.__L.shoot(s), sky);
    let done = 0;
    for (const f of [1, 3, 5]) {
      await page.evaluate((n) => window.__L.tick(n), f - done); done = f;
      cells.push({ name: `${name} 第 ${f} 帧`, img: (await page.screenshot({ clip: { x: 15, y: 242, width: 360, height: 360 } })).toString('base64') });
    }
  }
  R.gl = await page.evaluate(() => window.__L.gl);
  const sheet = await browser.newPage({ viewport: { width: 1640, height: 800 } });
  await sheet.setContent(`<body style="margin:0;background:#111;color:#fff;font:15px sans-serif;display:grid;grid-template-columns:repeat(3,540px);gap:6px">${cells.map((c) => `<div>${c.name}<br><img width=540 src="data:image/png;base64,${c.img}"></div>`).join('')}`);
  await sheet.screenshot({ path: `${out}/lightning.png`, fullPage: true });
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); }
await browser.close();
console.log(JSON.stringify({ errors: [...new Set(errs)], report: R }, null, 1));
