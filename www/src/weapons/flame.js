// 火 · 烈焰喷射（用户 2026-12-12：技能重复率高、很多都是圈，火改成别的形状）：
// 朝敌人最密集的方向持续喷出扇形火焰（缓慢转向），每 tick 秒伤害扇形内所有敌人并叠灼烧——高频持续伤害。
// 范围比原来的烈焰领域小（只有一个扇形），所以单次伤害更高（范围越小伤害越高）。
// 外观：三层扇形火光（外层主色淡、中层主色、内层高光色，边缘随时间抖动）+ 从手边喷出的火团（由白黄变红、变大、淡出）
// + 扇形里往上飘的火星，全部 ADD 叠加。
// 融合 mods：angleMul（扇形角度倍数）lengthMul（长度倍数）tickMul；coneTrail/trailLife/trailTick/trailMul（腐炎：喷过的地方留下燃烧毒沼）。
import { DEPTH } from '../config/game.js';
import { Pool } from '../core/pool.js';
import { ELEMENTS } from '../config/elements.js';
import { WeaponBase } from './weapon-base.js';
import { blockCone } from '../systems/shotblock.js';

const ADD = Phaser.BlendModes.ADD;
const AIM_EVERY = 0.25;   // 多久重新挑一次方向
const TURN_SPEED = 5;     // 转向速度（弧度/秒）
const AIM_DIRS = 16;      // 挑方向时试的方向数
const PUFFS = 72;
const PUFF_LIFE = 0.34;

function angDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// 三层扇形火光（外层主色淡、中层主色、内层高光色），边缘柔和起伏。灼热射线（光火）也用它画目标身后的火焰扇形。
export function drawFireCone(g, ox, oy, angle, L, half, time, pal, alphaMul = 1) {
  const layers = [
    [1.0, 1.0, pal.color, 0.1],
    [0.8, 0.7, pal.color, 0.16],
    [0.55, 0.42, pal.core, 0.24],
  ];
  const n = 22;
  for (const [lk, hk, color, alpha] of layers) {
    g.fillStyle(color, alpha * alphaMul);
    g.beginPath();
    g.moveTo(ox, oy);
    for (let i = 0; i <= n; i++) {
      const a = angle - half * hk + (2 * half * hk * i) / n;
      // 两端收窄成圆弧，不要锯齿
      const edge = Math.sin((i / n) * Math.PI);
      const wob = (0.86 + 0.14 * edge) * (1 + Math.sin(time * 9 + i * 0.6) * 0.035 + Math.sin(time * 15 + i * 1.1) * 0.02);
      const r = L * lk * wob;
      g.lineTo(ox + Math.cos(a) * r, oy + Math.sin(a) * r);
    }
    g.closePath();
    g.fillPath();
  }
}

// 喷出的火团：由白黄小团往外变大、变成主色、淡出（ADD）
export class FirePuffs {
  constructor(scene, n, depth) {
    this.pool = new Pool(() => scene.add.image(0, 0, 'glow').setDepth(depth).setBlendMode(ADD), n);
  }

  spawn(ox, oy, angle, L, half, sizeMul = 1) {
    const p = this.pool.obtain();
    if (!p) return;
    const a = angle + (Math.random() * 2 - 1) * half * 0.85;
    const sp = (L / PUFF_LIFE) * (0.75 + Math.random() * 0.3);
    p.vx = Math.cos(a) * sp;
    p.vy = Math.sin(a) * sp;
    p.life = PUFF_LIFE;
    p.size = (0.18 + Math.random() * 0.1) * sizeMul;
    p.grow = 0.85 * sizeMul;
    p.setPosition(ox, oy).setRotation(Math.random() * 6.28).setAlpha(0.9).setScale(p.size);
  }

