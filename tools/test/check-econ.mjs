// 金币与风暴晶核（D17，Codex docs/design-review-currency.md，ES-ECON-01）回归：
//   迁移：v2 旧档按历史通关补发首通晶核、补成已拥有角色、金币不动、重复迁移不重复发
//   凝炼：50 金币 1 枚，49 / 50 临界、余额不足不扣
//   招募：首次 30、之后 60；晶核不够且不凝炼 → 失败不扣；按差额凝炼 → 一次扣清；已拥有不能再买
//   T-025：招募 / 凝炼面板按正文实际下边界排按钮（余额不足 / 部分补差 / 刚好 / 后续 60 / 大额余额），截图 405×720 + 360×640
//   T-018：单独凝炼先确认（取消不扣、连点只成交一次、余额不足不成交、写进存档）
//   T-017：金币也不够时面板写「还差 N 金币」、按钮禁用；部分晶核 / 刚好够 / 后续 60 只扣实际缺额
//   首通晶核：第 1 关 10、第 2～7 关 5，只发一次，第 8 关起没有
//   金币首测表：通关基础 60 + 15 ×（n-1）封顶 150，噩梦首通 ×1；无尽每分钟 20 起每次 +5 封顶 40；跳过 2 金币、每局前 10 次
//   训练场：试用未拥有的角色，不存快照、不发奖励
// 用法（CI：tools/test/ci.sh）：node check-econ.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M08
 * @feature ES-ECON-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends M08/Save cores convert buyChar grantFirstClear migrate, M12/GameScene trial
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const report = {};
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
  report.logic = await page.evaluate(async () => {
    const { Save, migrate } = await import('./src/systems/save.js');
    const { stageAt } = await import('./src/config/stages.js');
    const { ENDLESS } = await import('./src/config/endless.js');
    const r = {};
    const cleared = { cleared: true, time: 1, kills: 1 };
    const old = { v: 2, gold: 500, characters: [], unlocked: 4, best: { 1: cleared, 2: cleared, 3: cleared }, lastChar: 'frostknight' };
    const m = migrate(JSON.parse(JSON.stringify(old)));
    r.mig = { cores: m.cores, chars: [...m.characters].sort().join(), gold: m.gold, first: m.charFirstUsed, clears: Object.keys(m.coreClears).join() };
    const again = migrate(JSON.parse(JSON.stringify(m)));
    r.again = again.cores;
    // 凝炼
    Save.data.gold = 49; Save.data.cores = 0;
    r.conv49 = Save.convert(1);
    Save.data.gold = 50;
    r.conv50 = [Save.convert(1), Save.gold, Save.cores];
    // 招募
    Save.data.characters = []; Save.data.charFirstUsed = false; Save.data.cores = 20; Save.data.gold = 650;
    r.noConv = Save.buyChar('thunderwalker', false);
    r.noConvWallet = [Save.gold, Save.cores];
    r.buy = Save.buyChar('thunderwalker', true);
    r.after = [Save.gold, Save.cores, Save.ownsChar('thunderwalker'), Save.charPrice()];
    r.again2 = Save.buyChar('thunderwalker', true).ok;
    Save.data.gold = 100; Save.data.cores = 0;
    r.poor = Save.buyChar('frostknight', true);
    r.poorWallet = [Save.gold, Save.cores];
    // T-017：部分晶核、刚好够、后续 60 —— 只扣实际缺额对应的金币和应付晶核
    Save.data.characters = []; Save.data.charFirstUsed = false; Save.data.cores = 10; Save.data.gold = 1000;
    r.partial = [Save.buyChar('thunderwalker', true).ok, Save.gold, Save.cores];
    Save.data.characters = []; Save.data.charFirstUsed = false; Save.data.cores = 30; Save.data.gold = 7;
    r.exact = [Save.buyChar('thunderwalker', true).ok, Save.gold, Save.cores];
    Save.data.cores = 45; Save.data.gold = 800;
    r.later = [Save.charPrice(), Save.buyChar('frostknight', true).ok, Save.gold, Save.cores];
    // 首通晶核
    Save.data.coreClears = {}; Save.data.cores = 0;
    r.fc = [Save.grantFirstClear(1), Save.grantFirstClear(1), Save.grantFirstClear(2), Save.grantFirstClear(8), Save.cores];
    // 金币表
    r.reward = [stageAt(1).reward, stageAt(2).reward, stageAt(7).reward, stageAt(9).reward, stageAt(7).firstClearMul, stageAt(8).firstClearMul];
    r.endless = Array.from({ length: 6 }, (_, i) => Math.min(ENDLESS.goldCap, ENDLESS.goldBase + ENDLESS.goldGrow * i));
    Save.data.characters = []; Save.data.charFirstUsed = false; Save.data.cores = 0; Save.data.gold = 300;
    Save.setRun(null, true);
    return r;
  });
  // 训练场：试用未拥有的深渊使徒
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').scene.start('CharacterSelect'); }); // 花括号：start 返回整个场景，别传回来
  await page.waitForFunction(() => window.__ES.scene.getScene('CharacterSelect')?.sys.isActive(), null, { timeout: 30000 });
  report.ui = await page.evaluate(() => {
    const s = window.__ES.scene.getScene('CharacterSelect');
    s.pick('abyssal');
    // T-017：300 金币、0 晶核、首招 30 → 还差 1200 金币，按钮禁用，不出现负余额
    return { panel: !!s.panel, wallet: s.wallet.text, lines: s.panel && s.panel.lines, canBuy: s.panel && s.panel.canBuy };
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/econ-buy.png` }); // T-025：405×720 原复现场景（300 金币、0 晶核、首招）
  // T-025：正文按换行后的实际下边界排按钮 —— 五种余额下量正文 / 按钮 / 面板的实际边界
  report.layout = await page.evaluate(async () => {
    const { Save } = await import('./src/systems/save.js');
    const s = window.__ES.scene.getScene('CharacterSelect');
    const keep = { gold: Save.data.gold, cores: Save.data.cores, first: Save.data.charFirstUsed };
    const cases = {
      poor: [300, 0, false], partial: [1000, 10, false], exact: [7, 30, false], later: [800, 45, true], rich: [987654321, 123456789, true],
    };
    const r = {};
    for (const [k, [g, c, f]] of Object.entries(cases)) {
      s.closeBuy();
      Save.data.gold = g; Save.data.cores = c; Save.data.charFirstUsed = f;
      s.openBuy('abyssal');
      r[k] = s.panel.bounds;
    }
    s.closeBuy();
    Save.data.gold = 987654321; Save.data.cores = 0;
    s.openConvert(10);
    r.convertRich = s.panel.bounds;
    s.closeBuy();
    Save.data.gold = 1000; Save.data.cores = 10; Save.data.charFirstUsed = false;
    s.openBuy('abyssal'); // 360×640 截图用：部分晶核补差
    window.__keepWallet = keep;
    return r;
  });
  await page.setViewportSize({ width: 360, height: 640 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/econ-buy-360.png` });
  await page.setViewportSize({ width: 405, height: 720 });
  await page.waitForTimeout(300);
  await page.evaluate(async () => {
    const { Save } = await import('./src/systems/save.js');
    const k = window.__keepWallet;
    Save.data.gold = k.gold; Save.data.cores = k.cores; Save.data.charFirstUsed = k.first;
  });
  // T-018：单独凝炼先确认；取消不扣、连点只成交一次、余额不足不成交、写进存档
  report.conv = await page.evaluate(async () => {
    const { Save } = await import('./src/systems/save.js');
    const s = window.__ES.scene.getScene('CharacterSelect');
    s.closeBuy();
    Save.data.gold = 120; Save.data.cores = 0;
    const r = {};
    r.direct = s.convert(1); // 没开确认面板 → 不成交
    s.openConvert(1);
    r.lines = s.panel.lines; r.can = s.panel.canConvert;
    s.closeBuy();
    r.cancel = [Save.gold, Save.cores];
    s.openConvert(1);
    r.twice = [s.convert(1), s.convert(1)];
    r.after = [Save.gold, Save.cores];
    s.openConvert(10);
    r.poorCan = s.panel.canConvert; r.poorLine = s.panel.lines[2];
    s.convert(10);
    r.poor = [Save.gold, Save.cores, !!s.panel];
    const disk = JSON.parse(localStorage.getItem('es.save'));
    r.disk = [disk.gold, disk.cores];
    s.openConvert(1);
    return r;
  });
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${out}/econ-convert.png` });
  await page.evaluate(() => window.__ES.scene.getScene('CharacterSelect').closeBuy());
  await page.evaluate(() => window.__ES.scene.getScene('CharacterSelect').trial('abyssal'));
  await page.waitForFunction(() => window.__ES?.scene.getScene('Game')?.sys.isActive() && window.__ES.scene.getScene('Game').weapons, null, { timeout: 20000 });
  report.trial = await page.evaluate(async () => {
    const { Save } = await import('./src/systems/save.js');
    const gs = window.__ES.scene.getScene('Game');
    gs.spawner.update = () => {};
    const g0 = Save.gold;
    gs.snapT = 0;
    gs.update(0, 33);
    gs.upgrades.apply({ kind: 'skip', id: 'skip' });
    gs.run.victory = true;
    gs.settle();
    return { trial: gs.trial, char: gs.character && gs.character.id, run: Save.run, gold: Save.gold - g0, reward: gs.reward && gs.reward.trial, stage1: !!(Save.best(1) && Save.best(1).cleared) };
  });
} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const L = report.logic || {};
A(L.mig && L.mig.cores === 20 && L.mig.chars === 'abyssal,frostknight,thunderwalker' && L.mig.gold === 500 && L.mig.first === false && L.again === 20, 'migrate: 补发 20 晶核、补成已拥有、金币不动、折扣保留、不重复发');
A(L.conv49 === false && L.conv50 && L.conv50.join() === 'true,0,1', 'convert: 49 不够、50 凝炼 1 枚');
A(L.noConv && !L.noConv.ok && L.noConv.need === 10 && L.noConvWallet.join() === '650,20', 'buy: 晶核不够且不凝炼 → 失败不扣');
A(L.buy && L.buy.ok && L.after.join() === '150,0,true,60' && L.again2 === false, 'buy: 首次 30（凝炼 500 金币补差）、之后 60、不能重复买');
A(L.poor && !L.poor.ok && L.poorWallet.join() === '100,0', 'buy: 金币也不够 → 失败不扣');
A(L.fc && L.fc.join() === '10,0,5,0,15', 'firstClear: 第 1 关 10、第 2 关 5、只发一次、第 8 关没有');
A(L.reward && L.reward.join() === '60,75,150,150,2,1', 'reward: 60 + 15 ×（n-1）封顶 150，噩梦首通 ×1');
A(L.endless && L.endless.join() === '20,25,30,35,40,40', 'endless: 20 起每次 +5 封顶 40');
const U = report.ui || {};
A(U.panel && U.wallet && U.wallet.includes('晶核'), 'ui: 未拥有的角色打开招募面板，显示钱包');
A(U.lines && U.lines.join('|').includes('还差 1200 金币') && !U.lines.join().includes('-') && U.canBuy === false, 'T-017: 300 金币 0 晶核 → 还差 1200 金币、按钮禁用、没有负余额');
A(L.partial && L.partial.join() === 'true,0,0', 'T-017: 已有 10 晶核 → 只凝炼缺的 20 枚（1000 金币）');
A(L.exact && L.exact.join() === 'true,7,0', 'T-017: 刚好 30 晶核 → 不动金币');
A(L.later && L.later.join() === '60,true,50,0', 'T-017: 后续 60 晶核，已有 45 → 凝炼 15 枚（750 金币）');
// T-025：正文下边界到第一个按钮 ≥ 12，按钮之间 ≥ 12，按钮都在面板里
const LY = report.layout || {};
const fits = (b) => b && b.text && b.buttons.length >= 2 && b.text.bottom + 12 <= b.buttons[0].top
  && b.buttons.every((x, i) => (i === 0 || b.buttons[i - 1].bottom + 12 <= x.top) && x.top >= b.panel.top && x.bottom <= b.panel.bottom && x.left >= b.panel.left && x.right <= b.panel.right)
  && b.text.top >= b.panel.top && b.text.left >= b.panel.left && b.text.right <= b.panel.right && b.panel.top >= 0 && b.panel.bottom <= 1280;
for (const k of ['poor', 'partial', 'exact', 'later', 'rich', 'convertRich']) A(fits(LY[k]), `T-025: ${k} 正文和按钮不重叠、间距 ≥ 12、都在面板内 ${JSON.stringify(LY[k])}`);
A(LY.poor && LY.poor.buttons.length === 3, 'T-025: 招募面板三个按钮');
const C = report.conv || {};
A(C.direct === false && C.lines && C.lines.join('|').includes('消耗 50 金币') && C.lines.join('|').includes('金币 70　晶核 1') && C.lines.join('|').includes('单向') && C.can === true, 'T-018: 凝炼确认页写明消耗、获得、兑换后余额和单向');
A(C.cancel && C.cancel.join() === '120,0', 'T-018: 取消不扣款');
A(C.twice && C.twice.join() === 'true,false' && C.after.join() === '70,1', 'T-018: 连点确认只成交一次');
A(C.poorCan === false && C.poorLine.includes('还差 430') && C.poor.join() === '70,1,false', 'T-018: 余额不足不成交');
A(C.disk && C.disk.join() === '70,1', 'T-018: 成交后立即写进存档（重启余额正确）');
const T = report.trial || {};
A(T.trial && T.char === 'abyssal' && T.run === null && T.gold === 0 && T.reward && !T.stage1, 'trial: 训练场试用未拥有角色，不存快照、不发金币、不记通关');
report.errors = errs;
console.log(JSON.stringify(report, null, 1));
await browser.close();
