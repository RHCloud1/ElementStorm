// 负责人 12-17 试玩：第一局暗元素升到 Lv3 之后再也刷不出来。复现：空白存档、火 / 光起始，副技能拿虚空，
// 用真实选卡（choices → apply）升到 Lv3，再看 Lv4 卡是否还在候选、300 次抽卡出现几次，以及打开升级界面时有没有报错。
// 用法（CI：tools/test/ci.sh）：node check-void-draft.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const R = {};
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  for (const main of ['laser', 'flame']) {
    await page.evaluate((main) => window.__ES.scene.getScene('Menu').startStage(1, true, main), main);
    await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run && g.run.time < 1; }, null, { timeout: 20000, polling: 100 });
    R[main] = await page.evaluate(() => {
      const gs = window.__ES.scene.getScene('Game'), u = gs.upgrades, w = gs.weapons;
      gs.spawner.update = () => {};
      const log = [];
      // 真实流程：Lv1 拿虚空，然后每次升级如果候选里有虚空就选它，没有就选第一张别的
      let steps = 0;
      while ((w.levelOf('voidorb') < 3) && steps++ < 60) {
        const cands = u.candidates();
        const c = cands.find((x) => x.kind === 'weapon' && x.id === 'voidorb') || cands.find((x) => x.kind === 'weapon' && !x.isNew) || cands[0];
        u.apply(c);
      }
      const lv3 = w.levelOf('voidorb');
      const cands = u.candidates().filter((c) => c.id === 'voidorb').map((c) => ({ kind: c.kind, level: c.level, weight: c.weight }));
      const banned = [...u.banned];
      let seen = 0;
      for (let i = 0; i < 300; i++) if (u.choices(3).some((c) => c.id === 'voidorb')) seen++;
      const inst = w.owned.get('voidorb');
      return { lv3, cands, banned, seen, max: w.maxLevel('voidorb'), locked: !!(inst && inst.locked), fused: !!(inst && inst.fused), starter: w.starter, owned: [...w.owned.keys()].map((k) => `${k}${w.owned.get(k).level}`) };
    });
    // 强制 Lv4 卡进升级界面，看有没有报错
    await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); const u = gs.upgrades; const c = u.candidates().find((x) => x.id === 'voidorb'); if (c) u.lockKey = u.constructor.keyOf(c); gs.xp.pending = 1; gs.openLevelUp(); });
    await page.waitForTimeout(800);
    R[main].levelUp = await page.evaluate(() => { const s = window.__ES.scene.getScene('LevelUp'); return { active: !!(s && s.sys.isActive()), cards: s && s.cards ? s.cards.map((c) => c.choice ? `${c.choice.id}:${c.choice.level}` : '?') : null }; });
    await page.screenshot({ path: `${out}/void-draft-${main}.png` });
    await page.evaluate(() => { const sm = window.__ES.scene; for (const k of ['LevelUp', 'Hud', 'Game']) if (sm.isActive(k) || sm.isPaused(k)) sm.stop(k); sm.start('Menu'); });
    await page.waitForFunction(() => window.__ES.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  }
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}
for (const main of ['laser', 'flame']) {
  const r = R[main] || {};
  A(r.lv3 === 3, `${main}：虚空升到 Lv3（${r.lv3}）`);
  A(r.cands && r.cands.length === 1 && r.cands[0].level === 4, `${main}：Lv3 后候选里有虚空 Lv4（${JSON.stringify(r.cands)}）`);
  A(r.seen > 30, `${main}：300 次抽卡虚空 Lv4 出现 ${r.seen} 次`);
}
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
