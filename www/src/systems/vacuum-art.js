import { DEPTH } from '../config/game.js';
import { Settings } from './settings.js';

const TAU = Math.PI * 2;
const { sin, cos, min, max } = Math;

// 尖尾的吸积流，坐标以射线为横轴。沿贝塞尔曲线取样，避免长直光条。
function wisp(g, x, y, cx, cy, end, edge, width, tint, opacity) {
  const dx = end - x, dy = edge - y;
  const inv = width / (Math.hypot(dx, dy) || 1);
  g.fillStyle(tint, opacity).beginPath();
  for (let i = 0; i < 16; i++) {
    const u = i <= 8 ? i / 8 : 2 - i / 8, h = 1 - u;
    const w = u * h * inv * (i <= 8 ? 2 : -2);
    const a = x * h * h + 2 * cx * h * u + end * u * u - dy * w;
    const b = y * h * h + 2 * cy * h * u + edge * u * u + dx * w;
    if (i) g.lineTo(a, b);
    else g.moveTo(a, b);
  }
  g.closePath().fillPath();
}

function star(g, x, y, r, color, alpha) {
  g.fillStyle(color, alpha);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2, dx = cos(a), dy = sin(a);
    const size = i % 2 ? r : r * 0.62;
    g.fillTriangle(x + dx * size, y + dy * size, x - dy * 2, y + dx * 2, x + dy * 2, y - dx * 2);
  }
}

/**
 * @module M06
 * @feature ES-VFX-26
 * @owner Codex
 * @status REVIEW
 * @contract 真空射线专用。只读光束几何、专注时间与吸引宽度，不保留敌人引用或使用逻辑随机数。
 * @depends Laser.update / Settings.fxMul
 * @verify check-fusions / check-starter / 固定靶逐帧对照
 * @evidence D26
 * @completed pending
 */
export class VacuumArt {
  constructor(scene) {
    this.core = scene.add.graphics().setDepth(DEPTH.projectile + 2.2);
    this.light = scene.add.graphics().setDepth(DEPTH.projectile + 2.3).setBlendMode(Phaser.BlendModes.ADD);
  }

  hide() {
    this.core.setVisible(false);
    this.light.setVisible(false);
  }

  draw(b, x, y, angle, len, distance, rw, time, pullWidth) {
    const q = Settings.fxMul, k = min(1, b.focusT / 0.07);
    const half = rw * 2.65 * k;
    const pulse = 0.94 + 0.06 * sin(time * 8);
    const core = this.core, g = this.light;
    core.clear().setPosition(x, y).setRotation(angle).setVisible(true);
    g.clear().setPosition(x, y).setRotation(angle).setVisible(true);

    // 暗紫外晕在普通混合的黑芯之后。命中点不再放额外的黑洞。
    b.bloom.setTint(0x5630ec).setScale(len / 64, 4.5 * rw).setAlpha(0.42 * pulse);
    b.outer.setTint(0x8b56ff).setScale(len / 64, 2.1 * rw).setAlpha(0.48);
    b.inner.setTint(0xff982f).setScale(len / 64, 1.32 * rw).setAlpha(0.44);
    b.impact.setTint(0xffb550).setScale(0.85 * pulse).setAlpha(0.74);

    // 金线在起束时分离，金色底层遮住紫色泛光，避免加色后泛白。
    const root = min(32, distance * 0.48);
    const border = 1.5 + rw * 0.78;
    core.fillStyle(0xffac32, 0.94).fillRect(root, -half - border, len - root, 2 * (half + border));
    core.fillStyle(0x060316, 1).fillRect(root, -half, len - root, 2 * half);
    const count = q > 0.8 ? 22 : q > 0.5 ? 13 : 6;
    for (const sign of [-1, 1]) {
      const edge = sign * half;
      g.fillStyle(0xff7624, 0.26).fillRect(root, edge + sign * 5 - 3, len - root, 6);
      g.fillStyle(0xfffaba, 0.81).fillRect(root, edge + sign * 1 - 1, len - root, 2);
      for (let i = 0; i < count; i++) {
        const seed = i * 2.399 + sign * 1.75;
        const t = (time * (0.89 + 0.3 * sin(seed)) + 1.5 + sin(seed * 5.73)) % 1;
        const base = 42 + (len - 110) * ((i * 0.75488 + (sign + 1) * 0.125) % 1);
        const span = min(pullWidth, 76 + 39 * cos(seed)) - half;
        if (span <= 0) continue;
        const vy = sign * span;
        const u = 1 - t, v = max(0, u - 0.28);
        const start = base + t * t * 60;
        const end = base + (1 - v) ** 2 * 60;
        const a = edge + vy * u * u, z = edge + vy * v * v;
        const alpha = sin(t * Math.PI);
        const tint = i % 4 ? 0x9f71ff : 0xffc25b;
        wisp(g, start, a, start + (end - start) * 0.23, z, end, z, 2.9 + 1.6 * sin(seed), tint, alpha * 0.61);
        if (q > 0.5) g.fillStyle(tint, alpha).fillCircle(end, z, 1.8);
      }
      // 沿边缘流动的细丝与不对称日冕，转向时跟随本帧坐标系。
      const bands = q > 0.5 ? 9 : 4;
      for (let i = 0; i < bands; i++) {
        const phase = (time * (0.24 + i * 0.013) + i * 0.37 + sign * 0.17 + 1) % 1;
        const tx = root + phase * (len - root - 142);
        const h = sign * (12 + 10 * sin(2.3 * i + time * 3 + sign));
        wisp(g, tx, edge, tx + 72, edge + h * 2, tx + 138, edge, i % 3 ? 1.7 : 6.5,
          i % 3 ? 0xffb945 : 0x8038ed, 0.74 * sin(phase * Math.PI));
      }
    }

    // 起点的光棱与锁定点的金色折射，黑芯在两者之间保持连续。
    const size = 14 + 2 * sin(time * 5);
    core.save().translateCanvas(root, 0);
    g.save().translateCanvas(root, 0);
    core.fillStyle(0x170930).fillTriangle(0, -size, 20, 0, 0, size);
    core.fillTriangle(0, -size, -10, 0, 0, size);
    g.lineStyle(2.2, 0xffcd65, 1).beginPath().moveTo(-10, 0).lineTo(0, -size).lineTo(20, 0).lineTo(0, size).closePath().strokePath();
    star(g, 0, 0, 21, 0xfff4bc, 1);
    for (let j = 0; j < 4; j++) {
      const a = time * 2.3 + j * TAU / 4;
      const r = 22 + 3 * sin(time * 6 + j);
      star(g, 6 + cos(a) * r * 0.42, sin(a) * r, 6, 0xffdf87, 0.9);
    }
    core.restore();
    g.restore();
    const hit = 1 - min(1, b.focusT / 0.18);
    star(g, distance, 0, 23 + 22 * hit + 4 * sin(time * 12), 0xffe79c, 0.96);
  }
}
