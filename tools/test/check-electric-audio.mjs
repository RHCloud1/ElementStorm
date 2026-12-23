// 电音色（ES-AUDIO-06）：离线渲染旧版和 A / B / C，比较"有没节奏规律（不像雨点）"（自相关）、长度、响度；写 wav 供试听。
// 用法（CI：check.yml only=check-electric-audio）：node check-electric-audio.mjs [url] [outDir]
/**
 * @module M06
 * @feature ES-AUDIO-06.t
 * @owner Claude（主要开发者）
 * @status REVIEW
 * @contract 见 config/electric-clips.js
 * @depends systems/sound, config/electric-clips
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage(), errs = [], R = {};
const A = (ok, m) => { if (!ok) errs.push('ASSERT: ' + m); };
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
try {
  // 本机存过「旧版」、第一次下载又失败：游戏里仍要用上新录音
  await page.addInitScript(() => { try { localStorage.setItem('es-electric', 'old'); } catch (e) { /* 忽略 */ } });
  let failed = 0;
  await page.route('**/electric-D-zap1.wav', (r) => (failed++ ? r.continue() : r.abort()));
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 30000 });
  const res = await page.evaluate(async () => {
    const { Sound } = await import('./src/systems/sound.js');
    const { ELECTRIC_CLIPS } = await import('./src/config/electric-clips.js');
    const SR = 48000, rows = {}, def = Sound.elec;
    Sound.on = true;
    // 每个素材单独离线渲染（含总音量），量起音、响度、低频占比
    const c0 = new OfflineAudioContext(1, 1, SR);
    for (const [s, kinds] of Object.entries(ELECTRIC_CLIPS)) for (const [k, list] of Object.entries(kinds)) {
      const all = [];
      for (const [f, vol] of list) {
        const r = await fetch(`./assets/sfx/${f}`), x = (await c0.decodeAudioData(await r.arrayBuffer())).getChannelData(0);
        let pk = 0, sum = 0, lp = 0, lo = 0; for (const v of x) { pk = Math.max(pk, Math.abs(v)); sum += v * v; lp += (v - lp) * 0.0195; lo += lp * lp; } // 150 Hz 低通
        all.push({ attackMs: (x.findIndex((v) => Math.abs(v) > 0.5 * pk) / SR) * 1000, energy: Math.sqrt(sum / SR) * vol * 0.6, low: lo / sum, len: x.length / SR, end: Math.abs(x[x.length - 1]) });
      }
      rows[`${s}-${k}`] = Object.fromEntries(Object.keys(all[0]).map((q) => [q, +Math.max(...all.map((a) => a[q])).toFixed(4)]));
    }
    // 限流：模拟一次五连跳 + 六个小火花，数真正响了几声
    Sound.unlock(); for (let i = 0; i < 40 && Sound.ctx.state !== 'running'; i++) { await Sound.ctx.resume(); await new Promise((r) => setTimeout(r, 50)); }
    await Sound.loadElectric(); await new Promise((r) => setTimeout(r, 1500));
    const burst = (style) => {
      Sound.elec = style; Sound.last = {}; Sound.recent = {}; Sound.trace = []; let t = 100; Sound.clock = () => t;
      const ev = []; for (let h = 0; h < 5; h++) ev.push([h * 0.06, 'zap']); for (let h = 0; h < 6; h++) ev.push([0.08 + h * 0.07, 'arc']);
      for (const [d, n] of ev.sort((a, b) => a[0] - b[0])) { t = 100 + d; Sound.play(n); }
      const n = (k) => Sound.trace.filter((e) => e.name === k && e.r === 'play').length, out = { zap: n('zap'), arc: n('arc') };
      Sound.trace = null; Sound.clock = null; return out;
    };
    // 连劈四道（间隔 0.4 秒）：第 1、4 道是完整雷声，中间两道是短劈裂
    Sound.elec = 'D'; Sound.fullAt = -9; const kinds = [], orig = Sound.electric;
    Sound.electric = function (k) { kinds.push(k); return orig.call(this, k); };
    for (let i = 0; i < 4; i++) Sound.voice('thunder', undefined, 100 + i * 0.41);
    delete Sound.electric;
    const loaded = Object.fromEntries(Object.entries(Sound.elecBufs.D || {}).map(([k, v]) => [k, v.length]));
    return { def, rows, state: Sound.ctx.state, loaded, kinds, now: burst('D'), old: burst('old') };
  });
  Object.assign(R, res, { zap1Requests: failed });
  A(failed >= 2, `下载失败后会重试 ${failed}`);
  A(res.def === 'D' && res.loaded.zap === 3 && res.loaded.arc === 3 && res.loaded.thunder === 2, `默认音色素材都加载了 ${JSON.stringify(res.loaded)}`);
  for (const [k, r] of Object.entries(res.rows)) {
    A(r.attackMs < 8, `${k} 起音干脆 ${r.attackMs} ms`);
    A(r.end < 0.01, `${k} 结尾无爆音 ${r.end}`);
    if (!k.endsWith('thunder')) A(r.low < 0.1, `${k} 没有鼓点一样的低频 ${r.low}`);
  }
  A(res.kinds.join() === 'thunder,zap,zap,thunder', `连续落雷 1.2 秒内只有一道完整雷声 ${res.kinds}`);
  A(res.now.zap === 1 && res.now.arc <= 2, `一次出手一声 ${JSON.stringify(res.now)} / 旧 ${JSON.stringify(res.old)}`);
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); }
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
