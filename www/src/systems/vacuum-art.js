// 真空射线的画面（第四版，负责人 2026-12-28：「既没有光的明亮醒目 也没有黑洞的压迫深邃」）：一道横着的黑洞。
//   从下到上：压暗的地面 → 弯着卷进来的弧光 → 纯黑的宽缝 →（怪站在这一层上面）→ 两条白热的亮边（往外金、再往外紫）和边上飞驰的光点 → 目标身上一颗亮星
//   起点收成尖头，整条就是一道射线，不画黑洞（负责人 12-29：「发射口那个黑洞不是特别好看 干脆整条做成射线」）。
//   dir = 光往哪流：1 往外射，-1 往回收（试验 backflow；吞吐的时候吞是往回、吐是往外）
//   黑的只画黑（普通混合），亮的只画亮（ADD），两样不叠在一起，才黑得下去、亮得起来。命中点不画黑洞（负责人 12-12）。
//   试验 gulp：q = 吞了多少（0～1，黑缝越来越宽、边越来越亮），burst = 吐光进行到哪（0～1，没在吐 = -1）
import { DEPTH, UNDER_FOES } from '../config/game.js';
import { Settings } from './settings.js';

const ADD = Phaser.BlendModes.ADD;
const CORE = 'eclipse-core', RIM = 'eclipse-rim', WISP = 'eclipse-arc', FLARE = 'eclipse-flare', NOSE = 'eclipse-nose', SHADE = 'eclipse-shade', HALO = 'eclipse-halo';
const RIM_W = 256, RIM_H = 128, RIM_Y = 24, ARC = 128; // 亮边贴图：第 RIM_Y 行是最亮的那条线，往下是朝外散开的光
const WISPS = 16, KNOTS = 6;

export function canvas(scene, key, w, h, paint) {
  if (scene.textures.exists(key)) return;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  paint(c.getContext('2d'), w, h);
  scene.textures.addCanvas(key, c);
}

// 每个像素自己算：f(x, y) → [r, g, b, a]（0～1）
// rim = true：最外一圈像素留空（贴图首尾相接，不留空会从对边漏一条细线过来）
export function pixels(ctx, w, h, f, rim = false) {
  const im = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = f(x, y), i = (y * w + x) * 4;
    if (rim && (x < 1 || y < 1 || x > w - 2 || y > h - 2)) continue;
    for (let k = 0; k < 4; k++) im.data[i + k] = Math.round(255 * Math.max(0, Math.min(1, c[k])));
  }
  ctx.putImageData(im, 0, 0);
}

const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const WHITE = [1, 1, 0.96], GOLD = [1, 0.74, 0.28], VIOLET = [0.42, 0.24, 1];
export const hot = (k) => (k > 0.55 ? mix(GOLD, WHITE, (k - 0.55) / 0.45) : mix(VIOLET, GOLD, k / 0.55)); // 越亮越白，暗下去先金后紫

