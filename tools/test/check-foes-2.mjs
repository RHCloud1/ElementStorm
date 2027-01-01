// 九系猎场第二批（ES-FOE-01，试验 foes）：霜绒的队形、壳、侧面；炭炉兽蓄热、喷一扇、浇灭；棘针射手画线、错开、挡针；出生不贴脸；轮到它们时真的来
// 用法（CI：tools/test/ci.sh）：node check-foes-2.mjs [url] [outDir] → 打印 JSON（errors 为空即通过），截图 foe2-*.png
/**
 * @module M05
 * @feature ES-FOE-01.t2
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
const begin = async (main = 'laser', trials = ['foes']) => {
  await S.start(trials, { stage: 1, main });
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
  // ---- 轮到的时候真的来，血从平常的怪里扣 ----
  await begin();
  R.plan = await page.evaluate(() => {
    const { T } = window, { g } = T, o = {};
    for (const [t, k] of [[140.5, 'fluff'], [204.5, 'stove'], [236.5, 'needler']]) { g.run.time = t; T.go(0.1); const a = g.spawner.acc; T.go(1); o[k] = [T.live(k).length, g.spawner.acc < a].join(); g.enemies.releaseAll(); } return o;
  });
  A(R.plan.fluff === '12,true' && R.plan.stove === '2,true' && R.plan.needler === '3,true', `来的时间 ${JSON.stringify(R.plan)}`);
  // ---- 霜绒 ----
  R.fluff = await page.evaluate(() => {
    const { T } = window, { g, p } = T, o = {}, F = g.foes; T.learn('fire', 1); T.learn('ice', 1); T.still();
    const row = (n = 3, x = 250) => { g.enemies.releaseAll(); const l = []; for (let i = 0; i < n; i++) { const e = T.put('fluff', x + i * 46, 0); e.speed = 0; F.line(e, l[i - 1]); l.push(e); } T.go(0.05); return l; };
    let l = row(); o.ward = l.map((e) => T.cut(e)).join(); // 排头有壳，后面的被挡着
    p.sprite.y += 600; T.go(0.05); o.side = l.map((e) => T.cut(e)).join(); p.sprite.y -= 600; // 人绕到侧面：它转弯慢，没有壳挡着
    l = row(); for (const e of l) e.speed = e.def.speed; const x0 = p.x, y0 = p.y; o.flank = T.until(() => { const e = l[0], a = Math.atan2(p.y - e.y, p.x - e.x) + 1.571; p.sprite.x += Math.cos(a) * 3.3; p.sprite.y += Math.sin(a) * 3.3; return e.openUp === 1; }, 6); p.sprite.x = x0; p.sprite.y = y0; // 照主角的脚程（约 200 / 秒）绕着跑，几秒绕得到侧面
    l = row(); const full = l[0].shell; T.hit('ice', l[0], full * 0.3); o.chip = +(l[0].shell / full).toFixed(2); T.hit('fire', l[0], full * 0.1); o.fire = +(l[0].shell / full).toFixed(2); T.hit('ice', l[0], full); T.go(0.05); o.crack = [l[0].shell, F.stats.cracks, l[1].wet > 0].join(); o.open = l.map((e) => T.cut(e)).join();
    l = row(); g.combat.status.burn(l[0], 1, 5); const t = T.until(() => l[0].shell <= 0, 3); o.melt = [t > 0.6 && t < 1, F.stats.melts, l[1].wet > 0].join(); T.go(0.05); o.after = T.cut(l[1]);
    l = row(); g.combat.kill(l[0]); T.go(0.05); o.lost = T.cut(l[1]); // 排头死了，后面的没有壳
    g.enemies.releaseAll(); const e = T.put('fluff', 300, 0); T.go(0.1); p.sprite.y += 300; const a0 = e.bX; T.go(0.3); let d = e.bX - a0; d = Math.abs(Math.atan2(Math.sin(d), Math.cos(d))); o.turn = d > 0.15 && d < 0.27; p.sprite.y -= 300; g.enemies.releaseAll(); return o;
  });
  { const o = R.fluff; A(o.ward === '50,50,50' && o.side === '100,100,100' && o.flank > 0.5 && o.flank < 4 && Math.abs(o.chip - 0.7) < 0.03 && Math.abs(o.fire - 0.3) < 0.04 && o.crack === '0,1,false' && o.open === '100,100,100' && o.melt === 'true,1,true' && o.after === 100 && o.lost === 100 && o.turn, `霜绒 ${JSON.stringify(o)}`); }
  // ---- 炭炉兽 ----
  await begin('nova');
  R.stove = await page.evaluate(() => {
    const { T } = window, { g, p } = T, B = g.behaviors, o = {}; T.hurt.length = 0;
    let e = T.put('stove', 260, 0, { heat: 0.9 }); o.wind = T.until(() => e.bState === 1) > 0; p.sprite.y += 260; const by = e.bY; T.until(() => e.bState === 3); o.lock = e.bY === by; o.fan = T.shots().length; o.spark = T.shots()[0].from; T.go(1.2); o.miss = T.hurt.length; p.sprite.y -= 260; // 定了方向就不跟：往旁边走躲得开
    o.rest = [e.bState, T.cut(e)].join(); T.until(() => e.bState === 0); T.go(0.05); o.shut = T.cut(e); B.clear(); g.enemies.releaseAll();
    e = T.put('stove', 200, 0, { heat: 0.95 }); T.until(() => e.bState === 3); T.go(1.2); o.burn = T.hurt.some((h) => h[1] === '炭炉兽'); B.clear(); g.enemies.releaseAll();
    e = T.put('stove', 260, 0, { heat: 0.95 }); T.until(() => e.bState === 1); const v = B.stats.vents; T.hit('water', e, 1); T.go(0.1); o.out = [e.bState, e.heat, B.stats.vents === v, g.foes.stats.douses].join(); o.light = e.kbResist < 0; T.hit('water', e, 1); o.once = g.foes.stats.douses; o.cold = T.until(() => e.heat > 0, 5); o.heavy = +e.kbResist.toFixed(1); g.enemies.releaseAll();
    e = T.put('stove', 260, 0); const t = T.until(() => e.bState === 1, 6); o.heat = t > 3 && t < 3.5; g.combat.status.stun(e, 0.5); const bt = e.bT; T.go(0.3); o.hold = e.bT === bt; B.clear(); g.enemies.releaseAll(); return o;
  });
  { const o = R.stove; A(o.wind && o.lock && o.fan === 5 && o.spark === '炭炉兽' && o.miss === 0 && o.rest === '3,125' && o.shut === 100 && o.burn && o.out === '0,0,true,1' && o.light && o.once === 1 && o.cold > 2.5 && o.cold < 3.2 && o.heavy === 0.6 && o.heat && o.hold, `炭炉兽 ${JSON.stringify(o)}`); }
  // ---- 棘针射手 ----
  await begin('orbit');
  R.needler = await page.evaluate(() => {
    const { T } = window, { g, p } = T, B = g.behaviors, o = {}; T.hurt.length = 0;
    let e = T.put('needler', 310, 0, { bT: 0.1 }); T.until(() => e.bState === 1); o.none = T.shots().length; const at = []; let n = 0, s0 = B.stats.shots; for (let i = 0; i < 180 && at.length < 3; i++) { T.go(1 / 60); if (B.stats.shots > s0) { at.push(i / 60); s0 = B.stats.shots; } } o.gaps = at.slice(1).map((x, i) => +(x - at[i]).toFixed(1)).join(); o.back = e.bState; T.go(1.5); o.got = T.hurt.filter((h) => h[1] === '棘针射手').length; B.clear(); g.enemies.releaseAll();
    T.hurt.length = 0; e = T.put('needler', 310, 0, { bT: 0.1 }); T.until(() => e.bState === 1); for (let i = 0; i < 120; i++) { p.sprite.y += 3.4; T.go(1 / 60); } o.dodge = T.hurt.length; p.sprite.y -= 408; B.clear(); g.enemies.releaseAll(); // 看见线以后往旁边走（204 / 秒，比主角起步慢）
    e = T.put('needler', 310, 0, { bT: 0.1 }); T.until(() => e.bState === 2); g.combat.status.stun(e, 0.6); n = e.shotN; T.go(0.4); o.pause = e.shotN === n; T.until(() => e.bState === 0); o.rest = e.shotN; B.clear(); g.enemies.releaseAll(); return o;
  });
  { const o = R.needler; A(o.none === 0 && /^0\.[23],0\.[23]$/.test(o.gaps) && o.back === 0 && o.got >= 1 && o.dodge === 0 && o.pause && o.rest === 3, `棘针射手 ${JSON.stringify(o)}`); }
  // 冰晶真的挡得掉
  await begin('orbit');
  R.block = await page.evaluate(() => {
    const { T } = window, { g } = T, w = g.weapons.owned.get('orbit'); delete w.update; w.level = 5; const b0 = g.shotsBlocked; let n = 0;
    for (let k = 0; k < 6; k++) { const e = T.put('needler', 310 * Math.cos(k), 310 * Math.sin(k), { bT: 0.1 }); T.until(() => e.bState === 2); T.until(() => e.bState === 0); T.go(1.2); n += 3; g.enemies.releaseAll(); } return [n, g.shotsBlocked - b0];
  });
  A(R.block[1] >= 3, `冰晶挡针 ${R.block}`);
  // ---- 出生不贴脸 ----
  await begin();
  R.birth = await page.evaluate(() => {
    const { T } = window, { g, p } = T, F = g.foes, o = {}, put = F.put.bind(F); let list = []; F.put = (...a) => { const e = put(...a); if (e) list.push([Math.hypot(e.x - p.x, e.y - p.y), Math.abs(e.x - p.x) < 360 && Math.abs(e.y - p.y) < 640]); return e; };
    for (const k of ['fluff', 'stove', 'needler']) { list = []; for (let i = 0; i < 12; i++) { g.enemies.releaseAll(); p.sprite.x += 140 * Math.cos(i); p.sprite.y += 140 * Math.sin(i); F.send(k); } o[k] = [list.length, Math.round(Math.min(...list.map((x) => x[0]))), list.filter((x) => x[1]).length]; }
    g.enemies.releaseAll(); F.put = put; return o;
  });
  for (const [k, v] of Object.entries(R.birth)) A(v[0] >= 24 && v[1] >= 330 && v[2] === 0, `出生贴脸 ${k} ${v}`);
  // ---- 六种同屏 12 秒，各一只精英 ----
  R.all = await page.evaluate(() => {
    const { T } = window, { g, p } = T, all = []; ['flea', 'rhino', 'skate', 'fluff', 'stove', 'needler'].forEach((k, i) => { for (let j = 0; j < 4; j++) { const a = i * 1.05 + j * 0.25, e = T.put(k, Math.cos(a) * 320, Math.sin(a) * 320, { bT: 0.3 + j * 0.3 }); if (j === 0) e.elite = true; if (k === 'fluff') g.foes.line(e, j ? all[all.length - 1] : null); all.push(e); } });
    let bad = 0; for (let i = 0; i < 240; i++) { T.go(0.05); for (const e of all) if (![e.x, e.y, e.hp, e.openUp, e.heat, e.scaleX, e.scaleY, e.rotation].every(Number.isFinite) || Math.hypot(e.x - p.x, e.y - p.y) > 2500) bad++; } const o = [bad, all.filter((e) => !e.dead).length, all.length]; g.enemies.releaseAll(); g.behaviors.clear(); return o;
  });
  A(R.all[0] === 0 && R.all[1] === R.all[2], `六种同屏 ${R.all}`);
  // ---- 换一只怪：对象池不带上一只的壳、热、队 ----
  R.pool = await page.evaluate(() => { const { T } = window, { g } = T; const l = Array.from({ length: 40 }, (_, i) => T.put(i % 2 ? 'fluff' : 'stove', 400, i * 10, { shell: 9, heat: 1, cold: 2 })); l.forEach((e, i) => { e.lead = l[0]; e.openUp = 0.5; }); g.enemies.releaseAll(); const m = Array.from({ length: 40 }, (_, i) => T.put('slime', 400, i * 10)); const o = m.filter((e) => e.shell || e.heat || e.cold > 0 || e.lead || e.openUp !== 1).length; g.enemies.releaseAll(); return o; });
  A(R.pool === 0, `对象池 ${R.pool}`);
  // ---- 看画面 ----
  const look = async (name, f) => { await begin(); await page.evaluate(f); await S.shot(name, 300); };
  await look('foe2-fluff', () => { const { T } = window, { g } = T; const l = []; for (let i = 0; i < 12; i++) { const e = T.put('fluff', ((i % 3) - 1) * 46, -190 - Math.floor(i / 3) * 46); g.foes.line(e, l[i - 3]); l.push(e); } T.go(0.3); });
  await look('foe2-stove', () => { const { T } = window; const a = T.put('stove', -190, -230, { heat: 0.95 }); T.put('stove', 210, 180, { heat: 0.5 }); T.until(() => a.bState === 1 && a.bT < 0.15); });
  await look('foe2-stove-fire', () => { const { T } = window; const a = T.put('stove', -170, -260, { heat: 0.95 }); T.until(() => a.bState === 3); T.go(0.35); });
  await look('foe2-needler', () => { const { T } = window; for (let i = 0; i < 3; i++) T.put('needler', Math.cos(i * 2.1 + 0.5) * 290, Math.sin(i * 2.1 + 0.5) * 290, { bT: 0.1 + i * 0.35 }); const e = T.live('needler')[0]; T.until(() => e.shotN === 2); T.go(0.1); });
  await page.evaluate(() => { const s = window.__ES.scene, g = s.getScene('Game'); g.scene.launch('Lab', { gs: g }); }); await page.waitForTimeout(600); await S.shot('foe2-lab', 300);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
