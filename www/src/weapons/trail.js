// 火 · 燃烧路径：玩家每移动 step 像素在脚下留下一团火，持续 duration 秒；
// 每团火每 tick 秒伤害范围内的敌人并叠灼烧（火的特性）。站着不动不会产生新火焰——要走位才有输出，不能完全挂机。
// 外观：地面上闪烁的红橙光团 + 上升的火星，画在怪物下面。
import { Pool } from '../core/pool.js';
import { DEPTH } from '../config/game.js';
import { WeaponBase } from './weapon-base.js';

const ADD = Phaser.BlendModes.ADD;
const MAX_PATCHES = 160;

export class Trail extends WeaponBase {
  constructor(ctx) {
    super(ctx, 'trail');
    const scene = ctx.scene;
    this.pool = new Pool(() => {
      const f = scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow - 1).setBlendMode(ADD);
      f.core = scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow - 1).setBlendMode(ADD);
      return f;
    }, MAX_PATCHES);
    this.lastX = ctx.player.x;
    this.lastY = ctx.player.y;
    this.moved = 0;
    this._near = [];
  }

  update(dt) {
    const { player } = this.ctx;
    // 按移动距离留下火焰
    const dx = player.x - this.lastX;
    const dy = player.y - this.lastY;
    this.moved += Math.hypot(dx, dy);
    this.lastX = player.x;
    this.lastY = player.y;
    if (player.alive && this.moved >= this.def.step) {
      this.moved = 0;
      this.drop(player.x, player.y + 18); // 脚下
    }
    this.updatePatches(dt);
  }

  drop(x, y) {
    const f = this.pool.obtain();
    if (!f) return;
    const { player } = this.ctx;
    const s = this.stats;
    const pal = this.palette;
    f.r = s.radius * player.stats.areaMul;
    f.life = s.duration;
    f.maxLife = s.duration;
    f.tickT = 0;
    f.dmg = s.damage * player.stats.damageMul;
    f.seed = Math.random() * 10;
    f.setPosition(x, y).setTint(pal.color).setScale((f.r * 2.6) / 128);
    f.core.setPosition(x, y).setTint(pal.core).setScale((f.r * 1.1) / 128).setVisible(true);
    if (!this.flames || this.flamesFor !== pal) {
      this.flamesFor = pal;
      this.flames = this.ctx.combat.emitter('ember', pal.color, { speed: 55, life: 650, scale: 0.85 });
    }
  }

  release(f) {
    f.core.setVisible(false);
    this.pool.release(f);
  }

  updatePatches(dt) {
    const near = this._near;
    const tick = this.def.tick;
    this.pool.forEachActive((f) => {
      f.life -= dt;
      f.tickT -= dt;
      const fade = Math.min(1, f.life / 0.6) * Math.min(1, (f.maxLife - f.life) / 0.15);
      const flick = 0.8 + Math.sin(f.life * 18 + f.seed) * 0.12 + Math.random() * 0.08;
      f.setAlpha(0.6 * fade * flick);
      f.core.setAlpha(0.45 * fade * flick);
      if (Math.random() < 0.12) this.flames.emitParticleAt(f.x + (Math.random() - 0.5) * f.r, f.y - Math.random() * 6, 1);
      if (f.tickT <= 0) {
        f.tickT = tick;
        for (const e of this.ctx.grid.queryCircle(f.x, f.y, f.r, near)) {
          if (!e.dead) this.hit(e, f.dmg, f.x, f.y, 0, { small: true });
        }
      }
      if (f.life <= 0) this.release(f);
    });
  }

  // 被融合消耗时清理画面上的火焰
  destroy() {
    this.pool.forEachActive((f) => this.release(f));
  }
}
