// 试验玩法测试共用（T-116 起）：开一局停住、只靠 T.go 推进，页面里放好 window.T。
//   const S = await sandbox(process.argv);  S.page  S.A(条件, 说明)  S.start(['vows'], { stage: 3, main: 'guard' })  S.finish(report)
import { chromium } from 'playwright';

// opt：viewport 屏幕多大，touch = 有触摸屏（不开的话游戏不收触摸），safe = { top, bottom } 刘海和手势条占掉多少（页面像素）
export async function sandbox(argv, opt = {}) {
  const url = argv[2] || 'http://127.0.0.1:8080/', out = argv[3] || '.';
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: opt.viewport || { width: 405, height: 720 }, hasTouch: !!opt.touch });
  if (opt.safe) await page.addInitScript(({ safe, v }) => { const k = Math.min(v.width / 720, v.height / 1280), bar = (v.height - 1280 * k) / 2; window.__ES_SAFE = { top: Math.max(0, safe.top - bar) / k, bottom: Math.max(0, safe.bottom - bar) / k }; }, { safe: opt.safe, v: opt.viewport }); // 画面居中留下的黑边先抵掉一部分
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e.stack || e)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 60000 });
  await page.evaluate(async () => { const { Energy } = await import('./src/systems/energy.js'); Energy.canStart = () => true; });
  const start = async (trials, data) => {
    await page.evaluate(async ({ trials, data }) => {
      const { Save } = await import('./src/systems/save.js');
      Save.data.trials = trials;
      const sc = window.__ES.scene, g = sc.getScene('Game');
      g.__old = g.run;
      for (const k of ['Hud', 'Pause', 'LevelUp', 'ActiveTip', 'Debug', 'GameOver']) if (sc.isActive(k) || sc.isPaused(k)) sc.stop(k);
      if (sc.isActive('Game') || sc.isPaused('Game')) g.scene.start('Game', data); else sc.getScenes(true)[0].scene.start('Game', data);
    }, { trials, data });
    await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return (g?.sys.isActive() || g?.sys.isPaused()) && g.run && g.run !== g.__old && g.weapons && (g.encounters || g.trial || g.realm) && g.land; }, null, { timeout: 60000, polling: 30 });
    await page.evaluate(async () => {
      const g = window.__ES.scene.getScene('Game'), p = g.player, save = await import('./src/systems/run-save.js'), { PAIRS } = await import('./src/config/fusions.js'), { SPECS } = await import('./src/config/specs.js'), { Rng } = await import('./src/core/rng.js');
      if (g.sys.isActive()) g.scene.pause();
      g.spawner.update = () => {}; g.bosses.update = () => {}; g.pickups.update = () => {}; g.openRelic = () => {}; g.__level = Object.getPrototypeOf(g).openLevelUp; g.openLevelUp = () => {};
      p.stats.maxHp = p.hp = 1000; p.takeDamage = () => {};
      const T = (window.T = {
        g, p, u: g.upgrades, w: g.weapons, save, PAIRS, SPECS, Rng, enc: g.encounters,
        ids: { fire: 'flame', wind: 'tornado', light: 'laser', thunder: 'chain', ice: 'orbit', void: 'voidorb', poison: 'trail', water: 'nova', earth: 'guard' },
        go: (s) => { for (let i = 0; i < Math.round(s * 60); i++) { g.snapT = 1e9; g.step(0, 1000 / 60); } },
        still: () => { for (const w of g.weapons.owned.values()) w.update = () => {}; },
        mob: (x, y, o = {}) => { const e = g.enemies.spawn(o.type || 'slime', p.x + x, p.y + y, 1); e.hp = e.maxHp = o.hp || 1e6; e.speed = 0; e.kbResist = 1; if (o.elite) e.elite = true; return e; },
        // 选一张卡：kind + 条件；没有就 false
        take: (kind, f = () => true) => { const c = T.u.candidates().find((x) => x.kind === kind && f(x)); return !!c && T.u.apply(c) !== false; },
        learn: (el, lv = 5) => { const id = T.ids[el]; if (!g.weapons.owned.has(id) && !T.take('weapon', (c) => c.id === id)) return false; g.weapons.owned.get(id).level = lv; return true; },
        fuse: (key) => T.take('fusion', (c) => c.fusion.key === key),
        wake: (el) => T.take('spec', (c) => c.id === T.ids[el]),
        snap: () => JSON.parse(JSON.stringify(save.snapshot(g))),
      });
    });
  };
  return {
    page, out, errs, start,
    A: (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); },
    shot: async (name, wait = 500) => { await page.waitForTimeout(wait); await page.screenshot({ path: `${out}/${name}.png` }); },
    cards: async () => { await page.waitForFunction(() => { const s = window.__ES.scene.getScene('LevelUp'); return s && s.sys.isActive() && s.cardLayer && s.cardLayer.length; }, null, { timeout: 15000, polling: 50 }); },
    pick: async (id) => { await page.evaluate((id) => { const s = window.__ES.scene.getScene('LevelUp'); s.onPick(s.choices.find((c) => c.id === id)); }, id); await page.waitForFunction(() => !window.__ES.scene.getScene('LevelUp')?.sys.isActive(), null, { timeout: 15000, polling: 50 }); await page.evaluate(() => { const g = window.T.g; if (g.sys.isActive()) g.scene.pause(); }); },
    finish: async (report) => { await browser.close(); console.log(JSON.stringify({ errors: errs, report }, null, 1)); },
  };
}
