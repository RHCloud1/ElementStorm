// 技能范围对照图（负责人 12-24：满级射程太远、冰和土的圈太小）：主角站着不动，四周按距离摆不会死的靶子（一圈 120、200、280、360、440、520 像素），
// 冰环 / 土环 拍 1 级和「满级 + 技能范围满级」，光 / 水 / 火 / 电 拍满级 + 技能范围满级（光再加两档觉醒），拼成一张 range-sheet.png。
// 只看画面、不断言；新旧版本都能跑，拿来比改动前后。用法（check.yml，only=range-shots）：node range-shots.mjs [url] [outDir]
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [];
const CASES = [
  { name: '冰环 1 级', id: 'orbit', lv: 1 }, { name: '冰环 满级+范围满', id: 'orbit', lv: 5, area: 5 },
  { name: '土环 1 级', id: 'guard', lv: 1 }, { name: '土环 满级+范围满', id: 'guard', lv: 5, area: 5 },
  { name: '光 满级+范围满+觉醒', id: 'laser', lv: 5, area: 5, awaken: true }, { name: '水 满级+范围满', id: 'nova', lv: 5, area: 5 },
  { name: '火 满级+范围满', id: 'flame', lv: 5, area: 5 }, { name: '电 满级+范围满', id: 'chain', lv: 5, area: 5 },
];
const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
const shots = [];
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  for (const c of CASES) {
    await page.evaluate((id) => {
      const sm = window.__ES.scene, old = sm.getScene('Game');
      if (old.weapons) old.weapons.__old = true;
      for (const k of ['GameOver', 'Hud', 'LevelUp', 'Menu', 'Game']) if (sm.isActive(k) || sm.isPaused(k)) sm.stop(k);
      sm.start('Game', { stage: 1, main: id, trial: true });
    }, c.id);
    await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && !g.weapons.__old && g.run; }, null, { timeout: 20000, polling: 100 });
    const info = await page.evaluate(async (c) => {
      const { routesOf } = await import('./src/config/mains.js');
      const sm = window.__ES.scene, gs = sm.getScene('Game'), p = gs.player;
      sm.getScene('Hud').sys.setVisible(false);
      gs.spawner.update = () => {}; gs.openLevelUp = () => {}; gs.openRelic = () => {}; gs.xp.add = () => {};
      gs.enemies.releaseAll();
      p.takeDamage = () => false;
      const inst = gs.weapons.owned.get(c.id);
      inst.level = c.lv;
      if (c.awaken) for (const t of routesOf(c.id)[0].tiers) inst.awakenWith(t);
      if (c.area) gs.upgrades.passives.set('area', c.area);
      gs.upgrades.recalcPlayer();
      const far = [];
      for (const [k, r] of [120, 200, 280, 360, 440, 520].entries()) {
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + (k % 2) * 0.39;
          const e = gs.enemies.spawn('slime', p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, 1e7);
          if (e) { e.speed = 0; far.push(e); }
        }
      }
      // 靶子钉在原地，不被击退 / 吸走
      const home = far.map((e) => [e, e.x, e.y]);
      gs.events.on('update', () => { for (const [e, x, y] of home) if (!e.dead) { e.x = x; e.y = y; e.kbX = e.kbY = 0; } });
      gs.__hp = home.map(([e]) => e.hp);
      gs.__home = home;
      return { n: far.length };
    }, c);
    await page.waitForTimeout(2600);
    // 打到过的最远一圈（画面之外再给一个数）
    info.hit = await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'), p = gs.player; let m = 0; gs.__home.forEach(([e, x, y], i) => { if (e.hp < gs.__hp[i]) m = Math.max(m, Math.round(Math.hypot(x - p.x, y - p.y))); }); return m; });
    shots.push({ name: c.name, hit: info.hit, png: (await page.screenshot()).toString('base64') });
  }
  const sheet = await browser.newPage({ viewport: { width: 1240, height: 1180 } });
  await sheet.setContent(`<body style="margin:0;background:#111;color:#fff;font:20px sans-serif;display:grid;grid-template-columns:repeat(4,300px);gap:10px;padding:10px">${shots.map((s) => `<div><div style="height:34px">${s.name} · 打到 ${s.hit}</div><img width=300 height=533 src="data:image/png;base64,${s.png}"></div>`).join('')}</body>`);
  await sheet.waitForTimeout(400);
  await sheet.screenshot({ path: `${out}/range-sheet.png` });
} catch (e) { errs.push('TEST: ' + String(e.stack || e)); }
await browser.close();
console.log(JSON.stringify({ errors: errs, hit: Object.fromEntries(shots.map((s) => [s.name, s.hit])) }, null, 1));
