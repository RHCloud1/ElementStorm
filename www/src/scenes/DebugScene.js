// 测试用技能面板（用户：下一版测试先给一个额外的技能选择栏，可以直接试或者换所有技能，方便测试）。
// HUD 左上"技"按钮打开（config/game.js DEBUG_PANEL 控制，正式版关掉）。打开时游戏暂停。
//   第一行 觉醒版（用户：清空后起始技能就没了 → 第一行直接给所有起始技能的特殊版本，当成单独学习的技能）：
//     点一下 = 满级 + 两档觉醒全开、不能融合的版本（替换同元素的普通版）；再点移除
//   元素技能：点一下 = 学会并直接满级；已有的再点 = 移除
//   组合技：点一下 = 自动补齐两个材料并满级，直接融合 / 合成（不检查起始技能和名额限制）
//   工具：全部满级、清空（全部清掉，包括起始技能）
import { GAME_WIDTH, GAME_HEIGHT, FONT } from '../config/game.js';
import { HEX, CSS } from '../config/palette.js';
import { WEAPONS } from '../config/weapons.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { PAIRS, elementOfSkill } from '../config/fusions.js';
import { MAIN_WEAPONS } from '../config/mains.js';

function cssOf(hex) {
  return '#' + hex.toString(16).padStart(6, '0');
}
const elOf = (k) => ELEMENTS[k] || MAIN_ELEMENTS[k];
const skillOf = (el) => MAIN_WEAPONS.find((m) => m.el === el)?.id;

export class DebugScene extends Phaser.Scene {
  constructor() {
    super('Debug');
  }

