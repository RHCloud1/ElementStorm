// T-039 无尽达标写盘一致性（Codex D19 §A，docs/design-review-d19.md）：
//   - 跨过 5:00 时每一次写盘（localStorage es.save）里：结算记录的分钟 / 档位 / 待领 = 快照里的分钟 / 档位 / 待领
//   - 写盘边界前后的每一份存档都拿来恢复两次（重载 → 继续 → 跨过 5:00），5 分钟仍是 150 金、10 精华，首达只记一次
//   - 旧版中间态（记录已记 5 分钟、快照还在 4 分钟，Codex 复现）恢复两次不重发；最终入账 +150 / +10、首达 5 分钟各一次
//   - 跨多个档位：记录已到 10 分钟、快照在 4 分钟 → 恢复后跳到 10:00，仍是 350 金、30 精华、1 结晶，晶核 5 只发一次
//   - 同帧死亡：死亡那一帧只写一次（快照清掉、记录 5 分钟）；复活后再跨 6:00 仍一致
//   - 通关续战：同样一致、恢复不重发；每分钟宝箱照常掉
// 用法（CI：tools/test/ci.sh）：node check-endless-sync.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M12
 * @feature ES-ENDREW-01.s
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends systems/endless-rewards.advance, GameScene.updateEndless, systems/save
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const report = {};

