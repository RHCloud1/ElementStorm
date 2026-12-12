// 新怪一览 + 雷岩柱 / 沸腾潮汐 截图与数值。用法：node vis-enemies.mjs [url] [outDir] [enemies|rodpillar|boil]
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const which = process.argv[4] || 'enemies';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
await page.goto(url);
await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
await page.evaluate(() => { window.__ES.scene.getScene('Menu').scene.start('Game', { stage: 1, main: 'laser' }); });
await page.waitForFunction(() => window.__ES.scene.getScene('Game')?.sys.isActive(), null, { timeout: 20000 });
await page.waitForTimeout(4500); // 开局横幅淡出
const r = await page.evaluate((which) => {
  const gs = window.__ES.scene.getScene('Game');
  gs.openLevelUp = () => {}; gs.weapons.starter = null; // 测试：起始技能不能融合，这里放开以测试所有融合 gs.spawner.update = () => {}; gs.bosses.update = () => {};
  gs.player.stats.maxHp = gs.player.hp = 1e6;
  gs.enemies.releaseAll();
  const w = gs.weapons;
  const px = gs.player.x, py = gs.player.y;
  if (which === 'enemies') {
    w.owned.get('laser').update = () => {};
    const ids = ['beetle', 'leech', 'toad', 'imp', 'exploder', 'wolf', 'crystal', 'wisp', 'gargoyle'];
    ids.forEach((id, i) => {
      const e = gs.enemies.spawn(id, px - 240 + (i % 3) * 240, py - 300 + Math.floor(i / 3) * 200, 100);
      e.speed = 0; e.def = { ...e.def, behavior: undefined };
    });
    gs.update(0, 33);
    gs.scene.pause();
    return { n: gs.enemies.count };
  }
  const pairs = { rodpillar: ['chain', 'guard', 'rodpillar'], boil: ['nova', 'flame', null] };
  const [a, b, res] = pairs[which];
  for (const id of [a, b]) { w.add(id); while (w.levelOf(id) < 5) w.levelUp(id); }
  const c = []; gs.upgrades.fusionChoices(c);
  const f = c.find((x) => (res ? x.fusion.result === res : x.id === 'nova' && x.material === 'flame'));
  gs.upgrades.apply(f);
  w.owned.get('laser').update = () => {};
  const list = [];
  for (let k = 0; k < 30; k++) { const ang = Math.random() * 6.28, rr = 80 + Math.random() * 260; const e = gs.enemies.spawn('slime', px + Math.cos(ang) * rr, py + Math.sin(ang) * rr, 30); e.speed = 0; list.push(e); }
  for (let i = 0; i < (which === 'boil' ? 20 : 75); i++) gs.update(0, 33);
  const inst = w.owned.get(res || 'nova');
  const out = { name: f.fusion.name, hurt: list.filter((e) => e.dead || e.hp < e.maxHp).length, burning: list.filter((e) => !e.dead && e.burnTime > 0).length, wet: list.filter((e) => !e.dead && e.wet > 0).length };
  if (res === 'rodpillar') Object.assign(out, { pillars: inst.pillars.size, raised: inst.raised, zaps: inst.zaps, stunnedOrShocked: list.filter((e) => !e.dead && (e.stun > 0 || e.shock > 0)).length });
  gs.scene.pause();
  return out;
}, which);
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/vis-${which}.png` });
console.log(JSON.stringify({ which, r, errs }));
await browser.close();
