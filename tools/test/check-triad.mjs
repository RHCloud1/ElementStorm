// 三元素融合（ES-TRI-01）：组合技 + 第三个元素满级技能 → 终极技卡出现在融合 / 专精那一格，确认后组合技原地升级、第三个技能被消耗；
// 两条进化路线（火焰旋风 + 电 / 暴风雨 + 冰）、存档续局保留、战斗中不报错、升级界面能打开。
// 用法（CI：tools/test/ci.sh）：node check-triad.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const R = {};
const fresh = async (main) => {
  await page.evaluate(() => { const sm = window.__ES.scene; for (const k of ['LevelUp', 'GameOver', 'Hud', 'Game']) if (sm.isActive(k) || sm.isPaused(k)) sm.stop(k); sm.start('Menu'); });
  await page.waitForFunction(() => window.__ES.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  await page.waitForTimeout(150);
  await page.evaluate((main) => window.__ES.scene.getScene('Menu').startStage(1, true, main), main);
  await page.waitForFunction((main) => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.weapons.starter === main && g.weapons.owned.size === 1 && g.run && g.run.time < 1; }, main, { timeout: 20000, polling: 100 });
};
// 学满 ids 里的技能，再按 pairKey 融合
const build = (ids, pairKey) => page.evaluate(({ ids, pairKey }) => {
  const gs = window.__ES.scene.getScene('Game'), u = gs.upgrades;
  gs.spawner.update = () => {};
  const pick = (id) => { const c = u.candidates().find((x) => x.kind === 'weapon' && x.id === id); return c ? u.apply(c) !== false : false; };
  for (let i = 0; i < 5; i++) for (const id of ids) pick(id);
  if (pairKey) {
    const fc = u.candidates().find((c) => c.kind === 'fusion' && c.fusion.key === pairKey);
    if (fc) u.apply(fc);
  }
  return [...gs.weapons.owned].map(([k, i]) => `${k}${i.level}${i.fused ? '+' + i.fused : ''}${i.fusion ? '[' + i.fusion.key + ']' : ''}`);
}, { ids, pairKey });
const triadState = () => page.evaluate(async () => {
  const { skillLabel } = await import('./src/systems/ledger.js');
  const gs = window.__ES.scene.getScene('Game'), u = gs.upgrades, w = gs.weapons;
  const cands = u.candidates().filter((c) => c.kind === 'triad').map((c) => ({ id: c.id, material: c.material, key: c.triad.key, name: c.name }));
  const hosts = [...w.owned.values()].filter((i) => i.triad).map((i) => ({ id: i.id, triad: i.triad.key, el: i.triEl, label: skillLabel(i), countAdd: i.mod('countAdd', 0), radiusMul: i.mod('radiusMul', 1), trailFire: i.mod('trailFire', 0), has: ['fire', 'thunder', 'wind', 'ice', 'water'].filter((el) => i.hasElement(el)) }));
  return { cands, hosts, owned: [...w.owned.keys()], consumed: [...w.consumed] };
});
const applyTriad = () => page.evaluate(() => {
  const u = window.__ES.scene.getScene('Game').upgrades;
  const c = u.candidates().find((x) => x.kind === 'triad');
  if (!c) return 'no card';
  // 走真实三选一：三元素卡和融合 / 专精合成一组
  let grouped = false;
  for (let i = 0; i < 30 && !grouped; i++) grouped = u.choices(3).some((x) => x.pairs && x.pairs.some((p) => p.kind === 'triad'));
  return { grouped, ok: u.apply(c) !== false };
});
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  await page.evaluate(async () => { const { Energy } = await import('./src/systems/energy.js'); Energy.canStart = () => true; });

  // 1) 火焰旋风 + 连锁闪电 → 天灾风暴
  await fresh('laser');
  R.storm = { built: await build(['tornado', 'flame'], 'fire+wind') };
  R.storm.beforeThird = await triadState();
  await build(['chain']);
  // 总开关默认关：条件全满足也不出卡；下面临时打开，验证保留的代码还能用
  R.off = { on: await page.evaluate(async () => (await import('./src/config/fusions.js')).TRIAD_SWITCH.on), cands: (await triadState()).cands };
  A(R.off.on === false && R.off.cands.length === 0, `三元素默认关闭、不出卡 ${JSON.stringify(R.off)}`);
  await page.evaluate(async () => { (await import('./src/config/fusions.js')).TRIAD_SWITCH.on = true; });
  R.storm.before = await triadState();
  R.storm.apply = await applyTriad();
  R.storm.after = await triadState();
  const c1 = R.storm.before.cands;
  A(!R.storm.beforeThird.cands.length, `第三个元素没学满时不出卡 ${JSON.stringify(R.storm.beforeThird.cands)}`);
  A(c1.length === 1 && c1[0].key === 'fire+thunder+wind' && c1[0].id === 'tornado' && c1[0].material === 'chain', `天灾风暴卡 ${JSON.stringify(c1)}`);
  A(R.storm.apply.ok && R.storm.apply.grouped, `确认并和融合合成一组 ${JSON.stringify(R.storm.apply)}`);
  const h1 = R.storm.after.hosts[0] || {};
  A(h1.triad === 'fire+thunder+wind' && h1.el === 'thunder' && h1.label === '天灾风暴' && h1.countAdd === 1 && h1.trailFire === 1 && h1.has.includes('thunder') && h1.has.includes('fire'), `天灾风暴生效 ${JSON.stringify(h1)}`);
  A(!R.storm.after.owned.includes('chain') && R.storm.after.consumed.includes('thunder') && !R.storm.after.cands.length, `连锁闪电被消耗、不再出卡 ${JSON.stringify(R.storm.after)}`);
  // 续局
  R.storm.resume = await page.evaluate(async () => {
    const { snapshot, restore } = await import('./src/systems/run-save.js');
    const gs = window.__ES.scene.getScene('Game');
    restore(gs, JSON.parse(JSON.stringify(snapshot(gs))));
    const t = gs.weapons.owned.get('tornado');
    return { triad: t && t.triad && t.triad.key, el: t && t.triEl, warn: gs.restoreWarnings };
  });
  A(R.storm.resume.triad === 'fire+thunder+wind' && R.storm.resume.el === 'thunder' && !R.storm.resume.warn.length, `续局保留天灾风暴 ${JSON.stringify(R.storm.resume)}`);
  // 直接命中一只怪：战报记到天灾风暴名下，第三个元素（电）也累积
  R.storm.hits = await page.evaluate(async () => {
    const { ENEMIES } = await import('./src/config/enemies.js');
    const gs = window.__ES.scene.getScene('Game');
    const t = gs.weapons.owned.get('tornado');
    const type = Object.keys(ENEMIES).find((k) => !ENEMIES[k].boss);
    const e = gs.enemies.spawn(type, gs.player.x + 300, gs.player.y, 50, 1);
    t.hit(e, 5, gs.player.x, gs.player.y, 0);
    const rows = gs.combat.ledger.summary().rows.map((r) => r.name);
    const bu = gs.combat.buildup && gs.combat.buildup.of ? gs.combat.buildup.of(e) : (e.buildup || null);
    return { rows, buildup: bu ? JSON.stringify(bu) : null };
  });
  A(R.storm.hits.rows.includes('天灾风暴'), `战报里有天灾风暴的输出 ${JSON.stringify(R.storm.hits)}`);
  await page.screenshot({ path: `${out}/triad-storm.png` });

  // 2) 暴风雨（合成技能）+ 霜棱环 → 永恒寒域
  await fresh('laser');
  R.frost = { built: await build(['tornado', 'nova'], 'water+wind') };
  await build(['orbit']);
  R.frost.before = await triadState();
  R.frost.apply = await applyTriad();
  R.frost.after = await triadState();
  const c2 = R.frost.before.cands;
  A(c2.length === 1 && c2[0].key === 'ice+water+wind' && c2[0].id === 'tempest' && c2[0].material === 'orbit', `永恒寒域卡（暴风雨路线） ${JSON.stringify(c2)}`);
  const h2 = R.frost.after.hosts[0] || {};
  A(R.frost.apply.ok && h2.triad === 'ice+water+wind' && h2.el === 'ice' && h2.has.includes('ice') && !R.frost.after.owned.includes('orbit'), `永恒寒域生效 ${JSON.stringify(R.frost.after)}`);
  R.frost.hits = await page.evaluate(async () => {
    const { ENEMIES } = await import('./src/config/enemies.js');
    const gs = window.__ES.scene.getScene('Game');
    const t = gs.weapons.owned.get('tempest');
    const type = Object.keys(ENEMIES).find((k) => !ENEMIES[k].boss);
    const e = gs.enemies.spawn(type, gs.player.x + 300, gs.player.y, 50, 1);
    t.hit(e, 5, gs.player.x, gs.player.y, 0);
    return gs.combat.ledger.summary().rows.map((r) => r.name);
  });
  A(R.frost.hits.includes('永恒寒域'), `战报里有永恒寒域的输出 ${JSON.stringify(R.frost.hits)}`);

  // 3) 升级界面：三元素卡在融合组里能翻出来
  await fresh('laser');
  await build(['tornado', 'orbit'], 'ice+wind');
  await build(['nova']);
  R.ui = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    return gs.upgrades.candidates().filter((c) => c.kind === 'triad').map((c) => `${c.id}+${c.material}:${c.triad.key}`);
  });
  A(R.ui.length === 1 && R.ui[0] === 'tornado+nova:ice+water+wind', `暴雪旋风 + 潮汐环 → 永恒寒域 ${JSON.stringify(R.ui)}`);
  await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game'), u = gs.upgrades;
    const real = u.choices.bind(u);
    u.choices = (n) => { for (let i = 0; i < 40; i++) { const r = real(n); if (r.some((x) => x.pairs && x.pairs.some((p) => p.kind === 'triad'))) return r; } return real(n); };
    gs.xp.pending = 1;
  });
  await page.waitForFunction(() => { const s = window.__ES.scene.getScene('LevelUp'); return s && s.sys.isActive() && s.cardLayer && s.cardLayer.length; }, null, { timeout: 8000, polling: 50 });
  await page.waitForTimeout(300);
  R.uiOpen = await page.evaluate(() => { const s = window.__ES.scene.getScene('LevelUp'); const g = s.choices.find((x) => x.pairs && x.pairs.some((p) => p.kind === 'triad')); if (!g) return false; s.openFusions(g, 0); return true; });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/triad-levelup.png` });
  A(R.uiOpen, '升级界面里打开融合组');
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
