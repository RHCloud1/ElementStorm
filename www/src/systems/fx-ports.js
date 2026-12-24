// Codex 试映特效移植（2026-12-15，负责人：「把特效做进去，已经做了的特效都同步」）。
// 来源（逐段对照）：
//   水  叠浪浪沿 / 水滴 / 破滴水花 ← tools/fusion-lab/surge/view.js（wave / drop / paint）
//   冰  普通与专精共用冰阵 frostSeal、专精冷雾 ← tools/evolution/preview.js（frostSeal、revise i=4）+ docs/art/element-review-06.md
//   暗  按等级成长的黑洞 gravity、专精「凝聚」← preview.js（gravity、revise i=1、disk4）+ element-review-06.md
//   风  专精风带扩张 ← preview.js（enhance i=6）
//   土  专精岩甲六片 ← preview.js（revise i=7 磐心）
//   毒  专精酸泡侵蚀 ← preview.js（enhance i=8）
// 画法：systems/fx-pen.js（和试映同名的 ribbon / glow / arc / star …）。数量按特效档位（Settings.fxMul）缩减，低档只留主轮廓。
// 只读技能 / 敌人状态，不改判定、不取逻辑随机数。
/**
 * @module M06
 * @feature ES-VFX-10
 * @owner Claude（主要开发者，直接推 main；美术设计 Codex）
 * @status REVIEW
 * @contract 只画、不改判定；低特效档减少装饰数量但保留主轮廓；融合技能不走这里（保留各自演出）
 * @depends M06/ElementArt, systems/fx-pen.js
 * @verify tools/test/check-water.mjs（画面不报错）、tools/test/check-spec.mjs
 * @evidence pending
 * @completed pending
 */
import { DEPTH } from '../config/game.js';
import { Pen, prand, frac } from './fx-pen.js';

const { sin, cos, PI, min, max, hypot } = Math;
const T = PI * 2;
const cl = (x) => max(0, min(1, x));

const SNOW_ALPHA = 0.42; // 极寒奇点黑洞前的雪花：半透明，看得见后面的黑洞（负责人 12-23）

export class FxPorts {
  constructor(art) {
    this.art = art;
    this.pen = new Pen(art);
  }

  // ---------------- 水 · 潮汐环叠浪（fusion-lab surge）----------------
  water(w, game) {
    const P = this.pen.begin(DEPTH.projectile + 1.8);
    const q = this.art.q;
    const time = w.time || 0;
    const T0 = w.def.expandTime;
    w.pool.forEachActive((s) => {
      if (s.cone) return; // 水攻扇形波保留原画法
      s.setVisible(false);
      const u = cl(s.t / T0);
      const r = s.maxR * (1 - (1 - u) ** 2);
      const n = s.seq || 1;
      const f = cl((1 - u) * 3) * cl(u * 9);
      if (f <= 0.01 || r < 6) return;
      const aqua = n === 4 ? '#66ffe7' : n === 3 ? '#5cefff' : '#47baff';
      P.save().translate(s.x, s.y);
      P.glow(0, 0, r + 20, aqua, 0.08 * f);
      const segs = q > 0.8 ? 8 : 6;
      const foam = q > 0.8 ? n * 3 : q > 0.5 ? n : 0;
      for (let j = 0; j < segs; j++) {
        const phase = (j * T) / segs + n * 0.48 + u * 0.38;
        const pt = (k, h = 0) => {
          const a = phase + k * 0.91;
          const d = r + h + 3 * sin(10 * a + u * 8) + 2 * sin(21 * a - u * 5) + n * 1.3 * sin(6 * a + (s.round || 0) + u * 4);
          return [d * cos(a), d * sin(a)];
        };
        P.ribbon((k) => pt(k, -9), 26 + 7 * n, aqua, 0.25 * f, 16);
        P.ribbon((k) => pt(k, -3), 6 + n * 3, aqua, 0.74 * f, 16);
        P.ribbon((k) => pt(k), 2 + n, '#e3ffff', f, 16);
        for (let m = 0; m < foam; m++) {
          const seed = j * 33 + m + 3, qq = prand(seed), h = prand(seed + 9) * 29 - 20;
          P.ribbon((k) => pt(qq * 0.74 + 0.24 * k, h - sin(k * PI) * 7), 1 + qq * 4, '#d9ffff', 0.8 * f, 8);
          const [x, y] = pt(qq, 9 + u * prand(seed + 3) * (17 + n * 10));
          P.ball(x, y, 1 + qq * 3, '#bdffff', f);
        }
        if (n >= 3) {
          const a = phase + 0.47;
          P.ribbon((k) => { const d = r - 8 - k * 23 + sin(k * 5) * n * 4, b = a + 0.45 * k; return [d * cos(b), d * sin(b)]; }, n * 2, '#acffff', f * 0.92, 12);
        }
      }
      P.restore();
    });
    // 破滴 / 叠浪命中的水花
    for (const h of w.surgeFx || []) {
      const age = time - h.at, f = cl(1 - age / 0.52);
      if (!f) continue;
      const boom = h.boom;
      P.glow(h.x, h.y, boom ? 76 : 38, boom ? '#37fdda' : '#29aaff', f * 0.7);
      const cnt = q > 0.5 ? (boom ? 18 : 7) : (boom ? 8 : 3);
      for (let j = 0; j < cnt; j++) {
        const angle = j * 2.4, d = (1 - f * f) * (24 + prand(j) * 35) * (boom ? 1.55 : 1);
        const x = h.x + d * cos(angle), y = h.y + d * sin(angle) + age * age * 140 - age * (boom ? 220 : 85);
        P.ribbon((k) => [x - k * d * 0.26 * cos(angle), y - k * d * 0.27 * sin(angle) + k * 10], boom ? 6 : 4, '#92ffff', f, 7);
        P.ball(x, y, 1 + prand(j + 1) * 4, '#edffff', f);
      }
    }
    // 头顶水滴（单浪首中 / 多浪未末浪）
    P.normal();
    const now = game.run.time;
    for (const e of game.enemies.list) {
      if (e.dead || !(e.surgeMark > time) || e.surgeSer !== e.serial) continue;
      const fade = cl((e.surgeMark - time) * 6);
      this.drop(P, e.x, e.y - 36 + 3 * sin(now * 6 + e.x), 9, fade);
    }
  }

