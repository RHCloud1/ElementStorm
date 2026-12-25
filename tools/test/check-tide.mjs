// 怪潮（ES-WAVE-01，config/intel.js applyTide）+ 连杀提示（ES-STREAK-01，HudScene.makeStreak）：
//   1) 刷怪表：每张图 × 三类敌情，怪潮在关底前 75～45 秒，段与段接得上，这一段每秒总血量 ×1.4、总经验 ×1.4、单只 ×0.45，没有会突进的怪；
//      前后和没有怪潮时一样；不撞上别的首领
//   2) 进游戏：主线有，第 1 关第一次通关前没有，无尽 / 每日 / 训练场没有；到点弹「怪潮来了」，场上不超过上限，怪不带「怕」
//   3) 连杀：20 个以下不显示，到档换颜色，断了淡出
//   截图 tide.png、tide-fight-2.png、tide-fight-5.png、streak.png
// 用法（CI：tools/test/ci.sh）：node check-tide.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M05
 * @feature ES-WAVE-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends config/intel, systems/spawner, scenes/HudScene
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [], R = {};
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };

// 开一局，接管时钟：window.__B.step(n) 走 n 帧（1/30 秒）
const start = async (data) => {
  await page.evaluate((data) => {
    const g = window.__ES.scene.getScene('Game');
    if (g.weapons) g.weapons.__old = true;
    window.__ES.loop.wake();
    window.__ES.scene.getScenes(true).find((s) => s.sys.settings.key !== 'Hud').scene.start('Game', data);
  }, data);
  if (data.training) { // 训练场一进来先开技能面板、战斗停着：关掉面板再接着
    await page.waitForFunction(() => window.__ES.scene.getScene('Debug')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
    await page.evaluate(() => { window.__ES.scene.stop('Debug'); window.__ES.scene.resume('Game'); });
  }
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && !g.weapons.__old && g.shards && window.__ES.scene.getScene('Hud')?.sys.isActive(); }, null, { timeout: 20000, polling: 100 });
  return page.evaluate(() => {
    const game = window.__ES, gs = game.scene.getScene('Game');
    game.loop.sleep();
    gs.openLevelUp = () => { gs.xp.pending = 0; }; gs.openRelic = () => { gs.relicPending = 0; }; gs.openActiveTip = () => { gs.activeTip = null; };
    gs.openEncounter = () => { gs.encounters.pending = null; };
    gs.inputCtl.getDirection = () => ({ x: 0, y: 0 });
    gs.player.takeDamage = () => {};
    let t = performance.now();
    window.__B = { gs, hud: game.scene.getScene('Hud'), step(n) { for (let i = 0; i < n; i++) { t += 1000 / 30; game.scene.update(t, 1000 / 30); } } };
    window.__B.step(2);
    return { tide: gs.stage.tide || null, intel: gs.run.intel || null };
  });
};
const shot = async (name) => {
  await page.evaluate(() => { const r = window.__ES.renderer; r.preRender(); window.__ES.scene.render(r); r.postRender(); });
  await page.screenshot({ path: `${out}/${name}.png` });
};

