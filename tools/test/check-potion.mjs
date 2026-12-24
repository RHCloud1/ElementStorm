// 血包（ES-POTION-01，systems/potions.js；负责人 12-24：技能学完后升级只剩药水，一直弹窗很卡 → 攒起来自己用，还能换坦度）：
//   1. 还有卡可选：升级照常弹窗，不存血包，按钮不出现
//   2. 能学的都学完：升级不弹窗、不暂停，每级存 1 个，升级自带的 20% 回血照旧；提示只出一次；又有得选时照常弹
//   3. 真的点按钮：喝一个回 30%、数量 -1；3 秒内再点无效；满血不喝；断愈不能喝；暂停时点不到
//   4. 存满 9 个以后自动换成属性，两样轮着加，都满了就回血；属性有上限
//   5. 点「强化」：两张卡 + 先留着；换一次扣一个、还有就接着开；生命上限 +5%、减伤 2% 真的生效
//   6. 快照存取：数量、换过的次数、属性都对；旧快照没有 = 没开始攒
//   截图 potion-hud / potion-endless / potion-cards.png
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
  await page.evaluate((data) => { const sc = window.__ES.scene, g = sc.getScene('Game'); window.__oldRun = g.run; const from = sc.getScenes(true)[0]; from.scene.start('Game', data); }, data);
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
// 等一会儿，并且至少过 3 帧：测试机慢的时候 160 毫秒还不到一帧，按钮还没亮出来就点了
const step = async (ms = 160) => {
  await page.waitForTimeout(ms);
  await page.evaluate(() => new Promise((r) => { let n = 3; const f = () => (n-- > 0 ? requestAnimationFrame(f) : r()); f(); }));
};
// 真的用鼠标点 HUD 上的按钮
const tap = async (key) => {
  const at = await page.evaluate((key) => { const b = window.__ES.scene.getScene('Hud')[key], r = window.__ES.canvas.getBoundingClientRect(); return [r.left + (b.x / 720) * r.width, r.top + (b.y / 1280) * r.height]; }, key);
  await page.mouse.click(at[0], at[1], { delay: 60 });
  await step();
};
const pick = async (i) => { // 直接走卡片的确认（点卡手感由 check-select-ui 管）
  await page.waitForFunction(() => window.__ES.scene.getScene('LevelUp')?.sys.isActive() && window.__ES.scene.getScene('LevelUp').choices, null, { timeout: 15000, polling: 60 });
  await page.evaluate((i) => { const L = window.__ES.scene.getScene('LevelUp'); L.onPick(L.choices[i]); }, i);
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
    for (let i = 0; i < 12; i++) { await new Promise((r) => setTimeout(r, 40)); paused = paused || sc.isPaused('Game') || sc.isActive('LevelUp'); }
    return { got, heal, paused, tips: sc.getScene('Hud').discoverQueue.length };
  });
  Object.assign(R.stored, await look());
  A(R.stored.n === 3 && R.stored.pending === 0 && !R.stored.paused && !R.stored.card, `三次升级存成 3 个血包、不弹窗不暂停 ${JSON.stringify(R.stored)}`);
  A(near(R.stored.got, R.stored.heal, 0.5), `升级自带的回血照旧 ${R.stored.got} / ${R.stored.heal}`);
  A(R.stored.btn && R.stored.grow && R.stored.num === '3', `按钮出现、数字对 ${R.stored.num}`);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/potion-hud.png` });

  // 3) 点按钮喝
  await page.evaluate(() => { const p = window.__G.player; p.hp = p.stats.maxHp * 0.3; });
  await tap('potBtn');
  R.drink = await look();
  A(R.drink.n === 2 && near(R.drink.hp / R.drink.max, 0.6, 0.01) && R.drink.wait, `点一下喝一个、回 30% ${JSON.stringify(R.drink)}`);
  await tap('potBtn');
  R.twice = await look();
  A(R.twice.n === 2, `3 秒内再点不会连喝 ${R.twice.n}`);
  await page.evaluate(() => { const g = window.__G; g.potions.wait = 0; g.player.hp = g.player.stats.maxHp; });
  await tap('potBtn');
  A((await look()).n === 2, '满血不喝');
  await page.evaluate(() => { const g = window.__G; g.player.noHeal = true; g.player.hp = 10; });
  await tap('potBtn');
  A((await look()).n === 2, '断愈不能喝');
  await page.evaluate(() => { window.__G.player.noHeal = false; window.__ES.scene.pause('Game'); });
  await tap('potBtn');
  A((await look()).n === 2, '暂停时点不到');
  await page.evaluate(() => { window.__ES.scene.resume('Game'); });
  await step();

  // 4) 存满自动换属性、都满了回血
  R.full = await page.evaluate(() => {
    const g = window.__G, po = g.potions, p = g.player, max0 = p.stats.maxHp / (1 + 0.05 * po.lv.hp);
    while (po.n < 9) po.add();
    const at9 = { n: po.n, ...po.lv };
    for (let i = 0; i < 4; i++) po.add();
    const at13 = { n: po.n, ...po.lv };
    for (let i = 0; i < 40; i++) po.add();
    p.hp = 5; po.add();
    return { at9, at13, end: { n: po.n, ...po.lv }, healed: (p.hp - 5) / p.stats.maxHp, max: p.stats.maxHp / max0, taken: p.stats.takenMul, canGrow: ['hp', 'dr'].some((k) => po.canGrow(k)) };
  });
  A(R.full.at9.n === 9 && R.full.at9.hp === 0 && R.full.at9.dr === 0, `存到 9 个前不自动换 ${JSON.stringify(R.full.at9)}`);
  A(R.full.at13.n === 9 && R.full.at13.hp === 2 && R.full.at13.dr === 2, `存满以后两样轮着加 ${JSON.stringify(R.full.at13)}`);
  A(R.full.end.hp === 10 && R.full.end.dr === 10 && R.full.end.n === 9 && near(R.full.healed, 0.3, 0.01) && !R.full.canGrow, `属性有上限、都满了改成回血 ${JSON.stringify(R.full)}`);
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
  A(R.shop.two.n === 0 && R.shop.two.lv.dr === 1 && near(R.shop.two.taken, 0.98) && !R.shop.two.card && !R.shop.two.grow && R.shop.two.btn, `用完自动收起 ${JSON.stringify(R.shop.two)}`);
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
  A(R.backOld.n === 0 && !R.backOld.on && R.backOld.text === null && near(R.backOld.taken, 1), `旧快照没有血包 = 没开始攒 ${JSON.stringify(R.backOld)}`);

  // 无尽模式的位置：不和主动按钮、清场按钮、底栏叠在一起
  R.layout = await page.evaluate(async () => {
    const { BAR_LAYOUT } = await import('./src/scenes/SkillBar.js');
    const g = window.__G, h = window.__ES.scene.getScene('Hud'), out = {};
    g.potions.on = true; g.potions.n = 5;
    for (const m of ['stage', 'endless']) {
      h.placeControls(m); h.updatePotions();
      const box = (b, hw, hh) => ({ l: b.x - hw, r: b.x + hw, t: b.y - hh, b: b.y + hh });
      const P = box(h.potBtn, 50, 50), G = box(h.growBtn, 48, 26), Act = box(h.actBtn, 63, 63), C = box(h.clearBtn, 75, 38);
      const hit = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
      out[m] = { p: P, overlap: [hit(P, Act), hit(P, C), hit(G, Act), hit(G, P)], inside: P.r <= 720 && G.l >= 360 && P.t > 640, want: BAR_LAYOUT[m].potion };
    }
    return out;
  });
  for (const m of ['stage', 'endless']) A(R.layout[m].overlap.every((x) => !x) && R.layout[m].inside, `${m}：按钮不重叠、在屏幕右边 ${JSON.stringify(R.layout[m])}`);
  await step(300);
  await page.screenshot({ path: `${out}/potion-endless.png` });
} catch (e) { errs.push('TEST: ' + String(e.stack || e)); try { await page.screenshot({ path: `${out}/potion-error.png` }); } catch { /* 页面已经没了 */ } }
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
