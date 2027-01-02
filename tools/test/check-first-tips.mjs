// T-055 首局条件教学（Codex D19 §C，docs/design-review-d19.md）+ T-057 排队与文案（D20）：
//   - 新档：在场满 → 「融合腾格」提示一次（点一下关掉，条件还在也不再出）；截图 first-tip-slots.png（360 宽）
//   - 选卡页出现专精卡 → 选卡开着时不出，游戏继续后才出；主动专精教学待播时让它先
//   - 两条同时满足 → 一次一条，关掉一条才出下一条
//   - 第一次进无尽 → 开场横幅之后出「无尽材料」提示
//   - 训练场不出、不记；保存退出再继续 / 重开都不再出；老档（没有 seenTips 字段）照样各出一次
//   T-057：开场横幅、发现提示、结算页（死亡）时都等；显示前再核容量（不成立丢掉、不记已看）；在场满 + 累计满只提示累计满；
//          文案是 Codex 给的两行（逐字比对），N 读配置
// 用法（CI：tools/test/ci.sh）：node check-first-tips.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M07
 * @feature ES-TIPS-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends systems/first-tips, HudScene.showFirstTip / closeFirstTip, GameScene.openLevelUp
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const report = {};

const menuUp = () => page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
const start = async (data, fresh = false) => { // fresh：还没按过主角按钮（ES-MAIN-01 那条提示才会出）；其余用例当作按过了，不让它插队
  await page.evaluate((data) => { const g = window.__ES.scene.getScene('Game'); if (g.weapons) g.weapons.__old = true; g.openLevelUp = () => {}; g.openRelic = () => {}; g.openActiveTip = () => {}; window.__ES.scene.getScenes(true)[0].scene.start('Game', data); }, data);
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && !g.weapons.__old && g.run && g.firstTips && window.__ES.scene.getScene('Hud')?.sys.isActive(); }, null, { timeout: 20000, polling: 100 });
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.spawner.update = () => {}; gs.bosses.update = () => {}; gs.player.stats.maxHp = gs.player.hp = 1e7; });
  if (!fresh) await page.evaluate(() => { window.__ES.scene.getScene('Game').actives.stats.uses = 1; });
};
// 游戏里走 sec 秒（实时循环在跑，这里额外手动推进，保证 FirstTips.update 被调到）
const step = (sec) => page.evaluate((sec) => { const gs = window.__ES.scene.getScene('Game'); if (gs.scene.isPaused()) return; for (let i = 0; i < Math.round(sec * 30); i++) gs.update(0, 1000 / 30); }, sec);
const tip = () => page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game'), hud = window.__ES.scene.getScene('Hud');
  const t = hud.firstTip;
  const txt = t ? t.list.find((o) => o.type === 'Text').text : null;
  return { text: txt, visible: !!(t && t.visible), cur: gs.firstTips.cur, queue: gs.firstTips.queue.slice(), shown: gs.firstTips.shown || 0, seen: { ...(window.__S.data.seenTips || {}) } };
});
// 开场横幅和发现提示都过去（首次提示要等它们；元素多了会有一条「元素护体」）
const bannerGone = () => page.waitForFunction(() => { const h = window.__ES.scene.getScene('Hud'); return !h.banner && !(h.discoverT > 0) && !h.discoverQueue.length; }, null, { timeout: 30000, polling: 100 });
const close = () => page.evaluate(() => { const hud = window.__ES.scene.getScene('Hud'); const bg = hud.firstTip && hud.firstTip.list[0]; if (bg) bg.emit('pointerup'); });
const fill = (n) => page.evaluate((n) => { const w = window.__ES.scene.getScene('Game').weapons; for (const id of ['flame', 'nova', 'orbit', 'tornado', 'chain', 'guard', 'trail'].slice(0, n)) if (!w.owned.has(id)) { w.add(id); w.owned.get(id).update = () => {}; } }, n);

