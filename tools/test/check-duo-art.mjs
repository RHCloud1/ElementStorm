// 13 组双元素融合画面（T-131，Codex 画、Claude 接）：
//   1. 这 13 组合成以后真的画出新画面；没融合的、另外 23 组、三元素终极技都不套
//   2. 只是画面：同一颗种子，画和不画，怪掉的血、位置一模一样
//   3. 低特效档照样画、不报错；一局结束贴图放掉，连开几局贴图不越积越多
//   截图 duo-<配方>.png
// 用法（CI：tools/test/ci.sh）：node check-duo-art.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M03
 * @feature ES-DUOART-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends systems/trio-art, systems/element-art, config/fusions PAIRS TRIADS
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
const NEW = ['ice+thunder', 'poison+wind', 'earth+void', 'thunder+void', 'void+water', 'fire+ice', 'ice+wind', 'light+wind', 'earth+poison', 'thunder+wind', 'fire+void', 'void+wind', 'poison+void'];
const start = async () => {
  await page.evaluate(() => {
    const sc = window.__ES.scene, g = sc.getScene('Game');
    g.__old = g.run;
    for (const k of ['Hud', 'Pause', 'LevelUp', 'ActiveTip']) if (sc.isActive(k) || sc.isPaused(k)) sc.stop(k);
    if (sc.isActive('Game') || sc.isPaused('Game')) g.scene.start('Game', { stage: 1, main: 'flame', seed: 77 }); else sc.getScenes(true)[0].scene.start('Game', { stage: 1, main: 'flame', seed: 77 });
  });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.run && g.run !== g.__old && g.weapons && g.run.time > 0.05; }, null, { timeout: 60000, polling: 30 });
  await page.evaluate(async () => {
    const g = window.__ES.scene.getScene('Game'), p = g.player, { PAIRS, TRIADS, pairByKey } = await import('./src/config/fusions.js'), { Rng } = await import('./src/core/rng.js');
    g.scene.pause();
    g.spawner.update = () => {}; g.bosses.update = () => {}; g.bosses.schedule = null; g.openLevelUp = () => {}; g.openRelic = () => {}; g.pickups.update = () => {}; if (g.encounters) g.encounters.update = () => {};
    p.stats.maxHp = p.hp = 1e7; p.takeDamage = () => {};
    const ids = { fire: 'flame', wind: 'tornado', light: 'laser', thunder: 'chain', ice: 'orbit', void: 'voidorb', poison: 'trail', water: 'nova', earth: 'guard' };
    const T = (window.T = {
      g, p, PAIRS, TRIADS, Rng, trio: g.elementArt.trio, draws: 0,
      wipe: () => { const w = g.weapons; for (const i of w.owned.values()) i.destroy(); w.owned.clear(); w.consumed.clear(); if (w.kept) { w.kept.destroy(); w.kept = null; } g.enemies.releaseAll(); T.trio.events.length = 0; },
      // 一圈站着不动的靶子；走 s 秒，数新画面显示过几帧
      go: (s, walk) => { // walk = 来回走两步：毒潭要走动才留
        let seen = 0;
        for (let i = 0; i < Math.round(s * 60); i++) { if (walk) p.sprite.x += Math.floor(i / 20) % 2 ? -2 : 2; /* player.x 只读 */ g.snapT = 1e9; g.step(0, 1000 / 60); if (T.trio.img && T.trio.img.visible) seen++; }
        return seen;
      },
      mobs: () => { const m = []; for (let i = 0; i < 10; i++) { const a = i * 0.63, d = i ? 70 + (i % 3) * 45 : 24, /* 第一只贴身：毒潭在脚下 */ e = g.enemies.spawn('slime', p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, 1e6); e.speed = 0; m.push(e); } return m; },
      fuse: (key) => {
        const w = g.weapons, pair = pairByKey(key); T.wipe();
        for (const el of pair.els) { w.add(ids[el]); w.owned.get(ids[el]).level = 5; }
        const host = pair.host, mat = ids[pair.els.find((el) => ids[el] !== host)];
        w.fuse(host, mat, pair);
        return [...w.owned.values()].find((x) => x.fusion === pair);
      },
      only: (id) => { T.wipe(); g.weapons.add(id); g.weapons.owned.get(id).level = 5; return g.weapons.owned.get(id); },
      ids: Object.values(ids),
    });
  });
};
const texCount = () => page.evaluate(() => { const l = Object.keys(window.__ES.textures.list); return { n: l.length, trio: l.filter((k) => k.startsWith('trio-art')).length }; });

