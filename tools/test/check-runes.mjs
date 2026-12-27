// 元素核心（ES-RUNE-01，config/runes.js、systems/runes.js、scenes/RuneScene.js）：
//   - 抽：五档各几条词缀、不重复、只有整数；关越后高档越多；重洗不会原样洗回来、不会和别的条重复
//   - 掉：每张图当天免费那次通关、第一次通关新的关各一枚，元素是这张图的；第二次、战败、每日挑战、训练场不掉；直接领也给；背包满了分解最差的
//   - 带：三枚不同元素，同元素换下来；满了要挑；带着的不能分解；碎片不够不扣
//   - 用：伤害和研修、力量天赋加在一起最多 +30%；融合取平均；九种特性、抽卡权重、主角按钮冷却；学会以后的生命 / 减伤 / 移速 / 经验
//   - 一局开始抄一份：中途换了不影响、续局照旧、读档不多回血；旧快照 = 没带
//   - 页面：点格子 → 详情 → 带上 / 换下 / 重洗挑新旧 / 分解两次确认 / 筛选 / 翻页 / 返回键；截图 runes-*.png
// 用法（CI：tools/test/ci.sh）：node check-runes.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M08
 * @feature ES-RUNE-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends systems/runes, config/runes, systems/farm, scenes/RuneScene, GameOverScene, PauseScene, hub-panels.farmPanel
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [], R = {};
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;

const active = (key) => page.waitForFunction((k) => window.__ES.scene.getScene(k)?.sys.isActive(), key, { timeout: 20000, polling: 100 });
const shot = async (name) => { await page.waitForTimeout(450); await page.screenshot({ path: `${out}/${name}.png` }); };
const menu = async (data = {}) => {
  await page.evaluate((data) => {
    const sc = window.__ES.scene, m = sc.getScene('Menu'), g = sc.getScene('Game');
    m.homeGroups = null; m.cards = null;
    if (g.sys.isActive() || g.sys.isPaused()) { g.settle(); sc.stop('GameOver'); sc.stop('Pause'); sc.stop('Hud'); g.scene.start('Menu', data); } else sc.getScenes(true)[0].scene.start('Menu', data);
  }, data);
  await page.waitForFunction(() => { const m = window.__ES.scene.getScene('Menu'); return m.sys.isActive() && m.homeGroups; }, null, { timeout: 20000, polling: 100 });
};
const start = async (d) => {
  await page.evaluate((d) => { const s = window.__ES.scene, g = s.getScene('Game'); if (g.weapons) g.weapons.__old = true; s.stop('Hud'); s.getScenes(true).find((x) => x.sys.settings.key !== 'Hud').scene.start('Game', d); }, d);
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && !g.weapons.__old && g.run.energyDone && g.run.time > 0.05; }, null, { timeout: 20000, polling: 50 });
  await page.evaluate(() => {
    const gs = window.__G = window.__ES.scene.getScene('Game');
    gs.spawner.update = () => {}; gs.bosses.update = () => {}; gs.openLevelUp = () => {}; gs.openRelic = () => {};
    gs.player.takeDamage = () => {};
  });
};
const win = async () => {
  await page.evaluate(() => { window.__G.run.sweep = true; window.__G.enemies.releaseAll(); });
  await active('GameOver');
  return page.evaluate(() => ({ loot: window.__G.reward.loot, info: window.__ES.scene.getScene('GameOver').lootInfo, n: window.__R.data().list.length }));
};

