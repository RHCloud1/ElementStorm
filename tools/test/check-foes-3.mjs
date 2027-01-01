// 九系猎场第三批（ES-FOE-01，试验 foes）：运兵虫开舱、锈住、幼虫不给好处；缝魂祭司牵线、光断、打断、拉起来；围猎石傀站开、合拢、拉到一堆就散；出生不贴脸
// 用法（CI：tools/test/ci.sh）：node check-foes-3.mjs [url] [outDir] → 打印 JSON（errors 为空即通过），截图 foe3-*.png
/**
 * @module M05
 * @feature ES-FOE-01.t3
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends M05/ES-FOE-01, config/foes.js, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
const begin = async (main = 'laser', trials = ['foes'], stage = 1) => {
  await S.start(trials, { stage, main });
  await page.evaluate(() => {
    const { T } = window, { g, p } = T; T.still(); p.stats.critChance = 0; if (T.enc) T.enc.update = () => {}; g.enemies.releaseAll(); T.hurt = []; p.takeDamage = (n, kind, name) => { T.hurt.push([+g.run.time.toFixed(2), name]); };
    T.put = (type, x, y, o = {}) => { const e = g.enemies.spawn(type, p.x + x, p.y + y, 1); e.hp = e.maxHp = 1e6; return Object.assign(e, o); };
    T.hit = (el, e, n = 10) => g.weapons.owned.get(T.ids[el]).hit(e, n, p.x, p.y, 0, { noTrait: true });
    T.cut = (e, n = 100) => { const h = e.hp; g.combat.damage(e, n, {}); return Math.round(h - e.hp); };
    T.until = (f, s = 8) => { for (let i = 0; i < s * 60; i++) { if (f()) return +(i / 60).toFixed(2); T.go(1 / 60); } return -1; };
    T.live = (t) => g.enemies.list.filter((e) => e.typeId === t && !e.dead);
    T.shots = () => g.behaviors.shots.filter((s) => s.life > 0);
  });
};
try {
  // ---- 轮到的时候真的来 ----
  await begin('laser', ['foes'], 4); // 第 4 关从石傀轮起
  R.plan = await page.evaluate(() => {
    const { T } = window, { g } = T, o = {};
    for (const [t, k] of [[44.5, 'stalker'], [300.5, 'carrier'], [332.5, 'priest']]) { g.run.time = t; g.bosses.boss = null; g.bosses.schedule = []; /* 首领时间是算出来的，改不了，只能把表清空 */ g.foes.t = -1; T.go(1.2); o[k] = T.live(k).length; g.enemies.releaseAll(); } return o;
  });
  R.seen = await page.evaluate(async () => { const { FOES } = await import('./src/config/foes.js'), { stageAt } = await import('./src/config/stages.js'), { TIDE } = await import('./src/config/intel.js'), all = new Set(FOES.order.flat()), o = []; for (let a = 1; a <= 5; a++) { const s = new Set(); for (let n = a; n < a + 3; n++) { const end = stageAt(n).duration - TIDE.before; for (let i = 0; FOES.from + i * FOES.every < end; i++) FOES.order[(i + (n - 1) * FOES.shift) % FOES.order.length].forEach((k) => s.add(k)); } o.push(s.size); } return [all.size, ...o]; });
  A(R.seen[0] === 9 && R.seen.slice(1).every((n) => n === 9), `连着三关见不全九种 ${R.seen}`);
  A(R.plan.carrier === 2 && R.plan.priest === 1 && R.plan.stalker === 3, `来的时间 ${JSON.stringify(R.plan)}`);
  // ---- 运兵虫 ----
  await begin('trail');
  R.carrier = await page.evaluate(() => {
    const { T } = window, { g, p } = T, F = g.foes, o = {}; let e = T.put('carrier', 250, 0, { bT: 0.1 }); e.speed = 0;
    o.open = T.until(() => e.bState === 1) >= 0; T.go(0.05); o.soft = T.cut(e); T.until(() => e.bState === 3); o.brood = T.live('larva').length; const l = T.live('larva')[0]; o.near = Math.min(...T.live('larva').map((x) => Math.round(Math.hypot(x.x - p.x, x.y - p.y)))) > 150;
    const gem = g.xp.pool.active.length, coin = g.coins.pool ? g.coins.pool.active.length : 0, k0 = g.run.kills; for (const x of T.live('larva')) g.combat.kill(x); o.free = [g.run.kills - k0, g.xp.pool.active.length - gem, (g.coins.pool ? g.coins.pool.active.length : 0) - coin, F.bodies.length].join();
    T.until(() => e.bState === 0); T.go(0.05); o.hard = T.cut(e); for (let i = 0; i < 3; i++) { T.until(() => e.bState === 1, 8); T.until(() => e.bState === 3, 3); } T.go(8); o.rounds = F.stats.broods; g.enemies.releaseAll();
    e = T.put('carrier', 250, 0, { bT: 0.1 }); e.speed = 0; e.rustT = 5; const b = F.stats.broods; T.until(() => e.bState === 4); T.go(0.05); o.jam = [T.live('larva').length, F.stats.broods - b, F.stats.jams].join(); g.enemies.releaseAll();
    e = T.put('carrier', 250, 0, { bT: 9 }); e.speed = 0; for (let i = 0; i < 12; i++) g.combat.status.poisonStack(e, 1, 5, 10); o.rust = e.rustT > 0; g.enemies.releaseAll(); return o; // 真的毒叠够了会锈
  });
  { const o = R.carrier; A(o.open && o.soft === 130 && o.brood === 4 && o.near && o.free === '4,0,0,0' && o.hard === 100 && o.rounds === 3 && o.jam === '0,0,1' && o.rust, `运兵虫 ${JSON.stringify(o)}`); }
  // ---- 缝魂祭司 ----
  await begin('laser');
  R.priest = await page.evaluate(() => {
    const { T } = window, { g, p } = T, F = g.foes, o = {}; T.learn('fire', 1); T.still();
    const set = (x = 300) => { g.enemies.releaseAll(); F.bodies.length = 0; const e = T.put('priest', 320, 0, { bT: 0.05 }); e.speed = 0; const s = T.put('slime', x, 120); g.combat.kill(s); return e; };
    let e = T.put('priest', 320, 0, { bT: 0.05 }); e.speed = 0; T.go(1); o.idle = e.bState; // 没有倒下的就不举杖
    e = set(); T.until(() => e.bState === 1, 2); o.at = [Math.round(e.bX - p.x), Math.round(e.bY - p.y)].join(); o.spot = e.spotT > 0; T.until(() => e.bState === 3, 3); T.go(0.02); const r = T.live('slime')[0]; o.up = r ? [r.free, r.xpValue, Math.round((r.hp / r.maxHp) * 100), F.stats.raised].join() : 'none';
    const gem = g.xp.pool.active.length; g.combat.kill(r); o.gem = g.xp.pool.active.length - gem; o.twice = F.bodies.length; // 拉起来的再倒下：不给经验，也不再拉
    e = set(); T.until(() => e.bState === 1, 2); for (let i = 0; i < 3; i++) T.hit('light', e, 1); T.go(0.05); o.light = [e.bState, F.stats.cut, T.live('slime').length].join();
    e = set(); T.until(() => e.bState === 1, 2); for (let i = 0; i < 3; i++) T.hit('fire', e, 1); T.go(0.05); o.tap = e.bState; g.combat.damage(e, e.maxHp * 0.15, {}); T.go(0.05); o.burst = [e.bState, F.stats.cut].join(); // 别的技能：光碰几下不算，打疼了才断
    e = set(20); T.go(1); o.face = e.bState; g.enemies.releaseAll(); return o; // 倒在主角脚边的不拉
  });
  { const o = R.priest; A(o.idle === 0 && o.at === '300,120' && o.spot && o.up === 'true,0,50,1' && o.gem === 0 && o.twice === 0 && o.light === '3,1,0' && o.tap === 1 && o.burst === '3,2' && o.face === 0, `缝魂祭司 ${JSON.stringify(o)}`); }
  // ---- 围猎石傀 ----
  await begin('voidorb');
  R.stalker = await page.evaluate(() => {
    const { T } = window, { g, p } = T, B = g.behaviors, o = {};
    const set = (r = 330) => { g.enemies.releaseAll(); const team = { st: 0, t: 0, list: [], px: p.x, py: p.y, lost: false }, l = [0, 1, 2].map((i) => { const a = 0.4 + i * 2.094, e = T.put('stalker', Math.cos(a) * r, Math.sin(a) * r, { bX: a, team }); team.list.push([e, e.serial]); return e; }); return [team, l]; };
    let [team, l] = set(); o.warn = T.until(() => team.st === 1) >= 0; const d0 = Math.min(...l.map((e) => Math.hypot(e.x - p.x, e.y - p.y))); o.far = d0 > 180; T.until(() => team.st === 2, 2); T.go(0.6); o.close = d0 - Math.min(...l.map((e) => Math.hypot(e.x - p.x, e.y - p.y))) > 50; T.until(() => team.st === 3, 3); o.rest = T.until(() => team.st === 0, 4) > 2; o.lostNo = l[0].openUp;
    [team, l] = set(); T.until(() => team.st === 1); l[0].x = l[1].x + 30; l[0].y = l[1].y; T.go(0.05); o.break = [team.st, team.lost, B.stats.scattered].join(); T.go(0.05); o.soft = T.cut(l[2]); [team, l] = set(); T.until(() => team.st === 2); T.go(0.2); o.mid = []; for (const i of [0, 1, 2]) { [team, l] = set(); T.until(() => team.st === 2); T.go(0.2); l[i].pin = true; T.go(2 / 60); o.mid.push([team.st, team.lost].join()); } o.mid = o.mid.join(' '); // 拉到一堆：散了，多掉血
    [team, l] = set(); g.combat.kill(l[0]); g.combat.kill(l[1]); T.go(3); o.last = team.st; const q = Math.hypot(l[2].x - p.x, l[2].y - p.y); T.go(1); o.chase = Math.hypot(l[2].x - p.x, l[2].y - p.y) < q || q < 60; // 只剩一只：就是追
    [team, l] = set(); T.until(() => team.st === 2, 6); T.hurt.length = 0; for (let i = 0; i < 90; i++) { p.sprite.x += Math.cos(0.4 + 1.047) * 3.3; p.sprite.y += Math.sin(0.4 + 1.047) * 3.3; T.go(1 / 60); } o.out = T.hurt.length; g.enemies.releaseAll(); return o; // 合拢时从空档跑出去
  });
  { const o = R.stalker; A(o.warn && o.far && o.close && o.rest && o.lostNo === 1 && o.break === '3,true,1' && o.soft === 120 && o.mid === '3,true 3,true 3,true' && o.last === 0 && o.chase && o.out === 0, `围猎石傀 ${JSON.stringify(o)}`); }
  // 真的黑洞能拉散
  await begin('voidorb');
  R.pull = await page.evaluate(() => {
    const { T } = window, { g, p } = T, B = g.behaviors, w = g.weapons.owned.get('voidorb'); delete w.update; w.level = 5; let n = 0, pins = 0;
    for (let k = 0; k < 6; k++) { g.enemies.releaseAll(); const team = { st: 0, t: 0, list: [], px: p.x, py: p.y, lost: false }; for (let i = 0; i < 3; i++) { const a = k + i * 2.094, e = T.put('stalker', Math.cos(a) * 300, Math.sin(a) * 300, { bX: a, team }); team.list.push([e, e.serial]); } for (let t = 0; t < 480; t++) { T.go(1 / 60); if (team.list.some(([x]) => x.covered || x.roomTo === 0)) pins++; } n++; } return [n, B.stats.closes || 0, B.stats.scattered || 0, pins];
  });
  A(R.pull[2] >= 1, `黑洞拉散 ${R.pull}`);
  // ---- 出生不贴脸、九种同屏 ----
  await begin();
  R.birth = await page.evaluate(() => {
    const { T } = window, { g, p } = T, F = g.foes, o = {}, put = F.put.bind(F); let list = []; F.put = (...a) => { const e = put(...a); if (e) list.push([Math.hypot(e.x - p.x, e.y - p.y), Math.abs(e.x - p.x) < 360 && Math.abs(e.y - p.y) < 640]); return e; };
    for (const k of ['carrier', 'priest', 'stalker']) { list = []; for (let i = 0; i < 12; i++) { g.enemies.releaseAll(); p.sprite.x += 140 * Math.cos(i); p.sprite.y += 140 * Math.sin(i); F.send(k); } o[k] = [list.length, Math.round(Math.min(...list.map((x) => x[0]))), list.filter((x) => x[1]).length]; } g.enemies.releaseAll(); F.put = put; return o;
  });
  for (const [k, v] of Object.entries(R.birth)) A(v[0] >= 12 && v[1] >= 330 && v[2] === 0, `出生贴脸 ${k} ${v}`);
  R.all = await page.evaluate(() => {
    const { T } = window, { g, p } = T, kinds = ['flea', 'rhino', 'skate', 'fluff', 'stove', 'needler', 'carrier', 'priest', 'stalker']; let bad = 0; for (const k of kinds) g.foes.send(k); for (const e of g.enemies.list) e.hp = e.maxHp = 1e6;
    for (let i = 0; i < 300; i++) { T.go(0.05); if (i % 20 === 0) g.combat.kill(T.mob(200, 200)); for (const e of g.enemies.list) if (!e.dead && ![e.x, e.y, e.hp, e.openUp, e.scaleX, e.rotation].every(Number.isFinite)) bad++; } const o = [bad, g.enemies.count]; g.enemies.releaseAll(); g.behaviors.clear(); return o;
  });
  A(R.all[0] === 0 && R.all[1] > 30, `九种同屏 ${R.all}`);
  // ---- 看画面 ----
  const look = async (name, f) => { await begin(); await page.evaluate(f); await S.shot(name, 300); };
  await look('foe3-carrier', () => { const { T } = window; const e = T.put('carrier', 190, -200, { bT: 0.05 }); T.put('carrier', -200, 190, { rustT: 9, bT: 0.05 }); T.until(() => e.bState === 3); T.go(0.3); });
  await look('foe3-priest', () => { const { T } = window, { g } = T; const e = T.put('priest', -210, -260, { bT: 0.05 }); e.speed = 0; T.put('slime', 60, -300); const s = T.put('slime', 90, -190); T.go(0.03); g.combat.kill(s); T.until(() => e.bState === 1); T.go(0.9); });
  await look('foe3-stalker', () => { const { T } = window, { p } = T; const team = { st: 0, t: 0, list: [], px: p.x, py: p.y, lost: false }; for (let i = 0; i < 3; i++) { const a = 0.5 + i * 2.094, e = T.put('stalker', Math.cos(a) * 270, Math.sin(a) * 270, { bX: a, team }); team.list.push([e, e.serial]); } T.until(() => team.st === 1); T.go(0.6); });
  await page.evaluate(() => { const s = window.__ES.scene, g = s.getScene('Game'); g.scene.launch('Lab', { gs: g }); }); await page.waitForTimeout(600); await S.shot('foe3-lab', 300);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
