// 四种怪在草地（第 1 关）和暗地面（第 7 关）上看不看得清（T-172，手机比例 360×640，主角带着三样技能）：逐帧推进、逐帧截图再合成，画面速度和真机一样。给美术看动作用。
// 不在常规测试里，要的时候单独跑：gh workflow run check.yml --ref 分支 -f only="foe-clips" → 产物 foe-<怪>-<关>.webm
/**
 * @module M08
 * @feature ES-FOE-01.v
 * @owner Claude
 * @status REVIEW
 * @contract 只录像不断言；没有录到就报错
 * @depends M08/ES-FOE-01, tools/test/lib/sandbox.js, playwright 自带的 ffmpeg
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { sandbox } from './lib/sandbox.js';

const FPS = 15, SEC = 9, out = process.argv[3] || '.';
const cache = process.env.PLAYWRIGHT_BROWSERS_PATH || `${homedir()}/.cache/ms-playwright`;
const ffmpeg = `${cache}/${readdirSync(cache).find((d) => d.startsWith('ffmpeg'))}/ffmpeg-linux`;
const errs = [], report = {};

async function clip(kind, main, stage) {
  const S = await sandbox(process.argv, { viewport: { width: 360, height: 640 } }), { page } = S, file = `${out}/foe-${kind}-${stage}.webm`;
  await S.start(['foes'], { stage, main, seed: 7 });
  await page.evaluate((kind) => {
    const { T } = window, { g, p } = T, game = window.__ES;
    if (T.enc) T.enc.update = () => {}; g.run.time = 60; for (const el of kind === 'priest' ? ['poison', 'ice'] : ['thunder', 'poison', 'light']) T.learn(el, 3); // 祭司：不带光和电，不然举杖总被打断
    for (let i = 0; i < 10; i++) { const a = i * 0.628; const e = T.mob(Math.cos(a) * 340, Math.sin(a) * 340, { hp: 60 }); e.speed = e.def.speed; e.kbResist = 0; }
    g.foes.schedule = function (dt) { for (const q of this.later.filter((x) => (x[0] -= dt) <= 0)) { this.later.splice(this.later.indexOf(q), 1); q[1](); } };
    game.loop.stop(); g.scene.resume(); window.__t = performance.now(); let n = -240; // 先走 8 秒，等开场的关卡标题消失
    window.__frame = (k, quick) => { for (let i = 0; i < k; i++) { if (n >= 0 && n % 210 === 0) g.foes.send(kind); n++; if (kind === 'priest' && n > 0) for (const e of g.enemies.list) if (e.typeId === 'priest') { if (!e.shown) { e.shown = 1; e.setPosition(p.x - 130, p.y - 230); e.hp = e.maxHp = 1e6; } if (n % 15 === 0 && n % 210 > 40) g.foes.bodies.push({ x: p.x + 60, y: p.y - 250, type: 'slime', t: g.run.time }); } /* 祭司站到画面里，旁边有倒下的怪可拉 */ window.__t += 1000 / 30; const a = n / 30 * 0.7; p.sprite.setPosition(p.x + Math.cos(a) * 3, p.y + Math.sin(a) * 3); p.hp = p.stats.maxHp; if (quick) game.scene.update(window.__t, 1000 / 30); else game.step(window.__t, 1000 / 30); } }; // quick：只推进不画，画面积压多了截图会等超时
    g.firstTips.enabled = false; g.onDiscover = () => {}; // 新手提示、发现提示也不要
    window.__frame(240, true);
    const hud = game.scene.getScene('Hud'); if (hud.banner) { hud.tweens.killTweensOf(hud.banner); hud.banner.destroy(); hud.banner = null; } // 开场标题按真实时间淡出，快进没用，直接拿掉
  }, kind);
  // 参数照 playwright 自己录像用的写（它带的 ffmpeg 是精简版，只认这几样）
  const ff = spawn(ffmpeg, ['-loglevel', 'error', '-f', 'image2pipe', '-avioflags', 'direct', '-fpsprobesize', '0', '-probesize', '32', '-analyzeduration', '0', '-c:v', 'mjpeg', '-r', String(FPS), '-i', 'pipe:0', '-y', '-an', '-r', String(FPS), '-c:v', 'vp8', '-qmin', '0', '-qmax', '40', '-crf', '10', '-deadline', 'realtime', '-speed', '8', '-b:v', '1500k', '-threads', '1', file]);
  let bad = '';
  ff.stderr.on('data', (d) => { bad += d; });
  ff.stdin.on('error', (e) => { bad += e; });
  const closed = new Promise((ok) => { ff.on('close', ok); ff.on('error', (e) => { bad += e; ok(-1); }); });
  for (let i = 0; i < FPS * SEC; i++) {
    await page.evaluate(() => { window.__frame(2); });
    ff.stdin.write(await page.screenshot({ type: 'jpeg', quality: 85 }));
    if (i % 15 === 7) await page.screenshot({ path: `${out}/foe-${kind}-${stage}-${Math.floor(i / 15)}.png` });
  }
  ff.stdin.end();
  const code = await closed;
  if (code) errs.push(`${kind}-${stage} ffmpeg 退出 ${code}：${bad.slice(0, 500)}`);
  await page.context().browser().close();
  report[`${kind}-${stage}`] = existsSync(file) ? Math.round(statSync(file).size / 1024) + ' KB' : '没录到';
  errs.push(...S.errs);
}
const all = ['skate', 'priest', 'needler', 'stove'].flatMap((k) => [[k, 'flame', 1], [k, 'flame', 7]]);
for (let i = 0; i < all.length; i += 4) {
  const done = await Promise.allSettled(all.slice(i, i + 4).map((x) => clip(...x)));
  for (const d of done) if (d.status === 'rejected') errs.push('EXCEPTION: ' + (d.reason.stack || d.reason));
}
console.log(JSON.stringify({ errors: errs, report }, null, 1));
