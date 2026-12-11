// 火 · 烈焰领域：自身周围的火焰领域，每 tick 秒伤害范围内所有敌人并叠灼烧（范围持续）；Lv3 起领域内减速。
// 外观：地面上的柔光圆盘 + 边缘波环（呼吸）+ 圈内缓缓上升的火星，画在怪物下面；融合后换成融合元素色。
import { DEPTH } from '../config/game.js';
import { WeaponBase } from './weapon-base.js';

const ADD = Phaser.BlendModes.ADD;
const WAVE_TEX_RADIUS = 118;

export class Aura extends WeaponBase {
  constructor(ctx) {
    super(ctx, 'aura');
    this.tickT = 0.2;
    this.time = 0;
    this.tintedAs = null;
    const scene = ctx.scene;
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
    this.motes = this.ctx.combat.emitter('ember', pal.color, { speed: 50, life: 750, scale: 0.8 });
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
    if (!on) {
      this.pulse.setVisible(false);
      return;
    }

    const breathe = 1 + Math.sin(this.time * 3) * 0.03;
    this.disc.setPosition(player.x, player.y).setScale((r * 2.3) / 128).setAlpha(0.22);
    this.edge.setPosition(player.x, player.y).setScale((r * breathe) / WAVE_TEX_RADIUS).setAlpha(0.45);
    if (Math.random() < 0.8) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.sqrt(Math.random()) * r;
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
  }
}
