// 路径类技能（当前用于 毒 · 毒沼路径）：玩家每移动 step 像素在脚下留下一团，持续 duration 秒；每团每 tick 秒伤害范围内的敌人并附带元素。
// 站着不动不会产生新的——要走位，不能完全挂机。元素换成火时就是燃烧路径（曾经用过）。
// 外观：暗色底（毒 = 黑绿沼底 / 火 = 烧焦地面，普通混合）+ 元素色微光（ADD，亮度 def.glow）+ 气泡或火苗，画在怪物下面。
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
      f.base = scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow - 2); // 沼底：普通混合的暗色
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
    f.r = s.radius * player.stats.areaMul * this.mod('radiusMul', 1);
    f.life = s.duration * this.mod('lifeMul', 1);
    f.maxLife = f.life;
    f.tickT = 0;
    f.dmg = s.damage * player.stats.damageMul;
    f.seed = Math.random() * 10;
    f.setPosition(x, y).setTint(pal.color).setScale((f.r * 2.4) / 128);
    f.base.setPosition(x, y).setTint(pal.dark ?? pal.scorch ?? 0x000000).setScale((f.r * 2.6) / 128, (f.r * 2.0) / 128).setVisible(true);
    f.core.setPosition(x, y).setTint(pal.core).setScale((f.r * 0.9) / 128).setVisible(true);
    if (!this.flames || this.flamesFor !== pal) {
      this.flamesFor = pal;
      this.flames = pal.dark !== undefined
        ? this.ctx.combat.emitter('ember', pal.core, { speed: 22, life: 850, scale: 0.6, gravityY: -25 })  // 毒：慢慢冒的气泡
        : this.ctx.combat.emitter('ember', pal.color, { speed: 30, life: 620, scale: 0.95, gravityY: -200 }); // 火：往上飘的火苗
    }
  }

  release(f) {
    f.core.setVisible(false);
    f.base.setVisible(false);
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
      const glow = this.def.glow ?? 0.3;
      f.setAlpha(glow * fade * flick);
      f.base.setAlpha(0.7 * fade);
      f.core.setAlpha(glow * 0.7 * fade * flick);
      if (Math.random() < 0.16) this.flames.emitParticleAt(f.x + (Math.random() - 0.5) * f.r * 1.4, f.y + (Math.random() - 0.5) * f.r * 0.8, 1);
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
