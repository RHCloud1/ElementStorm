// 火领域的耗时花在哪（T-181，手动跑，只量不判定；没有显卡的电脑，只能互相比）：每次只拿掉一样，看每帧少多少。120 只怪、同种子、同样预热，每一格重新开浏览器；跑一次 = 一轮，三轮就派三次
//   none 不开领域　logic 开着但领域什么都不画　blank 画布照传、上面什么都不画　noup 照画、不上传　full 原样　half 长宽减半
//   cpu 光晕小图放内存里（willReadFrequently），别的照旧；cpuhalf 再加长宽减半；cpu-… 在 cpu 上再拿掉一样；poison / light 换成毒、光领域。第一轮的 blank、noup、noglow、nofill、noadd 也还认得
//   noglow 不画光晕　nosheet 不画火舌贴图　nostroke 不画线　nofill 不画面　noadd 不用叠亮混合
// 用法：node perf-fire.mjs [url] [outDir]（check.yml only=perf-fire）
import { sandbox } from './lib/sandbox.js';
const KINDS = ['none', 'logic', 'full', 'half', 'cpu', 'cpuhalf', 'cpu-nostroke', 'cpu-nosheet', 'cpu-blank', 'poison', 'poison-cpu', 'light', 'light-cpu'], errs = [], R = {};
async function cell(kind) {
  const S = await sandbox(process.argv), { page } = S;
  try {
    await S.start(['domain'], { stage: 3, main: 'flame', seed: 7 });
    return await page.evaluate(async (name) => {
      const el = /^(poison|light)/.exec(name)?.[0] || 'fire', cpu = /cpu/.test(name), kind = { cpuhalf: 'half', poison: 'full', light: 'full', 'poison-cpu': 'full', 'light-cpu': 'full', cpu: 'full' }[name] || name.replace('cpu-', '');
      if (cpu) { const real = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (type, o) { return real.call(this, type, type === '2d' && this.width === 160 && this.height === 160 ? { ...o, willReadFrequently: true } : o); }; }
      const { CANVAS } = await import('./src/systems/storm-celestial.js'); CANVAS.k = kind === 'half' ? 0.5 : 1;
      const { T } = window, { g, p } = T, D = g.storm, game = window.__ES, r = game.renderer, gl = r.gl, px = new Uint8Array(4), ops = {}; let paints = 0;
      const make = g.textures.createCanvas.bind(g.textures); g.textures.createCanvas = (k, w, h) => {
        const t = make(k, w, h); if (!/^storm-celestial/.test(k)) return t;
        const up = t.refresh.bind(t), c = t.context; t.refresh = () => { paints++; return kind === 'noup' ? t : up(); };
        const wrap = (m, skip) => { const f = c[m].bind(c); c[m] = (...a) => { const name = m === 'drawImage' ? (a[0].width === 160 ? 'glow' : 'sheet') : m; if (skip(name)) return undefined; ops[name] = (ops[name] || 0) + 1; return f(...a); }; };
        const off = { noglow: ['glow'], nosheet: ['sheet'], nostroke: ['stroke'], nofill: ['fill', 'fillRect'], blank: ['glow', 'sheet', 'stroke', 'fill', 'fillRect'] }[kind] || [];
        for (const m of ['drawImage', 'stroke', 'fill', 'fillRect']) wrap(m, (n) => off.includes(n));
        if (kind === 'noadd') Object.defineProperty(c, 'globalCompositeOperation', { get: () => 'source-over', set: () => {} });
        return t;
      };
      let clock = performance.now(); const step = () => { clock += 1000 / 60; g.snapT = 1e9; if (!g.sys.isActive()) g.sys.resume(); game.scene.update(clock, 1000 / 60); };
      const draw = () => { r.preRender(); game.scene.render(r); r.postRender(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
      game.loop.stop(); g.sys.resume(); p.invuln = 1e9; T.still(); if (T.enc) T.enc.update = () => {};
      for (let i = 0; i < 120; i++) { step(); if (i % 10 === 0) draw(); }
      for (let i = 0; i < 120; i++) { const a = i * 2.399, d = 90 + (i * 37) % 400; T.mob(Math.cos(a) * d, Math.sin(a) * d); }
      if (kind !== 'none') { Object.assign(D.d, { main: el, sub: el, trait: 'long', mode: 2 }); D.times = [1e9, 1e9, 1e9]; D.due = false; D.charge = 100; }
      if (kind === 'logic') D.draw = () => {};
      const t0 = g.run.time, A = [], B = []; for (let i = 0; i < 200; i++) { const t = performance.now(); step(); const m = performance.now(); draw(); if (i >= 40) { A.push(m - t); B.push(performance.now() - t); } if (i === 39) { for (const k in ops) ops[k] = 0; paints = 0; } }
      const q = (W, k) => Math.round([...W].sort((a, b) => a - b)[Math.floor(W.length * k)]), per = {}; for (const k in ops) per[k] = Math.round(ops[k] / Math.max(1, paints));
      const sprites = g.children.list.filter((o) => o.visible).length;
      return { p50: q(B, 0.5), p95: q(B, 0.95), step: q(A, 0.5), on: D.act ? D.act.el : null, paints, per, sprites, ran: +(g.run.time - t0).toFixed(1) };
    }, kind);
  } finally { errs.push(...S.errs); await page.context().browser().close(); }
}
try {
  for (const kind of Date.now() % 2 ? KINDS : [...KINDS].reverse()) { // 顺序正着、倒着随机来，免得总是同一样排在后面
    const o = (R[kind] = await cell(kind));
    if (o.ran < 3 || (kind !== 'none' && o.on !== (/^(poison|light)/.exec(kind)?.[0] || 'fire')) || ['none', 'logic'].includes(kind) !== !o.paints) errs.push(`ASSERT: ${kind} ${JSON.stringify(o)}`);
  }
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); }
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