try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 30000, polling: 100 });

  // ---- 1) 刷怪表 ----
  R.tables = await page.evaluate(async () => {
    const I = await import('./src/config/intel.js'), { stageAt } = await import('./src/config/stages.js'), { ENEMIES } = await import('./src/config/enemies.js');
    const at = (T, t) => {
      let i = 0;
      while (i + 1 < T.length && T[i + 1].time <= t) i++;
      const s = T[i], span = s.span || (T[i + 1] ? T[i + 1].time - s.time : 300);
      return { s, rate: s.rate + (s.rateEnd - s.rate) * Math.min(1, (t - s.time) / span) };
    };
    const flow = (T, t) => {
      const { s, rate } = at(T, t);
      let w = 0, hp = 0, xp = 0, n = 0;
      for (const [id, k, squad] of s.types) { const c = k * (squad || ENEMIES[id].group || 1); w += k; n += c; hp += c * ENEMIES[id].hp * (s.thick || 1); xp += c * ENEMIES[id].xp; }
      return { hp: (rate * hp) / w, xp: (rate * xp * (s.xpMul || 1)) / w, n: (rate * n) / w };
    };
    const near = (a, b, tol = 0.03) => Math.abs(a - b) <= tol * Math.max(1e-6, Math.abs(b)), bad = [], rows = [];
    for (let n = 1; n <= 9; n++) for (const id of I.INTEL_IDS) {
      const x = I.applyIntel(stageAt(n), id), before = JSON.stringify(x), y = I.applyTide(x), [a, b] = y.tide, tag = `${n}-${id}`, last = x.bosses[x.bosses.length - 1].at;
      if (JSON.stringify(x) !== before) bad.push(`${tag} 改到了原表`);
      if (a !== last - 75 || b !== last - 45) bad.push(`${tag} 时间 ${a}~${b} 关底 ${last}`);
      if (x.bosses.some((q) => q.at > a - 20 && q.at < b + 20)) bad.push(`${tag} 撞上首领`);
      if (y.spawn.some((s, i) => (i ? s.time <= y.spawn[i - 1].time : s.time !== 0))) bad.push(`${tag} 段的时间不连续`);
      for (const t of [1, 40, 91, 150, a - 1, b + 1, last, last + 200]) { const p = flow(x.spawn, t), q = flow(y.spawn, t); if (!near(p.hp, q.hp) || !near(p.n, q.n) || !near(p.xp, q.xp) || at(x.spawn, t).s.fears !== at(y.spawn, t).s.fears) bad.push(`${tag} 第 ${Math.round(t)} 秒变了`); }
      const waves = (T) => T.filter((s) => s.wave).map((s) => s.wave);
      if (waves(y.spawn).join() !== [...waves(x.spawn), 'tide'].join()) bad.push(`${tag} 波次提示 ${waves(x.spawn)} → ${waves(y.spawn)}`);
      for (const t of [a + 1, a + 15, b - 1]) { const p = flow(x.spawn, t), q = flow(y.spawn, t); if (!near(q.hp, p.hp * I.TIDE.hp, 0.08) || !near(q.xp, p.xp * I.TIDE.xp, 0.12)) bad.push(`${tag} 第 ${Math.round(t)} 秒血 ×${(q.hp / p.hp).toFixed(2)} 经验 ×${(q.xp / p.xp).toFixed(2)}`); }
      for (const s of y.spawn.filter((s) => s.crowd)) if (s.types.some(([k]) => I.isDasher(k)) || s.thick !== I.TIDE.thin || s.fears || s.intel) bad.push(`${tag} 怪潮里的怪不对`);
      if (id === 'swarm') rows.push([x.title, `${a}~${b}`, `每秒 ${flow(x.spawn, a + 15).n.toFixed(1)} → ${flow(y.spawn, a + 15).n.toFixed(1)} 只`]);
    }
    return { bad, rows };
  });
  A(R.tables.bad.length === 0, `刷怪表：${R.tables.bad.slice(0, 6).join('；')}`);

  // ---- 2) 进游戏 ----
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); window.__S = Save; Save.data.unlocked = 7; });
  R.first = await start({ stage: 1, main: 'laser' });
  A(!R.first.tide, '第 1 关第一次通关前没有怪潮');
  await page.evaluate(() => { window.__S.data.best = { 1: { cleared: true, time: 300, kills: 9 }, 2: { cleared: true, time: 360, kills: 9 } }; });
  for (const [k, d] of [['solo', { endless: 'solo', main: 'laser' }], ['daily', { daily: '2026-12-25', stage: 1, main: 'laser' }], ['trial', { stage: 2, main: 'laser', training: true }]]) {
    R[k] = await start(d);
    A(!R[k].tide, `${k} 没有怪潮`);
  }
  R.main = await start({ stage: 2, main: 'laser' });
  A(R.main.tide && R.main.tide[0] === 285, `主线有怪潮 ${JSON.stringify(R.main)}`);
  R.run = await page.evaluate(async () => {
    const { gs, hud, step } = window.__B, I = await import('./src/config/intel.js');
    const said = [], show = hud.showDiscovery.bind(hud);
    hud.showDiscovery = (t) => { said.push(t); show(t); };
    gs.bosses.update = () => {};
    gs.weapons.owned.forEach((w) => { w.update = () => {}; }); // 谁也不打，看最多堆到几只
    gs.run.time = gs.stage.tide[0] - 1;
    gs.spawner.seg = null;
    gs.enemies.releaseAll();
    if (hud.banner) { hud.tweens.killTweensOf(hud.banner); hud.banner.destroy(); hud.banner = null; } // 开局横幅别挡着截图
    let peak = 0, dash = 0, fears = 0, n0 = 0;
    while (gs.run.time < gs.stage.tide[1] - 0.1) {
      step(1);
      const i = Math.round((gs.run.time - gs.stage.tide[0] + 1) * 30);
      if (i === 60) n0 = gs.enemies.count;
      peak = Math.max(peak, gs.enemies.count);
      if (gs.run.time > gs.stage.tide[0] + 1 && gs.run.time < gs.stage.tide[1]) for (const e of gs.enemies.list) { if (I.isDasher(e.typeId)) dash++; if (e.fears) fears++; }
      if (i === 30 * 9) window.__mid = gs.enemies.count;
    }
    return { said, crowd: I.TIDE.crowd, peak, dash, fears, n0, mid: window.__mid, t: gs.run.time, seen: gs.enemies.list.filter((e) => !e.dead && Math.abs(e.x - gs.player.x) < 380 && Math.abs(e.y - gs.player.y) < 660).length, dist: gs.enemies.list.map((e) => Math.round(Math.hypot(e.x - gs.player.x, e.y - gs.player.y))).sort((a, b) => a - b).filter((_, k) => k % 20 === 0) };
  });
  A(R.run.said.filter((s) => /^怪潮来了/.test(s)).length === 1, `弹一次怪潮提示 ${JSON.stringify(R.run.said)}`);
  A(R.run.peak >= 120 && R.run.peak <= R.run.crowd + 8 && !R.run.dash && !R.run.fears, `场上数量、怪种 ${JSON.stringify(R.run)}`);
  await shot('tide');

  // 带着三个 5 级技能边打边绕圈：怪要散得开，看得出是一大片（cells = 场上的怪占了几个 40 像素的格子）
  R.fight = [];
  for (const [n, main, more] of [[2, 'flame', ['nova', 'chain']], [5, 'laser', ['orbit', 'guard']]]) {
    await start({ stage: n, main });
    R.fight.push(await page.evaluate(async ({ more, n }) => {
      const { gs, hud, step } = window.__B, r = { stage: n };
      if (hud.banner) { hud.tweens.killTweensOf(hud.banner); hud.banner.destroy(); hud.banner = null; }
      gs.bosses.update = () => {};
      for (const id of more) gs.weapons.add(id);
      for (const w of gs.weapons.owned.values()) w.level = 5;
      let a = 0;
      gs.inputCtl.getDirection = () => ({ x: Math.cos(a), y: Math.sin(a) });
      gs.run.time = gs.stage.tide[0] - 20;
      gs.spawner.seg = null;
      gs.enemies.releaseAll();
      const look = () => {
        const p = gs.player, L = gs.enemies.list.filter((e) => !e.dead), on = L.filter((e) => Math.abs(e.x - p.x) < 380 && Math.abs(e.y - p.y) < 660);
        return { alive: L.length, seen: on.length, cells: new Set(on.map((e) => `${Math.floor(e.x / 40)},${Math.floor(e.y / 40)}`)).size };
      };
      const go = (s) => { const k = gs.run.kills; for (let i = 0; i < s * 30; i++) { a += 0.012; step(1); } return { ...look(), perSec: +((gs.run.kills - k) / s).toFixed(1) }; };
      r.before = go(19);
      r.at8 = go(9);
      r.at20 = go(12);
      return r;
    }, { more, n }));
    await shot(`tide-fight-${n}`);
  }

  // ---- 3) 连杀 ----
  R.streak = await page.evaluate(() => {
    const { gs, hud, step } = window.__B, r = {}, kill = (n) => { for (let i = 0; i < n; i++) gs.bus.kill({ typeId: 'slime', serial: 1e6 + Math.floor(gs.bus.time * 1000) * 1000 + i }, null); };
    gs.spawner.update = () => {};
    gs.enemies.releaseAll();
    step(60);
    const look = () => [hud.streak.alpha, hud.streakNum.text, hud.streakNum.style.color];
    gs.bus.chain = 0; kill(19); step(1); r.few = look();
    kill(1); step(1); r.show = look();
    kill(80); step(1); r.hundred = [...look(), hud.streakNum.scale > 1.3];
    step(30); r.keep = look();
    step(12); r.fading = hud.streak.alpha;
    step(30); r.gone = hud.streak.alpha;
    kill(25); step(1); r.again = look();
    return r;
  });
  const S = R.streak;
  A(S.few[0] === 0 && S.show[0] === 1 && S.show[1] === '20' && S.hundred[1] === '100' && S.hundred[2] !== S.show[2] && S.hundred[3], `连杀显示 ${JSON.stringify(S)}`);
  A(S.keep[0] === 1 && S.fading < 1 && S.gone === 0 && S.again[0] === 1 && S.again[1] === '25' && S.again[2] === S.show[2], `断了淡出、重新数 ${JSON.stringify(S)}`);
  await page.evaluate(() => { const { gs, hud, step } = window.__B; for (let i = 0; i < 640; i++) gs.bus.kill({ typeId: 'slime', serial: 9e8 + i }, null); step(12); });
  await shot('streak');
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); }
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
