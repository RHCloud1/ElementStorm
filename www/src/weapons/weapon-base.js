// 技能基类：等级、数值、元素/融合元素、颜色。具体技能继承它并实现 update(dt)。
// 颜色（palette）：{ color 主色, core 高光/粒子色, accent 点缀色, text 伤害数字色 }
//   未融合：本元素颜色（激光为黄色 LIGHT）
//   融合到激光：整体换成材料元素色（激光融合以强化激光为主，用户允许变色）
//   融合到元素技能：**主色保留主体元素**，高光/粒子/点缀用材料元素色 → 双色，避免全场被同一种元素染成一个颜色
import { WEAPONS } from '../config/weapons.js';
import { ELEMENTS, MAIN_ELEMENTS, LIGHT } from '../config/elements.js';
import { FUSION_DMG_MUL } from '../config/fusions.js';
import { GROWTHS, GROW_MAX } from '../config/growth.js';
import { studyBonus } from '../config/study.js';
import { Save } from '../systems/save.js';
import { Runes } from '../systems/runes.js';
import { Regalia } from '../systems/regalia.js';
import { specDef } from '../config/specs.js';
import { SKILL_AFFIXES } from '../config/affixes.js';

export const MULTICAST_IDS = new Set(['chain', 'nova', 'orbit', 'tornado', 'meteor']);

export class WeaponBase {
  constructor(ctx, id) {
    this.ctx = ctx;   // { scene, player, enemies, grid, combat }
    this.id = id;
    this.def = WEAPONS[id];
    this.level = 1;
    this.fused = null;  // 融合进来的材料元素 id
    this.grown = [];    // 成品成长选过的来源（元素 id，按先后）
    this.growMods = null;
    this.fusion = null; // 融合配置（config/fusions.js 的 PAIRS 一项）
    this.awaken = 0;          // 起始技能的觉醒档数（config/mains.js awaken）
    this.route = null;        // 觉醒路线 ID（例如 fire.defense；config/mains.js routesOf），第一次觉醒时确定
    this.awakenMods = null;   // 觉醒合并后的 mods
    this.awakenDmg = 1;       // 觉醒伤害倍数
    this.spec = null;         // 普通专精配置（config/specs.js，非起始技能满级后一次；和融合互斥）
    this.specMods = null;
    this.triad = null;        // 三元素终极技（ES-TRI-01，config/fusions.js TRIADS），triEl = 第三个元素
    this.triEl = null;
    this.affix = null;        // 技能词缀（ES-AFFIX-01，config/affixes.js SKILL_AFFIXES）：{ id, ...配置, area, dmg, cd }
    this.affixMods = null;    // 词缀给的 mod（复制的 countAdd），叠在 mod() 最后
    this.echoN = 0;           // 回响的命中计数
  }

  // 技能是否带某元素（自身元素 / 融合进来的元素 / 合成技能的两个元素）——元素特殊效果用（冰挡子弹、土打断突进…）
  hasElement(el) {
    if (this.def.element === el || this.def.mainElement === el || this.fused === el || this.triEl === el) return true;
    return !!(this.fusion && this.fusion.els && this.fusion.els.includes(el));
  }

  // 起始技能觉醒一档：mods 合并（xxxMul 相乘、xxxAdd 相加、其余覆盖），伤害倍数相乘
  awakenWith(cfg) {
    const m = this.awakenMods || (this.awakenMods = {});
    for (const [k, v] of Object.entries(cfg.mods || {})) {
      if (k.endsWith('Mul') && typeof v === 'number') m[k] = (m[k] ?? 1) * v;
      else if (k.endsWith('Add') && typeof v === 'number') m[k] = (m[k] ?? 0) + v;
      else m[k] = v;
    }
    this.awakenDmg *= cfg.dmgMul ?? 1;
    // D25：觉醒给主动（冰攻寒潮封界 / 风守破阵风暴）——和副技能主动专精同一份配置，第二档只改同一个按钮的参数
    if (cfg.active) {
      const base = specDef(cfg.active);
      if (base) this.activeCfg = { ...base, act: { ...base.act }, fromAwaken: true };
    }
    if (cfg.activeMods && this.activeCfg) this.activeCfg = { ...this.activeCfg, act: { ...this.activeCfg.act, ...cfg.activeMods } };
    this.awaken++;
  }

  // 融合：之后命中附带材料元素、伤害提升、颜色变化，并按 mods 调整数值（材料技能由 weapon-manager 移除）
  fuse(element, fusion) {
    if (this.fused) return;
    this.fused = element;
    this.fusion = fusion;
    this._pal = null;
  }

