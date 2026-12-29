// 光暗合成技能 · 日蚀（负责人 2026-12-29：「要不把原本的效果换给疾风射线吧 光暗融合感觉得重新设计一下」，方案说过以后「可以」）。
// 由 PAIRS 的 result 生成（激光 + 虚空被消耗），代替真空射线；吸到线上的那道射线还给了疾风射线（光 + 风）。
//   往怪堆里扔一颗黑洞，黑洞两头各射出一道亮光，像灯塔一样慢慢转着扫。暗拽住怪，光扫伤害。
//   落点：屏幕里有精英 / 首领就落在最近的那只身上，慢慢跟着它；没有就落在怪最密的地方。离主角至少 minDist，不把怪拽到主角脸上。
//   黑洞：只有身体碰到的才拽得住（weapons/black-hole.js），每 tick 秒一下；首领拽不动，照样挨打。
//   光：黑洞外面 arm 以内，每道光扫过一只怪打它一下（同一只 again 秒内不重复），两道光轮流，转一圈挨两下。
//   场上只有一个，收了以后等 cooldown 再放。和暗冰的分别：暗冰靠冻住，这个靠扫，不冻、不吸子弹、不坍缩。
/**
 * @module M03
 * @feature ES-SOL-01
 * @owner Claude（负责人直接点名）
 * @status REVIEW
 * @contract 场上最多一个；落点离主角不近于 minDist；没碰到黑洞的怪不会被挪动；一次扫过只打一下；没有随机
 * @depends config/weapons.js（eclipse）, config/fusions.js（light+void）, weapons/black-hole.js, systems/eclipse-art.js
 * @verify tools/test/check-eclipse.mjs
 * @evidence docs/art/eclipse-v1.md
 * @completed pending
 */
import { WeaponBase } from './weapon-base.js';
import { BlackHole } from './black-hole.js';
import { EclipseArt } from '../systems/eclipse-art.js';
import { Sound } from '../systems/sound.js';
import { inView } from '../core/view.js';

const BIG = 70;    // 最大的怪（首领）半径，查附近的怪时多留这么多
const TOUCH = 20;  // 怪的身体大约多大：中心离黑洞边这么近就算碰到

export class Eclipse extends WeaponBase {
  constructor(ctx) {
    super(ctx, 'eclipse');
    this.timer = 0.3;
    this.sun = null;  // 正在场上的那一个
    this.art = null;
    this.casts = 0;   // 测试脚本读取
    this._near = [];
    this.hole = new BlackHole(this, { sink: 0.6, spin: 0.5, lock: true });
  }

  get holeR() { return (this.def.hole + this.mod('holeAdd', 0)) * this.area; }
  get arm() { return (this.def.arm + this.mod('armAdd', 0)) * this.area; }

  update(dt) {
    const { player } = this.ctx;
    if (this.sun) { this.run(dt); return; }
    this.timer -= dt;
    if (this.timer > 0 || !player.alive) return;
    if (!this.cast()) this.timer = 0.15;
  }

  // 落在谁那里：最近的精英 / 首领；没有就挑周围怪最多的一只（一样多挑近的）
  pick() {
    const { player, enemies, grid } = this.ctx, range2 = (this.def.range * this.reach) ** 2, list = [];
    let vip = null, vipD = Infinity;
    for (const e of enemies.list) {
      if (e.dead || !inView(player, e, -20)) continue;
      const d = (e.x - player.x) ** 2 + (e.y - player.y) ** 2;
      if (d > range2) continue;
      if (e.elite || e.boss) { if (d < vipD) { vipD = d; vip = e; } } else list.push(e);
    }
    if (vip || !list.length) return vip;
    const step = Math.max(1, Math.ceil(list.length / this.def.tries)), R = this.arm * 0.6;
    let best = null, bestV = -Infinity;
    for (let i = 0; i < list.length; i += step) {
      const e = list[i], v = grid.queryCircle(e.x, e.y, R, this._near).length - Math.hypot(e.x - player.x, e.y - player.y) / 1000;
      if (v > bestV) { bestV = v; best = e; }
    }
    return best;
  }

  // 离主角太近就沿同一个方向往外挪
  keepOff(x, y) {
    const { player } = this.ctx, dx = x - player.x, dy = y - player.y, d = Math.hypot(dx, dy), min = this.def.minDist;
    if (d >= min) return { x, y };
    return d < 1 ? { x: player.x, y: player.y - min } : { x: player.x + (dx / d) * min, y: player.y + (dy / d) * min };
  }

