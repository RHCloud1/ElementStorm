// 圣所展陈（ES-HALL-01，试验 hall）：四步各怎么算、没解锁的图、收集架的数和图鉴一样、点开能去那张图、不写存档、没打开没入口。
// 用法（CI：tools/test/ci.sh）：node check-hall.mjs [url] [outDir]
/**
 * @module M11
 * @feature ES-HALL-01.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends M11/ES-HALL-01, tools/test/lib/sandbox.js
 * @verify tools/test/check-hall.mjs
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
const up = (k) => page.waitForFunction((k) => { const s = window.__ES.scene.getScene(k); return s && s.sys.isActive() && (k !== 'Hall' || (s.nodes && s.nodes.length === 7)) && (k !== 'Menu' || s.sideBtns); }, k, { timeout: 20000, polling: 100 });
const menu = async (trials) => { await page.evaluate(async (trials) => { const { Save } = await import('./src/systems/save.js'); Save.data.trials = trials; window.__ES.scene.getScenes(true)[0].scene.start('Menu'); }, trials); await page.waitForTimeout(300); await up('Menu'); };
const tap = (f) => page.evaluate((f) => { const s = window.__ES.scene.getScenes(true).slice(-1)[0], b = f[0] === 'side' ? s.sideBtns[f[1]] : f[0] === 'node' ? s.nodes[f[1]] : f[0] === 'shelf' ? s.shelfBtns[f[1]] : s.go; b.emit('pointerdown'); b.emit('pointerup'); }, f);
try {
  await page.evaluate(async () => {
    const { Save } = await import('./src/systems/save.js'), { Codex } = await import('./src/systems/codex.js');
    Save.data.unlocked = 9; Save.data.best = { 1: { cleared: true, stars: 3, time: 300, kills: 9 }, 2: { cleared: true, stars: 2, time: 300, kills: 9 }, 3: { cleared: true, stars: 3, time: 1, kills: 1 }, 4: { cleared: true, stars: 1, time: 1, kills: 1 }, 5: { cleared: true, stars: 1, time: 1, kills: 1 }, 6: { cleared: true, stars: 1, time: 1, kills: 1 }, 7: { cleared: true, stars: 1, time: 1, kills: 1 }, 8: { cleared: true, stars: 1, time: 300, kills: 9 } };
    for (const id of ['slime', 'bat', 'beetle', 'golem', 'leech']) Codex.discover('enemies', id); for (const id of ['melt', 'conduct']) Codex.discover('reactions', id);
  });
  await menu([]); R.off = await page.evaluate(() => !!window.__ES.scene.getScene('Menu').sideBtns.hall); A(!R.off, '没打开没入口');
  await menu(['hall']); await S.shot('hall-home', 700);
  const was = await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); return JSON.stringify([Save.data.best, Save.data.codex, Save.gold, Save.data.feats]); });
  await tap(['side', 'hall']); await page.waitForTimeout(300); await up('Hall');
  R.data = await page.evaluate(async () => { const { Hall } = await import('./src/systems/hall.js'), { Codex } = await import('./src/systems/codex.js'); return { steps: Hall.regions().map((r) => r.steps.map((s) => +s.done).join('')), state: Hall.regions().slice(0, 2).map((r) => r.state), total: Hall.total(), shelf: Hall.shelf().map((s) => `${s.id}${s.found}/${s.total}`).join(), codex: Codex.progress('reactions') }; });
  A(R.data.steps[0] === '1111' && R.data.steps[1] === '1000' && R.data.steps[2] === '1100' && R.data.steps[6] === '1000' && R.data.state.join() === '修好了,点起一盏灯' && R.data.total === 39 && /reactions2\/9/.test(R.data.shelf) && /seals0\/3/.test(R.data.shelf) && R.data.codex.found === 2, `数据 ${JSON.stringify(R.data)}`);
  await S.shot('hall-page', 700);
  await tap(['node', 1]); await page.waitForFunction(() => window.__ES.scene.getScene('Hall').box.alpha > 0.99, null, { timeout: 20000, polling: 100 }); await S.shot('hall-region', 200);
  R.same = (await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); return JSON.stringify([Save.data.best, Save.data.codex, Save.gold, Save.data.feats]); })) === was; A(R.same, '不写存档');
  await tap(['go']); await page.waitForTimeout(300); await up('Menu'); R.sel = await page.evaluate(() => window.__ES.scene.getScene('Menu').sel); A(R.sel === 2, `去这张图 ${R.sel}`);
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); Save.data.unlocked = 3; window.__ES.scene.getScene('Menu').scene.start('Hall'); }); await page.waitForTimeout(300); await up('Hall');
  await tap(['node', 5]); R.lock = await page.evaluate(() => window.__ES.scene.getScene('Hall').go === null); A(R.lock, '没解锁的去不了');
  await page.evaluate(() => { const s = window.__ES.scene.getScene('Hall'); s.box.destroy(); s.box = null; }); await tap(['shelf', 'reactions']); await page.waitForTimeout(300); await up('Codex'); R.tab = await page.evaluate(() => window.__ES.scene.getScene('Codex').tab); A(R.tab === 'reactions', `收集架去图鉴 ${R.tab}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
