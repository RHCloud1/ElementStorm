// 九道试炼的实时进度和没过时的提示（T-175，试验 quiz）：每题一行跟着变、写得下；换目标、换地方、还在冲的都数对；重试全部清零；没过写差多少和一个动作
// 用法（CI：tools/test/ci.sh）：node check-quiz-hint.mjs [url] [outDir] → 打印 JSON（errors 为空即通过），截图 hint-*.png（360 宽）
/**
 * @module M12
 * @feature ES-QUIZ-05.t
 * @owner Claude
 * @status REVIEW
 * @contract 见文件头
 * @depends systems/quiz.js, scenes/GameOverScene.quizPage, tools/test/lib/sandbox.js, tools/test/lib/quiz-bot.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
import { open } from './lib/quiz-bot.js';
const S = await sandbox(process.argv, { viewport: { width: 360, height: 640 } }), { page, A } = S, R = { first: {}, tips: {} };
try {
  for (const id of ['light', 'fire', 'water', 'wind', 'earth', 'poison', 'thunder', 'ice', 'void']) {
    await open(S, id);
    R.first[id] = await page.evaluate(() => { const q = window.T.g.quiz; q.update(1 / 60); return [q.note.text, q.note.displayWidth < 690 && q.note.y > q.bar.y + 20, q.n + q.miss].join('|'); });
    A(/^.{6,30}\|true\|0$/.test(R.first[id]), `开头 ${id} ${R.first[id]}`);
  }
  // 水：换了一只从头数
  await open(S, 'water');
  R.water = await page.evaluate(() => {
    const { T } = window, { g, p } = T, q = g.quiz, w = T.w.owned.get('nova'), o = {}; w.update = () => {}; const e = q.tagged('big')[0];
    const one = (x) => { w.emit(); const v = w.pool.active[w.pool.active.length - 1]; q.waves(); v.seen.add(x.serial); q.waves(); w.pool.release(v); q.waves(); return q.n; };
    e.x = p.x; e.y = p.y - 60; o.a = one(e); o.b = one(e); q.show(); o.say = q.note.text; e.y = p.y - 900; q.show(); o.far = q.note.text; g.combat.kill(e); q.fill(); const n = q.tagged('big')[0]; n.x = p.x; n.y = p.y - 60; q.waves(); o.swap = [q.n, q.miss, n !== e || n.serial !== 0].join(); o.c = one(n); return o;
  });
  A(R.water.b === 2 && R.water.say === '连着 2 道没漏' && /快出圈/.test(R.water.far) && R.water.swap === '0,1,true' && R.water.c === 1, `水换目标 ${JSON.stringify(R.water)}`);
  // 风：两群换了地方，旧的那群不算进来；同一股不会算两次
  await open(S, 'wind');
  R.wind = await page.evaluate(() => {
    const { T } = window, { p } = T, q = T.g.quiz, w = T.w.owned.get('tornado'), o = {}, fill = q.fill.bind(q); w.update = () => {}; q.fill = () => {}; w.spawn(0, 1); const t = w.pool.active[0];
    const put = (tag, k) => q.tagged(tag).forEach((e, i) => { e.x = i < k ? t.x : p.x + 2000; e.y = t.y; });
    put('A', 4); put('B', 1); q.gusts(); q.show(); o.say = q.note.text; q.t += 9; fill(); put('A', 0); put('B', 4); q.gusts(); o.moved = q.n; q.show(); o.now = q.note.text; put('A', 4); q.gusts(); o.ok = q.n; q.t += 9; fill(); put('A', 6); put('B', 6); q.gusts(); o.again = q.n; return o;
  });
  A(/近的 4\/4　远的 1\/4/.test(R.wind.say) && R.wind.moved === 0 && /近的 0\/4　远的 4\/4/.test(R.wind.now) && R.wind.ok === 1 && R.wind.again === 1, `风换地方 ${JSON.stringify(R.wind)}`);
  // 土：还在冲的不算漏
  await open(S, 'earth');
  R.earth = await page.evaluate(() => {
    const { T } = window, q = T.g.quiz, B = T.g.behaviors, s = B.stats, e = q.tagged('rhino')[0], o = {}; T.still(); e.bState = 1; q.stops(); q.show(); o.aim = q.note.text; s.dashes = (s.dashes || 0) + 1; e.bState = 2; e.dashing = true; q.stops(); q.show(); o.rush = [q.miss, q.note.text].join(); e.dashing = false; e.bState = 3; q.stops(); q.show(); o.past = [q.miss, q.note.text].join(); return o;
  });
  A(/低头/.test(R.earth.aim) && R.earth.rush === '0,冲过来了' && R.earth.past === '1,截住 0 次，漏了 1 次', `土冲锋 ${JSON.stringify(R.earth)}`);
  // 毒：几片跟着走；倒了的不留着
  await open(S, 'poison');
  R.poison = await page.evaluate(() => {
    const { T } = window, { p } = T, q = T.g.quiz, w = T.w.owned.get('trail'), e = q.tagged('prey')[0], o = {}; w.update = () => {}; q.fill = () => {};
    for (const x of [0, 60, 130]) { w.drop(p.x + x, p.y); e.x = p.x + x; e.y = p.y; q.pools(); } q.show(); o.say = q.note.text; T.g.combat.kill(e); q.pools(); q.show(); o.left = [q.at.size, q.note.text].join(); return o;
  });
  A(/2\/3 片/.test(R.poison.say) && /^0,直着走/.test(R.poison.left), `毒 ${JSON.stringify(R.poison)}`);
  // 重试：每一种计数都从零开始
  for (const id of ['water', 'wind', 'earth', 'poison', 'ice', 'void']) {
    await open(S, id);
    await page.evaluate(() => { const q = window.T.g.quiz; q.n = 3; q.miss = 4; q.cuts = 9; q.hot = 2; q.t = 20; q.seen.add('x'); window.__q = q; window.T.g.scene.resume(); window.T.g.restartRun(); });
    await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g.quiz && g.quiz !== window.__q && g.run.time < 5; }, null, { timeout: 30000 });
    const z = await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'), q = g.quiz; g.scene.pause(); const s = g.behaviors.stats; return [q.n, q.cuts || 0, q.hot || 0, q.seen.has('x'), q.bigNo ? q.tagged('big')[0].serial === q.bigNo : true, (s.cut_earth || 0) + (s.cut_guard || 0), q.t < 3].join(); });
    A(z === '0,0,0,false,true,0,true', `重试清零 ${id} ${z}`);
  }
  // 两题窄屏样例：玩着的时候、没过的时候
  for (const id of ['fire', 'wind']) {
    await open(S, id);
    await page.evaluate((id) => { const { T } = window, { g, p } = T, q = g.quiz; const h = window.__ES.scene.getScene('Hud'); if (h.banner) { h.tweens.killTweensOf(h.banner); h.banner.destroy(); h.banner = null; } q.t = 12; q.n = 1; if (id === 'fire') { q.miss = 1; for (const e of q.tagged('row').slice(3)) { e.x = p.x + (e.x - p.x) * 0.4; e.y = p.y + (e.y - p.y) * 0.4; } q.lit = 11; for (const e of q.tagged('row').slice(0, 3)) g.combat.kill(e); } else { const w = T.w.owned.get('tornado'); w.spawn(0, 1); const t = w.pool.active[0]; q.tagged('A').forEach((e, i) => { if (i < 5) { e.x = t.x + i * 20; e.y = t.y; } }); q.gusts(); q.miss = 7; } T.go(1 / 60); q.show(); }, id);
    await S.shot(`hint-${id}`, 400);
    await page.evaluate(() => { const { g } = window.T, q = g.quiz; g.scene.resume(); q.t = 999; q.update(1 / 60); });
    await page.waitForFunction(() => window.__ES.scene.getScene('GameOver').sys.isActive(), null, { timeout: 15000 });
    R.tips[id] = await page.evaluate(() => { const s = window.__ES.scene.getScene('GameOver'), t = s.children.list.filter((c) => c.text).map((c) => c.text); return [s.quizInfo.line, s.quizInfo.tip, t.includes(s.quizInfo.tip)].join('|').replace(/\n/g, ' '); });
    await S.shot(`hint-${id}-lost`, 600);
    A(/还差 \d+ .*\|下次：.{8,}\|true$/.test(R.tips[id]), `没过 ${id} ${R.tips[id]}`);
  }
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
