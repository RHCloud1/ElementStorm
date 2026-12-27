// 另外六种风暴的画面（灰盒）。写法和 storm-art.js 的 FIELD_ART 一样：fn(P 画笔, A 风暴, a 这一场, k 淡入淡出 0～1)，只画不改判定。
// 关掉颜色也分得出：火 = 一道道宽带子，水 = 圆水洼和一道横着推的浪，风 = 满屏同一个方向的长线，土 = 一串尖石头，毒 = 冒泡的圆斑，光 = 从天上直直落下的柱子。
/**
 * @module M06
 * @feature ES-STORM-05
 * @owner Claude（主要开发者，直接推 main；正式原画待 Codex）
 * @status REVIEW
 * @contract 只读这一场的状态，不取逻辑随机；圈多大就画多大（水洼、毒源、岩脊的边 = 判定的边）；都画在地面层或加亮层，不盖敌方子弹
 * @depends M06/fx-pen, M06/storm-fields2
 * @verify tools/test/check-storm-six.mjs
 * @evidence pending
 * @completed pending
 */
import { Settings } from './settings.js';
import { prand, frac } from './fx-pen.js';

const { sin, cos, PI, min, max, hypot, floor, ceil } = Math;
const TAU = PI * 2;
const cl = (x) => max(0, min(1, x));
const CARRY = { burn: '#ff9a4a', poison: '#b6ff5c', wet: '#8fc4ff', chill: '#d5f4ff' };
const some = (n) => ceil(n * (Settings.fxMul > 0.8 ? 1 : 0.55));

