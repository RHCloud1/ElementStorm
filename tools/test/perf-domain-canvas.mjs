// 七种领域的满屏画布有多贵（T-166，手动跑，只量不判定；软件渲染，只能互相比）：
//   760 × 1320（默认）/ 380 × 660（T-171，storm-celestial.js 的 CANVAS.k），同一个种子、同样的怪和预热，轮着各跑三轮。电不用这张画布，当对照。记「推进一步 + 画一帧」耗时的中位和 95%
// 用法：node perf-domain-canvas.mjs [url] [outDir]（check.yml only=perf-domain-canvas）
import { sandbox } from './lib/sandbox.js';
const errs = [], R = {};
const ELS = ['fire', 'poison', 'light', 'thunder'];
const S = await sandbox(process.argv), { page } = S;
try {
  for (const kind of ['full', 'half', 'full', 'half', 'full', 'half']) {
    await S.start(['domain'], { stage: 3, main: 'flame', seed: 7 });
    const out = await page.evaluate(async ([kind, ELS]) => {
      const { CANVAS } = await import('./src/systems/storm-celestial.js'); CANVAS.k = kind === 'half' ? 0.5 : 1;
      const { T } = window, { g, p } = T, D = g.storm, game = window.__ES, r = game.renderer, gl = r.gl, px = new Uint8Array(4), o = {};
      const step = () => { window.__t = (window.__t || performance.now()) + 1000 / 60; g.snapT = 1e9; game.scene.update(window.__t, 1000 / 60); };
      const draw = () => { const t = performance.now(); r.preRender(); game.scene.render(r); r.postRender(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - t; };
      game.loop.stop(); g.sys.resume(); p.invuln = 1e9; T.still();
      const q = (v, k) => Math.round(v.sort((a, b) => a - b)[Math.floor(v.length * k)]);
      for (const el of ['none', ...ELS]) {
        g.enemies.releaseAll(); if (D.act) D.finish(); for (let i = 0; i < 120; i++) step();
        for (let i = 0; i < 40; i++) { const a = i * 2.399, d = 90 + (i * 37) % 400; T.mob(Math.cos(a) * d, Math.sin(a) * d); }
        if (el !== 'none') { Object.assign(D.d, { main: el, sub: el, trait: 'long', mode: 2 }); D.times = [1e9, 1e9, 1e9]; D.due = false; D.charge = 100; }
        const W = []; for (let i = 0; i < 420; i++) { step(); if (i >= 60 && i % 20 === 0) { draw(); const t = performance.now(); step(); draw(); W.push(performance.now() - t); } } // 先画一次把前面积压的画布清掉，再量「推进一步 + 画一帧」
        o[el] = [q(W, 0.5), q(W, 0.95)].join(' / ');
      }
      game.loop.start(game.loop.callback); return o;
    }, [kind, ELS]);
    for (const [k, v] of Object.entries(out)) ((R[k] ||= {})[kind] ||= []).push(v);
  }
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
