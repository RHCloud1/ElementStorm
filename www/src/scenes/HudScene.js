// HUD：经验条、等级、计时、击杀数、玩家脚下血条。只读取 GameScene 的状态，不修改。
import { GAME_WIDTH, GAME_HEIGHT, COLORS, RUN_DURATION } from '../config/game.js';
import { formatTime } from '../core/math.js';

const XP_BAR_H = 18;
const HP_BAR_W = 70;
const HP_BAR_H = 9;

export class HudScene extends Phaser.Scene {
  constructor() {
    super('Hud');
  }

  create() {
    this.gs = this.scene.get('Game');

    // 暗角：最底层，压暗屏幕四周，把视线集中到中间
    this.add.image(0, 0, 'vignette').setOrigin(0, 0).setDisplaySize(GAME_WIDTH, GAME_HEIGHT);

    // 经验条
    this.add.rectangle(0, 0, GAME_WIDTH, XP_BAR_H, 0x000000, 0.6).setOrigin(0, 0);
    this.xpFill = this.add.rectangle(0, 0, GAME_WIDTH, XP_BAR_H, COLORS.xp, 1).setOrigin(0, 0);
    this.levelText = this.add.text(GAME_WIDTH - 12, XP_BAR_H + 8, '', {
      fontFamily: 'sans-serif', fontSize: '28px', fontStyle: 'bold', color: '#ffffff',
      stroke: '#000000', strokeThickness: 4,
    }).setOrigin(1, 0);

    this.timeText = this.add.text(GAME_WIDTH / 2, XP_BAR_H + 10, '', {
      fontFamily: 'sans-serif', fontSize: '40px', fontStyle: 'bold', color: '#ffffff',
      stroke: '#000000', strokeThickness: 5,
    }).setOrigin(0.5, 0);

    this.killText = this.add.text(12, XP_BAR_H + 8, '', {
      fontFamily: 'sans-serif', fontSize: '26px', color: '#ffffff',
      stroke: '#000000', strokeThickness: 4,
    }).setOrigin(0, 0);

    // 玩家脚下血条
    this.hpBg = this.add.rectangle(0, 0, HP_BAR_W + 4, HP_BAR_H + 4, 0x000000, 0.7).setOrigin(0.5);
    this.hpFill = this.add.rectangle(0, 0, HP_BAR_W, HP_BAR_H, COLORS.hp, 1).setOrigin(0, 0.5);
  }

  update() {
    const gs = this.gs;
    if (!gs || !gs.run || !gs.player) return;
    const run = gs.run;
    const p = gs.player;

    this.xpFill.scaleX = Math.min(1, run.xp / run.xpNext);
    this.levelText.setText(`Lv ${run.level}`);
    this.timeText.setText(formatTime(Math.min(run.time, RUN_DURATION)));
    this.killText.setText(`击杀 ${run.kills}`);

    // 镜头紧跟玩家，玩家始终在屏幕中央（读 camera.scrollX 会慢一帧导致血条抖动）
    const sx = GAME_WIDTH / 2;
    const sy = GAME_HEIGHT / 2 + p.radius + 16;
    this.hpBg.setPosition(sx, sy);
    this.hpFill.setPosition(sx - HP_BAR_W / 2, sy);
    this.hpFill.scaleX = Math.max(0, p.hp / p.stats.maxHp);
  }
}
