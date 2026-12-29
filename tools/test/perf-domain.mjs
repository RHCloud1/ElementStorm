// 元素领域有多重（T-156，手动跑，只量不判定；无头浏览器软件渲染，只能互相比，不是真机帧率）：
//   同样 200 只怪、同样的技能，三种情况各走 6 秒：什么都没开 / 旧风眼的风暴（8 点） / 新领域（主 + 副）。每种元素记一步逻辑、一帧画面的中位和 95%
// 用法：node perf-domain.mjs [url] [outDir]（check.yml only=perf-domain）
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page } = S, R = { logic: {}, draw: {} };
const ELS = ['fire', 'water', 'wind', 'thunder', 'ice', 'poison', 'void', 'light', 'earth'];
const run = (el, kind) => page.evaluate(([el, kind, ELS]) => {
  const { T } = window, { g, p } = T, D = g.storm, game = window.__ES, r = game.renderer, gl = r.gl, px = new Uint8Array(4), L = [], W = [];
  g.enemies.releaseAll(); p.invuln = 1e9; if (D.act) D.finish();
  for (let i = 0; i < 200; i++) { const a = i * 2.399, d = 90 + (i * 37) % 480; T.mob(Math.cos(a) * d, Math.sin(a) * d); }
  if (kind === 'domain') { Object.assign(D.d, { main: el, sub: ELS[(ELS.indexOf(el) + 4) % 9], trait: 'long', mode: 2 }); D.times = [1e9, 1e9, 1e9]; D.due = false; D.charge = 100; } else if (kind === 'storm') D.test(el, 8);
  T.go(1);
  for (let i = 0; i < 360; i++) {
    let t = performance.now(); g.snapT = 1e9; g.step(0, 1000 / 60); L.push(performance.now() - t);
    if (i % 12) continue;
    t = performance.now(); r.preRender(); game.scene.render(r); r.postRender(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); W.push(performance.now() - t);
  }
  const q = (v, k) => +v.sort((a, b) => a - b)[Math.floor(v.length * k)].toFixed(1);
  return { on: !!D.act, logic: [q(L, 0.5), q(L, 0.95)], draw: [q(W, 0.5), q(W, 0.95)] };
}, [el, kind, ELS]);
try {
  for (const [kind, trials] of [['none', []], ['storm', ['storm']], ['domain', ['domain']]]) {
    await S.start(trials, { stage: 3, main: 'flame' });
    for (const el of kind === 'none' ? ['none'] : ELS) { const o = await run(el, kind); (R.logic[el] ||= {})[kind] = o.logic; (R.draw[el] ||= {})[kind] = o.draw; if (kind !== 'none' && !o.on) S.errs.push(`${kind} ${el} 没放出来`); }
  }
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
