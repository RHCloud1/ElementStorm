// 升级界面：覆盖在暂停的游戏上，展示三张选项卡片。
// 启动参数：{ choices, level, onPick(choice) }
import { GAME_WIDTH, GAME_HEIGHT, COLORS } from '../config/game.js';

const CARD_W = 620;
const CARD_H = 190;
const CARD_GAP = 30;
const ACCEPT_DELAY = 300; // 打开后这段时间内不接受点击，防止松开摇杆时误选

export class LevelUpScene extends Phaser.Scene {
  constructor() {
    super('LevelUp');
  }

  create(data) {
    const { choices, level, onPick } = data;
    const cx = GAME_WIDTH / 2;
    this.openedAt = this.time.now;
    this.picked = false;
    let armed = null; // 必须在同一张卡片上按下再抬起

    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.65).setOrigin(0, 0);
    this.add.text(cx, 260, '升级！', {
      fontFamily: 'sans-serif', fontSize: '64px', fontStyle: 'bold', color: '#ffe27a',
      stroke: '#000000', strokeThickness: 6,
    }).setOrigin(0.5);
    this.add.text(cx, 330, `等级 ${level} · 选择一项`, {
      fontFamily: 'sans-serif', fontSize: '28px', color: COLORS.textDim,
    }).setOrigin(0.5);

    const totalH = choices.length * CARD_H + (choices.length - 1) * CARD_GAP;
    const top = GAME_HEIGHT / 2 - totalH / 2 + 60;

    choices.forEach((c, i) => {
      const y = top + i * (CARD_H + CARD_GAP) + CARD_H / 2;
      const card = this.add.container(cx, y);

      const bg = this.add.rectangle(0, 0, CARD_W, CARD_H, COLORS.panel, 0.96)
        .setStrokeStyle(3, c.color, 0.9);
      const icon = this.add.circle(-CARD_W / 2 + 80, 0, 50, c.color, 1);
      const iconText = this.add.text(icon.x, 0, c.icon, {
        fontFamily: 'sans-serif', fontSize: '44px', fontStyle: 'bold', color: '#10121f',
      }).setOrigin(0.5);

      const tag = c.kind === 'heal' ? '' : c.isNew ? '  新！' : `  Lv${c.level}`;
      const title = this.add.text(-CARD_W / 2 + 160, -48, c.name + tag, {
        fontFamily: 'sans-serif', fontSize: '36px', fontStyle: 'bold', color: '#ffffff',
      }).setOrigin(0, 0.5);
      const desc = this.add.text(-CARD_W / 2 + 160, -12, c.desc, {
        fontFamily: 'sans-serif', fontSize: '26px', color: '#c8cce6',
        wordWrap: { width: CARD_W - 190, useAdvancedWrap: true }, lineSpacing: 6,
      }).setOrigin(0, 0);

      card.add([bg, icon, iconText, title, desc]);
      card.setSize(CARD_W, CARD_H).setInteractive({ useHandCursor: true });

      card.on('pointerdown', () => {
        armed = card;
        card.setScale(0.97);
      });
      card.on('pointerout', () => {
        if (armed === card) armed = null;
        card.setScale(1);
      });
      card.on('pointerup', () => {
        card.setScale(1);
        if (armed !== card || this.picked) return;
        if (this.time.now - this.openedAt < ACCEPT_DELAY) return;
        this.picked = true;
        onPick(c);
      });

      // 入场动画
      card.setAlpha(0).setX(cx + 60);
      this.tweens.add({ targets: card, alpha: 1, x: cx, duration: 200, delay: i * 60, ease: 'Quad.easeOut' });
    });
  }
}
