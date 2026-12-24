// T-081 升级选卡（docs/art/hud-v7/README.md 验收 1 / 3）：真实触控（CDP，360×640 触屏）走一遍各场景，截图 + 录像给 Codex 对照。
//   普通：三张卡高 114（×2）、标签、底栏「更多 / 换一批 2 / 跳过 +2金」、技能摘要展开、轻点一次生效；
//   融合 / 专精：分组 → 方向清单 → 详情（材料、腾出的格子 / 主动、名额）→ 返回逐层回到原手牌不扣次数；屏蔽此配方 → 补位 → 撤销；确认融合生效；
//   觉醒：两个方向 → 详情（二觉预告）→ 安卓返回键逐层返回 → 确认后锁定路线；
//   单卡：居中、只留跳过、训练场跳过不写金币；窄选：只两张；
//   下次保留 → 换一批保留锁定卡、撤销窗口结束 → 次数耗尽「换一批」禁用 → 快照续局次数 / 锁定还在。
// 用法（CI：tools/test/ci.sh）：node check-select-ui.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）；截图 select-*.png、录像 *.webm
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, recordVideo: { dir: out, size: { width: 360, height: 640 } } });
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const R = {};
const touch = async (type, p) => { await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: p.x, y: p.y, id: 1 }] }); await page.waitForTimeout(60); };
const tap = async (p) => { await touch('touchStart', p); await touch('touchEnd', p); };
const toPage = (g) => page.evaluate((g) => { const r = window.__ES.canvas.getBoundingClientRect(); const s = window.__ES.scale; return { x: r.left + g.x * r.width / s.gameSize.width, y: r.top + g.y * r.height / s.gameSize.height }; }, g);
// 过了防误触延迟、卡片也淡入完了才点（检查机一帧几百毫秒时，动画会落后于计时，全透明的卡点不到）
const ready = () => page.waitForFunction(() => { const s = window.__ES.scene.getScene('LevelUp'); return s && s.sys.isActive() && s.time.now - s.openedAt > 480 && s.cardObjs.every((o) => !o.active || o.alpha > 0.9); }, null, { timeout: 25000, polling: 50 });
const tapId = async (id) => {
  await ready();
  const h = await page.evaluate((id) => window.__ES.scene.getScene('LevelUp').hits[id] || null, id);
  if (!h || !h.enabled) throw Error('no control ' + id + ' ' + JSON.stringify(h));
  await tap(await toPage(h));
};
const shot = async (name) => { await page.waitForTimeout(450); await page.screenshot({ path: `${out}/select-${name}.png` }); };
const ui = () => page.evaluate(() => {
  const s = window.__ES.scene.getScene('LevelUp'), gs = window.__ES.scene.getScene('Game'), u = gs.upgrades;
  const on = !!(s && s.sys.isActive());
  return {
    open: on, sheet: on && s.sheet ? { kind: s.sheet.kind, title: s.sheet.title, desc: s.sheet.desc, rows: s.sheet.rows.map((r) => r.name), ok: s.sheet.ok, after: s.sheet.after, minors: s.sheet.minors } : null,
    cards: on ? s.layout.map((l) => ({ name: l.name, tag: l.tagText, h: l.card.h, icon: l.icon })) : null,
    hand: on ? s.choices.map((c) => (c.pairs ? 'pairs:' + c.pairs.map((p) => (p.fusion ? p.fusion.key : p.kind + ':' + p.id)).join('|') : `${c.kind}:${c.id}`)) : null,
    foot: on && s.footButtons ? Object.fromEntries(Object.entries(s.footButtons).map(([k, v]) => [k, { label: v.label, on: v.enabled }])) : null,
    note: on ? s.subtitle.text : '', undo: on ? !!s.undoState : null,
    pending: gs.xp.pending, tools: { ...u.tools }, banned: [...u.banned], blocked: [...u.blockedPairs], lockKey: u.lockKey, gold: gs.run.gold,
  };
});
const waitClosed = () => page.waitForFunction(() => !window.__ES.scene.getScene('LevelUp')?.sys.isActive(), null, { timeout: 25000, polling: 50 }).then(() => true, () => false);
// 新开一局：laser 起手；lv = { id: 等级 }；trial = 训练场
const fresh = async (lv, trial = false) => {
  await page.evaluate(() => { const sm = window.__ES.scene; for (const k of ['LevelUp', 'GameOver', 'Hud', 'Game']) if (sm.isActive(k) || sm.isPaused(k)) sm.stop(k); sm.start('Menu'); });
  await page.waitForFunction(() => window.__ES.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  await page.evaluate((trial) => { const m = window.__ES.scene.getScene('Menu'); if (trial) m.scene.start('Game', { stage: 1, main: 'laser', trial: true }); else m.startStage(1, true, 'laser'); }, trial);
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run && g.run.time < 1; }, null, { timeout: 20000, polling: 100 });
  await page.evaluate((lv) => {
    const gs = window.__ES.scene.getScene('Game'), w = gs.weapons;
    gs.spawner.update = () => {};
    gs.player.takeDamage = () => false;
    gs.xp.add = () => {};
    for (const [id, n] of Object.entries(lv)) while (w.levelOf(id) < n) w.add(id);
  }, lv);
};
// 打开升级：pick = 手牌生成函数源码（u = upgrades，c = candidates），null = 正式抽卡
const open = async (pick) => {
  await page.evaluate((pick) => {
    const gs = window.__ES.scene.getScene('Game'), u = gs.upgrades;
    if (pick) {
      const real = u.choices.bind(u);
      u.choices = () => { u.choices = real; const c = u.candidates(); return new Function('u', 'c', 'return ' + pick)(u, c).filter(Boolean); };
    }
    gs.xp.pending = 1;
  }, pick);
  await page.waitForFunction(() => { const s = window.__ES.scene.getScene('LevelUp'); return s && s.sys.isActive() && s.layout && s.layout.length; }, null, { timeout: 25000, polling: 50 });
  await ready();
};
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  await page.evaluate(async () => { const { Energy } = await import('./src/systems/energy.js'); Energy.canStart = () => true; });

  // A) 普通升级
  await fresh({ laser: 3, flame: 3, voidorb: 2 });
  await open(`[c.find((x) => x.kind === 'weapon' && x.id === 'flame'), c.find((x) => x.kind === 'weapon' && x.id === 'orbit'), c.find((x) => x.kind === 'passive' && x.id === 'power')]`);
  await shot('normal-360x640');
  R.normal = await ui();
  await tapId('load');
  R.normal.load = (await ui()).sheet;
  await shot('load');
  await tapId('back');
  R.normal.back = (await ui()).sheet;
  await tapId('card0');
  R.normal.log = await page.evaluate(() => window.__ES.scene.getScene('LevelUp').inputLog.slice(-8));
  R.normal.closed = await waitClosed();
  R.normal.after = await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); return { flame: gs.weapons.levelOf('flame'), pending: gs.xp.pending }; });
  const N = R.normal;
  A(N.cards.length === 3 && N.cards.every((c) => c.h === 228) && N.cards.map((c) => c.tag).join() === 'Lv.3 → 4,新技能 · 占 1 格,新被动', `普通三张：卡高、标签 ${JSON.stringify(N.cards)}`);
  A(N.foot && N.foot.more.label === '更多' && N.foot.roll.label === '换一批　2' && N.foot.skip.label === '跳过 +2金' && N.foot.more.on && N.foot.roll.on, `底栏 ${JSON.stringify(N.foot)}`);
  A(N.load && N.load.kind === 'load' && N.load.rows.length === 3 && N.load.after.some((t) => /在场 2\/4/.test(t)) && N.back === null, `技能摘要展开 / 返回 ${JSON.stringify(N.load)}`);
  A(N.closed && N.after.flame === 4 && N.after.pending === 0, `轻点一次生效 ${JSON.stringify(N.after)}`);

  // B) 融合与觉醒
  await fresh({ laser: 3, flame: 5, tornado: 5, voidorb: 3 });
  const handB = `[u.groupFusion(c.filter((x) => ['spec', 'fusion', 'triad'].includes(x.kind))), c.find((x) => x.kind === 'weapon' && x.id === 'voidorb'), c.find((x) => x.kind === 'passive' && x.id === 'power')]`;
  await open(handB);
  await shot('entry');
  R.fus = { s0: await ui() };
  await tapId('card0');
  R.fus.list = (await ui()).sheet;
  await shot('list');
  const fRow = R.fus.list.rows.indexOf('火焰旋风');
  await tapId('row' + fRow);
  R.fus.inspect = (await ui()).sheet;
  await shot('inspect');
  await tapId('back');
  R.fus.back1 = (await ui()).sheet;
  const aRow = await page.evaluate(() => { const s = window.__ES.scene.getScene('LevelUp'); const g = s.choices.find((c) => c.pairs); const a = g.pairs.find((p) => p.kind === 'spec' && p.spec.key === 'flame'); return a ? s.sheet.rows.map((r) => r.name).indexOf(a.spec.name) : -1; });
  if (aRow >= 0) {
    await tapId('row' + aRow);
    R.fus.spec = (await ui()).sheet;
    await shot('spec');
    await tapId('back');
  }
  await tapId('back');
  R.fus.back2 = await ui();
  A(R.fus.list && R.fus.list.kind === 'list' && R.fus.list.rows.length >= 3 && fRow >= 0, `方向清单 ${JSON.stringify(R.fus.list)}`);
  A(R.fus.inspect && R.fus.inspect.kind === 'inspect' && /腾出 1 格/.test(R.fus.inspect.desc) && R.fus.inspect.ok === '确认融合' && R.fus.inspect.minors.some((m) => m.includes('本局屏蔽此配方')), `融合详情 ${JSON.stringify(R.fus.inspect)}`);
  A(aRow >= 0 && R.fus.spec && /觉醒名额/.test(R.fus.spec.desc) && R.fus.spec.after.some((t) => /两种里选一种/.test(t)) && R.fus.spec.ok === '确认觉醒', `觉醒详情 ${JSON.stringify(R.fus.spec)}`);
  A(R.fus.back1 && R.fus.back1.kind === 'list' && R.fus.back2.sheet === null && R.fus.back2.hand.join() === R.fus.s0.hand.join() && JSON.stringify(R.fus.back2.tools) === JSON.stringify(R.fus.s0.tools) && R.fus.back2.pending === 1, `逐层返回原手牌、不扣次数 ${JSON.stringify(R.fus.back2)}`);
  // 屏蔽此配方 → 补位 → 撤销
  await tapId('card0');
  await tapId('row' + fRow);
  await tapId('block');
  R.fus.blocked = await ui();
  await shot('blocked');
  await tapId('undo');
  R.fus.unblocked = await ui();
  A(R.fus.blocked.sheet === null && R.fus.blocked.blocked.includes('fire+wind') && !R.fus.blocked.hand.join().includes('fire+wind') && R.fus.blocked.undo && /本局已屏蔽/.test(R.fus.blocked.note), `屏蔽此配方：补位、可撤销 ${JSON.stringify(R.fus.blocked)}`);
  A(R.fus.unblocked.blocked.length === 0 && R.fus.unblocked.hand.join() === R.fus.s0.hand.join() && !R.fus.unblocked.undo, `撤销屏蔽 ${JSON.stringify(R.fus.unblocked)}`);
  // 确认融合
  await tapId('card0');
  await tapId('row' + fRow);
  await tapId('ok');
  R.fus.closed = await waitClosed();
  R.fus.after = await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); return { fused: [...gs.weapons.owned.values()].some((i) => i.fusion && i.fusion.key === 'fire+wind'), pending: gs.xp.pending }; });
  A(R.fus.closed && R.fus.after.fused && R.fus.after.pending === 0, `确认融合生效 ${JSON.stringify(R.fus.after)}`);

  // C) 更新前开的局（run.rules = 1，ES-MAIN-01）：起始技能的两档觉醒
  await fresh({ laser: 5, flame: 3, voidorb: 2 });
  await page.evaluate(() => window.__ES.scene.getScene('Game').setRules(1));
  await open(`[c.find((x) => x.kind === 'awaken'), c.find((x) => x.kind === 'weapon' && x.id === 'orbit'), c.find((x) => x.kind === 'passive' && x.id === 'power')]`);
  R.aw = { s0: await ui() };
  await tapId('card0');
  R.aw.routes = (await ui()).sheet;
  if (!R.aw.routes) {
    R.aw.diag = await page.evaluate(() => {
      const sm = window.__ES.scene, s = sm.getScene('LevelUp'), h = s.hits.card0;
      const p = s.input.activePointer;
      return { scenes: sm.getScenes(true).map((x) => x.sys.settings.key), picked: s.picked, pressed: s.pressed, jam: s.jam, since: s.time.now - s.openedAt, hand: s.choices.map((c) => c.kind + ':' + c.id + ':' + (c.routes ? c.routes.length : '-')),
        h, ptr: { x: p.x, y: p.y, down: p.isDown, id: p.id }, log: s.inputLog, over: s.input.hitTestPointer(p).map((o) => o.type), pending: sm.getScene('Game').xp.pending };
    });
  }
  await shot('route-list');
  await tapId('row0');
  R.aw.inspect = (await ui()).sheet;
  await shot('route');
  await page.evaluate(() => window.__esBack());
  R.aw.back1 = (await ui()).sheet;
  await page.evaluate(() => window.__esBack());
  R.aw.back2 = await ui();
  await tapId('card0');
  await tapId('row1');
  await tapId('ok');
  R.aw.closed = await waitClosed();
  R.aw.after = await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); const i = gs.weapons.owned.get('laser'); return { awaken: i.awaken, route: i.route, pending: gs.xp.pending }; });
  A(R.aw.routes && R.aw.routes.kind === 'routes' && R.aw.routes.rows.length === 2, `觉醒两个方向 ${JSON.stringify(R.aw.routes)}`);
  A(R.aw.inspect && R.aw.inspect.ok === '确认觉醒' && R.aw.inspect.after.some((t) => t.startsWith('二觉')), `觉醒详情：二觉预告 ${JSON.stringify(R.aw.inspect)}`);
  A(R.aw.back1 && R.aw.back1.kind === 'routes' && R.aw.back2.sheet === null && R.aw.back2.pending === 1, `返回键逐层返回 ${JSON.stringify([R.aw.back1, R.aw.back2.sheet])}`);
  A(R.aw.closed && R.aw.after.awaken === 1 && R.aw.after.route && R.aw.after.pending === 0, `确认觉醒锁定路线 ${JSON.stringify(R.aw.after)}`);

  // D) 单卡（训练场：跳过不写金币）
  await fresh({ laser: 3, voidorb: 3 }, true);
  await open(`[c.find((x) => x.kind === 'weapon' && x.id === 'voidorb')]`);
  await shot('solo');
  R.solo = await ui();
  await tapId('skip');
  R.solo.closed = await waitClosed();
  R.solo.after = await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); return { lv: gs.weapons.levelOf('voidorb'), pending: gs.xp.pending, gold: gs.run.gold }; });
  A(R.solo.cards.length === 1 && R.solo.cards[0].h === 292 && Object.keys(R.solo.foot).join() === 'skip' && R.solo.foot.skip.label === '跳过' && /只有一项/.test(R.solo.note), `单卡：居中、只留跳过、训练场不写金币 ${JSON.stringify(R.solo)}`);
  A(R.solo.closed && R.solo.after.lv === 3 && R.solo.after.pending === 0 && R.solo.after.gold === R.solo.gold, `训练场跳过 ${JSON.stringify(R.solo.after)}`);

  // E) 窄选：两张
  await fresh({ laser: 3, flame: 2 });
  await page.evaluate(() => { window.__ES.scene.getScene('Game').upgrades.choiceCount = 2; });
  await open(null);
  await shot('narrow');
  R.narrow = await ui();
  A(R.narrow.cards.length === 2, `窄选只显示两张 ${JSON.stringify(R.narrow.cards)}`);
  await page.evaluate(() => window.__ES.scene.getScene('LevelUp').onPick({ kind: 'skip', id: 'skip' }));
  await waitClosed();

  // F) 下次保留 → 换一批（保留锁定卡）→ 次数耗尽禁用 → 续局
  await fresh({ laser: 3, flame: 2, voidorb: 2 });
  await open(`[c.find((x) => x.kind === 'weapon' && x.id === 'flame'), c.find((x) => x.kind === 'passive' && x.id === 'power'), c.find((x) => x.kind === 'weapon' && x.id === 'orbit')]`);
  R.lock = { s0: await ui() };
  await tapId('more');
  await tapId('row1'); // 被动
  await tapId('row0'); // 下次保留
  R.lock.locked = await ui();
  await tapId('roll');
  R.lock.roll1 = await ui();
  await tapId('roll');
  R.lock.roll2 = await ui();
  await shot('roll-empty');
  A(R.lock.locked.lockKey === 'passive:power' && R.lock.locked.tools.lock === R.lock.s0.tools.lock - 1 && R.lock.locked.undo && /已保留/.test(R.lock.locked.note), `下次保留 ${JSON.stringify(R.lock.locked)}`);
  A(R.lock.roll1.hand.includes('passive:power') && !R.lock.roll1.undo && R.lock.roll1.tools.refresh === 1 && R.lock.roll2.hand.includes('passive:power') && R.lock.roll2.tools.refresh === 0 && !R.lock.roll2.foot.roll.on && R.lock.roll2.foot.roll.label === '换一批　0', `换一批保留锁定卡、结束撤销、耗尽禁用 ${JSON.stringify([R.lock.roll1, R.lock.roll2.foot])}`);
  // 续局：快照 → 重开 → 次数 / 锁定还在
  R.lock.snap = await page.evaluate(async () => {
    const { snapshot } = await import('./src/systems/run-save.js');
    window.__snap = JSON.parse(JSON.stringify(snapshot(window.__ES.scene.getScene('Game'))));
    return window.__snap.draft;
  });
  await page.evaluate(() => { const sm = window.__ES.scene; for (const k of ['LevelUp', 'Hud', 'Game']) if (sm.isActive(k) || sm.isPaused(k)) sm.stop(k); sm.start('Game', { resume: window.__snap }); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.upgrades && g.resumeSnap; }, null, { timeout: 20000, polling: 100 });
  R.lock.resumed = await page.evaluate(() => { const u = window.__ES.scene.getScene('Game').upgrades; return { tools: { ...u.tools }, lockKey: u.lockKey }; });
  A(R.lock.resumed.tools.refresh === 0 && R.lock.resumed.tools.lock === R.lock.s0.tools.lock - 1 && R.lock.resumed.lockKey === 'passive:power', `续局保留次数 / 锁定 ${JSON.stringify(R.lock.resumed)}`);

  // G) 长屏截图（360×800）：普通 + 方向清单
  await page.setViewportSize({ width: 360, height: 800 });
  await fresh({ laser: 3, flame: 5, tornado: 5, voidorb: 3 });
  await open(handB);
  await shot('normal-360x800');
  await tapId('card0');
  await shot('list-360x800');
  R.long = await page.evaluate(() => { const s = window.__ES.scene.getScene('LevelUp'); return { top: s.sheet.top, cards: s.layout.map((l) => l.card) }; });
  A(R.long.cards.every((c) => c.y >= 0 && c.y + c.h <= 1280), `长屏卡片在屏幕内 ${JSON.stringify(R.long)}`);
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}
await ctx.close(); // 录像写盘（outDir/*.webm）
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