  update(dt, pal) {
    this.pool.forEachActive((p) => {
      p.life -= dt;
      if (p.life <= 0) {
        this.pool.release(p);
        return;
      }
      const k = 1 - p.life / PUFF_LIFE;   // 0 → 1
      p.x += p.vx * dt;
      p.y += p.vy * dt - 40 * k * dt;     // 越往后越往上飘
      p.setTint(k < 0.3 ? 0xfff2c8 : k < 0.6 ? pal.core : pal.color)
        .setScale(p.size + k * p.grow)
        .setAlpha(0.85 * (1 - k * k));
    });
  }

  clear() {
    this.pool.forEachActive((p) => this.pool.release(p));
  }
}

export class Flame extends WeaponBase {
  constructor(ctx) {
    super(ctx, 'flame');
    const scene = ctx.scene;
    this.tickT = 0.1;
    this.aimT = 0;
    this.time = 0;
    this.angle = 0;
    this.want = 0;
    this.tintedAs = null;
    this.cone = scene.add.graphics().setDepth(DEPTH.shadow).setBlendMode(ADD);
    this.cone2 = scene.add.graphics().setDepth(DEPTH.shadow).setBlendMode(ADD); // 双向喷射（起始觉醒）：身后的第二道火焰
    this.puffs = new FirePuffs(scene, PUFFS, DEPTH.projectile);
    this._near = [];
  }

  applyTint() {
    const pal = this.palette;
    if (this.tintedAs === pal) return;
    this.tintedAs = pal;
    this.sparks = this.ctx.combat.emitter('ember', pal.accent ?? pal.color, { speed: 40, life: 500, scale: 0.8, gravityY: -200 });
  }

  get length() {
    return this.stats.length * this.ctx.player.stats.areaMul * this.mod('lengthMul', 1);
  }

  get half() {
    return this.stats.half * this.mod('angleMul', 1);
  }

  // 挑方向：试 AIM_DIRS 个方向，扇形里敌人最多的那个；没有敌人就朝移动方向
  aim() {
    const { player, grid } = this.ctx;
    const L = this.length;
    const near = grid.queryCircle(player.x, player.y, L, this._near);
    if (near.length === 0) {
      this.want = Math.atan2(player.facingY, player.facingX);
      return;
    }
    let best = this.want;
    let bestN = -1;
    const half = this.half;
    for (let k = 0; k < AIM_DIRS; k++) {
      const a = (k / AIM_DIRS) * Math.PI * 2;
      let n = 0;
      for (const e of near) {
        if (e.dead) continue;
        if (Math.abs(angDiff(Math.atan2(e.y - player.y, e.x - player.x), a)) <= half) n += e.elite || e.boss ? 3 : 1;
      }
      // 平局时偏向当前方向，避免来回抖
      if (n > bestN || (n === bestN && Math.abs(angDiff(a, this.angle)) < Math.abs(angDiff(best, this.angle)))) {
        bestN = n;
        best = a;
      }
    }
    this.want = best;
  }

