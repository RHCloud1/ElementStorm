// 音效（用户 12-12：细化音效）：全部用 WebAudio 现场合成（振荡器 + 噪声 + 滤波），不需要音频文件，APK 体积不变。
// Sound.play(name, arg)：每种音效有最短间隔（同一帧几十只怪同时死只响一下），总音量和开关存在 Save.data.sfx。
// Sound.hold(name, level)：持续音（雨声、黑洞低鸣、风的呼啸）——每帧调用保持发声，不再调用 0.3 秒内自己淡出（暂停 / 结束都会自然停）。
// 手机浏览器 / WebView 要在第一次触摸后才能出声：第一次 pointerdown / touchstart 时创建并 resume AudioContext。
//
// 12-14（用户：黑洞声音不好；风用呼啸声；闪电声音怪，多给几种类似的、或打雷声，多了不能太吵；参考植物大战僵尸 2 这类游戏）：
// 这类游戏的做法：同一种声音准备几个变体随机挑 + 每次音高随机一点（不机械）；同类声音限制同时发声数，
// 短时间内响得越多每个越小声（密集时自动压低）；总线上一个压缩器把峰值压住；大声音（雷、黑洞）带一点混响显得远而不刺耳。
// 这里照这个思路：variant 随机变体 + detune、duck（最近 0.6 秒内同名声音越多音量越低）、压缩器、混响发送。
import { Save } from './save.js';
import { fxRand } from '../core/rng.js';
import { ELECTRIC_CLIPS, ELECTRIC_GAP, ELECTRIC_DUCK, ARC_AFTER, RUMBLE_GAP } from '../config/electric-clips.js';

const MIN_GAP = {
  hit: 0.06, kill: 0.045, explode: 0.1, freeze: 0.15, gem: 0.04, coin: 0.06,
  levelup: 0.3, pick: 0.05, boss: 1, victory: 1, defeat: 1, hurt: 0.2, reaction: 0.12, link: 1, open: 0.3,
  zap: 0.13, arc: 0.1, thunder: 0.12, sear: 0.19, whoosh: 0.25, quake: 0.1, icequake: 0.1, hole: 0.3, implode: 0.3, rock: 0.12,
};
// 密集时压低：最近 DUCK_WINDOW 秒内同名声音每多响一次，音量 ×1/(1 + k·n)
const DUCK_WINDOW = 0.6;
const DUCK = { zap: 0.35, arc: 0.5, thunder: 0.45, sear: 0.4, hit: 0.25, kill: 0.2, quake: 0.3, icequake: 0.3, whoosh: 0.4, rock: 0.4 };

const rnd = (a, b) => a + fxRand() * (b - a);

class SoundFx {
  constructor() {
    this.ctx = null;
    this.last = {};
    this.recent = {};
    this.holds = {};
    this.v = 1;
    this.noiseBuf = null;
    // 测试用（T-037 战斗反馈回放，tools/test/check-impact.mjs）：正式运行两个都是 null，不影响发声。
    //   trace：数组时每次 play 记一条 { name, r: 'play' | 'gap'（同名最短间隔内被限流）| 'off'（静音 / 未解锁）, t, v }
    //   clock：函数时限流和压低按它给的时间（秒）算，回放手动推进逻辑时用游戏时间；换时钟前清空 last / recent
    this.trace = null;
    this.clock = null;
    // 电音色：D 见 config/electric-clips.js，old = 旧合成音，只给试听页（tools/audio/electric.html）对比用。
    // 不读本机存的选择：音色已由负责人选定，以前在试听页点过「旧版」的手机会一直停在旧声音上（12-23）
    this.elec = 'D';
    this.elecBufs = {};
    this.elecRaw = {};
    try {
      const unlock = () => this.unlock();
      for (const list of Object.values(ELECTRIC_CLIPS[this.elec])) for (const [f] of list) this.clipBytes(f).catch(() => {}); // 一进游戏就先下载，开打时已经就绪
      window.addEventListener('pointerdown', unlock, { passive: true });
      window.addEventListener('touchstart', unlock, { passive: true });
      document.addEventListener('visibilitychange', () => {
        if (!this.ctx) return;
        if (document.hidden) this.ctx.suspend(); else this.ctx.resume();
      });
    } catch (e) { /* 非浏览器 */ }
  }

