// T-050 无尽结算与复活钱包（Codex D19 §C，docs/design-review-d19.md）：
//   - 奖励表：35 分钟 精华 10 + 结晶 2，40 分钟 风暴之心 1，之后两档交替
//   - 结算页「本局金币」只算已入钱包的部分（不含待领定时金币），待领单列一行；复活只能用钱包
//   - 钱包不够、加上待领够：复活按钮灰、写明待领不能用；revive() 失败不扣
//   - 复活后再死：待领接着累计；离开结算页后钱包 / 材料到账 = 页面上的待领
//   - 0 材料（3 分钟）只显示金币；40 分钟 + 六位数金币：数字缩小不挤标签；首次奖励点开有名字
//   - 截图 360 宽：endless-wallet-short.png / endless-wallet-40.png
// 用法（CI：tools/test/ci.sh）：node check-endless-wallet.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M07
 * @feature ES-ENDREW-02.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends scenes/GameOverScene（statTexts / endlessLine / reviveNote / toggleFirsts）, systems/endless-rewards, config/endless tierReward
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const report = {};

const menuUp = () => page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
const frames = async (n = 2) => { const f0 = await page.evaluate(() => window.__ES.loop.frame); await page.waitForFunction((f) => window.__ES.loop.frame >= f, f0 + n, { timeout: 10000, polling: 30 }); };
const startSolo = async () => {
  await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); if (g.weapons) g.weapons.__old = true; g.openLevelUp = () => {}; g.openRelic = () => {}; window.__ES.scene.getScenes(true)[0].scene.start('Game', { stage: 1, main: 'laser', endless: 'solo' }); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && !g.weapons.__old && g.run && g.run.endless; }, null, { timeout: 20000, polling: 100 });
  await calm();
};
const calm = () => page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  gs.spawner.update = () => {};
  gs.bosses.update = () => {};
  gs.player.stats.maxHp = gs.player.hp = 1e7;
  gs.coins.pool.releaseAll();
});
const to = (sec) => page.evaluate((sec) => { const gs = window.__ES.scene.getScene('Game'); gs.run.time = gs.run.endlessAt + sec - 0.02; gs.update(0, 1000 / 30); }, sec);
// 捡到 n 金币（和正式金币一样：本局 + 钱包）
const coin = (n) => page.evaluate((n) => { const gs = window.__ES.scene.getScene('Game'); gs.run.gold += n; window.__S.addGold(n); }, n);
const die = async () => {
  await page.evaluate(() => { window.__ES.scene.getScene('Game').player.alive = false; });
  await page.waitForFunction(() => window.__ES.scene.getScene('GameOver')?.sys.isActive() && window.__ES.scene.getScene('GameOver').statTexts, null, { timeout: 10000, polling: 100 });
  await frames(3);
  return page.evaluate(() => {
    const go = window.__ES.scene.getScene('GameOver');
    const g = go.statTexts['本局金币'];
    const label = go.children.list.find((o) => o.type === 'Text' && o.text === '本局金币');
    return {
      gold: g && g.text, goldLeft: g && Math.round(g.getBounds().left), labelRight: label && Math.round(label.getBounds().right),
      endless: go.endlessSummary, icons: go.endlessRow ? go.endlessRow.list.filter((o) => o.type === 'Image').map((o) => `${o.texture.key}:${o.frame.name}`) : [], rowW: go.endlessRow ? Math.round(go.endlessRow.getBounds().width) : 0, note: go.reviveNote && go.reviveNote.text,
      wallet: window.__S.gold, mat: { ...(window.__S.data.materials || {}) }, cost: window.__ES.scene.getScene('Game').reviveCost,
    };
  });
};
const leave = async () => { await page.evaluate(() => window.__ES.scene.getScene('Game').toMenu()); await menuUp(); return page.evaluate(() => ({ wallet: window.__S.gold, mat: { ...(window.__S.data.materials || {}) }, cores: window.__S.cores || 0 })); };