  update(dt) {
    const { player, grid } = this.ctx;
    const s = this.stats;
    this.applyTint();
    this.time += dt;
    const on = player.alive;
    const twin = !!this.mod('twinCone', false);
    this.cone.setVisible(on);
    this.cone2.setVisible(on && twin);
    if (!on) {
      this.updatePuffs(dt);
      return;
    }
    this.aimT -= dt;
    if (this.aimT <= 0) {
      this.aimT = AIM_EVERY;
      this.aim();
    }
    const d = angDiff(this.want, this.angle);
    const step = TURN_SPEED * dt;
    this.angle += Math.abs(d) <= step ? d : Math.sign(d) * step;

    const L = this.length;
    const half = this.half;
    const ox = player.x + Math.cos(this.angle) * 14;
    const oy = player.y - 8 + Math.sin(this.angle) * 14;
    this.drawCone(ox, oy, L, half);
    // 喷出火团
    for (let k = 0; k < 4; k++) this.spawnPuff(ox, oy, L, half);
    const a2 = this.angle + Math.PI;
    const ox2 = player.x + Math.cos(a2) * 14;
    const oy2 = player.y - 8 + Math.sin(a2) * 14;
    if (twin) {
      this.cone2.clear();
      drawFireCone(this.cone2, ox2, oy2, a2, L, half, this.time + 1.7, this.palette);
      for (let k = 0; k < 3; k++) this.puffs.spawn(ox2, oy2, a2, L, half);
    }
    if (Math.random() < 0.6) {
      const a = this.angle + (Math.random() * 2 - 1) * half;
      const r = (0.3 + Math.random() * 0.7) * L;
      this.sparks.emitParticleAt(ox + Math.cos(a) * r, oy + Math.sin(a) * r, 1);
    }
    this.updatePuffs(dt);
    if (this.mod('coneTrail', false)) this.updateConeTrail(dt, ox, oy, L, half);

    if (this.mod('emberArc', false)) this.updateEmbers(dt);
    this.tickT -= dt;
    if (this.tickT > 0) return;
    this.tickT = s.tick * player.stats.cooldownMul * this.mod('tickMul', 1);
    const dmg = s.damage * player.stats.damageMul;
    this.hitCone(ox, oy, this.angle, L, half, dmg);
    if (this.hasElement('ice')) blockCone(this.ctx.scene, ox, oy, this.angle, L, half); // 冰：冰火喷射挡子弹
    if (twin) this.hitCone(ox2, oy2, a2, L, half, dmg);
  }

  /** @module M03 @feature ES-FIRE-01 @owner Codex @status REVIEW @verify check-forms
   * 固定弧线。用运动线段与圆的入点检测越线，避免高速穿过漏判。
   */
  updateEmbers(dt) {
    const { scene, player, enemies, combat } = this.ctx;
    this.emberTimer = (this.emberTimer || 0) - dt;
    if (this.emberTimer <= 0) {
      this.emberTimer = 2.4;
      this.ember = { x: player.x, y: player.y, r: this.length / 2, angle: this.angle,
        life: 1.6, tracks: new Map() };
      this.arcFx ??= scene.add.graphics().setDepth(DEPTH.enemy - 1).setBlendMode(ADD);
    }
    const a = this.ember;
    if (!a) return;
    const g = this.arcFx.clear();
    a.life -= dt;
    if (a.life <= 0) { this.ember = null; return; }
    const half = 50 * Math.PI / 180;
    for (const [width, color] of [[15, 0xb3320a], [4, 0xffaa33]]) {
      g.lineStyle(width, color, Math.min(0.9, a.life * 4)).beginPath()
        .arc(a.x, a.y, a.r, a.angle - half, a.angle + half).strokePath();
    }
    const dmg = this.stats.damage * player.stats.damageMul;
    for (const e of enemies.list) {
      if (e.dead) continue;
      const x = e.x - a.x, y = e.y - a.y;
      let p = a.tracks.get(e);
      if (!p || p.serial !== e.spawnSerial) {
        a.tracks.set(e, { x, y, serial: e.spawnSerial });
        continue;
      }
      if (p.hit) continue;
      const dx = x - p.x, dy = y - p.y;
      const dot = p.x * dx + p.y * dy, len = dx * dx + dy * dy;
      const disc = dot * dot - len * (p.x * p.x + p.y * p.y - a.r * a.r);
      p.x = x; p.y = y;
      if (!len || disc < 0) continue;
      const t = (-dot - Math.sqrt(disc)) / len;
      if (t < 0 || t > 1) continue;
      const ix = x - dx * (1 - t), iy = y - dy * (1 - t);
      if (Math.abs(angDiff(Math.atan2(iy, ix), a.angle)) > half) continue;
      p.hit = true;
      if (!this.mod('backdraft', false)) {
        this.hit(e, dmg * 3, a.x, a.y, 60);
        continue;
      }
      const bx = ix + a.x, by = iy + a.y;
      combat.explosion(bx, by, 110, 'fire');
      combat.shockwave(bx, by, 110, this.palette.core);
      for (const target of enemies.list) {
        if (target.dead || (target !== e && Math.hypot(target.x - bx, target.y - by) > 110)) continue;
        this.hit(target, dmg * 7, a.x, a.y, 190);
      }
      g.clear();
      this.ember = null;
      break;
    }
  }

