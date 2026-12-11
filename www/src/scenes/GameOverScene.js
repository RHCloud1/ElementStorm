// 结算界面：死亡或胜利后显示本局数据，"再来一局"重新开始。
// P4 在这里加入复活（复活币 / 魔晶）和金币结算。
// 启动参数：{ victory, time, kills, level, onRestart() }
import { GAME_WIDTH, GAME_HEIGHT } from '../config/game.js';
import { formatTime } from '../core/math.js';

export class GameOverScene extends Phaser.Scene {
  constructor() {
    super('GameOver');
  }

  create(data) {
    const cx = GAME_WIDTH / 2;
    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.75).setOrigin(0, 0);

    this.add.text(cx, 380, data.victory ? '胜利！' : '你倒下了', {
      fontFamily: 'sans-serif', fontSize: '76px', fontStyle: 'bold',
      color: data.victory ? '#ffe27a' : '#ff6b6b', stroke: '#000000', strokeThickness: 6,
    }).setOrigin(0.5);

    const lines = [
      `存活时间  ${formatTime(data.time)}`,
      `击杀数量  ${data.kills}`,
      `达到等级  ${data.level}`,
    ];
    lines.forEach((t, i) => {
      this.add.text(cx, 520 + i * 60, t, {
        fontFamily: 'sans-serif', fontSize: '34px', color: '#e6e8f5',
      }).setOrigin(0.5);
    });

    // 按钮
    const btn = this.add.container(cx, 860);
    const bg = this.add.rectangle(0, 0, 380, 110, 0xff8a3d, 1).setStrokeStyle(4, 0xffffff, 0.6);
    const label = this.add.text(0, 0, '再来一局', {
      fontFamily: 'sans-serif', fontSize: '40px', fontStyle: 'bold', color: '#1a1020',
    }).setOrigin(0.5);
    btn.add([bg, label]);
    btn.setSize(380, 110).setInteractive({ useHandCursor: true });

    const openedAt = this.time.now;
    let armed = false;
    btn.on('pointerdown', () => { armed = true; btn.setScale(0.96); });
    btn.on('pointerout', () => { armed = false; btn.setScale(1); });
    btn.on('pointerup', () => {
      btn.setScale(1);
      if (!armed || this.time.now - openedAt < 400) return;
      armed = false;
      data.onRestart();
    });
  }
}
