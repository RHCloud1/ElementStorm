// 选择角色（ES-CHAR-01）：主菜单「角色」那一行进入；点已解锁的角色 = 选中（写进存档 lastChar，之后每局开局都用它）并回主菜单。
// 角色和起始元素互相独立（先选角色，再选起始元素）。外观是功能占位（交给 Codex）。
// pick(id, force) 给测试脚本直接调用（force 跳过解锁检查）。
// D17（Codex docs/design-review-currency.md）：出售的角色用风暴晶核招募（首次任选一位 30，之后 60）；晶核不够时可在同一确认页按差额用金币凝炼；
// 顶部显示金币 / 晶核和「凝炼」入口（1 枚 / 10 枚）；每个角色都能「训练场试用」（不消耗、不产资源、不推进进度）。
// 招募 / 凝炼的确认弹窗在 WalletScene（和商城共用）。界面是功能占位（交给 Codex）。
import { GAME_WIDTH, FONT } from '../config/game.js';
import { HEX, CSS } from '../config/palette.js';
import { Sound } from '../systems/sound.js';
import { Save } from '../systems/save.js';
import { CHARACTERS, CHARACTER_IDS, isCharUnlocked, charUnlockText, equippedChar } from '../config/characters.js';
import { RES_FRAME } from './SkillBar.js';
import { WalletScene } from './WalletScene.js';
import { pageBackdrop } from './hub-kit.js';

const ROW_W = 660;
const ROW_H = 190;
const TOP = 250;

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

export class CharacterSelectScene extends WalletScene {
  constructor() {
    super('CharacterSelect');
  }

  create() {
    const cx = GAME_WIDTH / 2;
    this.panel = this.toastT = this.coresIcon = null; // 场景重开会复用实例
    pageBackdrop(this);
    this.add.text(cx, 90, '角 色', { fontFamily: FONT, fontSize: '50px', fontStyle: 'bold', color: CSS.uiAccent }).setOrigin(0.5);
    this.add.text(cx, 146, '角色带专属被动和资源，不限定元素；起始元素另外选', { fontFamily: FONT, fontSize: '22px', color: CSS.uiDim }).setOrigin(0.5);
    const back = this.add.text(20, 52, '‹ 返回', { fontFamily: FONT, fontSize: '28px', color: CSS.uiDim, padding: { x: 14, y: 10 } })
      .setOrigin(0, 0.5).setInteractive({ useHandCursor: true });
    back.on('pointerup', () => this.scene.start('Menu'));
    // 钱包 + 凝炼
    this.wallet = this.add.text(cx, 196, '', { fontFamily: FONT, fontSize: '24px', color: CSS.uiText }).setOrigin(0.5);
    for (const [i, n] of [[0, 1], [1, 10]].values()) {
      const b = this.add.text(GAME_WIDTH - 30 - i * 150, 196, `凝炼 ${n}`, { fontFamily: FONT, fontSize: '22px', color: CSS.uiAccent, backgroundColor: '#1a1f33', padding: { x: 12, y: 6 } })
        .setOrigin(1, 0.5).setInteractive({ useHandCursor: true });
      b.on('pointerup', () => this.openConvert(n));
    }
    this.refreshWallet();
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
      desc.setText(wrapChars(desc, open ? c.desc : `${charUnlockText(id, Save)}（可先试用）　${c.desc}`, ROW_W - 140));
      const room = ROW_H / 2 + 14 - 12; // 描述顶部到卡片底边
      if (desc.height > room) desc.setScale(room / desc.height);
      box.add([bg, icon, it, name, desc]).setSize(ROW_W, ROW_H).setInteractive({ useHandCursor: true });
      box.on('pointerup', () => this.pick(id));
      return { id, open, current: id === cur };
    });
  }

  refreshWallet() {
    this.wallet.setText(`金币 ${Save.gold}　晶核 ${Save.cores}`).setX(30).setOrigin(0, 0.5);
    // 晶核图标（Codex resources-01）跟在数字后面
    if (!this.coresIcon && this.textures.exists('hud-resources')) this.coresIcon = this.add.image(0, 0, 'hud-resources', RES_FRAME.cores).setDisplaySize(30, 30);
    if (this.coresIcon) this.coresIcon.setPosition(this.wallet.x + this.wallet.width + 22, this.wallet.y);
  }

  pick(id, force = false) {
    if (!CHARACTERS[id]) return false;
    if (!force && !isCharUnlocked(id, Save)) { this.openBuy(id); return false; }
    Save.data.lastChar = id;
    Save.markDirty();
    Sound.play('pick');
    this.scene.start('Menu');
    return true;
  }
}
