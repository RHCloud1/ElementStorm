// 装备主武器（用户：主武器不是每局开局选，而是选了以后永久生效；推关解锁新的主武器）。
// 从主菜单"主武器"那一行进入；点已解锁的卡片 = 装备（写进存档，之后每局都用它）并回主菜单；未解锁的显示解锁条件。
// 列表和解锁条件在 config/mains.js。pick(id) 也给测试脚本直接调用（测试可以 force 跳过解锁检查）。
import { GAME_WIDTH, GAME_HEIGHT, FONT } from '../config/game.js';
import { HEX, CSS } from '../config/palette.js';
import { WEAPONS } from '../config/weapons.js';
import { MAIN_ELEMENTS } from '../config/elements.js';
import { MAIN_WEAPONS, isMainUnlocked, unlockText, equippedMain } from '../config/mains.js';
import { Save } from '../systems/save.js';

const ADD = Phaser.BlendModes.ADD;
const CARD_W = 640;
const CARD_H = 180;
const GAP = 24;

function cssOf(hex) {
  return '#' + hex.toString(16).padStart(6, '0');
}

export class WeaponSelectScene extends Phaser.Scene {
  constructor() {
    super('WeaponSelect');
  }

  create() {
    const cx = GAME_WIDTH / 2;
    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, HEX.void, 1).setOrigin(0, 0);
    this.add.image(cx, GAME_HEIGHT / 2, 'vignette').setDisplaySize(GAME_WIDTH, GAME_HEIGHT).setAlpha(0.9);
    this.add.image(cx, 210, 'glow').setTint(HEX.uiAccent).setBlendMode(ADD).setScale(3.4, 1.2).setAlpha(0.16);
    this.add.text(cx, 210, '主 武 器', {
      fontFamily: FONT, fontSize: '60px', fontStyle: 'bold', color: CSS.uiAccent,
    }).setOrigin(0.5).setPadding(28).setShadow(0, 0, CSS.uiAccent, 20, false, true);
    this.add.text(cx, 280, '装备后每一局都使用它，随时可以回来更换', {
      fontFamily: FONT, fontSize: '25px', color: CSS.uiDim,
    }).setOrigin(0.5);
    this.add.text(cx, 316, '主武器之间没有强弱，只是玩法不同；推关解锁新的主武器', {
      fontFamily: FONT, fontSize: '22px', color: CSS.uiDim,
    }).setOrigin(0.5);
    const back = this.add.text(28, 52, '‹ 返回', { fontFamily: FONT, fontSize: '30px', color: CSS.uiDim }).setOrigin(0, 0.5).setPadding(12)
      .setInteractive({ useHandCursor: true });
    back.on('pointerup', () => { if (!this.picked) this.scene.start('Menu'); });

