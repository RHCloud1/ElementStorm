// 真空射线的画面（第四版，负责人 2026-12-28：「既没有光的明亮醒目 也没有黑洞的压迫深邃」）：一道横着的黑洞。
//   从下到上：压暗的地面 → 被扯进来的光丝 → 纯黑的宽缝 →（怪站在这一层上面）→ 两条很细很亮的金白边 → 目标身上一颗亮星
//   黑的只画黑（普通混合），亮的只画亮（ADD），两样不叠在一起，才黑得下去、亮得起来。命中点不画黑洞（负责人 12-12）。
//   试验 gulp：q = 吞了多少（0～1，黑缝越来越宽、边越来越亮），burst = 吐光进行到哪（0～1，没在吐 = -1）
import { DEPTH, UNDER_FOES } from '../config/game.js';
import { Settings } from './settings.js';

const ADD = Phaser.BlendModes.ADD;
const CORE = 'eclipse-core', RIM = 'eclipse-rim', WISP = 'eclipse-wisp', FLARE = 'eclipse-flare';
const RIM_W = 256, RIM_H = 64, RIM_Y = 20; // 亮边贴图：第 RIM_Y 行是最亮的那条线，往下是朝外散开的光
const WISPS = 16;

function canvas(scene, key, w, h, paint) {
  if (scene.textures.exists(key)) return;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  paint(c.getContext('2d'), w, h);
  scene.textures.addCanvas(key, c);
}

// 每个像素自己算：f(x, y) → [r, g, b, a]（0～1）
function pixels(ctx, w, h, f) {
  const im = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = f(x, y), i = (y * w + x) * 4;
    for (let k = 0; k < 4; k++) im.data[i + k] = Math.round(255 * Math.max(0, Math.min(1, c[k])));
  }
  ctx.putImageData(im, 0, 0);
}

const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const WHITE = [1, 1, 0.96], GOLD = [1, 0.74, 0.28], VIOLET = [0.42, 0.24, 1];
const hot = (k) => (k > 0.55 ? mix(GOLD, WHITE, (k - 0.55) / 0.45) : mix(VIOLET, GOLD, k / 0.55)); // 越亮越白，暗下去先金后紫

function textures(scene) {
  // 黑缝：中间一大半是纯黑，往外化成很深的蓝紫
  canvas(scene, CORE, 4, 128, (ctx, w, h) => pixels(ctx, w, h, (x, y) => {
    const d = Math.abs(y + 0.5 - h / 2) / (h / 2);
    if (d < 0.4) return [0, 0, 0, 1];
    const k = (d - 0.4) / 0.6;
    return [0.05 * k, 0.02 * k, 0.2 * k, (1 - k) ** 1.7];
  }));
  // 亮边：一条白线，外侧散开金光和细长的光须；横着首尾相接，可以一直往前流
  canvas(scene, RIM, RIM_W, RIM_H, (ctx, w, h) => pixels(ctx, w, h, (x, y) => {
    const a = (x / w) * Math.PI * 2, n = 0.5 + 0.5 * Math.sin(a * 3 + 1.7 * Math.sin(a * 2)), n2 = 0.5 + 0.5 * Math.sin(a * 7 + 2.3 * Math.sin(a * 3 + 1));
    const v = y + 0.5 - RIM_Y, edge = Math.min(1, (h - y) / 10);
    const I = v < 0 ? Math.exp(-((v / 2.6) ** 2)) : Math.max(Math.exp(-((v / 3.2) ** 2)), (0.55 + 0.3 * n) * Math.exp(-v / (4 + 7 * n)) + 0.3 * n2 * Math.exp(-v / (7 + 9 * n2)));
    const k = I * (0.8 + 0.2 * n) * edge;
    return [...hot(k), Math.min(1, k * 1.15)];
  }));
  // 光丝：一头尖一头亮
  canvas(scene, WISP, 96, 12, (ctx, w, h) => pixels(ctx, w, h, (x, y) => {
    const u = (x + 0.5) / w, d = Math.abs(y + 0.5 - h / 2) / (h / 2), k = u ** 1.8 * Math.max(0, 1 - d / (0.25 + 0.6 * u)) * Math.min(1, (1 - u) * 9);
    return [1, 1, 1, k];
  }));
  // 吐光：整条亮白，边上带金
  canvas(scene, FLARE, 4, 128, (ctx, w, h) => pixels(ctx, w, h, (x, y) => {
    const d = Math.abs(y + 0.5 - h / 2) / (h / 2), k = d < 0.34 ? 1 : ((1 - d) / 0.66) ** 1.9;
    return [...hot(k), k];
  }));
}

/**
 * @module M06
 * @feature ES-VFX-26
 * @owner Claude（第四版，负责人 2026-12-28 点名重做；前三版 Codex）
 * @status REVIEW
 * @contract 真空射线专用。只读几何与表现时间；直束、左右对称；黑缝和光丝在怪下面，怪身上只压两条细边；光丝只画在真会吸怪的范围里
 * @depends Laser.update / Settings.fxMul / config/game.js UNDER_FOES
 * @verify tools/test/vacuum-shots.mjs（截图）, check-fusions, check-starter
 * @evidence docs/art/vacuum-v4.md
 * @completed pending
 */
