// 光晕放显存 / 放内存两种画法，发给画布的每一条命令是不是一样（T-181 查对比图用，手动跑）
import { sandbox } from './lib/sandbox.js';
const errs = [], R = {};
const one = async (el, ram) => {
  const S = await sandbox(process.argv, { viewport: { width: 360, height: 640 } }), { page } = S;
  try {
    await S.start(['domain'], { stage: 5, main: 'flame', seed: 7 });
    return await page.evaluate(async ([el, ram]) => {
      const { HALO } = await import('./src/systems/storm-celestial.js'); HALO.ram = ram; const { T } = window, { g, p } = T, D = g.storm, out = [], t00 = g.run.time; let h = 0, n = 0;
      const add = (x) => { const s = typeof x === 'number' ? x.toFixed(4) : typeof x === 'string' ? x : ''; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; n++; };
      const make = g.textures.createCanvas.bind(g.textures); g.textures.createCanvas = (key, w, hh) => { const t = make(key, w, hh); if (!/^storm-celestial/.test(key)) return t; const c = t.context; for (const m of ['moveTo', 'lineTo', 'translate', 'rotate', 'scale', 'drawImage', 'arc', 'ellipse', 'fillRect', 'bezierCurveTo', 'quadraticCurveTo']) { const f = c[m].bind(c); c[m] = (...a) => { a.forEach(add); return f(...a); }; } return t; };
      T.still(); if (T.enc) T.enc.update = () => {}; p.invuln = 1e9; Object.assign(D.d, { main: el, sub: el, trait: 'long', mode: 2 }); D.times = [1e9, 1e9, 1e9]; D.due = false; D.charge = 100;
      for (let k = 0; k < 4; k++) { h = n = 0; T.go(0.7); g.sys.events.emit('postupdate'); out.push([h, n, g.run.time.toFixed(3), D.act && D.act.s && D.act.s.t !== undefined ? D.act.s.t.toFixed(3) : '', Math.round(p.x)].join()); } return [t00.toFixed(3), ...out];
    }, [el, ram]);
  } finally { errs.push(...S.errs); await page.context().browser().close(); }
};
for (const el of ['fire', 'wind', 'poison']) R[el] = { old: await one(el, false), new: await one(el, true), old2: await one(el, false) };
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
