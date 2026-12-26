// 选卡与容量回归包（T-107）。两部分：
//   一、定好的局面：最窄卡池（只剩主角没满）、主角参与融合（当主体 / 当材料）、两副系融合腾位、连续刷新、排除和屏蔽后撤销、续局、无尽九系学满
//   二、随机打：九个主角 × 主线 / 无尽 × 几个种子，从 1 级一直选到没得选，中间随机刷新、排除、屏蔽配方、存档读档；每一步都查：
//      还有合法升级时不能只给药水；给的每张都真能选、不重复；没给新元素时说得出原因；名额不超；读档后候选一样
// 复现：失败信息里有 主角 / 模式 / 种子 / 第几步，把环境变量 POOL 设成 "flame:stage:3" 只跑这一局
// 用法（CI：tools/test/ci.sh）：node check-draft-pool.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M02
 * @feature ES-DRAFT-05
 * @owner Claude（主要开发者，直接推 main；要求 T-107）
 * @status REVIEW
 * @contract 见文件头
 * @depends M02/upgrades.candidates choices refresh banish blockPair unblockPair apply capText onlyPotions, M08/run-save
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
const errs = [], R = {};
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const start = async (main) => {
  await page.evaluate((main) => { const sm = window.__ES.scene; for (const k of ['LevelUp', 'GameOver', 'Hud', 'Pause', 'Game']) if (sm.isActive(k) || sm.isPaused(k)) sm.stop(k); sm.getScene('Menu').scene.start('Game', { stage: 1, main, seed: 5 }); }, main);
  await page.waitForFunction((main) => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.weapons.starter === main && g.run && g.run.time < 1; }, main, { timeout: 30000, polling: 50 });
  await page.evaluate(async () => {
    const gs = window.__ES.scene.getScene('Game');
    gs.step = () => {}; // 画面停住，只测选卡
    const { UpgradeSystem } = await import('./src/systems/upgrades.js');
    const { PASSIVES, PASSIVE_MAX_LEVEL } = await import('./src/config/upgrades.js');
    const { PAIRS } = await import('./src/config/fusions.js');
    const { snapshot, restore } = await import('./src/systems/run-save.js');
    const { Rng } = await import('./src/core/rng.js');
    const { WEAPONS } = await import('./src/config/weapons.js');
    const keyOf = (c) => (c.pairs ? 'group' : UpgradeSystem.keyOf(c) || `${c.kind}:${c.id}:${c.spec ? c.spec.key : c.fusion ? c.fusion.key : ''}`);
    const flat = (cards) => cards.flatMap((c) => c.pairs || [c]);
    window.__D = {
      gs, u: gs.upgrades, w: gs.weapons, UpgradeSystem, PAIRS, PASSIVES, Rng, keyOf, flat, elOf: (id) => WEAPONS[id].element || WEAPONS[id].mainElement,
      max: () => { for (const id of Object.keys(PASSIVES)) gs.upgrades.passives.set(id, PASSIVE_MAX_LEVEL); },
      affix: () => { for (const c of gs.upgrades.candidates()) if (c.kind === 'affix') gs.upgrades.apply(c); },
      have: (list, lv = 5) => { for (const id of list) { gs.weapons.add(id); gs.weapons.owned.get(id).level = lv; } },
      take: (pred) => { const c = gs.upgrades.candidates().find(pred); return c ? gs.upgrades.apply(c) !== false : false; },
      keys: () => gs.upgrades.candidates().map(keyOf).filter((k) => !gs.upgrades.banned.has(k)).sort(),
      reload: () => { const s = JSON.parse(JSON.stringify(snapshot(gs))); restore(gs, s); },
    };
  });
};
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 30000, polling: 100 });

  // ---- 一、定好的局面 ----
  await start('flame');
  R.narrow = await page.evaluate(() => {
    const D = window.__D, { u, w } = D, o = {};
    // 五个副系都有去处：两组融合、一个觉醒；被动、词缀都满；没有排除。只剩主角没满 → 只有主角升级这一张，刷新几次都是它
    D.have(['nova', 'chain', 'orbit', 'guard', 'tornado']);
    o.fused = [D.take((c) => c.kind === 'fusion' && c.fusion.key === 'thunder+water'), D.take((c) => c.kind === 'fusion' && c.fusion.key === 'earth+ice')];
    o.awake = D.take((c) => c.kind === 'spec' && c.id === 'tornado');
    D.max(); D.affix();
    w.owned.get('flame').level = 3;
    o.pool = D.keys();
    const show = () => u.choices(3).map(D.keyOf).join();
    o.shown = [show(), show(), show()];
    u.tools.refresh = 5;
    o.refresh = Array.from({ length: 5 }, () => (u.refresh() || []).map(D.keyOf).join());
    u.choiceCount = 2; // 灾变「窄选」
    o.two = show();
    u.choiceCount = 3;
    D.reload();
    o.resumed = show();
    o.banMain = u.canUse('banish', u.candidates().find((c) => c.kind === 'weapon'));
    // 主角升满：名额只剩一个觉醒（融合两组用完）→ 给觉醒，不给药水；觉醒完才轮到技能点
    while (D.take((c) => c.kind === 'weapon' && c.id === 'flame'));
    D.affix();
    o.maxed = D.flat(u.choices(3)).map((c) => c.kind).join();
    o.onlyPotions = [u.onlyPotions(true)];
    D.take((c) => c.kind === 'spec' && c.id === 'flame');
    o.onlyPotions.push(u.onlyPotions(true), show());
    return o;
  });
  const N = R.narrow, main = 'weapon:flame';
  A(N.fused.every(Boolean) && N.awake, `摆局面 ${JSON.stringify([N.fused, N.awake])}`);
  A(N.pool.join() === main && [...N.shown, ...N.refresh, N.two, N.resumed].every((s) => s === main), `最窄卡池：只剩主角升级，刷新、窄选、续局都给它 ${JSON.stringify(N)}`);
  A(N.banMain === false && N.maxed === 'spec,spec' && N.onlyPotions[0] === false && N.onlyPotions[1] === true && /heal/.test(N.onlyPotions[2]), `主角满级后给觉醒，都用完才给药水 ${JSON.stringify(N)}`);

  R.mainFuse = {};
  for (const [name, m, other, host] of [['当主体', 'flame', 'tornado', null], ['当材料', 'tornado', 'flame', null]]) {
    await start(m);
    R.mainFuse[name] = await page.evaluate(({ m, other }) => {
      const D = window.__D, { u, w } = D, o = {};
      w.owned.get(m).level = 5;
      D.have([other]);
      const f = u.candidates().find((c) => c.kind === 'fusion');
      const slots = u.activeSlots(), els = u.usedSlots(), news = () => u.candidates().filter((c) => c.kind === 'weapon' && c.isNew).map((c) => c.id);
      o.card = [f.id, f.material, f.frees];
      u.apply(f);
      o.after = { freed: slots - u.activeSlots(), els: [els, u.usedSlots()], kept: w.kept ? w.kept.id : null, news: news().length, back: news().filter((id) => id === m || id === other) };
      D.reload();
      o.same = news().length === o.after.news && (w.kept ? w.kept.id : null) === o.after.kept;
      return o;
    }, { m, other, host });
    const x = R.mainFuse[name];
    A(x.card[2] === x.after.freed && x.after.back.length === 0 && x.after.els[1] <= x.after.els[0] && x.same, `主角${name}：腾的格子和卡上写的一样，用掉的元素不再出，读档一样 ${JSON.stringify(x)}`);
  }

  await start('laser');
  R.room = await page.evaluate(() => {
    const D = window.__D, { u } = D, o = {}, news = () => u.candidates().filter((c) => c.kind === 'weapon' && c.isNew).length;
    D.have(['nova', 'chain', 'orbit', 'guard']);
    o.full = [news(), u.capText().st.blocked];
    // 屏蔽配方再撤销：候选一样
    const f = u.candidates().find((c) => c.kind === 'fusion' && c.fusion.key === 'thunder+water'), k0 = D.keys().join();
    u.blockPair(f.fusion, [u.groupFusion([f])]);
    o.blocked = u.candidates().some((c) => c.kind === 'fusion' && c.fusion.key === 'thunder+water');
    u.unblockPair(f.fusion.key);
    o.unblocked = D.keys().join() === k0;
    // 排除一张被动再撤销（界面上的撤销 = 从名单拿掉）：排除后不出，撤销后又能出
    const p = u.candidates().find((c) => c.kind === 'passive');
    u.banish(p, [p]);
    o.banned = D.keys().includes(D.keyOf(p));
    u.banned.delete(D.keyOf(p));
    o.unbanned = D.keys().includes(D.keyOf(p));
    u.apply(f);
    o.freed = [news() > 0, u.capText().st.blocked, u.activeSlots()];
    D.take((c) => c.kind === 'weapon' && c.isNew);
    o.five = [news(), u.capText().st.blocked];
    return o;
  });
  const Rm = R.room;
  A(Rm.full.join() === '0,slots' && Rm.freed.join() === 'true,,3' && Rm.five.join() === '0,elements', `两副系融合腾一格、学第五种后封顶 ${JSON.stringify(Rm)}`);
  A(!Rm.blocked && Rm.unblocked && !Rm.banned && Rm.unbanned, `屏蔽、排除后都能撤销 ${JSON.stringify(Rm)}`);

  await start('chain');
  R.nine = await page.evaluate(() => {
    const D = window.__D, { u, w, gs } = D;
    gs.run.endless = true;
    let guard = 0;
    while (guard++ < 40 && D.take((c) => c.kind === 'weapon' && c.isNew));
    return { n: w.owned.size, st: u.capStatus(), left: w.availableIds().filter((id) => !w.owned.has(id)) };
  });
  A(R.nine.n === 9 && R.nine.left.length === 0 && R.nine.st.elements.join() === '8,8' && R.nine.st.slots.join() === '8,8', `无尽九系都学得到 ${JSON.stringify(R.nine)}`);

  // ---- 二、随机打 ----
  const only = process.env.POOL && process.env.POOL.split(':');
  R.fuzz = { runs: 0, steps: 0, potions: 0 };
  for (const m of only ? [only[0]] : ['flame', 'nova', 'orbit', 'chain', 'tornado', 'guard', 'trail', 'laser', 'voidorb']) {
    await start(m);
    const r = await page.evaluate(({ m, only }) => {
      const D = window.__D, { u, w, gs, Rng, keyOf, flat } = D, bad = [];
      let steps = 0, runs = 0, potions = 0;
      const clean = () => {
        for (const i of w.owned.values()) i.destroy();
        w.owned.clear(); w.consumed.clear(); if (w.kept) w.kept.destroy(); w.kept = null;
        w.add(m); u.passives.clear(); u.banned.clear(); u.blockedPairs.clear(); u.lockKey = null; u.unseen = {}; u.history = [];
        gs.run.endless = undefined;
      };
      for (const mode of only ? [only[1]] : ['stage', 'endless']) for (const seed of only ? [+only[2]] : [1, 2, 3]) {
        clean(); runs++;
        if (mode === 'endless') gs.run.endless = true;
        let a = (seed * 7919 + m.length * 131 + m.charCodeAt(0)) >>> 0;
        const rnd = (n) => { a = (Math.imul(a, 1103515245) + 12345) >>> 0; return Math.floor((a / 4294967296) * n); }; // 机器人自己的随机，不动游戏的
        Rng.seed(a);
        for (let k = 0; k < 160; k++) {
          const at = `${m}:${mode}:${seed} 第 ${k} 步`, fail = (t) => { if (bad.length < 6) bad.push(`${at} ${t} · ${[...w.owned].map(([id, i]) => `${id}${i.level}${i.fusion ? 'F' : i.spec ? 'A' : ''}`).join(' ')}`); };
          u.tools.refresh = 2; u.tools.banish = 2;
          const legal = u.candidates().filter((c) => !u.banned.has(D.UpgradeSystem.keyOf(c)));
          let cards = u.choices(3);
          if (rnd(6) === 0) cards = u.refresh() || cards;
          steps++;
          const real = cards.filter((c) => c.kind !== 'heal');
          if (legal.length && !real.length) fail('还有得学却只给药水');
          if (!legal.length && real.length) fail('没得学却给了别的卡');
          if (new Set(cards.map(keyOf)).size !== cards.length) fail(`重复 ${cards.map(keyOf)}`);
          if (cards.length < Math.min(3, new Set(legal.map((c) => (['fusion', 'spec', 'triad'].includes(c.kind) ? 'group' : c.kind === 'affix' ? 'affix' : keyOf(c)))).size)) fail(`少给了 ${cards.map(keyOf)}，合法 ${legal.map(keyOf)}`);
          const lk = new Set(legal.map((c) => (c.pairs ? '' : `${c.kind}:${c.id}:${c.affix || ''}`)));
          for (const c of flat(real)) if (!lk.has(`${c.kind}:${c.id}:${c.affix || ''}`)) fail(`给了选不了的 ${keyOf(c)}`);
          const st = u.capStatus(), news = legal.some((c) => c.kind === 'weapon' && c.isNew), allBanned = w.availableIds().every((id) => w.owned.has(id) || u.banned.has(`weapon:${id}`) || w.consumed.has(D.elOf(id)));
          if (!news && !st.blocked && !allBanned) fail('没有新元素也没说原因');
          if (st.elements[0] > st.elements[1] || st.slots[0] > st.slots[1] || st.fusions[0] > st.fusions[1] || st.specs[0] > st.specs[1]) fail(`超名额 ${JSON.stringify(st)}`);
          const more = u.capMore(st), can = legal.some((c) => c.kind === 'fusion');
          if (can && !more.fuse) fail('能融合却说不能');
          if (legal.some((c) => c.kind === 'spec') && !(more.awake > 0)) fail('能觉醒却说不能');
          if (st.blocked === 'slots' && legal.some((c) => c.kind === 'fusion' && c.frees > 0) && !more.frees) fail('能腾格却说不能');
          if (!real.length) { potions++; if (!u.onlyPotions(true)) fail('只有药水但不肯存技能点'); break; }
          const act = rnd(12);
          if (act === 0) { const c = cards.find((x) => u.canUse('banish', x)); if (c && u.banned.size < 2) { const list = u.banish(c, cards); if (list.some((x) => keyOf(x) === keyOf(c))) fail(`排除后还在 ${keyOf(c)}`); cards = list; } }
          if (act === 1) { const f = flat(cards).find((x) => x.kind === 'fusion'); if (f && u.blockedPairs.size < 2) { u.blockPair(f.fusion, cards); if (u.candidates().some((x) => x.fusion === f.fusion)) fail(`屏蔽后还在 ${f.fusion.key}`); continue; } }
          if (act === 2) { const k0 = D.keys().join(); D.reload(); if (D.keys().join() !== k0) fail(`读档后候选变了\\n${k0}\\n${D.keys().join()}`); continue; }
          const c0 = cards.filter((c) => c.kind !== 'heal')[rnd(cards.filter((c) => c.kind !== 'heal').length)];
          if (!c0) continue;
          const c = c0.pairs ? c0.pairs[rnd(c0.pairs.length)] : c0;
          if (u.apply(c) === false) fail(`选了不生效 ${keyOf(c)}`);
          if (k === 159) fail('160 次还没选完');
        }
      }
      return { bad, steps, runs, potions };
    }, { m, only });
    R.fuzz.runs += r.runs; R.fuzz.steps += r.steps; R.fuzz.potions += r.potions;
    for (const b of r.bad) errs.push('ASSERT: ' + b);
  }
  A(only || (R.fuzz.runs === 54 && R.fuzz.steps > 2500 && R.fuzz.potions === 54), `随机打都选到头 ${JSON.stringify(R.fuzz)}`);
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
