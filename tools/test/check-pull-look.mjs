// 掉落物被吸过来的样子（ES-PULL-02）：刚吸住时抬起变大，到身边缩小；地上没吸住的不变；飞的路线、拿到的时刻和数量与只按速度算的一样；用过的晶体再掉出来是原来的大小
// 用法（CI：tools/test/ci.sh）：node check-pull-look.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M07
 * @feature ES-PULL-02.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends M07/ES-PULL-02, systems/xp.js, systems/coins.js, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv, { viewport: { width: 720, height: 1280 } }), { page, A } = S, R = {};
try {
  await S.start([], { stage: 1, main: 'flame' });
  Object.assign(R, await page.evaluate(() => {
    const { g, p } = T, X = g.xp, C = g.coins, dt = 1 / 60, o = {}; T.still(); g.pickups.update = () => {}; X.pool.forEachActive((q) => X.pool.release(q));
    X.drop(p.x + 600, p.y, 1); X.drop(p.x - 600, p.y, 10); const [a, far] = X.pool.active, s0 = a.scaleX, f0 = far.scaleX;
    X.pullNear(a.x, a.y, 5); let x = a.x - p.x, v = 180, top = 0, up = 0, low = 9, off = 0, n = 0; const before = g.run.xp, collect = p.radius + 8;
    while (a.active && n < 600) { X.update(dt); n++; if (!a.active) break; v = Math.min(1100, v + 1400 * dt); x -= Math.min(x, v * dt); off = Math.max(off, Math.abs(a.x - p.x - x)); top = Math.max(top, a.scaleX / s0); up = Math.max(up, (a.originY - 0.5) * a.displayHeight); low = Math.min(low, a.scaleX / s0); }
    let m = 0, y = 600, w = 180; while (y >= collect) { w = Math.min(1100, w + 1400 * dt); y -= Math.min(y, w * dt); m++; } m++;
    Object.assign(o, { 最大: +top.toFixed(2), 抬高: Math.round(up), 最小: +low.toFixed(2), 路线差: +off.toFixed(3), 用了几帧: n, 该用几帧: m, 经验: +(g.run.xp - before).toFixed(2), 该有经验: p.stats.xpMul, 地上没变: far.scaleX === f0 && far.originY === 0.5 });
    X.drop(p.x + 400, p.y, 1); const again = X.pool.active.find((q) => q !== far); o.再用 = again === a && again.scaleX === s0 && again.originY === 0.5;
    const gold = g.run.gold; C.drop(p.x + 300, p.y, 1, 1); const c = C.pool.active[0], c0 = c.scaleX; C.update(dt); o.币没吸 = c.scaleX === c0; C.pullNear(c.bx, c.by, 5); let ct = 0, cl = 9, k = 0; while (c.active && k++ < 600) { C.update(dt); if (c.active) { ct = Math.max(ct, c.scaleX / c0); cl = Math.min(cl, c.scaleX / c0); } } o.币 = [+ct.toFixed(2), +cl.toFixed(2), g.run.gold - gold]; return o;
  }));
  A(R.最大 > 1.2 && R.最大 < 1.35 && R.抬高 >= 12 && R.抬高 <= 18 && R.最小 < 0.75, `晶体的样子不对 ${JSON.stringify(R)}`);
  A(R.路线差 < 0.01 && R.用了几帧 === R.该用几帧 && Math.abs(R.经验 - R.该有经验) < 0.01, `晶体飞的路线、时刻或经验变了 ${JSON.stringify(R)}`);
  A(R.地上没变 && R.再用 && R.币没吸, `没吸住的变了，或再用时大小不对 ${JSON.stringify(R)}`);
  A(R.币[0] > 1.2 && R.币[1] < 0.75 && R.币[2] === 1, `金币不对 ${JSON.stringify(R.币)}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
