// 元素生态（ES-KIN-01，试验 kin）：水 → 火焰小鬼不吐火、爆裂虫点不着；火 → 冰怪留一滩水，每只只湿一次；电 → 水蛭一群一起停；
// 别的元素、别的怪、首领没有反应；同一只有间隔；没打开时行为和伤害不变。用法（CI：tools/test/ci.sh）：node check-kin.mjs [url] [outDir]
/**
 * @module M05
 * @feature ES-KIN-01.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends M05/ES-KIN-01, tools/test/lib/sandbox.js
 * @verify tools/test/check-kin.mjs
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
const begin = async (trials) => {
  await S.start(trials, { stage: 3, main: 'flame' });
  await page.evaluate(() => {
    const { T } = window, { g, p } = T; for (const el of ['water', 'thunder', 'ice']) T.learn(el, 1); T.still(); if (T.enc) T.enc.update = () => {}; g.enemies.releaseAll();
    T.hit = (el, e) => { const w = g.weapons.owned.get(T.ids[el]); w.hit(e, 5, p.x, p.y, 0, { noTrait: true }); };
    T.live = (type, x, y, o) => { const e = T.mob(x, y, { type, ...o }); e.hp = e.maxHp = 1e5; return e; };
  });
};
try {
  await begin(['kin']);
  R.douse = await page.evaluate(() => {
    const { T } = window, { g } = T, B = g.behaviors, o = {}, shots = () => B.stats.shots, imp = T.live('imp', 280, 0); imp.bT = 0.2;
    T.hit('water', imp); o.cool = +imp.coolT.toFixed(1); const s0 = shots(); T.go(2.5); o.quiet = shots() - s0; T.go(3); o.back = shots() - s0 > 0; g.enemies.releaseAll();
    const plain = T.live('imp', 280, 0); plain.bT = 0.2; T.hit('thunder', plain); const s1 = shots(); T.go(1); o.other = shots() - s1 > 0; g.enemies.releaseAll();
    const x = T.live('exploder', 60, 0); T.go(0.2); o.lit = x.bState; T.hit('water', x); o.out = x.bState; T.go(1.5); o.still = !x.dead && x.bState === 0; T.go(3); o.boom = x.dead; g.enemies.releaseAll();
    const el = T.live('imp', 280, 0, { elite: true }); T.hit('water', el); o.elite = +el.coolT.toFixed(1); o.n = g.kin.stats.douse; T.hit('water', el); o.again = g.kin.stats.douse; g.enemies.releaseAll(); return o;
  });
  { const o = R.douse; A(o.cool === 3 && o.quiet === 0 && o.back && o.other && o.lit === 1 && o.out === 0 && o.still && o.boom && o.elite === 1.5 && o.n === 3 && o.again === 3, `熄火 ${JSON.stringify(o)}`); }
  R.thaw = await page.evaluate(() => {
    const { T } = window, { g } = T, K = g.kin, o = {}, ice = T.live('crystal', 200, 0), near = T.live('slime', 230, 20), off = T.live('slime', 420, 0); for (const e of [ice, near, off]) e.def.behavior && (e.bT = 1e9); T.go(1 / 60);
    T.hit('fire', ice); o.pools = K.pools.length; T.go(0.1); o.wet = [near.wet > 0, off.wet > 0].join(); near.wet = 0; T.go(0.5); o.once = near.wet > 0; T.hit('fire', ice); o.gap = K.pools.length; T.go(3.5); o.dry = K.pools.length;
    const wolves = [...Array(9)].map((_, i) => T.live('wolf', -300 + i * 60, 260)); for (const w of wolves) { w.bT = 1e9; T.hit('fire', w); } o.most = K.pools.length; T.go(4); g.enemies.releaseAll(); return o;
  });
  { const o = R.thaw; A(o.pools === 1 && o.wet === 'true,false' && !o.once && o.gap === 1 && o.dry === 0 && o.most === 6, `融水 ${JSON.stringify(o)}`); }
  R.short = await page.evaluate(() => {
    const { T } = window, { g } = T, o = {}, es = [0, 1, 2, 3].map((i) => T.live('leech', 200 + i * 40, 0)), far = T.live('leech', 200, 300), slime = T.live('slime', 220, 40); T.go(1 / 60);
    T.hit('thunder', es[0]); o.stun = es.map((e) => e.stun > 0).join(); o.not = [far.stun > 0, slime.stun > 0].join(); o.n = g.kin.stats.short; T.go(0.7); o.free = es.every((e) => !(e.stun > 0)); T.hit('thunder', es[1]); o.gap = g.kin.stats.short; T.go(4); T.hit('thunder', es[1]); o.again = g.kin.stats.short; g.enemies.releaseAll();
    const b = T.live('imp', 200, 0); b.boss = true; const n = g.kin.stats.douse; T.hit('water', b); o.boss = g.kin.stats.douse === n; b.boss = false; g.enemies.releaseAll(); return o;
  });
  { const o = R.short; A(o.stun === 'true,true,true,true' && o.not === 'false,false' && o.n === 1 && o.free && o.gap === 1 && o.again === 2 && o.boss, `短路 ${JSON.stringify(o)}`); }
  await page.evaluate(() => { const { T } = window, { g } = T; const a = T.live('crystal', 150, -170), w = T.live('wolf', -150, -150); a.bT = w.bT = 1e9; T.live('slime', 175, -140); T.live('slime', -120, -120); T.live('imp', 0, -300); T.go(1 / 60); T.hit('fire', a); T.hit('fire', w); T.go(0.4); g.scene.resume(); });
  await S.shot('kin', 300);
  // 开关：打不相干的怪时完全一样；没打开时三种怪都不变
  const same = async (trials) => { await begin(trials); return page.evaluate(() => { const { T } = window, { g, Rng } = T; Rng.seed(9); const s = T.live('slime', 150, 0), i = T.live('imp', 280, 60), l = T.live('leech', 180, -60); i.bT = 0.5; T.go(1 / 60); for (const el of ['water', 'fire', 'thunder']) T.hit(el, s); T.go(1); const out = { d: Math.round((s.maxHp - s.hp) * 10), r: JSON.stringify(Rng.state()), on: g.kin.on }; T.hit('water', i); T.hit('thunder', l); out.off = [i.coolT, l.stun > 0, g.kin.pools.length].join(); return out; }); };
  const on = await same(['kin']), off = await same([]); R.same = { on, off };
  A(on.on && !off.on && on.d === off.d && on.r === off.r && off.off === '0,false,0' && on.off === '3,true,0', `开关 ${JSON.stringify(R.same)}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
