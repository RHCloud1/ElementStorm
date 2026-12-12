// 单个组合技的近景截图（少量怪），看特效是否清楚。用法：node vis-focus.mjs url out 组合技名 [帧数]
import { chromium } from 'playwright';
const [url, out, name, framesArg] = [process.argv[2], process.argv[3], process.argv[4], process.argv[5]];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
await page.goto(url);
await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
await page.evaluate(() => window.__ES.scene.getScene('Menu').startStage(1, true, 'nova'));
await page.waitForFunction(() => window.__ES.scene.getScene('Game').sys.isActive(), null, { timeout: 20000 });
await page.waitForTimeout(4500);
const r = await page.evaluate(async ([name, frames]) => {
  const { PAIRS } = await import('./src/config/fusions.js');
  const gs = window.__ES.scene.getScene('Game');
  gs.openLevelUp = () => {}; gs.spawner.update = () => {}; gs.bosses.update = () => {};
  gs.player.stats.maxHp = gs.player.hp = 1e6;
  const w = gs.weapons;
  for (const [id, inst] of [...w.owned]) { inst.destroy(); w.owned.delete(id); }
  w.starter = null;
  window.__ES.scene.getScene('Hud').openDebug();
  await new Promise((res) => { const chk = () => (window.__ES.scene.getScene('Debug').gs ? res() : setTimeout(chk, 50)); chk(); });
  const dbg = window.__ES.scene.getScene('Debug');
  if (name.startsWith('@')) dbg.toggleSkill(name.slice(1)); // @技能id：单个技能满级
  else dbg.makePair(PAIRS.find((x) => x.name === name));
  dbg.scene.stop(); gs.scene.resume();
  gs.enemies.releaseAll();
  const px = gs.player.x, py = gs.player.y;
  for (let k = 0; k < 10; k++) { const a = (k / 10) * 6.28, rr = 110 + (k % 3) * 60; const e = gs.enemies.spawn('slime', px + Math.cos(a) * rr, py + Math.sin(a) * rr - 40, name.startsWith('@') ? 3 : 60); e.speed = 0; }
  let frozenMax = 0, impacts = 0;
  const M = w.owned.get('meteor');
  if (M) { const orig = M.impact.bind(M); M.impact = (m) => { impacts++; orig(m); }; }
  for (let i = 0; i < frames; i++) { gs.update(0, 33); frozenMax = Math.max(frozenMax, gs.enemies.list.filter((e) => e.frozen > 0).length); }
  gs.scene.pause();
  const L = gs.enemies.list;
  return { owned: [...w.owned.keys()], frozenMax, hurt: L.filter((e) => e.hp < e.maxHp).length, wet: L.filter((e) => e.wet > 0).length, alive: L.length, impacts, seconds: +(frames * 0.033).toFixed(1) };
}, [name, +(framesArg || 30)]);
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/focus.png` });
console.log(JSON.stringify({ name, r, errs }));
await browser.close();
