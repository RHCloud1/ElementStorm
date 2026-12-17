import { DEPTH } from '../config/game.js';
import { Settings } from './settings.js';

const KEY = 'vacuum-soft-profile';
const R = 96;

// 在中心线两侧镜像同一条渐变。只生成一次，沿射线方向不改变任何颜色或宽度。
function profile(scene) {
  if (scene.textures.exists(KEY)) return;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = R * 2;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, R * 2);
  const stops = [
    [0, '#141225'], [4, '#1c1932'], [6, '#403751'], [8, '#a59bb0'],
    [10, '#e9dcd0'], [12, '#fff2dc'], [15, '#ffe7c8ee'], [20, '#f3dbcaad'],
    [27, '#b6a5e868'], [41, '#655ac139'], [68, '#39337511'], [96, '#26285600'],
  ];
  for (const [d, color] of stops) {
    grad.addColorStop((R + d) / (2 * R), color);
    if (d) grad.addColorStop((R - d) / (2 * R), color);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // 起点柔化，避免发射口出现横切的矩形亮边。
  const fade = ctx.createLinearGradient(0, 0, 13, 0);
  fade.addColorStop(0, 'rgba(0,0,0,0)');
  fade.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  scene.textures.addCanvas(KEY, canvas);
}

/**
 * @module M06
 * @feature ES-VFX-26
 * @owner Codex
 * @status REVIEW
 * @contract 真空射线专用。只读几何与表现时间，黑芯等宽，左右高光共用相位。
 * @depends Laser.update / Settings.fxMul
 * @verify check-fusions / check-starter / 固定靶逐帧对照
 * @evidence D26 v3
 * @completed pending
 */
export class VacuumArt {
  constructor(scene) {
    profile(scene);
    const z = DEPTH.projectile + 2.2;
    this.base = scene.add.image(0, 0, KEY).setOrigin(0, 0.5).setDepth(z);
    this.lights = Array.from({ length: 10 }, () => scene.add.image(0, 0, 'glow')
      .setBlendMode(Phaser.BlendModes.ADD).setDepth(z + 0.1).setVisible(false));
  }

  hide() {
    this.base.setVisible(false);
    for (const light of this.lights) light.setVisible(false);
  }

  draw(b, x, y, angle, len, distance, rw, t) {
    const ca = Math.cos(angle), sa = Math.sin(angle);
    const scale = 0.62 + rw * 0.158;
    const root = Math.min(21, distance * 0.36);
    this.base.setPosition(x, y).setRotation(angle)
      .setDisplaySize(len, 2 * R * scale).setVisible(true);
    // 原有贴图只负责漫射光，中央轮廓在普通混合层绘制。
    b.bloom.setTint(0x5148b2).setScale(len / 64, 4.3 * rw).setAlpha(0.34);
    b.outer.setTint(0xd0c3ec).setScale(len / 64, 2.05 * rw).setAlpha(0.28);
    b.inner.setTint(0xffe5bf).setScale(len / 64, 1.66 * rw).setAlpha(0.39);
    b.impact.setTint(0x988ceb).setScale(0.92).setAlpha(0.49);

    const light = (i, u, v, width, height, tint, alpha) => {
      this.lights[i].setPosition(x + ca * u - sa * v, y + sa * u + ca * v)
        .setRotation(angle).setDisplaySize(width, height).setTint(tint).setAlpha(alpha).setVisible(true);
    };
    light(0, root, 0, 54, 64, 0xffead2, 0.72);
    light(1, distance, 0, 21, 83, 0xfff1d8, 0.68);
    const high = Settings.fxMul > 0.5;
    for (let i = 0; i < 2; i++) {
      const f = (t * 0.89 + i * 0.5) % 1;
      const u = root + f * (len - root);
      const strength = Math.min(1, f * 7, (1 - f) * 7);
      for (let j = 0; j < 2; j++) {
        const sign = j ? -1 : 1;
        const idx = 2 + 4 * i + j;
        light(idx, u, sign * 23 * scale, 204, 47 * scale, 0xffe9cd, 0.31 * strength);
        if (high) light(idx + 2, u - 27, sign * 33 * scale, 142, 14 * scale, 0xc4baff, 0.26 * strength);
        else this.lights[idx + 2].setVisible(false);
      }
    }
  }
}
