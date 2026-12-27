// 噩梦第三层自选规则（ES-NIGHT-03，试验 night）：什么时候要挑、冲突的不让一起选、五条各自落得下去、续局照旧、通关记称号；没打开 / 没到噩梦 3 时和原来一样。
// 用法（CI：tools/test/ci.sh）：node check-nightmare.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M12
 * @feature ES-NIGHT-03.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends M12/ES-NIGHT-03, tools/test/lib/sandbox.js
 * @verify tools/test/check-nightmare.mjs
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {}, DEEP = 22;
const menu = async (data) => {
  await page.evaluate((data) => { const sm = window.__ES.scene; for (const k of ['LevelUp', 'GameOver', 'Hud', 'Pause', 'Game']) if (sm.isActive(k) || sm.isPaused(k)) sm.stop(k); sm.start('Menu', data); }, data);
  await page.waitForFunction(() => window.__ES.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  await page.waitForTimeout(300);
};
const picks = (ids) => page.evaluate(async (ids) => { const { Nightmare } = await import('./src/systems/nightmare.js'); Nightmare.data().picks = ids; }, ids);
const press = (f) => page.evaluate((f) => { const s = window.__ES.scene.getScene('Menu'), u = s.nightUi, b = f === 'go' ? u.go : f === 'wear' ? u.wear : u.rows.find((x) => x.r.id === f).row; b.emit('pointerdown'); b.emit('pointerup'); return s.nightUi.sel().join(); }, f);
try {
  // ---- 名单怎么定 ----
  R.pick = await page.evaluate(async () => {
    const { Nightmare: N } = await import('./src/systems/nightmare.js'), { Save } = await import('./src/systems/save.js'), o = {};
    o.off = [N.asks(22), N.begin(22, null, false)].join(); Save.data.trials = ['night'];
    o.asks = [14, 21, 22, 29].map((n) => N.asks(n)).join(); o.def = N.clean([]).join(); o.keep = N.clean(['dry', 'burst']).join(); o.clash = N.clean(['drift', 'burst']).join(); o.dry = N.clean(['dry', 'heir'], true).join(); o.junk = N.clean(['zzz', 'rush']).join();
    o.toggle = [N.toggle(['drift', 'dry'], 'burst'), N.toggle(['heir', 'dry'], 'rush'), N.toggle(['heir', 'dry'], 'dry')].map((x) => x.join('+')).join();
    o.old = N.begin(22, { run: {} }, false); o.resume = N.begin(22, { run: { oaths: ['rush', 'dry'] } }).join();
    // 通关记账和称号
    Save.data.night = null; const run = (ids) => N.win(ids); o.t = [N.titleOf(), run(['heir', 'dry']), run(['heir', 'dry']), run(['drift', 'rush']), run(['burst', 'dry']), N.titleOf(), run(null)].map(String).join();
    Save.data.weekly = { key: '', wins: 1, worn: true, pals: [] }; N.wear(true); o.wear = [N.title(), Save.data.weekly.worn].join(); Save.data.trials = []; o.hide = N.title(); Save.data.weekly = null; Save.data.night = null; return o;
  });
  { const o = R.pick; A(o.off === 'false,' && o.asks === 'false,false,true,true' && o.def === 'drift,heir' && o.keep === 'dry,burst' && o.clash === 'drift,heir' && o.dry === 'heir,drift' && o.junk === 'rush,drift' && o.toggle === 'dry+burst,dry+rush,heir' && o.old === null && o.resume === 'rush,dry', `挑规则 ${JSON.stringify(o)}`);
    A(o.t === 'null,守夜人,null,null,破晓者,破晓者,null' && o.wear === '破晓者,false' && o.hide === null, `称号 ${JSON.stringify(o)}`); }

  // ---- 没打开：第 22 关和原来一样 ----
  await S.start([], { stage: DEEP, main: 'flame' });
  R.off = await page.evaluate(() => { const { g, p } = window.T; return [g.run.oaths === undefined, !!g.bosses.heir, p.healMul ?? 1, g.night.saveState() === undefined, g.stage.bosses.map((b) => b.at).join('/')].join(); });

  // ---- 安全区迁移 + 首领早到 ----
  await picks(['drift', 'rush']);
  await S.start(['night', 'events', 'storm'], { stage: DEEP, main: 'flame' });
  R.drift = await page.evaluate(async () => {
    const { T } = window, { g, p } = T, { DRIFT } = await import('./src/config/nightmare.js'), n = g.night, o = {}, run = (s) => { for (let i = 0; i < s * 30; i++) n.update(1 / 30); };
    o.oaths = g.run.oaths.join(); o.at = g.stage.bosses.map((b) => b.at).join('/'); o.same = g.bosses.schedule === g.stage.bosses && g.stage.duration === g.stage.bosses[g.stage.bosses.length - 1].at;
    p.stats.maxHp = p.hp = 1000; g.run.time = 10; run(1); o.early = n.zone === null; g.run.time = 40; run(1); o.on = !!n.zone && Math.round(Math.hypot(n.zone.x - p.x, n.zone.y - p.y)) === 0; o.full = p.hp === 1000;
    run(DRIFT.rest + 4); const z = n.zone; o.moved = Math.hypot(z.x - p.x, z.y - p.y) > 100; p.sprite.setPosition(z.x, z.y); run(1); o.inside = p.hp === 1000;
    p.sprite.setPosition(z.x + DRIFT.R + 400, z.y); run(DRIFT.grace - 0.5); o.grace = p.hp === 1000; run(2.5); o.lost = Math.round(1000 - p.hp); o.inv = !(p.invuln > 0);
    const snap = T.snap().night, was = { x: z.x, y: z.y, out: z.out }; n.zone = null; n.loadState(snap); o.back = [Math.abs(n.zone.x - was.x) < 2, Math.abs(n.zone.y - was.y) < 2, Math.abs(n.zone.out - was.out) < 0.1].join();
    o.log = p.hurtLog.filter((h) => h.from === '安全区外').length; p.shieldT = 1; const h = p.hp; run(1); o.shield = p.hp === h; p.shieldT = 0;
    const m = g.encounters.more; g.storm.state = 'charge'; g.storm.charge = 0; o.events = [m.ok('rift'), m.siegeCard({ id: 'x', name: '', desc: '' })].join();
    p.hp = 5; run(1); o.dead = [p.alive, p.hp].join(); p.alive = true; p.hp = 1000; g.run.sweep = true; n.update(0.1); o.sweep = n.zone === null; g.run.sweep = false; return o;
  });
  { const o = R.drift, base = R.off.split(',')[4].split('/').map(Number), at = o.at.split('/').map(Number);
    A(R.off.startsWith('true,false,1,true'), `没打开 ${R.off}`);
    A(o.oaths === 'drift,rush' && at.every((t, i) => t === Math.round(base[i] * 0.8)) && o.same, `首领早到 ${R.off} → ${o.at}`);
    A(o.early && o.on && o.full && o.moved && o.inside && o.grace && o.lost >= 50 && o.lost <= 70 && o.inv && o.back === 'true,true,true' && o.log <= 4 && o.shield && o.events === 'false,' && o.dead === 'false,0' && o.sweep, `安全区 ${JSON.stringify(o)}`); }
  await page.evaluate(() => { const { T } = window, n = T.g.night, p = T.p; p.immortal = true; n.zone = { x: p.x - 330, y: p.y - 260, tx: p.x - 700, ty: p.y - 500, rest: 3, out: 0 }; T.g.scene.resume(); });
  await S.shot('nightmare-drift', 700);

  // ---- 精英传承 + 药石稀缺 ----
  await picks(['heir', 'dry']);
  await S.start(['night'], { stage: DEEP, main: 'flame' });
  R.heir = await page.evaluate(() => {
    const { T } = window, { g, p } = T, B = g.bosses, o = {}; p.stats.maxHp = 1000; p.hp = 100; p.heal(100); o.heal = p.hp;
    const spawn = (ids) => { const e = B.spawnElite(ids); return e.affixes.join('+'); };
    o.first = spawn(['regen', 'warded']); o.second = spawn(['armored', 'splitter']); o.third = spawn(['swift', 'warded']); o.fourth = spawn(['frenzy', 'regen']); o.same = spawn(['frenzy', 'regen']); o.n = g.night.stats.heirs;
    g.night.last = null; const r = [...Array(12)].map(() => { const e = B.spawnElite(); return e.affixes; }); o.roll = r.every((a) => new Set(a).size === a.length && a.length <= 3 && !(a.includes('swift') && a.includes('frenzy') && a.length > 2 && !['swift', 'frenzy'].every((x) => a.slice(0, 2).includes(x))));
    const snap = T.snap(); o.save = [snap.run.oaths.join('+'), snap.night.last.length].join(); g.enemies.releaseAll(); return o;
  });
  { const o = R.heir; A(o.heal === 140 && o.first === 'regen+warded' && o.second === 'armored+splitter+warded' && o.third === 'swift+warded+armored' && o.fourth === 'frenzy+regen+warded' && o.same === 'frenzy+regen' && o.n === 3 && o.roll && o.save === 'heir+dry,2', `传承和回血 ${JSON.stringify(o)}`); }

  // ---- 精英遗爆 ----
  await picks(['burst', 'dry']);
  await S.start(['night'], { stage: DEEP, main: 'flame' });
  R.burst = await page.evaluate(async () => {
    const { T } = window, { g, p } = T, B = g.bosses, o = {}, { BURST } = await import('./src/config/nightmare.js'), hurt = []; p.takeDamage = (n, k) => { hurt.push(k); return true; };
    const kill = (dx, elite) => { const e = T.mob(dx, 0, { elite, hp: 10 }); g.combat.kill(e); }, wait = (s) => { for (let i = 0; i < s * 30; i++) B.updateSlams(1 / 30); };
    kill(60, false); o.mob = B.slams.filter((s) => s.t >= 0).length; kill(60, true); o.one = B.slams.filter((s) => s.t >= 0).length; wait(BURST.warn - 0.2); o.soon = hurt.length; wait(0.4); o.hit = hurt.join(); kill(BURST.radius + 60, true); wait(2); o.far = hurt.length; g.run.sweep = true; kill(60, true); o.sweep = B.slams.filter((s) => s.t >= 0).length; g.run.sweep = false; return o;
  });
  A(R.burst.mob === 0 && R.burst.one === 1 && R.burst.soon === 0 && R.burst.hit === 'skill' && R.burst.far === 1 && R.burst.sweep === 0, `遗爆 ${JSON.stringify(R.burst)}`);

  // ---- 续局：规则、首领时间都照旧 ----
  await picks(['rush', 'heir']);
  await S.start(['night'], { stage: DEEP, main: 'flame' });
  const snap = await page.evaluate(() => window.T.snap());
  await picks(['drift', 'dry']);
  await S.start(['night'], { resume: snap });
  R.resume = await page.evaluate(() => { const { g } = window.T; return [g.run.oaths.join('+'), g.stage.bosses.map((b) => b.at).join('/'), !!g.bosses.heir].join(); });
  A(R.resume === `rush+heir,${R.drift.at},true`, `续局 ${R.resume}`);

  // ---- 主界面：点第 22 关先挑 ----
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'), { Nightmare } = await import('./src/systems/nightmare.js'); Save.setRun(null, true); Save.data.trials = ['night']; Save.data.night = null; Nightmare.data(); Save.data.calamity = []; });
  await menu({ night: DEEP });
  R.panel = { open: await page.evaluate(() => { const s = window.__ES.scene.getScene('Menu'); return [!!s.settingsLayer, s.picked].join(); }) };
  R.panel.none = await press('go').then(() => page.evaluate(() => window.__ES.scene.getScene('Menu').picked));
  await press('burst'); R.panel.a = await press('dry'); R.panel.b = await press('drift'); await page.waitForFunction(() => window.__ES.scene.getScene('Menu').settingsLayer.alpha > 0.99, null, { timeout: 20000, polling: 100 }); await S.shot('nightmare-panel', 100); R.panel.c = await press('heir'); await press('drift'); R.panel.d = await press('rush');
  await press('go');
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.run && g.run.oaths; }, null, { timeout: 30000, polling: 100 });
  await page.waitForFunction(() => window.__ES.scene.getScene('Hud')?.stageLines, null, { timeout: 20000, polling: 100 });
  R.panel.run = await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); return { oaths: g.run.oaths.join(), stage: g.stageN, lines: window.__ES.scene.getScene('Hud').stageLines }; });
  await S.shot('nightmare-start', 700);
  { const o = R.panel; A(o.open === 'true,false' && o.none === false && o.a === 'burst,dry' && o.b === 'dry,drift' && o.c === 'drift,heir' && o.d === 'heir,rush' && o.run.oaths === 'heir,rush' && o.run.stage === DEEP && o.run.lines.some((x) => /规则：精英传承、首领早到/.test(x)), `面板 ${JSON.stringify(o)}`); }
  // 第 21 关、没打开时不问
  R.ask = await page.evaluate(async () => { const { Nightmare: N } = await import('./src/systems/nightmare.js'), { Save } = await import('./src/systems/save.js'); const a = N.asks(21); Save.data.trials = []; return [a, N.asks(22)].join(); });
  A(R.ask === 'false,false', `该不该问 ${R.ask}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
