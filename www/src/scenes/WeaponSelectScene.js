// 选择起始元素（用户 12-12：所有元素都可以作为开局自带的技能，选了以后永久生效；推关解锁）。
// 从主界面底栏「技能」进入（右上角还能去专精预选、元素研修）；点已解锁的一行 = 装备（写进存档，之后每局开局都带它）并回主菜单；未解锁的显示解锁条件。
// 每行：元素图标 + 元素 · 技能名 + 玩法标签 + 两档专属觉醒的名字。列表和解锁条件在 config/mains.js。
// pick(id, force) 也给测试脚本直接调用（force 跳过解锁检查）。
import { GAME_WIDTH, FONT } from '../config/game.js';
import { HEX, CSS } from '../config/palette.js';
import { WEAPONS } from '../config/weapons.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { MAIN_WEAPONS, isMainUnlocked, unlockText, equippedMain } from '../config/mains.js';
import { Save } from '../systems/save.js';
import { Sound } from '../systems/sound.js';
import { HUD_ELEMENT_FRAME } from './SkillBar.js';
import { hubIcon } from './hub-icons.js';
import { pageBackdrop } from './hub-kit.js';

const ADD = Phaser.BlendModes.ADD;
const ROW_W = 660;
const ROW_H = 104;
const GAP = 8;

function cssOf(hex) {
  return '#' + hex.toString(16).padStart(6, '0');
}

export class WeaponSelectScene extends Phaser.Scene {
  constructor() {
    super('WeaponSelect');
  }

  create() {
    const cx = GAME_WIDTH / 2;
    pageBackdrop(this);
    this.add.image(cx, 120, 'glow').setTint(HEX.uiAccent).setBlendMode(ADD).setScale(3.4, 1.1).setAlpha(0.16);
    this.add.text(cx, 120, '起 始 元 素', {
      fontFamily: FONT, fontSize: '54px', fontStyle: 'bold', color: CSS.uiAccent,
    }).setOrigin(0.5).setPadding(26).setShadow(0, 0, CSS.uiAccent, 20, false, true);
    this.add.text(cx, 180, '开局自带、一直生效；不能融合，满级后有两档专属觉醒', {
      fontFamily: FONT, fontSize: '23px', color: CSS.uiDim,
    }).setOrigin(0.5);
    this.add.text(cx, 212, '一局 = 起始技能 + 最多 6 个元素（两两融合成 3 个组合技）', {
      fontFamily: FONT, fontSize: '21px', color: CSS.uiDim,
    }).setOrigin(0.5);
    const back = this.add.text(28, 52, '‹ 返回', { fontFamily: FONT, fontSize: '30px', color: CSS.uiDim }).setOrigin(0, 0.5).setPadding(12)
      .setInteractive({ useHandCursor: true });
    back.on('pointerup', () => { if (!this.picked) this.scene.start('Menu'); });
    // 和技能有关的另外两页也从这里进，返回回到这一页
    const link = (right, label, key) => {
      const t = this.add.text(right, 52, `${label} ›`, { fontFamily: FONT, fontSize: '25px', fontStyle: 'bold', color: CSS.gold, padding: { x: 10, y: 12 } }).setOrigin(1, 0.5).setInteractive({ useHandCursor: true });
      t.on('pointerup', () => { if (!this.picked) { this.picked = true; Sound.play('pick'); this.scene.start(key, { from: 'WeaponSelect' }); } });
      return t;
    };
    this.studyLink = link(GAME_WIDTH - 18, '元素研修', 'Study');
    this.specLink = link(this.studyLink.x - this.studyLink.width - 14, '专精预选', 'SpecPref');

    const equipped = equippedMain(Save);
    const top = 250;
    this.picked = false;
    MAIN_WEAPONS.forEach((m, i) => {
      const y = top + i * (ROW_H + GAP) + ROW_H / 2;
      this.makeRow(m, cx, y, i, isMainUnlocked(m, Save), m.id === equipped);
    });
  }

  makeRow(m, cx, y, i, open, equipped) {
    const def = WEAPONS[m.id];
    const el = ELEMENTS[m.el] || MAIN_ELEMENTS[m.el];
    const color = open ? el.color : HEX.uiBorder;
    const left = -ROW_W / 2;
    const row = this.add.container(cx, y);
    const bg = this.add.rectangle(0, 0, ROW_W, ROW_H, HEX.uiPanel, open ? 0.94 : 0.55)
      .setStrokeStyle(equipped ? 3 : 2, equipped ? el.color : HEX.uiBorder, open ? 1 : 0.5);
    const parts = [bg];
    if (open) parts.push(this.add.image(left + 56, 0, 'glow').setTint(color).setBlendMode(ADD).setScale(1.1).setAlpha(0.25));
    parts.push(this.add.image(left + 56, 0, 'hud-elements', HUD_ELEMENT_FRAME[m.el]).setDisplaySize(84, 84).setAlpha(open ? 1 : 0.35));
    if (!open) parts.push(this.add.image(left + 56, 0, hubIcon(this, 'lock')).setDisplaySize(44, 44));
    parts.push(this.add.text(left + 110, -26, `${el.name} · ${def.name}`, {
      fontFamily: FONT, fontSize: '30px', fontStyle: 'bold', color: open ? CSS.uiText : CSS.uiDim,
    }).setOrigin(0, 0.5));
    parts.push(this.add.text(left + 110, 8, m.tag, {
      fontFamily: FONT, fontSize: '20px', fontStyle: 'bold', color: open ? cssOf(el.color) : CSS.uiDim,
    }).setOrigin(0, 0.5));
    const sub = open ? `觉醒：${m.awaken.map((a) => a.name).join(' → ')}` : unlockText(m);
    parts.push(this.add.text(left + 110, 36, sub, {
      fontFamily: FONT, fontSize: '19px', fontStyle: open ? 'normal' : 'bold', color: open ? CSS.uiDim : CSS.uiAccent,
    }).setOrigin(0, 0.5));
    if (equipped) {
      parts.push(this.add.text(ROW_W / 2 - 18, -30, '使用中', {
        fontFamily: FONT, fontSize: '20px', fontStyle: 'bold', color: cssOf(el.color),
      }).setOrigin(1, 0.5));
    }
    row.add(parts).setSize(ROW_W, ROW_H);
    if (open) {
      row.setInteractive({ useHandCursor: true });
      let armed = false;
      const hl = (on) => bg.setStrokeStyle(on || equipped ? 3 : 2, on || equipped ? el.color : HEX.uiBorder, 1);
      row.on('pointerover', () => hl(true));
      row.on('pointerdown', () => { armed = true; hl(true); row.setScale(0.98); });
      row.on('pointerout', () => { armed = false; hl(false); row.setScale(1); });
      row.on('pointerup', () => {
        row.setScale(1);
        if (armed) this.pick(m.id);
        armed = false;
      });
    }
    row.setAlpha(0);
    this.tweens.add({ targets: row, alpha: open ? 1 : 0.75, duration: 220, delay: 40 + i * 40 });
  }

  // 装备起始元素（写存档）并回主菜单；force：测试用，跳过解锁检查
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
