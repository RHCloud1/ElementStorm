// T-079 / T-080（Codex 12-21 复现）：
//   T-079 已学没满的技能升级卡不能放逐（逻辑 + 升级界面都拦）；旧快照放逐名单里的已学未满技能读档后放回来，已消耗的材料不复活；
//         放逐名单里残留也不会只给药水；真的只给药水而手里有没满的技能时记一条诊断（测试版写进存档）。
//   T-080 窄选（两张卡）时保底在裁卡之后：单个未满技能连续两轮没显示，第三轮一定在最终两张里；两格都是特殊卡时轮换、特殊卡还会出；
//         保底计数只按最终展示的卡、进快照；刷新、锁定、多技能轮转、普通三选一、词缀限一张都覆盖。
// 用法（CI：tools/test/ci.sh）：node check-draft-guard.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const R = {};
const fresh = async () => {
  await page.evaluate(() => { const sm = window.__ES.scene; for (const k of ['LevelUp', 'GameOver', 'Hud', 'Game']) if (sm.isActive(k) || sm.isPaused(k)) sm.stop(k); sm.start('Menu'); });
  await page.waitForFunction(() => window.__ES.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  await page.waitForTimeout(150);
  await page.evaluate(() => window.__ES.scene.getScene('Menu').startStage(1, true, 'laser'));
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.weapons.starter === 'laser' && g.run && g.run.time < 1; }, null, { timeout: 20000, polling: 100 });
  // 局面：激光满级（觉醒卡）、旋风 + 火满级（融合 / 专精组）、虚空 Lv3（目标）；冻结战斗
  return page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game'), u = gs.upgrades;
    gs.spawner.update = () => {};
    gs.player.takeDamage = () => false;
    const pick = (id) => { const c = u.candidates().find((x) => x.kind === 'weapon' && x.id === id); return c ? u.apply(c) !== false : false; };
    for (let i = 0; i < 8; i++) for (const id of ['laser', 'tornado', 'flame']) pick(id);
    for (let i = 0; i < 3; i++) pick('voidorb');
    return Object.fromEntries([...gs.weapons.owned].map(([k, i]) => [k, i.level]));
  });
};
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  await page.evaluate(async () => { const { Energy } = await import('./src/systems/energy.js'); Energy.canStart = () => true; });
  R.setup = await fresh();
  A(R.setup.voidorb === 3 && R.setup.laser >= 5 && R.setup.tornado >= 5 && R.setup.flame >= 5, `局面 ${JSON.stringify(R.setup)}`);

  // ---- T-079 ----
  // 1) 逻辑：已学未满的升级卡不能放逐；新技能 / 被动 / 词缀还能放逐
  R.ban = await page.evaluate(() => {
    const u = window.__ES.scene.getScene('Game').upgrades;
    const cands = u.candidates();
    const vo = cands.find((c) => c.kind === 'weapon' && c.id === 'voidorb');
    const nw = cands.find((c) => c.kind === 'weapon' && c.isNew);
    const ps = cands.find((c) => c.kind === 'passive');
    const af = cands.find((c) => c.kind === 'affix');
    const tools = u.tools.banish;
    const r = { vo: u.canUse('banish', vo), list: u.banish(vo, [vo, ps]), toolsAfter: u.tools.banish, tools0: tools, banned: [...u.banned] };
    r.newOk = nw ? u.canUse('banish', nw) : 'none';
    r.passiveOk = u.canUse('banish', ps);
    r.affixOk = af ? u.canUse('banish', af) : 'none';
    return r;
  });
  const b = R.ban;
  A(b.vo === false && b.list === null && b.toolsAfter === b.tools0 && !b.banned.includes('weapon:voidorb'), `已学未满不能放逐 ${JSON.stringify(b)}`);
  A(b.newOk !== false && b.passiveOk === true && b.affixOk !== false, `新技能 / 被动 / 词缀照常能放逐 ${JSON.stringify(b)}`);

  // 2) 升级界面：放逐模式点虚空升级卡 → 提示、卡还在、次数不变
  await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game'), u = gs.upgrades;
    const real = u.choices.bind(u);
    u.choices = (n) => { u.choices = real; const vo = u.candidates().find((c) => c.kind === 'weapon' && c.id === 'voidorb'); const ps = u.candidates().filter((c) => c.kind === 'passive').slice(0, 2); return [vo, ...ps]; };
    gs.xp.pending = 1;
  });
  await page.waitForFunction(() => { const s = window.__ES.scene.getScene('LevelUp'); return s && s.sys.isActive() && s.cardLayer && s.cardLayer.length; }, null, { timeout: 8000, polling: 50 });
  await page.waitForTimeout(300);
  R.ui = await page.evaluate(() => {
    const s = window.__ES.scene.getScene('LevelUp'), u = window.__ES.scene.getScene('Game').upgrades;
    const n0 = u.tools.banish;
    const vo = s.choices.find((c) => c.kind === 'weapon' && c.id === 'voidorb');
    // T-081：「更多」只列能管理的卡，虚空升级卡的动作里没有「本局排除」；强行调用也被拦下
    s.openMore();
    const listed = s.sheet.rows.map((r) => r.name);
    s.openManage(vo);
    const acts = s.sheet.rows.map((r) => r.name);
    const done = s.manage(vo, 'banish');
    return { sub: s.subtitle.text, still: s.choices.some((c) => c.kind === 'weapon' && c.id === 'voidorb'), n0, n1: u.tools.banish, listed, acts, done };
  });
  await page.screenshot({ path: `${out}/draft-guard-banish.png` });
  A(R.ui.still && R.ui.n1 === R.ui.n0 && R.ui.done === false && !R.ui.acts.includes('本局排除') && /不能排除/.test(R.ui.sub), `界面拦截排除 ${JSON.stringify(R.ui)}`);
  await page.evaluate(() => { const s = window.__ES.scene.getScene('LevelUp'); s.onPick({ kind: 'skip', id: 'skip' }); });
  await page.waitForFunction(() => !window.__ES.scene.getScene('LevelUp')?.sys.isActive(), null, { timeout: 8000, polling: 50 }).catch(() => {});

  // 3) 旧快照：放逐名单里有虚空（旧版本放逐过）和已消耗的火 → 读档后虚空放回来，火仍然拿不到
  R.old = await page.evaluate(async () => {
    const { snapshot, restore } = await import('./src/systems/run-save.js');
    const gs = window.__ES.scene.getScene('Game'), u = gs.upgrades;
    const fc = u.candidates().find((c) => c.kind === 'fusion' && c.fusion.key === 'fire+wind');
    if (fc) u.apply(fc); // 火被消耗进火焰旋风
    const snap = JSON.parse(JSON.stringify(snapshot(gs)));
    snap.draft.banned = ['weapon:voidorb', 'weapon:flame', 'passive:area'];
    restore(gs, snap);
    const banned = [...u.banned];
    let shown = 0, heal = 0;
    for (let i = 0; i < 20; i++) { const h = u.choices(3); if (h.some((c) => c.kind === 'weapon' && c.id === 'voidorb')) shown++; if (h.every((c) => c.kind === 'heal')) heal++; }
    return { fused: !!fc, banned, shown, heal, flameBack: u.candidates().some((c) => c.kind === 'weapon' && c.id === 'flame'), voLv: gs.weapons.levelOf('voidorb') };
  });
  const o = R.old;
  A(o.fused && !o.banned.includes('weapon:voidorb') && o.banned.includes('passive:area') && o.shown > 0 && o.heal === 0 && !o.flameBack && o.voLv === 3, `旧快照放回已学未满、不复活材料 ${JSON.stringify(o)}`);

  // 4) 名单里残留（内存里直接塞）也不会只给药水：候选只剩虚空升级
  R.only = await page.evaluate(() => {
    const u = window.__ES.scene.getScene('Game').upgrades;
    const real = u.candidates.bind(u);
    u.candidates = () => real().filter((c) => c.kind === 'weapon' && c.id === 'voidorb');
    u.banned.add('weapon:voidorb');
    const hands = [];
    for (let i = 0; i < 10; i++) hands.push(u.choices(3).map((c) => c.kind === 'heal' ? 'heal' : `${c.kind}:${c.id}`).join(','));
    // 真的没有可选（候选空）而手里有没满的技能 → 药水 + 诊断
    u.candidates = () => [];
    const h = u.choices(3);
    u.candidates = real;
    return { hands, heal: h.map((c) => c.kind), log: u.potionLog && u.potionLog.slice(-1)[0] };
  });
  A(R.only.hands.every((h) => h === 'weapon:voidorb'), `残留放逐名单不会只给药水 ${JSON.stringify(R.only.hands)}`);
  const lg = R.only.log || {};
  A(R.only.heal.join() === 'heal' && lg.owned && lg.owned.some((x) => x.id === 'voidorb' && x.lv === 3 && x.max > 3) && 'seed' in lg && Array.isArray(lg.banned) && Array.isArray(lg.all), `只给药水时记诊断 ${JSON.stringify(lg).slice(0, 400)}`);
  R.saveLog = await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); const { DEBUG_PANEL } = await import('./src/config/game.js'); return { debug: DEBUG_PANEL, n: (Save.data.draftLog || []).length }; });
  A(!R.saveLog.debug || R.saveLog.n >= 1, `测试版诊断写进存档 ${JSON.stringify(R.saveLog)}`);

  // ---- T-080 ----
  // 5) 窄选：60 轮 choices + 跳过，最终两张里虚空最多连续两轮不出；觉醒 / 融合组也还会出
  R.setup2 = await fresh();
  const narrow = (opts) => page.evaluate(async (opts) => {
    const { Rng } = await import('./src/core/rng.js');
    const gs = window.__ES.scene.getScene('Game'), u = gs.upgrades;
    u.choiceCount = opts.count; u.unseen = {};
    Rng.seed(opts.seed || 1);
    const ids = opts.ids, streak = {}, worst = {}, seen = {};
    let special = 0, sizes = new Set(), affixMax = 0, lockOk = true;
    for (let r = 0; r < (opts.rounds || 60); r++) {
      if (opts.lockEvery && r % opts.lockEvery === 0) { const ps = u.candidates().find((c) => c.kind === 'passive'); u.tools.lock = 9; u.lock(ps); }
      let h = u.choices(3), before = [];
      if (opts.refreshEvery && r % opts.refreshEvery === 1) { before = h; u.tools.refresh = 9; h = u.refresh(); } // 刷新前那一屏玩家也看到了
      if (opts.lockEvery && r % opts.lockEvery === 0 && !h.some((c) => c.lockedCard)) lockOk = false; // 锁的那一轮就要出现
      sizes.add(h.length);
      affixMax = Math.max(affixMax, h.filter((c) => c.kind === 'affix').length);
      if (h.some((c) => c.kind === 'awaken' || c.pairs)) special++;
      for (const id of ids) {
        const on = h.concat(before).some((c) => c.kind === 'weapon' && c.id === id);
        if (on) seen[id] = (seen[id] || 0) + 1;
        streak[id] = on ? 0 : (streak[id] || 0) + 1;
        worst[id] = Math.max(worst[id] || 0, streak[id]);
      }
      if (opts.snapAt === r) {
        const { snapshot, restore } = await import('./src/systems/run-save.js');
        const snap = JSON.parse(JSON.stringify(snapshot(gs)));
        u.unseen = {};
        restore(gs, snap);
        u.choiceCount = opts.count;
      }
      u.apply({ kind: 'skip' });
    }
    return { worst, seen, special, sizes: [...sizes], affixMax, lockOk };
  }, opts);
  R.narrow = await narrow({ count: 2, ids: ['voidorb'] });
  A(R.narrow.worst.voidorb <= 2 && R.narrow.sizes.join() === '2' && R.narrow.special > 10, `窄选：虚空最多连续两轮不出、特殊卡轮换 ${JSON.stringify(R.narrow)}`);

  // 6) 刷新 + 锁定 + 续局（第 7 轮存档读档）
  R.narrowTools = await narrow({ count: 2, ids: ['voidorb'], refreshEvery: 4, lockEvery: 6, snapAt: 7, seed: 7 });
  A(R.narrowTools.worst.voidorb <= 2 && R.narrowTools.sizes.join() === '2' && R.narrowTools.lockOk, `窄选 + 刷新 / 锁定 / 续局 ${JSON.stringify(R.narrowTools)}`);

  // 7) 保底计数进快照：虚空已连续两轮没出，存档读档后第三轮一定出
  R.snapCount = await page.evaluate(async () => {
    const { snapshot, restore } = await import('./src/systems/run-save.js');
    const gs = window.__ES.scene.getScene('Game'), u = gs.upgrades;
    u.choiceCount = 2;
    u.unseen = { voidorb: 2 };
    const snap = JSON.parse(JSON.stringify(snapshot(gs)));
    u.unseen = {};
    restore(gs, snap);
    u.choiceCount = 2;
    const h = u.choices(3);
    return { saved: snap.draft.unseen, shown: h.some((c) => c.kind === 'weapon' && c.id === 'voidorb'), after: u.unseen.voidorb };
  });
  A(R.snapCount.saved.voidorb === 2 && R.snapCount.shown && R.snapCount.after === 0, `保底计数进快照 ${JSON.stringify(R.snapCount)}`);

  // 8) 多技能轮转（再学一个电 Lv1）：两个都会出现
  await page.evaluate(() => { const u = window.__ES.scene.getScene('Game').upgrades; const c = u.candidates().find((x) => x.kind === 'weapon' && x.id === 'chain'); if (c) u.apply(c); });
  R.multi = await narrow({ count: 2, ids: ['voidorb', 'chain'], seed: 3 });
  A(R.multi.seen.voidorb > 0 && R.multi.seen.chain > 0 && R.multi.worst.voidorb <= 3 && R.multi.worst.chain <= 3, `窄选多技能轮转 ${JSON.stringify(R.multi)}`);

  // 9) 普通三选一 + 词缀限一张（两个未满技能抢觉醒 / 融合组之外那一格，轮流最多等 3 轮）
  R.normal = await narrow({ count: 3, ids: ['voidorb', 'chain'], seed: 5 });
  A(R.normal.worst.voidorb <= 3 && R.normal.worst.chain <= 3 && R.normal.sizes.join() === '3' && R.normal.affixMax <= 1, `三选一保底 + 词缀限一张 ${JSON.stringify(R.normal)}`);
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
