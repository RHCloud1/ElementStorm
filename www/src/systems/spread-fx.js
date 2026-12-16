import { DEPTH } from '../config/game.js';
import { Settings } from './settings.js';

/**
 * @module M06
 * @feature ES-VFX-24
 * @owner Codex
 * @status REVIEW
 * @contract 传染的毒滴与扩散的风卷只读取触发时坐标，不持有敌人、不延后状态、不取逻辑随机数。
 * @depends Combat.update, StatusSystem.contagion, Reactions.swirl
 * @verify check-ledger / check-active / Chrome 固定目标对照
 * @evidence D24
 * @completed pending
 */
const TAU = 2 * Math.PI;

export class SpreadFx {
  constructor(scene) {
    this.g = scene.add.graphics().setDepth(DEPTH.effect).setBlendMode(Phaser.BlendModes.ADD);
    this.slots = Array.from({ length: 24 }, () => ({}));
    this.count = 0;
  }

  emit(from, to, color, poison = false) {
    const limit = Settings.fxMul > 0.5 ? 24 : 10;
    if (this.count >= limit) return;
    const s = this.slots[this.count++];
    s.x = from.x;
    s.y = from.y;
    s.dx = to.x - s.x;
    s.dy = to.y - s.y;
    s.d = Math.hypot(s.dx, s.dy);
    s.angle = Math.atan2(s.dy, s.dx);
    s.seed = (to.serial || this.count) * 2.4;
    s.color = color;
    s.poison = poison;
    s.t = 0;
    s.flight = 0.105 + Math.min(0.115, s.d * 0.00061);
  }

  update(dt) {
    const g = this.g;
    g.clear();
    const high = Settings.fxMul > 0.5;
    for (let i = this.count - 1; i >= 0; i--) {
      const s = this.slots[i];
      s.t += dt;
      const u = s.t / s.flight;
      if (s.t >= s.flight + 0.14) {
        this.slots[i] = this.slots[--this.count];
        this.slots[this.count] = s;
        continue;
      }
      if (u >= 1) {
        // 到达后仅在受染边缘绽开，避免多目标时叠成白斑。
        const k = (s.t - s.flight) / 0.14;
        for (let j = 0; j < (high ? 5 : 3); j++) {
          const a = s.seed + j * 2.4, d = 6 + k * (13 + j * 2);
          g.fillStyle(s.color, 0.94 * (1 - k)).fillCircle(s.x + s.dx + d * Math.cos(a), s.y + s.dy + d * Math.sin(a), 3.8 - 2.5 * k);
        }
      } else if (s.poison) {
        // 毒液抛出，副滴比主滴稍慢，三颗的高度与横向散布不同。
        for (let j = 0; j < (high ? 3 : 1); j++) {
          const f = u - j * 0.105;
          if (f <= 0) continue;
          const h = 4 * f * (1 - f);
          const x = s.x + s.dx * f + h * (j === 1 ? 12 : j === 2 ? -9 : 0);
          const y = s.y + s.dy * f - h * Math.min(46, 11 + s.d * 0.26) * (1 - j * 0.19);
          const r = (j ? 3.4 : 7.2) * (0.6 + 0.4 * h);
          g.fillStyle(s.color, 0.14).fillCircle(x, y, r * 1.95);
          g.fillStyle(s.color, 0.82).fillCircle(x, y, r);
          if (!j) g.fillStyle(0xf2ffbd, 0.94).fillCircle(x - r * 0.28, y - r * 0.35, r * 0.34);
        }
      } else {
        // 风只显示局部旋动的月牙，随所携带状态着色，不连接两只怪。
        const h = Math.sin(Math.PI * u);
        const bend = Math.min(36, s.d * 0.24) * h;
        const x = s.x + s.dx * u - Math.sin(s.angle) * bend;
        const y = s.y + s.dy * u + Math.cos(s.angle) * bend;
        const size = (0.56 + h * 0.44) * Math.min(25, 7 + s.d * 0.11);
        const a = s.angle + 0.62 - 1.14 * u;
        const ax = Math.cos(a), ay = Math.sin(a);
        // 流线朝传播方向展开，两端削尖，侧面带一缕同向薄雾。
        for (let j = 0; j < (high ? 2 : 1); j++) {
          const len = j ? size * 0.7 : size;
          const width = j ? 2.6 : 6.2;
          const offset = j ? -9 : 0;
          g.fillStyle(j ? 0x9affdf : s.color, j ? 0.68 : 0.92);
          g.beginPath();
          for (let n = 0; n < 16; n++) {
            const t = n <= 8 ? n / 8 : (16 - n) / 8;
            const along = (2 * t - 1) * len;
            const across = offset + len * 1.8 * (t - 0.48) ** 2 - (n <= 8 ? 0 : width * 4 * t * (1 - t));
            const px = x + ax * along - ay * across, py = y + ay * along + ax * across;
            if (!n) g.moveTo(px, py);
            else g.lineTo(px, py);
          }
          g.closePath().fillPath();
        }
        if (high) {
          g.fillStyle(s.color, 0.19).fillCircle(x, y, 10);
          g.fillStyle(0xfffada, 0.92).fillCircle(x + ax * size * 0.4 + ay * 3, y + ay * size * 0.4 - ax * 3, 2.2);
        }
      }
    }
  }
}
