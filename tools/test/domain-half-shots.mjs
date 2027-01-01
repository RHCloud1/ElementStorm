// 满屏画布减半前后的同一帧（T-171，手动跑，只截图不判定）：七种用这张画布的领域，360 宽，带怪、敌弹、射手的瞄准线。同一个种子，连表现随机也固定
// 用法：node domain-half-shots.mjs [url] [outDir]（check.yml only=domain-half-shots）→ half-<元素>-full.png / half-<元素>-half.png
import { sandbox } from './lib/sandbox.js';
const errs = [], R = {};
try {
  for (const el of ['fire', 'poison', 'light', 'ice', 'water', 'wind', 'earth']) for (const k of [1, 0.5]) {
    const t0 = Date.now(), S = await sandbox(process.argv, { viewport: { width: 360, height: 640 } }), { page } = S; // 每张重新开：停着的循环再接着用会截不到图
    await S.start(['domain', 'foes'], { stage: 5, main: 'flame', seed: 7 });
    R[`${el}-${k}`] = await page.evaluate(async ([el, k]) => {
      const { CANVAS } = await import('./src/systems/storm-celestial.js'); CANVAS.k = k;
      const { T } = window, { g, p } = T, D = g.storm, game = window.__ES; let a = 99; Math.random = () => { a = (a * 16807) % 2147483647; return a / 2147483647; };
      let quiet = true; const make = g.textures.createCanvas.bind(g.textures); g.textures.createCanvas = (key, w, h) => { const c = make(key, w, h); if (/^storm-celestial/.test(key)) { const up = c.refresh.bind(c); c.refresh = () => (quiet ? c : up()); } return c; }; // 只有最后几步才上传画布，不然积压几十张大图，截图要等很久
      T.still(); if (T.enc) T.enc.update = () => {}; g.onDiscover = () => {}; g.firstTips.enabled = false; p.invuln = 1e9;
      for (let i = 0; i < 26; i++) { const q = i * 2.399, d = 110 + (i * 37) % 260; T.mob(Math.cos(q) * d, Math.sin(q) * d); }
      for (const q of [0.6, 2.2, 3.9, 5.2]) { const e = T.mob(Math.cos(q) * 250, Math.sin(q) * 290, { type: 'needler' }); e.bT = 2.1; }
      Object.assign(D.d, { main: el, sub: el, trait: 'long', mode: 2 }); D.times = [1e9, 1e9, 1e9]; D.due = false; D.charge = 100;
      const hud = game.scene.getScene('Hud'); if (hud.banner) { hud.tweens.killTweensOf(hud.banner); hud.banner.destroy(); hud.banner = null; }
      game.loop.stop(); g.sys.resume(); let t = performance.now(); for (let i = 0; i < 84; i++) { quiet = i < 82; t += 1000 / 30; g.snapT = 1e9; if (!g.sys.isActive()) g.sys.resume(); /* 开局排着的暂停会晚一步生效 */ if (i % 4) game.scene.update(t, 1000 / 30); else game.step(t, 1000 / 30); } game.step(t + 1000 / 30, 1000 / 30);
      return [!!D.act && g.run.time > 1, g.textures.get(k === 1 ? 'storm-celestial-Game' : 'storm-celestial-Game-half').getSourceImage().width].join();
    }, [el, k]);
    if (R[`${el}-${k}`] !== `true,${760 * k}`) errs.push(`ASSERT: ${el} ${k} 没展开 ${R[`${el}-${k}`]}`);
    await S.shot(`half-${el}-${k === 1 ? 'full' : 'half'}`, 0);
    R[`${el}-${k}`] += `,${Math.round((Date.now() - t0) / 1000)}s`; errs.push(...S.errs); await page.context().browser().close();
  }
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); }
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
