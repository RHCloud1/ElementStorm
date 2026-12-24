// 九个主角按钮（ES-MAIN-01，config/actives.js + systems/main-actives.js）。直接推进逻辑，不依赖机器帧率：
//   每个元素开一局：开局就有按钮、颜色和图标对、按下去进冷却；摆好怪，按一下，看它做没做到自己那件事：
//     光 扫一圈每只一下、远的不碰   暗 张在怪堆里、离主角 240 以上、把怪拉拢、不吃子弹   火 撞不掉血、子弹照疼、怪往外炸
//     水 打湿往外推、首领被连拍 6 下   电 麻住   风 推出去撞在一起受伤   冰 冲刺的也冻住、解冻碎一下
//     毒 一脚踩进去就好几层   土 少挨六成五、挨得越多震得越疼
//   伤害跟着等级和觉醒走；记账单独一行；放到一半读档不续但冷却照算；「重看说明」九个都能打开
// 截图 main-act-<元素>.png（按下后最好看的那一刻）、main-act-tip.png
// 用法（CI：tools/test/ci.sh）：node check-main-actives.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M06
 * @feature ES-MAIN-01.t1
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends config/actives, systems/actives, systems/main-actives, scenes/HudScene, scenes/ActiveTipScene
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
const start = async (id) => {
  await page.evaluate((id) => {
    const sc = window.__ES.scene;
    for (const k of ['Hud', 'Pause', 'ActiveTip', 'LevelUp']) if (sc.isActive(k) || sc.isPaused(k)) sc.stop(k);
    const g = sc.getScene('Game');
    if (g && (sc.isActive('Game') || sc.isPaused('Game'))) g.scene.start('Game', { stage: 3, main: id }); else sc.getScene('Menu').scene.start('Game', { stage: 3, main: id });
  }, id);
  await page.waitForFunction((id) => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.mainWeapon === id && g.actives?.main && g.run.time > 0.05 && g.run.time < 30 && window.__ES.scene.getScene('Hud')?.gs === g; }, id, { timeout: 60000, polling: 50 });
  await page.evaluate(() => {
    const g = window.__ES.scene.getScene('Game'), p = g.player;
    g.scene.pause(); // 只靠 T.go 推进
    g.spawner.update = () => {}; g.bosses.update = () => {}; g.openLevelUp = () => {}; g.openRelic = () => {}; if (g.encounters) g.encounters.update = () => {};
    g.pickups.update = () => {};
    g.inputCtl.getDirection = () => window.T.dir;
    p.stats.maxHp = p.hp = 1e5;
    const own = [...g.weapons.owned.values()];
    window.T = {
      g, p, A: g.actives, dir: { x: 0, y: 0 },
      go: (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) { g.snapT = 1e9; p.invuln = 0; g.step(0, 1000 / 60); } },
      quiet: (on) => { for (const w of own) if (on) w.update = () => {}; else delete w.update; }, // 主角技能停手，只看按钮
      mob: (type, dx, dy, o = {}) => { const e = g.enemies.spawn(type, p.x + dx, p.y + dy, 1e4); if (!o.move) { e.speed = 0; } if (o.boss) e.boss = true; return e; },
      clear: () => { g.enemies.releaseAll(); g.actives.fx = null; g.actives.cd = 0; },
      far: (e) => Math.hypot(e.x - p.x, e.y - p.y),
      lost: (e) => e.maxHp - e.hp,
      ring: (n, r, type = 'slime') => Array.from({ length: n }, (_, i) => window.T.mob(type, Math.cos((i / n) * 6.2832) * r, Math.sin((i / n) * 6.2832) * r)),
    };
    { const h = window.__ES.scene.getScene('Hud'), b = h.banner; if (b && b.setVisible) b.setVisible(false); else if (Array.isArray(b)) b.forEach((x) => x.setVisible(false)); } // 关卡横幅别挡着效果
    window.T.clear();
    window.T.quiet(true);
    window.T.go(0.05);
  });
};
// 按下、走 sec 秒，画一帧，截图
const shot = async (name) => {
  await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); g.scene.resume(); g.__step = g.sys.sceneUpdate; g.sys.sceneUpdate = () => { g.elementArt.update(g); }; }); // 引擎在开局时就把 update 记下来了，换 g.update 没用，画面会接着走
  const f = await page.evaluate(() => window.__ES.loop.frame);
  await page.waitForFunction((f) => window.__ES.loop.frame >= f + 3, f, { timeout: 60000, polling: 30 });
  await page.screenshot({ path: `${out}/main-act-${name}.png` });
  await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); g.sys.sceneUpdate = g.__step; g.scene.pause(); });
};

