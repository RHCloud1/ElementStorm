/**
 * 商城（负责人 2026-12-24 要求主界面有商城）：把散在各页的花钱入口集中到一处，只用现有的经济规则（D17），不加新货币、没有充值。
 *   招募角色：四张角色卡（价格 / 已拥有），点开是和角色页同一个确认框（招募、按差额凝炼、训练场试用）；已拥有的点了去角色页换上；
 *   凝炼晶核：1 / 5 / 10 枚，50 金币一枚，单向；
 *   元素研修：金币变成元素伤害，跳研修页，返回回到这里。
 * 测试脚本：s.cards（{ id, own, box }）、s.convertBtns、s.studyBtn、s.wallet，以及 WalletScene 的 panel / openBuy / buy / openConvert / convert。
 * @module M08
 * @feature ES-HUB-01.shop
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只走 Save.buyChar / Save.convert；晶核只能招募角色，不卖强化、清场、复活和能量
 * @depends scenes/WalletScene, M08/Save, M08/config.economy CORES, scenes/hub-kit
 * @verify tools/test/check-hub.mjs
 * @evidence pending
 * @completed pending
 */
import { GAME_WIDTH as W, FONT } from '../config/game.js';
import { CSS } from '../config/palette.js';
import { CHARACTERS, CHARACTER_IDS, isCharUnlocked, equippedChar } from '../config/characters.js';
import { CORES } from '../config/economy.js';
import { Save } from '../systems/save.js';
import { Sound } from '../systems/sound.js';
import { panel } from './StormTitle.js';
import { HUD_ELEMENT_FRAME, RES_FRAME } from './SkillBar.js';
import { WalletScene } from './WalletScene.js';
import { GOLD, cssOf, fit, tapper, pageBackdrop, pageHeader, backButton, walletBar, goldTitle } from './hub-kit.js';

const L = 30; // 左右边距
const text = (s, x, y, str, size, color, bold = false) => s.add.text(x, y, str, { fontFamily: FONT, fontSize: size + 'px', fontStyle: bold ? 'bold' : 'normal', color });

export class ShopScene extends WalletScene {
  constructor() {
    super('Shop');
  }

  create() {
    this.panel = this.toastT = null; // 场景重开会复用实例
    pageBackdrop(this);
    pageHeader(this);
    backButton(this, () => this.scene.start('Menu'));
    this.wallet = walletBar(this, W - 14 - 358, ['gold', 'cores']);
    goldTitle(this, W / 2, 138, '商 城', 44);

    const forSale = CHARACTER_IDS.filter((id) => CHARACTERS[id].forSale);
    const left = forSale.filter((id) => !isCharUnlocked(id, Save)).length;
    const price = Save.charPrice();
    this.section(206, '招募角色', !left ? '全部招募了' : price === CORES.charFirstPrice ? `第一次只要 ${price} 晶核，之后 ${CORES.charPrice}` : `每位 ${price} 晶核`);
    this.cards = forSale.map((id, i) => this.charCard(id, L + 162 + (i % 2) * 336, 340 + Math.floor(i / 2) * 222));

    this.section(690, '凝炼晶核', `${CORES.perCore} 金币一枚，不能换回来`);
    this.convertBtns = [1, 5, 10].map((n, i) => this.coreCard(n, W / 2 + (i - 1) * 222, 804));

    this.section(922, '元素研修', '元素越练越强');
    this.studyRow(1012);

    text(this, W / 2, 1150, '金币：打怪掉落、通关结算、每日挑战\n晶核：前七关第一次通关送，也能用金币凝炼\n没有充值，也不卖能量和复活', 21, '#aebbd4').setAlign('center').setLineSpacing(8).setOrigin(0.5);
  }

  section(y, title, note) {
    const g = this.add.graphics();
    g.fillStyle(GOLD, 1).fillRect(L, y - 13, 5, 26);
    text(this, L + 18, y, title, 29, '#ffe9b8', true).setOrigin(0, 0.5);
    text(this, W - L, y, note, 20, '#aebbd4').setOrigin(1, 0.5);
  }

