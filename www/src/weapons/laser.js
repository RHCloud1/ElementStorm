// 激光（主武器，光·黄色）：持续照射近处最近的敌人（单体为主），每 tick 秒结算一次；目标死了或跑出范围立刻转向下一个。
// 升级给穿透：光束射穿目标，命中光束延长线上离得最近的 pierce 个敌人。多重施法对激光无效。
// 和元素融合后以强化激光为主（config/fusions.js 的 PAIRS），读取的 mods：
//   rangeMul 射程倍数 / beamsAdd 光束数 / pierceAdd 穿透数 / widthMul 粗细 / slowTarget 被照射目标减速比例
//   noTrait 不施加元素特性 / pushback 每次结算把目标往后推（风） / frozenBonus 打冻结目标的伤害倍数
// 外观：beam 贴图横向拉伸——外层宽柔光(主色) + 内层细芯(核心色)，命中点光斑 + 火花，ADD 叠加。
import { DEPTH } from '../config/game.js';
import { WeaponBase } from './weapon-base.js';

const ADD = Phaser.BlendModes.ADD;
const MAX_BEAMS = 4;
const MAX_PIERCE = 6;
const BEAM_TEX_W = 64;
const MUZZLE_Y = -14;      // 光束从玩家胸口发出
const PIERCE_REACH = 1.25; // 穿透时光束画到 射程 × 此值

export class Laser extends WeaponBase {
  constructor(ctx) {
    super(ctx, 'laser');
    this.tintedAs = null;
    const scene = ctx.scene;
    this.beams = [];
    for (let i = 0; i < MAX_BEAMS; i++) {
      const outer = scene.add.image(0, 0, 'beam').setOrigin(0, 0.5).setDepth(DEPTH.projectile).setBlendMode(ADD).setVisible(false);
      const inner = scene.add.image(0, 0, 'beam').setOrigin(0, 0.5).setDepth(DEPTH.projectile + 1).setBlendMode(ADD).setVisible(false);
      const impact = scene.add.image(0, 0, 'glow').setDepth(DEPTH.effect).setBlendMode(ADD).setVisible(false);
      this.beams.push({ outer, inner, impact, target: null, tickT: 0, hits: [] });
    }
    this.muzzle = scene.add.image(0, 0, 'glow').setDepth(DEPTH.projectile + 2).setBlendMode(ADD).setVisible(false);
    this._near = [];
  }

  get range() {
    return this.def.range * this.mod('rangeMul', 1);
  }

  // 颜色随融合元素变化：变了才重新着色
  applyTint() {
    const pal = this.palette;
    if (this.tintedAs === pal) return;
    this.tintedAs = pal;
    for (const b of this.beams) {
      b.outer.setTint(pal.color);
      b.inner.setTint(pal.core);
      b.impact.setTint(pal.color);
    }
    this.muzzle.setTint(pal.color);
    this.sparks = this.ctx.combat.emitter('spark', pal.core, { speed: 260, life: 220, scale: 0.7 });
  }

