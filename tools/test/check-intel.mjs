// 敌情（ES-INTEL-01，config/intel.js + systems/spawner.js）：
//   1) 刷怪表：七张图 × 三类。开局 90 秒和中段一波换成对应的怪，每秒总血量、总经验和原来的表一样；其余时间和原来的表一样；中段那一波是相反的一类、不撞首领
//   2) 会突进的怪（负责人 12-24：开局不能大量刷）：每张图、每一类、每日挑战用的原表，开局 20 秒没有，90 秒内同时最多 2 只、总共最多 9 只（打死立刻补也一样），精英不是突进怪
//   3) 轮换：没通关的关固定；通关以后三天三类轮一遍，同一天不变；第 1 关通关前没有
//   4) 进游戏：横幅写敌情和适合的元素；快照里有，隔天续局不变；中段那一波有提示；独立无尽、每日挑战、训练场没有
//   截图 intel-banner.png、intel-swarm / armor / rush.png（同一关第 45 秒）
// 用法（CI：tools/test/ci.sh）：node check-intel.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M05
 * @feature ES-INTEL-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends config/intel, systems/spawner, GameScene.create, HudScene.makeStageInfo, run-save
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
const start = async (data, prep = '') => {
  await page.evaluate(({ data, prep }) => {
    const g = window.__ES.scene.getScene('Game');
    if (g.weapons) g.weapons.__old = true;
    window.__ES.loop.wake();
    // eslint-disable-next-line no-eval
    if (prep) eval(prep);
    window.__ES.scene.getScenes(true).find((s) => !['Hud'].includes(s.sys.settings.key)).scene.start('Game', data);
  }, { data, prep });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && !g.weapons.__old && g.shards && window.__ES.scene.getScene('Hud')?.sys.isActive(); }, null, { timeout: 20000, polling: 100 });
  await page.evaluate(() => {
    const game = window.__ES, gs = game.scene.getScene('Game');
    game.loop.sleep();
    gs.openLevelUp = () => { gs.xp.pending = 0; }; gs.openRelic = () => { gs.relicPending = 0; }; gs.openActiveTip = () => { gs.activeTip = null; };
    gs.inputCtl.getDirection = () => ({ x: 0, y: 0 });
    let t = performance.now();
    window.__B = { gs, step(n) { for (let i = 0; i < n; i++) { t += 1000 / 30; game.scene.update(t, 1000 / 30); } } };
    window.__B.step(2);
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
    const flow = (T, t) => { // 每秒刷出的血量、经验
      const { s, rate } = at(T, t);
      let w = 0, hp = 0, xp = 0, n = 0;
      for (const [id, k, squad] of s.types) { const c = k * (squad || ENEMIES[id].group || 1); w += k; n += c; hp += c * ENEMIES[id].hp * (s.thick || 1); xp += c * ENEMIES[id].xp; }
      return { hp: (rate * hp) / w, xp: (rate * xp * (s.xpMul || 1)) / w, n: (rate * n) / w, avg: hp / n };
    };
    const bad = [], rows = [];
    for (let n = 1; n <= 7; n++) {
      const st = stageAt(n), base = JSON.stringify(st.spawn);
      for (const id of I.INTEL_IDS) {
        const x = I.applyIntel(st, id), T = x.spawn, [w0, w1] = I.waveAt(st), tag = `${n}-${id}`;
        if (x.intel !== id || JSON.stringify(st.spawn) !== base) bad.push(`${tag} 改到了原表`);
        if (T.some((s, i) => (i ? s.time <= T[i - 1].time : s.time !== 0))) bad.push(`${tag} 段的时间不连续`);
        const near = (a, b, tol = 0.02) => Math.abs(a - b) <= tol * Math.max(1e-6, Math.abs(b));
        const tough = I.INTEL[id].tough;
        for (const t of [0, 10, 19, 21, 40, 54]) { const a = flow(T, t), b = flow(st.spawn, t), warm = t < (I.INTEL[id].warm || 0), k = warm ? 1 : tough, m = warm ? 1 : I.INTEL[id].xp || 1; if (!near(a.hp, b.hp * k, 0.05) || !near(a.xp, b.xp * m, 0.05)) bad.push(`${tag} 第 ${t} 秒 血 ${a.hp.toFixed(0)}/${b.hp.toFixed(0)} 经验 ${a.xp.toFixed(1)}/${b.xp.toFixed(1)}`); }
        for (const t of [91, w0 - 1, w1 + 1, st.bosses[st.bosses.length - 1].at, 700]) { const a = at(T, t), b = at(st.spawn, t); if (a.s.types !== b.s.types || !near(a.rate, b.rate)) bad.push(`${tag} 第 ${Math.round(t)} 秒和原来的表不一样 ${a.rate.toFixed(2)}/${b.rate.toFixed(2)}`); }
        const wave = at(T, w0 + 1).s;
        if (wave.wave !== I.INTEL[id].counter || wave.wave === id) bad.push(`${tag} 中段不是相反的一类 ${wave.wave}`);
        if (st.bosses.some((b) => b.at > w0 - 55 && b.at < w1)) bad.push(`${tag} 中段那一波撞上首领 ${w0}~${w1}`);
        const o = flow(T, 45), b = flow(st.spawn, 45);
        rows.push({ stage: st.title, id, perSec: +o.n.toFixed(1), avgHp: Math.round(o.avg), base: [+b.n.toFixed(1), Math.round(b.avg)], wave: [w0, w1] });
      }
    }
    return { bad, rows };
  });
  A(R.tables.bad.length === 0, `刷怪表：${R.tables.bad.slice(0, 6).join('；')}`);
  A(R.tables.rows.every((r) => (r.id === 'armor' ? r.avgHp >= 250 : r.avgHp <= 120)), `虫潮、突袭是薄怪，重甲是厚怪 ${JSON.stringify(R.tables.rows.map((r) => [r.stage, r.id, r.avgHp]))}`);

  // ---- 3) 轮换 ----
  R.rotate = await page.evaluate(async () => {
    const I = await import('./src/config/intel.js');
    const day = (k) => `2026-12-${String(24 + k).padStart(2, '0')}`;
    return {
      first: [1, 2, 3, 4, 5, 6, 7].map((n) => I.intelFor(n, false, day(0))),
      firstLater: [1, 2, 3, 4, 5, 6, 7].map((n) => I.intelFor(n, false, day(2))),
      days: [1, 2, 7].map((n) => [0, 1, 2, 3].map((k) => I.intelFor(n, true, day(k)))),
      newYear: I.intelFor(3, true, '2027-01-01'),
      sameMap: I.intelFor(8, true, day(0)) === I.intelFor(1, true, day(0)),
    };
  });
  A(R.rotate.first[0] === null && R.rotate.first.slice(1).every(Boolean) && R.rotate.first.join() === R.rotate.firstLater.join(), `没通关的固定、第 1 关没有 ${R.rotate.first}`);
  A(R.rotate.days.every((d) => new Set(d.slice(0, 3)).size === 3 && d[3] === d[0]) && R.rotate.sameMap && R.rotate.newYear, `三天轮一遍 ${JSON.stringify(R.rotate.days)}`);

  // ---- 4) 进游戏 + 2) 突进怪 ----
  await page.evaluate(async () => {
    const { Save } = await import('./src/systems/save.js'), { Energy } = await import('./src/systems/energy.js');
    window.__S = Save; window.__E = Energy;
    window.__now = new Date(2026, 11, 24, 12).getTime();
    Energy.clock = () => window.__now;
    Save.data.unlocked = 7;
  });
  await start({ stage: 2, main: 'laser' });
  R.enter = await page.evaluate(async () => {
    const { gs, step } = window.__B, hud = window.__ES.scene.getScene('Hud'), I = await import('./src/config/intel.js');
    step(20);
    return { intel: gs.run.intel, stage: gs.stage.intel, table: gs.spawner.table === gs.stage.spawn && gs.spawner.table[0].intel, lines: hud.stageLines, fit: I.INTEL[gs.run.intel].fit.length };
  });
  await shot('intel-banner');
  A(R.enter.intel === 'swarm' && R.enter.stage === 'swarm' && R.enter.table === 'swarm', `第 2 关第一次是虫潮 ${JSON.stringify(R.enter)}`);
  A(/敌情 · 虫潮/.test(R.enter.lines[0]) && /怕 火、水、电、毒：受到的伤害 \+50%/.test(R.enter.lines[1]), `横幅 ${JSON.stringify(R.enter.lines)}`);

  // 每张图、每一类真刷 90 秒：dead = 刷出来的立刻打死（看总数），live = 都不打死（看同时几只）
  R.dash = await page.evaluate(async () => {
    const { gs } = window.__B, I = await import('./src/config/intel.js'), { stageAt } = await import('./src/config/stages.js');
    const { Rng } = await import('./src/core/rng.js');
    const sp = gs.spawner, rows = [];
    const real = gs.enemies.spawn.bind(gs.enemies);
    for (let n = 1; n <= 7; n++) {
      for (const id of [...I.INTEL_IDS, null]) { // null = 原表（每日挑战用）
        const st = stageAt(n);
        sp.table = id ? I.applyIntel(st, id).spawn : st.spawn;
        const r = { n, id: id || '原表', early: 0, total: 0, live: 0, late: 0, spawned: 0, elite: 0 };
        for (const kill of [true, false]) {
          gs.enemies.releaseAll();
          Object.assign(sp, { acc: 0, seg: null, t: 0, dashNext: 0 });
          Rng.seed(700 + n);
          let now = 0;
          const alive = [];
          gs.enemies.spawn = (typeId, x, y, ...a) => {
            const e = real(typeId, x, y, ...a);
            if (!e) return e;
            if (kill) r.spawned++;
            if (I.isDasher(typeId)) { if (now < I.DASH.from) r.early++; if (kill && now < I.OPEN) r.total++; if (!kill) alive.push(e); }
            return e;
          };
          for (let f = 0; f < 30 * 90; f++) {
            now = f / 30;
            sp.update(1 / 30, now);
            if (kill || gs.enemies.count > 200) for (const e of [...gs.enemies.list]) if (kill || !I.isDasher(e.typeId)) gs.enemies.release(e);
            r.live = Math.max(r.live, alive.length);
            if (kill && now > 60 && f % 15 === 0 && I.isDasher(sp.draw(sp.seg, true))) r.elite++;
          }
        }
        rows.push(r);
      }
    }
    gs.enemies.spawn = real;
    gs.enemies.releaseAll();
    return rows;
  });
  A(R.dash.every((r) => r.early === 0 && r.live <= 1 && r.total <= 6 && r.elite === 0), `开局突进怪：30 秒内 0、同时 ≤1、总共 ≤6、精英不是 ${JSON.stringify(R.dash.filter((r) => r.early || r.live > 1 || r.total > 6 || r.elite))}`);
  A(R.dash.filter((r) => r.id === 'rush').every((r) => r.total >= 3) && R.dash.filter((r) => ['swarm', 'armor'].includes(r.id)).every((r) => r.total === 0), `突袭有几只会突进的，虫潮、重甲没有 ${JSON.stringify(R.dash.map((r) => [r.n, r.id, r.total]))}`);

  R.rushMix = await page.evaluate(async () => { // 突袭开局慢怪占几成
    const { gs } = window.__B, I = await import('./src/config/intel.js'), { stageAt } = await import('./src/config/stages.js');
    const sp = gs.spawner, seg = I.applyIntel(stageAt(4), 'rush').spawn.find((s) => s.intel === 'rush');
    sp.t = 5; let slow = 0; for (let i = 0; i < 400; i++) if (sp.draw(seg) === 'slime') slow++; return slow / 400;
  });

  // 怕的元素 ×1.5（怪自己的抗性不算）；精英、平常的怪、对象池复用的都不带。重甲：加厚、放大、一字排开
  R.fear = await page.evaluate(async () => {
    const { gs } = window.__B, I = await import('./src/config/intel.js'), { stageAt } = await import('./src/config/stages.js'), { ENEMIES } = await import('./src/config/enemies.js');
    const sp = gs.spawner, c = gs.combat, p = gs.player, bias = c.elementBias, r = {};
    c.elementBias = null;
    const hit = (e, el) => { e.maxHp = e.hp = 1e6; e.poison = 0; c.damage(e, 100, { fx: el, small: true }); return Math.round(1e6 - e.hp); };
    const fill = (id, t, n) => { gs.enemies.releaseAll(); sp.table = I.applyIntel(stageAt(2), id).spawn; sp.t = t; for (let i = 0; i < n; i++) sp.spawnFrom(sp.segmentAt(t).seg, 1); return gs.enemies.list.filter((e) => !e.dead); };
    const swarm = fill('swarm', 30, 14), leech = swarm.find((e) => e.typeId === 'leech'), slime = swarm.find((e) => e.typeId === 'slime');
    r.swarm = [hit(leech, 'water'), hit(leech, 'thunder'), hit(slime, 'fire'), hit(slime, 'ice'), hit(slime, 'light')];
    const armor = fill('armor', 45, 1);
    r.armor = armor.map((e) => [Math.round(e.x - p.x), Math.round(e.y - p.y), +(e.maxHp / ENEMIES[e.typeId].hp).toFixed(2), +(e.radius / ENEMIES[e.typeId].radius).toFixed(2)]);
    r.armorHit = [hit(armor[0], 'light'), hit(armor[0], 'void')];
    r.warm = ['armor', 'rush'].map((id) => { // 前 20 秒是平常的小怪，也怕（对象池会复用，刷一次量一次）
      const e = fill(id, 5, 24).find((x) => x.typeId === 'slime');
      return [e.typeId, e.sizeMul, hit(e, 'light'), hit(e, 'ice'), hit(e, 'fire')];
    });
    // 开局场上满 CROWD 只先不来（突袭是 40），少了再来；90 秒以后、原来的刷怪表不管
    const cap = (id) => I.INTEL[id].crowd || I.CROWD;
    const wave = (id, t, have) => { gs.enemies.releaseAll(); sp.table = id ? I.applyIntel(stageAt(2), id).spawn : stageAt(2).spawn; for (let i = 0; i < have; i++) gs.enemies.spawn('slime', p.x + 500, p.y + 300, 1); sp.acc = 3; sp.seg = null; sp.update(1 / 30, t); return gs.enemies.count - have; };
    r.crowd = [...I.INTEL_IDS.flatMap((id) => [wave(id, 10, cap(id)), wave(id, 40, cap(id))]), ...I.INTEL_IDS.flatMap((id) => [wave(id, 40, cap(id) - 1) > 0, wave(id, 100, I.CROWD) > 0]), wave(null, 40, I.CROWD) > 0];
    gs.enemies.releaseAll();
    const plain = gs.enemies.spawn('leech', p.x + 200, p.y, 1), elite = gs.bosses.makeElite('leech', { x: p.x - 200, y: p.y }, []);
    r.plain = [hit(plain, 'water'), hit(elite, 'water')];
    gs.enemies.releaseAll();
    c.elementBias = bias;
    return r;
  });
  const F = R.fear, gap = F.armor.length === 3 && [Math.abs(F.armor[1][0] - F.armor[0][0]) + Math.abs(F.armor[1][1] - F.armor[0][1]), Math.abs(F.armor[2][0] - F.armor[1][0]) + Math.abs(F.armor[2][1] - F.armor[1][1])];
  A(F.swarm.join() === '150,195,150,100,100', `虫潮怕火水电毒：水蛭抗水也算 1 ×1.5、电 1.3 ×1.5 ${JSON.stringify(F.swarm)}`);
  A(JSON.stringify(F.warm.map((w) => w.slice(1))) === '[[1,150,100,100],[1,100,150,100]]', `重甲、突袭前 20 秒是平常的小怪，也怕 ${JSON.stringify(F.warm)}`);
  A(R.rushMix > 0.35 && R.rushMix < 0.65, `突袭开局掺一半左右的慢怪 ${R.rushMix}`);
  A(F.crowd.slice(0, 6).every((n) => n === 0) && F.crowd.slice(6).every(Boolean), `开局场上满了先不来、90 秒后照旧 ${JSON.stringify(F.crowd)}`);
  A(F.plain.join() === '50,50', `平常的怪、精英照旧 ${JSON.stringify(F.plain)}`);
  A(F.armorHit.join() === '150,150' && gap && gap.join() === '70,70' && F.armor.every((e) => e[2] === 1.6 && e[3] === 1.18), `重甲怕光暗、加厚 1.6、一字排开隔 70 ${JSON.stringify(F.armor)}`);

  // 快照、隔天续局、旧快照
  R.snap = await page.evaluate(async () => {
    const { gs } = window.__B, { snapshot } = await import('./src/systems/run-save.js');
    return JSON.parse(JSON.stringify(snapshot(gs)));
  });
  A(R.snap.run.intel === 'swarm', '快照里有敌情');
  const snap = R.snap;
  R.snap = snap.run.intel;
  await page.evaluate(() => { window.__S.record(2, { time: 480, kills: 1, cleared: true, stars: 1 }); window.__now += 864e5; });
  const w0 = R.tables.rows.find((r) => r.stage === '潮渊沼泽').wave[0];
  await start({ resume: { ...snap, run: { ...snap.run, time: w0 - 1 } } });
  R.resume = await page.evaluate(() => {
    const { gs, step } = window.__B, hud = window.__ES.scene.getScene('Hud'), said = [];
    const show = hud.showDiscovery.bind(hud);
    hud.showDiscovery = (t) => { said.push(t); show(t); };
    gs.player.takeDamage = () => {};
    const r = { intel: gs.run.intel, table: gs.spawner.table[0].intel };
    step(150);
    return { ...r, t: +gs.run.time.toFixed(2), seg: gs.spawner.seg.wave, said };
  });
  A(R.resume.intel === 'swarm' && R.resume.table === 'swarm', `隔天续局不变 ${JSON.stringify(R.resume)}`);
  A(R.resume.seg === 'armor' && R.resume.said.some((t) => /重甲来了/.test(t)), `中段那一波有提示 ${JSON.stringify(R.resume)}`);
  const old = JSON.parse(JSON.stringify(snap));
  delete old.run.intel;
  await start({ resume: old });
  R.old = await page.evaluate(() => { const { gs } = window.__B; return [gs.run.intel ?? null, gs.spawner.table[0].intel ?? null]; });
  A(R.old.join() === ',', `旧快照照原来的表 ${R.old}`);

  // 其他模式没有
  R.modes = {};
  for (const [k, d] of [['solo', { endless: 'solo', main: 'laser' }], ['daily', { daily: '2026-12-25', stage: 1, main: 'laser' }], ['trial', { stage: 4, main: 'laser', trial: true }]]) {
    await start(d);
    R.modes[k] = await page.evaluate(() => { const { gs } = window.__B; return [gs.run.intel ?? null, gs.spawner.table.some((s) => s.intel), window.__ES.scene.getScene('Hud').stageLines?.[0] || '']; });
    A(R.modes[k][0] === null && R.modes[k][1] === false && !/敌情/.test(R.modes[k][2]), `${k} 没有敌情 ${JSON.stringify(R.modes[k])}`);
  }

  // 同一关三类开局各打 45 秒的画面（通关过的第 4 关，换日期取到三类）
  R.shots = {};
  await page.evaluate(() => { window.__S.record(4, { time: 600, kills: 1, cleared: true, stars: 1 }); });
  for (let k = 0; k < 3; k++) {
    await page.evaluate((k) => { window.__now = new Date(2026, 11, 26 + k, 12).getTime(); }, k);
    await start({ stage: 4, main: 'laser' });
    const id = await page.evaluate(() => {
      const { gs, step } = window.__B;
      gs.player.takeDamage = () => {};
      step(30 * 45);
      return gs.run.intel;
    });
    await shot(`intel-${id}`);
    R.shots[id] = await page.evaluate(() => { const { gs } = window.__B; const c = {}; for (const e of gs.enemies.list) c[e.typeId] = (c[e.typeId] || 0) + 1; return { on: c, kills: gs.run.kills, lv: gs.run.level }; });
  }
  A(Object.keys(R.shots).length === 3, `三类都拍到 ${Object.keys(R.shots)}`);
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); }
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
