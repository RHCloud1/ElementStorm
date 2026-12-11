// 武器基类：等级、数值、融合元素、颜色。具体武器继承它并实现 update(dt)。
// 颜色：未融合时是中性的秘法色，融合后换成元素色（每次生成弹体时读取，融合后立即生效）。
import { WEAPONS } from '../config/weapons.js';
import { ELEMENTS, ARCANE } from '../config/elements.js';

export class WeaponBase {
  constructor(ctx, id) {
    this.ctx = ctx;   // { scene, player, enemies, grid, combat }
    this.id = id;
    this.def = WEAPONS[id];
    this.level = 1;
    this.fused = null; // 融合的元素 id（R.5）
  }

  get stats() {
    return this.def.levels[this.level - 1];
  }

  // { color, core, text }
  get palette() {
    return this.fused ? ELEMENTS[this.fused] : ARCANE;
  }

  // 命中敌人：统一走 combat.hit（元素核心、融合、暴击、反应都在里面）
  hit(e, amount, fromX, fromY, knockback, extra) {
    const o = this._hitOpts || (this._hitOpts = { weapon: this });
    o.fromX = fromX;
    o.fromY = fromY;
    o.knockback = knockback;
    o.color = this.palette.text;
    o.small = extra?.small || false;
    o.procCoef = extra?.procCoef ?? 1;
    this.ctx.combat.hit(e, amount, o);
  }

  update() {}
}
