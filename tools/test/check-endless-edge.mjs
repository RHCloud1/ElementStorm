// 无尽奖励的时间边界（T-145，ES-ENDREW-01.e）：每一档的前一帧、正好、后一帧，配三种收场（倒下、主动结束、切后台被杀再续上），该拿多少一分不差；
//   重复结算不多发；暂停和离开的时间不算；读档以后跨过同一档不重发。应得多少由配置重新算一遍，不抄游戏里的结果。
// 用法（CI：tools/test/ci.sh）：node check-endless-edge.mjs [url] [outDir]
/**
 * @module M12
 * @feature ES-ENDREW-01.e
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只读游戏，不改门槛和数值
 * @depends systems/endless-rewards.js, config/endless.js, GameScene.settle, systems/run-save.js, tools/test/lib/sandbox.js
 * @verify tools/test/check-endless-edge.mjs
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = { rows: [], n: 0 };
await page.evaluate(async () => {
  const { Save } = await import('./src/systems/save.js'), E = await import('./src/config/endless.js');
  window.X = {
    Save,
    // 坚持了 sec 秒应该拿多少
    want: (sec) => { const o = { gold: 0, essence: 0, crystal: 0, heart: 0, firsts: [] }; for (let k = 1; k * 60 <= sec + 1e-6; k++) o.gold += Math.min(E.ENDLESS.goldCap ?? 1e9, E.ENDLESS.goldBase + E.ENDLESS.goldGrow * (k - 1)); for (let k = 1; k * E.TIER_EVERY * 60 <= sec + 1e-6; k++) { const t = E.tierReward(k); for (const m in t) o[m] += t[m]; if (E.FIRSTS[k * E.TIER_EVERY]) o.firsts.push(k * E.TIER_EVERY); } o.cores = o.firsts.reduce((a, at) => a + (E.FIRSTS[at].cores || 0), 0); return o; },
    purse: () => ({ gold: Save.gold, cores: Save.data.cores || 0, ...{ essence: 0, crystal: 0, heart: 0, ...(Save.data.materials || {}) }, firsts: Object.keys(Save.data.endlessFirsts || {}).map(Number).sort((a, b) => a - b) }),
    diff: (a, b) => ({ gold: b.gold - a.gold, essence: b.essence - a.essence, crystal: b.crystal - a.crystal, heart: b.heart - a.heart, cores: b.cores - a.cores, firsts: b.firsts.filter((x) => !a.firsts.includes(x)) }),
    same: (a, b) => ['gold', 'essence', 'crystal', 'heart', 'cores'].every((k) => (a[k] || 0) === (b[k] || 0)) && (a.firsts || []).join() === (b.firsts || []).join(),
    // 走到第 sec 秒：最后一步用一帧跨过去，和真打一样
    to: (sec, dead) => { const g = window.T.g, run = g.run, dt = 1 / 60; run.time = run.endlessAt + sec - dt; g.coins.pool.releaseAll(); g.snapT = 1e9; if (dead) { const eu = g.enemies.update; g.enemies.update = function (d) { eu.call(this, d); g.player.alive = false; g.enemies.update = eu; }; } g.step(0, 1000 / 60); return run.time - run.endlessAt; },
    rec: () => { const r = Save.data.endlessPending; return r && { gold: r.gold, essence: r.essence, crystal: r.crystal, heart: r.heart, firsts: r.firsts.slice() }; },
  };
});
const FR = 1 / 60;
const one = async (k, off, end) => {
  const sec = k * 300 + off * FR, tag = `${k * 5}:00 ${['前一帧', '正好', '后一帧'][off + 1]} ${end}`;
  await page.evaluate(() => { const d = window.X.Save.data; d.endlessFirsts = {}; d.endlessPending = null; d.run = null; });
  await S.start([], { stage: 1, main: 'laser', endless: 'solo', seed: 145 });
  const o = await page.evaluate(({ sec, end }) => {
    const { X, T } = window, g = T.g, a = X.purse(); T.still(); g.bosses.update = () => {};
    X.to(Math.max(1, sec - 30)); const t = X.to(sec, end === 'die'), w = X.want(sec), r = { t, w, rec: X.rec(), held: X.same(X.diff(a, X.purse()), {}) }; window.__a = a;
    // 沙盒把场景停住了，停下要到下一帧才生效；停着的时候切后台不会再存（真玩时暂停之前存过）。这里要测的是「正打着就被切走」，所以那一刻当它没停
    if (end === 'kill') { g.scene.isActive = () => true; Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; delete g.scene.isActive; const disk = JSON.parse(localStorage.getItem('es.save')); r.disk = disk; return r; }
    g.settle(); r.got = X.diff(a, X.purse()); g.settle(); r.again = X.same(X.diff(a, X.purse()), r.got); r.left = X.Save.data.endlessPending; return r;
  }, { sec, end });
  R.n++;
  const same = (a, b) => ['gold', 'essence', 'crystal', 'heart'].every((m) => (a[m] || 0) === (b[m] || 0)) && (a.firsts || []).join() === (b.firsts || []).join();
  A(o.rec && same(o.rec, o.w) && o.held, `${tag}：待领应是 ${JSON.stringify(o.w)}，记的是 ${JSON.stringify(o.rec)}，没结算先进钱包 ${!o.held}`);
  if (end !== 'kill') { A(same(o.got, o.w) && o.got.cores === o.w.cores && o.again && !o.left, `${tag}：入账 ${JSON.stringify(o.got)}，应是 ${JSON.stringify(o.w)}，再结算一次不变 ${o.again}`); R.rows.push([tag, o.got.gold, o.got.essence, o.got.crystal, o.got.heart, o.got.cores]); return; }
  // 被杀：盘上的快照和待领是同一刻；续上以后停在原来的秒数，再跨过去只补没拿过的
  const run = o.disk.run && o.disk.run.run, p = o.disk.endlessPending;
  A(run && Math.abs(run.time - run.endlessAt - sec) < 0.02 && same(p, o.w) && run.endlessTier === Math.floor(sec / 300 + 1e-6), `${tag}：盘上存的是同一刻 ${JSON.stringify([run && run.time, run && run.endlessTier, p])}`);
  await S.start([], { resume: o.disk.run });
  const q = await page.evaluate(({ sec }) => { const { X, T } = window, g = T.g, a = window.__a, t0 = g.run.time - g.run.endlessAt; T.still(); g.bosses.update = () => {}; X.to(sec + 2 / 60); const w = X.want(sec + 2 / 60); g.settle(); return { t0, w, got: X.diff(a, X.purse()) }; }, { sec });
  A(Math.abs(q.t0 - sec) < 1.5 && same(q.got, q.w) && q.got.cores === q.w.cores, `${tag}：续上再跨过去 ${JSON.stringify(q)}`);
  R.rows.push([tag, q.got.gold, q.got.essence, q.got.crystal, q.got.heart, q.got.cores]);
};
try {
  for (const k of [1, 2, 4]) for (const off of [-1, 0, 1]) for (const end of ['die', 'quit', 'kill']) await one(k, off, end);
  for (const k of [3, 5, 6, 7, 8]) for (const off of [-1, 0, 1]) await one(k, off, 'quit');
  A(R.n === 42, `跑满 42 组 ${R.n}`);
  // 暂停、弹着选择、离开的时间不算：真的让时钟走 1.5 秒
  await S.start([], { stage: 1, main: 'laser', endless: 'solo', seed: 145 });
  await page.evaluate(() => { const { X, T } = window; T.still(); X.to(299.5); });
  const p0 = await page.evaluate(() => window.T.g.run.time); await page.waitForTimeout(1500);
  R.pause = await page.evaluate((p0) => ({ moved: window.T.g.run.time - p0, tier: window.T.g.run.endlessTier }), p0);
  A(R.pause.moved === 0 && R.pause.tier === 0, `暂停不计时 ${JSON.stringify(R.pause)}`);
} catch (e) { S.errs.push('THROW ' + (e.stack || e)); }
await S.finish(R);
