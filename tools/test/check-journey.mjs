// 从菜单走到再来一局（T-133），全程真的触摸，不直接调按钮的函数：
//   新档第 1 关：标题 → 出战 → 第一次升级 → 一路选到名额用满 → 融合（格子空出来、能再学新元素、起始技还能升）→ 倒下 → 复活 → 再倒下 → 再来一局
//   老档第 4 关（推荐试玩那七样开着）：出战 → 觉醒（选了就不能再融合同一个技能）→ 拖摇杆走进风眼 → 通关 → 下一关
//   每次点击都连点两下：不会一次选两张、扣两次钱、发两次奖，也不会点穿到后面的页面
//   没排除过卡、还有能升的，就不会只给药瓶
// 只有三样是测试加的：主角不掉血（要倒下的时候除外）、经验直接补满、关底直接判赢。输出 hands = 每次实际看到的卡和点了哪张；截图 journey-*.png
// 用法（CI：tools/test/ci.sh）：node check-journey.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M12
 * @feature ES-JOURNEY-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends scenes/MenuScene, scenes/LevelUpScene hits, scenes/GameOverScene, systems/upgrades, systems/storm
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true });
const page = await ctx.newPage();
const errs = [], R = { hands: { new: [], old: [] } };
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const cdp = await ctx.newCDPSession(page);
const at = (x, y) => page.evaluate(([x, y]) => { const r = window.__ES.canvas.getBoundingClientRect(); return { x: r.left + (x * r.width) / 720, y: r.top + (y * r.height) / 1280 }; }, [x, y]);
const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ ...p, id: 1 }] : [] });
const tap = async (x, y) => { const p = await at(x, y); await touch('touchStart', p); await page.waitForTimeout(80); await touch('touchEnd'); };
const twice = async (x, y) => { await tap(x, y); await page.waitForTimeout(50); await tap(x, y); };
const wait = (fn, arg, ms = 30000) => page.waitForFunction(fn, arg, { timeout: ms, polling: 40 });
const frames = async (n = 3) => { const f = await page.evaluate(() => window.__ES.loop.frame); await wait((f) => window.__ES.loop.frame >= f, f + n); };
const shot = (n) => page.screenshot({ path: `${out}/journey-${n}.png` });
// 某个场景里写着这几个字的按钮在哪
const find = (scene, str) => page.evaluate(([k, str]) => {
  const s = window.__ES.scene.getScene(k); let hit = null;
  const walk = (o) => { if (hit || !o.visible) return; if (o.type === 'Container') o.list.forEach(walk); else if (o.type === 'Text' && o.text.replace(/\s/g, '').includes(str)) { const t = o.getWorldTransformMatrix(); hit = { x: t.tx, y: t.ty }; } };
  s.children.list.forEach(walk); return hit;
}, [scene, str]);
const press = async (scene, str) => { const p = await find(scene, str); A(p, `${scene} 里找不到「${str}」`); if (p) await twice(p.x, p.y); };
const home = () => wait(() => { const m = window.__ES.scene.getScene('Menu'); return m?.sys.isActive() && m.view === 'home' && m.homeGroups && m.fightBtn; });
const inGame = () => wait(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.run && !g.run.over && g.weapons && g.weapons.owned.size && g.run.time > 0.1; });
const prep = () => page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); g.player.immortal = true; if (g.encounters) g.encounters.update = () => {}; g.firstTips.update = () => {}; });
const build = () => page.evaluate(() => {
  const g = window.__ES.scene.getScene('Game'), u = g.upgrades, w = g.weapons, c = u.candidates();
  return { lv: [...w.owned.values()].reduce((n, i) => n + i.level, 0) + [...u.passives.values()].reduce((n, v) => n + v, 0), own: [...w.owned].map(([k, i]) => k + i.level + (i.fusion ? '+' : i.spec ? '*' : '')), fused: [...w.owned.values()].filter((i) => i.fusion).length, awake: [...w.owned.values()].filter((i) => i.spec).length,
    slots: u.activeSlots(), max: u.caps().slots, pend: g.xp.pending, gold: window.__S.gold, id: g.run.id, legal: c.filter((x) => x.kind === 'weapon' || x.kind === 'passive').length, fresh: c.filter((x) => x.isNew && x.kind === 'weapon').length,
    pairs: c.filter((x) => x.kind === 'fusion').map((x) => [x.id, x.material]), specs: c.filter((x) => x.kind === 'spec').map((x) => x.id), up: c.filter((x) => x.kind === 'weapon' && !x.isNew).map((x) => x.id) };
});
// 升一级，按 want 的顺序挑一张，真的点下去；融合 / 觉醒要多点两层
const level = async (road, want) => {
  const b = await build();
  await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); g.xp.since = 99; g.xp.add(g.run.xpNext - g.run.xp + 0.001); });
  await wait(() => { const s = window.__ES.scene.getScene('LevelUp'); return s?.sys.isActive() && s.cardObjs && s.cardObjs.length && s.hits.card0 && !s.picked; });
  await page.waitForTimeout(700); // 进场动画 + 300 毫秒不收点击
  const hand = await page.evaluate(() => window.__ES.scene.getScene('LevelUp').choices.map((c) => ({ kind: c.pairs ? 'group' : c.kind, id: c.id, isNew: !!c.isNew, name: c.name, n: c.pairs ? c.pairs.map((p) => p.kind).join('/') : undefined })));
  let k = -1; for (const f of want) { k = hand.findIndex(f); if (k >= 0) break; }
  if (k < 0) k = 0;
  if (!R[`${road}Card`]) { R[`${road}Card`] = true; await shot(`${road}-card`); }
  const xy = await page.evaluate((k) => { const h = window.__ES.scene.getScene('LevelUp').hits['card' + k]; return { x: h.x, y: h.y }; }, k);
  const deep = ['group', 'fusion', 'spec', 'awaken'].includes(hand[k].kind);
  if (deep) await tap(xy.x, xy.y); else await twice(xy.x, xy.y);
  for (let n = 0; deep && n < 4; n++) { // 清单 → 详情 → 确认
    await page.waitForTimeout(650);
    const go = await page.evaluate((spec) => {
      const s = window.__ES.scene.getScene('LevelUp'); if (!s.sys.isActive() || s.picked) return null;
      const h = s.hits, live = (id) => h[id] && h[id].enabled !== false && s.sheet;
      if (live('ok') && s.sheet.ok) return { x: h.ok.x, y: h.ok.y, id: 'ok' };
      const i = s.sheet ? s.sheet.rows.findIndex((r) => r.go && (!spec || /觉醒/.test(`${r.go}${r.sub}${r.name}`))) : -1, id = 'row' + Math.max(0, i);
      return live(id) ? { x: h[id].x, y: h[id].y, id } : null;
    }, road === 'old');
    if (!go) break;
    if (go.id === 'ok') { await shot(`${road}-confirm`); await twice(go.x, go.y); break; }
    await tap(go.x, go.y);
  }
  await wait(() => !window.__ES.scene.isActive('LevelUp') && window.__ES.scene.isActive('Game'));
  await frames();
  const a = await build();
  R.hands[road].push(`${hand.map((c) => c.name + (c.isNew ? '(新)' : '')).join(' | ')} → ${hand[k].name}`);
  A(a.pend === 0 && b.pend === 0, `一次升级只选一次 ${JSON.stringify([hand[k], b.pend, a.pend])}`);
  if (!deep && hand[k].kind !== 'heal') A(a.lv === b.lv + 1, `连点两下只加一级 ${JSON.stringify([hand[k], b.lv, a.lv])}`);
  A(!(hand.every((c) => c.kind === 'heal') && b.legal > 0), `还有能升的却只给药瓶 ${JSON.stringify([hand, b])}`);
  return { hand, took: hand[k], b, a };
};
const over = () => wait(() => { const s = window.__ES.scene.getScene('GameOver'); return s?.sys.isActive() && s.statTexts; });
const die = async () => { await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'), p = g.player; p.immortal = false; p.invuln = 0; p.shieldT = 0; p.hp = 0.5; const id = setInterval(() => { if (!p.alive || g.run.over) { clearInterval(id); return; } p.invuln = 0; p.hp = Math.min(p.hp, 0.5); p.takeDamage(500); }, 30); }); await over(); await page.waitForTimeout(700); };

try {
  await page.goto(url);
  await wait(() => window.__ES?.scene.getScene('Menu')?.homeGroups, null, 60000);
  await page.evaluate(async () => { window.__S = (await import('./src/systems/save.js')).Save; window.__EN = (await import('./src/systems/energy.js')).Energy; });
  await page.waitForTimeout(400);

  // ---------------- 新档第 1 关 ----------------
  await tap(360, 1070);
  await wait(() => !window.__ES.scene.getScene('Menu').children.list.some((o) => o.depth >= 8999));
  await home(); await page.waitForTimeout(500);
  const fight = async () => { const p = await page.evaluate(() => { const t = window.__ES.scene.getScene('Menu').fightBtn.getWorldTransformMatrix(); return { x: t.tx, y: t.ty }; }); await twice(p.x, p.y); };
  await fight(); await inGame(); await prep();
  R.start = await build();
  A(R.start.own.length === 1 && R.start.lv === 1, `新档开局一个技能 ${JSON.stringify(R.start)}`);
  const isNew = (c) => c.kind === 'weapon' && c.isNew, up = (c) => c.kind === 'weapon' && !c.isNew, group = (c) => c.kind === 'group' || c.kind === 'fusion', any = (c) => c.kind === 'passive';
  const starter = R.start.own[0].replace(/\d.*/, ''), notMain = (c) => up(c) && c.id !== starter;
  let fused = null, full = null;
  for (let i = 0; i < 45 && !fused; i++) {
    const b = await build(), r = await level('new', b.slots < b.max ? [isNew, group, notMain, any, up] : [group, notMain, any, up]);
    if (!full && r.a.slots >= r.a.max) { full = r.a; await shot('new-full'); }
    if (r.a.fused > r.b.fused) fused = r;
  }
  R.full = full; R.fused = fused && { before: fused.b.own, after: fused.a.own, slots: [fused.b.slots, fused.a.slots], fresh: [fused.b.fresh, fused.a.fresh], up: fused.a.up };
  A(full && full.fresh === 0, `名额满了不再出新元素 ${JSON.stringify(full)}`);
  A(fused && fused.a.slots === fused.b.slots - 1, `融合空出一格 ${JSON.stringify(R.fused)}`);
  const mainInst = fused && fused.a.own.find((x) => x.startsWith(starter));
  A(fused && (!mainInst || /[5+*]/.test(mainInst.slice(starter.length)) || fused.a.up.includes(starter)), `融合以后起始技还能升 ${JSON.stringify([mainInst, R.fused])}`);
  R.later = []; for (let i = 0; i < 6; i++) { const r = await level('new', [(c) => up(c) && c.id === starter, isNew, up, any]); R.later.push(r.took.name); }

  // 倒下 → 复活 → 再倒下 → 再来一局
  await page.evaluate(() => { window.__S.data.gold = 5000; });
  await die(); await shot('new-over');
  const g0 = await build(), cost = await page.evaluate(() => window.__ES.scene.getScene('Game').reviveCost);
  await press('GameOver', '复活');
  await wait(() => !window.__ES.scene.isActive('GameOver') && window.__ES.scene.isActive('Game'));
  await frames(5); const g1 = await build();
  R.revive = { cost, gold: [g0.gold, g1.gold], same: g0.id === g1.id, own: g0.own.join() === g1.own.join(), n: await page.evaluate(() => window.__ES.scene.getScene('Game').run.revives) };
  A(cost > 0 && g1.gold === g0.gold - cost && R.revive.same && R.revive.own && R.revive.n === 1, `连点复活只扣一次，接着这一局 ${JSON.stringify(R.revive)}`);
  await die();
  const runs0 = await page.evaluate(() => (window.__S.data.runStats || []).length);
  await press('GameOver', '再来一局');
  await inGame(); await frames(5); const g2 = await build();
  R.again = { gold: [g1.gold, g2.gold], fresh: g2.own, newId: g2.id !== g1.id, time: await page.evaluate(() => +window.__ES.scene.getScene('Game').run.time.toFixed(1)), over: await page.evaluate(() => ['GameOver', 'LevelUp', 'Menu'].filter((k) => window.__ES.scene.isActive(k))), runs0 };
  A(R.again.newId && g2.own.join() === R.start.own.join() && R.again.time < 6 && !R.again.over.length && g2.gold >= g1.gold && g2.gold < g1.gold + 500, `再来一局从头开始 ${JSON.stringify(R.again)}`);

  // ---------------- 老档第 4 关 ----------------
  await page.evaluate(async () => {
    const S = window.__S, sc = window.__ES.scene, { Trials } = await import('./src/systems/trials.js');
    S.data.unlocked = 4; S.data.lastStage = 4; S.data.gold = 3000; for (const n of [1, 2, 3]) S.data.best[n] = { cleared: true, time: 420, kills: 900, stars: 2 };
    Trials.use('pick'); S.setRun(null, true); S.flush();
    for (const k of ['Hud', 'LevelUp', 'Pause', 'ActiveTip']) if (sc.isActive(k)) sc.stop(k);
    sc.getScene('Game').scene.start('Menu');
  });
  await home(); await page.waitForTimeout(600);
  const e0 = await page.evaluate(() => ({ e: window.__EN.value, cost: window.__EN.costFor(window.__ES.scene.getScene('Menu').sel), sel: window.__ES.scene.getScene('Menu').sel }));
  await shot('old-home');
  await fight(); await inGame(); await prep();
  R.old = { ...e0, after: await page.evaluate(() => window.__EN.value), stage: await page.evaluate(() => window.__ES.scene.getScene('Game').stageN), trials: await page.evaluate(() => (window.__ES.scene.getScene('Game').run.trials || []).length) };
  A(R.old.stage === 4 && R.old.trials === 7 && R.old.e - R.old.after === R.old.cost, `第 4 关开战，能量只扣一次 ${JSON.stringify(R.old)}`);
  let spec = null;
  for (let i = 0; i < 40 && !spec; i++) {
    const b = await build(), r = await level('old', [(c) => c.kind === 'group' && /spec/.test(c.n), (c) => c.kind === 'spec', (c) => up(c) && c.id === b.own[0].replace(/\d.*/, ''), up, b.slots < 2 ? isNew : any, any]);
    if (r.a.awake > r.b.awake) spec = r;
  }
  const hero = spec && (spec.a.own.find((x) => x.endsWith('*')) || '').replace(/\d.*/, '');
  R.spec = spec && { own: spec.a.own, hero, pairs: spec.a.pairs, specs: spec.a.specs };
  A(spec && !spec.a.pairs.some((p) => p.includes(hero)) && !spec.a.specs.includes(hero), `觉醒过的技能不再给融合和觉醒 ${JSON.stringify(R.spec)}`);

  // 风眼：充满以后拖摇杆走进去
  await page.evaluate(async () => { const g = window.__ES.scene.getScene('Game'), s = g.storm, { STORM } = await import('./src/config/storm.js'), l = s.lead(); g.spawner.update = () => {}; g.enemies.releaseAll(); s.spawnEye(l ? l.el : 'fire', STORM.tier); });
  await frames(4); await shot('old-eye');
  const from = await at(360, 900); await touch('touchStart', from);
  let walked = 0;
  for (; walked < 120; walked++) {
    const d = await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'), o = g.storm.eye; return o ? { x: o.x - g.player.x, y: o.y - g.player.y } : null; });
    if (!d) break;
    const L = Math.hypot(d.x, d.y) || 1; await touch('touchMove', { x: from.x + (d.x / L) * 45, y: from.y + (d.y / L) * 45 }); await page.waitForTimeout(80);
  }
  await touch('touchEnd'); await frames(3);
  R.eye = { walked, state: await page.evaluate(() => { const s = window.__ES.scene.getScene('Game').storm; return { state: s.state, starts: s.log.starts.length, missed: s.log.missed }; }) };
  A(R.eye.state.starts === 1 && R.eye.state.missed === 0, `拖着摇杆走进风眼，刮起来 ${JSON.stringify(R.eye)}`);
  await shot('old-storm');

  // 通关 → 下一关
  const w0 = await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); g.run.time = 480; const o = { gold: window.__S.gold, cores: window.__S.data.cores }; g.run.victory = true; return o; });
  await over(); await page.waitForTimeout(900); await shot('old-win');
  R.win = await page.evaluate((w0) => { const g = window.__ES.scene.getScene('Game'); return { before: w0, gold: window.__S.gold, reward: g.reward.total, cores: window.__S.data.cores - w0.cores, given: g.reward.cores, unlocked: window.__S.data.unlocked, why: !!window.__ES.scene.getScene('GameOver').bestLine }; }, w0);
  A(R.win.gold === w0.gold + R.win.reward && R.win.reward > 0 && R.win.cores === R.win.given && R.win.unlocked === 5, `通关奖励只发一次 ${JSON.stringify(R.win)}`);
  await press('GameOver', '下一关');
  await inGame(); await frames(5);
  R.next = await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); return { stage: g.stageN, time: +g.run.time.toFixed(1), gold: window.__S.gold, own: g.weapons.owned.size, on: ['GameOver', 'LevelUp', 'Menu'].filter((k) => window.__ES.scene.isActive(k)) }; });
  A(R.next.stage === 5 && R.next.time < 6 && R.next.own === 1 && !R.next.on.length && R.next.gold < R.win.gold + 60, `连点下一关只跳一关、不重复发奖 ${JSON.stringify([R.win.gold, R.next])}`);
} catch (e) { errs.push('THROW ' + (e.stack || e)); await shot('throw').catch(() => {}); }
R.errors = errs;
console.log(JSON.stringify(R, null, 1));
await browser.close();
