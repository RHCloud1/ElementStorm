// 领域光晕两种放法（内存 / 原来的）发给画布的每一条命令一样，高低画质都比（T-181 / T-186）；光晕小图每种颜色只建一张，暂停再继续不多建；默认用内存那种
// 用法（CI：tools/test/ci.sh）：node check-halo.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M07
 * @feature ES-PERF-03.i
 * @owner Claude（任务 T-181、T-186，Codex 已审画面）
 * @status REVIEW
 * @contract 只读游戏，不改代码；网址加 ?halo=0 切回原来的放法
 * @depends systems/storm-celestial.js glow
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const errs = [], R = {};
const one = async (el, ram, fx) => {
  const S = await sandbox(process.argv, { viewport: { width: 360, height: 640 } }), { page } = S;
  try {
    await S.start(['domain'], { stage: 5, main: 'flame', seed: 7 });
    return await page.evaluate(async ([el, ram, fx]) => {
      const { HALO } = await import('./src/systems/storm-celestial.js'); const def = HALO.ram; HALO.ram = ram; const { Settings } = await import('./src/systems/settings.js'); Settings.setFx(fx); let made = 0; const mk = document.createElement.bind(document); document.createElement = (t, ...a) => { const c = mk(t, ...a); if (t === 'canvas') { const gc = c.getContext.bind(c); c.getContext = (k, o) => { if (c.width === 160 && c.height === 160) made++; return gc(k, o); }; } return c; }; const { T } = window, { g, p } = T, D = g.storm, out = [], t00 = g.run.time; let h = 0, n = 0;
      const add = (x) => { const s = typeof x === 'number' ? x.toFixed(4) : typeof x === 'string' ? x : ''; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; n++; };
      const make = g.textures.createCanvas.bind(g.textures); g.textures.createCanvas = (key, w, hh) => { const t = make(key, w, hh); if (!/^storm-celestial/.test(key)) return t; const c = t.context; for (const m of ['moveTo', 'lineTo', 'translate', 'rotate', 'scale', 'drawImage', 'arc', 'ellipse', 'fillRect', 'bezierCurveTo', 'quadraticCurveTo']) { const f = c[m].bind(c); c[m] = (...a) => { a.forEach(add); return f(...a); }; } return t; };
      T.still(); if (T.enc) T.enc.update = () => {}; p.invuln = 1e9; Object.assign(D.d, { main: el, sub: el, trait: 'long', mode: 2 }); D.times = [1e9, 1e9, 1e9]; D.due = false; D.charge = 100;
      for (let k = 0; k < 4; k++) { h = n = 0; T.go(0.7); g.sys.events.emit('postupdate'); out.push([h, n, g.run.time.toFixed(3), D.act && D.act.s && D.act.s.t !== undefined ? D.act.s.t.toFixed(3) : '', Math.round(p.x)].join()); } const first = made; g.scene.pause(); g.scene.resume(); D.charge = 100; T.go(0.5); g.sys.events.emit('postupdate'); return { ops: [t00.toFixed(3), ...out], first, made, def, half: !!g.textures.exists('storm-celestial-' + g.sys.settings.key + '-half') };
    }, [el, ram, fx]);
  } finally { errs.push(...S.errs); await page.context().browser().close(); }
};
const A = (ok, m) => { if (!ok) errs.push('ASSERT: ' + m); };
await Promise.all(['fire', 'wind', 'poison'].map(async (el) => { for (const fx of ['high', 'low']) {
  const a = await one(el, false, fx), b = await one(el, true, fx), k = `${el} ${fx}`; R[k] = { 原来: a, 内存: b };
  if (!a || !b) { A(false, k + ' 没跑起来'); continue; }
  const cmds = (o) => o.ops.slice(1).map((x) => x.split(',').slice(0, 2).join()).join(); // 命令的指纹和条数；开局时刻每次差一两帧，不比
  A(cmds(a) === cmds(b) && b.ops.slice(1).every((x) => +x.split(',')[1] > 5), `${k} 两种放法画的不一样 ${JSON.stringify([a.ops, b.ops])}`);
  A(b.def === true, '默认不是内存那种'); A((b.first > 0 || el === 'poison') && b.first <= 24 && b.made === b.first, `${k} 光晕小图建了 ${b.first} → ${b.made} 张`); A(b.half === (fx === 'low'), `${k} 画布大小不对`);
} })).catch((e) => errs.push('EXCEPTION: ' + (e.stack || e)));
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
