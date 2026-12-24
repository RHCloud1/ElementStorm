// T-056 结算背景与复活恢复（Codex D20，docs/design-review-d20.md）：360×640、390×844 各跑一遍
//   场景：开场死亡（开场横幅还在）/ 普通死亡（60 秒）/ 独立无尽 40 分钟（跳时）/ 复活后再死 / 通关转无尽
//   结算页打开时：战斗 HUD 不显示、不收输入（点暂停按钮的位置不会打开暂停页）、开场横幅收掉；结算页自己的文字互不重叠、都在屏幕内
//   复活 / 转无尽后：HUD 恢复显示和输入，横幅不重播；截图 result-<宽>-<场景>.png（跳时的场景文件名带 jump）
// 用法（CI：tools/test/ci.sh）：node check-result-layout.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M07
 * @feature ES-RESULT-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends GameScene.hudResult / revive / startEndless, HudScene.setResultMode, GameOverScene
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
  page.on('console', (m) => { if (m.type() === 'error') errs.push(`[${w}] console: ` + m.text()); });
  const R = {};
  const frames = async (n = 3) => { const f0 = await page.evaluate(() => window.__ES.loop.frame); await page.waitForFunction((f) => window.__ES.loop.frame >= f, f0 + n, { timeout: 30000, polling: 30 }); };
  const at = (lx, ly) => page.evaluate(([lx, ly]) => { const c = document.querySelector('canvas').getBoundingClientRect(); return { x: c.left + (lx * c.width) / 720, y: c.top + (ly * c.height) / 1280 }; }, [lx, ly]);
  const start = async (data) => {
    await page.evaluate((data) => { window.__ES.scene.stop('GameOver'); const g = window.__ES.scene.getScene('Game'); if (g.weapons) g.weapons.__old = true; g.openLevelUp = () => {}; g.openRelic = () => {}; g.openActiveTip = () => {}; window.__ES.scene.getScenes(true)[0].scene.start('Game', data); }, data);
    await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && !g.weapons.__old && g.run && window.__ES.scene.getScene('Hud')?.sys.isActive(); }, null, { timeout: 20000, polling: 100 });
    await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.spawner.update = () => {}; gs.bosses.update = () => {}; });
  };
  const hudState = () => page.evaluate(() => {
    const hud = window.__ES.scene.getScene('Hud');
    return { visible: hud.sys.settings.visible, input: hud.input.enabled, banner: !!hud.banner, result: !!hud.resultMode, pause: !!window.__ES.scene.getScene('Pause')?.sys.isActive() };
  });
  // 结算页自己的文字：互相不重叠、都在屏幕内（去掉 padding 算实际字的范围）
  const layout = () => page.evaluate(() => {
    const go = window.__ES.scene.getScene('GameOver');
    const texts = [];
    const walk = (list) => { for (const o of list) { if (o.list) walk(o.list); else if (o.type === 'Text' && o.visible && o.text && o.alpha > 0.05) texts.push(o); } };
    walk(go.children.list);
    const box = (t) => { const b = t.getBounds(); const p = t.padding || {}; const sx = Math.abs(t.scaleX), sy = Math.abs(t.scaleY); return { x1: b.x + (p.left || 0) * sx, x2: b.right - (p.right || 0) * sx, y1: b.y + (p.top || 0) * sy, y2: b.bottom - (p.bottom || 0) * sy, s: t.text.split('\n')[0].slice(0, 14) }; };
    const B = texts.map(box);
    const overlaps = [];
    for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
      const a = B[i], b = B[j];
      if (a.x1 < b.x2 - 2 && b.x1 < a.x2 - 2 && a.y1 < b.y2 - 2 && b.y1 < a.y2 - 2) overlaps.push(`${a.s} × ${b.s}`);
    }
    const outside = B.filter((b) => b.x1 < -1 || b.x2 > 721 || b.y1 < -1 || b.y2 > 1281).map((b) => b.s);
    return { n: B.length, overlaps, outside };
  });
  const die = async () => {
    await page.evaluate(() => { window.__ES.scene.getScene('Game').player.alive = false; });
    await page.waitForFunction(() => window.__ES.scene.getScene('GameOver')?.sys.isActive(), null, { timeout: 30000, polling: 100 });
    await frames(4);
  };
  // 在暂停按钮的位置点一下（HUD 藏起来时不应打开暂停页）
  const tapPause = async () => {
    const pb = await page.evaluate(() => { const b = window.__ES.scene.getScene('Hud').pauseBtn; return { x: b.x, y: b.y }; });
    const p = await at(pb.x, pb.y);
    await page.mouse.click(p.x, p.y);
    await frames(3);
  };
  const shot = (name) => page.screenshot({ path: `${out}/result-${w}-${name}.png` });
  const revive = async () => {
    await page.evaluate(() => { window.__S.addGold(5000); const gs = window.__ES.scene.getScene('Game'); gs.reviveCost; gs.revive(); });
    await page.waitForFunction(() => !window.__ES.scene.getScene('GameOver').sys.isActive(), null, { timeout: 5000, polling: 100 });
    await frames(4);
  };
  try {
    await page.goto(url);
    await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
    await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); window.__S = Save; Save.data.gold = 5000; Save.flush(); });

    // ---- 开场死亡：横幅还在 ----
    await start({ stage: 1, main: 'laser' });
    await frames(10);
    R.openBefore = await hudState();
    await die();
    R.open = { hud: await hudState(), layout: await layout() };
    await shot('opening');
    await tapPause();
    R.open.afterTap = await hudState();
    await revive();
    R.openRevived = await hudState();
    await page.waitForTimeout(300);
    await shot('opening-revived');
    // ---- 复活后再死 ----
    await die();
    R.again = { hud: await hudState(), layout: await layout() };

    // ---- 普通死亡（60 秒） ----
    await start({ stage: 1, main: 'laser' });
    await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); for (let i = 0; i < 60 * 30; i++) gs.update(0, 1000 / 30); });
    await die();
    R.normal = { hud: await hudState(), layout: await layout() };
    await shot('normal-60s');

    // ---- 独立无尽 40 分钟（跳时） ----
    await start({ stage: 1, main: 'laser', endless: 'solo' });
    await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.player.stats.maxHp = gs.player.hp = 1e7; gs.run.time = gs.run.endlessAt + 2399.9; gs.update(0, 1000 / 30); gs.run.time = gs.run.endlessAt + 2400.01; gs.update(0, 1000 / 30); });
    await die();
    R.endless40 = { hud: await hudState(), layout: await layout() };
    await shot('endless40-jump');
    await tapPause();
    R.endless40.afterTap = await hudState();

    // ---- 通关转无尽 ----
    await start({ stage: 1, main: 'laser' });
    await page.evaluate(() => {
      const gs = window.__ES.scene.getScene('Game');
      gs.player.stats.maxHp = gs.player.hp = 1e7;
      gs.run.time = 420;
      gs.bosses.update = Object.getPrototypeOf(gs.bosses).update.bind(gs.bosses);
      gs.bosses.schedule = [{ at: gs.run.time + 0.05, id: 'golem', final: true }];
      gs.bosses.bossIndex = 0;
    });
    await page.waitForFunction(() => !!window.__ES.scene.getScene('Game').bosses.boss, null, { timeout: 30000, polling: 100 });
    await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); const b = gs.bosses.boss; gs.combat.damage(b, b.hp + 1, {}); });
    await page.waitForFunction(() => window.__ES.scene.getScene('GameOver')?.sys.isActive() && window.__ES.scene.getScene('GameOver').endlessButton, null, { timeout: 30000, polling: 100 });
    await frames(4);
    R.victory = { hud: await hudState(), layout: await layout() };
    await shot('victory-jump');
    await page.evaluate(() => window.__ES.scene.getScene('Game').startEndless());
    await page.waitForFunction(() => !window.__ES.scene.getScene('GameOver').sys.isActive(), null, { timeout: 5000, polling: 100 });
    await frames(4);
    R.continued = await hudState();
  } catch (e) {
    errs.push(`[${w}] EXCEPTION: ` + (e.stack || e));
  }
  await page.close();
  return R;
}

