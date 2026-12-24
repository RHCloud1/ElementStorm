// @module M10 @feature ES-DRAFT-01.d @owner Codex @status REVIEW
import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const out = process.argv[3] || '.';
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(process.argv[2] || 'http://127.0.0.1:8080/');
  await page.waitForFunction(() => window.__ES?.scene.isActive('Menu'));
  await page.evaluate(() => window.__ES.scene.getScene('Menu').startStage(1, true, 'flame'));
  await page.waitForFunction(() => window.__ES.scene.isActive('Game'));
  await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game'), w = gs.weapons, u = gs.upgrades;
    gs.setRules(1); // 觉醒卡单独占一格是老规则（12-24 以前开的局）；新规则的选卡在 check-main-rules
    gs.spawner.update = () => {};
    if (u.learningCount() || u.hasMulticastTarget(1)) throw Error('starter or multicast');
    w.add('chain'); w.add('guard');
    if (u.learningCount() !== 2) throw Error('learning count');
    for (let i = 0; i < 500; i++) {
      const cards = u.choices(3);
      if (new Set(cards).size !== 3 || !cards.some(c => c.kind === 'weapon' && !c.isNew)) throw Error('growth');
    }
    for (let level = 1; level <= 5; level++) {
      u.apply({kind:'passive',id:'multicast',level});
      if (gs.player.stats.multicastDamage !== Math.floor(level/2)*0.04 ||
        gs.player.stats.projectileBonus !== Math.ceil(level/2)) throw Error('multicast');
    }
    for (const id of ['nova','orbit','trail','tornado']) w.add(id);
    for (const id of ['guard','chain','nova','flame']) w.owned.get(id).level = 5;
    const cards = u.choices(3);
    // Claude：融合组里现在也有专精卡（ES-SPEC-01），只数融合
    if (cards.find(c=>c.pairs)?.pairs.filter(p=>p.kind==='fusion').length !== 3 || !cards.some(c=>c.kind==='awaken') ||
        u.choices(100).some(c=>c.kind==='weapon' && c.isNew)) throw Error('milestones');
    gs.run.level = 24;
    gs.xp.pending = 1;
  });
  await page.waitForFunction(() => window.__ES.scene.isActive('LevelUp'));
  async function snap(name) {
    await page.waitForTimeout(650);
    await page.screenshot({path: out + '/draft-' + name + '.png'});
  }
  await snap('cards');
  await page.evaluate(() => {
    const s = window.__ES.scene.getScene('LevelUp');
    const c = s.choices.find(c=>c.pairs);
    s.choose(c);
    s.closeRoutes();
    if (s.choices.find(p=>p.pairs) !== c) throw Error('reroll');
    s.choose(c);
  });
  await snap('pairs');
  // T-081：方向清单在底部面板，每页至多四项；「下一页」→ 第 2 页；回第 1 页点一项融合 → 详情 → 「确认融合」（真实鼠标点击）
  const frames = (n) => page.evaluate((n) => new Promise((ok) => { const g = window.__ES; const f0 = g.loop.frame; const t = () => (g.loop.frame - f0 >= n ? ok() : requestAnimationFrame(t)); t(); }), n);
  const ready = () => page.waitForFunction(() => { const s = window.__ES.scene.getScene('LevelUp'); return s.time.now - s.openedAt > 450; }, null, { timeout: 20000 });
  // Claude：分步点击（移动 → 按下 → 抬起，每步之间等游戏走过两帧）。CI 约 20 帧 / 秒，一次 click 的三个事件可能挤在同一帧里
  const clickHit = async (id) => {
    await ready();
    const h = await page.evaluate((id) => window.__ES.scene.getScene('LevelUp').hits[id], id);
    if (!h || !h.enabled) throw Error('no control ' + id);
    await page.mouse.move(h.x * 405 / 720, h.y * 405 / 720);
    await frames(2);
    await page.mouse.down();
    await frames(2);
    await page.mouse.up();
    await frames(2);
  };
  await clickHit('next');
  const pg = await page.evaluate(() => {
    const s = window.__ES.scene.getScene('LevelUp');
    if (s.fusionPage !== 1 || !s.sheet || s.sheet.kind !== 'list' || !s.sheet.rows.length) throw Error('pagination ' + JSON.stringify({ page: s.fusionPage, sheet: s.sheet && s.sheet.kind }));
    const g = s.choices.find((c) => c.pairs);
    s.openFusions(g, 0);
    const names = new Set(g.pairs.filter((p) => p.kind === 'fusion').map((p) => p.fusion.name));
    return s.sheet.rows.findIndex((r) => names.has(r.name));
  });
  if (pg < 0) throw Error('no fusion row on page 1');
  await clickHit('row' + pg);
  const ins = await page.evaluate(() => { const s = window.__ES.scene.getScene('LevelUp'); return s.sheet && { kind: s.sheet.kind, ok: s.sheet.ok }; });
  if (!ins || ins.kind !== 'inspect' || ins.ok !== '确认融合') throw Error('inspect ' + JSON.stringify(ins));
  const press = () => clickHit('ok');
  await press();
  // Claude：偶发卡在这里，失败时记下当时的状态
  try {
    try {
      await page.waitForFunction(() => window.__ES.scene.isActive('Game'), null, { timeout: 8000 });
    } catch {
      const s1 = await page.evaluate(() => { const s = window.__ES.scene.getScene('LevelUp'); return { picked: s.picked, armed: !!s.armed, detail: !!s.detailOpen, mode: s.mode }; });
      console.error('check-draft: first press missed ' + JSON.stringify(s1));
      await press();
      await page.waitForFunction(() => window.__ES.scene.isActive('Game'), null, { timeout: 20000 });
    }
  } catch (e) {
    const diag = await page.evaluate(() => {
      const sm = window.__ES.scene; const s = sm.getScene('LevelUp'); const gs = sm.getScene('Game');
      return { scenes: sm.getScenes(true).map((x) => x.sys.settings.key), picked: s.picked, fusionPage: s.fusionPage, armed: !!s.armed, sinceOpen: s.time.now - s.openedAt, detailOpen: !!s.detailOpen, mode: s.mode,
        pointer: { x: s.input.activePointer.x, y: s.input.activePointer.y, down: s.input.activePointer.isDown }, over: s.input.hitTestPointer(s.input.activePointer).length,
        layout: s.layout, pending: gs.xp.pending, relicPending: gs.relicPending, gamePaused: gs.sys.isPaused() };
    });
    errors.push('DIAG ' + JSON.stringify(diag));
    throw e;
  }
  await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    if (gs.xp.pending || gs.upgrades.usedSlots() !== 6 ||
        ![...gs.weapons.owned.values()].some(i=>i.fusion)) throw Error('fusion cost');
    gs.scene.pause(); gs.scene.launch('Pause');
  });
  await snap('pause');
  console.log(JSON.stringify({errors}));
  if (errors.length) process.exitCode = 1;
} catch (e) {
  // Claude：异常时也把 errors（含 DIAG）打出来
  errors.push('TEST: ' + String(e.stack || e));
  console.log(JSON.stringify({errors}));
  process.exitCode = 1;
} finally { await browser.close(); }