  // 一张角色卡 324×206：法师站在角色颜色的光里，右边名字、一句话、价格
  charCard(id, x, y) {
    const c = CHARACTERS[id], own = isCharUnlocked(id, Save), price = Save.charPrice();
    const CW = 324, CH = 206;
    const box = this.add.container(x, y);
    const bg = panel(this, CW, CH, 0x0c1530, 0.97, 18).setStrokeStyle(2, c.color, own ? 0.45 : 0.9);
    const glow = this.add.image(-CW / 2 + 66, -8, 'glow').setTint(c.color).setBlendMode(Phaser.BlendModes.ADD).setDisplaySize(190, 220).setAlpha(0.5);
    const hero = this.add.image(-CW / 2 + 66, -10, this.textures.exists('w-player') ? 'w-player' : 'player').setDisplaySize(84, 131);
    const seal = this.add.graphics();
    seal.fillStyle(0x070b18, 1).fillCircle(-CW / 2 + 34, -CH / 2 + 34, 21).lineStyle(2, c.color, 1).strokeCircle(-CW / 2 + 34, -CH / 2 + 34, 21);
    const tx = -CW / 2 + 130;
    box.add([bg, glow, hero, seal, text(this, -CW / 2 + 34, -CH / 2 + 34, c.icon, 23, cssOf(c.color), true).setOrigin(0.5),
      fit(text(this, tx, -CH / 2 + 36, c.name, 27, own ? '#d8e0f2' : '#ffffff', true).setOrigin(0, 0.5), CW / 2 - 14 - tx)]);
    const brief = text(this, tx, -CH / 2 + 62, c.brief.join('\n'), 20, '#c3cee4').setLineSpacing(5);
    box.add(fit(brief, CW / 2 - 12 - tx));
    // 底部：价格 / 已拥有
    const by = CH / 2 - 34;
    const tag = panel(this, 176, 46, own ? 0x1b2a3d : 0x2b1f57, 1, 23).setStrokeStyle(1.5, own ? 0x6fd6a0 : 0xa98bff, 0.9).setPosition(tx + 86, by);
    box.add(tag);
    if (own) {
      box.add(text(this, tx + 86, by, equippedChar(Save) === id ? '使用中' : '已拥有 · 换上', 21, '#9fe8b8', true).setOrigin(0.5));
    } else {
      const t = text(this, tx + 92, by, String(price), 27, '#ffffff', true).setOrigin(0, 0.5);
      box.add([this.add.image(tx + 66, by, 'hud-resources', RES_FRAME.cores).setDisplaySize(38, 38), t]);
      if (price < CORES.charPrice) {
        const old = text(this, tx + 100 + t.width, by + 2, String(CORES.charPrice), 18, '#9c8fc8').setOrigin(0, 0.5);
        box.add([old, this.add.rectangle(old.x + old.width / 2, by + 2, old.width + 6, 2, 0x9c8fc8)]);
      }
    }
    box.setSize(CW, CH).setInteractive({ useHandCursor: true });
    tapper(box, () => {
      Sound.play('pick');
      if (own) this.scene.start('CharacterSelect'); else this.openBuy(id);
    }, bg, c.color);
    return { id, own, box };
  }

  coreCard(n, x, y) {
    const CW = 210, CH = 164, cost = n * CORES.perCore, ok = Save.gold >= cost;
    const box = this.add.container(x, y);
    const bg = panel(this, CW, CH, 0x0c1530, 0.97, 18).setStrokeStyle(2, 0xa98bff, 0.8);
    box.add([bg, this.add.image(0, -34, 'glow').setTint(0x7a55ff).setBlendMode(Phaser.BlendModes.ADD).setDisplaySize(180, 130).setAlpha(0.55)]);
    // 数量越多堆得越高
    const pile = n === 1 ? [[0, -36, 78]] : n === 5 ? [[-34, -28, 56], [34, -28, 56], [0, -38, 74]] : [[-48, -26, 52], [48, -26, 52], [-26, -40, 62], [26, -40, 62], [0, -32, 76]];
    for (const [dx, dy, d] of pile) box.add(this.add.image(dx, dy, 'hud-resources', RES_FRAME.cores).setDisplaySize(d, d));
    box.add(text(this, CW / 2 - 14, -CH / 2 + 24, `×${n}`, 25, '#ffffff', true).setOrigin(1, 0.5).setStroke('#1a1040', 5));
    const t = text(this, 14, 50, String(cost), 25, ok ? CSS.gold : '#ff9a8a', true).setOrigin(0.5);
    box.add([panel(this, 164, 44, 0x2a2416, 1, 22).setStrokeStyle(1.5, 0xf0c060, ok ? 0.9 : 0.4).setPosition(0, 50), this.add.image(14 - t.width / 2 - 22, 50, 'coin').setDisplaySize(28, 28), t]);
    box.setSize(CW, CH).setInteractive({ useHandCursor: true });
    tapper(box, () => { Sound.play('pick'); this.openConvert(n); }, bg, 0xa98bff);
    return box;
  }

  studyRow(y) {
    const CW = W - 2 * L, CH = 124;
    const box = this.add.container(W / 2, y);
    const bg = panel(this, CW, CH, 0x0c1530, 0.97, 18).setStrokeStyle(2, 0x5fd08a, 0.8);
    box.add(bg);
    ['fire', 'water', 'ice', 'thunder', 'wind', 'earth', 'poison', 'light', 'void'].forEach((k, i) => {
      box.add(this.add.image(-CW / 2 + 44 + i * 47, -24, 'hud-elements', HUD_ELEMENT_FRAME[k]).setDisplaySize(50, 50));
    });
    box.add([text(this, -CW / 2 + 22, 30, '花金币永久提高元素伤害，再用无尽材料突破', 21, '#d8e0f2').setOrigin(0, 0.5), text(this, CW / 2 - 22, -4, '去研修 ›', 26, CSS.gold, true).setOrigin(1, 0.5)]);
    box.setSize(CW, CH).setInteractive({ useHandCursor: true });
    tapper(box, () => { Sound.play('pick'); this.scene.start('Study', { from: 'Shop' }); }, bg, 0x5fd08a);
    this.studyBtn = box;
  }

  // 凝炼后钱变了：整页重画，价格颜色和余额一起更新，提示留在新页面上（招募成功的重画在 WalletScene.buy 里）
  refreshWallet() {
    this.wallet.refresh();
    this.convertBtns.forEach((b) => b.destroy());
    this.convertBtns = [1, 5, 10].map((n, i) => this.coreCard(n, W / 2 + (i - 1) * 222, 804));
  }
}
