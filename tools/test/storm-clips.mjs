// 九种风暴的录像（T-115，手机比例 360×640）：逐帧推进、逐帧截图再合成，所以画面速度和真机一样，不受 CI 软件渲染慢的影响。
// 不在常规测试里，要的时候单独跑：gh workflow run check.yml --ref 分支 -f only="storm-clips" → 产物 storm-<元素>.webm
// 从走进风眼开始录 10 秒：怪是正常会走的史莱姆 / 毒蟾 / 一只精英，主角绕圈走，掉不了血。
/**
 * @module M10
 * @feature ES-STORM-03.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只录像不断言；没有录到就报错
 * @depends systems/storm.js test, tools/test/lib/sandbox.js, playwright 自带的 ffmpeg
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { sandbox } from './lib/sandbox.js';

const FPS = 15, SEC = 10, out = process.argv[3] || '.';
const cache = process.env.PLAYWRIGHT_BROWSERS_PATH || `${homedir()}/.cache/ms-playwright`;
const ffmpeg = `${cache}/${readdirSync(cache).find((d) => d.startsWith('ffmpeg'))}/ffmpeg-linux`;
const errs = [], report = {};

async function clip(el, main, stage) {
  const S = await sandbox(process.argv), { page } = S, file = `${out}/storm-${el}.webm`;
  await page.setViewportSize({ width: 360, height: 640 });
  await S.start(['storm'], { stage, main });
  await page.evaluate((el) => {
    const { T } = window, { g, p } = T, game = window.__ES;
    T.learn(el); g.resonance.extra = { [el]: 6 }; g.resonance.refresh(); g.run.time = 100;
    const put = (n, r0, o) => { for (let i = 0; i < n; i++) { const a = (i / n) * 6.283, r = r0 + (i % 3) * 50, e = T.mob(Math.cos(a) * r, Math.sin(a) * r, { hp: 6000, ...o }); e.speed = e.def.speed; e.kbResist = 0.2; } };
    put(30, 260, {}); put(6, 380, { type: 'toad' }); put(1, 330, { type: 'beetle', elite: true, hp: 60000 });
    const b = game.scene.getScene('Hud').banner; for (const x of [b].flat()) if (x && x.setVisible) x.setVisible(false);
    g.storm.test(el, 8); game.loop.stop(); g.scene.resume(); window.__t = performance.now();
    window.__frame = (n) => { for (let i = 0; i < n; i++) { window.__t += 1000 / 30; const a = g.run.time * 0.9; p.sprite.setPosition(p.x + Math.cos(a) * 3.4, p.y + Math.sin(a) * 3.4); p.hp = p.stats.maxHp; game.step(window.__t, 1000 / 30); } };
    window.__frame(2);
  }, el);
  // 参数照 playwright 自己录像用的写（它带的 ffmpeg 是精简版，只认这几样）
  const ff = spawn(ffmpeg, ['-loglevel', 'error', '-f', 'image2pipe', '-avioflags', 'direct', '-fpsprobesize', '0', '-probesize', '32', '-analyzeduration', '0', '-c:v', 'mjpeg', '-r', String(FPS), '-i', 'pipe:0', '-y', '-an', '-r', String(FPS), '-c:v', 'vp8', '-qmin', '0', '-qmax', '40', '-crf', '10', '-deadline', 'realtime', '-speed', '8', '-b:v', '1500k', '-threads', '1', file]);
  let bad = '';
  ff.stderr.on('data', (d) => { bad += d; });
  ff.stdin.on('error', (e) => { bad += e; });
  const closed = new Promise((ok) => { ff.on('close', ok); ff.on('error', (e) => { bad += e; ok(-1); }); });
  for (let i = 0; i < FPS * SEC; i++) {
    await page.evaluate(() => { window.__frame(2); });
    ff.stdin.write(await page.screenshot({ type: 'jpeg', quality: 85 }));
    if (i === FPS * 4) await page.screenshot({ path: `${out}/storm-clip-${el}.png` });
  }
  ff.stdin.end();
  const code = await closed;
  if (code) errs.push(`${el} ffmpeg 退出 ${code}：${bad.slice(0, 500)}`);
  await page.context().browser().close();
  report[el] = existsSync(file) ? Math.round(statSync(file).size / 1024) + ' KB' : '没录到';
  errs.push(...S.errs);
}
const all = [['thunder', 'chain', 5], ['ice', 'orbit', 4], ['void', 'voidorb', 7], ['fire', 'flame', 3], ['water', 'nova', 2], ['wind', 'tornado', 1], ['earth', 'guard', 6], ['poison', 'trail', 2], ['light', 'laser', 7]];
for (let i = 0; i < all.length; i += 3) { // 一次录三段，CI 只有四个核
  const done = await Promise.allSettled(all.slice(i, i + 3).map((x) => clip(...x)));
  for (const d of done) if (d.status === 'rejected') errs.push('EXCEPTION: ' + (d.reason.stack || d.reason));
}
console.log(JSON.stringify({ errors: errs, report }, null, 1));