  // 三元素终极技（ES-TRI-01）：组合技原地升级，带上第三个元素（条件由 upgrades.js 判断）
  triWith(triad, el) {
    if (this.triad || !this.fusion || !triad) return false;
    this.triad = triad;
    this.triEl = el;
    this._pal = null;
    return true;
  }

  /**
   * 成品成长（T-116，config/growth.js）：再长一次，偏 el 那一边。长满了、这件成品没有成长、元素不对都返回 false
   * @module M03
   * @feature ES-GROW-01
   * @owner Claude（主要开发者，直接推 main）
   * @status REVIEW
   * @contract 只在融合配方的数上相加；一次都没长时每个数和原来一样；顺序不影响结果；进快照（run-save grown）
   * @depends config/growth.js, M02/UpgradeSystem（growChoices）, M08/run-save
   * @verify tools/test/check-grow.mjs
   * @evidence pending
   * @completed pending
   */
  growWith(el) {
    const list = this.growths, g = list && list.find((x) => x.el === el);
    if (!g || this.grown.length >= GROW_MAX) return false;
    this.grown.push(el);
    const m = this.growMods || (this.growMods = {});
    for (const [k, v] of Object.entries(g.mods)) m[k] = (m[k] || 0) + v;
    return true;
  }

  // 这个技能能往哪些方向长（融合成品 / 觉醒）；没有 = null
  get growths() {
    if (this.triad) return null;
    return GROWTHS[this.fusion ? this.fusion.key : this.spec ? this.spec.key : ''] || null;
  }

  // 普通专精（ES-SPEC-01）：只能一次，融合 / 合成技能 / 起始技能不能专精（条件由 upgrades.js 判断）
  specWith(cfg) {
    if (this.spec || this.fused || this.fusion || !cfg) return false;
    this.spec = cfg;
    this.specMods = cfg.mods || {};
    return true;
  }

  // 技能词缀（ES-AFFIX-01）：每个技能一个（条件由 upgrades.js 判断）。范围 / 伤害 / 冷却倍率由 WeaponManager.update 换成这个技能自己的属性
  static affixFits(id, affixId) {
    const a = SKILL_AFFIXES[affixId];
    return !!a && !(a.not && a.not.includes(id));
  }

  // mode（复制用）：'count' 数量 +1 / 'cd' 缩冷却；不传 = 按现在数量有没有到上限定（读档传快照里存的，不受恢复顺序影响）
  setAffix(affixId, mode) {
    if (this.affix || !WeaponBase.affixFits(this.id, affixId)) return false;
    const a = SKILL_AFFIXES[affixId];
    const count = this.copyCounts(a, mode);
    this.affix = { id: affixId, ...a, mode: a.countIds ? (count ? 'count' : 'cd') : undefined, area: a.areaMul || 1, dmg: a.damageMul || 1, cd: (a.cooldownMul || 1) * (a.copyCdMul && !count ? a.copyCdMul : 1) };
    this.affixMods = count ? { countAdd: a.countAdd } : null;
    return true;
  }

  // 复制走数量 +1 吗：在 countIds 里、且（读档按存的 mode）数量还能涨
  copyCounts(a, mode) {
    if (!a.countIds || !a.countIds.includes(this.id)) return false;
    if (mode) return mode === 'count';
    return !!(this.countRoom && this.countRoom());
  }

  // 卡片上的词缀说明（复制按技能分两种）
  affixDesc(affixId) {
    const a = SKILL_AFFIXES[affixId];
    if (!a.descCd || this.copyCounts(a)) return a.desc;
    return (a.descCdBy && a.descCdBy[this.id]) || a.descCd;
  }

  // 这个技能看到的玩家属性：共用属性 × 词缀倍率；没有词缀就直接用共用的那份。
  // 用原型继承，没改到的属性实时读共用的
  ownStats(base) {
    const a = this.affix;
    if (!a) return base;
    if (this._ownBase !== base) {
      this._ownBase = base;
      this._own = Object.create(base);
    }
    const s = this._own;
    s.areaMul = base.areaMul * a.area;
    s.damageMul = base.damageMul * a.dmg;
    s.cooldownMul = base.cooldownMul * a.cd;
    return s;
  }

  // 这个技能的大小倍数 = 共用的范围倍数 × 自己的词缀（画圈的代码也用它，别直接读 player.stats.areaMul，不然画的和打的不一样大）。
  // 自己更新期间 player.stats 已经换成自己的那份（词缀乘过了），别再乘一次
  get area() {
    const s = this.ctx.player.stats;
    return this.affix && s !== this._own ? s.areaMul * this.affix.area : s.areaMul;
  }

