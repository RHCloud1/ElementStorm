// 研究奖励（T-128 试验 study）：没打开不登记、不拦遗物；旧档跨好几级只补一次、重复调用不再给；没做的一直是「还没做」；
// 打开后两件改名额的遗物要研究到 3 级才出；图鉴「研究」写出每一档的真实状态；以后把没做的做好，等级早到了的再补那一档。
// 用法（CI：tools/test/ci.sh）：node check-study-gifts.mjs [url] [outDir] → 打印 JSON（errors 为空即通过），截图 study-gifts*.png。
/**
 * @module M11
 * @feature ES-LAB-02.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends systems/research.js, config/research.js, systems/relics.js, scenes/CodexScene.js, scenes/MenuScene.arrive, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
try {
  R.data = await page.evaluate(async () => {
    const { Save } = await import('./src/systems/save.js'), { Research } = await import('./src/systems/research.js'), { RESEARCH_GIFTS } = await import('./src/config/research.js'), o = {}, d = Save.data;
    d.trials = []; d.research = { xp: { void: 2.5e6, earth: 1.5e5, thunder: 1e5, fire: 6e6 } }; o.off = [Research.claim().length, !!d.research.got, Research.gifts('void').map((g) => g.state).join()];
    d.trials = ['study']; o.first = Research.claim().map((g) => g.el + ':' + g.text); o.again = Research.claim().length; o.state = Object.fromEntries(['void', 'earth', 'thunder', 'fire'].map((el) => [el, Research.gifts(el).map((g) => g.lv + g.state).join()]));
    const res = Research.grant({ thunder: 1e5 }); o.up = [res[0].from, res[0].to]; o.later = Research.claim().map((g) => g.el).join(); o.reload = (() => { const s = JSON.parse(JSON.stringify(d.research)); d.research = s; return Research.claim().length; })();
    const g = RESEARCH_GIFTS.void.find((x) => x.lv === 6); delete d.research.got['void.storm']; g.made = false; o.todo = [Research.gifts('void')[2].state, Research.claim().length].join(); g.made = true; o.made = Research.claim().map((x) => x.el + ':' + x.text).join(); o.madeAgain = Research.claim().length;
    o.low = [Research.setAlt('thunder', true), Research.setTitle('void'), Object.keys(Research.alts()).length, Research.title()].join(); Research.setAlt('void', true); Research.setTitle('fire'); o.set = [Object.keys(Research.alts()).join(), Research.title().text].join(); d.trials = []; o.offTitle = Research.title(); d.trials = ['study']; Research.setTitle(null); Research.setAlt('void', false); o.unset = [Object.keys(Research.alts()).length, Research.title()].join();
    return o;
  });
  { const o = R.data; A(o.off.join('/') === '0/false/ready,ready,ready,locked' && o.first.join() === 'fire:遗物「血契」会出现,fire:风暴变体「定火」,fire:称号「焚世者」,earth:遗物「独行誓约」会出现,void:训练场能试刻印「归寂」,void:遗物「暴食之口」会出现,void:风暴变体「近日」' && o.again === 0 && o.state.void === '3got,3got,6got,9locked' && o.state.thunder === '3locked,3locked,6locked,9locked' && o.state.fire === '3got,6got,9got' && o.up.join() === '2,3' && o.later === 'thunder,thunder' && o.reload === 0 && o.todo === 'todo,0' && o.made === 'void:风暴变体「近日」' && o.madeAgain === 0 && o.low === 'false,false,0,' && o.set === 'void,焚世者' && o.offTitle === null && o.unset === '0,', `登记 ${JSON.stringify(o)}`); }
  // 遗物：研究不够不出，够了才出；只打开「改名额的遗物」= 不看研究
  for (const [name, trials, xp] of [['plain', ['vows'], {}], ['low', ['vows', 'study'], {}], ['half', ['vows', 'study'], { void: 2e5 }], ['full', ['vows', 'study'], { void: 2e5, earth: 2e5 }]]) {
    await page.evaluate(async (xp) => { const { Save } = await import('./src/systems/save.js'); Save.data.research = { xp }; }, xp);
    await S.start(trials, { stage: 3, main: 'flame' });
    (R.relic = R.relic || {})[name] = await page.evaluate(() => window.T.g.relics.pool().filter((id) => ['feast', 'vow'].includes(id)).sort().join());
  }
  A(R.relic.plain === 'feast,vow' && R.relic.low === '' && R.relic.half === 'feast' && R.relic.full === 'feast,vow', `遗物 ${JSON.stringify(R.relic)}`);
  // 主界面补发提示 + 图鉴
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); Save.data.trials = ['study']; Save.data.research = { xp: { void: 2.5e6, earth: 1.6e5, ice: 9e4 } }; const sc = window.__ES.scene; sc.stop('Hud'); sc.getScene('Game').scene.start('Menu', {}); });
  await page.waitForFunction(async () => { const { Save } = await import('./src/systems/save.js'); return !!Save.data.research.got; }, null, { timeout: 20000, polling: 100 }).catch(() => A(false, '进主界面没有补发'));
  await S.shot('study-gifts-toast', 300);
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').scene.start('Codex'); });
  await page.waitForFunction(() => window.__ES.scene.getScene('Codex').sys.isActive(), null, { timeout: 15000 });
  R.codex = await page.evaluate(() => { const s = window.__ES.scene.getScene('Codex'); s.showTab('research'); return s.all.map((r) => `${r.title}｜${r.sub}`); });
  await S.shot('study-gifts');
  A(R.codex.some((t) => /^暗 · 研究 Lv8｜Lv3 试刻印「归寂」✓、遗物「暴食之口」✓　Lv6 风暴变体「近日」✓　Lv9 称号「守夜者」$/.test(t)) && R.codex.every((t) => !/已解锁/.test(t)), `图鉴 ${JSON.stringify(R.codex)}`);
  // Lv6 / Lv9：点开换样子、戴称号，主界面看得到
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); Save.data.research.xp.void = 4e6; const s = window.__ES.scene.getScene('Codex'); s.showTab('research'); });
  await page.waitForTimeout(300); const tap = async (id) => { const q = await page.evaluate((id) => window.__ES.scene.getScene('Codex').studyHits[id], id); await page.mouse.click(q.x * 405 / 720, q.y * 405 / 720); await page.waitForTimeout(350); };
  await page.mouse.click(200, 160 + 52 * 8); await page.waitForTimeout(450); await tap('alt'); await tap('title'); await S.shot('study-open', 200);
  R.pick = await page.evaluate(async () => { const { Research } = await import('./src/systems/research.js'); const o = [Object.keys(Research.alts()).join(), (Research.title() || {}).text].join(); window.__ES.scene.getScene('Codex').scene.start('Menu'); return o; });
  await page.waitForFunction(() => window.__ES.scene.getScene('Menu').sys.isActive(), null, { timeout: 15000 }); await S.shot('study-title', 700);
  R.worn = await page.evaluate(() => { const t = window.__ES.scene.getScene('Menu').heroTitle; return t ? t.text : ''; });
  A(R.pick === 'void,守夜者' && R.worn === '守夜者', `换样子 / 戴称号 ${R.pick} ${R.worn}`);
  // 局内：开着「研究奖励」才用变体，读档不变
  R.alt = [];
  for (const t of [['storm'], ['storm', 'study']]) { await S.start(t, { stage: 3, main: 'voidorb' }); R.alt.push(await page.evaluate(() => { const { T } = window, s = T.g.storm, n = s.cfg('void').name; const snap = T.snap(); s.alts = {}; s.loadState(snap.storm); return n + s.cfg('void').name + s.cfg('fire').name; })); }
  A(R.alt.join() === '永夜永夜焚世,近日近日焚世', `局内变体 ${R.alt}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
