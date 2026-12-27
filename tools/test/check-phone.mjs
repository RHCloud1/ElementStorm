// 手机可读性与触控（T-137，ES-PHONE-01）：三种屏幕，「推荐试玩」那一套规则，五个画面：主页、打首领（风眼 + 雷柱预警 + 主动技）、选卡、暂停、通关结算。
//   能点的东西都量：不出屏、不压在刘海 / 手势条下面、两个按钮不叠在一起、不小于 MIN 页面像素；风眼和首领预警画在顶栏、按钮能看见的地方
//   截图 phone-<屏幕>-<画面>.png。模拟屏幕，不代表真机
// 用法（CI：tools/test/ci.sh）：node check-phone.mjs [url] [outDir]
/**
 * @module M11
 * @feature ES-PHONE-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只读游戏，不改界面
 * @depends scenes/touch-pad.js, config/trials TRIAL_PRESETS, HudScene, LevelUpScene, PauseScene, GameOverScene, systems/safe-area.js, tools/test/lib/sandbox.js
 * @verify tools/test/check-phone.mjs
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const SCREENS = { small: [{ width: 360, height: 740 }], mid: [{ width: 390, height: 844 }], long: [{ width: 412, height: 915 }, { top: 48, bottom: 34 }] };
const MIN = 40, R = {}, errs = [];
// 所有能点的东西：Phaser 登记过的 + 选卡界面自己管的
const boxes = (page, keys) => page.evaluate((keys) => {
  const G = window.__ES, c = G.canvas.getBoundingClientRect(), k = c.width / 720, S = window.__ES_SAFE || { top: 0, bottom: 0 }, o = [];
  for (const key of keys) {
    const s = G.scene.getScene(key); if (!s || !s.sys.isVisible()) continue;
    const top = (q) => { let v = q.visible, a = q.alpha ?? 1, n = q; while (n.parentContainer) { n = n.parentContainer; v = v && n.visible; a *= n.alpha; } return v && a > 0.05; };
    for (const q of key === 'LevelUp' ? [] : s.input._list) { // 选卡界面自己管触控，看 hits
      if (!q.input || !q.input.enabled || !top(q)) continue;
      const h = q.input.hitArea, m = q.getWorldTransformMatrix(), ox = (q.width || 0) * (q.originX ?? 0), oy = (q.height || 0) * (q.originY ?? 0);
      const [x0, y0, w, hh] = h.radius !== undefined ? [h.x - h.radius, h.y - h.radius, h.radius * 2, h.radius * 2] : [h.x, h.y, h.width, h.height], a = m.transformPoint(x0 - ox, y0 - oy), b = m.transformPoint(x0 + w - ox, y0 + hh - oy);
      const name = q.name || (q.list || []).filter((t) => t.text).map((t) => t.text).join('').slice(0, 12) || q.text || q.type; if (b.x - a.x >= 700 && b.y - a.y >= 1000) continue; // 盖满屏的底
      o.push({ key, name: String(name).replace(/\n/g, ' '), x: Math.round(a.x), y: Math.round(a.y), w: Math.round(b.x - a.x), h: Math.round(b.y - a.y) });
    }
    if (key === 'LevelUp' && s.hits) for (const [id, h] of Object.entries(s.hits)) if (h && h.enabled !== false && h.w) o.push({ key, name: id, x: Math.round(h.x - h.w / 2), y: Math.round(h.y - h.h / 2), w: h.w, h: h.h });
  }
  return { k, top: S.top, bottom: 1280 - S.bottom, list: o };
}, keys);
const judge = (at, b) => {
  const bad = [], px = (n) => Math.round(n * b.k);
  for (const q of b.list) {
    if (q.x < -2 || q.x + q.w > 722 || q.y < -2 || q.y + q.h > 1282) { if (q.x + q.w / 2 < 0 || q.x + q.w / 2 > 720 || q.y + q.h / 2 < 0 || q.y + q.h / 2 > 1280) bad.push(`${q.name} 出屏 ${q.x},${q.y},${q.w}×${q.h}`); }
    if (q.y + q.h / 2 < b.top || q.y + q.h / 2 > b.bottom) bad.push(`${q.name} 压在刘海或手势条下面 y=${q.y}`);
    if (Math.min(px(q.w), px(q.h)) < MIN) bad.push(`${q.name} 太小 ${px(q.w)}×${px(q.h)}`);
  }
  for (let i = 0; i < b.list.length; i++) for (let j = i + 1; j < b.list.length; j++) { const p = b.list[i], q = b.list[j]; if (p.key !== q.key || [p.name, q.name].includes('Zone')) continue; /* 主页人物那块和名字条是同一个入口 */ const w = Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x), h = Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y); if (w > 6 && h > 6) { const s = (w * h) / Math.min(p.w * p.h, q.w * q.h); if (s > 0.12) bad.push(`${p.name} 和 ${q.name} 叠了 ${Math.round(s * 100)}%`); } }
  R[at] = { n: b.list.length, bad, small: b.list.map((q) => [q.name, px(q.w), px(q.h)]).sort((x, y) => Math.min(x[1], x[2]) - Math.min(y[1], y[2])).slice(0, 4) };
};
for (const [name, [viewport, safe]] of Object.entries(SCREENS)) {
  const S = await sandbox(process.argv, { viewport, safe }), { page } = S;
  try {
    const shot = async (at, keys, wait = 500) => { await page.waitForTimeout(wait); judge(`${name}.${at}`, await boxes(page, keys)); await page.screenshot({ path: `${S.out}/phone-${name}-${at}.png` }); };
    await page.waitForTimeout(400); await page.evaluate(() => { const m = window.__ES.scene.getScene('Menu'); m.children.list.filter((o) => o.depth >= 8999).forEach((o) => o.destroy()); });
    await shot('home', ['Menu'], 700);
    const trials = await page.evaluate(async () => (await import('./src/config/trials.js')).TRIAL_PRESETS.pick.ids);
    await S.start(trials, { stage: 5, main: 'laser', seed: 5007 });
    // 打首领：风眼在旁边，雷柱亮着
    R[`${name}.storm`] = await page.evaluate(async () => {
      const { T } = window, { g, p } = T, { STORM } = await import('./src/config/storm.js'), B = g.bosses, H = window.__ES.scene.getScene('Hud'); delete B.update; B.schedule = []; B.eliteT = 1e9; for (const x of [H.banner].flat()) if (x && x.setVisible) x.setVisible(false);
      for (const el of ['wind', 'water', 'fire']) T.learn(el); T.still(); B.spawnBoss('stormlord'); const e = B.boss; e.maxHp = 1e6; e.hp = 3e5; e.x = p.x + 180; e.y = p.y - 300;
      const eye = g.storm && g.storm.on ? g.storm.spawnEye('thunder', STORM.tier) : null; if (eye) { eye.x = p.x - 190; eye.y = p.y + 170; }
      for (let i = 0; i < 1500 && !(B.driver && B.driver.marks.length > 4); i++) T.go(1 / 60); T.go(0.5); const cam = g.cameras.main;
      return { eye: !!eye, marks: B.driver.marks.map((m) => [Math.round(m.x - cam.scrollX), Math.round(m.y - cam.scrollY), Math.round(m.r)]) };
    });
    await shot('boss', ['Hud'], 600);
    const near = R[`${name}.storm`]; if (!near.eye || near.marks.length < 5) errs.push(`ASSERT: ${name} 风眼和雷柱都在 ${JSON.stringify(near)}`);
    await page.evaluate(() => { const { g } = window.T; g.xp.pending = 1; g.__level.call(g); });
    await S.cards(); await shot('cards', ['LevelUp'], 1200);
    await page.evaluate(() => { const s = window.__ES.scene.getScene('LevelUp'); s.onPick(s.choices[0]); });
    await page.waitForFunction(() => !window.__ES.scene.getScene('LevelUp').sys.isActive(), null, { timeout: 15000 });
    await page.evaluate(() => { const { g } = window.T; g.scene.pause(); g.scene.launch('Pause'); }); await shot('pause', ['Pause'], 900);
    await page.evaluate(() => { const { g } = window.T; g.scene.stop('Pause'); g.enemies.releaseAll(); g.bosses.boss = null; g.run.time = 400; g.run.kills = 812; g.endRun(true); g.scene.resume(); });
    await page.waitForFunction(() => window.__ES.scene.getScene('GameOver')?.sys.isActive(), null, { timeout: 30000 }); await shot('win', ['GameOver'], 1500);
  } catch (e) { errs.push(`THROW ${name} ${e.stack || e}`); await page.screenshot({ path: `${S.out}/phone-${name}-throw.png` }).catch(() => {}); }
  errs.push(...S.errs);
  await page.context().browser().close();
}
for (const [k, v] of Object.entries(R)) if (v.bad && v.bad.length) errs.push(`ASSERT: ${k} ${v.bad.join('；')}`);
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
