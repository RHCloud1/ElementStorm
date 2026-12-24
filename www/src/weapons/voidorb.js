// 主武器 · 暗（虚空）：向最近的敌人发射缓慢飞行的虚空球，球内的敌人每 tick 秒受伤（附带最大生命百分比），
// 事件视界（半径 × horizon）内的敌人被吸向球心；Lv5 黑洞：几乎停在敌群里，消失前一直把周围的怪吸到中间（holePull），最后坍缩重创。
// 吸力 × 敌人韧性 ccMul（精英 0.5、Boss 0.3、重型怪 0.5～0.8；用户：所有控制效果都受韧性影响，越强的怪韧性越高）。
// 和激光（持续单体）不分强弱，玩法不同：慢、群体、控制、打厚血怪。
// 外观：黑色球心（普通混合，真正"吃掉"光）+ 深紫光晕 + 旋转的品红边环 + 被吸进去的紫色碎光；坍缩 = 大环向内收缩 + 闪光。
// 12-14（用户：吸附范围太大，只能吸事件视界内的怪；打到第一个怪再扩散开来；声音不好；动画参考"黑洞枪"）：
//   小球飞出去，碰到的第一只怪处展开（没碰到就在落点展开）→ 一圈向外扩散的冲击环；
//   只吸事件视界（看得见的旋涡范围 = 半径 × horizon）以内的怪，视界里的怪一边被吸一边绕着转（旋进去）；
//   外观：快速旋转的紫色螺旋旋涡（vortex 贴图两层）+ 黑色球心 + 光子环；音效：展开 hole、持续低鸣 vortex、坍缩 implode。
import { Pool } from '../core/pool.js';
import { Sound } from '../systems/sound.js';
import { DEPTH, UNDER_FOES } from '../config/game.js';
import { WeaponBase } from './weapon-base.js';
import { blockCircle } from '../systems/shotblock.js';
import { STATUS } from '../config/elements.js';
import { rand, fxRand } from '../core/rng.js';
import { inView } from '../core/view.js';