try {
  await page.goto(url);
  await menuUp();
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); window.__S = Save; const { tierReward } = await import('./src/config/endless.js'); window.__TR = tierReward; });
  report.tiers = await page.evaluate(() => [7, 8, 9, 10].map((k) => window.__TR(k)));

  // ---------- 钱包不够、加上待领够 ----------
  await page.evaluate(() => { window.__S.data.gold = 0; window.__S.data.materials = { essence: 0, crystal: 0, heart: 0 }; window.__S.flush(); });
  await startSolo();
  await coin(40);
  await to(599.9); // 1～9 分钟待领
  await to(600.01);
  const g1 = await die();
  report.short = g1;
  await page.screenshot({ path: `${out}/endless-wallet-short.png` });
  report.reviveFail = await page.evaluate(() => ({ ok: window.__ES.scene.getScene('Game').revive(), wallet: window.__S.gold }));
  // ---------- 补够钱包 → 复活 → 再死：待领接着累计 ----------
  await page.evaluate(() => { window.__S.addGold(5000); });
  report.revive = await page.evaluate(() => ({ cost: window.__ES.scene.getScene('Game').reviveCost, before: window.__S.gold, ok: window.__ES.scene.getScene('Game').revive(), after: window.__S.gold }));
  await page.waitForFunction(() => !window.__ES.scene.getScene('GameOver').sys.isActive(), null, { timeout: 5000, polling: 100 });
  await calm();
  await to(660.01);
  const g2 = await die();
  report.again = g2;
  report.settle = await leave();

  // ---------- 0 材料（3 分钟）----------
  await startSolo();
  await to(180.01);
  report.zero = await die();
  await leave();

  // ---------- 40 分钟 + 六位数金币 ----------
  await page.evaluate(() => { window.__S.data.gold = 123456; window.__S.flush(); });
  await startSolo();
  await coin(234567);
  await to(2399.9);
  await to(2400.01);
  report.forty = await die();
  await page.screenshot({ path: `${out}/endless-wallet-40.png` });
  // 首次奖励点开 / 收起
  report.firsts = await page.evaluate(() => {
    const go = window.__ES.scene.getScene('GameOver');
    const has = !!go.endlessLine.input;
    go.endlessLine.emit('pointerup');
    const open = go.endlessFirsts && go.endlessFirsts.list.find((o) => o.type === 'Text').text;
    return { has, open };
  });
  await frames(2);
  await page.screenshot({ path: `${out}/endless-wallet-firsts.png` });
  report.firsts.closed = await page.evaluate(() => { const go = window.__ES.scene.getScene('GameOver'); go.toggleFirsts([]); return go.endlessFirsts === null; });
  await leave();
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}

const T = report.tiers || [];
A(T[0] && T[0].essence === 10 && T[0].crystal === 2 && T[1] && T[1].heart === 1 && T[2] && T[2].essence === 10 && T[3] && T[3].heart === 1, `35 分钟 精华 10 + 结晶 2、40 分钟心 1、之后交替（${JSON.stringify(T)}）`);
const S = report.short || {};
// 1～10 分钟定时金币：20,25,30,35,40×6 = 350
A(S.gold && S.gold.startsWith('+40　') && S.gold.includes('钱包 40'), `本局金币只算已入钱包的 40（${S.gold}）`);
A(S.endless && S.endless.includes('金币 +350') && S.endless.includes('精华 +30') && S.endless.includes('不能用于本局复活'), `待领单列（${S.endless}）`);
A(S.cost > 40 && S.cost <= 40 + 350 && S.note && S.note.includes('待领 350') && S.note.includes('不能用于复活'), `钱包不够、加待领够：写明待领不能用（${S.note}，复活 ${S.cost}）`);
A(report.reviveFail && report.reviveFail.ok === false && report.reviveFail.wallet === 40, '钱包不够时复活不扣');
const R = report.revive || {};
A(R.ok && R.after === R.before - R.cost, `钱包够时复活只扣钱包（${JSON.stringify(R)}）`);
const G2 = report.again || {};
A(G2.endless && G2.endless.includes('金币 +390'), `复活后再死待领接着累计 350 + 40（${G2.endless}）`);
A(G2.gold && G2.gold.startsWith(`+40　`), `再死时本局金币仍只算已入钱包（${G2.gold}）`);
const ST = report.settle || {};
A(ST.wallet === (G2.wallet || 0) + 390 && ST.mat.essence === 30 && ST.mat.crystal === 1, `离开后到账 = 页面待领（钱包 ${G2.wallet} → ${ST.wallet}，${JSON.stringify(ST.mat)}）`);
const Z = report.zero || {};
A(Z.endless && Z.endless.includes('金币 +75') && !/精华|结晶|心 \+/.test(Z.endless.split('\n')[0]), `0 材料只显示金币（${Z.endless}）`);
const F = report.forty || {};
A(F.endless && F.endless.includes('心 +'), `40 分钟有风暴之心（${F.endless}）`);
A(S.icons && S.icons.join() === 'coin:__BASE,hud-resources:0,hud-resources:1', `待领行用图标：金币 + 精华 + 结晶（${S.icons}）`);
A(F.icons && F.icons.includes('hud-resources:2') && F.endless.includes('风暴之心 +') && F.rowW <= 682, `40 分钟：风暴之心图标 + 全名，整行不超宽（${F.icons}，宽 ${F.rowW}）`);
A(F.gold && F.gold.startsWith('+234567') && F.goldLeft >= F.labelRight + 20, `六位数金币缩小不挤标签（${F.gold}，数字左 ${F.goldLeft} / 标签右 ${F.labelRight}）`);
const FI = report.firsts || {};
// 10 分钟晶核在第一局已经领过（首次奖励全档一次），40 分钟这局剩 15 / 20 / 30 分钟三项
A(FI.has && FI.open && FI.open.includes('30 分钟') && !FI.open.includes('风暴晶核') && FI.closed, `首次奖励点开有名字（已领过的不再列）、再点收起（${FI.open}）`);

await browser.close();
console.log(JSON.stringify({ errors: errs, report }, null, 1));
