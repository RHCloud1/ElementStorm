// 土打飞行怪减半（ES-AIR-01，T-188，试验 air，默认关）：地刺、岩脊、泥浪、升柱、磐石射线的岩刺打蝙蝠 / 雷灵 / 小眼魔只算一半（融合只减土的那一份），不晕、不打断、不截停；地上的怪、落地的剪翼鳐、首领、反震都是全额；训练场按钮能开关，提示只出一次
// 用法（CI：tools/test/ci.sh）：node check-earth-air.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M03
 * @feature ES-AIR-01.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends M03/ES-AIR-01, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = { 各招: {} };
// 一招打一圈混着的怪：记下地面来源的每一笔（哪种怪、哪种元素、多少），同一种怪同一元素取最大的一笔
const cast = (key, soft) => page.evaluate(([key, soft]) => {
  const { g, p, w } = T, [kind, id] = key.split(':'); g.combat.airSoft = soft; p.stats.critChance = 0; g.combat.elementBias = null; g.combat.showNumber = () => {}; g.onDiscover = () => {}; if (T.enc) T.enc.update = () => {}; T.Rng.seed(77);
  const host = T.learn(kind === 'fuse' ? id.split('+')[0] : 'earth'); let it; if (kind === 'fuse') { T.learn(id.split('+')[1]); if (!T.fuse(id)) throw new Error('融不出来 ' + id); it = [...w.owned.values()].find((i) => i.fusion); } else { it = w.owned.get('guard') || w.mainInst; it.level = 5; if (kind === 'spec') { const c = T.u.candidates().filter((c) => c.kind === 'spec' && c.id === 'guard')[+id]; T.u.apply(c); it = w.owned.get('guard') || w.mainInst; } } void host;
  for (const x of w.owned.values()) if (x !== it) x.update = () => {}; if (w.mainInst && w.mainInst !== it) w.mainInst.update = () => {}; if (w.kept && w.kept !== it) w.kept.update = () => {};
  const mobs = []; let i = 0; for (let k = 0; k < 4; k++) for (const type of ['slime', 'bat', 'wisp', 'eyeling', 'skate']) { const a = (i++ / 20) * Math.PI * 2; const e = T.mob(Math.cos(a) * 75, Math.sin(a) * 75, { type, hp: 1e5 }); e.keep = [e.x, e.y]; mobs.push(e); }
  const top = {}, stun = {}; let ground = false; const hit = g.combat.hit, dmg = g.combat.damage;
  g.combat.hit = function (e, n, o) { ground = !!o.ground; try { return hit.call(this, e, n, o); } finally { ground = false; } };
  g.combat.damage = function (e, n, o) { if (ground && o && o.direct) { const k = e.typeId + ' ' + (o.element || o.fx); top[k] = Math.max(top[k] || 0, n); } return dmg.call(this, e, n, o); };
  for (let t = 0; t < 480; t++) { for (const e of mobs) { e.hp = e.maxHp; const off = id === 'earth+light' && e.typeId !== (t < 240 ? 'slime' : 'bat') ? 400 : 0; e.x = e.keep[0] + off; e.y = e.keep[1] + off; /* 光束只盯一只：先只放史莱姆，再只放蝙蝠 */ if (e.typeId === 'skate') { e.high = false; e.alt = 0; } e.stun = 0; } g.snapT = 1e9; g.step(0, 1000 / 60); for (const e of mobs) if (e.stun > 0) stun[e.typeId] = (stun[e.typeId] || 0) + 1; }
  delete g.combat.hit; delete g.combat.damage; return { top, stun };
}, [key, soft]);
try {
  for (const key of ['lv:5', 'spec:0', 'spec:1', 'fuse:earth+ice', 'fuse:earth+void', 'fuse:earth+light', 'fuse:earth+water', 'fuse:earth+thunder']) {
    const o = {}; for (const soft of [false, true]) { await S.start([], { stage: 1, main: key === 'lv:5' || key.startsWith('spec') ? 'guard' : 'flame', seed: 4 }); o[soft ? '半' : '全'] = await cast(key, soft); }
    const r = (R.各招[key] = { 倍数: {}, 晕: [o.全.stun, o.半.stun] }); for (const k of Object.keys(o.全.top)) r.倍数[k] = +((o.半.top[k] || 0) / o.全.top[k]).toFixed(2);
    const K = Object.entries(r.倍数); A(K.some(([k]) => k === 'bat earth') && K.some(([k]) => k === 'slime earth'), `${key} 没打出地面伤害 ${JSON.stringify(r.倍数)}`);
    for (const [k, m] of K) { const [type, el] = k.split(' '), want = el === 'earth' && ['bat', 'wisp', 'eyeling'].includes(type) ? 0.5 : 1; A(Math.abs(m - want) < 0.03, `${key} 打 ${k} 是 ${m} 倍，该是 ${want}`); }
    A(!o.半.stun.bat || key.startsWith('fuse'), `${key} 减半时蝙蝠还被晕住 ${JSON.stringify(o.半.stun)}`); A((o.半.stun.slime || 0) > 0 || !(o.全.stun.slime > 0), `${key} 地上的怪晕不住了`);
  }
  // 反震、打断、磐心截停
  await S.start([], { stage: 1, main: 'guard', seed: 4 });
  R.别的 = await page.evaluate(() => {
    const { g, p, w } = T, o = {}, C = g.combat, bat = T.mob(60, 0, { type: 'bat', hp: 1e5 }), wisp = T.mob(-60, 0, { type: 'wisp', hp: 1e5 }), wolf = T.mob(0, 60, { type: 'wolf', hp: 1e5 }); p.stats.critChance = 0; const inst = w.mainInst, one = (e, ex) => { const h = e.hp; inst.hit(e, 100, p.x, p.y, 0, ex); return h - e.hp; };
    let cut = 0; const it0 = g.behaviors.interrupt; g.behaviors.interrupt = (e) => { cut++; return it0.call(g.behaviors, e); };
    for (const soft of [false, true]) { C.airSoft = soft; bat.poison = bat.rustT = 0; cut = 0; one(wisp, { ground: true }); const c1 = cut; one(wolf, { ground: true }); o[soft ? '半' : '全'] = { 直接: C.aloft(bat) && one(bat, {}) === one(bat, {}) ? 1 : 0, 打断雷灵: c1, 打断狼: cut - c1, 算在空中: [bat, wisp, wolf].map((e) => +C.aloft(e)).join('') }; }
    const a = one(bat, {}); C.airSoft = false; const b = one(bat, {}); o.直接打击倍数 = +(a / b).toFixed(2); C.airSoft = true; bat.boss = true; o.首领 = C.aloft(bat); bat.boss = false; delete g.behaviors.interrupt; return o;
  });
  A(R.别的.直接打击倍数 === 1 && !R.别的.首领 && R.别的.半.打断雷灵 === 0 && R.别的.全.打断雷灵 === 1 && R.别的.半.打断狼 === 1 && R.别的.半.算在空中 === '110' && R.别的.全.算在空中 === '000', `直接打击、打断或首领不对 ${JSON.stringify(R.别的)}`);
  // 训练场：默认全额，按钮来回切，提示只出一次，开关记在试验里
  await page.evaluate(() => { const sc = window.__ES.scene; sc.getScenes(true)[0].scene.start('Game', { stage: 1, main: 'guard', training: true, kit: { main: 'guard', els: ['earth'], goals: [] } }); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'), h = window.__ES.scene.getScene('Hud'); return g?.sys.isActive() && g.training?.asked && g.weapons.owned.size === 1 && h.airBtn; }, null, { timeout: 30000, polling: 100 });
  R.训练场 = await page.evaluate(async () => {
    const { Trials } = await import('./src/systems/trials.js'), g = window.__ES.scene.getScene('Game'), h = window.__ES.scene.getScene('Hud'), b = h.airBtn, o = { 开头: h.airText.text, 挡摇杆: g.inputCtl.blocker(b.x, b.y) }, told = []; const say = h.showDiscovery.bind(h); h.showDiscovery = (t) => { told.push(t); say(t); };
    const tap = () => { const q = { id: 1, downTime: 5, x: b.x, y: b.y, wasCanceled: false }; b.emit('pointerdown', q); b.emit('pointerup', q); };
    while (h.gs.training.set.name !== '小怪潮') g.training.nextFoes(); tap(); o.按一下 = [h.airText.text, g.combat.airSoft, Trials.picked().includes('air')].join(); g.scene.pause(); for (let i = 0; i < 600; i++) { g.snapT = 1e9; g.step(0, 1000 / 60); } o.提示 = told.filter((t) => t.includes('空中')); g.scene.resume(); return o;
  });
  await S.shot('earth-air', 900);
  R.训练场.再按 = await page.evaluate(async () => { const { Trials } = await import('./src/systems/trials.js'), g = window.__ES.scene.getScene('Game'), h = window.__ES.scene.getScene('Hud'), b = h.airBtn, q = { id: 2, downTime: 9, x: b.x, y: b.y, wasCanceled: false }; b.emit('pointerdown', q); b.emit('pointerup', q); return [h.airText.text, g.combat.airSoft, Trials.picked().includes('air')].join(); });
  A(R.训练场.开头 === '土打飞行：全额' && R.训练场.挡摇杆 && R.训练场.按一下 === '土打飞行：减半,true,true' && R.训练场.提示.length === 1 && R.训练场.再按 === '土打飞行：全额,false,false', `训练场的开关不对 ${JSON.stringify(R.训练场)}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
