// 元素风暴的画面（灰盒，T-111～115）：风眼、屏外指引、屏幕边缘的颜色、电冰暗三种风暴的地面 / 空中效果（另外六种在 storm-art2.js）。只画，不改判定。
// 正式原画的接口：FIELD_ART[元素] 换掉一个函数就行，风眼换 eye()；尺寸和锚点见 docs/art/storm-graybox.md。
/**
 * @module M06
 * @feature ES-STORM-03
 * @owner Claude（主要开发者，直接推 main；正式原画待 Codex）
 * @status REVIEW
 * @contract 只读 Storm 的状态；不取逻辑随机；关掉颜色也分得出三种（电 = 落点和连线，冰 = 地上的霜线，暗 = 一轮黑日）；边缘的颜色不盖敌方子弹和预警
 * @depends M06/fx-pen, M06/fx-ports.condense, M12/EventPointer
 * @verify tools/test/check-storm.mjs
 * @evidence pending
 * @completed pending
 */
import { STORM } from '../config/storm.js';
import { DEPTH, FONT, GAME_WIDTH, GAME_HEIGHT } from '../config/game.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { Settings } from './settings.js';
import { EventPointer } from './event-art/pointer.js';
import { DRAW_DEPTH } from './main-actives.js';
import { prand, frac } from './fx-pen.js';
import { FIELD_ART2 } from './storm-art2.js';

const { sin, cos, PI, min, max, hypot, floor } = Math;
const TAU = PI * 2;
const cl = (x) => max(0, min(1, x));
const info = (el) => ELEMENTS[el] || MAIN_ELEMENTS[el];

