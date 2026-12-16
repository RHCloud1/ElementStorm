// T-064 火电击杀音频基线（Codex D20，docs/design-review-d20.md）：保留现有音色和电闪，只记录、不叠通用击杀声。
//   火（烈焰喷射）、电（连锁闪电）各四个场景，按 T-053 的方式用技能的 hit 打史莱姆：
//     none 6 只同帧命中、都不死（对照）   single 打死 1 只   spaced 0.5 秒内连续打死 6 只（每 3 帧一只）   burst 同一帧打死 6 只
//   记录每次 Sound.play 的名字、结果（play 播放 / gap 同名限流 / off）、帧号和游戏时间 ms（Sound.trace，限流按游戏时间算），
//   以及击杀声用的是哪个名字（combat.kill：最后元素是火 → sear、电 → arc、其余 → kill）。
//   能录就录：把 Sound 的总输出接到 MediaStreamDestination，用 MediaRecorder 录每个场景 1.5 秒（同一个主音量，等增益），
//   写 audio-<元素>-<场景>.webm；浏览器录不了时在报告里写明限制。结果 impact-audio.md。
// 用法（CI：tools/test/ci.sh）：node check-impact-audio.mjs [url] [outDir]
/**
 * @module M06
 * @feature ES-AUDIO-04.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只读 / 记录；不改音色、限流和电闪
 * @depends systems/sound（trace / clock / MIN_GAP）, systems/combat.kill
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import fs from 'node:fs';
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const ELS = { fire: 'flame', thunder: 'chain' };
const SCN = ['none', 'single', 'spaced', 'burst'];
const report = { cases: {}, audio: {} };

try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').startStage(1, true, 'laser'); });
  await page.waitForFunction(() => window.__ES?.scene.getScene('Game')?.sys.isActive() && window.__ES.scene.getScene('Game').weapons, null, { timeout: 20000 });
  report.setup = await page.evaluate(async () => {
    const game = window.__ES;
    const { Sound } = await import('./src/systems/sound.js');
    Sound.unlock();
    for (let i = 0; i < 20 && Sound.ctx && Sound.ctx.state !== 'running'; i++) { await Sound.ctx.resume(); await new Promise((r) => setTimeout(r, 50)); }
    game.loop.sleep();
    const DT = 1000 / 30;
    const I = (window.__aud = { t: 1e6, step: 0, Sound });
    const gs = () => game.scene.getScene('Game');
    // 录音：总输出（压缩器后）接一个 MediaStreamDestination
    I.canRecord = false;
    try {
      I.msd = Sound.ctx.createMediaStreamDestination();
      (Sound.comp || Sound.master).connect(I.msd);
      I.canRecord = typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/webm');
    } catch (e) { I.recErr = String(e); }
    I.tick = () => {
      I.t += DT;
      game.scene.update(I.t, DT);
      I.step++;
      const ms = Math.round(gs().run.time * 1000);
      for (const x of I.log) if (x.k === undefined) { x.k = I.step; x.ms = ms; }
    };
    I.setup = (el, id, scn) => {
      Sound.on = true;
      game.scene.stop('Hud');
      gs().scene.restart({ stage: 1, main: 'laser', seed: 20261216 });
      I.t = 1e6;
      for (let i = 0; i < 2; i++) { I.t += DT; game.scene.update(I.t, DT); }
      const g = gs();
      g.spawner.update = () => {}; g.bosses.update = () => {}; g.openLevelUp = () => {}; g.openRelic = () => {};
      g.player.stats.maxHp = g.player.hp = 1e7;
      g.player.sprite.setPosition(0, 0);
      g.weapons.owned.forEach((w) => { w.update = () => {}; });
      if (!g.weapons.owned.has(id)) g.weapons.add(id);
      const w = g.weapons.owned.get(id); w.update = () => {};
      I.log = []; I.step = 0;
      Sound.last = {}; Sound.recent = {};
      Sound.clock = () => gs().run.time;
      Sound.trace = I.log;
      g.bus.on('kill', () => I.log.push({ ev: 'kill' }));
      const foes = [];
      // 六只围成半径 400 的圈（相邻 400 像素，超出电弧 / 连锁跳跃范围），一次命中只算一只
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; const e = g.enemies.spawn('slime', Math.cos(a) * 400, Math.sin(a) * 400, 1); e.speed = 0; e.kbResist = 1; e.maxHp = e.hp = scn === 'none' ? 1e9 : 50; foes.push(e); }
      const hit = (e) => { if (!e.dead) w.hit(e, scn === 'none' ? 20 : 5000, 0, 0, 0); };
      I.plan = {};
      if (scn === 'none') I.plan[5] = () => foes.forEach(hit);
      if (scn === 'single') I.plan[5] = () => hit(foes[0]);
      if (scn === 'spaced') for (let k = 0; k < 6; k++) I.plan[5 + k * 3] = () => hit(foes[k]); // 每 3 帧（0.1 秒）一只，0.5 秒内 6 杀
      if (scn === 'burst') I.plan[5] = () => foes.forEach(hit);
      return true;
    };
    I.stepOne = () => { const f = I.plan[I.step + 1]; if (f) f(); I.tick(); };
    I.startRec = () => {
      if (!I.canRecord) return false;
      I.chunks = [];
      I.rec = new MediaRecorder(I.msd.stream, { mimeType: 'audio/webm' });
      I.rec.ondataavailable = (e) => { if (e.data.size) I.chunks.push(e.data); };
      I.rec.start();
      return true;
    };
    I.stopRec = () => new Promise((res) => {
      if (!I.rec) return res(null);
      I.rec.onstop = async () => {
        const blob = new Blob(I.chunks, { type: 'audio/webm' });
        const buf = new Uint8Array(await blob.arrayBuffer());
        let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
        I.rec = null;
        res(btoa(s));
      };
      I.rec.stop();
    });
    I.finish = () => { Sound.trace = null; Sound.clock = null; return I.log; };
    return { state: Sound.ctx ? Sound.ctx.state : 'none', canRecord: I.canRecord, recErr: I.recErr || null };
  });

  for (const [el, id] of Object.entries(ELS)) {
    for (const scn of SCN) {
      await page.evaluate(([el, id, scn]) => window.__aud.setup(el, id, scn), [el, id, scn]);
      const rec = await page.evaluate(() => window.__aud.startRec());
      // 实时节奏推进（音频时钟是真实时间）：45 帧 × 33 ms ≈ 1.5 秒
      for (let i = 0; i < 45; i++) { await page.evaluate(() => window.__aud.stepOne()); await page.waitForTimeout(33); }
      const b64 = rec ? await page.evaluate(() => window.__aud.stopRec()) : null;
      if (b64) { const f = `audio-${el}-${scn}.webm`; fs.writeFileSync(`${out}/${f}`, Buffer.from(b64, 'base64')); (report.audio[el] = report.audio[el] || {})[scn] = { file: f, bytes: Buffer.from(b64, 'base64').length }; }
      const log = await page.evaluate(() => window.__aud.finish());
      (report.cases[el] = report.cases[el] || {})[scn] = log;
    }
  }
} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}

const tally = (log) => { const t = {}; for (const x of log.filter((x) => x.name)) { const c = (t[x.name] = t[x.name] || { play: 0, gap: 0, off: 0 }); c[x.r]++; } return t; };
let md = `# T-064 火电击杀音频基线（check-impact-audio.mjs）\n\n音频状态 ${report.setup && report.setup.state}；录音 ${report.setup && report.setup.canRecord ? '可以（webm / opus，同一主音量）' : `不行（${(report.setup && report.setup.recErr) || 'MediaRecorder 不支持 audio/webm'}），只给触发记录`}。限流按游戏时间算；击杀声：火 → sear，电 → arc，其余 → kill（combat.kill）。\n\n`;
md += '| 元素 | 场景 | 击杀 | 声音（播放 / 限流） | 录音 |\n|---|---|---|---|---|\n';
for (const el of Object.keys(ELS)) for (const scn of SCN) {
  const log = (report.cases[el] || {})[scn] || [];
  const kills = log.filter((x) => x.ev === 'kill').length;
  const t = tally(log);
  const a = (report.audio[el] || {})[scn];
  md += `| ${el} | ${scn} | ${kills} | ${Object.entries(t).map(([n, c]) => `${n} ${c.play}/${c.gap}`).join('，') || '—'} | ${a ? `${a.file}（${a.bytes} 字节）` : '—'} |\n`;
}
md += '\n## 逐条（帧 · 游戏时间 ms · 声音 · 结果）\n\n';
for (const el of Object.keys(ELS)) for (const scn of SCN) {
  const log = (report.cases[el] || {})[scn] || [];
  md += `### ${el} · ${scn}\n\n${log.map((x) => (x.name ? `- 帧 ${x.k} · ${x.ms} ms · ${x.name} · ${x.r === 'play' ? `播放（音量 ×${x.v}）` : x.r === 'gap' ? '限流' : '静音'}` : `- 帧 ${x.k} · ${x.ms} ms · 击杀`)).join('\n') || '- 无'}\n\n`;
}
md += '## 说明\n\n- 火的命中声和击杀声都叫 sear、共用 0.19 秒最短间隔：同一帧既命中又击杀时，击杀的 sear 会被命中的 sear 限流掉；电的击杀声 arc（0.1 秒）同理。\n- 通用击杀声 kill 只在最后元素不是火 / 电时播放。这次不叠通用击杀声，音色交 Codex。\n';
fs.writeFileSync(`${out}/impact-audio.md`, md);
// 断言（现状）
const K = (el, scn) => ((report.cases[el] || {})[scn] || []).filter((x) => x.ev === 'kill').length;
A(K('fire', 'none') === 0 && K('thunder', 'none') === 0, '对照组没有击杀');
for (const el of Object.keys(ELS)) { A(K(el, 'single') === 1 && K(el, 'spaced') === 6 && K(el, 'burst') === 6, `${el}：单杀 1、连续 6、同帧 6`); }
A(!Object.values(report.cases).some((c) => Object.values(c).some((log) => log.some((x) => x.name === 'kill'))), '火 / 电击杀都不播通用 kill 声（现状）');
await browser.close();
console.log(JSON.stringify({ errors: errs, setup: report.setup, audio: report.audio, tally: Object.fromEntries(Object.entries(report.cases).map(([el, c]) => [el, Object.fromEntries(Object.entries(c).map(([s, log]) => [s, tally(log)]))])) }, null, 1));
