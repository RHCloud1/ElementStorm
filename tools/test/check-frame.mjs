// 设计指导 §2 其余五条攻守路线的框架回归（冰攻 / 水攻 / 风守 / 毒守 / 暗守；offer: false，正式版先不发卡）。
//   routes   九个元素都有两条路线；五条框架路线正式流程不出（只有原路线）
//   ice      裂晶：射向冻结目标、飞行期间环上少一枚、碎晶扇射
//   water    聚流 + 破浪：首波整圈、后续扇形、波峰爆裂
//   wind     侧风：移动方向侧面的怪被往外吹
//   poison   蚀足：在毒沼里待够时间被黏住减速
//   void     偏转：黑洞落在威胁方向的安全距离处
// 用法（CI：tools/test/ci.sh）：node check-frame.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M10
 * @feature ES-ICE-01.b, ES-WATER-01.b, ES-WIND-01.b, ES-POISON-01.b, ES-VOID-01.b
 * @owner Claude（主要开发者，直接推 main）
 * @status IN_PROGRESS
 * @contract 框架路线的基本行为存在、正式流程不发卡
 * @depends M01 M03
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
await page.goto(url);
await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
await page.evaluate(() => { window.__ES.scene.getScene('Menu').startStage(1, true, 'laser'); });
await page.waitForFunction(() => window.__ES?.scene.getScene('Game')?.sys.isActive() && window.__ES.scene.getScene('Game').weapons, null, { timeout: 20000 });
await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  gs.spawner.update = () => {};
  gs.bosses.update = () => {};
  gs.openLevelUp = () => {};
  gs.player.stats.maxHp = gs.player.hp = 1e7;
  window.__only = async (id, route, tiers, legacy = false) => {
    const { awakenDef } = await import('./src/config/mains.js');
    gs.enemies.releaseAll();
    const w = gs.weapons;
    for (const inst of w.owned.values()) inst.destroy();
    w.owned.clear();
    w.starter = id;
    w.add(id);
    const inst = w.owned.get(id);
    inst.level = 5;
    for (let i = 0; i < tiers; i++) { inst.route = route; inst.awakenWith(awakenDef(id, route, i, legacy)); }
    inst.legacyForm = legacy || undefined;
    return null;
  };
  window.__slime = (x, y) => { const e = gs.enemies.spawn('slime', x, y, 1e6); e.speed = 0; return e; };
  window.__step = (n) => { for (let i = 0; i < n; i++) gs.update(0, 33); };
});

const report = {};
try {
report.routes = await page.evaluate(async () => {
  const { MAIN_WEAPONS, routesOf, offeredRoutes } = await import('./src/config/mains.js');
  return MAIN_WEAPONS.map((m) => ({ id: m.id, routes: routesOf(m.id).length, offered: offeredRoutes(m.id).length }));
});
report.ice = await page.evaluate(async () => {
  const gs = window.__ES.scene.getScene('Game');
  await window.__only('orbit', 'ice.offense', 1, true); // D25 起新局冰攻走主动，裂晶只给更新前开的局续玩
  const o = gs.weapons.owned.get('orbit');
  const e = window.__slime(gs.player.x + 220, gs.player.y);
  gs.combat.status.freeze(e, 99);
  o.lanceT = 0;
  let gap = false;
  for (let i = 0; i < 30 && !(o.lances > 0); i++) window.__step(1);
  if (o.lance) gap = o.shards.filter((s) => s.visible).length;
  window.__step(20);
  return { lances: o.lances || 0, visibleDuringFlight: gap, fanHits: o.fanHits || 0, done: !o.lance };
});
report.water = await page.evaluate(async () => {
  const gs = window.__ES.scene.getScene('Game');
  await window.__only('nova', 'water.offense', 2);
  const n = gs.weapons.owned.get('nova');
  for (let i = 0; i < 8; i++) { const e = window.__slime(gs.player.x + 150 + i * 10, gs.player.y + (i % 3) * 20); gs.combat.status.wet(e, 99); }
  n.timer = 0;
  window.__step(60);
  return { surges: n.surges || 0, crests: n.crests || 0 };
});
report.wind = await page.evaluate(async () => {
  const gs = window.__ES.scene.getScene('Game');
  await window.__only('tornado', 'wind.defense', 1, true); // D25 起新局风守走主动，侧风只给更新前开的局续玩
  const t = gs.weapons.owned.get('tornado');
  t.timer = 99; // 不放龙卷风，只看侧风
  gs.player.facingX = 1; gs.player.facingY = 0;
  const e = window.__slime(gs.player.x + 20, gs.player.y + 110);
  const d0 = Math.abs(e.y - gs.player.y);
  t.sideT = 0;
  window.__step(20);
  return { gusts: t.sideGusts || 0, pushed: Math.round(Math.abs(e.y - gs.player.y) - d0) };
});
report.poison = await page.evaluate(async () => {
  const gs = window.__ES.scene.getScene('Game');
  await window.__only('trail', 'poison.defense', 1);
  const tr = gs.weapons.owned.get('trail');
  const e = window.__slime(gs.player.x + 120, gs.player.y);
  tr.drop(e.x, e.y);
  window.__step(30);
  return { mired: !!e.mired, slow: +(e.fieldSlow || 0).toFixed(2), mires: tr.mires || 0 };
});
report.void = await page.evaluate(async () => {
  const gs = window.__ES.scene.getScene('Game');
  await window.__only('voidorb', 'void.defense', 1);
  const v = gs.weapons.owned.get('voidorb');
  const px = gs.player.x, py = gs.player.y;
  window.__slime(px + 110, py);
  v.timer = 0;
  let at = null;
  for (let i = 0; i < 60 && !at; i++) { window.__step(1); v.pool.forEachActive((b) => { if (!b.flying && !at) at = Math.round(Math.hypot(b.x - px, b.y - py)); }); }
  return { openDist: at, deflects: v.deflects || 0 };
});
report.bossFloor = await page.evaluate(async () => {
  const { ENEMIES } = await import('./src/config/enemies.js');
  return Object.entries(ENEMIES).filter(([, d]) => d.boss && d.elementMul).flatMap(([id, d]) => Object.entries(d.elementMul).filter(([, m]) => m < 0.5).map(([el, m]) => `${id}.${el}=${m}`));
});
} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}

const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg + ' ' + JSON.stringify(report)); };
const R = report;
A(R.routes && R.routes.every((r) => r.routes === 2), '九个元素都有两条路线');
A(R.routes && ['orbit', 'nova', 'tornado', 'trail', 'voidorb'].every((id) => R.routes.find((r) => r.id === id).offered === 1), '五条框架路线正式流程不发卡');
A(R.ice && R.ice.lances >= 1 && R.ice.visibleDuringFlight === 4 && R.ice.done, '裂晶：射出、飞行期间环上少一枚（满级 5 → 4）、飞完回环');
A(R.water && R.water.surges >= 1 && R.water.crests >= 1, '聚流扇形水波 + 破浪');
A(R.wind && R.wind.gusts >= 1 && R.wind.pushed > 10, '侧风把侧面的怪往外吹');
A(R.poison && R.poison.mired && R.poison.slow > 0, '蚀足：黏住减速');
A(R.void && R.void.deflects >= 1 && R.void.openDist >= 200, '偏转：黑洞落在安全距离外');
A(R.bossFloor && R.bossFloor.length === 0, 'Boss 元素抗性不低于 0.5（设计指导 v2 D10）');
report.errors = errs;
console.log(JSON.stringify(report, null, 1));
await browser.close();
