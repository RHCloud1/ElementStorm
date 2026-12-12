// 主武器 · 暗（虚空）：向最近的敌人发射缓慢飞行的虚空球，球内的敌人每 tick 秒受伤（附带最大生命百分比），
// 周围 pullRange 内的敌人被吸向球心；Lv5 黑洞：几乎停在敌群里，消失前一直把周围的怪吸到中间（holePull），最后坍缩重创。
// 吸力 × 敌人韧性 ccMul（精英 0.5、Boss 0.3、重型怪 0.5～0.8；用户：所有控制效果都受韧性影响，越强的怪韧性越高）。
// 和激光（持续单体）不分强弱，玩法不同：慢、群体、控制、打厚血怪。
// 外观：黑色球心（普通混合，真正"吃掉"光）+ 深紫光晕 + 旋转的品红边环 + 被吸进去的紫色碎光；坍缩 = 大环向内收缩 + 闪光。
import { Pool } from '../core/pool.js';
import { DEPTH } from '../config/game.js';
import { WeaponBase } from './weapon-base.js';
import { blockCircle } from '../systems/shotblock.js';

const ADD = Phaser.BlendModes.ADD;
const RING_TEX_D = 108; // ring 贴图里环的直径
const HOLE_MIN = 200;   // 满级黑洞的落点至少离主角这么远
const PULL_SAFE = 160;  // 球离主角这么近时不吸（再远 80 像素逐渐恢复）

export class VoidOrb extends WeaponBase {
  constructor(ctx) {
    super(ctx, 'voidorb');
    this.timer = 0.4;
    this.time = 0;
    const scene = ctx.scene;
    this.pool = new Pool(() => {
      const add = (key, depth, blend) => {
        const o = scene.add.image(0, 0, key).setDepth(depth).setVisible(false);
        if (blend) o.setBlendMode(blend);
        return o;
      };
      const b = {
        halo: add('glow', DEPTH.projectile, ADD),
        core: add('glow', DEPTH.projectile + 1),          // 黑色球心（普通混合）
        ring: add('ring', DEPTH.projectile + 2, ADD),
        ring2: add('ring', DEPTH.projectile + 2, ADD),
        hits: new Map(),
      };
      b.parts = [b.halo, b.core, b.ring, b.ring2];
      return b;
    }, 10);
    this.implosions = new Pool(() => scene.add.image(0, 0, 'ring').setDepth(DEPTH.effect).setBlendMode(ADD), 6);
    this.tintedAs = null;
    this._near = [];
  }

  update(dt) {
    const { player } = this.ctx;
    this.time += dt;
    this.timer -= dt;
    if (this.timer <= 0 && player.alive) {
      if (this.fire()) this.timer = this.stats.cooldown * player.stats.cooldownMul;
      else this.timer = 0.15;
    }
    this.updateOrbs(dt);
    this.updateImplosions(dt);
  }

