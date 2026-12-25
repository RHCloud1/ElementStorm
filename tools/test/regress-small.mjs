// T-065 小屏回归（Codex D20，docs/design-review-d20.md）：360×640、390×844 各一遍，截图文件名标明是否跳时（-jump / -live）。
//   tip     新档首局提示（等开场横幅过去，真实时间）            study   研修页 Lv10 详情
//   wallet  无尽 40 分钟 + 六位数钱包的结算页（跳时）           recruit 招募补差确认（15 晶核 + 800 金）
//   resume  独立无尽 5:00 掉箱后保存退出再继续（跳时）          drops   200 颗经验 + 60 枚金币的高密场景（真实时间）
// 每张图所在场景检查：可见文字不超出屏幕；结算页另查互不重叠（弹窗 / 详情盖在列表上、HUD 字叠在面板上是设计，只记录）。结构 / 逻辑断言在各自的 check-*.mjs，这里只做小屏外观回归。
// 用法（CI：tools/test/ci.sh）：node regress-small.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M07
 * @feature ES-QA-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头；只截图和查文字布局
 * @depends MenuScene, GameScene, HudScene, GameOverScene, StudyScene, CharacterSelectScene
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [];
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const report = {};

async function runWidth(w, h) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.on('pageerror', (e) => errs.push(`[${w}] ` + String(e.stack || e)));
  const R = {};
  const frames = async (n = 3) => { const f0 = await page.evaluate(() => window.__ES.loop.frame); await page.waitForFunction((f) => window.__ES.loop.frame >= f, f0 + n, { timeout: 30000, polling: 30 }); };
  const shot = (name) => page.screenshot({ path: `${out}/small-${w}-${name}.png` });
  // 场景里可见文字：不出屏、互不重叠（同一个容器里的字不比较，按钮底和字是一体的）
  const layout = (key) => page.evaluate((key) => {
    const sc = window.__ES.scene.getScene(key);
    const items = [];
    const walk = (list, owner) => { for (const o of list) { if (o.list) walk(o.list, o); else if (o.type === 'Text' && o.visible && o.text && o.alpha > 0.05 && (!owner || owner.visible)) items.push({ o, owner }); } };
    walk(sc.children.list, null);
    const box = ({ o, owner }) => { const b = o.getBounds(); const p = o.padding || {}; const sx = Math.abs(o.scaleX * (owner ? owner.scaleX : 1)), sy = Math.abs(o.scaleY * (owner ? owner.scaleY : 1)); return { x1: b.x + (p.left || 0) * sx, x2: b.right - (p.right || 0) * sx, y1: b.y + (p.top || 0) * sy, y2: b.bottom - (p.bottom || 0) * sy, s: o.text.split('\n')[0].slice(0, 12), owner }; };
    const B = items.map(box);
    const overlaps = [];
    for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
      const a = B[i], b = B[j];
      if (a.owner && a.owner === b.owner) continue;
      if (a.x1 < b.x2 - 2 && b.x1 < a.x2 - 2 && a.y1 < b.y2 - 2 && b.y1 < a.y2 - 2) overlaps.push(`${a.s} × ${b.s}`);
    }
    return { n: B.length, overlaps, outside: B.filter((b) => b.x1 < -1 || b.x2 > 721 || b.y1 < -1 || b.y2 > 1281).map((b) => b.s) };
  }, key);
  const start = async (data) => {
    await page.evaluate((data) => { const sm = window.__ES.scene; for (const k of ['GameOver', 'Hud', 'Study', 'CharacterSelect']) if (sm.isActive(k) || sm.isPaused(k)) sm.stop(k); const g = sm.getScene('Game'); if (g.weapons) g.weapons.__old = true; g.openLevelUp = () => {}; g.openRelic = () => {}; g.openActiveTip = () => {}; if (sm.isActive('Game') || sm.isPaused('Game')) sm.stop('Game'); if (sm.isActive('Menu')) sm.stop('Menu'); sm.start('Game', data); }, data);
    await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && !g.weapons.__old && g.run && window.__ES.scene.getScene('Hud')?.sys.isActive(); }, null, { timeout: 20000, polling: 100 });
    await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.spawner.update = () => {}; gs.bosses.update = () => {}; gs.player.stats.maxHp = gs.player.hp = 1e7; });
  };
  const menu = async () => { await page.evaluate(() => { const sm = window.__ES.scene; for (const k of ['GameOver', 'Hud', 'Game', 'Study', 'CharacterSelect']) if (sm.isActive(k) || sm.isPaused(k)) sm.stop(k); sm.start('Menu'); }); await page.waitForFunction(() => window.__ES.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 }); };
  try {
    await page.goto(url);
    await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
    await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); window.__S = Save; delete Save.data.seenTips; Save.flush(); });

    // tip（真实时间）
    await start({ stage: 1, main: 'laser' });
    await page.evaluate(() => { const w = window.__ES.scene.getScene('Game').weapons; for (const id of ['flame', 'nova', 'orbit', 'tornado']) if (!w.owned.has(id)) { w.add(id); w.owned.get(id).update = () => {}; } });
    // 横幅和「元素护体」提示先播完才轮到它；CI 机器慢时 15 秒里游戏只走 1 秒（12-25 遇到），放宽到 90 秒
    await page.waitForFunction(() => !!window.__ES.scene.getScene('Hud').firstTip, null, { timeout: 90000, polling: 100 }).catch(() => {});
    await frames(3);
    R.tip = { shown: await page.evaluate(() => !!window.__ES.scene.getScene('Hud').firstTip), layout: await layout('Hud') };
    await shot('tip-live');

    // study（真实时间）
    await menu();
    await page.evaluate(() => { const S = window.__S; S.data.study = { fire: 10 }; S.data.studyBreak = { fire: 1 }; S.data.materials = { essence: 5, crystal: 1, heart: 0 }; S.data.gold = 123456; S.flush(); window.__ES.scene.getScene('Menu').scene.start('Study'); });
    await page.waitForFunction(() => window.__ES.scene.getScene('Study')?.sys.isActive() && window.__ES.scene.getScene('Study').rows, null, { timeout: 30000, polling: 100 });
    await page.evaluate(() => window.__ES.scene.getScene('Study').select('fire'));
    await frames(3);
    R.study = { layout: await layout('Study') };
    await shot('study-live');

    // wallet（跳时）
    await page.evaluate(() => { window.__S.data.gold = 123456; window.__S.flush(); });
    await start({ stage: 1, main: 'laser', endless: 'solo' });
    await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.run.gold += 234567; window.__S.addGold(234567); gs.run.time = gs.run.endlessAt + 2399.9; gs.update(0, 1000 / 30); gs.run.time = gs.run.endlessAt + 2400.01; gs.update(0, 1000 / 30); gs.player.alive = false; });
    await page.waitForFunction(() => window.__ES.scene.getScene('GameOver')?.sys.isActive(), null, { timeout: 30000, polling: 100 });
    await frames(4);
    R.wallet = { layout: await layout('GameOver'), hudHidden: await page.evaluate(() => !window.__ES.scene.getScene('Hud').sys.settings.visible) };
    await shot('wallet-jump');

    // recruit（真实时间）
    await menu();
    await page.evaluate(() => { const S = window.__S; S.data.cores = 15; S.data.gold = 800; S.data.characters = []; S.data.charFirstUsed = false; S.flush(); window.__ES.scene.getScene('Menu').scene.start('CharacterSelect'); });
    await page.waitForFunction(() => window.__ES.scene.getScene('CharacterSelect')?.sys.isActive(), null, { timeout: 30000, polling: 100 });
    await page.evaluate(() => window.__ES.scene.getScene('CharacterSelect').openBuy('thunderwalker'));
    await frames(3);
    R.recruit = { layout: await layout('CharacterSelect'), lines: await page.evaluate(() => window.__ES.scene.getScene('CharacterSelect').panel.lines) };
    await shot('recruit-live');

    // resume（跳时）
    await menu();
    await start({ stage: 1, main: 'laser', endless: 'solo' });
    await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.run.time = gs.run.endlessAt + 299.8; gs.update(0, 1000 / 30); gs.pickups.pool.forEachActive((it) => { if (it.kind === 'chest') gs.pickups.release(it); }); gs.run.time = gs.run.endlessAt + 300.01; gs.update(0, 1000 / 30); });
    await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); g.weapons.__old = true; g.saveAndQuit(); });
    await page.waitForFunction(() => window.__ES.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
    await page.evaluate(() => window.__ES.scene.getScene('Menu').continueRun());
    await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && !g.weapons.__old; }, null, { timeout: 20000, polling: 100 });
    await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.spawner.update = () => {}; gs.bosses.update = () => {}; });
    await frames(6);
    R.resume = { chests: await page.evaluate(() => { let n = 0; window.__ES.scene.getScene('Game').pickups.pool.forEachActive((it) => { if (it.kind === 'chest') n++; }); return n; }), layout: await layout('Hud') };
    await shot('resume-jump');

    // drops（真实时间）
    await start({ stage: 1, main: 'laser' });
    await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); const p = gs.player; for (let i = 0; i < 200; i++) { const a = i * 2.39, r = 160 + (i % 30) * 10; gs.xp.drop(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, i % 9 === 0 ? 12 : 1); } for (let i = 0; i < 60; i++) { const a = i * 1.7, r = 200 + (i % 20) * 9; gs.coins.drop(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, 1, 1); } });
    await frames(6);
    R.drops = { gems: await page.evaluate(() => window.__ES.scene.getScene('Game').xp.pool.active.length), layout: await layout('Hud') };
    await shot('drops-live');
  } catch (e) {
    errs.push(`[${w}] EXCEPTION: ` + (e.stack || e));
  }
  await page.close();
  return R;
}

