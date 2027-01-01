// 光晕小图放内存前后的同一帧（T-181，手动跑，只截图不判定）：同一个种子、同一时刻，手机画面 360 宽；再把背景画布逐像素比一遍，写出平均差多少、差得多的占多少
//   三种：old 原版　half 仅半分辨率　new 优化版。七种领域都比，因为光晕是共用的
// 用法：node fire-shots.mjs [url] [outDir]（check.yml only=fire-shots）→ fire-<元素>-<哪种>.png、fire-<元素>-<哪种>-zoom.png（背景画布中间 300×300 原大）
import fs from 'node:fs';
import { sandbox } from './lib/sandbox.js';
const errs = [], R = {}, out = process.argv[3] || '.';
const shot = async (el, kind) => {
  const S = await sandbox(process.argv, { viewport: { width: 360, height: 640 } }), { page } = S;
  try {
    await S.start(['domain', 'foes'], { stage: 5, main: 'flame', seed: 7 });
    const o = await page.evaluate(async ([el, kind]) => {
      const { CANVAS, HALO } = await import('./src/systems/storm-celestial.js'); CANVAS.k = kind === 'half' ? 0.5 : 1; HALO.ram = kind === 'new';
      const { T } = window, { g, p } = T, D = g.storm, game = window.__ES; let a = 99; Math.random = () => { a = (a * 16807) % 2147483647; return a / 2147483647; };
      let quiet = true; const make = g.textures.createCanvas.bind(g.textures); g.textures.createCanvas = (key, w, h) => { const c = make(key, w, h); if (/^storm-celestial/.test(key)) { const up = c.refresh.bind(c); c.refresh = () => (quiet ? c : up()); } return c; };
      T.still(); if (T.enc) T.enc.update = () => {}; g.onDiscover = () => {}; g.firstTips.enabled = false; p.invuln = 1e9;
      for (let i = 0; i < 26; i++) { const q = i * 2.399, d = 110 + (i * 37) % 260; T.mob(Math.cos(q) * d, Math.sin(q) * d); }
      Object.assign(D.d, { main: el, sub: el, trait: 'long', mode: 2 }); D.times = [1e9, 1e9, 1e9]; D.due = false; D.charge = 100;
      const hud = game.scene.getScene('Hud'); if (hud.banner) { hud.tweens.killTweensOf(hud.banner); hud.banner.destroy(); hud.banner = null; }
      game.loop.stop(); g.sys.resume(); let t = performance.now(); for (let i = 0; i < 84; i++) { quiet = i < 82; t += 1000 / 30; g.snapT = 1e9; if (!g.sys.isActive()) g.sys.resume(); if (i % 4) game.scene.update(t, 1000 / 30); else game.step(t, 1000 / 30); } game.step(t + 1000 / 30, 1000 / 30);
      const c = g.textures.get(kind === 'half' ? 'storm-celestial-Game-half' : 'storm-celestial-Game').getSourceImage(), w = c.width, h = c.height, flat = (sx, sy, sw, sh) => { const z = document.createElement('canvas'); z.width = sw; z.height = sh; const q = z.getContext('2d', { willReadFrequently: true }); q.fillStyle = '#141020'; q.fillRect(0, 0, sw, sh); q.drawImage(c, -sx, -sy); return z; };
      const d = flat(0, 0, w, h).getContext('2d').getImageData(0, 0, w, h).data; let s = ''; for (let i = 0; i < d.length; i += 30000) s += String.fromCharCode(...d.subarray(i, i + 30000));
      return { ok: !!D.act && D.act.el === el && g.run.time > 1, raw: btoa(s), zoom: flat(w / 2 - 150, h / 2 - 150, 300, 300).toDataURL('image/png') };
    }, [el, kind]);
    if (!o.ok) errs.push(`ASSERT: ${el} ${kind} 没展开`);
    fs.writeFileSync(`${out}/fire-${el}-${kind}-zoom.png`, Buffer.from(o.zoom.split(',')[1], 'base64')); await S.shot(`fire-${el}-${kind}`, 0); return Buffer.from(o.raw, 'base64');
  } finally { errs.push(...S.errs); await page.context().browser().close(); }
};
try {
  for (const el of ['fire', 'light', 'water', 'ice', 'wind', 'earth', 'poison']) {
    const [a, b] = await Promise.all([shot(el, 'old'), shot(el, 'new'), ...(el === 'fire' ? [shot(el, 'half')] : [])]); let sum = 0, big = 0, n = 0; // 铺在深色底上比，和玩家看到的一样
    for (let i = 0; i < a.length; i += 4) { const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); sum += d; n++; if (d > 32) big++; }
    R[el] = `平均差 ${(sum / n).toFixed(2)} / 255，差得多（超过 32）的像素 ${((big / n) * 100).toFixed(2)}%`;
  }
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); }
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
