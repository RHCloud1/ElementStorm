// 主场景：只负责创建各系统，并在每帧按固定顺序调用它们。具体逻辑都在 systems/ 等模块里。
import { GAME_WIDTH, GAME_HEIGHT, DEPTH, LIMITS } from '../config/game.js';
import { Player } from '../entities/player.js';
import { InputController } from '../systems/input.js';

export class GameScene extends Phaser.Scene {
  constructor() {
    super('Game');
  }

  create() {
    // 局内状态（HUD、结算界面读取这里）
    this.run = {
      time: 0,
      kills: 0,
      level: 1,
      xp: 0,
      xpNext: 1,
      over: false,
    };

    // 无限地面：固定在屏幕上，纹理偏移跟随镜头
    this.ground = this.add.tileSprite(0, 0, GAME_WIDTH, GAME_HEIGHT, 'ground')
      .setOrigin(0, 0).setScrollFactor(0).setDepth(DEPTH.ground);

    this.player = new Player(this, 0, 0);
    this.inputCtl = new InputController(this);

    const cam = this.cameras.main;
    cam.startFollow(this.player.sprite, false, 1, 1);

    // 暂停（升级界面等）恢复后重置摇杆
    this.events.on('resume', () => this.inputCtl.reset());
    this.events.once('shutdown', () => this.inputCtl.destroy());
  }

  update(time, deltaMs) {
    const dt = Math.min(deltaMs / 1000, LIMITS.maxDt);
    const run = this.run;
    if (run.over) return;

    run.time += dt;

    const dir = this.inputCtl.getDirection();
    this.player.update(dt, dir);

    const cam = this.cameras.main;
    this.ground.tilePositionX = cam.scrollX;
    this.ground.tilePositionY = cam.scrollY;
  }
}
