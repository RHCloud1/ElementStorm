// 七种领域的满屏画布有多贵（T-166，手动跑，只量不判定；软件渲染，只能互相比）：
//   760 × 1320（默认）/ 380 × 660（T-171，storm-celestial.js 的 CANVAS.k），同一个种子、同样的怪和预热，轮着各跑三轮，每一格都重新开浏览器、重新开局。同时记这一格画了几次画布，没画就报错。电不用这张画布，当对照。记「推进一步 + 画一帧」耗时的中位和 95%
// 用法：node perf-domain-canvas.mjs [url] [outDir]（check.yml only=perf-domain-canvas）
import { sandbox } from './lib/sandbox.js';
const ELS = ['none', 'thunder', 'fire', 'poison', 'light'], errs = [], R = {};
async function cell(el, kind) {
  const S = await sandbox(process.argv), { page } = S;
  try {
    await S.start(['domain'], { stage: 3, main: 'flame', seed: 7 });
    return await page.evaluate(async ([el, kind]) => {
      const { CANVAS } = await import('./src/systems/storm-celestial.js'); CANVAS.k = kind === 'half' ? 0.5 : 1;
      const { T } = window, { g, p } = T, D = g.storm, game = window.__ES, r = game.renderer, gl = r.gl, px = new Uint8Array(4); let paints = 0, size = 0;
      const make = g.textures.createCanvas.bind(g.textures); g.textures.createCanvas = (k, w, h) => { const t = make(k, w, h); if (/^storm-celestial/.test(k)) { size = w; const up = t.refresh.bind(t); t.refresh = () => { paints++; return up(); }; } return t; };
      let clock = performance.now(); const step = () => { clock += 1000 / 60; g.snapT = 1e9; if (!g.sys.isActive()) g.sys.resume(); game.scene.update(clock, 1000 / 60); };
      const draw = () => { r.preRender(); game.scene.render(r); r.postRender(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
      game.loop.stop(); g.sys.resume(); p.invuln = 1e9; T.still(); if (T.enc) T.enc.update = () => {};
      for (let i = 0; i < 120; i++) { step(); if (i % 10 === 0) draw(); }
      for (let i = 0; i < 120; i++) { const a = i * 2.399, d = 90 + (i * 37) % 400; T.mob(Math.cos(a) * d, Math.sin(a) * d); }
      if (el !== 'none') { Object.assign(D.d, { main: el, sub: el, trait: 'long', mode: 2 }); D.times = [1e9, 1e9, 1e9]; D.due = false; D.charge = 100; }
      const t0 = g.run.time, W = []; for (let i = 0; i < 300; i++) { step(); draw(); if (i < 60 || i % 4) continue; const t = performance.now(); step(); draw(); W.push(performance.now() - t); }
      W.sort((a, b) => a - b); const q = (k) => Math.round(W[Math.floor(W.length * k)]);
      return { p50: q(0.5), p95: q(0.95), on: D.act ? D.act.el : null, paints, size, ran: Math.round(g.run.time - t0) };
    }, [el, kind]);
  } finally { errs.push(...S.errs); await page.context().browser().close(); }
}
try {
  for (let n = 0; n < 3; n++) for (const el of ELS) for (const kind of n % 2 ? ['half', 'full'] : ['full', 'half']) {
    if (kind === 'half' && (el === 'none' || el === 'thunder')) continue; // 这两格不用画布
    const o = await cell(el, kind), want = ['fire', 'poison', 'light'].includes(el);
    ((R[el] ||= {})[kind] ||= []).push(`${o.p50} / ${o.p95}`);
    if (o.ran < 5 || (el !== 'none' && o.on !== el) || want !== o.paints > 200 || (want && o.size !== (kind === 'half' ? 380 : 760))) errs.push(`ASSERT: ${el} ${kind} ${JSON.stringify(o)}`);
  }
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); }
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
