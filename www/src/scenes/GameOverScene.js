// 结算界面：死亡或胜利后显示本局数据，"再来一局"重新开始。
// P4 在这里加入复活（复活币 / 魔晶）和金币结算。
// 启动参数：{ victory, time, kills, level, onRestart(), onChangeWeapon() }
import { GAME_WIDTH, GAME_HEIGHT, FONT } from '../config/game.js';
import { HEX, CSS } from '../config/palette.js';
import { formatTime } from '../core/math.js';

const ADD = Phaser.BlendModes.ADD;

export class GameOverScene extends Phaser.Scene {
  constructor() {
    super('GameOver');
  }

  create(data) {
    const cx = GAME_WIDTH / 2;
    const accent = data.victory ? HEX.uiAccent : HEX.hp;
    const accentCss = data.victory ? CSS.uiAccent : CSS.hp;

    const backdrop = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, HEX.void, 0.86).setOrigin(0, 0).setAlpha(0);
    this.tweens.add({ targets: backdrop, alpha: 1, duration: 300 });

    this.add.image(cx, 380, 'glow').setTint(accent).setBlendMode(ADD).setScale(4, 1.6).setAlpha(0.16);
    this.add.text(cx, 380, data.victory ? '黎 明 已 至' : '你 倒 下 了', {
      fontFamily: FONT, fontSize: '66px', fontStyle: 'bold', color: accentCss,
    }).setOrigin(0.5).setPadding(30).setShadow(0, 0, accentCss, 24, false, true);

    // 数据面板
    const panelY = 600;
    this.add.rectangle(cx, panelY, 560, 240, HEX.uiPanel, 0.92).setStrokeStyle(2, HEX.uiBorder, 1);
    const stats = [
      ['存活时间', formatTime(data.time)],
      ['击杀数量', String(data.kills)],
      ['达到等级', String(data.level)],
    ];
    stats.forEach(([k, v], i) => {
      const y = panelY - 70 + i * 70;
      this.add.text(cx - 220, y, k, { fontFamily: FONT, fontSize: '28px', color: CSS.uiDim }).setOrigin(0, 0.5);
      this.add.text(cx + 220, y, v, {
        fontFamily: FONT, fontSize: '34px', fontStyle: 'bold', color: CSS.uiText,
      }).setOrigin(1, 0.5);
    });

    // 按钮：描边胶囊 + 内发光
    const btn = this.add.container(cx, 880);
    const glow = this.add.image(0, 0, 'glow').setTint(HEX.uiAccent).setBlendMode(ADD).setScale(3.2, 1.1).setAlpha(0.18);
    const bg = this.add.rectangle(0, 0, 400, 104, HEX.uiPanel2, 1).setStrokeStyle(3, HEX.uiAccent, 1);
    const label = this.add.text(0, 0, '再来一局', {
      fontFamily: FONT, fontSize: '38px', fontStyle: 'bold', color: CSS.uiAccent,
    }).setOrigin(0.5).setPadding(18).setShadow(0, 0, CSS.uiAccent, 12, false, true);
    btn.add([glow, bg, label]);
    btn.setSize(400, 104).setInteractive({ useHandCursor: true });
    this.tweens.add({ targets: glow, alpha: 0.32, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    const openedAt = this.time.now;
    let armed = false;
    btn.on('pointerdown', () => { armed = true; btn.setScale(0.97); });
    btn.on('pointerout', () => { armed = false; btn.setScale(1); });
    btn.on('pointerup', () => {
      btn.setScale(1);
      if (!armed || this.time.now - openedAt < 400) return;
      armed = false;
      data.onRestart();
    });

    // 次要按钮：更换主武器（回到开局选择）
    if (data.onChangeWeapon) {
      const b2 = this.add.container(cx, 1010);
      const bg2 = this.add.rectangle(0, 0, 320, 76, HEX.uiPanel, 0.9).setStrokeStyle(2, HEX.uiBorder, 1);
      const l2 = this.add.text(0, 0, '更换主武器', { fontFamily: FONT, fontSize: '28px', color: CSS.uiDim }).setOrigin(0.5);
      b2.add([bg2, l2]);
      b2.setSize(320, 76).setInteractive({ useHandCursor: true });
      let armed2 = false;
      b2.on('pointerover', () => bg2.setStrokeStyle(2, HEX.uiAccent, 1));
      b2.on('pointerdown', () => { armed2 = true; b2.setScale(0.97); });
      b2.on('pointerout', () => { armed2 = false; b2.setScale(1); bg2.setStrokeStyle(2, HEX.uiBorder, 1); });
      b2.on('pointerup', () => {
        b2.setScale(1);
        if (!armed2 || this.time.now - openedAt < 400) return;
        armed2 = false;
        data.onChangeWeapon();
      });
    }
  }
}
