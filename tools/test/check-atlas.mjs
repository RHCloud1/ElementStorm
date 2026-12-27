// 图鉴详情（ES-CODEX-02，试验 atlas）：死因怎么记、训练场不记、没打开不记；怪物 / 元素 / 反应三种弹窗的内容和配置对得上；没发现的不漏名字；
// 收藏的构筑借去训练场：成品、普通技能、按钮都在，再来一次还在，存档不动。用法（CI：tools/test/ci.sh）：node check-atlas.mjs [url] [outDir]
/**
 * @module M11
 * @feature ES-CODEX-02.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends M11/ES-CODEX-02, tools/test/lib/sandbox.js
 * @verify tools/test/check-atlas.mjs
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
const die = (trials, log) => S.start(trials, { stage: 3, main: 'flame' }).then(() => page.evaluate(async (log) => {
  const { Atlas } = await import('./src/systems/atlas.js'), { Save } = await import('./src/systems/save.js'), { g } = window.T; g.run.time = 100; g.player.hurtLog.length = 0; for (const h of log) g.player.hurtLog.push(h); const id = Atlas.note(g); return { id, fell: JSON.parse(JSON.stringify(Save.data.fell || {})) };
}, log));
const LOG = [{ t: 60, n: 500, kind: 'contact', from: '蝙蝠' }, { t: 95, n: 20, kind: 'shot', from: '火焰小鬼' }, { t: 98, n: 44, kind: 'shot', from: '爆裂虫自爆' }, { t: 99, n: 10, kind: 'contact', from: '爆裂虫' }, { t: 99, n: 6, kind: 'skill', from: '喷口' }];
const codex = (data) => page.evaluate(async (data) => { const sm = window.__ES.scene; for (const k of ['Hud', 'Game', 'LevelUp', 'Debug']) if (sm.isActive(k) || sm.isPaused(k)) sm.stop(k); sm.start('Codex', data); }, data).then(() => page.waitForFunction((tab) => { const s = window.__ES.scene.getScene('Codex'); return s && s.sys.isActive() && s.tab === tab; }, data.tab, { timeout: 20000, polling: 100 }));
const open = (name) => page.evaluate((name) => { const s = window.__ES.scene.getScene('Codex'); const r = s.all.find((x) => x.title === name || x.hint === name); r.fn(); return JSON.parse(JSON.stringify(s.atlasInfo)); }, name);
const shown = () => page.waitForFunction(() => window.__ES.scene.getScene('Codex').bookBox.alpha > 0.99, null, { timeout: 20000, polling: 100 });
try {
  // ---- 死因 ----
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); Save.data.fell = {}; });
  R.off = await die([], LOG);
  A(R.off.id === null && !Object.keys(R.off.fell).length, `没打开不记 ${JSON.stringify(R.off)}`);
  R.one = await die(['atlas'], LOG); R.two = await die(['atlas'], LOG);
  { const f = R.two.fell.exploder; A(R.one.id === 'exploder' && f.kind === 'boom' && f.pct === 68 && f.n === 2 && f.stage === 3 && f.sec === 100 && f.main === 'fire', `死因 ${JSON.stringify(R.two)}`); }
  R.none = await die(['atlas'], [{ t: 99, n: 30, kind: 'skill', from: '喷口' }]);
  A(R.none.id === null, `不是怪打的不记 ${R.none.id}`);
  R.train = await page.evaluate(async () => { const { Atlas } = await import('./src/systems/atlas.js'), { g } = window.T; g.trial = true; g.player.hurtLog.push({ t: 99, n: 50, kind: 'contact', from: '蝙蝠' }); const r = Atlas.note(g); g.trial = false; return r; });
  A(R.train === null, '训练场不记');

  // ---- 三种弹窗 ----
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'), { Codex } = await import('./src/systems/codex.js'); Save.data.trials = ['atlas', 'quiz', 'book']; for (const id of ['exploder', 'slime', 'wolf', 'golem', 'riveter']) Codex.discover('enemies', id); Codex.discover('reactions', 'conduct'); Codex.discover('fusions', 'thunder+water'); });
  await codex({ tab: 'enemies' });
  R.bug = await open('爆裂虫'); await shown(); await S.shot('atlas-enemy', 200);
  A(R.bug.good[0].el === 'water' && /\+30%/.test(R.bug.good[0].text) && R.bug.bad[0].el === 'fire' && /自爆/.test(R.bug.how[0]) && R.bug.maps.join() === '熔火裂谷' && /第 3 关 1:40，被炸倒/.test(R.bug.fell.text) && /68%.*火.*2 次/.test(R.bug.fell.more), `怪物页 ${JSON.stringify(R.bug)}`);
  R.met = await open('铆甲爬虫'); A(R.met.good.some((r) => r.el === 'poison') && R.met.bad.some((r) => r.el === 'thunder') && !R.met.fell, `金属怪 ${JSON.stringify(R.met)}`);
  R.boss = await open('石巨人'); A(R.boss.maps.length >= 2 && R.boss.how.some((t) => /韧性 70/.test(t)), `首领 ${JSON.stringify(R.boss)}`);
  R.lock = await page.evaluate(() => window.__ES.scene.getScene('Codex').all.filter((r) => !r.found).every((r) => !r.fn));
  A(R.lock, '没见过的怪点不开');
  await page.evaluate(() => { window.__ES.scene.getScene('Codex').showTab('reactions'); });
  R.con = await open('传导'); await shown(); await S.shot('atlas-reaction', 200);
  A(R.con.found && R.con.lines.some((t) => /×1.6/.test(t) && /最多 10 只/.test(t) && /96%/.test(t)), `传导 ${JSON.stringify(R.con)}`);
  R.clue = await page.evaluate(() => { const s = window.__ES.scene.getScene('Codex'), r = s.all.find((x) => x.hint === '火 + 冰'); r.fn(); return JSON.stringify([r.title, s.atlasInfo]); });
  A(/？？？/.test(R.clue) && /线索：火 \+ 冰/.test(R.clue) && !/融化|×2/.test(R.clue), `线索 ${R.clue}`);
  await page.evaluate(() => { window.__ES.scene.getScene('Codex').showTab('elements'); });
  R.rows = await page.evaluate(() => window.__ES.scene.getScene('Codex').all.length);
  R.el = await open('电'); await shown(); await S.shot('atlas-element', 200);
  A(R.rows === 9 && R.el.recipes.length === 8 && R.el.recipes.filter((r) => r.found).map((r) => r.name).join() === '雷霆风暴' && R.el.recipes.filter((r) => !r.found).every((r) => r.name === '？？？') && R.el.quiz === 'thunder' && R.el.skill === 'chain' && R.el.wakes.length === 2, `元素页 ${JSON.stringify(R.el)}`);

  // ---- 借去训练场 ----
  const was = await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); Save.data.builds = [{ v: 1, at: 1, stage: 4, char: 'wanderer', main: 'flame', time: 400, won: true, els: ['fire', 'wind', 'ice', 'thunder'], goals: [{ k: 'fusion', id: 'fire+wind' }, { k: 'wake', id: 'orbit.b' }], on: false }]; return JSON.stringify([Save.data.builds, Save.gold, Save.data.fell]); });
  await page.evaluate(() => { const s = window.__ES.scene.getScene('Codex'); s.showTab('book'); s.all[0].fn(); });
  await shown(); await S.shot('atlas-book', 200);
  const inTrain = () => page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g && g.sys.isActive() && g.training && g.training.asked && g.weapons.owned.size > 0; }, null, { timeout: 30000, polling: 100 });
  const kit = () => page.evaluate(() => { const g = window.__ES.scene.getScene('Game'), w = [...g.weapons.owned.values()]; return { fused: w.filter((x) => x.fusion).map((x) => x.fusion.key).join(), woke: w.filter((x) => x.spec).map((x) => x.spec.key).join(), plain: w.filter((x) => !x.fusion && !x.spec).map((x) => x.id + x.level).join(), main: g.actives.main && g.actives.main.skill, debug: window.__ES.scene.isActive('Debug'), trial: g.trial, live: g.player.immortal }; });
  await page.evaluate(() => { const s = window.__ES.scene.getScene('Codex'); s.bookHits.lend.emit('pointerdown'); s.bookHits.lend.emit('pointerup'); });
  await inTrain(); R.kit = await kit();
  A(R.kit.fused === 'fire+wind' && R.kit.woke === 'orbit.b' && R.kit.plain === 'chain5' && R.kit.main === 'flame' && !R.kit.debug && R.kit.trial && R.kit.live, `借来的构筑 ${JSON.stringify(R.kit)}`);
  await S.shot('atlas-train', 2500);
  await page.evaluate(() => { window.__ES.scene.getScene('Game').restartRun(); });
  await page.waitForTimeout(500); await inTrain(); R.again = await kit();
  A(R.again.fused === R.kit.fused && R.again.woke === R.kit.woke && R.again.main === 'flame', `再来一次 ${JSON.stringify(R.again)}`);
  R.same = await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); return JSON.stringify([Save.data.builds, Save.gold, Save.data.fell]); });
  A(R.same === was, `存档不动 ${R.same}`);

  // ---- 没打开 ----
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); Save.data.trials = []; });
  await codex({ tab: 'enemies' });
  R.plain = await page.evaluate(() => { const s = window.__ES.scene.getScene('Codex'); return [s.all.some((r) => r.fn), !!s.tabTexts.elements].join(); });
  A(R.plain === 'false,false', `没打开 ${R.plain}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
