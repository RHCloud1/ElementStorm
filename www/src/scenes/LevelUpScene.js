// 升级界面：覆盖在暂停的游戏上，展示三张选项卡片（深色玻璃面板 + 元素色点缀）。
// 启动参数：{ choices, level, onPick(choice) }
import { GAME_WIDTH, GAME_HEIGHT, FONT, levelColor } from '../config/game.js';
import { HEX, CSS } from '../config/palette.js';

const CARD_W = 640;
const CARD_H = 176;
const CARD_GAP = 26;
const ACCEPT_DELAY = 300; // 打开后这段时间内不接受点击，防止松开摇杆时误选
const ADD = Phaser.BlendModes.ADD;

function cssOf(hex) {
  return '#' + hex.toString(16).padStart(6, '0');
}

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

    const backdrop = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, HEX.void, 0.8).setOrigin(0, 0).setAlpha(0);
    this.tweens.add({ targets: backdrop, alpha: 1, duration: 160 });

    // 标题：发光文字 + 背后一团光
    this.add.image(cx, 250, 'glow').setTint(HEX.uiAccent).setBlendMode(ADD).setScale(3.2, 1.2).setAlpha(0.18);
    this.add.text(cx, 250, '升 级', {
      fontFamily: FONT, fontSize: '68px', fontStyle: 'bold', color: CSS.uiAccent,
    }).setOrigin(0.5).setPadding(28).setShadow(0, 0, CSS.uiAccent, 22, false, true);
    this.add.text(cx, 318, `第 ${level} 级 · 选择一项能力`, {
      fontFamily: FONT, fontSize: '26px', color: CSS.uiDim,
    }).setOrigin(0.5);

    const totalH = choices.length * CARD_H + (choices.length - 1) * CARD_GAP;
    const top = GAME_HEIGHT / 2 - totalH / 2 + 70;

    choices.forEach((c, i) => {
      const y = top + i * (CARD_H + CARD_GAP) + CARD_H / 2;
      const card = this.add.container(cx, y);
      const left = -CARD_W / 2;
      const color = c.color;

      const bg = this.add.rectangle(0, 0, CARD_W, CARD_H, HEX.uiPanel, 0.94).setStrokeStyle(2, HEX.uiBorder, 1);
      const stripe = this.add.rectangle(left + 3, 0, 6, CARD_H - 2, color, 1);
      const sheen = this.add.image(left + 90, 0, 'glow').setTint(color).setBlendMode(ADD).setScale(1.6).setAlpha(0.22);

      // 图标：底色 = 这张卡升到的等级色（白 绿 蓝 紫 橙，融合红色），外圈 = 元素色，深色元素字
      const tier = c.kind === 'heal' ? null : levelColor(c.level || 1, c.kind === 'fusion');
      const iconRing = this.add.circle(left + 90, 0, 44, tier ?? HEX.void, 1).setStrokeStyle(4, color, 1);
      const iconText = this.add.text(left + 90, 0, c.icon, {
        fontFamily: FONT, fontSize: '40px', fontStyle: 'bold', color: tier !== null ? CSS.void : cssOf(color),
      }).setOrigin(0.5).setPadding(20);
      if (tier === null) iconText.setShadow(0, 0, cssOf(color), 14, false, true);

      const title = this.add.text(left + 160, -44, c.name, {
        fontFamily: FONT, fontSize: '34px', fontStyle: 'bold', color: CSS.uiText,
      }).setOrigin(0, 0.5);

      const items = [bg, sheen, stripe, iconRing, iconText, title];

      if (c.kind !== 'heal') {
        const tagText = c.kind === 'fusion' ? '融合' : c.isNew ? '新 · Lv 1' : `Lv ${c.level}`;
        const tag = this.add.text(title.x + title.width + 16, -44, tagText, {
          fontFamily: FONT, fontSize: '22px', fontStyle: 'bold',
          color: CSS.void,
          backgroundColor: cssOf(tier),
          padding: { x: 10, y: 3 },
        }).setOrigin(0, 0.5);
        items.push(tag);
      }

      const desc = this.add.text(left + 160, -10, c.desc, {
        fontFamily: FONT, fontSize: '25px', color: CSS.uiDim,
        wordWrap: { width: CARD_W - 190, useAdvancedWrap: true }, lineSpacing: 6,
      }).setOrigin(0, 0);
      items.push(desc);

      // 反应提示（右下角，引导玩家搭配元素）
      if (c.hint) {
        const hint = this.add.text(CARD_W / 2 - 22, CARD_H / 2 - 24, c.hint, {
          fontFamily: FONT, fontSize: '22px', fontStyle: 'bold', color: CSS.uiAccent,
        }).setOrigin(1, 0.5).setPadding(10).setShadow(0, 0, CSS.uiAccent, 8, false, true);
        items.push(hint);
      }

      card.add(items);
      card.setSize(CARD_W, CARD_H).setInteractive({ useHandCursor: true });

      const highlight = (on) => {
        bg.setStrokeStyle(2, on ? color : HEX.uiBorder, 1);
        sheen.setAlpha(on ? 0.4 : 0.22);
      };
      card.on('pointerover', () => highlight(true));
      card.on('pointerdown', () => {
        armed = card;
        highlight(true);
        card.setScale(0.98);
      });
      card.on('pointerout', () => {
        if (armed === card) armed = null;
        highlight(false);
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
      card.setAlpha(0).setY(y + 40);
      this.tweens.add({ targets: card, alpha: 1, y, duration: 240, delay: 80 + i * 70, ease: 'Cubic.easeOut' });
    });
  }
}
