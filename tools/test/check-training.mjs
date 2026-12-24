// 训练场（ES-TRAIN-01，systems/training.js；负责人 12-24：「加一个训练模式，就是开局就刷大量血厚怪，并且主角无敌没有经验，就用来测试技能效果」）。全程真实点按：
//   1. 主界面右边「训练场」点一下就进，不耗能量、不用确认（有进行中的一局也不动它）；场地 = 主界面选中的那一关
//   2. 一进来就是技能面板，身上没有技能；点组合技 / 元素技能（再点是专精，再点拿掉）/ 等级 / 被动满级 / 暗吸力 / 毒沼叠加 / 火毒规则都生效，「开 打」后开始
//   3. 开局画面里就铺满怪，种类、只数、血量和 config/training.js 一致；死了从屏幕边补满
//   4. 主角被围着打、吃子弹都不掉血；岩盾照样挡；没有经验、金币、道具、升级窗口、首领、精英，也不弹「图鉴新发现」
//   5. 顶上写每秒伤害，和记账对得上
//   6. 暂停页只有「继续」和「退出训练场」；退出后存档一个字都没变，「继续上一局」还在
//   7. 之后开正常的一局：不无敌、照常刷怪掉经验
//   8. 正式版（DEBUG_PANEL 关）：训练场里有「技」按钮，正常局没有
//   R.speed：几种配法打一只要多久、每秒多少伤害（只记录，不判定）
//   截图 training-menu / training-panel / training-spec / training-start / training-fight / training-pause .png
// 用法（CI：tools/test/ci.sh）：node check-training.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M12
 * @feature ES-TRAIN-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends systems/training, config/training, scenes/DebugScene, scenes/HomeView, scenes/PauseScene, scenes/HudScene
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
let page, cdp;
const open = async (release = false) => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(String(e.stack || e)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  if (release) {
    await page.route('**/config/game.js*', async (route) => {
      const res = await route.fetch(), body = await res.text();
      const off = body.replace('DEBUG_PANEL = true', 'DEBUG_PANEL = false');
      if (off === body) errs.push('ASSERT: 没找到 DEBUG_PANEL 开关');
      await route.fulfill({ response: res, body: off });
    });
  }
  cdp = await ctx.newCDPSession(page);
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.homeGroups, null, { timeout: 60000, polling: 100 });
  await page.evaluate(async () => {
    window.__S = (await import('./src/systems/save.js')).Save;
    window.__T = (await import('./src/config/training.js')).TRAINING;
  });
  await tapAt(360, 1070); // 标题「开始游戏」
  await page.waitForFunction(() => !window.__ES.scene.getScene('Menu').children.list.some((o) => o.depth >= 8999), null, { timeout: 30000, polling: 50 });
};
const tapAt = async (x, y) => {
  const p = await page.evaluate(([x, y]) => { const r = window.__ES.canvas.getBoundingClientRect(); return { x: r.left + (x * r.width) / 720, y: r.top + (y * r.height) / 1280 }; }, [x, y]);
  const f = await page.evaluate(() => window.__ES.loop.frame);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...p, id: 1 }] });
  await page.waitForFunction((f) => window.__ES.loop.frame >= f + 2, f, { timeout: 30000, polling: 30 });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await frames(3);
};
// 至少再画 n 帧（测试机忙的时候一帧要几百毫秒，不等固定时间）
const frames = async (n) => { const f = await page.evaluate(() => window.__ES.loop.frame); await page.waitForFunction(([f, n]) => window.__ES.loop.frame >= f + n, [f, n], { timeout: 60000, polling: 30 }); };
const tapOn = async (scene, expr) => {
  const p = await page.evaluate(([k, e]) => { const s = window.__ES.scene.getScene(k); const o = new Function('s', `return ${e}`)(s); const t = o.getWorldTransformMatrix(); return { x: t.tx, y: t.ty }; }, [scene, expr]);
  await tapAt(p.x, p.y);
};
// 技能面板上写着 str 的按钮（组合技前面还有两个元素字，只认名字）
const panelBtn = (str) => tapOn('Debug', `s.layer.list.find((c) => c.list && c.list.some((t) => t.type === 'Text' && (t.text.replace('✓ ', '') === ${JSON.stringify(str)} || t.text.endsWith(${JSON.stringify(' ' + str)}))))`);
const up = (k) => page.waitForFunction((k) => window.__ES.scene.isActive(k), k, { timeout: 60000, polling: 50 });
const home = () => page.waitForFunction(() => { const m = window.__ES.scene.getScene('Menu'); return m.sys.isActive() && m.homeGroups && m.sideBtns; }, null, { timeout: 60000, polling: 50 }).then(() => page.waitForTimeout(500));
const shot = async (n) => { await frames(2); await page.screenshot({ path: `${out}/training-${n}.png` }); };
// 存档（能量的恢复计时在主界面上本来就一直走，不比）
const save = () => page.evaluate(() => { const { at, last, ...energy } = window.__S.data.energy || {}; return JSON.stringify({ ...window.__S.data, energy }); });
// 快进：直接推进逻辑 sec 秒（每步 1/60 秒）
const ff = (sec) => page.evaluate((sec) => { const g = window.__ES.scene.getScene('Game'); for (let i = 0; i < sec * 60 && !g.run.over; i++) g.step(0, 1000 / 60); }, sec);
const look = () => page.evaluate(() => {
  const g = window.__ES.scene.getScene('Game'), p = g.player, h = window.__ES.scene.getScene('Hud'), sc = window.__ES.scene, n = {};
  const list = g.enemies.list.filter((e) => !e.dead);
  for (const e of list) n[e.typeId] = (n[e.typeId] || 0) + 1;
  return { training: !!g.training, trial: g.trial, stage: g.stageN, n, total: list.length, hpMax: [...new Set(list.map((e) => Math.round(e.maxHp)))],
    seen: list.filter((e) => Math.abs(e.x - p.x) < 360 && Math.abs(e.y - p.y) < 640).length, special: list.filter((e) => e.elite || e.boss).length,
    close: list.filter((e) => Math.hypot(e.x - p.x, e.y - p.y) < e.radius + p.radius + 4).length, hp: p.hp, max: p.stats.maxHp, hits: p.taken ? p.taken.hits : 0, alive: p.alive,
    xp: g.run.xp, level: g.run.level, gems: g.xp.pool.active.length, coins: g.coins.pool.active.length, gold: g.run.gold, kills: g.run.kills, pending: g.xp.pending, potions: g.potions.n,
    skills: [...g.weapons.owned.values()].map((i) => [i.id, i.level, i.fusion ? i.fusion.name : null]), bias: g.combat.elementBias, dps: g.training ? g.training.dps : null, text: h.dpsText ? h.dpsText.text : null,
    card: sc.isActive('LevelUp'), paused: sc.isPaused('Game'), stats: { area: p.stats.areaMul, dmg: p.stats.damageMul, cd: p.stats.cooldownMul, multi: p.stats.projectileBonus } };
});

