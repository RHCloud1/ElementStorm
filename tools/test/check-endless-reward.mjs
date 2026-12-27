// T-014 无尽时长奖励（Codex D18 §4，docs/design-review-endless.md）：
//   - 进入无尽就建结算记录 Save.data.endlessPending（局编号 / 入口）
//   - 档位边界 4:59 / 5:00、9:59 / 10:00、19:59 / 20:00、30:00、35:00、40:00；定时金币 20 起每次 +5、封顶 40，进待领不进钱包
//   - 20:00 同帧死亡也拿到风暴之心；复活不重发；30:00 累计 30 精华、6 结晶、3 心、1150 定时金币
//   - 关应用（重载页面）后继续：已记档位 / 待领不丢、不重发；最终死亡后离开结算页入账一次，再结算不重复
//   - 首次奖励全档一次：10 分钟晶核 5 只发一次，第二局到 10 分钟不再发，材料照拿
//   - 死在结算页时关应用：下次进主菜单把孤儿记录入账
//   - 通关续战：主线打 7 分钟通关转无尽，再坚持 3 分钟拿不到 5 / 10 分钟奖励；主线奖励只在通关时发一次，无尽另结算
//   - 旧快照（没有档位字段、定时金币当时已到账）：不补发同一分钟，材料按历史时长补记一次
//   - 暂停不计时；HUD 下一档文字；结算页无尽待领一行（T-050 起叫「无尽待领」，截图 endless-reward-*.png）
// 用法（CI：tools/test/ci.sh）：node check-endless-reward.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M12
 * @feature ES-ENDREW-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends systems/endless-rewards, GameScene.updateEndless / settle, MenuScene.create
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

const menuUp = () => page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
const gameUp = () => page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run && !g.run.over && !g.__old; }, null, { timeout: 20000 });
// 进局后停掉干扰（刷怪 / Boss / 升级 / 遗物），主角不死
const calm = () => page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  gs.spawner.update = () => {};
  gs.bosses.update = () => {};
  gs.openLevelUp = () => {};
  gs.openRelic = () => {};
  gs.player.stats.maxHp = gs.player.hp = 1e7;
  gs.coins.pool.releaseAll(); // 地上的金币（Boss 掉的）别在核对钱包时被吸进来
});
// 把无尽有效时间设到 sec（秒），走一帧，读状态（同一个 evaluate 里完成，不和实时帧交错）
const at = (sec) => page.evaluate((sec) => {
  const gs = window.__ES.scene.getScene('Game');
  const run = gs.run;
  run.time = run.endlessAt + sec - 0.02;
  gs.update(0, 1000 / 30);
  const rec = window.__ES.__Save.data.endlessPending;
  return { t: +(run.time - run.endlessAt).toFixed(2), minutes: run.endlessChests, tier: run.endlessTier, pend: run.endlessPendGold, mat: { ...(run.endlessMat || {}) }, rec: rec && { runId: rec.runId === run.id, mode: rec.mode, gold: rec.gold, essence: rec.essence, crystal: rec.crystal, heart: rec.heart, firsts: rec.firsts.slice() } };
}, sec);
const wallet = () => page.evaluate(() => { const S = window.__ES.__Save; return { gold: S.gold, cores: S.cores, mat: { ...S.data.materials }, firsts: Object.keys(S.data.endlessFirsts || {}).map(Number), pending: S.data.endlessPending }; });
const startSolo = async () => {
  await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); if (g) g.__old = true; const m = window.__ES.scene.getScene('Menu'); m.scene.start('Game', { stage: 1, main: 'laser', endless: 'solo' }); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.run && g.run.endless && g.run.time < 3; }, null, { timeout: 20000 });
  await page.evaluate(() => { window.__ES.scene.getScene('Game').__old = false; });
  await calm();
};
// 同一帧里：时间跨过 sec，并在这一帧里死亡（敌人更新之后，和接触伤害致死同一时机）
const dieAt = (sec) => page.evaluate((sec) => {
  const gs = window.__ES.scene.getScene('Game');
  const run = gs.run;
  run.time = run.endlessAt + sec - 0.02;
  const eu = gs.enemies.update;
  gs.enemies.update = function (dt) { eu.call(this, dt); gs.player.alive = false; gs.enemies.update = eu; };
  gs.update(0, 1000 / 30);
  return { over: run.over, tier: run.endlessTier, heart: (run.endlessMat || {}).heart || 0, snap: window.__ES.__Save.data.run };
}, sec);
// 等结算页；超时把现场（场景、是否暂停、时钟、帧号走没走）写进错误里
const probe = () => page.evaluate(() => { const g = window.__ES, gs = g.scene.getScene('Game'); return { frame: g.loop.frame, fps: +g.loop.actualFps.toFixed(1), running: g.loop.running, hidden: document.hidden, now: Math.round(gs.time.now), clockPaused: gs.time.paused, timers: gs.time._active.length, pendingTimers: gs.time._pendingInsertion.length, active: gs.sys.isActive(), paused: gs.sys.isPaused(), over: gs.run.over, scenes: g.scene.getScenes(false).filter((x) => x.sys.isActive() || x.sys.isPaused()).map((x) => x.sys.settings.key + ':' + x.sys.settings.status) }; });
const gameOverUp = async () => {
  const p0 = await probe();
  const t0 = Date.now();
  while (Date.now() - t0 < 40000) { // 测试机偶尔只有 4 帧 / 秒，Phaser 低帧率下按平滑后的小步长走，0.7 秒的弹出延迟要很久（12-22 抓到过：10 秒只走了 40 帧）
    if (await page.evaluate(() => window.__ES.scene.getScene('GameOver')?.sys.isActive())) return;
    await page.waitForTimeout(100);
  }
  throw new Error('GameOver timeout ' + JSON.stringify([p0, await probe()]));
};
const toMenu = async () => {
  await page.evaluate(() => { window.__ES.scene.getScene('Game').toMenu(); });
  await menuUp();
};

