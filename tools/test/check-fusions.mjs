// 用法（测试服务器 /opt/elementstorm-test）：node check-fusions.mjs → 对每个开放的融合组合：给齐两个满级技能 → 应用融合 → 快进 4 秒，
// 输出每组的结果（是否成功、击杀数、冻结/眩晕/浮空峰值）和页面报错。游戏需已部署在 127.0.0.1:8080。
import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
await page.goto('http://127.0.0.1:8080/');
await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
await page.evaluate(() => window.__ES.scene.getScene('Menu').startStage(1));
await page.waitForFunction(() => window.__ES?.scene.getScene('WeaponSelect')?.sys.isActive(), null, { timeout: 20000 });
await page.evaluate(() => window.__ES.scene.getScene('WeaponSelect').pick('laser'));
await page.waitForFunction(() => window.__ES.scene.getScene('Game')?.sys.isActive(), null, { timeout: 20000 });
const out = await page.evaluate(async () => {
  const { PAIRS, elementOfSkill } = await import('./src/config/fusions.js');
  const { WEAPONS } = await import('./src/config/weapons.js');
  const gs = window.__ES.scene.getScene('Game');
  gs.openLevelUp = () => {};
  gs.player.stats.maxHp = gs.player.hp = 1e9;
  const skillOf = (el) => Object.keys(WEAPONS).find((id) => !WEAPONS[id].hidden && elementOfSkill(WEAPONS[id]) === el);
  const res = [];
  for (const pair of PAIRS) {
    if (pair.reserved) continue;
    const w = gs.weapons;
    for (const inst of w.owned.values()) inst.destroy();
    w.owned.clear(); w.consumed.clear();
    gs.enemies.releaseAll();
    gs.run.time = 120;
    const hostEl = elementOfSkill(WEAPONS[pair.host]);
    const matEl = pair.els.find((e) => e !== hostEl);
    const ids = [pair.host, skillOf(matEl)];
    for (const id of ids) { w.add(id); while (w.levelOf(id) < w.maxLevel(id)) w.levelUp(id); }
    const o = []; gs.upgrades.fusionChoices(o);
    const c = o.find((x) => x.fusion === pair);
    if (!c) { res.push({ name: pair.name, ok: false, why: 'no offer', ids }); continue; }
    gs.upgrades.apply(c);
    const k0 = gs.run.kills;
    let frozen = 0, stun = 0, air = 0;
    for (let i = 0; i < 120; i++) {
      gs.update(0, 33);
      const L = gs.enemies.list;
      frozen = Math.max(frozen, L.filter((e) => e.frozen > 0).length);
      stun = Math.max(stun, L.filter((e) => e.stun > 0).length);
      air = Math.max(air, L.filter((e) => e.airborne > 0).length);
    }
    gs.combat.emitters.forEach((em) => em.killAll());
    res.push({ name: pair.name, ok: true, owned: [...w.owned.keys()].join(','), kills: gs.run.kills - k0, frozen, stun, air });
  }
  return res;
});
for (const r of out) console.log(JSON.stringify(r));
console.log('errors', JSON.stringify(errs));
await browser.close();
