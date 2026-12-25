// 元素共鸣系统（设计指导 v2 §4.3）：按当前构筑统计每个元素的共鸣点 → 阶数 → 把共鸣 mods 写进同元素技能。
//   技能上：inst.resDmg（伤害倍数，WeaponBase.hit 乘）、inst.resMods（mod() 链的第三层）。
//   多元素技能（融合 / 合成）取它带的元素里阶数最高的那个。
// 每 REFRESH 秒按构筑签名检查一次，构筑变了才重算（不用到处插调用）。HUD 读 tiersText()。
/**
 * @module M03
 * @feature ES-RES-01
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 共鸣点 = 技能元素（融合两个元素各算）+ 起始元素 2 点 + 每次觉醒 1 点；阶数按阈值；同元素技能拿到对应 mods / 伤害倍数；
 *           被消耗的材料不再算点；构筑变化后 REFRESH 秒内生效；数值为试验值
 * @depends M01/config.resonance, M03/WeaponBase.mod hit
 * @verify tools/test/check-build.mjs（resonance）
 * @evidence pending
 * @completed pending
 */
import { RES_POINTS, RES_THRESHOLDS, RES_TIERS, RES_DMG_PER_TIER, WARD, wardTier } from '../config/resonance.js';
import { elementOfSkill } from '../config/fusions.js';
import { num } from '../core/num.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';

const REFRESH = 0.25;

export class ResonanceSystem {
  constructor(weapons) {
    this.weapons = weapons;
    this.points = {};   // 元素 -> 共鸣点
    this.tiers = {};    // 元素 -> 阶数
    this.sig = '';
    this.t = 0;
    this.extra = {};    // 元素 -> 额外点（遗物 / 事件 / 符文以后用）
    this.kinds = 0;     // 身上有几种不同的元素（融合用掉的也算）
    this.ward = 0;      // 元素护体几层（config/resonance.js WARD）
    this.onWard = null; // 层数变了 → 写进主角、HUD 提示一句（GameScene 设置）
  }

  static elementsOf(inst) {
    const f = inst.fusion;
    const base = f && f.els && (inst.fused || f.result === inst.id) ? f.els : [elementOfSkill(inst.def)];
    return inst.triEl && !base.includes(inst.triEl) ? [...base, inst.triEl] : base; // 三元素终极技（ES-TRI-01）第三个元素也算
  }

  signature() {
    let s = this.weapons.kept ? `kept|` : '';
    for (const [k, w] of this.weapons.owned) s += `${k}:${w.fused || ''}:${w.triEl || ''}:${w.awaken || 0}:${w.spec ? 1 : 0}|`;
    for (const [el, n] of Object.entries(this.extra)) s += `${el}+${n}|`;
    return s;
  }

  update(dt) {
    this.t -= dt;
    if (this.t > 0) return;
    this.t = REFRESH;
    const sig = this.signature();
    if (sig !== this.sig) this.refresh(sig);
  }

  refresh(sig = this.signature()) {
    this.sig = sig;
    const pts = {};
    const w = this.weapons;
    for (const inst of w.owned.values()) {
      const starter = inst.id === w.starter;
      for (const el of ResonanceSystem.elementsOf(inst)) pts[el] = (pts[el] || 0) + (starter ? RES_POINTS.starter : RES_POINTS.skill);
      if (starter && (inst.awaken || inst.spec)) { // 主角觉醒：两档合成一次以后，一次算两点，和原来觉醒满一样
        const el = elementOfSkill(inst.def);
        pts[el] = (pts[el] || 0) + (inst.awaken || 2) * RES_POINTS.awaken;
      }
    }
    if (w.kept) { const el = elementOfSkill(w.kept.def); pts[el] = (pts[el] || 0) + RES_POINTS.starter - RES_POINTS.skill; } // 主角融合掉了：主角元素多的那一点还在
    for (const [el, n] of Object.entries(this.extra)) pts[el] = (pts[el] || 0) + n;
    this.points = pts;
    this.countKinds();
    this.tiers = {};
    for (const [el, p] of Object.entries(pts)) this.tiers[el] = RES_THRESHOLDS.filter((t) => p >= t).length;
    for (const inst of w.live()) {
      let best = 0, bestEl = null;
      for (const el of ResonanceSystem.elementsOf(inst)) if ((this.tiers[el] || 0) > best) { best = this.tiers[el]; bestEl = el; }
      inst.resTier = best;
      inst.resDmg = 1 + best * RES_DMG_PER_TIER;
      let mods = null;
      const table = bestEl && RES_TIERS[bestEl];
      if (table) for (let i = 0; i < best; i++) if (table[i] && table[i].mods) mods = { ...(mods || {}), ...table[i].mods };
      inst.resMods = mods;
    }
  }

  /**
   * 元素护体：数一遍身上有几种元素，换成主角少受的伤害和每秒回血（entities/player.js 读 player.ward）。
   * @module M03
   * @feature ES-WARD-01
   * @owner Claude（主要开发者，直接推 main；数值 REVIEW）
   * @status REVIEW
   * @contract 一两种元素没有任何加成；融合用掉的元素照算；只在种数变化时更新；12-25 以前按老规则开的局没有；断愈时不回血
   * @depends config/resonance WARD, entities/player.ward, M07/HudScene.showDiscovery, PauseScene
   * @verify tools/test/check-ward.mjs
   * @evidence docs/design-main-element.md 第七节
   * @completed pending
   */
  countKinds() {
    const w = this.weapons, set = new Set(w.consumed), fresh = !this.kinds; // fresh：刚开局 / 刚读档，不用提示
    for (const inst of w.live()) for (const el of ResonanceSystem.elementsOf(inst)) set.add(el);
    this.kinds = set.size;
    const n = this.wardOff ? 0 : wardTier(this.kinds);
    if (n === this.ward) return;
    const up = n > this.ward && !fresh;
    this.ward = n;
    if (this.onWard) this.onWard(n, up);
  }

  // 例如 "受到的伤害 -24%，每秒回 32 点生命"（回血写实际点数，不写带小数的百分比；maxHp = 现在的最大生命）
  static wardText(n, maxHp) {
    return `受到的伤害 -${Math.round(WARD.dr * n * 100)}%，每秒回 ${num(maxHp * WARD.regen * n)} 点生命`;
  }

  // HUD 文字，例如 "共鸣 火3 · 电1"（阶数从高到低）
  tiersText() {
    const list = Object.entries(this.tiers).filter(([, t]) => t > 0).sort((a, b) => b[1] - a[1]);
    if (!list.length) return '';
    return '共鸣 ' + list.map(([el, t]) => `${(ELEMENTS[el] || MAIN_ELEMENTS[el] || { name: el }).name}${t}`).join(' · ');
  }
}