  drop(P, x, y, r, f) {
    P.save().translate(x, y).scale(r, r);
    P.add().glow(0, 0, 2.5, '#29cbff', f * 0.75);
    P.normal();
    const pts = [];
    // 原稿两段贝塞尔水滴，近似成折线
    const bez = (p0, p1, p2, p3) => { for (let i = 0; i <= 6; i++) { const t = i / 6, a = (1 - t) ** 3, b = 3 * (1 - t) ** 2 * t, c = 3 * (1 - t) * t * t, d = t ** 3; pts.push([a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]]); } };
    bez([0, -1.7], [-0.62, -0.6], [-1, 0.05], [-0.87, 0.43]);
    bez([-0.87, 0.43], [-0.5, 1.6], [1.3, 1], [0.87, -0.14]);
    P.poly(pts, '#168bf2', f);
    P.ball(-0.32, 0.06, 0.21, '#ffffff', f);
    P.restore().add();
  }

  // ---------------- 冰 · 普通与专精共用冰阵（element-review-06 / frostSeal）----------------
  ice(w, p) {
    const art = this.art;
    const r = w.stats.orbit * w.area * w.mod('orbitMul', 1);
    const t = w.time || 0;
    const age = t - (w.lastImpact ?? -99);
    const P = this.pen.begin(DEPTH.shadow + 0.6);
    P.floor().save().translate(p.x, p.y);
    this.frostSeal(P, r, t, age);
    P.restore();
    if (!w.spec) return;
    // 专精：外围冷雾（删除上飘雪点和全屏降雪），冰晶亮心
    P.begin(DEPTH.shadow + 0.65).floor();
    const mist = art.q > 0.8 ? 40 : art.q > 0.5 ? 18 : 0;
    for (let j = 0; j < mist; j++) {
      const u = frac(t * 0.39 + prand(j)), a = j * 2.4 + 0.3 * t;
      const rr = (53 + u * 151) * (r / 125) + sin(2 * t + a) * 9;
      P.glow(p.x + rr * cos(a), p.y + rr * sin(a), 25 + u * 39, '#79c5ff', sin(PI * u) * 0.14);
    }
    P.begin(DEPTH.projectile + 1.8);
    for (const s of w.shards) {
      if (!s.visible) continue;
      P.glow(s.x, s.y, 24, '#379fff', 0.43);
      P.star(s.x, s.y, 9, '#e9ffff', 0.73);
    }
  }

  frostSeal(P, r, t, age) {
    const f = age < 0 ? 0 : cl(1 - age / 0.65) ** 2;
    const alpha = 0.29 + 0.026 * sin(t * 2.3) + f * 0.69;
    const blue = '#9ddfff', white = '#ddfbff';
    P.save().rotate(t * 0.095).scale(r / 125, r / 125);
    P.glow(0, 0, 144, '#52bcff', 0.08 + f * 0.34);
    P.ring(0, 0, 125, 1.75, blue, alpha * 1.14);
    P.ring(0, 0, 112, 1.35, blue, alpha);
    P.ring(0, 0, 62, 1.45, blue, alpha * 0.9);
    const ticks = this.art.q > 0.5 ? 48 : 24;
    for (let j = 0; j < ticks; j++) {
      P.rotate(T / ticks);
      if (j % 4 === 0) P.poly([[0, 113], [3, 119], [0, 124], [-3, 119]], white, alpha);
      else P.line(0, 114, 0, j % 2 ? 118 : 121, 1.6, blue, alpha * 0.89);
    }
    for (let j = 0; j < 6; j++) {
      P.rotate(PI / 3);
      P.line(0, -111, 96.1, 55.5, 1.8, blue, alpha * 0.91);
      P.line(0, -26, 0, -83, 1.9, white, alpha * 1.2);
      for (const side of [-1, 1]) {
        P.line(0, -39, side * 15, -51, 1.7, white, alpha);
        P.line(0, -62, side * 10, -71, 1.5, white, alpha);
      }
      P.poly([[0, -97], [-4, -83], [0, -76], [4, -83]], blue, alpha * 1.25);
      if (f > 0.01) P.star(0, -111, 13 * f, white, f);
    }
    if (f > 0.01) P.ring(0, 0, 122 + 64 * (1 - f), 2.6, blue, f * 0.8);
    P.restore();
  }

  // ---------------- 暗 · 按等级成长 / 专精「凝聚」----------------
  /**
   * @module M06
   * @feature ES-VFX-23
   * @owner Codex
   * @status REVIEW
   * @contract 仅改暗、暗冰、风守绘制。后盘 → 实心黑核 → 前侧亮弧。保留其他融合贴图。
   * @depends ElementArt.rear, Pen.rear, ActiveSkills.galeT
   * @verify Chrome 实机场景飞行、展开、暗冰、破阵与天雷对照
   * @evidence D23
   * @completed pending
   */
  seed(P, s, t, ice, q) {
    const r = max(10, s.r * 0.28);
    const ink = ice ? '#50bcff' : '#aa39ff', hot = ice ? '#affaff' : '#ff90da';
    P.save().translate(s.x, s.y).rotate(Math.atan2(s.dirY, s.dirX)).rear();
    P.glow(0, 0, r * 2.5, ink, 0.67);
    for (let j = 0; j < (q > 0.5 ? 6 : 3); j++) {
      const a = j * 2.4 + t * 7;
      P.ribbon(u => [-u * r * (1.6 + prand(j) * 1.8), r * (0.84 - u * 0.47) * sin(a - u * 3)],
        r * (j ? 0.18 : 0.66), j % 2 ? hot : ink, 0.46, 12);
    }
    P.rotate(-0.46).normal().ball(0, 0, r * 0.83, '#06000e').add();
    P.arc(0, 0, r * 0.84, t * 6, 5.5, 1.9, hot, 0.96);
    P.arc(0, 0, r * 1.34, 0, PI, 2.3, ink, 0.97, 0.38);
    P.arc(0, 0, r * 1.26, 0.14, 2.54, 1.1, hot, 0.88, 0.38);
    P.restore();
  }

  dark(w) {
    const t = w.time || 0;
    const q = this.art.q;
    w.pool.forEachActive((s) => {
      const P = this.pen.begin(DEPTH.projectile + 1.2).rear();
      for (const part of s.parts) part.setVisible(false);
      if (s.flying) return this.seed(P, s, t, false, q);
      // 留一层低亮度旋涡做底，低等级也看得见旋转。旧白环和叠亮的内旋涡不再穿透黑芯。
      s.swirl.setVisible(true).setAlpha(w.spec ? 0.38 : 0.45);
      const r = s.halo.displayWidth / 2.6;
      P.save().translate(s.x, s.y).rotate(-0.42);
      if (w.spec) this.condense(P, r, t, q);
      else this.gravity(P, r, t, w.level, q);
      P.restore();
    });
  }

  gravity(P, r, t, n, q) {
    if (n > 1) {
      const cnt = q > 0.5 ? n * 4 : n * 2;
      for (let i = 0; i < cnt; i++) {
        const a = i * 2.4 - t * (2.3 + prand(i) * 1.6);
        P.ribbon((u) => { const m = a + u * 2.8, d = r * (0.32 + 0.7 * u); return [d * cos(m), d * sin(m) * 0.84]; }, r * 0.046, '#cb36fc', 0.09 + n * 0.026, 18);
      }
    }
    if (n >= 3) this.disk4(P, r * (n === 3 ? 0.85 : 1), t, false, q);
    P.glow(0, 0, r * 1.18, '#c04aff', 0.45 + n * 0.06);
    P.normal().ball(0, 0, r * 0.35, '#090011').add();
    P.ring(0, 0, r * 0.35, 2, '#ff81ed', 0.58 + n * 0.08);
    if (n >= 3) this.disk4(P, r * (n === 3 ? 0.85 : 1), t, true, q);
  }

  condense(P, r, t, q) {
    const ribbons = q > 0.8 ? 28 : q > 0.5 ? 14 : 6;
    for (let j = 0; j < ribbons; j++) {
      const a = j * 2.4 - t * (2.3 + prand(j) * 1.6), b = prand(j + 5), h = r * (0.72 + 0.47 * b);
      P.ribbon((u) => { const m = a + u * 2.8, d = h * (0.29 + 0.71 * u); return [d * cos(m), d * sin(m) * (0.76 + 0.12 * b)]; },
        ((j % 4 ? 4 : 14) * r) / 140, j % 3 ? '#9e32eb' : '#ff33ae', 0.12 + 0.09 * b, 18);
    }
    const dust = q > 0.8 ? 48 : q > 0.5 ? 20 : 0;
    for (let j = 0; j < dust; j++) {
      const u = frac(prand(j) * 4 - t * 0.56), a = 2.4 * j + 4 * u, d = r * (0.36 + u * 0.83);
      P.arc(0, 0, d, a, 0.022 + prand(j) * 0.12, 1 + prand(j + 11) * 2, '#ef86ff', 0.8, 0.82, 6);
    }
    this.disk4(P, r, t, false, q);
    P.glow(0, 0, r * 1.13, '#ed46c8', 0.85);
    P.normal().ball(0, 0, r * 0.34, '#08000d').add();
    for (let j = 0; j < 6; j++) P.arc(0, 0, r * 0.345, t * 3 + j * 1.047, 1.94, 2.3, '#ff87dc', 1, 1, 10);
    this.disk4(P, r, t, true, q);
  }

  // 前后分层，连续尖尾丝带避免粗线段拼成方块。低档仍保留两侧主轮廓。
  disk4(P, r, t, front, q, ice = false) {
    if (r < 2) return;
    if (front) P.add();
    else P.rear();
    const start = front ? 0 : PI;
    const sy = ice ? 0.315 : 0.249;
    const color = ice ? '#398aff' : '#b126ea';
    const warm = ice ? '#5fd6ff' : '#ff4595';
    const hot = ice ? '#d4fbff' : '#ffd0b1';
    const a = front ? (ice ? 0.73 : 1) : 0.21;
    for (let i = 0; i < 3; i++) {
      const d = r * (0.91 - i * 0.022);
      P.arc(0, 0, d, start, PI, r * [0.23, 0.118, 0.045][i], [color, warm, hot][i], a * [0.23, 0.47, 0.84][i], sy, 32);
    }
    const count = q > 0.8 ? 13 : q > 0.5 ? 7 : 3;
    for (let i = 0; i < count; i++) {
      const d = r * (0.71 + prand(i + 5) * 0.38);
      const phase = t * (3.8 + prand(i) * 1.7) + i * 2.4;
      const len = 0.55 + prand(i + 1) * 1.46;
      const pos = (phase % T) - len;
      for (const x of [pos, pos + T]) {
        const lo = max(start, x), hi = min(start + PI, x + len);
        if (hi - lo > 0.025) P.arc(0, 0, d, lo, hi - lo, max(1.1, r * (0.011 + 0.023 * prand(i + 9))),
          i % 3 ? warm : hot, a * 0.72, sy, 14);
      }
    }
  }

  gale(active, p) {
    const a = active.cfg?.act;
    if (!a) return;
    const t = a.dur - active.galeT, R = a.radius * p.stats.areaMul;
    const k = cl(t / 0.13) * cl(active.galeT / 0.29);
    const P = this.pen.begin(DEPTH.projectile + 1.2).save().translate(p.x, p.y);
    for (let j = 0; j < (this.art.q > 0.5 ? 12 : 6); j++) {
      const h = (j % 6) * T / 6 + (j < 6 ? -t * 6 : 0.5 - t * 7.7);
      const r = R * (0.72 + 0.28 * prand(j)) * (0.75 + 0.25 * cl(t / 0.17));
      const path = u => {
        const d = r * (0.76 + u * 0.26), b = h + u * (1.1 + prand(j));
        return [d * cos(b), d * sin(b) - 9 * sin(u * PI)];
      };
      P.ribbon(path, j % 2 ? 14 : 24, '#22d9b5', k * 0.21, 18);
      P.ribbon(path, j % 3 ? 2.3 : 5.2, '#a2ffed', k * 0.85, 18);
      const [x, y] = path(0.9);
      P.arc(0, 0, hypot(x, y), Math.atan2(y, x), 0.105, 4, '#d1ff89', k, 1, 6);
    }
    P.restore();
  }

  side(w) {
    const s = w.sideFx;
    if (!s) return;
    const k = (w.time - s.t) / 0.36;
    if (k >= 1) return;
    const P = this.pen.begin(DEPTH.projectile + 1.2).save().translate(s.x, s.y).rotate(s.angle);
    for (const sign of [-1, 1]) for (let j = 0; j < 3; j++) {
      P.ribbon(u => [s.len * (2 * u - 1), sign * s.reach * (0.1 + k * 0.5 + 0.24 * sin(u * PI) + j * 0.075)],
        j ? 3 : 16, j ? '#abfff1' : '#35dfb3', (1 - k) * (j ? 0.84 : 0.3), 18);
    }
    P.restore();
  }

  // ---------------- 风 · 专精风带扩张 ----------------
  windSpec(w) {
    if (!w.spec) return;
    const t = w.time || 0;
    const q = this.art.q;
    const P = this.pen.begin(DEPTH.projectile + 1.8);
    w.pool.forEachActive((s) => {
      const h = cl((s.maxLife - s.life) * 1.6), alpha = cl(s.life * 4) * (s.dim ?? 1);
      const r = s.radius * (0.82 + h * 0.43);
      P.save().translate(s.x, s.y + 22);
      const bands = q > 0.8 ? 19 : q > 0.5 ? 9 : 4;
      for (let j = 0; j < bands; j++) {
        const a = t * 8 + j * 2.4, u = frac(j * 0.618 + t * 0.78);
        if (j % 3) P.add(); else P.rear(); // 宽的风带画在怪的下面，细的留在上面
        P.ribbon((k) => { const f = u + k * 0.28, v = a + k * 4.6, l = r * (0.19 + f * 0.91); return [l * cos(v) + r * 0.11 * sin(f * 9 + t * 4), -f * r * 1.76 + l * 0.28 * sin(v)]; },
          j % 3 ? 3 : 14, j % 2 ? '#97ffdc' : '#36ebc9', alpha * (1 - u * 0.73) * 0.8, 20);
      }
      P.add();
      const leaves = q > 0.5 ? 10 : 4;
      for (let j = 0; j < leaves; j++) {
        const a = t * 5 + j * 2.4, u = frac(t * 0.64 + j * 0.76);
        const X = r * (0.68 + u * 0.68) * cos(a), Y = -u * r * 2 + 20 * sin(a);
        P.ribbon((k) => [X + 16 * k, Y + 8 * sin(k * 3 + a)], 6, '#b4f78c', alpha, 8);
      }
      P.restore();
    });
  }

  // ---------------- 土 · 专精岩甲六片（受击显形，约 1 秒淡出）----------------
  earthSpec(w, p) {
    if (!w.spec || !w.plates) return;
    const h = cl(w.plateShow || 0);
    const n = min(6, (w.plateN || 0) * 2);
    if (h <= 0 || !n || !p.alive) return;
    const t = w.time || this.art.t;
    const P = this.pen.begin(DEPTH.projectile + 1.8);
    P.save().translate(p.x, p.y);
    const a0 = t * 0.39;
    for (let j = 0; j < n; j++) {
      const b = a0 + (j * T) / 6, r = 55 + 11 * h;
      P.save().rotate(b).translate(r, 0).scale(0.72, 0.72);
      P.add().glow(0, 0, 39, '#ff9511', h * 0.62);
      P.normal().poly([[-13, -25], [2, -35], [16, 0], [4, 31], [-14, 22], [-7, -2]], '#6b4231', h);
      P.poly([[2, -35], [16, 0], [-8, -5]], '#d08c45', h);
      P.line(2, -35, 16, 0, 2, '#ffdd85', h);
      P.line(16, 0, 4, 31, 1.5, '#ffb347', h);
      P.restore().add();
    }
    P.glow(0, 8, 55, '#ff931c', h * 0.73);
    if ((w.plateN || 0) >= 3) for (let j = 0; j < 9; j++) { // 第三层：金缝
      const a = j * 2.4, d = 30 + 28 * (1 - h);
      P.line(d * cos(a), d * sin(a), 1.21 * d * cos(a), 1.21 * d * sin(a), 2, '#ffc980', h);
    }
    P.restore();
  }

  // ---------------- 毒 · 专精酸泡侵蚀 ----------------
  poisonSpec(w, game) {
    if (!w.spec) return;
    const t = w.time || this.art.t;
    const q = this.art.q;
    const P = this.pen.begin(DEPTH.shadow + 0.9);
    const view = game.cameras.main.worldView;
    let j = 0, drawn = 0;
    const cap = q > 0.8 ? 40 : q > 0.5 ? 20 : 8;
    w.pool.forEachActive((s) => {
      if (drawn >= cap || !view.contains(s.x, s.y)) return;
      drawn++;
      const a = cl(s.life * 1.5) * cl((s.maxLife - s.life) * 3);
      const k = (s.uid || j++) % 997;
      const u = frac(prand(k) * 4 + t * 0.7);
      const r = (8 + prand(k + 2) * 19) * sin(u * PI) ** 0.62;
      const x = s.x + sin(k * 21) * 37 * 0.5, y = s.y + cos(k * 8) * 20 * 0.5 - u * 33;
      P.add().glow(x, y, r * 2 + 1, '#baff00', a * 0.24);
      if (q > 0.5) for (let n = 0; n < 2; n++) {
        const f = frac(t * 0.53 + prand(n + k)), sx = x + 13 * sin(6 * f + k);
        P.glow(sx, y - 64 * f, 16 + 24 * f, '#92dc12', 0.14 * a * (1 - f));
        P.arc(x, y + u * 33, 24 + f * 24, k + n * 3 + f, 1.8, 2, '#cfff20', 0.55 * a, 0.58, 12);
      }
      P.normal().ball(x, y, r, '#435912', a * 0.68).ball(x, y, r * 0.88, '#17211b', a * 0.75);
      P.add().arc(x, y, r, -2.9, 2.5, 2, '#f1ffb8', a, 1, 12).arc(x, y, r, 0.4, 2.5, 3, '#baff07', a, 1, 12);
      P.ball(x - r * 0.36, y - r * 0.44, r * 0.22, '#f6ffef', a);
      if (u > 0.83) for (let v = 0; v < 5; v++) P.ball(x + cos(v * 5) * (u - 0.83) * 105, y - 130 * (u - 0.83) * prand(v + k), 2, '#ceff2b', a * (1 - u) * 5);
    });
  }

  // ---------------- 水毒 · 蚀潮（fusion-lab tide/tide.js）----------------
  tide(w) {
    const t = w.time || 0;
    const q = this.art.q;
    const P = this.pen.begin(DEPTH.shadow + 0.9);
    const bubble = (x, y, r, f) => {
      P.add().glow(x, y, r * 2, '#caff26', f * 0.5);
      P.ball(x, y, r, '#cbff41', f).ball(x, y - r * 0.12, r * 0.83, '#36682a', f).ball(x - r * 0.28, y - r * 0.45, r * 0.24, '#ffffcf', f);
    };
    // 毒潭
    for (const p of w.tidePools || []) {
      const age = t - p.start;
      const f = cl(age * 7) * cl((3.85 - age) * 1.6) * (p.spent ? cl(1 - (t - p.spent) / 0.28) : 1);
      if (f <= 0.01) continue;
      const seed = p.a * 7 + p.id;
      P.save().translate(p.x, p.y).rotate(p.a + sin(seed)).scale(p.r / 46, p.r / 36);
      P.floor().glow(0, 0, 80, '#9be905', 0.43 * f);
      const fn = (k) => { const a = k * T, r = 39 + 7 * sin(a * 3 + seed) + 5 * cos(a * 5 + p.a) + 3 * sin(a * 9 - t * 2) + 2 * cos(a * 15 + t * 3); return [cos(a) * r, sin(a) * r]; };
      const pts = [];
      for (let n = 0; n < 40; n++) pts.push(fn(n / 40));
      P.normal().poly(pts, '#345506', 0.56 * f);
      P.floor().glow(-4, 8, 47, '#c1fa0a', 0.49 * f);
      const cnt = q > 0.5 ? 8 : 4;
      for (let j = 0; j < cnt; j++) {
        const qq = prand(seed + j);
        P.ribbon((k) => fn((k * 0.92 + j) / 8), 1 + 5 * qq, '#cfff39', f * 0.87, 12);
        const [x, y] = fn(qq), v = frac(age * 0.85 + prand(j + seed * 3));
        if (q > 0.5) bubble(x * 0.82 - v * 11, y * 0.82, 2 + 6 * sin(v * PI), f * sin(v * PI));
        P.floor();
      }
      P.restore();
    }
    // 水波浪头
    P.begin(DEPTH.projectile + 1.8);
    const dim = (w.tideJets || []).length ? 0.42 : 0.78;
    for (const wv of w.tideWaves || []) {
      const f = cl(wv.u * 9) * cl((1 - wv.u) * 3);
      const segs = q > 0.8 ? 9 : 6;
      for (let j = 0; j < segs; j++) {
        const a = (j * T) / segs + wv.id * 0.59 + wv.u * 0.38;
        const fn = (k, h = 0) => { const b = a + k * 0.79, d = wv.r + 5 * sin(9 * b + t * 5) + 3 * sin(19 * b - t * 7) + 2 * sin(31 * b + t * 2) + h; return [wv.x + cos(b) * d, wv.y + sin(b) * d]; };
        P.ribbon((k) => fn(k, -14), 42, '#00eccd', 0.24 * f * dim, 20);
        P.ribbon((k) => fn(k, -5), 17, '#0adeeb', 0.58 * f * dim, 20);
        P.ribbon((k) => fn(k), 5, '#eaffff', f * dim, 20);
        P.ribbon((k) => [wv.x + (wv.r - 21 - 25 * k) * cos(a + k * 0.6), wv.y + (wv.r - 21 - 25 * k) * sin(a + k * 0.6)], 6, '#51eedd', f * 0.46, 10);
      }
    }
    // 扇形毒浪
    for (const j of w.tideJets || []) {
      const u = j.u, f = cl(u * 10) * cl((1 - u) * 4), b = j.width, d = hypot(j.x - j.ox, j.y - j.oy);
      P.save().translate(j.x, j.y).rotate(j.a);
      const burst = cl(1 - u * 2.8);
      P.add().glow(-d, 0, 84, '#cfff1b', burst * 0.84).star(-d, 0, 50 * burst, '#eeff91', burst);
      const path = (k, h = 0) => { const y = (2 * k - 1) * b; return [h - 0.005 * y * y + 6 * sin(k * 13 + u * 9) + 4 * cos(k * 31 - u * 8), y]; };
      const streaks = q > 0.5 ? 12 : 5;
      for (let n = 0; n < streaks; n++) {
        const qq = prand(n + j.a), y = (qq * 2 - 1) * b, L = min(d, 65 + prand(n) * 125);
        P.ribbon((k) => [-0.005 * y * y - k * L, y * (1 - k * 0.86) + 9 * sin(k * 6 + n + u * 9) * sin(k * PI)], 5 + 15 * qq, n % 3 ? '#7dcc06' : '#00c89f', f * (0.24 + 0.27 * qq), 12);
      }
      P.glow(-12, 0, b * 0.96, '#98f512', f * 0.46);
      for (const [h, width, col, alpha] of [[-17, 47, '#589700', 0.61], [-8, 23, '#b4eb06', 0.79], [0, 7, '#edff9f', 0.96], [7, 3, '#73ffdb', 0.85]]) P.ribbon((k) => path(k, h), width, col, f * alpha, 24);
      const dots = q > 0.5 ? 16 : 6;
      for (let n = 0; n < dots; n++) {
        const qq = prand(n + 9 * j.a), v = frac(u * 2.4 + prand(n)), [x, y] = path(qq, 6 + v * 42);
        P.ball(x, y * (1 + 0.28 * v), 1 + 3 * qq, n % 3 ? '#dfff61' : '#ffffff', f * (1 - v));
      }
      P.restore();
    }
  }

  // ---------------- 暗冰 · 极寒奇点（fusion-lab darkice/absorb.js drawHole）----------------
  gem(P, x, y, h, a, k) {
    if (k <= 0.01 || h <= 0.5) return;
    P.save().translate(x, y).rotate(a);
    P.add().glow(0, 0, h * 1.9, '#439bff', k * 0.49);
    P.normal().poly([[0, -h], [-h * 0.39, 0], [0, h * 0.78], [h * 0.45, 0]], '#4487fb', k);
    P.poly([[0, -h], [-h * 0.39, 0], [0, h * 0.26]], '#c4fcff', k);
    P.poly([[0, -h], [0.45 * h, 0], [0, h * 0.27]], '#6698ff', k);
    P.poly([[0, h * 0.78], [0.45 * h, 0], [0, h * 0.25]], '#9478ff', k);
    P.add().line(0, -h, h * 0.45, 0, 1.6, '#91edff', k).line(0, -h, 0, h * 0.78, 1.3, '#c2edff', k);
    P.restore();
  }

  /**
   * 极寒奇点（负责人 12-24：「视觉效果稍微有点差」）。看得见的范围和判定对上：
   *   冰环 = 冻人、往里拖的边界（视界 × iceRing，正圆）：地面结霜 + 往里爬的裂纹 + 断开的冰边 + 一圈朝外的冰晶；
   *   冰环到黑球之间是往里卷的冰流；外面的吸积盘只表示还在受伤。
   * 被拖着的怪越往里越小（enemy-manager.sinkInto），进了黑球就盖住；坍缩的碎冰炸到冰环大小为止。
   */
  darkIce(w, game) {
    const t = w.time || 0;
    const q = this.art.q;
    const P = this.pen.begin(DEPTH.projectile + 1.2);
    w.pool.forEachActive((s) => {
      for (const part of s.parts) part.setVisible(false);
      if (s.flying) return this.seed(P, s, t, true, q);
      P.rear();
      const u = s.age, life = s.life + s.age;
      const k = cl(u / 0.35) * (1 - cl((u - (life - 0.4)) / 0.4) ** 2);
      const r = s.r * w.def.horizon * 0.88 * k;
      if (k <= 0) return;
      const ice = s.r * w.def.horizon * s.grip * k;
      const ball = r * 0.365;
      P.save().translate(s.x, s.y);
      P.glow(0, 0, r * 1.37, '#4932c6', 0.64);
      // 外圈吸积盘
      const bands = q > 0.8 ? 14 : q > 0.5 ? 8 : 4;
      for (let j = 0; j < bands; j++) {
        const a = t * (1.3 + prand(j) * 1.7) + j * 2.4;
        P.ribbon((qq) => { const m = a + qq * 3.5, d = r * (0.3 + qq * (0.5 + prand(j) * 0.4)); return [d * cos(m), 0.88 * d * sin(m)]; }, j % 3 ? 4 : 17, j % 2 ? '#4932fa' : '#3aafff', k * (j % 3 ? 0.35 : 0.17), 18);
      }
      P.save().rotate(-0.38);
      this.disk4(P, r, t, false, q, true);
      P.restore();
      // 结霜的地面：冰环以内
      P.rear();
      P.glow(0, 0, ice * 1.28, '#2f9bf0', 0.62 * k).glow(0, 0, ice * 0.95, '#707cff', 0.7 * k);
      const cracks = q > 0.8 ? 11 : q > 0.5 ? 7 : 4;
      const creep = cl(u / 0.9);
      for (let j = 0; j < cracks; j++) {
        const a = (j * T) / cracks + prand(j) * 0.4, a1 = a + (prand(j + 3) - 0.5) * 0.3, a2 = a1 + (prand(j + 7) - 0.5) * 0.45;
        const d0 = ice * 0.99, d1 = ice * (1 - 0.2 * creep), d2 = ice * (1 - 0.42 * creep);
        P.line(d0 * cos(a), d0 * sin(a), d1 * cos(a1), d1 * sin(a1), 2.6, '#a9ecff', 0.6 * k);
        P.line(d1 * cos(a1), d1 * sin(a1), d2 * cos(a2), d2 * sin(a2), 1.7, '#a9ecff', 0.5 * k);
        if (j % 2) P.line(d1 * cos(a1), d1 * sin(a1), ice * 0.8 * cos(a1 + 0.2), ice * 0.8 * sin(a1 + 0.2), 1.4, '#a9ecff', 0.42 * k * creep);
      }
      for (let j = 0; j < 6; j++) P.arc(0, 0, ice, (j * T) / 6 + u * 0.45, 0.94, 11, '#47b8ff', 0.5 * k, 1, 12);
      // 往里卷的冰流：从冰环卷进黑球
      P.add();
      const streams = q > 0.8 ? 16 : q > 0.5 ? 9 : 4;
      for (let j = 0; j < streams; j++) {
        const f = frac(prand(j + 3) + t * (0.75 + prand(j) * 0.4)), a = j * 2.4 + prand(j + 9);
        const at = (m) => { const e = m * m, d = ice * (1 - e) + ball * 0.9 * e, b = a + m * 2.1; return [d * cos(b), d * sin(b)]; };
        P.ribbon((qq) => at(f + (1 - f) * 0.3 * qq), j % 3 ? 3.4 : 7, j % 3 ? '#d8f8ff' : '#5cc4ff', k * sin(f * PI) * (j % 3 ? 0.85 : 0.5), 10);
      }
      // 黑球
      P.normal().ball(0, 0, ball, '#030321', 0.99).add();
      for (let j = 0; j < 6; j++) P.arc(0, 0, r * 0.369, t * 3 + j * 1.047, 1.84, 3, '#9bdaff', k, 1, 10);
      P.save().rotate(-0.38);
      this.disk4(P, r, t, true, q, true);
      P.restore();
      // 冰环的亮边和冰晶
      for (let j = 0; j < 6; j++) P.arc(0, 0, ice, (j * T) / 6 + u * 0.45 + 0.05, 0.82, 3, '#e4fbff', 0.9 * k, 1, 12);
      const gems = q > 0.8 ? 12 : q > 0.5 ? 9 : 6;
      for (let j = 0; j < gems; j++) {
        const a = (j * T) / gems + u * 0.45, big = j % 2 === 0, d = ice + (big ? 6 : 1) + 2 * sin(t * 3 + j);
        this.gem(P, d * cos(a), d * sin(a), k * (big ? 24 : 14), a + PI * 0.5, k);
      }
      const frost = cl((u - 1.02) / 0.86);
      const veil = frost * SNOW_ALPHA;
      if (frost > 0) {
        P.save().rotate(-u * 0.45);
        for (let j = 0; j < 6; j++) {
          P.rotate(PI / 3);
          const h = ball * 1.3 * frost;
          P.line(0, 0, 0, h, 3, '#7eeaff', veil);
          for (const side of [-1, 1]) for (const m of [0.3, 0.54, 0.72]) P.line(0, h * m, side * h * 0.14, h * (m + 0.17), 1.8, '#c8f8ff', veil);
        }
        P.restore();
        this.gem(P, 0, 0, 34 * k * (r / 159), u * 0.54, veil);
      }
      if (u > life - 0.4) { const z = cl((u - (life - 0.4)) * 3); P.glow(0, 0, 90, '#8dceff', z).star(0, 0, 90 * z, '#ffffff', z); }
      P.restore();
    });
    // 冻住、还没被拖进黑球的怪：身上带一颗冰晶
    for (const e of game.enemies.list) {
      if (e.dead || !(e.frozen > 0) || !(e.sinkT > 0) || e.sink < 0.6) continue;
      this.gem(P, e.x, e.y - 6, 15 * e.sink, 0.4, 0.84);
    }
    // 吸弹拖尾
    for (const b of w.frostTrails || []) {
      const dt = t - b.at;
      if (dt >= 0.48) continue;
      const X = b.x - b.cx, Y = b.y - b.cy, d = hypot(X, Y), start = Math.atan2(Y, X);
      const path = (uu) => { const pp = cl(uu), rr = d * (1 - pp ** 1.53), z = start + pp * pp * 2.3; return [b.cx + rr * cos(z), b.cy + rr * sin(z)]; };
      const f = dt / 0.48, [x, y] = path(f), kk = cl((1 - f) * 4);
      for (let n = 0; n < 9; n++) { const [a1, b1] = path(f - n * 0.025), [a2, b2] = path(f - (n + 1) * 0.025); P.line(a1, b1, a2, b2, 4 - n * 0.36, '#76efff', kk * (1 - n / 9)); }
      P.glow(x, y, 22, '#21caff', kk).ball(x, y, 6, '#b6ffff', kk).star(x, y, 11, '#d6fdff', kk);
      if (dt < 0.12) P.glow(b.x, b.y, 23, b.tint, cl(1 - dt / 0.12));
    }
    // 坍缩碎冰：炸到冰环大小为止（怪已经不往外弹了，别画得像冲击波）
    for (const fb of w.frostBursts || []) {
      const v = t - fb.at;
      if (v < 0 || v >= 1.1) continue;
      const a = cl(1 - v / 1), qq = 1 - Math.exp(-v * 6), R = fb.r;
      P.save().translate(fb.x, fb.y);
      P.glow(0, 0, R * 1.7, '#5faaff', 0.5 * cl(1 - v / 0.45)).star(0, 0, R * 1.2 * cl(1 - v / 0.34), '#ccffff');
      for (let n = 0; n < 7; n++) P.arc(0, 0, R * (0.55 + 0.45 * qq), (n * T) / 7 + t, 0.7, 4 * a, '#8ceaff', cl(1 - v / 0.5), 1, 12);
      const shards = q > 0.8 ? 26 : q > 0.5 ? 13 : 6;
      for (let j = 0; j < shards; j++) {
        const m = j * 2.4, d = R * (0.4 + prand(j) * 0.75) * qq, X = d * cos(m), Y = d * sin(m) + v * v * 54;
        P.line(X, Y, X * 0.7, Y * 0.7, 1.8, '#6fdfff', a * a);
        this.gem(P, X, Y, 5 + prand(j + 8) * 16, m + PI * 0.5 + v * (prand(j) * 4 - 2), a);
      }
      P.restore();
    }
  }
}
