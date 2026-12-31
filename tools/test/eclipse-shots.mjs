// 日蚀的样子（只截图，不判定）：同一颗种子、同样的怪，正常逐帧跑，截几个时刻拼成 eclipse-*.png。
//   场景：一堆小怪（第 1 关浅色地、第 3 关深色地）、一只精英带小怪、一屏怪
// 用法：node eclipse-shots.mjs [url] [outDir]
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/', out = process.argv[3] || '.';
const errs = [], cells = [], R = {};
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 2 });
page.on('pageerror', (e) => errs.push(String(e.stack || e).slice(0, 400)));
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 40000, polling: 100 });
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').startStage(1, true, 'flame'); });
  await page.waitForFunction(() => window.__ES.scene.getScene('Game')?.weapons, null, { timeout: 30000, polling: 100 });
  R.ready = await page.evaluate(async () => {
    const { PAIRS } = await import('./src/config/fusions.js'), { TRIALS } = await import('./src/config/trials.js'), { snapshot, restore } = await import('./src/systems/run-save.js'), { Settings } = await import('./src/systems/settings.js'), { Save } = await import('./src/systems/save.js');
    Settings.setFx('high');
    const game = window.__ES, gs = () => game.scene.getScene('Game'), DT = 1000 / 30, key = PAIRS.find((p) => p.result === 'eclipse').key;
    game.loop.sleep(); let t = 1e6;
    const V = (window.__V = {});
    V.render = () => { const r = game.renderer; r.preRender(); game.scene.render(r); r.postRender(); };
    V.tick = (n) => { for (let i = 0; i < n; i++) { t += DT; game.scene.update(t, DT); V.render(); } };
    V.setup = ({ stage, aim, elite, crowd }) => {
      Save.data.trials = [];
      game.scene.stop('Hud'); gs().scene.restart({ stage, main: 'flame', seed: 7 }); t = 1e6; V.tick(2);
      const g = gs(); g.spawner.update = () => {}; g.bosses.update = () => {}; if (g.encounters) g.encounters.update = () => {}; g.openLevelUp = () => {}; g.player.takeDamage = () => false;
      const base = snapshot(g); for (const i of g.weapons.owned.values()) i.destroy(); g.weapons.owned.clear(); g.weapons.consumed.clear();
      base.weapons = [{ id: 'eclipse', level: 5, formVer: 2, pairKey: key, result: true }]; restore(g, base);
      for (const w of g.weapons.owned.values()) if (w.id !== 'eclipse') { w.destroy(); w.update = () => {}; }
      for (const c of g.children.list) if (c.type === 'Text') c.setVisible(false);
      const ca = Math.cos(aim), sa = Math.sin(aim), put = (u, v, type, hp) => { const e = g.enemies.spawn(type, g.player.x + ca * u - sa * v, g.player.y - 14 + sa * u + ca * v, 1); e.speed = 0; e.kbResist = 1; e.maxHp = 1e5; e.hp = hp; return e; };
      if (crowd) { // 一屏怪 + 两只瞬移怪：看挑方向、小激光、远处的伤害
        for (let i = 0; i < 46; i++) { const a = i * 2.399, d = 130 + (i * 53) % 420; put(Math.cos(a) * d, Math.sin(a) * d, i % 3 ? 'slime' : 'bat', 1e9); }
        for (const [u, v] of [[-150, 90], [-60, -190]]) put(u, v, 'wisp', 1e9).bT = 99;
        return;
      }
      if (elite) { const e = put(210, -60, 'slime', 1e9); e.elite = true; e.ccMul = 0.5; e.setScale(e.scaleX * 1.5); }
      for (let i = 0; i < 16; i++) { const a = i * 2.399, d = 40 + (i * 37) % 170; put(170 + Math.cos(a) * d * 0.8, -120 + Math.sin(a) * d, 'slime', 1e9); }
    };
    return true;
  });
  const jobs = [[1, '浅地 一堆', {}], [3, '深地 一堆', {}], [3, '深地 精英', { elite: true }], [1, '浅地 一屏怪', { crowd: true }]].map(([stage, name, more]) => ({ stage, aim: 0, name, full: true, at: [10, 24, 36, 60, 90, 128], ...more }));
  for (const j of jobs) {
    await page.evaluate((j) => { window.__V.setup(j); }, j);
    let done = 0;
    for (const f of j.at) { await page.evaluate((n) => { const V = window.__V, g = window.__ES.scene.getScene('Game'); V.tick(n - 1); const real = V.render; V.tick(1); for (const sc of window.__ES.scene.getScenes(true)) for (const c of sc.children.list) if (c.type === 'Text' || (c.type === 'Container' && c.list.some((x) => x.type === 'Text'))) c.setVisible(false); real(); }, f - done); done = f; cells.push({ name: `${j.name} ${(f / 30).toFixed(1)} 秒`, img: (await page.screenshot({ clip: j.full ? { x: 0, y: 0, width: 360, height: 640 } : { x: 0, y: j.aim ? 60 : 180, width: 360, height: 300 } })).toString('base64') }); }
  }
  const sheet = await browser.newPage({ viewport: { width: 1110, height: 800 } });
  for (let i = 0, n = 0; i < cells.length; i += 9, n++) {
    await sheet.setContent(`<body style="margin:0;background:#111;color:#fff;font:15px sans-serif;display:grid;grid-template-columns:repeat(3,365px);gap:4px">${cells.slice(i, i + 9).map((c) => `<div>${c.name}<br><img width=360 src="data:image/png;base64,${c.img}"></div>`).join('')}</body>`);
    await sheet.screenshot({ path: `${out}/eclipse-${n}.png`, fullPage: true });
  }
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); }
await browser.close();
console.log(JSON.stringify({ errors: errs, report: { ...R, cells: cells.length } }));
