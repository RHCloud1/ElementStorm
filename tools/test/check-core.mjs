// 路线图 A 底座回归（设计指导 v2 第 20 章）：
//   save      ES-SAVE-02  v1 存档读进来自动升到 v2：进度 / 金币 / 进行中一局 / 统计都在，新字段有默认值，原档备份；纯函数 migrate 的边界
//   rng       ES-CORE-01  同一种子跑两遍结果一致（第二遍故意多调表现随机、把特效调到低）；换种子结果不同；快照恢复接上随机状态
//   events    ES-CORE-02  标准事件都发；递归深度上限、同帧去重、每帧预算；连锁击杀结束事件；监听出错不中断
//   settings  ES-SET-01   特效强度缩粒子数量、震动开关、伤害数字开关；暂停菜单 / 主菜单设置面板
// 逻辑推进不用浏览器自己的帧循环（实时帧数每次不一样），而是 game.loop.sleep() 后手动 game.scene.update(t, 33.3)。
// 用法（CI：tools/test/ci.sh）：node check-core.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M13
 * @feature ES-CORE-01.t, ES-CORE-02.t, ES-SAVE-02.t, ES-SET-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends M13/core.rng systems.events, M08/save, M07/settings
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => {
  if (m.type() !== 'error') return;
  if (m.text().includes('[events] probe')) return; // 故意抛错的监听
  errs.push('console: ' + m.text());
});
const menuUp = () => page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
const report = {};

