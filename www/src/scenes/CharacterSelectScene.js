// 选择角色（ES-CHAR-01）：主菜单「角色」那一行进入；点已解锁的角色 = 选中（写进存档 lastChar，之后每局开局都用它）并回主菜单。
// 角色和起始元素互相独立（先选角色，再选起始元素）。外观是功能占位（交给 Codex）。
// pick(id, force) 给测试脚本直接调用（force 跳过解锁检查）。
import { GAME_WIDTH, GAME_HEIGHT, FONT } from '../config/game.js';
import { HEX, CSS } from '../config/palette.js';
import { Sound } from '../systems/sound.js';
import { Save } from '../systems/save.js';
import { CHARACTERS, CHARACTER_IDS, isCharUnlocked, charUnlockText, equippedChar } from '../config/characters.js';

const ROW_W = 660;
const ROW_H = 190;
const TOP = 200;

const cssOf = (hex) => '#' + hex.toString(16).padStart(6, '0');

// 按字换行（Phaser 自带换行按空格断，中文会断在数字和单位之间）
function wrapChars(t, text, width) {
  const ctx = t.context;
  const lines = [];
  let cur = '';
  for (const ch of text.match(/[0-9A-Za-z.%+\-×]+|./gu) || []) { // 数字 / 英文串不拆开
    if (cur && ctx.measureText(cur + ch).width > width) { lines.push(cur); cur = ch.trim() ? ch : ''; } else cur += ch;
  }
  if (cur) lines.push(cur);
  return lines.join('\n');
}

export class CharacterSelectScene extends Phaser.Scene {
  constructor() {
    super('CharacterSelect');
  }

  create() {
    const cx = GAME_WIDTH / 2;
    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, HEX.void, 1).setOrigin(0, 0);
    this.add.text(cx, 90, '角 色', { fontFamily: FONT, fontSize: '50px', fontStyle: 'bold', color: CSS.uiAccent }).setOrigin(0.5);
    this.add.text(cx, 146, '角色带专属被动和资源，不限定元素；起始元素另外选', { fontFamily: FONT, fontSize: '22px', color: CSS.uiDim }).setOrigin(0.5);
    const back = this.add.text(20, 52, '‹ 返回', { fontFamily: FONT, fontSize: '28px', color: CSS.uiDim, padding: { x: 14, y: 10 } })
      .setOrigin(0, 0.5).setInteractive({ useHandCursor: true });
    back.on('pointerup', () => this.scene.start('Menu'));
    const cur = equippedChar(Save);
    this.rows = CHARACTER_IDS.map((id, i) => {
      const c = CHARACTERS[id];
      const open = isCharUnlocked(id, Save);
      const y = TOP + i * (ROW_H + 14) + ROW_H / 2;
      const box = this.add.container(cx, y);
      const bg = this.add.rectangle(0, 0, ROW_W, ROW_H, id === cur ? HEX.uiPanel2 : HEX.uiPanel, 0.96).setStrokeStyle(id === cur ? 3 : 2, open ? c.color : HEX.uiBorder, open ? 1 : 0.5);
      const icon = this.add.circle(-ROW_W / 2 + 60, -30, 38, HEX.void, 1).setStrokeStyle(3, c.color, open ? 1 : 0.4);
      const it = this.add.text(-ROW_W / 2 + 60, -30, c.icon, { fontFamily: FONT, fontSize: '36px', fontStyle: 'bold', color: cssOf(c.color) }).setOrigin(0.5).setAlpha(open ? 1 : 0.4);
      const name = this.add.text(-ROW_W / 2 + 116, -60, c.name + (id === cur ? '　· 使用中' : ''), { fontFamily: FONT, fontSize: '32px', fontStyle: 'bold', color: open ? CSS.uiText : CSS.uiDim });
      const desc = this.add.text(-ROW_W / 2 + 116, -14, ' ', { fontFamily: FONT, fontSize: '21px', color: open ? '#d8d4ea' : CSS.uiDim, lineSpacing: 4 });
      desc.setText(wrapChars(desc, open ? c.desc : `${charUnlockText(id)}　${c.desc}`, ROW_W - 140));
      const room = ROW_H / 2 + 14 - 12; // 描述顶部到卡片底边
      if (desc.height > room) desc.setScale(room / desc.height);
      box.add([bg, icon, it, name, desc]).setSize(ROW_W, ROW_H).setInteractive({ useHandCursor: true });
      box.on('pointerup', () => this.pick(id));
      return { id, open, current: id === cur };
    });
  }

  pick(id, force = false) {
    if (!CHARACTERS[id] || (!force && !isCharUnlocked(id, Save))) return false;
    Save.data.lastChar = id;
    Save.markDirty();
    Sound.play('pick');
    this.scene.start('Menu');
    return true;
  }
}