for (const [w, h] of [[360, 640], [390, 844]]) {
  const R = report[w] = await runWidth(w, h);
  A(R.tip && R.tip.shown, `[${w}] 首局提示出现`);
  A(R.wallet && R.wallet.hudHidden, `[${w}] 结算页下 HUD 隐藏`);
  A(R.resume && R.resume.chests === 1, `[${w}] 续局后宝箱还在（${R.resume && R.resume.chests}）`);
  A(R.recruit && R.recruit.lines && R.recruit.lines.some((l) => l.includes('750')), `[${w}] 招募补差：15 晶核差 15 枚 = 750 金（${R.recruit && R.recruit.lines}）`);
  for (const k of ['tip', 'study', 'wallet', 'recruit', 'resume', 'drops']) {
    const L = R[k] && R[k].layout;
    if (!L) { A(false, `[${w}] ${k} 没跑完`); continue; }
    A(L.outside.length === 0, `[${w}] ${k}：文字都在屏幕内（${L.outside.join('；')}）`);
    // 弹窗 / 详情盖在列表上、HUD 的字叠在面板上是设计如此：只对结算页断言不重叠，其余只记录
    if (k === 'wallet') A(L.overlaps.length === 0, `[${w}] ${k}：文字不重叠（${L.overlaps.join('；')}）`);
  }
}
await browser.close();
console.log(JSON.stringify({ errors: errs, report }, null, 1));
