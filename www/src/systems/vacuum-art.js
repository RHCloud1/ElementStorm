import { DEPTH } from '../config/game.js';
import { Settings } from './settings.js';

const { sin, cos, min, max, exp, PI } = Math;
const W = 900, CENTER = 178, TILT = 1.13;
const KEY = 'vacuum-horizon-02';
const bell = d => exp(-d * d);
const edge = x => (7.8 + 36 * bell((x - CENTER) / 50)) * min(1, max(0, x - 19) / 38);

// 静态光晕与弯曲边界由 tools/art/vacuum-horizon.mjs 离线烘焙。
// 运动亮斑在盘面上绕行，远侧穿过黑芯时消失。
function orbitPoint(a, radius) {
  const dx = cos(a) * radius, dy = sin(a) * radius / 4;
  return [CENTER + dx * cos(TILT) - dy * sin(TILT), dx * sin(TILT) + dy * cos(TILT)];
}

/**
 * @module M06
 * @feature ES-VFX-26
 * @owner Codex
 * @status REVIEW
 * @contract 只绘制真空射线；不更改索敌、穿透、聚怪或伤害计时。
 * @depends Laser.update / Settings.fxMul
 * @verify check-fusions / check-starter / 固定靶逐帧对照
 * @evidence D26 v2 · 270 帧固定靶对照，血量、位移、目标与伤害倒计时相同
 * @completed pending
 */
export class VacuumArt {
  constructor(scene) {
    const z = DEPTH.projectile + 2.2;
    this.base = scene.add.image(0, 0, KEY).setOrigin(0, 0.5).setDepth(z);
    this.flow = scene.add.graphics().setDepth(z + 0.1).setBlendMode(Phaser.BlendModes.ADD);
    this.lights = Array.from({ length: 9 }, () => scene.add.image(0, 0, 'glow')
      .setBlendMode(Phaser.BlendModes.ADD).setDepth(z + 0.2).setVisible(false));
  }

  hide() {
    this.base.setVisible(false);
    this.flow.setVisible(false);
    for (const light of this.lights) light.setVisible(false);
  }

  draw(b, x, y, angle, len, distance, rw, t) {
    const detail = Settings.fxMul > 0.5;
    const sx = len / W, sy = (0.7 + rw * 0.125 + 0.038 * sin(10.6 * t)) * min(1, 0.52 + b.focusT * 6);
    const pulse = 1 + 0.045 * sin(t * 13);
    const ca = cos(angle), sa = sin(angle);
    this.base.setPosition(x, y).setRotation(angle).setScale(sx, sy).setVisible(true);
    const g = this.flow.clear().setPosition(x, y).setRotation(angle).setScale(sx, sy).setVisible(true);
    const glow = (i, u, v, w, h, tint, alpha, turn = 0) => {
      this.lights[i].setPosition(x + u * sx * ca - v * sy * sa, y + u * sx * sa + v * sy * ca)
        .setRotation(angle + turn).setDisplaySize(w, h).setTint(tint).setAlpha(alpha).setVisible(true);
    };
    const origin = min(32, distance * 0.5);
    b.bloom.setPosition(x + origin * ca, y + origin * sa).setTint(0x3425b8).setScale((len - origin) / 64, 4.4 * rw).setAlpha(0.41 * pulse);
    b.outer.setTint(0x6e39ff).setScale(len / 64, 2.7 * rw).setAlpha(0.44);
    b.inner.setTint(0xffbe3c).setScale(len / 64, 1.8 * rw).setAlpha(0.64);
    b.impact.setTint(0xffc64d).setScale(1.25 * pulse).setAlpha(0.83);
    glow(0, 30, 0, 83, 82, 0xffb51b, 0.98);
    glow(1, 30, 0, 15, 109 * pulse, 0xffe098, 0.95);
    glow(2, distance / sx, 0, 14, 122 * pulse, 0xffe398, 0.94);

    // 两侧高光沿弧形边缘快速汇向远端，越过视界时明显弯折。
    for (let j = 0; j < 4; j++) {
      const side = j % 2 ? 1 : -1;
      const phase = (t * 0.84 + j * 0.25) % 1;
      const head = phase * (W - 40) + 40;
      const k = min(1, phase * 9, (1 - phase) * 9);
      const dy = side * (edge(head) + 6);
      const slope = Math.atan2(side * (edge(head + 2) - edge(head - 2)), 4);
      glow(j + 3, head, dy, 146, 76, 0xffcf47, k * 0.98, slope);
      const n = detail ? 16 : 8;
      for (let i = 0; i < n; i++) {
        const a = head - 138 * i / n, z = a - 138 / n;
        if (z < 32) break;
        const band = 3 + 18 * (i / n) ** 2;
        g.lineStyle(5 * (1 - i / n), 0xffe280, k * (1 - i / n))
          .lineBetween(a, side * (edge(a) + band), z, side * (edge(z) + 3 + 18 * ((i + 1) / n) ** 2));
      }
    }

    // 前盘的亮弧与金色射线交接。后盘始终低亮度，不穿过暗核。
    for (let j = 0; j < 2; j++) {
      const angle0 = t * 10.6 + j * PI;
      const [u, v] = orbitPoint(angle0, 96);
      const vis = max(0, sin(angle0));
      glow(j + 7, u, v, 140, 62, 0xffdd54, vis, TILT);
      const n = detail ? 28 : 14;
      for (let i = 0; i < n; i++) {
        const a = angle0 - i * 2.2 / n;
        if (sin(a) <= 0) continue;
        const [ax, ay] = orbitPoint(a, 96);
        const [bx, by] = orbitPoint(a - 2.2 / n, 96);
        g.lineStyle(6 * (1 - i / n), 0xffe282, sin(a) * (1 - i / n)).lineBetween(ax, ay, bx, by);
      }
    }
  }
}
