// 主界面的过渡 + 用晶核补材料（负责人 2026-12-26：「主页的很多切换 做的不够丝滑」「材料没有了可以购买」）：
//   翻关卡      旧卡滑走、新卡滑进来，最后只剩一张、停在正中；按住卡片左右划也能翻，划一点点弹回来；点一下照样进全部关卡
//   弹窗        淡入浮上来，关掉马上不挡点击、淡出后删干净
//   领奖        原地刷新不闪，碎片 / 金币飞过去，数字最后对得上
//   换页        从夜色淡进来；低特效全部不做动画
//   补材料      研修缺材料时按钮换成「补齐材料」：写清数量和价格，点了才扣，晶核不够不扣、带去商城；价格按组进位
// 用法（CI：tools/test/ci.sh）：node check-hub-motion.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）；截图 motion-*.png
/**
 * @module M12
 * @feature ES-HUB-01.motion
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends scenes/hub-kit.js, scenes/HomeView.js, scenes/buy-mats.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/', out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
const page = await ctx.newPage(), errs = [], R = {};
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const P = (fn, a) => page.evaluate(fn, a);
const cdp = await ctx.newCDPSession(page);
const shot = (n) => page.screenshot({ path: `${out}/motion-${n}.png` });
const until = (fn, a) => page.waitForFunction(fn, a, { timeout: 15000, polling: 30 });
const go = async (key, data = {}) => {
  await P(([key, data]) => { const sc = window.__ES.scene, s = sc.getScenes(true)[0]; window.__made = false; sc.getScene(key).events.once('create', () => { window.__made = true; window.__fading = sc.getScene(key).cameras.main.fadeEffect.isRunning; }); s.scene.start(key, data); }, [key, data]);
  await until(() => window.__made);
};
const home = async () => { await go('Menu'); await page.waitForTimeout(500); };
// 动画都停了：只剩一张卡，停在正中（CI 上画面慢，不能按固定时间等）
const still = () => page.waitForFunction(() => { const m = window.__ES.scene.getScene('Menu'); return m.homeGroups && m.stageCard.x === 0 && m.stageCard.alpha === 1 && m.homeGroups.stage.length === 1; }, null, { timeout: 5000, polling: 30 });
const drag = async (dx) => {
  const p = await P(() => { const t = window.__ES.scene.getScene('Menu').stageCard.getWorldTransformMatrix(), r = window.__ES.canvas.getBoundingClientRect(); return { x: r.left + (t.tx * r.width) / 720, y: r.top + (t.ty * r.height) / 1280 }; });
  const send = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x === null ? [] : [{ x, y: p.y, id: 1 }] });
  await send('touchStart', p.x);
  for (let i = 1; i <= 5; i++) { await send('touchMove', p.x + (dx * i) / 5); await page.waitForTimeout(25); }
  if (dx < -60) await shot('swipe');
  await send('touchEnd', null);
  await still().catch(() => {});
  return P(() => { const m = window.__ES.scene.getScene('Menu'); if (!m.homeGroups) return { view: m.view }; return { sel: m.sel, x: Math.round(m.stageCard.x), alpha: m.stageCard.alpha, boxes: m.homeGroups.stage.length, view: m.view }; });
};

try {
  await page.goto(url, { timeout: 60000 });
  await until(() => window.__ES && window.__ES.scene.isActive('Menu'));
  await P(async () => {
    const { Save } = await import('./src/systems/save.js');
    const { matOffer } = await import('./src/config/economy.js');
    const { Farm } = await import('./src/systems/farm.js');
    const { Quests } = await import('./src/systems/quests.js');
    Object.assign(window, { __S: Save, __offer: matOffer, __F: Farm, __Q: Quests });
    window.__T = (b) => { b.emit('pointerdown', { downTime: 1, x: 0 }); b.emit('pointerup', { downTime: 1, x: 0 }); };
    window.__ES.registry.set('storm-entered', true);
    Save.data.unlocked = 6;
    for (const n of [1, 2, 3, 4, 5]) Save.data.best[n] = { cleared: true, time: 400, kills: 900, stars: 3 };
    Save.data.lastStage = 2; Save.data.gold = 500; Save.data.cores = 100;
  });
  await home();

  // ---- 翻关卡 ----
  R.flip = await P(() => { const m = window.__ES.scene.getScene('Menu'), t = performance.now(), n = m.sel; m.selectStage(n + 1); return { n, sel: m.sel, x: m.stageCard.x, boxes: m.homeGroups.stage.length, ms: Math.round((performance.now() - t) * 10) / 10 }; });
  A(R.flip.sel === R.flip.n + 1 && R.flip.x === 200 && R.flip.boxes === 2, `翻关卡：新卡从右边进来 ${JSON.stringify(R.flip)}`);
  // 动画还没完又连翻两下
  await P(() => { const m = window.__ES.scene.getScene('Menu'); m.selectStage(m.sel + 1); m.selectStage(m.sel - 1); });
  await still().catch(() => {});
  R.flipped = await P(() => { const m = window.__ES.scene.getScene('Menu'); return [m.stageCard.x, m.stageCard.alpha, m.homeGroups.stage.length]; });
  A(R.flipped.join() === '0,1,1', `连翻以后只剩一张、停在正中 ${R.flipped}`);
  await P(() => window.__ES.scene.getScene('Menu').selectStage(3));
  await still();
  R.left = await drag(-90);
  A(R.left.sel === 4 && R.left.x === 0 && R.left.alpha === 1 && R.left.boxes === 1 && R.left.view === 'home', `往左划翻下一关，不会点进全部关卡 ${JSON.stringify(R.left)}`);
  R.right = await drag(90);
  A(R.right.sel === 3 && R.right.x === 0, `往右划翻上一关 ${JSON.stringify(R.right)}`);
  R.little = await drag(-20);
  A(R.little.sel === 3 && R.little.x === 0 && R.little.view === 'home', `划一点点弹回来 ${JSON.stringify(R.little)}`);
  await P(() => window.__ES.scene.getScene('Menu').selectStage(1));
  await still();
  R.edge = await drag(90);
  A(R.edge.sel === 1 && R.edge.x === 0, `第 1 关往右划没有上一关 ${JSON.stringify(R.edge)}`);
  await drag(0);
  await until(() => window.__ES.scene.getScene('Menu').view === 'stages');
  await home();

  // ---- 弹窗 ----
  R.open = await P(() => { const m = window.__ES.scene.getScene('Menu'); m.openFarm(); const l = m.settingsLayer; window.__L = l; return [l.alpha, l.y]; });
  await until(() => window.__L.alpha === 1 && window.__L.y === 0);
  R.opened = await P(() => [window.__L.alpha, window.__L.y]);
  A(R.open[0] > 0 && R.open[0] < 0.1 && R.open[1] === 20 && R.opened.join() === '1,0', `弹窗浮上来，头一帧就点得到 ${JSON.stringify([R.open, R.opened])}`);

  // ---- 领材料：原地刷新，飞过去，数字对得上 ----
  R.claim = await P(() => {
    const m = window.__ES.scene.getScene('Menu'), row = m.farmRows.find((r) => r.take), el = row.m.els[0], had = window.__S.shards(el), n = m.children.length;
    window.__T(row.take);
    window.__el = el;
    return { el, had, now: window.__S.shards(el), alpha: m.settingsLayer.alpha, y: m.settingsLayer.y, fresh: m.settingsLayer !== window.__L, old: window.__L.active, extra: m.children.length - n };
  });
  await page.waitForTimeout(260);
  await shot('claim');
  A(R.claim.now > R.claim.had && R.claim.alpha === 1 && R.claim.y === 0 && R.claim.fresh && !R.claim.old && R.claim.extra >= 12, `领材料原地刷新、碎片飞过去 ${JSON.stringify(R.claim)}`);
  await until(() => { const m = window.__ES.scene.getScene('Menu'); return !m.children.list.some((o) => o.depth === 125) && m.farmRows.flatMap((r) => r.counts).every(([el, t]) => t.text.endsWith(' ' + window.__S.shards(el))); });
  R.count = await P(() => { const m = window.__ES.scene.getScene('Menu'), t = m.farmRows.flatMap((r) => r.counts).filter(([el]) => el === window.__el).map(([, t]) => t.text); return { t, want: String(window.__S.shards(window.__el)), fly: m.children.list.filter((o) => o.depth === 125).length }; });
  A(R.count.t.length && R.count.t.every((x) => x.endsWith(' ' + R.count.want)) && !R.count.fly, `碎片数字滚到位、飞的东西清干净 ${JSON.stringify(R.count)}`);
  R.close = await P(() => { const m = window.__ES.scene.getScene('Menu'), l = m.settingsLayer; window.__L = l; m.closeSettings(); const live = []; const walk = (o) => { if (o.input && o.input.enabled) live.push(o.type); if (o.list) o.list.forEach(walk); }; walk(l); return { gone: m.settingsLayer === null, live: live.length }; });
  await until(() => !window.__L.active);
  A(R.close.gone && !R.close.live && !(await P(() => window.__L.active)), `关掉马上不挡点击，淡出后删掉 ${JSON.stringify(R.close)}`);

  // ---- 领任务奖励 ----
  R.quest = await P(() => { const m = window.__ES.scene.getScene('Menu'); m.openQuests(); const g = window.__S.gold; window.__T(m.questAll); return { got: window.__S.gold - g, alpha: m.settingsLayer.alpha }; });
  await page.waitForTimeout(260);
  await shot('quest');
  await until(() => window.__ES.scene.getScene('Menu').questPurse.text === String(window.__S.gold));
  R.purse = await P(() => { const m = window.__ES.scene.getScene('Menu'); return [m.questPurse.text, String(window.__S.gold)]; });
  A(R.quest.got > 0 && R.quest.alpha === 1 && R.purse[0] === R.purse[1], `任务奖励 ${JSON.stringify([R.quest, R.purse])}`);
  await P(() => window.__ES.scene.getScene('Menu').closeSettings());

  // ---- 补材料 ----
  R.offer = await P(() => [window.__offer({ shard: 11, essence: 0, crystal: 2 }), window.__offer({ shard: 0 })]);
  A(R.offer[0].cores === 23 && R.offer[0].items[0].n === 15 && R.offer[1].cores === 0, `价格按组进位 ${JSON.stringify(R.offer)}`);
  await P(() => { const d = window.__S.data; d.gold = 5000; d.cores = 40; d.study = { fire: 5 }; d.studyBreak = {}; d.materials = { essence: 4, crystal: 0, heart: 0 }; d.shards = {}; });
  await go('Study');
  R.fade = await P(() => window.__fading);
  A(R.fade, '换页淡进来');
  await page.waitForTimeout(350);
  R.study = await P(() => {
    const s = window.__ES.scene.getScene('Study'), S = window.__S, d = s.select('fire');
    s.detailLayer.find((o) => o.text === '补齐材料').emit('pointerdown', { downTime: 1 });
    s.detailLayer.find((o) => o.text === '补齐材料').emit('pointerup', { downTime: 1 });
    return { button: d.button, cores: S.cores, offer: s.matDialog && s.matDialog.offer };
  });
  await page.waitForTimeout(350);
  await shot('mats');
  A(R.study.button === '补齐材料' && R.study.cores === 40 && R.study.offer.cores === 26, `缺 26 精华：写清价格、还没扣 ${JSON.stringify(R.study)}`);
  R.bought = await P(() => { const s = window.__ES.scene.getScene('Study'), S = window.__S, m = s.matDialog, r = [m.buy(), m.buy()]; return { r, cores: S.cores, essence: S.data.materials.essence, button: s.detail.button, afford: s.detail.afford, open: !!s.matDialog }; });
  A(R.bought.r.join() === 'true,false' && R.bought.cores === 14 && R.bought.essence === 30 && R.bought.button === '确认突破' && R.bought.afford && !R.bought.open, `买一次扣一次，买完能突破 ${JSON.stringify(R.bought)}`);
  R.poor = await P(() => {
    const s = window.__ES.scene.getScene('Study'), S = window.__S;
    s.confirm(); S.data.cores = 3; s.render(); s.select('fire');
    const b = s.detailLayer.find((o) => o.text === '补齐材料'); b.emit('pointerdown', { downTime: 1 }); b.emit('pointerup', { downTime: 1 });
    return { offer: s.matDialog.offer.cores, ok: s.matDialog.ok, swap: s.matDialog.swap, text: s.matDialog.layer.list.map((x) => x.text).filter(Boolean).join('|') };
  });
  await page.waitForTimeout(350);
  await shot('mats-swap'); // 晶核不够、金币够换：写出来
  Object.assign(R.poor, await P(() => {
    const s = window.__ES.scene.getScene('Study'), S = window.__S, was = S.data.gold, press = () => { const b = s.detailLayer.find((o) => o.text === '补齐材料'); b.emit('pointerdown', { downTime: 1 }); b.emit('pointerup', { downTime: 1 }); };
    s.matDialog.close(); S.data.gold = 449; s.select('fire'); press(); const few = s.matDialog.swap; s.matDialog.close(); S.data.gold = was; s.select('fire'); press();
    s.matDialog.buy(); return { few, gold: S.data.gold === was, cores: S.cores, shards: S.shards('fire') };
  }));
  A(R.poor.swap && /450 金币换 9 枚/.test(R.poor.text) && !R.poor.few && R.poor.gold, `金币够换才写出来，不自动扣金币 ${JSON.stringify(R.poor)}`);
  A(R.poor.offer === 12 && !R.poor.ok && R.poor.cores === 3 && R.poor.shards === 0, `晶核不够不扣 ${JSON.stringify(R.poor)}`);
  await until(() => window.__ES.scene.isActive('Shop'));
  R.topup = await P(() => { const S = window.__S, c = S.cores; return [S.grantTopup('X1', 100), S.grantTopup('X1', 100), S.grantTopup('X2', 0), S.cores - c]; });
  A(R.topup.join() === '100,0,0,100', `一个单号只给一次 ${R.topup}`);

  // ---- 低特效：不做动画 ----
  await P(() => { window.__S.data.settings.fx = 'low'; });
  await go('Menu');
  R.low = await P(() => { const m = window.__ES.scene.getScene('Menu'); m.selectStage(m.sel > 1 ? m.sel - 1 : 2); m.openSettings(); const a = [m.stageCard.x, m.stageCard.alpha, m.homeGroups.stage.length, m.settingsLayer.alpha, window.__fading]; const l = m.settingsLayer; m.closeSettings(); return [...a, l.active]; });
  A(R.low.join() === '0,1,1,1,false,false', `低特效直接切 ${R.low}`);
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); await shot('error').catch(() => {}); }
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