const ADD = Phaser.BlendModes.ADD;
const RING_TEX_D = 108; // ring 贴图里环的直径
const VORTEX_TEX_R = 92; // vortex 贴图（192）里旋涡的半径
const HOLE_MIN = 200;   // 落点（没碰到怪时展开的位置）至少离主角这么远
const MIN_FLY = 60;     // 小球至少飞这么远才会因为碰到怪而展开（不在主角脸上展开）
const FLY_SPEED = 520;  // 小球飞向落点的速度
const SWIRL = 1.3;      // 被吸住的怪绕着转的速度（相对吸力）
// 负责人 12-24：吸怪的范围太大（范围 + 巨大化后几乎半个屏幕），改成怪的身体碰到中间的黑洞实体才被吸；外圈照旧只受伤，
// 冰的挡弹 / 极寒奇点的吸弹范围不变。CORE = 画面上黑色实体的半径 ÷ 外圈（视界）半径，和 fx-ports.js gravity、element-art.js eclipse 画的一致
// 极寒奇点例外：吸到冰环为止（配方 mods.iceRing，也是冻人的范围）——冻在哪儿就从哪儿拖进来
const CORE = 0.35;
const BIG = 70;         // 最大的怪（首领）半径，查附近的怪时多留这么多
const SINK_MIN = 0.42;  // 极寒奇点：被吸到中心的怪画成原来的多大（只是画面，松开恢复）
const SINK_NUMS = 5;    // 吸进去的怪里最多几只飘伤害数字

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
        shade: add('glow', DEPTH.projectile),             // 视界范围压暗（普通混合的黑）
        swirl: add('vortex', UNDER_FOES, ADD),            // 旋涡（紫），画在怪的下面，不挡住外圈的怪
        swirl2: add('vortex', DEPTH.projectile + 1, ADD), // 旋涡内层（亮）
        core: add('glow', DEPTH.projectile + 2),          // 黑色球心（普通混合）
        ring: add('ring', DEPTH.projectile + 3, ADD),     // 飞行中的小球外环
        ring2: add('ring', DEPTH.projectile + 3, ADD),    // 光子环
        hits: new Map(),
      };
      b.parts = [b.halo, b.shade, b.swirl, b.swirl2, b.core, b.ring, b.ring2];
      return b;
    }, 10);
    this.implosions = new Pool(() => scene.add.image(0, 0, 'ring').setDepth(DEPTH.effect).setBlendMode(ADD), 6);
    this.tintedAs = null;
    this._near = [];
  }

  update(dt) {
    const { player } = this.ctx;
    this.time += dt;
    // 用户 12-12：暗三个太多了，给一个就行 → 场上同时只有一个黑洞，消失后再等冷却放下一个
    if (this.pool.size === 0) this.timer -= dt;
    if (this.timer <= 0 && player.alive && this.pool.size === 0) {
      if (this.fire()) this.timer = (this.mod('cdOverride', 0) || this.stats.cooldown) * player.stats.cooldownMul; // 极寒奇点：间隙 0.25 秒
      else this.timer = 0.15;
    }
    this.updateOrbs(dt);
    if (this.mod('frostHole', false)) this.updateFrostHole(dt);
    this.updateDeflect();
    this.updateImplosions(dt);
  }

  nearest() {
    const { player, enemies } = this.ctx;
    const range = this.dv('range') * this.reach;
    let best = null;
    let bestD = range * range;
    for (const e of enemies.list) {
      if (e.dead || !inView(player, e)) continue;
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
      const e = list[(rand() * list.length) | 0];
      if (e.dead) continue;
      const d = Math.hypot(e.x - player.x, e.y - player.y);
      if (d < HOLE_MIN || d > this.dv('range') || !inView(player, e)) continue;
      const n = grid.queryCircle(e.x, e.y, 120, tmp).length;
      if (n > bestN) { bestN = n; best = e; }
    }
    return best;
  }

  fire() {
    const { player } = this.ctx;
    const count = 1; // 只有一个黑洞（多重施法 / countAdd 不再加数量）
    // 用户 12-12：暗的黑洞都是先打出一颗小球，飞到一定距离再展开，展开后才有吸附效果。
    // 落点：离主角 HOLE_MIN 以外最密的敌群；找不到就朝最近的敌人方向，至少飞 HOLE_MIN
    let spot = this.mod('deflectDist', 0) > 0 ? this.deflectSpot() : this.holeSpot();
    if (!spot) {
      const t = this.nearest();
      if (!t) return false;
      const a = Math.atan2(t.y - player.y, t.x - player.x);
      const dist = Math.max(HOLE_MIN, Math.hypot(t.x - player.x, t.y - player.y));
      spot = { x: player.x + Math.cos(a) * dist, y: player.y + Math.sin(a) * dist };
    }
    this._deflecting = !!spot.deflect;
    const base = Math.atan2(spot.y - player.y, spot.x - player.x);
    const dist = Math.hypot(spot.x - player.x, spot.y - player.y);
    for (let i = 0; i < count; i++) {
      const a = base + (i - (count - 1) / 2) * 0.45;
      this.spawn(a, player.x + Math.cos(a) * dist, player.y + Math.sin(a) * dist);
    }
    return true;
  }

  /**
   * 暗守（觉醒路线 void.defense）：偏转 → 守界（设计指导 §2，框架版，正式版暂不发卡）。
   * 一觉：黑洞不追最密的敌群，而是落在威胁方向（离主角最近的敌人那边）、离主角 deflectDist 的安全距离处，飞行中不提前展开——挡在主角和怪之间。
   * 二觉：主角走得离黑洞太近（< 0.6 × deflectDist）时，黑洞沿原方向向外挪一次，重新拉开距离。
   * 仍然只有一个黑洞，绝不把远怪吸到主角身边（落点离主角 ≥ deflectDist）。
   * @module M03
   * @feature ES-VOID-01.a
   * @owner Claude（主要开发者，直接推 main）
   * @status IN_PROGRESS
   * @contract 落点离主角至少 deflectDist（× 范围加成）；每个黑洞最多外移一次
   * @depends M01/void.defense
   * @verify tools/test/check-frame.mjs（void）
   * @evidence pending
   * @completed pending
   */
  deflectSpot() {
    const t = this.nearest();
    if (!t) return null;
    const { player } = this.ctx;
    const a = Math.atan2(t.y - player.y, t.x - player.x);
    const D = this.mod('deflectDist', 230) * player.stats.areaMul;
    this.deflects = (this.deflects || 0) + 1;
    return { x: player.x + Math.cos(a) * D, y: player.y + Math.sin(a) * D, deflect: true };
  }

  updateDeflect() {
    if (!this.mod('deflectShift', 0)) return;
    const { player } = this.ctx;
    const D = this.mod('deflectDist', 230) * player.stats.areaMul;
    this.pool.forEachActive((b) => {
      if (b.flying || b.shifted) return;
      const dx = b.x - player.x;
      const dy = b.y - player.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d >= D * 0.6) return;
      b.shifted = true;
      b.x = player.x + (dx / d) * D;
      b.y = player.y + (dy / d) * D;
      this.shifts = (this.shifts || 0) + 1;
      this.ctx.combat.flash(b.x, b.y, b.r * 2, 0x9b30ff, 0.6, 200);
    });
  }

  formStats() {
    if (!(this.mod('deflectDist', 0) > 0)) return null;
    return `偏转落点 ${this.deflects || 0} 次${this.mod('deflectShift', 0) ? `，守界外移 ${this.shifts || 0} 次` : ''}`;
  }

  // 打出一颗小球飞向 (tx, ty)，到了展开成黑洞（展开后才吸 / 才造成伤害、才开始计寿命）
  spawn(angle, tx, ty) {
    const b = this.pool.obtain();
    if (!b) return;
    b.noEarlyOpen = !!this._deflecting; // 暗守：飞到安全距离的落点才展开
    b.shifted = false;
    const { player } = this.ctx;
    const s = this.stats;
    const pal = this.palette;
    const sp = this.def.speed * this.mod('speedMul', 1) * (this.stats.blackHole ? this.def.holeSpeed : 1); // 展开后的漂移速度（满级黑洞几乎停住）
    b.x = player.x;
    b.y = player.y - 10;
    b.tx = tx;
    b.ty = ty;
    b.flying = true;
    b.dirX = Math.cos(angle);
    b.dirY = Math.sin(angle);
    b.vx = b.dirX * sp * 0.4;
    b.vy = b.dirY * sp * 0.4;
    b.r = s.radius * player.stats.areaMul * this.mod('radiusMul', 1);
    if (this.mod('horizonR', 0) > 0) b.r = (this.mod('horizonR', 0) * player.stats.areaMul) / this.def.horizon; // 极寒奇点：视界半径 180
    // 吸怪的半径 ÷ 外圈半径。冰环只跟着「范围」涨一半（范围 + 巨大化全满 155 → 131；负责人 12-24：「再稍微扩大一点…但又不是太大」）
    const ring = this.mod('iceRing', 0), a = player.stats.areaMul;
    b.grip = ring > 0 ? (ring * (1 + (a - 1) / 2)) / a : CORE;
    b.pull = s.pull * this.mod('pullMul', 1);
    b.dmg = s.damage * player.stats.damageMul;
    b.life = this.mod('lifeOverride', 0) || s.life * this.mod('lifeMul', 1);
    (b.stay || (b.stay = new Map())).clear(); // 极寒奇点：敌人在视界里累计停留
    b.maxLife = b.life;
    b.age = 0;
    b.tightened = false;
    b.hits.clear();
    // 黑洞外观（用户 12-12：暗做成黑洞，和真空射线一样的吸积盘感）：黑色球心 + 倾斜旋转的白黄吸积盘 + 外层淡黑紫光；
    // 融合后内圈用材料元素色（看得出融合了什么）
    b.sx = player.x;
    b.sy = player.y - 10;
    b.halo.setTint(this.fused ? pal.color : 0x5a1c8c);
    b.shade.setTint(0x000000);
    b.swirl.setTint(this.fused ? pal.color : 0x9b4dff);
    b.swirl2.setTint(this.fused ? (pal.accent ?? pal.color) : 0xe0c4ff);
    b.core.setTint(0x000000);
    b.ring.setTint(0xe0c4ff);
    b.ring2.setTint(this.fused ? (pal.accent ?? pal.color) : 0xffffff);
    for (const o of b.parts) o.setVisible(true);
    b.shade.setVisible(false);
    b.swirl.setVisible(false);
    b.swirl2.setVisible(false);
    // ES-VFX-23 · 暗与暗冰的碎光落在尾流，避免亮点遮住弹芯。其余融合保留原色。
    const frost = this.mod('frostHole', false);
    b.trail = (!this.fused || frost) ? b.r * 0.36 : 0;
    b.motes = this.ctx.combat.emitter('spark', frost ? 0x72c5ff : this.fused ? 0xffe2a0 : 0xc776ff, { speed: 40, life: 300, scale: b.trail ? 0.34 : 0.55 });
  }

  release(b) {
    for (const o of b.parts) o.setVisible(false);
    this.pool.release(b);
  }

  // 怪的身体碰到黑洞实体（极寒奇点 = 冰环）了没有；h = 外圈半径
  touches(b, e, h) { return Math.hypot(e.x - b.x, e.y - b.y) <= h * b.grip + e.radius; }

  // 小球展开成黑洞：一圈向外扩散的冲击环 + 闪光 + 展开音效（从这里开始吸 / 伤害 / 计寿命）
  open(b) {
    const { combat } = this.ctx;
    b.flying = false;
    b.age = 0;
    b.swirl.setVisible(true);
    b.swirl2.setVisible(true);
    b.shade.setVisible(true);
    b.ring.setVisible(false);
    if (this.mod('frostHole', false)) for (const o of b.parts) o.setVisible(false); // 极寒奇点由 ElementArt（fx-ports darkIce）整体绘制
    const h = b.r * this.def.horizon;
    const frost = this.mod('frostHole', false);
    combat.flash(b.x, b.y, h * 2.4, frost ? 0x4a7cff : 0x7a3cff, 0.7, 240);
    combat.shockwave(b.x, b.y, frost ? h * b.grip * 1.1 : h * 1.25, frost ? 0x9fe9ff : this.fused ? this.palette.color : 0xb57aff);
    combat.burst(b.x, b.y, 0xe0c4ff, 10, 'spark', { speed: 300, life: 260, scale: 0.7 });
    Sound.play('hole');
    this.opened = (this.opened || 0) + 1; // 测试脚本读取
  }

  updateOrbs(dt) {
    const { grid, enemies } = this.ctx;
    const d = this.def;
    const near = this._near;
    this.pool.forEachActive((b) => {
      // 飞行中：小球快速飞向落点（不吸、不伤害、不计寿命）；飞出 MIN_FLY 后碰到的第一只怪处展开
      if (b.flying) {
        const dx = b.tx - b.x;
        const dy = b.ty - b.y;
        const dd = Math.hypot(dx, dy);
        const step = FLY_SPEED * dt;
        if (dd <= step) {
          b.x = b.tx;
          b.y = b.ty;
          this.open(b);
        } else {
          b.x += (dx / dd) * step;
          b.y += (dy / dd) * step;
          const rs0 = b.r * 0.32;
          if (!b.noEarlyOpen && Math.hypot(b.x - b.sx, b.y - b.sy) >= MIN_FLY) {
            for (const e of grid.queryCircle(b.x, b.y, rs0 + 30, near)) {
              if (e.dead || Math.hypot(e.x - b.x, e.y - b.y) > rs0 + e.radius) continue;
              this.open(b);
              break;
            }
          }
        }
        if (b.flying) {
          const rs = b.r * 0.32;
          b.halo.setPosition(b.x, b.y).setScale((rs * 4) / 128).setAlpha(0.6);
          b.core.setPosition(b.x, b.y).setScale((rs * 2) / 128).setAlpha(1);
          b.ring.setPosition(b.x, b.y).setScale((rs * 2.4) / RING_TEX_D).setRotation(this.time * 6).setAlpha(0.9);
          b.ring2.setPosition(b.x, b.y).setScale((rs * 1.7) / RING_TEX_D).setAlpha(0.6);
          if (fxRand() < 0.7) b.motes.emitParticleAt(b.x - b.dirX * b.trail, b.y - b.dirY * b.trail, 1);
          return;
        }
      }
      b.age += dt;
      b.life -= dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      // 展开：0.3 秒从小球扩散到完整大小（先冲过头一点再回来）；快结束时缩小
      const a = Math.min(1, b.age / 0.3);
      const pop = a < 1 ? a * (1 + 0.25 * Math.sin(a * Math.PI)) : 1;
      const grow = Math.max(0.32, pop) * Math.min(1, b.life / 0.3 + 0.4);
      const r = b.r * grow;
      const h = r * d.horizon;             // 事件视界（旋涡的外缘）
      const pulse = 1 + Math.sin(this.time * 7 + b.maxLife) * 0.05;
      Sound.hold('vortex', 1);
      b.halo.setPosition(b.x, b.y).setScale((h * 2.6) / 128).setAlpha(0.4);
      b.shade.setPosition(b.x, b.y).setScale((h * 2.3) / 128).setAlpha(0.55);
      b.swirl.setPosition(b.x, b.y).setScale(h / VORTEX_TEX_R).setRotation(-this.time * 5.5).setAlpha(0.95);
      b.swirl2.setPosition(b.x, b.y).setScale((h * 0.72) / VORTEX_TEX_R).setRotation(-this.time * 8.5 + 1).setAlpha(0.75);
      b.core.setPosition(b.x, b.y).setScale((r * 1.25 * pulse) / 128).setAlpha(1);
      b.ring2.setPosition(b.x, b.y).setScale((r * 0.95) / RING_TEX_D).setRotation(this.time * 3).setAlpha(0.6);   // 光子环（贴着黑心的一圈亮光）
      // 被吸进去的碎光：从视界边缘冒出
      if (fxRand() < 0.6) {
        const ang = fxRand() * Math.PI * 2;
        b.motes.emitParticleAt(b.x + Math.cos(ang) * h, b.y + Math.sin(ang) * h, 1);
      }

      // 吸引：身体碰到黑洞实体的怪（touches），一边往中心拉一边绕着转（旋进去）；× 韧性；被吸的怪不造成碰撞伤害。
      const hole = !!this.stats.blackHole;
      const pull0 = hole ? Math.max(b.pull, d.holePull * this.mod('pullMul', 1)) : b.pull;
      const voidMul = this.ctx.combat.traits.voidMul; // 暗研修特性（T-046）：只加快普通小怪的牵引
      const frost = !!this.mod('frostHole', false);
      let sunk = 0;
      for (const e of grid.queryCircle(b.x, b.y, Math.max(h, h * b.grip + BIG), near)) {
        if (e.dead || e.airborne > 0 || !this.touches(b, e, h)) continue;
        const pull = e.elite || e.boss || e.def.flying ? pull0 : pull0 * voidMul; // 飞行怪（蝙蝠）只吃基础吸力（T-062）
        const dx = b.x - e.x;
        const dy = b.y - e.y;
        const dist = Math.hypot(dx, dy) || 1;
        const cc = e.ccMul ?? 1;
        // 暗专精「坍缩」（ES-SPEC-01）：内圈（视界一半以内）吸力 ×innerPullMul
        const inner = dist < h * 0.5 ? this.mod('innerPullMul', 1) : 1;
        const step = Math.min(dist, pull * inner * cc * dt);
        e.x += (dx / dist) * step;
        e.y += (dy / dist) * step;
        if (dist > r * 0.3) { // 绕着转（离心越近转得越快，看起来是被卷进去）
          const sw = Math.min(dist * 0.5, pull * SWIRL * cc * dt * Math.min(2, h / dist));
          e.x += (-dy / dist) * sw;
          e.y += (dx / dist) * sw;
        }
        e.kbX *= 0.5;
        e.kbY *= 0.5;
        // 满级黑洞：吸到中心附近的怪被完全吸住（锁在中心一圈里，直到黑洞消失；Boss 除外，受韧性）
        if (hole && !e.boss && dist < r * 0.7) {
          e.kbX = 0;
          e.kbY = 0;
          const k = Math.min(1, cc * 6 * dt);
          e.x += (b.x - e.x) * k * 0.5;
          e.y += (b.y - e.y) * k * 0.5;
        }
        if (!e.boss) e.harmlessT = Math.max(e.harmlessT || 0, 0.2);
        // 极寒奇点：越往里拖画得越小，像被吞进去（精英 / 首领不缩，看得见）
        if (frost && !e.boss && !e.elite) {
          const in0 = h * CORE * 0.3, to = h * b.grip + e.radius;
          const k = SINK_MIN + (1 - SINK_MIN) * Math.min(1, Math.max(0, (Math.hypot(e.x - b.x, e.y - b.y) - in0) / (to - in0)));
          if (k < 0.72) sunk++;
          enemies.sinkInto(e, k, k < 0.72 && sunk > SINK_NUMS);
        }
      }
      if (this.hasElement('ice') && !this.mod('frostHole', false)) blockCircle(this.ctx.scene, b.x, b.y, h); // 冰（永冻奇点）：旋涡挡子弹（极寒奇点改为大范围吸弹）
      // 伤害：视界内的敌人每 tick 秒一次，附带最大生命百分比
      for (const e of grid.queryCircle(b.x, b.y, h, near)) {
        if (e.dead) continue;
        const next = b.hits.get(e);
        if (next !== undefined && b.age < next) continue;
        b.hits.set(e, b.age + this.dv('tick'));
        this.bite(b, e, h, 1, true);
        this.ticks = (this.ticks || 0) + 1; // 测试读取
      }

      // 暗专精「坍缩」：消失前 tightenAt 秒把视界里的敌人再收拢一次（不额外叠生命比例伤害，Boss 除外，× 韧性）
      const at = this.mod('tightenAt', 0);
      if (at > 0 && !b.tightened && b.life <= at) {
        b.tightened = true;
        this.tighten(b, h);
      }
      if (b.life <= 0) {
        if (this.mod('frostHole', false)) this.shatter(b, h);
        if (this.stats.collapse) this.collapse(b);
        this.release(b);
      }
    });
  }

  /**
   * 暗冰 · 极寒奇点（Codex 首批融合试映 docs/art/fusion-review-01.md T-009，首测值在 config/fusions.js）：
   *   - 黑洞存在期间（展开后、坍缩前）吸走半径 absorbR 内敌方可拦截的飞行道具：立刻取消碰撞并回收，记一条弯曲冰蓝拖尾（frostTrails，ElementArt 画）
   *   - 冰环（视界 × iceRing）以内：怪被拖进黑洞，累计停留 freezeStay 秒冻结到这一轮结束（普通怪；精英 / 首领走冻结条，沿用暗系首领抗性，不会永久冻结）；
   *     冰环以外只受伤、减速。负责人 12-24：以前整个视界都冻、却只吸碰到黑球的，冻在外圈的怪堵成一圈墙，还一直往外推
   *   - 坍缩时碎冰：冻住的怪解冻，留在原地（不再往外弹），记碎冰位置（frostShards）
   * @module M03
   * @feature ES-FUSE-09
   * @owner Claude（主要开发者，直接推 main；设计 Codex）
   * @status REVIEW
   * @contract 只在黑洞展开期间吸弹（飞行中 / 间隙不吸）；每发子弹只被吸一次；多个黑洞不会重复计数；没有全屏免伤
   * @depends M05/behaviors.shots bosses.shots, M04/status.freeze
   * @verify tools/test/check-water.mjs（darkIce）
   * @evidence pending
   * @completed pending
   */
  updateFrostHole(dt) {
    const scene = this.ctx.scene;
    const R = this.mod('absorbR', 390) * this.ctx.player.stats.areaMul;
    const stay = this.mod('freezeStay', 1.1);
    const trails = this.frostTrails || (this.frostTrails = []);
    for (let i = trails.length - 1; i >= 0; i--) if (this.time - trails[i].at > 0.5) trails.splice(i, 1);
    if (this.frostShards) this.frostShards = this.frostShards.filter((s) => this.time - s.at < 1.6);
    this.pool.forEachActive((b) => {
      if (b.flying || b.life <= 0) return;
      // 吸弹
      for (const list of [scene.behaviors?.shots, scene.bosses?.shots]) {
        if (!list) continue;
        for (const s of list) {
          if (!(s.life > 0) || (s.x - b.x) ** 2 + (s.y - b.y) ** 2 > R * R) continue;
          s.life = 0;
          s.glow.setVisible(false);
          s.core.setVisible(false);
          if (trails.length < 40) trails.push({ x: s.x, y: s.y, cx: b.x, cy: b.y, at: this.time, tint: s.core.tintTopLeft ?? 0xffffff });
          this.absorbedShots = (this.absorbedShots || 0) + 1; // 测试脚本读取（别用 absorbed：WeaponManager 用它存被吸收的技能）
          scene.shotsBlocked = (scene.shotsBlocked || 0) + 1;
        }
      }
      // 冰环里累计停留冻结
      const h = b.r * this.def.horizon;
      for (const e of this.ctx.grid.queryCircle(b.x, b.y, Math.max(h, h * b.grip + BIG), this._near)) {
        if (e.dead || !this.touches(b, e, h)) continue;
        const t = (b.stay.get(e.serial) || 0) + dt;
        b.stay.set(e.serial, t);
        if (t >= stay && t - dt < stay) {
          const kx = e.kbX, ky = e.kbY;
          this.ctx.combat.status.freeze(e, Math.max(0.2, b.life + 0.05));
          e.kbX = kx; // 不要冻结自带的外推
          e.kbY = ky;
          this.frostFrozen = (this.frostFrozen || 0) + 1;
        }
      }
    });
  }

  // 坍缩碎冰：这一轮冻住的怪解冻（冰壳一起收掉），留在原地等下一个黑洞，不往外弹
  shatter(b, h) {
    const { grid, combat } = this.ctx;
    const shards = this.frostShards || (this.frostShards = []);
    for (const e of grid.queryCircle(b.x, b.y, h * 1.02, this._near)) {
      if (e.dead || !(e.frozen > 0) || !b.stay.has(e.serial)) continue;
      combat.status.clearChill(e);
      if (shards.length < 40) shards.push({ x: e.x, y: e.y, at: this.time });
    }
    this.frostBursts = this.frostBursts || [];
    this.frostBursts.push({ x: b.x, y: b.y, at: this.time, r: h * b.grip });
    if (this.frostBursts.length > 4) this.frostBursts.shift();
    combat.burst(b.x, b.y, 0x9fe6ff, 14, 'shard', { speed: 260, life: 420, scale: 0.22 });
  }

  // 黑洞打一下（每跳 ×1 / 坍缩 ×3）。极寒奇点：冰环外面只受伤和减速，不冻（冻住的怪不会走，会在黑洞外面堵成一圈）；
  // 首领照旧攒冻结条；冻结自带的那一下外推（STATUS.freezePush）不要
  bite(b, e, h, mul, small) {
    const dmg = this.tickDamage(b, e) * mul;
    if (!this.mod('frostHole', false)) { this.hit(e, dmg, b.x, b.y, 0, { small }); return; }
    const outer = !e.boss && !this.touches(b, e, h);
    const kx = e.kbX, ky = e.kbY;
    this.hit(e, dmg, b.x, b.y, 0, { small, noTrait: outer && e.chill >= STATUS.chillMaxStacks - 1, noReact: outer && e.wet > 0 && !(e.burnTime > 0) });
    e.kbX = kx;
    e.kbY = ky;
  }

  tighten(b, h) {
    const { grid, combat } = this.ctx;
    const k0 = this.mod('tightenK', 0.45);
    let n = 0;
    for (const e of grid.queryCircle(b.x, b.y, Math.max(h, h * b.grip + BIG), this._near)) {
      if (e.dead || e.boss || e.airborne > 0 || !this.touches(b, e, h)) continue;
      const k = k0 * (e.ccMul ?? 1);
      e.x += (b.x - e.x) * k;
      e.y += (b.y - e.y) * k;
      e.kbX = 0;
      e.kbY = 0;
      n++;
    }
    this.tightens = (this.tightens || 0) + 1; // 测试脚本读取
    this.tightenPulled = (this.tightenPulled || 0) + n;
    // 亮边缩成细环 + 短紫闪（沿用坍缩环，从视界外缘往里收）
    combat.flash(b.x, b.y, h * 0.8, 0xb48cff, 0.55, 140);
    const ring = this.implosions.obtain();
    if (ring) {
      ring.setPosition(b.x, b.y).setTint(0xd6b8ff).setAlpha(0.9);
      ring.t = 0;
      ring.from = (h * 2) / RING_TEX_D;
    }
  }

  // 每跳伤害：基础 + 最大生命 pct。T-083 纯暗：百分比部分最多 基础 × pctCap（基础随攻击成长，公共倍率在 hit 里只算一次）
  tickDamage(b, e) {
    const extra = e.maxHp * this.def.pct;
    const cap = this.dv('pctCap');
    return b.dmg + (cap ? Math.min(extra, b.dmg * cap) : extra);
  }

  // 坍缩：视界附近的敌人被吸到中心并受到 3 倍伤害（+ 最大生命百分比）
  collapse(b) {
    const { grid, combat } = this.ctx;
    const pal = this.palette;
    const R = b.r * this.def.horizon * 1.2;
    Sound.play('implode');
    for (const e of grid.queryCircle(b.x, b.y, R, this._near)) {
      if (e.dead) continue;
      if (this.touches(b, e, b.r * this.def.horizon)) { // 只有碰到实体的才被拽进去，外圈的照样挨坍缩伤害
        const k = 0.6 * (e.ccMul ?? 1);
        e.x += (b.x - e.x) * k;
        e.y += (b.y - e.y) * k;
      }
      this.bite(b, e, b.r * this.def.horizon, 3, false); // T-083：纯暗坍缩 = 封顶后整跳 × 3（融合照旧 3 倍基础 + 3 倍百分比）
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
