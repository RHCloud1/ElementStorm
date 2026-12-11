// 风 · 旋风：放出在敌群中游走的龙卷风（范围 + 控制），卷到的敌人受伤并被击飞（浮空不能行动，落地再受伤）。
// Lv5 起还会把周围的敌人吸过来。
// 外观（参考亚索的龙卷风）：灰白色漏斗 tornado 贴图两层（一层水平翻转，交替淡入淡出模拟旋转）+ 左右摆动，
// 脚下绿色风旋(blade) + 绿色风痕粒子；融合后漏斗带上材料元素色，粒子/光晕用材料色。
import { Pool } from '../core/pool.js';
import { DEPTH } from '../config/game.js';
import { HEX } from '../config/palette.js';
import { ELEMENTS } from '../config/elements.js';
import { WeaponBase } from './weapon-base.js';

const ADD = Phaser.BlendModes.ADD;
const BLADE_TEX_RADIUS = 40;   // blade 贴图（96）里风臂的半径
const FUNNEL_TOP_W = 96;       // tornado 贴图（112×144）漏斗顶部宽度
const FUNNEL_ORIGIN_Y = 0.93;  // 漏斗底部在贴图中的位置

// 两个 0xRRGGBB 颜色按 t 混合
function mixHex(a, b, t) {
  const r = ((a >> 16) & 255) * (1 - t) + ((b >> 16) & 255) * t;
  const g = ((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t;
  const bl = (a & 255) * (1 - t) + (b & 255) * t;
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(bl);
}
// 火焰旋风留下的火焰地面
const TRAIL = { interval: 0.25, life: 2.2, radius: 38, tick: 0.5, dmgMul: 0.35 };

export class Tornado extends WeaponBase {
  constructor(ctx) {
    super(ctx, 'tornado');
    this.timer = 0.5;
    this.time = 0;
    const scene = ctx.scene;
    // 池里是普通对象（逻辑位置 x/y + 几个显示对象），显示对象的可见性自己管
    this.pool = new Pool(() => {
      const add = (key, depth) => scene.add.image(0, 0, key).setDepth(depth).setBlendMode(ADD).setVisible(false);
      const t = {
        body: add('tornado', DEPTH.projectile + 1).setOrigin(0.5, FUNNEL_ORIGIN_Y),
        body2: add('tornado', DEPTH.projectile + 1).setOrigin(0.5, FUNNEL_ORIGIN_Y).setFlipX(true),
        base: add('blade', DEPTH.shadow),
        halo: add('glow', DEPTH.shadow),
      };
      t.parts = [t.body, t.body2, t.base, t.halo];
      return t;
    }, 12);
    this._near = [];
  }

  update(dt) {
    const { player } = this.ctx;
    this.time += dt;
    this.timer -= dt;
    if (this.timer <= 0 && player.alive) {
      this.timer = this.stats.cooldown * player.stats.cooldownMul;
      const count = this.stats.count + player.stats.projectileBonus + this.mod('countAdd', 0);
      for (let i = 0; i < count; i++) this.spawn(i, count);
    }
    this.updateTornados(dt);
  }

  // 朝最近的敌人方向放出（多个时散开），没有敌人就随机方向
  spawn(i, count) {
    const t = this.pool.obtain();
    if (!t) return;
    const { player, enemies } = this.ctx;
    let base = Math.random() * Math.PI * 2;
    let bestD = Infinity;
    for (const e of enemies.list) {
      const d = (e.x - player.x) ** 2 + (e.y - player.y) ** 2;
      if (d < bestD) {
        bestD = d;
        base = Math.atan2(e.y - player.y, e.x - player.x);
      }
    }
    const s = this.stats;
    const pal = this.palette;
    t.heading = base + (i - (count - 1) / 2) * 0.9;
    t.seed = Math.random() * 10;
    t.radius = s.radius * player.stats.areaMul * this.mod('radiusMul', 1);
    t.dmg = s.damage * player.stats.damageMul;
    t.pull = Math.max(s.pull, this.mod('pull', 0));
    t.speed = this.def.speed * this.mod('speedMul', 1);
    t.trailT = 0;
    t.life = s.life;
    t.maxLife = s.life;
    t.x = player.x;
    t.y = player.y;
    const bodyColor = this.fused ? mixHex(HEX.gale, ELEMENTS[this.fused].color, 0.6) : HEX.gale;
    t.body.setTint(bodyColor);
    t.body2.setTint(bodyColor);
    t.base.setTint(pal.color);     // 风的绿色
    t.halo.setTint(pal.accent);
    for (const o of t.parts) o.setVisible(true);
    t.dust = this.ctx.combat.emitter('spark', this.fused ? pal.accent : pal.color, { speed: 80, life: 420, scale: 0.75 });
  }

  release(t) {
    for (const o of t.parts) o.setVisible(false);
    this.pool.release(t);
  }

  updateTornados(dt) {
    const { player, grid, combat } = this.ctx;
    const d = this.def;
    const near = this._near;
    this.pool.forEachActive((t) => {
      t.life -= dt;
      // 游走：方向缓慢摆动；离玩家太远就转回来
      t.heading += Math.sin(this.time * 1.7 + t.seed) * 1.4 * dt;
      const toP = Math.atan2(player.y - t.y, player.x - t.x);
      if ((player.x - t.x) ** 2 + (player.y - t.y) ** 2 > d.leash * d.leash) {
        const diff = Math.atan2(Math.sin(toP - t.heading), Math.cos(toP - t.heading));
        t.heading += diff * Math.min(1, 3 * dt);
      }
      t.x += Math.cos(t.heading) * t.speed * dt;
      t.y += Math.sin(t.heading) * t.speed * dt;

      // 火焰旋风：沿途留下火焰地面
      if (this.mod('trailFire', 0)) {
        t.trailT -= dt;
        if (t.trailT <= 0) {
          t.trailT = TRAIL.interval;
          this.dropFire(t.x, t.y, t.dmg * TRAIL.dmgMul);
        }
      }

      // 出现时长大、消失前缩小淡出
      const age = t.maxLife - t.life;
      const k = Math.min(1, age / 0.25) * Math.min(1, t.life / 0.35);
      const grow = 0.4 + 0.6 * k;
      const fsc = ((t.radius * 2.5) / FUNNEL_TOP_W) * grow;            // 漏斗缩放
      const sway = Math.sin(this.time * 5 + t.seed) * 4;                // 左右摆动
      const swap = 0.5 + 0.5 * Math.sin(this.time * 16 + t.seed);       // 两层交替 → 旋转感
      const squeeze = 1 + Math.sin(this.time * 9 + t.seed) * 0.05;
      const by = t.y + t.radius * 0.35;
      t.body.setPosition(t.x + sway, by).setScale(fsc * squeeze, fsc).setAlpha(k * (0.45 + 0.5 * swap));
      t.body2.setPosition(t.x + sway, by).setScale(fsc / squeeze, fsc).setAlpha(k * (0.45 + 0.5 * (1 - swap)));
      t.base.setPosition(t.x, by).setScale(((t.radius / BLADE_TEX_RADIUS) * 0.9 * grow), ((t.radius / BLADE_TEX_RADIUS) * 0.4 * grow))
        .setAlpha(0.7 * k);
      t.base.setFlipX(Math.sin(this.time * 20 + t.seed) > 0);
      t.halo.setPosition(t.x, by - t.radius * 0.6).setScale((t.radius * 3) / 128).setAlpha(0.25 * k);
      // 风痕：在漏斗高度范围内随机冒出，往上飘
      if (Math.random() < 0.7) {
        const h = Math.random();
        const halfW = (t.radius * 1.25) * (0.25 + 0.75 * h) * grow;
        t.dust.emitParticleAt(t.x + sway + (Math.random() - 0.5) * 2 * halfW, by - h * 144 * fsc * 0.85, 1);
      }

      // 吸引（Lv5）：外圈的敌人往中心拉
      if (t.pull > 0) {
        for (const e of grid.queryCircle(t.x, t.y, t.radius * 2.6, near)) {
          if (e.dead || e.airborne > 0) continue;
          const dx = t.x - e.x;
          const dy = t.y - e.y;
          const dist = Math.hypot(dx, dy) || 1;
          e.x += (dx / dist) * t.pull * dt;
          e.y += (dy / dist) * t.pull * dt;
        }
      }

      // 命中：伤害 + 击飞
      for (const e of grid.queryCircle(t.x, t.y, t.radius, near)) {
        if (e.dead || this.time < e.tornadoNext) continue;
        e.tornadoNext = this.time + d.hitInterval;
        this.hit(e, t.dmg, t.x, t.y, 0);
        if (!e.dead) combat.status.knockup(e, d.airTime, t.dmg * d.landMul);
      }

      if (t.life <= 0) this.release(t);
    });
    if (this.fires) this.updateFires(dt);
  }

  // ---- 火焰地面（火焰旋风专属） ----
  dropFire(x, y, dmg) {
    if (!this.fires) {
      const scene = this.ctx.scene;
      this.fires = new Pool(() => scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow - 1).setBlendMode(ADD), 40);
      this.flames = this.ctx.combat.emitter('ember', ELEMENTS.fire.color, { speed: 50, life: 600, scale: 0.8 });
    }
    const f = this.fires.obtain();
    if (!f) return;
    f.setPosition(x, y).setTint(ELEMENTS.fire.color).setScale((TRAIL.radius * 2.6) / 128).setAlpha(0.55);
    f.life = TRAIL.life;
    f.tickT = 0;
    f.dmg = dmg;
  }

  updateFires(dt) {
    const near = this._near;
    this.fires.forEachActive((f) => {
      f.life -= dt;
      f.tickT -= dt;
      f.setAlpha(0.55 * Math.min(1, f.life / 0.5) * (0.85 + Math.random() * 0.15));
      if (Math.random() < 0.25) this.flames.emitParticleAt(f.x + (Math.random() - 0.5) * TRAIL.radius, f.y, 1);
      if (f.tickT <= 0) {
        f.tickT = TRAIL.tick;
        for (const e of this.ctx.grid.queryCircle(f.x, f.y, TRAIL.radius, near)) {
          if (!e.dead) this.hit(e, f.dmg, f.x, f.y, 0, { small: true });
        }
      }
      if (f.life <= 0) this.fires.release(f);
    });
  }

  // 被融合消耗时清理画面上的残留对象
  destroy() {
    this.pool.forEachActive((t) => this.release(t));
    if (this.fires) this.fires.releaseAll();
  }
}
