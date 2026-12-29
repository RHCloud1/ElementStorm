// 日蚀的画面（光 + 暗）：正中一颗纯黑的圆，外面一圈烧着的日冕，两头各一道白热的光往外扫，扫过的地方拖一层渐暗的余光。
//   黑的只画黑（普通混合），亮的只画亮（ADD），两样不叠，才黑得下去、亮得起来（负责人 12-28：「光的明亮醒目 …黑洞的压迫深邃」）。
//   从下到上：压暗的地面 → 扇面余光 →（怪）→ 两道光 →（主角）→ 卷进来的光点 → 日冕 → 黑圆 → 光根部的亮点。
//   落在精英 / 首领身上时日冕和黑圆画在怪下面，不挡住它的动作。
/**
 * @module M06
 * @feature ES-SOL-01.a
 * @owner Claude（负责人直接点名）
 * @status REVIEW
 * @contract 只读日蚀的位置、大小和角度，不改玩法；贴图第一次用到时生成一次，之后只移动图片；低特效少画一片余光和一些光点
 * @depends weapons/eclipse.js, systems/vacuum-art.js（画贴图的几个函数）, systems/settings.js（fxMul）
 * @verify tools/test/check-eclipse.mjs, tools/test/eclipse-shots.mjs（截图）
 * @evidence docs/art/eclipse-v1.md
 * @completed pending
 */
import { DEPTH, UNDER_FOES } from '../config/game.js';
import { Settings } from './settings.js';
import { canvas, pixels, hot } from './vacuum-art.js';

const ADD = Phaser.BlendModes.ADD;
const CORONA = 'sol-corona', DISC = 'sol-disc', JET = 'sol-jet', FAN = 'sol-fan';
const RIM = 0.3;             // 日冕贴图里黑圆的边在半径的几成处
const FAN_A = 0.62;          // 余光扇面有多宽（弧度）
const MOTES = 10;

function textures(scene) {
  // 日冕：贴着黑圆一圈白线，外面是长短不齐的光须
  canvas(scene, CORONA, 384, 384, (ctx, w, h) => pixels(ctx, w, h, (x, y) => {
    const dx = x + 0.5 - w / 2, dy = y + 0.5 - h / 2, u = Math.hypot(dx, dy) / (w / 2), a = Math.atan2(dy, dx), v = u - RIM;
    if (u >= 1) return [0, 0, 0, 0];
    const n = 0.5 + 0.28 * Math.sin(a * 5 + 1.6 * Math.sin(a * 2)) + 0.22 * Math.sin(a * 13 + 2 * Math.sin(a * 3 + 1)), n2 = 0.5 + 0.5 * Math.sin(a * 29 + 3 * Math.sin(a * 5));
    const line = Math.exp(-((v / (v < 0 ? 0.013 : 0.028)) ** 2)), fur = v < 0 ? 0 : (0.5 + 0.5 * n) * Math.exp(-v / (0.05 + 0.24 * n * n)) + 0.2 * n2 * Math.exp(-v / 0.16);
    const k = Math.min(1, Math.max(line * 1.2, fur)) * Math.min(1, (1 - u) / 0.3);
    return [...hot(k), k];
  }));
  // 黑圆：纯黑，边上很窄一圈化开
  canvas(scene, DISC, 192, 192, (ctx, w, h) => pixels(ctx, w, h, (x, y) => {
    const u = Math.hypot(x + 0.5 - w / 2, y + 0.5 - h / 2) / (w / 2);
    return [0, 0, 0, Math.min(1, Math.max(0, (0.98 - u) / 0.05))];
  }));
  // 光：根部细、越远越宽，像灯塔；中间白热，边上金，再往外紫；里面几缕顺着光走的细丝，末端慢慢淡掉
  canvas(scene, JET, 512, 256, (ctx, w, h) => pixels(ctx, w, h, (x, y) => {
    const u = (x + 0.5) / w, v = (y + 0.5 - h / 2) / (h / 2), wide = 0.13 + 0.42 * u ** 0.85, q = v / wide;
    const silk = 0.88 + 0.12 * Math.sin(q * 11 + 1.3) * Math.sin(q * 5 + 0.4), k = (1.15 * Math.exp(-((q / 0.36) ** 2)) + 0.62 * Math.exp(-((q / 0.8) ** 2)) * silk) * Math.min(1, u / 0.02) * (1 - 0.3 * u) * Math.min(1, (1 - u) / 0.45) ** 1.4 * Math.min(1, (1 - Math.abs(v)) / 0.15);
    return [...hot(Math.min(1, k)), Math.min(1, k)];
  }, true));
  // 余光：一片扇面，靠着光的那边亮，往后平滑地暗下去。圆心在左边中点，光在 0 度，扇面往负角度拖
  canvas(scene, FAN, 320, 256, (ctx, w, h) => pixels(ctx, w, h, (x, y) => {
    const dx = x + 0.5, dy = h - 12 - (y + 0.5), u = Math.hypot(dx, dy) / (w - 4), a = Math.atan2(dy, dx) / FAN_A;
    if (a > 1 || u > 1) return [0, 0, 0, 0];
    const back = a < 0 ? Math.exp(-((a / 0.05) ** 2)) : (1 - a) ** 1.8, k = 0.62 * back * Math.min(1, u / 0.12) * Math.min(1, (1 - u) / 0.5) ** 1.2;
    return [...hot(k), k];
  }, true));
}

