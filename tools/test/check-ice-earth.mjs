// 冰和土的分工（T-190）：冰补的那一下只有伤害（不推、不冻、不叠寒冷、不挂状态、不攒元素累积、不触发反应），多够 0 / 17 / 34 像素各量一遍；常规冰打断不了角锤犀和冰狼的冲锋，土能；主动大冰冻照样能救场；地刺不挡子弹，冰锥挡
// 用法（CI：tools/test/ci.sh）：node check-ice-earth.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M03
 * @feature ES-HASTE-02.r
 * @owner Claude（任务 T-190）
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends weapons/orbit.js ICE_EXTRA, weapons/guard.js, systems/behaviors.js, systems/shotblock.js, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = { 补伤: {}, 冲锋: {} };
// 冰满级、冷却六折，30 只 300 血的怪围上来打 30 秒；每次补伤前后把怪身上所有数字比一遍
const kill = (reach, cd, seed) => page.evaluate(async ([reach, cd, seed]) => {
  const { ICE_EXTRA } = await import('./src/weapons/orbit.js'); ICE_EXTRA.reach = reach; const { g, p, w } = T, it = w.mainInst; if (T.enc) T.enc.update = () => {}; g.xp.drop = () => {}; g.coins.drop = () => {}; g.onDiscover = () => {}; g.combat.showNumber = () => {}; it.level = 5; p.stats.critChance = 0; g.combat.elementBias = null; T.Rng.seed(seed * 7919); g.inputCtl.getDirection = () => ({ x: 0, y: 0 });
  const base = p.stats.cooldownMul, mobs = [], full = [], extra = [], changed = {}; let born = 0, kills = 0, froze = 0, react = 0, inBare = false;
  const add = () => { const a = born++ * 2.399 + seed * 0.71, d = born <= 30 ? 220 + born * 20 : 380 + ((born * 37) % 80), e = T.mob(Math.cos(a) * d, Math.sin(a) * d, { hp: 300 }); e.speed = e.def.speed; e.kbResist = 0; return e; }; for (let i = 0; i < 30; i++) mobs.push(add());
  g.combat.showReaction = (...a) => { if (inBare) react++; }; const fz = g.combat.status.freeze.bind(g.combat.status); g.combat.status.freeze = (...a) => { froze++; if (inBare) changed.冻结 = (changed.冻结 || 0) + 1; return fz(...a); };
  const nums = (e) => { const o = {}; for (const k of Object.keys(e)) if (typeof e[k] === 'number' || typeof e[k] === 'boolean') o[k] = e[k]; else if (e[k] && Object.getPrototypeOf(e[k]) === Object.prototype) for (const q of Object.keys(e[k])) if (typeof e[k][q] === 'number') o[k + '.' + q] = e[k][q]; return o; };
  const hit = it.hit; it.hit = function (e, d, x, y, k, o) { const far = Math.hypot(e.x - p.x, e.y - p.y); if (!(o && o.bare)) { full.push(far); return hit.call(it, e, d, x, y, k, o); } extra.push(far); const a = nums(e); inBare = true; hit.call(it, e, d, x, y, k, o); inBare = false; if (!e.dead) { const b = nums(e); for (const q of Object.keys(b)) if (a[q] !== b[q]) changed[q] = (changed[q] || 0) + 1; } };
  for (let i = 0; i < 1800; i++) { g.snapT = 1e9; p.stats.cooldownMul = base * cd; p.hp = p.stats.maxHp; g.step(0, 1000 / 60); for (let k = 0; k < mobs.length; k++) if (mobs[k].dead) { kills++; mobs[k] = add(); } }
  ICE_EXTRA.reach = 34; const far = (L) => Math.round(Math.max(0, ...L)); return { 圈: Math.round(it.stats.orbit * it.area), 打死: kills, 完整: full.length, 补: extra.length, 完整最远: far(full), 补最远: far(extra), 冻结: froze, 补时反应: react, 补时变了: changed };
}, [reach, cd, seed]);
// 一只会冲锋的怪从 300 外冲过来：冲锋有没有被打断、有没有卡角、冲到离主角多近
const dash = (main, type, press, wait = 0, core = false) => page.evaluate(([type, press, wait, core]) => {
  const { g, p, w } = T, it = w.mainInst; if (T.enc) T.enc.update = () => {}; it.level = 5; if (core) { const c = T.u.candidates().filter((c) => c.kind === 'spec' && c.id === it.id).find((c) => /磐心/.test(JSON.stringify(c))); if (!c) throw new Error('没有磐心'); T.u.apply(c); } p.stats.critChance = 0; g.combat.elementBias = null; g.inputCtl.getDirection = () => ({ x: 0, y: 0 }); g.onDiscover = () => {}; T.Rng.seed(11);
  const B = g.behaviors, o = { 冲: 0, 打断: 0, 冲完: 0, 卡角: 0, 最近: 9999, 冻住: 0 }, end = B.endDash.bind(B), cut = B.interrupt.bind(B); let why = null, on = false; B.endDash = (e, y) => { const r = end(e, y); if (r) { o.打断++; why = y; } return r; }; B.interrupt = (e) => cut(e);
  T.go(wait); const e = T.mob(300, 0, { type, hp: 1e6 }); e.speed = e.def.speed; e.kbResist = e.def.knockbackResist || 0;
  for (let i = 0; i < 1500; i++) { g.snapT = 1e9; e.hp = e.maxHp; p.hp = p.stats.maxHp; if (!e.dashing && !on && Math.hypot(e.x - p.x, e.y - p.y) < 180 && e.bState === 0) { e.x = p.x + 300; e.y = p.y; } const was = e.dashing, n = o.打断; g.step(0, 1000 / 60); if (e.dashing && !was) { o.冲++; if (press) { g.actives.cd = 0; } } if (e.dashing) o.最近 = Math.min(o.最近, Math.round(Math.hypot(e.x - p.x, e.y - p.y))); if (press && e.dashing && Math.hypot(e.x - p.x, e.y - p.y) < 220) { g.actives.cd = 0; g.actives.trigger(); } if (was && !e.dashing && o.打断 === n) o.冲完++; if (e.bState === 4) o.卡角++; if (e.frozen > 0 || e.freeze > 0) o.冻住++; }
  delete B.endDash; delete B.interrupt; o.谁打断的 = why; return o;
}, [type, press, wait, core]);
try {
  for (const cd of [0.84, 0.6]) for (const reach of [0, 17, 34]) { const L = []; for (const seed of [1, 2, 3, 4, 5, 6]) { await S.start([], { stage: 1, main: 'orbit', seed }); L.push(await kill(reach, cd, seed)); } const sum = (k) => L.reduce((n, r) => n + r[k], 0), ch = {}; for (const r of L) for (const [k, n] of Object.entries(r.补时变了)) ch[k] = (ch[k] || 0) + n;
    const r = (R.补伤[`冷却×${cd} 多够 ${reach}`] = { 打死: sum('打死'), 每局: L.map((r) => r.打死).join(), 完整: sum('完整'), 补: sum('补'), 圈: L[0].圈, 完整最远: Math.max(...L.map((r) => r.完整最远)), 补最远: Math.max(...L.map((r) => r.补最远)), 冻结: sum('冻结'), 反应: sum('补时反应'), 补时变了: ch });
    const bad = Object.keys(ch).filter((k) => !/^(hp|flash|flashT|hitT|hurtT|lastFrom[XY]|lastElement|lastElement2|orbit\w*|hpShowT|barT|_\w*|tint\w*|scale\w*|lastHit\w*)$/.test(k)); A(r.补 > 0 && bad.length === 0 && r.反应 === 0, `补的那一下多带了东西 ${JSON.stringify([bad.map((k) => [k, ch[k]]), r.反应, r.补])}`); }
  for (const type of ['rhino', 'wolf']) for (const [n, main, press] of [['冰', 'orbit', false], ['冰加主动', 'orbit', true], ['土', 'guard', false]].filter(([n]) => !(type === 'wolf' && n === '土'))) { await S.start([], { stage: 1, main, seed: 3 }); const r = (R.冲锋[`${type} ${n}`] = await dash(main, type, press)); A(r.冲 > 0, `${type} ${n} 没冲起来 ${JSON.stringify(r)}`);
    if (n === '冰') A(r.打断 === 0 && r.冲完 > 0 && r.卡角 === 0, `常规冰把 ${type} 的冲锋打断了 ${JSON.stringify(r)}`); else A(r.打断 > 0, `${n} 没截住 ${type} ${JSON.stringify(r)}`); }
  // 震地隔一阵才有一次，冰狼冲得短：错开八种起手时刻，数截住几成；「磐心」在身边一圈专门截停，该次次截住
  for (const [n, core] of [['土', false], ['磐心', true]]) { const L = []; for (let k = 0; k < 8; k++) { await S.start([], { stage: 1, main: 'guard', seed: 3 + k }); L.push(await dash('guard', 'wolf', false, k * 0.37, core)); } R.冲锋[`wolf ${n}`] = { 冲: L.reduce((n, r) => n + r.冲, 0), 打断: L.reduce((n, r) => n + r.打断, 0), 最近: L.map((r) => r.最近).join() }; }
  A(R.冲锋['wolf 土'].打断 > 0 && R.冲锋['wolf 磐心'].打断 >= R.冲锋['wolf 磐心'].冲 * 0.95, `土截冰狼不对 ${JSON.stringify([R.冲锋['wolf 土'], R.冲锋['wolf 磐心']])}`);
  A(R.冲锋['rhino 土'].卡角 > 0, `土没把角锤犀卡住 ${JSON.stringify(R.冲锋['rhino 土'])}`);
  // 子弹：站着不动，八个方向各飞来一颗，数挡掉几颗
  for (const main of ['orbit', 'guard']) { await S.start([], { stage: 1, main, seed: 3 }); (R.子弹 ||= {})[main] = await page.evaluate(() => { const { g, p, w } = T, B = g.behaviors; if (T.enc) T.enc.update = () => {}; w.mainInst.level = 5; g.onDiscover = () => {}; const b0 = g.shotsBlocked || 0, e = T.mob(330, 0, { type: 'toad', hp: 1e9 }); let n = 0; for (let k = 0; k < 40; k++) { const a = (k / 40) * Math.PI * 2; e.x = p.x + Math.cos(a) * 330; e.y = p.y + Math.sin(a) * 330; e.bState = 0; e.bT = 99; B.shoot(e, e.def.behavior, -Math.cos(a), -Math.sin(a)); n++; for (let i = 0; i < 20; i++) { e.bT = 99; g.snapT = 1e9; g.step(0, 1000 / 60); } } T.go(2); return { 打来: n, 挡掉: (g.shotsBlocked || 0) - b0 }; }); }
  A(R.子弹.orbit.挡掉 > 10 && R.子弹.guard.挡掉 === 0, `挡子弹的分工不对 ${JSON.stringify(R.子弹)}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
