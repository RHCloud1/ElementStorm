// 两个「点一下就到」：研修页碎片来源旁的「去打」开对图（ES-STUDY-06）；这一局学过哪几种元素列得全（ES-CAP-02）
// 用法（CI：tools/test/ci.sh）：node check-go-there.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M08
 * @feature ES-STUDY-06.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends scenes/StudyScene.js, config/farm.js, systems/upgrades.js, scenes/PauseScene.js, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
const up = (k) => page.waitForFunction((k) => window.__ES.scene.getScene(k)?.sys.isActive(), k, { timeout: 20000, polling: 100 });
try {
  // 学过的元素：没融合、融合一次、主角也被融合用掉，三种情况两组加起来都等于名额数
  for (const [name, learn, fuse] of [['没融合', ['ice', 'water'], null], ['融合一次', ['fire', 'wind', 'ice'], 'fire+wind'], ['主角融掉', ['thunder', 'ice'], 'light+thunder']]) {
    await S.start([], { stage: 1, main: 'laser', seed: 3 });
    R[name] = await page.evaluate(([learn, fuse]) => { const { T } = window, u = T.u; T.w.mainInst.level = 5; for (const el of learn) T.learn(el); const ok = fuse ? T.fuse(fuse) : true, L = u.learned(); return { ok, ...L, n: u.usedSlots() }; }, [learn, fuse]);
    const r = R[name], all = [...r.live, ...r.used]; A(r.ok && all.length === r.n && new Set(all).size === all.length && learn.every((el) => all.includes(el)) && !all.includes('light'), `${name}：学过的列得不对 ${JSON.stringify(r)}`);
  }
  A(R.融合一次.used.length === 1 && R.融合一次.live.length === 2, `融合一次后该有一种被用掉 ${JSON.stringify(R.融合一次)}`);
  // 研修页：水在沼泽（加成 1.2）比冰原多；只开了前几关时只在里面挑；光只有深渊掉，没打到就不给按钮
  const study = async (el, unlocked) => {
    await page.evaluate(async (n) => { const { Save } = await import('./src/systems/save.js'), sc = window.__ES.scene; window.__S = Save; Save.data.unlocked = n; Save.data.gold = 5000; Save.data.study = { water: 6, light: 6, ice: 6 }; Save.data.studyBreak = { water: 1, light: 1, ice: 1 }; Save.data.shards = {}; for (const k of ['Hud', 'Pause', 'LevelUp', 'GameOver']) if (sc.isActive(k) || sc.isPaused(k)) sc.stop(k); (sc.getScenes(true)[0] || sc.getScene('Game')).scene.start('Study'); /* 战斗暂停着就没有开着的页面，从战斗页跳 */ }, unlocked);
    await up('Study'); await page.waitForTimeout(400);
    return page.evaluate((el) => { const s = window.__ES.scene.getScene('Study'), d = s.select(el), b = d.go?.button.getBounds(), over = b && s.detailLayer.filter((o) => o.text && o !== d.go.button && o.visible).filter((o) => { const q = o.getBounds(); return q.x < b.right && q.right > b.x && q.y < b.bottom && q.bottom > b.y; }).map((o) => o.text); return { stage: d.go?.stage || 0, over, right: b && b.right }; }, el);
  };
  const water = await study('water', 7), some = await study('ice', 4), light = await study('light', 5);
  R.研修 = { water, some, light }; A(water.stage === 2 && some.stage === 4 && light.stage === 0, `去错了图 ${JSON.stringify(R.研修)}`);
  A(!water.over.length && water.right <= 680, `按钮压到字或者出框 ${JSON.stringify(water)}`);
  await study('water', 7); await S.shot('go-there', 300);
  const before = await page.evaluate(() => [window.__S.gold, window.__S.data.study.water]);
  await page.evaluate(() => { const b = window.__ES.scene.getScene('Study').detail.go.button; b.emit('pointerdown', { downTime: 1 }); b.emit('pointerup', { downTime: 1 }); });
  await up('Menu'); await page.waitForTimeout(300);
  R.到了 = await page.evaluate(() => ({ sel: window.__ES.scene.getScene('Menu').sel, gold: window.__S.gold, lv: window.__S.data.study.water, game: window.__ES.scene.isActive('Game') }));
  A(R.到了.sel === 2 && R.到了.gold === before[0] && R.到了.lv === before[1] && !R.到了.game, `没到沼泽，或者花了东西 ${JSON.stringify(R.到了)}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
