// 手动探针：烈焰喷射对贴身敌人的命中（扇形从身前 14 像素、上移 8 像素的枪口算，怪站在主角身上时可能落在扇形背后）。
// 每个距离一只不动的木桩，火 Lv5，3 秒，记直接命中次数 / 灼烧跳数。node flame-close-probe.mjs [url]
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
await page.goto(url);
await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 30000 });
await page.evaluate(() => { window.__ES.scene.getScene('Menu').scene.start('Game', { trial: true, stage: 1, main: 'flame', seed: 5, lab: { v: 1, scene: 'single', seed: 5, main: 'flame', char: 'wanderer', load: null } }); });
await page.waitForFunction(() => window.__ES.scene.getScene('Game')?.lab, null, { timeout: 20000 });
const report = await page.evaluate(async () => {
  const { pairByKey } = await import('./src/config/fusions.js');
  const g = window.__ES, gs = g.scene.getScene('Game'), p = gs.player, w = gs.weapons;
  g.loop.sleep();
  let t = performance.now();
  const out = {};
  for (const mode of ['fire', 'fire+ice']) {
    if (mode === 'fire+ice') w.owned.get('flame').fuse('ice', pairByKey('fire+ice'));
    const f = w.owned.get('flame'); f.level = 5;
    const row = out[mode] = {};
    for (const [dx, dy] of [[0, 0], [8, 0], [0, 12], [16, 0], [24, 0], [32, 0], [44, 0], [80, 0], [160, 0]]) {
      gs.enemies.releaseAll();
      const e = gs.enemies.spawn('slime', p.x + dx, p.y + dy, 1); e.maxHp = e.hp = 1e7; e.speed = 0; e.kbResist = 1;
      let direct = 0, burn = 0, burnDmg = 0;
      const off1 = gs.bus.on('hit', () => { direct++; }), off2 = gs.bus.on('damage', (ev) => { if (!ev.direct && ev.element === 'fire') { burn++; burnDmg += ev.amount; } });
      for (let i = 0; i < 180; i++) { t += 1000 / 60; g.scene.update(t, 1000 / 60); }
      off1(); off2();
      row[`${dx},${dy}`] = { direct, burn, burnDmg: Math.round(burnDmg) };
    }
  }
  return out;
});
await browser.close();
console.log(JSON.stringify({ errors: errs, report }, null, 1));
