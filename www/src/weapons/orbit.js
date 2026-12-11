// 冰 · 霜棱环：冰锥持续环绕玩家旋转（没有冷却），接触伤害并叠寒冷，叠满冻结（近身）。
// 咏唱加速（冷却缩减）让冰锥转得更快；法术范围放大环绕半径和冰锥；多重施法加冰锥数量。
// 外观：冰锥贴图(shard) 沿切线方向 + 光晕 + 偶尔掉落的冰晶，ADD 叠加；融合后换成融合元素色。
import { DEPTH } from '../config/game.js';
import { WeaponBase } from './weapon-base.js';

const ADD = Phaser.BlendModes.ADD;
const MAX_SHARDS = 10;

export class Orbit extends WeaponBase {
  constructor(ctx) {
    super(ctx, 'orbit');
    this.angle = 0;
    this.time = 0;
    this.tintedAs = null;
    const scene = ctx.scene;
    this.shards = [];
    for (let i = 0; i < MAX_SHARDS; i++) {
      const s = scene.add.image(0, 0, 'shard').setDepth(DEPTH.projectile + 1).setBlendMode(ADD).setVisible(false);
      s.halo = scene.add.image(0, 0, 'glow').setDepth(DEPTH.projectile).setBlendMode(ADD)
        .setAlpha(0.35).setVisible(false);
      this.shards.push(s);
    }
    this._near = [];
  }

  // 颜色随融合元素变化：变了才重新着色
  applyTint() {
    const pal = this.palette;
    if (this.tintedAs === pal) return;
    this.tintedAs = pal;
    for (const s of this.shards) {
      s.setTint(pal.color);
      s.halo.setTint(pal.accent);
    }
    this.dust = this.ctx.combat.emitter('ember', pal.core, { speed: 25, life: 420, scale: 0.5 });
  }

  // 冰潮环：寒潮——一圈快速扩散的冰波，范围内敌人先潮湿、再吃冰元素命中 → 冻结反应
  frostNova(player) {
    const { grid, combat, scene } = this.ctx;
    const R = this.mod('novaRadius', 220) * player.stats.areaMul;
    const dmg = this.stats.damage * player.stats.damageMul * 0.6;
    for (const e of grid.queryCircle(player.x, player.y, R, this._near)) {
      if (e.dead) continue;
      combat.status.wet(e);
      this.hit(e, dmg, player.x, player.y, 80, { small: true });
    }
    if (!this.novaImg) this.novaImg = scene.add.image(0, 0, 'wave').setDepth(DEPTH.effect - 1).setBlendMode(Phaser.BlendModes.ADD);
    const img = this.novaImg.setVisible(true).setPosition(player.x, player.y).setTint(this.palette.accent).setScale(0.1).setAlpha(1);
    scene.tweens.add({ targets: img, scale: R / 118, alpha: 0, duration: 380, ease: 'Quad.easeOut', onComplete: () => img.setVisible(false) });
    combat.burst(player.x, player.y, 0xffffff, 10, 'shard', { speed: 320, life: 420, scale: 0.28 });
  }

  update(dt) {
    const { player, grid } = this.ctx;
    this.applyTint();
    const novaGap = this.mod('frostNova', 0);
    if (novaGap > 0 && player.alive) {
      this.novaT = (this.novaT ?? novaGap) - dt;
      if (this.novaT <= 0) {
        this.novaT = novaGap * player.stats.cooldownMul;
        this.frostNova(player);
      }
    }
    const st = this.stats;
    const ps = player.stats;
    const count = Math.min(MAX_SHARDS, st.count + ps.projectileBonus + this.mod('countAdd', 0));
    const orbit = st.orbit * ps.areaMul * this.mod('orbitMul', 1);
    const scale = 1.15 * Math.sqrt(ps.areaMul) * this.mod('sizeMul', 1);
    const hitR = this.def.shardRadius * scale;
    const dmg = st.damage * ps.damageMul;
    this.time += dt;
    this.angle += (st.spin / ps.cooldownMul) * dt;

    const near = this._near;
    for (let i = 0; i < MAX_SHARDS; i++) {
      const s = this.shards[i];
      const on = i < count && player.alive;
      s.setVisible(on);
      s.halo.setVisible(on);
      if (!on) continue;

      const a = this.angle + (i / count) * Math.PI * 2;
      const x = player.x + Math.cos(a) * orbit;
      const y = player.y + Math.sin(a) * orbit;
      // 棱晶尖端指向旋转方向（贴图尖端朝上，所以 +π）
      s.setPosition(x, y).setRotation(a + Math.PI).setScale(scale);
      s.halo.setPosition(x, y).setScale((hitR * 3) / 128);
      if (Math.random() < 0.15) this.dust.emitParticleAt(x, y, 1);

      grid.queryCircle(x, y, hitR, near);
      for (const e of near) {
        if (e.dead || this.time < e.orbitNext) continue;
        e.orbitNext = this.time + this.def.hitInterval;
        this.hit(e, dmg, player.x, player.y, this.mod('knockback', 60));
        // 满级：被冰锥打中短暂冻结（带冻结特效）
        if (!e.dead && this.level >= this.def.levels.length) this.ctx.combat.status.freeze(e, this.def.maxFreeze);
      }
    }
  }

  // 被融合消耗时清理画面上的残留对象
  destroy() {
    for (const s of this.shards) {
      s.setVisible(false);
      s.halo.setVisible(false);
    }
  }
}
