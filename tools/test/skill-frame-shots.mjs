// 技能板等级色（T-099）截图 + 断言：同元素五级、融合、主动 / 自动专精、被动、方向列表、摘要、暂停页、无尽、换一批、升级后即时更新、续局、点击区域。
// 用法：node skill-frame-shots.mjs [url] [outDir]（自己起仓库根目录的静态服务）。手机尺寸 360×640。
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
const out = process.argv[3] || '.';
const PORT = 18707;
const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: '../..', stdio: 'ignore' });
const errs = [], R = {};
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const [WHITE, GREEN, BLUE, PURPLE, ORANGE] = [0xffffff, 0x2dff74, 0x35a0ff, 0xc25cff, 0xffa31a], RED = 0xff4040;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  await new Promise((r) => setTimeout(r, 1200));
  const page = await browser.newPage({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => errs.push(String(e.stack || e)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  const shot = (n) => page.screenshot({ path: `${out}/frame-${n}.png`, timeout: 20000 });
  const frames = () => page.evaluate(() => window.__A.levelUp().layout.map((l) => l.frame));
  const bar = () => page.evaluate(async () => { await new Promise((r) => setTimeout(r, 500)); const f0 = window.__ES.loop.frame, t0 = Date.now(); while (window.__ES.loop.frame < f0 + 4 && Date.now() - t0 < 10000) await new Promise((r) => setTimeout(r, 30)); const b = window.__ES.scene.getScene('Hud').skillBar; return { mode: b.mode, starter: b.starterInfo?.frame, slots: b.slots.filter((s) => s && s.id).map((s) => `${s.id}:${s.frame.replace('hud-frame-', '')}:${s.badge}`) }; });
  const eq = (a, b, msg) => A(JSON.stringify(a) === JSON.stringify(b), `${msg} ${JSON.stringify(a)}`);
  await page.goto(`http://127.0.0.1:${PORT}/www/index.html`);
  await page.evaluate(async () => { const m = await import('/tools/skill-frame/actions.js'); window.__A = m.makeActions(window); await window.__A.enter(); });
  await page.evaluate(() => window.__A.fiveLevels(1)); eq(await frames(), [WHITE, GREEN, BLUE], '候选 Lv1～3'); await shot('cards-1-3');
  await page.evaluate(() => window.__A.fiveLevels(3)); eq(await frames(), [BLUE, PURPLE, ORANGE], '候选 Lv3～5'); await shot('cards-3-5');
  // 按下时亮边出现、框不变；移开取消
  const c0 = await page.evaluate(() => window.__A.levelUp().hits.card0);
  A(c0.w >= 640 && c0.h >= 176, `卡片点击区 ${JSON.stringify(c0)}`);
  await page.mouse.move(c0.x / 2, c0.y / 2); await page.mouse.down(); await page.waitForTimeout(250);
  R.edge = await page.evaluate(() => window.__A.levelUp().cardObjs[0].edge.alpha); A(R.edge > 0.5, `按下亮边 ${R.edge}`); await shot('card-pressed');
  await page.mouse.move(2, 2); await page.mouse.up();
  await page.evaluate(() => window.__A.passives()); eq(await frames(), [WHITE, WHITE, WHITE], '新被动'); await shot('passives');
  // 战斗栏四格 Lv1～4
  await page.evaluate(() => { const a = window.__A; a.close(); a.learn('flame', 1); a.learn('chain', 2); a.learn('orbit', 3); a.learn('tornado', 4); });
  R.bar = await bar(); eq(R.bar.slots, ['flame:lv1:level', 'chain:lv2:level', 'orbit:lv3:level', 'tornado:lv4:level'], '战斗栏'); A(R.bar.starter === 'hud-frame-starter-lv1', `起始 ${R.bar.starter}`); await shot('bar');
  // 真实点一次：已学 Lv1 的火 → 候选绿框，选中后战斗栏立刻变绿
  await page.evaluate(() => window.__A.open((all) => all.filter((x) => x.kind === 'weapon' && x.id === 'flame'))); eq(await frames(), [GREEN], 'Lv1 升 Lv2 候选'); await shot('summary');
  const c1 = await page.evaluate(() => window.__A.levelUp().hits.card0); await page.mouse.click(c1.x / 2, c1.y / 2); await page.waitForFunction(() => !window.__ES.scene.isActive('LevelUp'), null, { timeout: 15000 });
  R.after = await bar(); A(R.after.slots[0] === 'flame:lv2:level', `升级后 ${R.after.slots[0]}`);
  // 换一批：新卡颜色仍等于目标等级
  await page.evaluate(() => window.__A.open()); await page.evaluate(() => window.__A.levelUp().tool('roll')); await page.waitForTimeout(700);
  R.roll = await page.evaluate(async () => { const { choiceFrame } = await import('./src/config/skill-frame.js'); const s = window.__A.levelUp(); return { note: s.note, ok: s.layout.every((l, i) => l.frame === choiceFrame(s.choices[i])) }; }); A(R.roll.ok && R.roll.note === '已换一批', `换一批 ${JSON.stringify(R.roll)}`);
  // 起始升级、四格满级
  await page.evaluate(() => { const a = window.__A; a.close(); a.starter(4); for (const k of ['flame', 'chain', 'orbit', 'tornado']) a.learn(k, 5); });
  R.max = await bar(); A(R.max.slots.every((s) => s.includes(':lv5:')) && R.max.starter === 'hud-frame-starter-lv4', `满级 ${JSON.stringify(R.max)}`);
  // 方向列表全红；详情红；摘要展开
  await page.evaluate(async () => { await window.__A.group(); const s = window.__A.levelUp(); s.openFusions(s.choices[0]); }); await page.waitForTimeout(500);
  R.list = await page.evaluate(() => window.__A.levelUp().sheet.rows.map((r) => r.frame)); A(R.list.length > 1 && R.list.every((f) => f === RED), `方向列表 ${R.list}`); await shot('directions');
  await page.evaluate(() => window.__A.levelUp().back()); await page.waitForTimeout(400); A((await frames())[0] === RED, '融合 / 专精组卡红框'); await shot('group');
  await page.evaluate(() => { window.__A.close(); window.__A.fuse(); }); R.fused = await bar(); A(R.fused.slots.some((s) => s.endsWith(':fusion-red:fusion')), `融合 ${R.fused.slots}`);
  A(await page.evaluate(() => window.__A.spec(false)), '出自动专精卡'); R.spec = await bar(); A(R.spec.slots.some((s) => s.endsWith(':special-red:gold')), `自动专精 ${R.spec.slots}`); await shot('fusion-spec');
  await page.evaluate(async () => { await window.__A.open(); window.__A.levelUp().openLoad(); }); await page.waitForTimeout(500);
  R.load = await page.evaluate(() => window.__A.levelUp().sheet.rows.map((r) => [r.name, r.frame])); A(R.load.filter((r) => r[1] === RED).length === 2, `摘要 ${JSON.stringify(R.load)}`); await shot('load');
  await page.evaluate(() => { window.__A.close(); window.__ES.scene.getScene('Game').scene.pause(); window.__ES.scene.getScene('Game').scene.launch('Pause'); }); await page.waitForTimeout(900); await shot('pause');
  // 续局
  await page.evaluate(() => window.__A.resume()); R.resumed = await bar(); eq(R.resumed.slots, R.spec.slots, '续局后框色'); A(R.resumed.starter === R.spec.starter, '续局起始框');
  // 主动专精（冰）：红框 + 青色「主」
  await page.evaluate(async () => { const a = window.__A; await a.enter(); a.learn('orbit', 5); }); A(await page.evaluate(() => window.__A.spec(true)), '出主动专精卡');
  R.active = await bar(); A(R.active.slots[0] === 'orbit:active-red:cyan', `主动专精 ${R.active.slots}`); await page.evaluate(() => window.__A.close()); await page.waitForTimeout(300); await shot('active');
  // 无尽八格
  await page.evaluate(async () => { const a = window.__A; await a.enter(true); for (const [k, l] of [['flame', 1], ['chain', 2], ['orbit', 3], ['tornado', 4], ['nova', 5]]) a.learn(k, l); });
  R.endless = await bar(); A(R.endless.mode === 'endless' && R.endless.slots.length === 5 && R.endless.slots.every((s, i) => s.includes(`:lv${i + 1}:`)), `无尽 ${JSON.stringify(R.endless)}`); await shot('endless');
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); }
await browser.close();
srv.kill();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
