// 角色履历（ES-CHAR-03，试验 feats）：五个角色拿手的事各自怎么算、怎么不算；一局结束只记一次；练成有出场动作；磁环「存劲」存着、按按钮才放；
// 续局照旧；没打开时不记、磁环照旧；角色页的履历弹窗。用法（CI：tools/test/ci.sh）：node check-feats.mjs [url] [outDir]
/**
 * @module M11
 * @feature ES-CHAR-03.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends M11/ES-CHAR-03, tools/test/lib/sandbox.js
 * @verify tools/test/check-feats.mjs
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
const as = async (character, trials = ['feats'], more = {}) => {
  await S.start(trials, { stage: 2, main: 'flame', character, ...more });
  await page.evaluate(() => { const { T } = window, { g } = T; T.still(); g.xp.drop = () => {}; if (T.enc) T.enc.update = () => {}; T.tick = (s) => { for (let i = 0; i < s * 30; i++) { g.run.time += 1 / 30; g.feats.update(1 / 30); } }; T.kill = (o) => { const e = T.mob(120, 0, { hp: 10, ...o }); if (o && o.boss) e.boss = true; T.g.combat.kill(e); }; });
};
const own = () => page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); Save.data.characters = ['thunderwalker', 'frostknight', 'abyssal', 'magnetar']; Save.data.feats = {}; });
const saved = (id) => page.evaluate(async (id) => { const { Save } = await import('./src/systems/save.js'); return JSON.parse(JSON.stringify((Save.data.feats || {})[id] || null)); }, id);
try {
  await own();
  await as('thunderwalker');
  R.thunder = await page.evaluate(() => { const { T } = window, F = T.g.feats, c = T.g.character, o = {}; T.kill({ elite: true }); o.cold = F.n; c.overT = 5; T.kill({}); o.mob = F.n; T.kill({ elite: true }); o.hot = F.n; o.snap = T.snap().feats.n; F.settle(); F.settle(); return o; });
  R.thunder.save = await saved('thunderwalker');
  A(R.thunder.cold === 0 && R.thunder.mob === 0 && R.thunder.hot === 1 && R.thunder.snap === 1 && R.thunder.save.n === 1 && R.thunder.save.runs === 1 && R.thunder.save.wins === 0, `雷行者 ${JSON.stringify(R.thunder)}`);
  await as('abyssal');
  R.abyss = await page.evaluate(() => { const { T } = window, F = T.g.feats, p = T.p, o = {}; p.hp = p.stats.maxHp * 0.8; T.kill({ elite: true }); o.high = F.n; p.hp = p.stats.maxHp * 0.4; T.kill({ elite: true }); o.low = F.n; return o; });
  A(R.abyss.high === 0 && R.abyss.low === 1, `深渊使徒 ${JSON.stringify(R.abyss)}`);
  await as('frostknight');
  R.frost = await page.evaluate(() => { const { T } = window, F = T.g.feats, c = T.g.character, o = {}, get = () => { c.res++; c.stats.gained++; }, lose = () => { c.res--; c.stats.blocks++; }; get(); get(); T.tick(0.1); lose(); T.tick(0.1); get(); T.tick(0.1); o.some = F.n; lose(); lose(); T.tick(0.5); get(); T.tick(0.1); o.back = F.n; lose(); T.tick(4); get(); T.tick(0.1); o.late = F.n; return o; });
  A(R.frost.some === 0 && R.frost.back === 1 && R.frost.late === 1, `寒霜骑士 ${JSON.stringify(R.frost)}`);
  await as('wanderer');
  await page.evaluate(() => { const { T } = window, g = T.g; Object.assign(g.combat.ledger.byEl, { fire: 10, ice: 10, water: 10, thunder: 10 }); g.run.victory = true; g.feats.settle(); });
  R.four = await saved('wanderer');
  await as('wanderer');
  await page.evaluate(() => { const { T } = window, g = T.g; Object.assign(g.combat.ledger.byEl, { fire: 10, ice: 10, water: 10, thunder: 10, wind: 5 }); g.run.victory = true; g.feats.settle(); g.feats.settle(); });
  R.five = await saved('wanderer');
  A(R.four.n === 0 && R.four.wins === 1 && R.five.n === 1 && R.five.wins === 2 && R.five.runs === 2 && R.five.maps.marsh === 2, `漫游者 ${JSON.stringify([R.four, R.five])}`);

  // ---- 磁环：擦过子弹 ----
  await as('magnetar');
  R.mag = await page.evaluate(() => { const { T } = window, F = T.g.feats, c = T.g.character, p = T.p, s = T.g.behaviors.shots[0], o = {}, pass = (hit) => { s.life = 3; s.x = p.x + 60; s.y = p.y; F.update(0.016); if (hit) { p.taken = p.taken || { hits: 0 }; p.taken.hits = (p.taken.hits || 0) + 1; } s.x = p.x + 300; F.update(0.016); s.life = 0; };
    c.overT = 0; pass(); o.slow = F.n; c.overT = 2; pass(); o.fast = F.n; pass(true); o.hit = F.n; s.life = 3; s.x = p.x + 60; F.update(0.016); s.life = 0; F.update(0.016); o.gone = F.n; o.hold = c.hold; c.overT = 0; c.res = 39; c.eat(); o.now = [c.overT > 0, c.res].join(); return o; });
  A(R.mag.slow === 0 && R.mag.fast === 1 && R.mag.hit === 1 && R.mag.gone === 1 && R.mag.hold === undefined && R.mag.now === 'true,0', `磁环 ${JSON.stringify(R.mag)}`);

  // ---- 练成：提示、出场动作、存劲 ----
  await page.evaluate(async () => { const { Feats } = await import('./src/systems/feats.js'); for (const id of ['magnetar', 'thunderwalker', 'frostknight', 'abyssal', 'wanderer']) Object.assign(Feats.of(id), { n: 999, entry: true }); window.__f = [Feats.flip('magnetar', 'side'), Feats.flip('thunderwalker', 'side'), Feats.done('abyssal')]; });
  R.flip = await page.evaluate(() => window.__f.join());
  A(R.flip === 'true,false,true', `开关 ${R.flip}`);
  await as('magnetar');
  R.hold = await page.evaluate(() => { const { T } = window, { g } = T, F = g.feats, c = g.character, o = {}; o.entry = F.show !== undefined; T.tick(1.3); o.over = F.show === undefined && !F.g; o.side = [F.side, c.hold].join(); c.overT = 0; c.res = 39; c.eat(); o.keep = [c.overT > 0, c.res, c.hudText()].join(); c.eat(); o.cap = c.res; F.update(0.016); g.actives.stats.uses++; F.update(0.016); o.go = [c.overT, c.res].join(); c.overT = 0; g.actives.stats.uses++; F.update(0.016); o.empty = c.overT; return o; });
  { const o = R.hold; A(o.entry && o.over && o.side === 'true,1.5' && /^false,40,.*存满了，按主角按钮放$/.test(o.keep) && o.cap === 40 && o.go === '3,0' && o.empty === 0, `存劲 ${JSON.stringify(o)}`); }
  const snap = await page.evaluate(async () => { const { Feats } = await import('./src/systems/feats.js'); window.T.g.character.res = 40; const s = window.T.snap(); Feats.of('magnetar').side = false; return s; });
  await S.start(['feats'], { resume: snap });
  R.back = await page.evaluate(() => { const { g } = window.T, c = g.character; g.feats.update(0.016); return [g.feats.side, c.hold, c.res, c.overT > 0, g.feats.show === undefined].join(); });
  A(R.back === 'true,1.5,40,false,true', `续局 ${R.back}`);
  // 五种出场动作各截一张
  for (const id of ['wanderer', 'thunderwalker', 'frostknight', 'abyssal', 'magnetar']) {
    await as(id);
    R[`entry-${id}`] = await page.evaluate(async () => { const { Rng } = await import('./src/core/rng.js'), { g } = window.T, a = JSON.stringify(Rng.state()); window.T.tick(0.45); g.feats.update = () => {}; const h = window.__ES.scene.getScene('Hud'); if (h.banner) h.banner.setVisible(false); const same = a === JSON.stringify(Rng.state()); g.scene.resume(); return same; });
    A(R[`entry-${id}`], `${id} 出场动作不动逻辑随机`);
    await S.shot(`feat-entry-${id}`, 60);
    await page.evaluate(() => { window.T.g.scene.pause(); });
  }

  // ---- 没打开 ----
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); Save.data.feats = {}; });
  await as('magnetar', []);
  R.off = await page.evaluate(() => { const { g } = window.T, c = g.character; c.overT = 0; c.res = 39; c.eat(); g.feats.settle(); return [g.feats.on, c.overT > 0, g.feats.saveState() === undefined].join(); });
  A(R.off === 'false,true,true' && (await saved('magnetar')) === null, `没打开 ${R.off}`);

  // ---- 角色页 ----
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'), { Feats } = await import('./src/systems/feats.js'); Save.data.trials = ['feats']; Object.assign(Feats.of('magnetar'), { n: 61, runs: 14, wins: 6, maps: { meadow: 3, marsh: 1, lava: 2 }, deep: 1, solo: 1325 }); Object.assign(Feats.of('abyssal'), { n: 7, runs: 3 }); const sm = window.__ES.scene; for (const k of ['Hud', 'Game', 'LevelUp']) if (sm.isActive(k) || sm.isPaused(k)) sm.stop(k); sm.start('CharacterSelect'); });
  await page.waitForFunction(() => window.__ES.scene.getScene('CharacterSelect')?.sys.isActive() && window.__ES.scene.getScene('CharacterSelect').rows, null, { timeout: 20000, polling: 100 });
  await S.shot('feat-page', 600);
  const press = (f) => page.evaluate((f) => { const s = window.__ES.scene.getScene('CharacterSelect'), b = f[0] === 'row' ? s.rows.find((r) => r.id === f[1]).feat : s.featHits[f[1]]; b.emit('pointerdown'); b.emit('pointerup'); return !!s.featBox; }, f);
  R.open = await press(['row', 'magnetar']); await S.shot('feat-card', 500); await press(['hit', 'side']); await press(['hit', 'entry']);
  R.after = await saved('magnetar'); await press(['row', 'abyssal']); await S.shot('feat-card2', 500);
  R.still = await page.evaluate(() => { const s = window.__ES.scene.getScene('CharacterSelect'); return [s.sys.isActive(), !!s.featHits.side, !!s.featHits.entry.input].join(); });
  A(R.open && R.after.side === true && R.after.entry === false && R.still === 'true,false,false', `履历弹窗 ${JSON.stringify([R.open, R.after, R.still])}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