try {
  await page.goto(url);
  await menuUp();
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); window.__S = Save; delete Save.data.seenTips; Save.flush(); });

  // ---------- 主角按钮：开局 6 秒后还没按过就提示一次；先按过了就不提 ----------
  await start({ stage: 1, main: 'laser' });
  await step(7); await bannerGone(); await step(0.6);
  report.mainPressed = await tip();
  await start({ stage: 1, main: 'laser' }, true);
  await step(3);
  report.mainEarly = await tip();
  await bannerGone();
  await step(4);
  report.main = await tip();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/first-tip-main.png` });
  await close();
  // ---------- 新档：在场满 ----------
  await start({ stage: 1, main: 'laser' });
  report.before = await tip();
  await fill(4);
  await step(1);
  report.duringBanner = { ...(await tip()), banner: await page.evaluate(() => !!window.__ES.scene.getScene('Hud').banner) };
  await bannerGone();
  await step(0.6);
  report.slots = await tip();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/first-tip-slots.png` });
  await close();
  report.slotsClosed = await tip();
  await step(2);
  report.slotsAgain = await tip();

  // ---------- 显示前复核：条件已不成立就丢掉、不记已看 ----------
  report.stale = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    delete window.__S.data.seenTips.slots;
    const w = gs.weapons; const inst = w.owned.get('tornado'); inst.destroy(); w.owned.delete('tornado'); // 在场不再满
    gs.firstTips.queue.push('slots'); // 模拟之前排上的
    return true;
  });
  await step(0.6);
  report.stale = { ...(await tip()) };
  // ---------- 在场满 + 累计满：只提示累计满 ----------
  await fill(7);
  await step(0.6);
  report.both = await tip();
  await close();
  await step(0.6);
  report.bothAfter = await tip();

  // ---------- 发现提示在显示时等它 ----------
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); window.__ES.scene.getScene('Hud').showDiscovery('测试发现提示'); gs.firstTips.want('endless'); });
  await step(0.3);
  report.duringDiscovery = await tip();
  // 发现提示按真实时间播完；CI 机器慢时 10 秒不够（偶发超时两次），放宽到 30 秒
  await page.waitForFunction(() => { const h = window.__ES.scene.getScene('Hud'); return !(h.discoverT > 0) && !h.discoverQueue.length; }, null, { timeout: 30000, polling: 100 });
  await step(0.6);
  report.afterDiscovery = await tip();
  await close();

  // ---------- 死亡结算页时不出，复活后再出 ----------
  await page.evaluate(() => { delete window.__S.data.seenTips.endless; window.__S.addGold(5000); const gs = window.__ES.scene.getScene('Game'); gs.firstTips.want('endless'); gs.player.alive = false; gs.update(0, 1000 / 30); });
  await page.waitForFunction(() => window.__ES.scene.getScene('GameOver')?.sys.isActive(), null, { timeout: 30000, polling: 100 });
  report.onResult = await tip();
  await page.evaluate(() => window.__ES.scene.getScene('Game').revive());
  await page.waitForFunction(() => !window.__ES.scene.getScene('GameOver').sys.isActive(), null, { timeout: 5000, polling: 100 });
  await page.waitForTimeout(200);
  await step(0.6);
  report.afterRevive = await tip();
  await close();

  // ---------- 专精卡：选卡开着不出，继续后才出；主动教学待播时让它先 ----------
  report.specHook = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    const ch0 = gs.upgrades.choices, launch = gs.scene.launch;
    delete gs.openLevelUp;
    gs.upgrades.choices = () => [{ kind: 'spec', id: 'flame', name: '测试专精' }];
    gs.scene.launch = () => {};
    gs.openLevelUp(); // 真的 openLevelUp：会暂停游戏（选卡页没真开）
    gs.upgrades.choices = ch0; gs.scene.launch = launch;
    gs.openLevelUp = () => {};
    return { paused: gs.scene.isPaused(), queue: gs.firstTips.queue.slice() };
  });
  await page.waitForTimeout(600);
  report.specWhilePaused = await tip();
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.activeTip = { key: 'fake.active' }; gs.scene.resume(); });
  await page.waitForTimeout(300);
  await step(1);
  report.specWhileActiveTip = await tip();
  await page.evaluate(() => { window.__ES.scene.getScene('Game').activeTip = null; });
  await bannerGone(); // 「新发现」的字还在播时教学让位，测试机快慢不一样
  await step(0.5);
  report.spec = await tip();

  // ---------- 一次一条：累计元素满 + 无尽同时 ----------
  await close();
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); delete window.__S.data.seenTips.elements; delete window.__S.data.seenTips.endless; gs.firstTips.want('elements'); gs.firstTips.want('endless'); });
  await bannerGone();
  await step(0.5);
  report.oneA = await tip();
  await close();
  await bannerGone();
  await step(0.5);
  report.oneB = await tip();
  await close();

  // ---------- 无尽开场横幅之后（新的一份档：只清 endless） ----------
  await page.evaluate(() => { delete window.__S.data.seenTips.endless; window.__S.flush(); });
  await start({ stage: 1, main: 'laser', endless: 'solo' });
  await step(1);
  report.endlessEarly = await tip();
  await bannerGone();
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.run.time = gs.run.endlessAt + 4.6; });
  await step(0.6);
  report.endless = await tip();
  await close();

  // ---------- 保存退出再继续：不再出 ----------
  await fill(4);
  await step(1);
  report.resumeBefore = await tip();
  await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); g.weapons.__old = true; g.saveAndQuit(); });
  await menuUp();
  await page.evaluate(() => window.__ES.scene.getScene('Menu').continueRun());
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && !g.weapons.__old && g.firstTips; }, null, { timeout: 20000, polling: 100 });
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.spawner.update = () => {}; gs.bosses.update = () => {}; gs.player.stats.maxHp = gs.player.hp = 1e7; });
  await step(6);
  report.resumed = await tip();

  // ---------- 训练场：不出、不记 ----------
  await page.evaluate(() => { delete window.__S.data.seenTips; window.__S.flush(); window.__ES.scene.getScene('Game').toMenu(); });
  await menuUp();
  await start({ stage: 1, main: 'laser', trial: true });
  await fill(4);
  await step(1.5);
  report.trial = await tip();
  await page.evaluate(() => window.__ES.scene.getScene('Game').toMenu());
  await menuUp();

  // ---------- 老档（有进度、没有 seenTips）：照样各出一次 ----------
  await page.evaluate(() => { const S = window.__S; S.record(1, { time: 400, kills: 10, cleared: true, stars: 2 }); S.record(2, { time: 420, kills: 10, cleared: true, stars: 1 }); delete S.data.seenTips; S.flush(); });
  await page.reload();
  await menuUp();
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); window.__S = Save; });
  await start({ stage: 2, main: 'laser' });
  await fill(4);
  await bannerGone();
  await step(1);
  report.old = await tip();
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}