try {
  await page.goto(url);
  await menuUp();
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); window.__ES.__Save = Save; Save.data.gold = 5000; Save.flush(); });

  // ---------- 第一局独立无尽：档位边界、同帧死亡、复活、30 分钟总量 ----------
  await startSolo();
  report.record = await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); const r = window.__ES.__Save.data.endlessPending; return r && { same: r.runId === gs.run.id, mode: r.mode, settled: r.settled }; });
  report.w0 = await wallet();
  const marks = {};
  for (const [name, sec] of [['4:59', 299], ['5:00', 300], ['9:59', 599], ['10:00', 600], ['19:59', 1199]]) marks[name] = await at(sec);
  report.marks = marks;
  report.wDuring = await wallet();
  report.death20 = await dieAt(1200);
  await gameOverUp();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/endless-reward-gameover.png` });
  report.gameOver = await page.evaluate(() => {
    const go = window.__ES.scene.getScene('GameOver');
    const l = go.endlessLine;
    if (!l) return null;
    const b = l.getBounds();
    return { text: go.endlessSummary, icons: go.endlessRow ? go.endlessRow.list.filter((o) => o.type === 'Image').map((o) => o.frame.name) : [], bottom: Math.round(b.bottom), reviveTop: go.reviveBtn ? Math.round(go.reviveBtn.y - 55) : null }; // 按钮本体 440×110（外圈发光不算）
  });
  report.revive = await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); return gs.revive(); });
  await gameUp();
  await calm();
  report.after20 = await at(1230);
  report.at30 = await at(1800);
  report.at35 = await at(2100);
  report.at40 = await at(2400);
  // HUD 在 CI 负载下可能要几百毫秒才刷新：等到文字变成 45:00 档（最多 3 秒）
  await page.waitForFunction(() => { const h = window.__ES.scene.getScene('Hud'); return h && h.endlessText && h.endlessText.text.startsWith('下一档 45:00'); }, null, { timeout: 3000 }).catch(() => {});
  // HUD 下一档（截图）
  report.hud = await page.evaluate(() => { const h = window.__ES.scene.getScene('Hud'); return { visible: h.endlessText.visible, text: h.endlessText.text }; });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/endless-reward-hud.png` });
  // 暂停不计时
  report.pause = await page.evaluate(async () => {
    const gs = window.__ES.scene.getScene('Game');
    const t0 = gs.run.time;
    gs.scene.pause();
    await new Promise((r) => setTimeout(r, 1200));
    const t1 = gs.run.time;
    gs.scene.resume();
    return { frozen: t1 === t0 };
  });

  // ---------- 关应用（重载页面）再继续：待领 / 档位不丢、不重发 ----------
  await page.evaluate(async () => { const { snapshot } = await import('./src/systems/run-save.js'); const gs = window.__ES.scene.getScene('Game'); window.__ES.__Save.setRun(snapshot(gs), true); window.__ES.__Save.flush(); });
  report.wBeforeReload = await wallet();
  await page.reload();
  await menuUp();
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); window.__ES.__Save = Save; });
  report.afterReload = await page.evaluate(() => { const m = window.__ES.scene.getScene('Menu'); const S = window.__ES.__Save; return { orphan: m.orphanEndless, pending: S.data.endlessPending && { essence: S.data.endlessPending.essence, heart: S.data.endlessPending.heart, gold: S.data.endlessPending.gold }, gold: S.gold, run: !!S.run }; });
  await page.evaluate(() => window.__ES.scene.getScene('Menu').continueRun());
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.run && g.run.endless; }, null, { timeout: 20000 });
  await calm();
  report.resumed = await at(2401);
  // 最终死亡 → 离开结算页 → 入账
  await dieAt(2410);
  await gameOverUp();
  const wPre = await wallet();
  await toMenu();
  const wPost = await wallet();
  report.settle1 = { pre: wPre, post: wPost };
  report.settleAgain = await page.evaluate(() => { const S = window.__ES.__Save; const g = S.gold; window.__ES.scene.getScene('Game').settle(); return S.gold === g; });

  // ---------- 第二局：10 分钟首次晶核不再发，材料照拿 ----------
  await startSolo();
  const w2a = await wallet();
  await at(600);
  await dieAt(610);
  await gameOverUp();
  await toMenu();
  const w2b = await wallet();
  report.second = { cores: w2b.cores - w2a.cores, essence: w2b.mat.essence - w2a.mat.essence, crystal: w2b.mat.crystal - w2a.mat.crystal, gold: w2b.gold - w2a.gold };

  // ---------- 死在结算页时关应用 → 下次进主菜单入账 ----------
  await startSolo();
  const w3a = await wallet();
  await at(300);
  await dieAt(305);
  await gameOverUp();
  await page.evaluate(() => window.__ES.__Save.flush());
  await page.reload();
  await menuUp();
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); window.__ES.__Save = Save; });
  const w3b = await wallet();
  report.orphan = { menu: await page.evaluate(() => window.__ES.scene.getScene('Menu').orphanEndless), essence: w3b.mat.essence - w3a.mat.essence, gold: w3b.gold - w3a.gold, pending: w3b.pending };

  // ---------- 通关续战：主线 7 分钟通关，无尽 3 分钟 ----------
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').scene.start('Game', { stage: 1, main: 'laser' }); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.run && !g.run.endless && g.run.time < 3; }, null, { timeout: 20000 });
  await calm();
  const w4a = await wallet();
  await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    gs.run.time = 420;
    gs.bosses.update = Object.getPrototypeOf(gs.bosses).update.bind(gs.bosses);
    gs.bosses.schedule = [{ at: gs.run.time + 0.05, id: 'golem', final: true }];
    gs.bosses.bossIndex = 0;
  });
  await page.waitForFunction(() => !!window.__ES.scene.getScene('Game').bosses.boss, null, { timeout: 30000 });
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); const b = gs.bosses.boss; gs.combat.damage(b, b.hp + 1, {}); });
  await page.waitForFunction(() => window.__ES.scene.getScene('GameOver')?.sys.isActive() && window.__ES.scene.getScene('GameOver').endlessButton, null, { timeout: 30000 });
  const w4b = await wallet();
  await page.evaluate(() => window.__ES.scene.getScene('Game').startEndless());
  await gameUp();
  await calm();
  report.cont = { mainGold: w4b.gold - w4a.gold, at3: await at(180), rec: await page.evaluate(() => { const r = window.__ES.__Save.data.endlessPending; return r && { mode: r.mode, startAt: r.startAt }; }) };
  await page.evaluate(() => { window.__ES.scene.getScene('Game').player.alive = false; });
  await page.waitForFunction(() => window.__ES.scene.getScene('GameOver')?.sys.isActive() && !window.__ES.scene.getScene('GameOver').endlessButton, null, { timeout: 30000 });
  await toMenu();
  const w4c = await wallet();
  report.cont.endlessGold = w4c.gold - w4b.gold;
  report.cont.mat = { essence: w4c.mat.essence - w4b.mat.essence };

  // ---------- 旧快照：没有档位字段，12 分钟，定时金币当时已到账 ----------
  await startSolo();
  const w5a = await wallet();
  // 停住，别让定时快照、刷新页面时「切走先存」（T-134）覆盖下面这份旧格式快照；暂停要等下一帧才算数
  await page.evaluate(() => { window.__ES.scene.getScene('Game').scene.pause(); });
  await page.waitForFunction(() => window.__ES.scene.getScene('Game').sys.isPaused(), null, { timeout: 20000 });
  report.legacy = await page.evaluate(async () => {
    const { snapshot } = await import('./src/systems/run-save.js');
    const gs = window.__ES.scene.getScene('Game');
    const S = window.__ES.__Save;
    const snap = snapshot(gs);
    snap.run.time = 12 * 60 + 5;
    snap.run.endlessChests = 12;
    snap.run.endlessGold = 400;
    delete snap.run.endlessTier; delete snap.run.endlessPendGold; delete snap.run.endlessMat;
    S.data.endlessPending = null;
    S.setRun(JSON.parse(JSON.stringify(snap)), true);
    return { id: snap.run.id };
  });
  await page.reload();
  await menuUp();
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); window.__ES.__Save = Save; });
  await page.evaluate(() => window.__ES.scene.getScene('Menu').continueRun());
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.run && g.run.endless; }, null, { timeout: 20000 });
  await calm();
  report.legacy.after = await at(12 * 60 + 6);
  await page.evaluate(() => { window.__ES.scene.getScene('Game').player.alive = false; });
  await gameOverUp();
  await toMenu();
  const w5b = await wallet();
  report.legacy.gold = w5b.gold - w5a.gold;
  report.legacy.essence = w5b.mat.essence - w5a.mat.essence;
  report.final = w5b;
} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}

