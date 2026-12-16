// 选择角色（ES-CHAR-01）：主菜单「角色」那一行进入；点已解锁的角色 = 选中（写进存档 lastChar，之后每局开局都用它）并回主菜单。
// 角色和起始元素互相独立（先选角色，再选起始元素）。外观是功能占位（交给 Codex）。
// pick(id, force) 给测试脚本直接调用（force 跳过解锁检查）。
// D17（Codex docs/design-review-currency.md）：出售的角色用风暴晶核招募（首次任选一位 30，之后 60）；晶核不够时可在同一确认页按差额用金币凝炼；
// 顶部显示金币 / 晶核和「凝炼」入口（1 枚 / 10 枚）；每个角色都能「训练场试用」（不消耗、不产资源、不推进进度）。界面是功能占位（交给 Codex）。
import { GAME_WIDTH, GAME_HEIGHT, FONT } from '../config/game.js';
import { HEX, CSS } from '../config/palette.js';
import { Sound } from '../systems/sound.js';
import { Save } from '../systems/save.js';
import { CHARACTERS, CHARACTER_IDS, isCharUnlocked, charUnlockText, equippedChar } from '../config/characters.js';
import { CORES } from '../config/economy.js';
import { equippedMain } from '../config/mains.js';
import { RES_FRAME } from './SkillBar.js';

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

  // T-018：单独凝炼先确认（消耗、获得、兑换后双币余额、单向提示）；金币不够时按钮禁用。招募补差仍是招募面板的一次确认
  openConvert(n) {
    if (this.panel) return;
    const cost = n * CORES.perCore;
    const ok = Save.gold >= cost;
    const lines = [
      `凝炼 ${n} 枚风暴晶核`,
      `消耗 ${cost} 金币　获得 ${n} 晶核`,
      ok ? `兑换后：金币 ${Save.gold - cost}　晶核 ${Save.cores + n}` : `金币不够：现有 ${Save.gold}，还差 ${cost - Save.gold}`,
      '凝炼是单向的，晶核不能换回金币',
    ];
    const { layer, bounds } = this.dialog(HEX.uiBorder, lines, [
      { text: ok ? `确认凝炼（-${cost} 金币）` : '金币不够', on: ok, fn: () => this.convert(n) },
      { text: '取消', on: true, fn: () => this.closeBuy() },
    ]);
    this.panel = { kind: 'convert', n, layer, lines, canConvert: ok, bounds }; // lines / canConvert / bounds：测试脚本读取
  }

  /**
   * T-025：确认面板统一排版 —— 先排正文（自动换行），按换行后的实际下边界往下依次放按钮（间距 GAP），
   * 面板高度按内容算、整体在屏幕中间。返回 { layer, bounds }，bounds 是面板 / 正文 / 各按钮的实际边界（测试脚本读取）。
   */
  dialog(color, lines, buttons) {
    const cx = GAME_WIDTH / 2, W = 640, PAD = 34, GAP = 18, TEXT_GAP = 28;
    const layer = [];
    layer.push(this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, HEX.void, 0.85).setOrigin(0, 0).setInteractive().setDepth(40));
    // T-071：每行自己分好，不再自动折行（以前会在「现有 15」后面断开）；长数字时整段等比缩小
    const text = this.add.text(cx, 0, lines.join('\n\n'), { fontFamily: FONT, fontSize: '26px', color: CSS.uiText, align: 'center', lineSpacing: 4 })
      .setOrigin(0.5, 0).setDepth(41);
    if (text.width > W - 2 * PAD) text.setScale((W - 2 * PAD) / text.width);
    layer.push(text);
    const btns = buttons.map((d) => {
      const b = this.add.text(cx, 0, d.text, { fontFamily: FONT, fontSize: '28px', fontStyle: 'bold', color: d.on ? CSS.uiAccent : CSS.uiDim, backgroundColor: '#1a1f33', padding: { x: 28, y: 12 } })
        .setOrigin(0.5, 0).setDepth(41);
      if (b.width > W - 2 * PAD) b.setScale((W - 2 * PAD) / b.width);
      if (d.on) b.setInteractive({ useHandCursor: true }).on('pointerup', d.fn);
      layer.push(b);
      return b;
    });
    const bh = btns.reduce((h, b) => h + b.displayHeight, 0) + GAP * (btns.length - 1);
    const H = PAD + text.displayHeight + TEXT_GAP + bh + PAD;
    const top = Math.max(20, (GAME_HEIGHT - H) / 2);
    // 面板底板量完内容再建（Rectangle.setSize 不可靠，见 DEVELOPING 踩坑），depth 40 在正文 / 按钮（41）下面
    layer.push(this.add.rectangle(cx, top + H / 2, W, H, HEX.uiPanel, 1).setStrokeStyle(2, color, 1).setDepth(40));
    text.setY(top + PAD);
    let y = top + PAD + text.displayHeight + TEXT_GAP;
    for (const b of btns) { b.setY(y); y += b.displayHeight + GAP; }
    const box = (o) => { const r = o.getBounds(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right) }; };
    const bounds = { panel: { top: Math.round(top), bottom: Math.round(top + H), left: cx - W / 2, right: cx + W / 2 }, text: box(text), buttons: btns.map(box) };
    return { layer, bounds };
  }

  // 凝炼 n 枚晶核（50 金币 1 枚，单向）：只在确认面板里成交，连点只成交一次
  convert(n) {
    if (!this.panel || this.panel.kind !== 'convert' || this.panel.n !== n || this.panel.done) return false;
    this.panel.done = true;
    this.closeBuy();
    const ok = Save.convert(n);
    this.toast(ok ? `凝炼 ${n} 枚晶核（-${n * CORES.perCore} 金币）` : `金币不够：凝炼 ${n} 枚需要 ${n * CORES.perCore}`);
    if (ok) Sound.play('coin');
    this.refreshWallet();
    return ok;
  }

  toast(text) {
    if (this.toastT) this.toastT.destroy();
    this.toastT = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT - 90, text, { fontFamily: FONT, fontSize: '24px', color: CSS.uiText, backgroundColor: '#1a1f33', padding: { x: 16, y: 10 } }).setOrigin(0.5).setDepth(50);
    this.time.delayedCall(1800, () => { if (this.toastT) { this.toastT.destroy(); this.toastT = null; } });
  }

  // 没拥有的角色：招募 / 按差额凝炼并招募 / 试用 / 取消
  openBuy(id) {
    if (this.panel || Save.ownsChar(id)) return; // 已招募的不再弹
    const c = CHARACTERS[id];
    const price = Save.charPrice();
    const need = Math.max(0, price - Save.cores);
    const gold = need * CORES.perCore;
    // T-017：金币也不够时不预告余额（以前会算出负数），只写还差多少金币；按钮禁用
    // T-071（Codex D21）：现有 / 价格 / 缺口和消耗 / 确认后余额各占一行，不再一段长句自动折行；凝炼时保留单向提示
    const canBuy = need === 0 || Save.gold >= gold;
    const lines = [
      `招募 ${c.name}`,
      `现有　${Save.gold} 金币　·　${Save.cores} 晶核`,
      `价格　${price} 晶核${price === CORES.charFirstPrice ? '（首次招募价）' : ''}`,
      need === 0 ? `确认后　${Save.gold} 金币　·　${Save.cores - price} 晶核`
        : canBuy ? `缺 ${need} 晶核　→　凝炼消耗 ${gold} 金币\n确认后　${Save.gold - gold} 金币　·　0 晶核`
          : `缺 ${need} 晶核，需 ${gold} 金币凝炼\n还差 ${gold - Save.gold} 金币`,
      ...(need > 0 ? ['凝炼是单向的，晶核不能换回金币'] : []),
    ];
    const { layer, bounds } = this.dialog(c.color, lines, [
      { text: need === 0 ? `招募（${price} 晶核）` : canBuy ? `凝炼并招募（${gold} 金币）` : `金币不够（还差 ${gold - Save.gold}）`, on: canBuy, fn: () => this.buy(id) },
      { text: '训练场试用', on: true, fn: () => this.trial(id) },
      { text: '取消', on: true, fn: () => this.closeBuy() },
    ]);
    this.panel = { id, layer, kind: 'buy', lines, canBuy, bounds }; // lines / canBuy / bounds：测试脚本读取
  }

  closeBuy() {
    if (!this.panel) return;
    for (const o of this.panel.layer) o.destroy();
    this.panel = null;
  }

  // 招募（一次确认最多扣一次；余额不足不扣）
  buy(id) {
    if (this.panel && this.panel.kind === 'buy') { if (this.panel.done) return false; this.panel.done = true; } // 连点只成交一次
    const r = Save.buyChar(id, true);
    this.closeBuy();
    if (!r.ok) { this.toast('晶核 / 金币不够'); return false; }
    Sound.play('levelup');
    Save.data.lastChar = id;
    Save.markDirty();
    this.scene.restart();
    return true;
  }

  // 训练场试用：第 1 关、不消耗、不产资源、不推进进度
  trial(id) {
    this.closeBuy();
    Sound.play('pick');
    this.scene.start('Game', { stage: 1, main: equippedMain(Save), character: id, trial: true });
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
