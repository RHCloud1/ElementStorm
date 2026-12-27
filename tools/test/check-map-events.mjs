// 三种地图事件（T-122 试验 events）：
//   off       没打开：种类还是祭坛 / 宝箱轮换，随机数一样，存档没有多的字段
//   order     五种轮流、给不出东西的跳过；裂隙要风暴在充能且差得多；首领要来 / 在场先不刷
//   trial     只有选的元素算数、同一只只算一次、别的元素伤害四成；成功 +2 一次、失败没有、结束后伤害还原；冰拦弹、土截冲也算；能离开；读档接着打
//   merchant  按最大生命收、付完至少剩 15%、付不起不卖、奖励只给一次、能离开
//   rift      守满 20 秒风暴充满；走出去只暂停、太久合上；风暴先满了就收掉；守一半读档还在
// 用法（CI：tools/test/ci.sh）：node check-map-events.mjs [url] [outDir] → 打印 JSON（errors 为空即通过），截图 event2-*.png。
/**
 * @module M12
 * @feature ES-EVENT-02.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends systems/map-events.js, systems/encounters.js, config/map-events.js, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
// 走进场上的事件点
const enter = async (kind) => {
  await page.evaluate((kind) => { const { T } = window, { g, p, enc } = T; enc.spawn(kind, p.x + 60, p.y); g.scene.resume(); enc.update(0.016); if (enc.pending) g.openEncounter(); }, kind);
  await S.cards();
};
try {
  await S.start([], { stage: 3, main: 'flame' });
  R.off = await page.evaluate(() => { const { T } = window, { enc, Rng } = T; T.learn('ice', 2); T.learn('water', 2); const a = JSON.stringify(Rng.state()); enc.more.update(1); const kinds = [0, 1, 2, 3, 4].map((n) => { enc.count = n; return enc.nextKind(); }); return { kinds, same: a === JSON.stringify(Rng.state()), more: enc.saveState().more === undefined }; });
  A(R.off.kinds.join() === 'altar,cursed,altar,cursed,altar' && R.off.same && R.off.more, `没打开 ${JSON.stringify(R.off)}`);

  await S.start(['events', 'storm'], { stage: 3, main: 'flame' });
  R.order = await page.evaluate(() => {
    const { T } = window, { g, enc, p } = T, o = {}, five = () => [0, 1, 2, 3, 4].map((n) => { enc.count = n; return enc.nextKind(); }).join();
    T.learn('ice', 2); T.learn('water', 2); o.noStorm = five(); g.storm.state = 'charge'; g.storm.charge = 10; o.all = five(); g.storm.charge = 95; o.near = five(); g.storm.charge = 10;
    p.stats.maxHp = 1000; p.hp = 300; o.poor = five(); p.hp = 1000;
    enc.count = 0; const real = g.bosses.schedule; g.run.time = 100; g.bosses.schedule = [{ at: 108, id: 'golem' }]; g.bosses.bossIndex = 0; enc.t = 0; enc.update(0.1); o.wait = !enc.active; g.bosses.schedule = [{ at: 130, id: 'golem' }]; enc.update(0.1); o.come = !!enc.active; enc.clear(); g.bosses.schedule = real;
    return o;
  });
  { const o = R.order; A(o.noStorm === 'altar,trial,cursed,merchant,altar' && o.all === 'altar,trial,cursed,merchant,rift' && o.near === o.noStorm && o.poor === 'altar,trial,cursed,rift,rift' && o.wait && o.come, `轮流 ${JSON.stringify(o)}`); }

  // ---- 元素试验 ----
  await page.evaluate(() => { const { T } = window; T.still(); T.enc.more.pace = []; T.g.storm.state = 'charge'; T.g.storm.charge = 0; });
  await enter('trial'); await S.shot('event2-trial-cards');
  R.cards = await page.evaluate(() => window.__ES.scene.getScene('LevelUp').choices.map((c) => [c.id, c.name, c.desc].join('|')));
  await S.pick('ice');
  R.trial = await page.evaluate(() => {
    const { T } = window, { g, enc } = T, m = enc.more, o = {}, res = g.resonance, ice = T.w.owned.get('orbit'), water = T.w.owned.get('nova'); res.refresh();
    const p0 = res.points.ice, s0 = g.storm.charge; o.goal = m.trial.goal; o.count = m.trial.count; o.bar = m.bar.text;
    const a = T.mob(100, 0), b = T.mob(150, 0), hurt = (w, e) => { const h = e.hp; w.hit(e, 100, 0, 0, 0, { noTrait: true }); return Math.round(h - e.hp); };
    water.hit(a, 1, 0, 0, 0, { noTrait: true }); o.otherN = m.trial.n; ice.hit(a, 1, 0, 0, 0, { noTrait: true }); ice.hit(a, 1, 0, 0, 0, { noTrait: true }); o.once = m.trial.n; g.shotsBlocked = (g.shotsBlocked || 0) + 1; m.update(0.01); o.block = m.trial.n;
    for (const e of [a, b]) { e.wet = 0; e.chill = 0; } o.low = hurt(water, b);
    // 存一半读回来
    const snap = T.snap().encounters; m.end = m.end; m.trial = null; g.combat.focus = null; m.bar.destroy(); m.bar = null; enc.loadState(snap); o.back = [m.trial.n, m.trial.goal, !!g.combat.focus].join();
    for (let i = 0; i < 12 && m.trial; i++) ice.hit(T.mob(-200 + i * 30, 200), 1, 0, 0, 0, { noTrait: true });
    res.refresh(); o.won = [m.trial === null, res.points.ice - p0, m.done.trialWon, g.combat.focus === null, m.bar === null].join(); o.charge = g.storm.charge - s0; b.wet = 0; b.chill = 0; b.hp = 1e6; o.full = hurt(water, b);
    ice.hit(T.mob(0, 250), 1, 0, 0, 0, { noTrait: true }); res.refresh(); o.again = res.points.ice - p0;
    // 土：截停也算；火：打死才算；超时失败
    m.begin('fire', { count: false, goal: 10, n: 0, left: 1 }); const f = T.w.owned.get('flame'), x = T.mob(120, 0, { hp: 50 }), y = T.mob(140, 0); f.hit(y, 1, 0, 0, 0, { noTrait: true }); o.fire0 = m.trial.n; f.hit(x, 200, 0, 0, 0, { noTrait: true }); o.fire1 = m.trial.n;
    const pf = res.points.fire; m.update(1.1); res.refresh(); o.lost = [m.trial === null, res.points.fire - pf, g.combat.focus === null].join();
    m.pace = [0, 200]; o.fit = [m.goalOf('fire').goal, m.goalOf('ice').goal].join(); m.pace = [0, 30]; o.fit2 = m.goalOf('fire').goal; m.pace = [];
    return o;
  });
  A(R.cards.length === 4 && /冰的试验\|打中不同的怪或拦弹，共 10 次/.test(R.cards.join('\n')) && /leave/.test(R.cards[3]), `试验卡 ${JSON.stringify(R.cards)}`);
  { const o = R.trial; A(o.goal === 10 && o.count && o.otherN === 0 && o.once === 1 && o.block === 2 && o.back === '2,10,true' && o.won === 'true,2,1,true,true' && o.charge === 10 && Math.abs(o.low / o.full - 0.4) < 0.05 && o.again === 2 && o.fire0 === 0 && o.fire1 === 1 && o.lost === 'true,0,true' && o.fit === '60,60' && o.fit2 === 15, `元素试验 ${JSON.stringify(o)}`); }
  await enter('trial'); await S.pick('leave');
  R.leave = await page.evaluate(() => (window.T.enc.more.trial === null ? null : true));
  A(R.leave === null, '试验能放弃');
  await page.evaluate(() => { const { T } = window; T.enc.more.begin('water', { count: true, goal: 14, n: 5, left: 12 }); T.g.scene.resume(); });
  await S.shot('event2-trial-bar', 600);
  await page.evaluate(() => { const { T } = window; T.g.scene.pause(); if (T.enc.more.trial) T.enc.more.end(false); T.g.enemies.releaseAll(); });

  // ---- 商人 ----
  await page.evaluate(() => { const { T } = window; T.p.stats.maxHp = 1000; T.p.hp = 620; });
  await enter('merchant'); await S.shot('event2-merchant');
  R.shop = await page.evaluate(() => ({ ids: window.__ES.scene.getScene('LevelUp').choices.map((c) => c.id).join(), text: window.__ES.scene.getScene('LevelUp').choices.map((c) => c.desc) }));
  await S.pick('reroll');
  R.shop.after = await page.evaluate(() => { const { T } = window, max = T.p.stats.maxHp; return { hp: Math.round((T.p.hp / max) * 100), refresh: T.u.tools.refresh }; });
  R.shop.edge = await page.evaluate(() => { const { T } = window, m = T.enc.more, max = T.p.stats.maxHp, o = []; for (const k of [0.36, 0.34, 0.51, 0.49]) { T.p.hp = max * k; o.push([!!m.price(0.2), !!m.price(0.35)].join('/')); } T.p.hp = max * 0.2; const ev = m.open('merchant', { id: 'leave' }); const hp = T.p.hp; ev.pick({ id: 'reroll' }); o.push(ev.cards.length, T.p.hp === hp); return o; });
  { const o = R.shop; A(o.ids === 'reroll,relic,leave' && /剩 4200 \/ 10000/.test(o.text[0]) && /危险/.test(o.text[1]) && Math.abs(o.after.hp - 42) <= 1 && o.after.refresh === 3 && o.edge.join() === 'true/false,false/false,true/true,true/false,1,true', `商人 ${JSON.stringify(o)}`); }

  // ---- 诅咒宝箱：扛怪潮 ----
  await page.evaluate(() => { const { T } = window, { g, p } = T; g.enemies.releaseAll(); g.bosses.boss = null; g.bosses.schedule = [{ at: 1e6, id: 'golem' }]; g.bosses.bossIndex = 0; p.hp = p.stats.maxHp; });
  await enter('cursed'); await S.shot('event2-siege-cards');
  R.siege = await page.evaluate(() => { const L = window.__ES.scene.getScene('LevelUp'), c = L.choices; return { ids: c.map((x) => x.id === 'siege' || x.id === 'leave' ? x.id : 'curse').join(), desc: c[2].desc, relic: c[2].relic }; });
  await S.pick('siege');
  R.siege.run = await page.evaluate(() => {
    const { T } = window, { g, enc, p } = T, m = enc.more, o = {}, run = (sec) => { for (let i = 0; i < sec * 10 && m.siege; i++) { m.update(0.1); } }, have = () => g.relics.owned.length, n0 = have(), curses = enc.curses.length;
    o.on = [!!m.siege, have() === n0, enc.curses.length === curses].join(); g.enemies.releaseAll(); const normal = T.g.spawner.dmgMul;
    run(5); const es = g.enemies.list.filter((e) => !e.dead); o.came = es.length; o.thick = es.every((e) => e.sizeMul > 1 && e.maxHp > e.def.hp * 1.2); o.offscreen = es.every((e) => Math.abs(e.x - p.x) > 360 || Math.abs(e.y - p.y) > 640); o.dmg = T.g.spawner.dmgMul === normal; o.left = Math.round(m.siege.left);
    enc.t = 0; enc.update(0.01); o.quiet = !enc.active;
    const snap = T.snap().encounters; m.siege = null; m.ring.destroy(); m.ring = null; m.bar.destroy(); m.bar = null; enc.loadState(snap); o.back = m.siege && [Math.round(m.siege.left), m.siege.relic === snap.more.siege.relic, Math.round(m.siege.x - p.x)].join();
    const x = p.x, y = p.y; p.sprite.setPosition(x + 460, y); run(2); o.warn = m.bar.text; p.sprite.setPosition(x, y); run(0.2); o.safe = m.siege.away === 0;
    run(20); o.won = [m.siege === null, have() - n0, m.ring === null, m.bar === null, enc.curses.length === curses, m.done.siegeWon].join();
    // 跑开：什么都没有，也不罚
    const n1 = have(); m.startSiege('none'); p.sprite.setPosition(p.x + 500, p.y); run(4); o.quit = [m.siege === null, have() === n1, m.done.siegeWon].join();
    // 首领快来时没有这张卡
    g.bosses.schedule = [{ at: g.run.time + 20, id: 'golem' }]; o.boss = m.siegeCard({ id: 'x', name: '', desc: '' }) === null; g.bosses.schedule = [{ at: 1e6, id: 'golem' }]; g.enemies.releaseAll(); enc.clear(); return o;
  });
  { const o = R.siege, r = o.run; A(o.ids === 'curse,curse,siege,leave' && /跑出圈就算放弃/.test(o.desc), `怪潮卡 ${JSON.stringify(o)}`);
    A(r.on === 'true,true,true' && r.came >= 4 && r.thick && r.offscreen && r.dmg && r.left === 15 && r.quiet && r.back === '15,true,0' && /快回圈里/.test(r.warn) && r.safe && r.won === 'true,1,true,true,true,1' && r.quit === 'true,true,1' && r.boss, `扛怪潮 ${JSON.stringify(r)}`); }
  await page.evaluate(() => { const { T } = window; T.enc.more.startSiege('none'); T.g.scene.resume(); });
  await S.shot('event2-siege', 1500);
  await page.evaluate(() => { const { T } = window; T.g.scene.pause(); if (T.enc.more.siege) T.enc.more.endSiege(false); T.g.enemies.releaseAll(); });

  // ---- 裂隙 ----
  R.rift = await page.evaluate(() => {
    const { T } = window, { g, enc, p } = T, m = enc.more, s = g.storm, o = {}, near = (dx) => { p.sprite.setPosition(enc.active.x + dx, enc.active.y); }, run = (sec) => { for (let i = 0; i < sec * 10 && enc.active; i++) enc.update(0.1); };
    s.state = 'charge'; s.charge = 20; enc.clear(); enc.spawn('rift', p.x + 300, p.y); near(100); run(8); o.half = +enc.active.prog.toFixed(1); near(400); run(5); o.pause = +enc.active.prog.toFixed(1);
    const snap = T.snap().encounters; enc.clear(); enc.loadState(snap); o.back = enc.active && [enc.active.kind, +enc.active.prog.toFixed(1), Math.round(Math.hypot(enc.active.x - p.x, enc.active.y - p.y))].join();
    near(-120); run(13); o.done = [enc.active === null, s.charge, m.done.rift].join();
    s.state = 'charge'; s.charge = 20; enc.spawn('rift', p.x, p.y); run(3); near(500); run(21); o.gone = [enc.active === null, s.charge].join();
    enc.spawn('rift', p.x, p.y); run(2); s.state = 'eye'; run(1); o.full = enc.active === null; s.state = 'charge';
    enc.spawn('rift', p.x + 90, p.y - 60); run(9); return o;
  });
  { const o = R.rift; A(o.half === 8 && o.pause === 8 && o.back === 'rift,8,400' && o.done === 'true,100,1' && o.gone === 'true,20' && o.full, `裂隙 ${JSON.stringify(o)}`); }
  await page.evaluate(() => { window.T.g.scene.resume(); });
  await S.shot('event2-rift', 600);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
