// 启动场景：用代码画出所有占位贴图（后期 P7 可替换为图片素材，key 保持不变即可），然后进入游戏。
import { COLORS } from '../config/game.js';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create() {
    const g = this.make.graphics({ x: 0, y: 0, add: false });
    const tex = (key, w, h, draw) => {
      g.clear();
      draw(g);
      g.generateTexture(key, w, h);
    };

    // 地面：128x128 可平铺，带随机草点
    tex('ground', 128, 128, (g) => {
      g.fillStyle(COLORS.ground, 1).fillRect(0, 0, 128, 128);
      g.fillStyle(COLORS.groundDot, 1);
      for (let i = 0; i < 14; i++) {
        const x = Math.random() * 124;
        const y = Math.random() * 124;
        g.fillRect(x, y, 3, 6);
      }
    });

    // 玩家：白色法袍 + 胸口元素核心
    tex('player', 56, 56, (g) => {
      g.fillStyle(0x000000, 0.35).fillEllipse(28, 50, 36, 10);
      g.fillStyle(0xf5f0e6, 1).fillCircle(28, 26, 22);
      g.lineStyle(3, 0x2a2440, 1).strokeCircle(28, 26, 22);
      g.fillStyle(0xff8a3d, 1).fillCircle(28, 28, 8);
      g.fillStyle(0xfff3c4, 1).fillCircle(28, 28, 4);
      g.fillStyle(0x2a2440, 1).fillCircle(21, 19, 3).fillCircle(35, 19, 3);
    });

    // 史莱姆
    tex('slime', 48, 44, (g) => {
      g.fillStyle(0x000000, 0.3).fillEllipse(24, 40, 34, 8);
      g.fillStyle(0x5fcf6a, 1).fillEllipse(24, 24, 44, 34);
      g.lineStyle(3, 0x1f4a26, 1).strokeEllipse(24, 24, 44, 34);
      g.fillStyle(0xffffff, 1).fillCircle(17, 21, 5).fillCircle(31, 21, 5);
      g.fillStyle(0x1f2a20, 1).fillCircle(18, 22, 2.5).fillCircle(32, 22, 2.5);
    });

    // 蝙蝠
    tex('bat', 56, 36, (g) => {
      g.fillStyle(0x7a4fd6, 1);
      g.fillTriangle(2, 8, 22, 14, 18, 30);
      g.fillTriangle(54, 8, 34, 14, 38, 30);
      g.fillCircle(28, 18, 12);
      g.lineStyle(2, 0x2c1a52, 1).strokeCircle(28, 18, 12);
      g.fillStyle(0xffe066, 1).fillCircle(23, 16, 3).fillCircle(33, 16, 3);
    });

    // 火球
    tex('fireball', 36, 36, (g) => {
      g.fillStyle(0xff6a2b, 0.45).fillCircle(18, 18, 17);
      g.fillStyle(0xff9a3d, 1).fillCircle(18, 18, 11);
      g.fillStyle(0xfff3c4, 1).fillCircle(18, 18, 5);
    });

    // 爆炸用的白色实心圆（运行时着色）
    tex('blast', 128, 128, (g) => {
      g.fillStyle(0xffffff, 0.5).fillCircle(64, 64, 64);
      g.fillStyle(0xffffff, 1).fillCircle(64, 64, 44);
    });

    // 粒子
    tex('px', 10, 10, (g) => {
      g.fillStyle(0xffffff, 1).fillCircle(5, 5, 5);
    });

    // 经验球（菱形）
    tex('gem', 22, 28, (g) => {
      g.fillStyle(COLORS.xp, 1).fillTriangle(11, 0, 22, 14, 11, 28).fillTriangle(11, 0, 0, 14, 11, 28);
      g.fillStyle(0xd8f3ff, 1).fillTriangle(11, 3, 16, 14, 11, 14);
    });

    g.destroy();
    this.scene.start('Game');
  }
}