try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 60000 });
  await page.evaluate(async () => { const { Energy } = await import('./src/systems/energy.js'); Energy.canStart = () => true; });
  await start();

  // ---- 1. 该套的套，不该套的不套 ----
  R.shown = await page.evaluate(() => { const o = {}; for (const f of window.T.PAIRS) if (!f.reserved) { window.T.fuse(f.key); window.T.mobs(); o[f.key] = window.T.go(2.4); } return o; });
  A(NEW.every((k) => R.shown[k] > 20), `13 组都画出来 ${JSON.stringify(NEW.filter((k) => !(R.shown[k] > 20)))}`);
  const wrong = Object.entries(R.shown).filter(([k, n]) => n > 0 && !NEW.includes(k));
  A(Object.keys(R.shown).length === 36 && !wrong.length, `另外 23 组不套 ${JSON.stringify([Object.keys(R.shown).length, wrong])}`);
  R.plain = await page.evaluate(() => Object.fromEntries(window.T.ids.map((id) => { window.T.only(id); window.T.mobs(); return [id, window.T.go(2.4)]; })));
  A(Object.values(R.plain).every((n) => n === 0), `没融合的不套 ${JSON.stringify(R.plain)}`);
  R.triad = await page.evaluate(() => { const o = []; for (const t of window.T.TRIADS) for (const key of t.from) { const i = window.T.fuse(key), ok = i.triWith(t, t.els.find((e) => !i.fusion.els.includes(e))); window.T.mobs(); o.push([t.key, key, ok, window.T.go(2.4)]); } return o; });
  A(R.triad.length === 4 && R.triad.every((x) => x[2] && x[3] === 0), `三元素不套 ${JSON.stringify(R.triad)}`);

  // ---- 截图 ----
  // 每张单独开一局、按真实速度跑，粒子才会散；有命中的演出就停在刚打中那一下
  for (const key of NEW) {
    await start();
    await page.evaluate((key) => {
      const { T } = window, { g, p } = T; T.fuse(key); T.mobs();
      const t0 = g.run.time, ev = () => T.trio.events.some((e) => { const a = g.run.time - e.at; return a > 0.05 && a < 0.2; });
      window.__done = false;
      const tick = () => { p.sprite.x += Math.floor(g.run.time * 3) % 2 ? -1.5 : 1.5; const t = g.run.time - t0; if (t > 1.2 && T.trio.img && T.trio.img.visible && (ev() || t > 2.4)) { g.events.off('postupdate', tick); g.scene.pause(); window.__done = true; } };
      g.events.on('postupdate', tick); g.scene.resume();
    }, key);
    await page.waitForFunction(() => window.__done, null, { timeout: 60000, polling: 50 });
    await page.waitForTimeout(120);
    await page.screenshot({ path: `${out}/duo-${key.replace('+', '-')}.png` });
  }

  // ---- 2. 只是画面 ----
  R.same = [];
  for (const key of NEW) {
    const run = [];
    for (const off of [false, true, false]) { // 第三遍 = 对照：同样画着，自己和自己也得一样，不然是起步没对齐
      await start();
      run.push(await page.evaluate(({ key, off }) => {
        const { T } = window; if (off) T.trio.draw = () => {};
        const from = { x: T.p.x, y: T.p.y, cam: [T.g.cameras.main.scrollX, T.g.cameras.main.scrollY].map(Math.round).join() }; T.p.sprite.setPosition(360, 640); T.Rng.seed(77); T.g.run.time = 30; T.g.enemies.frameNo = T.g.combat.frame = 0; // 停下来之前跑过几帧每次不一样，先对齐；镜头外的怪隔帧才互相推开，单双数也要对上
        const w = T.fuse(key), m = T.mobs(); T.go(3, true);
        return { hp: m.map((e) => Math.round(e.maxHp - e.hp)).join(), at: m.map((e) => `${e.x.toFixed(2)},${e.y.toFixed(2)}`).join(' '), hit: m.some((e) => e.hp < e.maxHp), name: w.fusion.name, from };
      }, { key, off }));
    }
    // 几百万血里差一两点是小数取整（对照组自己也会差），不算
    const nums = (s) => s.split(/[ ,]+/).map(Number), eq = (a, b) => { const p = nums(a.hp), q = nums(b.hp), u = nums(a.at), v = nums(b.at); return p.every((n, i) => Math.abs(n - q[i]) <= 2) && u.every((n, i) => Math.abs(n - v[i]) <= 0.05); };
    R.same.push([key, run[0].hit, eq(run[0], run[1]), eq(run[0], run[2])]);
    if (!eq(run[0], run[1]) || !eq(run[0], run[2])) (R.diff || (R.diff = {}))[key] = run;
  }
  A(R.same.every((x) => x[3]), `对照：同样画着跑两遍要一样 ${JSON.stringify(R.same.filter((x) => !x[3]))}`);
  A(R.same.every((x) => x[1] && x[2]), `画不画，战斗结果一样 ${JSON.stringify(R.same.filter((x) => !(x[1] && x[2])))}`);

  // ---- 3. 低特效档；贴图 ----
  await start(); // 上一段最后把画图换成了空的
  R.low = await page.evaluate(async (NEW) => {
    const { Settings } = await import('./src/systems/settings.js'), was = Settings.fx, o = {};
    Settings.setFx('low'); o.mul = Settings.fxMul;
    o.bad = NEW.filter((k) => { window.T.fuse(k); window.T.mobs(); return !(window.T.go(2.4) > 20); });
    Settings.setFx(was); return o;
  }, NEW);
  A(R.low.mul <= 0.55 && !R.low.bad.length, `低特效也画 ${JSON.stringify(R.low)}`);
  R.tex = [];
  for (let i = 0; i < 5; i++) {
    await start();
    await page.evaluate((NEW) => { for (const k of NEW) { window.T.fuse(k); window.T.mobs(); window.T.go(0.7); } }, NEW);
    R.tex.push(await texCount());
  }
  A(R.tex.every((x) => x.trio === 1 && x.n === R.tex[0].n), `连开五局贴图不增加 ${JSON.stringify(R.tex)}`);
  // 火图重新上色：量一次要多久；选卡上摆出这张融合卡时就先做好，点完回战斗不用再做
  await start();
  R.heat = await page.evaluate(async () => {
    const { fusedFire } = await import('./src/systems/trio-art.js'), tx = window.__ES.textures, o = {}, { g, T = window.T } = window.T;
    for (const [k, ice] of [['frost-heart', true], ['umbra-heart', false]]) { if (tx.exists(k)) tx.remove(k); const t0 = performance.now(); fusedFire(tx, ice); o[k] = Math.round(performance.now() - t0); tx.remove(k); }
    T.wipe(); for (const id of ['flame', 'orbit']) { g.weapons.add(id); g.weapons.owned.get(id).level = 5; }
    const c = g.upgrades.candidates().find((x) => x.kind === 'fusion' && x.fusion.key === 'fire+ice'); o.card = !!c; o.before = tx.exists('frost-heart');
    if (c) g.scene.launch('LevelUp', { choices: [c], title: '', subtitle: '', onPick: () => {} });
    return o;
  });
  await page.waitForFunction(() => window.__ES.textures.exists('frost-heart'), null, { timeout: 15000, polling: 50 }).catch(() => {});
  // 重抽以后才出现的那张也要先做好（冥焰）
  R.heat.after = await page.evaluate(() => {
    const tx = window.__ES.textures, L = window.__ES.scene.getScene('LevelUp'), { g, wipe } = window.T, o = [tx.exists('frost-heart'), tx.exists('umbra-heart'), L.sys.isActive()];
    wipe(); for (const id of ['flame', 'voidorb']) { g.weapons.add(id); g.weapons.owned.get(id).level = 5; }
    const c = g.upgrades.candidates().find((x) => x.kind === 'fusion' && x.fusion.key === 'fire+void');
    if (c) { L.choices = [c]; L.renderHand(); }
    return [...o, !!c];
  });
  await page.waitForFunction(() => window.__ES.textures.exists('umbra-heart'), null, { timeout: 15000, polling: 50 }).catch(() => {});
  R.heat.rolled = await page.evaluate(() => { const ok = window.__ES.textures.exists('umbra-heart'); window.__ES.scene.stop('LevelUp'); return ok; });
  A(R.heat.card && !R.heat.before && R.heat.after.join() === 'true,false,true,true' && R.heat.rolled, `选卡时先上好色，只做用得到的那张 ${JSON.stringify(R.heat)}`);
  await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); g.scene.start('Menu'); });
  await page.waitForFunction(() => window.__ES.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 50 });
  R.after = await texCount();
  A(R.after.trio === 0, `回菜单以后放掉 ${JSON.stringify(R.after)}`);
} catch (e) { errs.push('THROW ' + (e.stack || e)); }
R.errors = errs;
console.log(JSON.stringify(R, null, 1));
await browser.close();
