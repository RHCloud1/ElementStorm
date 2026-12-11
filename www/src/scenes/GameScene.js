// 主场景：只负责创建各系统，并在每帧按固定顺序调用它们。具体逻辑都在 systems/ 等模块里。
import { GAME_WIDTH, GAME_HEIGHT, DEPTH, LIMITS, SPATIAL_CELL } from '../config/game.js';
import { SpatialGrid } from '../core/spatial-grid.js';
import { Player } from '../entities/player.js';
import { InputController } from '../systems/input.js';
import { EnemyManager } from '../systems/enemy-manager.js';
import { Spawner } from '../systems/spawner.js';
import { Combat } from '../systems/combat.js';
import { WeaponManager } from '../weapons/weapon-manager.js';
import { XpSystem } from '../systems/xp.js';
import { UpgradeSystem } from '../systems/upgrades.js';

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
    this.grid = new SpatialGrid(SPATIAL_CELL);
    this.enemies = new EnemyManager(this, this.player, this.grid);
    this.spawner = new Spawner(this, this.enemies, this.player);
    this.combat = new Combat(this, this.enemies, this.run);
    this.weapons = new WeaponManager({
      scene: this, player: this.player, enemies: this.enemies, grid: this.grid, combat: this.combat,
    });
    this.weapons.add('fireball'); // P4 改为按所选角色的起始技能
    this.xp = new XpSystem(this, this.player, this.run);
    this.upgrades = new UpgradeSystem(this.player, this.weapons);
    this.combat.onKill((e) => this.xp.drop(e.x, e.y, e.xpValue));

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

    this.spawner.update(dt, run.time);
    this.enemies.update(dt);
    this.weapons.update(dt);
    this.combat.update(dt);
    this.xp.update(dt);

    if (!this.player.alive) {
      this.onPlayerDeath();
      return;
    }

    const cam = this.cameras.main;
    this.ground.tilePositionX = cam.scrollX;
    this.ground.tilePositionY = cam.scrollY;

    if (this.xp.pending > 0) this.openLevelUp();
  }

  openLevelUp() {
    const choices = this.upgrades.choices(3);
    this.scene.pause();
    this.scene.launch('LevelUp', {
      choices,
      level: this.run.level - this.xp.pending + 1,
      onPick: (choice) => {
        this.upgrades.apply(choice);
        this.xp.pending--;
        this.scene.stop('LevelUp');
        this.scene.resume(); // 还有待选升级时，下一帧会再次打开
      },
    });
  }

  onPlayerDeath() {
    this.run.over = true; // P1.6 接入结算界面
  }
}
