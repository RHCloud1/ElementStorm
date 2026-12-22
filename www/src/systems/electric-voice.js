// 电元素音色（负责人 12-23：旧的连锁声像雨点打铁板）。旧做法 = 一串音高随机、时间随机的短噪声 → 听感就是雨点；
// 新做法参考 Farnell《Designing Sound》Practical 16：两路略失谐的锯齿波相减、削波得到电流嗡鸣，火花是快速下扫的短啾声，而且卡在电流周期上。
// 纯计算（不碰 AudioContext），返回一段波形；sound.js 解锁时预先算好几个变体，播放时只放缓冲，比现场搭一串节点省。
/**
 * @module M06
 * @feature ES-AUDIO-06
 * @owner Claude（主要开发者；音色等负责人试听选定）
 * @status REVIEW
 * @contract 纯函数；同样的随机源得到同样的波形；峰值 ≤ 1；首尾无爆音；style 'old' 不走这里（sound.js 保留旧写法）
 * @depends —
 * @verify tools/test/check-electric-audio.mjs
 * @evidence pending
 * @completed pending
 */
export const ELECTRIC_STYLES = {
  A: '电弧：一声短促击穿 + 滋滋的电流尾音',
  B: '电击枪：密而均匀的哒哒电击',
  C: '雷击：清脆炸响 + 低频冲击，尾音很短',
};
// len 秒；f0 电流频率；buzz 嗡鸣音量，tau 衰减，drop 每个周期断流的概率；spark 火花音量，every 每几个周期一颗；
// snap 开头击穿 [起始秒, 音量]；sub 低频冲击 [频率, 到, 音量, 秒]
const P = {
  A: {
    zap: { len: 0.3, f0: [112, 128], buzz: 0.85, tau: 0.11, drop: 0.12, spark: 0.35, every: 1, snap: [[0, 1]], sub: [150, 62, 0.5, 0.09] },
    arc: { len: 0.09, f0: [205, 245], buzz: 0.4, tau: 0.03, drop: 0.15, spark: 0.3, every: 4, snap: [[0, 0.8]], sub: null },
    thunder: { len: 0.42, f0: [92, 104], buzz: 0.6, tau: 0.13, drop: 0.25, spark: 0.5, every: 2, snap: [[0, 1], [0.017, 0.8], [0.043, 0.6]], sub: [120, 42, 0.9, 0.24] },
  },
  B: {
    zap: { len: 0.26, f0: [58, 66], buzz: 0.22, tau: 0.2, drop: 0, spark: 0.95, every: 1, snap: [[0, 0.9]], sub: null },
    arc: { len: 0.075, f0: [84, 96], buzz: 0.12, tau: 0.06, drop: 0, spark: 0.8, every: 1, snap: [[0, 0.7]], sub: null },
    thunder: { len: 0.4, f0: [46, 52], buzz: 0.35, tau: 0.25, drop: 0, spark: 1, every: 1, snap: [[0, 1], [0.011, 0.8]], sub: [110, 40, 0.8, 0.22] },
  },
  C: {
    zap: { len: 0.2, f0: [140, 160], buzz: 0.28, tau: 0.045, drop: 0.1, spark: 0.2, every: 5, snap: [[0, 1], [0.009, 0.85], [0.021, 0.5]], sub: [170, 55, 0.95, 0.13] },
    arc: { len: 0.06, f0: [240, 280], buzz: 0.2, tau: 0.02, drop: 0, spark: 0, every: 9, snap: [[0, 0.9]], sub: [240, 110, 0.35, 0.04] },
    thunder: { len: 0.36, f0: [100, 112], buzz: 0.3, tau: 0.07, drop: 0.1, spark: 0.25, every: 4, snap: [[0, 1], [0.012, 1], [0.031, 0.7]], sub: [130, 36, 1, 0.3] },
  },
};

// 播放音量：按离线渲染的响度对齐旧版（check-electric-audio.mjs），负责人试听后再调
export const ELECTRIC_VOL = {
  A: { zap: 0.27, arc: 0.11, thunder: 0.15 },
  B: { zap: 0.15, arc: 0.05, thunder: 0.15 },
  C: { zap: 0.18, arc: 0.11, thunder: 0.12 },
};

export function renderElectric(style, kind, sr, rand) {
  const p = P[style][kind];
  const n = Math.floor(p.len * sr);
  const out = new Float32Array(n);
  const f0 = p.f0[0] + (p.f0[1] - p.f0[0]) * rand();
  // 电流嗡鸣：两路失谐锯齿相减 → 不对称削波；每个周期单独决定亮 / 断；轻微梳状反馈给一点"线圈"味
  const comb = new Float32Array(Math.max(1, Math.round(sr / (f0 * 6))));
  let a = rand(), b = rand() * 0.3, g = 1, gs = 0, ci = 0, lp = 0, hp = 0, prev = 0;
  for (let i = 0; i < n; i++) {
    a += (f0 * 1.004) / sr;
    b += (f0 * 0.996) / sr;
    if (a >= 1) { a -= 1; g = rand() < p.drop ? 0.12 : 0.65 + 0.35 * rand(); }
    if (b >= 1) b -= 1;
    gs += (g - gs) * 0.02;
    const s = Math.max(-0.5, Math.min(0.9, (a + b - 1) * 3));
    const y = s + 0.22 * comb[ci];
    comb[ci] = y;
    ci = (ci + 1) % comb.length;
    lp += (y - lp) * 0.42;
    hp = 0.96 * (hp + lp - prev); // 去掉闷的低频，手机小喇叭也放得出来
    prev = lp;
    out[i] = hp * gs * p.buzz * Math.exp(-i / (p.tau * sr)) * Math.min(1, i / (0.002 * sr));
  }
  // 火花 / 击穿：从高频极快扫到低频的短啾声
  const chirp = (at, f1, f2, dur, vol) => {
    const i0 = Math.floor(at * sr), m = Math.floor(dur * sr);
    let ph = 0;
    for (let j = 0; j < m && i0 + j < n; j++) {
      const u = j / m;
      ph += (f2 + (f1 - f2) * Math.exp(-7 * u)) / sr;
      out[i0 + j] += Math.sin(ph * 2 * Math.PI) * vol * (1 - u) ** 2 * Math.min(1, j / 12);
    }
  };
  for (const [at, v] of p.snap) chirp(at, 7200 + rand() * 1200, 260, 0.014, v);
  const sf = 5200 + rand() * 900; // 同一声里的火花是同一个触点：音高固定、卡着周期
  for (let k = p.every; k / f0 < p.len * 0.85; k += p.every) chirp(k / f0, sf, 700, 0.006, p.spark * Math.exp(-k / f0 / (p.tau * 1.6)));
  if (p.sub) {
    const [f1, f2, v, d] = p.sub, m = Math.min(n, Math.floor(d * sr));
    let ph = 0;
    for (let i = 0; i < m; i++) { const u = i / m; ph += (f1 * (f2 / f1) ** u) / sr; out[i] += Math.sin(ph * 2 * Math.PI) * v * (1 - u) ** 1.5 * Math.min(1, i / 40); }
  }
  let peak = 0;
  for (let i = 0; i < n; i++) { out[i] = Math.tanh(out[i] * 1.2) * Math.min(1, (n - 1 - i) / (0.01 * sr)); peak = Math.max(peak, Math.abs(out[i])); }
  for (let i = 0; i < n; i++) out[i] /= peak || 1;
  return out;
}
