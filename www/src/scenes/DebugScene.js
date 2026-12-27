// 测试用技能面板（用户：下一版测试先给一个额外的技能选择栏，可以直接试或者换所有技能，方便测试）。
// HUD 左上"技"按钮打开（config/game.js DEBUG_PANEL 控制；APK 测试版打开、正式版关掉，见 android/build.sh）。打开时游戏暂停。
// 第二版（用户 12-13：选技能菜单有问题）：
//   主动按钮（ES-MAIN-01，12-24；原来这里是「觉醒版」，觉醒并进了元素技能里）：九个里挑一个，放在右下角；再点拿掉
//   元素筛选：9 个元素，**只用来筛选、不给技能**——
//     选一个元素：下面这个元素的技能 + 所有带它的组合技全部高亮；
//     再选第二个元素：只高亮这两个元素唯一的组合技；再点已选的元素取消；选第三个时顶掉最早选的
//   技能（9 个元素技能 + 36 个组合技）：点了直接获得（满级），**不做冲突判定**——选了的技能就都在，
//     同一个主体的几个组合技可以同时存在、也不消耗元素技能（每个组合技是独立的实例）；再点移除
//   工具：全部满级、清空全部（包括起始技能）、清除筛选
//     元素技能点第二下 = 觉醒甲，第三下 = 觉醒乙，再点移除
//   训练场（ES-TRAIN-01）里多一行：技能等级 1～5（只管普通的元素技能；觉醒、组合技本来就是满级）、被动满级（伤害 / 冷却 / 范围 / 多重各 5 级）、
//     暗的吸力规则、毒沼的叠加规则（两个都只在训练场里算数，退出就还原）
import { GAME_WIDTH, GAME_HEIGHT, FONT, DEBUG_PANEL } from '../config/game.js';
import { HEX, CSS } from '../config/palette.js';
import { WEAPONS } from '../config/weapons.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { PAIRS, elementOfSkill } from '../config/fusions.js';
import { MAIN_WEAPONS, routesOf } from '../config/mains.js';
import { PASSIVE_MAX_LEVEL } from '../config/upgrades.js';
import { REGISTRY } from '../weapons/weapon-manager.js';
import { PULL } from '../config/pull.js';
import { TRAINING } from '../config/training.js';
import { SEAL, SEALS } from '../config/seals.js';
import { Research } from '../systems/research.js';
import { STORM, STORMS } from '../config/storm.js';
import { SPECS, AWAKEN_B } from '../config/specs.js';
import { MAIN_ACTIVES } from '../config/actives.js';

function cssOf(hex) {
  return '#' + hex.toString(16).padStart(6, '0');
}
const elOf = (k) => ELEMENTS[k] || MAIN_ELEMENTS[k];
const pairKey = (p) => `pair:${p.key}`; // 测试面板加的组合技在 owned 里的键（独立实例，不和元素技能冲突；用稳定配方 ID）
const awkKey = (m) => `awk:${m.id}`;               // 测试面板加的觉醒版

const BUILD = ['power', 'haste', 'area', 'multicast']; // 会影响技能的四个被动
const COL_W = 212;
const col = (i) => 24 + (i % 3) * 228 + COL_W / 2;

export class DebugScene extends Phaser.Scene {
  constructor() {
    super('Debug');
    this.sel = []; // 元素筛选（最多两个，跨打开保留）
    this.lv = 5;   // 训练场：元素技能给几级
  }

