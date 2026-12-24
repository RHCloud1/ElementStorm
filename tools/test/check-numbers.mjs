// T-038（Codex docs/art/impact-02）：暴击飘字不被普通 / 持续伤害合并。只验显示，不动结算。
//   12-24 起显示的数 = 内部伤害 ×10 取整（ES-NUM-02，core/num.js），下面写的是显示的数。
//   同一只活怪（同 serial）直接调 combat.showNumber：
//     720! → 60           → 720! 和 60 两条
//     200 → 720! → 60     → 260 和 720!（暴击不覆盖普通合并引用）
//     720! → 500!         → 两条独立暴击
//     200 → 30 → 40（普通连击 / 持续）→ 270 一条（原 0.3 秒合并照旧）
//     池复用：普通数字回收后被同一只怪的暴击取走，旧引用不能并进暴击
//     池快满：普通数字限流，暴击仍能出
//     数字关闭：不出字；重开后正常
// 用法（CI：tools/test/ci.sh）：node check-numbers.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M04
 * @feature ES-NUM-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends M04/combat.showNumber
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const report = {};
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
  for (const round of [1, 2]) { // 第二轮 = 重开一局
    await page.evaluate(() => {
      const sm = window.__ES.scene;
      for (const k of ['LevelUp', 'Pause', 'Hud', 'Game']) { const s = sm.getScene(k); if (s && (s.sys.isActive() || s.sys.isPaused())) sm.stop(k); }
      sm.getScene('Menu').scene.start('Game', { stage: 1, main: 'laser', seed: 20261215 });
    });
    await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.combat && g.run && g.run.time < 2; }, null, { timeout: 20000 });
    const r = await page.evaluate(async () => {
      const { Settings } = await import('./src/systems/settings.js');
      const gs = window.__ES.scene.getScene('Game');
      gs.scene.pause(); // 冻住，数字不衰减，只看 showNumber 的结果
      const C = gs.combat;
      const live = () => [...C.texts.active].filter((t) => t.visible !== false && t.life > 0);
      const texts = (e) => live().filter((t) => t.owner === e.serial).map((t) => t.text).sort();
      const mob = () => { const e = gs.enemies.spawn('slime', gs.player.x + 200, gs.player.y, 100); e.speed = 0; return e; };
      const clear = () => { for (const t of [...C.texts.active]) C.texts.release(t); };
      const show = (e, n, crit) => C.showNumber(e.x, e.y - e.radius, n, crit ? '#ffd23d' : '#ffffff', false, crit, e);
      const out = {};
      let e = mob(); clear(); show(e, 72, true); show(e, 6, false); out.critThenNormal = texts(e);
      e = mob(); clear(); show(e, 20, false); show(e, 72, true); show(e, 6, false); out.normalCritNormal = texts(e);
      e = mob(); clear(); show(e, 72, true); show(e, 50, true); out.twoCrits = texts(e);
      e = mob(); clear(); show(e, 20, false); C.showNumber(e.x, e.y, 3, '#9f9', true, false, e); show(e, 4, false); out.combo = texts(e);
      // 池复用：普通数字回收后，同一只怪的暴击取到同一个文字对象；之后普通伤害不能并进它
      e = mob(); clear(); show(e, 20, false); const old = e.numText; C.texts.release(old);
      show(e, 72, true); const reusedSame = [...C.texts.active].some((t) => t === old && t.crit);
      show(e, 6, false); out.poolReuse = { reusedSame, texts: texts(e) };
      // 池快满：先用普通数字把池子填到限流线，暴击仍能出
      clear();
      const others = Array.from({ length: 4 }, mob);
      let k = 0;
      while (C.texts.size < C.texts.max - 4 && k < 2000) { const o = gs.enemies.spawn('bat', gs.player.x - 300, gs.player.y - 300 + (k % 50) * 4, 10); if (!o) break; show(o, 1, false); k++; }
      const before = C.numbersThrottled;
      show(others[0], 5, false);
      const throttled = C.numbersThrottled - before;
      show(others[1], 99, true);
      out.crowded = { size: C.texts.size, max: C.texts.max, normalThrottled: throttled, crit: texts(others[1]) };
      // 数字关闭
      clear(); e = mob(); if (Settings.numbers) Settings.toggle('numbers'); show(e, 10, false); show(e, 30, true); out.off = texts(e); if (!Settings.numbers) Settings.toggle('numbers');
      clear();
      gs.scene.resume();
      return out;
    });
    report['round' + round] = r;
    A(r.critThenNormal.join() === '60,720!', `r${round} 72! → 6 应两条：${r.critThenNormal}`);
    A(r.normalCritNormal.join() === '260,720!', `r${round} 20 → 72! → 6 应 26 和 72!：${r.normalCritNormal}`);
    A(r.twoCrits.join() === '500!,720!', `r${round} 两次暴击独立：${r.twoCrits}`);
    A(r.combo.join() === '270', `r${round} 普通 / 持续照旧合并：${r.combo}`);
    A(r.poolReuse.texts.join() === '60,720!', `r${round} 池复用不并进暴击：${JSON.stringify(r.poolReuse)}`);
    A(r.crowded.crit.join() === '990!', `r${round} 池紧张时暴击仍出：${JSON.stringify(r.crowded)}`);
    A(r.off.length === 0, `r${round} 数字关闭不出字：${r.off}`);
  }
} catch (e) {
  errs.push(String(e.stack || e));
}
await browser.close();
report.errors = errs;
console.log(JSON.stringify(report, null, 1));
