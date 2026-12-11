// 技能基类：等级、数值、元素/融合元素、颜色。具体技能继承它并实现 update(dt)。
// 颜色：融合元素色 > 技能自身元素色 > 中性秘法色（激光）。每次生成弹体时读取，融合后立即生效。
import { WEAPONS } from '../config/weapons.js';
import { ELEMENTS, LIGHT } from '../config/elements.js';
import { FUSION_DMG_MUL } from '../config/fusions.js';

export class WeaponBase {
  constructor(ctx, id) {
    this.ctx = ctx;   // { scene, player, enemies, grid, combat }
    this.id = id;
    this.def = WEAPONS[id];
    this.level = 1;
    this.fused = null;  // 融合进来的材料元素 id
    this.fusion = null; // 融合配置（config/fusions.js 的 PAIRS 一项）
  }

  // 融合：之后命中附带材料元素、伤害提升、颜色变化，并按 mods 调整数值（材料技能由 weapon-manager 移除）
  fuse(element, fusion) {
    if (this.fused) return;
    this.fused = element;
    this.fusion = fusion;
  }

  // 被当作融合材料消耗时调用：清理画面上的残留对象（各技能按需覆盖）
  destroy() {}

  // 读取融合的数值调整，没有融合或没配置时返回默认值
  mod(key, fallback) {
    const m = this.fusion && this.fusion.mods;
    return m && m[key] !== undefined ? m[key] : fallback;
  }

  get stats() {
    return this.def.levels[this.level - 1];
  }

  // { color, core, text }
  get palette() {
    const el = this.fused || this.def.element;
    return el ? ELEMENTS[el] : LIGHT;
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
    this.ctx.combat.hit(e, this.fused ? amount * (this.fusion?.dmgMul ?? FUSION_DMG_MUL) : amount, o);
  }

  update() {}
}
