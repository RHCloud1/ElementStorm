// T-067 火电实战录音对照（Codex D21，docs/design-review-d21.md）：T-064 保留为命中单测；这里走正式武器更新出手（flame / chain 的 update，
//   连锁闪电出手先经过 combat.bolt 放电弧声），不直接调用 w.hit。火、电各四个场景：
//     none 6 只打不死（对照，1.5 秒）   single 1 只、一下就死   chain6 6 只血量递增、依次被打死   burst 6 只挤在一起、一次出手全死
//   两种限流各录一遍（只在测试页里切换，正式规则不改）：
//     current 现状：sear / arc / zap 命中和击杀共用同名最短间隔
//     split   对照：击杀声单独计时（同名不同键），同一帧同元素的击杀只响一次；不叠通用 kill
//   每次 Sound.play 记：名字、结果（play / gap）、来源（hit = combat.hit、kill = combat.kill、bolt = combat.bolt）、帧、游戏时间 ms、
//   被谁占了间隔（gap 时记上一次同键播放的来源）。能录就录 1.5 秒 webm（同一主音量）：audio-live-<元素>-<场景>-<限流>.webm。结果 impact-audio-live.md。
// 用法（CI：tools/test/ci.sh）：node check-impact-audio-live.mjs [url] [outDir]
/**
 * @module M06
 * @feature ES-AUDIO-05.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只读 / 记录；split 只在测试页里替换 Sound.play，正式音色和限流不变
 * @depends systems/sound（MIN_GAP / voice）, systems/combat（hit / kill / bolt）, weapons/flame, weapons/chain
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
const SCN = ['none', 'single', 'chain6', 'burst'];
const POL = ['current', 'split'];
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
    const L = (window.__live = { t: 1e6, step: 0, Sound, src: null });
    const gs = () => game.scene.getScene('Game');
    L.canRecord = false;
    try { L.msd = Sound.ctx.createMediaStreamDestination(); (Sound.comp || Sound.master).connect(L.msd); L.canRecord = typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/webm'); } catch (e) { L.recErr = String(e); }
    const play0 = Sound.play.bind(Sound);
    const GAP = { sear: 0.19, arc: 0.1, zap: 0.13, thunder: 0.12, kill: 0.045, hit: 0.06 }; // 和 sound.js MIN_GAP 一致（只用于 split 对照）
    // 包一层：记来源；split 时击杀声单独计时、同帧同名只响一次
    Sound.play = function (name, arg) {
      const src = L.src || 'other';
      const t = gs().run.time;
      if (L.policy === 'split' && src === 'kill') {
        const key = name + '#kill';
        if (L.frameKill[key] === L.step) { L.log.push({ name, r: 'merge', src, t }); return; }
        if (t - (L.lastKey[key] ?? -9) < (GAP[name] ?? 0.05)) { L.log.push({ name, r: 'gap', src, t, by: L.lastSrc[key] }); return; }
        L.lastKey[key] = t; L.lastSrc[key] = src; L.frameKill[key] = L.step;
        L.log.push({ name, r: 'play', src, t });
        try { this.voice(name, arg, this.ctx.currentTime); } catch (e) { /* 忽略 */ }
        return;
      }
      const before = this.last[name];
      const n0 = L.log.length;
      const tr = this.trace; this.trace = null;
      play0(name, arg);
      this.trace = tr;
      const played = this.last[name] !== before;
      L.log.push({ name, r: played ? 'play' : 'gap', src, t, by: played ? undefined : L.lastSrc[name] });
      if (played) L.lastSrc[name] = src;
      return n0;
    };
    L.wrap = (g) => {
      const c = g.combat;
      for (const [m, tag] of [['hit', 'hit'], ['kill', 'kill'], ['bolt', 'bolt']]) {
        const f = c[m].bind(c);
        c[m] = (...a) => { const p = L.src; L.src = tag; try { return f(...a); } finally { L.src = p; } };
      }
    };
    L.setup = (el, id, scn, policy) => {
      Sound.on = true;
      game.scene.stop('Hud');
      gs().scene.restart({ stage: 1, main: 'laser', seed: 20261216 });
      L.t = 1e6;
      for (let i = 0; i < 2; i++) { L.t += DT; game.scene.update(L.t, DT); }
      const g = gs();
      g.spawner.update = () => {}; g.bosses.update = () => {}; g.openLevelUp = () => {}; g.openRelic = () => {};
      g.player.stats.maxHp = g.player.hp = 1e7;
      g.player.sprite.setPosition(0, 0);
      g.weapons.owned.forEach((w) => { w.update = () => {}; }); // 只留被测的技能出手
      if (!g.weapons.owned.has(id)) g.weapons.add(id);
      const w = g.weapons.owned.get(id);
      delete w.update; // 用正式 update 出手
      w.level = 3;
      L.wrap(g);
      L.log = []; L.step = 0; L.policy = policy; L.lastKey = {}; L.lastSrc = {}; L.frameKill = {};
      Sound.last = {}; Sound.recent = {};
      Sound.clock = () => gs().run.time;
      g.bus.on('kill', () => L.log.push({ ev: 'kill', t: gs().run.time }));
      // 敌人放在主角正右边（烈焰喷射朝最近的敌人喷），不移动
      const put = (x, y, hp) => { const e = g.enemies.spawn('slime', x, y, 1); e.speed = 0; e.kbResist = 1; e.maxHp = e.hp = hp; return e; };
      if (scn === 'none') for (let i = 0; i < 6; i++) put(110 + (i % 3) * 25, -30 + Math.floor(i / 3) * 60, 1e9);
      if (scn === 'single') put(120, 0, 10);
      // 依次六杀：火 = 一团怪血量递增（喷射持续烧，一只只倒）；电 = 六只散开超出跳跃距离、血很少（每次出手打死一只）
      if (scn === 'chain6' && el === 'fire') for (let i = 0; i < 6; i++) put(110 + (i % 3) * 25, -30 + Math.floor(i / 3) * 60, 30 + i * 45);
      if (scn === 'chain6' && el === 'thunder') for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; put(Math.cos(a) * 200, Math.sin(a) * 200, 10); }
      if (scn === 'burst') for (let i = 0; i < 6; i++) put(115 + (i % 3) * 12, -12 + Math.floor(i / 3) * 24, 8);
      return true;
    };
    L.stepOne = () => {
      L.t += DT; game.scene.update(L.t, DT); L.step++;
      const ms = Math.round(gs().run.time * 1000);
      for (const x of L.log) if (x.k === undefined) { x.k = L.step; x.ms = ms; }
    };
    L.startRec = () => { if (!L.canRecord) return false; L.chunks = []; L.rec = new MediaRecorder(L.msd.stream, { mimeType: 'audio/webm' }); L.rec.ondataavailable = (e) => { if (e.data.size) L.chunks.push(e.data); }; L.rec.start(); return true; };
    L.stopRec = () => new Promise((res) => {
      if (!L.rec) return res(null);
      L.rec.onstop = async () => { const buf = new Uint8Array(await new Blob(L.chunks, { type: 'audio/webm' }).arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000)); L.rec = null; res(btoa(s)); };
      L.rec.stop();
    });
    L.finish = () => { Sound.clock = null; return L.log; };
    return { state: Sound.ctx ? Sound.ctx.state : 'none', canRecord: L.canRecord, recErr: L.recErr || null };
  });

  for (const [el, id] of Object.entries(ELS)) for (const scn of SCN) for (const pol of POL) {
    await page.evaluate(([el, id, scn, pol]) => window.__live.setup(el, id, scn, pol), [el, id, scn, pol]);
    const rec = await page.evaluate(() => window.__live.startRec());
    for (let i = 0; i < 45; i++) { await page.evaluate(() => window.__live.stepOne()); await page.waitForTimeout(33); }
    const b64 = rec ? await page.evaluate(() => window.__live.stopRec()) : null;
    if (b64) { const f = `audio-live-${el}-${scn}-${pol}.webm`; fs.writeFileSync(`${out}/${f}`, Buffer.from(b64, 'base64')); ((report.audio[el] = report.audio[el] || {})[scn] = report.audio[el][scn] || {})[pol] = f; }
    ((report.cases[el] = report.cases[el] || {})[scn] = report.cases[el][scn] || {})[pol] = await page.evaluate(() => window.__live.finish());
  }
} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}