  hitCone(ox, oy, angle, L, half, dmg) {
    for (const e of this.ctx.grid.queryCircle(ox, oy, L + 20, this._near)) {
      if (e.dead) continue;
      const dist = Math.hypot(e.x - ox, e.y - oy);
      if (dist > L + e.radius * 0.5) continue;
      const slack = Math.atan2(e.radius, Math.max(dist, 1)); // 体型大的敌人擦边也算
      if (Math.abs(angDiff(Math.atan2(e.y - oy, e.x - ox), angle)) > half + slack) continue;
      this.hit(e, dmg, ox, oy, 0, { small: true });
    }
  }

  drawCone(ox, oy, L, half) {
    this.cone.clear();
    drawFireCone(this.cone, ox, oy, this.angle, L, half, this.time, this.palette);
  }

  spawnPuff(ox, oy, L, half) {
    this.puffs.spawn(ox, oy, this.angle, L, half);
  }

  updatePuffs(dt) {
    this.puffs.update(dt, this.palette);
  }

  // 腐炎喷射（火毒融合）：喷过的地方不断留下燃烧的毒沼（灼烧 + 中毒），持续 trailLife 秒
  updateConeTrail(dt, ox, oy, L, half) {
    const { grid, scene, combat, player } = this.ctx;
    if (!this.ring) {
      this.ring = new Pool(() => {
        const p = scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow - 3);                 // 黑绿毒沼底（普通混合）
        p.fire = scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow - 2).setBlendMode(ADD); // 火光
        return p;
      }, 30);
      this.dropT = 0;
      this.ringFlames = combat.emitter('ember', ELEMENTS.fire.color, { speed: 30, life: 600, scale: 0.9, gravityY: -200 });
      this.ringBubbles = combat.emitter('ember', ELEMENTS.poison.core, { speed: 20, life: 800, scale: 0.6, gravityY: -25 });
    }
    this.dropT -= dt;
    if (this.dropT <= 0) {
      this.dropT = 0.22;
      const p = this.ring.obtain();
      if (p) {
        const a = this.angle + (Math.random() * 2 - 1) * half * 0.8;
        const r = L * (0.45 + Math.random() * 0.5);
        p.r = L * 0.24;
        p.life = this.mod('trailLife', 3);
        p.maxLife = p.life;
        p.tickT = 0;
        p.dmg = (this.stats.damage / this.stats.tick) * player.stats.damageMul * this.mod('trailMul', 0.5) * this.mod('trailTick', 0.5);
        const x = ox + Math.cos(a) * r;
        const y = oy + Math.sin(a) * r;
        p.setPosition(x, y).setTint(ELEMENTS.poison.dark).setScale((p.r * 2.4) / 128).setAlpha(0);
        p.fire.setPosition(x, y).setTint(ELEMENTS.fire.color).setScale((p.r * 2.2) / 128).setVisible(true).setAlpha(0);
      }
    }
    const near = this._near;
    this.ring.forEachActive((p) => {
      p.life -= dt;
      p.tickT -= dt;
      const fade = Math.min(1, p.life / 0.6) * Math.min(1, (p.maxLife - p.life) / 0.2);
      p.setAlpha(0.7 * fade);
      p.fire.setAlpha(0.28 * fade * (0.85 + Math.random() * 0.15));
      if (Math.random() < 0.2) {
        const a = Math.random() * Math.PI * 2;
        const d = Math.sqrt(Math.random()) * p.r;
        (Math.random() < 0.6 ? this.ringFlames : this.ringBubbles).emitParticleAt(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, 1);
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

  destroy() {
    this.arcFx?.destroy();
    this.ember = null;
    this.cone.clear().setVisible(false);
    this.cone2.clear().setVisible(false);
    this.puffs.clear();
    if (this.ring) this.ring.forEachActive((p) => { p.fire.setVisible(false); this.ring.release(p); });
  }
}
