// 七件元素遗物（V3.1 第 10 章，试验 charms，默认关）。直接推进逻辑：
//   off       没打开不出；打开「研究奖励」要研究到 3 级；灾变窄选不出沙漏、风主角不出寄生种子
//   hunter    精英多一半、伤害 +20%；多出来的不掉宝箱 / 金币堆 / 碎片、不充能、不算任务；对象回收后标记清掉
//   blood     冷却时付 8% 再放；火甲还开着、生命低于两成、1 秒内连按都不行；没这件按了没用
//   echo      4 秒后重放一次三成的，不再引出下一次；九个按钮都不报错、放完就收；冻结时间三成、火甲残响不护身
//   coat      连杀 100 才放、断了重数；身边怪少先攒着；首领不麻
//   nomad     来得勤、留一半；首领快来时顺延
//   hourglass 两张选一张；第 4 次两张都给；第一张让第二张不能用了就换一张合法的；材料不会用两次
//   parasite  主角融合后不减半、别的 -10%
//   save      连杀数、沙漏数、九件效果续局都在
// 截图 charms-*.png
// 用法（CI：tools/test/ci.sh）：node check-charms.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M10
 * @feature ES-RELIC-02.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends config/relics, systems/relic-acts, systems/actives, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {}, SEVEN = 'hunter,blood,echo,coat,nomad,hourglass,parasite';
