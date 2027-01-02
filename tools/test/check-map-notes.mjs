// 圣所里每张图的两句话（ES-HALL-02，试验 hall）：说的强弱和关卡倍率对得上；打赢过才有变化那句；没解锁的都不写
// 用法（CI：tools/test/ci.sh）：node check-map-notes.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M11
 * @feature ES-HALL-02.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends systems/map-notes.js, scenes/HallScene.js, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
try {
  // 七张图都有字，强弱和倍率一致，放得进一行
  R.字 = await page.evaluate(async () => { const { THEMES } = await import('./src/config/stages.js'), { MapNotes } = await import('./src/systems/map-notes.js'), { ELEMENTS, MAIN_ELEMENTS } = await import('./src/config/elements.js'); return THEMES.map((t) => { const law = MapNotes.law(t), [up, low = ''] = law.split('打得更疼'); return { law, after: MapNotes.after(t), ok: Object.entries(t.elementBias).every(([el, m]) => m === 1 || (m > 1 ? up : low).split('：').pop().includes((ELEMENTS[el] || MAIN_ELEMENTS[el]).name)) }; }); });
  A(R.字.length === 7 && R.字.every((x) => x.ok && x.after && x.law.length <= 28 && x.after.length <= 28), `字不对 ${JSON.stringify(R.字)}`);
  // 圣所：打赢过的有两句，只开放没打赢的一句
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); Save.data.trials = ['hall']; Save.data.unlocked = 3; Save.data.best = { 1: { cleared: true, stars: 3, time: 300, kills: 9 }, 2: { cleared: true, stars: 2, time: 300, kills: 9 } }; const sc = window.__ES.scene; sc.getScenes(true)[0].scene.start('Hall'); });
  await page.waitForFunction(() => { const s = window.__ES.scene.getScene('Hall'); return s && s.sys.isActive() && s.nodes?.length === 7; }, null, { timeout: 20000, polling: 100 });
  const open = (i) => page.evaluate((i) => { const s = window.__ES.scene.getScene('Hall'), r = s.nodes[i]; r.emit('pointerdown'); r.emit('pointerup'); return s.box ? s.box.list.map((x) => x.text).filter(Boolean) : null; }, i);
  const shot = async (n) => { await page.waitForFunction(() => window.__ES.scene.getScene('Hall').box?.alpha > 0.99, null, { timeout: 20000, polling: 100 }); await S.shot(n, 200); };
  const won = await open(1); await shot('map-won'); const fresh = await open(2), lock = await open(4); await shot('map-locked');
  const has = (L, s) => !!L && L.some((x) => x.includes(s)); R.圣所 = { won, fresh, lock };
  A(has(won, '打得更疼') && has(won, '水母沉下去'), `打赢过的少一句 ${JSON.stringify(won)}`); A(has(fresh, '打得更疼') && !has(fresh, '熔岩魔'), `没打赢的先剧透了 ${JSON.stringify(fresh)}`); A(!has(lock, '打得更疼'), '没解锁的也写了');
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
