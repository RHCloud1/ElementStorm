// 光晕小图放显存还是内存，画出来要一个像素都不差（T-181）：七种领域同一个种子、同一时刻，把整张背景画布逐个像素比
// 用法：node check-halo-same.mjs [url]（check.yml only=check-halo-same）
import { sandbox } from './lib/sandbox.js';
const errs = [], R = {};
const shot = async (el, cpu) => {
  const S = await sandbox(process.argv), { page } = S;
  try {
    await S.start(['domain'], { stage: 3, main: 'flame', seed: 7 });
    return await page.evaluate(async ([el, cpu]) => {
      if (cpu) { const real = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (type, o) { return real.call(this, type, type === '2d' && this.width === 160 && this.height === 160 ? { ...o, willReadFrequently: true } : o); }; }
      let a = 99; Math.random = () => { a = (a * 16807) % 2147483647; return a / 2147483647; };
      const { T } = window, { g, p } = T, D = g.storm; T.still(); if (T.enc) T.enc.update = () => {}; g.time.now = 0; p.invuln = 1e9; for (let i = 0; i < 20; i++) T.mob(Math.cos(i) * (120 + i * 9), Math.sin(i) * (150 + i * 9));
      Object.assign(D.d, { main: el, sub: el, trait: 'long', mode: 2 }); D.times = [1e9, 1e9, 1e9]; D.due = false; D.charge = 100; const out = [];
      for (let k = 0; k < 4; k++) { T.go(0.7); g.sys.events.emit('postupdate'); const c = g.textures.get('storm-celestial-Game').context, d = c.getImageData(0, 0, 760, 1320).data; let s = ''; for (let i = 0; i < d.length; i += 30000) s += String.fromCharCode(...d.subarray(i, i + 30000)); out.push(btoa(s)); }
      return out;
    }, [el, cpu]);
  } finally { errs.push(...S.errs); await page.context().browser().close(); }
};
try {
  for (const el of ['fire', 'light', 'water', 'ice', 'wind', 'earth', 'poison']) {
    const [a, b, c] = await Promise.all([shot(el, false), shot(el, true), shot(el, false)]), diff = (x, y) => x.map((v, k) => { const p = Buffer.from(v, 'base64'), q = Buffer.from(y[k], 'base64'); let n = 0, top = 0; for (let i = 0; i < p.length; i++) { const d = Math.abs(p[i] - q[i]); if (d) n++; if (d > top) top = d; } return `${n}:${top}`; });
    R[el] = { same: diff(a, c).join(), cpu: diff(a, b).join() }; // 不同的数有几个 : 最多差多少（0～255）。same = 原样跑两遍的底噪
  }
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); }
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
