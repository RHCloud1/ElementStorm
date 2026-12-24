// T-082（Codex 战斗指导 12-21「突进、守线与主动脱困」）：冲刺免控、蓄力冻结暂停、主动冰 / 主动风终止冲刺、磐心截停，
// 以及同一围堵阵型下 无主动 / 主动冰 / 主动风 / 磐心 的接触损血、脱围耗时、冻结覆盖率；普通冰「再冻间隔」「冻结外推」对照原版。
// 逐帧手动推进（game.loop.sleep + scene.update 33.3 ms），同一种子。
// 用法（CI：tools/test/ci.sh）：node check-breakout.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）；对照数据在 report.scenes / report.ice
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const R = {};

// 新开一局（循环醒着才能切场景），开完让循环睡下、改成手动推进
const fresh = async () => {
  await page.evaluate(() => { const g = window.__ES; g.loop.wake(); const sm = g.scene; for (const k of ['LevelUp', 'GameOver', 'Hud', 'Game', 'ActiveTip']) if (sm.isActive(k) || sm.isPaused(k)) sm.stop(k); sm.start('Menu'); });
  await page.waitForFunction(() => window.__ES.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  await page.evaluate(async () => { const { Energy } = await import('./src/systems/energy.js'); Energy.canStart = () => true; window.__ES.scene.getScene('Menu').startStage(1, true, 'laser'); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run && g.run.time < 1; }, null, { timeout: 20000, polling: 100 });
  await page.evaluate(async () => {
    const { Rng } = await import('./src/core/rng.js');
    const { STATUS } = await import('./src/config/elements.js');
    const { SPECS, ACTIVE_SPECS } = await import('./src/config/specs.js');
    const game = window.__ES;
    game.loop.sleep();
    const gs = game.scene.getScene('Game');
    Rng.seed(8201);
    gs.spawner.update = () => {};
    gs.openLevelUp = () => {};
    gs.openRelic = () => {};
    gs.openActiveTip = () => {};
    gs.xp.add = () => {};
    if (gs.bosses) gs.bosses.schedule = null;
    gs.enemies.releaseAll();
    const p = gs.player;
    p.stats.maxHp = p.hp = 1e8;
    const B = (window.__B = { t: 0, gs, p, STATUS, SPECS, ACTIVE_SPECS, dir: { x: 0, y: 0 } });
    gs.inputCtl.getDirection = () => B.dir;
    B.step = (n = 1) => { for (let i = 0; i < n; i++) { B.t += 1000 / 30; game.scene.update(B.t, 1000 / 30); } };
    B.contact = () => (p.taken ? p.taken.contact : 0);
    B.wolf = (dx, dy) => gs.enemies.spawn('wolf', p.x + dx, p.y + dy, 1e6);
    // 冲刺中：方向朝 (tx, ty)
    B.dash = (e, tx, ty) => { const d = Math.hypot(tx - e.x, ty - e.y) || 1; e.bState = 2; e.bT = 0.45; e.dashing = true; e.dashCut = false; e.dashPX = null; e.bX = (tx - e.x) / d; e.bY = (ty - e.y) / d; };
    B.skill = (id, lv, spec) => { const w = gs.weapons; if (!w.owned.has(id)) w.add(id); const i = w.owned.get(id); i.level = lv; if (spec && spec.active) gs.actives.setMain(id); else if (spec) i.specWith(spec); return i; }; // 主动冰 / 主动风 = 主角按钮（ES-MAIN-01）
  });
};

try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });

  // ---------- 1) 机制单测 ----------
  await fresh();
  R.unit = await page.evaluate(() => {
    const B = window.__B, gs = B.gs, p = B.p, st = gs.combat.status, beh = gs.enemies.behaviors;
    for (const i of gs.weapons.owned.values()) i.update = () => {}; // 起始技能不出手
    const r = {};
    // 冲刺中免控
    const e = B.wolf(300, 0);
    B.step(1);
    B.dash(e, p.x, p.y);
    st.chill(e, 3); st.freeze(e, 2); st.applyFreeze(e, 2);
    r.immune = { chill: e.chill, frozen: e.frozen > 0, knockup: st.knockup(e, 0.5, 0) };
    B.step(1);
    const x1 = e.x;
    e.x += 80; e.kbX = 900; e.slowMul = 0.1; // 外力：吸 / 推 / 减速
    B.step(1);
    r.move = { dx: +(x1 - e.x).toFixed(1), dashing: e.dashing }; // 应约 640 / 30 ≈ 21.3
    while (e.dashing) B.step(1);
    st.chill(e, 3);
    r.after = { frozen: e.frozen > 0 }; // 冲刺结束后新的命中能冻
    // 蓄力时冻结 → 暂停；解冻后接着冲
    const w2 = B.wolf(-300, 0);
    B.step(1);
    w2.bState = 1; w2.bT = 0.3; w2.bX = 1; w2.bY = 0;
    st.freeze(w2, 0.5);
    B.step(6);
    r.windup = { state: w2.bState, bT: +w2.bT.toFixed(3), frozen: w2.frozen > 0 };
    let dashed = false;
    for (let i = 0; i < 40 && !dashed; i++) { B.step(1); dashed = w2.dashing; }
    r.windup.dashedAfter = dashed;
    // 蓄力转冲刺边界：只差 1 毫秒时被冻 → 不出冲刺
    const w3 = B.wolf(0, 300);
    B.step(1);
    w3.bState = 1; w3.bT = 0.001; w3.bX = 0; w3.bY = -1;
    st.freeze(w3, 0.4);
    B.step(1);
    r.edge = { state: w3.bState, dashing: w3.dashing };
    gs.enemies.releaseAll();
    // 主动冰：终止冲刺并冻结、穿行免伤、不续跑；冷却中再按无效
    const ice = B.skill('orbit', 5, B.ACTIVE_SPECS.orbit);
    ice.update = () => {};
    const w4 = B.wolf(200, 0), w5 = B.wolf(-260, 0);
    B.step(1);
    B.dash(w4, p.x, p.y);
    gs.actives.cd = 0;
    r.iceTrigger = gs.actives.trigger();
    r.ice = { dashing: w4.dashing, frozen: w4.frozen > 0, state: w4.bState, harmless: +w4.harmlessT.toFixed(2) };
    B.dash(w5, p.x, p.y);
    r.iceCd = { again: gs.actives.trigger(), dashing: w5.dashing };
    while (w4.frozen > 0) B.step(1);
    r.iceThaw = { state: w4.bState, dashing: w4.dashing, bT: +w4.bT.toFixed(2) };
    gs.enemies.releaseAll();
    // 主动风：终止冲刺并径向推开（站着）
    ice.spec = null;
    const wind = B.skill('tornado', 5, B.ACTIVE_SPECS.tornado);
    wind.update = () => {};
    const w6 = B.wolf(100, 0);
    B.step(1);
    B.dash(w6, p.x, p.y);
    const A = gs.actives;
    A.cd = 0; A.mvX = 0; A.mvY = 0; A.lastX = p.x; A.lastY = p.y;
    r.windTrigger = A.trigger();
    A.update(0.02);
    r.wind = { dashing: w6.dashing, kbX: Math.round(w6.kbX), cut: beh.stats.cut_gale || 0 };
    A.endGale();
    wind.spec = null;
    gs.enemies.releaseAll();
    // 磐心：四个方向同时冲来分别截停；低帧一步跨过圈；走路 / 背着冲 / 首领不拦
    const g = B.skill('guard', 5, B.SPECS.guard);
    g.pulseT = 999;
    B.step(1);
    const g0 = B.contact();
    const ws = [[220, 0], [-220, 0], [0, 220], [0, -220]].map(([dx, dy]) => B.wolf(dx, dy));
    B.step(1);
    for (const w of ws) { B.dash(w, p.x, p.y); w.harmlessT = 0; }
    for (let i = 0; i < 12; i++) B.step(1);
    r.guard = { stops: g.dashStops || 0, stunned: ws.filter((w) => w.stun > 0 || w.kbX || w.kbY).length, minD: Math.round(Math.min(...ws.map((w) => Math.hypot(w.x - p.x, w.y - p.y)))), contact: +(B.contact() - g0).toFixed(1), dashing: ws.filter((w) => w.dashing).length };
    gs.enemies.releaseAll();
    const wx = B.wolf(300, 0);
    B.dash(wx, p.x, p.y);
    const x0 = wx.x, y0 = wx.y;
    wx.x = p.x - 300; // 一帧跨过整个圈
    r.cross = { hit: g.interceptDash(wx, x0, y0), d: Math.round(Math.hypot(wx.x - p.x, wx.y - p.y)), side: Math.sign(wx.x - p.x) };
    const away = B.wolf(50, 0);
    B.dash(away, p.x + 600, p.y);
    const ax = away.x;
    away.x += 20;
    r.away = g.interceptDash(away, ax, away.y);
    const boss = B.wolf(200, 0);
    boss.boss = true;
    B.dash(boss, p.x, p.y);
    const bx = boss.x;
    boss.x -= 150;
    r.boss = g.interceptDash(boss, bx, boss.y);
    boss.boss = false;
    const slime = gs.enemies.spawn('slime', p.x + 130, p.y, 1e6);
    B.step(6);
    r.walker = { stun: slime.stun > 0 };
    return r;
  });
  const U = R.unit;
  A(U.immune.chill === 0 && !U.immune.frozen && U.immune.knockup === false, `冲刺中免疫寒冷 / 冻结 / 击飞 ${JSON.stringify(U.immune)}`);
  A(U.move.dashing && Math.abs(U.move.dx - 21.3) < 2, `冲刺中外力位移被还原、不吃减速 ${JSON.stringify(U.move)}`);
  A(U.after.frozen, '冲刺结束后新的命中能冻');
  A(U.windup.state === 1 && U.windup.bT === 0.3 && U.windup.frozen && U.windup.dashedAfter, `蓄力被冻暂停、解冻后接着冲 ${JSON.stringify(U.windup)}`);
  A(U.edge.state === 1 && !U.edge.dashing, `蓄力转冲刺边界被冻不出冲刺 ${JSON.stringify(U.edge)}`);
  A(U.iceTrigger && !U.ice.dashing && U.ice.frozen && U.ice.state === 0 && U.ice.harmless >= 0.79, `主动冰终止冲刺并冻结、穿行免伤 ${JSON.stringify(U.ice)}`);
  A(U.iceCd.again === false && U.iceCd.dashing, `冷却中再按无效、冲刺照常 ${JSON.stringify(U.iceCd)}`);
  A(U.iceThaw.state === 0 && !U.iceThaw.dashing, `解冻后不续跑旧冲刺 ${JSON.stringify(U.iceThaw)}`);
  A(U.windTrigger && !U.wind.dashing && U.wind.kbX > 0 && U.wind.cut === 1, `主动风终止冲刺并推开 ${JSON.stringify(U.wind)}`);
  A(U.guard.stops === 4 && U.guard.dashing === 0 && U.guard.minD >= 100 && U.guard.contact === 0, `磐心四向同时截停、不扣血 ${JSON.stringify(U.guard)}`);
  A(U.cross.hit && U.cross.side === 1 && Math.abs(U.cross.d - 110) <= 2, `低帧一步跨圈也截在进圈点 ${JSON.stringify(U.cross)}`);
  A(U.away === false && U.boss === false && !U.walker.stun, `背着冲 / 首领 / 走路不拦 ${JSON.stringify({ away: U.away, boss: U.boss, walker: U.walker })}`);

  // ---------- 2) 同一围堵阵型：无主动 / 主动冰 / 主动风 / 磐心，移动 vs 站立 ----------
  const scene = async (variant, move, ice) => {
    await fresh();
    return page.evaluate(({ variant, move, ice }) => {
      const B = window.__B, gs = B.gs, p = B.p, beh = gs.enemies.behaviors;
      window.__STATUS0 = window.__STATUS0 || { refreezeGap: B.STATUS.refreezeGap, freezePush: B.STATUS.freezePush }; // 游戏默认值
      Object.assign(B.STATUS, window.__STATUS0, ice || {});
      // 起始激光 + 这一项对应的技能（无主动 = 只有激光；普通冰对照 = 激光 + 普通冰 Lv5）
      if (variant === 'ice' || variant === 'orbit') B.skill('orbit', 5, variant === 'ice' ? B.ACTIVE_SPECS.orbit : null);
      if (variant === 'wind') B.skill('tornado', 5, B.ACTIVE_SPECS.tornado);
      const g = variant === 'guard' ? B.skill('guard', 5, B.SPECS.guard) : {};
      // 包围：16 只冰狼（半径 260，同时开始蓄力）+ 16 只史莱姆（半径 150）
      const wolves = [];
      for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; wolves.push(B.wolf(Math.cos(a) * 260, Math.sin(a) * 260)); }
      for (let i = 0; i < 16; i++) { const a = (i / 16 + 1 / 32) * Math.PI * 2; gs.enemies.spawn('slime', p.x + Math.cos(a) * 150, p.y + Math.sin(a) * 150, 1e6); }
      B.step(1);
      for (const w of wolves) { const d = Math.hypot(p.x - w.x, p.y - w.y); w.bState = 1; w.bT = 0.6; w.bX = (p.x - w.x) / d; w.bY = (p.y - w.y) / d; }
      const sx = p.x, sy = p.y, c0 = B.contact(), d0 = beh.stats.dashes, cut0 = beh.stats.dashCut || 0;
      B.dir = move ? { x: 1, y: 0 } : { x: 0, y: 0 };
      let frozenFrames = 0, frames = 0, escape = null, hitsAt = [];
      let last = c0;
      for (let f = 0; f < 450; f++) { // 15 秒：主动冰冷却 32 秒，期间冰狼再冲几轮
        if (f === 21 && variant !== 'none' && variant !== 'guard') { gs.actives.cd = 0; gs.actives.trigger(); } // 0.7 秒：冲刺途中按主动
        B.step(1);
        const list = gs.enemies.list.filter((e) => !e.dead);
        frames += list.length;
        frozenFrames += list.filter((e) => e.frozen > 0).length;
        const near = Math.min(...list.map((e) => Math.hypot(e.x - p.x, e.y - p.y) - e.radius));
        if (escape === null && near > 120 && Math.hypot(p.x - sx, p.y - sy) > 300) escape = +((f + 1) / 30).toFixed(2); // 脱围：离开出发点 300 以上、身边 120 内没有怪
        const c = B.contact();
        if (c > last + 1e-6) hitsAt.push(+((f + 1) / 30).toFixed(2));
        last = c;
      }
      B.dir = { x: 0, y: 0 };
      return {
        variant, move, ice: ice || null, contact: Math.round(B.contact() - c0), hits: hitsAt.length, firstHit: hitsAt[0] ?? null, lastHit: hitsAt[hitsAt.length - 1] ?? null,
        escape, travel: Math.round(Math.hypot(p.x - sx, p.y - sy)), freezeCover: +(frozenFrames / Math.max(1, frames)).toFixed(3),
        dashes: beh.stats.dashes - d0, cut: (beh.stats.dashCut || 0) - cut0, guardStops: g.dashStops || 0, refreezeBlocked: gs.combat.status.refreezeBlocked || 0,
      };
    }, { variant, move, ice });
  };
  R.scenes = {};
  for (const v of ['none', 'ice', 'wind', 'guard']) for (const move of [true, false]) R.scenes[`${v}-${move ? 'move' : 'stand'}`] = await scene(v, move);
  const S = R.scenes;
  // 原地站立：主动 / 磐心都不能把 15 秒变成免伤（3 秒之后还要挨打）
  // 主动冰 + 满级冰：原版会把脚下的怪一直锁住（report.ice['ice-orig-stand'] 15 秒 0 损血）；冻结外推 160（现默认）把冻住的怪推出冰锥环，锁被打破
  for (const v of ['none', 'ice', 'wind', 'guard']) A(S[`${v}-stand`].contact > 0 && S[`${v}-stand`].lastHit >= 3, `${v} 原地站立不能长期免伤 ${JSON.stringify(S[`${v}-stand`])}`);
  A(S['ice-move'].cut > 0 && S['wind-move'].cut > 0 && S['guard-move'].guardStops > 0, `主动冰 / 主动风终止冲刺、磐心截停 ${JSON.stringify([S['ice-move'].cut, S['wind-move'].cut, S['guard-move'].guardStops])}`);
  for (const v of ['ice', 'wind', 'guard']) A(S[`${v}-move`].escape !== null, `${v} 持续朝一个方向移动能穿出包围 ${JSON.stringify(S[`${v}-move`])}`);

  // ---------- 3) 普通冰：原版 vs 再冻间隔 vs 冻结外推（只记录，结论写进汇报） ----------
  R.ice = {};
  for (const [k, ice] of [['orig', { refreezeGap: 0, freezePush: 0 }], ['gap0.8', { refreezeGap: 0.8, freezePush: 0 }], ['push160', { refreezeGap: 0, freezePush: 160 }]]) {
    for (const move of [true, false]) R.ice[`${k}-${move ? 'move' : 'stand'}`] = await scene('orbit', move, ice);
  }
  R.ice['ice-orig-stand'] = await scene('ice', false, { refreezeGap: 0, freezePush: 0 }); // 待决项对照：主动冰 + 满级冰，原版 / 再冻间隔
  R.ice['ice-gap0.8-stand'] = await scene('ice', false, { refreezeGap: 0.8, freezePush: 0 });
  A(R.ice['gap0.8-stand'].refreezeBlocked > 0, `再冻间隔真的拦下过再冻 ${JSON.stringify(R.ice['gap0.8-stand'])}`);
  await page.screenshot({ path: `${out}/breakout.png` });
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
