// 火 · 烈焰弹：向最近的敌人发射火球，命中后范围爆炸并附加灼烧。
// 外观：白热核心(orb) + 橙色光晕(glow) + 火星拖尾，全部 ADD 叠加。
import { Pool } from '../core/pool.js';
import { WEAPONS, ELEMENTS } from '../config/elements.js';
import { DEPTH } from '../config/game.js';

const HIT_RADIUS = 12;
const HALO_SIZE = 70;   // 光晕直径（像素）
const ADD = Phaser.BlendModes.ADD;

export class Fireball {
  constructor(ctx) {
    this.ctx = ctx; // { scene, player, enemies, grid, combat }
    this.def = WEAPONS.fireball;
    this.level = 1;
    this.timer = 0.3;
    this.el = ELEMENTS[this.def.element];
    const scene = ctx.scene;
    this.pool = new Pool(() => {
      const core = scene.add.image(0, 0, 'orb').setDepth(DEPTH.projectile + 1).setBlendMode(ADD).setTint(this.el.core);
      core.halo = scene.add.image(0, 0, 'glow').setDepth(DEPTH.projectile).setBlendMode(ADD)
        .setTint(this.el.color).setScale(HALO_SIZE / 128).setAlpha(0.9);
      return core;
    }, 60);
    this.trail = ctx.combat.emitter('ember', this.el.color, { speed: 30, life: 320, scale: 0.75 });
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
      this.spawnProjectile(player.x, player.y - 6, angle);
    }
    return true;
  }

  spawnProjectile(x, y, angle) {
    const p = this.pool.obtain();
    if (!p) return;
    const sp = this.def.projectileSpeed;
    p.setPosition(x, y).setScale(0.7);
    p.halo.setPosition(x, y).setVisible(true);
    p.vx = Math.cos(angle) * sp;
    p.vy = Math.sin(angle) * sp;
    p.life = this.def.projectileLife;
    p.age = 0;
  }

  releaseProjectile(p) {
    p.halo.setVisible(false);
    this.pool.release(p);
  }

  updateProjectiles(dt) {
    const { grid } = this.ctx;
    const near = this._near;
    this.pool.forEachActive((p) => {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      p.age += dt;
      const pulse = 1 + Math.sin(p.age * 28) * 0.08;
      p.setScale(0.7 * pulse);
      p.halo.setPosition(p.x, p.y).setScale((HALO_SIZE / 128) * pulse);
      this.trail.emitParticleAt(p.x, p.y, 1);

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
        this.releaseProjectile(p);
      } else if (p.life <= 0) {
        this.releaseProjectile(p);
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
      combat.damage(e, dmg, { element: 'fire', fromX: x, fromY: y, knockback: this.def.knockback, color: '#ffd27a' });
      if (!e.dead) combat.applyBurn(e, s.burnDps * player.stats.damageMul, s.burnTime);
    }
    combat.explosion(x, y, radius, this.def.element);
  }
}