function textures(scene) {
  // 黑缝：中间一大半是纯黑，往外化成很深的蓝紫
  for (const [key, soft] of [[CORE, 3], [SHADE, 22]]) canvas(scene, key, 128, 128, (ctx, w, h) => pixels(ctx, w, h, (x, y) => {
    const d = Math.abs(y + 0.5 - h / 2) / (h / 2), open = Math.min(1, (x + 0.5) / soft); // 起点化开，不切出方块
    if (d < 0.4) return [0, 0, 0, open];
    const k = (d - 0.4) / 0.6;
    return [0.05 * k, 0.02 * k, 0.2 * k, (1 - k) ** 1.7 * open * open];
  }));
  // 亮边：一条白线，外侧散开金光和细长的光须；横着首尾相接，可以一直往前流
  canvas(scene, RIM, RIM_W, RIM_H, (ctx, w, h) => pixels(ctx, w, h, (x, y) => {
    const a = (x / w) * Math.PI * 2, n = 0.5 + 0.5 * Math.sin(a * 3 + 1.7 * Math.sin(a * 2)), n2 = 0.5 + 0.5 * Math.sin(a * 7 + 2.3 * Math.sin(a * 3 + 1));
    const v = y + 0.5 - RIM_Y, edge = Math.min(1, (h - y) / 24);
    const line = Math.exp(-((v / (v < 0 ? 5 : 7.5)) ** 2)), halo = v < 0 ? 0 : (0.5 + 0.3 * n) * Math.exp(-v / (7 + 6 * n)) + 0.2 * n2 * Math.exp(-v / 13);
    const k = Math.min(1, Math.max(line * 1.15, halo)) * edge;
    return [...hot(k), Math.min(1, k * 1.2)];
  }));
  // 紫色光晕：两侧各一片，起点慢慢亮起来，疏密不匀
  canvas(scene, HALO, 256, 128, (ctx, w, h) => pixels(ctx, w, h, (x, y) => {
    const a = (x / w) * Math.PI * 2, n = 0.5 + 0.25 * Math.sin(a * 2 + 1.3) + 0.25 * Math.sin(a * 5 + 2 * Math.sin(a * 3)), open = Math.min(1, (x + 0.5) / 34), d = (y + 0.5) / h;
    const k = 0.62 * (0.55 + 0.45 * n) * Math.exp(-d / (0.17 + 0.13 * n)) * Math.min(1, (1 - d) / 0.25) * open * open;
    return [...hot(k * 0.8), k];
  }, true));
  // 弧光：外头垂直进来，弯到和黑缝平行；外面淡紫细，里面金白粗
  canvas(scene, WISP, ARC, ARC, (ctx, w) => pixels(ctx, w, w, (x, y) => {
    const R = w - 9, u = Math.atan2(y + 0.5, w - x - 0.5) / (Math.PI / 2), d = Math.abs(Math.hypot(w - x - 0.5, y + 0.5) - R) / (1.2 + 6 * u * u);
    const k = Math.exp(-d * d) * u ** 1.3 * Math.min(1, (1 - u) * 7 + 0.15);
    return [...hot(Math.min(1, u * 1.05)), k];
  }, true));
  // 起点的尖头：两条亮边从一个点张开，接上后面的直边，中间是黑的。张开以后半宽 32 像素
  canvas(scene, NOSE, 128, 256, (ctx, w, h) => pixels(ctx, w, h, (x, y) => {
    const u = (x + 0.5) / w, open = 32 * Math.sin((u * Math.PI) / 2) ** 0.8, v = Math.abs(y + 0.5 - h / 2) - open, near = Math.min(1, u * 5);
    const k = Math.min(1, Math.max(1.15 * Math.exp(-((v / (v < 0 ? 8 : 12)) ** 2)), v < 0 ? 0 : 0.6 * Math.exp(-v / 15))) * near * Math.min(1, (h / 2 - Math.abs(y + 0.5 - h / 2)) / 30);
    return v < 0 ? [...hot(k).map((c) => c * k), near] : [...hot(k), Math.min(1, k * 1.2)];
  }));
  // 吐光：整条亮白，边上带金
  canvas(scene, FLARE, 128, 128, (ctx, w, h) => pixels(ctx, w, h, (x, y) => {
    const d = Math.abs(y + 0.5 - h / 2) / (h / 2), k = (d < 0.34 ? 1 : ((1 - d) / 0.66) ** 1.9) * Math.min(1, (x + 0.5) / 12);
    return [...hot(k), k];
  }));
}

/**
 * @module M06
 * @feature ES-VFX-26
 * @owner Claude（第四版，负责人 2026-12-28 点名重做；前三版 Codex）
 * @status REVIEW
 * @contract 真空射线专用。只读几何与表现时间；直束、左右对称；黑缝和光丝在怪下面，怪身上只压两条细边；弧光只画在真会吸怪的范围里
 * @depends Laser.update / Settings.fxMul / config/game.js UNDER_FOES
 * @verify tools/test/vacuum-shots.mjs（截图）, check-fusions, check-starter
 * @evidence docs/art/vacuum-v4.md
 * @completed pending
 */
