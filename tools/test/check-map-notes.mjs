// 进图说一句规律（ES-HALL-02，试验 hall）：头两次说、第三次不说；续局、没打开、无尽不说；说的强弱和关卡倍率对得上；圣所里打赢过才有变化那句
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
// 开一局，照场景的时钟走 4 秒，收下这段时间说的话
const enter = async (trials, data) => {
  await S.start(trials, { main: 'flame', ...data });
  return page.evaluate(async () => {
    const { T } = window, { g } = T, said = [], { Save } = await import('./src/systems/save.js'); g.onDiscover = (s) => said.push(s);
    const k = g.time; for (let i = 0; i < 250; i++) { k.preUpdate(0, 16); k.update(k.now + 16, 16); } return { said: said.filter((s) => s.includes('打得更疼')), seen: { ...Save.data.mapSeen } };
  });
};
try {
  const L = []; for (let i = 0; i < 3; i++) L.push(await enter(['hall'], { stage: 2 }));
  R.三次 = L; A(L[0].said.length === 1 && L[1].said.length === 1 && !L[2].said.length && L[2].seen.marsh === 2, `头两次说、第三次不说 ${JSON.stringify(L)}`);
  A(/电、水打得更疼，火弱一些/.test(L[0].said[0] || ''), `沼泽说的是：${L[0].said[0]}`);
  const night = await enter(['hall'], { stage: 9 }); A(!night.said.length, '噩梦第 2 关是同一张图，不该再说');
  const off = await enter([], { stage: 3 }), solo = await enter(['hall'], { stage: 3, solo: true }); R.不说 = [off, solo]; A(!off.said.length && !off.seen.lava && !solo.said.length && !solo.seen.lava, `没打开 / 无尽也说了 ${JSON.stringify(R.不说)}`);
  // 七张图都有字，强弱和倍率一致，放得进一行
  R.字 = await page.evaluate(async () => { const { THEMES } = await import('./src/config/stages.js'), { MapNotes } = await import('./src/systems/map-notes.js'), { ELEMENTS, MAIN_ELEMENTS } = await import('./src/config/elements.js'); return THEMES.map((t) => { const law = MapNotes.law(t), [up, low = ''] = law.split('打得更疼'); return { law, after: MapNotes.after(t), ok: Object.entries(t.elementBias).every(([el, m]) => m === 1 || (m > 1 ? up : low).split('：').pop().includes((ELEMENTS[el] || MAIN_ELEMENTS[el]).name)) }; }); });
  A(R.字.length === 7 && R.字.every((x) => x.ok && x.after && x.law.length <= 28 && x.after.length <= 28), `字不对 ${JSON.stringify(R.字)}`);
  // 圣所：打赢过的有两句，只开放没打赢的一句
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); Save.data.trials = ['hall']; Save.data.unlocked = 3; Save.data.best = { 1: { cleared: true, stars: 3, time: 300, kills: 9 }, 2: { cleared: true, stars: 2, time: 300, kills: 9 } }; const sc = window.__ES.scene; for (const k of ['Hud', 'Pause', 'LevelUp', 'GameOver']) if (sc.isActive(k) || sc.isPaused(k)) sc.stop(k); sc.getScene('Game').scene.start('Hall'); });
  await page.waitForFunction(() => { const s = window.__ES.scene.getScene('Hall'); return s && s.sys.isActive() && s.nodes?.length === 7; }, null, { timeout: 20000, polling: 100 });
  const open = (i) => page.evaluate((i) => { const s = window.__ES.scene.getScene('Hall'), r = s.nodes[i]; r.emit('pointerdown'); r.emit('pointerup'); return s.box ? s.box.list.map((x) => x.text).filter(Boolean) : null; }, i);
  const shot = async (n) => { await page.waitForFunction(() => window.__ES.scene.getScene('Hall').box?.alpha > 0.99, null, { timeout: 20000, polling: 100 }); await S.shot(n, 200); };
  const won = await open(1); await shot('map-won'); const fresh = await open(2), lock = await open(4); await shot('map-locked');
  const has = (L, s) => !!L && L.some((x) => x.includes(s)); R.圣所 = { won, fresh, lock };
  A(has(won, '打得更疼') && has(won, '水母沉下去'), `打赢过的少一句 ${JSON.stringify(won)}`); A(has(fresh, '打得更疼') && !has(fresh, '熔岩魔'), `没打赢的先剧透了 ${JSON.stringify(fresh)}`); A(!has(lock, '打得更疼'), '没解锁的也写了');
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
