/**
 * 商城（负责人 2026-12-24 要求主界面有商城）：把散在各页的花钱入口集中到一处，只用现有的经济规则（D17），不加新货币。
 *   招募角色：四张角色卡（价格 / 换上 / 使用中），没有的点开是和角色页同一个确认框（招募、按差额凝炼、训练场试用），已经有的点一下直接换上；
 *   凝炼晶核：1 / 5 / 10 枚，50 金币一枚，单向；
 *   元素研修：金币变成元素伤害，跳研修页，返回回到这里；
 *   充值：打开充值网页（ES-CLOUD-01，没填服务器地址就没有这一条）。游戏里得到什么等负责人定。
 * 测试脚本：s.cards（{ id, own, box }）、s.convertBtns、s.studyBtn、s.payBtn、s.wallet，以及 WalletScene 的 panel / openBuy / buy / openConvert / convert。
 * @module M08
 * @feature ES-HUB-01.shop
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只走 Save.buyChar / Save.convert；晶核只能招募角色，不卖强化、清场、复活和能量；充值不改游戏里的钱包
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
import { heroTex } from '../systems/hero-art.js';
import { HUD_ELEMENT_FRAME, RES_FRAME } from './SkillBar.js';
import { Cloud } from '../systems/cloud.js';
import { AccountPanel, TOPUP_NOTE } from './account-panel.js';
import { WalletScene } from './WalletScene.js';
import { GOLD, cssOf, fit, tapper, pageBackdrop, pageHeader, backButton, walletBar, goldTitle, stateTag } from './hub-kit.js';

const L = 30; // 左右边距
const CORE_Y = 822; // 凝炼三张卡的中心
const text = (s, x, y, str, size, color, bold = false) => s.add.text(x, y, str, { fontFamily: FONT, fontSize: size + 'px', fontStyle: bold ? 'bold' : 'normal', color });

export class ShopScene extends WalletScene {
  constructor() {
    super('Shop');
  }

  create() {
    this.open();
    pageBackdrop(this);
    pageHeader(this);
    backButton(this, () => this.scene.start('Menu'));
    this.wallet = walletBar(this, W - 14 - 358, ['gold', 'cores']);
    goldTitle(this, W / 2, 134, '商 城', 44);

    const forSale = CHARACTER_IDS.filter((id) => CHARACTERS[id].forSale);
    const left = forSale.filter((id) => !isCharUnlocked(id, Save)).length;
    const price = Save.charPrice();
    this.section(197, '招募角色', !left ? '全部招募了' : price === CORES.charFirstPrice ? `第一次只要 ${price} 晶核，之后 ${CORES.charPrice}` : `每位 ${price} 晶核`);
    this.cards = forSale.map((id, i) => this.charCard(id, L + 162 + (i % 2) * 336, 332 + Math.floor(i / 2) * 232));

    this.section(709, '凝炼晶核', `${CORES.perCore} 金币一枚，不能换回来`);
    this.convertBtns = [1, 5, 10].map((n, i) => this.coreCard(n, W / 2 + (i - 1) * 225, CORE_Y));

    this.section(945, '元素研修', '元素越练越强');
    this.studyRow(1031);

    const pay = Cloud.enabled;
    if (pay) this.payRow(1218); else this.payBtn = null;
    text(this, W / 2, pay ? 1134 : 1160, `金币：打怪掉落、通关结算、每日挑战\n晶核：前七关第一次通关送，也能用金币凝炼${pay ? '' : '\n没有充值，也不卖能量和复活'}`, 21, '#aebbd4').setAlign('center').setLineSpacing(8).setOrigin(0.5);
    this.greet();
  }

  section(y, title, note) {
    const g = this.add.graphics();
    g.fillStyle(GOLD, 1).fillRect(L, y - 13, 5, 26);
    text(this, L + 18, y, title, 29, '#ffe9b8', true).setOrigin(0, 0.5);
    text(this, W - L, y, note, 20, '#aebbd4').setOrigin(1, 0.5);
  }

  // 一张角色卡 324×220：法师站在角色颜色的光里，右边名字、一句话、价格
  charCard(id, x, y) {
    const c = CHARACTERS[id], own = isCharUnlocked(id, Save), price = Save.charPrice();
    const CW = 324, CH = 220, using = equippedChar(Save) === id;
    const box = this.add.container(x, y);
    const bg = panel(this, CW, CH, using ? 0x18254f : 0x0c1530, 0.97, 18).setStrokeStyle(2, c.color, 0.9);
    const glow = this.add.image(-CW / 2 + 66, -8, 'glow').setTint(c.color).setBlendMode(Phaser.BlendModes.ADD).setDisplaySize(200, 240).setAlpha(0.5);
    const hero = this.add.image(-CW / 2 + 66, 6, heroTex(this, id)).setDisplaySize(94, 147);
    const seal = this.add.graphics();
    seal.fillStyle(0x070b18, 1).fillCircle(-CW / 2 + 34, -CH / 2 + 34, 21).lineStyle(2, c.color, 1).strokeCircle(-CW / 2 + 34, -CH / 2 + 34, 21);
    const tx = -CW / 2 + 130;
    box.add([bg, glow, hero, seal, text(this, -CW / 2 + 34, -CH / 2 + 34, c.icon, 23, cssOf(c.color), true).setOrigin(0.5),
      fit(text(this, tx, -CH / 2 + 34, c.name, 27, '#ffffff', true).setOrigin(0, 0.5), CW / 2 - 14 - tx)]);
    const brief = text(this, tx, -CH / 2 + 58, c.brief.join('\n'), 20, '#c3cee4').setLineSpacing(5);
    box.add(fit(brief, CW / 2 - 12 - tx));
    // 底部：价格 / 已拥有
    box.add(stateTag(this, tx + 88, CH / 2 - 34, 176, own ? (using ? 'using' : 'own') : 'price', { price, old: price < CORES.charPrice ? CORES.charPrice : 0 }));
    box.setSize(CW, CH).setInteractive({ useHandCursor: true });
    tapper(box, () => {
      if (this.fresh()) return;
      if (own && !using) { this.equip(id); return; }
      Sound.play('pick');
      if (using) this.toast(`${c.name} 正在使用`); else this.openBuy(id);
    }, bg, c.color);
    return { id, own, box };
  }

  coreCard(n, x, y) {
    const CW = 210, CH = 176, cost = n * CORES.perCore, ok = Save.gold >= cost;
    const box = this.add.container(x, y);
    const bg = panel(this, CW, CH, 0x0c1530, 0.97, 18).setStrokeStyle(2, 0xa98bff, 0.8);
    box.add([bg, this.add.image(0, -42, 'glow').setTint(0x7a55ff).setBlendMode(Phaser.BlendModes.ADD).setDisplaySize(180, 130).setAlpha(0.55)]);
    // 数量越多堆得越高
    const pile = n === 1 ? [[0, -44, 78]] : n === 5 ? [[-34, -38, 56], [34, -38, 56], [0, -46, 74]] : [[-50, -36, 52], [50, -36, 52], [-27, -50, 62], [27, -50, 62], [0, -42, 76]];
    for (const [dx, dy, d] of pile) box.add(this.add.image(dx, dy, 'hud-resources', RES_FRAME.cores).setDisplaySize(d, d));
    box.add(text(this, 0, 14, `×${n}`, 24, '#ffffff', true).setOrigin(0.5).setStroke('#1a1040', 5));
    const t = text(this, 14, 56, String(cost), 25, ok ? CSS.gold : '#ff9a8a', true).setOrigin(0.5);
    box.add([panel(this, 164, 44, 0x2a2416, 1, 22).setStrokeStyle(1.5, 0xf0c060, ok ? 0.9 : 0.4).setPosition(0, 56), this.add.image(14 - t.width / 2 - 22, 56, 'coin').setDisplaySize(28, 28), t]);
    box.setSize(CW, CH).setInteractive({ useHandCursor: true });
    tapper(box, () => { if (this.fresh()) return; Sound.play('pick'); this.openConvert(n); }, bg, 0xa98bff);
    return box;
  }

  studyRow(y) {
    const CW = W - 2 * L, CH = 120;
    const box = this.add.container(W / 2, y);
    const bg = panel(this, CW, CH, 0x0c1530, 0.97, 18).setStrokeStyle(2, 0x5fd08a, 0.8);
    box.add(bg);
    ['fire', 'water', 'ice', 'thunder', 'wind', 'earth', 'poison', 'light', 'void'].forEach((k, i) => {
      box.add(this.add.image(-CW / 2 + 44 + i * 47, -24, 'hud-elements', HUD_ELEMENT_FRAME[k]).setDisplaySize(50, 50));
    });
    box.add([text(this, -CW / 2 + 22, 30, '花金币永久提高元素伤害，再用无尽材料突破', 21, '#d8e0f2').setOrigin(0, 0.5), text(this, CW / 2 - 22, -4, '去研修 ›', 26, CSS.gold, true).setOrigin(1, 0.5)]);
    box.setSize(CW, CH).setInteractive({ useHandCursor: true });
    tapper(box, () => { if (this.fresh()) return; Sound.play('pick'); this.scene.start('Study', { from: 'Shop' }); }, bg, 0x5fd08a);
    this.studyBtn = box;
  }

  payRow(y) {
    const CW = W - 2 * L, CH = 78;
    const box = this.add.container(W / 2, y);
    const bg = panel(this, CW, CH, 0x0c1530, 0.97, 18).setStrokeStyle(2, GOLD, 0.8);
    box.add([bg, text(this, -CW / 2 + 22, 0, '充值', 28, '#ffe9b8', true).setOrigin(0, 0.5), text(this, -CW / 2 + 100, 1, TOPUP_NOTE, 21, '#d8e0f2').setOrigin(0, 0.5),
      text(this, CW / 2 - 22, 0, '去充值 ›', 26, CSS.gold, true).setOrigin(1, 0.5)]);
    box.setSize(CW, CH).setInteractive({ useHandCursor: true });
    tapper(box, async () => {
      if (this.fresh()) return;
      Sound.play('pick');
      const said = await AccountPanel.topup();
      if (said && this.sys.isActive()) this.toast(said);
    }, bg, GOLD);
    this.payBtn = box;
  }

  // 凝炼后钱变了：整页重画，价格颜色和余额一起更新，提示留在新页面上（招募成功的重画在 WalletScene.buy 里）
  refreshWallet() {
    this.wallet.refresh();
    this.convertBtns.forEach((b) => b.destroy());
    this.convertBtns = [1, 5, 10].map((n, i) => this.coreCard(n, W / 2 + (i - 1) * 225, CORE_Y));
  }
}