try {
  // ---------------- save ----------------
  await page.goto(url);
  await menuUp();
  const V1 = {
    v: 1, gold: 4321, characters: [], unlocked: 4, best: { 1: { time: 300, kills: 900, cleared: true } }, lastStage: 3, lastMain: 'chain',
    run: { v: 1, stage: 3, main: 'chain', run: { time: 120, kills: 50 }, weapons: [] }, sfx: { on: false },
    runStats: [{ id: 1, main: 'chain', stage: 3, victory: true, time: 600, awakenAt: 200 }],
  };
  await page.evaluate(async (v1) => {
    const { Save } = await import('./src/systems/save.js');
    Save.flush = () => {}; // 别让 pagehide 把内存里的存档写回去
    localStorage.setItem('es.save', JSON.stringify(v1));
  }, V1);
  await page.reload();
  await menuUp();
  report.save = await page.evaluate(async () => {
    const { Save, migrate, SAVE_VERSION } = await import('./src/systems/save.js');
    const d = Save.data;
    const bak = JSON.parse(localStorage.getItem('es.save.bak') || 'null');
    const none = migrate({ gold: 7 });                    // 没有版本号
    const newer = migrate({ v: 99, gold: 9, future: 1 }); // 比当前新
    const junk = migrate(null);
    const partial = migrate({ v: 1, gold: 5, settings: { fx: 'low' } }); // 嵌套默认值补齐
    return {
      version: SAVE_VERSION, v: d.v, gold: d.gold, unlocked: d.unlocked, best1: d.best[1], lastMain: d.lastMain,
      runKept: !!(d.run && d.run.stage === 3), stats: (d.runStats || []).length, sfx: d.sfx,
      fields: ['codex', 'research', 'talents', 'relics', 'settings'].filter((k) => d[k] && typeof d[k] === 'object'),
      settings: d.settings, migratedFrom: Save.migratedFrom ?? null, backupV: bak && bak.v,
      none: { v: none.v, gold: none.gold }, newer: { v: newer.v, gold: newer.gold, future: newer.future }, junkV: junk.v,
      partial: partial.settings,
      materials: d.materials, endlessFirsts: d.endlessFirsts, endlessPending: d.endlessPending,
    };
  });
  // 清掉测试存档
  await page.evaluate(async () => {
    const { Save } = await import('./src/systems/save.js');
    Save.flush = () => {};
    localStorage.clear();
  });
  await page.reload();
  await menuUp();

  // ---------------- rng ----------------
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').startStage(1, true, 'chain'); });
  await page.waitForFunction(() => window.__ES?.scene.getScene('Game')?.sys.isActive() && window.__ES.scene.getScene('Game').weapons, null, { timeout: 20000 });
  await page.evaluate(() => {
    const game = window.__ES;
    game.loop.sleep();
    window.__t = 1e6;
    window.__step = (n = 1) => { for (let i = 0; i < n; i++) { window.__t += 1000 / 30; game.scene.update(window.__t, 1000 / 30); } };
    window.__sim = async (seed, noisy, frames) => {
      const { Rng } = await import('./src/core/rng.js');
      const { Settings } = await import('./src/systems/settings.js');
      const gs = game.scene.getScene('Game');
      game.scene.stop('Hud');
      gs.scene.restart({ stage: 1, main: 'chain', seed });
      window.__t = 1e6; // 每遍从同一个时间起步（场景时钟 time.now 也一致）
      window.__step(2);
      Settings.setFx(noisy ? 'low' : 'high');
      gs.openLevelUp = () => { const c = gs.upgrades.choices(3); if (c.length) gs.upgrades.apply(c[0]); gs.xp.pending--; };
      const picks = [];
      const apply = gs.upgrades.apply.bind(gs.upgrades);
      gs.upgrades.apply = (c) => { picks.push(c.kind + ':' + (c.id || c.name || '')); return apply(c); };
      for (let i = 0; i < frames; i++) {
        gs.player.hp = 1e6;
        if (noisy) for (let k = 0; k < 25; k++) Math.random();
        window.__step(1);
      }
      Settings.setFx('high');
      let sx = 0, sy = 0, alive = 0;
      for (const e of gs.enemies.list) if (!e.dead) { alive++; sx += e.x; sy += e.y; }
      const sum = gs.combat.ledger.summary();
      return {
        seed: gs.run.seed, time: +gs.run.time.toFixed(2), kills: gs.run.kills, level: gs.run.level, alive,
        sx: Math.round(sx), sy: Math.round(sy), eff: Math.round(sum.total), picks: picks.join(','),
        weapons: [...gs.weapons.owned.values()].map((w) => w.id + w.level).join(','), calls: Rng.calls,
      };
    };
  });
  const F = 900; // 30 秒游戏时间
  const a = await page.evaluate((f) => window.__sim(12345, false, f), F);
  const b = await page.evaluate((f) => window.__sim(12345, true, f), F);
  const c = await page.evaluate((f) => window.__sim(777, false, f), F);
  report.rng = { a, b, c };
  report.rng.restore = await page.evaluate(async () => {
    const { Rng } = await import('./src/core/rng.js');
    const { snapshot, restore } = await import('./src/systems/run-save.js');
    const gs = window.__ES.scene.getScene('Game');
    const snap = snapshot(gs);
    const before = Rng.state();
    Rng.seed(99);
    restore(gs, snap);
    return { saved: snap.rng === before, back: Rng.state() === before, seedInSnap: snap.run.seed === gs.run.seed };
  });

  // ---------------- events ----------------
  report.events = await page.evaluate(async () => {
    const gs = window.__ES.scene.getScene('Game');
    const bus = gs.bus;
    const c = gs.combat;
    const got = {};
    const offs = ['cast', 'hit', 'damage', 'status', 'freeze', 'reaction', 'kill', 'chainEnd', 'hurt'].map((t) => bus.on(t, (ev) => {
      got[t] = (got[t] || 0) + 1;
      if (t === 'reaction') got.reactionIds = [...new Set([...(got.reactionIds || []), ev.id])];
      if (t === 'chainEnd') got.chainCount = ev.count;
      if (t === 'hurt') got.hurtKind = ev.kind;
    }));
    const px = gs.player.x, py = gs.player.y;
    const slime = (dx, dy, hp = 1e6) => { const e = gs.enemies.spawn('slime', px + dx, py + dy, hp); e.speed = 0; return e; };
    // 正常战斗：电技能自己施放、命中、击杀
    for (let i = 0; i < 6; i++) slime(120 + i * 15, -40 + i * 15, 0.5);
    window.__step(90);
    // 反应：潮湿 + 电 = 传导
    const w = gs.weapons.owned.get('chain');
    const wet = slime(200, 0);
    c.status.wet(wet);
    w.hit(wet, 10, px, py, 0);
    // 冻结（同一只怪同一帧冻两次只算一次：第二次已经冻着）
    const fz = slime(-200, 0);
    c.status.freeze(fz, 2);
    c.status.freeze(fz, 2);
    // 受伤
    gs.player.invuln = 0;
    gs.player.takeDamage(3, 'contact');
    // 连锁击杀：先断开之前的连锁，再连杀 3 只，过 CHAIN_GAP 之后发 chainEnd
    bus.update(5);
    for (let i = 0; i < 3; i++) { const e = slime(0, 300 + i * 30, 1); c.kill(e); }
    const chainNow = bus.chain;
    bus.update(2);
    for (const off of offs) off();

    // 递归深度：damage 的监听里再打同一只怪 → 无限连锁被截断
    const target = slime(0, -300, 1e9);
    let depthCalls = 0;
    const offD = bus.on('damage', (ev) => { if (ev.e === target) { depthCalls++; c.damage(target, 1, {}); } });
    const dropped0 = bus.dropped.depth;
    c.damage(target, 1, {});
    offD();
    // 同帧去重
    const offX = bus.on('probeKey', () => {});
    const k1 = bus.emit('probeKey', {}, 'a');
    const k2 = bus.emit('probeKey', {}, 'a');
    bus.update(0);
    const k3 = bus.emit('probeKey', {}, 'a');
    offX();
    // 每帧预算
    const offB = bus.on('probeBudget', () => {});
    let sent = 0;
    for (let i = 0; i < 2100; i++) if (bus.emit('probeBudget', {})) sent++;
    offB();
    bus.update(0);
    // 监听出错不中断：后面的监听照样收到
    let after = 0;
    const offE1 = bus.on('probeErr', () => { throw new Error('[events] probe'); });
    const offE2 = bus.on('probeErr', () => { after++; });
    bus.emit('probeErr', {});
    offE1(); offE2();
    gs.enemies.releaseAll();
    return {
      got, chainNow, depthCalls, depthDropped: bus.dropped.depth - dropped0, dedup: [k1, k2, k3], budgetSent: sent,
      errAfter: after, hasNone: bus.has('hit'), bestChain: gs.battleReport().bestChain,
    };
  });

  // ---------------- settings ----------------
  report.settings = await page.evaluate(async () => {
    const { Settings } = await import('./src/systems/settings.js');
    const gs = window.__ES.scene.getScene('Game');
    const em = gs.add.particles(0, 0, 'spark', { emitting: false, lifespan: 60000, speed: 0 });
    const burst = (fx) => { Settings.setFx(fx); em.killAll(); em.explode(200, 0, 0); return em.getAliveParticleCount(); };
    const n = { high: burst('high'), mid: burst('mid'), low: burst('low') };
    Settings.setFx('high');
    em.destroy();
    const cam = gs.cameras.main;
    cam.shakeEffect.reset();
    Settings.toggle('shake'); // 关
    cam.shake(200, 0.01);
    const shakeOff = cam.shakeEffect.isRunning;
    Settings.toggle('shake'); // 开
    cam.shake(200, 0.01);
    const shakeOn = cam.shakeEffect.isRunning;
    cam.shakeEffect.reset();
    const count = () => { let k = 0; gs.combat.texts.forEachActive(() => k++); return k; };
    Settings.toggle('numbers'); // 关
    const t0 = count();
    gs.combat.showNumber(0, 0, 99);
    const numOff = count() - t0;
    Settings.toggle('numbers'); // 开
    gs.combat.showNumber(0, 0, 99);
    const numOn = count() - t0;
    const { Save } = await import('./src/systems/save.js');
    return { n, shakeOff, shakeOn, numOff, numOn, stored: { ...Save.data.settings } };
  });
  // 暂停菜单里的设置行
  await page.evaluate(() => {
    const game = window.__ES;
    game.loop.wake();
    const gs = game.scene.getScene('Game');
    gs.scene.pause();
    gs.scene.launch('Pause');
  });
  await page.waitForFunction(() => window.__ES.scene.getScene('Pause')?.sys.isActive(), null, { timeout: 30000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/core-pause.png` });
  report.pause = await page.evaluate(async () => {
    const { Settings } = await import('./src/systems/settings.js');
    const p = window.__ES.scene.getScene('Pause');
    const keys = Object.keys(p.settingsRow || {});
    p.settingsRow.fx.tapSetting();
    const after = Settings.fx;
    p.settingsRow.fx.tapSetting(); p.settingsRow.fx.tapSetting(); // 转一圈回到高
    return { keys, after, back: Settings.fx };
  });
  // 主菜单的设置面板
  await page.evaluate(() => {
    const game = window.__ES;
    game.scene.getScene('Pause').scene.stop();
    game.scene.getScene('Game').toMenu();
  });
  await menuUp();
  await page.evaluate(() => window.__ES.scene.getScene('Menu').openSettings());
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/core-menu-settings.png` });
  report.menu = await page.evaluate(() => {
    const m = window.__ES.scene.getScene('Menu');
    const keys = Object.keys(m.settingsRow || {});
    m.closeSettings();
    return { keys, closed: m.settingsLayer === null };
  });
} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}