  create() {
    this.gs = this.scene.get('Game');
    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, HEX.void, 0.92).setOrigin(0, 0).setInteractive();
    this.layer = this.add.container(0, 0);
    this.draw();
  }

  draw() {
    this.layer.removeAll(true);
    const L = this.layer;
    const w = this.gs.weapons;
    const cx = GAME_WIDTH / 2;
    L.add(this.add.text(cx, 40, '测试 · 技能面板', { fontFamily: FONT, fontSize: '32px', fontStyle: 'bold', color: CSS.uiAccent }).setOrigin(0.5));
    L.add(this.add.text(cx, 72, '觉醒版 = 起始技能满级 + 两档觉醒（不能融合）\n点元素 = 满级（再点移除）；点组合技 = 直接合成', {
      fontFamily: FONT, fontSize: '17px', color: CSS.uiDim, align: 'center',
    }).setOrigin(0.5));
    const col = (i) => 24 + (i % 3) * 228 + 106;
    // 觉醒版 3 × 3
    let y = 120;
    L.add(this.add.text(24, y - 8, '觉醒版', { fontFamily: FONT, fontSize: '20px', fontStyle: 'bold', color: CSS.gold }).setOrigin(0, 0.5));
    y += 22;
    MAIN_WEAPONS.forEach((m, i) => {
      const el = elOf(m.el);
      const inst = w.owned.get(m.id);
      const on = !!(inst && inst.awaken > 0);
      this.btn(col(i), y + Math.floor(i / 3) * 50, 212, 44, `${el.name} ${m.awaken[m.awaken.length - 1].name}`, on ? HEX.gold : HEX.uiBorder, on, () => this.toggleAwakened(m), '18px');
    });
    // 元素技能 3 × 3
    y += 3 * 50 + 12;
    L.add(this.add.text(24, y - 8, '元素技能', { fontFamily: FONT, fontSize: '20px', fontStyle: 'bold', color: CSS.uiText }).setOrigin(0, 0.5));
    y += 22;
    MAIN_WEAPONS.forEach((m, i) => {
      const el = elOf(m.el);
      const inst = w.owned.get(m.id);
      const owned = !!inst && !(inst.awaken > 0);
      const label = `${el.name} ${WEAPONS[m.id].name}${owned ? (inst.fusion ? ' 融' : ` Lv${inst.level}`) : ''}`;
      this.btn(col(i), y + Math.floor(i / 3) * 50, 212, 44, label, owned ? el.color : HEX.uiBorder, owned, () => this.toggleSkill(m.id), '18px');
    });
    // 工具
    y += 3 * 50 + 6;
    this.btn(24 + 106 + 114, y, 440, 44, '全部满级', HEX.uiAccent, false, () => this.maxAll(), '18px');
    this.btn(24 + 456 + 106, y, 212, 44, '清空全部', HEX.hp, false, () => this.clearAll(), '18px');
    // 组合技 3 列
    y += 40;
    L.add(this.add.text(24, y, '组合技', { fontFamily: FONT, fontSize: '20px', fontStyle: 'bold', color: CSS.uiText }).setOrigin(0, 0.5));
    y += 28;
    const pairs = PAIRS.filter((p) => !p.reserved);
    pairs.forEach((p, i) => {
      const a = elOf(p.els[0]);
      const b = elOf(p.els[1]);
      const have = this.hasPair(p);
      this.btn(col(i), y + Math.floor(i / 3) * 44, 212, 39, `${a.name}${b.name} ${p.name}`, have ? b.color : HEX.uiBorder, have, () => this.makePair(p), '17px');
    });
    // 关闭
    this.btn(cx, GAME_HEIGHT - 40, 300, 56, '关闭（继续游戏）', HEX.uiAccent, true, () => {
      this.scene.stop();
      this.gs.scene.resume();
    }, '24px');
  }

  btn(x, y, w, h, text, color, on, fn, size = '20px') {
    const c = this.add.container(x, y);
    const bg = this.add.rectangle(0, 0, w, h, on ? HEX.uiPanel2 : HEX.uiPanel, 0.95).setStrokeStyle(2, color, on ? 1 : 0.7);
    const t = this.add.text(0, 0, text, { fontFamily: FONT, fontSize: size, fontStyle: on ? 'bold' : 'normal', color: on ? cssOf(color) : CSS.uiText }).setOrigin(0.5);
    if (t.width > w - 10) t.setScale((w - 10) / t.width);
    c.add([bg, t]).setSize(w, h).setInteractive({ useHandCursor: true });
    c.on('pointerup', () => { fn(); this.draw(); });
    this.layer.add(c);
    return c;
  }

  maxOut(id) {
    const w = this.gs.weapons;
    if (!w.owned.has(id)) w.add(id);
    while (w.levelOf(id) < w.maxLevel(id)) w.levelUp(id);
  }

  toggleSkill(id) {
    const w = this.gs.weapons;
    const inst = w.owned.get(id);
    if (inst) {
      const awakened = inst.awaken > 0;
      inst.destroy();
      w.owned.delete(id);
      if (!awakened) return; // 普通版再点 = 移除；觉醒版 → 换成普通版
    }
    w.consumed.delete(elementOfSkill(WEAPONS[id]));
    this.maxOut(id);
  }

  hasPair(p) {
    const w = this.gs.weapons;
    if (p.result) return w.owned.has(p.result);
    const h = w.owned.get(p.host);
    return !!(h && h.fusion === p);
  }

  makePair(p) {
    const w = this.gs.weapons;
    if (this.hasPair(p)) return;
    const hostEl = elementOfSkill(WEAPONS[p.host]);
    const matEl = p.els.find((e) => e !== hostEl);
    const matId = skillOf(matEl);
    // 主体已经融合过别的 → 先换成新的主体
    for (const id of [p.host, matId]) {
      const o = w.owned.get(id);
      if (o && (o.fused || o.fusion || o.awaken > 0 || o.locked)) { o.destroy(); w.owned.delete(id); }
    }
    // 组合里有起始技能：测试面板允许，起始技能当普通技能处理（会被消耗）
    if (w.starter === p.host || w.starter === matId) w.starter = null;
    for (const id of [p.host, matId]) { w.consumed.delete(elementOfSkill(WEAPONS[id])); this.maxOut(id); }
    w.fuse(p.host, matId, p);
  }

  // 觉醒版：满级 + 所有觉醒档、锁定不能融合（替换同元素的普通版 / 融合版）；已有觉醒版再点 = 移除
  toggleAwakened(m) {
    const w = this.gs.weapons;
    const inst = w.owned.get(m.id);
    if (inst) {
      const was = inst.awaken > 0;
      inst.destroy();
      w.owned.delete(m.id);
      if (was) return;
    }
    w.consumed.delete(m.el);
    this.maxOut(m.id);
    const a = w.owned.get(m.id);
    for (const cfg of m.awaken) a.awakenWith(cfg);
    a.locked = true; // 和起始技能一样不能融合
  }

  maxAll() {
    for (const id of [...this.gs.weapons.owned.keys()]) this.maxOut(id);
  }

  clearAll() {
    const w = this.gs.weapons;
    for (const inst of w.owned.values()) inst.destroy();
    w.owned.clear();
    w.consumed.clear();
  }
}
