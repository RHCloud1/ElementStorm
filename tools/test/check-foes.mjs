// 九系猎场第一批（ES-FOE-01，试验 foes）：什么时候来、来几只、扣掉多少平常的怪；跳露虫的折线和间距；角锤犀锁线、冲过头、被土卡角；
// 剪翼鳐高飞 / 落点 / 落地 / 失速；没打开时不出。用法（CI：tools/test/ci.sh）：node check-foes.mjs [url] [outDir]
/**
 * @module M05
 * @feature ES-FOE-01.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends M05/ES-FOE-01, tools/test/lib/sandbox.js
 * @verify tools/test/check-foes.mjs
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
const begin = async (trials, main = 'laser') => {
  await S.start(trials, { stage: 1, main });
  await page.evaluate(() => {
    const { T } = window, { g, p } = T; T.still(); if (T.enc) T.enc.update = () => {}; g.enemies.releaseAll(); T.hurt = []; p.takeDamage = (n, kind, name) => { T.hurt.push([+g.run.time.toFixed(2), name]); };
    T.put = (type, x, y, o = {}) => { const e = g.enemies.spawn(type, p.x + x, p.y + y, 1); e.hp = e.maxHp = 1e6; return Object.assign(e, o); };
    T.hit = (el, e, n = 10) => g.weapons.owned.get(T.ids[el]).hit(e, n, p.x, p.y, 0, { noTrait: true });
    T.until = (f, s = 8) => { for (let i = 0; i < s * 60; i++) { if (f()) return +(i / 60).toFixed(2); T.go(1 / 60); } return -1; };
  });
};
try {
  // ---- 什么时候来 ----
  await begin(['foes']);
  R.plan = await page.evaluate(() => {
    const { T } = window, { g } = T, F = g.foes, o = { on: F.on, quiet: !F.g }, list = () => F.stats.groups.map((x) => x.join(':')), alive = (t) => g.enemies.list.filter((e) => e.typeId === t && !e.dead).length;
    g.run.time = 44; T.go(0.5); o.before = list().length; const acc = g.spawner.acc; T.go(1); o.first = list(); o.one = alive('flea'); o.paid = +(acc - g.spawner.acc).toFixed(1); T.go(1.5); o.two = alive('flea'); g.enemies.releaseAll();
    g.run.time = 76.5; T.go(1); o.skate = alive('skate'); g.enemies.releaseAll(); g.run.time = 108.5; T.go(0.7); o.r1 = alive('rhino'); T.go(1); o.r2 = alive('rhino'); g.enemies.releaseAll();
    g.bosses.boss = { dead: false }; g.run.time = 140.5; T.go(1); o.boss = list().length; g.bosses.boss = null; g.run.time = 172.5; T.go(2); o.both = [alive('rhino'), alive('skate')].join(); o.all = list(); g.enemies.releaseAll(); return o;
  });
  { const o = R.plan, n = +(o.first[0] || '').split(':')[2]; A(o.on && o.quiet && o.before === 0 && o.first.length === 1 && n >= 10 && n <= 14 && o.one >= 5 && o.one <= 7 && o.two === n && o.paid > 2 && o.paid < 7 && o.skate === 3 && o.r1 === 1 && o.r2 === 2 && o.boss === 3 && o.both === '2,3', `来的时间 ${JSON.stringify(o)}`); }
  // ---- 跳露虫 ----
  R.flea = await page.evaluate(() => {
    const { T } = window, { g, p } = T, o = {}; g.run.time = 50; g.foes.send('flea'); T.go(3.2);
    const es = g.enemies.list.filter((e) => e.typeId === 'flea'), gaps = [], far = () => es.filter((e) => Math.hypot(e.x - p.x, e.y - p.y) > 240);
    for (const e of far()) gaps.push(Math.min(...es.filter((x) => x !== e).map((x) => Math.hypot(x.x - e.x, x.y - e.y)))); gaps.sort((a, b) => a - b); o.gap = Math.round(gaps[gaps.length >> 1]); o.chain = gaps.filter((x) => x <= 190).length / gaps.length;
    const a = es[0], turns = []; let last = null; for (let i = 0; i < 240; i++) { T.go(1 / 60); if (a.bState === 1) { const k = Math.atan2(a.bY, a.bX); if (last === null || Math.abs(k - last) > 0.3) turns.push(+k.toFixed(1)); last = k; } } o.turns = turns.length;
    o.come = T.until(() => T.hurt.some((h) => h[1] === '跳露虫'), 12); g.enemies.releaseAll(); return o;
  });
  { const o = R.flea; A(o.gap >= 55 && o.gap <= 170 && o.chain >= 0.9 && o.turns >= 3 && o.come >= 0, `跳露虫 ${JSON.stringify(o)}`); }
  // ---- 角锤犀 ----
  await begin(['foes'], 'guard');
  R.rhino = await page.evaluate(() => {
    const { T } = window, { g, p } = T, B = g.behaviors, o = {}; T.learn('ice', 1); T.still(); g.foes.on = false; g.foes.ridgeT = 1e9;
    let e = T.put('rhino', 300, 0, { bT: 0.1 }); T.until(() => e.bState === 1); const x0 = p.x, y0 = p.y; p.sprite.y += 120; T.go(0.4); o.track = +e.bY.toFixed(2) > 0.2; T.until(() => e.bT <= 0.25); const by = e.bY; p.sprite.y -= 240; T.go(0.15); o.lock = e.bY === by && e.bState === 1;
    T.until(() => e.dashing); const sx = e.x; g.combat.status.freeze && g.combat.status.freeze(e, 1); T.go(0.2); o.through = e.dashing && Math.abs(e.x - sx) > 60; T.until(() => !e.dashing); o.pant = e.bState; o.panting = T.until(() => e.bState === 0); p.sprite.x = x0; p.sprite.y = y0; g.enemies.releaseAll();
    e = T.put('rhino', 300, 0, { bT: 0.1 }); T.until(() => e.dashing); T.go(0.05); T.hit('earth', e); o.jam = [e.bState, e.dashing, B.stats.jams].join(); const jx = e.x; T.go(1 / 30); let h = e.hp; g.combat.damage(e, 100, {}); o.open = Math.round(h - e.hp); e.kbX = -900; T.go(0.5); o.stay = Math.abs(e.x - jx) < 3; T.hit('earth', e); o.once = B.stats.jams; o.freeIn = T.until(() => e.bState === 0);
    T.go(1 / 30); h = e.hp; g.combat.damage(e, 100, {}); o.shut = Math.round(h - e.hp); T.until(() => e.bState === 1); T.hit('earth', e); o.wind = [e.bState, B.stats.jams].join(); g.enemies.releaseAll();
    const w = T.put('wolf', 300, 0, { bT: 0.1 }); T.until(() => w.dashing); T.hit('earth', w); o.wolf = [w.bState, w.dashing, B.stats.jams, w.openUp].join(); g.enemies.releaseAll(); return o;
  });
  { const o = R.rhino; A(o.track && o.lock && o.through && o.pant === 3 && o.panting > 0.8 && o.panting < 1.4 && o.jam === '4,false,1' && o.open === 130 && o.stay && o.once === 1 && o.freeIn > 0.2 && o.freeIn < 0.5 && o.shut === 100 && o.wind === '0,1' && o.wolf === '0,false,1,1', `角锤犀 ${JSON.stringify(o)}`); }
  // 地脊：带着土，冲到跟前自己顶起来，每 5 秒一次，两只只拦一只；没有土不拦
  R.ridge = await page.evaluate(() => {
    const { T } = window, { g, p } = T, F = g.foes, o = {}, rush = (x) => T.put('rhino', x, 0, { bT: 0.05 }), dist = (e) => Math.round(Math.abs(e.x - p.x)); F.ridgeT = 0; T.hurt.length = 0;
    let e = rush(330); T.until(() => e.dashing); T.until(() => !e.dashing); o.one = [e.bState, F.stats.ridges, T.hurt.length].join(); o.at = dist(e); o.wait = +F.ridgeT.toFixed(0);
    e.x = p.x + 30; T.go(0.3); o.soft = T.hurt.length; g.enemies.releaseAll(); const b = rush(-330); T.until(() => b.dashing); T.until(() => !b.dashing); o.two = [b.bState, F.stats.ridges, T.hurt.length > 0].join(); g.enemies.releaseAll(); T.go(5);
    const own = g.weapons.owned.get('guard'); g.weapons.owned.delete('guard'); e = rush(330); T.until(() => e.dashing); T.until(() => !e.dashing); o.none = [e.bState, F.stats.ridges].join(); g.weapons.owned.set('guard', own); g.enemies.releaseAll(); return o;
  });
  { const o = R.ridge; A(o.one === '4,1,0' && o.soft === 0 && o.at > 90 && o.at <= 126 && o.wait === 5 && o.two === '3,1,true' && o.none === '3,1', `地脊 ${JSON.stringify(o)}`); }
  // ---- 剪翼鳐 ----
  R.skate = await page.evaluate(() => {
    const { T } = window, { g, p } = T, o = {}, F = g.foes; T.learn('wind', 1); T.learn('light', 1); T.still(); T.hurt.length = 0;
    let e = T.put('skate', 40, 0, { bT: 99 }); T.go(0.5); o.high = [e.high, e.alt, e.harmlessT > 0].join(); o.noHurt = T.hurt.length; const s = T.put('slime', 70, 0); s.speed = 0; T.go(0.1); const ex = e.x; o.pass = Math.abs(e.room) === 0;
    let h = e.hp; T.hit('light', e); o.light = e.hp < h; g.enemies.releaseAll();
    e = T.put('skate', 260, 0, { bT: 0.1 }); o.mark = T.until(() => e.bState === 1) >= 0 && e.bX === p.x; const at = [p.x, p.y]; p.sprite.y += 200; T.until(() => e.bState === 3); o.land = [Math.round(Math.hypot(e.x - at[0], e.y - at[1])) < 30, e.high, T.hurt.length].join(); T.go(0.05); o.downs = e.alt; o.rest = T.until(() => e.bState === 0); p.sprite.y -= 200; g.enemies.releaseAll();
    e = T.put('skate', 230, 0, { bT: 0.1 }); T.until(() => e.bState === 3); o.bite = T.hurt.filter((x) => x[1] === '剪翼鳐').length > 0; g.enemies.releaseAll();
    e = T.put('skate', 260, 0, { bT: 99 }); T.go(0.1); T.hit('wind', e, 1); o.w1 = e.bState; o.push = e.kbResist; T.go(0.3); T.hit('wind', e, 1); o.w2 = [e.bState, F.stats.falls].join(); T.go(0.3); o.fell = [e.high, e.alt].join(); o.stall = T.until(() => e.bState === 0); e.bT = 99; T.until(() => e.alt >= 1); T.hit('wind', e, 1); T.hit('wind', e, 1); o.again = F.stats.falls; T.go(3); T.hit('wind', e, 1); T.hit('wind', e, 1); o.later = F.stats.falls; g.enemies.releaseAll();
    e = T.put('skate', 260, 0, { bT: 99 }); T.go(0.1); g.combat.status.stun(e, 1); T.go(0.3); o.stun = [e.alt, e.high, e.bState].join(); g.enemies.releaseAll(); return o;
  });
  { const o = R.skate; A(o.high === 'true,1,true' && o.noHurt === 0 && o.pass && o.light && o.mark && o.land === 'true,false,0' && o.downs === 0 && o.rest > 0.6 && o.rest < 1.1 && o.bite && o.w1 === 0 && Math.abs(o.push + 0.5) < 1e-6 && o.w2 === '4,1' && o.fell === 'false,0' && o.stall > 0.7 && o.stall < 1.1 && o.again === 1 && o.later === 2 && o.stun === '0,false,3', `剪翼鳐 ${JSON.stringify(o)}`); }
  // 真的震地：飞着的打不到，趴着的打得到
  await begin(['foes'], 'guard');
  R.quake = await page.evaluate(() => {
    const { T } = window, { g } = T, w = g.weapons.owned.get('guard'); w.level = 5; delete w.update; g.foes.on = false; const o = {};
    const run = (bState) => { const e = T.put('skate', 60, 0, { bT: 99, bState, alt: bState ? 0 : 1 }); e.speed = 0; const s = T.put('slime', -60, 0); s.speed = 0; const h = e.hp, k = s.hp; T.go(6); const r = [e.hp < h, s.hp < k].join(); g.enemies.releaseAll(); return r; };
    o.sky = run(0); o.land = run(3); return o;
  });
  A(R.quake.sky === 'false,true' && R.quake.land === 'true,true', `震地 ${JSON.stringify(R.quake)}`);
  // ---- 看画面 ----
  const look = async (name, f) => { await begin(['foes']); await page.evaluate(f); await S.shot(name, 300); };
  await look('foe-flea', () => { const { T } = window, { g } = T; g.run.time = 60; g.foes.send('flea'); T.go(3); });
  await look('foe-rhino', () => { const { T } = window; T.put('rhino', -240, -170, { bT: 0.1 }); const b = T.put('rhino', 230, 130, { bT: 0.1 }), c = T.put('rhino', -180, 260, { bState: 4, bT: 9, bX: 1, bY: 0 }); T.until(() => b.bState === 1 && b.bT < 0.3); });
  await begin(['foes'], 'guard'); await page.evaluate(() => { const { T } = window; const e = T.put('rhino', 330, 40, { bT: 0.05 }); delete T.g.weapons.owned.get('guard').update; T.until(() => e.bState === 4); T.go(0.2); }); await S.shot('foe-ridge', 300);
  await look('foe-skate', () => { const { T } = window; T.put('skate', -200, -220, { bT: 99 }); T.put('skate', 180, -260, { bT: 99 }); T.put('skate', -170, 260, { bT: 99, bState: 3, alt: 0 }); const b = T.put('skate', 240, 60, { bT: 0.1 }); T.until(() => b.bState === 1 && b.bT < 0.25); });
  await look('foe-skate-dive', () => { const { T } = window; const b = T.put('skate', 260, -200, { bT: 0.1 }); T.until(() => b.bState === 2 && b.bT < 0.25); });
  // ---- 出生不贴脸：每种各来 12 批，主角在跑；离主角多远、在不在画面里（T-163） ----
  await begin(['foes']);
  R.birth = await page.evaluate(() => {
    const { T } = window, { g, p } = T, F = g.foes, o = {}, put = F.put.bind(F), view = () => g.cameras.main.worldView; let list = [];
    F.put = (...a) => { const e = put(...a); if (e) { const v = view(); list.push([Math.hypot(e.x - p.x, e.y - p.y), e.x > v.left && e.x < v.right && e.y > v.top && e.y < v.bottom]); } return e; };
    for (const k of ['flea', 'rhino', 'skate']) { list = []; for (let i = 0; i < 12; i++) { g.enemies.releaseAll(); p.sprite.x += 140 * Math.cos(i); p.sprite.y += 140 * Math.sin(i); F.send(k); for (let j = 0; j < 30; j++) { p.sprite.x += 4 * Math.cos(i); p.sprite.y += 4 * Math.sin(i); T.go(0.05); } } o[k] = [list.length, Math.round(Math.min(...list.map((x) => x[0]))), list.filter((x) => x[1]).length]; }
    g.enemies.releaseAll(); F.put = put; return o;
  });
  for (const [k, v] of Object.entries(R.birth)) A(v[0] >= 24 && v[1] >= 330 && v[2] === 0, `出生贴脸 ${k} ${v}`);
  // ---- 精英同屏：三种各一只精英加几只普通的，再加一只精英甲虫，跑 12 秒 ----
  R.elite = await page.evaluate(() => {
    const { T } = window, { g, p } = T, all = [];
    for (const [i, k] of ['flea', 'rhino', 'skate'].entries()) for (let j = 0; j < 4; j++) { const a = i * 2.1 + j * 0.4; all.push(T.put(k, Math.cos(a) * 320, Math.sin(a) * 320, { elite: j === 0, bT: 0.3 + j * 0.3 })); }
    all.push(T.put('beetle', 0, 300, { elite: true })); const seen = new Set(); let bad = 0;
    for (let i = 0; i < 240; i++) { T.go(0.05); for (const e of all) { if (e.def.behavior) seen.add(e.typeId + e.bState); if (![e.x, e.y, e.hp, e.scaleX, e.scaleY].every(Number.isFinite) || Math.hypot(e.x - p.x, e.y - p.y) > 2500) bad++; } }
    const o = { bad, seen: [...seen].sort().join(), alive: all.filter((e) => !e.dead).length, all: all.length }; g.enemies.releaseAll(); return o;
  });
  A(R.elite.bad === 0 && R.elite.alive === R.elite.all && ['rhino1', 'rhino2', 'skate1', 'skate2', 'flea1'].every((k) => R.elite.seen.includes(k)), `精英同屏 ${JSON.stringify(R.elite)}`);
  // ---- 暂停：冲到一半停住，回来接着冲；续局：接着轮，不重来也不补发 ----
  await page.evaluate(() => { const { T } = window; window.__r = T.put('rhino', -300, 0, { bT: 0.05 }); T.until(() => window.__r.bState === 2); });
  const at = () => page.evaluate(() => { const e = window.__r; return [e.bState, e.bT.toFixed(3), Math.round(e.x), Math.round(e.y)].join(); });
  R.pause = [await at()]; await page.waitForTimeout(600); R.pause.push(await at()); R.pause.push(await page.evaluate(() => { window.T.until(() => window.__r.bState === 3, 4); return window.__r.bState; }));
  A(R.pause[0] === R.pause[1] && R.pause[2] === 3, `暂停 ${R.pause}`);
  R.resume = [];
  for (const t of [45.4, 60, 100]) {
    await begin(['foes']); await page.evaluate(async (t) => { const { T } = window; T.g.run.time = t; window.__snap = T.snap(); const { Save } = await import('./src/systems/save.js'); Save.data.trials = []; const sc = window.__ES.scene, g = sc.getScene('Game'); g.__old = g.run; sc.stop('Hud'); g.scene.start('Game', { resume: window.__snap }); }, t);
    await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g.run && g.run !== g.__old && (g.sys.isActive() || g.sys.isPaused()) && g.foes; }, null, { timeout: 30000, polling: 30 });
    R.resume.push(await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); if (g.sys.isActive()) g.scene.pause(); g.spawner.update = () => {}; g.bosses.update = () => {}; g.openLevelUp = () => {}; g.player.takeDamage = () => {}; for (let i = 0; i < 30; i++) g.step(0, 1000 / 60); return [g.foes.on, g.foes.stats.groups.length, Math.round(g.foes.t)].join(); }));
  }
  A(R.resume.join(' ') === 'true,0,77 true,0,77 true,0,109', `续局 ${R.resume.join(' ')}`);
  // ---- 关着 ----
  await begin([]);
  R.off = await page.evaluate(() => { const { T } = window, { g } = T; for (const t of [44.5, 76.5, 108.5]) { g.run.time = t; T.go(2); } return [g.foes.on, g.foes.stats.groups.length, !g.foes.g].join(); });
  A(R.off === 'false,0,true', `关着 ${R.off}`);
  // ---- 实验场三场新怪 ----
  await page.evaluate(() => { const s = window.__ES.scene, g = s.getScene('Game'); g.scene.launch('Lab', { gs: g }); });
  await page.waitForTimeout(600); await S.shot('foe-lab', 300);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
