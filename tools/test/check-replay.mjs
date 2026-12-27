// 复盘（ES-REPLAY-01，试验 replay）：每半分钟一段、各段之和等于记账合计；学会 / 融合 / 觉醒 / 遗物 / 风暴 / 首领 / 复活都有标记；
// 存档续局接着记、不重复；没打开时不记也没有按钮；结算页能打开、点时间线换段、一段一段走、返回键关掉。
// 用法（CI：tools/test/ci.sh）：node check-replay.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M07
 * @feature ES-REPLAY-01.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码；种子固定
 * @depends M07/ES-REPLAY-01, tools/test/lib/sandbox.js
 * @verify tools/test/check-replay.mjs
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
const over = async () => {
  await page.waitForFunction(() => window.__ES.scene.getScene('GameOver')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  await page.waitForTimeout(700);
};
try {
  await S.start(['replay', 'storm'], { stage: 2, main: 'flame', seed: 7 });
  R.run = await page.evaluate(() => {
    const { T } = window, { g, p } = T, r = g.replay, o = {};
    const hit = (n, id) => { for (let i = 0; i < n; i++) { const e = T.mob(120, i * 9 - 40, { hp: 300 }); T.w.owned.get(id).hit(e, 40, p.x, p.y, 0); if (i % 2) g.combat.kill(e); } };
    T.still();
    hit(6, 'flame'); T.go(10); T.learn('wind'); T.learn('ice'); T.still(); T.go(21); o.one = r.segs.length; // 0～30
    T.w.owned.get('flame').level = 5; T.fuse('fire+wind'); T.still(); g.player.taken = { contact: 12, shot: 5, skill: 0, other: 0, hits: 3 }; hit(4, 'orbit'); g.shotsBlocked = 7; T.go(30); o.two = r.segs.length; // 30～60
    T.wake('ice'); T.still(); g.relics.add('prism'); g.storm.test('ice', 6); T.go(3); g.storm.finish(); g.run.revives++; g.run.bossKills++; hit(3, 'orbit'); T.go(5);
    const b = r.build(), b2 = r.build(), L = g.combat.ledger.summary();
    o.pure = JSON.stringify(b) === JSON.stringify(b2) && r.segs.length === 2; o.n = b.segs.length; o.end = b.end;
    o.sum = Math.abs(b.segs.reduce((a, s) => a + s.total, 0) - L.total) < 3 && b.segs.reduce((a, s) => a + s.kills, 0) === L.kills;
    o.span = b.segs.every((s, i) => s.a === (i ? b.segs[i - 1].b : 0)); o.second = [b.segs[1].hits, b.segs[1].hurt.map((x) => x.join('')).join('+'), b.segs[1].shots].join();
    o.sets = b.segs.map((s) => s.set.length); o.fused = b.segs[2].set.some((x) => x.fu === 'fire+wind'); o.lanes = [...new Set(b.marks.map((m) => m.lane))].sort().join(); o.marks = b.marks.map((m) => m.text);
    window.__snap = T.snap(); o.size = JSON.stringify(window.__snap.replay).length; return o;
  });
  { const o = R.run; A(o.one === 1 && o.two === 2 && o.pure && o.n === 3 && o.sum && o.span && o.second === '3,contact12+shot5,7' && o.fused, `分段 ${JSON.stringify(o)}`);
    A(o.lanes === 'boss,form,hurt,learn,relic,storm' && o.marks.some((x) => /绝寒/.test(x)) && o.size < 4000, `标记 ${JSON.stringify(o)}`); }

  // 续局：前面三段还在，后面接着记，合计不重复
  await S.start(['replay', 'storm'], { resume: await page.evaluate(() => window.__snap) });
  R.back = await page.evaluate(() => {
    const { T } = window, { g, p } = T, o = {}; T.still(); g.enemies.releaseAll(); T.go(0.1);
    for (let i = 0; i < 5; i++) T.w.owned.get('orbit').hit(T.mob(150, i * 9, { hp: 300 }), 40, p.x, p.y, 0);
    T.go(32); const b = g.replay.build(); o.n = b.segs.length; o.span = b.segs.every((s, i) => s.a === (i ? b.segs[i - 1].b : 0)); o.late = b.segs.slice(3).reduce((a, s) => a + s.total, 0) - Math.round(g.combat.ledger.summary().total); o.marks = b.marks.length;
    g.scene.resume(); g.run.victory = true; g.endRun(true); return o;
  });
  A(R.back.n >= 4 && R.back.span && Math.abs(R.back.late) < 3 && R.back.marks >= 6, `续局 ${JSON.stringify(R.back)}`);

  // 结算页
  await over();
  R.view = await page.evaluate(() => { const s = window.__ES.scene.getScene('GameOver'), o = { btn: !!s.replayButton }; s.replayButton.emit('pointerup'); const v = s.replayView; o.open = !!v; o.start = v.i; o.lines = v.lines.slice(0, 3); return o; });
  await S.shot('replay-top', 600);
  const at = async (fx) => { const b = await page.evaluate(() => { const c = document.querySelector('canvas').getBoundingClientRect(); return [c.left, c.top, c.width / 720, c.height / 1280]; }); await page.mouse.click(b[0] + (104 + fx * 576) * b[2], b[1] + 250 * b[3]); await page.waitForTimeout(250); return page.evaluate(() => window.__ES.scene.getScene('GameOver').replayView.i); };
  R.view.first = await at(0.02); await S.shot('replay-first', 300); R.view.last = await at(0.99);
  R.view.step = await page.evaluate(() => { const v = window.__ES.scene.getScene('GameOver').replayView, n = v.i; v.show(n - 1); const a = v.i; v.show(99); const b = v.i; v.show(-5); return [a === n - 1, b === n, v.i].join(); });
  R.view.esc = await page.evaluate(() => { window.__esBack(); const s = window.__ES.scene.getScene('GameOver'); return [s.replayView === null, s.sys.isActive()].join(); });
  { const v = R.view; A(v.btn && v.open && v.first === 0 && v.last === R.back.n - 1 && v.step === 'true,true,0' && v.esc === 'true,true' && /等级/.test(v.lines[0]) && /每秒伤害/.test(v.lines[1]), `复盘页 ${JSON.stringify(v)}`); }

  // 没打开：不记、没有按钮、快照里没有
  await S.start([], { stage: 1, main: 'flame' });
  R.off = await page.evaluate(() => { const { T } = window, { g } = T; T.go(35); const o = [g.replay.segs.length, g.replay.build(), 'replay' in T.snap()]; g.scene.resume(); g.run.victory = true; g.endRun(true); return o.join(); });
  await over();
  R.offBtn = await page.evaluate(() => !!window.__ES.scene.getScene('GameOver').replayButton);
  A(R.off === '0,,false' && !R.offBtn, `关着 ${JSON.stringify([R.off, R.offBtn])}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
