// T-089 实验场：同一配置跑两次（第二次用另一种帧率）初始敌群 / 首击 / 伤害完全一致；配置字符串往返（觉醒 / 专精 / 融合 / 等级 / 被动）；
//   重开后场景对象数、事件监听数不涨、没有残留投射物；带着没打完的主线进出：能量、金币、进度、续局快照都不变；面板真实点击；坏配置被拒；正式版没有入口。
// 用法：node check-lab.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
import { chromium } from 'playwright';
import fs from 'node:fs';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const R = {};
const labUp = () => page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g.sys.isActive() && g.lab && g.lab !== window.__oldLab && window.__ES.scene.isActive('Hud'); }, null, { timeout: 20000, polling: 50 });
// 用配置开一局并停住帧循环
const start = async (cfg) => {
  await page.evaluate(async (cfg) => {
    const { startLab } = await import('./src/systems/lab.js');
    const g = window.__ES, gs = g.scene.getScene('Game');
    window.__oldLab = gs.lab;
    g.loop.wake();
    startLab(gs, cfg);
  }, cfg);
  await labUp();
};
// 从第 0 秒开始可复现：刚重开就睡下，已经走掉的几帧也是固定步长，不影响结果；一直推到指定局内秒数
const play = (sec, dt) => page.evaluate(([sec, dt]) => {
  const g = window.__ES, gs = g.scene.getScene('Game');
  g.loop.sleep();
  let t = performance.now();
  while (gs.run.time < sec - 1e-6) { t += dt; g.scene.update(t, Math.min(dt, (sec - gs.run.time) * 1000 + 0.01)); }
  return { wave: JSON.stringify(gs.lab.wave), report: gs.lab.report() };
}, [sec, dt]);
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 30000, polling: 100 });
  // 主线开一局，走一会儿，然后从「技」→「实验场」真实点击进去
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').startStage(1, true, 'flame'); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g.sys.isActive() && g.run && g.run.time > 1.2 && window.__ES.scene.isActive('Hud'); }, null, { timeout: 30000, polling: 100 });
  await page.evaluate(async () => {
    const { Save } = await import('./src/systems/save.js');
    const gs = window.__ES.scene.getScene('Game');
    gs.openLevelUp = () => {};
    window.__S = Save;
    window.__ES.scene.getScene('Hud').openDebug();
  });
  await page.waitForFunction(() => window.__ES.scene.isActive('Debug'), null, { timeout: 10000 });
  await page.waitForTimeout(300);
  const click = async (x, y) => { await page.mouse.move(x * 405 / 720, y * 405 / 720); await page.mouse.down(); await page.waitForTimeout(80); await page.mouse.up(); await page.waitForTimeout(250); };
  await click(632, 38);
  await page.waitForFunction(() => window.__ES.scene.isActive('Lab'), null, { timeout: 10000 });
  await page.screenshot({ path: `${out}/lab-panel.png` });
  const btn = (label) => page.evaluate((l) => { const c = window.__ES.scene.getScene('Lab').layer.list.find((o) => o.type === 'Container' && o.list.some((t) => t.type === 'Text' && t.text.startsWith(l))); return c && [c.x, c.y]; }, label);
  await click(...(await btn('两团分散')));
  R.runBefore = await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); return { id: gs.run.id, time: gs.run.time }; });
  await click(...(await btn('开始 / 重开')));
  await labUp();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/lab-clusters.png` });
  R.enter = await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); window.__base = JSON.stringify(window.__S.data); return { scene: gs.lab.cfg.scene, trial: gs.trial, saved: window.__S.run && { id: window.__S.run.run.id, time: window.__S.run.run.time }, weapons: [...gs.weapons.owned.keys()] }; });
  A(R.enter.scene === 'clusters' && R.enter.trial && R.enter.saved && R.enter.saved.id === R.runBefore.id && Math.abs(R.enter.saved.time - R.runBefore.time) < 0.01 && R.enter.weapons.join() === 'flame', `面板点进实验场，主线先存好 ${JSON.stringify([R.runBefore, R.enter])}`);

  // 配装：火 Lv5 专精、风 Lv3、一个双融合（测试面板加的独立实例）、激光觉醒版、被动
  R.cfg = await page.evaluate(async () => {
    const { labConfig, encodeLab, decodeLab, loadoutOf } = await import('./src/systems/lab.js');
    const { SPECS } = await import('./src/config/specs.js');
    const { pairByKey } = await import('./src/config/fusions.js');
    const { MAIN_WEAPONS } = await import('./src/config/mains.js');
    const gs = window.__ES.scene.getScene('Game');
    window.__ES.scene.start('Debug'); // 只借用它的加技能方法
    const D = window.__ES.scene.getScene('Debug'); D.gs = gs;
    gs.weapons.owned.get('flame').level = 5; gs.weapons.owned.get('flame').specWith(SPECS.flame);
    gs.weapons.add('tornado'); gs.weapons.owned.get('tornado').level = 3;
    D.makePair(pairByKey('ice+water')); D.toggleAwakened(MAIN_WEAPONS.find((m) => m.id === 'laser'));
    gs.upgrades.passives.set('power', 2);
    const cfg = labConfig(gs, { scene: 'clusters', seed: 777 });
    const s = encodeLab(cfg), back = decodeLab('分享：' + s + ' 谢谢');
    window.__cfg = cfg;
    return { cfg, same: JSON.stringify(cfg) === JSON.stringify(back), len: s.length, bad: [decodeLab(''), decodeLab('ESLAB1:xxxx'), decodeLab(s.slice(0, 60))], load: JSON.stringify(loadoutOf(gs)) };
  });
  await page.evaluate(() => { window.__ES.scene.stop('Debug'); });
  A(R.cfg.same && R.cfg.bad.every((x) => x === null), `配置往返一致、坏配置被拒 ${R.cfg.len}`);
  const cfg = R.cfg.cfg;
  R.twice = {};
  for (const scene of ['single', 'clusters', 'charge']) {
    await start({ ...cfg, scene });
    const a = await play(10, 1000 / 30);
    const load = await page.evaluate(async () => { const { loadoutOf } = await import('./src/systems/lab.js'); return JSON.stringify(loadoutOf(window.__ES.scene.getScene('Game'))); });
    await start({ ...cfg, scene });
    const b = await play(10, 1000 / 60);
    R.twice[scene] = a.report;
    A(a.wave === b.wave && JSON.stringify(a.report) === JSON.stringify(b.report) && a.report.dealt > 0, `${scene} 两次一致 ${JSON.stringify([a.report, b.report])}`);
    A(load === R.cfg.load, `${scene} 配装还原 ${load} / ${R.cfg.load}`);
  }
  A(R.twice.charge.total === 16 && R.twice.clusters.total === 32, `怪的数量对 ${JSON.stringify(R.twice)}`);
  // 受击记录：上面那套配装会在怪碰到人之前清完，换成空配装（只有一级起始技能）跑一遍突进场
  await start({ ...cfg, scene: 'charge', load: null });
  R.weak = (await play(10, 1000 / 30)).report;
  A(R.weak.firstHurt !== null && R.weak.hurts > 0 && R.weak.hurtSum > 0, `突进场有受击记录 ${JSON.stringify(R.weak)}`);
  // 重开不残留。对象数在第 4 秒取（固定步长推过去，每次都一样）；刚重开时取会差几帧，数就跳
  R.leak = [];
  for (let i = 0; i < 4; i++) {
    await start({ ...cfg, scene: 'charge' });
    const at0 = await page.evaluate(() => {
      const g = window.__ES; g.loop.sleep(); const gs = g.scene.getScene('Game');
      const L = Object.values(gs.bus.listeners).reduce((n, a) => n + a.length, 0);
      return { first: gs.children.length, bus: L, ev: gs.events.eventNames().reduce((n, k) => n + gs.events.listenerCount(k), 0), game: g.events.eventNames().reduce((n, k) => n + g.events.listenerCount(k), 0), shots: gs.behaviors.shots.filter((s) => s.life > 0).length, enemies: gs.enemies.list.length };
    });
    await play(4, 1000 / 30);
    R.leak.push({ ...at0, children: await page.evaluate(() => window.__ES.scene.getScene('Game').children.length) });
  }
  const L0 = R.leak[1], L3 = R.leak[3];
  A(L3.bus === L0.bus && L3.ev === L0.ev && L3.game === L0.game && L3.children <= Math.max(R.leak[0].children, L0.children) + 3 && L3.shots === 0 && L3.enemies === 16, `重开不残留 ${JSON.stringify(R.leak)}`);
  // 清空重开、退出：存档一个字节都没变
  R.exit = await page.evaluate(async () => {
    const { labConfig } = await import('./src/systems/lab.js');
    const g = window.__ES, gs = g.scene.getScene('Game');
    const empty = labConfig(gs, { keep: false });
    const now = JSON.stringify(window.__S.data);
    g.loop.wake();
    return { load: empty.load, same: now === window.__base, diff: now === window.__base ? null : Object.keys(window.__S.data).filter((k) => JSON.stringify(window.__S.data[k]) !== JSON.stringify(JSON.parse(window.__base)[k])) };
  });
  A(R.exit.load === null && R.exit.same, `实验场没改存档 ${JSON.stringify(R.exit)}`);
  await page.evaluate(() => { window.__ES.scene.getScene('Hud').openDebug(); });
  await page.waitForFunction(() => window.__ES.scene.isActive('Debug'), null, { timeout: 10000 });
  await page.evaluate(() => { window.__ES.scene.getScene('Debug').scene.start('Lab'); });
  await page.waitForFunction(() => window.__ES.scene.isActive('Lab') && window.__ES.scene.getScene('Lab').layer.list.length > 5, null, { timeout: 10000 });
  await page.waitForTimeout(200);
  await click(...(await btn('退出实验场')));
  await page.waitForFunction(() => window.__ES.scene.isActive('Menu'), null, { timeout: 10000 });
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').continueRun(); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g.sys.isActive() && !g.lab && g.resumeSnap; }, null, { timeout: 20000, polling: 100 });
  R.resume = await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); return { id: gs.run.id, trial: gs.trial, terrain: gs.terrain, weapons: [...gs.weapons.owned.keys()], lv: gs.weapons.levelOf('flame'), hp: gs.player.stats.maxHp }; });
  A(R.resume.id === R.runBefore.id && !R.resume.trial && R.resume.terrain === null && R.resume.weapons.join() === 'flame' && R.resume.lv === 1 && R.resume.hp < 1000, `主线能继续，没带实验场的东西 ${JSON.stringify(R.resume)}`);
  // 正式版：没有「技」按钮就没有入口，开局参数里的 lab 也被忽略
  const src = fs.readFileSync('../../www/src/scenes/GameScene.js', 'utf8');
  A(/labCfg = DEBUG_PANEL && this\.trial/.test(src), '正式版忽略 lab 参数');
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); }
await browser.close();
delete R.cfg;
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
