// 电 · 连锁闪电：击中最近的敌人，然后在附近敌人之间弹跳，每跳伤害衰减；命中的敌人感电。
// 闪电是瞬发的，没有飞行物；外观用 combat.bolt() 画折线（外层宽光 + 白热细芯）。
import { WEAPONS, ELEMENTS } from '../config/elements.js';

export class ChainLightning {
  constructor(ctx) {
    this.ctx = ctx; // { scene, player, enemies, grid, combat }
    this.def = WEAPONS.chain;
    this.level = 1;
    this.timer = 0.5;
    this.el = ELEMENTS[this.def.element];
    this._near = [];
    this._hit = new Set();
  }

  get stats() {
    return this.def.levels[this.level - 1];
  }

  update(dt) {
    const { player } = this.ctx;
    this.timer -= dt;
    if (this.timer <= 0 && player.alive) {
      if (this.fire()) this.timer = this.stats.cooldown * player.stats.cooldownMul;
      else this.timer = 0.1;
    }
  }

  // 离玩家最近且还没被这一轮闪电打过的敌人
  firstTarget() {
    const { player, enemies } = this.ctx;
    let best = null;
    let bestD = this.def.range * this.def.range;
    for (const e of enemies.list) {
      if (e.dead || this._hit.has(e)) continue;
      const dx = e.x - player.x;
      const dy = e.y - player.y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  nextTarget(x, y) {
    const near = this.ctx.grid.queryCircle(x, y, this.def.bounceRange, this._near);
    let best = null;
    let bestD = Infinity;
    for (const e of near) {
      if (e.dead || this._hit.has(e)) continue;
      const d = (e.x - x) ** 2 + (e.y - y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  fire() {
    const { player } = this.ctx;
    const s = this.stats;
    const chains = s.chains + player.stats.projectileBonus;
    this._hit.clear();
    let fired = false;
    for (let c = 0; c < chains; c++) {
      const first = this.firstTarget();
      if (!first) break;
      fired = true;
      this.strike(player.x, player.y - 10, first, s);
    }
    if (fired) this.ctx.combat.flash(player.x, player.y - 10, 60, this.el.color, 0.7, 140);
    return fired;
  }

  // 从 (x, y) 打到 target，然后继续弹跳
  strike(x, y, target, s) {
    const { player, combat } = this.ctx;
    const el = this.el;
    let dmg = s.damage * player.stats.damageMul;
    let fromX = x;
    let fromY = y;
    let t = target;
    for (let i = 0; i < s.targets && t; i++) {
      this._hit.add(t);
      combat.bolt(fromX, fromY, t.x, t.y, el.color, el.core, i === 0 ? 1.1 : 0.85);
      combat.flash(t.x, t.y, 70, el.color, 0.8, 160);
      combat.burst(t.x, t.y, el.core, 3, 'spark', { speed: 260, life: 220, scale: 0.7 });
      // 先记下位置：这一击可能打死它（对象会被回收）
      const tx = t.x;
      const ty = t.y;
      combat.damage(t, dmg, { element: 'thunder', fromX, fromY, knockback: 40, color: '#e6ccff' });
      if (!t.dead) combat.status.shock(t);
      fromX = tx;
      fromY = ty;
      dmg *= this.def.falloff;
      t = this.nextTarget(tx, ty);
    }
  }
}
