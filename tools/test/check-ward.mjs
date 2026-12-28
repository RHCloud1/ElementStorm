// 元素护体（ES-WARD-01，负责人 12-25：「挂机其实没关系 但是不能一个元素就挂机 最好是几个元素一起能挂机」）：
//   0. 站定 WARD.still 秒才有，一走动立刻没有
//   1. 一种、两种元素什么都没有（哪怕满级、觉醒、被动全满）；第 3 种起一种一层，6 种封顶（无尽学到 9 种也不再加）
//   2. 每层少受 WARD.dr 的伤害、每秒回 WARD.regen 的最大生命；挨打和回血按真的扣血 / 回血量
//   3. 融合用掉的元素照算，层数不会因为融合掉下来
//   4. 灾变「断愈」时不回血，减伤还在；12-25 以前按老规则开的局没有护体
//   5. 存档接着打：层数回来、不重复提示；升一层时屏幕上提示一句
//   6. 暂停页「元素护体」排在被动最前面，点开写着层数、几种元素、现在的数；没有护体时不出现
//   7. 外观：一种元素一颗小光点，颜色对得上；走动就散
// 截图 ward-dots.png、ward-toast.png、ward-pause.png
// 用法（CI：tools/test/ci.sh）：node check-ward.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M03
 * @feature ES-WARD-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends config/resonance WARD, systems/ward, entities/player, systems/run-save, scenes/PauseScene
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [], R = {};
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const start = async (snap) => {
  await page.evaluate((snap) => {
    const sm = window.__ES.scene;
    for (const k of ['Pause', 'LevelUp', 'ActiveTip', 'GameOver', 'Hud']) { const s = sm.getScene(k); if (s && (s.sys.isActive() || s.sys.isPaused())) sm.stop(k); }
    const g = sm.getScene('Game');
    if (g && g.enemies) g.enemies.__old = true;
    (g && (sm.isActive('Game') || sm.isPaused('Game')) ? g : sm.getScene('Menu')).scene.start('Game', snap ? { stage: 3, main: 'orbit', resume: snap } : { stage: 3, main: 'orbit' });
  }, snap || null);
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.resonance && g.run && g.enemies && !g.enemies.__old && window.__ES.scene.getScene('Hud')?.gs === g; }, null, { timeout: 60000, polling: 50 });
  await page.evaluate(() => {
    const g = window.__ES.scene.getScene('Game');
    g.scene.pause();
    g.spawner.update = () => {}; g.bosses.update = () => {}; g.openLevelUp = () => {}; g.openRelic = () => {}; if (g.encounters) g.encounters.update = () => {};
    const said = (window.said = []);
    const say = g.onDiscover;
    g.onDiscover = (t) => { said.push(t); say(t); };
    // 现在几种、几层；挨 100 实际扣多少；半血时一秒回多少。moving = 一直在走
    window.look = (moving = false) => {
      const p = g.player, dir = moving ? { x: 0, y: 0.001 } : { x: 0, y: 0 };
      g.resonance.refresh();
      g.ward.update(0.016, { x: 1, y: 0 });
      for (let i = 0; i < 40; i++) g.ward.update(0.05, dir);
      p.stats.regen = 0; p.stats.takenMul = 1; p.absorbHit = null; p.charAbsorb = null; p.actGuard = null; p.shieldT = 0;
      p.hp = p.stats.maxHp = 1000; p.alive = true; p.invuln = 0;
      p.takeDamage(100, 'contact');
      const lost = 1000 - p.hp;
      p.hp = 500;
      for (let i = 0; i < 10; i++) p.update(0.1, dir);
      const healed = +(p.hp - 500).toFixed(2);
      p.hp = 1000;
      return { kinds: g.ward.kinds, ward: g.ward.tier, on: g.ward.on, lost: +lost.toFixed(2), healed };
    };
  });
};
try {
  await page.goto(url, { timeout: 90000 });
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 90000 });
  R.cfg = await page.evaluate(async () => (await import('./src/config/resonance.js')).WARD);
  await start();
  R.steps = await page.evaluate(async () => {
    const { SPECS } = await import('./src/config/specs.js');
    const { PASSIVES } = await import('./src/config/upgrades.js');
    const g = window.__ES.scene.getScene('Game'), w = g.weapons, r = [];
    w.owned.get('orbit').level = 5;
    w.owned.get('orbit').specWith(SPECS.orbit);
    for (const k of Object.keys(PASSIVES)) g.upgrades.passives.set(k, 5);
    g.upgrades.recalcPlayer();
    r.push({ at: '一种·全满', ...window.look() });
    g.upgrades.passives.clear();
    g.upgrades.recalcPlayer();
    for (const id of ['flame', 'nova', 'chain', 'laser', 'guard']) { w.add(id); w.owned.get(id).level = 5; r.push({ at: id, ...window.look() }); }
    return r;
  });
  R.said = await page.evaluate(() => window.said.slice());
  R.move = await page.evaluate(() => window.look(true));
  R.delay = await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'), W = g.ward, r = []; W.update(0.1, { x: 1, y: 0 }); for (let i = 0; i < 30; i++) { W.update(0.05, { x: 0, y: 0 }); r.push(!!g.player.ward); } W.update(0.05, { x: 0.5, y: 0 }); return { at: +((r.indexOf(true) + 1) * 0.05).toFixed(2), moved: !!g.player.ward }; });
  R.fused = await page.evaluate(async () => {
    const { pairByKey } = await import('./src/config/fusions.js');
    const g = window.__ES.scene.getScene('Game'), w = g.weapons;
    w.fuse('chain', 'flame', pairByKey('fire+thunder'));
    const one = window.look();
    w.fuse('laser', 'nova', pairByKey('light+water'));
    return [one, { ...window.look(), owned: w.owned.size }];
  });
  R.noHeal = await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); g.player.noHeal = true; const r = window.look(); g.player.noHeal = false; return r; });
  // 画面：提示、暂停页
  await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); window.said.length = 0; window.__ES.scene.getScene('Hud').discoverQueue.length = 0; g.ward.tier = 0; g.ward.kinds = 5; g.player.hp = g.player.stats.maxHp = 160; g.scene.resume(); });
  await page.waitForFunction(() => { const h = window.__ES.scene.getScene('Hud'); return h.discoverText.alpha > 0.9 && h.discoverText.text.includes('元素护体'); }, null, { timeout: 30000, polling: 50 });
  await page.screenshot({ path: `${out}/ward-toast.png` });
  R.toast = await page.evaluate(() => { const t = window.__ES.scene.getScene('Hud').discoverText; return { text: t.text, w: Math.round(t.displayWidth) }; });
  // 光点：站着 6 颗、颜色都不一样；走一步就散
  await page.waitForFunction(() => window.__ES.scene.getScene('Game').run.time > 6 && window.__ES.scene.getScene('Game').ward.show === 1, null, { timeout: 60000, polling: 50 }).catch(async (e) => { R.stuck = await page.evaluate(() => { const sm = window.__ES.scene, g = sm.getScene('Game'); return { t: +g.run.time.toFixed(2), show: g.ward.show, on: g.ward.on, still: g.ward.still, tier: g.ward.tier, hp: g.player.hp, alive: g.player.alive, over: !!g.run.over, paused: g.sys.isPaused(), open: sm.getScenes(true).map((x) => x.sys.settings.key), fps: Math.round(window.__ES.loop.actualFps) }; }); throw e; }); // 等开场横幅过去再截图；等不到就把当时的样子记下来
  await page.screenshot({ path: `${out}/ward-dots.png` });
  R.dots = await page.evaluate(() => { const W = window.__ES.scene.getScene('Game').ward, on = W.dots.filter((d) => d.visible); return { n: on.length, colors: new Set(on.map((d) => d.tintTopLeft)).size, els: W.gs.resonance.els.length }; });
  await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); g.inputCtl.getDirection = () => ({ x: 1, y: 0 }); });
  await page.waitForFunction(() => window.__ES.scene.getScene('Game').ward.show === 0, null, { timeout: 30000, polling: 50 });
  R.gone = await page.evaluate(() => window.__ES.scene.getScene('Game').ward.dots.filter((d) => d.visible).length);
  await page.evaluate(() => window.__ES.scene.getScene('Hud').openPause());
  await page.waitForFunction(() => window.__ES.scene.getScene('Pause')?.sys.isActive() && window.__ES.scene.getScene('Pause').cells, null, { timeout: 30000, polling: 50 });
  R.pause = await page.evaluate(() => { const ps = window.__ES.scene.getScene('Pause'); ps.select('passive:ward'); return { ...ps.detail, truncated: !!ps.bodyText.truncated, bottom: ps.contentBottom, has: ps.children.list.some((o) => o.text === '元素护体') }; });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/ward-pause.png` });
  // 存档接着打
  const snap = await page.evaluate(async () => { const { snapshot } = await import('./src/systems/run-save.js'); const g = window.__ES.scene.getScene('Game'); return JSON.parse(JSON.stringify(snapshot(g))); });
  await start(snap);
  R.back = await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); g.ward.kinds = 0; g.ward.tier = 0; window.said.length = 0; return { ...window.look(), said: window.said.length }; });
  // 老规则的局没有
  await start({ ...snap, run: { ...snap.run, rules: 1 } });
  R.old = await page.evaluate(() => ({ rules: window.__ES.scene.getScene('Game').run.rules, ...window.look() }));
  // 无尽九种：封顶
  await start();
  R.nine = await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); for (const id of ['flame', 'nova', 'chain', 'laser', 'guard', 'voidorb', 'tornado', 'trail']) g.weapons.add(id); return window.look(); });
  // 一种元素时暂停页不写
  await start();
  await page.evaluate(() => { window.__ES.scene.getScene('Game').scene.resume(); window.__ES.scene.getScene('Hud').openPause(); });
  await page.waitForFunction(() => window.__ES.scene.getScene('Pause')?.sys.isActive() && window.__ES.scene.getScene('Pause').cells, null, { timeout: 30000, polling: 50 });
  R.none = await page.evaluate(() => window.__ES.scene.getScene('Pause').children.list.some((o) => o.text === '元素护体'));

  const { from, max, dr, regen } = R.cfg, top = max - from + 1;
  const right = (x, n) => x.ward === n && x.on === n > 0 && Math.abs(x.lost - 100 * (1 - dr * n)) < 0.01 && Math.abs(x.healed - 1000 * regen * n) < 0.05;
  R.steps.forEach((x, i) => A(x.kinds === i + 1 && right(x, Math.max(0, i + 2 - from)), `${i + 1} 种元素应该 ${Math.max(0, i + 2 - from)} 层：${JSON.stringify(x)}`));
  A(from >= 3, '两种以下没有护体');
  A(R.move.ward === top && !R.move.on && R.move.lost === 100 && R.move.healed === 0, `走着的时候没有护体 ${JSON.stringify(R.move)}`);
  A(Math.abs(R.delay.at - R.cfg.still) < 0.06 && !R.delay.moved, `站定 ${R.cfg.still} 秒生效、一动就没 ${JSON.stringify(R.delay)}`);
  A(R.dots.n === 6 && R.dots.els === 6 && R.dots.colors === 6 && R.gone === 0, `六颗光点、颜色不同、走动就散 ${JSON.stringify([R.dots, R.gone])}`);
  A(R.said.length === 1 && R.said[0].startsWith('元素护体：'), `一局只提示一次、加层不再弹：${JSON.stringify(R.said)}`);
  R.fused.forEach((x) => A(x.kinds === 6 && right(x, top), `融合用掉的元素照算：${JSON.stringify(x)}`));
  A(R.noHeal.healed === 0 && Math.abs(R.noHeal.lost - 100 * (1 - dr * top)) < 0.01, `断愈：不回血、减伤还在 ${JSON.stringify(R.noHeal)}`);
  A(R.toast.w <= 620 && !/\d\.\d|NaN|undefined/.test(R.toast.text) && !R.said.some((t) => /\d\.\d/.test(t)), `提示放得下：${JSON.stringify(R.toast)}`);
  A(R.pause.has && R.pause.tag === `${top} 层 · 6 种元素` && !R.pause.truncated && R.pause.desc.includes('融合用掉的也算'), `暂停页写着护体：${JSON.stringify(R.pause)}`);
  A(R.back.kinds === 6 && right(R.back, top) && R.back.said === 0, `接着打：层数回来、不提示 ${JSON.stringify(R.back)}`);
  A(R.old.rules === 1 && R.old.ward === 0 && R.old.lost === 100 && R.old.healed === 0, `老规则的局没有护体 ${JSON.stringify(R.old)}`);
  A(R.nine.kinds === 9 && right(R.nine, top), `九种封顶 ${JSON.stringify(R.nine)}`);
  A(!R.none, '没有护体时暂停页不写');
} catch (e) { errs.push('TEST: ' + String(e.stack || e)); }
await browser.close();
console.log(JSON.stringify({ ...R, errors: errs }, null, 1));
if (errs.length) process.exit(1);
