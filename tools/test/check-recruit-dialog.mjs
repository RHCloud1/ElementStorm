// T-071 招募确认框与小屏回归（Codex D21，docs/design-review-d21.md）：只动招募确认框，整页重设计归 Codex。360×640、390×844 各一遍：
//   - 15 晶核 + 749 金：缺 15 晶核需 750 金、还差 1 金币，确认按钮禁用，点了不扣
//   - 15 晶核 + 750 金：缺口和消耗、确认后余额（0 金币 · 0 晶核）分行；真实指针快速连点两下只招募一次
//   - 长数字（1234567 金）：每行不折行、整段在面板里；取消不扣；已招募的角色不再弹确认框
//   截图 recruit-<宽>-<场景>.png
// 用法（CI：tools/test/ci.sh）：node check-recruit-dialog.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M07
 * @feature ES-ECON-03.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends CharacterSelectScene.openBuy / dialog / buy, Save.buyChar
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
  const frames = async (n = 3) => { const f0 = await page.evaluate(() => window.__ES.loop.frame); await page.waitForFunction((f) => window.__ES.loop.frame >= f, f0 + n, { timeout: 10000, polling: 30 }); };
  const at = (lx, ly) => page.evaluate(([lx, ly]) => { const c = document.querySelector('canvas').getBoundingClientRect(); return { x: c.left + (lx * c.width) / 720, y: c.top + (ly * c.height) / 1280 }; }, [lx, ly]);
  const open = async (gold, cores, owned = []) => {
    await page.evaluate(({ gold, cores, owned }) => {
      const S = window.__S; S.data.gold = gold; S.data.cores = cores; S.data.characters = owned; S.data.charFirstUsed = false; S.flush();
      const sm = window.__ES.scene; for (const k of ['CharacterSelect', 'Menu']) if (sm.isActive(k)) sm.stop(k);
      sm.start('CharacterSelect');
    }, { gold, cores, owned });
    await page.waitForFunction(() => window.__ES.scene.getScene('CharacterSelect')?.sys.isActive(), null, { timeout: 10000, polling: 100 });
    await frames(3);
    await page.evaluate(() => window.__ES.scene.getScene('CharacterSelect').openBuy('thunderwalker'));
    await frames(3);
  };
  const state = () => page.evaluate(() => {
    const s = window.__ES.scene.getScene('CharacterSelect'), S = window.__S;
    const p = s.panel;
    const txt = p && p.layer.find((o) => o.type === 'Text' && o.text.startsWith('招募'));
    return { open: !!p, lines: p && p.lines, canBuy: p && p.canBuy, bounds: p && p.bounds, rendered: txt ? txt.text : null, scale: txt ? +txt.scaleX.toFixed(3) : null, gold: S.gold, cores: S.cores, owned: (S.data.characters || []).slice() };
  });
  const confirmXY = async () => { const b = await page.evaluate(() => window.__ES.scene.getScene('CharacterSelect').panel.bounds.buttons[0]); return at((b.left + b.right) / 2, (b.top + b.bottom) / 2); };
  const shot = (n) => page.screenshot({ path: `${out}/recruit-${w}-${n}.png` });
  try {
    await page.goto(url);
    await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
    await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); window.__S = Save; });

    // 749：不够
    await open(749, 15);
    R.s749 = await state();
    await shot('749');
    const c1 = await confirmXY(); await page.mouse.click(c1.x, c1.y); await frames(3);
    R.s749.after = await state();
    // 取消
    await page.evaluate(() => window.__ES.scene.getScene('CharacterSelect').closeBuy());
    await frames(2);
    R.cancel = await state();

    // 750：刚好够，连点两下
    await open(750, 15);
    R.s750 = await state();
    await shot('750');
    const c2 = await confirmXY();
    await page.mouse.click(c2.x, c2.y); await page.mouse.click(c2.x, c2.y);
    await page.waitForFunction(() => window.__ES.scene.getScene('CharacterSelect')?.sys.isActive(), null, { timeout: 10000, polling: 100 });
    await frames(4);
    R.s750.after = await page.evaluate(() => ({ gold: window.__S.gold, cores: window.__S.cores, owned: (window.__S.data.characters || []).slice(), last: window.__S.data.lastChar }));

    // 长数字
    await open(1234567, 15);
    R.long = await state();
    await shot('long');
    await page.evaluate(() => window.__ES.scene.getScene('CharacterSelect').closeBuy());

    // 已招募：不再弹
    await open(5000, 100, ['thunderwalker']);
    R.owned = await state();
  } catch (e) {
    errs.push(`[${w}] EXCEPTION: ` + (e.stack || e));
  }
  await page.close();
  return R;
}

const inside = (b) => b && b.text.left >= b.panel.left && b.text.right <= b.panel.right && b.text.top >= b.panel.top && b.text.bottom <= b.panel.bottom;
for (const [w, h] of [[360, 640], [390, 844]]) {
  const R = report[w] = await runWidth(w, h);
  const a = R.s749 || {}, b = R.s750 || {}, L = R.long || {};
  A(a.open && a.canBuy === false && a.lines && a.lines.join('|').includes('缺 15 晶核，需 750 金币凝炼') && a.lines.join('|').includes('还差 1 金币'), `[${w}] 749 金：缺 15 晶核需 750、还差 1 金币、不能招募（${JSON.stringify(a.lines)}）`);
  A(a.after && a.after.gold === 749 && a.after.cores === 15 && a.after.owned.length === 0, `[${w}] 749 金：点确认不扣`);
  A(R.cancel && !R.cancel.open && R.cancel.gold === 749 && R.cancel.cores === 15, `[${w}] 取消：关掉、不扣`);
  A(b.open && b.canBuy && b.lines && b.lines[1] === '现有　750 金币　·　15 晶核' && b.lines.join('|').includes('缺 15 晶核　→　凝炼消耗 750 金币') && b.lines.join('|').includes('确认后　0 金币　·　0 晶核') && b.lines.join('|').includes('单向'), `[${w}] 750 金：现有 / 价格 / 缺口和消耗 / 确认后余额分行、保留单向提示（${JSON.stringify(b.lines)}）`);
  A(b.rendered && b.rendered.split('\n').filter(Boolean).length === b.lines.join('\n').split('\n').filter(Boolean).length, `[${w}] 750 金：没有自动折行（${JSON.stringify(b.rendered)}）`);
  A(b.after && b.after.gold === 0 && b.after.cores === 0 && b.after.owned.join() === 'thunderwalker', `[${w}] 750 金：连点两下只招募一次（${JSON.stringify(b.after)}）`);
  A(inside(L.bounds) && L.rendered && L.rendered.split('\n').filter(Boolean).length === L.lines.join('\n').split('\n').filter(Boolean).length, `[${w}] 长数字：不折行、整段在面板里（缩放 ${L.scale}，${JSON.stringify(L.bounds)}）`);
  A(R.owned && !R.owned.open, `[${w}] 已招募的不再弹确认框`);
}
await browser.close();
console.log(JSON.stringify({ errors: errs, report }, null, 1));
