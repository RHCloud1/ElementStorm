// 技能点（ES-POTION-01，systems/potions.js；负责人 12-24：技能学完后升级只剩药水，一直弹窗很卡 → 攒起来自己用，还能换坦度；
// 同日改：存成技能点，一有得学就弹选择窗口，没得学才是点一下回血；按钮缩小上移）：
//   1. 还有卡可选：升级照常弹窗，不存点，按钮不出现
//   2. 能学的都学完：升级不弹窗、不暂停，每级存 1 点，升级自带的 20% 回血照旧；提示只出一次
//   3. 又有得学了：窗口自己弹出来，写着还剩几点；「先存着」不扣点、不给金币、也不再弹（按钮写「学」，点它重新打开），或者等下次升级真的学了东西再弹；一点选一次
//   4. 真的点按钮：用一点回 30%；3 秒内再点无效；满血不用；断愈不能用；暂停时点不到
//   5. 存满 30 点以后自动换成属性，两样轮着加，都满了就回血；属性有上限
//   6. 点「强化」：两张卡 + 先留着；换一次扣一点、还有就接着开；生命上限 +5%、减伤 2% 真的生效
//   7. 快照存取：点数、换过的次数、属性都对；旧快照没有 = 没开始攒
//   8. 真的通关一次再选无尽：主线里存着的点一个个弹出来选，选完存数归零
//   9. 按钮：画出来的不超过原来的一半大，贴着右边、比主角高，和别的按钮不重叠
//   截图 potion-hud / potion-endless / potion-cards / potion-again / potion-endless-pick .png
// 用法（CI：tools/test/ci.sh）：node check-potion.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M02
 * @feature ES-POTION-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends systems/potions, M02/upgrades.onlyPotions, M08/run-save, M09/HudScene
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const VW = 405, VH = 720;
const page = await browser.newPage({ viewport: { width: VW, height: VH } });
const errs = [], R = {};
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const playing = () => page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run && g.run !== window.__oldRun && g.run.time > 0.05 && window.__ES.scene.getScene('Hud').potBtn; }, null, { timeout: 25000, polling: 100 });
// 关掉刷怪，主角不会被打；技能照常
const calm = () => page.evaluate(() => {
  const gs = (window.__G = window.__ES.scene.getScene('Game'));
  gs.spawner.update = () => {}; gs.bosses.update = () => {}; gs.enemies.releaseAll();
});
const start = async (data) => {
  // 上一局存着技能点又有得学时，每一帧都可能去开选择窗口；开窗要等下一帧才生效，这时换局的话窗口会盖在新的一局上 → 先不让它再开，等两帧，再关窗换局
  const f = await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); if (g.potions) g.potions.takeBack = () => false; return window.__ES.loop.frame; });
  await page.waitForFunction((f) => window.__ES.loop.frame >= f + 2, f, { timeout: 30000, polling: 40 });
  await page.evaluate((data) => { const sc = window.__ES.scene, g = sc.getScene('Game'); window.__oldRun = g.run; if (sc.isActive('LevelUp')) sc.stop('LevelUp'); const from = sc.getScenes(true)[0]; from.scene.start('Game', data); }, data);
  await playing();
  await calm();
};
// 把能选的全部放逐掉 = 只剩药水
const learnAll = () => page.evaluate(() => { const u = window.__G.upgrades; for (const c of u.candidates()) { const k = u.constructor.keyOf(c); if (k) u.banned.add(k); } u.sanitizeBanned = () => {}; return u.onlyPotions(); });
const look = () => page.evaluate(() => {
  const g = window.__G, p = g.player, sc = window.__ES.scene, h = sc.getScene('Hud');
  return { n: g.potions.n, lv: { ...g.potions.lv }, wait: g.potions.wait > 0, on: g.potions.on, pending: g.xp.pending, hp: p.hp, max: p.stats.maxHp, taken: p.stats.takenMul,
    card: sc.isActive('LevelUp'), paused: sc.isPaused('Game'), btn: h.potBtn.visible, grow: h.growBtn.visible, num: h.potNum.text };
});
// 等一会儿，而且至少真的画了 4 帧（测试机忙的时候一帧要几百毫秒，只等固定时间会看到上一步的样子）
const step = async (ms = 160) => {
  const f = await page.evaluate(() => window.__ES.loop.frame);
  await page.waitForTimeout(ms);
  await page.waitForFunction((f) => window.__ES.loop.frame >= f + 4, f, { timeout: 30000, polling: 40 });
};
const until = (fn, ms = 30000) => page.waitForFunction(fn, null, { timeout: ms, polling: 60 }).then(() => true, () => false);
// 选择窗口开好了（不是刚选完、还没关掉的那个）
const opened = () => until(() => { const L = window.__ES.scene.getScene('LevelUp'); return L?.sys.isActive() && L.choices && !L.picked && L.choices !== window.__done; });
// 窗口关了、战斗继续
const closed = () => until(() => !window.__ES.scene.isActive('LevelUp') && window.__ES.scene.isActive('Game'));
// 战斗里再过 sec 秒，看这期间有没有弹窗
const played = async (sec) => {
  await page.evaluate((sec) => { window.__until = window.__G.run.time + sec; }, sec);
  await until(() => { const L = window.__ES.scene.getScene('LevelUp'); return window.__G.run.time >= window.__until || (L?.sys.isActive() && L.choices !== window.__done); }, 60000);
  return page.evaluate(() => (window.__ES.scene.isActive('LevelUp') ? 'window' : 'quiet'));
};
const later = () => page.evaluate(() => { const L = window.__ES.scene.getScene('LevelUp'); window.__done = L.choices; L.tool('skip'); }); // 点「先存着」
// 真的用鼠标点 HUD 上的按钮
const tap = async (key) => {
  const at = await page.evaluate((key) => { const b = window.__ES.scene.getScene('Hud')[key], r = window.__ES.canvas.getBoundingClientRect(); return [r.left + (b.x / 720) * r.width, r.top + (b.y / 1280) * r.height]; }, key);
  await page.mouse.click(at[0], at[1], { delay: 60 });
  await step();
};
const pick = async (i) => { // 直接走卡片的确认（点卡手感由 check-select-ui 管）
  await opened();
  await page.evaluate((i) => { const L = window.__ES.scene.getScene('LevelUp'); window.__done = L.choices; L.onPick(L.choices[i]); }, i);
  await step(260);
};
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 25000, polling: 100 });
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').scene.start('Game', { stage: 1, main: 'laser', trial: true, seed: 5 }); });
  await playing(); await calm();

  // 1) 还有卡可选
  await page.evaluate(() => { window.__G.xp.pending = 1; });
  await page.waitForFunction(() => window.__ES.scene.isActive('LevelUp'), null, { timeout: 15000, polling: 60 });
  R.normal = await look();
  A(R.normal.card && R.normal.paused && R.normal.n === 0 && !R.normal.on && !R.normal.btn, `有得选时照常弹窗 ${JSON.stringify(R.normal)}`);
  await pick(0);

  // 2) 都学完了
  A(await learnAll(), '候选全放逐后只剩药水');
  R.stored = await page.evaluate(async () => {
    const g = window.__G, p = g.player, sc = window.__ES.scene;
    p.hp = p.stats.maxHp * 0.3;
    const h0 = p.hp, heal = p.stats.maxHp * p.stats.levelUpHeal;
    g.xp.add(g.run.xpNext - g.run.xp + 0.01); // 真的升一级
    const got = p.hp - h0;
    g.xp.pending += 2; // 再加两次（宝箱的免费升级也走这里）
    let paused = false;
    // 看够 12 帧（只等固定时间的话，测试机忙时可能一帧都没过，按钮还没来得及画出来）
    for (const f = window.__ES.loop.frame, t = Date.now(); window.__ES.loop.frame < f + 12 && Date.now() - t < 30000;) { await new Promise((r) => setTimeout(r, 40)); paused = paused || sc.isPaused('Game') || sc.isActive('LevelUp'); }
    return { got, heal, paused, tips: sc.getScene('Hud').discoverQueue.length };
  });
  Object.assign(R.stored, await look());
  A(R.stored.n === 3 && R.stored.pending === 0 && !R.stored.paused && !R.stored.card, `三次升级存成 3 点、不弹窗不暂停 ${JSON.stringify(R.stored)}`);
  A(near(R.stored.got, R.stored.heal, 0.5), `升级自带的回血照旧 ${R.stored.got} / ${R.stored.heal}`);
  A(R.stored.btn && R.stored.grow && R.stored.num === '3', `按钮出现、数字对 ${R.stored.num}`);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/potion-hud.png` });

  // 2b) 又有得学了（放回一个被动）：窗口自己弹
  const win = () => page.evaluate(() => {
    const L = window.__ES.scene.getScene('LevelUp'), g = window.__G, on = window.__ES.scene.isActive('LevelUp');
    return { on, crown: on ? (L.children.list.find((o) => o.type === 'Text' && /^(第 \d+ 级|技能点)/.test(o.text)) || {}).text : null, skip: on && L.hits.skip ? L.hits.skip.label : null,
      n: g.potions.n, pending: g.xp.pending, gold: g.run.gold, lv: g.upgrades.passives.get(window.__pid) || 0, cards: on ? L.choices.map((c) => c.name) : [] };
  });
  await page.evaluate(() => { const u = window.__G.upgrades, c = u.candidates().find((x) => x.kind === 'passive' && !(u.passives.get(x.id) > 0)); window.__pid = c.id; u.banned.delete(u.constructor.keyOf(c)); });
  R.again = { popped: await opened() };
  await step(600);
  await page.screenshot({ path: `${out}/potion-again.png` });
  R.again.first = await win();
  A(R.again.popped && R.again.first.crown === '技能点 3 点' && R.again.first.skip === '先存着', `又有得学：窗口自己弹，写着 3 点，「先存着」 ${JSON.stringify(R.again)}`);
  await later();
  await closed();
  R.again.kept = await win();
  R.again.quiet = { ...await win(), after: await played(1.6) };
  A(!R.again.kept.on && R.again.kept.n === 3 && R.again.kept.pending === 0 && R.again.kept.gold === R.again.first.gold && R.again.quiet.after === 'quiet', `先存着：不扣点、不给金币、不再弹 ${JSON.stringify([R.again.kept, R.again.quiet])}`);
  R.again.label = await page.evaluate(() => { const h = window.__ES.scene.getScene('Hud'); return { learn: h.potLearn.visible, icon: h.potIcon.visible, alpha: h.potBtn.alpha }; });
  A(R.again.label.learn && !R.again.label.icon && R.again.label.alpha === 1, `先存着以后按钮上写「学」 ${JSON.stringify(R.again.label)}`);
  await page.evaluate(() => { const p = window.__G.player; window.__hp0 = p.hp; });
  await tap('potBtn');
  R.again.reopen = { popped: await opened(), hpSame: await page.evaluate(() => Math.abs(window.__G.player.hp - window.__hp0) < 1) };
  Object.assign(R.again.reopen, await win());
  A(R.again.reopen.popped && R.again.reopen.hpSame && R.again.reopen.crown === '技能点 3 点', `还有得学时点按钮：重新打开选择窗口，不是回血 ${JSON.stringify(R.again.reopen)}`);
  await later();
  await closed();
  await page.evaluate(() => { window.__G.xp.pending = 1; }); // 真的升一级
  await opened();
  R.again.level = await win();
  A(/^第 \d+ 级$/.test(R.again.level.crown || '') && R.again.level.n === 3, `升级的窗口照常写第几级 ${JSON.stringify(R.again.level)}`);
  await pick(0);
  R.again.steps = [];
  for (let k = 0; k < 2; k++) { A(await opened(), '学了东西以后存着的点接着弹'); R.again.steps.push(await win()); await pick(0); }
  await page.evaluate(() => { const u = window.__G.upgrades; u.banned.add('passive:' + window.__pid); }); // 又没得学了
  if ((await played(0.6)) === 'window') await later(); // 放逐前那一帧可能已经弹出来了
  await closed();
  R.again.end = await win();
  A(R.again.steps[0].crown === '技能点 3 点' && R.again.steps[1].crown === '技能点 2 点' && R.again.steps[1].lv === 2, `一点选一次 ${JSON.stringify(R.again.steps)}`);
  A(R.again.end.n === 1 && R.again.end.lv === 3 && R.again.end.pending === 0, `用掉 2 点还剩 1 点 ${JSON.stringify(R.again.end)}`);
  await page.evaluate(() => { const po = window.__G.potions; po.n = 3; po.hold = false; });
  await step();

  // 3) 点按钮回血
  await page.evaluate(() => { const p = window.__G.player; p.hp = p.stats.maxHp * 0.3; });
  await tap('potBtn');
  R.drink = await look();
  A(R.drink.n === 2 && near(R.drink.hp / R.drink.max, 0.6, 0.01) && R.drink.wait, `点一下用一点、回 30% ${JSON.stringify(R.drink)}`);
  await tap('potBtn');
  R.twice = await look();
  A(R.twice.n === 2, `3 秒内再点不会连用 ${R.twice.n}`);
  await page.evaluate(() => { const g = window.__G; g.potions.wait = 0; g.player.hp = g.player.stats.maxHp; });
  await tap('potBtn');
  A((await look()).n === 2, '满血不用');
  await page.evaluate(() => { const g = window.__G; g.player.noHeal = true; g.player.hp = 10; });
  await tap('potBtn');
  A((await look()).n === 2, '断愈不能用');
  await page.evaluate(() => { window.__G.player.noHeal = false; window.__ES.scene.pause('Game'); });
  await tap('potBtn');
  A((await look()).n === 2, '暂停时点不到');
  await page.evaluate(() => { window.__ES.scene.resume('Game'); });
  await step();

  // 4) 存满自动换属性、都满了回血
  R.full = await page.evaluate(() => {
    const g = window.__G, po = g.potions, p = g.player, max0 = p.stats.maxHp / (1 + 0.05 * po.lv.hp);
    while (po.n < 30) po.add();
    const at30 = { n: po.n, ...po.lv };
    for (let i = 0; i < 4; i++) po.add();
    const at34 = { n: po.n, ...po.lv };
    for (let i = 0; i < 40; i++) po.add();
    p.hp = 5; po.add();
    return { at30, at34, end: { n: po.n, ...po.lv }, healed: (p.hp - 5) / p.stats.maxHp, max: p.stats.maxHp / max0, taken: p.stats.takenMul, canGrow: ['hp', 'dr'].some((k) => po.canGrow(k)) };
  });
  A(R.full.at30.n === 30 && R.full.at30.hp === 0 && R.full.at30.dr === 0, `存到 30 点前不自动换 ${JSON.stringify(R.full.at30)}`);
  A(R.full.at34.n === 30 && R.full.at34.hp === 2 && R.full.at34.dr === 2, `存满以后两样轮着加 ${JSON.stringify(R.full.at34)}`);
  A(R.full.end.hp === 10 && R.full.end.dr === 10 && R.full.end.n === 30 && near(R.full.healed, 0.3, 0.01) && !R.full.canGrow, `属性有上限、都满了改成回血 ${JSON.stringify(R.full)}`);
  A(near(R.full.max, 1.5, 0.001) && near(R.full.taken, 0.8, 1e-6), `封顶：生命 +50%、受伤 -20% ${JSON.stringify([R.full.max, R.full.taken])}`);
  await step();
  A(!(await look()).grow, '都加满后「强化」收起');

  // 5) 点「强化」换属性
  R.shop = await page.evaluate(() => { const g = window.__G, po = g.potions; po.lv = { hp: 0, dr: 0 }; po.n = 2; g.upgrades.recalcPlayer(); g.player.hp = 50; return { max: g.player.stats.maxHp }; });
  await step();
  await tap('growBtn');
  await page.waitForFunction(() => window.__ES.scene.isActive('LevelUp'), null, { timeout: 15000, polling: 60 });
  await page.waitForTimeout(700);
  R.shop.cards = await page.evaluate(() => window.__ES.scene.getScene('LevelUp').choices.map((c) => `${c.name}｜${c.desc}`));
  await page.screenshot({ path: `${out}/potion-cards.png` });
  A(R.shop.cards.length === 3 && R.shop.cards[2].startsWith('先留着'), `两张属性卡 + 先留着 ${JSON.stringify(R.shop.cards)}`);
  A(R.shop.cards[0].includes(`最大生命 ${Math.round(R.shop.max * 10)} → ${Math.round(R.shop.max * 10.5)}`) && R.shop.cards[1].includes('受到的伤害 -2%\n') && !/[+-]0%/.test(R.shop.cards.join('')), `属性卡写换前换后的数 ${JSON.stringify(R.shop.cards)}`);
  await pick(0);
  await page.waitForFunction(() => window.__ES.scene.isActive('LevelUp'), null, { timeout: 15000, polling: 60 }); // 还剩 1 个：接着开
  R.shop.one = await look();
  A(R.shop.one.n === 1 && R.shop.one.lv.hp === 1 && near(R.shop.one.max, R.shop.max * 1.05, 0.01), `换一次生命上限 +5%、扣一个、接着开 ${JSON.stringify(R.shop.one)}`);
  await pick(1);
  await step(300);
  R.shop.two = await look();
  A(R.shop.two.n === 0 && R.shop.two.lv.dr === 1 && near(R.shop.two.taken, 0.98) && !R.shop.two.card && !R.shop.two.grow && !R.shop.two.btn, `用完自动收起 ${JSON.stringify(R.shop.two)}`);
  R.hurt = await page.evaluate(() => { const g = window.__G, p = g.player; g.potions.lv.dr = 10; g.upgrades.recalcPlayer(); p.invuln = 0; p.shieldT = 0; p.charAbsorb = p.absorbHit = null; p.hp = 100; p.takeDamage(20, 'shot'); return 100 - p.hp; });
  A(near(R.hurt, 16, 0.01), `减伤加满：20 点伤害只掉 16 ${R.hurt}`);

  // 6) 快照
  R.snap = await page.evaluate(async () => {
    const { snapshot } = await import('./src/systems/run-save.js');
    const g = window.__G; g.potions.n = 4; g.potions.lv = { hp: 3, dr: 2 }; g.potions.used = 5; g.upgrades.recalcPlayer(); g.player.hp = 77;
    window.__snap = JSON.parse(JSON.stringify(snapshot(g)));
    const old = JSON.parse(JSON.stringify(window.__snap)); delete old.potions; window.__snapOld = old;
    return { saved: window.__snap.potions, max: g.player.stats.maxHp };
  });
  const resume = async (which) => {
    await start({ stage: 1, main: 'laser', trial: true });
    return page.evaluate(async (which) => { const { restore } = await import('./src/systems/run-save.js'); const g = window.__G; restore(g, window[which]); const p = g.player; return { n: g.potions.n, lv: { ...g.potions.lv }, used: g.potions.used, on: g.potions.on, max: p.stats.maxHp, taken: p.stats.takenMul, hp: p.hp, text: g.potions.summary() }; }, which);
  };
  R.back = await resume('__snap');
  A(R.back.n === 4 && R.back.lv.hp === 3 && R.back.lv.dr === 2 && R.back.used === 5 && R.back.on && near(R.back.max, R.snap.max, 0.01) && near(R.back.taken, 0.96) && near(R.back.hp, 77, 0.01), `续局：数量、属性、血量都对 ${JSON.stringify([R.snap, R.back])}`);
  R.backOld = await resume('__snapOld');
  A(R.backOld.n === 0 && !R.backOld.on && R.backOld.text === null && near(R.backOld.taken, 1), `旧快照没有技能点 = 没开始攒 ${JSON.stringify(R.backOld)}`);

  // 9) 按钮位置：不和主动按钮、清场按钮叠在一起；贴着右边、比主角（画面正中）高，画出来不到原来（半径 50）的一半
  await learnAll(); // 没得学，不然窗口会弹出来挡住
  R.layout = await page.evaluate(async () => {
    const { BAR_LAYOUT } = await import('./src/scenes/SkillBar.js');
    const g = window.__G, h = window.__ES.scene.getScene('Hud'), out = {};
    g.potions.on = true; g.potions.n = 5;
    for (const m of ['stage', 'endless']) {
      h.placeControls(m); h.updatePotions();
      const box = (b, hw, hh) => ({ l: b.x - hw, r: b.x + hw, t: b.y - hh, b: b.y + hh });
      const T = h.potBtn.tap, W = h.growBtn.tap, P = box(h.potBtn, T.r, T.r), G = box(h.growBtn, W.w / 2, W.h / 2), Act = box(h.actBtn, 63, 63), C = box(h.clearBtn, 75, 38);
      const hit = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
      const draw = h.potBg.displayWidth / 2;
      out[m] = { p: P, g: G, draw, hitR: T.r, overlap: [hit(P, Act), hit(P, C), hit(G, Act), hit(G, C), hit(G, P)], inside: P.r <= 720 && G.r <= 720, edge: Math.min(P.l, G.l) >= 620, high: G.b <= 580 && P.t >= 330, small: draw * draw <= 0.5 * 50 * 50, want: BAR_LAYOUT[m].potion };
    }
    return out;
  });
  for (const m of ['stage', 'endless']) A(R.layout[m].overlap.every((x) => !x) && R.layout[m].inside && R.layout[m].edge && R.layout[m].high && R.layout[m].small && R.layout[m].hitR >= 44, `${m}：按钮不重叠、贴右边、比主角高、画小了但还好点 ${JSON.stringify(R.layout[m])}`);
  await page.waitForFunction(() => { const h = window.__ES.scene.getScene('Hud'); return !h.banner || !h.banner.active; }, null, { timeout: 15000 }).catch(() => {});
  const pop = await page.evaluate(() => { const g = window.__G, L = window.__ES.scene.getScene('LevelUp'); return L.sys.isActive() ? { cards: (L.choices || []).map((c) => c.name), n: g.potions.n, pending: g.xp.pending, t: g.run.time, only: g.upgrades.onlyPotions(true) } : null; });
  A(!pop, `没得学：不弹窗 ${JSON.stringify(pop)}`);
  await page.screenshot({ path: `${out}/potion-endless.png` });

  // 8) 真的通关一次：主线里全学完、存 4 点 → 选无尽 → 自动弹 4 次
  await page.evaluate(() => { const sc = window.__ES.scene, g = sc.getScene('Game'); window.__oldRun = g.run; sc.getScenes(true)[0].scene.start('Game', { stage: 1, main: 'laser', seed: 11 }); });
  await playing();
  R.endless = await page.evaluate(() => {
    const g = (window.__G = window.__ES.scene.getScene('Game')), u = g.upgrades;
    g.spawner.update = () => {}; g.enemies.releaseAll();
    g.player.stats.maxHp = g.player.hp = 1e7; g.player.takeDamage = () => false;
    let n = 0; // 主线能学的全学完
    while (!u.onlyPotions() && n < 400) {
      const cs = u.choices(3), c0 = cs.find((c) => c.kind !== 'heal'); if (!c0) break;
      const c = c0.pairs ? c0.pairs[n % c0.pairs.length] : c0.routes ? { ...c0, route: c0.routes[0].id } : c0;
      u.apply(c); n++;
    }
    const cap = u.capStatus();
    g.xp.pending = 4;
    return { learned: n, slots: cap.slots, only: u.onlyPotions(), elements: cap.elements };
  });
  await page.waitForFunction(() => window.__G.potions.n === 4, null, { timeout: 30000, polling: 60 });
  await page.evaluate(() => { const g = window.__G; g.bosses.schedule = [{ at: g.run.time + 0.05, id: 'golem', final: true }]; g.bosses.bossIndex = 0; });
  await page.waitForFunction(() => !!window.__G.bosses.boss, null, { timeout: 30000, polling: 60 });
  await page.evaluate(() => { const g = window.__G, b = g.bosses.boss; g.combat.damage(b, b.hp + 1, {}); while (g.enemies.count > 0) { const e = g.enemies.list.find((x) => !x.dead); if (!e) break; g.combat.damage(e, e.hp + 1, {}); } });
  await page.waitForFunction(() => window.__ES.scene.isActive('GameOver'), null, { timeout: 30000, polling: 60 });
  await page.waitForTimeout(400);
  Object.assign(R.endless, await page.evaluate(() => { const g = window.__G, u = g.upgrades, sum = () => [...g.weapons.owned.values()].reduce((a, w) => a + w.level, 0); window.__sum = sum; const real = u.apply.bind(u); window.__applied = 0; u.apply = (c) => { window.__applied++; return real(c); }; return { atEnd: g.potions.n, sum0: sum(), ok: g.startEndless() }; }));
  R.endless.shown = [];
  for (let k = 0; k < 4; k++) {
    if (!(await opened())) break;
    await step(300);
    if (k === 0) await page.screenshot({ path: `${out}/potion-endless-pick.png` });
    const w = await win(); R.endless.shown.push({ crown: w.crown, cards: w.cards });
    await page.evaluate(() => { const L = window.__ES.scene.getScene('LevelUp'), c = L.choices.find((x) => x.kind === 'weapon') || L.choices[0]; window.__done = L.choices; L.onPick(c.pairs ? c.pairs[0] : c.routes ? { ...c, route: c.routes[0].id } : c); });
    await step(260);
  }
  await closed();
  await played(1.3);
  Object.assign(R.endless, await page.evaluate(() => { const g = window.__G; return { left: g.potions.n, pending: g.xp.pending, card: window.__ES.scene.isActive('LevelUp'), sum1: window.__sum(), applied: window.__applied, running: window.__ES.scene.isActive('Game') }; }));
  A(R.endless.only && R.endless.learned > 20 && R.endless.atEnd === 4 && R.endless.ok, `主线全学完、存了 4 点 ${JSON.stringify(R.endless)}`);
  A(R.endless.shown.map((x) => x.crown).join() === '技能点 4 点,技能点 3 点,技能点 2 点,技能点 1 点', `进无尽：存着的 4 点一个个弹出来 ${JSON.stringify(R.endless.shown)}`);
  A(R.endless.left === 0 && R.endless.pending === 0 && !R.endless.card && R.endless.running && R.endless.applied === 4 && R.endless.sum1 > R.endless.sum0, `选完归零、继续打 ${JSON.stringify(R.endless)}`);
} catch (e) { errs.push('TEST: ' + String(e.stack || e)); try { await page.screenshot({ path: `${out}/potion-error.png` }); } catch { /* 页面已经没了 */ } }
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