  // 瞄准 / 投放距离的倍数：和大小同一个数（12-24 起「法术范围」每级 5%，不再单独打折）
  get reach() {
    return this.area;
  }

  // 被当作融合材料消耗时调用：清理画面上的残留对象（各技能按需覆盖）
  destroy() {}

  // 读取融合的数值调整，没有融合或没配置时返回默认值
  // 起始技能不能融合，所以觉醒 mods 和融合 mods 不会同时存在
  // 第三层：普通专精（config/specs.js，和融合 / 觉醒互斥）；第四层：元素共鸣的 mods（systems/resonance.js 写入 resMods）
  mod(key, fallback) {
    const x = this.affixMods, g = this.growMods; // 第五层：技能词缀（ES-AFFIX-01）、成品成长（ES-GROW-01），在其余各层结果上相加
    let v = this.layerMod(key, fallback);
    if (x && x[key] !== undefined) v += x[key];
    if (g && g[key] !== undefined) v += g[key];
    return v;
  }

  layerMod(key, fallback) {
    const t = this.triad && this.triad.mods; // 三元素终极技（ES-TRI-01）叠在组合技前面
    if (t && t[key] !== undefined) return t[key];
    const m = this.fusion && this.fusion.mods;
    if (m && m[key] !== undefined) return m[key];
    const a = this.awakenMods;
    if (a && a[key] !== undefined) return a[key];
    const sp = this.specMods;
    if (sp && sp[key] !== undefined) return sp[key];
    const r = this.resMods;
    return r && r[key] !== undefined ? r[key] : fallback;
  }

  // T-083：纯技能（没有融合 / 吸收）读 def.pureLevels 和 def.pure 覆盖值；融合照旧读 levels / def，融合系数不变
  get pure() {
    return !this.fusion && !this.fused && !this.triad;
  }

  get stats() {
    const L = this.def.pureLevels && this.pure ? this.def.pureLevels : this.def.levels;
    return L[this.level - 1];
  }

  // 技能级常数（tick / range / bounceRange …）：纯技能优先 def.pure
  dv(key) {
    const p = this.def.pure;
    return p && this.pure && p[key] !== undefined ? p[key] : this.def[key];
  }

  get palette() {
    if (this._pal) return this._pal;
    const own = this.def.element ? ELEMENTS[this.def.element] : (MAIN_ELEMENTS[this.def.mainElement] || LIGHT);
    if (!this.fused) {
      this._pal = { ...own, accent: own.color };
    } else if (this.def.mainElement === 'light') {
      const m = ELEMENTS[this.fused] || MAIN_ELEMENTS[this.fused] || LIGHT;
      this._pal = { ...m, accent: m.color };
    } else {
      const m = ELEMENTS[this.fused] || MAIN_ELEMENTS[this.fused] || LIGHT; // 暗融合进元素技能：点缀用暗的紫色
      this._pal = { name: own.name, color: own.color, core: m.color, accent: m.color, css: own.css, text: m.text, dark: own.dark, scorch: own.scorch };
    }
    return this._pal;
  }

  // 现在这个技能打一下要乘多少：主角伤害 × 词缀 × 融合 × 觉醒 × 共鸣 × 研修（和 hit() 里乘的一样）。升级卡、暂停页显示用（ES-NUM-02）
  get dmgNow() {
    const s = this.ctx.player.stats;
    return s.damageMul * (this.affix && s !== this._own ? this.affix.dmg : 1) * (this.fused ? this.fusion?.dmgMul ?? FUSION_DMG_MUL : 1)
      * this.awakenDmg * this.formMul * (this.resDmg || 1) * (this.triad ? this.triad.dmgMul : 1) * this.studyMul()
      * (s.multicastDamage && MULTICAST_IDS.has(this.id) ? 1 + s.multicastDamage : 1);
  }

  // 觉醒倍数（config/specs.js dmgMul）× 主角技能被融合用掉、留在场上的那一份（weapon-manager.js KEPT_MUL）
  get formMul() {
    const rest = this.ctx.others && !this.actName && this !== this.ctx.scene.weapons.mainInst ? this.ctx.others : 1; // 寄生种子（ES-RELIC-02）：主角以外的技能 -10%
    return ((this.spec && this.spec.dmgMul) || 1) * (this.keptMul || 1) * rest;
  }

