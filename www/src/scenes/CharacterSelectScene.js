// 选择角色（ES-CHAR-01）：主界面「角色」或点画里的法师进入；点已解锁的角色 = 选中（写进存档 lastChar，之后每局开局都用它）并回主界面。
// 角色和起始元素互相独立（先选角色，再选起始元素）。每位一张卡：换了袍子颜色的法师（systems/hero-art.js，等单独原画）+ 机制说明 + 状态胶囊。
// pick(id, force) 给测试脚本直接调用（force 跳过解锁检查）。
// D17（Codex docs/design-review-currency.md）：出售的角色用风暴晶核招募（首次任选一位 30，之后 60）；晶核不够时可在同一确认页按差额用金币凝炼；
// 每个角色都能「训练场试用」（不消耗、不产资源、不推进进度）。单独凝炼在商城（点右上角晶核进去）；招募确认弹窗在 WalletScene（和商城共用）。
import { GAME_WIDTH as W, FONT } from '../config/game.js';
import { CSS } from '../config/palette.js';
import { Sound } from '../systems/sound.js';
import { Save } from '../systems/save.js';
import { heroTex } from '../systems/hero-art.js';
import { CHARACTERS, CHARACTER_IDS, isCharUnlocked, equippedChar } from '../config/characters.js';
import { CORES } from '../config/economy.js';
import { WalletScene } from './WalletScene.js';
import { panel } from './StormTitle.js';
import { GOLD, cssOf, fit, tapper, pageBackdrop, pageHeader, backButton, walletBar, goldTitle, stateTag } from './hub-kit.js';

const ROW_W = 660;
const ROW_H = 200;
const GAP = 10;
const TOP = 208;

// 一句一行、按字换行（Phaser 自带换行按空格断，中文会断在数字和单位之间）；数字 / 英文串不拆开，标点不落在行首
function wrapChars(t, text, width) {
  const ctx = t.context;
  const lines = [];
  for (const sentence of text.split('。')) {
    const units = [];
    for (const w of sentence.match(/[0-9A-Za-z.%+\-×−]+|./gu) || []) {
      if (units.length && /^[，；：、）」！？]$/.test(w)) units[units.length - 1] += w; else units.push(w);
    }
    let cur = '';
    for (const u of units) {
      if (cur && ctx.measureText(cur + u).width > width) { lines.push(cur); cur = u.trim() ? u : ''; } else cur += u;
    }
    if (cur.trim()) lines.push(cur);
  }
  return lines.join('\n');
}

export class CharacterSelectScene extends WalletScene {
  constructor() {
    super('CharacterSelect');
  }

  create() {
    this.open();
    pageBackdrop(this);
    pageHeader(this);
    backButton(this, () => this.scene.start('Menu'));
    this.wallet = walletBar(this, W - 14 - 358, ['gold', 'cores'], { onCores: () => { Sound.play('pick'); this.scene.start('Shop'); } });
    goldTitle(this, W / 2, 134, '角 色', 44);
    this.add.text(W / 2, 182, '不限定元素，起始技能另外选；没招募的可以先去训练场试用', { fontFamily: FONT, fontSize: '20px', color: '#aebbd4' }).setOrigin(0.5);
    const cur = equippedChar(Save);
    this.rows = CHARACTER_IDS.map((id, i) => this.charRow(id, TOP + i * (ROW_H + GAP) + ROW_H / 2, id === cur));
    this.greet();
  }

  charRow(id, y, current) {
    const c = CHARACTERS[id], open = isCharUnlocked(id, Save);
    const left = -ROW_W / 2, tx = left + 152, right = ROW_W / 2 - 18;
    const box = this.add.container(W / 2, y);
    const bg = panel(this, ROW_W, ROW_H, current ? 0x18254f : 0x0c1530, 0.97, 20).setStrokeStyle(current ? 4 : 2, current ? GOLD : c.color, current || open ? 0.95 : 0.6);
    const glow = this.add.image(left + 78, 6, 'glow').setTint(c.color).setBlendMode(Phaser.BlendModes.ADD).setDisplaySize(230, 250).setAlpha(0.5);
    const hero = this.add.image(left + 78, 6, heroTex(this, id)).setDisplaySize(104, 163);
    const seal = this.add.graphics();
    seal.fillStyle(0x070b18, 1).fillCircle(left + 32, 32 - ROW_H / 2, 19).lineStyle(2, c.color, 1).strokeCircle(left + 32, 32 - ROW_H / 2, 19);
    const icon = this.add.text(left + 32, 32 - ROW_H / 2, c.icon, { fontFamily: FONT, fontSize: '21px', fontStyle: 'bold', color: cssOf(c.color) }).setOrigin(0.5);
    const price = Save.charPrice();
    const tag = current ? stateTag(this, right - 60, 38 - ROW_H / 2, 120, 'using')
      : open ? stateTag(this, right - 60, 38 - ROW_H / 2, 120, 'own')
        : stateTag(this, right - 76, 38 - ROW_H / 2, 152, 'price', { price, old: price < CORES.charPrice ? CORES.charPrice : 0 });
    const name = fit(this.add.text(tx, 38 - ROW_H / 2, c.name, { fontFamily: FONT, fontSize: '30px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0, 0.5), (open ? 340 : 300));
    const desc = this.add.text(tx, 70 - ROW_H / 2, ' ', { fontFamily: FONT, fontSize: '20px', color: '#ccd6ea', lineSpacing: 5 });
    desc.setText(wrapChars(desc, c.desc, right - tx));
    const room = ROW_H - 70 - 12; // 说明顶部到卡片底边
    if (desc.height > room) desc.setText(wrapChars(desc.setFontSize('18px').setLineSpacing(4), c.desc, right - tx));
    if (desc.height > room) desc.setScale(room / desc.height);
    box.add([bg, glow, hero, seal, icon, name, desc, tag]).setSize(ROW_W, ROW_H).setInteractive({ useHandCursor: true });
    tapper(box, () => { if (!this.fresh()) this.pick(id); }, bg, current ? GOLD : c.color);
    return { id, open, current, box };
  }

  refreshWallet() {
    this.wallet.refresh();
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
