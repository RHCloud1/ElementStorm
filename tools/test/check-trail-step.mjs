// 毒系铺路和帧率无关（ES-TRAIL-01，T-185）：纯毒、毒暗走同一条路线，30 / 60 / 120 帧铺的滩数差不超过 1，相邻两滩隔 26 像素；转弯、变速照样；站着、倒下、传送不铺；一帧跨几段补齐；对打不死的怪伤害接近；顺便记旧算法会铺几滩
// 用法（CI：tools/test/ci.sh）：node check-trail-step.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M03
 * @feature ES-TRAIL-01.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends M03/ES-TRAIL-01, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = { 路线: {} };
// 走 12 秒：直走 4 秒、转圈 4 秒、之后每秒换一次快慢。位置按时间直接摆，几种帧率走的是同一条路线
const walk = (fps, fused) => page.evaluate(([fps, fused]) => {
  const { g, p, w } = T, it = fused ? [...w.owned.values()].find((i) => i.fusion) : w.mainInst, at = [], drop = it.drop.bind(it), dt = 1 / fps, V = 230, x0 = p.x, y0 = p.y; if (T.enc) T.enc.update = () => {}; it.level = 5; p.stats.critChance = 0; g.combat.elementBias = null; g.combat.showNumber = () => {}; g.onDiscover = () => {};
  it.drop = (x, y) => { at.push([x, y - 18]); drop(x, y); };
  const line = 4 * V, r = 150, pos = (t) => { if (t <= 4) return [V * t, 0]; if (t <= 8) { const a = ((t - 4) * V) / r; return [line + Math.sin(a) * r, r - Math.cos(a) * r]; } const a = (4 * V) / r, k = t - 8, n = Math.floor(k), s = [1, 0.5, 1.4, 0.8]; let far = 0; for (let i = 0; i < n; i++) far += s[i % 4]; far += s[n % 4] * (k - n); return [line + Math.sin(a) * r - far * V, r - Math.cos(a) * r]; };
  const mobs = [], moved = new Set(), per = []; for (let i = 0; i < 24; i++) { const [x, y] = pos(0.3 + i * 0.49); mobs.push(T.mob(x + ((i * 37) % 60) - 30, y + ((i * 53) % 60) - 30, { hp: 5000 })); const e = mobs[i]; e.keep = [e.x, e.y]; } const hit = it.hit.bind(it); it.hit = (e, ...a) => { const k = mobs.indexOf(e); per[k] = (per[k] || 0) + 1; return hit(e, ...a); };
  let old = 0, acc = 0, last = [0, 0], line4 = 0; g.inputCtl.getDirection = () => ({ x: 0, y: 0 });
  for (let i = 1; i <= 12 * fps; i++) { const q = pos(i * dt); p.sprite.setPosition(x0 + q[0], y0 + q[1]); g.snapT = 1e9; p.hp = p.stats.maxHp; for (const e of mobs) { if (Math.hypot(e.x - e.keep[0], e.y - e.keep[1]) > 1) moved.add(mobs.indexOf(e)); e.x = e.keep[0]; e.y = e.keep[1]; e.hp = e.maxHp; } g.step(0, 1000 / fps); acc += Math.hypot(q[0] - last[0], q[1] - last[1]); last = q; if (acc >= it.def.step) { acc = 0; old++; } if (i === 4 * fps) line4 = at.length; }
  const gaps = at.slice(1).map((q, i) => Math.hypot(q[0] - at[i][0], q[1] - at[i][1])), straight = gaps.slice(0, line4 - 1);
  return { 滩: at.length, 直走: line4, 旧算法: old, 直走最大偏差: +Math.max(...straight.map((d) => Math.abs(d - it.def.step))).toFixed(3), 全程间隔: [+Math.min(...gaps).toFixed(1), +Math.max(...gaps).toFixed(1)], 伤害: Math.round(g.combat.ledger.summary().total), 命中: g.combat.ledger.summary().rows.reduce((n, q) => n + (q.hits || 0), 0), 每只: Array.from(per, (n) => n || 0).join(), 被挪走: [...moved].join(), 来源: g.combat.ledger.summary().rows.map((q) => [q.name, q.hits, Math.round(q.eff), Math.round(q.direct)].join(' ')).join('；') };
}, [fps, fused]);
try {
  for (const fused of [false, true]) {
    const o = (R.路线[fused ? '毒暗' : '纯毒'] = {});
    for (const fps of [30, 60, 120]) { await S.start([], { stage: 1, main: 'trail', seed: 5 }); await page.evaluate((f) => { T.w.mainInst.level = 5; if (f) { T.learn('void'); if (!T.fuse('poison+void')) throw new Error('融不出来'); } }, fused); o[fps] = await walk(fps, fused); }
    const L = Object.values(o), spread = (k) => Math.max(...L.map((r) => r[k])) - Math.min(...L.map((r) => r[k]));
    A(spread('直走') <= 1 && spread('滩') <= 1, `${fused ? '毒暗' : '纯毒'} 不同帧率铺的滩数差太多 ${JSON.stringify(o)}`);
    A(L.every((r) => r.直走最大偏差 < 0.01 && r.全程间隔[1] < 26.1 && r.全程间隔[0] > 12), `落点不是每 26 像素一滩（掉头处直线距离会短） ${JSON.stringify(o)}`);
    A(spread('命中') / L[1].命中 < (fused ? 0.08 : 0.04) && spread('伤害') / L[1].伤害 < (fused ? 0.08 : 0.06), `不同帧率命中或伤害差太多 ${JSON.stringify(L.map((r) => [r.命中, r.伤害, r.来源]))}`);
  }
  await S.start([], { stage: 1, main: 'trail', seed: 5 });
  R.别的 = await page.evaluate(() => {
    const { p, w } = T, it = w.mainInst, at = [], o = {}; it.drop = (x) => at.push(+(x).toFixed(2)); const n = () => { const k = at.length; at.length = 0; return k; };
    it.lastX = p.x; it.lastY = p.y; it.moved = 0; for (let i = 0; i < 120; i++) it.walk(p); o.站着 = n();
    const x = p.x; p.sprite.x += 130; it.walk(p); o.一帧五段 = at.map((v) => Math.round(v - x)); n(); p.sprite.x += 2000; it.walk(p); o.传送 = n(); p.sprite.x += 10; it.walk(p); o.传送后走十像素 = n(); p.sprite.x += 16.5; it.walk(p); o.再走满 = n();
    p.alive = false; p.sprite.x += 60; it.walk(p); o.倒下 = n(); p.alive = true; it.walk(p); o.复活 = n(); return o;
  });
  A(R.别的.站着 === 0 && R.别的.传送 === 0 && R.别的.传送后走十像素 === 0 && R.别的.再走满 === 1 && R.别的.倒下 === 0 && R.别的.复活 === 0 && R.别的.一帧五段.join() === '26,52,78,104,130', `站着 / 传送 / 倒下 / 长帧不对 ${JSON.stringify(R.别的)}`);
  // 整局里忽然换到远处，不凭空铺
  R.换地方 = await page.evaluate(() => { const it = T.w.mainInst; it.pool.forEachActive((f) => it.release(f)); delete it.drop; T.p.sprite.x += 900; T.p.sprite.y += 700; T.go(0.1); return it.pool.active.length; });
  A(R.换地方 === 0, `挪了位置凭空铺了 ${R.换地方} 滩`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