const tally = (log) => { const t = {}; for (const x of log.filter((x) => x.name)) { const k = `${x.name}(${x.src})`; const c = (t[k] = t[k] || { play: 0, gap: 0, merge: 0 }); c[x.r]++; } return t; };
const fmt = (t) => Object.entries(t).map(([k, c]) => `${k} ${c.play}/${c.gap}${c.merge ? `/并${c.merge}` : ''}`).join('，') || '—';
let md = `# T-067 火电实战录音对照（check-impact-audio-live.mjs，正式 update 出手，Lv3）\n\n音频 ${report.setup && report.setup.state}；录音 ${report.setup && report.setup.canRecord ? '可以（webm，同一主音量）' : '不行'}。格式：声音(来源) 播放/限流（/并 = split 下同帧同元素合并）。来源 hit = combat.hit（火的命中 sear）、kill = combat.kill（火 sear / 电 arc）、bolt = combat.bolt（连锁闪电出手的电弧声）。\n\n`;
md += '| 元素 | 场景 | 击杀 | 现状 current | 对照 split（击杀单独计时 + 同帧合并） |\n|---|---|---|---|---|\n';
for (const el of Object.keys(ELS)) for (const scn of SCN) {
  const c = (report.cases[el] || {})[scn] || {};
  const kills = (c.current || []).filter((x) => x.ev === 'kill').length;
  md += `| ${el} | ${scn} | ${kills} | ${fmt(tally(c.current || []))} | ${fmt(tally(c.split || []))} |\n`;
}
md += '\n## 谁先占了间隔（current 下被限流的击杀声）\n\n';
for (const el of Object.keys(ELS)) for (const scn of SCN) {
  const log = ((report.cases[el] || {})[scn] || {}).current || [];
  const blocked = log.filter((x) => x.name && x.src === 'kill' && x.r === 'gap');
  if (!blocked.length) continue;
  const by = {}; for (const x of blocked) by[x.by || '?'] = (by[x.by || '?'] || 0) + 1;
  md += `- ${el} · ${scn}：击杀声被限流 ${blocked.length} 次，占住间隔的是 ${Object.entries(by).map(([k, n]) => `${k} ${n} 次`).join('、')}\n`;
}
md += '\n## 逐条（current）\n\n';
for (const el of Object.keys(ELS)) for (const scn of SCN) {
  const log = ((report.cases[el] || {})[scn] || {}).current || [];
  md += `### ${el} · ${scn}\n\n${log.slice(0, 60).map((x) => (x.name ? `- 帧 ${x.k} · ${x.ms} ms · ${x.name}（${x.src}）· ${x.r === 'play' ? '播放' : `限流${x.by ? `（被 ${x.by} 占）` : ''}`}` : `- 帧 ${x.k} · ${x.ms} ms · 击杀`)).join('\n') || '- 无'}${log.length > 60 ? `\n- …共 ${log.length} 条` : ''}\n\n`;
}
md += `## 录音\n\n${Object.entries(report.audio).map(([el, s]) => Object.entries(s).map(([scn, p]) => `- ${el} · ${scn}：${Object.values(p).join('、')}`).join('\n')).join('\n') || '无'}\n\n- split 只在测试页里替换 Sound.play，正式音色和限流没改；要不要采用、音色怎么做由 Codex 定。\n`;
fs.writeFileSync(`${out}/impact-audio-live.md`, md);
const K = (el, scn) => (((report.cases[el] || {})[scn] || {}).current || []).filter((x) => x.ev === 'kill').length;
for (const el of Object.keys(ELS)) {
  A(K(el, 'none') === 0, `${el}：对照组没有击杀`);
  // 真实出手的击杀数取决于技能本身（连锁一次跳几只、1.5 秒出手几次），只要求有击杀，实际数写进报告
  A(K(el, 'single') === 1 && K(el, 'burst') >= 3 && K(el, 'chain6') >= 2, `${el}：单杀 1、依次和一次都有多杀（${K(el, 'single')} / ${K(el, 'chain6')} / ${K(el, 'burst')}）`);
}
A(!Object.values(report.cases).some((c) => Object.values(c).some((p) => Object.values(p).some((log) => log.some((x) => x.name === 'kill')))), '两种限流下都不出通用 kill 声');
await browser.close();
console.log(JSON.stringify({ errors: errs, setup: report.setup, audio: report.audio }, null, 1));
