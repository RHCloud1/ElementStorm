// 图鉴里点开合成过的融合（ES-CODEX-03，试验 atlas）：说明对、没合成过的点不开；带成品 / 带没融合的两项去训练场；存档不动；每个配方都放得下
// 用法（CI：tools/test/ci.sh）：node check-try-fusion.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M11
 * @feature ES-CODEX-03.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends M11/ES-CODEX-03, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
const codex = (trials, found) => page.evaluate(async ([trials, found]) => {
  const { Save } = await import('./src/systems/save.js'), { Codex } = await import('./src/systems/codex.js'), { PAIRS } = await import('./src/config/fusions.js'); window.__S = Save; window.__C = Codex;
  Save.data.trials = trials; const all = PAIRS.filter((p) => !p.reserved).map((p) => p.key); for (const k of found || all) Codex.discover('fusions', k);
  const sm = window.__ES.scene; for (const k of ['Hud', 'Game', 'LevelUp', 'Debug']) if (sm.isActive(k) || sm.isPaused(k)) sm.stop(k); sm.start('Codex', { tab: 'fusions' });
}, [trials, found]).then(() => page.waitForFunction(() => { const s = window.__ES.scene.getScene('Codex'); return s.sys.isActive() && s.tab === 'fusions' && s.all; }, null, { timeout: 20000, polling: 100 }));
const open = (name) => page.evaluate((name) => { const s = window.__ES.scene.getScene('Codex'), r = s.all.find((x) => x.title === name); r.fn(); return JSON.parse(JSON.stringify(s.atlasInfo)); }, name);
const tap = (k) => page.evaluate((k) => { const s = window.__ES.scene.getScene('Codex'); window.__was = JSON.stringify([window.__S.gold, window.__S.data.codex, window.__S.data.best]); s.atlasHits[k].emit('pointerdown'); s.atlasHits[k].emit('pointerup'); }, k);
const kit = async () => {
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g && g.sys.isActive() && g.training && g.training.asked && g.weapons.owned.size > 0; }, null, { timeout: 30000, polling: 100 });
  return page.evaluate(() => { const g = window.__ES.scene.getScene('Game'), w = [...g.weapons.owned.values()]; return { fused: w.filter((x) => x.fusion).map((x) => x.fusion.key).join(), plain: w.filter((x) => !x.fusion).map((x) => x.id + x.level).sort().join(), trial: !!g.trial, same: JSON.stringify([window.__S.gold, window.__S.data.codex, window.__S.data.best]) === window.__was }; });
};
try {
  await codex(['atlas'], ['thunder+water']);
  R.锁 = await page.evaluate(() => { const L = window.__ES.scene.getScene('Codex').all; return { open: L.filter((r) => r.fn).map((r) => r.title), lock: L.filter((r) => !r.found && r.fn).length, n: L.length }; });
  A(R.锁.open.join() === '雷霆风暴' && !R.锁.lock, `只该点得开合成过的 ${JSON.stringify(R.锁)}`);
  R.说明 = await open('雷霆风暴'); A(R.说明.els.slice().sort().join() === 'thunder,water' && R.说明.desc.length > 5, `说明不对 ${JSON.stringify(R.说明)}`);
  await page.waitForFunction(() => window.__ES.scene.getScene('Codex').bookBox.alpha > 0.99, null, { timeout: 20000, polling: 100 }); await S.shot('try-fusion', 200);
  await tap('train'); R.成品 = await kit(); A(R.成品.fused === 'thunder+water' && !R.成品.plain && R.成品.trial && R.成品.same, `带成品 ${JSON.stringify(R.成品)}`);
  await S.start(['atlas'], { stage: 1, main: 'flame' }); await codex(['atlas'], ['thunder+water']); await open('雷霆风暴'); await tap('apart'); R.两项 = await kit();
  A(!R.两项.fused && R.两项.plain === 'chain5,nova5' && R.两项.trial && R.两项.same, `带没融合的两项 ${JSON.stringify(R.两项)}`);
  // 每个配方：说明放得进图和按钮之间，起手元素认得出
  await S.start(['atlas'], { stage: 1, main: 'flame' }); await codex(['atlas'], null);
  R.全部 = await page.evaluate(async () => { const s = window.__ES.scene.getScene('Codex'), { openFusion } = await import('./src/scenes/codex-atlas.js'), bad = []; let n = 0; for (const r of window.__C.entries('fusions')) { openFusion(s, r.id); n++; const d = s.atlasInfo, t = s.atlasHits.desc, b = t.getBounds(), go = s.atlasHits.train.getBounds(); const els = s.bookBox.list.find((o) => o.text && o !== t && / \+ /.test(o.text)).getBounds(); if (!d.main || b.bottom > go.top || b.top < els.bottom || b.width > 640 || t.text.split('\n').some((l) => /^[，。；：、）]/.test(l))) bad.push([r.name, Math.round(b.height), d.main]); } return { n, bad }; });
  A(R.全部.n >= 30 && !R.全部.bad.length, `有的放不下 ${JSON.stringify(R.全部)}`);
  await codex([], null); R.没打开 = await page.evaluate(() => window.__ES.scene.getScene('Codex').all.some((r) => r.fn)); A(!R.没打开, '没打开开关也点得开');
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
