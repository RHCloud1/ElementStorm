// 按住底栏一格看说明（ES-HOLD-01），真实触摸：按住不动出说明、松手就收；按下马上拖 = 照常走路、不出说明；出了说明再拖也收起并走路；别处按住不出；格子对得上；各种情况写得对（没满级、能融合、没做出过的不写名字、觉醒、融合、空格、学满、名额用完）；出选卡时收起
// 用法（CI：tools/test/ci.sh）：node check-slot-hold.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M07
 * @feature ES-HOLD-01.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends M02/ES-HOLD-01, M07/ES-HOLD-01.v, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv, { viewport: { width: 720, height: 1280 }, touch: true }), { page, A } = S, R = {};
const cdp = await page.context().newCDPSession(page);
const at = (x, y) => page.evaluate(([x, y]) => { const r = window.__ES.canvas.getBoundingClientRect(); return { x: r.left + (x * r.width) / 720, y: r.top + (y * r.height) / 1280, id: 1 }; }, [x, y]);
const touch = async (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [await at(x, y)] });
const see = () => page.evaluate(() => { const h = window.__ES.scene.getScene('Hud'), s = h.slotHold, d = T.g.inputCtl; return { on: s.box.visible, at: s.at, title: s.box.visible ? s.tip.title : null, stick: Math.round(Math.hypot(d.stickX, d.stickY)) }; });
const until = (on) => page.waitForFunction((on) => window.__ES.scene.getScene('Hud').slotHold.box.visible === on, on, { timeout: 15000, polling: 30 });
const words = (i) => page.evaluate(async (i) => { const { slotTip } = await import('./src/systems/slot-tip.js'), t = slotTip(T.g, i); return t ? [t.title, ...t.lines].join('｜') : null; }, i);
try {
  await S.start([], { stage: 1, main: 'flame' });
  await page.waitForTimeout(4500); // 等开局的关卡标题消失
  await page.evaluate(async () => { const { Codex } = await import('./src/systems/codex.js'); Codex.data().fusions = {}; T.learn('water', 3); T.w.owned.get('flame').level = 2; T.g.player.immortal = true; T.g.scene.resume(); });
  await page.waitForTimeout(300);
  // 1. 按住不动
  await touch('touchStart', 244, 1204); await until(true); R.按住 = await see(); await S.shot('slot-hold', 100);
  await touch('touchEnd'); await until(false);
  await touch('touchStart', 132, 1204); await until(true); R.主角 = await see(); await touch('touchEnd'); await until(false);
  await touch('touchStart', 472, 1204); await until(true); R.最右 = await page.evaluate(() => { const s = window.__ES.scene.getScene('Hud').slotHold; return { at: s.at, ...s.area }; }); await touch('touchEnd'); await until(false);
  // 2. 按下马上拖：走路
  const x0 = await page.evaluate(() => T.p.x);
  await touch('touchStart', 244, 1204); await touch('touchMove', 320, 1204); await page.waitForFunction((x0) => T.p.x - x0 > 70, x0, { timeout: 15000, polling: 50 }).catch(() => {}); R.拖 = await see(); R.走了 = Math.round((await page.evaluate(() => T.p.x)) - x0); // 测试机慢时走得慢，等它走到 await touch('touchEnd');
  // 3. 出了说明再拖
  await touch('touchStart', 244, 1204); await until(true); await touch('touchMove', 320, 1204); await until(false); R.再拖 = await see(); await touch('touchEnd');
  // 4. 别处按住
  await touch('touchStart', 360, 700); await page.waitForTimeout(900); R.别处 = await see(); await touch('touchEnd');
  // 5. 按着的时候游戏停下
  await touch('touchStart', 244, 1204); await until(true); await page.evaluate(() => { T.g.scene.pause(); }); await until(false); R.停下 = true; await touch('touchEnd');
  A(R.按住.at === 0 && R.按住.on && R.主角.at === -1 && R.主角.title !== R.按住.title, `按住没出说明，或格子不对 ${JSON.stringify([R.按住, R.主角])}`);
  A(R.最右.at === 3 && R.最右.x >= 16 && R.最右.x + R.最右.w <= 545, `最右一格的说明盖住了清场按钮 ${JSON.stringify(R.最右)}`);
  A(!R.拖.on && R.拖.stick > 50 && R.走了 > 60, `从底栏起手走不动，或出了说明 ${JSON.stringify([R.拖, R.走了])}`);
  A(!R.再拖.on && R.再拖.stick > 50 && !R.别处.on, `再拖没收起，或别处也出 ${JSON.stringify([R.再拖, R.别处])}`);
  // 6. 写的字
  const W = (R.字 = {});
  W.没满级 = await words(0); W.空格 = await words(2); W.没有这格 = await words(9);
  await page.evaluate(() => { T.w.owned.get('flame').level = 5; T.w.owned.get('nova').level = 5; }); W.满级 = await words(0);
  await page.evaluate(async () => { const { Codex } = await import('./src/systems/codex.js'), p = T.PAIRS.find((q) => q.els.includes('fire') && q.els.includes('water')); Codex.data().fusions[p.key] = 1; window.__name = p.name; }); W.做出过 = await words(0); W.名字 = await page.evaluate(() => window.__name);
  await page.evaluate(() => { T.learn('ice', 5); T.wake('ice'); }); W.觉醒 = await words(1);
  W.融合 = await page.evaluate(() => { const p = T.PAIRS.find((q) => q.els.includes('fire') && q.els.includes('water')); return T.fuse(p.key); }) && [await words(-1), await words(0), await words(1)].join(' / ');
  await page.evaluate(() => { T.u.capStatus = () => ({ endless: false, slots: [1, 4], elements: [5, 5], specs: [2, 2], fusions: [2, 2], blocked: 'elements' }); }); W.学满 = await words(3);
  A(/3 级/.test(W.没满级) && /再升 2 级满级，满级后可以融合或觉醒/.test(W.没满级) && /能融合：火（差 3 级）$/.test(W.没满级), `没满级的字不对 ${W.没满级}`);
  A(/^空格/.test(W.空格) && W.没有这格 === null && /^锁定的格子.*5 种/.test(W.学满), `空格的字不对 ${W.空格} ${W.没有这格} ${W.学满}`);
  A(/满级/.test(W.满级) && /能融合：火(｜|$)/.test(W.满级) && /觉醒卡/.test(W.满级) && W.做出过.includes(`火 → ${W.名字}`), `满级的字不对 ${W.满级} ${W.做出过}`);
  A(/已觉醒.*不能再融合/.test(W.觉醒) && W.融合 && W.融合.includes(W.名字) && /融合.*已经成型/.test(W.融合), `觉醒或融合的字不对 ${W.觉醒} ${W.融合}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
