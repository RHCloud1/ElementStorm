// 元素祭坛（T-093，Claude 美术）：三块深靛石台托起悬浮的切面晶簇，青白高光；靠近时晶面依次亮；触发时光点收拢。
// 晶簇是「一高两矮、带斜切肩」的轮廓，比经验晶体大四倍以上，下面有石台，不会认错。
import { poly, line, mix, clamp01, burst, rangeRing } from './common.js';
import { Settings } from '../settings.js';

const CYAN = 0x8fe6ff, WHITE = 0xf4fdff;

// 一根晶柱：(x, y) 底尖，h 高，w 半宽，lean 倾斜；lit 0～1 从左到右、从下到上依次亮
function crystal(g, x, y, h, w, lean, lit) {
  const top = [x + lean, y - h], bot = [x, y];
  const up = y - h * 0.72, lo = y - h * 0.2, k = (yy) => lean * ((y - yy) / h);
  const L1 = [x - w + k(up), up], M1 = [x - w * 0.25 + k(up), up + h * 0.07], R1 = [x + w + k(up), up];
  const L0 = [x - w * 0.8 + k(lo), lo], M0 = [x - w * 0.2 + k(lo), lo + h * 0.06], R0 = [x + w * 0.8 + k(lo), lo];
  const on = (i) => clamp01(lit * 6 - i);
  const face = (pts, base, i) => poly(g, pts, mix(base, WHITE, on(i) * 0.45));
  face([L0, M0, bot], 0x173266, 0);
  face([M0, R0, bot], 0x245a9c, 1);
  face([L1, M1, M0, L0], 0x2a62ad, 2);
  face([M1, R1, R0, M0], 0x58b4e6, 3);
  face([top, L1, M1], 0x6fc7f2, 4);
  face([top, M1, R1], 0xc2f3ff, 5);
  line(g, [top, L1, L0, bot, R0, R1], 1.6, WHITE, 0.75, true);
  line(g, [top, M1, M0, bot], 1.2, WHITE, 0.45);
}

// 石台：厚板，顶面亮、正面暗、上沿一道高光
function slab(g, x, y, w, near) {
  const h = 13, d = w * 0.34;
  poly(g, [[x - w, y], [x - w * 0.72, y + d], [x + w * 0.72, y + d], [x + w, y], [x + w, y + h], [x + w * 0.72, y + d + h], [x - w * 0.72, y + d + h], [x - w, y + h]], 0x121834);
  poly(g, [[x - w, y], [x - w * 0.62, y - d], [x + w * 0.62, y - d], [x + w, y], [x + w * 0.72, y + d], [x - w * 0.72, y + d]], 0x33427e);
  line(g, [[x - w, y], [x - w * 0.72, y + d], [x + w * 0.72, y + d], [x + w, y]], 2, 0x7f9be0, 0.9);
  line(g, [[x - w * 0.3, y], [x, y + d * 0.45], [x + w * 0.3, y]], 2, mix(0x4a66b8, CYAN, near), 0.5 + 0.5 * near);
}

export class AltarView {
  constructor(gs, x, y, r, name) {
    this.r = r;
    this.t = 0;
    this.glow = gs.add.image(0, -44, 'glow').setTint(CYAN).setBlendMode(Phaser.BlendModes.ADD);
    this.g = gs.add.graphics();
    this.box = gs.add.container(x, y, [this.glow, this.g, name]);
    this.update(0, 999);
  }

  // d：玩家到中心的距离
  update(dt, d) {
    this.t += dt;
    const t = this.t, g = this.g, near = clamp01((250 - d) / (250 - this.r));
    const bob = Math.sin(t * 1.8) * 4 - near * 5;
    g.clear();
    rangeRing(g, this.r, t, near, 0x3f9fd8, WHITE);
    g.fillStyle(0x02040c, 0.5).fillEllipse(0, 14, 104, 38);
    slab(g, -25, -3, 21, near);
    slab(g, 25, -3, 21, near);
    slab(g, 0, 11, 25, near);
    // 石台到晶簇的一缕光
    poly(g, [[-15, 6], [15, 6], [7, -14 + bob], [-7, -14 + bob]], CYAN, 0.1 + 0.2 * near);
    crystal(g, -15, -14 + bob * 0.8, 42, 9, -9, clamp01(near * 1.6));
    crystal(g, 15, -13 + bob * 0.7, 34, 8, 9, clamp01(near * 1.6 - 0.25));
    crystal(g, 0, -10 + bob, 72, 14, 1, clamp01(near * 1.6 - 0.45));
    this.glow.setPosition(0, -44 + bob).setScale(1.1 + 0.25 * near).setAlpha((Settings.fxMul > 0.5 ? 0.34 : 0.2) + 0.3 * near);
  }

  // 触发：光点从范围圈收拢到晶簇
  static trigger(gs, x, y, r, depth) {
    const n = Settings.fxMul > 0.5 ? 20 : 8;
    return burst(gs, depth, 0.42, (g, k) => {
      const e = k * k;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + e * 1.4, d = r * (1 - e) * (i % 2 ? 1 : 0.8);
        g.fillStyle(i % 3 ? CYAN : WHITE, 0.9).fillCircle(x + Math.cos(a) * d, y - 40 * e + Math.sin(a) * d, 4.5 - 2 * e);
      }
      g.lineStyle(3, WHITE, 0.7 * (1 - k)).strokeCircle(x, y - 40 * e, r * (1 - e));
    });
  }
}
