// 音效（用户 12-12：细化音效）：全部用 WebAudio 现场合成（振荡器 + 噪声 + 滤波），不需要音频文件，APK 体积不变。
// Sound.play(name)：每种音效有最短间隔（同一帧几十只怪同时死只响一下），总音量和开关存在 Save.data.sfx。
// 手机浏览器 / WebView 要在第一次触摸后才能出声：第一次 pointerdown / touchstart 时创建并 resume AudioContext。
import { Save } from './save.js';

const MIN_GAP = {
  hit: 0.05, kill: 0.045, explode: 0.1, thunder: 0.07, freeze: 0.15, gem: 0.04, coin: 0.06,
  levelup: 0.3, pick: 0.05, boss: 1, victory: 1, defeat: 1, hurt: 0.2, reaction: 0.12, open: 0.3,
};

class SoundFx {
  constructor() {
    this.ctx = null;
    this.last = {};
    this.noiseBuf = null;
    try {
      const unlock = () => this.unlock();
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
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.55;
        this.master.connect(this.ctx.destination);
        const n = this.ctx.sampleRate;
        this.noiseBuf = this.ctx.createBuffer(1, n, n);
        const d = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
    } catch (e) { /* 忽略 */ }
  }

  // 一个音：freq → toFreq（滑音），type 波形，dur 秒，vol 音量，delay 延后
  tone(freq, dur, { type = 'sine', vol = 0.3, to = null, delay = 0, attack = 0.005 } = {}) {
    const c = this.ctx;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  // 噪声（爆炸 / 雷声 / 撞击）：filter 低通 / 高通 / 带通，freq → toFreq
  noise(dur, { vol = 0.3, filter = 'lowpass', freq = 1200, to = null, delay = 0, q = 0.7 } = {}) {
    const c = this.ctx;
    const t = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter();
    f.type = filter;
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (to) f.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  play(name) {
    if (!this.on || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (now - (this.last[name] || -9) < (MIN_GAP[name] ?? 0.05)) return;
    this.last[name] = now;
    try {
      switch (name) {
        case 'hit': this.tone(520 + Math.random() * 120, 0.05, { type: 'triangle', vol: 0.05, to: 260 }); break;
        case 'kill': this.noise(0.09, { vol: 0.12, filter: 'bandpass', freq: 1400, to: 400, q: 1.2 }); this.tone(300, 0.08, { type: 'sine', vol: 0.07, to: 120 }); break;
        case 'explode': this.noise(0.45, { vol: 0.35, filter: 'lowpass', freq: 1800, to: 120 }); this.tone(90, 0.35, { type: 'sine', vol: 0.25, to: 40 }); break;
        case 'thunder': this.noise(0.22, { vol: 0.22, filter: 'highpass', freq: 2500, to: 900 }); this.noise(0.4, { vol: 0.12, filter: 'lowpass', freq: 600, to: 120, delay: 0.03 }); break;
        case 'freeze': this.tone(1800, 0.25, { type: 'sine', vol: 0.06, to: 2600 }); this.tone(2400, 0.2, { type: 'triangle', vol: 0.04, to: 3200, delay: 0.04 }); break;
        case 'gem': this.tone(900 + Math.random() * 300, 0.06, { type: 'sine', vol: 0.05, to: 1500 }); break;
        case 'coin': this.tone(1320, 0.08, { type: 'square', vol: 0.04 }); this.tone(1760, 0.12, { type: 'square', vol: 0.04, delay: 0.06 }); break;
        case 'levelup': [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.22, { type: 'triangle', vol: 0.12, delay: i * 0.07 })); break;
        case 'pick': this.tone(700, 0.06, { type: 'triangle', vol: 0.1, to: 1000 }); break;
        case 'open': this.tone(440, 0.12, { type: 'sine', vol: 0.08, to: 660 }); break;
        case 'boss': this.tone(110, 0.9, { type: 'sawtooth', vol: 0.12, to: 82, attack: 0.08 }); this.tone(55, 1.1, { type: 'sine', vol: 0.2, attack: 0.1 }); break;
        case 'hurt': this.noise(0.12, { vol: 0.2, filter: 'lowpass', freq: 700, to: 200 }); this.tone(180, 0.12, { type: 'square', vol: 0.06, to: 90 }); break;
        case 'reaction': this.tone(660, 0.1, { type: 'triangle', vol: 0.06, to: 990 }); break;
        case 'victory': [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.4, { type: 'triangle', vol: 0.14, delay: i * 0.12 })); break;
        case 'defeat': [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.45, { type: 'sine', vol: 0.14, delay: i * 0.16 })); break;
        default: break;
      }
    } catch (e) { /* 忽略 */ }
  }
}

export const Sound = new SoundFx();