export class VacuumArt {
  constructor(scene) {
    textures(scene);
    const z = UNDER_FOES, strip = (key, depth) => scene.add.image(0, 0, key).setOrigin(0, 0.5).setDepth(depth).setVisible(false);
    this.shade = strip(SHADE, z - 0.2);
    this.wisps = Array.from({ length: WISPS }, () => scene.add.image(0, 0, WISP).setOrigin(1, 1).setBlendMode(ADD).setDepth(z - 0.1).setVisible(false));
    this.core = strip(CORE, z);
    this.rims = [1, -1].map(() => scene.add.tileSprite(0, 0, 8, RIM_H, RIM).setOrigin(0, RIM_Y / RIM_H).setBlendMode(ADD).setDepth(DEPTH.projectile + 0.5).setVisible(false));
    this.knots = Array.from({ length: KNOTS }, () => scene.add.image(0, 0, 'glow').setBlendMode(ADD).setDepth(DEPTH.projectile + 0.6).setVisible(false));
    this.halos = [1, -1].map(() => scene.add.image(0, 0, HALO).setOrigin(0, 0).setBlendMode(ADD).setDepth(z - 0.15).setVisible(false));
    this.nose = scene.add.image(0, 0, NOSE).setOrigin(0, 0.5).setDepth(DEPTH.projectile + 0.4).setVisible(false);
    this.flow = 0; // 光流到哪了：按时间一点点累加，快慢变了也不会跳
    this.at = -1;
    this.flare = strip(FLARE, DEPTH.projectile + 1).setBlendMode(ADD);
    this.stars = [0, 1, 2].map(() => scene.add.image(0, 0, 'glow').setBlendMode(ADD).setDepth(DEPTH.effect).setVisible(false));
    this.all = [this.shade, ...this.wisps, this.core, ...this.rims, ...this.knots, ...this.halos, this.nose, this.flare, ...this.stars];
  }

  hide() {
    for (const o of this.all) o.setVisible(false);
  }

