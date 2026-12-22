// 诅咒宝箱（T-094，Claude 美术）：和普通精英箱同一种暗色箱体，但用暗铜锁链、紫红裂缝和凸出的封印区别风险。
// 轮廓：箱盖斜着顶开、四角带铜刺、正面一枚大圆锁，灰度下也和方方正正的普通箱不一样。触发时封印碎开。
import { poly, line, mix, clamp01, burst, rangeRing } from './common.js';
import { Settings } from '../settings.js';

const CURSE = 0xff4fae, HOT = 0xffd3ec, COPPER = 0xa9714a, COPPER_HI = 0xe2ad7c, COPPER_LO = 0x55331f;

// 一节节的锁链：从 a 到 b，中间下垂 sag
function chain(g, a, b, sag, n) {
  for (let i = 0; i <= n; i++) {
    const k = i / n, x = a[0] + (b[0] - a[0]) * k, y = a[1] + (b[1] - a[1]) * k + Math.sin(k * Math.PI) * sag;
    const w = i % 2 ? 4 : 7, h = i % 2 ? 7 : 5;
    g.fillStyle(COPPER_LO, 1).fillEllipse(x, y + 1.5, w * 2 - 2, h * 2 - 2);
    g.lineStyle(2.6, i % 2 ? COPPER : COPPER_HI, 1).strokeEllipse(x, y, w * 2 - 3, h * 2 - 3);
  }
}

export class CursedChestView {
  constructor(gs, x, y, r, name) {
    this.r = r;
    this.t = 0;
    this.glow = gs.add.image(0, -14, 'glow').setTint(CURSE).setBlendMode(Phaser.BlendModes.ADD);
    this.g = gs.add.graphics();
    this.box = gs.add.container(x, y, [this.glow, this.g, name]);
    this.update(0, 999);
  }

  update(dt, d) {
    this.t += dt;
    const t = this.t, g = this.g, near = clamp01((250 - d) / (250 - this.r));
    const leak = 0.5 + 0.3 * Math.sin(t * 2.1) + 0.12 * Math.sin(t * 5.3) + 0.4 * near;
    const shake = near > 0.35 ? Math.sin(t * 46) * 2.4 * near : 0;
    const open = 3 + 5 * near; // 盖子被顶开的缝
    g.clear();
    rangeRing(g, this.r, t, near, 0xb0347e, HOT);
    g.fillStyle(0x02040c, 0.55).fillEllipse(0, 24, 112, 30);
    // 箱体
    const body = [[-42, -8], [42, -8], [37, 26], [-37, 26]];
    poly(g, body, 0x241a33);
    poly(g, [[-42, -8], [-14, -8], [-13, 26], [-37, 26]], 0x33244a);
    // 裂缝里的紫红光
    const crack = mix(CURSE, HOT, clamp01(leak - 0.5));
    line(g, [[-30, -6], [-24, 4], [-31, 11], [-25, 25]], 3, crack, clamp01(leak));
    line(g, [[29, -6], [23, 5], [31, 13], [27, 25]], 3, crack, clamp01(leak));
    line(g, [[-24, 4], [-15, 8]], 2, crack, clamp01(leak));
    line(g, [[23, 5], [15, 1]], 2, crack, clamp01(leak));
    line(g, body, 3, COPPER, 1, true);
    // 盖子缝漏光 + 斜着的箱盖（右边顶得更高）
    poly(g, [[-41, -9], [41, -9], [41, -12 - open * 1.6], [-41, -10 - open * 0.4]], crack, clamp01(leak));
    const l = -10 - open * 0.4, r = -12 - open * 1.6;
    const lid = [[-45, l], [-36, l - 22], [32, r - 23], [45, r]];
    poly(g, lid, 0x2d2140);
    poly(g, [[-45, l], [-36, l - 22], [-10, l - 23], [-12, l - 1]], 0x412f5e);
    line(g, lid, 3, COPPER, 1, true);
    line(g, [[-36, l - 22], [32, r - 23]], 2, COPPER_HI, 1);
    // 四角的铜刺
    for (const [px, py, sx, sy] of [[-36, l - 22, -1, -1], [32, r - 23, 1, -1], [-39, 20, -1, 0.35], [39, 20, 1, 0.35]]) {
      poly(g, [[px - 5 * sx, py + 4], [px + 15 * sx, py + 13 * sy], [px + 3 * sx, py + 8]], COPPER);
      line(g, [[px - 5 * sx, py + 4], [px + 15 * sx, py + 13 * sy]], 1.6, COPPER_HI);
    }
    // 锁链交叉勒住箱子，中间大圆锁
    chain(g, [-43, l - 4], [36, 23], 3, 9);
    chain(g, [43, r - 2], [-36, 23], 3, 9);
    const lx = shake, ly = 5 + Math.abs(shake) * 0.4;
    g.lineStyle(5, COPPER_LO, 1).beginPath().arc(lx, ly - 13, 9, Math.PI, 0).strokePath();
    g.lineStyle(2.4, COPPER_HI, 1).beginPath().arc(lx, ly - 13, 9, Math.PI, 0).strokePath();
    g.fillStyle(COPPER_LO, 1).fillCircle(lx, ly + 1, 18);
    g.lineStyle(3.5, COPPER_HI, 1).strokeCircle(lx, ly, 16.5);
    g.fillStyle(0x1a1026, 1).fillCircle(lx, ly, 13);
    poly(g, [[lx, ly - 10], [lx + 7, ly], [lx, ly + 10], [lx - 7, ly]], crack, clamp01(leak + 0.2));
    poly(g, [[lx, ly - 5], [lx + 3, ly], [lx, ly + 5], [lx - 3, ly]], 0x1a1026, 1);
    this.glow.setPosition(0, -12).setScale(1.05 + 0.2 * near).setAlpha((Settings.fxMul > 0.5 ? 0.26 : 0.14) * leak + 0.16 * near);
  }

  // 触发：封印碎成几块飞开
  static trigger(gs, x, y, r, depth) {
    const n = Settings.fxMul > 0.5 ? 11 : 6;
    return burst(gs, depth, 0.45, (g, k) => {
      const e = 1 - (1 - k) ** 2;
      g.lineStyle(5 * (1 - k) + 1, HOT, 1 - k).strokeCircle(x, y + 5, 16 + 60 * e);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + 0.3, d = 14 + e * (52 + (i % 3) * 16), s = (9 - (i % 3) * 2) * (1 - k * 0.6), q = a + k * 5;
        const cx = x + Math.cos(a) * d, cy = y + 5 + Math.sin(a) * d + 26 * k * k;
        poly(g, [0, 2.2, 4.1].map((o) => [cx + Math.cos(q + o) * s, cy + Math.sin(q + o) * s]), i % 2 ? COPPER_HI : CURSE, 1 - k * 0.7);
      }
    });
  }
}
