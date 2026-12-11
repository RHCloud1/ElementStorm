// 土 · 岩盾（防御向）：身边环绕 charges 块岩石护甲；受到伤害时消耗一块抵挡这次伤害，并在身边震出一圈岩刺
// （范围伤害 + 眩晕 + 击退）。护甲每 regen 秒恢复一块；护甲满时每 pulse 秒主动震地一次，保证有输出。
// 外观：护甲 = 环绕的圆润石块（琥珀褐，轻微浮动）+ 微光；震地 = 一圈岩刺破土伸出又下沉 + 冲击环 + 尘土 + 脚下暗色裂痕 + 震屏。
import { Pool } from '../core/pool.js';
import { DEPTH } from '../config/game.js';
import { WeaponBase } from './weapon-base.js';

const ADD = Phaser.BlendModes.ADD;
const MAX_CHARGES = 5;
const SPIKE_LIFE = 0.5;

export class Guard extends WeaponBase {
  constructor(ctx) {
    super(ctx, 'guard');
    const scene = ctx.scene;
    this.charges = this.stats.charges;
    this.regenT = 0;
    this.pulseT = this.def.pulse;
    this.angle = 0;
    this.tintedAs = null;
    this.plates = [];
    for (let i = 0; i < MAX_CHARGES; i++) {
      const p = scene.add.image(0, 0, 'boulder').setDepth(DEPTH.player + 1).setVisible(false); // 圆润石块（用户觉得岩刺形状怪）
      p.glow = scene.add.image(0, 0, 'glow').setDepth(DEPTH.player - 1).setBlendMode(ADD).setVisible(false);
      this.plates.push(p);
    }
    this.spikes = new Pool(() => scene.add.image(0, 0, 'spike').setOrigin(0.5, 0.95).setDepth(DEPTH.enemy + 1), 24);
    this.crack = scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow).setVisible(false);
    this._near = [];
    // 挂到玩家身上：受伤前先问护甲
    ctx.player.absorbHit = () => this.absorb();
  }

  applyTint() {
    const pal = this.palette;
    if (this.tintedAs === pal) return;
    this.tintedAs = pal;
    for (const p of this.plates) {
      p.setTint(pal.color);
      p.glow.setTint(pal.accent);
    }
    this.crack.setTint(pal.dark ?? 0x000000);
  }

  get maxCharges() {
    return Math.min(MAX_CHARGES, this.stats.charges);
  }

  absorb() {
    if (this.charges <= 0) return false;
    this.charges--;
    this.quake();
    return true;
  }

  update(dt) {
    const { player } = this.ctx;
    this.applyTint();
    const max = this.maxCharges;
    // 升级加了护甲上限：新的护甲立刻给
    if (this.lastMax !== undefined && max > this.lastMax) this.charges += max - this.lastMax;
    this.lastMax = max;
    // 冻土（融合）：不管护甲满不满都定时冰震
    if (this.mod('frostAura', 0) > 0 && this.charges < max) {
      this.pulseT -= dt;
      if (this.pulseT <= 0 && player.alive) {
        this.pulseT = this.def.pulse * player.stats.cooldownMul * this.mod('pulseMul', 1);
        this.quake();
      }
    }
    // 恢复护甲
    if (this.charges < max) {
      this.regenT += dt;
      const need = this.stats.regen * player.stats.cooldownMul;
      if (this.regenT >= need) {
        this.regenT = 0;
        this.charges++;
        this.ctx.combat.flash(player.x, player.y, 90, this.palette.color, 0.5, 200);
      }
    } else {
      this.regenT = 0;
      // 护甲满：定时主动震地
      if (this.fused && !this.pulseFixed) { // 融合后第一次震地也按新间隔
        this.pulseFixed = true;
        this.pulseT = Math.min(this.pulseT, this.def.pulse * this.mod('pulseMul', 1));
      }
      this.pulseT -= dt;
      if (this.pulseT <= 0 && player.alive) {
        this.pulseT = this.def.pulse * player.stats.cooldownMul * this.mod('pulseMul', 1);
        this.quake();
      }
    }

    // 环绕的护甲
    this.angle += 1.8 * dt;
    for (let i = 0; i < MAX_CHARGES; i++) {
      const p = this.plates[i];
      const on = i < this.charges && player.alive;
      p.setVisible(on);
      p.glow.setVisible(on);
      if (!on) continue;
      const a = this.angle + (i / Math.max(1, this.charges)) * Math.PI * 2;
      const x = player.x + Math.cos(a) * this.def.orbit;
      const y = player.y + Math.sin(a) * this.def.orbit * 0.6 + 6;
      p.setPosition(x, y + Math.sin(this.angle * 2 + i) * 3).setScale(0.9).setRotation(Math.sin(this.angle + i) * 0.3)
        .setDepth(Math.sin(a) > 0 ? DEPTH.player + 1 : DEPTH.player - 1);
      p.glow.setPosition(x, y).setScale(0.35).setAlpha(0.3);
    }

    this.updateFrostAura(dt);
    this.updateSpikes(dt);
  }

  // 冻土（冰土融合）：身边一圈冻土，范围内敌人持续减速
  updateFrostAura(dt) {
    const R0 = this.mod('frostAura', 0);
    if (R0 <= 0) return;
    const { player, grid, scene } = this.ctx;
    const R = R0 * player.stats.areaMul;
    if (!this.frost) {
      this.frost = scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow - 1).setBlendMode(ADD);
      this.frostEdge = scene.add.image(0, 0, 'wave').setDepth(DEPTH.shadow - 1).setBlendMode(ADD);
      this.frostDust = this.ctx.combat.emitter('shard', this.palette.accent, { speed: 30, life: 600, scale: 0.18 });
    }
    const on = player.alive;
    this.frost.setVisible(on).setPosition(player.x, player.y).setTint(this.palette.accent).setScale((R * 2.3) / 128).setAlpha(0.2);
    this.frostEdge.setVisible(on).setPosition(player.x, player.y).setTint(this.palette.accent).setScale(R / 118).setAlpha(0.3);
    if (!on) return;
    if (Math.random() < 0.4) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.sqrt(Math.random()) * R;
      this.frostDust.emitParticleAt(player.x + Math.cos(a) * d, player.y + Math.sin(a) * d, 1);
    }
    const slow = this.mod('frostSlow', 0.3);
    for (const e of grid.queryCircle(player.x, player.y, R, this._near)) {
      if (e.dead) continue;
      e.fieldSlow = Math.max(e.fieldSlow, slow);
      e.fieldSlowT = 0.3;
    }
  }

  // 震地：一圈岩刺 + 范围伤害（土的特性：眩晕）+ 击退
  quake() {
    const { player, grid, combat, scene } = this.ctx;
    const s = this.stats;
    const pal = this.palette;
    const r = s.radius * player.stats.areaMul * this.mod('quakeRadiusMul', 1);
    const dmg = s.damage * player.stats.damageMul;
    for (const e of grid.queryCircle(player.x, player.y, r, this._near)) {
      if (e.dead) continue;
      this.hit(e, dmg, player.x, player.y, 260); // × 土的击退倍率 2 → 强击退
      if (!e.dead && this.mod('quakeChill', 0)) this.ctx.combat.status.chill(e, this.mod('quakeChill', 0)); // 冻土：额外叠寒冷
    }
    const n = this.def.ringSpikes;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.3;
      const d = r * (0.55 + Math.random() * 0.3);
      this.spawnSpike(player.x + Math.cos(a) * d, player.y + Math.sin(a) * d * 0.8 + 14, i * 0.02);
    }
    combat.shockwave(player.x, player.y, r, pal.color);
    combat.burst(player.x, player.y, pal.core, 10, 'ember', { speed: 230, life: 450, scale: 0.9 });
    this.crack.setVisible(true).setPosition(player.x, player.y + 12).setScale((r * 2) / 128, r / 128).setAlpha(0.8);
    this.crackT = 0.6;
    scene.cameras.main.shake(90, 0.004);
  }

  spawnSpike(x, y, delay) {
    const k = this.spikes.obtain();
    if (!k) return;
    k.t = -delay;
    k.base = 0.75 + Math.random() * 0.35;
    k.setPosition(x, y).setTint(this.palette.color).setScale(k.base, 0.01).setAlpha(1).setFlipX(Math.random() < 0.5);
  }

  updateSpikes(dt) {
    this.spikes.forEachActive((k) => {
      k.t += dt;
      if (k.t < 0) return;
      let sy;
      if (k.t < 0.07) sy = (k.t / 0.07) * 1.15;
      else if (k.t < 0.13) sy = 1.15 - ((k.t - 0.07) / 0.06) * 0.15;
      else sy = 1;
      const out = Math.max(0, k.t - (SPIKE_LIFE - 0.18)) / 0.18;
      k.setScale(k.base, k.base * sy * (1 - out * 0.7)).setAlpha(1 - out);
      if (k.t >= SPIKE_LIFE) this.spikes.release(k);
    });
    if (this.crackT > 0) {
      this.crackT -= dt;
      this.crack.setAlpha(0.8 * Math.max(0, this.crackT / 0.6));
      if (this.crackT <= 0) this.crack.setVisible(false);
    }
  }

  destroy() {
    this.charges = 0;
    this.ctx.player.absorbHit = null; // 被融合消耗：不再挡伤害
    for (const p of this.plates) {
      p.setVisible(false);
      p.glow.setVisible(false);
    }
    this.spikes.forEachActive((k) => this.spikes.release(k));
    this.crack.setVisible(false);
    if (this.frost) {
      this.frost.setVisible(false);
      this.frostEdge.setVisible(false);
    }
  }
}