  get on() {
    return Save.data.sfx !== false;
  }

  set on(v) {
    Save.data.sfx = !!v;
    Save.markDirty();
  }

  unlock() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        const c = (this.ctx = new AC());
        // 总线：master → 压缩器 → 输出；混响发送 reverb → master
        this.comp = c.createDynamicsCompressor();
        this.comp.threshold.value = -16;
        this.comp.knee.value = 10;
        this.comp.ratio.value = 4;
        this.comp.attack.value = 0.003;
        this.comp.release.value = 0.25;
        this.comp.connect(c.destination);
        this.master = c.createGain();
        this.master.gain.value = 0.6;
        this.master.connect(this.comp);
        const n = c.sampleRate;
        this.noiseBuf = c.createBuffer(1, n * 2, n);
        const d = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = fxRand() * 2 - 1;
        // 褐噪声（低频更多，雷声的隆隆、风的底噪用）
        this.brownBuf = c.createBuffer(1, n * 2, n);
        const b = this.brownBuf.getChannelData(0);
        let last = 0;
        for (let i = 0; i < b.length; i++) {
          last = (last + 0.02 * (fxRand() * 2 - 1)) / 1.02;
          b[i] = last * 3.5;
        }
        // 混响：1.6 秒衰减的立体声噪声脉冲
        const len = Math.floor(n * 1.6);
        const ir = c.createBuffer(2, len, n);
        for (let ch = 0; ch < 2; ch++) {
          const x = ir.getChannelData(ch);
          for (let i = 0; i < len; i++) x[i] = (fxRand() * 2 - 1) * Math.pow(1 - i / len, 2.6);
        }
        this.reverb = c.createConvolver();
        this.reverb.buffer = ir;
        const wet = c.createGain();
        wet.gain.value = 0.5;
        this.reverb.connect(wet).connect(this.master);
        this.loadElectric();
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
    } catch (e) { /* 忽略 */ }
  }

  // 输出：直出 master，rev > 0 时同时按比例送混响
  out(node, rev) {
    node.connect(this.master);
    if (rev > 0) {
      const s = this.ctx.createGain();
      s.gain.value = rev;
      node.connect(s).connect(this.reverb);
    }
  }

  // 一个音：freq → to（滑音），type 波形，dur 秒，vol 音量，delay 延后；lp：再过一个低通
  tone(freq, dur, { type = 'sine', vol = 0.3, to = null, delay = 0, attack = 0.005, lp = 0, rev = 0 } = {}) {
    const c = this.ctx;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * this.v), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let src = o;
    if (lp) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = lp;
      src = o.connect(f);
    }
    src.connect(g);
    this.out(g, rev);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  // 噪声（爆炸 / 雷声 / 撞击 / 风）：filter 低通 / 高通 / 带通，freq → to；
  // sweep: [[秒, 频率], ...] 多点扫频（风的呼啸）；attack > 0 时先渐强（倒放感的吸入声）；brown：用褐噪声
  noise(dur, { vol = 0.3, filter = 'lowpass', freq = 1200, to = null, delay = 0, q = 0.7, attack = 0, sweep = null, brown = false, rev = 0, rate = 0 } = {}) {
    const c = this.ctx;
    const t = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = brown ? this.brownBuf : this.noiseBuf;
    src.loop = true;
    src.playbackRate.value = rate || 0.8 + fxRand() * 0.4;
    const f = c.createBiquadFilter();
    f.type = filter;
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (sweep) for (const [at, fr] of sweep) f.frequency.exponentialRampToValueAtTime(Math.max(30, fr), t + at);
    else if (to) f.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + dur);
    const g = c.createGain();
    const v = Math.max(0.0002, vol * this.v);
    if (attack > 0) {
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(v, t + attack);
    } else {
      g.gain.setValueAtTime(v, t);
    }
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g);
    this.out(g, rev);
    src.start(t, fxRand() * 1.2);
    src.stop(t + dur + 0.02);
  }

  // 下载一个录音文件；网络不好时隔 1、2、4、8、16 秒重试，还不行才放弃
  clipBytes(f) {
    return this.elecRaw[f] || (this.elecRaw[f] = (async () => {
      for (let i = 0; ; i++) {
        try {
          const r = await fetch(new URL(`../../assets/sfx/${f}`, import.meta.url));
          if (!r.ok) throw new Error(`${f} ${r.status}`);
          return await r.arrayBuffer();
        } catch (e) {
          if (i >= 5) { delete this.elecRaw[f]; throw e; }
          await new Promise((ok) => setTimeout(ok, 1000 * 2 ** i));
        }
      }
    })());
  }

  // 电音色素材：解锁声音后解码当前这一套（约 0.5 MB），没好之前用旧合成音
  async loadElectric(style = this.elec) {
    const set = ELECTRIC_CLIPS[style], c = this.ctx;
    if (!set || !c || this.elecBufs[style]) return;
    const bufs = (this.elecBufs[style] = {});
    await Promise.all(Object.entries(set).map(async ([kind, list]) => {
      try {
        const got = await Promise.all(list.map(async ([f, vol]) => {
          return { buf: await c.decodeAudioData((await this.clipBytes(f)).slice(0)), vol };
        }));
        bufs[kind] = got;
      } catch (e) { /* 加载失败：这一种继续用旧合成音 */ }
    }));
  }

  // 播一段录音：变体随机挑、音高随机一点。返回 false = 没有素材，用旧合成音
  electric(kind) {
    const list = this.elecBufs[this.elec] && this.elecBufs[this.elec][kind];
    if (!list) return false;
    const c = this.ctx, src = c.createBufferSource(), g = c.createGain(), { buf, vol } = list[(fxRand() * list.length) | 0];
    src.buffer = buf;
    src.playbackRate.value = rnd(0.94, 1.07);
    g.gain.value = vol * this.v;
    src.connect(g);
    this.out(g, 0);
    src.start();
    return true;
  }

  // 噼啪：count 个极短的带通噪声脉冲随机散布在 span 秒内（电火花 / 碎石 / 冰裂）
  crackle(count, span, { vol = 0.1, freq = [2500, 6000], q = 2, len = [0.008, 0.025], delay = 0, rev = 0 } = {}) {
    for (let i = 0; i < count; i++) {
      this.noise(rnd(len[0], len[1]), { vol: vol * rnd(0.5, 1), filter: 'bandpass', freq: rnd(freq[0], freq[1]), q, delay: delay + fxRand() * span, rev });
    }
  }

  play(name, arg) {
    const tr = this.trace;
    if (!this.on || !this.ctx || this.ctx.state !== 'running') {
      if (tr) tr.push({ name, r: 'off' });
      return;
    }
    const now = this.ctx.currentTime;
    const t = this.clock ? this.clock() : now; // 限流用的时间（平时就是音频时钟）
    // 电：一次出手只响一声完整的劈裂，连锁的后续弹跳和劈裂余响里的小火花不再叠上去（叠多了就是一片噪声）
    const el = this.elec !== 'old' && ELECTRIC_GAP[name];
    const masked = el && name === 'arc' && t - Math.max(this.last.zap ?? -9, this.last.thunder ?? -9) < ARC_AFTER;
    if (masked || t - (this.last[name] ?? -9) < (el || (MIN_GAP[name] ?? 0.05))) {
      if (tr) tr.push({ name, r: 'gap', t });
      return;
    }
    this.last[name] = t;
    // 密集压低：最近 DUCK_WINDOW 秒内同名响过几次
    const r = (this.recent[name] || (this.recent[name] = []));
    while (r.length && t - r[0] > DUCK_WINDOW) r.shift();
    this.v = 1 / (1 + ((el ? ELECTRIC_DUCK[name] : DUCK[name]) ?? 0) * r.length);
    r.push(t);
    if (tr) tr.push({ name, r: 'play', t, v: +this.v.toFixed(3) });
    try {
      this.voice(name, arg, now);
    } catch (e) { /* 忽略 */ }
  }

  /**
   * @module M06
   * @feature ES-AUDIO-03.a
   * @owner Codex
   * @status REVIEW
   * @contract 电弧、落雷、持续火焰与灼烧命中只消费表现事件，共用音量、静音和限频。
   * @depends combat.hit / combat.kill / Flame.update / Sound.hold
   * @verify tools/test/check-claims.mjs，Chrome 实测连锁、烈焰、暂停和静音
   * @evidence 本地 Web Audio 渲染与战斗回归
   * @completed pending
   */
  voice(name, arg, now) {
    switch (name) {
      case 'hit': this.tone(rnd(480, 620), 0.05, { type: 'triangle', vol: 0.045, to: 260 }); break;
      case 'kill': this.noise(0.09, { vol: 0.12, filter: 'bandpass', freq: 1400, to: 400, q: 1.2 }); this.tone(300, 0.08, { type: 'sine', vol: 0.07, to: 120 }); break;
      case 'explode': this.noise(0.45, { vol: 0.35, filter: 'lowpass', freq: 1800, to: 120 }); this.tone(90, 0.35, { type: 'sine', vol: 0.25, to: 40 }); break;
      case 'freeze': this.tone(1800, 0.25, { type: 'sine', vol: 0.06, to: 2600 }); this.tone(2400, 0.2, { type: 'triangle', vol: 0.04, to: 3200, delay: 0.04 }); break;
      case 'gem': this.tone(900 + fxRand() * 300, 0.06, { type: 'sine', vol: 0.05, to: 1500 }); break;
      case 'coin': this.tone(1320, 0.08, { type: 'square', vol: 0.04 }); this.tone(1760, 0.12, { type: 'square', vol: 0.04, delay: 0.06 }); break;
      case 'levelup': [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.22, { type: 'triangle', vol: 0.12, delay: i * 0.07 })); break;
      case 'pick': this.tone(700, 0.06, { type: 'triangle', vol: 0.1, to: 1000 }); break;
      case 'open': this.tone(440, 0.12, { type: 'sine', vol: 0.08, to: 660 }); break;
      case 'boss': this.tone(110, 0.9, { type: 'sawtooth', vol: 0.12, to: 82, attack: 0.08 }); this.tone(55, 1.1, { type: 'sine', vol: 0.2, attack: 0.1 }); break;
      case 'hurt': this.noise(0.12, { vol: 0.2, filter: 'lowpass', freq: 700, to: 200 }); this.tone(180, 0.12, { type: 'square', vol: 0.06, to: 90 }); break;
      case 'reaction': this.tone(660, 0.1, { type: 'triangle', vol: 0.06, to: 990 }); break;
      case 'link': [587, 740, 880].forEach((f, i) => this.tone(f, 0.26, { type: 'triangle', vol: 0.05, delay: i * 0.05 })); break; // 元素连锁接上（ES-LINK-01）
      case 'victory': [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.4, { type: 'triangle', vol: 0.14, delay: i * 0.12 })); break;
      case 'defeat': [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.45, { type: 'sine', vol: 0.14, delay: i * 0.16 })); break;

      // ---- 电 ----
      // 连锁：击穿、断续复燃、低中频冲击。避开下滑的单音。
      case 'zap': {
        if (this.electric('zap')) break;
        const gap = rnd(0.018, 0.031);
        this.noise(0.105, { vol: 0.31, freq: 5200, to: 850, rev: 0.12 });
        // 断续电流拖尾：不扫音高，末端再跳一次火花。
        const hz = rnd(127, 158);
        this.tone(hz, 0.29, { type: 'sawtooth', vol: 0.093, lp: 3200, delay: 0.018, attack: 0.026 });
        this.noise(0.21, { vol: 0.145, filter: 'bandpass', freq: 2900, q: 0.8, delay: gap * 4, attack: 0.012 });
        this.noise(0.29, { vol: 0.48, freq: 760, to: 180, delay: 0.006, rev: 0.18 });
        for (let i = 1; i <= 4; i++) {
          this.noise(rnd(0.028, 0.065), { vol: 0.27 / Math.sqrt(i), filter: 'bandpass',
            freq: rnd(1050, 3600), q: 0.85, delay: gap * i + rnd(0, 0.009) });
        }
        break;
      }
      // arc：反应 / 感电的小电弧，很轻
      case 'arc': if (this.electric('arc')) break; this.crackle(3, 0.045, { vol: 0.12, freq: [1500, 4200], q: 1, len: [0.025, 0.05] }); break;
      case 'sear':
        this.noise(0.34, { vol: 0.067, filter: 'bandpass', freq: 2150, q: 0.55, attack: 0.012 });
        this.crackle(3, 0.18, { vol: 0.15, freq: [700, 2900], q: 0.8, len: [0.025, 0.07] });
        break;
      // thunder：天雷 / 雷暴的落雷——一声脆响 + 隆隆的雷声（混响）；0.45 秒内只有第一道带隆隆声，后面的只有脆响（多了不吵）
      case 'thunder': {
        const v = (fxRand() * 3) | 0;
        const big = arg !== 'small';
        const full = now - (this.fullAt ?? -9) > RUMBLE_GAP;
        if (this.electric(full ? 'thunder' : 'zap')) { if (full) this.fullAt = now; break; } // 录音自带余雷
        {
          this.noise(0.15, { vol: 0.42, freq: 4900 + v * 350, to: 480, rev: 0.35 });
          this.noise(0.37, { vol: 0.56, freq: 1050, to: 160, delay: 0.034, rev: 0.4 });
          this.crackle(5, 0.08, { vol: 0.16, freq: [1800, 5200], q: 2, rev: 0.3 });
        }
        if (big && now - (this.rumbleAt ?? -9) > 0.45) {
          this.rumbleAt = now;
          const len = [1.0, 1.3, 0.85][v];
          this.noise(len, { vol: 0.34, filter: 'lowpass', freq: 900, to: 90, delay: 0.02, brown: true, rev: 0.6 });
          this.noise(len * 1.1, { vol: 0.2, filter: 'lowpass', freq: 260, attack: 0.18, delay: 0.1 + v * 0.05, brown: true, rev: 0.6 }); // 滚过去的余雷
          this.noise(0.72, { vol: 0.48, freq: 410, to: 105, attack: 0.065, delay: 0.085, rev: 0.5 });
        }
        break;
      }

      // ---- 风 ----
      // whoosh：风的呼啸（旋风放出 / 龙卷风刷出）：高 Q 带通扫过噪声 → 有音高的"呜——"，再叠一层更高的哨音
      case 'whoosh': {
        const p = rnd(0.85, 1.2);
        this.noise(0.95, { vol: 0.22, filter: 'bandpass', q: 7, freq: 380 * p, attack: 0.28, sweep: [[0.35, 1300 * p], [0.95, 520 * p]], rev: 0.25 });
        this.noise(0.8, { vol: 0.08, filter: 'bandpass', q: 14, freq: 900 * p, attack: 0.3, sweep: [[0.4, 2600 * p], [0.8, 1100 * p]], delay: 0.05 });
        this.noise(0.7, { vol: 0.1, filter: 'lowpass', freq: 500, attack: 0.2, brown: true });
        break;
      }

      // ---- 土 ----
      // quake：震地（第 arg 段，越外圈越低沉、越小声）：低频闷响 + 隆隆的土层 + 碎石噼啪
      case 'quake': {
        const i = arg || 0;
        const k = Math.pow(0.8, i);
        this.tone(rnd(78, 92) * (1 - i * 0.08), 0.38, { type: 'sine', vol: 0.36 * k, to: 34 });
        this.tone(rnd(140, 170), 0.12, { type: 'triangle', vol: 0.12 * k, to: 60 });
        this.noise(0.55, { vol: 0.32 * k, filter: 'lowpass', freq: 520, to: 60, brown: true, rev: 0.2 });
        this.crackle(7, 0.3, { vol: 0.07 * k, freq: [900, 2400], q: 1.5, len: [0.015, 0.05], delay: 0.03 });
        break;
      }
      // rock：碎石冲击（陨石 / 磐石射线的岩爆 / 崩裂），比震地短
      case 'rock':
        this.tone(rnd(90, 110), 0.25, { type: 'sine', vol: 0.26, to: 40 });
        this.noise(0.3, { vol: 0.22, filter: 'lowpass', freq: 900, to: 120, brown: true });
        this.crackle(5, 0.18, { vol: 0.07, freq: [1000, 2600], q: 1.5, len: [0.015, 0.04], delay: 0.02 });
        break;
      // icequake：冻土 · 玄冰阵的冰震——冰晶叮当（带混响）+ 冰裂脆响 + 一阵寒风 + 很轻的低频
      case 'icequake': {
        const i = arg || 0;
        const k = Math.pow(0.82, i);
        const base = [1975, 2349, 2637, 2960][(fxRand() * 4) | 0];
        [1, 1.5, 2.24].forEach((m, j) => this.tone(base * m, 0.9 - j * 0.2, { type: 'sine', vol: (0.07 - j * 0.015) * k, delay: j * 0.03, rev: 0.6 }));
        for (let j = 0; j < 4; j++) this.tone(rnd(3000, 5200), 0.22, { type: 'triangle', vol: 0.035 * k, delay: 0.05 + fxRand() * 0.3, rev: 0.5 });
        this.noise(0.07, { vol: 0.2 * k, filter: 'highpass', freq: 3200, q: 0.8 });
        this.crackle(6, 0.16, { vol: 0.09 * k, freq: [2200, 6000], q: 3, delay: 0.01 });
        this.noise(0.7, { vol: 0.07 * k, filter: 'bandpass', q: 3, freq: 700, attack: 0.15, sweep: [[0.3, 2400], [0.7, 1200]] });
        this.tone(72, 0.3, { type: 'sine', vol: 0.18 * k, to: 38 });
        break;
      }

      // ---- 暗 ----
      // hole：黑洞展开——低频"嗡"地一沉 + 吸进去的倒放噪声
      case 'hole':
        this.tone(170, 0.75, { type: 'sine', vol: 0.3, to: 36, rev: 0.4 });
        this.tone(85, 0.6, { type: 'sawtooth', vol: 0.06, to: 30, lp: 400 });
        this.noise(0.5, { vol: 0.18, filter: 'lowpass', freq: 2400, to: 200, q: 2, rev: 0.4 });
        break;
      // implode：黑洞坍缩——先吸气般渐强，再一声深沉的闷响
      case 'implode':
        this.noise(0.38, { vol: 0.22, filter: 'lowpass', freq: 250, sweep: [[0.36, 3000]], attack: 0.34, q: 3 });
        this.tone(95, 0.7, { type: 'sine', vol: 0.36, to: 28, delay: 0.34, rev: 0.5 });
        this.noise(0.5, { vol: 0.24, filter: 'lowpass', freq: 700, to: 60, delay: 0.34, brown: true, rev: 0.5 });
        break;
      default: break;
    }
  }

  // ---- 持续音 ----
  makeHold(name) {
    const c = this.ctx;
    const g = c.createGain();
    g.gain.value = 0;
    const lfo = (hz, depth, param) => {
      const o = c.createOscillator();
      const d = c.createGain();
      o.frequency.value = hz;
      d.gain.value = depth;
      o.connect(d).connect(param);
      o.start();
    };
    const loopNoise = (buf) => {
      const s = c.createBufferSource();
      s.buffer = buf;
      s.loop = true;
      s.start(0, fxRand());
      return s;
    };
    const filt = (type, freq, q) => {
      const f = c.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      return f;
    };
    let vol;
    if (name === 'flame') {
      // 同一条火流共用一个声床。随机爆炭预烘进循环，避免按敌人创建持续音源。
      vol = 0.26;
      const body = filt('lowpass', 620, 0.55);
      lfo(1.17, 125, body.frequency);
      lfo(3.71, 80, body.frequency);
      loopNoise(this.noiseBuf).connect(body).connect(g);
      const coal = c.createBuffer(1, c.sampleRate * 4, c.sampleRate);
      const a = coal.getChannelData(0);
      for (let t = 0.02; t < 3.92; t += rnd(0.012, 0.135)) {
        const start = Math.floor(t * c.sampleRate);
        const len = Math.floor(rnd(0.006, 0.05) * c.sampleRate);
        const amp = rnd(0.12, 0.85);
        for (let j = 0; j < len; j++) a[start + j] += rnd(-amp, amp) * (1 - j / len) ** 4;
      }
      loopNoise(coal).connect(filt('lowpass', 4200, 0.5)).connect(g);
      this.out(g, 0);
      return { gain: g, vol, last: -9 };
    } else if (name === 'rain') {
      // 雨：高频沙沙 + 低频雨幕
      vol = 0.16;
      loopNoise(this.noiseBuf).connect(filt('highpass', 1800, 0.5)).connect(filt('lowpass', 7500, 0.5)).connect(g);
      const low = c.createGain();
      low.gain.value = 0.9;
      loopNoise(this.brownBuf).connect(filt('lowpass', 700, 0.5)).connect(low).connect(g);
    } else if (name === 'howl') {
      // 暴风的呼啸：两层带通，中心频率被慢 LFO 推来推去（风声忽高忽低）
      vol = 0.2;
      const f1 = filt('bandpass', 650, 5);
      lfo(0.17, 320, f1.frequency);
      loopNoise(this.noiseBuf).connect(f1).connect(g);
      const f2 = filt('bandpass', 1500, 11);
      lfo(0.23, 600, f2.frequency);
      const g2 = c.createGain();
      g2.gain.value = 0.45;
      loopNoise(this.noiseBuf).connect(f2).connect(g2).connect(g);
      const amp = c.createGain();
      amp.gain.value = 0.75;
      lfo(0.31, 0.25, amp.gain);
      g.connect(amp);
      this.out(amp, 0.3);
      return { gain: g, vol, last: -9 };
    } else if (name === 'vortex') {
      // 黑洞：低沉的旋转嗡鸣（两路略微失谐的锯齿波 + 被 LFO 扫动的低通）+ 被吸进去的气流
      vol = 0.13;
      const lp = filt('lowpass', 240, 6);
      lfo(1.6, 120, lp.frequency);
      for (const hz of [52, 54.5]) {
        const o = c.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = hz;
        o.connect(lp);
        o.start();
      }
      lp.connect(g);
      const air = filt('bandpass', 420, 4);
      lfo(1.6, 200, air.frequency);
      const ag = c.createGain();
      ag.gain.value = 0.8;
      loopNoise(this.noiseBuf).connect(air).connect(ag).connect(g);
    } else {
      return null;
    }
    this.out(g, 0.25);
    return { gain: g, vol, last: -9 };
  }

  // 每帧调用：保持 name 持续音在 level（0～1）；停止调用后约 0.3 秒淡出
  hold(name, level = 1) {
    if (!this.on || !this.ctx || this.ctx.state !== 'running') return;
    try {
      let h = this.holds[name];
      if (h === undefined) h = this.holds[name] = this.makeHold(name);
      if (!h) return;
      const now = this.ctx.currentTime;
      if (now - h.last < 0.05 && Math.abs(level - h.level) < 0.05) return;
      h.last = now;
      h.level = level;
      const g = h.gain.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.setTargetAtTime(h.vol * level, now, 0.08);
      g.setTargetAtTime(0, now + 0.25, 0.12);
    } catch (e) { /* 忽略 */ }
  }
}

export const Sound = new SoundFx();
