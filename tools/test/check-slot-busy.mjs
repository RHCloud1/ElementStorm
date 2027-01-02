// 按住技能格和别的操作撞上（T-192，ES-HOLD-01）：360 / 390 宽，主线四格和无尽八格。按住后拖动、一根手指走路另一根按主动、暂停 / 升级弹出、触摸被系统取消、倒下再复活：说明马上收，格子不动，主动不误放，松手后主角不自己走；没做出过的融合不漏名字
// 用法（CI：tools/test/ci.sh）：node check-slot-busy.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M07
 * @feature ES-HOLD-01.b
 * @owner Claude（任务 T-192）
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends M07/ES-HOLD-01.v, M02/ES-HOLD-01, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const errs = [], R = {};
const run = async (name, viewport, endless) => {
  const S = await sandbox(process.argv, { viewport, touch: true }), { page } = S, r = (R[name] = {}), A = (ok, m) => S.A(ok, `${name}：${m}`);
  try {
    const cdp = await page.context().newCDPSession(page);
    const pt = (x, y, id) => page.evaluate(([x, y, id]) => { const g = window.__ES, q = g.canvas.getBoundingClientRect(); return { x: q.left + (x * q.width) / g.scale.width, y: q.top + (y * q.height) / g.scale.height, id }; }, [x, y, id]);
    const send = async (type, list = []) => { const pts = []; for (const [i, q] of list.entries()) pts.push(await pt(q[0], q[1], q[2] ?? i + 1)); await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts }); };
    const until = (on) => page.waitForFunction((on) => window.__ES.scene.getScene('Hud').slotHold.box.visible === on, on, { timeout: 15000, polling: 30 });
    const see = () => page.evaluate(() => { const h = window.__ES.scene.getScene('Hud'), c = T.g.inputCtl, b = h.skillBar; return { on: h.slotHold.box.visible, finger: c.pointerId, stick: Math.round(Math.hypot(c.stickX, c.stickY)), uses: T.g.actives.stats.uses, slots: b.slotBoxes.map((s) => [Math.round(s.x), Math.round(s.y)].join()).join(' '), own: [...T.w.owned.keys()].join() }; });
    await S.start([], { stage: 1, main: 'flame', ...(endless ? { endless: 'solo' } : {}) });
    await page.waitForTimeout(4500);
    r.格 = await page.evaluate(() => { T.learn('water', 3); T.learn('ice', 2); T.g.player.immortal = true; T.g.actives.cd = 0; T.g.scene.resume(); const h = window.__ES.scene.getScene('Hud'), L = h.skillBar.layout, b = (q) => [Math.round(q.x), Math.round(q.y)]; return { slots: L.slots.map((q) => q.slice(0, 2)), main: [L.starter.x, L.starter.y], act: b(h.actBtn), clear: b(h.clearBtn) }; });
    const P = r.格.slots[0], last = r.格.slots.at(-1); await page.waitForTimeout(400); const first = (r.开头 = await see());
    const same = (q, what) => A(q.slots === first.slots && q.own === first.own, `${what}：格子动了或技能变了`);
    // 最左、最右一格和主角格：说明在屏幕里，不盖住清场和主动按钮
    r.说明 = []; for (const q of [r.格.main, P, last]) { await send('touchStart', [q]); await until(true); r.说明.push(await page.evaluate(() => { const h = window.__ES.scene.getScene('Hud'), a = h.slotHold.area, hit = (b, rad) => Math.hypot(Math.max(a.x, Math.min(a.x + a.w, b.x)) - b.x, Math.max(a.y, Math.min(a.y + a.h, b.y)) - b.y) < rad; return { x: Math.round(a.x), y: Math.round(a.y), w: Math.round(a.w), h: Math.round(a.h), 盖住: [hit(h.clearBtn, 40), hit(h.actBtn, 63)].join() }; })); if (q === last) await page.screenshot({ path: `${S.out}/slot-busy-${name}.png` }); await send('touchEnd'); await until(false); }
    A(r.说明.every((a) => a.x >= 8 && a.x + a.w <= 712 && a.y >= 0 && a.盖住 === 'false,false'), `说明出界或盖住按钮 ${JSON.stringify(r.说明)}`);
    // 按住后拖动 = 走路，不拖动卡
    await send('touchStart', [P]); await until(true); await send('touchMove', [[P[0] + 90, P[1] - 60]]); await until(false); await page.waitForTimeout(200); r.拖 = await see(); await send('touchEnd'); await page.waitForTimeout(200); const aft = await see();
    A(r.拖.stick > 50 && aft.finger === null && aft.uses === first.uses, `拖动不对 ${JSON.stringify([r.拖, aft])}`); same(aft, '拖动');
    // 一根手指走着，另一根按住技能格：不出说明（走路优先），格子不吃摇杆；再按主动按钮，照常放一次
    await send('touchStart', [[300, 800, 1]]); await send('touchMove', [[380, 800, 1]]); await send('touchStart', [[380, 800, 1], [...P, 2]]); await page.waitForTimeout(700); r.两指 = await see(); await send('touchEnd'); await page.waitForTimeout(200); // 测试工具只能全部松开，不能单抬一根
    A(!r.两指.on && r.两指.stick > 50 && r.两指.uses === first.uses, `走路时第二根手指按格子不对 ${JSON.stringify(r.两指)}`);
    await send('touchStart', [[300, 800, 1]]); await send('touchMove', [[380, 800, 1]]); await page.waitForTimeout(200); await page.evaluate(() => { T.g.actives.cd = 0; }); await send('touchStart', [[380, 800, 1], [...r.格.act, 2]]); await page.waitForTimeout(400); r.走着放 = await see(); await send('touchEnd');
    A(r.走着放.uses === first.uses + 1 && r.走着放.stick > 50, `边走边按主动不对 ${JSON.stringify(r.走着放)}`);
    // 按住格子时第二根手指按主动：只放一次；不按就一次都不放
    await page.evaluate(() => { T.g.actives.cd = 0; }); const u0 = (await see()).uses; await send('touchStart', [P]); await until(true); await page.waitForTimeout(600); A((await see()).uses === u0, '按住格子自己放出了主动'); await send('touchStart', [[...P, 1], [...r.格.act, 2]]); await page.waitForTimeout(300); A((await see()).uses === u0 + 1, '按住格子时按主动没放出来'); await send('touchEnd'); await until(false);
    // 系统取消触摸（来电、手势返回）
    await send('touchStart', [P]); await until(true); await send('touchCancel'); await until(false); await page.waitForTimeout(300); r.取消 = await see(); A(r.取消.finger === null && r.取消.stick === 0, `触摸取消后还按着 ${JSON.stringify(r.取消)}`);
    // 弹暂停、弹升级：马上收；手指一直没松，关掉以后主角不自己走，也不再冒出来挡着选卡
    for (const [k, open, scene] of [['暂停', () => { window.__ES.scene.getScene('Hud').openPause(); }, 'Pause'], ['升级', () => { const g = T.g; g.openLevelUp = g.__level; g.xp.pending = 1; g.openLevelUp(); }, 'LevelUp']]) {
      await send('touchStart', [P]); await until(true); await page.evaluate(open); await page.waitForFunction((n) => window.__ES.scene.getScene(n)?.sys.isActive(), scene, { timeout: 15000, polling: 30 }); await until(false); await page.waitForTimeout(600); const q = await see(); await send('touchEnd');
      A(!q.on && q.uses === u0 + 1, `${k}弹出后说明还在 ${JSON.stringify(q)}`);
      await page.evaluate((n) => { const s = window.__ES.scene.getScene(n); if (n === 'LevelUp') s.onPick(s.choices.find((c) => c.kind !== 'weapon' || !c.isNew) || s.choices[0]); else s.resumeGame(); }, scene);
      await page.waitForFunction((n) => !window.__ES.scene.getScene(n)?.sys.isActive() && T.g.sys.isActive(), scene, { timeout: 20000, polling: 50 }); await page.waitForTimeout(400); const z = (r[k] = await see()); A(!z.on && z.finger === null && z.stick === 0, `${k}关掉后还按着 ${JSON.stringify(z)}`);
    }
    // 倒下再复活
    await send('touchStart', [P]); await until(true); await page.evaluate(() => { const g = T.g, p = g.player; g.openLevelUp = () => {}; delete p.takeDamage; p.immortal = false; p.invuln = 0; p.contactDR = 0; p.hp = 1; p.takeDamage(1e6); }); await page.waitForFunction(() => window.__ES.scene.getScene('GameOver')?.sys.isActive() || !T.g.player.alive, null, { timeout: 20000, polling: 50 }); await until(false); await send('touchEnd');
    await page.waitForFunction(() => window.__ES.scene.getScene('GameOver')?.sys.isActive(), null, { timeout: 30000, polling: 50 }); await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); Save.data.gold = 1e6; T.g.revive(); }); await page.waitForFunction(() => T.g.sys.isActive() && T.g.player.alive, null, { timeout: 20000, polling: 50 }); await page.waitForTimeout(500); r.复活 = await see();
    A(!r.复活.on && r.复活.finger === null && r.复活.stick === 0, `复活后说明还在，或还按着 ${JSON.stringify(r.复活)}`);
    // 没做出过的融合：任何一对都不写名字
    r.漏名字 = await page.evaluate(async () => { const { slotTip } = await import('./src/systems/slot-tip.js'), { Codex } = await import('./src/systems/codex.js'); T.g.scene.pause(); Codex.data().fusions = {}; const bad = [], names = T.PAIRS.filter((q) => !q.reserved).map((q) => q.name); const w = T.w; for (const p of T.PAIRS) for (const lv of [2, 5]) { for (const el of p.els) { const id = T.ids[el]; if (!w.owned.has(id)) T.learn(el, lv); const it = w.owned.get(id); if (it) it.level = lv; } for (let i = -1; i < 9; i++) { const t = slotTip(T.g, i); if (!t) continue; const s = [t.title, ...t.lines].join(' '); for (const n of names) if (s.includes(n)) bad.push(`${p.key} ${n}`); } } return [...new Set(bad)]; });
    A(r.漏名字.length === 0, `漏了没做出过的融合名字 ${r.漏名字}`);
  } catch (e) { S.errs.push(`EXCEPTION ${name}: ` + (e.stack || e)); }
  errs.push(...S.errs.filter((e) => !/cancel a touchcancel event/.test(e))); await page.context().browser().close(); // 系统取消触摸时浏览器自己的提示，不算错
};
await run('360主线', { width: 360, height: 780 }, false); await run('390主线', { width: 390, height: 844 }, false);
await run('360无尽', { width: 360, height: 640 }, true); await run('390无尽', { width: 390, height: 844 }, true);
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