export class VacuumArt {
  constructor(scene) {
    textures(scene);
    const z = UNDER_FOES, strip = (key, depth) => scene.add.image(0, 0, key).setOrigin(0, 0.5).setDepth(depth).setVisible(false);
    this.shade = strip(CORE, z - 0.2);
    this.wisps = Array.from({ length: WISPS }, () => scene.add.image(0, 0, WISP).setOrigin(1, 0.5).setBlendMode(ADD).setDepth(z - 0.1).setVisible(false));
    this.core = strip(CORE, z);
    this.rims = [1, -1].map(() => scene.add.tileSprite(0, 0, 8, RIM_H, RIM).setOrigin(0, RIM_Y / RIM_H).setBlendMode(ADD).setDepth(DEPTH.projectile + 0.5).setVisible(false));
    this.flare = strip(FLARE, DEPTH.projectile + 1).setBlendMode(ADD);
    this.stars = [0, 1, 2].map(() => scene.add.image(0, 0, 'glow').setBlendMode(ADD).setDepth(DEPTH.effect).setVisible(false));
    this.all = [this.shade, ...this.wisps, this.core, ...this.rims, this.flare, ...this.stars];
  }

  hide() {
    for (const o of this.all) o.setVisible(false);
  }

  // x y 起点，len 光束长，distance 目标多远，rw 粗细（专注越久越粗），pull 两侧吸多宽，calm 离主角多近不吸
  draw(b, x, y, angle, len, distance, rw, t, pull, calm = 0, q = 0, burst = -1) {
    const ca = Math.cos(angle), sa = Math.sin(angle), fx = Settings.fxMul, out = burst >= 0 ? 1 - (1 - burst) ** 3 : 0;
    // 吐光那一下黑缝被光填满，过后再合上
    const shut = burst >= 0 ? Math.max(0, Math.min(1, (burst - 0.35) / 0.5)) : 1, half = (7 + 3.4 * rw) * (1 + 0.45 * q) * (0.3 + 0.7 * shut);
    const place = (o, u, v) => o.setPosition(x + ca * u - sa * v, y + sa * u + ca * v).setVisible(true);
    b.bloom.setVisible(false);
    b.outer.setVisible(false);
    b.inner.setVisible(false);
    b.hot.setVisible(false);
    place(this.shade, 0, 0).setRotation(angle).setDisplaySize(len, pull * 1.5).setAlpha(0.5 + 0.2 * q);
    place(this.core, 0, 0).setRotation(angle).setDisplaySize(len, (half / 0.4) * 2).setAlpha(shut);
    this.rims.forEach((o, i) => {
      const s = i ? -1 : 1, k = (0.62 + 0.09 * rw) * (1 + 0.25 * q);
      place(o, 0, s * half).setRotation(angle).setSize(len / k, RIM_H).setScale(k, s * k).setAlpha(0.95);
      o.tilePositionX = -t * (420 + 260 * q);
    });
    // 光丝：从吸力的边上弯进黑缝，越近越快越亮；贴着主角的那一段不吸，也就不画
    const n = fx > 0.5 ? WISPS : 6, from = Math.min(calm, len * 0.6);
    this.wisps.forEach((o, i) => {
      if (i >= n) { o.setVisible(false); return; }
      const f = (t * (0.75 + 0.5 * q) + i * 0.618) % 1, seed = Math.sin((i + 1) * 91.7 + Math.floor(t * (0.75 + 0.5 * q) + i * 0.618) * 37.3) * 0.5 + 0.5, s = i % 2 ? -1 : 1;
      const u = from + seed * Math.max(0, len - from - 60) + 60 * f * f, v = s * (half + (pull - half) * (1 - f * f));
      place(o, u, v).setRotation(angle + Math.atan2(-s * 2 * (pull - half) * f - s * 6, 120 * f + 14)).setDisplaySize(34 + 56 * f, 5 + 5 * f)
        .setTint(f > 0.7 ? 0xffe0a0 : 0xa98cff).setAlpha(Math.sin(Math.PI * Math.min(1, f * 1.05)) * 0.85);
    });
    // 吐光
    if (burst >= 0) place(this.flare, 0, 0).setRotation(angle).setDisplaySize(len, 2 * (24 + 62 * out)).setAlpha((1 - burst) ** 1.6 * (fx > 0.5 ? 1 : 0.6));
    else this.flare.setVisible(false);
    // 目标身上的亮星：一颗光点 + 横竖两道光芒
    const beat = 1 + 0.1 * Math.sin(t * 31) + 0.05 * Math.sin(t * 53), big = beat * (0.85 + 0.12 * rw + 0.35 * q + (burst >= 0 ? 0.9 * (1 - burst) : 0));
    const [dot, tall, wide] = this.stars;
    place(dot, distance, 0).setRotation(0).setDisplaySize(52 * big, 52 * big).setTint(0xfff3cf).setAlpha(0.95);
    place(tall, distance, 0).setRotation(angle).setDisplaySize(9, 150 * big).setTint(0xffd886).setAlpha(0.9);
    place(wide, distance, 0).setRotation(angle).setDisplaySize(110 * big, 7).setTint(0xffffff).setAlpha(0.8);
    b.impact.setTint(0xffa63c).setPosition(x + ca * distance, y + sa * distance).setScale(1.05 * big).setAlpha(0.42);
  }
}
