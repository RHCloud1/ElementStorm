// 刻印（T-126 / T-127 试验 seal）：
//   off     没打开：不登记、没有按钮、被盖住的词缀照常算、战斗里没有效果
//   book    旧档橙色核心自动登记、不动核心；第三枚定向核心也解锁；登记几次都一样
//   carve   紫色核心刻一次扣一次、盖住一条、取下恢复、不退；没发现 / 碎片不够 / 白绿蓝不行；盖住的那条不算、不能洗；别的条重洗不影响
//   run     一局里的那份：带刻印、少一条；换主角不多按钮；续局不重复处理
//   rod     引雷针：麻住的怪优先跳、不占跳数最多 3 次、4 秒后失效；没有刻印照旧；主角被融合用掉后照样有
//   step    踏霜：走过去撞碎冻住的普通怪（有抗性的也碎），精英 / 首领不碎；没刻印走过去没事
//   pit     归寂：开着再按一次坍缩一次、伤害按只数封顶、不刷新冷却、按第三次没用；没刻印按不动
//   train   训练场能借、不动存档
// 用法（CI：tools/test/ci.sh）：node check-seals.mjs [url] [outDir] → 打印 JSON（errors 为空即通过），截图 seal-*.png。
/**
 * @module M08
 * @feature ES-SEAL-01.t, ES-SEAL-02.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends systems/seals.js, systems/runes.js, systems/main-actives.js, weapons/chain.js, scenes/RuneScene.js, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
// 存档里放好核心：list = [[元素, 档, 词缀, 盖住第几条]]，on = 带着第几枚
const bag = (list, on = [], more = {}) => page.evaluate(async ({ list, on, more }) => {
  const { Save } = await import('./src/systems/save.js'), d = Save.data;
  d.runes = { list: list.map(([el, q, l, s], i) => ({ id: i + 1, el, q, l, ...(s >= 0 ? { s } : {}) })), on: on.map((i) => i + 1), next: list.length + 1, seen: 99, wait: [], auto: 0 };
  d.shards = { thunder: 500, ice: 500, void: 500 }; d.trials = more.trials || []; d.hunt = more.hunt || { el: null, wins: {}, got: {} };
}, { list, on, more });
const five = [['dmg', 2], ['trait', 3], ['card', 1], ['main', 3], ['hp', 2]], four = five.slice(0, 4);
try {
  // ---- 关着 ----
  await bag([['thunder', 5, five], ['ice', 4, four, 3]], [0, 1]);
  R.off = await page.evaluate(async () => { const { Seals } = await import('./src/systems/seals.js'), { Runes } = await import('./src/systems/runes.js'); return { sync: Seals.sync().length, known: Runes.data().known, lines: Runes.lines(Runes.get(2)).length, carve: Seals.engrave(2, 0) }; });
  await S.start([], { stage: 3, main: 'chain' });
  R.off.live = await page.evaluate(() => { const { T } = window; return { runes: T.g.run.runes.map((r) => [r.l.length, !!r.seal].join()).join('|'), sealed: T.g.actives.sealed('thunder') }; });
  A(R.off.sync === 0 && !R.off.known && R.off.lines === 4 && !R.off.carve && R.off.live.runes === '5,false|4,false' && !R.off.live.sealed, `没打开 ${JSON.stringify(R.off)}`);

  // ---- 图鉴和工坊 ----
  await bag([['thunder', 5, five], ['thunder', 4, four], ['ice', 4, four], ['void', 3, four.slice(0, 3)], ['fire', 5, five]], [], { trials: ['seal'], hunt: { el: null, wins: {}, got: { ice: 2, 'ice+': 3 } } });
  R.book = await page.evaluate(async () => {
    const { Seals } = await import('./src/systems/seals.js'), { Runes } = await import('./src/systems/runes.js'), { Save } = await import('./src/systems/save.js'), o = {}, sh = () => Save.shards('thunder');
    const list = JSON.stringify(Runes.data().list); o.first = Seals.sync().join(); o.again = Seals.sync().length; o.same = JSON.stringify(Runes.data().list) === list; o.known = Runes.data().known.join();
    o.can = [1, 2, 3, 4, 5].map((id) => Seals.can(Runes.get(id))).join();
    const w0 = Runes.worth(Runes.get(2)), s0 = sh(); o.a = Seals.engrave(2, 1); o.cost = s0 - sh(); o.twice = Seals.engrave(2, 0); o.cost2 = s0 - sh(); o.lines = Runes.lines(Runes.get(2)).map(([k]) => k).join(); o.worth = w0 - Runes.worth(Runes.get(2));
    Runes.keep(2, 0, ['xp', 2]); o.still = Runes.lines(Runes.get(2)).map(([k]) => k).join(); o.off = Seals.remove(2); o.back = Runes.lines(Runes.get(2)).map(([k]) => k).join(); o.refund = s0 - sh();
    o.blue = Seals.engrave(4, 0); Save.data.shards.ice = 10; o.poor = Seals.engrave(3, 0); o.left = Save.shards('ice'); Save.data.shards.ice = 500;
    return o;
  });
  { const o = R.book; A(o.first === 'thunder,ice' && o.again === 0 && o.same && o.known === 'thunder,ice' && o.can === 'no,ok,ok,no,no' && o.a && o.cost === 60 && !o.twice && o.cost2 === 60 && o.lines === 'dmg,card,main' && o.worth === 3 && o.still === 'xp,card,main' && o.off && o.back === 'xp,trait,card,main' && o.refund === 60 && !o.blue && !o.poor && o.left === 10, `图鉴 / 工坊 ${JSON.stringify(o)}`); }
  // 界面：图鉴、详情、刻上
  await page.evaluate(() => { const sc = window.__ES.scene; sc.stop('Hud'); sc.getScene('Game').scene.start('Rune', { stage: 2 }); });
  await page.waitForFunction(() => { const s = window.__ES.scene.getScene('Rune'); return s.sys.isActive() && s.sealBtn && s.cells; }, null, { timeout: 15000, polling: 50 });
  await page.evaluate(() => window.__ES.scene.getScene('Rune').openSeals()); await S.shot('seal-book');
  R.ui = await page.evaluate(async () => { const s = window.__ES.scene.getScene('Rune'), { Runes } = await import('./src/systems/runes.js'), o = { book: s.sealBox.rows.map((r) => r.known).join() }; s.closeSeal(); s.open(Runes.get(3)); o.row = [s.detail.sealRow.state, s.detail.lines.filter(Boolean).length].join(); return o; });
  await S.shot('seal-detail-off');
  await page.evaluate(async () => { const s = window.__ES.scene.getScene('Rune'), { Runes } = await import('./src/systems/runes.js'); s.openEngrave(Runes.get(3)); }); await S.shot('seal-carve');
  R.ui.after = await page.evaluate(async () => { const s = window.__ES.scene.getScene('Rune'), { Runes } = await import('./src/systems/runes.js'); s.sealBox.rows[3].emit('pointerdown'); s.sealBox && s.sealBox.rows[3].emit('pointerup'); return { s: Runes.get(3).s, state: s.detail && s.detail.sealRow.state, wash: s.detail && s.detail.lines.filter(Boolean).length }; });
  await S.shot('seal-detail-on');
  A(R.ui.book === 'true,true,false' && R.ui.row === 'ok,4' && R.ui.after.s === 3 && R.ui.after.state === 'on' && R.ui.after.wash === 3, `界面 ${JSON.stringify(R.ui)}`);

  // ---- 引雷针 ----
  await bag([['thunder', 4, four, 3], ['ice', 5, five], ['void', 5, five]], [0, 1, 2], { trials: ['seal'] });
  await S.start(['seal'], { stage: 3, main: 'chain' });
  R.rod = await page.evaluate(() => {
    const { T } = window, { g, p, w } = T, a = g.actives, o = {}, c = w.owned.get('chain'); c.level = 5; w.update = () => {}; g.weapons.update = () => {};
    o.live = g.run.runes.map((r) => [r.el, r.l.length, !!r.seal].join()).join('|'); o.main = [a.cfg.short, a.sealed('thunder')].join();
    const line = (n, x0 = 60) => Array.from({ length: n }, (_, i) => T.mob(x0 + i * 28, 0));
    const run = (rods) => { g.enemies.releaseAll(); a.rods = null; const es = line(16); const far = T.mob(60 + 28, 95); T.go(1 / 60); c.stats.chains = 1; for (const i of rods) a.mark(es[i], 4); c.rodHops = 0; const hits = []; const real = c.hit.bind(c); c.hit = (e, ...r) => { hits.push(es.indexOf(e)); return real(e, 0.01, ...r.slice(1)); }; c._hit.clear(); c.strike(p.x, p.y, es[0]); c.hit = real; void far; return { n: hits.length, order: hits.join(' '), rod: c.rodHops }; };
    o.none = run([]); o.one = run([2]); o.many = run([1, 2, 3, 4, 5]);
    // 天雷真的会记上；到时间没了
    g.enemies.releaseAll(); a.rods = null; const es = line(4); a.cd = 0; a.trigger(); for (let i = 0; i < 130; i++) { T.go(1 / 60); } o.marked = es.filter((e) => a.isRod(e)).length; for (let i = 0; i < 260; i++) T.go(1 / 60); o.gone = es.filter((e) => a.isRod(e)).length;
    const snap = T.snap(); o.snap = snap.run.runes.map((r) => [r.l.length, r.seal].join()).join('|');
    return o;
  });
  { const o = R.rod; A(o.live === 'thunder,3,true|ice,5,true|void,5,true' && o.main === '天雷,true' && o.none.rod === 0 && o.one.n === o.none.n + 1 && o.one.rod === 1 && o.one.order.startsWith('0 2') && o.many.n === o.none.n + 3 && o.many.rod === 3 && o.marked === 4 && o.gone === 0 && o.snap === '3,1|5,1|5,1', `引雷针 ${JSON.stringify(o)}`); }
  // 主角被融合用掉以后，按钮和刻印还在；没带刻印的不记
  R.kept = await page.evaluate(() => { const { T } = window, { g, w } = T; g.enemies.releaseAll(); T.learn('light'); const ok = T.fuse('light+thunder'), a = g.actives; const e = T.mob(80, 0); a.cd = 0; a.rods = null; const t = a.trigger(); for (let i = 0; i < 60; i++) T.go(1 / 60); return { ok, kept: !!w.kept, t, mark: a.isRod(e) }; });
  A(R.kept.ok && R.kept.kept && R.kept.t && R.kept.mark, `主角被融合用掉以后 ${JSON.stringify(R.kept)}`);

  // ---- 踏霜 ----
  await S.start(['seal'], { stage: 3, main: 'orbit' });
  R.step = await page.evaluate(() => {
    const { T } = window, { g, p } = T, a = g.actives, o = {}; g.weapons.update = () => {}; T.w.owned.get('orbit').level = 5;
    const go = (seal) => { g.enemies.releaseAll(); g.run.runes.forEach((r) => { r.seal = seal; }); const n = T.mob(150, 0), hard = T.mob(150, 38, { type: 'beetle' }), el = T.mob(150, -38, { elite: true }), far = T.mob(-250, 0); T.go(1 / 60); a.cd = 0; a.trigger(); T.go(0.1); const ice = [n, hard, el, far].map((e) => e.frozen > 0).join(), sn = [n, hard, el, far].map((e) => e.serial); p.sprite.setPosition(p.x + 150, p.y); T.go(0.05); const dead = [n, hard, el, far].map((e, i) => e.dead || e.serial !== sn[i]).join(); p.sprite.setPosition(p.x - 150, p.y); T.go(4); return { ice, dead, el: el.dead }; };
    o.on = go(1); o.off = go(0); return o;
  });
  { const o = R.step; A(o.on.ice === 'true,true,true,true' && o.on.dead === 'true,true,false,false' && !o.on.el && o.off.dead === 'false,false,false,false', `踏霜 ${JSON.stringify(o)}`); }

  // ---- 归寂 ----
  await S.start(['seal'], { stage: 3, main: 'voidorb' });
  R.pit = await page.evaluate(() => {
    const { T } = window, { g } = T, a = g.actives, o = {}; g.weapons.update = () => {}; T.w.owned.get('voidorb').level = 5;
    const go = (n, seal = 1) => { g.enemies.releaseAll(); a.fx = null; g.run.runes.forEach((r) => { r.seal = seal; }); const es = Array.from({ length: n }, (_, i) => T.mob(260 + (i % 6) * 12, Math.floor(i / 6) * 12)); T.go(1 / 60); a.cd = 0; a.trigger(); T.go(0.2); const early = a.trigger(); T.go(0.3); const cd = a.cd, h = es.map((e) => e.hp), again = a.trigger(), d = Math.round(Math.max(...es.map((e, i) => h[i] - e.hp))), s = a.fx && a.fx.s, third = a.trigger(); T.go(0.1); return { early, again, third, caught: s && s.caught, d, over: !a.fx, cd: Math.abs(a.cd - cd) < 0.2 }; };
    o.few = go(4); o.lots = go(40); o.none = go(4, 0); return o;
  });
  { const o = R.pit; A(!o.few.early && o.few.again && !o.few.third && o.few.caught === 4 && o.few.over && o.few.cd && o.lots.caught === 20 && Math.abs(o.lots.d / o.few.d - 240 / 96) < 0.15 && !o.none.again, `归寂 ${JSON.stringify(o)}`); }
  await page.evaluate(() => { const { T } = window, { g } = T, a = g.actives; g.enemies.releaseAll(); g.run.runes.forEach((r) => { r.seal = 1; }); a.fx = null; for (let i = 0; i < 14; i++) T.mob(230 + (i % 4) * 26, -60 + Math.floor(i / 4) * 34); T.go(1 / 60); a.cd = 0; a.trigger(); T.go(0.9); g.scene.resume(); });
  await page.waitForFunction(() => window.__ES.scene.getScene('Hud').actCd?.text === '坍缩', null, { timeout: 8000, polling: 30 }).catch(() => A(false, '按钮上要写「坍缩」'));
  await S.shot('seal-pit', 50);

  // ---- 训练场借用 ----
  await bag([], []);
  await S.start([], { stage: 1, main: 'chain', training: true, trial: true });
  R.train = await page.evaluate(async () => { const { T } = window, { Save } = await import('./src/systems/save.js'), a = T.g.actives, o = { before: a.sealed('thunder') }; T.g.training.seals.add('thunder'); o.after = a.sealed('thunder'); o.save = JSON.stringify(Save.data.runes.known || null); return o; });
  A(!R.train.before && R.train.after && R.train.save === 'null', `训练场 ${JSON.stringify(R.train)}`);
  await S.shot('seal-train', 600);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