  cast() {
    const t = this.pick();
    if (!t) return false;
    const { player } = this.ctx, to = this.keepOff(t.x, t.y), vip = !!(t.elite || t.boss);
    this.sun = {
      x: player.x, y: player.y - 14, tx: to.x, ty: to.y, fly: true, age: 0, life: this.def.life + this.mod('lifeAdd', 0),
      a: Math.atan2(to.y - player.y, to.x - player.x) + Math.PI / 2, // 两道光先横着张开，不先照着主角
      target: vip ? t : null, serial: t.serial, vip, tickT: 0, hit: new Map(), R: 0, arm: 0, half: 0, grow: 0,
    };
    this.casts++;
    this.newCast();
    return true;
  }

  run(dt) {
    const s = this.sun, d = this.def, { player, combat } = this.ctx;
    if (!this.art) this.art = new EclipseArt(this.ctx.scene);
    if (s.fly) {
      const dx = s.tx - s.x, dy = s.ty - s.y, left = Math.hypot(dx, dy), step = d.fly * dt;
      if (left > step) {
        s.x += (dx / left) * step;
        s.y += (dy / left) * step;
        this.art.draw(s, dt, this.holeR * 0.34);
        return;
      }
      s.x = s.tx;
      s.y = s.ty;
      s.fly = false;
      combat.flash(s.x, s.y, this.holeR * 4, 0xffe2a0, 0.8, 220);
      combat.shockwave(s.x, s.y, this.holeR * 1.6, 0xffc65a);
      Sound.play('hole');
    }
    s.age += dt;
    // 跟着那只精英 / 首领慢慢挪，但不靠近主角
    const t = s.target;
    let vx = 0, vy = 0;
    if (t && !t.dead && t.serial === s.serial) {
      const to = this.keepOff(t.x, t.y), dx = to.x - s.x, dy = to.y - s.y, left = Math.hypot(dx, dy), v = Math.min(d.follow, left / dt);
      if (left > 1) { vx = (dx / left) * v; vy = (dy / left) * v; }
      s.x += vx * dt;
      s.y += vy * dt;
    } else s.target = null;
    s.grow = Math.min(1, s.age / d.open) * Math.min(1, Math.max(0, s.life - s.age) / d.close);
    s.a += (((d.spin * Math.PI) / 180) * dt) / player.stats.cooldownMul; // 冷却缩短 = 转得快、烧得勤
    s.R = this.holeR * (0.34 + 0.66 * s.grow);
    s.arm = this.arm * s.grow;
    s.half = d.half * this.area;
    Sound.hold('vortex', 0.8);
    const reach = s.R + TOUCH;
    this.hole.core = s.R / reach;
    this.hole.cover = !s.vip;
    this.hole.at(s.x, s.y, reach, reach, vx, vy).suck(dt, d.pull);
    this.burn(s, dt, player.stats.damageMul);
    this.sweep(s, player.stats.damageMul);
    if (s.age >= s.life) this.end();
    else this.art.draw(s, dt, s.R);
  }

  // 黑洞里面和边上：每 tick 秒一下
  burn(s, dt, mul) {
    s.tickT -= dt;
    if (s.tickT > 0) return;
    s.tickT += this.def.tick * this.ctx.player.stats.cooldownMul;
    for (const e of this.ctx.grid.queryCircle(s.x, s.y, s.R + BIG, this._near)) {
      if (!e.dead && Math.hypot(e.x - s.x, e.y - s.y) <= s.R + Math.max(TOUCH, e.radius)) this.hit(e, this.def.core * mul, s.x, s.y, 0, { small: true });
    }
  }

  // 两道光：黑洞边到 arm，离中线 half 以内
  sweep(s, mul) {
    const ux = Math.cos(s.a), uy = Math.sin(s.a), dmg = (this.def.sweep + this.mod('sweepAdd', 0)) * mul;
    for (const e of this.ctx.grid.queryCircle(s.x, s.y, s.arm + BIG, this._near)) {
      if (e.dead) continue;
      const ex = e.x - s.x, ey = e.y - s.y, along = Math.abs(ex * ux + ey * uy);
      if (along < s.R || along > s.arm + e.radius || Math.abs(ex * uy - ey * ux) > s.half + e.radius) continue;
      if ((s.hit.get(e.serial) ?? -1) > s.age) continue;
      s.hit.set(e.serial, s.age + this.def.again);
      this.hit(e, dmg, s.x, s.y, 0);
      this.ctx.combat.burst(e.x, e.y, 0xffe9b0, 3, 'spark', { speed: 220, life: 220, scale: 0.7 });
    }
  }

  end() {
    const s = this.sun;
    if (!s) return;
    this.ctx.combat.flash(s.x, s.y, s.R * 3, 0xfff0c8, 0.7, 200);
    this.sun = null;
    this.timer = this.def.cooldown * this.ctx.player.stats.cooldownMul;
    if (this.art) this.art.hide();
  }

  destroy() {
    this.sun = null;
    this.timer = 0.3;
    if (this.art) this.art.hide();
  }
}
