// 天赋预设（ES-TALENT-02，试验 sets）：现成三套不超点数和上限、自己存两套、点数变少也不会超、换来换去不花东西、开局按换好的生效、没打开时界面照旧。
// 用法（CI：tools/test/ci.sh）：node check-talent-sets.mjs [url] [outDir]
/**
 * @module M11
 * @feature ES-TALENT-02.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends M11/ES-TALENT-02, tools/test/lib/sandbox.js
 * @verify tools/test/check-talent-sets.mjs
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
const open = async (trials) => {
  await page.evaluate(async (trials) => { const { Save } = await import('./src/systems/save.js'); window.__S = Save; Save.data.trials = trials; window.__ES.scene.getScenes(true)[0].scene.start('Talent'); }, trials);
  await page.waitForTimeout(300);
  await page.waitForFunction(() => { const s = window.__ES.scene.getScene('Talent'); return s && s.sys.isActive() && s.rows && s.rows.length === 6; }, null, { timeout: 20000, polling: 100 });
};
try {
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); Save.data.best = Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((n) => [n, { cleared: true, stars: 1, time: 300, kills: 1 }])); Save.data.unlocked = 9; Save.data.research = {}; Save.data.talents = {}; });
  await open([]); R.off = await page.evaluate(() => { const s = window.__ES.scene.getScene('Talent'); return !!s.setBtns || !!s.savers; }); A(!R.off, '没打开没有预设');
  await open(['sets']);
  R.plans = await page.evaluate(async () => {
    const { Presets, Talents } = await import('./src/systems/talents.js'), { TALENT_SETS } = await import('./src/config/talents.js'), sum = (o) => Object.values(o).reduce((a, b) => a + b, 0), S = window.__S, best = S.data.best, out = [];
    for (const n of [0, 1, 3, 8, 40]) { S.data.best = Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, { cleared: true }])); for (const s of TALENT_SETS) { const p = Presets.plan(s.id); out.push(sum(p) === Math.min(30, Talents.earned()) && Object.values(p).every((r) => r <= 5)); } }
    S.data.best = best; return { ok: out.every(Boolean), n: out.length, earned: Talents.earned(), hit: Presets.plan('hit') };
  });
  A(R.plans.ok && R.plans.n === 15 && R.plans.earned === 16 && R.plans.hit.power === 5 && R.plans.hit.arcane === 5, `现成的 ${JSON.stringify(R.plans)}`);
  R.use = await page.evaluate(async () => {
    const { Presets, Talents } = await import('./src/systems/talents.js'), s = window.__ES.scene.getScene('Talent'), S = window.__S, tap = (b) => { b.emit('pointerdown'); b.emit('pointerup'); }, o = {}, gold = S.gold;
    o.empty = s.keep(0); tap(s.setBtns.hit); o.hit = [Talents.rank('power'), Talents.rank('arcane'), Talents.free()].join(); tap(s.savers[0]); s.tap('power', -1); s.tap('fate', 1); tap(s.savers[1]); o.two = [Talents.rank('power'), Talents.rank('fate')].join();
    tap(s.setBtns.own0); o.back = [Talents.rank('power'), Presets.same(Presets.mine(0))].join(); tap(s.setBtns.own1); o.other = Talents.rank('power'); tap(s.setBtns.hold); o.hold = Talents.rank('survival'); o.free = S.gold === gold;
    const best = S.data.best; S.data.best = { 1: { cleared: true } }; tap(s.setBtns.own0); s.render(); tap(s.setBtns.own0); o.less = [Talents.spent(), Talents.earned()].join(); S.data.best = best; s.render(); tap(s.setBtns.own0); o.again = Talents.spent(); o.kept = JSON.stringify(S.data.talents.sets).length > 10; return o;
  });
  A(R.use.empty === false && R.use.hit === '5,5,0' && /^4,[12]$/.test(R.use.two), `换 ${JSON.stringify(R.use)}`);
  A(R.use.back === '5,true' && R.use.other === 4 && R.use.hold === 5 && R.use.free && R.use.less === '2,2' && R.use.again === 16 && R.use.kept, `存和换 ${JSON.stringify(R.use)}`);
  await S.shot('talent-sets', 1800);
  await S.start(['sets'], { stage: 1, main: 'flame' });
  R.run = await page.evaluate(() => { const { g } = window.T; return Math.round(g.player.stats.damageMul * 100); }); A(R.run >= 115, `开局生效 ${R.run}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
