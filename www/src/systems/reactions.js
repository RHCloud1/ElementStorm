// 元素反应：敌人身上带状态时，被另一种元素命中触发。由 combat.damage() 在扣血前调用。
//
//   融化 火 ↔ 冰(寒冷/冻结)  本次伤害 ×2，清除双方状态
//   蒸发 火 ↔ 水(潮湿)       本次伤害 ×1.5，清除状态
//   冻结 冰 → 潮湿            直接冻结 2 秒
//   传导 电 → 潮湿            闪电额外传给附近潮湿的敌人
//   超载 火 ↔ 电(感电)        以目标为中心小范围爆炸 + 强击退
//   扩散 风 → 任意状态        把目标身上的状态传染给周围敌人，并造成少量伤害
//
// 反应造成的额外伤害不带元素，不会再触发新的反应（避免连锁失控）。
import { REACTIONS, ELEMENTS } from '../config/elements.js';
import { HEX } from '../config/palette.js';

export class Reactions {
  constructor(combat) {
    this.combat = combat;
    this.status = combat.status;
    this.grid = combat.enemies.grid;
    this._near = [];      // 自己的查询缓冲区，不能和调用方共用
    this._kinds = [];
  }

  // 返回结算反应后的伤害值
  resolve(e, amount, element, opts) {
    const st = this.status;
    switch (element) {
      case 'fire':
        if (e.chill > 0 || e.frozen > 0) {
          st.clearChill(e);
          return this.mul(e, amount, 'melt');
        }
        if (e.wet > 0) {
          e.wet = 0;
          return this.mul(e, amount, 'vaporize');
        }
        if (e.shock > 0) {
          e.shock = 0;
          this.overload(e, amount);
        }
        return amount;

      case 'water':
        if (e.burnTime > 0) {
          st.clearBurn(e);
          return this.mul(e, amount, 'vaporize');
        }
        return amount;

      case 'ice':
        if (e.burnTime > 0) {
          st.clearBurn(e);
          return this.mul(e, amount, 'melt');
        }
        if (e.wet > 0) {
          e.wet = 0;
          st.freeze(e, REACTIONS.freeze.time);
          this.combat.showReaction(e, REACTIONS.freeze);
          this.combat.flash(e.x, e.y, e.radius * 3, HEX.ice, 0.6, 240);
        }
        return amount;

      case 'thunder':
        if (e.burnTime > 0) {
          st.clearBurn(e);
          this.overload(e, amount);
          return amount;
        }
        if (e.wet > 0) this.conduct(e, amount);
        return amount;

      case 'wind':
        if (st.list(e, this._kinds).length > 0) this.swirl(e, amount, opts);
        return amount;

      default:
        return amount;
    }
  }

  mul(e, amount, id) {
    const r = REACTIONS[id];
    this.combat.showReaction(e, r);
    return amount * r.mul;
  }

  // 超载：目标周围爆炸（不含目标本身，目标吃本次命中）
  overload(e, amount) {
    const r = REACTIONS.overload;
    const c = this.combat;
    c.showReaction(e, r);
    c.flash(e.x, e.y, r.radius * 2.6, HEX.thunder, 0.7, 260);
    c.shockwave(e.x, e.y, r.radius, HEX.fire);
    c.burst(e.x, e.y, ELEMENTS.thunder.core, 8, 'spark', { speed: 340, life: 280, scale: 0.9 });
    const near = this.grid.queryCircle(e.x, e.y, r.radius, this._near);
    for (const o of near) {
      if (o === e || o.dead) continue;
      c.damage(o, amount * r.mul, { fromX: e.x, fromY: e.y, knockback: r.knockback, color: '#ffb36b', fx: 'fire' });
    }
    // 目标本身也被炸开
    c.enemies.hitReact(e, e.x - 1, e.y, r.knockback);
  }

  // 传导：闪电跳到附近所有潮湿的敌人（最多 max 个）
  conduct(e, amount) {
    const r = REACTIONS.conduct;
    const c = this.combat;
    const near = this.grid.queryCircle(e.x, e.y, r.radius, this._near);
    let n = 0;
    for (const o of near) {
      if (o === e || o.dead || o.wet <= 0) continue;
      c.bolt(e.x, e.y, o.x, o.y, HEX.thunder, ELEMENTS.thunder.core, 0.7);
      c.damage(o, amount * r.mul, { fromX: e.x, fromY: e.y, color: '#e6ccff', fx: 'thunder' });
      if (++n >= r.max) break;
    }
    if (n > 0) c.showReaction(e, r);
  }

  // 扩散：状态传染 + 少量伤害
  swirl(e, amount, opts) {
    const r = REACTIONS.swirl;
    const c = this.combat;
    const kinds = this._kinds; // resolve() 里已经填好
    c.showReaction(e, r);
    c.shockwave(e.x, e.y, r.radius, HEX.wind);
    const near = this.grid.queryCircle(e.x, e.y, r.radius, this._near);
    let n = 0;
    for (const o of near) {
      if (o === e || o.dead) continue;
      for (const k of kinds) this.status.copy(e, o, k);
      c.damage(o, amount * r.mul, { fromX: e.x, fromY: e.y, knockback: opts.knockback || 0, color: '#c8ffe8', small: true, fx: 'wind' });
      if (++n >= r.max) break;
    }
  }
}
