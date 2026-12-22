// 电音色（ES-AUDIO-06）：离线渲染旧版和 A / B / C，比较"有没节奏规律（不像雨点）"（自相关）、长度、响度；写 wav 供试听。
// 用法（CI：check.yml only=check-electric-audio）：node check-electric-audio.mjs [url] [outDir]
/**
 * @module M06
 * @feature ES-AUDIO-06.t
 * @owner Claude（主要开发者）
 * @status REVIEW
 * @contract 见 systems/electric-voice.js
 * @depends systems/sound, systems/electric-voice
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import fs from 'node:fs';
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/', out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage(), errs = [], R = {};
const A = (ok, m) => { if (!ok) errs.push('ASSERT: ' + m); };
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 30000 });
  const res = await page.evaluate(async () => {
    const { Sound } = await import('./src/systems/sound.js');
    const { renderElectric } = await import('./src/systems/electric-voice.js');
    const SR = 44100, rows = {}, wavs = {}, Real = window.AudioContext, on = Sound.on;
    const render = async (style, kind) => {
      const c = new OfflineAudioContext(1, SR * 0.6, SR);
      Object.defineProperty(c, 'state', { value: 'running' });
      window.AudioContext = function () { return c; };
      Sound.ctx = null; Sound.elecBufs = {}; Sound.last = {}; Sound.recent = {}; Sound.rumbleAt = 1e9; // 余雷新旧一样，不比
      Sound.on = true; Sound.elec = style; Sound.unlock();
      Sound.voice(kind, undefined, 0);
      return (await c.startRendering()).getChannelData(0);
    };
    const stat = (x) => {
      let peak = 0, sum = 0; for (const v of x) { peak = Math.max(peak, Math.abs(v)); sum += v * v; }
      // 节奏规律度：高频部分的包络在 15～95 毫秒里自相关。雨点 = 随机散落 → 低；电流 = 卡周期 → 高
      const env = []; let e = 0;
      for (let i = 1; i < 0.14 * SR; i++) { e += (Math.abs(x[i] - x[i - 1]) - e) * 0.02; if (i % 11 === 0) env.push(e); }
      const sr = SR / 11, i0 = Math.floor(0.015 * sr), n = Math.floor(0.08 * sr);
      const w = env.slice(i0, i0 + n + Math.ceil(sr / 45)).map((v, i, a) => { let m = 0, c = 0; for (let q = Math.max(0, i - 40); q < Math.min(a.length, i + 40); q++) { m += a[q]; c++; } return v / (m / c || 1) - 1; });
      let best = 0;
      for (let L = Math.floor(sr / 300); L < sr / 45; L++) { let ab = 0, aa = 0, bb = 0; for (let i = 0; i + L < w.length && i < n; i++) { ab += w[i] * w[i + L]; aa += w[i] ** 2; bb += w[i + L] ** 2; } best = Math.max(best, ab / Math.sqrt(aa * bb || 1)); }
      return { peak, energy: Math.sqrt(sum / SR), period: best };
    };
    for (const style of ['old', 'A', 'B', 'C']) for (const kind of ['zap', 'arc', 'thunder']) {
      const all = [];
      for (let i = 0; i < 6; i++) { const x = await render(style, kind); all.push(stat(x)); if (!i) wavs[`${style}-${kind}`] = Array.from(x, (v) => Math.round(Math.max(-1, Math.min(1, v)) * 32767)); }
      const avg = (k) => +(all.reduce((s, r) => s + r[k], 0) / all.length).toFixed(4);
      rows[`${style}-${kind}`] = { peak: avg('peak'), energy: avg('energy'), period: avg('period') };
    }
    window.AudioContext = Real; Sound.ctx = null; Sound.on = on;
    const seq = () => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
    const a = renderElectric('A', 'zap', SR, seq()), b = renderElectric('A', 'zap', SR, seq());
    const t0 = performance.now(); for (const k of ['zap', 'arc', 'thunder']) for (let i = 0; i < 4; i++) renderElectric('A', k, 48000, seq());
    return { rows, wavs, same: a.every((v, i) => v === b[i]), ends: [a[0], a[a.length - 1]], warmMs: +(performance.now() - t0).toFixed(1) };
  });
  for (const [k, d] of Object.entries(res.wavs)) {
    const b = Buffer.alloc(44 + d.length * 2);
    b.write('RIFF', 0); b.writeUInt32LE(36 + d.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
    b.writeUInt32LE(44100, 24); b.writeUInt32LE(88200, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(d.length * 2, 40);
    d.forEach((v, i) => b.writeInt16LE(v, 44 + i * 2));
    fs.writeFileSync(`${out}/electric-${k}.wav`, b);
  }
  Object.assign(R, { rows: res.rows, same: res.same, ends: res.ends, warmMs: res.warmMs });
  A(res.same, '同样的随机源波形一样');
  A(res.ends.every((v) => Math.abs(v) < 0.02), `首尾无爆音 ${res.ends}`);
  for (const s of ['A', 'B', 'C']) for (const k of ['zap', 'arc', 'thunder']) {
    const r = res.rows[`${s}-${k}`], o = res.rows[`old-${k}`];
    A(r.peak > 0.01 && r.peak < 1, `${s}-${k} 有声且不破音 ${JSON.stringify(r)}`);
    A(r.energy < o.energy * (k === 'thunder' ? 2.3 : 1.8), `${s}-${k} 不比旧版吵太多 ${r.energy} / ${o.energy}`);
  }
  for (const s of ['A', 'B']) A(res.rows[`${s}-zap`].period > res.rows['old-zap'].period + 0.1, `${s} 节奏规律（不像雨点） ${res.rows[`${s}-zap`].period} / 旧 ${res.rows['old-zap'].period}`);
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); }
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
