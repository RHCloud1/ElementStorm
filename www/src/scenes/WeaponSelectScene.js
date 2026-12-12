// 开局选择主武器：目前 光·激光 / 暗·虚空（用户：空着的占位先删掉；以后有新主武器再加，unlock 字段留着做解锁）。
// 主武器之间不分强弱，只是玩法不同。P3/P4 有存档后：初始只解锁一把，推关/升级解锁其余的（MAIN_WEAPONS 里的 unlock 字段）。
// 由主菜单选关后进入（参数 { stage }）；选中后启动 GameScene，参数 { main: 武器 id, stage }；pick(id) 也给测试脚本直接调用。左上角返回主菜单。
import { GAME_WIDTH, GAME_HEIGHT, FONT } from '../config/game.js';
import { HEX, CSS } from '../config/palette.js';
import { WEAPONS } from '../config/weapons.js';
import { MAIN_ELEMENTS } from '../config/elements.js';

const ADD = Phaser.BlendModes.ADD;
const CARD_W = 640;
const CARD_H = 180;
const GAP = 24;
const LAST_KEY = 'es.lastMain';

// 选择界面展示的主武器：id 为空 = 还没做的占位（显示"推关解锁"）
const MAIN_WEAPONS = [
  { id: 'laser', tag: '单体 · 持续照射', unlock: null },
  { id: 'voidorb', tag: '群体 · 吸引 · 百分比伤害', unlock: null },
];

function cssOf(hex) {
  return '#' + hex.toString(16).padStart(6, '0');
}

export class WeaponSelectScene extends Phaser.Scene {
  constructor() {
    super('WeaponSelect');
  }

  init(data) {
    this.stageN = (data && data.stage) || 1;
  }

  create() {
    const cx = GAME_WIDTH / 2;
    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, HEX.void, 1).setOrigin(0, 0);
    this.add.image(cx, GAME_HEIGHT / 2, 'vignette').setDisplaySize(GAME_WIDTH, GAME_HEIGHT).setAlpha(0.9);
    this.add.image(cx, 210, 'glow').setTint(HEX.uiAccent).setBlendMode(ADD).setScale(3.4, 1.2).setAlpha(0.16);
    this.add.text(cx, 210, '选 择 主 武 器', {
      fontFamily: FONT, fontSize: '60px', fontStyle: 'bold', color: CSS.uiAccent,
    }).setOrigin(0.5).setPadding(28).setShadow(0, 0, CSS.uiAccent, 20, false, true);
    this.add.text(cx, 280, '主武器之间没有强弱，只是玩法不同', {
      fontFamily: FONT, fontSize: '25px', color: CSS.uiDim,
    }).setOrigin(0.5);
    // 返回主菜单
    const back = this.add.text(28, 52, '‹ 返回', { fontFamily: FONT, fontSize: '30px', color: CSS.uiDim }).setOrigin(0, 0.5).setPadding(12)
      .setInteractive({ useHandCursor: true });
    back.on('pointerup', () => { if (!this.picked) this.scene.start('Menu'); });
    this.add.text(GAME_WIDTH - 28, 52, `第 ${this.stageN} 关`, { fontFamily: FONT, fontSize: '26px', color: CSS.uiDim }).setOrigin(1, 0.5);

    let last = null;
    try { last = localStorage.getItem(LAST_KEY); } catch (e) { /* 隐私模式等情况下不可用 */ }

    const top = 420;
    this.picked = false;
    MAIN_WEAPONS.forEach((m, i) => {
      const y = top + i * (CARD_H + GAP) + CARD_H / 2;
      if (m.id) this.makeCard(m, cx, y, i, m.id === last);
      else this.makeLocked(m, cx, y, i);
    });
  }

  makeCard(m, cx, y, i, wasLast) {
    const def = WEAPONS[m.id];
    const el = MAIN_ELEMENTS[def.mainElement];
    const color = el.color;
    const left = -CARD_W / 2;
    const card = this.add.container(cx, y);
    const bg = this.add.rectangle(0, 0, CARD_W, CARD_H, HEX.uiPanel, 0.94).setStrokeStyle(2, wasLast ? color : HEX.uiBorder, 1);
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
    card.add([bg, sheen, stripe, ring, icon, title, tag, desc]);
    card.setSize(CARD_W, CARD_H).setInteractive({ useHandCursor: true });

    let armed = false;
    const hl = (on) => bg.setStrokeStyle(2, on ? color : HEX.uiBorder, 1);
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
    const left = -CARD_W / 2;
    const card = this.add.container(cx, y);
    const bg = this.add.rectangle(0, 0, CARD_W, CARD_H, HEX.uiPanel, 0.6).setStrokeStyle(2, HEX.uiBorder, 0.6);
    const ring = this.add.circle(left + 95, 0, 50, HEX.void, 1).setStrokeStyle(3, HEX.uiBorder, 1);
    const icon = this.add.text(left + 95, 0, '锁', { fontFamily: FONT, fontSize: '40px', color: CSS.uiDim }).setOrigin(0.5);
    const title = this.add.text(left + 175, -26, '？？？', {
      fontFamily: FONT, fontSize: '36px', fontStyle: 'bold', color: CSS.uiDim,
    }).setOrigin(0, 0.5);
    const hint = this.add.text(left + 175, 22, m.unlock, { fontFamily: FONT, fontSize: '24px', color: CSS.uiDim }).setOrigin(0, 0.5);
    card.add([bg, ring, icon, title, hint]).setAlpha(0);
    this.tweens.add({ targets: card, alpha: 0.75, duration: 260, delay: 80 + i * 80 });
  }

  pick(id) {
    if (this.picked) return;
    this.picked = true;
    try { localStorage.setItem(LAST_KEY, id); } catch (e) { /* 忽略 */ }
    this.scene.start('Game', { main: id, stage: this.stageN });
  }
}
