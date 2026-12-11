// 游戏入口：竖屏 720x1280 设计分辨率，按屏幕等比缩放。
import { BootScene } from './scenes/BootScene.js';

export const GAME_WIDTH = 720;
export const GAME_HEIGHT = 1280;

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#0d0f1a',
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  input: { activePointers: 2 },
  scene: [BootScene],
});
