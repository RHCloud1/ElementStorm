// 结算的一句话说出反应多打中几只（ES-REPORT-04）：摆好怪真打一次，记的数 = 真多挨打的只数；四种反应的话都对；次数少、平均低不说；不影响反应本身
// 用法（CI：tools/test/ci.sh）：node check-why-spread.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M07
 * @feature ES-REPORT-04.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends M07/ES-REPORT-04, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
try {
  await S.start(['why'], { stage: 1, main: 'chain', seed: 5 });
  // 中间一只、旁边 6 只、远处 1 只：打中间那只，数旁边有几只真的掉血
  R.真打 = await page.evaluate(() => {
    const { T } = window, { g } = T, c = g.combat, out = {}; if (T.enc) T.enc.update = () => {}; T.still(); c.showNumber = () => {};
    const SET = { conduct: ['thunder', (e) => { e.wet = 5; }], overload: ['fire', (e) => { e.shock = 5; }], toxic: ['fire', (e) => { e.poison = 4; e.poisonTime = 4; e.poisonPer = 1; }], swirl: ['wind', (e) => { e.wet = 5; }] };
    for (const [id, [el, set]] of Object.entries(SET)) {
      const mobs = [T.mob(260, 0)]; for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; mobs.push(T.mob(260 + Math.cos(a) * 50, Math.sin(a) * 50)); } const far = T.mob(-700, 0);
      g.snapT = 1e9; g.step(0, 16); for (const e of id === 'conduct' ? mobs : [mobs[0]]) set(e);
      const hp = mobs.map((e) => e.hp), fhp = far.hp, was = { ...(c.ledger.spread[id] || { n: 0, times: 0 }) };
      c.frame++; c.damage(mobs[0], 50, { element: el, direct: true, fromX: 0, fromY: 0, weapon: T.w.mainInst });
      const now = c.ledger.spread[id] || { n: 0, times: 0 };
      out[id] = { 记: now.n - was.n, 次: now.times - was.times, 真: mobs.slice(1).filter((e, i) => e.hp < hp[i + 1]).length, 远: far.hp < fhp };
      for (const e of [...mobs, far]) c.damage(e, 1e9, {});
      g.step(0, 16);
    }
    return out;
  });
  for (const [id, r] of Object.entries(R.真打)) A(r.次 === 1 && r.记 === r.真 && r.真 >= 4 && !r.远, `${id} 记的数和真打中的对不上 ${JSON.stringify(r)}`);
  R.话 = await page.evaluate(async () => {
    const { bestPart } = await import('./src/systems/explain.js'), { g } = window.T, L = g.combat.ledger, say = (s) => { L.spread = s; return bestPart(g); }; L.src.clear(); g.shotsBlocked = 0;
    const o = {}; for (const id of ['conduct', 'swirl', 'toxic', 'overload']) o[id] = say({ [id]: { n: 275, times: 40 } });
    o.少 = say({ conduct: { n: 200, times: 20 } }); o.低 = say({ conduct: { n: 150, times: 40 } }); o.比 = say({ conduct: { n: 200, times: 40 }, swirl: { n: 320, times: 40 } }); L.spread = {}; o.空 = bestPart(g); return o;
  });
  { const o = R.话; A(o.conduct === '怪身上湿着，每次传导平均多电到 6 只' && /沾到旁边 6 只/.test(o.swirl) && /炸到旁边 6 只/.test(o.toxic) && /炸到旁边 6 只/.test(o.overload), `话不对 ${JSON.stringify(o)}`); A(o.少 === null && o.低 === null && o.空 === null && /沾到旁边 8 只/.test(o.比), `该不该说不对 ${JSON.stringify(o)}`); }
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