const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const R = report;
const S = R.save || {};
A(S.v === 4 && S.version === 4, 'save: v1 存档升到当前版本（v4）');
A(S.materials && S.materials.essence === 0 && S.materials.crystal === 0 && S.materials.heart === 0 && S.endlessFirsts && S.endlessPending === null, 'save: v4 材料库存 / 无尽首次 / 待领默认值（T-014）');
A(S.gold === 4321 && S.unlocked === 4 && S.best1 && S.best1.cleared && S.lastMain === 'chain', 'save: 金币 / 关卡 / 最好成绩 / 上次选择保留');
A(S.runKept && S.stats === 1 && S.sfx && S.sfx.on === false, 'save: 进行中一局 / 统计 / 音效设置保留');
A(S.fields && S.fields.length === 5, 'save: 新字段 codex / research / talents / relics / settings 有默认值');
A(S.settings && S.settings.fx === 'high' && S.settings.shake === true && S.settings.numbers === true, 'save: 设置默认 高 / 开 / 开');
A(S.migratedFrom === 1 && S.backupV === 1, 'save: 迁移前原档备份');
A(S.none && S.none.v === 4 && S.none.gold === 7, 'save: 没有版本号按 v1 迁移');
A(S.newer && S.newer.gold === 9 && S.newer.future === 1, 'save: 比当前新的存档不丢字段');
A(S.junkV === 4, 'save: 坏数据给新存档');
A(S.partial && S.partial.fx === 'low' && S.partial.shake === true, 'save: 设置的嵌套默认值补齐');
const G = R.rng || {};
const same = (x, y) => x && y && JSON.stringify(x) === JSON.stringify(y);
A(G.a && G.a.kills > 0 && G.a.calls > 100, 'rng: 模拟有击杀、用到逻辑随机');
A(same(G.a, G.b), 'rng: 同一种子 + 多调表现随机 + 低特效 → 结果完全一致');
A(G.a && G.c && !same({ ...G.a, seed: 0 }, { ...G.c, seed: 0 }), 'rng: 换种子结果不同');
A(G.restore && G.restore.saved && G.restore.back && G.restore.seedInSnap, 'rng: 快照存随机状态，恢复后接上');
const E = R.events || {};
const g = E.got || {};
for (const t of ['cast', 'hit', 'damage', 'status', 'freeze', 'reaction', 'kill', 'chainEnd', 'hurt']) A(g[t] > 0, `events: ${t} 发出`);
A(g.freeze === 1, 'events: 同一只怪冻两次只发一次 freeze');
A((g.reactionIds || []).includes('conduct'), 'events: 传导反应带 id');
A(g.hurtKind === 'contact', 'events: hurt 带伤害类型');
A(E.chainNow === 3 && g.chainCount === 3, 'events: 连锁击杀 3 → chainEnd count 3');
A(E.depthCalls === 4 && E.depthDropped >= 1, 'events: 递归深度上限 4');
A(same(E.dedup, [true, false, true]), 'events: 同帧去重，下一帧恢复');
A(E.budgetSent === 2000, 'events: 每帧预算 2000');
A(E.errAfter === 1, 'events: 监听出错不影响其他监听');
A(E.hasNone === false, 'events: 取消监听后 has() 为 false');
A(E.bestChain >= 3, 'events: 战报带最高连锁');
const T = R.settings || {};
A(T.n && T.n.high === 200 && T.n.mid > 90 && T.n.mid < 150 && T.n.low > 30 && T.n.low < 90, 'settings: 特效强度按 1 / 0.6 / 0.3 缩粒子数量');
A(T.shakeOff === false && T.shakeOn === true, 'settings: 震动开关');
A(T.numOff === 0 && T.numOn === 1, 'settings: 伤害数字开关');
A(R.pause && ['fx', 'shake', 'numbers'].every((k) => R.pause.keys.includes(k)) && R.pause.after === 'mid' && R.pause.back === 'high', 'settings: 暂停菜单设置行（高 → 中，转一圈回到高）');
A(R.menu && R.menu.keys.length === 4 && R.menu.closed, 'settings: 主菜单设置面板');
report.errors = errs;
console.log(JSON.stringify(report, null, 1));
await browser.close();
