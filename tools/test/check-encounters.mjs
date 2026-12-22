// 随机事件（ES-EVENT-01）：到时间刷事件点（屏幕外有箭头）→ 走进去触发 → 升级界面卡片 → 元素祭坛加共鸣点 / 诅咒宝箱给遗物 + 诅咒；
// 离开不拿；超时消失；共鸣额外点和诅咒进快照、续局照旧。
// 用法（CI：tools/test/ci.sh）：node check-encounters.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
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
// 触发：把玩家放到事件点上，按游戏循环的顺序走一步（update → 有 pending 就 openEncounter），等升级界面出来
const trigger = async () => {
  const diag = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game'), a = gs.encounters.active;
    if (!a) return { noActive: true };
    gs.player.sprite.setPosition(a.x, a.y);
    gs.encounters.update(0.016);
    const pend = gs.encounters.pending;
    try { if (pend) gs.openEncounter(); } catch (e) { return { pend, err: String(e.stack || e) }; }
    return { pend };
  });
  try {
    await page.waitForFunction(() => { const s = window.__ES.scene.getScene('LevelUp'); return s && s.sys.isActive() && s.cardLayer && s.cardLayer.length; }, null, { timeout: 8000, polling: 50 });
  } catch (e) {
    const st = await page.evaluate(() => { const sm = window.__ES.scene; return sm.scenes.map((x) => `${x.sys.settings.key}:${x.sys.settings.status}`).join(' '); });
    await page.screenshot({ path: `${out}/encounter-fail.png` });
    throw new Error(`event UI did not open ${JSON.stringify(diag)} scenes=${st}`);
  }
  await page.waitForTimeout(300);
  return page.evaluate(() => { const s = window.__ES.scene.getScene('LevelUp'); return { title: s.children.list.filter((o) => o.type === 'Text').map((o) => o.text).filter((t) => /祭坛|宝箱/.test(t)), cards: s.choices.map((c) => ({ id: c.id, name: c.name, relic: c.relic })) }; });
};
const pick = async (fn) => {
  await page.evaluate((fn) => { const s = window.__ES.scene.getScene('LevelUp'); const c = s.choices.find(new Function('c', 'return ' + fn)); s.onPick(c); }, fn);
  await page.waitForFunction(() => !window.__ES.scene.getScene('LevelUp')?.sys.isActive(), null, { timeout: 8000, polling: 50 });
};
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  await page.evaluate(async () => { const { Energy } = await import('./src/systems/energy.js'); Energy.canStart = () => true; });
  await page.evaluate(() => window.__ES.scene.getScene('Menu').startStage(1, true, 'flame'));
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.encounters && g.run && g.run.time < 1; }, null, { timeout: 20000, polling: 100 });
  await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game'), u = gs.upgrades;
    gs.spawner.update = () => {};
    for (const id of ['chain', 'chain', 'nova']) { const c = u.candidates().find((x) => x.kind === 'weapon' && x.id === id); if (c) u.apply(c); }
    gs.resonance.refresh();
  });

  // 1) 到时间刷出来，屏幕外有箭头；没去就超时消失
  R.timer = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game'), en = gs.encounters;
    const firstT = en.t;
    en.t = 0.01;
    en.update(0.02);
    const a = en.active;
    const d = a ? Math.hypot(a.x - gs.player.x, a.y - gs.player.y) : 0;
    // 箭头：事件点在屏幕外才画（竖屏 720×1280，随机距离可能还在屏幕里），这里另放一个远处的点检查
    a.view.setPosition(a.x = gs.player.x + 2000, a.y = gs.player.y);
    gs.cameras.main.centerOn(gs.player.x, gs.player.y);
    en.update(0.016);
    const arrow = en.arrow.commandBuffer.length > 0;
    a.life = 0.01;
    en.update(0.02);
    return { firstT, kind: a && a.kind, d: Math.round(d), arrow, gone: !en.active, next: Math.round(en.t) };
  });
  A(R.timer.firstT > 60 && R.timer.firstT <= 75 && R.timer.kind === 'altar' && R.timer.d >= 400 && R.timer.d <= 700 && R.timer.arrow && R.timer.gone && R.timer.next >= 70, `刷出 / 箭头 / 超时 ${JSON.stringify(R.timer)}`);

  // 2) 元素祭坛：选火 → 火共鸣点 +2
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.encounters.spawn('altar', gs.player.x + 200, gs.player.y); });
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${out}/encounter-altar-map.png` });
  R.altar = { ui: await trigger() };
  await page.screenshot({ path: `${out}/encounter-altar.png` });
  R.altar.before = await page.evaluate(() => window.__ES.scene.getScene('Game').resonance.points.fire || 0);
  await pick("c.id === 'fire'");
  R.altar.after = await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.resonance.refresh(); return { fire: gs.resonance.points.fire, extra: { ...gs.resonance.extra } }; });
  A(R.altar.ui.cards.some((c) => c.id === 'fire') && R.altar.ui.cards.some((c) => c.id === 'leave') && R.altar.ui.title.some((t) => t.includes('元素祭坛')), `祭坛卡片 ${JSON.stringify(R.altar.ui)}`);
  A(R.altar.after.extra.fire === 2 && R.altar.after.fire === R.altar.before + 2, `祭坛加共鸣 ${JSON.stringify(R.altar)}`);

  // 3) 诅咒宝箱：拿遗物 + 诅咒
  R.chest = { hp0: await page.evaluate(() => window.__ES.scene.getScene('Game').player.stats.maxHp) };
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.encounters.spawn('cursed', gs.player.x + 200, gs.player.y); });
  R.chest.ui = await trigger();
  await page.screenshot({ path: `${out}/encounter-cursed.png` });
  await pick("c.id === 'frail' || c.id === 'swarm' || c.id === 'dull'");
  R.chest.after = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    return { relics: [...gs.relics.owned], curses: gs.encounters.curses.slice(), maxHp: gs.player.stats.maxHp, cd: gs.player.stats.cooldownMul, rate: gs.spawner.rateMul / gs.stage.spawnMul };
  });
  const cu = R.chest.after.curses[0];
  A(R.chest.ui.cards.length === 3 && R.chest.ui.cards[0].relic && R.chest.after.relics.length === 1 && R.chest.after.curses.length === 1, `宝箱给遗物 + 诅咒 ${JSON.stringify(R.chest)}`);
  const relicHp = R.chest.after.relics[0] === 'glass' ? 0.6 : 1; // 随机抽到「玻璃之心」时它自己也减生命
  A(cu !== 'frail' || Math.abs(R.chest.after.maxHp - R.chest.hp0 * 0.85 * relicHp) < 1e-6, `虚弱：最大生命 ×0.85 ${JSON.stringify(R.chest)}`);
  A(cu !== 'swarm' || Math.abs(R.chest.after.rate - 1.2) < 1e-9, `招引：刷怪 ×1.2 ${JSON.stringify(R.chest)}`);
  A(cu !== 'dull' || Math.abs(R.chest.after.cd - 1.1) < 1e-9, `迟钝：冷却 ×1.1 ${JSON.stringify(R.chest)}`);

  // 4) 离开不拿
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.encounters.spawn('cursed', gs.player.x + 200, gs.player.y); });
  await trigger();
  await pick("c.id === 'leave'");
  R.leave = await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); return { relics: gs.relics.owned.length, curses: gs.encounters.curses.length }; });
  A(R.leave.relics === 1 && R.leave.curses === 1, `离开不拿 ${JSON.stringify(R.leave)}`);

  // 5) 续局：共鸣额外点和诅咒还在
  R.resume = await page.evaluate(async () => {
    const { snapshot, restore } = await import('./src/systems/run-save.js');
    const gs = window.__ES.scene.getScene('Game');
    const snap = JSON.parse(JSON.stringify(snapshot(gs)));
    gs.encounters.curses = []; gs.resonance.extra = {}; gs.upgrades.curseMods = null;
    restore(gs, snap);
    gs.resonance.refresh();
    return { extra: { ...gs.resonance.extra }, curses: gs.encounters.curses.slice(), maxHp: gs.player.stats.maxHp, rate: gs.spawner.rateMul / gs.stage.spawnMul, cd: gs.player.stats.cooldownMul };
  });
  A(R.resume.extra.fire === 2 && R.resume.curses.join() === R.chest.after.curses.join() && R.resume.maxHp === R.chest.after.maxHp && Math.abs(R.resume.rate - R.chest.after.rate) < 1e-9, `续局保留 ${JSON.stringify(R.resume)}`);

  // 6) 正常游戏循环里会自己触发（不手动调 update）
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.encounters.spawn('altar', gs.player.x, gs.player.y); });
  try {
    await page.waitForFunction(() => { const s = window.__ES.scene.getScene('LevelUp'); return s && s.sys.isActive() && s.choices && s.choices.some((c) => c.kind === 'event'); }, null, { timeout: 8000, polling: 50 });
    R.loop = true;
  } catch (e) { R.loop = false; }
  A(R.loop, '游戏循环里走进事件点会打开界面');
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
