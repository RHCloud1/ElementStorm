// 风 · 疾风刃：向玩家移动方向发射穿透的旋风，飞行中对经过的敌人多段伤害 + 击退。
// 风没有自己的状态，命中带状态的敌人时触发"扩散"反应（见 systems/reactions.js）。
// 外观：螺旋风臂贴图(blade) 高速旋转 + 光晕 + 细碎风痕拖尾，ADD 叠加。
import { Pool } from '../core/pool.js';
import { WEAPONS, ELEMENTS } from '../config/elements.js';
import { DEPTH } from '../config/game.js';

const ADD = Phaser.BlendModes.ADD;
const BLADE_TEX_RADIUS = 40; // blade 贴图（96）里风臂的半径
const SPIN = 14;             // 旋转速度（弧度/秒）

export class Windblade {
  constructor(ctx) {
    this.ctx = ctx; // { scene, player, enemies, grid, combat }
    this.def = WEAPONS.windblade;
    this.level = 1;
    this.timer = 0.4;
    this.el = ELEMENTS[this.def.element];
    const scene = ctx.scene;
    this.pool = new Pool(() => {
      const b = scene.add.image(0, 0, 'blade').setDepth(DEPTH.projectile + 1).setBlendMode(ADD).setTint(this.el.color);
      b.halo = scene.add.image(0, 0, 'glow').setDepth(DEPTH.projectile).setBlendMode(ADD)
        .setTint(this.el.color).setAlpha(0.45);
      b.hits = new Map(); // 敌人 -> 下次可命中的时间
      return b;
    }, 30);
    this.trail = ctx.combat.emitter('spark', this.el.core, { speed: 40, life: 260, scale: 0.6 });
    this._near = [];
  }

  get stats() {
    return this.def.levels[this.level - 1];
  }

  update(dt) {
    const { player } = this.ctx;
    this.timer -= dt;
    if (this.timer <= 0 && player.alive) {
      this.fire();
      this.timer = this.stats.cooldown * player.stats.cooldownMul;
    }
    this.updateBlades(dt);
  }

  fire() {
    const { player } = this.ctx;
    const count = this.stats.count + player.stats.projectileBonus;
    const base = Math.atan2(player.facingY, player.facingX);
    const spread = this.def.spread;
    for (let i = 0; i < count; i++) {
      const off = (i - (count - 1) / 2) * spread;
      this.spawn(player.x, player.y, base + off);
    }
  }

  spawn(x, y, angle) {
    const b = this.pool.obtain();
    if (!b) return;
    const { player } = this.ctx;
    const s = this.stats;
    const sp = this.def.projectileSpeed;
    b.radius = s.radius * player.stats.areaMul;
    b.dmg = s.damage * player.stats.damageMul;
    b.kb = s.knockback;
    b.vx = Math.cos(angle) * sp;
    b.vy = Math.sin(angle) * sp;
    b.life = s.life;
    b.maxLife = s.life;
    b.age = 0;
    b.hits.clear();
    b.setPosition(x, y).setScale(b.radius / BLADE_TEX_RADIUS).setAlpha(1);
    b.halo.setPosition(x, y).setScale((b.radius * 2.6) / 128).setVisible(true);
  }

  release(b) {
    b.halo.setVisible(false);
    this.pool.release(b);
  }

  updateBlades(dt) {
    const { grid, combat } = this.ctx;
    const near = this._near;
    const interval = this.def.hitInterval;
    this.pool.forEachActive((b) => {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      b.age += dt;
      b.rotation += SPIN * dt;
      // 出现时放大、消失前淡出
      const grow = Math.min(1, b.age / 0.12);
      const fade = Math.min(1, b.life / 0.25);
      b.setScale((b.radius / BLADE_TEX_RADIUS) * (0.5 + 0.5 * grow)).setAlpha(fade);
      b.halo.setPosition(b.x, b.y).setAlpha(0.45 * fade);
      if (Math.random() < 0.6) {
        const a = Math.random() * Math.PI * 2;
        this.trail.emitParticleAt(b.x + Math.cos(a) * b.radius * 0.8, b.y + Math.sin(a) * b.radius * 0.8, 1);
      }

      grid.queryCircle(b.x, b.y, b.radius, near);
      for (const e of near) {
        if (e.dead) continue;
        const next = b.hits.get(e);
        if (next !== undefined && b.age < next) continue;
        b.hits.set(e, b.age + interval);
        combat.damage(e, b.dmg, {
          element: 'wind', fromX: b.x - b.vx, fromY: b.y - b.vy, knockback: b.kb, color: '#c8ffe8',
        });
      }

      if (b.life <= 0) this.release(b);
    });
  }
}