  update(dt) {
    this.applyTint();
    const { player } = this.ctx;
    const s = this.stats;
    const ps = player.stats;
    const count = Math.min(MAX_BEAMS, 1 + this.mod('beamsAdd', 0));
    const pierce = Math.min(MAX_PIERCE, s.pierce + this.mod('pierceAdd', 0));
    const tick = this.def.tick * ps.cooldownMul;
    const dmg = s.dps * tick * ps.damageMul;
    const w = s.width * this.mod('widthMul', 1);
    const range = this.range;
    const keep2 = (range * 1.15) ** 2;
    const px = player.x;
    const py = player.y + MUZZLE_Y;
    let any = false;

    for (let i = 0; i < MAX_BEAMS; i++) {
      const b = this.beams[i];
      if (i >= count || !player.alive) {
        this.hide(b);
        continue;
      }
      let t = b.target;
      if (!t || t.dead || (t.x - px) ** 2 + (t.y - py) ** 2 > keep2) {
        this.lock(b, null);
        t = this.nearestFree(range);
        this.lock(b, t);
      }
      if (!t) {
        this.hide(b);
        continue;
      }
      any = true;

      const dx = t.x - px;
      const dy = t.y - py;
      const dist = Math.hypot(dx, dy) || 1;
      const ux = dx / dist;
      const uy = dy / dist;
      const len = pierce > 0 ? Math.max(dist, range * PIERCE_REACH) : dist;

      // 结算伤害：目标 + 光束上穿透的敌人（光束不击退，数字用小号避免刷屏）
      b.tickT -= dt;
      if (b.tickT <= 0) {
        b.tickT = Math.max(0, b.tickT + tick);
        const hits = this.collectHits(b, t, px, py, ux, uy, len, pierce, w);
        for (const e of hits) this.strike(e, dmg, px, py, ux, uy);
      }
      if (t.dead) {
        this.hide(b);
        continue; // 下一帧转向新目标
      }

      // 画光束
      const ang = Math.atan2(uy, ux);
      const flicker = 0.85 + Math.random() * 0.3;
      b.outer.setVisible(true).setPosition(px, py).setRotation(ang).setScale(len / BEAM_TEX_W, w * 1.3 * flicker).setAlpha(0.9);
      b.inner.setVisible(true).setPosition(px, py).setRotation(ang).setScale(len / BEAM_TEX_W, w * 0.4).setAlpha(1);
      b.impact.setVisible(true).setPosition(t.x, t.y).setScale((44 * w * flicker) / 128).setAlpha(0.9);
      if (Math.random() < 0.4) this.sparks.emitParticleAt(t.x, t.y, 1);
    }

    this.muzzle.setVisible(any);
    if (any) this.muzzle.setPosition(px, py).setScale((36 + Math.random() * 8) / 128);
  }

  // 本次结算要打的敌人：锁定目标 + 光束延长线上最近的 pierce 个
  collectHits(b, t, px, py, ux, uy, len, pierce, w) {
    const hits = b.hits;
    hits.length = 0;
    hits.push(t);
    if (pierce <= 0) return hits;
    const half = this.def.beamHalfWidth * w;
    const mx = px + ux * len * 0.5;
    const my = py + uy * len * 0.5;
    const cand = this.ctx.grid.queryCircle(mx, my, len * 0.5 + 40, this._near);
    // 按沿光束的距离从近到远挑（数量很小，直接选择）
    for (let k = 0; k < pierce; k++) {
      let best = null;
      let bestAlong = Infinity;
      for (const e of cand) {
        if (e.dead || hits.includes(e)) continue;
        const ex = e.x - px;
        const ey = e.y - py;
        const along = ex * ux + ey * uy;
        if (along < 0 || along > len) continue;
        const off = Math.abs(ex * uy - ey * ux);
        if (off > half + e.radius) continue;
        if (along < bestAlong) {
          bestAlong = along;
          best = e;
        }
      }
      if (!best) break;
      hits.push(best);
    }
    return hits;
  }

  strike(e, dmg, px, py, ux, uy) {
    if (e.dead) return;
    const bonus = e.frozen > 0 ? this.mod('frozenBonus', 1) : 1;
    this.hit(e, dmg * bonus, px, py, 0, { small: true, noTrait: this.mod('noTrait', false) });
    if (e.dead) return;
    // 冷冻光束：被照射的目标大幅减速（借用领域减速字段，status.js 每帧处理）
    const slow = this.mod('slowTarget', 0);
    if (slow > 0) {
      e.fieldSlow = Math.max(e.fieldSlow, slow);
      e.fieldSlowT = 0.35;
    }
    // 真空射线：把目标往后推
    const push = this.mod('pushback', 0);
    if (push > 0) {
      e.kbX += ux * push;
      e.kbY += uy * push;
    }
  }

  // 离玩家最近、且没被其他光束锁定的敌人
  nearestFree(range) {
    const { player, enemies } = this.ctx;
    let best = null;
    let bestD = range * range;
    for (const e of enemies.list) {
      if (e.dead || e._laserLock) continue;
      const d = (e.x - player.x) ** 2 + (e.y - player.y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  lock(b, t) {
    if (b.target) b.target._laserLock = false;
    b.target = t;
    if (t) t._laserLock = true;
  }

  hide(b) {
    this.lock(b, null);
    b.outer.setVisible(false);
    b.inner.setVisible(false);
    b.impact.setVisible(false);
  }
}
