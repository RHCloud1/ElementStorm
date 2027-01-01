// 试验玩法开关（ES-TRIAL-01）和开场节奏（T-104）：
//   默认全关、经验曲线和原来一字不差；设置里能打开，下一局才生效，正在打的那局不变；续局按开局时的；每日挑战、训练场不带；
//   开场节奏：前几级照旧，到 36 级一共要的经验差不多，每级要的不会突然掉一大截；第一分钟的弹窗变少、3 分钟后还有得选
// 用法（CI：tools/test/ci.sh）：node check-trials.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）；截图 trials-*.png
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
const errs = [], R = {};
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const menu = async () => {
  await page.evaluate(() => { const sm = window.__ES.scene; for (const k of ['LevelUp', 'GameOver', 'Hud', 'Pause', 'Game']) if (sm.isActive(k) || sm.isPaused(k)) sm.stop(k); if (!sm.isActive('Menu')) sm.start('Menu'); });
  await page.waitForFunction(() => window.__ES.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 50 });
};
const play = async (data) => {
  await menu();
  await page.evaluate((data) => { window.__ES.scene.getScene('Menu').scene.start('Game', data); }, data);
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return (g?.sys.isActive() || g?.sys.isPaused()) && g.weapons && g.run && g.run.time < 2; }, null, { timeout: 30000, polling: 50 }); // 训练场一进去就停在技能面板
  return page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); return { trials: g.run.trials || null, pace: g.xp.pace }; });
};
// 按真的手指点一下弹窗里的某个对象：等弹窗完全出来（画面慢时，没出来的弹窗点不到，会点到后面的主界面）
const tapOn = async (path) => {
  await page.waitForFunction((path) => { const s = window.__ES.scene.getScene('Menu'), l = s.settingsLayer, o = new Function('s', `return ${path}`)(s); return l && l.alpha === 1 && l.y === 0 && o && o.active && o.input && o.input.enabled; }, path, { timeout: 15000, polling: 50 });
  await page.waitForTimeout(150);
  const b = await page.evaluate((path) => { const g = window.__ES, s = g.scene.getScene('Menu'), o = new Function('s', `return ${path}`)(s), t = o.getWorldTransformMatrix(), c = g.canvas.getBoundingClientRect(), k = c.width / g.scale.gameSize.width; return { x: c.x + t.tx * k, y: c.y + t.ty * k }; }, path);
  await page.mouse.click(b.x, b.y);
};
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 30000, polling: 100 });
  await page.evaluate(async () => { const { Energy } = await import('./src/systems/energy.js'); Energy.canStart = () => true; const { Save } = await import('./src/systems/save.js'); window.__S = Save; });

  R.curve = await page.evaluate(async () => {
    const { xpToNext, PACE } = await import('./src/config/game.js');
    const sum = (n, p) => { let t = 0; for (let l = 1; l <= n; l++) t += xpToNext(l, p); return t; };
    let drop = 0;
    for (let l = 2; l <= 60; l++) drop = Math.max(drop, 1 - xpToNext(l, true) / xpToNext(l - 1, true));
    return {
      old: [1, 2, 5, 10, 20, 40].map((l) => xpToNext(l)), keep: [1, 2, 3, 4].every((l) => xpToNext(l, true) === xpToNext(l)),
      early: [sum(PACE.mid), sum(PACE.mid, true)], end: [sum(PACE.end), sum(PACE.end, true)], late: xpToNext(PACE.end + 5, true) === xpToNext(PACE.end + 5), drop: +drop.toFixed(3),
    };
  });
  const C = R.curve;
  A(C.old.join() === '4,8,26,71,201,591', `没打开时曲线和原来一样 ${C.old}`);
  A(C.keep && C.late && C.early[1] > C.early[0] * 1.3 && Math.abs(C.end[1] / C.end[0] - 1) < 0.05 && C.drop < 0.1, `试验曲线：前几级照旧、中段多要、总数差不多 ${JSON.stringify(C)}`);

  // 默认全关
  R.off = await play({ stage: 1, main: 'flame' });
  A(R.off.trials === null && R.off.pace === false, `默认全关 ${JSON.stringify(R.off)}`);

  // 设置里点开
  await menu();
  await page.evaluate(() => { const m = window.__ES.scene.getScene('Menu'); m.closeTitle && m.closeTitle(); m.openSettings(); });
  await page.waitForFunction(() => { const l = window.__ES.scene.getScene('Menu').settingsLayer; return l && l.alpha === 1 && l.y === 0; }, null, { timeout: 15000, polling: 50 });
  await page.screenshot({ path: `${out}/trials-settings.png` });
  await tapOn('s.trialsBtn');
  await page.waitForFunction(() => { const s = window.__ES.scene.getScene('Menu'); return s.trialRows && s.settingsLayer && s.settingsLayer.alpha === 1; }, null, { timeout: 15000, polling: 50 });
  await page.screenshot({ path: `${out}/trials-panel.png` });
  // 四页：每个开关都在、只在一页；一页全开、全关
  R.pages = await page.evaluate(async () => {
    const { TRIALS, TRIAL_GROUPS } = await import('./src/config/trials.js'), s = window.__ES.scene.getScene('Menu'), tap = (b) => { b.emit('pointerdown'); b.emit('pointerup'); }, seen = [], most = [];
    for (const [id] of TRIAL_GROUPS) { tap(s.trialTabs[id]); seen.push(...Object.keys(s.trialRows)); most.push(Object.keys(s.trialRows).length); }
    const n = Object.keys(s.trialRows).length; tap(s.trialFlip); const on = window.__S.data.trials.length; tap(s.trialFlip); const off = window.__S.data.trials.length; tap(s.trialTabs.feel);
    return { all: seen.length === new Set(seen).size && seen.length === Object.values(TRIALS).filter((t) => t.ready && !t.inside).length, max: Math.max(...most), flip: [n === on, off].join() };
  });
  A(R.pages.all && R.pages.max <= 8 && R.pages.flip === 'true,0', `四页 ${JSON.stringify(R.pages)}`);
  // 刚重画过好几次：新建的按钮要到下一帧才接得住点击，机器慢的时候 150 毫秒里可能一帧都没走
  { const f = await page.evaluate(() => window.__ES.loop.frame); await page.waitForFunction((f) => window.__ES.loop.frame >= f + 3, f, { timeout: 15000, polling: 50 }); }
  await tapOn('s.trialRows && s.trialRows.pace');
  await page.waitForFunction(() => window.__S.data.trials.length > 0, null, { timeout: 5000, polling: 50 }).catch(() => {});
  await page.screenshot({ path: `${out}/trials-panel2.png` });
  R.picked = await page.evaluate(() => window.__S.data.trials);
  A(R.picked.join() === 'pace', `设置里能打开 ${JSON.stringify(R.picked)}`);
  await page.evaluate(() => window.__ES.scene.getScene('Menu').closeSettings());

  // 下一局生效；中途关掉不影响这一局，续局也按开局时的
  R.on = await play({ stage: 1, main: 'flame', seed: 3 });
  A(R.on.trials && R.on.trials.join() === 'pace' && R.on.pace === true, `下一局生效 ${JSON.stringify(R.on)}`);
  R.resume = await page.evaluate(async () => {
    const { snapshot } = await import('./src/systems/run-save.js');
    const { Trials } = await import('./src/systems/trials.js');
    const g = window.__ES.scene.getScene('Game');
    Trials.toggle('pace');
    g.xp.add(200);
    const o = { off: window.__S.data.trials.join(), still: g.xp.pace, lv: g.run.level, next: g.run.xpNext };
    window.__snap = JSON.parse(JSON.stringify(snapshot(g)));
    return o;
  });
  await menu();
  const again = await page.evaluate(() => { window.__ES.scene.getScene('Menu').scene.start('Game', { resume: window.__snap }); }).then(() => page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.resumeSnap && g.run; }, null, { timeout: 30000 })).then(() => page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); return { trials: g.run.trials, pace: g.xp.pace, lv: g.run.level, next: g.run.xpNext }; }));
  A(R.resume.off === '' && R.resume.still && again.trials.join() === 'pace' && again.pace && again.lv === R.resume.lv && again.next === R.resume.next, `续局按开局时的 ${JSON.stringify([R.resume, again])}`);
  R.next = await play({ stage: 1, main: 'flame' });
  A(R.next.trials === null, '关掉以后下一局没有');

  // 快捷配置（T-132）：先看差别再换；自己调的那套能一次恢复；来回换、重开页面、续局都不串
  const openTrials = async () => {
    await menu();
    await page.evaluate(() => { const m = window.__ES.scene.getScene('Menu'); m.closeTitle && m.closeTitle(); m.openSettings(); });
    await page.waitForFunction(() => { const l = window.__ES.scene.getScene('Menu').settingsLayer; return l && l.alpha === 1 && l.y === 0; }, null, { timeout: 15000, polling: 50 });
    await tapOn('s.trialsBtn');
    await page.waitForFunction(() => { const s = window.__ES.scene.getScene('Menu'); return s.trialSets && s.trialSets.plain && s.trialSets.plain.active && s.settingsLayer && s.settingsLayer.alpha === 1; }, null, { timeout: 15000, polling: 50 });
  };
  const frames = async () => { const f = await page.evaluate(() => window.__ES.loop.frame); await page.waitForFunction((f) => window.__ES.loop.frame >= f + 3, f, { timeout: 15000, polling: 50 }); };
  const state = () => page.evaluate(async () => { const { Trials } = await import('./src/systems/trials.js'), s = window.__ES.scene.getScene('Menu'); return { on: window.__S.data.trials.slice().sort().join(), before: window.__S.data.trialsBefore ? window.__S.data.trialsBefore.slice().sort().join() : null, preset: Trials.preset(), sets: Object.keys(s.trialSets).filter((k) => s.trialSets[k].active).join() }; });
  const swap = async (k, yes = true) => {
    await frames(); await tapOn(`s.trialSets && s.trialSets.${k}`);
    await page.waitForFunction(() => { const b = window.__ES.scene.getScene('Menu').trialYes; return b && b.active; }, null, { timeout: 5000, polling: 50 });
    await frames(); await page.screenshot({ path: `${out}/trials-swap-${k}.png` });
    const d = await page.evaluate(() => { const d = window.__ES.scene.getScene('Menu').trialDiff; return [d.add.length, d.drop.length].join(); });
    await tapOn(yes ? 's.trialYes' : 's.trialNo');
    await page.waitForFunction(() => { const s = window.__ES.scene.getScene('Menu'); return !s.trialYes.active && s.trialSets.plain.active; }, null, { timeout: 5000, polling: 50 });
    return { d, ...(await state()) };
  };
  R.preset = {};
  await page.evaluate(() => { window.__S.data.trials = ['pace', 'night', 'hall']; window.__S.data.trialsBefore = null; });
  await openTrials();
  const P = R.preset, PICK = 'clear,fall,golem,land,pace,storm,why', MINE = 'hall,night,pace';
  P.open = await state(); await page.screenshot({ path: `${out}/trials-sets.png` });
  P.no = await swap('pick', false); P.pick = await swap('pick'); P.plain = await swap('plain'); P.again = await swap('pick');
  A(P.open.preset === null && P.open.sets === 'plain,pick', `自己调的那套不算快捷配置 ${JSON.stringify(P.open)}`);
  A(P.no.d === '6,2' && P.no.on === MINE && P.no.before === null, `先不换 = 什么都没动 ${JSON.stringify(P.no)}`);
  A(P.pick.on === PICK && P.pick.before === MINE && P.pick.preset === 'pick' && P.pick.sets === 'plain,pick,mine', `换成推荐 ${JSON.stringify(P.pick)}`);
  A(P.plain.d === '0,7' && P.plain.on === '' && P.plain.before === MINE && P.again.on === PICK && P.again.before === MINE, `来回换，自己那套还在 ${JSON.stringify([P.plain, P.again])}`);
  P.run = await play({ stage: 1, main: 'flame' });
  await page.evaluate(async () => { const { snapshot } = await import('./src/systems/run-save.js'); window.__snap = JSON.parse(JSON.stringify(snapshot(window.__ES.scene.getScene('Game')))); });
  await openTrials(); P.back = await swap('mine');
  A(P.back.d === '2,6' && P.back.on === MINE && P.back.before === null && P.back.sets === 'plain,pick', `一次恢复自己那套 ${JSON.stringify(P.back)}`);
  await menu();
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').scene.start('Game', { resume: window.__snap }); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.run && g.xp; }, null, { timeout: 30000, polling: 50 });
  P.kept = await page.evaluate(() => (window.__ES.scene.getScene('Game').run.trials || []).slice().sort().join());
  A(P.run.trials && P.run.trials.slice().sort().join() === PICK && P.kept === PICK, `续局还是开局那一套 ${JSON.stringify([P.run.trials, P.kept])}`);
  P.saved = await page.evaluate(() => { window.__S.data.trialsBefore = ['hall']; window.__S.flush ? window.__S.flush() : window.__S.save && window.__S.save(); return Object.keys(localStorage).some((k) => { try { return (JSON.parse(localStorage.getItem(k)).trialsBefore || []).join() === 'hall'; } catch { return false; } }); });
  A(P.saved, '自己那套写进存档，重开还在');
  await page.evaluate(() => { window.__S.data.trials = []; window.__S.data.trialsBefore = null; });

  // 每日挑战、训练场不带
  await page.evaluate(async () => { const { Trials } = await import('./src/systems/trials.js'); if (!Trials.picked().includes('pace')) Trials.toggle('pace'); });
  R.daily = await play({ daily: await page.evaluate(async () => { const { Daily } = await import('./src/systems/daily.js'); return Daily.key(Date.now()); }) });
  R.training = await play({ stage: 1, main: 'flame', training: true, trial: true });
  A(R.daily.trials === null && R.training.trials === null, `每日挑战、训练场不带 ${JSON.stringify([R.daily, R.training])}`);

  // 开场节奏（T-104）：前几级升一级选一次；之后攒着，隔够时间、身边空一点才停下来，一次选完
  R.batch = await (async () => {
    await play({ stage: 1, main: 'flame', seed: 5 });
    const o = await page.evaluate(async () => {
      const { PACE } = await import('./src/config/game.js');
      const g = window.__ES.scene.getScene('Game'), x = g.xp, o = {};
      g.scene.pause(); g.spawner.update = () => {}; g.enemies.releaseAll(); g.player.immortal = true;
      let stops = 0; const real = g.openLevelUp.bind(g); g.openLevelUp = () => { stops++; x.pending = 0; x.since = 0; };
      const go = (s) => { for (let i = 0; i < Math.round(s * 30); i++) { g.snapT = 1e9; g.step(0, 1000 / 30); } };
      const up = (n) => { for (let i = 0; i < n; i++) x.add(g.run.xpNext - g.run.xp + 0.001); };
      for (let i = 0; i < 3; i++) { up(1); go(0.1); } o.early = stops;
      stops = 0; up(3); go(PACE.gap - 1.5); o.hold = stops; o.saved = x.pending; go(2); o.then = stops;
      // 身边挤着怪：多等一会儿，但不会一直等
      stops = 0; up(1); const e = g.enemies.spawn('ironclad', g.player.x + 60, g.player.y, 1e6); e.speed = 0; go(PACE.gap + 1); o.busy = stops; go(PACE.wait); o.late = stops;
      g.openLevelUp = real; g.enemies.releaseAll();
      up(3); x.since = 99; g.openLevelUp();
      return { ...o, pending: x.pending };
    });
    const card = () => page.waitForFunction(() => { const s = window.__ES.scene.getScene('LevelUp'); return s && s.sys.isActive() && s.cardLayer && s.cardLayer.length && !s.picked; }, null, { timeout: 15000, polling: 50 });
    await card();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/trials-batch.png` });
    o.title = await page.evaluate(() => window.__ES.scene.getScene('LevelUp').children.list.filter((t) => t.type === 'Text' && /攒了/.test(t.text)).map((t) => t.text)[0]);
    o.left = [];
    for (let k = 0; k < 3; k++) {
      await card();
      o.left.push(await page.evaluate(() => { const s = window.__ES.scene.getScene('LevelUp'), g = window.__ES.scene.getScene('Game'), c = s.choices.find((x) => ['weapon', 'passive', 'heal'].includes(x.kind)) || s.choices[0]; s.onPick(c); s.picked = true; return [g.xp.pending, window.__ES.scene.isPaused('Game')]; }));
      await page.waitForTimeout(250);
    }
    await page.waitForFunction(() => !window.__ES.scene.isActive('LevelUp') && window.__ES.scene.isActive('Game'), null, { timeout: 15000, polling: 50 }).catch(() => {});
    o.end = await page.evaluate(() => ({ up: window.__ES.scene.isActive('LevelUp'), game: window.__ES.scene.isActive('Game') }));
    return o;
  })();
  const B = R.batch;
  A(B.early === 3 && B.hold === 0 && B.saved === 3 && B.then === 1 && B.busy === 0 && B.late === 1, `前几级马上选，之后攒着一次选 ${JSON.stringify(B)}`);
  A(B.pending === 3 && B.title === '攒了 3 次，这是第 1 次' && B.left.map(([n]) => n).join() === '2,1,0' && B.left[0][1] && B.left[1][1] && !B.end.up && B.end.game, `攒着的接着选完再回战斗 ${JSON.stringify(B)}`);
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