  create() {
    this.gs = this.scene.get('Game');
    if (!this.gs.training) this.lv = 5;
    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, HEX.void, 0.94).setOrigin(0, 0).setInteractive();
    this.layer = this.add.container(0, 0);
    this.draw();
  }

  // 高亮规则：没选元素 → 全部正常；选一个 → 它的元素技能 + 带它的组合技；选两个 → 只有它们的组合技
  litSkill(el) {
    return this.sel.length === 1 && this.sel[0] === el;
  }

  litPair(p) {
    if (this.sel.length === 1) return p.els.includes(this.sel[0]);
    if (this.sel.length === 2) return p.els.includes(this.sel[0]) && p.els.includes(this.sel[1]);
    return false;
  }

  draw() {
    this.layer.removeAll(true);
    const L = this.layer;
    const w = this.gs.weapons;
    const cx = GAME_WIDTH / 2;
    const filtering = this.sel.length > 0;
    const train = !!this.gs.training;
    L.add(this.add.text(cx, 36, train ? '训练场 · 选技能' : '测试 · 技能面板', { fontFamily: FONT, fontSize: '30px', fontStyle: 'bold', color: CSS.uiAccent }).setOrigin(0.5));
    L.add(this.add.text(cx, 70, train ? '点一下带上，元素技能再点是觉醒（两种），再点拿掉；开打以后点右上角「技」随时换' : '技能点了直接获得（满级、不检查冲突），元素技能再点是专精，再点移除', { fontFamily: FONT, fontSize: '17px', color: CSS.uiDim }).setOrigin(0.5));

    if (!train) this.btn(GAME_WIDTH - 88, 38, 150, 44, '实验场 ›', { color: HEX.gold, on: !!this.gs.lab }, () => { this.scene.start('Lab'); }, '19px'); // T-089

    // 主动按钮 3 × 3
    let y = 100;
    L.add(this.add.text(24, y, '主动按钮（九个里挑一个，在右下角；威力跟着这个技能的等级和觉醒走）', { fontFamily: FONT, fontSize: '19px', fontStyle: 'bold', color: CSS.gold }).setOrigin(0, 0.5));
    y += 34;
    MAIN_WEAPONS.forEach((m, i) => {
      const el = elOf(m.el);
      const on = !!this.gs.actives.main && this.gs.actives.main.skill === m.id;
      this.btn(col(i), y + Math.floor(i / 3) * 48, COL_W, 42, `${el.name} ${MAIN_ACTIVES[m.id].name}`,
        { color: on ? HEX.gold : HEX.uiBorder, on }, () => this.toggleActive(m.id), '18px');
    });

    // 元素筛选：一行 9 个
    y += 3 * 48 + 8;
    L.add(this.add.text(24, y, '元素筛选（只筛选，不给技能）', { fontFamily: FONT, fontSize: '19px', fontStyle: 'bold', color: CSS.uiText }).setOrigin(0, 0.5));
    y += 40;
    const chipW = 70;
    const gap = (GAME_WIDTH - 48 - chipW * 9) / 8;
    MAIN_WEAPONS.forEach((m, i) => {
      const el = elOf(m.el);
      const k = this.sel.indexOf(m.el);
      this.chip(24 + chipW / 2 + i * (chipW + gap), y, chipW, 52, m.el, k);
    });
    y += 42;
    L.add(this.add.text(cx, y, this.filterText(), { fontFamily: FONT, fontSize: '18px', color: filtering ? CSS.uiAccent : CSS.uiDim }).setOrigin(0.5));

    // 元素技能 3 × 3
    y += 34;
    MAIN_WEAPONS.forEach((m, i) => {
      const el = elOf(m.el);
      const inst = w.owned.get(m.id);
      const owned = !!inst && !(inst.awaken > 0) && !inst.fusion;
      const label = owned && inst.spec ? `${el.name} 觉醒·${inst.spec.name}` : `${el.name} ${WEAPONS[m.id].name}${owned ? ` Lv${inst.level}` : ''}`;
      this.btn(col(i), y + Math.floor(i / 3) * 44, COL_W, 39, label,
        { color: el.color, on: owned, lit: this.litSkill(m.el), dim: filtering && !this.litSkill(m.el) }, () => this.cycleSkill(m.id), '18px');
    });

    // 组合技 3 列（36 个）
    y += 3 * 44 - 8;
    L.add(this.add.text(24, y, '组合技', { fontFamily: FONT, fontSize: '19px', fontStyle: 'bold', color: CSS.uiText }).setOrigin(0, 0.5));
    y += 30;
    PAIRS.filter((p) => !p.reserved).forEach((p, i) => {
      const a = elOf(p.els[0]);
      const b = elOf(p.els[1]);
      const lit = this.litPair(p);
      this.btn(col(i), y + Math.floor(i / 3) * 42, COL_W, 37, `${a.name}${b.name} ${p.name}`,
        { color: b.color, color2: a.color, on: this.hasPair(p), lit, dim: filtering && !lit }, () => this.togglePair(p), '17px');
    });

    if (train) { this.drawTrainRow(1064); this.drawStormRow(1112); }

    // 工具 + 关闭
    const ty = GAME_HEIGHT - 112;
    this.btn(col(0), ty, COL_W, 46, '全部满级', { color: HEX.uiAccent }, () => this.maxAll(), '19px');
    this.btn(col(1), ty, COL_W, 46, '清除筛选', { color: HEX.uiAccent }, () => { this.sel = []; }, '19px');
    this.btn(col(2), ty, COL_W, 46, '清空全部技能', { color: HEX.hp }, () => this.clearAll(), '19px');
    this.btn(cx, GAME_HEIGHT - 48, 320, 56, train ? '开 打' : '关闭（继续游戏）', train ? { color: HEX.gold, lit: true } : { color: HEX.uiAccent, on: true }, () => {
      this.scene.stop();
      this.gs.scene.resume();
    }, '24px');
  }

  // 训练场：元素技能的等级 + 被动满级开关 + 暗的吸力规则 + 毒沼的叠加规则
  drawTrainRow(y) {
    this.layer.add(this.add.text(24, y, '等级', { fontFamily: FONT, fontSize: '19px', fontStyle: 'bold', color: CSS.uiText }).setOrigin(0, 0.5));
    for (let k = 1; k <= 5; k++) this.btn(44 + k * 44, y, 40, 44, String(k), { color: HEX.gold, lit: this.lv === k }, () => this.setLevel(k), '22px');
    this.btn(344, y, 108, 44, '被动满级', { color: HEX.gold, on: this.passivesOn() }, () => this.togglePassives(), '18px'); // 伤害 冷却 范围 多重
    // 暗的吸力随距离怎么变弱（ES-PULL-01）：点一下换另一种，马上生效
    if (TRAINING.pullSwitch) this.btn(474, y, 136, 44, `暗吸力：${PULL.law === 'linear' ? '直线' : '引力'}`, { color: HEX.voidEl }, () => { PULL.law = PULL.law === 'linear' ? 'gravity' : 'linear'; }, '18px');
    // 几团毒沼叠在一起：同一只怪只吃一团 / 每团都打（原来的规则）；只管纯毒（config/weapons.js trail.pure.stack）
    const T = WEAPONS.trail.pure;
    this.btn(623, y, 146, 44, `毒沼：${T.stack === 'one' ? '只算一团' : '每团都算'}`, { color: ELEMENTS.poison.color }, () => { T.stack = T.stack === 'one' ? 'all' : 'one'; }, '18px');
  }

  // 元素风暴（ES-STORM-01，试验）：点一下马上刮一场（4 点 = 刚够），正刮着再点同一个 = 换成 8 点的完整形态
  drawStormRow(y) {
    this.layer.add(this.add.text(24, y, '风暴', { fontFamily: FONT, fontSize: '19px', fontStyle: 'bold', color: CSS.uiText }).setOrigin(0, 0.5));
    const now = this.gs.storm.act;
    Object.entries(STORMS).forEach(([el, c], i) => {
      const on = !!now && now.el === el, full = STORM.strong[1];
      this.btn(92 + i * 49, y, 46, 40, on ? `${c.name}${now.tier}` : c.name, { color: elOf(el).color, on }, () => this.gs.storm.test(el, on && now.tier < full ? full : STORM.tier), '15px');
    });
    // 刻印（T-127）：研究到 3 级能借来试；测试版不用等。主角按钮换成同一种元素才看得到效果
    const seals = this.gs.training.seals;
    Object.entries(SEALS).forEach(([el, c], i) => {
      const ok = DEBUG_PANEL || Research.level(el) >= SEAL.study;
      this.btn(545 + i * 66, y, 62, 40, c.name, { color: ok ? elOf(el).color : 0x55618a, on: seals.has(el) }, () => { if (ok) { if (seals.has(el)) seals.delete(el); else seals.add(el); } }, '17px');
    });
  }

  setLevel(k) {
    this.lv = k;
    const w = this.gs.weapons;
    for (const inst of w.owned.values()) if (!inst.fusion && !(inst.awaken > 0) && !inst.spec) inst.level = Math.min(k, w.maxLevel(inst.id));
  }

  passivesOn() {
    return BUILD.every((id) => (this.gs.upgrades.passives.get(id) || 0) >= PASSIVE_MAX_LEVEL);
  }

  togglePassives() {
    const u = this.gs.upgrades, on = this.passivesOn();
    for (const id of BUILD) if (on) u.passives.delete(id); else u.passives.set(id, PASSIVE_MAX_LEVEL);
    u.recalcPlayer();
  }

  filterText() {
    const s = this.sel;
    if (s.length === 0) return '点元素筛选：选一个看它的全部组合，选两个看它们的组合';
    if (s.length === 1) {
      const n = PAIRS.filter((p) => !p.reserved && p.els.includes(s[0])).length;
      return `${elOf(s[0]).name}：元素技能 + ${n} 个组合技已高亮（再选一个元素看唯一组合）`;
    }
    const p = PAIRS.find((x) => !x.reserved && x.els.includes(s[0]) && x.els.includes(s[1]));
    return `${elOf(s[0]).name} + ${elOf(s[1]).name} → ${p ? p.name : '（没有组合）'}`;
  }

  // 元素筛选按钮：k = 在筛选里的序号（-1 = 没选）
  chip(x, y, w, h, key, k) {
    const el = elOf(key);
    const on = k >= 0;
    const c = this.add.container(x, y);
    const glow = this.add.rectangle(0, 0, w + 8, h + 8, el.color, on ? 0.25 : 0);
    const bg = this.add.rectangle(0, 0, w, h, on ? el.color : HEX.uiPanel, on ? 0.45 : 0.95).setStrokeStyle(on ? 3 : 2, el.color, on ? 1 : 0.6);
    const t = this.add.text(0, 0, el.name, { fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: on ? '#ffffff' : cssOf(el.color) }).setOrigin(0.5);
    c.add([glow, bg, t]);
    if (on) c.add(this.add.text(w / 2 - 6, -h / 2 + 4, String(k + 1), { fontFamily: FONT, fontSize: '13px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(1, 0));
    c.setSize(w, h).setInteractive({ useHandCursor: true });
    c.on('pointerup', () => { this.toggleFilter(key); this.draw(); });
    this.layer.add(c);
  }

  toggleFilter(k) {
    const i = this.sel.indexOf(k);
    if (i >= 0) this.sel.splice(i, 1);
    else {
      this.sel.push(k);
      if (this.sel.length > 2) this.sel.shift(); // 第三个顶掉最早选的
    }
  }

  // o: { color 边框色, color2 第二元素色（组合技左边的色条）, on 已拥有, lit 高亮, dim 被筛掉（变暗） }
  btn(x, y, w, h, text, o, fn, size = '20px') {
    const { color, on = false, lit = false, dim = false } = o;
    const c = this.add.container(x, y);
    const parts = [];
    if (lit) parts.push(this.add.rectangle(0, 0, w + 10, h + 10, color, 0.3)); // 高亮：外发光
    const bg = this.add.rectangle(0, 0, w, h, on ? HEX.uiPanel2 : HEX.uiPanel, 0.95)
      .setStrokeStyle(lit ? 3 : 2, lit ? 0xffffff : color, lit || on ? 1 : 0.55);
    parts.push(bg);
    if (on) parts.push(this.add.rectangle(-w / 2 + 4, 0, 6, h - 8, color, 1)); // 已拥有：左边一条元素色
    if (on && o.color2 !== undefined) parts.push(this.add.rectangle(-w / 2 + 11, 0, 5, h - 8, o.color2, 1));
    const t = this.add.text(on ? 6 : 0, 0, (on ? '✓ ' : '') + text, {
      fontFamily: FONT, fontSize: size, fontStyle: on || lit ? 'bold' : 'normal', color: on ? cssOf(color) : lit ? '#ffffff' : CSS.uiText,
    }).setOrigin(0.5);
    if (t.width > w - 18) t.setScale((w - 18) / t.width);
    parts.push(t);
    c.add(parts).setSize(w, h).setInteractive({ useHandCursor: true }).setAlpha(dim ? 0.28 : 1);
    c.on('pointerup', () => { fn(); if (this.sys.isActive()) this.draw(); });
    this.layer.add(c);
    return c;
  }

  // ---- 技能操作（测试脚本也直接调用）----
  spawn(id, lv = Infinity) {
    const w = this.gs.weapons;
    const inst = new REGISTRY[id](w.ctx);
    inst.level = Math.min(lv, w.maxLevel(id));
    return inst;
  }

  remove(key) {
    const w = this.gs.weapons;
    const inst = w.owned.get(key);
    if (!inst) return false;
    inst.destroy();
    w.owned.delete(key);
    if (w.starter === key) w.starter = null;
    return true;
  }

  // 元素技能：没有 → 满级获得；有普通版 → 移除（觉醒版 / 融合过的主体不动，另算）
  toggleSkill(id) {
    const w = this.gs.weapons;
    const inst = w.owned.get(id);
    if (inst && !(inst.awaken > 0) && !inst.fusion) {
      this.remove(id);
      return;
    }
    if (inst) {
      // 键被觉醒版 / 正常流程融合出的主体占着 → 把它挪到独立的键下（和测试面板加的一样），腾出位置给普通版
      const to = inst.fusion ? pairKey(inst.fusion) : `awk:${id}`;
      this.remove(to);
      w.owned.delete(id);
      w.owned.set(to, inst);
    }
    w.owned.set(id, this.spawn(id, this.lv));
  }

  // 主角按钮：点一下换上，再点拿掉
  toggleActive(id) {
    const a = this.gs.actives;
    a.setMain(a.main && a.main.skill === id ? null : id);
    a.cd = 0;
  }

  // 面板上点元素技能：没有 → 普通 → 觉醒甲 → 觉醒乙 → 拿掉。觉醒要满级才有，不跟着「等级」走
  cycleSkill(id) {
    const w = this.gs.weapons, inst = w.owned.get(id);
    const list = [SPECS[id], AWAKEN_B[id]].filter(Boolean);
    const next = inst && !(inst.awaken > 0) && !inst.fusion ? list[list.indexOf(inst.spec) + 1] : null;
    this.toggleSkill(id);
    if (!next) return;
    const a = this.spawn(id);
    a.specWith(next);
    w.owned.set(id, a);
  }

  // 已有这个组合技：测试面板加的独立实例 / 正常流程融合的主体 / 合成技能
  pairKeyOwned(p) {
    const w = this.gs.weapons;
    if (p.result) return w.owned.has(p.result) ? p.result : null;
    if (w.owned.has(pairKey(p))) return pairKey(p);
    const h = w.owned.get(p.host);
    return h && h.fusion === p ? p.host : null;
  }

  hasPair(p) {
    return !!this.pairKeyOwned(p);
  }

  // 直接获得组合技（满级、已融合 / 已合成）；不消耗、不检查任何冲突（测试脚本用：已有就不动）
  makePair(p) {
    if (this.hasPair(p)) return;
    const w = this.gs.weapons;
    if (p.result) {
      const R = this.spawn(p.result);
      R.fusion = p;
      R.locked = true;
      w.owned.set(p.result, R);
      return;
    }
    const inst = this.spawn(p.host);
    const hostEl = elementOfSkill(WEAPONS[p.host]);
    inst.fuse(p.els.find((e) => e !== hostEl), p);
    inst.locked = true;
    w.owned.set(pairKey(p), inst);
  }

  togglePair(p) {
    const k = this.pairKeyOwned(p);
    if (k) this.remove(k);
    else this.makePair(p);
  }

  // 觉醒版：满级 + 所有觉醒档、锁定不能融合（独立的键，和普通版同时存在也可以）
  hasAwakened(m) {
    return !!this.awakenedInst(m);
  }

  awakenedInst(m) {
    const w = this.gs.weapons;
    const inst = w.owned.get(m.id);
    return w.owned.get(awkKey(m)) || (inst && inst.awaken > 0 ? inst : null);
  }

  // 觉醒版：没有 → 原路线；原路线 → 另一条路线（有的话）；最后一条 → 移除。路线定义和正式流程同一份（config/mains.js routesOf）
  toggleAwakened(m) {
    const w = this.gs.weapons;
    const routes = routesOf(m.id);
    const cur = this.awakenedInst(m);
    const idx = cur ? Math.max(0, routes.findIndex((r) => r.id === (cur.route || routes[0].id))) : -1;
    if (cur) {
      this.remove(awkKey(m));
      const inst = w.owned.get(m.id);
      if (inst && inst.awaken > 0) this.remove(m.id);
    }
    const r = routes[idx + 1];
    if (!r) return;
    const a = this.spawn(m.id);
    a.route = r.id;
    for (const cfg of r.tiers) a.awakenWith(cfg);
    a.locked = true; // 和起始技能一样不能融合
    w.owned.set(awkKey(m), a);
  }

  maxAll() {
    const w = this.gs.weapons;
    this.lv = 5;
    for (const inst of w.owned.values()) inst.level = w.maxLevel(inst.id);
  }

  clearAll() {
    const w = this.gs.weapons;
    for (const inst of w.owned.values()) inst.destroy();
    w.owned.clear();
    w.consumed.clear();
    w.starter = null;
    if (w.kept) w.kept.destroy();
    w.kept = null;
    if (this.gs.training) this.gs.actives.setMain(null);
  }
}