  nearest() {
    const { player, enemies } = this.ctx;
    const range = this.def.range * player.stats.areaMul;
    let best = null;
    let bestD = range * range;
    for (const e of enemies.list) {
      if (e.dead) continue;
      const d = (e.x - player.x) ** 2 + (e.y - player.y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  // 黑洞落点（用户 12-12：吸附有时负收益，很远把怪吸到脸上会扣血）：离主角 HOLE_MIN 以外、敌人最密集的位置
  holeSpot() {
    const { player, grid, enemies } = this.ctx;
    const list = enemies.list;
    let best = null;
    let bestN = -1;
    const tmp = [];
    for (let k = 0; k < 14 && list.length; k++) {
      const e = list[(Math.random() * list.length) | 0];
      if (e.dead) continue;
      const d = Math.hypot(e.x - player.x, e.y - player.y);
      if (d < HOLE_MIN || d > this.def.range) continue;
      const n = grid.queryCircle(e.x, e.y, 120, tmp).length;
      if (n > bestN) { bestN = n; best = e; }
    }
    return best;
  }

  fire() {
    const { player } = this.ctx;
    const count = this.stats.count + Math.min(this.def.bonusCap, player.stats.projectileBonus) + this.mod('countAdd', 0);
    // 满级黑洞：直接在远处的敌群里出现（不从主角身上慢慢飘过去，避免把怪吸到主角脸上）
    if (this.stats.blackHole) {
      const spot = this.holeSpot();
      if (!spot) return false;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        this.spawn(0, spot.x + (count > 1 ? Math.cos(a) * 90 : 0), spot.y + (count > 1 ? Math.sin(a) * 90 : 0));
      }
      return true;
    }
    const t = this.nearest();
    if (!t) return false;
    const base = Math.atan2(t.y - player.y, t.x - player.x);
    for (let i = 0; i < count; i++) this.spawn(base + (i - (count - 1) / 2) * 0.45);
    return true;
  }

  spawn(angle, atX = null, atY = null) {
    const b = this.pool.obtain();
    if (!b) return;
    const { player } = this.ctx;
    const s = this.stats;
    const pal = this.palette;
    const sp = this.def.speed * this.mod('speedMul', 1) * (this.stats.blackHole ? this.def.holeSpeed : 1); // 满级黑洞几乎停住
    b.x = atX ?? player.x;
    b.y = atY ?? player.y - 10;
    b.vx = Math.cos(angle) * sp;
    b.vy = Math.sin(angle) * sp;
    b.r = s.radius * player.stats.areaMul * this.mod('radiusMul', 1);
    b.pull = s.pull * this.mod('pullMul', 1);
    b.dmg = s.damage * player.stats.damageMul;
    b.life = s.life * this.mod('lifeMul', 1);
    b.maxLife = b.life;
    b.age = 0;
    b.hits.clear();
    // 黑洞外观（用户 12-12：暗做成黑洞，和真空射线一样的吸积盘感）：黑色球心 + 倾斜旋转的白黄吸积盘 + 外层淡黑紫光；
    // 融合后内圈用材料元素色（看得出融合了什么）
    b.halo.setTint(this.fused ? pal.color : 0x5a1c8c);
    b.core.setTint(0x000000);
    b.ring.setTint(0xffe2a0);
    b.ring2.setTint(this.fused ? (pal.accent ?? pal.color) : 0xffffff);
    for (const o of b.parts) o.setVisible(true);
    b.motes = this.ctx.combat.emitter('spark', 0xffe2a0, { speed: 40, life: 300, scale: 0.55 });
  }

  release(b) {
    for (const o of b.parts) o.setVisible(false);
    this.pool.release(b);
  }

  updateOrbs(dt) {
    const { grid } = this.ctx;
    const d = this.def;
    const near = this._near;
    this.pool.forEachActive((b) => {
      b.age += dt;
      b.life -= dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      const grow = Math.min(1, b.age / 0.25) * Math.min(1, b.life / 0.3 + 0.4);
      const r = b.r * grow;
      const pulse = 1 + Math.sin(this.time * 7 + b.maxLife) * 0.05;
      const tilt = -0.35 + Math.sin(this.time * 0.8 + b.maxLife) * 0.08;
      b.halo.setPosition(b.x, b.y).setScale((r * 3.8) / 128).setAlpha(0.45);
      b.core.setPosition(b.x, b.y).setScale((r * 1.9 * pulse) / 128).setAlpha(1);
      b.ring.setPosition(b.x, b.y).setScale((r * 3 * pulse) / RING_TEX_D, (r * 1.1 * pulse) / RING_TEX_D).setRotation(tilt).setAlpha(0.9);  // 吸积盘（压扁的白黄环）
      b.ring2.setPosition(b.x, b.y).setScale((r * 2.1) / RING_TEX_D, (r * 2.1) / RING_TEX_D).setRotation(this.time * 3).setAlpha(0.55);   // 光子环（贴着黑心的一圈亮光）
      // 被吸进去的碎光：从外圈冒出
      if (Math.random() < 0.6) {
        const a = Math.random() * Math.PI * 2;
        b.motes.emitParticleAt(b.x + Math.cos(a) * r * 1.6, b.y + Math.sin(a) * r * 1.6, 1);
      }

      // 吸引：外圈的敌人往球心拉（满级黑洞：一直吸到中间）；× 韧性；被吸的怪不造成碰撞伤害。
      // 球离主角太近（PULL_SAFE 以内）时不吸——避免把怪吸到主角脸上（用户：负收益）
      const hole = !!this.stats.blackHole;
      const pr = r * d.pullRange * (hole ? 1.15 : 1);
      const pull = hole ? Math.max(b.pull, d.holePull * this.mod('pullMul', 1)) : b.pull;
      const pd = Math.hypot(b.x - this.ctx.player.x, b.y - this.ctx.player.y);
      const safeK = Math.max(0, Math.min(1, (pd - PULL_SAFE) / 80));
      for (const e of safeK > 0 ? grid.queryCircle(b.x, b.y, pr, near) : []) {
        if (e.dead || e.airborne > 0) continue;
        const dx = b.x - e.x;
        const dy = b.y - e.y;
        const dist = Math.hypot(dx, dy) || 1;
        const step = Math.min(dist, pull * safeK * (e.ccMul ?? 1) * dt);
        e.x += (dx / dist) * step;
        e.y += (dy / dist) * step;
        if (!e.boss) e.harmlessT = Math.max(e.harmlessT || 0, 0.2);
      }
      if (this.hasElement('ice')) blockCircle(this.ctx.scene, b.x, b.y, r); // 冰（永冻奇点）：球挡子弹
      // 伤害：球内的敌人每 tick 秒一次，附带最大生命百分比
      for (const e of grid.queryCircle(b.x, b.y, r, near)) {
        if (e.dead) continue;
        const next = b.hits.get(e);
        if (next !== undefined && b.age < next) continue;
        b.hits.set(e, b.age + d.tick);
        this.hit(e, b.dmg + e.maxHp * d.pct, b.x, b.y, 0, { small: true });
      }

      if (b.life <= 0) {
        if (this.stats.collapse) this.collapse(b);
        this.release(b);
      }
    });
  }

  // 坍缩：周围敌人被吸到中心并受到 3 倍伤害（+ 最大生命百分比）
  collapse(b) {
    const { grid, combat } = this.ctx;
    const pal = this.palette;
    const R = b.r * 2.6;
    for (const e of grid.queryCircle(b.x, b.y, R, this._near)) {
      if (e.dead) continue;
      const k = 0.6 * (e.ccMul ?? 1);
      e.x += (b.x - e.x) * k;
      e.y += (b.y - e.y) * k;
      this.hit(e, b.dmg * 3 + e.maxHp * this.def.pct * 3, b.x, b.y, 0);
    }
    combat.flash(b.x, b.y, R * 2, pal.color, 0.8, 260);
    combat.burst(b.x, b.y, pal.core, 12, 'spark', { speed: 260, life: 320, scale: 0.8 });
    const ring = this.implosions.obtain();
    if (ring) {
      ring.setPosition(b.x, b.y).setTint(pal.core).setAlpha(1);
      ring.t = 0;
      ring.from = (R * 2) / RING_TEX_D;
    }
  }

  // 坍缩环：从大往小收缩（和冲击波相反，表现"向内塌缩"）
  updateImplosions(dt) {
    this.implosions.forEachActive((ring) => {
      ring.t += dt;
      const k = Math.min(1, ring.t / 0.3);
      ring.setScale(ring.from * (1 - k * 0.9)).setAlpha(1 - k * 0.6);
      if (k >= 1) this.implosions.release(ring);
    });
  }

  destroy() {
    this.pool.forEachActive((b) => this.release(b));
    this.implosions.releaseAll();
  }
}
