// 用法（测试服务器 /opt/elementstorm-test）：node check-laser-fusions.mjs  → 截图/JSON 输出到当前目录。游戏需已部署在 127.0.0.1:8080。
import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
await page.goto('http://127.0.0.1:8080/');
// 现在开页面先到主界面（T-131 重跑时补上）
await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
await page.evaluate(() => window.__ES.scene.getScene('Menu').startStage(1));
await page.waitForFunction(() => window.__ES?.scene.getScene('Game')?.sys.isActive(), null, { timeout: 20000 });
const run = (matId) => page.evaluate((matId) => {
  const gs = window.__ES.scene.getScene('Game');
  gs.openLevelUp = () => {}; gs.weapons.starter = null; // 测试：起始技能不能融合，这里放开以测试所有融合
  gs.spawner.update = () => {};
  gs.player.stats.maxHp = gs.player.hp = 99999;
  gs.enemies.releaseAll();
  const w = gs.weapons;
  for (const id of ['laser', matId]) { w.add(id); while (w.levelOf(id) < 5) w.levelUp(id); }
  const out = []; gs.upgrades.fusionChoices(out);
  const c = out.find((x) => x.id === 'laser' && x.material === matId);
  gs.upgrades.apply(c);
  const laser = w.owned.get('laser');
  // 目标在正上方 200，周围一圈小怪；另有几只在光束两侧
  const tgt = gs.enemies.spawn('slime', 0, -200, 400); tgt.speed = 0;
  const side = [];
  for (let k = 0; k < 6; k++) { const e = gs.enemies.spawn('slime', (k % 2 ? 1 : -1) * (60 + (k >> 1) * 25), -150 - k * 20, 400); e.speed = 0; side.push(e); }
  const perp = () => side.filter((e) => !e.dead).map((e) => Math.round(Math.abs(e.x - gs.player.x)));
  const res = { name: laser.fusion.name, perp0: perp() };
  let frozenSeen = 0;
  for (let i = 0; i < 90; i++) { gs.update(0, 33); frozenSeen = Math.max(frozenSeen, side.filter((e) => e.frozen > 0).length); }
  res.perp1 = perp(); res.frozenSeen = frozenSeen; res.alive = side.filter((e) => !e.dead).length;
  res.slowed = side.filter((e) => e.fieldSlowT > 0).length;
  w.owned.clear(); w.consumed.clear(); w.add('laser');
  return res;
}, matId);
console.log(JSON.stringify({ ice: await run('orbit'), wind: await run('tornado'), errors: errs }));
await browser.close();