export class EclipseArt {
  constructor(scene) {
    textures(scene);
    const add = (key, depth, blend) => { const o = scene.add.image(0, 0, key).setDepth(depth).setVisible(false); if (blend) o.setBlendMode(blend); return o; };
    const z = UNDER_FOES, p = DEPTH.projectile;
    this.shade = add('glow', z - 0.3).setTint(0x000000);
    this.fans = [0, 1].map(() => add(FAN, z - 0.1, ADD).setOrigin(0, 244 / 256));
    this.bloom = add('glow', z - 0.05, ADD).setTint(0xffd27a);
    this.motes = Array.from({ length: MOTES }, () => add('glow', p + 0.3, ADD));
    this.jets = [0, 1].map(() => add(JET, DEPTH.enemy + 5, ADD).setOrigin(0, 0.5));
    this.cores = [0, 1].map(() => add(JET, DEPTH.enemy + 5.1, ADD).setOrigin(0, 0.5));
    this.coronas = [0, 1].map(() => add(CORONA, p + 1, ADD));
    this.disc = add(DISC, p + 1.1);
    this.beads = [0, 1].map(() => add('glow', p + 1.2, ADD));
    this.all = [this.shade, ...this.fans, this.bloom, ...this.motes, ...this.jets, ...this.cores, ...this.coronas, this.disc, ...this.beads];
    this.t = 0;
  }

  hide() { for (const o of this.all) o.setVisible(false); }

  // s = 日蚀（weapons/eclipse.js 的 sun），R = 这一刻黑圆的半径
  draw(s, dt, R) {
    this.t += dt;
    const t = this.t, rich = Settings.fxMul > 0.5, { x, y } = s, g = s.fly ? 0 : s.grow, low = s.vip && !s.fly, z = low ? UNDER_FOES : DEPTH.projectile + 1;
    const beat = 1 + 0.03 * Math.sin(t * 9) + 0.02 * Math.sin(t * 23);
    this.shade.setVisible(g > 0).setPosition(x, y).setDisplaySize(s.arm * 2.7, s.arm * 2.7).setAlpha(0.62 * g);
    this.coronas.forEach((o, i) => o.setVisible(true).setDepth(z).setPosition(x, y).setRotation(i ? -t * 0.5 : t * 0.32).setDisplaySize((2 * R * beat * (i ? 1.05 : 1)) / RIM, (2 * R * beat * (i ? 1.05 : 1)) / RIM).setAlpha(i ? 0.6 : 1));
    this.disc.setVisible(true).setDepth(z + 0.1).setPosition(x, y).setDisplaySize(R * 2.02, R * 2.02);
    // 展开的一下：黑圆后面涨开一团亮光，不盖住黑
    const pop = s.fly ? 0 : Math.max(0, 1 - s.age / 0.45);
    this.bloom.setVisible(!s.fly).setPosition(x, y).setDisplaySize(R * (5 + 4 * pop), R * (5 + 4 * pop)).setAlpha(0.3 * g + 0.7 * pop);
    // 两道光：外面一层宽的，里面一层细的白芯；后面拖一片扇面
    const from = R * 0.9, len = Math.max(1, s.arm - from), tall = s.half * 2 * 3.1;
    for (let i = 0; i < 2; i++) {
      const a = s.a + i * Math.PI, ca = Math.cos(a), sa = Math.sin(a), on = g > 0.02, flick = 0.95 + 0.05 * Math.sin(t * 37 + i * 2);
      this.jets[i].setVisible(on).setPosition(x + ca * from, y + sa * from).setRotation(a).setDisplaySize(len * 1.2, tall).setAlpha(flick * g);
      this.cores[i].setVisible(on).setPosition(x + ca * from, y + sa * from).setRotation(a).setDisplaySize(len * 1.1, tall * 0.5).setAlpha(0.9 * g);
      this.beads[i].setVisible(on).setDepth(z + 0.2).setPosition(x + ca * R * 1.04, y + sa * R * 1.04).setDisplaySize(R * 0.95 * flick, R * 0.95 * flick).setTint(0xfff3cf).setAlpha(0.85 * g);
      this.fans[i].setVisible(on && (rich || i === 0)).setPosition(x, y).setRotation(a).setDisplaySize(s.arm * 1.05, (s.arm * 1.05 * 256) / 320).setAlpha(0.8 * g);
    }
    // 从外面绕着卷进来的光点，越近越亮越长
    this.motes.forEach((o, i) => {
      if (!g || (!rich && i % 3)) { o.setVisible(false); return; }
      const f = (t * 0.7 + i * 0.382) % 1, a = i * 2.4 + f * 3.2, d = R * (2.5 - 1.45 * f);
      o.setVisible(true).setPosition(x + Math.cos(a) * d, y + Math.sin(a) * d).setRotation(a + Math.PI / 2 + 0.35).setDisplaySize(16 + 40 * f, 9).setTint(f > 0.55 ? 0xffe9b0 : 0xa27bff).setAlpha(Math.sin(Math.PI * f) * g);
    });
  }
}