    const equipped = equippedMain(Save);
    const top = 400;
    this.picked = false;
    MAIN_WEAPONS.forEach((m, i) => {
      const y = top + i * (CARD_H + GAP) + CARD_H / 2;
      if (isMainUnlocked(m, Save)) this.makeCard(m, cx, y, i, m.id === equipped);
      else this.makeLocked(m, cx, y, i);
    });
  }

  makeCard(m, cx, y, i, equipped) {
    const def = WEAPONS[m.id];
    const el = MAIN_ELEMENTS[def.mainElement];
    const color = el.color;
    const left = -CARD_W / 2;
    const card = this.add.container(cx, y);
    const bg = this.add.rectangle(0, 0, CARD_W, CARD_H, HEX.uiPanel, 0.94).setStrokeStyle(equipped ? 3 : 2, equipped ? color : HEX.uiBorder, 1);
    const stripe = this.add.rectangle(left + 3, 0, 6, CARD_H - 2, color, 1);
    const sheen = this.add.image(left + 95, 0, 'glow').setTint(color).setBlendMode(ADD).setScale(1.8).setAlpha(0.28);
    const ring = this.add.circle(left + 95, 0, 50, HEX.void, 1).setStrokeStyle(3, color, 1);
    const icon = this.add.text(left + 95, 0, el.name, {
      fontFamily: FONT, fontSize: '46px', fontStyle: 'bold', color: cssOf(color),
    }).setOrigin(0.5).setPadding(20).setShadow(0, 0, cssOf(color), 16, false, true);
    const title = this.add.text(left + 175, -48, `${el.name} · ${def.name}`, {
      fontFamily: FONT, fontSize: '36px', fontStyle: 'bold', color: CSS.uiText,
    }).setOrigin(0, 0.5);
    const tag = this.add.text(left + 175, -6, m.tag, {
      fontFamily: FONT, fontSize: '22px', fontStyle: 'bold', color: cssOf(color),
    }).setOrigin(0, 0.5);
    const desc = this.add.text(left + 175, 22, def.desc, {
      fontFamily: FONT, fontSize: '24px', color: CSS.uiDim, wordWrap: { width: CARD_W - 200, useAdvancedWrap: true },
    }).setOrigin(0, 0);
    const parts = [bg, sheen, stripe, ring, icon, title, tag, desc];
    if (equipped) {
      parts.push(this.add.text(CARD_W / 2 - 20, -CARD_H / 2 + 22, '使用中', {
        fontFamily: FONT, fontSize: '22px', fontStyle: 'bold', color: cssOf(color),
      }).setOrigin(1, 0.5));
    }
    card.add(parts);
    card.setSize(CARD_W, CARD_H).setInteractive({ useHandCursor: true });

    let armed = false;
    const hl = (on) => bg.setStrokeStyle(on || equipped ? 3 : 2, on || equipped ? color : HEX.uiBorder, 1);
    card.on('pointerover', () => hl(true));
    card.on('pointerdown', () => { armed = true; hl(true); card.setScale(0.98); });
    card.on('pointerout', () => { armed = false; hl(false); card.setScale(1); });
    card.on('pointerup', () => {
      card.setScale(1);
      if (armed) this.pick(m.id);
      armed = false;
    });
    card.setAlpha(0).setY(y + 40);
    this.tweens.add({ targets: card, alpha: 1, y, duration: 260, delay: 80 + i * 80, ease: 'Cubic.easeOut' });
  }

  makeLocked(m, cx, y, i) {
    const def = WEAPONS[m.id];
    const el = MAIN_ELEMENTS[def.mainElement];
    const left = -CARD_W / 2;
    const card = this.add.container(cx, y);
    const bg = this.add.rectangle(0, 0, CARD_W, CARD_H, HEX.uiPanel, 0.6).setStrokeStyle(2, HEX.uiBorder, 0.6);
    const ring = this.add.circle(left + 95, 0, 50, HEX.void, 1).setStrokeStyle(3, HEX.uiBorder, 1);
    const icon = this.add.text(left + 95, 0, '锁', { fontFamily: FONT, fontSize: '40px', color: CSS.uiDim }).setOrigin(0.5);
    const title = this.add.text(left + 175, -40, `${el.name} · ${def.name}`, {
      fontFamily: FONT, fontSize: '36px', fontStyle: 'bold', color: CSS.uiDim,
    }).setOrigin(0, 0.5);
    const tag = this.add.text(left + 175, 2, m.tag, { fontFamily: FONT, fontSize: '22px', color: CSS.uiDim }).setOrigin(0, 0.5);
    const hint = this.add.text(left + 175, 42, unlockText(m), { fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: CSS.uiAccent }).setOrigin(0, 0.5);
    card.add([bg, ring, icon, title, tag, hint]).setAlpha(0);
    this.tweens.add({ targets: card, alpha: 0.8, duration: 260, delay: 80 + i * 80 });
  }

  // 装备主武器（写存档）并回主菜单；force：测试用，跳过解锁检查
  pick(id, force = false) {
    if (this.picked) return;
    const m = MAIN_WEAPONS.find((x) => x.id === id);
    if (!m || (!force && !isMainUnlocked(m, Save))) return;
    this.picked = true;
    Save.setLast(Save.data.lastStage || 1, id);
    Save.flush();
    this.scene.start('Menu');
  }
}