export const FIELD_ART2 = {
  // 宽带子 = 正在烧的几道；刚换的先描两条边，再烧起来，火舌顺着带子往前跑
  fire(P, A, a, k) {
    const s = a.s, c = a.cfg, v = A.gs.cameras.main.worldView, ux = cos(s.ang), uy = sin(s.ang);
    const q = [[v.x, v.y], [v.right, v.y], [v.x, v.bottom], [v.right, v.bottom]].map(([x, y]) => x * ux + y * uy);
    const mid = v.centerY * ux - v.centerX * uy, L = hypot(v.width, v.height) / 2 + 60; // 带子方向 = (-uy, ux)
    const at = (d, o) => [ux * d - uy * (mid + o), uy * d + ux * (mid + o)];
    const hot = cl((s.t - s.hot) / 0.25), gone = cl((s.turn - s.t) / 0.3);
    for (let i = floor(min(...q) / c.w); i <= floor(max(...q) / c.w); i++) {
      if (!a.def.lit(a, i)) continue;
      const d = (i + 0.5) * c.w, [x1, y1] = at(d, -L), [x2, y2] = at(d, L);
      P.floor().line(x1, y1, x2, y2, c.w, '#ff5a1c', (0.08 + 0.2 * hot * gone) * k);
      for (const e of [0, 1]) { const [p1, p2] = at((i + e) * c.w, -L), [p3, p4] = at((i + e) * c.w, L); P.line(p1, p2, p3, p4, 3, '#ffb45e', (0.35 + 0.35 * (1 - hot)) * k); }
      if (hot <= 0) continue;
      P.add();
      for (let j = 0, m = some(9); j < m; j++) {
        const o = (frac(s.t * 0.22 + j / m + prand(i * 7 + j)) * 2 - 1) * L, off = (prand(i * 31 + j * 5) - 0.5) * c.w * 0.72, h = (34 + 30 * prand(j + i)) * (0.75 + 0.25 * sin(s.t * 13 + j * 2)) * hot * gone;
        const [x, y] = at(d + off, o), sway = 7 * sin(s.t * 9 + j);
        P.poly([[x - 12, y + 6], [x - 5 + sway, y - h * 0.55], [x + sway, y - h], [x + 7 + sway * 0.5, y - h * 0.5], [x + 12, y + 6]], '#ff7a26', 0.55 * k);
        P.poly([[x - 5, y + 5], [x + sway * 0.6, y - h * 0.6], [x + 6, y + 5]], '#ffe08a', 0.7 * k);
      }
    }
  },

  // 圆水洼之间有细水线连着；浪是一道横着往前推的弧，碰到水洼的那一下所有水洼一起亮
  water(P, A, a, k) {
    const s = a.s, c = a.cfg, lit = s.linkAt === undefined ? 0 : cl(1 - (s.t - s.linkAt) / 0.5);
    P.floor();
    s.pools.forEach((o, i) => {
      const f = cl((s.t - o.at) / 0.4) * k, n = s.pools[(i + 1) % s.pools.length];
      P.ball(o.x, o.y, c.R * f, '#1f5fd6', 0.24 * f).glow(o.x, o.y, c.R * 1.05, '#3a86ff', (0.3 + 0.5 * lit) * f);
      for (let j = 0; j < 2; j++) { const u = frac(s.t * 0.5 + j / 2 + prand(i)); P.ring(o.x, o.y, c.R * u, 2.5, '#cfe2ff', 0.5 * (1 - u) * f); }
      P.ring(o.x, o.y, c.R, 3, '#9cc6ff', (0.6 + 0.4 * lit) * f);
      if (n !== o) P.ribbon((q) => [o.x + (n.x - o.x) * q + 8 * sin(q * 14 + s.t * 5), o.y + (n.y - o.y) * q + 8 * cos(q * 12 + s.t * 5)], 5 + 9 * lit, '#7fb4ff', (0.28 + 0.6 * lit) * f, 14);
    });
    const w = s.wave;
    if (!w) return;
    const ux = cos(w.a), uy = sin(w.a), f = cl(w.d / 90) * cl((950 - w.d) / 200) * k;
    const front = (back) => (q) => { const o = (q - 0.5) * 1100, b = w.d - back - 70 * (2 * q - 1) ** 2 + 9 * sin(q * 26 + s.t * 11); return [w.x + ux * b - uy * o, w.y + uy * b + ux * o]; };
    P.floor().ribbon(front(46), 84, '#2f7bff', 0.34 * f, 30);
    P.add().ribbon(front(18), 30, '#6fb0ff', 0.6 * f, 30).ribbon(front(0), 9, '#f2f8ff', 0.95 * f, 30);
    for (let j = 0, m = some(16); j < m; j++) { const [x, y] = front(-10 - 26 * prand(j + floor(s.t * 12)))((j + 0.5) / m); P.star(x, y, 9, '#ffffff', 0.7 * f); }
  },

  // 满屏同一个方向的长线，夹着三排箭头；带过去的状态画一道弧
  wind(P, A, a, k) {
    const s = a.s, v = A.gs.cameras.main.worldView, dir = s.dir, W = v.width + 320;
    P.add();
    for (let j = 0, m = some(26); j < m; j++) {
      const u = frac(s.t * (0.55 + 0.5 * prand(j)) + prand(j + 40)), y0 = v.y + frac(prand(j + 9) + floor(s.t * 0.4 + prand(j)) * 0.37) * v.height, len = 110 + 130 * prand(j + 3);
      const x0 = dir > 0 ? v.x - 160 + W * u : v.right + 160 - W * u;
      P.ribbon((q) => [x0 - dir * len * q, y0 + 9 * sin(q * 5 + s.t * 3 + j)], 4 + 3 * prand(j + 5), '#c9ffe6', 0.42 * sin(PI * u) * k, 9);
    }
    for (let r = 0; r < 3; r++) for (let j = 0; j < 3; j++) { // 箭头：一眼看出往哪边吹
      const u = frac(s.t * 0.45 + j / 3 + r * 0.17), x = dir > 0 ? v.x + v.width * u : v.right - v.width * u, y = v.y + v.height * (0.26 + 0.24 * r);
      P.line(x - dir * 16, y - 15, x, y, 5, '#8ff0c4', 0.4 * sin(PI * u) * k).line(x - dir * 16, y + 15, x, y, 5, '#8ff0c4', 0.4 * sin(PI * u) * k);
    }
    for (const l of s.links) {
      const f = 1 - (s.t - l.at) / 0.5;
      P.ribbon((q) => [l.x1 + (l.x2 - l.x1) * q, l.y1 + (l.y2 - l.y1) * q - 26 * sin(PI * q)], 8, CARRY[l.kind], 0.85 * f * k, 10);
    }
  },

  // 先裂一条缝，再一段段冒尖石头，最后沉下去
  earth(P, A, a, k) {
    const s = a.s, c = a.cfg;
    for (const r of s.ridges) {
      const age = s.t - r.at, ux = cos(r.a), uy = sin(r.a), len = 60 + (c.seg[a.lv] - 1) * c.step + c.R, g = cl(age / c.warn), out = cl((2.5 - age) / 0.6) * k;
      const at = (d, o) => [r.x + ux * d - uy * o, r.y + uy * d + ux * o];
      P.floor().ribbon((q) => at(30 + (len - 30) * g * q, 10 * sin(q * 23)), 13, '#2a1a0c', 0.7 * out, 18).ribbon((q) => at(30 + (len - 30) * g * q, 10 * sin(q * 23)), 4, '#ffcf87', 0.75 * out, 18);
      for (let n = 0; n < r.n; n++) {
        const b = age - c.warn - n * c.gap, up = cl(b / 0.1) * cl((2 - b) / 0.8), [x, y] = at(60 + n * c.step, 0);
        if (b < 0.3) P.floor().ring(x, y, c.R * cl(b / 0.12), 5, '#ffe2b0', 0.8 * (1 - b / 0.3) * k);
        P.floor().glow(x, y, c.R, '#a06a2c', 0.4 * up * k);
        P.normal();
        for (let j = 0; j < 5; j++) {
          const w = (j / 5) * TAU + n, d = j ? c.R * 0.52 : 0, px = x + d * cos(w), py = y + d * sin(w) * 0.8, h = (j ? 36 + 18 * prand(n * 5 + j) : 74) * up, b2 = j ? 13 : 20, t = 7 * cos(w);
          P.poly([[px - b2, py + 5], [px + t, py - h], [px + b2, py + 5]], '#6f4d2c', 0.95 * k);
          P.poly([[px, py + 5], [px + t, py - h], [px + b2, py + 5]], '#c79a63', 0.95 * k);
        }
      }
    }
  },

  // 毒斑：边上一圈，里面冒泡，往上飘两缕烟；快没了就淡下去
  poison(P, A, a, k) {
    const s = a.s, c = a.cfg;
    s.pools.forEach((o, i) => {
      const f = cl((s.t - o.at) / 0.35) * cl(o.life / 1.2) * k, id = floor(Math.abs(o.x * 3 + o.y * 7)) % 997;
      P.floor().ball(o.x, o.y, c.R * f, '#2f6b12', 0.38 * f).glow(o.x, o.y, c.R * 1.1, '#6bd62a', 0.42 * f).ring(o.x, o.y, c.R, 3, '#b6ff5c', 0.7 * f);
      for (let j = 0; j < 5; j++) {
        const u = frac(s.t * (0.7 + 0.4 * prand(id + j)) + prand(id + j * 3)), w = prand(id + j * 7) * TAU, d = c.R * 0.75 * prand(id + j * 11);
        P.ring(o.x + d * cos(w), o.y + d * sin(w), 4 + 11 * u, 2.5, '#dcff9a', 0.8 * (1 - u) * f);
      }
      P.add();
      for (let j = 0; j < some(2); j++) { const u = frac(s.t * 0.35 + j / 2 + prand(id + i)); P.glow(o.x + 26 * sin(u * 5 + j * 3 + id), o.y - 90 * u, 30 + 26 * u, '#8fe03a', 0.4 * sin(PI * u) * f); }
    });
  },

  // 从屏幕顶上直直落下的光柱，越照越亮；脚下一圈准星
  light(P, A, a, k) {
    const s = a.s, c = a.cfg, top = A.gs.cameras.main.worldView.y - 60;
    for (const b of s.beams) {
      if (!b.e) continue;
      const g = cl(b.hold / c.rampT), f = cl(b.hold / 0.15) * k, w = 16 + 26 * g, r = max(26, b.e.radius * 1.5);
      P.floor().glow(b.x, b.y, r * 2.6, '#ffd35a', (0.4 + 0.35 * g) * f).ring(b.x, b.y, r, 3, '#fff3c4', 0.9 * f);
      for (let j = 0; j < 4; j++) { const q = s.t * 1.6 + (j * PI) / 2; P.line(b.x + cos(q) * (r + 4), b.y + sin(q) * (r + 4), b.x + cos(q) * (r + 16), b.y + sin(q) * (r + 16), 4, '#fff3c4', 0.95 * f); }
      P.add().line(b.x, top, b.x, b.y, w * 1.9, '#ffb938', 0.16 * f).line(b.x, top, b.x, b.y, w, '#ffe08a', (0.24 + 0.2 * g) * f).line(b.x, top, b.x, b.y, w * 0.3, '#ffffff', (0.55 + 0.35 * g) * f);
      for (let j = 0; j < 3; j++) { const u = frac(s.t * 1.8 + j / 3); P.star(b.x + (prand(j + b.serial) - 0.5) * w, top + (b.y - top) * u, 8, '#ffffff', 0.8 * f * sin(PI * u)); }
    }
  },
};
