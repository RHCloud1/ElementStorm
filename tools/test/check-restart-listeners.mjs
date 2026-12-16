// T-054 回归：连续开局四次，Game / Hud 场景事件、全局事件、事件总线的监听数不随重开增加（Phaser 场景实例复用，scene.events 上的监听不会自动清）。
// 用法（CI：tools/test/ci.sh）：node check-restart-listeners.mjs [url] → 打印 JSON（errors 为空即通过）。
/**
 * @module M09
 * @feature ES-PERF-06.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends HudScene.create / shutdown, GameScene.create / shutdown
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const counts = [];
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  for (let i = 0; i < 4; i++) {
    await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); if (g.weapons) g.weapons.__old = true; window.__ES.scene.getScenes(true)[0].scene.start('Game', { stage: 1, main: 'laser' }); });
    await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && !g.weapons.__old && window.__ES.scene.getScene('Hud')?.sys.isActive(); }, null, { timeout: 20000, polling: 100 });
    await page.waitForTimeout(500);
    counts.push(await page.evaluate(() => {
      const game = window.__ES, gs = game.scene.getScene('Game'), hud = game.scene.getScene('Hud');
      const n = (em) => em.eventNames().reduce((a, k) => a + em.listenerCount(k), 0);
      return { game: n(gs.events), hud: n(hud.events), global: n(game.events), bus: Object.values(gs.bus.listeners).reduce((a, v) => a + v.length, 0) };
    }));
  }
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}
for (const k of ['game', 'hud', 'global', 'bus']) A(counts.length === 4 && counts.slice(1).every((c) => c[k] === counts[1][k]), `${k} 监听数不随重开增加（${counts.map((c) => c[k]).join(' → ')}）`);
await browser.close();
console.log(JSON.stringify({ errors: errs, counts }, null, 1));