try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 60000 });
  const list = await page.evaluate(async () => { const { MAIN_ACTIVES } = await import('./src/config/actives.js'); return Object.values(MAIN_ACTIVES).map((c) => ({ id: c.skill, el: c.el, name: c.name, short: c.short, cd: c.act.cd })); });
  A(list.length === 9 && new Set(list.map((c) => c.name)).size === 9, `九个按钮，名字不重 ${list.map((c) => c.name)}`);

  for (const c of list) {
    await start(c.id);
    // ---- 都有的：开局就在、颜色图标对、按下去进冷却、记账、等级和觉醒 ----
    const o = await page.evaluate(async (c) => {
      const { ACTIVE_POWER } = await import('./src/config/actives.js');
      const { SPECS } = await import('./src/config/specs.js');
      const { HUD_ELEMENT_FRAME } = await import('./src/scenes/SkillBar.js');
      const { g, A, go, mob, clear } = window.T, h = window.__ES.scene.getScene('Hud'), w = g.weapons.owned.get(c.id), o = {};
      h.updateActive();
      o.ui = { on: h.actBtn.visible, bg: h.actBg.texture.key, frame: h.actIcon.frame.name === HUD_ELEMENT_FRAME[c.el], missing: h.actBg.texture.key === '__MISSING' };
      o.p1 = A.power();
      w.level = 5; o.p5 = A.power();
      w.spec = SPECS[c.id]; o.pg = A.power(); w.spec = null;
      o.want = [ACTIVE_POWER.lv[0], ACTIVE_POWER.lv[4], ACTIVE_POWER.lv[4] * ACTIVE_POWER.grown];
      // 围一圈怪按下去
      window.T.ring(10, 100); window.T.ring(8, 170, 'beetle'); if (c.el === 'fire') window.T.ring(6, 50); // 火甲要撞上来
      go(0.1);
      o.fired = A.trigger();
      o.again = A.trigger();
      o.cd = A.cd;
      window.T.p.takeDamage(500, 'contact');
      go(5.5);
      o.done = !A.fx;
      const src = [...g.combat.ledger.src.entries()].find(([k]) => k === `主动 · ${c.short}`);
      o.book = src ? Math.round(src[1].eff) : 0;
      o.report = A.formStats();
      h.updateActive();
      o.cooling = h.actBg.texture.key;
      clear();
      return o;
    }, c);
    A(o.ui.on && o.ui.bg === 'hud4-active-' + c.el && o.ui.frame && !o.ui.missing, `${c.name}：开局就有按钮，颜色和图标对 ${JSON.stringify(o.ui)}`);
    A(Math.abs(o.p1 - o.want[0]) + Math.abs(o.p5 - o.want[1]) + Math.abs(o.pg - o.want[2]) < 1e-9, `${c.name}：威力跟着等级和觉醒走 ${[o.p1, o.p5, o.pg]}`);
    A(o.fired === true && o.again === false && Math.abs(o.cd - c.cd) < 0.05, `${c.name}：按一次就进冷却 ${c.cd} 秒，连按没用 ${o.cd}`);
    A(o.done && o.book > 0, `${c.name}：放完会结束，伤害单独记一行 ${o.book}`);
    A(/按了 1 次/.test(o.report), `${c.name}：结算页写按了几次 ${o.report}`);
    A(o.cooling === 'hud4-active-cd', `${c.name}：冷却中换底图 ${o.cooling}`);
    R[c.el] = o;
  }

  // ---- 光：每只一下，远的不碰 ----
  await start('laser');
  R.sweep = await page.evaluate(() => {
    const { A, go, ring, mob, lost, p } = window.T;
    const near = ring(16, 200), far = ring(6, 560); go(0.05);
    const n = new Map(); const h0 = A.hit.bind(A); A.hit = (e, ...a) => { n.set(e.serial, (n.get(e.serial) || 0) + 1); return h0(e, ...a); };
    A.trigger(); go(0.55); const half = near.filter((e) => n.get(e.serial)).length; return { half }; // 只传数字：把怪传出来会把整个游戏一起搬到测试进程里
  }).then(async (r) => { await shot('light'); return { half: r.half, ...(await page.evaluate(() => { const { A, go, g } = window.T; go(1.5); const L = g.enemies.list.filter((e) => !e.dead); const hit = L.filter((e) => e.maxHp > e.hp); return { hit: hit.length, max: Math.max(...hit.map((e) => window.T.far(e))), done: !A.fx, all: L.length }; })) }; });
  A(R.sweep.half > 3 && R.sweep.half < 13 && R.sweep.hit === 16 && R.sweep.max < 480 && R.sweep.done, `扫光：转着扫，一圈 16 只都扫到，远的不碰 ${JSON.stringify(R.sweep)}`);

  // ---- 暗：张在怪堆里、离主角够远、把怪拉拢、不吃子弹、不把怪往脸上拉 ----
  await start('voidorb');
  R.abyss = await page.evaluate(() => {
    const { A, go, mob, g, p } = window.T;
    const L = []; for (let i = 0; i < 24; i++) L.push(mob('slime', 250 + (i % 6) * 40, -100 + ((i / 6) | 0) * 60));
    const face = [0, 1, 2].map((i) => mob('slime', -90, -40 + i * 40)); // 身后的不受影响
    go(0.05);
    const spread = () => { let s = 0; const s0 = A.fx.s; for (const e of L) s += Math.hypot(e.x - s0.x, e.y - s0.y); return s / L.length; };
    const back0 = face.map((e) => window.T.far(e)), near0 = Math.min(...L.map((e) => window.T.far(e)));
    A.trigger(); go(1 / 60);
    const s = A.fx.s, a = spread();
    const shot = { x: s.x, y: s.y - s.R, vx: 0, vy: 120 };
    window.__a = { a, spread, L, face, back0, near0 };
    go(1.1);
    return { at: Math.hypot(s.x - p.x, s.y - p.y), a };
  });
  await shot('void');
  Object.assign(R.abyss, await page.evaluate(() => {
    const { A, go, g } = window.T, w = window.__a, src = A.fx.def;
    const blocks = /block|shot|shatter/i.test(String(src.run) + String(src.start));
    go(1.2); const b = w.spread();
    const back = w.face.map((e) => window.T.far(e)), near = Math.min(...w.L.map((e) => window.T.far(e)));
    go(1.5);
    return { b, blocks, back: Math.max(...back.map((x, i) => Math.abs(x - w.back0[i]))), near0: w.near0, near, done: !A.fx };
  }));
  A(R.abyss.at >= 239 && R.abyss.b < R.abyss.a * 0.6 && !R.abyss.blocks && R.abyss.near > 120 && R.abyss.done, `大黑洞：张在 ${Math.round(R.abyss.at)} 外，怪离中心 ${Math.round(R.abyss.a)} → ${Math.round(R.abyss.b)}，不管子弹，也不往脸上拉 ${JSON.stringify(R.abyss)}`);

  // ---- 火：撞不掉血、子弹照疼、怪往外炸 ----
  await start('flame');
  R.armor = await page.evaluate(() => {
    const { A, go, ring, p, g } = window.T;
    const L = ring(8, 52); go(0.02);
    const hp = () => p.hp;
    p.invuln = 0; const h0 = hp(); p.takeDamage(100, 'contact'); const bare = h0 - hp();
    A.trigger(); go(1 / 60);
    p.invuln = 0; const h1 = hp(); p.takeDamage(100, 'contact'); const touch = h1 - hp();
    p.invuln = 0; const h2 = hp(); p.takeDamage(100, 'shot'); const shot = h2 - hp();
    const d0 = L.map((e) => window.T.far(e)); go(0.35);
    const d1 = L.map((e) => window.T.far(e));
    window.T.ring(10, 80); window.__h = L;
    go(0.1);
    return { bare, touch, shot, burn: L.filter((e) => e.burnTime > 0).length, out: d1.filter((d, i) => d > d0[i] + 6).length, closer: d1.filter((d, i) => d < d0[i] - 4).length };
  });
  await shot('fire');
  for (const [k, sec] of [['fire-solo1', 0.5], ['fire-solo2', 1.3]]) { // 没有怪的时候，看火甲本身
    await page.evaluate((sec) => { const { A, go, clear, g } = window.T; clear(); for (const t of [...g.combat.texts.active]) g.combat.texts.release(t); A.trigger(); go(sec); }, sec);
    await shot(k);
  }
  A(R.armor.bare > 0 && R.armor.touch === 0 && R.armor.shot > 0 && R.armor.burn >= 6 && R.armor.out === 8 && R.armor.closer === 0, `火甲：撞不掉血、子弹照疼、碰到的都点燃并往外炸 ${JSON.stringify(R.armor)}`);

  // ---- 水：朝怪多的一边，打湿往外推，首领被连拍 ----
  await start('nova');
  R.wave = await page.evaluate(() => {
    const { A, go, mob, g } = window.T;
    const L = []; for (let i = 0; i < 18; i++) L.push(mob('slime', 150 + (i % 6) * 45, -90 + ((i / 6) | 0) * 80));
    const back = [mob('slime', -200, 0), mob('slime', -200, 60)], boss = mob('gargoyle', 230, 20, { boss: true });
    go(0.05);
    const n = new Map(), h0 = A.hit.bind(A); A.hit = (e, ...a) => { n.set(e, (n.get(e) || 0) + 1); return h0(e, ...a); };
    const d0 = L.map((e) => window.T.far(e));
    A.trigger(); go(0.3);
    window.__w = { L, back, boss, n, d0 };
    return { side: +Math.cos(A.fx.s.a).toFixed(2) };
  });
  await shot('water');
  Object.assign(R.wave, await page.evaluate(() => { const { A, go } = window.T, w = window.__w; go(2); return { hit: w.L.filter((e) => w.n.get(e) === 1).length, wet: w.L.filter((e) => e.maxHp > e.hp).length, out: w.L.filter((e, i) => window.T.far(e) > w.d0[i] + 8).length, push: Math.round(Math.max(...w.L.map((e, i) => window.T.far(e) - w.d0[i]))), back: w.back.filter((e) => w.n.get(e)).length, boss: w.n.get(w.boss), done: !A.fx }; }));
  A(R.wave.side > 0.8 && R.wave.hit === 18 && R.wave.out === 18 && R.wave.back === 0 && R.wave.boss === 6 && R.wave.done && R.wave.push < 90, `大浪：朝怪多的一边，每只一下往外推一段（最多 ${R.wave.push}），首领 6 下，背后的不碰 ${JSON.stringify(R.wave)}`);

  // ---- 电：麻住 ----
  await start('chain');
  R.storm = await page.evaluate(() => { const { A, go, ring } = window.T; const L = [...ring(14, 180), ...ring(8, 290, 'toad')]; go(0.05); window.__c = L; A.trigger(); go(0.75); return { stun: L.filter((e) => e.stun > 0).length }; });
  await shot('thunder');
  Object.assign(R.storm, await page.evaluate(() => { const { A, go } = window.T; go(1.6); return { hit: window.__c.filter((e) => e.maxHp > e.hp).length, bolts: A.count, done: !A.fx }; }));
  A(R.storm.stun >= 5 && R.storm.hit >= 18 && R.storm.bolts >= 20 && R.storm.done, `天雷：劈中的麻住，基本都劈到 ${JSON.stringify(R.storm)}`);

  // ---- 风：推出去撞在一起受伤；只有一只的时候没得撞 ----
  await start('tornado');
  R.gale = await page.evaluate(() => {
    const { A, go, ring, mob, lost, clear } = window.T;
    const one = mob('slime', 70, 0); go(0.05); A.trigger(); go(2.4);
    const alone = lost(one); clear();
    const a = ring(10, 80), b = ring(14, 165); go(0.05); A.trigger(); go(0.35);
    window.__g = [...a, ...b];
    return { alone, inside: a.filter((e) => window.T.far(e) < 100).length };
  });
  await shot('wind');
  Object.assign(R.gale, await page.evaluate(() => { const { A, go } = window.T; go(2.4); return { hurt: window.__g.filter((e) => e.maxHp > e.hp).length, count: A.count, done: !A.fx }; }));
  A(R.gale.alone === 0 && R.gale.hurt >= 8 && R.gale.inside < 4 && R.gale.done, `破阵：推出去的撞在一起受伤，单独一只不受伤 ${JSON.stringify(R.gale)}`);

  // ---- 冰：冲刺的也冻住，解冻碎一下 ----
  await start('orbit');
  R.frost = await page.evaluate(() => {
    const { A, go, ring, mob, lost, g } = window.T;
    const L = ring(12, 220), wolf = mob('wolf', 260, 40, { move: true }); go(0.05);
    wolf.dashing = wolf.dashing || 0;
    A.trigger(); go(0.4);
    window.__i = { L, wolf };
    return { frozen: L.filter((e) => e.frozen > 0).length, wolf: wolf.frozen > 0, early: L.filter((e) => lost(e) > 0).length };
  });
  await shot('ice');
  Object.assign(R.frost, await page.evaluate(() => { const { A, go, lost } = window.T; go(3.6); return { hurt: window.__i.L.filter((e) => lost(e) > 0).length, still: window.__i.L.filter((e) => e.frozen > 0).length, done: !A.fx }; }));
  A(R.frost.frozen === 12 && R.frost.wolf && R.frost.early === 0 && R.frost.hurt === 12 && R.frost.still === 0 && R.frost.done, `寒潮：全冻住，解冻时各碎一下 ${JSON.stringify(R.frost)}`);

  // ---- 毒：踩进去就好几层，放在地上不跟着走 ----
  await start('trail');
  R.spring = await page.evaluate(() => {
    const { A, go, ring, mob, p } = window.T;
    const L = ring(12, 130), out = ring(5, 420); go(0.05); A.trigger(); const x = A.fx.s.x; go(0.1);
    const s = L.map((e) => e.poison); window.T.dir = { x: 1, y: 0 }; go(0.9); window.T.dir = { x: 0, y: 0 };
    window.__p = { L, out };
    return { stacks: Math.min(...s), out: out.filter((e) => e.poison > 0).length, stay: A.fx.s.x === x && p.x > x + 60 };
  });
  await shot('poison');
  A(R.spring.stacks >= 4 && R.spring.out === 0 && R.spring.stay, `毒泉：一踩进去就 ${R.spring.stacks} 层，留在原地 ${JSON.stringify(R.spring)}`);

  // ---- 土：少挨六成五，挨得越多震得越疼 ----
  await start('guard');
  R.bulwark = await page.evaluate(() => {
    const { A, go, ring, p, lost, clear, g } = window.T;
    const run = (hits) => {
      clear(); const L = ring(10, 150); go(0.05);
      p.invuln = 0; const h0 = p.hp; p.takeDamage(100, 'shot'); const bare = h0 - p.hp;
      A.trigger(); go(0.2);
      let got = 0; for (let i = 0; i < hits; i++) { p.invuln = 0; const h = p.hp; p.takeDamage(10, 'shot'); got += h - p.hp; }
      const before = Math.max(...L.map(lost)); go(3.7);
      return { bare, got, before, boom: Math.round(lost(L[0])), out: L.filter((e) => window.T.far(e) > 160).length, done: !A.fx };
    };
    const a = run(0), b = run(4), c = run(40);
    clear(); ring(10, 130); go(0.05); A.trigger(); go(0.3); p.invuln = 0; p.takeDamage(20, 'shot'); go(0.5);
    return { a, b, c, ratio: +((b.got / 40) / (b.bare / 100)).toFixed(3) };
  });
  await shot('earth');
  A(Math.abs(R.bulwark.ratio - 0.35) < 0.02 && R.bulwark.a.before === 0 && R.bulwark.a.boom > 0 && R.bulwark.b.boom > R.bulwark.a.boom * 1.2 && R.bulwark.c.boom < R.bulwark.a.boom * 3.4 && R.bulwark.a.out === 10 && R.bulwark.a.done, `反震：少挨六成五，挨得多震得疼、有上限 ${JSON.stringify(R.bulwark)}`);

  // ---- 放到一半读档：不续，冷却照算 ----
  R.load = await page.evaluate(async () => {
    const { A, go, g } = window.T, { snapshot, restore } = await import('./src/systems/run-save.js');
    const snap = JSON.parse(JSON.stringify(snapshot(g))), cd = A.cd;
    restore(g, snap);
    return { fx: !!A.fx, cd, back: A.cd, main: A.main && A.main.skill, uses: A.stats.uses };
  });
  A(!R.load.fx && R.load.cd > 5 && Math.abs(R.load.back - R.load.cd) < 0.1 && R.load.main === 'guard', `读档：按钮还在，冷却接着算 ${JSON.stringify(R.load)}`);

  // ---- 说明页 ----
  R.tips = await page.evaluate(async () => {
    const { MAIN_ACTIVES } = await import('./src/config/actives.js');
    const g = window.__ES.scene.getScene('Game'), T = window.__ES.scene.getScene('ActiveTip'), o = [];
    for (const c of Object.values(MAIN_ACTIVES)) {
      g.openActiveTip(c, true);
      for (let i = 0; i < 100 && !(T.sys.isActive() && T.cfg === c); i++) await new Promise((r) => setTimeout(r, 50));
      const texts = T.children.list.filter((x) => x.type === 'Text');
      for (let k = 0; k < 40; k++) T.update(0, 60);
      o.push({ name: c.name, ok: texts.some((t) => t.text === c.name), low: Math.max(...texts.filter((t) => t.text !== '知道了').map((t) => t.getBounds().bottom)) });
      if (c.skill !== 'guard') window.__ES.scene.stop('ActiveTip');
      await new Promise((r) => setTimeout(r, 60));
    }
    return o;
  });
  await page.screenshot({ path: `${out}/main-act-tip.png` });
  A(R.tips.length === 9 && R.tips.every((t) => t.ok && t.low < 1060), `说明页九个都能打开、字不压到按钮 ${JSON.stringify(R.tips.map((t) => [t.name, Math.round(t.low)]))}`);
} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}
console.log(JSON.stringify({ errors: errs, ...R }, null, 1));
await browser.close();