const menuUp = () => page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
const bindSave = () => page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); window.__ES.__Save = Save; });
// 等到无尽局在跑（节点侧轮询，超时把各项状态记进报告）
const endlessUp = async () => {
  const t0 = Date.now();
  let last = null;
  while (Date.now() - t0 < 30000) {
    last = await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); return { active: !!g?.sys.isActive(), endless: !!g?.run?.endless, over: !!g?.run?.over, old: !!g?.__old, t: g?.run?.time, scenes: window.__ES.scene.getScenes(true).map((x) => x.sys.settings.key) }; });
    if (last.active && last.endless && !last.over && !last.old) return;
    await page.waitForTimeout(100);
  }
  report.stuck = last;
  throw new Error('endlessUp timeout ' + JSON.stringify(last));
};
// 开局前先在场景实例上关掉升级 / 遗物弹窗（实例属性跨重开保留），免得等待期间被三选一暂停
const preCalm = () => page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); g.openLevelUp = () => {}; g.openRelic = () => {}; });
const calm = () => page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  gs.spawner.update = () => {};
  gs.bosses.update = () => {};
  gs.openLevelUp = () => {};
  gs.openRelic = () => {};
  gs.player.stats.maxHp = gs.player.hp = 1e7;
  gs.coins.pool.releaseAll();
});
// 无尽有效时间设到 sec 前一点，走一帧；这一帧里的每次写盘都记下来（die = 这一帧里死亡）
const cross = (sec, die = false) => page.evaluate(({ sec, die }) => {
  const writes = [];
  const proto = Storage.prototype, orig = proto.setItem;
  proto.setItem = function (k, v) { if (k === 'es.save') writes.push(v); return orig.call(this, k, v); };
  const gs = window.__ES.scene.getScene('Game');
  const run = gs.run;
  const chestN = () => { let n = 0; gs.pickups.pool.forEachActive((it) => { if (it.kind === 'chest') n++; }); return n; };
  const chests0 = chestN();
  try {
    run.time = run.endlessAt + sec - 0.02;
    if (die) {
      const eu = gs.enemies.update;
      gs.enemies.update = function (dt) { eu.call(this, dt); gs.player.alive = false; gs.enemies.update = eu; };
    }
    gs.update(0, 1000 / 30);
  } finally { proto.setItem = orig; }
  const rec = window.__ES.__Save.data.endlessPending;
  return {
    writes,
    chests: chestN() - chests0,
    live: { minutes: run.endlessChests, tier: run.endlessTier, pend: run.endlessPendGold, mat: { ...(run.endlessMat || {}) }, rec: rec && { gold: rec.gold, essence: rec.essence, crystal: rec.crystal, minutes: rec.minutes, tiers: rec.tiers, firsts: rec.firsts.slice(), mode: rec.mode } },
  };
}, { sec, die });
const saved = () => page.evaluate(() => localStorage.getItem('es.save'));
const sum = (raw) => {
  const d = JSON.parse(raw);
  const rec = d.endlessPending, r = d.run && d.run.run;
  return {
    recMin: rec ? rec.minutes : null, recTier: rec ? rec.tiers : null, gold: rec ? rec.gold : null, essence: rec ? rec.essence : null, crystal: rec ? rec.crystal : null, firsts: rec ? rec.firsts : null,
    snap: !!r, snapMin: r ? r.endlessChests : null, snapTier: r ? r.endlessTier : null, snapPend: r ? r.endlessPendGold : null, snapEss: r ? (r.endlessMat || {}).essence || 0 : null,
  };
};
const consistent = (s) => !s.snap || (s.recMin === s.snapMin && s.recTier === s.snapTier && s.gold === s.snapPend && (s.essence || 0) === s.snapEss);
// 换成指定存档再重载（旧页面不再写盘，免得关页面时把内存里的存档写回去）
const load = async (raw) => {
  await page.evaluate((raw) => { const S = window.__ES.__Save; S.flush = () => {}; S.markDirty = () => {}; localStorage.setItem('es.save', raw); }, raw);
  await page.reload();
  await menuUp();
  await bindSave();
};
const resume = async () => {
  await preCalm();
  await page.evaluate(() => window.__ES.scene.getScene('Menu').continueRun());
  await endlessUp();
  await calm();
};
const wallet = () => page.evaluate(() => { const S = window.__ES.__Save; return { gold: S.gold, cores: S.cores || 0, mat: { ...(S.data.materials || {}) }, firsts: Object.keys(S.data.endlessFirsts || {}).map(Number) }; });
// 当前一局最终死亡 → 离开结算页入账；返回钱包差值和再结算是否不变
const finalSettle = async () => {
  await page.evaluate(() => { window.__ES.scene.getScene('Game').player.alive = false; });
  await page.waitForFunction(() => window.__ES.scene.getScene('GameOver')?.sys.isActive(), null, { timeout: 30000, polling: 100 });
  const a = await wallet();
  await page.evaluate(() => window.__ES.scene.getScene('Game').toMenu());
  await menuUp();
  const b = await wallet();
  const again = await page.evaluate(() => { const S = window.__ES.__Save; const g = S.gold; window.__ES.scene.getScene('Game').settle(); return S.gold === g; });
  return { gold: b.gold - a.gold, essence: (b.mat.essence || 0) - (a.mat.essence || 0), crystal: (b.mat.crystal || 0) - (a.mat.crystal || 0), cores: b.cores - a.cores, firstsBefore: a.firsts, firstsAfter: b.firsts, again };
};
// 一份存档恢复两次：重载 → 继续 → 跨到 sec；写盘 → 重载 → 继续 → 再走一点
const recoverTwice = async (raw, sec) => {
  await load(raw);
  await resume();
  const one = (await cross(sec)).live;
  await page.evaluate(() => window.__ES.__Save.flush());
  await page.reload();
  await menuUp();
  await bindSave();
  await resume();
  const two = (await cross(sec + 0.5)).live;
  return { one, two };
};
const is5 = (s) => s && s.minutes === 5 && s.tier === 1 && s.pend === 150 && s.mat.essence === 10 && s.rec && s.rec.gold === 150 && s.rec.essence === 10 && s.rec.firsts.filter((x) => x === 5).length === 1;
const is10 = (s) => s && s.minutes === 10 && s.tier === 2 && s.pend === 350 && s.mat.essence === 30 && s.mat.crystal === 1 && s.rec && s.rec.gold === 350 && s.rec.essence === 30 && s.rec.crystal === 1 && s.rec.firsts.join() === '5,10';
const brief = (s) => s && `${s.minutes} 分 / ${s.tier} 档 / 待领 ${s.pend} / 记录 ${s.rec && s.rec.gold} 金 ${s.rec && s.rec.essence} 精华 首达 ${s.rec && s.rec.firsts}`;

