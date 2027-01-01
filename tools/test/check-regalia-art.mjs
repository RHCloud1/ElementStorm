// 圣器页的图（T-162）：九件各用自己的图、比例不变、进页才读、读不到退回元素图标；360 和 390 宽的列表、没解锁、换装对比截图。
// 用法（CI：tools/test/ci.sh）：node check-regalia-art.mjs [url] [outDir]
/**
 * @module M12
 * @feature ES-REGALIA-03.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends M12/ES-REGALIA-01.ui, tools/test/lib/sandbox.js
 * @verify tools/test/check-regalia-art.mjs
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const errs = [], R = {};
const one = async (name, viewport, missing) => {
  const S = await sandbox(process.argv, { viewport }), { page, A } = S, o = (R[name] = {}), got = [];
  page.on('request', (r) => { if (/assets\/regalia\//.test(r.url())) got.push(r.url().split('/').pop()); });
  if (missing) await page.route(/assets\/regalia\/(void|ice)\.png/, (r) => r.fulfill({ status: 404, body: '' }));
  const open = async (all) => {
    await page.evaluate(async (all) => {
      const { Save } = await import('./src/systems/save.js'); Save.data.trials = ['regalia']; Save.data.best = {}; if (all) for (let i = 1; i <= 7; i++) Save.data.best[i] = { cleared: true, stars: 1 };
      Save.data.regalia = { own: [], by: {} }; window.__ES.registry.set('storm-entered', true); document.querySelector('#es-account')?.remove(); window.__ES.scene.getScenes(true)[0].scene.start('Regalia', { from: 'Menu' });
    }, all);
    await page.waitForFunction((n) => { const s = window.__ES.scene.getScene('Regalia'); return s.sys.isActive() && s.rows && s.rows.filter((r) => r.open).length === n; }, all ? 9 : 1, { timeout: 15000 });
  };
  const art = () => page.evaluate(() => Object.fromEntries(window.__ES.scene.getScene('Regalia').rows.map((r) => { const i = r.box.list.find((x) => x.texture && /^(regalia-|hud-elements)/.test(x.texture.key)); return [r.el, [i.texture.key, Math.round(i.displayWidth), Math.round(i.displayHeight)].join()]; })));
  try {
    o.before = got.length;
    await open(false); o.fresh = await art(); await S.shot(`relic-${name}-new`, 400);
    o.loaded = got.length; await open(true); o.again = got.length - o.loaded; o.all = await art(); await S.shot(`relic-${name}-list`, 400);
    await page.evaluate(() => window.__ES.scene.getScene('Regalia').openCompare('thunder')); await S.shot(`relic-${name}-swap`, 500);
    o.swap = await page.evaluate(() => window.__ES.scene.getScene('Regalia').box.list.filter((x) => x.texture && /^regalia-/.test(x.texture.key)).map((x) => x.texture.key).join());
    await page.evaluate(() => { const s = window.__ES.scene.getScene('Regalia'); s.shut(); }); await page.waitForTimeout(400); await page.evaluate(() => window.__ES.scene.getScene('Regalia').openCompare('light')); await S.shot(`relic-${name}-one`, 500);
    const size = Math.round(76 * 1.28), want = (el) => (missing && (el === 'void' || el === 'ice') ? /^hud-elements,55,55$/ : new RegExp(`^regalia-${el},${size},${size}$`));
    for (const list of [o.fresh, o.all]) for (const [el, v] of Object.entries(list)) A(want(el).test(v), `${name} ${el} 的图 ${v}`);
    A(Object.keys(o.all).length === 9 && o.before === 0 && o.loaded === 9 && (missing ? o.again === 2 : o.again === 0) && o.swap === 'regalia-light,regalia-thunder', `${name} ${JSON.stringify({ before: o.before, loaded: o.loaded, again: o.again, swap: o.swap })}`);
  } catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
  errs.push(...S.errs.filter((e) => !(missing && /404|Failed to process file/.test(e)))); await page.context().browser().close();
};
await Promise.all([one('360', { width: 360, height: 640 }), one('390', { width: 390, height: 844 }), one('lost', { width: 360, height: 640 }, true)]);
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