try {
  await open();
  // ---- 存档：打过五关、有钱、有一局打到一半 ----
  await page.evaluate(() => {
    const S = window.__S;
    S.data.unlocked = 6; S.data.lastStage = 5; S.data.gold = 2680; S.data.cores = 34;
    for (const n of [1, 2, 3, 4, 5]) S.data.best[n] = { cleared: true, time: 400, kills: 900, stars: 2 };
    S.flush();
    window.__ES.scene.getScene('Menu').scene.start('Game', { stage: 5, main: 'laser' });
  });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.run && g.run.time > 0.3 && window.__ES.scene.isActive('Hud'); }, null, { timeout: 60000, polling: 60 });
  await page.evaluate(() => window.__ES.scene.getScene('Game').saveAndQuit());
  await home();
  const before = await save();
  const sel = await page.evaluate(() => { const m = window.__ES.scene.getScene('Menu'); return { sel: m.sel, cont: !!m.contBtn, run: !!window.__S.run }; });
  A(sel.cont && sel.run, `准备：主界面有「继续上一局」 ${JSON.stringify(sel)}`);
  await shot('menu');

  // ---- 1. 进训练场 ----
  await tapOn('Menu', 's.sideBtns.training');
  await up('Debug');
  R.enter = await look();
  A(R.enter.training && R.enter.trial && R.enter.stage === Math.min(sel.sel, 6), `点「训练场」直接进，场地是选中的第 ${sel.sel} 关 ${JSON.stringify(R.enter)}`);
  A(R.enter.paused && !R.enter.skills.length, `一进来就是技能面板，身上没有技能 ${JSON.stringify(R.enter.skills)}`);

  R.away = await page.evaluate(async () => { const sc = window.__ES.scene; sc.getScene('Hud').openPause(); await new Promise((r) => setTimeout(r, 200)); return { pause: sc.isActive('Pause'), panel: sc.isActive('Debug'), paused: sc.isPaused('Game') }; });
  A(!R.away.pause && R.away.panel && R.away.paused, `面板开着时切后台不会再叠一层暂停页 ${JSON.stringify(R.away)}`);

  // ---- 2. 技能面板 ----
  await panelBtn('极寒奇点');
  await panelBtn('2');
  await panelBtn(await page.evaluate(async () => (await import('./src/config/weapons.js')).WEAPONS.voidorb.name));
  R.pick = await look();
  A(R.pick.skills.some((s) => s[2] === '极寒奇点') && R.pick.skills.some((s) => s[0] === 'voidorb' && !s[2] && s[1] === 2), `组合技满级 + 元素技能 2 级 ${JSON.stringify(R.pick.skills)}`);
  await panelBtn('5');
  R.lv5 = (await look()).skills;
  A(R.lv5.some((s) => s[0] === 'voidorb' && !s[2] && s[1] === 5), `等级改成 5，已经带着的一起变 ${JSON.stringify(R.lv5)}`);
  await panelBtn('被动满级');
  R.passive = (await look()).stats;
  await shot('panel');
  await panelBtn('被动满级');
  R.plain = (await look()).stats;
  A(R.passive.area > R.pick.stats.area && R.passive.dmg > R.pick.stats.dmg && R.passive.cd < R.pick.stats.cd && R.passive.multi > R.pick.stats.multi, `被动满级真的生效 ${JSON.stringify(R.passive)}`);
  A(JSON.stringify(R.plain) === JSON.stringify(R.pick.stats), `再点一下还原 ${JSON.stringify(R.plain)}`);
  // 暗的吸力规则（ES-PULL-01）：默认引力，点一下换直线，再点回来
  const law = () => page.evaluate(async () => (await import('./src/config/pull.js')).PULL.law);
  R.law = [await law()];
  await panelBtn('暗吸力：引力'); R.law.push(await law());
  await panelBtn('暗吸力：直线'); R.law.push(await law());
  A(R.law.join() === 'gravity,linear,gravity', `暗吸力点一下换一种 ${R.law}`);
  // 毒沼的叠加规则：默认「一团」（只算一团，ES-BAL-13），点一下换原来的「每团」（每团都算），再点回来
  const stack = () => page.evaluate(async () => (await import('./src/config/weapons.js')).WEAPONS.trail.pure.stack);
  R.stack = [await stack()];
  await panelBtn('毒沼：一团'); R.stack.push(await stack());
  await panelBtn('毒沼：每团'); R.stack.push(await stack());
  A(R.stack.join() === 'one,all,one', `毒沼的叠加规则点一下换一种 ${R.stack}`);
  // 火碰上毒（ES-CATA-01）：默认毒爆，点一下换催化，再点回来
  const rule = () => page.evaluate(async () => (await import('./src/config/elements.js')).FIRE_POISON.rule);
  R.rule = [await rule()];
  await panelBtn('火毒：毒爆'); R.rule.push(await rule());
  await panelBtn('火毒：催化'); R.rule.push(await rule());
  A(R.rule.join() === 'burst,cata,burst', `火毒的规则点一下换一种 ${R.rule}`);
  // 元素技能：普通 → 专精 → 主动专精（风、冰才有）→ 拿掉；专精不跟着「等级」变
  const wind = () => page.evaluate(() => { const i = window.__ES.scene.getScene('Game').weapons.owned.get('tornado'); return i ? `${i.level}${i.spec ? i.spec.name : ''}` : '没有'; });
  const windName = await page.evaluate(async () => (await import('./src/config/weapons.js')).WEAPONS.tornado.name);
  await panelBtn(windName); R.cycle = [await wind()];
  await panelBtn(`${windName} Lv5`); R.cycle.push(await wind());
  await panelBtn('2'); R.cycle.push(await wind());
  await panelBtn('专精·长风'); R.cycle.push(await wind());
  await shot('spec');
  await panelBtn('专精·破阵风暴'); R.cycle.push(await wind());
  await panelBtn('5');
  A(R.cycle.join() === '5,5长风,5长风,5破阵风暴,没有', `元素技能点几下的顺序 ${R.cycle}`);
  R.panelOut = await page.evaluate(() => {
    const L = [];
    for (const o of window.__ES.scene.getScene('Debug').layer.list) for (const t of o.list || [o]) if (t.type === 'Text' && t.text) { const b = t.getBounds(); if (b.x < -1 || b.right > 721 || b.bottom > 1281) L.push(t.text); }
    return L;
  });
  A(!R.panelOut.length, `面板文字没有出屏 ${R.panelOut.join(' | ')}`);
  await panelBtn('开 打');
  await page.waitForFunction(() => window.__ES.scene.isActive('Game') && !window.__ES.scene.isActive('Debug'), null, { timeout: 30000, polling: 50 });

  // ---- 3. 开局的怪 ----
  R.start = await look();
  const want = await page.evaluate(() => ({ crowd: Object.fromEntries(window.__T.crowd), hp: window.__T.hp, total: window.__T.crowd.reduce((a, c) => a + c[1], 0) }));
  A(JSON.stringify(R.start.n) === JSON.stringify(want.crowd) || Object.entries(want.crowd).every(([k, v]) => R.start.n[k] === v), `种类和只数和配置一致 ${JSON.stringify(R.start.n)}`);
  A(R.start.total === want.total && R.start.seen >= want.total * 0.9, `开局画面里就有 ${R.start.seen}/${want.total} 只`);
  A(R.start.hpMax.length === 1 && R.start.hpMax[0] === want.hp, `每只都是 ${want.hp} 血 ${R.start.hpMax}`);
  A(R.start.special === 0 && R.start.bias === null, '没有精英 / 首领，元素环境不算');
  await shot('start');

  // ---- 4. 无敌、没有经验 + 5. 每秒伤害 ----
  await page.evaluate(() => window.__ES.scene.getScene('Debug').clearAll()); // 先不带技能，让怪走到身边
  await ff(9);
  R.fight = await look();
  await page.evaluate(async () => { const { PAIRS } = await import('./src/config/fusions.js'); window.__ES.scene.getScene('Debug').togglePair(PAIRS.find((p) => p.name === '极寒奇点')); });
  await ff(6);
  await shot('fight');
  R.toast = await page.evaluate(() => { const h = window.__ES.scene.getScene('Hud'); return { queue: h.discoverQueue.length, text: h.discoverText.text, found: window.__ES.scene.getScene('Game').codex.found.length }; });
  A(!R.toast.queue && !R.toast.text && !R.toast.found, `不弹图鉴新发现 ${JSON.stringify(R.toast)}`);
  A(R.fight.close > 0, `怪已经贴到主角身上 ${R.fight.close}`);
  A(R.fight.alive && R.fight.hp === R.fight.max && R.fight.hits === 0, `围着打 9 秒不掉血 ${R.fight.hp}/${R.fight.max}`);
  R.window = await page.evaluate(() => { const t = window.__ES.scene.getScene('Game').training, m = t.marks; return { shown: t.dps, real: (m[m.length - 1] - m[0]) / window.__T.dpsWindow, n: m.length }; });
  A(R.window.shown > 0 && Math.abs(R.window.shown - R.window.real) < 1, `每秒伤害按最近几秒算 ${JSON.stringify(R.window)}`);
  await frames(2);
  R.text = await page.evaluate(() => window.__ES.scene.getScene('Hud').dpsText.text);
  A(/^每秒伤害 [1-9]\d*$/.test(R.text), `顶上写着每秒伤害 ${R.text}`);
  // 子弹、首领砸地也不掉血；岩盾照样挡掉一次
  R.hit = await page.evaluate(() => {
    const g = window.__ES.scene.getScene('Game'), p = g.player;
    p.invuln = 0;
    const got = ['contact', 'shot', 'skill', 'other'].map((k) => p.takeDamage(9999, k));
    const old = p.absorbHit;
    let used = 0;
    p.absorbHit = () => { used++; return true; };
    p.takeDamage(50, 'contact');
    p.absorbHit = old;
    return { got, used, hp: p.hp, max: p.stats.maxHp };
  });
  A(R.hit.got.every((x) => x === false) && R.hit.hp === R.hit.max && R.hit.used === 1, `各种伤害都不掉血，护甲照样触发 ${JSON.stringify(R.hit)}`);
  // 清场：一次打死一大片 → 没有经验、金币、道具；怪马上补满
  R.killed = await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); const k = g.run.kills; g.clearScreen(); return g.run.kills - k; });
  await ff(1);
  R.after = await look();
  A(R.killed >= 40, `清场打死 ${R.killed} 只`);
  A(R.after.xp === 0 && R.after.level === 1 && !R.after.gems && !R.after.coins && R.after.gold === 0 && !R.after.pending && !R.after.potions && !R.after.card, `没有经验 / 金币 / 升级 ${JSON.stringify(R.after)}`);
  A(R.after.total === want.total && Object.entries(want.crowd).every(([k, v]) => R.after.n[k] === v), `死多少补多少 ${JSON.stringify(R.after.n)}`);
  R.items = await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); g.pickups.dropChest(0, 0); return { items: g.pickups.pool.active.length, elites: g.enemies.list.filter((e) => e.elite).length }; });
  A(!R.items.items && !R.items.elites, `没有道具和精英 ${JSON.stringify(R.items)}`);

  // 几种配法：每秒伤害、第一只多久死（只记录）
  R.speed = await page.evaluate(async () => {
    const { PAIRS } = await import('./src/config/fusions.js');
    const { MAIN_WEAPONS } = await import('./src/config/mains.js');
    const g = window.__ES.scene.getScene('Game'), d = window.__ES.scene.getScene('Debug'), o = {};
    const run = (name, set) => {
      d.clearAll();
      g.enemies.releaseAll();
      g.training.marks = [];
      g.training.markT = 0;
      g.training.fill(true);
      set();
      const k0 = g.run.kills;
      let first = null;
      for (let i = 1; i <= 12 * 60; i++) { g.step(0, 1000 / 60); if (first === null && g.run.kills > k0) first = +(i / 60).toFixed(1); }
      o[name] = `每秒 ${Math.round(g.training.dps)}，12 秒打死 ${g.run.kills - k0}，第一只 ${first ?? '—'} 秒`;
    };
    const lv = (id, k) => () => { d.lv = k; d.toggleSkill(id); };
    const pair = (name) => () => d.togglePair(PAIRS.find((p) => p.name === name));
    run('光 1 级', lv('laser', 1));
    run('光 5 级', lv('laser', 5));
    run('暗 1 级', lv('voidorb', 1));
    run('暗 5 级', lv('voidorb', 5));
    run('火 5 级', lv('flame', 5));
    run('极寒奇点', pair('极寒奇点'));
    run('九个元素满级', () => { for (const m of MAIN_WEAPONS) lv(m.id, 5)(); });
    run('九个满级 + 被动', () => { for (const m of MAIN_WEAPONS) lv(m.id, 5)(); d.togglePassives(); });
    d.togglePassives();
    d.clearAll();
    return o;
  });
  // 五团毒沼叠在一只怪脚下 1.5 秒：叠着算 = 五团各打各的；算一团 = 每 0.5 秒一下
  R.patches = await page.evaluate(async () => {
    const { WEAPONS } = await import('./src/config/weapons.js');
    const g = window.__ES.scene.getScene('Game'), d = window.__ES.scene.getScene('Debug'), o = {};
    for (const rule of ['all', 'one']) {
      WEAPONS.trail.pure.stack = rule;
      g.enemies.releaseAll();
      g.training.fill(true);
      d.toggleSkill('trail');
      g.step(0, 1000 / 60);
      const t = g.weapons.owned.get('trail'), e = g.enemies.list.find((x) => !x.dead);
      let n = 0;
      t.hit = (x) => { if (x === e) n++; };
      for (let i = 0; i < 5; i++) t.drop(e.x, e.y);
      for (let i = 0; i < 90; i++) t.updatePatches(1 / 60);
      o[rule] = n;
      d.clearAll();
    }
    WEAPONS.trail.pure.stack = 'one';
    return o;
  });
  A(R.patches.all >= 15 && R.patches.one >= 3 && R.patches.one <= 4, `五团叠在一起：叠着算 / 算一团 打几下 ${JSON.stringify(R.patches)}`);

  // ---- 6. 暂停、退出 ----
  await page.evaluate(async () => { (await import('./src/config/pull.js')).PULL.law = 'linear'; (await import('./src/config/weapons.js')).WEAPONS.trail.pure.stack = 'all'; (await import('./src/config/elements.js')).FIRE_POISON.rule = 'cata'; }); // 三个规则都换掉再退出：正式打不受影响
  await tapOn('Hud', 's.pauseBtn');
  await up('Pause');
  R.pause = await page.evaluate(() => { const p = window.__ES.scene.getScene('Pause'); return { leave: !!p.leaveBtn && p.leaveBtn.active, save: !!(p.saveBtn && p.saveBtn.active), drop: !!(p.abandonBtn && p.abandonBtn.active), where: p.children.list.filter((o) => o.type === 'Text').map((o) => o.text)[0] }; });
  A(R.pause.leave && !R.pause.save && !R.pause.drop && R.pause.where.startsWith('训练场'), `暂停页只有继续和退出 ${JSON.stringify(R.pause)}`);
  await shot('pause');
  await tapOn('Pause', 's.leaveBtn');
  await home();
  R.back = await page.evaluate(() => { const m = window.__ES.scene.getScene('Menu'); return { sel: m.sel, cont: !!m.contBtn, over: window.__ES.scene.isActive('GameOver') }; });
  const after = await save();
  if (after !== before) { const a = JSON.parse(before), b = JSON.parse(after); R.diff = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).map((k) => [k, JSON.stringify(a[k])?.slice(0, 120), JSON.stringify(b[k])?.slice(0, 120)]); }
  A(after === before, `存档没有变 ${JSON.stringify(R.diff)}`);
  R.lawBack = [await law(), await stack(), await rule()];
  A(R.lawBack.join() === 'gravity,one,burst', `退出训练场，暗的吸力、毒沼的叠加、火毒的规则换回来 ${R.lawBack}`);
  A(R.back.cont && !R.back.over, `「继续上一局」还在，没有结算页 ${JSON.stringify(R.back)}`);

  // ---- 7. 正常的一局不受影响 ----
  await page.evaluate(() => window.__ES.scene.getScene('Menu').startStage(5, true));
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.run && !g.trial && g.run.time > 0.2 && window.__ES.scene.isActive('Hud'); }, null, { timeout: 60000, polling: 60 });
  R.normal = await page.evaluate(() => {
    const g = window.__ES.scene.getScene('Game'), p = g.player, h = window.__ES.scene.getScene('Hud');
    p.invuln = 0;
    const hurt = p.takeDamage(5, 'other');
    const e = g.enemies.spawn('slime', p.x + 300, p.y, 1);
    g.combat.kill(e);
    return { training: !!g.training, hurt, down: p.stats.maxHp - p.hp, gems: g.xp.pool.active.length, xpBar: h.xpTrack.alpha, dps: !!(h.dpsText && h.dpsText.active), skills: g.weapons.owned.size, bias: !!g.combat.elementBias };
  });
  A(!R.normal.training && R.normal.hurt && R.normal.down > 0 && R.normal.gems > 0 && R.normal.xpBar === 1 && !R.normal.dps && R.normal.skills === 1 && R.normal.bias, `正常局照旧 ${JSON.stringify(R.normal)}`);
  await page.context().close();

  // ---- 8. 正式版 ----
  await open(true);
  await tapOn('Menu', 's.sideBtns.training');
  await up('Debug');
  R.release = await page.evaluate(() => { const h = window.__ES.scene.getScene('Hud'); return { btn: !!(h.debugBtn && h.debugBtn.active) }; });
  A(R.release.btn, '正式版：训练场里有「技」按钮（新档也能进）');
  await page.evaluate(() => { const sc = window.__ES.scene; sc.getScene('Debug').scene.stop(); sc.getScene('Hud').scene.stop(); sc.getScene('Hud').debugBtn = null; sc.getScene('Game').scene.start('Game', { stage: 1, main: 'laser' }); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.run && !g.trial && g.run.time > 0.1 && window.__ES.scene.isActive('Hud'); }, null, { timeout: 60000, polling: 60 });
  R.releaseNormal = await page.evaluate(() => { const h = window.__ES.scene.getScene('Hud'); return !!(h.debugBtn && h.debugBtn.active); });
  A(!R.releaseNormal, '正式版：正常局没有「技」按钮');
} catch (e) {
  errs.push(String(e.stack || e));
}
console.log(JSON.stringify({ errors: errs, ...R }, null, 1));
await browser.close();