const M = report.marks || {};
A(report.record && report.record.same && report.record.mode === 'solo' && !report.record.settled, '进入独立无尽就建结算记录');
A(M['4:59'] && M['4:59'].tier === 0 && !M['4:59'].mat.essence && M['4:59'].minutes === 4 && M['4:59'].pend === 110, `4:59 没有材料、4 分钟定时金币 110 进待领（${JSON.stringify(M['4:59'])}）`);
A(M['5:00'] && M['5:00'].mat.essence === 10 && M['5:00'].rec.firsts.includes(5), '5:00 精华 10、记下首次 5 分钟');
A(M['9:59'] && M['9:59'].mat.essence === 10 && !M['9:59'].mat.crystal, '9:59 还没有 10 分钟档');
A(M['10:00'] && M['10:00'].mat.essence === 30 && M['10:00'].mat.crystal === 1 && M['10:00'].rec.firsts.includes(10), '10:00 精华 30、结晶 1、首次 10 分钟');
A(M['19:59'] && !M['19:59'].mat.heart && M['19:59'].mat.crystal === 3, '19:59 没有风暴之心，结晶 3');
A(report.w0 && report.wDuring && report.wDuring.gold === report.w0.gold && report.wDuring.mat.essence === report.w0.mat.essence && report.wDuring.cores === report.w0.cores, '局内达标不进钱包 / 库存（待领）');
const D = report.death20 || {};
A(D.over && D.heart === 1 && D.tier === 4, `20:00 同帧死亡也拿到风暴之心（${JSON.stringify({ over: D.over, heart: D.heart, tier: D.tier })}）`);
const GO = report.gameOver || {};
A(GO.text && GO.text.includes('无尽待领') && GO.text.includes('风暴之心 +1') && GO.text.includes('首次奖励 4 项') && GO.text.includes('离开本页时入账'), `结算页显示无尽待领和入账时机（T-050 改名）（${GO.text}）`);
A(GO.reviveTop !== null && GO.bottom < GO.reviveTop, `结算页无尽待领不压复活按钮（${GO.bottom} / ${GO.reviveTop}）`);
A(report.revive === true, '复活成功');
A(report.after20 && report.after20.mat.heart === 1 && report.after20.tier === 4, '复活后不重发 20 分钟的心');
const T30 = report.at30 || {};
A(T30.mat && T30.mat.essence === 30 && T30.mat.crystal === 6 && T30.mat.heart === 3 && T30.pend === 1150, `30:00 累计 30 精华、6 结晶、3 心、1150 定时金币（${JSON.stringify(T30.mat)} / ${T30.pend}）`);
A(report.at35 && report.at35.mat.essence === 40 && report.at35.mat.crystal === 8 && report.at35.mat.heart === 3, '35:00 +10 精华 +2 结晶');
A(report.at40 && report.at40.mat.heart === 4 && report.at40.pend === 1550, '40:00 +1 风暴之心，定时金币 1550');
A(report.hud && report.hud.visible && report.hud.text.startsWith('下一档 45:00'), `HUD 下一档（${report.hud && report.hud.text}）`);
A(report.pause && report.pause.frozen, '暂停时无尽时间不走');
const R = report.afterReload || {};
A(R.orphan === null && R.pending && R.pending.essence === 40 && R.pending.heart === 4 && R.pending.gold === 1550 && R.run, '关应用（快照还在）不入账、待领不丢');
A(R.gold === (report.wBeforeReload || {}).gold, '重载不改钱包');
A(report.resumed && report.resumed.tier === 8 && report.resumed.mat.essence === 40 && report.resumed.pend === 1550, '继续后不重发已记档位');
const S1 = report.settle1 || {};
A(S1.pre && S1.post && S1.post.gold - S1.pre.gold === 1550 && S1.post.mat.essence - S1.pre.mat.essence === 40 && S1.post.mat.crystal - S1.pre.mat.crystal === 8 && S1.post.mat.heart - S1.pre.mat.heart === 4, `离开结算页入账：金币 +1550、精华 +40、结晶 +8、心 +4（${S1.post && S1.pre && S1.post.gold - S1.pre.gold}）`);
A(S1.post && S1.post.cores - S1.pre.cores === 5 && [5, 10, 15, 20, 30].every((m) => S1.post.firsts.includes(m)) && S1.post.pending === null, '首次奖励：晶核 +5、5 / 10 / 15 / 20 / 30 分钟标记，待领清空');
A(report.settleAgain === true, '再结算不重复入账');
const S2 = report.second || {};
A(S2.cores === 0 && S2.essence === 30 && S2.crystal === 1 && S2.gold === 20 + 25 + 30 + 35 + 40 * 6, `第二局 10 分钟：晶核不再发，材料照拿（${JSON.stringify(S2)}）`);
const O = report.orphan || {};
A(O.menu && O.essence === 10 && O.gold === 150 && O.pending === null, `死在结算页时关应用 → 主菜单入账（${JSON.stringify(O)}）`);
const C = report.cont || {};
A(C.at3 && C.at3.tier === 0 && C.at3.minutes === 3 && !C.at3.mat.essence, '续战：主线 7 分钟 + 无尽 3 分钟拿不到 5 / 10 分钟档');
A(C.rec && C.rec.mode === 'continue' && C.rec.startAt >= 420, '续战单独建记录，起点是进入无尽的时间');
A(C.mainGold > 0 && C.endlessGold === 75 && C.mat && C.mat.essence === 0, `续战：主线奖励通关时发，无尽结束只入账 3 分钟定时金币 75（${C.endlessGold}）`);
const L = report.legacy || {};
A(L.after && L.after.tier === 2 && L.after.mat.essence === 30 && L.after.mat.crystal === 1 && !L.after.pend, `旧快照：材料按 12 分钟补记一次，已到账的 12 分钟金币不补发（${JSON.stringify(L.after)}）`);
A(L.gold === 0 && L.essence === 30, `旧快照结算：金币 +0、精华 +30（${L.gold} / ${L.essence}）`);
report.errors = errs;
console.log(JSON.stringify(report, null, 1));
await browser.close();
