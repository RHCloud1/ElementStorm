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
import { Sound } from '../systems/sound.js';
import { rand, fxRand } from '../core/rng.js';
import { inView } from '../core/view.js';
import { timeToContact } from '../core/math.js';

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
    const a = angle + (fxRand() * 2 - 1) * half * 0.85;
    const sp = (L / PUFF_LIFE) * (0.75 + fxRand() * 0.3);
    p.vx = Math.cos(a) * sp;
    p.vy = Math.sin(a) * sp;
    p.life = PUFF_LIFE;
    p.size = (0.18 + fxRand() * 0.1) * sizeMul;
    p.grow = 0.85 * sizeMul;
    p.setPosition(ox, oy).setRotation(fxRand() * 6.28).setAlpha(0.9).setScale(p.size);
  }

  update(dt, pal, opacity = 1) {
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
        .setAlpha(0.85 * opacity * (1 - k * k));
    });
  }

  clear() {
    this.pool.forEachActive((p) => this.pool.release(p));
  }
}

const NEAR_BACK = 4; // 贴身段允许落后主角中心的像素（怪叠在主角身上时会来回晃一点）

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
    return this.stats.length * this.area * this.mod('lengthMul', 1);
  }

  get half() {
    return this.stats.half * this.mod('angleMul', 1);
  }

  // 挑方向：试 AIM_DIRS 个方向，扇形里敌人最多的那个；没有敌人就朝移动方向
  aim() {
    const { player, grid } = this.ctx;
    const L = this.length;
    const near = grid.queryCircle(player.x, player.y, L, this._near).filter((e) => !e.dead && inView(player, e)); // 只朝看得见的怪喷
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
    Sound.hold('flame', twin ? 0.9 : 0.72);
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
      // 双向喷射的第二股火流也由 ElementArt 绘制。
      for (let k = 0; k < 3; k++) this.puffs.spawn(ox2, oy2, a2, L, half);
    }
    if (fxRand() < 0.6) {
      const a = this.angle + (fxRand() * 2 - 1) * half;
      const r = (0.3 + fxRand() * 0.7) * L;
      this.sparks.emitParticleAt(ox + Math.cos(a) * r, oy + Math.sin(a) * r, 1);
    }
    this.updatePuffs(dt);
    if (this.mod('coneTrail', false)) this.updateConeTrail(dt, ox, oy, L, half);
    if (this.mod('emberEvery', 0) > 0) this.updateEmber(dt);

    this.tickT -= dt;
    if (this.tickT > 0) return;
    this.tickT = s.tick * player.stats.cooldownMul * this.mod('tickMul', 1);
    const dmg = s.damage * player.stats.damageMul;
    this.newCast();
    const once = twin ? new Set() : null;
    this.hitCone(ox, oy, this.angle, L, half, dmg, once);
    if (this.hasElement('ice')) blockCone(this.ctx.scene, ox, oy, this.angle, L, half); // 冰：冰火喷射挡子弹
    if (twin) this.hitCone(ox2, oy2, a2, L, half, dmg, once);
  }

  /**
   * 扇形命中（T-100）。喷口画在身前 14 像素、偏上 8 像素，站在主角和喷口之间的怪落在扇形背后，以前一直打不到：
   * 补一段「主角中心 → 喷口」的判定，怪的身体碰到这一段、并且不在主角背后就算命中。远端、两侧、正后方的范围都不变。
   * once：双向喷射时两股火共用，补的这一段同一只怪每跳只算一次。
   */
  hitCone(ox, oy, angle, L, half, dmg, once = null) {
    const { player } = this.ctx;
    const mx = ox - player.x, my = oy - player.y, m2 = mx * mx + my * my || 1;
    const ca = Math.cos(angle), sa = Math.sin(angle);
    for (const e of this.ctx.grid.queryCircle(ox, oy, L + 20, this._near)) {
      if (e.dead) continue;
      const dist = Math.hypot(e.x - ox, e.y - oy);
      if (dist > L + e.radius * 0.5) continue;
      const slack = Math.atan2(e.radius, Math.max(dist, 1)); // 体型大的敌人擦边也算
      if (Math.abs(angDiff(Math.atan2(e.y - oy, e.x - ox), angle)) > half + slack) {
        const ex = e.x - player.x, ey = e.y - player.y;
        if (ex * ca + ey * sa < -NEAR_BACK) continue; // 背后
        const k = Math.max(0, Math.min(1, (ex * mx + ey * my) / m2));
        if (Math.hypot(ex - mx * k, ey - my * k) > e.radius) continue;
        if (once && once.has(e.serial)) continue; // 这一跳已经被另一股打过
      }
      if (once) once.add(e.serial);
      if (this.fused === 'ice' && e.burnTime > 0) this.ctx.scene.elementArt.trio.add({steam:true, x:e.x, y:e.y});
      this.hit(e, dmg * this.heat(e), ox, oy, 0, { small: true });
    }
  }

  /**
   * 火专精「焚潮」（ES-SPEC-01）：同一目标连续受火 heatStart 秒后，每 heatStep 秒本技能伤害 +heatAdd，最多 heatMax 层；
   * 断火逐层降温（每 heatStep 秒掉一层）。每个敌人分别计时（按 serial），没有全屏共享满温。返回这一击的伤害倍数。
   * 表现：升温到 2 层以上的目标冒金白火星，刚到满温闪一下。
   */
  heat(e) {
    const add = this.mod('heatAdd', 0);
    if (add <= 0) return 1;
    const step = this.mod('heatStep', 0.5);
    const start = this.mod('heatStart', 1);
    const max = this.mod('heatMax', 4);
    const now = this.time;
    if (e.heatSer !== e.serial) { e.heatSer = e.serial; e.heatT = 0; e.heatLast = now; }
    const gap = now - e.heatLast;
    e.heatLast = now;
    if (gap > step * 0.8) { // 断火：按断开的时长逐层降温，连续时间回到剩余层数对应的位置
      const left = Math.max(0, this.heatStacks(e.heatT, start, step, max) - Math.floor(gap / step + 1e-6));
      e.heatT = left > 0 ? start + (left - 1) * step : 0;
    } else e.heatT += gap;
    const n = this.heatStacks(e.heatT, start, step, max);
    if (n >= 2) this.ctx.combat.burst(e.x, e.y - 4, 0xfff0c0, 1, 'ember', { speed: 60, life: 260, scale: 0.5, gravityY: -120 });
    if (n >= max && e.heatMaxed !== e.serial) {
      e.heatMaxed = e.serial;
      this.heatMaxed = (this.heatMaxed || 0) + 1; // 测试脚本读取
      this.ctx.combat.flash(e.x, e.y, 46, 0xfff2c0, 0.8, 140);
    }
    if (n < max && e.heatMaxed === e.serial) e.heatMaxed = -1;
    return 1 + add * n;
  }

  heatStacks(t, start, step, max) {
    return t < start - 1e-6 ? 0 : Math.min(max, 1 + Math.floor((t - start) / step + 1e-6));
  }

  drawCone(ox, oy, L, half) {
    this.cone.clear();
    // 融合火焰也由 ElementArt 画（外焰火色 + 内焰另一元素的颜色）
  }

  spawnPuff(ox, oy, L, half) {
    this.puffs.spawn(ox, oy, this.angle, L, half);
  }

  updatePuffs(dt) {
    this.puffs.update(dt, this.palette, this.fused || this.fusion ? .3 : .18);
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
        const a = this.angle + (rand() * 2 - 1) * half * 0.8;
        const r = L * (0.45 + rand() * 0.5);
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
      p.fire.setAlpha(0.28 * fade * (0.85 + fxRand() * 0.15));
      if (fxRand() < 0.2) {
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

  /**
   * 火守（觉醒路线 fire.defense）：留烬 → 回燃。
   * 一觉：持续喷射时每 emberEvery 秒沿当前喷射方向留下一道余烬弧（半径 = 基础射程 × emberDist，角度 2 × emberHalf），
   *       固定在地面 emberLife 秒，同时最多一道（新的盖掉旧的）；穿过弧线的敌人受一次火命中（每道弧每个目标只记一次）。
   * 二觉：第一只从外往里越线的敌人引爆整道弧（向外爆燃 + 击退），弧被消耗；越线者只吃爆燃，不再叠弧线命中。
   * 越线判定：每帧记下附近敌人到弧心的距离，上一帧在外 / 这一帧在里（或反过来）且越线点在弧的角度内 = 穿过；
   * 只看距离变化，高速敌人一帧跨过也能判到。命中记录按 e.serial，不靠对象引用。
   * @module M03
   * @feature ES-FIRE-01.a
   * @owner Claude（主要开发者，直接推 main）
   * @status REVIEW
   * @contract 每道余烬弧对每个目标只命中一次；回燃每道弧只触发一次，触发后弧消失、不保留命中记录；越线者同帧不双算
   * @depends M01/fire.defense, M04/hit
   * @verify tools/test/check-forms.mjs（fireDefense）
   * @evidence pending
   * @completed pending
   */
  updateEmber(dt) {
    const { player, grid, scene, combat } = this.ctx;
    if (!this.emberG) {
      this.emberG = scene.add.graphics().setDepth(DEPTH.shadow - 1);
      if (this.emberT === undefined) this.emberT = 0.6; // 读档恢复的冷却优先
      this.emberArc = null;
      this.emberDrops = 0;
      this.emberHits = 0;
      this.emberBlasts = 0;
    }
    const g = this.emberG;
    g.clear();
    this.emberT -= dt;
    if (this.emberT <= 0 && player.alive) {
      // 只在有敌人可烧时留弧（"持续喷射时"）
      const L = this.length;
      const any = grid.queryCircle(player.x, player.y, L, this._near).some((e) => !e.dead);
      if (any) {
        this.emberT = this.mod('emberEvery', 2.4) * player.stats.cooldownMul;
        // 实验（第三轮对照，默认关）：expEmberThreat 时余烬弧朝预计 1 秒内撞上来的敌人最多的方向，而不是喷射方向
        const aim = this.mod('expEmberThreat', 0) ? this.threatAngle(player, grid) : this.angle;
        this.emberArc = {
          x: player.x, y: player.y - 8, a: aim, half: this.mod('emberHalf', 0.873),
          r: this.stats.length * this.area * this.mod('emberDist', 0.5),
          life: this.mod('emberLife', 1.6), maxLife: this.mod('emberLife', 1.6),
          seen: new Map(), hit: new Set(),
        };
        this.emberDrops++;
      } else this.emberT = 0.2;
    }
    const arc = this.emberArc;
    if (!arc) return;
    arc.life -= dt;
    if (arc.life <= 0) {
      this.emberArc = null;
      return;
    }
    const dmg = this.stats.damage * player.stats.damageMul * this.mod('emberMul', 4);
    const blast = this.mod('emberBlast', 0);
    for (const e of grid.queryCircle(arc.x, arc.y, arc.r + 140, this._near)) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - arc.x, e.y - arc.y);
      const prev = arc.seen.get(e.serial);
      arc.seen.set(e.serial, d);
      if (prev === undefined || (prev > arc.r) === (d > arc.r)) continue;
      if (Math.abs(angDiff(Math.atan2(e.y - arc.y, e.x - arc.x), arc.a)) > arc.half + Math.atan2(e.radius, arc.r)) continue;
      const inward = prev > arc.r && d <= arc.r;
      if (blast > 0 && inward) {
        this.emberBlast(arc, dmg * blast / this.mod('emberMul', 4));
        return; // 弧被消耗
      }
      if (arc.hit.has(e.serial)) continue;
      arc.hit.add(e.serial);
      this.emberHits++;
      this.hit(e, dmg, arc.x, arc.y, 0);
    }
    // 外观（先做功能，特效以后再细化）：暗红炭痕弧 + 里面一条亮一点的火线
    const k = Math.min(1, arc.life / 0.4) * Math.min(1, (arc.maxLife - arc.life) / 0.12);
    g.lineStyle(12, 0x5a1206, 0.75 * k);
    g.beginPath();
    g.arc(arc.x, arc.y, arc.r, arc.a - arc.half, arc.a + arc.half);
    g.strokePath();
    g.lineStyle(4, this.palette.core, 0.7 * k * (0.8 + fxRand() * 0.2));
    g.beginPath();
    g.arc(arc.x, arc.y, arc.r, arc.a - arc.half, arc.a + arc.half);
    g.strokePath();
  }

  // 回燃：整道弧向外爆开（弧附近、弧外侧一圈的敌人受伤 + 往外推）
  emberBlast(arc, dmg) {
    const { grid, combat } = this.ctx;
    const band = this.mod('emberBlastBand', 110);
    const kb = this.mod('emberBlastKnock', 280);
    const done = new Set();
    for (const e of grid.queryCircle(arc.x, arc.y, arc.r + band, this._near)) {
      if (e.dead || done.has(e.serial)) continue;
      const d = Math.hypot(e.x - arc.x, e.y - arc.y);
      if (d < arc.r - 50) continue;
      if (Math.abs(angDiff(Math.atan2(e.y - arc.y, e.x - arc.x), arc.a)) > arc.half + 0.2) continue;
      done.add(e.serial);
      this.hit(e, dmg, arc.x, arc.y, kb, { blast: true }); // 弧心是留弧时主角站的地方，主角走开后不能把怪往新位置推（ES-BLAST-01）
    }
    for (let i = -1; i <= 1; i++) {
      const a = arc.a + i * arc.half * 0.7;
      combat.explosion(arc.x + Math.cos(a) * arc.r, arc.y + Math.sin(a) * arc.r, 60, 'fire');
    }
    this.emberBlasts++;
    this.emberArc = null;
  }

  // 结算战报里的形态数据（可核查的数字）
  // 实验：16 个方向里，±emberHalf 内「1 秒内会撞上来」的敌人按 1/撞上时间加权，取最大的方向；没有就用喷射方向
  threatAngle(player, grid) {
    const half = this.mod('emberHalf', 0.873);
    const w = new Array(16).fill(0);
    for (const e of grid.queryCircle(player.x, player.y, 420, this._near)) {
      if (e.dead) continue;
      const ttc = timeToContact(e, player);
      if (!(ttc < 1)) continue;
      const a = Math.atan2(e.y - player.y, e.x - player.x);
      for (let k = 0; k < 16; k++) if (Math.abs(angDiff(a, (k / 16) * Math.PI * 2)) <= half) w[k] += 1 / (0.1 + ttc);
    }
    let best = -1;
    let bw = 0;
    for (let k = 0; k < 16; k++) if (w[k] > bw) { bw = w[k]; best = k; }
    if (best < 0) return this.angle;
    this.emberThreatAims = (this.emberThreatAims || 0) + 1;
    return (best / 16) * Math.PI * 2;
  }

  formStats() {
    if (!(this.mod('emberEvery', 0) > 0)) return null;
    const s = `留烬 ${this.emberDrops || 0} 道，烧到穿越的敌人 ${this.emberHits || 0} 次`;
    return this.mod('emberBlast', 0) > 0 ? `${s}，回燃 ${this.emberBlasts || 0} 次` : s;
  }

  saveState() {
    return this.emberT !== undefined ? { emberT: this.emberT } : undefined;
  }

  loadState(st) {
    if (st && st.emberT !== undefined) this.emberT = st.emberT;
  }

  destroy() {
    if (this.emberG) this.emberG.clear();
    this.emberArc = null;
    this.cone.clear().setVisible(false);
    this.cone2.clear().setVisible(false);
    this.puffs.clear();
    if (this.ring) this.ring.forEachActive((p) => { p.fire.setVisible(false); this.ring.release(p); });
  }
}
