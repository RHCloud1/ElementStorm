// 画笔：把 Codex 试映页（tools/evolution/preview.js、tools/fusion-lab/*）里的 canvas 绘图写法搬到 Phaser。
// 接口照抄试映的 line / ball / glow / poly / star / ribbon / arc，外加 save / restore / translate / rotate / scale 变换栈，
// 这样移植特效时几乎可以逐行对照。实现：自己算变换矩阵，往 ElementArt 的两层 Graphics 写绝对坐标
//   add（rim，ADD 混合 = 试映的 'lighter'）/ normal（body，普通混合 = 'source-over'）；
// glow（试映用径向渐变）改成 'glow' 贴图（中心亮、边缘透明，效果接近），由 ElementArt.image 复用对象。
// 颜色可以写 '#rrggbb' 字符串或数字。只是表现，不参与判定。
import { UNDER_FOES } from '../config/game.js';
const { sin, cos, PI, hypot, max, min, sqrt } = Math;
const cl = (x) => max(0, min(1, x));
const COLOR_CACHE = new Map();

export function hex(c) {
  if (typeof c === 'number') return c;
  let v = COLOR_CACHE.get(c);
  if (v === undefined) {
    v = parseInt(c.slice(1, 7), 16);
    COLOR_CACHE.set(c, v);
  }
  return v;
}

export class Pen {
  constructor(art) {
    this.art = art;         // ElementArt（提供 rim / body 两层和 image 复用）
    this.m = [1, 0, 0, 1, 0, 0];
    this.stack = [];
    this.layer = 'add';
    this.depth = 0;
  }

  // 每次开始画一个对象：重置变换，设定 glow 贴图的深度
  begin(depth) {
    this.m = [1, 0, 0, 1, 0, 0];
    this.stack.length = 0;
    this.layer = 'add';
    this.depth = depth;
    return this;
  }

  get g() {
    if (this.layer === 'rear') return this.art.rear;
    return this.layer === 'add' ? this.art.rim : this.layer === 'floor' ? this.art.floorAdd : this.art.body;
  }

  rear() { this.layer = 'rear'; return this; }
  add() { this.layer = 'add'; return this; }       // 人物上方，ADD
  normal() { this.layer = 'normal'; return this; } // 人物上方，普通混合
  floor() { this.layer = 'floor'; return this; }   // 地面层，ADD（冰阵等不盖住人物）

  save() { this.stack.push(this.m.slice()); return this; }
  restore() { if (this.stack.length) this.m = this.stack.pop(); return this; }

  translate(x, y) {
    const m = this.m;
    m[4] += m[0] * x + m[2] * y;
    m[5] += m[1] * x + m[3] * y;
    return this;
  }

  rotate(a) {
    const m = this.m, c = cos(a), s = sin(a);
    const [a0, b0, c0, d0] = m;
    m[0] = a0 * c + c0 * s;
    m[1] = b0 * c + d0 * s;
    m[2] = -a0 * s + c0 * c;
    m[3] = -b0 * s + d0 * c;
    return this;
  }

  scale(sx, sy = sx) {
    const m = this.m;
    m[0] *= sx; m[1] *= sx; m[2] *= sy; m[3] *= sy;
    return this;
  }

