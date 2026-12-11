// 飞刃：向最近的多个敌人发射飞刃（单体/多目标），Lv4 起可穿透。
// 外观：白热核心(orb) + 光晕(glow) + 火花拖尾，ADD 叠加；颜色随融合元素变化。
import { Pool } from '../core/pool.js';
import { DEPTH } from '../config/game.js';
import { WeaponBase } from './weapon-base.js';

const HIT_RADIUS = 14;
const HALO_SIZE = 64;   // 光晕直径（像素）
const ADD = Phaser.BlendModes.ADD;

export class Missile extends WeaponBase {
  constructor(ctx) {
    super(ctx, 'missile');
    this.timer = 0.3;
    const scene = ctx.scene;
    this.pool = new Pool(() => {
      const core = scene.add.image(0, 0, 'orb').setDepth(DEPTH.projectile + 1).setBlendMode(ADD);
      core.halo = scene.add.image(0, 0, 'glow').setDepth(DEPTH.projectile).setBlendMode(ADD)
        .setScale(HALO_SIZE / 128).setAlpha(0.85);
      core.hitSet = new Set();
      return core;
    }, 60);
    this._near = [];
    this._targets = [];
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
        const d = (e.x - player.x) ** 2 + (e.y - player.y) ** 2;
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
    const count = this.stats.count + player.stats.projectileBonus + this.mod('countAdd', 0);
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
    const pal = this.palette;
    const sp = this.def.projectileSpeed;
    p.setPosition(x, y).setScale(0.65).setTint(pal.core);
    p.halo.setPosition(x, y).setTint(pal.color).setVisible(true);
    p.vx = Math.cos(angle) * sp;
    p.vy = Math.sin(angle) * sp;
    p.life = this.def.projectileLife;
    p.pierce = this.stats.pierce + this.mod('pierceAdd', 0);
    p.hitSet.clear();
    p.age = 0;
    p.trail = this.ctx.combat.emitter('spark', pal.color, { speed: 30, life: 240, scale: 0.6 });
  }

  releaseProjectile(p) {
    p.halo.setVisible(false);
    this.pool.release(p);
  }

  updateProjectiles(dt) {
    const { player, grid } = this.ctx;
    const near = this._near;
    const dmg = this.stats.damage * player.stats.damageMul;
    this.pool.forEachActive((p) => {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      p.age += dt;
      const pulse = 1 + Math.sin(p.age * 30) * 0.08;
      p.setScale(0.65 * pulse);
      p.halo.setPosition(p.x, p.y);
      if (Math.random() < 0.7) p.trail.emitParticleAt(p.x, p.y, 1);

      grid.queryCircle(p.x, p.y, HIT_RADIUS, near);
      let done = false;
      for (const e of near) {
        if (e.dead || p.hitSet.has(e)) continue;
        p.hitSet.add(e);
        this.hit(e, dmg, p.x - p.vx, p.y - p.vy, this.def.knockback);
        if (p.pierce-- <= 0) {
          done = true;
          break;
        }
      }
      if (done || p.life <= 0) this.releaseProjectile(p);
    });
  }
}
