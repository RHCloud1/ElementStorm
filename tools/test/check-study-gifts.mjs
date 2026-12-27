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
    const g = RESEARCH_GIFTS.void.find((x) => x.lv === 6); g.made = true; o.made = Research.claim().map((x) => x.el + ':' + x.text).join(); o.madeAgain = Research.claim().length; g.made = false;
    return o;
  });
  { const o = R.data; A(o.off.join('/') === '0/false/ready,ready,todo,todo' && o.first.join() === 'fire:遗物「血契」会出现,earth:遗物「独行誓约」会出现,void:训练场能试刻印「归寂」,void:遗物「暴食之口」会出现' && o.again === 0 && o.state.void === '3got,3got,6todo,9todo' && o.state.thunder === '3locked,3locked,6todo,9todo' && o.state.fire === '3got,6todo,9todo' && o.up.join() === '2,3' && o.later === 'thunder,thunder' && o.reload === 0 && o.made === 'fire:风暴变体,void:风暴变体' && o.madeAgain === 0, `登记 ${JSON.stringify(o)}`); }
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
  A(R.codex.some((t) => /^暗 · 研究 Lv8｜Lv3 训练场能试刻印「归寂」✓、遗物「暴食之口」会出现✓　Lv6 风暴变体（还没做）　Lv9 称号（还没做）$/.test(t)) && R.codex.every((t) => !/已解锁/.test(t)), `图鉴 ${JSON.stringify(R.codex)}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
