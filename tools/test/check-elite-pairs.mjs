// 精英词缀（ES-KIN-03，试验 kin）：一局第一只只带一条；迅捷+狂乱、坚甲+再生不凑一起；没打开时抽出来的和原来一样；存档续局不再算第一只
// 用法（CI：tools/test/ci.sh）：node check-elite-pairs.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M05
 * @feature ES-KIN-03.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends systems/affixes.js, systems/run-save.js, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
const roll = async (trials, stage) => {
  await S.start(trials, { stage, main: 'flame', seed: 5 });
  return page.evaluate(async () => {
    const { T } = window, { g } = T, X = g.bosses.affixes, { AFFIX_IDS, affixCount } = await import('./src/config/affixes.js'), { rand } = await import('./src/core/rng.js'), { snapshot } = await import('./src/systems/run-save.js');
    if (T.enc) T.enc.update = () => {}; T.still(); g.enemies.releaseAll(); g.run.eliteMet = undefined; T.Rng.seed(99);
    const made = []; for (let i = 0; i < 3; i++) { const e = T.mob(150, -160, { hp: 2000, elite: true }); X.apply(e); made.push(e.affixes.length); } g.enemies.releaseAll();
    T.Rng.seed(7); const n = affixCount(g.stageN), L = Array.from({ length: 600 }, () => X.roll(n)), key = (r) => r.slice().sort().join('+'), count = {}; for (const r of L) count[key(r)] = (count[key(r)] || 0) + 1;
    // 照原来的写法抽一遍，没打开时要一模一样
    T.Rng.seed(7); const old = Array.from({ length: 600 }, () => { const pool = AFFIX_IDS.slice(), out = []; while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]); return out; });
    return { n, made, kinds: Object.keys(count).length, fast: count['frenzy+swift'] || 0, hard: count['armored+regen'] || 0, short: L.filter((r) => r.length !== n).length, twice: L.filter((r) => new Set(r).size !== r.length).length, same: JSON.stringify(L) === JSON.stringify(old), met: !!g.run.eliteMet, saved: snapshot(g).run.eliteMet === true };
  });
};
try {
  const on = R.打开 = await roll(['kin'], 6), off = R.没打开 = await roll([], 6), low = R.第二关 = await roll(['kin'], 2);
  A(on.n === 2 && on.made.join() === '1,2,2', `第 6 关前三只该带 1、2、2 条，实际 ${on.made}`);
  A(on.met && on.saved && !off.saved, `存档里没记来过精英 ${JSON.stringify(on)}`);
  A(!on.fast && !on.hard && on.kinds === 13, `该剩 13 种搭配、没有那两对 ${JSON.stringify(on)}`); A(!on.short && !on.twice, '有的没抽满或者重复了');
  A(off.made.join() === '2,2,2' && off.same && off.fast > 0 && off.hard > 0 && !off.met, `没打开时变了 ${JSON.stringify(off)}`); A(low.made.join() === '1,1,1', `第 2 关该都是一条 ${low.made}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