  // 局部坐标 → 世界坐标
  X(x, y) { const m = this.m; return m[0] * x + m[2] * y + m[4]; }
  Y(x, y) { const m = this.m; return m[1] * x + m[3] * y + m[5]; }
  // 当前的平均缩放（线宽、半径用）
  get k() { const m = this.m; return sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])); }

  line(x, y, X, Y, w, c, a = 1) {
    if (a <= 0.004) return this;
    this.g.lineStyle(w * this.k, hex(c), cl(a)).lineBetween(this.X(x, y), this.Y(x, y), this.X(X, Y), this.Y(X, Y));
    return this;
  }

  ball(x, y, r, c, a = 1) {
    if (a <= 0.004 || r <= 0) return this;
    this.g.fillStyle(hex(c), cl(a)).fillCircle(this.X(x, y), this.Y(x, y), r * this.k);
    return this;
  }

  ring(x, y, r, w, c, a = 1) {
    if (a <= 0.004 || r <= 0) return this;
    this.g.lineStyle(w * this.k, hex(c), cl(a)).strokeCircle(this.X(x, y), this.Y(x, y), r * this.k);
    return this;
  }

  // 径向渐变光晕 → glow 贴图（贴图半径 64 处已经透明，和 canvas 渐变 r 处透明对应）
  glow(x, y, r, c, a = 1) {
    if (a <= 0.004 || r <= 0) return this;
    const d = r * 2 * this.k;
    const z = this.layer === 'rear' ? UNDER_FOES : this.depth; // 后侧层的光晕跟着后侧层，画在怪的下面
    this.art.image('glow', this.X(x, y), this.Y(x, y), z, true, 'glow@' + z).setTint(hex(c)).setDisplaySize(d, d).setAlpha(cl(a));
    return this;
  }

  poly(points, c, a = 1) {
    if (a <= 0.004 || points.length < 3) return this;
    const pts = this._pts || (this._pts = []);
    pts.length = 0;
    for (const [x, y] of points) pts.push({ x: this.X(x, y), y: this.Y(x, y) });
    this.g.fillStyle(hex(c), cl(a)).fillPoints(pts, true);
    return this;
  }

  star(x, y, r, c, a = 1) {
    if (a <= 0.004 || r <= 0) return this;
    for (let j = 0; j < 4; j++) {
      const u = cos((j * PI) / 2), v = sin((j * PI) / 2);
      this.poly([[x - v * r * 0.1, y + u * r * 0.1], [x + u * r, y + v * r], [x + v * r * 0.1, y - u * r * 0.1]], c, a);
    }
    return this;
  }

  // 两头尖的带子（试映 ribbon）：fn(k) → [x, y]，k 0..1
  ribbon(fn, w, c, a = 1, n = 25) {
    if (a <= 0.004 || w <= 0) return this;
    const p = [], q = [];
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      const [x, y] = fn(k);
      const [u, v] = fn(k + 0.001);
      const d = ((w * sin(PI * k) ** 0.7) / (hypot(u - x, v - y) || 1)) * 0.5;
      p.push([x + (v - y) * d, y - (u - x) * d]);
      q.push([x - (v - y) * d, y + (u - x) * d]);
    }
    for (let i = q.length - 1; i >= 0; i--) p.push(q[i]);
    return this.poly(p, c, a);
  }

  arc(x, y, r, a, len, w, c, alpha = 1, sy = 1, n = 25) {
    return this.ribbon((k) => [x + r * cos(a + k * len), y + sy * r * sin(a + k * len)], w, c, alpha, n);
  }

  // 半个椭圆描边，颜色 / 透明度按 x 位置取（代替试映 disk4 的线性渐变描边）
  // colorAt(q) → [color, alpha]，q = -1..1（左到右）
  halfEllipse(rx, ry, front, w, colorAt, a = 1, n = 24) {
    if (a <= 0.004) return this;
    const from = front ? 0 : PI, to = front ? PI : PI * 2;
    let px = rx * cos(from), py = ry * sin(from);
    for (let i = 1; i <= n; i++) {
      const u = from + ((to - from) * i) / n;
      const x = rx * cos(u), y = ry * sin(u);
      const [col, al] = colorAt((px + x) / 2 / rx);
      if (al * a > 0.004) this.line(px, py, x, y, w, col, al * a);
      px = x;
      py = y;
    }
    return this;
  }
}

// 多段颜色插值：stops = [[0, '#hex'], [0.5, '#hex'], [1, '#hex']]，k 0..1 → 数字颜色
export function gradient(stops, k) {
  k = cl(k);
  for (let i = 1; i < stops.length; i++) {
    if (k <= stops[i][0]) {
      const [k0, c0] = stops[i - 1];
      const [k1, c1] = stops[i];
      const t = (k - k0) / (k1 - k0 || 1);
      const a = hex(c0), b = hex(c1);
      const ch = (s) => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t);
      return (ch(16) << 16) | (ch(8) << 8) | ch(0);
    }
  }
  return hex(stops[stops.length - 1][1]);
}

// 试映里的确定性伪随机（只用于表现的固定分布）
export const prand = (i) => { const x = sin(i * 97.32) * 23972.126; return x - Math.floor(x); };
export const frac = (x) => x - Math.floor(x);
