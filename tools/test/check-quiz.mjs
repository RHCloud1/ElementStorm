// 九道试炼里的电、冰、暗 + 战后一句话（另外六道在 check-quiz-2）（T-129 试验 quiz / why）：
//   entry    训练场按钮：没打开试验照旧直接进；打开后先出面板，自由练习和九道题都能进
//   电 / 冰 / 暗：每题各一次过、一次没过、一次暂停后接着做；只数该数的（打前排不算、同一次闪电同一只只算一次；自动冰锥真拦下的才算；只抓一边的黑洞不算、同一个黑洞只算一次）
//   save     只写最快用时，慢的不覆盖；金币、续局快照、挑战前的一局都不动
//   explain  正常局：占比最高的融合写合成时间；倒下写主要来源；没有明显的一件事 / 来源就是空的；没打开试验不写；续局写「继续以后」
// 用法（CI：tools/test/ci.sh）：node check-quiz.mjs [url] [outDir] → 打印 JSON（errors 为空即通过），截图 quiz-*.png。
/**
 * @module M12
 * @feature ES-QUIZ-01.t, ES-REPORT-03.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends systems/quiz.js, systems/explain.js, scenes/hub-panels.quizPanel, scenes/GameOverScene.quizPage, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
const menu = (trials) => page.evaluate(async (trials) => {
  const { Save } = await import('./src/systems/save.js'), sc = window.__ES.scene; Save.data.trials = trials;
  for (const k of ['Hud', 'Pause', 'GameOver', 'LevelUp', 'Debug']) sc.stop(k);
  const g = sc.getScene('Game'); (g.sys.isActive() || g.sys.isPaused() ? g : sc.getScenes(true)[0]).scene.start('Menu', {});
}, trials).then(() => page.waitForFunction(() => { const m = window.__ES.scene.getScene('Menu'); return m.sys.isActive() && m.sideBtns && m.sideBtns.training && !m.picked; }, null, { timeout: 15000, polling: 50 }));
// 开一道题并停住；T.go 按固定步长走
const quiz = async (id) => {
  await S.start([], { quiz: id });
  await page.waitForFunction((id) => window.T.g.quiz && window.T.g.quiz.id === id, id, { timeout: 8000 });
  await page.evaluate(() => { window.T.over = null; });
};
const over = async () => { await page.evaluate(() => { window.T.g.scene.resume(); }); await page.waitForFunction(() => { const s = window.__ES.scene.getScene('GameOver'); return s.sys.isActive() && s.quizInfo; }, null, { timeout: 15000, polling: 50 }); return page.evaluate(() => { const s = window.__ES.scene.getScene('GameOver'), q = s.quizInfo; return { won: q.won, line: q.line, sec: q.sec, best: q.best, record: q.record, why: s.whyLine && s.whyLine.text }; }); };
try {
  // ---- 入口 ----
  await S.start([], { stage: 1, main: 'flame' });
  await menu(['quiz']);
  R.entry = await page.evaluate(async () => { const m = window.__ES.scene.getScene('Menu'), { Save } = await import('./src/systems/save.js'); Save.data.quiz = { ice: 31 }; window.__gold = Save.gold; const went = m.startTraining(); return { went, rows: Object.keys(m.quizRows || {}).join(), picked: m.picked }; });
  await S.shot('quiz-menu', 700);
  A(R.entry.went === false && R.entry.rows === 'light,fire,water,wind,earth,poison,thunder,ice,void' && !R.entry.picked, `入口 ${JSON.stringify(R.entry)}`);
  await page.evaluate(() => { const m = window.__ES.scene.getScene('Menu'); m.closeSettings(); m.startQuiz('thunder'); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g.sys.isActive() && g.quiz && g.quiz.id === 'thunder' && g.run.time > 1.2; }, null, { timeout: 60000, polling: 50 });
  await S.shot('quiz-thunder', 100);

  // ---- 电 ----
  await quiz('thunder');
  R.thunder = await page.evaluate(() => {
    const { T } = window, { g, p } = T, q = g.quiz, c = T.w.owned.get('chain'), o = { main: g.mainWeapon, lv: c.level, hp: (g.upgrades.recalcPlayer(), p.stats.maxHp), ch: g.character.id, tal: !!g.talentInfo };
    c.update = () => {}; T.go(1 / 60);
    const by = (tag) => g.enemies.list.filter((e) => q.side.get(e.serial) === tag), f = by('front')[0], b = by('back')[0]; o.n = [by('front').length, by('back').length].join();
    const at = (e, x, y) => { e.x = p.x + x; e.y = p.y + y; }; by('front').forEach((e, i) => at(e, i * 10, -120)); by('back').forEach((e, i) => at(e, i * 10, -260));
    c.hit(f, 1, 0, 0, 0, { noTrait: true }); o.front = [q.n, q.miss].join(); c.hit(b, 1, 0, 0, 0, { noTrait: true }); c.hit(b, 1, 0, 0, 0, { noTrait: true }); o.once = q.n;
    g.run.time += 1; c.hit(b, 1, 0, 0, 0, { noTrait: true }); o.next = q.n; g.run.time += 1; at(b, 0, -40); c.hit(b, 1, 0, 0, 0, { noTrait: true }); o.near = q.n; // 射手贴脸：没越过前排
    const t = q.t; o.t0 = t; return o;
  });
  // 暂停：时间不走，接着做还是同一局
  await page.evaluate(() => { const { T } = window; T.g.scene.resume(); });
  await page.waitForFunction(() => window.T.g.sys.isActive(), null, { timeout: 5000 });
  await page.evaluate(() => { const g = window.T.g; g.scene.pause(); g.scene.launch('Pause'); window.T.at = g.quiz.t; });
  await S.shot('quiz-pause', 900);
  R.thunder.pause = await page.evaluate(() => { const { T } = window, s = window.__ES.scene.getScene('Pause'), o = { still: T.g.quiz.t === T.at, n: T.g.quiz.n, leave: !!s.leaveBtn }; s.resumeGame(); return o; });
  await page.waitForFunction(() => window.T.g.quiz.t > window.T.at, null, { timeout: 8000, polling: 30 });
  R.thunder.win = await page.evaluate(() => { const { T } = window, { g, p } = T, q = g.quiz, c = T.w.owned.get('chain'); g.scene.pause(); c.update = () => {}; const o = { kept: q.n >= 2 }; for (let i = 0; i < 40 && !q.done; i++) { g.run.time += 1; const by = (tag) => g.enemies.list.filter((e) => !e.dead && q.side.get(e.serial) === tag), b = by('back')[0], f = by('front')[0]; f.x = p.x; f.y = p.y - 100; b.x = p.x; b.y = p.y - 260; c.hit(b, 1, 0, 0, 0, { noTrait: true }); } o.n = q.n; return o; });
  R.thunder.over = await over(); await S.shot('quiz-won');
  { const o = R.thunder; A(o.main === 'chain' && o.lv === 3 && o.hp === 160 && o.ch === 'wanderer' && !o.tal && o.n === '7,4' && o.front === '0,1' && o.once === 1 && o.next === 2 && o.near === 2 && o.pause.still && o.pause.leave && o.pause.n >= 2 && o.win.kept && o.win.n === 14 && o.over.won && o.over.record && o.over.best === o.over.sec, `电 ${JSON.stringify(o)}`); }
  await quiz('thunder');
  await page.evaluate(() => { const { T } = window, q = T.g.quiz; T.w.owned.get('chain').update = () => {}; q.t = q.def.time - 0.02; T.go(0.05); });
  R.thunder.lost = await over(); await S.shot('quiz-lost');
  A(!R.thunder.lost.won && /时间到了，还差 14 次/.test(R.thunder.lost.line), `电没过 ${JSON.stringify(R.thunder.lost)}`);

  // ---- 冰：真的让冰锥挡；站着不动也能数对 ----
  await quiz('ice');
  R.ice = await page.evaluate(() => {
    const { T } = window, { g } = T, q = g.quiz, o = {}; let bad = false;
    for (let i = 0; i < 60 * 3.2; i++) T.go(1 / 60); o.first = [q.fired, g.behaviors.stats.shots].join();
    for (let i = 0; i < 60 * 4; i++) { T.go(1 / 60); if (q.n !== (g.shotsBlocked || 0) - q.shots0) bad = true; } o.n = q.n; o.miss = q.miss; o.sum = q.n + q.miss === 14; o.same = !bad;
    g.shotsBlocked += 40; T.go(1 / 60); o.done = q.done && q.done.won; return o;
  });
  R.ice.over = await over();
  await quiz('ice');
  R.ice.lost = await page.evaluate(() => { const { T } = window, { g } = T, q = g.quiz; T.w.owned.get('orbit').update = () => {}; for (let i = 0; i < 60 * 40 && !q.done; i++) T.go(1 / 60); return { t: Math.round(q.t), line: q.done && q.done.line, won: q.done && q.done.won }; });
  R.ice.lostOver = await over();
  { const o = R.ice; A(o.first === '1,14' && o.sum && o.same && o.done && o.over.won && o.over.best === Math.min(31, o.over.sec) && o.lost.won === false && o.lost.t < 40 && /全拦住也不够/.test(o.lost.line), `冰 ${JSON.stringify(o)}`); }

  // ---- 暗 ----
  await quiz('void');
  R.void = await page.evaluate(() => {
    const { T } = window, { g, p } = T, q = g.quiz, w = T.w.owned.get('voidorb'), o = {}; w.update = () => {}; let hs = []; q.holes = () => hs; q.fill = () => {}; T.go(1 / 60);
    const L = g.enemies.list.filter((e) => q.side.get(e.serial) === 'L'), Rr = g.enemies.list.filter((e) => q.side.get(e.serial) === 'R'); o.n = [L.length, Rr.length].join();
    const put = (list, k, x) => list.forEach((e, i) => { e.x = p.x + (i < k ? x : 900); e.y = p.y - 400; });
    const step = (l, r, key) => { put(L, l, 300); put(Rr, r, 300); hs = key ? [{ key, x: p.x + 300, y: p.y - 400, r: 120 }] : []; q.pit(); return q.n; };
    const a = {}, b = {}; o.one = step(6, 0, a); o.close = step(6, 3, a); o.both = step(4, 4, a); o.again = step(5, 5, a); step(0, 0, null); o.reuse = step(4, 4, a); step(0, 0, null); step(6, 0, b); step(0, 0, null); o.miss = q.miss; return o;
  });
  R.void.real = await page.evaluate(() => { const { T } = window, { g } = T, q = g.quiz, a = g.actives; delete q.holes; q.score = () => {}; const w = T.w.owned.get('voidorb'); delete w.update; T.go(6); const auto = q.holes().length; a.cd = 0; a.trigger(); T.go(0.4); delete q.score; return { auto, act: q.holes().some((h) => h.key === (a.fx && a.fx.s)) }; });
  { const o = R.void; A(o.n === '9,9' && o.one === 0 && o.close === 0 && o.both === 1 && o.again === 1 && o.reuse === 2 && o.miss === 1 && o.real.act, `暗 ${JSON.stringify(o)}`); }
  R.void.win = await page.evaluate(() => { const q = window.T.g.quiz; q.score(q.def.goal); return q.done && q.done.won; });
  R.void.over = await over();
  await quiz('void');
  await page.evaluate(() => { const { T } = window, p = T.p; delete p.takeDamage; T.go(1 / 60); p.invuln = 0; p.takeDamage(1e6, 'contact', '史莱姆'); T.go(1 / 60); });
  R.void.lost = await over();
  A(R.void.win && R.void.over.won && !R.void.lost.won && /被打倒了/.test(R.void.lost.line) && /史莱姆撞的/.test(R.void.lost.why || ''), `暗 过 / 倒下 ${JSON.stringify(R.void)}`);
  R.save = await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'), { Quizzes } = await import('./src/systems/quiz.js'); const o = { gold: Save.gold === window.__gold, keys: Object.keys(Save.data.quiz).sort().join() }; const v = Save.data.quiz.void; o.slow = Quizzes.pass('void', v + 5); o.kept = Save.data.quiz.void === v; o.fast = Quizzes.pass('void', v - 1 || 1); return o; });
  A(R.save.gold && R.save.keys === 'ice,thunder,void' && !R.save.slow && R.save.kept, `存档 ${JSON.stringify(R.save)}`);

  // ---- 战后一句话 ----
  await S.start(['why'], { stage: 3, main: 'flame' });
  R.explain = await page.evaluate(async () => {
    const { T } = window, { g, p } = T, { bestPart, whyDown } = await import('./src/systems/explain.js'), L = g.combat.ledger, o = {}; delete p.takeDamage; p.hp = p.stats.maxHp = 1e5;
    o.none = [bestPart(g), whyDown(g)]; T.learn('fire'); T.learn('wind'); g.run.time = 192; T.fuse('fire+wind'); g.run.time = 300; p.hp = p.stats.maxHp = 1e5; // 学技能会重算血量
    const name = [...g.weapons.owned.values()].find((w) => w.fusion).fusion.name; o.name = name; L.src.clear(); L.src.set(name, { eff: 600, over: 0, hits: 1, kills: 12, direct: 600, secondary: 0 }); L.src.set('别的', { eff: 400, over: 0, hits: 1, kills: 3, direct: 400, secondary: 0 }); o.fuse = bestPart(g);
    L.src.clear(); for (const k of 'abcde') L.src.set(k, { eff: 100, over: 0, hits: 1, kills: 1, direct: 100, secondary: 0 }); o.flat = bestPart(g); g.shotsBlocked = 45; o.shots = bestPart(g); g.shotsBlocked = 0;
    const hurt = (n, k, f) => { p.invuln = 0; p.takeDamage(n, k, f); }; hurt(500, 'contact', '史莱姆'); g.run.time = 320; hurt(60, 'shot', '毒蟾'); hurt(30, 'contact', '史莱姆'); o.why = whyDown(g); hurt(60, 'contact', '蝙蝠'); hurt(50, 'skill', '首领'); o.mixed = whyDown(g);
    g.resumeSnap = {}; g.shotsBlocked = 45; o.resumed = bestPart(g); g.resumeSnap = null; return o;
  });
  { const o = R.explain; A(o.none.every((x) => x === null) && o.fuse === `「${o.name}」3:12 合成后打掉 60% 的伤害，打死 12 只` && o.flat === null && o.shots === '一共拦下 45 发子弹' && /^最后 8 秒掉的血，67% 是毒蟾的子弹打的。带上冰能拦子弹$/.test(o.why) && o.mixed === null && o.resumed === '继续以后，一共拦下 45 发子弹', `战后一句话 ${JSON.stringify(o)}`); }
  await page.evaluate(() => { const { T } = window, { g, p } = T; p.hurtLog.length = 0; p.hp = 10; p.invuln = 0; g.shotsBlocked = 45; p.takeDamage(50, 'shot', '毒蟾'); g.scene.resume(); });
  await page.waitForFunction(() => { const s = window.__ES.scene.getScene('GameOver'); return s.sys.isActive() && s.whyLine; }, null, { timeout: 15000, polling: 50 }).catch(() => A(false, '结算页没有写原因'));
  R.page = await page.evaluate(() => { const s = window.__ES.scene.getScene('GameOver'); return [s.whyLine, s.bestLine].map((t) => t && [t.text, Math.round(t.y), t.displayWidth <= 660]); });
  await S.shot('quiz-why', 900);
  await S.start([], { stage: 3, main: 'flame' });
  await page.evaluate(() => { const { T } = window, { g, p } = T; delete p.takeDamage; g.shotsBlocked = 90; p.hp = 10; p.invuln = 0; p.takeDamage(50, 'shot', '毒蟾'); g.scene.resume(); });
  await page.waitForFunction(() => { const s = window.__ES.scene.getScene('GameOver'); return s.sys.isActive() && s.reportButton; }, null, { timeout: 15000, polling: 50 });
  R.plain = await page.evaluate(() => { const s = window.__ES.scene.getScene('GameOver'); return [!!s.whyLine, !!s.bestLine]; });
  A(R.page[0] && R.page[1] && R.page[0][2] && !R.plain[0] && !R.plain[1], `结算页 ${JSON.stringify([R.page, R.plain])}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
