// 冰 · 霜棱环：冰锥持续环绕玩家旋转（没有冷却），碰到的敌人受伤并叠一层寒冷，叠满 3 层冻结。
// 咏唱加速（冷却缩减）让冰锥转得更快；法术范围放大环绕半径和冰锥；多重施法加冰锥数量。
// 外观：冰锥贴图(shard) 沿切线方向 + 冷色光晕 + 偶尔掉落的冰晶，ADD 叠加。
import { WEAPONS, ELEMENTS } from '../config/elements.js';
import { DEPTH } from '../config/game.js';

const ADD = Phaser.BlendModes.ADD;
const MAX_SHARDS = 10;

export class Frost {
  constructor(ctx) {
    this.ctx = ctx; // { scene, player, enemies, grid, combat }
    this.def = WEAPONS.frost;
    this.level = 1;
    this.angle = 0;
    this.time = 0;
    this.el = ELEMENTS[this.def.element];
    const scene = ctx.scene;
    this.shards = [];
    for (let i = 0; i < MAX_SHARDS; i++) {
      const s = scene.add.image(0, 0, 'shard').setDepth(DEPTH.projectile + 1).setBlendMode(ADD)
        .setTint(this.el.color).setVisible(false);
      s.halo = scene.add.image(0, 0, 'glow').setDepth(DEPTH.projectile).setBlendMode(ADD)
        .setTint(this.el.color).setAlpha(0.35).setVisible(false);
      this.shards.push(s);
    }
    this.frostDust = ctx.combat.emitter('ember', this.el.core, { speed: 25, life: 420, scale: 0.5 });
    this._near = [];
  }

  get stats() {
    return this.def.levels[this.level - 1];
  }

  update(dt) {
    const { player, grid, combat } = this.ctx;
    const st = this.stats;
    const ps = player.stats;
    const count = Math.min(MAX_SHARDS, st.count + ps.projectileBonus);
    const orbit = st.orbit * ps.areaMul;
    const scale = 1.15 * Math.sqrt(ps.areaMul);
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
      // 冰锥尖端指向旋转方向（贴图尖端朝上，所以 +π）
      s.setPosition(x, y).setRotation(a + Math.PI).setScale(scale);
      s.halo.setPosition(x, y).setScale((hitR * 3) / 128);
      if (Math.random() < 0.15) this.frostDust.emitParticleAt(x, y, 1);

      grid.queryCircle(x, y, hitR, near);
      for (const e of near) {
        if (e.dead || this.time < e.frostNext) continue;
        e.frostNext = this.time + this.def.hitInterval;
        combat.damage(e, dmg, { element: 'ice', fromX: player.x, fromY: player.y, knockback: 60, color: '#d8f6ff' });
        if (!e.dead) combat.status.chill(e);
      }
    }
  }
}