for (const [w, h] of [[360, 640], [390, 844]]) {
  const R = report[w] = await runWidth(w, h);
  A(R.openBefore && R.openBefore.banner && R.openBefore.visible, `[${w}] 开场横幅在（${JSON.stringify(R.openBefore)}）`);
  for (const k of ['open', 'again', 'normal', 'endless40', 'victory']) {
    const x = R[k];
    if (!x) { A(false, `[${w}] ${k} 没跑完`); continue; }
    A(!x.hud.visible && !x.hud.input && !x.hud.banner && x.hud.result, `[${w}] ${k}：结算页下 HUD 隐藏、不收输入、横幅收掉（${JSON.stringify(x.hud)}）`);
    A(x.layout.n > 3 && x.layout.overlaps.length === 0, `[${w}] ${k}：结算页文字不重叠（${x.layout.overlaps.join('；')}）`);
    A(x.layout.outside.length === 0, `[${w}] ${k}：结算页文字都在屏幕内（${x.layout.outside.join('；')}）`);
  }
  A(R.open && R.open.afterTap && !R.open.afterTap.pause, `[${w}] 结算页下点暂停按钮的位置不会打开暂停页`);
  A(R.endless40 && R.endless40.afterTap && !R.endless40.afterTap.pause, `[${w}] 无尽 40 分钟结算页下点暂停位置也不触发`);
  A(R.openRevived && R.openRevived.visible && R.openRevived.input && !R.openRevived.banner && !R.openRevived.result, `[${w}] 复活后 HUD 恢复、横幅不重播（${JSON.stringify(R.openRevived)}）`);
  A(R.continued && R.continued.visible && R.continued.input && !R.continued.result, `[${w}] 通关转无尽后 HUD 恢复（${JSON.stringify(R.continued)}）`);
}
await browser.close();
console.log(JSON.stringify({ errors: errs, report }, null, 1));
