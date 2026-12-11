// 火 · 烈焰弹：向最近的敌人发射火球，命中后范围爆炸并附加灼烧。
import { Pool } from '../core/pool.js';
import { WEAPONS, ELEMENTS } from '../config/elements.js';
import { DEPTH } from '../config/game.js';

const HIT_RADIUS = 10;

export class Fireball {
  constructor(ctx) {
    this.ctx = ctx; // { scene, player, enemies, grid, combat }
    this.def = WEAPONS.fireball;
    this.level = 1;
    this.timer = 0.3;
    this.color = ELEMENTS[this.def.element].color;
    this.pool = new Pool(() => ctx.scene.add.image(0, 0, 'fireball').setDepth(DEPTH.projectile), 60);
    this._near = [];
    this._targets = [];
  }

  get stats() {
    return this.def.levels[this.level - 1];
  }

  update(dt) {
    const { player } = this.ctx;
    this.timer -= dt;
    if (this.timer <= 0 && player.alive) {
      if (this.fire()) this.timer = this.stats.cooldown * player.stats.cooldownMul;
      else this.timer = 0.1; // 附近没敌人，稍后再试
    }
    this.updateProjectiles(dt);
  }

  // 找最近的 n 个敌人（n 很小，直接线性选择）
  nearestTargets(n) {
    const { player, enemies } = this.ctx;
    const out = this._targets;
    out.length = 0;
    const range2 = this.def.range * this.def.range;
    for (let k = 0; k < n; k++) {
      let best = null;
      let bestD = range2;
      for (const e of enemies.list) {
        if (e.dead || out.includes(e)) continue;
        const dx = e.x - player.x;
        const dy = e.y - player.y;
        const d = dx * dx + dy * dy;
        if (d < bestD) {
          bestD = d;
          best = e;
        }
      }
      if (!best) break;
      out.push(best);
    }
    return out;
  }

  fire() {
    const { player } = this.ctx;
    const count = this.stats.count + player.stats.projectileBonus;
    const targets = this.nearestTargets(count);
    if (targets.length === 0) return false;
    for (let i = 0; i < count; i++) {
      const t = targets[i % targets.length];
      let angle = Math.atan2(t.y - player.y, t.x - player.x);
      if (i >= targets.length) angle += (Math.random() - 0.5) * 0.5; // 目标不够时散开
      this.spawnProjectile(player.x, player.y, angle);
    }
    return true;
  }

  spawnProjectile(x, y, angle) {
    const p = this.pool.obtain();
    if (!p) return;
    const sp = this.def.projectileSpeed;
    p.setPosition(x, y).setRotation(angle).setScale(1);
    p.vx = Math.cos(angle) * sp;
    p.vy = Math.sin(angle) * sp;
    p.life = this.def.projectileLife;
  }

  updateProjectiles(dt) {
    const { grid } = this.ctx;
    const near = this._near;
    this.pool.forEachActive((p) => {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      p.setScale(1 + Math.sin(p.life * 30) * 0.08);

      grid.queryCircle(p.x, p.y, HIT_RADIUS, near);
      let hit = false;
      for (const e of near) {
        if (!e.dead) {
          hit = true;
          break;
        }
      }
      if (hit) {
        this.explode(p.x, p.y);
        this.pool.release(p);
      } else if (p.life <= 0) {
        this.pool.release(p);
      }
    });
  }

  explode(x, y) {
    const { player, grid, combat } = this.ctx;
    const s = this.stats;
    const radius = s.blastRadius * player.stats.areaMul;
    const dmg = s.damage * player.stats.damageMul;
    const near = this._near;
    grid.queryCircle(x, y, radius, near);
    for (const e of near) {
      if (e.dead) continue;
      combat.damage(e, dmg, { fromX: x, fromY: y, knockback: this.def.knockback, color: '#ffd27a' });
      if (!e.dead) combat.applyBurn(e, s.burnDps * player.stats.damageMul, s.burnTime);
    }
    combat.blast(x, y, radius, this.color);
    combat.burst(x, y, this.color, 10);
  }
}