const FIELD_ART = {
  ...FIELD_ART2, // 另外六种（storm-art2.js）
  // 落点留一圈焦痕和星芒，击点之间的电网慢慢暗下去；屏幕外圈的细丝指向刚劈过的地方
  thunder(P, A, a, k) {
    const s = a.s;
    P.floor();
    for (const h of s.hits) {
      const f = 1 - (s.t - h.at) / 0.7;
      P.glow(h.x, h.y, a.cfg.R * 1.2, '#7a5cff', 0.5 * f * k).ring(h.x, h.y, a.cfg.R * (1.05 - 0.2 * f), 3, '#c9b8ff', 0.8 * f * k);
      P.star(h.x, h.y, 34 * f, '#f4f0ff', 0.9 * f * k);
    }
    for (const n of s.nets) {
      const f = 1 - (s.t - n.at) / 0.5;
      P.line(n.x1, n.y1, n.x2, n.y2, 10, '#7a5cff', 0.25 * f * k).line(n.x1, n.y1, n.x2, n.y2, 2.5, '#e2d8ff', 0.8 * f * k);
    }
    const v = A.gs.cameras.main.worldView, cx = v.centerX, cy = v.centerY;
    P.add();
    for (const h of s.hits) { // 外圈细丝
      const f = 1 - (s.t - h.at) / 0.7, d = hypot(h.x - cx, h.y - cy) || 1, ux = (h.x - cx) / d, uy = (h.y - cy) / d;
      const r = min(v.width / 2 / max(0.05, Math.abs(ux)), v.height / 2 / max(0.05, Math.abs(uy)));
      P.ribbon((q) => [cx + ux * (r - 70 * q) + uy * 9 * sin(q * 11 + s.t * 30), cy + uy * (r - 70 * q) - ux * 9 * sin(q * 11 + s.t * 30)], 7, '#b9a6ff', 0.8 * f * k, 7);
    }
  },

  // 霜纹从脚下往外爬满地面；一道道霜线先发白、再冒冰刺、慢慢化掉
  ice(P, A, a, k) {
    const s = a.s, v = A.gs.cameras.main.worldView, q = Settings.fxMul, cell = q > 0.8 ? 150 : 210;
    P.floor();
    if (s.ox === undefined) { s.ox = A.gs.player.x; s.oy = A.gs.player.y; }
    const front = s.t * 620;
    for (let gx = floor(v.x / cell); gx * cell < v.right; gx++) for (let gy = floor(v.y / cell); gy * cell < v.bottom; gy++) {
      const id = Math.abs(gx * 73 + gy * 151) % 9973, x = (gx + 0.2 + 0.6 * prand(id)) * cell, y = (gy + 0.2 + 0.6 * prand(id + 7)) * cell;
      const f = cl((front - hypot(x - s.ox, y - s.oy)) / 160) * k, r = 26 + 26 * prand(id + 3), a0 = prand(id + 5) * PI;
      if (f <= 0) continue;
      for (let j = 0; j < 3; j++) {
        const w = a0 + (j * PI) / 3, ux = cos(w), uy = sin(w) * 0.62;
        P.line(x - ux * r, y - uy * r, x + ux * r, y + uy * r, 2, '#bfeaff', 0.34 * f);
        P.line(x + ux * r * 0.6, y + uy * r * 0.6, x + ux * r * 0.6 + r * 0.24, y + uy * r * 0.6 - r * 0.12, 1.6, '#e8fbff', 0.3 * f);
      }
    }
    for (const l of s.lines) {
      const age = s.t - l.at, len = a.cfg.len, w = a.cfg.w, u = cos(l.a), n = sin(l.a);
      const at = (d, o) => [l.x + u * d - n * o, l.y + n * d + u * o];
      if (!l.hit) { // 预告：霜往前爬
        const g = len * cl(age / a.cfg.warn), [x1, y1] = at(0, 0), [x2, y2] = at(g, 0);
        P.floor().line(x1, y1, x2, y2, w * 1.5, '#9fdcff', 0.16 * k).line(x1, y1, x2, y2, 3, '#f2fdff', 0.8 * k);
        continue;
      }
      const b = age - a.cfg.warn, up = cl(b / 0.12) * cl((2.2 - b) / 1.4), m = q > 0.5 ? 13 : 8;
      const [x1, y1] = at(0, 0), [x2, y2] = at(len, 0);
      P.floor().line(x1, y1, x2, y2, w * 1.7, '#7fcfff', 0.2 * up * k);
      P.normal();
      for (let j = 0; j < m; j++) { // 冰刺：左右交错，往外斜
        const d = ((j + 0.5) / m) * len, side = j % 2 ? 1 : -1, [x, y] = at(d, side * w * 0.42 * prand(j + 11)), h = (30 + 26 * prand(j + 2)) * up, t = side * 7;
        P.poly([[x - 9, y + 4], [x + t, y - h], [x + 9, y + 4]], '#8fd4f5', 0.85 * k);
        P.poly([[x - 2, y + 4], [x + t, y - h], [x + 8, y + 3]], '#e9fbff', 0.8 * k);
      }
      if (b < 0.18) { const [x, y] = at(len / 2, 0); P.add().glow(x, y, len * 0.42, '#bfefff', 0.4 * (1 - b / 0.18) * k); }
    }
  },

  // 一轮黑日：和满级黑洞同一套画法，外面一圈日冕；碎屑往里漂
  void(P, A, a, k, ports) {
    const s = a.s, R = max(8, s.h || 0), sink = cl(a.left / 0.9);
    if (s.done) return;
    P.rear().save().translate(s.x, s.y).rotate(-0.42);
    ports.condense(P, R * (0.55 + 0.45 * sink), s.t, Settings.fxMul);
    P.restore();
    P.floor().ring(s.x, s.y, R, 2.5, '#a37bff', 0.55 * k).glow(s.x, s.y, R * 1.12, '#3b1a7a', 0.5 * k);
    const n = Settings.fxMul > 0.8 ? 22 : 12;
    P.add();
    for (let j = 0; j < n; j++) {
      const u = 1 - frac(s.t * (0.16 + 0.1 * prand(j)) + prand(j + 3)), w = j * 2.4 + (1 - u) * 2.2, d = R * (0.24 + 0.86 * u);
      P.poly([[s.x + d * cos(w), s.y + d * sin(w)], [s.x + (d + 13) * cos(w + 0.05), s.y + (d + 13) * sin(w + 0.05)], [s.x + (d + 5) * cos(w - 0.05), s.y + (d + 5) * sin(w - 0.05)]], '#c9a8ff', 0.7 * k * sin(PI * u));
    }
  },
};

export class StormArt {
  constructor(gs) {
    this.gs = gs;
    this.t = 0;
    this.pointer = new EventPointer(gs, gs.add.graphics().setScrollFactor(0).setDepth(DEPTH.joystick - 1));
    this.label = gs.add.text(0, 0, '', { fontFamily: FONT, fontSize: '22px', fontStyle: 'bold', color: '#ffffff', align: 'center' }).setOrigin(0.5, 0).setStroke('#000000', 5).setDepth(DEPTH.effect).setVisible(false);
    this.edge = gs.add.graphics().setScrollFactor(0).setDepth(DEPTH.shadow + 0.2).setVisible(false); // 屏幕四边的颜色，画在怪和子弹下面
  }