try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 30000, polling: 100 });
  await page.evaluate(async () => {
    window.__S = (await import('./src/systems/save.js')).Save; window.__E = (await import('./src/systems/energy.js')).Energy; window.__F = (await import('./src/systems/farm.js')).Farm;
    window.__R = (await import('./src/systems/runes.js')).Runes; window.__C = await import('./src/config/runes.js');
    window.__now = new Date(2026, 11, 24, 12).getTime();
    window.__E.clock = () => window.__now;
    window.__S.data.energy = null; // 从假日期重新记
    window.__ES.registry.set('storm-entered', true);
    window.__S.data.gold = 5000;
  });

  // ---- 抽 ----
  R.roll = await page.evaluate(() => {
    const C = window.__C, bad = [], seen = {}, avg = [];
    let s = 7; const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647);
    C.TIERS.forEach((t, i) => {
      let sum = 0;
      for (let k = 0; k < 900; k++) {
        const el = C.RUNE_ELEMENTS[k % 9], r = C.rollRune(el, i + 1, rnd), keys = r.l.map(([x]) => x);
        if (keys.length !== t.lines || new Set(keys).size !== keys.length) bad.push(`${t.name} ${keys}`);
        for (const ln of r.l) {
          const v = C.valueOf(el, ln);
          if (!Number.isInteger(v) || !(v > 0) || !t.steps[ln[1] - 1]) bad.push(`${t.name} ${ln} = ${v}`);
          for (const short of [true, false]) { const txt = C.lineText(el, ln, short); if (/undefined|NaN|\d\.\d/.test(txt)) bad.push(txt); }
          seen[ln[0]] = (seen[ln[0]] || 0) + 1;
        }
        const j = k % keys.length, again = C.rollLine(i + 1, keys.filter((_, x) => x !== j), rnd, r.l[j]);
        if (again.join() === r.l[j].join() || keys.some((x, y) => y !== j && x === again[0])) bad.push(`重洗 ${r.l} → ${again}`);
        sum += C.scoreOf(r);
      }
      avg.push(Math.round(sum / 900));
    });
    const odds = [1, 7, 14, 30].map((n) => { const o = C.oddsAt(n), a = o.reduce((x, y) => x + y, 0); return o.map((x) => Math.round((x / a) * 100)); });
    return { bad: bad.slice(0, 6), kinds: Object.keys(seen).length, avg, odds };
  });
  A(!R.roll.bad.length && R.roll.kinds === 8, `抽出来的都合规、八种词缀都会出 ${JSON.stringify(R.roll)}`);
  A(R.roll.avg.every((v, i, a) => !i || v > a[i - 1] + 5), `档位越高评分越高 ${R.roll.avg}`);
  A(R.roll.odds[0][4] === 1 && R.roll.odds[2][4] === 6 && R.roll.odds[1][3] > R.roll.odds[0][3] && R.roll.odds[3].join() === R.roll.odds[2].join(), `越往后高档越多、到第 14 关封顶 ${JSON.stringify(R.roll.odds)}`);

  // ---- 带、分解、重洗 ----
  R.bag = await page.evaluate(() => {
    const N = window.__R, S = window.__S, r = {}, mk = (el, q, l) => N.add({ el, q, l }).rune.id;
    const a = mk('fire', 3, [['dmg', 2], ['trait', 3], ['hp', 1]]), b = mk('ice', 2, [['trait', 2], ['guard', 3]]), c = mk('wind', 1, [['speed', 3]]), d = mk('fire', 4, [['dmg', 3], ['card', 3], ['main', 3], ['xp', 3]]), e = mk('water', 1, [['trait', 1]]);
    r.on = [N.equip(a), N.equip(b), N.equip(c), N.equip(e)]; // 第四枚：满了，要说换掉谁
    r.same = N.equip(d); r.els = N.equipped().map((x) => `${x.el}${x.q}`); // 同元素：直接换掉
    r.swap = N.equip(e, c); r.els2 = N.equipped().map((x) => x.el);
    r.keepOn = N.scrap([d]); r.bag = N.data().list.length; // 带着的不能分解
    S.data.shards = { fire: 30 };
    r.gain = N.scrap([a]); r.fire = S.shards('fire'); r.gone = N.get(a);
    r.poor = N.reroll(c, 0); r.same2 = N.get(c).l[0].join(); // 没有风碎片：不扣、不变
    S.data.shards.wind = 25;
    const line = N.reroll(c, 0); r.line = !!line && line.join() !== 'speed,3'; r.wind = S.shards('wind'); r.before = N.get(c).l[0].join();
    N.keep(c, 0, line); r.after = N.get(c).l[0].join() === line.join();
    r.off = N.off(e); r.left = N.equipped().map((x) => x.el);
    r.saved = JSON.parse(localStorage.getItem('es.save')).runes.list.length;
    return r;
  });
  const B = R.bag;
  A(B.on.join() === 'true,true,true,false' && B.same && B.els.join() === 'fire4,ice2,wind1' && B.swap && B.els2.join() === 'fire,ice,water', `三枚不同元素、同元素换下来、满了要挑 ${JSON.stringify(B)}`);
  A(B.keepOn === 0 && B.bag === 5 && B.gain === 20 && B.fire === 50 && !B.gone, `带着的不分解；蓝色分解给 20 枚 ${JSON.stringify(B)}`);
  A(B.poor === null && B.same2 === 'speed,3' && B.line && B.wind === 15 && B.before === 'speed,3' && B.after && B.left.join() === 'fire,ice' && B.saved === 4, `碎片不够不扣；重洗扣 10、选了才换 ${JSON.stringify(B)}`);

  // 背包满了（T-123）：新的放进待领取，一枚不拆；腾出空位才收得进来；锁上的、带着的分解不了；自动分解默认关，打开才管白 / 白绿
  R.full = await page.evaluate(() => {
    const N = window.__R, C = window.__C, keep = JSON.stringify(N.data()), sh = JSON.stringify(window.__S.data.shards);
    while (!N.full) N.add({ el: 'earth', q: 2, l: [['dmg', 1], ['hp', 2]] });
    const ids = N.data().list.map((x) => x.id).join(), shards = JSON.stringify(window.__S.data.shards), r = {};
    const got = [5, 1, 3, 1, 2].map((q, i) => N.add({ el: ['void', 'light', 'fire', 'light', 'water'][i], q, l: [['hp', 1]] }));
    r.wait = got.every((x) => x.wait && !x.scrap) && N.waiting.length === 5; r.same = N.data().list.map((x) => x.id).join() === ids && JSON.stringify(window.__S.data.shards) === shards; r.note = N.waitNote(); r.fresh = N.fresh();
    r.none = N.take();                                                                      // 没有空位
    const free = N.data().list.filter((x) => !N.isOn(x.id)).slice(0, 3).map((x) => x.id);
    r.lock = N.lock(free[0]); r.plan = N.preview([...free, free[1], N.data().on[0], 99999]).list.length; r.junk = N.junk().some((x) => x.id === free[0]);
    N.scrap(free); r.left = N.used; r.kept = !!N.get(free[0]);
    // 存下来再读回来：一枚不丢、编号不重
    const back = JSON.parse(JSON.stringify(N.data())); window.__S.data.runes = back; r.back = N.waiting.length;
    r.take = N.take(); r.full = N.used; r.rest = N.waiting.length;
    const all = [...N.data().list, ...N.waiting].map((x) => x.id); r.uniq = new Set(all).size === all.length;
    r.from = N.waiting.map((x) => x.id).join() === got.slice(2).map((x) => x.rune.id).join(); // 先来的先收
    const w = N.waiting[0]; r.scrapWait = N.scrap([w.id]); r.waitLeft = N.waiting.length;
    r.off = !N.data().auto; N.setAuto(1); const a1 = N.add({ el: 'fire', q: 1, l: [['hp', 1]] }), a2 = N.add({ el: 'fire', q: 2, l: [['hp', 1], ['xp', 1]] }); r.auto = [!!a1.scrap && a1.scrap.n, !!a2.scrap, a2.wait];
    // 旧档：没有 wait / auto / lock 这些字段
    window.__S.data.runes = { list: [{ id: 1, el: 'fire', q: 1, l: [['hp', 1]] }], on: [1], next: 2, seen: 1 }; r.old = [N.waiting.length, N.guard(N.get(1)), N.junk().length]; const o1 = N.add({ el: 'ice', q: 1, l: [['hp', 1]] }); r.oldAdd = !o1.wait && !o1.scrap && N.data().list.length === 2;
    window.__S.data.runes = JSON.parse(keep); window.__S.data.shards = JSON.parse(sh);
    return r;
  });
  const U = R.full;
  A(U.wait && U.same && U.note === '背包满了，5 枚放在待领取' && U.fresh && U.none === 0, `满包连得五枚：都在待领取，背包和碎片不动 ${JSON.stringify(U)}`);
  A(U.lock && U.plan === 2 && !U.junk && U.left === 58 && U.kept, `锁上的、带着的、没有的不分解，重复的只算一次 ${JSON.stringify(U)}`);
  A(U.back === 5 && U.take === 2 && U.full === 60 && U.rest === 3 && U.uniq && U.from && U.scrapWait > 0 && U.waitLeft === 2, `存档读档不丢不重，先来的先收 ${JSON.stringify(U)}`);
  A(U.off && U.auto[0] === 5 && !U.auto[1] && U.auto[2] && U.old.join() === '0,on,0' && U.oldAdd, `自动分解默认关、只管打开的那一档；旧档能用 ${JSON.stringify(U)}`);

  // 带着的三枚不占格（负责人 12-28）：60 枚 + 带着 3 枚才满；带上一枚腾一格；满着卸下来不丢，只是新的进待领取
  R.room = await page.evaluate(() => {
    const N = window.__R, C = window.__C, keep = JSON.stringify(N.data()), r = {}; window.__S.data.runes = { list: [], on: [], next: 1, seen: 0 };
    const id = ['fire', 'ice', 'wind'].map((el) => N.add({ el, q: 3, l: [['hp', 1]] }).rune.id); for (const k of id) N.equip(k); r.none = N.used;
    while (!N.full) N.add({ el: 'earth', q: 1, l: [['hp', 1]] }); r.max = [N.used, N.data().list.length, N.waiting.length].join();
    const w = N.add({ el: 'void', q: 5, l: [['hp', 1]] }); r.wait = w.wait;
    N.off(id[0]); r.off = [N.used, N.full, N.take(), N.waiting.length, !!N.get(id[0])].join();
    N.equip(id[0]); r.on = [N.used, N.take()].join(); N.off(id[1]); N.equip(N.data().list.find((x) => x.el === 'earth').id); r.swap = [N.used, N.take()].join();
    N.scrap([N.data().list.find((x) => x.el === 'earth' && !N.isOn(x.id)).id]); r.took = [N.take(), N.used, N.data().list.length, N.waiting.length].join(); r.bag = C.RUNE.bag;
    window.__S.data.runes = JSON.parse(keep); return r;
  });
  A(R.room.none === 0 && R.room.max === '60,63,0' && R.room.wait && R.room.off === '61,true,0,1,true' && R.room.on === '60,0' && R.room.swap === '60,0' && R.room.took === '1,60,63,0', `带着的不占格，满着卸下来不丢 ${JSON.stringify(R.room)}`);

  // ---- 真正有多少用（T-124）：到顶 = 0，差一点 = 差的那点；主角按钮那条只有它当主角才算；重洗能洗出什么 ----
  R.real = await page.evaluate(() => {
    const N = window.__R, S = window.__S, keep = JSON.stringify([S.data.study, S.data.talents, S.data.lastMain, S.data.runes]), r = {};
    const at = (el, room) => { N._room = N.room; N.room = () => room; const x = N.real(el, ['dmg', 3]); N.room = N._room; delete N._room; return [x.want, x.n, !!x.why]; };
    r.dmg = [at('fire', 0), at('fire', 0.04), at('fire', 0.3)];
    S.data.lastMain = 'laser'; r.main = [N.hero, N.real('light', ['main', 2]).n, N.real('fire', ['main', 2]).n, N.real('fire', ['main', 2]).why];
    const a = { id: 1, el: 'fire', q: 3, l: [['dmg', 3], ['main', 3], ['hp', 1]] }, b = { id: 2, el: 'fire', q: 2, l: [['hp', 2], ['xp', 1]] };
    N._room = N.room; N.room = () => 0; r.worth = [N.worth(a), N.worth(b)]; r.cmp = N.compare(a, b).map((x) => [x.key, x.a, x.b].join()); r.rolls = N.rolls(a, 2).map((x) => [x.key, x.steps.length, !!x.why].join()); N.room = N._room; delete N._room;
    r.white = N.rolls({ el: 'ice', q: 1, l: [['hp', 1]] }, 0).every((x) => x.steps.length === 2);
    [S.data.study, S.data.talents, S.data.lastMain, S.data.runes] = JSON.parse(keep);
    return r;
  });
  const E = R.real;
  A(E.dmg.map((x) => x.join()).join(' ') === '10,0,true 10,4,true 10,10,false' && E.main[0] === 'light' && E.main[1] === 9 && E.main[2] === 0 && /光/.test(E.main[3]), `到顶的伤害写实际 0，副系的主角按钮不算 ${JSON.stringify(E)}`);
  A(E.worth.join() === '1,3' && E.cmp.join(' ') === 'hp,6,4 xp,3,0' && E.rolls.length === 6 && !E.rolls.some((x) => /^(dmg|main)/.test(x)) && E.white, `对比和重洗预告 ${JSON.stringify(E)}`);

  // ---- 用：上限、融合平均、各条词缀 ----
  await page.evaluate(() => {
    const N = window.__R, S = window.__S;
    S.record(1, { time: 360, kills: 1, cleared: true, stars: 3 }); S.record(2, { time: 360, kills: 1, cleared: true, stars: 3 });
    S.data.runes = { list: [
      { id: 1, el: 'light', q: 5, l: [['dmg', 3], ['trait', 3], ['card', 3], ['main', 3], ['hp', 3]] },
      { id: 2, el: 'fire', q: 5, l: [['dmg', 2], ['trait', 3], ['guard', 3], ['speed', 3], ['xp', 3]] },
      { id: 3, el: 'thunder', q: 4, l: [['dmg', 1], ['trait', 2], ['card', 1], ['hp', 1]] },
      { id: 4, el: 'thunder', q: 1, l: [['hp', 3]] },
    ], on: [1, 2, 3], next: 5, seen: 3 };
    S.data.study = { fire: 10 }; S.data.studyBreak = { fire: 1 }; S.data.talents = { alloc: { power: 3 } };
  });
  await start({ stage: 2, main: 'laser' });
  R.live = await page.evaluate(() => {
    const g = window.__G, N = window.__R, T = g.combat.traits, r = {};
    // 火：研修 15% + 天赋 9% → 只剩 6%（写的 7%）；光没练研修 → 10% 全给
    r.dmg = ['light', 'fire', 'thunder', 'ice'].map((el) => Math.round(N.dmgOf[el] * 1000) / 10 || 0);
    r.fuse = N.dmg(['light', 'thunder']);
    r.mul = g.weapons.mainInst.studyMul();
    r.trait = { lumen: T.lumenMul, arc: T.arcMul, wind: T.galeMul, wet: g.combat.status.wetMul };
    r.fireTrait = N.trait('fire');
    r.cdMul = g.actives.cdMax / g.actives.cfg.act.cd;
    r.run = g.run.runes.length;
    const w = (id) => g.upgrades.candidates().find((c) => c.kind === 'weapon' && c.id === id)?.weight;
    r.weight = { chain: w('chain') / w('nova'), laser: w('laser') };
    // 学会以后：光一开始就有
    g.resonance.refresh();
    const st = () => ({ hp: g.player.stats.maxHp, now: g.player.hp, taken: g.player.stats.takenMul, speed: g.player.stats.moveSpeed, xp: g.player.stats.xpMul });
    r.a = st();
    g.weapons.add('flame'); g.resonance.refresh(); r.b = st();
    g.weapons.add('chain'); g.resonance.refresh(); r.c = st();
    return r;
  });
  const L = R.live;
  A(L.dmg.join() === '10,6,4,0' && near(L.fuse, 0.07) && near(L.mul, 1.1), `伤害：到三成为止、融合取平均 ${JSON.stringify(L)}`);
  A(near(L.trait.lumen, 1.08) && near(L.trait.arc, 1.09) && L.trait.wind === 1 && L.trait.wet === 1 && near(L.fireTrait, 0.2), `特性走研修的口子、没带的不变 ${JSON.stringify(L.trait)}`);
  A(near(L.cdMul, 0.88) && near(L.weight.chain, 1.4) && L.run === 3, `主角按钮冷却 -12%、更容易抽到 +40% ${JSON.stringify(L)}`);
  A(near(L.b.taken / L.a.taken, 0.96) && near(L.b.speed / L.a.speed, 1.04) && near(L.b.xp - L.a.xp, 0.06) && near(L.c.hp - L.b.hp, 4) && near(L.c.now - L.b.now, 4), `学会了才有 ${JSON.stringify([L.a, L.b, L.c])}`);

  // 暂停页写清楚；中途换了不影响这一局；读档照旧、血不会越读越多
  await page.evaluate(() => { const h = window.__ES.scene.getScene('Hud'); h.openPause(); });
  await active('Pause');
  R.pause = await page.evaluate(() => { const p = window.__ES.scene.getScene('Pause'); p.select('passive:rune'); return p.describe('passive:rune'); });
  await shot('runes-pause');
  A(R.pause.tag === '带了 3 / 3 枚' && /橙火：伤害 \+7%/.test(R.pause.desc) && /伤害到顶，实际 \+6%/.test(R.pause.desc), `暂停页 ${JSON.stringify(R.pause)}`);
  R.resume = await page.evaluate(async () => {
    const { snapshot } = await import('./src/systems/run-save.js');
    const g = window.__G; g.player.hp = 100;
    window.__snap = JSON.parse(JSON.stringify(snapshot(g)));
    window.__R.off(1); window.__R.off(2);
    return { maxHp: g.player.stats.maxHp, n: window.__snap.run.runes.length };
  });
  for (const [name, old] of [['again', false], ['old', true]]) {
    await page.evaluate((old) => {
      const sc = window.__ES.scene, s = JSON.parse(JSON.stringify(window.__snap));
      if (old) delete s.run.runes;
      const g = window.__G; g.weapons.__old = true; sc.stop('Pause'); sc.stop('Hud'); g.scene.start('Game', { resume: s });
    }, old);
    await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && !g.weapons.__old && g.run.time > 0; }, null, { timeout: 20000, polling: 50 });
    R[name] = await page.evaluate(() => { const g = window.__G = window.__ES.scene.getScene('Game'); g.spawner.update = () => {}; g.bosses.update = () => {}; g.player.takeDamage = () => {}; g.resonance.refresh(); return { live: window.__R.live.map((x) => x.el), hp: g.player.hp, maxHp: g.player.stats.maxHp, mul: g.weapons.mainInst.studyMul() }; });
  }
  A(R.again.live.join() === 'light,fire,thunder' && near(R.again.maxHp, R.resume.maxHp) && R.again.hp < 101.5 && near(R.again.mul, 1.1), `续局还是开局那三枚、血不变多 ${JSON.stringify([R.resume, R.again])}`);
  A(!R.old.live.length && R.old.mul === 1 && near(R.old.maxHp, R.resume.maxHp - 12), `更新前开的局 = 没带核心 ${JSON.stringify(R.old)}`);

  // ---- 掉 ----
  await page.evaluate(() => { const S = window.__S; S.data.runes = { list: [], on: [], next: 1, seen: 0 }; S.data.study = {}; S.data.talents = {}; S.data.run = null; S.data.shards = {}; });
  await start({ stage: 2, main: 'laser' });
  const w1 = await win();
  await shot('runes-win');
  A(w1.loot.why === 'free' && w1.n === 1 && ['thunder', 'water'].includes(w1.loot.rune.el) && w1.info.rune, `今天第一次通关掉一枚这张图的 ${JSON.stringify(w1)}`);
  await start({ stage: 2, main: 'laser' });
  const w2 = await win();
  A(w2.loot.why === 'paid' && !w2.loot.rune && w2.n === 1, `再打不掉 ${JSON.stringify(w2)}`);
  await start({ stage: 3, main: 'laser' });
  await page.evaluate(() => { window.__E.daily().used[2] = 1; window.__G.run.loot.why = 'first'; window.__G.run.loot.mul = 1; }); // 今天的免费已经在别的难度用掉、但这一关还没通关过
  const w3 = await win();
  A(w3.n === 2 && w3.loot.rune, `第一次通关新的关也掉 ${JSON.stringify(w3)}`);
  await start({ stage: 4, main: 'laser' });
  await page.evaluate(() => { window.__G.player.alive = false; });
  await active('GameOver');
  R.lose = await page.evaluate(() => window.__R.data().list.length);
  await start({ stage: 1, main: 'laser', daily: '2026-12-25' });
  const w4 = await win();
  A(R.lose === 2 && w4.n === 2 && !w4.loot, `战败、每日挑战不掉 ${R.lose} ${JSON.stringify(w4)}`);
  // 免费局打到一半去直接领了：领的时候给过，手上这局不再给
  await page.evaluate(() => { window.__now += 864e5; });
  await start({ stage: 2, main: 'laser' });
  R.half = await page.evaluate(() => { const r = window.__F.claim(1); return { el: r && r.rune.el, got: r && r.got, n: window.__R.data().list.length }; });
  const w5 = await win();
  A(['thunder', 'water'].includes(R.half.el) && R.half.n === 3 && !w5.loot.rune && w5.n === 3, `直接领给一枚、手上那局不重复给 ${JSON.stringify([R.half, w5.loot])}`);

  // ---- 页面 ----
  await menu({ stage: 2 });
  R.home = await page.evaluate(() => { const m = window.__ES.scene.getScene('Menu'); return { dot: !!m.sideBtns.rune.dot, farm: !!m.sideBtns.farm.dot }; });
  await shot('runes-home');
  A(R.home.dot, '有新核心：主界面红点');
  const tapMenu = (k) => page.evaluate((k) => { const b = window.__ES.scene.getScene('Menu').sideBtns[k]; b.emit('pointerdown'); b.emit('pointerup'); }, k);
  await page.evaluate(() => {
    const N = window.__R, C = window.__C, S = window.__S, d = S.data;
    d.runes = { list: [], on: [], next: 1, seen: 0 };
    let s = 11; const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647);
    for (let i = 0; i < 31; i++) N.add(C.rollRune(C.RUNE_ELEMENTS[(i * 4) % 9], [1, 2, 3, 2, 4, 1, 5, 2, 3][i % 9], rnd));
    N.data().seen = 28;
    d.shards = { fire: 200, water: 200, ice: 200, thunder: 200, wind: 200, earth: 200, poison: 200, light: 200, void: 5 };
  });
  await tapMenu('rune');
  await active('Rune');
  await shot('runes-page-empty');
  const P = (fn, arg) => page.evaluate(fn, arg);
  await P(() => { window.__T = (b) => { b.emit('pointerdown'); b.emit('pointerup'); }; window.__P = window.__ES.scene.getScene('Rune'); });
  R.page = await P(() => { const p = window.__P; return { cells: p.cells.length, pager: p.pager.length, first: p.cells[0].rune.q, slots: p.slots.map((s) => s.rune), dot: window.__R.fresh() }; });
  A(R.page.cells === 20 && R.page.pager === 2 && R.page.first === 5 && R.page.slots.every((x) => !x) && !R.page.dot, `二十枚一页、橙色在前、看过就没红点 ${JSON.stringify(R.page)}`);
  // 点格子 → 带上三枚不同元素
  R.equip = await P(() => {
    const p = window.__P, T = window.__T, els = [];
    for (let k = 0; k < 3; k++) {
      const c = p.cells.find((x) => !window.__R.rival(x.rune));
      T(c.box); els.push(c.rune.el); T(p.detail.main);
    }
    const better = p.cells.filter((c) => c.better).length;
    T(p.slots[0].box); const off = p.detail.main.label.text, noScrap = !p.detail.scrap; p.back();
    return { els, on: window.__R.equipped().map((r) => r.el), closed: !p.layer, off, noScrap, better };
  });
  A(R.equip.els.join() === R.equip.on.join() && new Set(R.equip.on).size === 3 && R.equip.closed && R.equip.off === '卸下' && R.equip.noScrap, `点格子带上 ${JSON.stringify(R.equip)}`);
  await shot('runes-page');
  // 同元素：写比带着的高多少；满了又没有同元素：先挑换下哪枚
  await P(() => { const p = window.__P, c = p.cells.find((x) => window.__R.rival(x.rune)); window.__T(c.box); });
  R.cmp = await P(() => { const d = window.__P.detail; return { main: d.main.label.text, rival: d.rival.el === d.rune.el }; });
  await shot('runes-detail-compare');
  A(R.cmp.main === '换上这枚' && R.cmp.rival, JSON.stringify(R.cmp));
  await P(() => { const p = window.__P; p.back(); const c = p.cells.find((x) => !window.__R.rival(x.rune)); window.__T(c.box); window.__new = c.rune.id; window.__T(p.detail.main); });
  await shot('runes-swap');
  R.swap = await P(() => { const p = window.__P, had = window.__R.data().on.slice(), n = p.swap.btns.length; window.__T(p.swap.btns[1]); return { n, had, now: window.__R.data().on.slice(), want: window.__new, closed: !p.layer && !p.swap }; });
  A(R.swap.n === 3 && R.swap.now[1] === R.swap.want && R.swap.now[0] === R.swap.had[0] && R.swap.closed, `换下第二枚 ${JSON.stringify(R.swap)}`);
  // 重洗：先扣，再挑；返回 = 留原来的；碎片不够弹「补齐材料」，不扣
  R.reroll = await P(() => {
    const p = window.__P, T = window.__T, S = window.__S, c = p.cells.find((x) => x.rune.q >= 3 && x.rune.el !== 'void'), r = c.rune, cost = window.__R.costOf(r), had = S.shards(r.el);
    T(c.box); T(p.detail.lines[1]);
    window.__r = r;
    const w = { free: S.shards(r.el) === had && !p.choice, rolls: p.wash.rolls.map((x) => x.key), others: r.l.filter((_, k) => k !== 1).map(([k]) => k) };
    p.back(); w.shut = !p.wash && !!p.detail; T(p.detail.lines[1]); T(p.wash.go);
    return { wash: w, paid: had - S.shards(r.el) === cost, open: !!p.choice, old: p.choice.old.join(), line: p.choice.line.join() };
  });
  await shot('runes-reroll');
  R.reroll2 = await P(() => {
    const p = window.__P, T = window.__T, r = window.__r, S = window.__S, o = {};
    p.back(); o.kept = r.l[1].join(); o.detail = !!p.detail && !p.choice;
    T(p.detail.lines[1]); T(p.wash.go); const cost = window.__R.costOf(r), had = S.shards(r.el), keep0 = r.l[1].join(); if (had < cost) S.addShards({ [r.el]: cost }); const had2 = S.shards(r.el); T(p.choice.againBtn); o.again = had2 - S.shards(r.el) === cost && !!p.choice && r.l[1].join() === keep0;
    const line = p.choice.line.join(); T(p.choice.newBtn); o.took = r.l[1].join() === line;
    p.back();
    p.filter = 'void'; p.render(); T(p.cells.find((x) => x.rune.q >= 2).box); const n = S.shards('void'); T(p.detail.lines[0]); T(p.wash.go); o.poor = !p.choice && S.shards('void') === n; o.mat = p.matDialog && p.matDialog.offer.items.map((x) => x.key).join(); p.back(); o.matGone = !p.matDialog && !!p.detail;
    p.back(); T(p.filters[0].box); o.all = p.filter === null && p.cells.length === 20;
    return o;
  });
  A(R.reroll.paid && R.reroll.open && R.reroll.old !== R.reroll.line && R.reroll2.kept === R.reroll.old && R.reroll2.detail && R.reroll2.took && R.reroll2.again && R.reroll.wash.free && R.reroll.wash.shut && R.reroll.wash.rolls.length === 8 - R.reroll.wash.others.length && !R.reroll.wash.rolls.some((k) => R.reroll.wash.others.includes(k)), `重洗先扣、新旧挑一条 ${JSON.stringify([R.reroll, R.reroll2])}`);
  A(R.reroll2.poor && R.reroll2.mat === 'shard' && R.reroll2.matGone && R.reroll2.all, `碎片不够不扣；筛选 ${JSON.stringify(R.reroll2)}`);
  // 分解：点两次；一键分解只动没带着的白绿；翻页；返回键回主界面
  R.scrap = await P(() => {
    const p = window.__P, T = window.__T, N = window.__R, o = {}, n = N.data().list.length;
    T(p.cells[0].box); const id = p.detail.rune.id; T(p.detail.scrap); o.once = !!N.get(id); T(p.detail.scrap); o.twice = !N.get(id);
    T(p.pager[1]); o.page = p.page; T(p.pager[0]);
    const low = N.data().list.filter((r) => r.q <= 2), on = low.filter((r) => N.isOn(r.id)).length;
    T(p.junkBtn); o.wait = N.data().list.length === n - 1 && p.tidy.plan.list.length === low.length - on; T(p.tidy.autos[1]); o.auto = N.data().auto; T(p.tidy.autos[0]); T(p.tidy.go); o.left = N.data().list.filter((r) => r.q <= 2).length === on; o.on = N.equipped().length;
    // 满包：底下多出「待领取」，切过去看，收得进来几枚收几枚；待领取的不能洗、能上锁
    while (N.used < window.__C.RUNE.bag - 1) N.add({ el: 'earth', q: 1, l: [['hp', 1]] });
    const w = [N.add({ el: 'ice', q: 3, l: [['hp', 1], ['xp', 1], ['dmg', 1]] }), N.add({ el: 'fire', q: 4, l: [['hp', 1], ['xp', 1], ['dmg', 1], ['card', 1]] }), N.add({ el: 'void', q: 1, l: [['hp', 1]] })];
    p.render(); o.count = p.waitBtn.label.text; T(p.waitBtn); o.tab = p.tab === 'wait' && p.cells.length === 2;
    T(p.cells[0].box); o.noWash = p.detail.lines.every((x) => x === null); T(p.detail.lock); o.locked = p.detail.rune.lock === 1; T(p.detail.main); o.fullStay = N.waiting.length === 2 && !!p.detail; p.back();
    T(p.waitBtn); o.bag = p.tab; T(p.cells[p.cells.length - 1].box); T(p.detail.scrap); T(p.detail.scrap); T(p.waitBtn); T(p.junkBtn); o.took = N.waiting.length; p.back(); o.tab2 = p.tab;
    return o;
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/runes-wait.png` });
  await P(() => { const p = window.__P; p.openTidy(); });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/runes-tidy.png` });
  await P(() => { const p = window.__P; p.back(); while (p.sys.isActive() && (p.layer || p.tidy || p.tab === 'wait')) p.back(); p.back(); });
  await active('Menu');
  A(R.scrap.auto === 1 && R.scrap.count === '待领取 2' && R.scrap.tab && R.scrap.noWash && R.scrap.locked && R.scrap.fullStay && R.scrap.bag === 'bag' && R.scrap.took === 1 && R.scrap.tab2 === 'bag', `待领取页 ${JSON.stringify(R.scrap)}`);
  A(R.scrap.once && R.scrap.twice && R.scrap.page === 1 && R.scrap.wait && R.scrap.left && R.scrap.on === 3, `分解点两次、一键只动白绿 ${JSON.stringify(R.scrap)}`);

  // 伤害到顶：页面上写清楚；第 1 关没通关前锁着
  await P(() => { const S = window.__S; S.data.talents = { alloc: { power: 5 } }; S.data.study = { light: 10 }; S.data.studyBreak = { light: 1 }; S.data.runes = { list: [{ id: 1, el: 'light', q: 2, l: [['dmg', 3], ['hp', 2]] }], on: [1], next: 2, seen: 1 }; });
  await tapMenu('rune');
  await active('Rune');
  R.cap = await P(() => window.__ES.scene.getScene('Rune').capInfo);
  await shot('runes-cap');
  A(R.cap.length === 1 && R.cap[0].real === 0 && R.cap[0].want === 10, `伤害到顶写实际加多少 ${JSON.stringify(R.cap)}`);
  // 今日材料：全部领取的提示里写核心；新核心红点当场亮
  await P(() => { window.__now += 864e5; window.__ES.scene.getScene('Rune').back(); });
  await active('Menu');
  await page.waitForFunction(() => window.__ES.scene.getScene('Menu').homeGroups, null, { timeout: 10000, polling: 100 });
  await tapMenu('farm');
  R.farm = await P(() => { const m = window.__ES.scene.getScene('Menu'), T = (b) => { b.emit('pointerdown'); b.emit('pointerup'); }; T(m.farmAll); return { toast: m.toastT.text, dot: !!m.sideBtns.rune.dot, n: window.__R.data().list.length }; });
  await shot('runes-farm');
  A(/元素核心：/.test(R.farm.toast) && R.farm.dot && R.farm.n > 1, `全部领取也给核心 ${JSON.stringify(R.farm)}`);
  await P(() => { window.__S.data.best = {}; });
  await menu();
  R.locked = await P(() => { const m = window.__ES.scene.getScene('Menu'), b = m.sideBtns.rune; b.emit('pointerdown'); b.emit('pointerup'); return { menu: m.sys.isActive(), tip: m.toastT && m.toastT.text }; });
  A(R.locked.menu && /通关第 1 关后开放/.test(R.locked.tip || ''), `新档锁着 ${JSON.stringify(R.locked)}`);
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); }
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