try {
  await page.goto(url);
  await menuUp();
  await bindSave();
  await page.evaluate(() => { const S = window.__ES.__Save; S.data.gold = 5000; S.flush(); });

  // ---------- 独立无尽：4:00 → 4:59.8 → 跨 5:00 的写盘 ----------
  await preCalm();
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').scene.start('Game', { stage: 1, main: 'laser', endless: 'solo' }); }); // 花括号：start 返回整个场景，别传回来
  await endlessUp();
  await calm();
  await cross(240.01);
  await cross(299.8);
  const P = await saved();
  const c5 = await cross(300.01);
  const Qs = c5.writes;
  const R = (await cross(600.01), await saved());
  report.solo = { pre: sum(P), writes: Qs.map(sum), at5: c5.live, chests5: c5.chests, at10: sum(R) };
  A(consistent(sum(P)), `跨 5:00 前的存档一致（${JSON.stringify(sum(P))}）`);
  A(Qs.length >= 1, '跨 5:00 立即写盘');
  Qs.forEach((w, i) => A(consistent(sum(w)), `跨 5:00 第 ${i + 1} 次写盘：记录和快照一致（${JSON.stringify(sum(w))}）`));
  A(is5(c5.live), `跨 5:00：${brief(c5.live)}`);
  A(c5.chests === 1, `5:00 分钟宝箱照常掉（${c5.chests}）`);
  A(consistent(sum(R)) && sum(R).gold === 350 && sum(R).essence === 30, `10:00 存档（${JSON.stringify(sum(R))}）`);

  // 每一份写盘边界的存档恢复两次
  report.boundary = [];
  for (const raw of [P, ...Qs]) {
    const r = await recoverTwice(raw, 300.05);
    report.boundary.push(r);
    A(is5(r.one) && is5(r.two), `写盘边界恢复两次仍是 150 / 10（${brief(r.one)} → ${brief(r.two)}）`);
  }

  // ---------- 旧版中间态：记录已到 5 分钟、快照还在 4 分钟 ----------
  const mid = (rawSnap, rawRec) => { const d = JSON.parse(rawSnap); d.endlessPending = JSON.parse(rawRec).endlessPending; return JSON.stringify(d); };
  const mid5 = mid(P, Qs[Qs.length - 1]);
  report.mid5 = { state: sum(mid5) };
  A(sum(mid5).recMin === 5 && sum(mid5).snapMin === 4 && sum(mid5).gold === 150 && sum(mid5).essence === 10, `构造出中间态（${JSON.stringify(sum(mid5))}）`);
  const m5 = await recoverTwice(mid5, 300.05);
  report.mid5.recover = m5;
  A(is5(m5.one) && is5(m5.two), `中间态恢复两次不重发（${brief(m5.one)} → ${brief(m5.two)}）`);
  report.mid5.settle = await finalSettle();
  const s5 = report.mid5.settle;
  A(s5.gold === 150 && s5.essence === 10 && s5.again, `中间态最终入账 +150 金 +10 精华、只一次（${JSON.stringify(s5)}）`);
  A(!s5.firstsBefore.includes(5) && s5.firstsAfter.filter((x) => x === 5).length === 1, '首达 5 分钟入账一次');

  // ---------- 跨多个档位：记录已到 10 分钟、快照在 4 分钟 ----------
  const mid10 = mid(P, R);
  const m10 = await recoverTwice(mid10, 600.05);
  report.mid10 = { state: sum(mid10), recover: m10 };
  A(is10(m10.one) && is10(m10.two), `跨两档的中间态恢复两次不重发（${brief(m10.one)} → ${brief(m10.two)}）`);
  report.mid10.settle = await finalSettle();
  const s10 = report.mid10.settle;
  A(s10.gold === 350 && s10.essence === 30 && s10.crystal === 1 && s10.cores === 5 && s10.again, `跨两档最终入账 +350 金 +30 精华 +1 结晶、晶核 5 一次（${JSON.stringify(s10)}）`);

  // ---------- 同帧死亡 + 复活 ----------
  await load(P);
  await resume();
  const d5 = await cross(300.01, true);
  report.death = { writes: d5.writes.map(sum), live: d5.live };
  d5.writes.forEach((w, i) => A(consistent(sum(w)), `同帧死亡第 ${i + 1} 次写盘一致（${JSON.stringify(sum(w))}）`));
  const dl = d5.writes.length ? sum(d5.writes[d5.writes.length - 1]) : null;
  A(dl && !dl.snap && dl.recMin === 5 && dl.gold === 150 && dl.essence === 10, `同帧死亡：快照清掉、记录 5 分钟 150 / 10（${JSON.stringify(dl)}）`);
  await page.waitForFunction(() => window.__ES.scene.getScene('GameOver')?.sys.isActive(), null, { timeout: 30000, polling: 100 });
  report.death.revive = await page.evaluate(() => window.__ES.scene.getScene('Game').revive());
  await endlessUp();
  await calm();
  const r6 = await cross(360.01);
  report.death.after = { writes: r6.writes.map(sum), live: r6.live };
  A(r6.writes.length >= 1, '复活后跨 6:00 写盘');
  r6.writes.forEach((w, i) => A(consistent(sum(w)), `复活后第 ${i + 1} 次写盘一致（${JSON.stringify(sum(w))}）`));
  A(r6.live.rec && r6.live.rec.gold === 190 && r6.live.rec.minutes === 6 && r6.live.pend === 190, `复活后 6 分钟待领 190（${brief(r6.live)}）`);

  // ---------- 通关续战 ----------
  await page.evaluate(() => { window.__ES.__Save.setRun(null, true); });
  await page.reload();
  await menuUp();
  await bindSave();
  await preCalm();
  await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); if (g.weapons) g.weapons.__old = true; window.__ES.scene.getScene('Menu').scene.start('Game', { stage: 1, main: 'laser' }); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && !g.weapons.__old && g.run && !g.run.endless; }, null, { timeout: 20000, polling: 100 })
    .catch(async (e) => { report.contStart = await page.evaluate(() => ({ scenes: window.__ES.scene.getScenes(true).map((x) => x.sys.settings.key), time: window.__ES.scene.getScene('Game')?.run?.time })); throw e; });
  await calm();
  await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    gs.run.time = 420;
    gs.bosses.update = Object.getPrototypeOf(gs.bosses).update.bind(gs.bosses);
    gs.bosses.schedule = [{ at: gs.run.time + 0.05, id: 'golem', final: true }];
    gs.bosses.bossIndex = 0;
  });
  await page.waitForFunction(() => !!window.__ES.scene.getScene('Game').bosses.boss, null, { timeout: 30000, polling: 100 });
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); const b = gs.bosses.boss; gs.combat.damage(b, b.hp + 1, {}); });
  await page.waitForFunction(() => window.__ES.scene.getScene('GameOver')?.sys.isActive() && window.__ES.scene.getScene('GameOver').endlessButton, null, { timeout: 30000, polling: 100 });
  await page.evaluate(() => window.__ES.scene.getScene('Game').startEndless());
  await endlessUp();
  await calm();
  await cross(240.01);
  await cross(299.8);
  const CP = await saved();
  const cc = await cross(300.01);
  report.cont = { pre: sum(CP), writes: cc.writes.map(sum), live: cc.live };
  A(cc.live.rec && cc.live.rec.mode === 'continue', '通关续战的记录 mode = continue');
  A(cc.writes.length >= 1, '通关续战跨 5:00 写盘');
  [CP, ...cc.writes].forEach((w, i) => A(consistent(sum(w)), `通关续战第 ${i} 份存档一致（${JSON.stringify(sum(w))}）`));
  const cm = await recoverTwice(mid(CP, cc.writes[cc.writes.length - 1] || CP), 300.05);
  report.cont.recover = cm;
  const c5ok = (s) => s && s.minutes === 5 && s.pend === 150 && s.rec && s.rec.gold === 150 && s.rec.essence === 10;
  A(c5ok(cm.one) && c5ok(cm.two), `通关续战中间态恢复两次不重发（${brief(cm.one)} → ${brief(cm.two)}）`);
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}
await browser.close();
console.log(JSON.stringify({ errors: errs, report }, null, 1));
