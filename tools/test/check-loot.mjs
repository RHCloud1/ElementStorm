// 核心整理（ES-LOOT-01，第三轮 T-140～T-145；systems/loot-plan.js、scenes/loot-view.js）。屏幕 360×740，全程真的点。
//   - 去哪刷：九种元素都有去处；锁着 / 没能量 / 免费写得对；次数和定向的记录一致；看的时候不写存档；点一关只定位，回来还在原来的筛选和页
//   - 战后只看一枚：先定向，再是第一次拿到的紫色以上；分解掉的不拿出来；满仓放待领取；同一次结算只弹一次；杀进程不丢
//   - 换装前：同元素互斥、伤害到顶、主角不是它，三种情况数对得上；看不写档；换完下一局的真实数字和预告一样
//   - 两套搭配：编号不变就认得；缺了哪枚说清楚；批量分解拆不到；从搭配里拿掉要点两次
//   - 搭配里的核心一直受保护（T-147）：推荐试玩、原版规则、手动关、重启、恢复设置都一样；批量候选、预览、直接传编号都拆不到，碎片不变
//   - 分解以后够不够重洗：和价格同一份；刻印发现过就一直在
//   - 无尽结算：到了哪一档、下一档还差多久、给什么
/**
 * @module M08
 * @feature ES-LOOT-01.t
 * @owner Claude（主要开发者）
 * @status REVIEW
 * @contract 见文件头
 * @depends tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv, { viewport: { width: 360, height: 740 } }), { page, A, shot } = S, R = {};
const js = (fn, arg) => page.evaluate(fn, arg), wait = (fn, arg, ms = 20000) => page.waitForFunction(fn, arg, { timeout: ms, polling: 60 });
const active = (k) => wait((k) => window.__ES.scene.getScene(k)?.sys.isActive(), k);
// 点一个东西：expr 在页面里算出那个按钮（window.X 里的写法），按它现在的位置真的点下去
const tap = async (expr, note = expr) => {
  await page.waitForTimeout(330); // 弹窗浮上来、防误点那一下
  const p = await js((expr) => { const o = new Function('X', 'sc', `return ${expr}`)(window.X, (k) => window.__ES.scene.getScene(k)); if (!o || !o.active) return null; const m = o.getWorldTransformMatrix(), c = window.__ES.canvas.getBoundingClientRect(), k = c.width / 720, h = o.input && o.input.hitArea; return { x: c.left + m.tx * k, y: c.top + m.ty * k, tall: h ? h.height * k : 0 }; }, expr);
  A(!!p, `找不到 ${note}`);
  if (!p) return null;
  await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.waitForTimeout(60); await page.mouse.up(); await page.waitForTimeout(160);
  return p;
};
const TRIALS = ['loot', 'hunt', 'seal'];
const boot = () => js(async () => {
  const f = (n) => import(`./src/systems/${n}.js`), X = (window.X = { Save: (await f('save')).Save, Energy: (await f('energy')).Energy, Farm: (await f('farm')).Farm, Hunt: (await f('hunt')).Hunt, Seals: (await f('seals')).Seals, Runes: (await f('runes')).Runes, L: await f('loot-plan'), C: await import('./src/config/runes.js'), F: await import('./src/config/farm.js'), ST: await import('./src/config/stages.js') });
  X.day = new Date(2026, 11, 27, 9).getTime(); X.Energy.clock = () => X.day;
  window.__ES.registry.set('storm-entered', true);
  X.add = (el, q, l, more = {}) => { const r = X.Runes.add({ el, q, l, ...more }).rune; return r.id; };
  X.reset = (top = 9, trials = ['loot', 'hunt', 'seal']) => {
    const d = X.Save.data; X.Save.setRun(null); d.best = {};
    for (let n = 1; n < top; n++) X.Save.record(n, { time: 400, kills: 1, cleared: true, stars: 3 });
    d.unlocked = top; d.runes = { list: [], on: [], next: 1, seen: 0 }; d.shards = {}; delete d.hunt; d.energy = null; d.trials = trials; d.lastStage = 1; X.Energy.data().value = 100; X.Save.flush();
  };
  X.same = (fn) => { const look = () => JSON.stringify({ ...X.Save.data, energy: null }), a = look(), r = fn(); return [r, look() === a]; }; // 能量自己会按时间记账，不算在内
});
const go = async (key, data = {}) => { await js(({ key, data }) => { const sc = window.__ES.scene; window.__made = null; sc.getScene(key).events.once('create', () => { window.__made = key; }); for (const k of ['Hud', 'GameOver', 'Pause', 'LevelUp']) if (sc.isActive(k) || sc.isPaused(k)) sc.stop(k); const g = sc.getScene('Game'), from = g.sys.isActive() || g.sys.isPaused() ? g : sc.getScenes(true)[0]; from.scene.start(key, data); }, { key, data }); await wait((k) => window.__made === k, key); await active(key); await page.waitForTimeout(150); };
// 结算页开了一秒（按游戏里的时间，测试机帧率低）：该弹的已经弹了
const settled = async () => { await active('GameOver'); await js(() => { const s = window.__ES.scene.getScene('GameOver'); window.__t0 = s.time.now; }); await wait(() => window.__ES.scene.getScene('GameOver').time.now - window.__t0 > 1000); await page.waitForTimeout(250); };
// 真的打赢一关：开局、清场、等结算页
const win = async (stage, trials = TRIALS) => {
  await S.start(trials, { stage, main: 'chain', seed: 14100 + stage });
  await js(() => { const { T } = window; T.go(1 / 60); T.g.enemies.releaseAll(); T.g.run.victory = true; T.g.endRun(true); T.g.scene.resume(); });
  await settled();
};
try {
  await boot();

  // ---- 去哪刷：账 ----
  R.where = await js(() => {
    const { X } = window, o = { bad: [] }, els = X.C.RUNE_ELEMENTS;
    X.reset(9); X.Hunt.data().wins = { thunder: 2, 'thunder+': 1, ice: 1 };
    const [all, kept] = X.same(() => els.map((el) => [el, X.L.where(el)])); o.kept = kept;
    for (const [el, rows] of all) {
      if (!rows.length) o.bad.push(`${el} 没有去处`);
      for (const r of rows) { const st = X.ST.stageAt(r.n), h = r.n > 7; if (!X.F.dropsOf(st).includes(el) || r.hard !== h || r.open !== (r.n <= 9) || r.left !== 3 - X.Hunt.wins(el, h) || r.orange !== Math.max(1, Math.round(X.C.oddsAt(r.n)[4]))) o.bad.push(`${el} ${JSON.stringify(r)}`); }
    }
    o.normal = els.every((el) => { const want = [1, 2, 3, 4, 5, 6, 7].filter((n) => X.F.dropsOf(X.ST.stageAt(n)).includes(el)); return want.every((n) => X.L.where(el).some((r) => r.n === n)); });
    const at = (el, n) => X.L.where(el).find((r) => r.n === n), els2 = X.F.dropsOf(X.ST.stageAt(2));
    o.free = at(els2[0], 2).note; for (let i = 1; i <= 7; i++) X.Energy.useFree(i); o.paid = at(els2[0], 2).note;
    X.Energy.data().value = 3; const dry = at(els2[0], 2); o.dry = [dry.pays, dry.note]; X.Energy.data().value = 100;
    X.reset(2); const far = X.L.where(X.F.dropsOf(X.ST.stageAt(5))[0]).find((r) => r.n === 5); o.lock = [far.open, far.pays, far.note]; o.first = at(els2[0], 2).core;
    X.reset(9, ['loot']); o.noHunt = X.L.where('thunder').every((r) => r.left === null && r.wins === null);
    return o;
  });
  const W = R.where;
  A(!W.bad.length && W.normal && W.kept, `每种元素都写对了去处，看的时候不写存档 ${JSON.stringify(W)}`);
  A(/不用能量/.test(W.free) && /要 \d+ 点能量/.test(W.paid) && !W.dry[0] && /不掉/.test(W.dry[1]) && !W.lock[0] && !W.lock[1] && /先通关第 4 关/.test(W.lock[2]) && W.first && W.noHunt, `免费、要能量、没能量、没解锁分开写 ${JSON.stringify(W)}`);

  // ---- 去哪刷：核心页 → 定位 → 回来 ----
  await js(() => { const { X } = window; X.reset(9); X.Hunt.aim('ice'); X.Hunt.data().wins = { thunder: 2 }; for (let i = 0; i < 26; i++) X.add('thunder', 1 + (i % 3), [['dmg', 1], ['hp', 1], ['speed', 1]].slice(0, 1 + (i % 3))); });
  await go('Rune', { stage: 1 });
  await tap("sc('Rune').filters.find((f) => f.el === 'thunder').box"); await tap("sc('Rune').pager[1]");
  R.at = await js(() => { const s = window.__ES.scene.getScene('Rune'); return [s.filter, s.page]; });
  await tap("sc('Rune').lootBtns.where"); await shot('loot-where', 350);
  R.box = await js(() => { const b = window.__ES.scene.getScene('Rune').lootBox; return { el: b.el, rows: b.rows.map((r) => [r.n, r.open, r.left]), aim: !!b.aim }; });
  A(R.at.join() === 'thunder,1' && R.box.el === 'thunder' && R.box.aim && R.box.rows.some(([, open, left]) => open && left === 1), `筛着电点进来就是电 ${JSON.stringify([R.at, R.box])}`);
  await tap("sc('Rune').lootBox.aim"); R.aim = await js(() => [window.X.Hunt.el, !!window.__ES.scene.getScene('Rune').lootBox.aim]); A(R.aim.join() === 'thunder,false', `改成刷电 ${R.aim}`);
  await tap("sc('Rune').lootBox.rows.find((r) => r.open).box"); await active('Menu');
  R.loc = await js(() => { const m = window.__ES.scene.getScene('Menu'), g = window.__ES.scene.getScene('Game'); return { sel: m.sel, game: g.sys.isActive(), run: !!window.X.Save.data.run, energy: window.X.Energy.value }; });
  A(R.loc.sel === R.box.rows.find((r) => r[1])[0] && !R.loc.game && !R.loc.run && R.loc.energy === 100, `只定位、不开战、不扣能量 ${JSON.stringify(R.loc)}`);
  await go('Rune', { stage: 1 }); R.back = await js(() => { const s = window.__ES.scene.getScene('Rune'); return [s.filter, s.page]; }); A(R.back.join() === 'thunder,1', `回来还在电那一筛、第二页 ${R.back}`);
  await go('Rune', { stage: 1 }); R.once = await js(() => window.__ES.scene.getScene('Rune').filter); A(R.once === null, '只记一次，下次照常从头');
  // 图鉴
  await js(() => { window.X.Save.data.trials = ['loot', 'hunt', 'atlas']; });
  await go('Codex', { tab: 'elements' });
  await js(() => { const s = window.__ES.scene.getScene('Codex'); s.rows.find((r) => r.fn).fn(); }); await tap("sc('Codex').atlasHits.where"); await shot('loot-codex', 350);
  R.codex = await js(() => { const s = window.__ES.scene.getScene('Codex'); return !!s.whereBox && s.whereBox.rows.length; });
  await js(() => window.__esBack()); await page.waitForTimeout(300);
  R.codexBack = await js(() => { const s = window.__ES.scene.getScene('Codex'); return [s.sys.isActive(), s.whereBox === null, s.bookBox && s.bookBox.active, s.tab]; }); A(R.codex > 0 && R.codexBack.join() === 'true,true,true,elements', `图鉴里看完返回，还在那个元素 ${JSON.stringify([R.codex, R.codexBack])}`);
  await tap("sc('Codex').atlasHits.where"); await tap("sc('Codex').whereBox.rows.find((r) => r.open).box"); await active('Menu'); await go('Codex'); R.codexAt = await js(() => window.__ES.scene.getScene('Codex').tab); A(R.codexAt === 'elements', `从图鉴定位出去，回来还在元素那一页 ${R.codexAt}`);

  // ---- 战后只看一枚：怎么挑 ----
  R.best = await js(() => {
    const { X } = window, o = {}; X.reset(9);
    const mk = (el, q) => X.Runes.add({ el, q, l: [['dmg', 1]] }).rune, b = (w) => { const r = X.L.best({ won: true, ...w }); return r ? `${r.why}:${r.rune.el}${r.rune.q}${r.wait ? ':待领' : ''}` : null; };
    const a = mk('fire', 4), t = mk('thunder', 1), blue = mk('ice', 3);
    o.aim = b({ rune: a, hunt: { rune: t } }); o.miss = b({ rune: a, hunt: { rune: null, left: 2 } }); o.blue = b({ rune: blue, hunt: null }); o.cut = b({ rune: a, hunt: { rune: { id: 999, el: 'thunder', q: 1 }, scrap: { n: 5 } } }); o.ghost = b({ rune: { id: 998, el: 'void', q: 5 } }); o.lost = X.L.best({ won: false, rune: a }); o.none = X.L.best(null);
    const a2 = mk('fire', 4); o.again = b({ rune: a2 }); const top = mk('fire', 5); o.higher = b({ rune: top });
    while (X.Runes.data().list.length < X.C.RUNE.bag) mk('earth', 1); const w = mk('wind', 5); o.wait = b({ rune: w });
    return o;
  });
  const B = R.best;
  A(B.aim === 'aim:thunder1' && B.miss === 'new:fire4' && B.blue === null && B.cut === 'new:fire4' && B.ghost === null && B.lost === null && B.none === null && B.again === null && B.higher === 'new:fire5' && B.wait === 'new:wind5:待领', `先定向、再第一次的紫以上、分解的不拿出来 ${JSON.stringify(B)}`);

  // ---- 真的打赢 → 比较 → 换上 → 下一局 ----
  await js(() => { const { X } = window; X.reset(9); X.add('thunder', 2, [['dmg', 1], ['hp', 1]]); X.add('fire', 2, [['trait', 1], ['main', 1]]); X.Runes.equip(1); X.Runes.equip(2); X.L.Kits.save(0); X.Hunt.aim('thunder'); X.Hunt.data().wins = { thunder: 2 }; });
  await win(2); await shot('loot-best', 1200);
  R.win = await js(() => { const { X } = window, s = window.__ES.scene.getScene('GameOver'), b = s.lootBox; return b ? { why: b.best.why, el: b.best.rune.el, id: b.best.rune.id, held: !!X.Runes.get(b.best.rune.id), n: X.Runes.data().list.length, disk: JSON.parse(localStorage.getItem('es.save')).runes.list.some((r) => r.id === b.best.rune.id) } : null; });
  A(R.win && R.win.why === 'aim' && R.win.el === 'thunder' && R.win.held && R.win.disk, `定向得到的那枚拿出来看，早就写进存档 ${JSON.stringify(R.win)}`);
  await tap("sc('GameOver').lootBox.go"); await shot('loot-compare', 350);
  R.plan = await js(() => { const { X } = window, p = window.__ES.scene.getScene('GameOver').lootBox.sub.p; return { rows: p.rows, out: p.out.map((r) => r.id), into: p.into.map((r) => r.id), on: X.Runes.data().on.slice() }; });
  A(R.plan.on.join() === '1,2' && R.plan.out.join() === '1' && R.plan.into[0] === R.win.id, `看的时候没有换 ${JSON.stringify(R.plan)}`);
  await tap("sc('GameOver').lootBox.sub.main"); await page.waitForTimeout(200);
  R.worn = await js(() => { const s = window.__ES.scene.getScene('GameOver'); return { on: window.X.Runes.data().on.slice(), shut: s.lootBox === null, over: s.sys.isActive(), disk: JSON.parse(localStorage.getItem('es.save')).runes.on }; });
  A(R.worn.on.join() === `${R.win.id},2` && R.worn.disk.join() === R.worn.on.join() && R.worn.shut && R.worn.over, `换上了，还在结算页 ${JSON.stringify(R.worn)}`);
  // 通关后接着打无尽再结算：不再弹一次
  await js(() => { const g = window.__ES.scene.getScene('Game'); g.startEndless(); g.run.time += 299; g.endRun(false); }); await settled(); await shot('loot-tier', 100);
  R.twice = await js(() => { const s = window.__ES.scene.getScene('GameOver'), box = (o) => o && o.getBounds(); const e = box(s.endlessLine), t = box(s.tierLine), r = s.reviveBtn && s.reviveBtn.y - 55; return { box: s.lootBox, tier: s.tierLine && s.tierLine.text, gap: t ? [t.top - e.bottom, r ? r - t.bottom : 99] : null, n: window.X.Runes.data().list.length }; });
  A(R.twice.box === null && R.twice.n === R.win.n, `同一次结算只弹一次、不多发 ${JSON.stringify(R.twice)}`);
  A(/再坚持 0?0:01 到 5 分钟：精华 10/.test(R.twice.tier || '') && R.twice.gap && R.twice.gap.every((g) => g >= 0), `下一档写对了、不压字 ${JSON.stringify(R.twice)}`);
  // 下一局：真实的数和预告一样
  await S.start(TRIALS, { stage: 2, main: 'chain', seed: 14200 });
  R.real = await js((rows) => {
    const { X, T } = window; T.go(1 / 60);
    const live = X.Runes.live.find((r) => r.el === 'thunder'), val = (key) => { const ln = live.l.find(([k]) => k === key); if (key === 'dmg') return Math.round((X.Runes.dmgOf.thunder || 0) * 100); return ln ? X.C.valueOf('thunder', ln) : 0; };
    return { bad: rows.filter((r) => r.el === 'thunder' && val(r.key) !== r.b).map((r) => [r, val(r.key)]), n: rows.length, live: live && live.l };
  }, R.plan.rows);
  A(R.real.live && R.real.n > 0 && !R.real.bad.length, `下一局的真实数字和预告一样 ${JSON.stringify(R.real)}`);
  // 不喜欢：一下换回原来那套，这一局手上的不变
  R.undo = await js(() => { const { X } = window, live = JSON.stringify(X.Runes.live), ok = X.L.Kits.wear(0); return [ok, X.Runes.data().on.join('+'), JSON.stringify(X.Runes.live) === live].join(); });
  A(R.undo === 'true,1+2,true', `恢复旧搭配 ${R.undo}`);

  // ---- 满仓：收下也收不进，稍后整理，杀掉再开都还在 ----
  await js(() => { const { X } = window; X.reset(9); while (X.Runes.data().list.length < X.C.RUNE.bag) X.add('earth', 1, [['hp', 1]]); X.Hunt.aim('thunder'); X.Hunt.data().wins = { thunder: 2 }; });
  await win(2);
  R.full = await js(() => { const s = window.__ES.scene.getScene('GameOver'), b = s.lootBox && s.lootBox.best; return b && { wait: b.wait, id: b.rune.id, w: window.X.Runes.waiting.length }; }); A(R.full && R.full.wait && R.full.w >= 1, `满仓放待领取 ${JSON.stringify(R.full)}`);
  await tap("sc('GameOver').lootBox.go"); R.fullPlan = await js(() => { const b = window.__ES.scene.getScene('GameOver').lootBox.sub; return b.main.label.text; }); A(R.fullPlan === '知道了', `满仓不能直接带，说清楚 ${R.fullPlan}`);
  await js(() => window.__esBack()); await page.waitForTimeout(250); await tap("sc('GameOver').lootBox.take");
  R.kept = await js((id) => { const { X } = window; return { box: window.__ES.scene.getScene('GameOver').lootBox, w: X.Runes.waiting.some((r) => r.id === id), n: X.Runes.data().list.length }; }, R.full.id); A(R.kept.box === null && R.kept.w && R.kept.n === 60, `收不下就还在待领取，一枚不丢 ${JSON.stringify(R.kept)}`);
  await page.reload(); await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 60000 }); await boot(); R.killed = await js((id) => window.X.Runes.waiting.some((r) => r.id === id), R.full.id); A(R.killed, '杀掉再开，还在待领取');

  // ---- 换装前：互斥 / 到顶 / 主角不是它 / 刻印 / 学会才算 ----
  R.diff = await js(() => {
    const { X } = window, o = {}, S0 = X.Save; X.reset(9); X.Seals.sync();
    const hero = X.Runes.hero, other = ['fire', 'ice', 'thunder', 'void'].find((e) => e !== hero);
    const a = X.add(other, 4, [['dmg', 3], ['hp', 2], ['speed', 1], ['card', 1]]), b = X.add(other, 3, [['dmg', 2], ['main', 3], ['xp', 1]]), c = X.add(hero, 1, [['main', 2]]); X.Runes.equip(a);
    const look = (id) => X.same(() => X.L.plan(X.Runes.equipped(), X.L.afterEquip(X.Runes.get(id)))), [p, kept] = look(b); o.kept = kept;
    const row = (k) => { const x = p.rows.find((r) => r.key === k); return x ? [x.a, x.b] : null; };
    o.same = [p.out.map((r) => r.id), p.into.map((r) => r.id)].join('|') === `${a}|${b}`; o.dmg = row('dmg'); o.hp = row('hp'); o.main = row('main'); o.gone = p.gone.map((x) => x.key).join(); o.idle = p.idle.map((x) => [x.key, x.n, x.why]); o.later = p.later.map((x) => x.keys.join()).join();
    o.hero = look(c)[0].rows.map((r) => [r.key, r.a, r.b]).join(); o.heroKeep = X.L.afterEquip(X.Runes.get(c)).length;
    // 伤害封顶：研修 + 力量天赋已经吃掉大半
    const room = X.Runes.room; X.Runes.room = () => 0.05; const q = look(b)[0], d = q.rows.find((r) => r.key === 'dmg') || null; o.cap = [X.Runes.real(other, ['dmg', 3]).n, X.Runes.real(other, ['dmg', 2]).n, d, q.idle.some((x) => x.key === 'dmg' && /到顶/.test(x.why))]; X.Runes.room = room;
    // 刻印：橙色电核心换成普通电核心
    const e1 = X.add('thunder', 5, [['dmg', 3], ['trait', 2], ['hp', 2], ['guard', 2], ['xp', 2]]), e2 = X.add('thunder', 3, [['dmg', 3], ['trait', 3], ['hp', 3]]); X.Seals.sync(); if (!X.Runes.isOn(e1)) X.Runes.equip(e1); const g = X.L.plan(X.Runes.equipped(), X.L.afterEquip(X.Runes.get(e2))); o.seal = [g.sealOut.join(), g.sealIn.join()]; o.words = X.L.planLines(g, { seals: { thunder: { name: '引雷针' } } }).map((l) => l.text); o.bad = o.words.filter((t) => /undefined|NaN|\d\.\d/.test(t));
    void S0; return o;
  });
  const D = R.diff;
  A(D.kept && D.same && D.dmg.join() === '10,7' && D.hp.join() === '6,0' && D.gone === 'card,hp,speed' && D.main === null && D.idle.some(([k, n, why]) => k === 'main' && n === 0 && /用不上/.test(why)) && /xp/.test(D.later), `同元素互斥、整条没了、主角不是它 ${JSON.stringify(D)}`);
  A(D.hero === 'main,0,9' && D.heroKeep === 2 && D.cap[0] === 5 && D.cap[1] === 5 && D.cap[2] === null && D.cap[3], `主角自己的算数；到顶以后一样就不列 ${JSON.stringify(D)}`);
  A(D.seal.join() === 'thunder,' && D.words.some((t) => t.includes('引雷针')) && !D.bad.length, `刻印会一起换下 ${JSON.stringify(D.words)}`);

  // ---- 两套搭配 ----
  R.kits = await js(() => {
    const { X } = window, K = X.L.Kits, N = X.Runes, o = {}; X.reset(9);
    const id = ['fire', 'ice', 'wind', 'water', 'void'].map((el, i) => X.add(el, 1 + (i % 2), [['dmg', 1]]));
    o.empty = K.save(0); o.old = K.look(0); for (const k of [0, 1, 2]) N.equip(id[k]);
    o.save = K.save(0); o.disk = JSON.parse(localStorage.getItem('es.save')).runes.kits[0].ids.join() === id.slice(0, 3).join() && !('sets' in N.data()); /* 旧版会把 sets 当编号列表读 */ o.names = [K.clean('  快 刷\n一二三四五六七八九  '), K.clean('   '), K.clean('⚡'.repeat(12)).length]; o.rename = [K.rename(0, '快刷'), K.rename(0, '  '), K.get(0).name];
    N.off(id[0]); N.equip(id[3]); N.off(id[1]); N.equip(id[4]); K.save(1); o.on = [K.look(0).on, K.look(1).on]; o.third = K.save(2);
    o.guard = N.guard(N.get(id[0])); o.junk = N.junk().some((r) => r.id === id[0]); o.scrap = N.scrap([id[0]]); o.still = !!N.get(id[0]);
    o.wear = K.wear(0); o.now = N.data().on.join() === id.slice(0, 3).join(); o.count = N.data().list.length;
    N.data().list.reverse(); o.order = K.look(0).have.map((r) => r.id).join() === id.slice(0, 3).join(); // 按编号认，不按位置
    X.Save.data.trials = []; o.off = N.guard(N.get(id[4])); X.Save.data.trials = ['loot'];
    K.wear(1); o.rel = K.release(id[1]); o.free = N.guard(N.get(id[1])); N.scrap([id[1]]); o.left = K.look(0).have.length;
    N.data().list = N.data().list.filter((r) => r.id !== id[0]); const m = K.look(0); o.miss = [m.have.map((r) => r.id).join() === `${id[2]}`, m.missing.map((x) => `${x.el}${x.q}`).join(), m.on]; o.wearMiss = K.wear(0); o.nowMiss = N.data().on.join() === `${id[2]}`; o.nofill = N.data().on.length;
    const keep = JSON.stringify(X.Save.data.runes); X.Save.flush(); o.keep = keep; return o;
  });
  const K = R.kits;
  A(K.empty === false && K.old === null && K.save && K.disk && K.names[0] === '快 刷 一二三四' && K.names[1] === '' && K.names[2] === 8 && K.rename.join() === 'true,false,快刷' && K.on.join() === 'false,true' && K.third === false, `存、改名、只有两套 ${JSON.stringify(K)}`);
  A(K.guard === 'set' && !K.junk && K.scrap === 0 && K.still && K.wear && K.now && K.count === 5 && K.order && K.off === 'set', `搭配里的拆不掉、不复制、按编号认；关掉试验也一样 ${JSON.stringify(K)}`);
  A(K.rel === 1 && K.free === null && K.left === 2 && K.miss[0] && K.miss[1] === 'fire1' && !K.miss[2] && K.wearMiss && K.nowMiss && K.nofill === 1, `少了哪枚说得出，不自己找一枚顶上 ${JSON.stringify(K)}`);
  await page.reload(); await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 60000 }); await boot(); R.again = await js(() => { const k = window.X.L.Kits; return [k.get(0).name, k.look(0).missing.length, k.look(1).have.length]; }); A(R.again.join() === '快刷,1,3', `重新打开还在 ${R.again}`);
  // 点一遍：换上（缺件）、存成现在的要点两次、从搭配里拿掉要点两次
  await js(() => { const { X } = window; X.reset(9); const id = ['fire', 'ice', 'wind'].map((el) => X.add(el, 3, [['dmg', 2], ['hp', 2], ['trait', 1]])); for (const k of id) X.Runes.equip(k); X.L.Kits.save(0); X.Runes.off(1); X.Runes.off(2); X.Runes.data().list = X.Runes.data().list.filter((r) => r.id !== 2); X.Save.flush(); });
  await go('Rune', { stage: 1 }); await tap("sc('Rune').lootBtns.kits"); await shot('loot-kits', 350);
  await tap("sc('Rune').lootBox.slots[0].wear"); await shot('loot-kit-plan', 350); R.ui = [await js(() => window.__ES.scene.getScene('Rune').lootBox.sub.main.label.text)]; await tap("sc('Rune').lootBox.sub.main");
  R.ui.push(await js(() => window.X.Runes.data().on.join())); A(R.ui[0] === '只带剩下的 2 枚' && R.ui[1] === '1,3', `缺件写在按钮上，点了才换 ${JSON.stringify(R.ui)}`);
  await tap("sc('Rune').lootBox.slots[1].save"); await tap("sc('Rune').lootBox.slots[0].drop"); R.drop = [await js(() => !!window.X.L.Kits.get(0))]; await tap("sc('Rune').lootBox.slots[0].drop"); R.drop.push(await js(() => [!!window.X.L.Kits.get(0), !!window.X.L.Kits.get(1), window.X.Runes.data().list.length].join())); A(R.drop.join('|') === 'true|false,true,2', `删一套要点两次，核心不少 ${JSON.stringify(R.drop)}`);
  R.small = await js(() => { const s = window.__ES.scene.getScene('Rune'), k = window.__ES.canvas.getBoundingClientRect().width / 720, list = [['where', s.lootBtns.where], ['kits', s.lootBtns.kits], ...s.lootBox.slots.flatMap((x, i) => ['wear', 'save', 'name', 'drop'].map((n) => [`${n}${i}`, x[n]]))]; return list.filter(([, o]) => o && o.input).map(([n, o]) => [n, Math.round(o.input.hitArea.height * k)]).filter(([, h]) => h < 40); });
  A(!R.small.length, `360 宽上能点的都不小于 40 像素 ${JSON.stringify(R.small)}`);
  await js(() => window.__esBack()); await page.waitForTimeout(250);
  await js(() => { const s = window.__ES.scene.getScene('Rune'); window.X.Runes.off(1); s.render(); s.open(window.X.Runes.get(1)); }); await tap("sc('Rune').detail.scrap"); R.rel = [await js(() => window.X.L.Kits.using(1).length)]; await tap("sc('Rune').detail.scrap"); R.rel.push(await js(() => [window.X.L.Kits.using(1).length, !!window.X.Runes.get(1)].join())); A(R.rel.join('|') === '1|0,true', `从搭配拿掉要点两次，核心还在 ${JSON.stringify(R.rel)}`);
  await shot('loot-detail', 300);

  // ---- 换了试玩配置，搭配里的核心也拆不掉（T-147）----
  // 账：每种关法都试一遍，旧的候选列表直接传进去也不行
  R.safe = await js(async () => {
    const { X } = window, N = X.Runes, K = X.L.Kits, { Trials } = await import('./src/systems/trials.js'), o = { bad: [] }; X.reset(9, ['loot']); X.Save.data.trialsBefore = null;
    const a = X.add('fire', 1, [['hp', 1]]), b = X.add('ice', 1, [['hp', 1]]), free = X.add('earth', 1, [['hp', 1]]); N.equip(a); N.equip(b); K.save(0); N.off(b); K.save(1); N.off(a);
    const old = [a, b], sh = () => JSON.stringify(X.Save.data.shards), look = (tag) => { const s0 = sh(), junk = N.junk().map((r) => r.id), pre = N.preview(old), got = N.scrap(old); if (N.guard(N.get(a)) !== 'set' || N.guard(N.get(b)) !== 'set' || junk.join() !== `${free}` || pre.list.length || Object.keys(pre.got).length || got || !N.get(a) || !N.get(b) || sh() !== s0) o.bad.push([tag, junk, pre.list.length, got]); };
    look('开着'); Trials.use('pick'); look('推荐试玩'); Trials.use('plain'); look('原版规则'); Trials.restore(); look('恢复设置'); Trials.toggle('loot'); look('手动关'); o.kits = [K.look(0).have.length, K.look(1).have.length].join(); X.Save.flush(); return o;
  });
  A(!R.safe.bad.length && R.safe.kits === '2,1', `换哪种配置都拆不掉，搭配也不清空 ${JSON.stringify(R.safe)}`);
  await page.reload(); await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 60000 }); await boot();
  R.safe2 = await js(() => {
    const { X } = window, N = X.Runes, K = X.L.Kits, o = {}; o.loot = X.L.lootOn(); o.boot = [N.guard(N.get(1)), N.guard(N.get(2)), N.scrap([1, 2])].join();
    K.drop(1); o.one = N.guard(N.get(1)); K.drop(0); o.none = [N.guard(N.get(1)), N.guard(N.get(2))].join(); // 两套都用着：删一套还护着，都删了才放开
    N.equip(1); o.on = N.guard(N.get(1)); N.off(1); N.lock(1); o.lock = N.guard(N.get(1)); N.lock(1); o.free = N.scrap([1]);
    N.data().kits = undefined; o.old = [N.guard(N.get(2)), N.junk().length].join(); N.data().kits = [null, { name: '坏' }]; o.odd = N.guard(N.get(2)); return o;
  });
  const Z = R.safe2;
  A(!Z.loot && Z.boot === 'set,set,0' && Z.one === 'set' && Z.none === ',' && Z.on === 'on' && Z.lock === 'lock' && Z.free === 5 && Z.old === ',2' && Z.odd === null, `重开还护着；最后一套拿掉以后照原来的规则；旧档不变 ${JSON.stringify(Z)}`);
  // 点一遍：设置里换成推荐试玩 → 批量分解 → 恢复我的 → 穿回同一枚
  await js(() => { const { X } = window; X.reset(9, ['loot']); X.Save.data.trialsBefore = null; X.add('fire', 1, [['hp', 1]]); X.add('earth', 1, [['hp', 1]]); X.Runes.equip(1); X.L.Kits.save(0); X.Runes.off(1); X.Save.flush(); });
  const swapTo = async (k) => {
    await go('Menu'); await js(() => { const m = window.__ES.scene.getScene('Menu'); if (m.closeTitle) m.closeTitle(); m.openSettings(); });
    const up = () => wait(() => { const l = window.__ES.scene.getScene('Menu').settingsLayer; return l && l.alpha === 1; }); await up(); await tap("sc('Menu').trialsBtn"); await wait((k) => { const s = window.__ES.scene.getScene('Menu'); return s.trialSets && s.trialSets[k] && s.trialSets[k].active && s.settingsLayer && s.settingsLayer.alpha === 1; }, k);
    await tap(`sc('Menu').trialSets.${k}`); await wait(() => { const b = window.__ES.scene.getScene('Menu').trialYes; return b && b.active; }); await tap("sc('Menu').trialYes"); await wait(() => !window.__ES.scene.getScene('Menu').trialYes.active);
  };
  await swapTo('pick'); await go('Rune', { stage: 1 }); R.road = [await js(() => window.X.L.lootOn())];
  await tap("sc('Rune').junkBtn"); await shot('loot-safe', 350); R.road.push(await js(() => window.__ES.scene.getScene('Rune').tidy.plan.list.map((r) => r.id).join())); await tap("sc('Rune').tidy.go");
  R.road.push(await js(() => { const { X } = window; return [!!X.Runes.get(1), !!X.Runes.get(2), X.Save.shards('fire'), X.Save.shards('earth')].join(); }));
  await swapTo('mine'); await go('Rune', { stage: 1 }); await tap("sc('Rune').lootBtns.kits"); await tap("sc('Rune').lootBox.slots[0].wear"); await tap("sc('Rune').lootBox.sub.main"); R.road.push(await js(() => [window.X.L.lootOn(), window.X.Runes.data().on.join()].join()));
  A(R.road.join('|') === 'false|2|true,false,0,5|true,1', `真的点一遍：只拆了没人用的那枚，恢复后穿回同一枚 ${JSON.stringify(R.road)}`);

  // ---- 分解以后 ----
  R.scrap = await js(() => {
    const { X } = window, N = X.Runes, o = {}; X.reset(9); X.Save.data.shards = { fire: 10, ice: 0, thunder: 0 };
    const on = X.add('fire', 4, [['dmg', 1], ['hp', 1], ['xp', 1], ['card', 1]]), w = [1, 2, 2].map((q) => X.add('fire', q, [['dmg', 1], ['hp', 1]].slice(0, q))), ice = X.add('ice', 2, [['dmg', 1], ['hp', 1]]), lock = X.add('ice', 1, [['hp', 1]]), kit = X.add('thunder', 1, [['hp', 1]]), th = X.add('thunder', 5, [['dmg', 2], ['hp', 2], ['xp', 2], ['card', 2], ['trait', 2]]);
    N.equip(on); N.equip(kit); X.L.Kits.save(0); N.off(kit); N.lock(lock); o.known = X.Seals.sync().join();
    const p = N.preview(N.junk().map((r) => r.id)), ids = p.list.map((r) => r.id), [list, kept] = X.same(() => X.L.afterScrap(p.got, ids)), f = list.find((x) => x.el === 'fire'), i = list.find((x) => x.el === 'ice');
    o.ids = ids.join() === [...w, ice].join(); o.kept = kept; o.fire = [f.have, f.cost, f.ok, f.lack, X.L.scrapWord(f)]; o.price = f.cost === X.C.TIERS[3].reroll; o.ice = [i.have, i.rune && i.rune.id === lock, i.cost, i.ok];
    const got = N.scrap(ids), again = N.scrap(ids); o.paid = [got, again, X.Save.shards('fire') === f.have, X.Save.shards('ice') === i.have];
    N.equip(th); N.off(th); N.scrap([th]); o.gone = !N.get(th); o.still = [X.Seals.known('thunder'), X.Seals.sync().length]; X.Save.flush(); return o;
  });
  const C = R.scrap;
  A(C.ids && C.kept && C.fire.join() === '35,40,false,5,还差 5' && C.price && C.ice.join() === '10,true,10,true', `分解后够不够重洗，和价格同一份 ${JSON.stringify(C)}`);
  A(C.paid.join() === '35,0,true,true' && C.known === 'thunder' && C.gone && C.still.join() === 'true,0', `不重复发，发现过的刻印不会没 ${JSON.stringify(C)}`);
  await page.reload(); await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 60000 }); await boot(); A(await js(() => window.X.Seals.known('thunder')), '重新打开，刻印还是发现过的');
  await js(() => { const { X } = window; X.reset(9); for (const el of ['fire', 'ice', 'wind', 'water', 'void', 'light', 'earth']) X.add(el, 1 + (el.length % 2), [['dmg', 1], ['hp', 1]].slice(0, 1 + (el.length % 2))); X.Runes.equip(1); });
  await go('Rune', { stage: 1 }); await tap("sc('Rune').junkBtn"); await shot('loot-tidy', 350); R.tidy = await js(() => { const t = window.__ES.scene.getScene('Rune').tidy; return [t.words.length, t.plan.list.length]; }); A(R.tidy[0] === 6 && R.tidy[1] === 6, `批量分解写了六种 ${R.tidy}`);

  // ---- 关掉试验：和原来一样 ----
  await js(() => { const { X } = window; X.reset(9, ['hunt']); X.add('fire', 4, [['dmg', 1], ['hp', 1], ['xp', 1], ['card', 1]]); X.Hunt.aim('thunder'); X.Hunt.data().wins = { thunder: 2 }; });
  await go('Rune', { stage: 1 }); await js(() => { const s = window.__ES.scene.getScene('Rune'); s.open(window.X.Runes.get(1)); });
  R.off = await js(() => { const s = window.__ES.scene.getScene('Rune'); return [s.lootBtns, s.detail.where, s.detail.loot.length].join(); }); A(R.off === ',,0', `核心页没有多的东西 ${R.off}`);
  await win(2, ['hunt']); R.offWin = await js(() => { const s = window.__ES.scene.getScene('GameOver'); return [s.lootBox, !!(s.lootInfo && s.lootInfo.hunt && s.lootInfo.hunt.rune)].join(); }); A(R.offWin === ',true', `结算页照旧 ${R.offWin}`);
} catch (e) { S.errs.push('THROW ' + (e.stack || e)); }
await S.finish(R);
