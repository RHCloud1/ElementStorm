// 九道试炼里后补的六道：光、火、水、风、土、毒（试验 quiz）：
//   menu   三乘三的格子，点一格换题目，按「开始这一题」进的就是那一题
//   rule   每题只数该数的：专注断了从头来；超过时间的一排不算；漏一道浪从头数；只卷到一群的旋风不算；没截住的冲锋不算；挨得近的毒潭只算一片
//   play   照提示走位的机器人真打，每题打三局（真掉血），至少过两局；站着不动各打两局，只报数
// 用法（CI：tools/test/ci.sh）：node check-quiz-2.mjs [url] [outDir] → 打印 JSON（errors 为空即通过），截图 quiz2-*.png。
/**
 * @module M12
 * @feature ES-QUIZ-02.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends systems/quiz.js, config/quiz.js, scenes/hub-panels.quizPanel, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = { rule: {}, play: {} };
const IDS = ['light', 'fire', 'water', 'wind', 'earth', 'poison'];
const quiz = async (id) => {
  await S.start([], { quiz: id });
  await page.waitForFunction((id) => window.T.g.quiz && window.T.g.quiz.id === id, id, { timeout: 8000 });
};
// 照提示走位：返回往哪边走
const play = (id, move) => page.evaluate(({ id, move }) => {
  const { T } = window, { g, p } = T, q = g.quiz; delete p.takeDamage; g.upgrades.recalcPlayer(); p.hp = p.stats.maxHp;
  const at = (l) => ({ x: l.reduce((s, e) => s + e.x, 0) / (l.length || 1), y: l.reduce((s, e) => s + e.y, 0) / (l.length || 1) });
  const go = (x, y, near = 0) => { const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy); return d <= near || d < 6 ? { x: 0, y: 0 } : { x: dx / d, y: dy / d }; };
  const first = (l) => l.reduce((m, e) => (!m || Math.hypot(e.x - p.x, e.y - p.y) < Math.hypot(m.x - p.x, m.y - p.y) ? e : m), null);
  const away = (e, k) => { const d = e ? Math.hypot(e.x - p.x, e.y - p.y) : 1e9; return d < k ? { x: (p.x - e.x) / (d || 1), y: (p.y - e.y) / (d || 1) } : { x: 0, y: 0 }; };
  const way = {
    light: () => { const e = q.tagged('elite')[0]; return !e ? { x: 0, y: 0 } : Math.hypot(e.x - p.x, e.y - p.y) > 240 ? go(e.x, e.y) : away(e, 170); },
    fire: () => away(first(q.tagged('row')), 130),
    water: () => { const e = q.tagged('big')[0]; return e ? go(e.x, e.y, 110) : { x: 0, y: 0 }; },
    wind: () => { const a = at(q.tagged('A')), b = at(q.tagged('B')), d = Math.hypot(a.x - b.x, a.y - b.y) || 1; return go(a.x + ((a.x - b.x) / d) * 170, a.y + ((a.y - b.y) / d) * 170); },
    earth: () => ({ x: 0, y: 0 }),
    poison: () => ({ x: Math.cos(q.t * 1.1), y: Math.sin(q.t * 1.1) }),
  }[id];
  g.inputCtl.getDirection = () => (move ? way() : { x: 0, y: 0 });
  for (let i = 0; i < 60 * 62 && !q.done && !g.run.over; i++) T.go(1 / 60);
  const r = q.done || q.result();
  return { won: r.won, n: q.n, sec: Math.round(q.t), miss: q.miss, hp: Math.round(p.hp), line: r.line };
}, { id, move });
try {
  // ---- 面板 ----
  await S.start([], { stage: 1, main: 'flame' });
  await page.evaluate(async () => {
    const { Save } = await import('./src/systems/save.js'), sc = window.__ES.scene; Save.data.trials = ['quiz']; Save.data.quiz = { ice: 31, light: 40 };
    for (const k of ['Hud', 'Pause', 'GameOver', 'LevelUp', 'Debug']) sc.stop(k);
    const g = sc.getScene('Game'); (g.sys.isActive() || g.sys.isPaused() ? g : sc.getScenes(true)[0]).scene.start('Menu', {});
  });
  await page.waitForFunction(() => { const m = window.__ES.scene.getScene('Menu'); return m.sys.isActive() && m.sideBtns && m.sideBtns.training && !m.picked; }, null, { timeout: 15000, polling: 50 });
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').startTraining(); });
  await S.shot('quiz2-menu', 700);
  R.menu = await page.evaluate(() => { const m = window.__ES.scene.getScene('Menu'), c = m.quizRows.poison, one = m.quizPick; c.emit('pointerdown', {}); c.emit('pointerup', {}); return { n: Object.keys(m.quizRows).length, one, two: m.quizPick }; });
  await S.shot('quiz2-menu-poison', 400);
  await page.evaluate(() => { const b = window.__ES.scene.getScene('Menu').quizGo; b.emit('pointerdown', {}); b.emit('pointerup', {}); });
  const went = await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g.sys.isActive() && g.quiz && g.quiz.id === 'poison'; }, null, { timeout: 30000, polling: 50 }).then(() => true, () => false);
  A(R.menu.n === 9 && R.menu.one === 'light' && R.menu.two === 'poison' && went, `面板 ${JSON.stringify([R.menu, went])}`);

  // ---- 每题只数该数的 ----
  await quiz('light');
  R.rule.light = await page.evaluate(() => {
    const { T } = window, { g } = T, q = g.quiz, w = T.w.owned.get('laser'), b = w.beams[0], o = {}; w.update = () => {}; const e = q.tagged('elite')[0], m = q.tagged('mob')[0];
    const at = (t, f) => { b.target = t; b.focusT = f; q.focus(); return q.n; };
    o.short = at(e, 5.8); o.mob = at(m, 9); o.again = at(e, 0.1); o.full = at(e, 6.1); o.dead = e.dead; o.miss = q.miss; return o;
  });
  { const o = R.rule.light; A(o.short === 0 && o.mob === 0 && o.again === 0 && o.full === 1 && o.dead && o.miss === 1, `光 ${JSON.stringify(o)}`); }
  await quiz('fire');
  R.rule.fire = await page.evaluate(() => {
    const { T } = window, { g } = T, q = g.quiz, o = {}; T.still(); q.fill = () => {}; const all = () => q.tagged('row'); o.row = all().length;
    q.t = 1; q.blaze(); o.wait = q.lit; all()[0].hp -= 1; q.blaze(); q.t = 3.9; for (const e of all().slice(1)) g.combat.kill(e); q.blaze(); o.left = q.n; g.combat.kill(all()[0]); q.blaze(); o.ok = q.n;
    delete q.fill; q.fill(); all()[0].hp -= 1; q.blaze(); q.t += 3.2; q.blaze(); o.late = [q.n, q.miss, all().length].join(); return o;
  });
  { const o = R.rule.fire; A(o.row === 8 && o.wait === 0 && o.left === 0 && o.ok === 1 && o.late === '1,1,0', `火 ${JSON.stringify(o)}`); }
  await quiz('water');
  R.rule.water = await page.evaluate(() => {
    const { T } = window, q = T.g.quiz, w = T.w.owned.get('nova'), e = q.tagged('big')[0], o = {}; w.update = () => {};
    const one = (hit, late) => { w.emit(); const v = w.pool.active[w.pool.active.length - 1]; q.waves(); if (hit && !late) { v.seen.add(e.serial); q.waves(); } if (hit && late) v.seen.add(e.serial); w.pool.release(v); q.waves(); return q.n; };
    o.miss0 = one(false); o.a = one(true); o.late = one(true, true); o.lost = one(false); o.miss = q.miss; o.c = one(true); return o;
  });
  { const o = R.rule.water; A(o.miss0 === 0 && o.a === 1 && o.late === 2 && o.lost === 0 && o.miss === 1 && o.c === 1, `水 ${JSON.stringify(o)}`); }
  await quiz('wind');
  R.rule.wind = await page.evaluate(() => {
    const { T } = window, { p } = T, q = T.g.quiz, w = T.w.owned.get('tornado'), o = {}; w.update = () => {}; q.fill = () => {}; w.spawn(0, 1); const t = w.pool.active[0]; o.n = [q.tagged('A').length, q.tagged('B').length].join();
    const put = (tag, k) => q.tagged(tag).forEach((e, i) => { e.x = i < k ? t.x : p.x + 2000; e.y = t.y; });
    put('A', 6); put('B', 0); q.gusts(); o.one = q.n; put('B', 2); q.gusts(); o.few = q.n; put('A', 0); put('B', 3); q.gusts(); o.both = q.n; q.gusts(); o.again = q.n;
    delete q.fill; w.release(t); q.gusts(); q.fill(); w.spawn(0, 1); const u = w.pool.active[0]; q.tagged('A').forEach((e) => { e.x = u.x; e.y = u.y; }); q.tagged('B').forEach((e) => { e.x = p.x + 2000; }); q.gusts(); w.release(u); q.gusts(); o.miss = q.miss; return o;
  });
  { const o = R.rule.wind; A(o.n === '6,6' && o.one === 0 && o.few === 0 && o.both === 1 && o.again === 1 && o.miss === 1, `风 ${JSON.stringify(o)}`); }
  await quiz('earth');
  R.rule.earth = await page.evaluate(() => {
    const { T } = window, q = T.g.quiz, s = T.g.behaviors.stats, B = T.g.behaviors, o = {}, e = q.tagged('rhino')[0]; T.still(); q.stops(); const n0 = q.n;
    s.dashes = (s.dashes || 0) + 1; q.stops(); o.pass = [q.n - n0, q.miss].join(); s.dashes++; e.dashing = true; e.bState = 2; B.endDash(e, 'frost'); q.stops(); o.other = q.n - n0;
    s.dashes++; e.dashing = true; e.bState = 2; B.interrupt(e); q.stops(); o.cut = q.n - n0; o.jam = e.bState; return o;
  });
  { const o = R.rule.earth; A(o.pass === '0,1' && o.other === 0 && o.cut === 1 && o.jam === 4, `土 ${JSON.stringify(o)}`); }
  await quiz('poison');
  R.rule.poison = await page.evaluate(() => {
    const { T } = window, { p } = T, q = T.g.quiz, w = T.w.owned.get('trail'), e = q.tagged('prey')[0], o = {}; w.update = () => {}; q.fill = () => {};
    const step = (x) => { w.drop(p.x + x, p.y); e.x = p.x + x; e.y = p.y; q.pools(); return (q.at.get(e.serial) || []).length; };
    o.one = step(0); o.close = step(60); o.two = step(130); o.three = step(260); o.n = q.n; o.dead = e.dead; return o;
  });
  { const o = R.rule.poison; A(o.one === 1 && o.close === 1 && o.two === 2 && o.n === 1 && o.dead, `毒 ${JSON.stringify(o)}`); }

  // ---- 真打 ----
  for (const id of IDS) {
    const o = (R.play[id] = { move: [], still: [] });
    for (let k = 0; k < 3; k++) { await quiz(id); if (!k) { await page.evaluate(() => { window.T.go(3.5); }); await S.shot(`quiz2-${id}`, 200); } o.move.push(await play(id, true)); }
    for (let k = 0; k < 2; k++) { await quiz(id); o.still.push(await play(id, false)); }
    A(o.move.filter((x) => x.won).length >= 2, `${id} 照提示走位过不了 ${JSON.stringify(o.move)}`);
  }
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