  begin(act) {
    const c = info(act.el).color, g = this.edge, W = GAME_WIDTH, H = GAME_HEIGHT, b = 190;
    g.clear();
    g.fillGradientStyle(c, c, c, c, 0.55, 0.55, 0, 0).fillRect(0, 0, W, b);
    g.fillGradientStyle(c, c, c, c, 0, 0, 0.55, 0.55).fillRect(0, H - b, W, b);
    g.fillGradientStyle(c, c, c, c, 0.55, 0, 0.55, 0).fillRect(0, 0, b, H);
    g.fillGradientStyle(c, c, c, c, 0, 0.55, 0, 0.55).fillRect(W - b, 0, b, H);
    g.setAlpha(0).setVisible(true);
  }

  update(A, dt) {
    this.t += dt;
    const o = A.eye, a = A.act;
    this.label.setVisible(!!o);
    if (o) {
      const i = info(o.el), say = `${A.cfg(o.el).name}风眼 ${Math.ceil(o.life)}${o.rival ? '\n首领在抢' : ''}`;
      if (this.label.text !== say) this.label.setText(say).setColor(i.text);
      this.label.setPosition(o.x, o.y + STORM.eyeR + 12);
      this.pointer.update(dt, { x: o.x, y: o.y, kind: 'storm', tint: [i.color, i.core] });
    } else if (this.pointer.x !== null) this.pointer.reset();
    if (a) this.edge.setAlpha(cl(a.s.t * 3) * cl(a.left / 1.2) * (0.42 + 0.06 * sin(this.t * 3)));
    else if (this.edge.visible) this.edge.setVisible(false);
  }

  draw(A, ports) {
    const P = ports.pen;
    if (A.eye) this.eye(P.begin(DRAW_DEPTH), A.eye);
    if (A.eye && A.eye.rival && A.rival.who) this.race(P.begin(DRAW_DEPTH), A.eye, A.rival.who);
    const a = A.act;
    if (a && FIELD_ART[a.el]) FIELD_ART[a.el](P.begin(DRAW_DEPTH), A, a, cl(a.left / 0.8), ports);
  }

  // 首领在抢（噩梦第二层）：从它脚下到风眼一串红点，风眼外面一圈红
  race(P, o, b) {
    const d = hypot(o.x - b.x, o.y - b.y), n = max(1, Math.floor(d / 34)), go = o.rival.t <= 0, a = go ? 0.9 : 0.45 + 0.3 * sin(this.t * 9);
    P.floor().ring(o.x, o.y, STORM.eyeR * 1.55, 4, '#ff5a4a', a);
    for (let j = 0; j < n; j++) {
      const u = (j + frac(this.t * (go ? 1.6 : 0.5))) / n;
      P.glow(b.x + (o.x - b.x) * u, b.y + (o.y - b.y) * u, 13, '#ff5a4a', a * (0.4 + 0.6 * u));
    }
  }

  // 风眼：地上一圈旋着的风，中间一只竖着的“眼”；外圈的弧是还剩多久
  eye(P, o) {
    const i = info(o.el), t = this.t, R = STORM.eyeR, f = cl((STORM.eyeLife - o.life) * 3) * (o.life < 5 ? 0.55 + 0.45 * Math.abs(sin(t * 6)) : 1);
    P.floor().glow(o.x, o.y, R * 2, i.color, 0.55 * f);
    for (let j = 0; j < 5; j++) P.arc(o.x, o.y, R * (1.15 - 0.13 * j), t * (1.4 + 0.3 * j) + j * 1.3, 2.3, 9 - j, j % 2 ? i.core : i.color, 0.75 * f, 1, 14);
    P.add().arc(o.x, o.y, R * 1.32, -PI / 2, TAU * cl(o.life / STORM.eyeLife), 6, i.core, 0.9 * f, 1, 30);
    for (let j = 0; j < 6; j++) { // 被卷起来的碎屑
      const u = frac(t * 0.5 + j / 6), w = t * 2.6 + j * 1.05, d = R * (1 - 0.7 * u);
      P.star(o.x + d * cos(w), o.y + d * sin(w) - 74 * u, 7 * (1 - u) + 2, i.core, 0.85 * f * sin(PI * u));
    }
    P.glow(o.x, o.y - 6, R * 0.7, i.core, 0.7 * f).star(o.x, o.y - 6, 26 + 4 * sin(t * 5), i.core, 0.9 * f);
  }
}
