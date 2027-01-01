// 秘境连着选卡不漏级、不越攒越多（T-182，ES-PACE-01.c）：同一条经验，开关开着和关着每一秒的等级都一样；已选 + 待选对得上；别的弹窗、暂停不会让升级一直等下去；倒计时临界、同帧多级、首领前、融合和放逐以后重新算卡、死亡结算
// 选到一半退出续局在 check-realm-drop。用法（CI：tools/test/ci.sh）：node check-chain.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M05
 * @feature ES-PACE-01.c
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends systems/xp.js, scenes/GameScene.js, systems/upgrades.js, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
const begin = async (on) => { await S.start(on ? ['realm', 'chain'] : ['realm'], { main: 'laser', realm: 'tide', seed: 9 }); await page.evaluate(() => { window.T.still(); window.T.g.storm.choose = () => { window.T.g.storm.due = false; }; }); };
// 照同一条经验打 sec 秒：每 0.5 秒给一份，第 90 秒一下子给够好几级。popup：每隔几秒冒一次别的弹窗（遗物、事件、领域、暂停都会走到 resume 这一步）
const feed = (o) => page.evaluate(({ sec, popup = 0, near = false }) => {
  const { T } = window, { g, p, u } = T, X = g.xp, out = { lv: [], picked: 0, pops: 0, worst: 0, max: 0, bad: 0, boss: null }; let from = null, t = 0; g.xp.drop = () => {}; // 新学的技能会打死怪，掉的经验不算，只看喂进去的这一条
  g.openLevelUp = () => {
    const n = X.batch ? X.pending : 1; out.pops++;
    for (let i = 0; i < n && X.pending > 0; i++) { const c = u.choices(3).find((x) => x.kind === 'weapon' || x.kind === 'passive') || { kind: 'heal', id: 'heal' }; if (c.kind !== 'heal') u.apply(c); X.pending--; out.picked++; p.stats.xpMul = 1; }
    g.sys.events.emit('resume');
  };
  const mob = near ? T.mob(70, 0) : null;
  for (let i = 0; i < sec * 30; i++) {
    t = i / 30; if (i % 15 === 0) X.add(6 + t * 0.9); if (i === 90 * 30) X.add(900);
    if (popup && i % Math.round(popup * 30) === 0) g.sys.events.emit('resume');
    if (mob) mob.setPosition(p.x + 70, p.y);
    g.snapT = 1e9; p.hp = p.stats.maxHp; g.step(0, 1000 / 30);
    if (X.pending > 0) { from ??= t; out.worst = Math.max(out.worst, +(t - from).toFixed(2)); } else from = null;
    out.max = Math.max(out.max, X.pending); if (g.run.level - 1 !== out.picked + X.pending) out.bad++;
    if (i % 30 === 0) out.lv.push(g.run.level); if (i === 150 * 30) out.boss = X.pending;
  }
  out.pending = X.pending; out.level = g.run.level; return out;
}, o);
try {
  // ---- 同一条经验，开着关着等级完全一样；数目对得上 ----
  for (const [name, o] of Object.entries({ plain: { sec: 180 }, popup: { sec: 180, popup: 4 }, crowd: { sec: 120, popup: 5, near: true } })) {
    await begin(false); const off = await feed(o); await begin(true); const on = await feed(o); R[name] = { level: [off.level, on.level], pops: [off.pops, on.pops], worst: [off.worst, on.worst], max: [off.max, on.max] };
    A(off.lv.join() === on.lv.join() && off.level > 15, `${name} 每一秒的等级都一样 ${JSON.stringify([off.level, on.level])}`);
    A(!off.bad && !on.bad, `${name} 已选 + 待选 = 升的级数 ${JSON.stringify([off.bad, on.bad])}`);
    A(on.pops < off.pops, `${name} 停得少 ${JSON.stringify([off.pops, on.pops])}`);
    A(on.worst <= 9.6, `${name} 最久等 ${on.worst} 秒，不超过 9.5 秒`); A(off.worst <= 1.2, `${name} 关着照旧，升级就停 ${off.worst}`);
  }
  // ---- 倒计时临界、同一帧升好几级、首领来之前 ----
  await begin(true);
  R.edge = await page.evaluate(() => {
    const { g } = window.T, X = g.xp, o = {}, step = () => { g.snapT = 1e9; g.step(0, 1000 / 60); }; let opened = 0; g.openLevelUp = () => { opened++; X.pending = 0; X.since = 0; };
    g.enemies.releaseAll(); g.run.level = 9; X.pending = 0; X.since = 6.95; X.add(g.run.xpNext - g.run.xp); o.up = X.pending; step(); o.before = opened; for (let i = 0; i < 5; i++) step(); o.after = opened; // 差一点到 7 秒时升级：不抢先，也不从头等
    const lv = g.run.level; X.since = 3; X.add(2000); o.burst = [X.pending, g.run.level - lv].join(); step(); o.hold = opened; for (let i = 0; i < 4.2 * 60; i++) step(); o.burstOpen = [opened, X.pending].join(); return o;
  });
  A(R.edge.up === 1 && R.edge.before === 0 && R.edge.after === 1 && R.edge.hold === 1 && R.edge.burstOpen === '2,0' && R.edge.burst.split(',')[0] === R.edge.burst.split(',')[1] && parseInt(R.edge.burst) >= 2, `临界和同帧多级 ${JSON.stringify(R.edge)}`);
  // ---- 一层里选：选出满级以后下一张就有融合；放逐不花次数、不再出现 ----
  await begin(true);
  R.fuse = await page.evaluate(() => {
    const { T } = window, { g, w, u } = T, o = {}, has = () => u.candidates().some((c) => c.kind === 'fusion'); T.learn('wind', 4); w.owned.get('laser').level = 5; o.before = has();
    const up = u.candidates().find((c) => c.kind === 'weapon' && c.id === 'tornado'); u.apply(up); o.after = has(); o.seen = false; for (let i = 0; i < 12 && !o.seen; i++) o.seen = u.choices(3).some((c) => c.kind === 'fusion' || c.pairs);
    g.xp.pending = 3; const list = u.choices(3), bad = list.find((c) => u.canUse('banish', c)); o.can = !!bad; if (bad) { u.banish(bad, list); o.left = g.xp.pending; o.gone = true; for (let i = 0; i < 40; i++) if (u.choices(3).some((c) => c.id === bad.id && c.kind === bad.kind)) o.gone = false; } return o;
  });
  A(!R.fuse.before && R.fuse.after && R.fuse.seen && R.fuse.can && R.fuse.left === 3 && R.fuse.gone, `重新算卡 ${JSON.stringify(R.fuse)}`);
  // ---- 攒着没选就死了：等级照记，结算不吞不补 ----
  await begin(true);
  R.dead = await page.evaluate(async () => {
    const { g } = window.T, X = g.xp; g.enemies.releaseAll(); g.run.level = 9; X.pending = 0; X.since = 0; X.add(1500); const o = { lv: g.run.level, pending: X.pending, picks: g.picks.n }; g.run.time = 120; g.scene.resume(); g.endRun(false); g.settle();
    const until = performance.now() + 20000; while (!window.__ES.scene.getScene('GameOver').sys.isActive() && performance.now() < until) await new Promise((ok) => setTimeout(ok, 50));
    const end = window.__ES.scene.getScene('GameOver'); o.shown = end.sys.isActive(); o.after = [g.run.level, X.pending, g.picks.n].join(); return o;
  });
  A(R.dead.shown && R.dead.pending > 1 && R.dead.after === [R.dead.lv, R.dead.pending, R.dead.picks].join(), `死亡结算 ${JSON.stringify(R.dead)}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