const B = report.before || {};
A(B.text === null && B.shown === 0, `新档开局没有提示（${JSON.stringify(B)}）`);
const DB = report.duringBanner || {};
A(DB.banner && DB.text === null && DB.queue.includes('slots'), `开场横幅还在时不出、排着队（${JSON.stringify(DB)}）`);
const S = report.slots || {};
A(S.text === '技能栏已满\n按配方融合满级技能，腾出一格' && S.visible && S.seen.slots === 1, `在场满：Codex 文案两行（${S.text}）`);
A(report.mainPressed && report.mainPressed.text === null && !report.mainPressed.seen.main, `按过主角按钮就不提示（${JSON.stringify(report.mainPressed)}）`);
A(report.mainEarly && report.mainEarly.text === null, '刚开局不提示主角按钮');
A(report.main && report.main.text === '主角技能自带主动按钮「扫光」\n右下角亮着就能按，越升级越强', `开局几秒后提示主角按钮（${report.main && report.main.text}）`);
const ST = report.stale || {};
A(ST.text === null && !ST.seen.slots && ST.queue.length === 0, `显示前复核：条件不成立丢掉、不记已看（${JSON.stringify(ST)}）`);
const BO = report.both || {};
A(BO.text && BO.text.startsWith('这一局的新元素学满了\n还能') && !BO.seen.slots, `在场满 + 累计满只提示累计满（${BO.text}）`);
A(report.bothAfter && report.bothAfter.text === null && !report.bothAfter.queue.includes('slots'), '累计满之后不再引导融合腾格');
A(report.duringDiscovery && report.duringDiscovery.text === null, '发现提示显示时等它');
A(report.afterDiscovery && report.afterDiscovery.text === '无尽每 5 分钟获得材料\n本局结束时入账', `发现提示过后才出（${report.afterDiscovery && report.afterDiscovery.text}）`);
A(report.onResult && report.onResult.text === null, '死亡结算页时不出');
A(report.afterRevive && report.afterRevive.text && report.afterRevive.text.startsWith('无尽每'), `复活后再出（${report.afterRevive && report.afterRevive.text}）`);
A(report.slotsClosed && report.slotsClosed.text === null && report.slotsClosed.cur === null, '点一下关掉');
A(report.slotsAgain && report.slotsAgain.text === null && report.slotsAgain.shown === 1, '条件还在也不再出');
const H = report.specHook || {};
A(H.queue && H.queue.includes('spec'), `出现专精卡 → 排队（${JSON.stringify(H)}）`); // scene.pause() 下一步才生效，暂停期间不出由下一条验证
A(report.specWhilePaused && report.specWhilePaused.text === null, '选卡开着时不出');
A(report.specWhileActiveTip && report.specWhileActiveTip.text === null && report.specWhileActiveTip.queue.includes('spec'), '主动教学待播时让它先');
A(report.spec && report.spec.text === '满级技能可以融合，也可以觉醒\n本局最多觉醒 2 个，选定后不可换', `游戏继续后出专精提示（${report.spec && report.spec.text}）`);
A(report.oneA && report.oneA.text && report.oneA.queue.length === 1, `一次一条（${JSON.stringify(report.oneA && { text: report.oneA.text, queue: report.oneA.queue })}）`);
A(report.oneB && report.oneB.text && report.oneB.text !== report.oneA.text && report.oneB.queue.length === 0, `关掉一条才出下一条（${report.oneB && report.oneB.text}）`);
A(report.endlessEarly && report.endlessEarly.text === null, '无尽开场横幅期间不出');
A(report.endless && report.endless.text && report.endless.text.includes('5 分钟'), `无尽材料提示（${report.endless && report.endless.text}）`);
A(report.resumed && report.resumed.text === null && report.resumed.shown === 0, `续局不再出（${JSON.stringify(report.resumed)}）`);
A(report.trial && report.trial.text === null && !report.trial.seen.slots, `训练场不出、不记（${JSON.stringify(report.trial)}）`);
A(report.old && report.old.text && report.old.text.startsWith('技能栏已满'), `老档照样出一次（${report.old && report.old.text}）`);

await browser.close();
console.log(JSON.stringify({ errors: errs, report }, null, 1));