try {
  // ---- off ----
  const seven = () => page.evaluate((all) => window.T.g.relics.pool().filter((x) => all.includes(x)).join(), SEVEN.split(','));
  await S.start([], { stage: 3, main: 'flame' }); R.none = await seven();
  await S.start(['charms'], { stage: 3, main: 'tornado' }); R.wind = await seven();
  await S.start(['charms'], { stage: 3, main: 'flame' }); R.on = await seven();
  R.gate = await page.evaluate(async () => { const { T } = window, { Save } = await import('./src/systems/save.js'), r = T.g.relics, o = {}, f = () => r.pool().filter((x) => ['blood', 'hunter', 'coat'].includes(x)).join(); T.g.run.trials.push('study'); Save.data.research = { xp: {} }; o.low = f(); Save.data.research = { xp: { fire: 1.5e5 } }; o.fire = f(); T.g.run.trials.pop(); T.u.choiceCount = 2; o.narrow = r.pool().includes('hourglass'); T.u.choiceCount = 3; return o; });
  A(R.none === '' && R.on === SEVEN && R.wind === SEVEN.replace(',parasite', '') && R.gate.low === '' && R.gate.fire === 'blood' && !R.gate.narrow, `什么时候出 ${JSON.stringify([R.none, R.on, R.wind, R.gate])}`);

  // ---- hunter ----
  R.hunter = await page.evaluate(async () => {
    const { T } = window, { g } = T, o = {}, cb = g.combat; T.still(); T.p.stats.critChance = 0;
    const proto = Object.getPrototypeOf(g.bosses), hurt = (e) => { const h = e.hp; cb.damage(e, 100, { small: true }); return h - e.hp; };
    const a = T.mob(300, 0, { elite: true }), b = T.mob(-300, 0); o.before = +(hurt(a) / hurt(b)).toFixed(2); g.relics.add('hunter'); o.after = +(hurt(a) / hurt(b)).toFixed(2); g.enemies.releaseAll();
    const run = (n) => { let c = 0, x = 0; const real = g.bosses.makeElite; g.bosses.makeElite = function (...k) { const e = real.apply(this, k); if (e) c++; return e; }; g.run.time = 100; g.bosses.eliteFrom = 0; for (let i = 0; i < n; i++) { g.bosses.eliteT = 0; proto.update.call(g.bosses, 0.001); } g.bosses.makeElite = real; x = g.enemies.list.filter((e) => e.extra).length; return [c, x]; };
    o.more = run(4).join(); const ex = g.enemies.list.find((e) => e.extra), no = g.enemies.list.find((e) => e.elite && !e.extra);
    const count = (e) => { let chest = 0, coin = 0; const rc = g.pickups.dropChest, cc = g.coins.drop; g.pickups.dropChest = () => { chest++; }; g.coins.drop = (x, y, v, n) => { if (n > 1) coin++; }; e.wardEl = null; e.affix = null; cb.kill(e); g.pickups.dropChest = rc; g.coins.drop = cc; return [chest, coin].join(); };
    o.extra = count(ex); o.normal = count(no); g.enemies.releaseAll(); const again = Array.from({ length: 30 }, () => T.mob(200, 0)); o.clean = again.every((e) => !e.extra); g.enemies.releaseAll(); return o;
  });
  { const o = R.hunter; A(o.before === 1 && o.after === 1.2 && o.more === '6,2' && o.extra === '0,0' && o.normal === '1,1' && o.clean, `猎王徽记 ${JSON.stringify(o)}`); }

  // ---- blood ----
  await S.start(['charms'], { stage: 3, main: 'flame' });
  R.blood = await page.evaluate(() => {
    const { T } = window, { g, p } = T, a = g.actives, o = {}; T.still(); p.stats.maxHp = p.hp = 1000; T.mob(200, 0);
    a.trigger(); T.go(5); o.none = a.trigger(); g.relics.add('blood'); p.stats.maxHp = p.hp = 1000; a.cd = 0; a.trigger(); T.go(1.5); o.open = [a.canPay, a.trigger()].join(); T.go(3.2); o.shut = !a.fx; o.can = a.canPay; const cd = a.cd; o.pay = a.trigger(); o.hp = p.hp; o.cd = a.cd > cd; o.twice = a.trigger(); T.go(4.3); p.hp = 190; o.low = a.trigger(); p.hp = 210; o.ok = a.trigger(); o.left = Math.round(p.hp); a.fx = null; a.usedAt = a.clock; o.fast = a.trigger(); return o;
  });
  { const o = R.blood; A(!o.none && o.open === 'false,false' && o.shut && o.can && o.pay && o.hp === 920 && o.cd && !o.twice && !o.low && o.ok && o.left === 130 && !o.fast, `血契 ${JSON.stringify(o)}`); }
  await page.evaluate(() => { const { g } = window.T, a = g.actives; a.fx = null; a.cd = 9; window.T.p.hp = 900; g.scene.resume(); }); await S.shot('charms-pay', 600);

  // ---- echo ----
  R.echo = {};
  for (const main of ['laser', 'voidorb', 'flame', 'nova', 'chain', 'tornado', 'orbit', 'trail', 'guard']) {
    await S.start(['charms'], { stage: 3, main });
    R.echo[main] = await page.evaluate(() => {
      const { T } = window, { g, p } = T, a = g.actives, o = {}; T.still(); T.g.relics.add('echo'); p.stats.critChance = 0; const es = Array.from({ length: 16 }, (_, i) => T.mob(Math.cos(i * 0.39) * (90 + (i % 3) * 60), Math.sin(i * 0.39) * (90 + (i % 3) * 60))); T.go(1 / 60);
      const lost = () => es.reduce((n, e) => n + e.maxHp - e.hp, 0); a.trigger(); T.go(3.95); o.wait = !a.ghost; for (const e of es) { e.frozen = 0; e.poison = e.poisonTime = 0; e.burnTime = 0; } a.fx = null; const h = lost(); T.go(0.1); o.on = !!a.ghost; o.act = JSON.stringify(a.ghost && Object.fromEntries(Object.entries(a.ghost.act).filter(([k, v]) => v !== a.act[k]))); o.ice = +Math.max(...es.map((e) => e.frozen)).toFixed(1); o.guard = a.fx === null; T.go(7); o.off = !a.ghost; o.hurt = lost() > h || es.some((e) => e.dead); const n = g.relics.stats.echo.triggers; T.go(6); o.once = n === 1 && g.relics.stats.echo.triggers === 1; return o;
    });
  }
  for (const [k, o] of Object.entries(R.echo)) A(o.wait && o.on && o.off && o.once && o.act.length > 2 && (o.hurt || k === 'tornado' || k === 'flame'), `残响 ${k} ${JSON.stringify(o)}`);
  A(R.echo.orbit.ice > 0.5 && R.echo.orbit.ice <= 0.95 && R.echo.flame.guard, `残响：冻结三成、不护身 ${JSON.stringify([R.echo.orbit, R.echo.flame])}`);

  // ---- coat ----
  await S.start(['charms'], { stage: 3, main: 'chain' });
  R.coat = await page.evaluate(() => {
    const { T } = window, { g } = T, o = {}, r = g.relics; T.still(); r.add('coat'); const kill = (n) => { for (let i = 0; i < n; i++) g.combat.kill(T.mob(900, 0)); };
    kill(60); T.go(3.2); kill(60); T.go(0.1); o.broke = [r.stats.coat.triggers, r.acts.kills].join(); kill(45); T.go(0.2); o.few = [r.stats.coat.triggers, r.acts.charged].join(); const es = Array.from({ length: 7 }, (_, i) => T.mob(100 + i * 12, 40)), boss = T.mob(-120, 0); boss.boss = true; T.go(0.1); o.now = r.stats.coat.triggers; o.stun = es.every((e) => e.stun > 0.5) && !(boss.stun > 0);
    kill(20); const n = r.acts.kills, snap = T.snap(); r.acts.kills = 0; r.acts.load(snap.relicActs); o.save = r.acts.kills === n && n > 0; return o;
  });
  { const o = R.coat; A(o.broke === '0,60' && o.few === '0,1' && o.now === 1 && o.stun && o.save, `静电外衣 ${JSON.stringify(o)}`); }

  // ---- nomad ----
  R.nomad = await page.evaluate(async () => {
    const { T } = window, { g, enc } = T, o = {}, { ENCOUNTER } = await import('./src/config/encounters.js'); const up = Object.getPrototypeOf(enc).update; const avg = () => { let s = 0; for (let i = 0; i < 300; i++) { enc.clear(); s += enc.t; } return s / 300; };
    const a = avg(); g.relics.add('nomad'); o.rate = +(avg() / a).toFixed(1); o.life = enc.spawn('altar').life / ENCOUNTER.life; enc.clear(); const keep = g.bosses.schedule, at = g.bosses.bossIndex; g.run.time = 100; g.bosses.schedule = [{ at: 104, id: 'golem' }]; g.bosses.bossIndex = 0; enc.t = 0; up.call(enc, 0.01); o.hold = !enc.active; g.bosses.schedule = [{ at: 300, id: 'golem' }]; up.call(enc, 0.01); o.go = !!enc.active; enc.clear(); g.bosses.schedule = keep; g.bosses.bossIndex = at; return o;
  });
  { const o = R.nomad; A(Math.abs(o.rate - 0.6) < 0.11 && o.life === 0.5 && o.hold && o.go, `流浪者地图 ${JSON.stringify(o)}`); }

  // ---- hourglass ----
  await S.start(['charms'], { stage: 3, main: 'flame' });
  R.glass = await page.evaluate(() => {
    const { T } = window, { g, u, w } = T, o = {}, acts = g.relics.acts; g.relics.add('hourglass'); o.n = Array.from({ length: 12 }, () => u.choices(3).length).every((n) => n <= 2);
    const real = () => u.choices(3).filter((c) => c.kind !== 'heal'); let given = 0; for (let i = 1; i <= 8; i++) { const cs = real(); u.apply(cs[0]); acts.picked(cs, cs[0]); if (acts.spare.length) { given++; const c = acts.nextSpare(); o['at' + i] = !!c && u.apply(c) !== false; } } o.given = given; return o;
  });
  // 上面随机选了八张，可能把技能格占满；下面要学风，另开一局
  await S.start(['charms'], { stage: 3, main: 'flame' });
  Object.assign(R.glass, await page.evaluate(() => {
    const { T } = window, { g, u, w } = T, o = {}, acts = g.relics.acts; g.relics.add('hourglass');
    // 第一张融合用掉了材料：另一张（那个材料升级）不能再给
    const pick = T.w.owned.get('flame'); pick.level = 5; T.learn('wind', 4); const up = u.candidates().find((c) => c.kind === 'weapon' && c.id === 'tornado'); o.up = !!up; acts.spare = [up]; w.owned.get('tornado').level = 5; T.fuse('fire+wind'); const c = acts.nextSpare(); o.swap = !!c && !(c.kind === 'weapon' && c.id === 'tornado'); acts.picks = 3; const s = T.snap(); acts.picks = 0; acts.load(s.relicActs); o.save = acts.picks === 3; return o;
  }));
  { const o = R.glass; A(o.n && o.given === 2 && o.at4 && o.at8 && o.up && o.swap && o.save, `逆流沙漏 ${JSON.stringify(o)}`); }
  await page.evaluate(() => { const { T } = window, { g, u } = T; const cs = u.choices(3); g.relics.acts.spare = [cs[1] || cs[0]]; g.scene.resume(); });
  await S.cards(); await S.shot('charms-spare', 600);
  R.spare = await page.evaluate(() => { const s = window.__ES.scene.getScene('LevelUp'); const n = s.choices.length; s.onPick(s.choices[0]); return n; });
  A(R.spare === 1, `沙漏的第二张单独给一次 ${R.spare}`);

  // ---- parasite ----
  await S.start(['charms'], { stage: 3, main: 'flame' });
  R.parasite = await page.evaluate(() => {
    const { T } = window, { g, w } = T, o = {}; w.owned.get('flame').level = 5; T.learn('wind'); T.learn('water'); o.base = [w.mainInst.formMul, w.owned.get('nova').formMul].join(); T.fuse('fire+wind'); o.half = w.kept && w.kept.formMul; const fus = [...w.owned.values()].find((i) => i.fusion), f0 = fus.formMul; g.relics.add('parasite'); o.full = w.kept.formMul; o.rest = +(w.owned.get('nova').formMul).toFixed(2); o.fus = +(fus.formMul / f0).toFixed(2); return o;
  });
  { const o = R.parasite; A(o.base === '1,1' && o.half === 0.5 && o.full === 1 && o.rest === 0.9 && o.fus === 0.9, `寄生种子 ${JSON.stringify(o)}`); }
  await S.start(['charms'], { stage: 3, main: 'flame' });
  await page.evaluate(() => { const { T } = window, r = T.g.relics; r.pool = () => ['blood', 'echo', 'hourglass'].filter((x) => !r.has(x)); delete T.g.openRelic; T.g.relicPending = 1; T.g.scene.resume(); T.g.openRelic(); });
  await S.cards(); await S.shot('charms-cards', 600);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
