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
import { RES_POINTS, RES_THRESHOLDS, RES_TIERS, RES_DMG_PER_TIER } from '../config/resonance.js';
import { elementOfSkill } from '../config/fusions.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { STORM, STORM_STEPS, STORM_ORDER } from '../config/storm.js';
import { skillLabel } from './ledger.js';

const REFRESH = 0.25;

export class ResonanceSystem {
  constructor(weapons) {
    this.weapons = weapons;
    this.points = {};   // 元素 -> 共鸣点
    this.tiers = {};    // 元素 -> 阶数
    this.sig = '';
    this.t = 0;
    this.extra = {};    // 元素 -> 额外点（遗物 / 事件 / 符文以后用）
    this.els = [];      // 身上有哪几种不同的元素（融合用掉的也算）
    this.kinds = 0;     // 几种
    this.storm = false; // 风暴试验（T-109）：新阶梯、来源清单、排名；没打开的局照旧
    this.sources = {};  // 元素 -> [{ why, n }]，每一点从哪来（只有试验的局记）
  }

  get steps() { return this.storm ? STORM_STEPS : RES_THRESHOLDS; }

  // 几点共鸣让伤害乘多少。新阶梯的 7、8 阶给风暴，不再加伤害
  dmgOf(points) { return 1 + Math.min(RES_THRESHOLDS.length, points) * RES_DMG_PER_TIER; }

  // 共鸣到 STORM.react.from 点：这种元素打出的增伤反应再加一点（combat.damage 乘）
  reactMul(el) { return this.storm && (this.points[el] || 0) >= STORM.react.from ? STORM.react.mul : 1; }

  /**
   * 谁领先（T-109）：先比原始点数，不看截断后的阶数；同分主角元素在前，再按 STORM_ORDER。学技能的先后、读档都不影响。
   * @module M03
   * @feature ES-RES-02
   * @owner Claude（主要开发者，直接推 main）
   * @status REVIEW
   * @contract 新阶梯只在打开风暴试验的局里生效，别的局点数、阶数、伤害一点不变；主角技能融合后，起手多的那一点只算一次，不会算给另一种元素
   * @depends M01/config.storm, M08/Trials
   * @verify tools/test/check-storm.mjs
   * @evidence pending
   * @completed pending
   */
  rank(main) {
    const at = (el) => (el === main ? -1 : STORM_ORDER.indexOf(el));
    return Object.entries(this.points).filter(([, n]) => n > 0).map(([el, n]) => ({ el, n })).sort((a, b) => b.n - a.n || at(a.el) - at(b.el));
  }

  // 试验的局：每一点都记来源
  count() {
    const w = this.weapons, src = {}, add = (el, why, n) => { (src[el] = src[el] || []).push({ why, n }); };
    for (const inst of w.owned.values()) {
      const main = inst.id === w.starter && !w.kept ? elementOfSkill(inst.def) : null; // 融合掉的主角算在 kept 上，成品不再当主角算
      for (const el of ResonanceSystem.elementsOf(inst)) add(el, el === main ? `主角技能 ${skillLabel(inst)}` : skillLabel(inst), el === main ? RES_POINTS.starter : RES_POINTS.skill);
      if (main && (inst.awaken || inst.spec)) add(main, '主角觉醒', (inst.awaken || 2) * RES_POINTS.awaken);
    }
    if (w.kept) add(elementOfSkill(w.kept.def), '主角元素', RES_POINTS.starter - RES_POINTS.skill);
    for (const [el, n] of Object.entries(this.extra)) if (n) add(el, '祭坛和第一次融合 / 觉醒', n);
    this.sources = src;
    return Object.fromEntries(Object.entries(src).map(([el, list]) => [el, list.reduce((a, s) => a + s.n, 0)]));
  }

  static elementsOf(inst) {
    const f = inst.fusion;
    const base = f && f.els && (inst.fused || f.result === inst.id) ? f.els : [elementOfSkill(inst.def)];
    return inst.triEl && !base.includes(inst.triEl) ? [...base, inst.triEl] : base; // 三元素终极技（ES-TRI-01）第三个元素也算
  }

  // 还差几点到最高阶（T-103：祭坛只给还能涨的元素，涨多少写多少）
  room(el) { return Math.max(0, this.steps[this.steps.length - 1] - (this.points[el] || 0)); }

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
    const pts = this.storm ? this.count() : {};
    const w = this.weapons;
    if (!this.storm) for (const inst of w.owned.values()) {
      const starter = inst.id === w.starter;
      for (const el of ResonanceSystem.elementsOf(inst)) pts[el] = (pts[el] || 0) + (starter ? RES_POINTS.starter : RES_POINTS.skill);
      if (starter && (inst.awaken || inst.spec)) { // 主角觉醒：两档合成一次以后，一次算两点，和原来觉醒满一样
        const el = elementOfSkill(inst.def);
        pts[el] = (pts[el] || 0) + (inst.awaken || 2) * RES_POINTS.awaken;
      }
    }
    if (w.kept && !this.storm) { const el = elementOfSkill(w.kept.def); pts[el] = (pts[el] || 0) + RES_POINTS.starter - RES_POINTS.skill; } // 主角融合掉了：主角元素多的那一点还在
    if (!this.storm) for (const [el, n] of Object.entries(this.extra)) pts[el] = (pts[el] || 0) + n;
    this.points = pts;
    this.countKinds();
    this.tiers = {};
    for (const [el, p] of Object.entries(pts)) this.tiers[el] = this.steps.filter((t) => p >= t).length;
    for (const inst of w.live()) {
      let best = 0, bestEl = null;
      for (const el of ResonanceSystem.elementsOf(inst)) if ((this.tiers[el] || 0) > best) { best = this.tiers[el]; bestEl = el; }
      inst.resTier = best;
      inst.resDmg = this.storm ? this.dmgOf(best) : 1 + best * RES_DMG_PER_TIER;
      let mods = null;
      const table = bestEl && RES_TIERS[bestEl];
      if (table) for (let i = 0; i < best; i++) if (table[i] && table[i].mods) mods = { ...(mods || {}), ...table[i].mods };
      inst.resMods = mods;
    }
  }

  // 身上有哪几种不同的元素（元素护体看它，systems/ward.js）：融合用掉的也算
  countKinds() {
    const w = this.weapons, set = new Set(w.consumed);
    for (const inst of w.live()) for (const el of ResonanceSystem.elementsOf(inst)) set.add(el);
    const grown = set.size !== this.els.length;
    this.els = [...set];
    this.kinds = set.size;
    if (grown && this.onEls) this.onEls(); // 学会了新元素：元素核心的「学会以后」要重算（ES-RUNE-01）
  }

  // HUD 文字，例如 "共鸣 火3 · 电1"（阶数从高到低）
  tiersText() {
    const list = Object.entries(this.tiers).filter(([, t]) => t > 0).sort((a, b) => b[1] - a[1]);
    if (!list.length) return '';
    return '共鸣 ' + list.map(([el, t]) => `${(ELEMENTS[el] || MAIN_ELEMENTS[el] || { name: el }).name}${t}`).join(' · ');
  }
}
