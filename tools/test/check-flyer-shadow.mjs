// 飞行怪的影子（ES-FLYER-01）：蝙蝠、雷灵、小眼魔各有一个，地上的怪、剪翼鳐（自己画）、屏幕外的没有；清场后没有；八十只蝙蝠画一帧的耗时
// 用法（CI：tools/test/ci.sh）：node check-flyer-shadow.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M05
 * @feature ES-FLYER-01.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends M05/ES-FLYER-01, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv, { viewport: { width: 720, height: 1280 } }), { page, A } = S, R = {};
try {
  await S.start([], { stage: 1, main: 'flame' });
  await page.waitForTimeout(4500); // 等开局的关卡标题消失
  Object.assign(R, await page.evaluate(() => {
    const M = T.g.enemies, o = {}, n = () => { M.drawShade(); return M.shades; };
    T.still();
    ['bat', 'wisp', 'eyeling'].forEach((type, i) => T.mob(-180 + i * 180, -210, { type })); o.飞的 = n();
    ['slime', 'beetle', 'gargoyle'].forEach((type, i) => T.mob(-180 + i * 180, 210, { type })); o.加地上的 = n();
    T.mob(900, 0, { type: 'bat' }); o.屏幕外 = n(); return o;
  }));
  await S.shot('flyer-shadow', 300);
  Object.assign(R, await page.evaluate(() => {
    const M = T.g.enemies, o = {}; M.releaseAll(); M.drawShade(); o.清场 = M.shades;
    for (let i = 0; i < 80; i++) T.mob(Math.cos(i) * (60 + i * 3), Math.sin(i) * (60 + i * 5), { type: 'bat' });
    const t = performance.now(); for (let i = 0; i < 200; i++) M.drawShade(); o.八十只 = M.shades; o.每帧毫秒 = +((performance.now() - t) / 200).toFixed(3); return o;
  }));
  A(R.飞的 === 3 && R.加地上的 === 3 && R.屏幕外 === 3 && R.清场 === 0, `影子的只数不对 ${JSON.stringify(R)}`);
  A(R.八十只 === 80 && R.每帧毫秒 < 1, `八十只蝙蝠的影子太费时 ${R.每帧毫秒}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