  // 命中敌人：统一走 combat.hit（元素核心、融合、暴击、反应都在里面）
  hit(e, amount, fromX, fromY, knockback, extra) {
    const o = this._hitOpts || (this._hitOpts = { weapon: this });
    o.fromX = fromX;
    o.fromY = fromY;
    o.knockback = knockback;
    o.color = this.palette.text;
    o.small = extra?.small || false;
    o.noTrait = extra?.noTrait || false;
    o.blast = extra?.blast || false;          // 爆心在怪身上的爆炸（ES-BLAST-01）：不往主角这边推、不叠加
    o.noReact = extra?.noReact || false;      // 不触发元素反应
    o.bare = extra?.bare || false;            // 只有伤害：不加元素累积、不挂状态（ES-HASTE-02）
    o.pctHp = extra?.pctHp;                   // 这一击的最大生命百分比伤害（不传 = 融合配方的 pctHp）
    o.rawKnock = extra?.rawKnock || false;   // 击退不再 × 元素击退倍率（岩盾按像素算好的击退）
    o.ground = extra?.ground || false;        // 贴着地面打的（ES-AIR-01）：飞着的怪只吃一半
    o.stunMul = extra?.stunMul ?? 1;          // 土的眩晕时间倍数（越远眩晕越短）
    // ES-DRAFT-01.b 仅影响使用多重施法的武器，按基础命中结算一次。
    if (this.ctx.player.stats.multicastDamage && MULTICAST_IDS.has(this.id)) amount *= 1 + this.ctx.player.stats.multicastDamage;
    this.ctx.combat.hit(e, (this.fused ? amount * (this.fusion?.dmgMul ?? FUSION_DMG_MUL) : amount) * this.awakenDmg * this.formMul * (this.resDmg || 1) * (this.triad ? this.triad.dmgMul : 1) * this.studyMul(), o); // resDmg：元素共鸣（ES-RES-01）；studyMul：元素研修（D16）
    // 技能词缀「回响」（ES-AFFIX-01）：每命中 every 次追加一次小伤害，不叠元素效果、不再触发回响
    const af = this.affix;
    if (af && af.every && !extra?.echo && ++this.echoN >= af.every) {
      this.echoN = 0;
      if (!e.dead) this.hit(e, amount * af.echoMul, fromX, fromY, 0, { small: true, noTrait: true, echo: true });
    }
  }

  // 元素研修（D16）：这个技能的元素（融合 / 合成取两个元素的平均）基础伤害加成；训练场也生效（局外成长）。每秒查一次缓存
  studyMul() {
    const t = this.ctx.scene && this.ctx.scene.time ? this.ctx.scene.time.now : 0;
    if (this._studyAt !== undefined && t - this._studyAt < 1000) return this._studyMul;
    const els = this.fusion && this.fusion.els ? this.fusion.els : [this.def.element || this.def.mainElement || 'light'];
    this._studyAt = t;
    this._studyMul = 1 + studyBonus(Save, els) + Runes.dmg(els) + Regalia.dmg(els); // 元素核心（ES-RUNE-01）的伤害和研修加在一起
    return this._studyMul;
  }

  // 新的一次施放：之后的命中都带这个施放 ID（战斗记账的事件日志用，systems/ledger.js）
  newCast() {
    WeaponBase.castSeq = (WeaponBase.castSeq || 0) + 1;
    this.castId = WeaponBase.castSeq;
    const bus = this.ctx.combat && this.ctx.combat.bus;
    if (bus && bus.has('cast')) bus.emit('cast', { weapon: this, castId: this.castId });
    return this.castId;
  }

  // 「咏唱加速」对这个技能有没有用（选卡用，ES-DRAFT-06）。现在每个技能都吃冷却；以后做了不吃的，自己覆盖成 false
  get usesCooldown() {
    return true;
  }

  // 冷却缩短 sec 秒（遗物「永动核心」）：默认缩 HASTE_KEYS 里的计时器；冷却字段叫别的名字的技能自己覆盖这两个方法
  canHaste() {
    return WeaponBase.HASTE_KEYS.some((k) => this[k] > 0);
  }

  haste(sec) { // 返回真省了多少秒（快好了的只省剩下那点，ES-RELIC-03 记账）
    let cut = 0;
    for (const k of WeaponBase.HASTE_KEYS) if (this[k] > 0) { cut = Math.max(cut, Math.min(this[k], sec)); this[k] = Math.max(0, this[k] - sec); }
    return cut;
  }

  update() {}
}
WeaponBase.HASTE_KEYS = ['timer', 'pulseT'];
