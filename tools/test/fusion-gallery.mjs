// 全部融合的外观一览：每组融合摆一圈木桩，逐帧推进，截 3 个时刻，拼成 gallery-*.png；另截纯火四个方向。只截图，不判定。
// 用法：node fusion-gallery.mjs [url] [outDir]；GAL=part/parts 分片
import fs from 'node:fs';
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/', out = process.argv[3] || '.';
const [part, parts] = (process.env.GAL || '0/1').split('/').map(Number);
const errs = [], cells = [];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
page.on('pageerror', (e) => errs.push(String(e.stack || e).slice(0, 400)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 300)); });
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 40000, polling: 100 });
  await page.evaluate(() => window.__ES.scene.getScene('Menu').startStage(1, true, 'laser'));
  await page.waitForFunction(() => window.__ES.scene.getScene('Game')?.weapons, null, { timeout: 30000, polling: 100 });
  const list = await page.evaluate(async () => {
    const { PAIRS } = await import('./src/config/fusions.js');
    const { snapshot, restore } = await import('./src/systems/run-save.js');
    const { Settings } = await import('./src/systems/settings.js');
    Settings.setFx('high');
    const game = window.__ES, gs = () => game.scene.getScene('Game'), DT = 1000 / 30;
    game.loop.sleep();
    let t = 1e6;
    const G = (window.__gal = {});
    G.render = () => { const r = game.renderer; r.preRender(); game.scene.render(r); r.postRender(); };
    G.tick = (n) => { for (let i = 0; i < n; i++) { t += DT; game.scene.update(t, DT); G.render(); } };
    G.setup = (key, aim) => {
      game.scene.stop('Hud');
      gs().scene.restart({ stage: 1, main: 'laser', seed: 7 });
      t = 1e6; G.tick(2);
      const g = gs();
      g.spawner.update = () => {}; g.bosses.update = () => {}; if (g.encounters) g.encounters.update = () => {}; g.openLevelUp = () => {};
      g.player.takeDamage = () => false;
      for (const i of g.weapons.owned.values()) i.destroy();
      g.weapons.owned.clear(); g.weapons.consumed.clear();
      const p = key && PAIRS.find((x) => x.key === key), base = snapshot(g);
      const w = !p ? { id: 'flame', level: 5, formVer: 2 } : p.result ? { id: p.result, level: 5, formVer: 2, pairKey: key, result: true } : { id: p.host, level: 5, formVer: 2, pairKey: key, fused: p.els.find((e) => (e !== G.el[p.host])) };
      base.weapons = [w]; restore(g, base);
      if (w.id === 'trail') g.inputCtl.getDirection = () => ({ x: Math.cos(g.run.time * 2), y: Math.sin(g.run.time * 2) }); // 毒沼要走动才有
      for (const c of g.children.list) if (c.type === 'Text') c.setVisible(false);
      if (aim === undefined) for (let i = 0; i < 9; i++) { const e = g.enemies.spawn('slime', g.player.x + Math.cos(i * 0.7 - 1.4) * (90 + (i % 3) * 30), g.player.y + Math.sin(i * 0.7 - 1.4) * (90 + (i % 3) * 30), 1); e.speed = 0; e.kbResist = 1; e.maxHp = e.hp = 1e9; }
      else { const f = g.weapons.owned.get('flame'); f.aim = () => { f.want = aim; }; f.angle = f.want = aim; }
    };
    const { MAIN_WEAPONS } = await import('./src/config/mains.js');
    G.el = Object.fromEntries(MAIN_WEAPONS.map((m) => [m.id, m.el]));
    return PAIRS.filter((x) => !x.reserved).map((x) => ({ key: x.key, name: x.name }));
  });
  const box = { x: 15, y: 245, width: 360, height: 360 };
  const jobs = list.filter((_, i) => i % parts === part).map((x) => ({ ...x, at: x.key.includes("wind") ? [50, 65, 80] : [30, 40, 50] }));
  if (part === 0) for (const [n, key] of [['纯火', null], ['冥焰', 'fire+void'], ['冰火', 'fire+ice']]) for (const [d, a] of [['右', 0], ['上', -Math.PI / 2]]) jobs.push({ key, name: `${n} ${d}`, aim: a, at: [20], big: true });
  for (const j of jobs) {
    await page.evaluate(([k, a]) => window.__gal.setup(k, a ?? undefined), [j.key, j.aim]);
    let done = 0;
    for (const f of j.at) {
      await page.evaluate((n) => window.__gal.tick(n), f - done); done = f;
      cells.push({ name: `${j.name} ${j.key || ''} ${f}`, img: (await page.screenshot({ clip: box })).toString('base64') });
    }
  }
  const sheet = await browser.newPage({ viewport: { width: 1110, height: 800 } });
  for (let i = 0, n = 0; i < cells.length; i += 12, n++) {
    await sheet.setContent(`<body style="margin:0;background:#111;color:#fff;font:15px sans-serif;display:grid;grid-template-columns:repeat(3,365px);gap:4px">${cells.slice(i, i + 12).map((c) => `<div>${c.name}<br><img width=360 src="data:image/png;base64,${c.img}"></div>`).join('')}</body>`);
    await sheet.screenshot({ path: `${out}/gallery-${part}-${n}.png`, fullPage: true });
  }
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); }
await browser.close();
console.log(JSON.stringify({ errors: [...new Set(errs)], report: { cells: cells.length } }));
