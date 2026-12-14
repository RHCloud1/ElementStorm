// 升级界面：覆盖在暂停的游戏上，展示三张选项卡片（深色玻璃面板 + 元素色点缀）。
// 启动参数：{ choices, level, onPick(choice) }
import { GAME_WIDTH, GAME_HEIGHT, FONT, levelColor } from '../config/game.js';
import { Sound } from '../systems/sound.js';
import { HEX, CSS } from '../config/palette.js';

const CARD_W = 640;
const CARD_H = 222;
const CARD_GAP = 26;
const ACCEPT_DELAY = 300; // 打开后这段时间内不接受点击，防止松开摇杆时误选
const ADD = Phaser.BlendModes.ADD;

const TIER_MIX = 0.42; // 卡片底色里等级色的比例

// 两个颜色按 t 混合
function mixHex(a, b, t) {
  const ch = (c, sh) => (c >> sh) & 255;
  const m = (sh) => Math.round(ch(a, sh) + (ch(b, sh) - ch(a, sh)) * t) << sh;
  return m(16) | m(8) | m(0);
}

function cssOf(hex) {
  return '#' + hex.toString(16).padStart(6, '0');
}

export class LevelUpScene extends Phaser.Scene {
  constructor() {
    super('LevelUp');
  }

  create(data) {
    // @module M07 @feature ES-FORM-01.d @owner Codex @status REVIEW @verify check-forms
    const { choices, level, onPick, parent } = data;
    this.backToCards = parent ? () => this.scene.restart(parent) : null;
    const cx = GAME_WIDTH / 2;
    this.openedAt = this.time.now;
    this.picked = false;
    let armed = null; // 必须在同一张卡片上按下再抬起

    const backdrop = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, HEX.void, 0.8).setOrigin(0, 0).setAlpha(0);
    this.tweens.add({ targets: backdrop, alpha: 1, duration: 160 });

    // 标题：发光文字 + 背后一团光
    this.add.image(cx, 250, 'glow').setTint(HEX.uiAccent).setBlendMode(ADD).setScale(3.2, 1.2).setAlpha(0.18);
    this.add.text(cx, 250, parent ? '选择形态' : '升 级', {
      fontFamily: FONT, fontSize: '68px', fontStyle: 'bold', color: CSS.uiAccent,
    }).setOrigin(0.5).setPadding(28).setShadow(0, 0, CSS.uiAccent, 22, false, true);
    this.add.text(cx, 318, `第 ${level} 级 · 选择一项能力`, {
      fontFamily: FONT, fontSize: '26px', color: CSS.uiDim,
    }).setOrigin(0.5);

    if (parent) {
      this.add.text(cx, 1080, '‹ 返回原选项', { fontFamily: FONT, fontSize: '32px', color: CSS.uiAccent })
        .setOrigin(0.5).setPadding(24).setInteractive({ useHandCursor: true })
        .on('pointerup', () => { if (!this.picked) this.backToCards(); });
    }
    const totalH = choices.length * CARD_H + (choices.length - 1) * CARD_GAP;
    const top = GAME_HEIGHT / 2 - totalH / 2 + 100;

    choices.forEach((c, i) => {
      const y = top + i * (CARD_H + CARD_GAP) + CARD_H / 2;
      const card = this.add.container(cx, y);
      const left = -CARD_W / 2;
      const color = c.color;

      // 卡片底色 = 这张卡升到的等级色（用户：整个卡片方块的底色，Lv1～5 白 绿 蓝 紫 橙，融合红色）；
      // 和暗色面板按比例混合，保证白字看得清
      const tier = c.kind === 'heal' ? null : c.kind === 'awaken' ? 0xffd166 : levelColor(c.level || 1, c.kind === 'fusion');
      const fill = tier === null ? HEX.uiPanel : mixHex(HEX.uiPanel, tier, TIER_MIX);
      const border = tier ?? HEX.uiBorder;
      const bg = this.add.rectangle(0, 0, CARD_W, CARD_H, fill, 0.96).setStrokeStyle(3, border, 0.9);
      const stripe = this.add.rectangle(left + 3, 0, 6, CARD_H - 2, color, 1);
      const sheen = this.add.image(left + 90, 0, 'glow').setTint(color).setBlendMode(ADD).setScale(1.6).setAlpha(0.22);

      // 图标：暗色圆底 + 元素色发光字（元素 / 融合都用单个元素字）
      const iconRing = this.add.circle(left + 90, 0, 44, HEX.void, 1).setStrokeStyle(3, color, 1);
      const iconText = this.add.text(left + 90, 0, c.icon, {
        fontFamily: FONT, fontSize: '40px', fontStyle: 'bold', color: cssOf(color),
      }).setOrigin(0.5).setPadding(20).setShadow(0, 0, cssOf(color), 14, false, true);

      const title = this.add.text(left + 160, -76, c.name, {
        fontFamily: FONT, fontSize: '34px', fontStyle: 'bold', color: CSS.uiText,
      }).setOrigin(0, 0.5);

      const items = [bg, sheen, stripe, iconRing, iconText, title];

      if (c.kind !== 'heal') {
        const tagText = c.kind === 'fusion' ? '融合' : c.kind === 'awaken' ? `觉醒 ${c.tier}` : c.isNew ? '新 · Lv 1' : `Lv ${c.level}`;
        const tag = this.add.text(title.x + title.width + 16, -76, tagText, {
          fontFamily: FONT, fontSize: '22px', fontStyle: 'bold',
          color: cssOf(tier),
          backgroundColor: CSS.void,
          padding: { x: 10, y: 3 },
        }).setOrigin(0, 0.5);
        items.push(tag);
      }

      const desc = this.add.text(left + 160, -45, c.desc, {
        fontFamily: FONT, fontSize: '25px', color: tier === null ? CSS.uiDim : '#dedcf2', // 彩色底上用浅色字
        wordWrap: { width: CARD_W - 190, useAdvancedWrap: true }, lineSpacing: 6,
      }).setOrigin(0, 0);
      const maxH = c.hint ? 102 : 138;
      if (desc.height > maxH) desc.setScale(maxH / desc.height);
      items.push(desc);

      // 反应提示（右下角，引导玩家搭配元素）
      if (c.hint) {
        const hint = this.add.text(CARD_W / 2 - 22, CARD_H / 2 - 24, c.hint, {
          fontFamily: FONT, fontSize: '22px', fontStyle: 'bold', color: CSS.uiAccent,
        }).setOrigin(1, 0.5).setPadding(10).setShadow(0, 0, CSS.uiAccent, 8, false, true);
        if (hint.width > CARD_W - 60) hint.setScale((CARD_W - 60) / hint.width);
        items.push(hint);
      }

      card.add(items);
      card.setSize(CARD_W, CARD_H).setInteractive({ useHandCursor: true });

      const highlight = (on) => {
        bg.setStrokeStyle(on ? 5 : 3, on ? 0xffffff : border, on ? 1 : 0.9);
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
        Sound.play('pick');
        if (c.branches) this.scene.restart({ ...data, choices: c.branches, parent: data });
        else onPick(c);
      });

      // 入场动画
      card.setAlpha(0).setY(y + 40);
      this.tweens.add({ targets: card, alpha: 1, y, duration: 240, delay: 80 + i * 70, ease: 'Cubic.easeOut' });
    });
  }
}