  // x y 起点，len 光束长，distance 目标多远，rw 粗细（专注越久越粗），pull 两侧吸多宽，calm 离主角多近不吸
  draw(b, x, y, angle, len, distance, rw, t, pull, calm = 0, q = 0, burst = -1, dir = 1) {
    const was = this.flow;
    this.flow += (this.at < 0 || t < this.at ? 0 : Math.min(0.1, t - this.at)) * dir * (1 + 0.55 * q);
    this.at = t;
    this.age = (this.age || 0) + Math.abs(this.flow - was) * 1.15; // 弧光总是往黑缝里卷，不管光往哪流
    const flow = this.flow, wrap = (n) => n - Math.floor(n);
    const ca = Math.cos(angle), sa = Math.sin(angle), fx = Settings.fxMul, out = burst >= 0 ? 1 - (1 - burst) ** 3 : 0;
    // 吐光那一下黑缝被光填满，过后再合上
    const shut = burst >= 0 ? Math.max(0, Math.min(1, (burst - 0.35) / 0.5)) : 1, half = (7 + 3.4 * rw) * (1 + 0.45 * q) * (0.3 + 0.7 * shut);
    const place = (o, u, v) => o.setPosition(x + ca * u - sa * v, y + sa * u + ca * v).setVisible(true);
    b.bloom.setVisible(false);
    b.outer.setVisible(false);
    b.inner.setVisible(false);
    b.hot.setVisible(false);
    const tip = Math.min(18, distance * 0.15), root = tip + Math.min(64, distance * 0.35), run = Math.max(8, len - root); // 尖头从主角身前一点开始，不盖住主角
    place(this.shade, root, 0).setRotation(angle).setDisplaySize(run, pull * 1.7).setAlpha(0.55 + 0.2 * q);
    place(this.core, root - 12, 0).setRotation(angle).setDisplaySize(run + 12, (half / 0.4) * 2).setAlpha(shut);
    this.rims.forEach((o, i) => {
      const s = i ? -1 : 1, k = (0.58 + 0.08 * rw) * (1 + 0.25 * q);
      place(o, root, s * half).setRotation(angle).setSize(run / k, RIM_H).setScale(k, s * k).setAlpha(1);
      o.tilePositionX = -((flow * 420) % RIM_W);
    });
    // 飞驰的光点：两边错开，从起点冲到头
    this.knots.forEach((o, i) => {
      const f = wrap(flow * 1.5 + i * 0.382), on = Math.min(1, f * 6, (1 - f) * 6);
      if (fx <= 0.5 && i > 1) { o.setVisible(false); return; }
      place(o, root + f * run, (i % 2 ? -1 : 1) * half).setRotation(angle).setDisplaySize(120, 26).setTint(0xfff6dc).setAlpha(0.9 * on);
    });
    this.halos.forEach((o, i) => { const s = i ? -1 : 1; place(o, root, s * half).setRotation(angle).setScale(run / 256, (s * pull * 0.75) / 128).setAlpha(0.9 + 0.1 * Math.sin(t * 9 + i * 2)); });
    place(this.nose, tip, 0).setRotation(angle).setDisplaySize(root - tip + 1, half * 8).setAlpha(1);
    // 弧光：从吸力的边上弯着卷进黑缝，越近越小越亮；贴着主角的那一段不吸，也就不画
    const n = fx > 0.5 ? WISPS : 6, from = Math.min(calm, len * 0.6), side = dir < 0 ? -1 : 1;
    this.wisps.forEach((o, i) => {
      if (i >= n) { o.setVisible(false); return; }
      const life = this.age + i * 0.618, f = wrap(life), seed = Math.sin((i + 1) * 91.7 + Math.floor(life) * 37.3) * 0.5 + 0.5, s = i % 2 ? -1 : 1;
      const tall = (pull - half) * (0.55 + 0.45 * ((i * 0.382) % 1)) * (1 - 0.75 * f * f);
      place(o, from + 40 + seed * Math.max(0, len - from - 40) + side * 36 * f, s * (half + 2)).setRotation(angle).setScale((side * tall * 1.15) / ARC, (-s * tall) / ARC).setAlpha(Math.sin(Math.PI * f) ** 0.7 * 0.9);
    });
    // 吐光
    if (burst >= 0) place(this.flare, root, 0).setRotation(angle).setDisplaySize(run, 2 * (24 + 62 * out)).setAlpha((1 - burst) ** 1.6 * (fx > 0.5 ? 1 : 0.6));
    else this.flare.setVisible(false);
    // 目标身上的亮星：一颗光点 + 横竖两道光芒
    const beat = 1 + 0.1 * Math.sin(t * 31) + 0.05 * Math.sin(t * 53), big = beat * (0.85 + 0.12 * rw + 0.35 * q + (burst >= 0 ? 0.9 * (1 - burst) : 0));
    const [dot, tall, wide] = this.stars;
    place(dot, distance, 0).setRotation(0).setDisplaySize(66 * big, 66 * big).setTint(0xfff3cf).setAlpha(0.95);
    place(tall, distance, 0).setRotation(angle).setDisplaySize(12, 190 * big).setTint(0xffd886).setAlpha(0.9);
    place(wide, distance, 0).setRotation(angle).setDisplaySize(130 * big, 10).setTint(0xffffff).setAlpha(0.8);
    b.impact.setTint(0xffa63c).setPosition(x + ca * distance, y + sa * distance).setScale(1.05 * big).setAlpha(0.42);
  }
}
