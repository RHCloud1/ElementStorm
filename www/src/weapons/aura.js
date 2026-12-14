// 领域类技能：自身周围的范围，每 tick 秒伤害范围内所有敌人并附带元素（范围持续）；Lv3 起减速。
// 用于：火 · 烈焰领域（aura，高频灼烧）；毒 · 瘴气（miasma，保留不进选项）。
// 外观：元素有暗色（毒）时先铺一层普通混合的暗色雾底；柔光圆盘 + 边缘波环（呼吸）+ 圈内上升的光点/气泡，画在怪物下面。
import { DEPTH } from '../config/game.js';
import { Pool } from '../core/pool.js';
import { ELEMENTS } from '../config/elements.js';
import { WeaponBase } from './weapon-base.js';
import { fxRand } from '../core/rng.js';

const ADD = Phaser.BlendModes.ADD;
const WAVE_TEX_RADIUS = 118;

export class Aura extends WeaponBase {
  constructor(ctx, id = 'aura') {
    super(ctx, id);
    this.tickT = 0.2;
    this.time = 0;
    this.tintedAs = null;
    const scene = ctx.scene;
    this.fog = scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow - 2).setVisible(false); // 暗色雾底（普通混合）
    this.disc = scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow - 1).setBlendMode(ADD);
    this.edge = scene.add.image(0, 0, 'wave').setDepth(DEPTH.shadow - 1).setBlendMode(ADD);
    this.pulse = scene.add.image(0, 0, 'wave').setDepth(DEPTH.shadow - 1).setBlendMode(ADD).setAlpha(0);
    this._near = [];
  }

  applyTint() {
    const pal = this.palette;
    if (this.tintedAs === pal) return;
    this.tintedAs = pal;
    this.disc.setTint(pal.color);
    this.edge.setTint(pal.color);
    this.pulse.setTint(pal.core);
    this.dark = pal.dark !== undefined;
    if (this.dark) this.fog.setTint(pal.dark);
    this.motes = this.ctx.combat.emitter('ember', this.dark ? pal.core : pal.color,
      this.dark ? { speed: 22, life: 900, scale: 0.6, gravityY: -30 } : { speed: 30, life: 600, scale: 0.95, gravityY: -220 }); // 火苗往上窜
  }

  update(dt) {
    const { player, grid } = this.ctx;
    const s = this.stats;
    this.applyTint();
    this.time += dt;
    const r = s.radius * player.stats.areaMul * this.mod('radiusMul', 1);
    const on = player.alive;
    this.disc.setVisible(on);
    this.edge.setVisible(on);
    this.fog.setVisible(on && this.dark);
    if (!on) {
      this.pulse.setVisible(false);
      return;
    }

    const breathe = 1 + Math.sin(this.time * 3) * 0.03;
    if (this.dark) {
      // 毒雾：暗色雾底压暗地面，发光弱一些，边缘缓慢起伏
      this.fog.setPosition(player.x, player.y).setScale((r * 2.5 * breathe) / 128, (r * 2.3) / 128).setAlpha(0.75);
      this.disc.setPosition(player.x, player.y).setScale((r * 2.2) / 128).setAlpha(0.14);
      this.edge.setPosition(player.x, player.y).setScale((r * breathe) / WAVE_TEX_RADIUS).setAlpha(0.28);
    } else {
      this.disc.setPosition(player.x, player.y).setScale((r * 2.3) / 128).setAlpha(0.22);
      this.edge.setPosition(player.x, player.y).setScale((r * breathe) / WAVE_TEX_RADIUS).setAlpha(0.45);
    }
    if (fxRand() < 0.8) {
      const a = fxRand() * Math.PI * 2;
      const d = Math.sqrt(fxRand()) * r;
      this.motes.emitParticleAt(player.x + Math.cos(a) * d, player.y + Math.sin(a) * d, 1);
    }

    // 每次结算时边缘闪一下（从 85% 扩到 100%）
    if (this.pulseT > 0) {
      this.pulseT -= dt;
      const k = 1 - Math.max(0, this.pulseT) / 0.25;
      this.pulse.setVisible(true).setPosition(player.x, player.y)
        .setScale((r * (0.85 + 0.15 * k)) / WAVE_TEX_RADIUS).setAlpha(0.5 * (1 - k));
    } else {
      this.pulse.setVisible(false);
    }

    if (this.mod('ringTrail', false)) this.updateRingTrail(dt, r);

    this.tickT -= dt;
    if (this.tickT > 0) return;
    this.tickT = s.tick * player.stats.cooldownMul * this.mod('tickMul', 1);
    this.pulseT = 0.25;
    const dmg = s.damage * player.stats.damageMul;
    for (const e of grid.queryCircle(player.x, player.y, r, this._near)) {
      if (e.dead) continue;
      this.hit(e, dmg, player.x, player.y, 0, { small: true });
      if (!e.dead && s.slow > 0) {
        e.fieldSlow = s.slow;
        e.fieldSlowT = s.tick + 0.2;
      }
    }
  }

  // 被融合消耗时清理画面上的残留对象
  destroy() {
    this.disc.setVisible(false);
    this.edge.setVisible(false);
    this.pulse.setVisible(false);
    this.fog.setVisible(false);
    if (this.ring) this.ring.forEachActive((p) => { p.fire.setVisible(false); this.ring.release(p); });
  }

  // 腐炎领域（火毒融合）：玩家每移动半个火圈半径，就在原地留下一片和火圈一样大的燃烧毒沼，持续 trailLife 秒
  updateRingTrail(dt, r) {
    const { player, grid, scene, combat } = this.ctx;
    if (!this.ring) {
      this.ring = new Pool(() => {
        const p = scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow - 3);                 // 黑绿毒沼底（普通混合）
        p.fire = scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow - 2).setBlendMode(ADD); // 火光
        return p;
      }, 24);
      this.lastX = player.x;
      this.lastY = player.y;
      this.ringFlames = combat.emitter('ember', ELEMENTS.fire.color, { speed: 30, life: 600, scale: 0.9, gravityY: -200 });
      this.ringBubbles = combat.emitter('ember', ELEMENTS.poison.core, { speed: 20, life: 800, scale: 0.6, gravityY: -25 });
    }
    if (player.alive && Math.hypot(player.x - this.lastX, player.y - this.lastY) >= r * 0.5) {
      this.lastX = player.x;
      this.lastY = player.y;
      const p = this.ring.obtain();
      if (p) {
        p.r = r * 0.9;
        p.life = this.mod('trailLife', 3);
        p.maxLife = p.life;
        p.tickT = 0;
        // 每次结算伤害 = 火圈每秒伤害 × trailMul × 结算间隔
        p.dmg = (this.stats.damage / this.stats.tick) * player.stats.damageMul * this.mod('trailMul', 0.5) * this.mod('trailTick', 0.5);
        p.setPosition(player.x, player.y).setTint(ELEMENTS.poison.dark).setScale((p.r * 2.4) / 128).setAlpha(0);
        p.fire.setPosition(player.x, player.y).setTint(ELEMENTS.fire.color).setScale((p.r * 2.2) / 128).setVisible(true).setAlpha(0);
      }
    }
    const near = this._near;
    this.ring.forEachActive((p) => {
      p.life -= dt;
      p.tickT -= dt;
      const fade = Math.min(1, p.life / 0.6) * Math.min(1, (p.maxLife - p.life) / 0.2);
      p.setAlpha(0.7 * fade);
      p.fire.setAlpha(0.28 * fade * (0.85 + fxRand() * 0.15));
      if (fxRand() < 0.3) {
        const a = fxRand() * Math.PI * 2;
        const d = Math.sqrt(fxRand()) * p.r;
        (fxRand() < 0.6 ? this.ringFlames : this.ringBubbles).emitParticleAt(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, 1);
      }
      if (p.tickT <= 0) {
        p.tickT = this.mod('trailTick', 0.5);
        for (const e of grid.queryCircle(p.x, p.y, p.r, near)) {
          if (!e.dead) this.hit(e, p.dmg, p.x, p.y, 0, { small: true });
        }
      }
      if (p.life <= 0) {
        p.fire.setVisible(false);
        this.ring.release(p);
      }
    });
  }
}

// 毒 · 瘴气：领域类技能，数值见 config/weapons.js 的 miasma
export class Miasma extends Aura {
  constructor(ctx) {
    super(ctx, 'miasma');
  }
}
