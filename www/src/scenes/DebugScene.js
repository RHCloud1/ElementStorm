// 测试用技能面板（用户：下一版测试先给一个额外的技能选择栏，可以直接试或者换所有技能，方便测试）。
// HUD 左上"技"按钮打开（config/game.js DEBUG_PANEL 控制，正式版关掉）。打开时游戏暂停。
//   元素技能：点一下 = 学会并直接满级；已有的再点 = 移除（起始技能不能移除）
//   组合技：点一下 = 自动补齐两个材料并满级，直接融合 / 合成（不检查起始技能和名额限制）
//   工具：起始觉醒 +1、全部满级、清空（保留起始技能）
import { GAME_WIDTH, GAME_HEIGHT, FONT } from '../config/game.js';
import { HEX, CSS } from '../config/palette.js';
import { WEAPONS } from '../config/weapons.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { PAIRS, elementOfSkill } from '../config/fusions.js';
import { MAIN_WEAPONS, mainDef } from '../config/mains.js';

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
    L.add(this.add.text(cx, 46, '测试 · 技能面板', { fontFamily: FONT, fontSize: '34px', fontStyle: 'bold', color: CSS.uiAccent }).setOrigin(0.5));
    L.add(this.add.text(cx, 84, '点元素 = 学会并满级（再点移除）；点组合技 = 直接合成', { fontFamily: FONT, fontSize: '20px', color: CSS.uiDim }).setOrigin(0.5));
    // 元素技能 3 × 3
    let y = 130;
    MAIN_WEAPONS.forEach((m, i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const el = elOf(m.el);
      const owned = w.owned.has(m.id);
      const starter = w.starter === m.id;
      const label = `${el.name} ${WEAPONS[m.id].name}${starter ? '★' : ''}${owned ? ` Lv${w.levelOf(m.id)}` : ''}`;
      this.btn(24 + col * 228 + 106, y + row * 58, 212, 50, label, owned ? el.color : HEX.uiBorder, owned, () => this.toggleSkill(m.id));
    });
    // 工具
    y += 3 * 58 + 8;
    const st = w.starter && w.owned.get(w.starter);
    const md = st && mainDef(w.starter);
    const aw = st ? `${st.awaken}/${md?.awaken.length ?? 0}` : '-';
    this.btn(24 + 106, y, 212, 50, `起始觉醒 +1（${aw}）`, HEX.gold, false, () => this.awaken());
    this.btn(24 + 228 + 106, y, 212, 50, '全部满级', HEX.uiAccent, false, () => this.maxAll());
    this.btn(24 + 456 + 106, y, 212, 50, '清空（留起始）', HEX.hp, false, () => this.clearAll());
    // 组合技 3 列
    y += 66;
    L.add(this.add.text(24, y, '组合技', { fontFamily: FONT, fontSize: '24px', fontStyle: 'bold', color: CSS.uiText }));
    y += 40;
    const pairs = PAIRS.filter((p) => !p.reserved);
    pairs.forEach((p, i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const a = elOf(p.els[0]);
      const b = elOf(p.els[1]);
      const have = this.hasPair(p);
      this.btn(24 + col * 228 + 106, y + row * 50, 212, 44, `${a.name}${b.name} ${p.name}`, have ? b.color : HEX.uiBorder, have, () => this.makePair(p), '18px');
    });
    // 关闭
    this.btn(cx, GAME_HEIGHT - 50, 300, 64, '关闭（继续游戏）', HEX.uiAccent, true, () => {
      this.scene.stop();
      this.gs.scene.resume();
    }, '26px');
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
    if (w.owned.has(id)) {
      if (id === w.starter) { this.maxOut(id); return; }
      w.owned.get(id).destroy();
      w.owned.delete(id);
      return;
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
    const h = w.owned.get(p.host);
    if (h && (h.fused || h.fusion)) { h.destroy(); w.owned.delete(p.host); }
    // 组合里有起始技能：测试面板允许，起始技能当普通技能处理（会被消耗）
    if (w.starter === p.host || w.starter === matId) w.starter = null;
    for (const id of [p.host, matId]) { w.consumed.delete(elementOfSkill(WEAPONS[id])); this.maxOut(id); }
    w.fuse(p.host, matId, p);
  }

  awaken() {
    const w = this.gs.weapons;
    const inst = w.starter && w.owned.get(w.starter);
    const m = inst && mainDef(w.starter);
    if (!m || inst.awaken >= m.awaken.length) return;
    this.maxOut(w.starter);
    inst.awakenWith(m.awaken[inst.awaken]);
  }

  maxAll() {
    for (const id of [...this.gs.weapons.owned.keys()]) this.maxOut(id);
  }

  clearAll() {
    const w = this.gs.weapons;
    for (const [id, inst] of [...w.owned]) {
      if (id === w.starter) continue;
      inst.destroy();
      w.owned.delete(id);
    }
    w.consumed.clear();
  }
}
