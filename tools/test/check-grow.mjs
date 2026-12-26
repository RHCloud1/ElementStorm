// 成品成长（T-116 / T-117 试验，config/growth.js）：
//   off     没打开：没有成长卡；打开但一次没长：每个数和配方原来的一样
//   cards   五种成品各出两边两张，抽到一张另一边一定也在；长满三次就没有了；不占格、材料不回来；别的融合没有
//   save    八种选法都能存、能读回来，数一样；重开一局什么都不带
//   火风 / 光电 / 冰暗 / 毒水 / 光暗   两端各长三次以后真的不一样，混着选 = 两边都有
// 用法（CI：tools/test/ci.sh）：node check-grow.mjs [url] [outDir] → 打印 JSON（errors 为空即通过），截图 grow-*.png。
/**
 * @module M03
 * @feature ES-GROW-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends config/growth.js, weapons/weapon-base.js（growWith）, systems/upgrades.js（growChoices）, systems/run-save.js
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
// 开一局（停住，只靠 T.go 推进）；trials = 打开哪些试验
const start = async (trials, main = 'guard') => {
  await page.evaluate(async ({ trials, main }) => {
    const { Save } = await import('./src/systems/save.js');
    Save.data.trials = trials;
    const sc = window.__ES.scene, g = sc.getScene('Game');
    g.__old = g.run;
    for (const k of ['Hud', 'Pause', 'LevelUp', 'ActiveTip']) if (sc.isActive(k) || sc.isPaused(k)) sc.stop(k);
    if (sc.isActive('Game') || sc.isPaused('Game')) g.scene.start('Game', { stage: 3, main }); else sc.getScenes(true)[0].scene.start('Game', { stage: 3, main });
  }, { trials, main });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.run && g.run !== g.__old && g.weapons && g.run.time > 0.05; }, null, { timeout: 60000, polling: 30 });
  await page.evaluate(async () => {
    const g = window.__ES.scene.getScene('Game'), p = g.player;
    const { PAIRS, pairByKey } = await import('./src/config/fusions.js'), { GROWTHS } = await import('./src/config/growth.js'), save = await import('./src/systems/run-save.js');
    g.scene.pause();
    g.spawner.update = () => {}; g.bosses.update = () => {}; g.bosses.schedule = null; g.openLevelUp = () => {}; g.openRelic = () => {}; g.pickups.update = () => {}; if (g.encounters) g.encounters.update = () => {};
    p.stats.maxHp = p.hp = 1e7; p.takeDamage = () => {};
    const T = (window.T = {
      g, p, u: g.upgrades, w: g.weapons, PAIRS, GROWTHS, save, ids: { fire: 'flame', wind: 'tornado', light: 'laser', thunder: 'chain', ice: 'orbit', void: 'voidorb', poison: 'trail', water: 'nova', earth: 'guard' },
      go: (s) => { for (let i = 0; i < Math.round(s * 60); i++) { g.snapT = 1e9; g.step(0, 1000 / 60); } },
      mob: (x, y, o = {}) => { const e = g.enemies.spawn(o.type || 'slime', p.x + x, p.y + y, 1e6); e.speed = 0; e.kbResist = 1; if (o.elite) e.elite = true; return e; },
      clear: () => g.enemies.releaseAll(),
      // 只留这一件成品，长成 seq
      make: (key, seq = []) => {
        const w = g.weapons, pair = pairByKey(key);
        T.clear();
        for (const inst of w.owned.values()) inst.destroy();
        w.owned.clear(); w.consumed.clear(); if (w.kept) { w.kept.destroy(); w.kept = null; }
        for (const el of pair.els) { w.add(T.ids[el]); w.owned.get(T.ids[el]).level = 5; }
        const host = T.ids[pair.els.find((el) => T.ids[el] === pair.host)], mat = T.ids[pair.els.find((el) => T.ids[el] !== pair.host)];
        w.fuse(host, mat, pair);
        const inst = [...w.owned.values()].find((x) => x.fusion === pair);
        if (w.kept) { w.kept.destroy(); w.kept = null; }
        for (const el of seq) inst.growWith(el);
        return inst;
      },
      sides: (key) => GROWTHS[key].map((x) => x.el),
      mods: (inst) => Object.fromEntries([...new Set(Object.values(GROWTHS).flat().flatMap((x) => Object.keys(x.mods)))].map((k) => [k, +(+inst.mod(k, 0)).toFixed(4)])),
    });
  });
};

try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 60000 });
  await page.evaluate(async () => { const { Energy } = await import('./src/systems/energy.js'); Energy.canStart = () => true; });

  // ---- 关着 ----
  await start([]);
  R.off = await page.evaluate(() => Object.keys(window.T.GROWTHS).map((k) => { const i = window.T.make(k); return { k, mods: window.T.mods(i), cards: window.T.u.candidates().filter((c) => c.kind === 'grow').length }; }));
  A(R.off.length === 5 && R.off.every((x) => x.cards === 0), '没打开就没有成长卡');

  // ---- 卡 ----
  await start(['grow']);
  R.cards = await page.evaluate(() => {
    const { T } = window, { u, w } = T, o = { same: [], per: [] };
    for (const key of Object.keys(T.GROWTHS)) {
      const inst = T.make(key); o.same.push(T.mods(inst));
      const slots = u.activeSlots(), used = u.usedSlots(), all = u.candidates().filter((c) => c.kind === 'grow');
      let both = 0, shown = 0;
      for (let i = 0; i < 40; i++) { const h = u.choices(3).filter((c) => c.kind === 'grow'); if (h.length) shown++; if (h.length === 2 && h[0].el !== h[1].el) both++; }
      const r = { key, n: all.map((c) => c.el).join(), shown, both, left: [] };
      for (let i = 0; i < 4; i++) { const c = u.candidates().filter((x) => x.kind === 'grow')[i % 2]; if (!c) { r.left.push('none'); continue; } r.left.push(u.apply(c) !== false ? 3 - inst.grown.length : 'no'); }
      r.late = inst.growWith(T.sides(key)[0]);
      r.slots = u.activeSlots() === slots && u.usedSlots() === used; r.mats = [...w.consumed].length; r.back = u.candidates().some((c) => c.kind === 'weapon' && c.isNew && T.sides(key).some((el) => T.ids[el] === c.id));
      o.per.push(r);
    }
    T.make('ice+wind'); o.other = u.candidates().filter((c) => c.kind === 'grow').length;
    return o;
  });
  A(JSON.stringify(R.cards.same) === JSON.stringify(R.off.map((x) => x.mods)), `一次没长 = 和原来一样 ${JSON.stringify([R.cards.same, R.off.map((x) => x.mods)])}`);
  for (const c of R.cards.per) A(c.n.split(',').length === 2 && c.shown > 0 && c.both === c.shown && c.left.join() === '2,1,0,none' && !c.late && c.slots && !c.back, `${c.key}：两边一起出、三次为止、不占格、材料不回来 ${JSON.stringify(c)}`);
  A(R.cards.other === 0, '别的融合没有成长卡');
  // 卡面
  await page.evaluate(() => { const { T } = window; T.make('fire+wind', ['wind']); const real = T.u.choices.bind(T.u); T.u.choices = () => { T.u.choices = real; const g = T.u.candidates().filter((c) => c.kind === 'grow'); return [...g, T.u.candidates().find((c) => c.kind === 'passive')]; }; T.g.xp.pending = 1; delete T.g.openLevelUp; T.g.scene.resume(); T.g.openLevelUp(); });
  await page.waitForFunction(() => { const s = window.__ES.scene.getScene('LevelUp'); return s && s.sys.isActive() && s.cardLayer && s.cardLayer.length; }, null, { timeout: 15000, polling: 50 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/grow-cards.png` });
  R.face = await page.evaluate(() => { const s = window.__ES.scene.getScene('LevelUp'); const v = s.choices.slice(0, 2).map((c) => { const x = s.viewOf(c); return [x.name, x.tag, x.hint].join('|'); }); const c = s.choices[0]; s.onPick(c); return { v, grown: [...window.T.w.owned.values()].find((i) => i.fusion).grown }; });
  A(/火焰旋风 · 余焰\|成长 2\/3\|偏火/.test(R.face.v[0]) && R.face.grown.join() === 'wind,fire', `卡面和选中 ${JSON.stringify(R.face)}`);

  // ---- 存读 ----
  await start(['grow']);
  R.save = await page.evaluate(() => {
    const { T } = window, bad = [], N = [0, 1, 2, 3, 4, 5, 6, 7];
    for (const key of Object.keys(T.GROWTHS)) for (const n of N) {
      const s = T.sides(key), seq = [s[n & 1], s[(n >> 1) & 1], s[(n >> 2) & 1]], inst = T.make(key, seq), before = JSON.stringify(inst.growMods);
      const snap = JSON.parse(JSON.stringify(T.save.snapshot(T.g))), warn = [];
      T.save.rebuildWeapons(T.g, snap.weapons, warn);
      const back = [...T.w.owned.values()].find((x) => x.fusion);
      if (!back || back === inst || back.grown.join() !== seq.join() || JSON.stringify(back.growMods) !== before || warn.length) bad.push([key, seq, back && back.grown, warn]);
    }
    return { bad, trials: T.g.run.trials };
  });
  A(!R.save.bad.length && R.save.trials.join() === 'grow', `五种 × 八种选法都读得回来 ${JSON.stringify(R.save)}`);
  await start(['grow']);
  R.fresh = await page.evaluate(() => ({ grown: [...window.T.w.owned.values()].flatMap((i) => i.grown).length, zero: window.T.make('fire+wind').grown.length }));
  A(R.fresh.grown === 0 && R.fresh.zero === 0, `重开一局什么都不带 ${JSON.stringify(R.fresh)}`);

  // ---- 两端真的不一样 ----
  R.fx = await page.evaluate(() => {
    const { T } = window, { p, g } = T, o = {};
    const three = (key, f) => { const [a, b] = T.sides(key); return { none: f([]), a: f([a, a, a]), b: f([b, b, b]), mix: f([a, b, a]) }; };
    const r1 = (x) => +x.toFixed(2);
    // 火风：地火烧多久、旋风走多远
    o['fire+wind'] = three('fire+wind', (seq) => {
      const w = T.make('fire+wind', seq); T.mob(400, 0); let far = 0, life = 0, n = 0;
      for (let i = 0; i < 360; i++) { T.go(1 / 60); w.pool.forEachActive((t) => { far = Math.max(far, Math.hypot(t.cx - p.x, t.cy - p.y)); }); if (w.fires) { let k = 0; w.fires.forEachActive((f) => { life = Math.max(life, f.life); k++; }); n = Math.max(n, k); } }
      return { far: Math.round(far), life: r1(life), fires: n };
    });
    // 光电：主光束换小怪留多少专注；分束换精英留多少
    o['light+thunder'] = three('light+thunder', (seq) => {
      const w = T.make('light+thunder', seq), a = T.mob(120, 0), b = T.mob(150, 60), e = T.mob(160, -60, { elite: true }), m = w.beams[0], s = w.beams[1], keep = (x, t) => { x.focusT = 10; w.lock(x, null); w.lock(x, t); const f = x.focusT; w.lock(x, null); return r1(f); };
      w.time = 5; const r = {}; m.target = a; r.main = keep(m, b); s.target = a; r.side = keep(s, b); s.target = a; r.elite = keep(s, e);
      s.target = a; s.focusT = 10; w.lock(s, null); w.time += 1.5; w.lock(s, e); r.late = r1(s.focusT); return r;
    });
    // 冰暗：散掉以后还吸多久；靠里的吸力；吸弹范围不变
    o['ice+void'] = three('ice+void', (seq) => {
      const w = T.make('ice+void', seq); w.timer = 99; w.time = 10; const b = { x: p.x + 200, y: p.y };
      const shoot = (dx) => { const s = g.behaviors.shots.find((q) => q.life <= 0); Object.assign(s, { x: b.x + dx, y: b.y, vx: 0, vy: 0, life: 9, damage: 1, radius: 5 }); return s; };
      w.shatter(b, 10); let t = 0; for (let i = 0; i < 40; i++) { const s = shoot(100); w.updateFrostHole(0); const ate = s.life <= 0; s.life = 0.001; if (!ate) break; t += 0.05; w.time += 0.05; }
      w.chillSpots = w.mod('absorbAfter', 0) ? [{ ...b, until: w.time + 1 }] : []; const R = w.mod('absorbR', 390) * p.stats.areaMul, near = shoot(R - 5), far = shoot(R + 5); w.updateFrostHole(0); const edge = [near.life <= 0, far.life <= 0]; near.life = far.life = 0.001;
      return { after: r1(t), R, edge: edge.join(), pull: r1(w.hole.force({ def: {}, elite: true }, 0) || 0) };
    });
    // 毒水：潭留多久、毒浪冲多远
    o['poison+water'] = three('poison+water', (seq) => {
      const w = T.make('poison+water', seq); w.timer = 99; T.go(1 / 60);
      w.tidePools.push({ x: p.x + 9000, y: p.y, a: 0, start: w.time, id: 1e9, r: 40, spent: 0 }); let life = 0; for (let i = 0; i < 600 && w.tidePools.length; i++) { w.timer = 99; T.go(1 / 60); life += 1 / 60; }
      w.tideJets.push({ ox: p.x, oy: p.y, a: 0, start: w.time, u: 0, x: p.x, y: p.y, width: 28 }); let far = 0, t = 0; for (let i = 0; i < 300 && w.tideJets.length; i++) { w.timer = 99; T.go(1 / 60); if (w.tideJets[0]) { far = Math.max(far, w.tideJets[0].x - w.tideJets[0].ox); t += 1 / 60; } }
      return { life: r1(life), far: Math.round(far), t: r1(t) };
    });
    // 光暗：照久了能到几倍；边上的怪一秒被拉多少
    o['light+void'] = three('light+void', (seq) => {
      const w = T.make('light+void', seq), t = T.mob(200, 0), side = T.mob(120, 100), wide = T.mob(100, 100 + 40); T.go(0.05); const y0 = side.y, z0 = wide.y; T.go(0.3); const pull = y0 - side.y, pw = z0 - wide.y; T.go(14);
      return { ramp: r1(Math.max(...w.beams.map((b) => b.ramp || 0))), pull: r1(pull), wide: r1(pw) };
    });
    return o;
  });
  const F = R.fx, near = (a, b, k = 0.06) => Math.abs(a - b) <= k * Math.max(1, Math.abs(b));
  { const f = F['fire+wind']; A(near(f.a.life - f.none.life, 3) && near(f.a.far, f.none.far, 0.03) && f.b.far > f.none.far * 1.5 && near(f.b.life, f.none.life) && f.mix.life > f.none.life + 1.8 && f.mix.far > f.none.far * 1.15, `火风 ${JSON.stringify(f)}`); }
  { const f = F['light+thunder']; A(f.none.main === 0 && f.none.elite === 0 && f.a.main === 9 && f.a.elite === 0 && f.b.main === 0 && f.b.elite === 9 && f.b.side === 0 && f.b.late === 0 && f.mix.main === 6 && f.mix.elite === 3, `光电 ${JSON.stringify(f)}`); }
  { const f = F['ice+void']; A(f.none.after === 0 && near(f.a.after, 1.2, 0.1) && f.b.after === 0 && f.a.R === f.none.R && f.a.edge === 'true,false' && near(f.b.pull, f.none.pull * 1.9) && f.a.pull === f.none.pull && near(f.mix.after, 0.8, 0.1), `冰暗：吸弹范围没变 ${JSON.stringify(f)}`); }
  { const f = F['poison+water']; A(near(f.a.life - f.none.life, 3.6, 0.05) && f.a.far === f.none.far && near(f.b.far, f.none.far * 1.6, 0.04) && near(f.b.life, f.none.life, 0.02) && f.mix.life > f.none.life + 2 && f.mix.far > f.none.far * 1.15, `毒水 ${JSON.stringify(f)}`); }
  { const f = F['light+void']; A(f.a.ramp > f.none.ramp * 1.3 && f.b.ramp === f.none.ramp && f.b.pull > f.none.pull * 1.4 && near(f.a.pull, f.none.pull) && f.none.wide === 0 && f.b.wide > 0 && f.mix.ramp > f.none.ramp && f.mix.pull > f.none.pull, `光暗 ${JSON.stringify(f)}`); }
  // 暂停页写着长了什么
  R.pause = await page.evaluate(() => { const { T } = window, inst = T.make('fire+wind', ['fire', 'fire', 'wind']), P = window.__ES.scene.getScene('Pause'), key = [...T.w.owned].find(([, x]) => x === inst)[0]; P.gs = T.g; return P.describe(key).desc; });
  A(/成长 3\/3：余焰 ×2、远行 ×1/.test(R.pause), `暂停页 ${JSON.stringify(R.pause)}`);
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
