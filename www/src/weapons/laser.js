// 激光（主武器，光·黄色）：持续照射近处最近的敌人（单体为主），每 tick 秒结算一次；目标死了或跑出范围立刻转向下一个。
// 纯激光不穿透（光束末端停在怪身上）；融合带穿透时射穿目标、命中延长线上最近的 pierce 个敌人，光束射到屏幕外。多重施法对激光无效。
// 和元素融合后以强化激光为主（config/fusions.js 的 PAIRS），读取的 mods：
//   rangeMul 射程倍数 / beamsAdd 光束数 / pierceAdd 穿透数 / widthMul 粗细 / slowTarget 被照射目标减速比例
//   noTrait 不施加元素特性 / pushback 每次结算把目标往后推 / frozenBonus 打冻结目标的伤害倍数
//   splashRadius/splashMul/splashSlow/freezeAfter/freezeTime/freezeOnHit/frostRate 冷冻光束：被照的小怪直接冻住；精英 / Boss 累计冻结条（见 buildCold）；
//   目标周围溅射（低伤害 + 减速 + 累计寒意）
//   pullToBeam/pullWidth 光束两侧的敌人往中线吸（旧真空射线，用户觉得像光暗组合，现已不用，保留）
//   gustEvery/gustAir/gustPush/gustLand 疾风射线：定期把光束上的敌人击飞并顺光束吹远 / burnBonus 打灼烧目标增伤
// 目标选择：范围内血量最多的（用户）；融合光束射程至少 ×1.3
// 外观：beam 贴图横向拉伸，三层——超宽泛光(主色，淡) + 外层光(主色) + 白热细芯(白)，
// 命中点大光斑 + 白色小光核 + 火花，枪口光晕，光束上偶尔飘出光点，全部 ADD 叠加（发光感来自白芯 + 泛光）。
import { DEPTH } from '../config/game.js';
import { WeaponBase } from './weapon-base.js';
import { SPREADABLE } from '../systems/reactions.js';
import { WET_PRIORITY } from '../config/elements.js';

const ADD = Phaser.BlendModes.ADD;
const MAX_BEAMS = 4;
const MAX_PIERCE = 6;
const BEAM_TEX_W = 64;
const MUZZLE_Y = -14;      // 光束从玩家胸口发出
const FUSED_RANGE_MIN = 1.3; // 融合光束的最低射程倍数
const RETARGET = 0.5;        // 每隔多久看一次范围内有没有血厚得多的敌人

export class Laser extends WeaponBase {
  constructor(ctx) {
    super(ctx, 'laser');
    this.tintedAs = null;
    const scene = ctx.scene;
    this.beams = [];
    for (let i = 0; i < MAX_BEAMS; i++) {
      const bloom = scene.add.image(0, 0, 'bloom').setOrigin(0, 0.5).setDepth(DEPTH.projectile).setBlendMode(ADD).setVisible(false);
      const outer = scene.add.image(0, 0, 'beam').setOrigin(0, 0.5).setDepth(DEPTH.projectile).setBlendMode(ADD).setVisible(false);
      const inner = scene.add.image(0, 0, 'beam').setOrigin(0, 0.5).setDepth(DEPTH.projectile + 1).setBlendMode(ADD).setVisible(false);
      const impact = scene.add.image(0, 0, 'glow').setDepth(DEPTH.effect).setBlendMode(ADD).setVisible(false);
      const hot = scene.add.image(0, 0, 'glow').setDepth(DEPTH.effect + 1).setBlendMode(ADD).setVisible(false).setTint(0xffffff);
      this.beams.push({ bloom, outer, inner, impact, hot, target: null, tickT: 0, hits: [] });
    }
    this.muzzle = scene.add.image(0, 0, 'glow').setDepth(DEPTH.projectile + 2).setBlendMode(ADD).setVisible(false);
    this._near = [];
  }

  get range() {
    // 融合后的光束不管是什么元素至少 +30% 射程（用户）；闪电束自己 ×2.2
    const rm = this.fused ? Math.max(FUSED_RANGE_MIN, this.mod('rangeMul', 1)) : 1;
    return (this.stats.range ?? this.def.range) * rm * this.ctx.player.stats.areaMul; // 范围加成对所有技能生效
  }

  // 颜色随融合元素变化：变了才重新着色
  applyTint() {
    const pal = this.palette;
    if (this.tintedAs === pal) return;
    this.tintedAs = pal;
    for (const b of this.beams) {
      b.bloom.setTint(pal.color);
      b.outer.setTint(pal.color);
      b.inner.setTint(0xffffff);   // 白热芯
      b.impact.setTint(pal.color);
    }
    this.muzzle.setTint(pal.color);
    this.sparks = this.ctx.combat.emitter('spark', pal.core, { speed: 260, life: 220, scale: 0.7 });
    this.motes = this.ctx.combat.emitter('ember', pal.color, { speed: 30, life: 350, scale: 0.6 });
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
        t = this.pickTarget(range);
        this.lock(b, t);
      } else {
        // 用户：优先打范围内血厚的。定期检查，有血量多 50% 以上的敌人就换过去（避免来回切丢掉专注）
        b.retargetT = (b.retargetT || 0) - dt;
        if (b.retargetT <= 0) {
          b.retargetT = RETARGET;
          const best = this.pickTarget(range);
          if (best && best.hp > t.hp * 1.5) {
            this.lock(b, best);
            t = best;
          }
        }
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
      // 光束末端停在目标身上；融合带穿透时射穿目标一直射到屏幕外
      const len = pierce > 0 ? Math.max(dist, this.def.pierceReach) : dist;

      // 满级专注：对同一目标照射越久伤害越高（光束也越粗越亮）
      b.focusT = (b.focusT || 0) + dt;
      const ramp = s.ramp ? Math.min(this.def.rampMax, 1 + this.def.rampRate * b.focusT) : 1;

      // 结算伤害：目标 + 光束上穿透的敌人（光束不击退，数字用小号避免刷屏）
      b.tickT -= dt;
      if (b.tickT <= 0) {
        b.tickT = Math.max(0, b.tickT + tick);
        const hits = this.collectHits(b, t, px, py, ux, uy, len, pierce, w);
        for (const e of hits) this.strike(e, dmg * (e === t ? ramp : 1), px, py, ux, uy, tick);
        this.gust(b, hits, dmg, ux, uy, tick);
        this.splash(t, dmg, px, py, tick);
        if (this.mod('pathSpread', false)) this.spreadAlongPath(hits, px, py, ux, uy, len);
      }
      this.pullToBeam(px, py, ux, uy, len, dt);
      if (t.dead) {
        this.hide(b);
        continue; // 下一帧转向新目标
      }

      // 画光束
      const ang = Math.atan2(uy, ux);
      const flicker = 0.88 + Math.random() * 0.24;
      const sx = len / BEAM_TEX_W;
      const rw = w * (1 + (ramp - 1) * 0.18); // 专注越久光束越粗
      b.bloom.setVisible(true).setPosition(px, py).setRotation(ang).setScale(sx, rw * 2.4 * flicker).setAlpha(Math.min(0.55, 0.3 + (ramp - 1) * 0.08));
      b.outer.setVisible(true).setPosition(px, py).setRotation(ang).setScale(sx, rw * 1.4 * flicker).setAlpha(0.95);
      b.inner.setVisible(true).setPosition(px, py).setRotation(ang).setScale(sx, rw * 0.5).setAlpha(1);
      b.impact.setVisible(true).setPosition(t.x, t.y).setScale((78 * rw * flicker) / 128).setAlpha(0.85);
      b.hot.setVisible(true).setPosition(t.x, t.y).setScale((26 * rw * flicker) / 128).setAlpha(0.95);
      if (Math.random() < 0.5) this.sparks.emitParticleAt(t.x, t.y, 1);
      if (Math.random() < 0.35) {
        const k = Math.random() * Math.min(len, dist);
        this.motes.emitParticleAt(px + ux * k, py + uy * k, 1);
      }
    }

    this.muzzle.setVisible(any);
    if (any) this.muzzle.setPosition(px, py).setScale((58 + Math.random() * 10) / 128).setAlpha(0.9);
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

  // 冷冻光束：目标周围的敌人受到较低伤害 + 减速，并累计寒意
  splash(t, dmg, px, py, tick) {
    const r = this.mod('splashRadius', 0);
    if (r <= 0 || t.dead) return;
    const R = r * this.ctx.player.stats.areaMul;
    const mul = this.mod('splashMul', 0.3);
    const slow = this.mod('splashSlow', 0);
    for (const e of this.ctx.grid.queryCircle(t.x, t.y, R, this._near)) {
      if (e === t || e.dead) continue;
      this.hit(e, dmg * mul, t.x, t.y, this.mod('splashKnock', 0), { small: true, noTrait: !this.mod('splashTrait', false) });
      if (e.dead) continue;
      if (slow > 0) {
        e.fieldSlow = Math.max(e.fieldSlow, slow);
        e.fieldSlowT = 0.35;
      }
      this.buildCold(e, tick, false);
    }
    if (Math.random() < 0.5) this.ctx.combat.burst(t.x + (Math.random() - 0.5) * R, t.y + (Math.random() - 0.5) * R, this.palette.core, 1, 'shard', { speed: 60, life: 400, scale: 0.2 });
  }

  // 冷冻光束的冻结（用户重做方案）：
  //   被照射的目标（direct）：小怪直接冻住（照着就一直冻着）；精英 / Boss 每秒累计 frostRate 冻结条，一直减速，满了冻结，冻结结束重新累计
  //   溅射到的周围敌人：小怪累计 freezeAfter 秒寒意后短暂冻结；精英 / Boss 以一半速度累计冻结条
  buildCold(e, tick, direct) {
    const after = this.mod('freezeAfter', 0);
    if (after <= 0 || e.dead) return;
    const st = this.ctx.combat.status;
    if (e.frostMax > 0) {
      st.frostBuild(e, tick * this.mod('frostRate', 2) * (direct ? 1 : 0.5));
      return;
    }
    if (direct && this.mod('freezeOnHit', false)) {
      st.freeze(e, this.mod('freezeTime', 0.45) + tick);
      return;
    }
    if (e.frozen > 0) return;
    e.coldT = (e.coldT || 0) + tick;
    if (e.coldT >= after) {
      e.coldT = 0;
      st.freeze(e, this.mod('freezeTime', 0.45));
    }
  }

  // 真空射线（风）：光束路径两侧的敌人身上的状态（灼烧、中毒、潮湿、寒冷、感电）扩散到被击中的目标身上
  spreadAlongPath(hits, px, py, ux, uy, len) {
    const width = this.mod('pullWidth', 120) * this.ctx.player.stats.areaMul;
    const st = this.ctx.combat.status;
    const sources = this._sources || (this._sources = {});
    for (const k in sources) delete sources[k];
    const kinds = this._kinds || (this._kinds = []);
    const mx = px + ux * len * 0.5;
    const my = py + uy * len * 0.5;
    for (const e of this.ctx.grid.queryCircle(mx, my, len * 0.5 + width, this._near)) {
      if (e.dead) continue;
      const ex = e.x - px;
      const ey = e.y - py;
      const along = ex * ux + ey * uy;
      if (along < 0 || along > len || Math.abs(ex * uy - ey * ux) > width) continue;
      for (const k of st.list(e, kinds)) if (SPREADABLE.has(k) && !sources[k]) sources[k] = e; // 只扩散灼烧、中毒
    }
    for (const h of hits) {
      if (h.dead) continue;
      for (const k in sources) if (sources[k] !== h) st.copy(sources[k], h, k);
    }
  }

  // 真空射线：把光束两侧的敌人吸到光束中线上（让穿透打到更多）
  pullToBeam(px, py, ux, uy, len, dt) {
    const pull = this.mod('pullToBeam', 0);
    if (pull <= 0) return;
    const width = this.mod('pullWidth', 120) * this.ctx.player.stats.areaMul;
    const mx = px + ux * len * 0.5;
    const my = py + uy * len * 0.5;
    for (const e of this.ctx.grid.queryCircle(mx, my, len * 0.5 + width, this._near)) {
      if (e.dead) continue;
      const ex = e.x - px;
      const ey = e.y - py;
      const along = ex * ux + ey * uy;
      if (along < 0 || along > len) continue;
      const qx = ex - along * ux; // 垂直于光束的分量
      const qy = ey - along * uy;
      const off = Math.hypot(qx, qy);
      if (off < 2 || off > width) continue;
      const step = Math.min(off, pull * dt);
      e.x -= (qx / off) * step;
      e.y -= (qy / off) * step;
    }
  }

  strike(e, dmg, px, py, ux, uy, tick) {
    if (e.dead) return;
    let bonus = e.frozen > 0 ? this.mod('frozenBonus', 1) : 1;
    if (e.burnTime > 0) bonus *= this.mod('burnBonus', 1); // 灼热射线：打灼烧中的目标增伤
    this.hit(e, dmg * bonus, px, py, 0, { small: true, noTrait: this.mod('noTrait', false) });
    if (e.dead) return;
    // 冷冻光束：被照射的目标大幅减速（借用领域减速字段，status.js 每帧处理）
    const slow = this.mod('slowTarget', 0);
    if (slow > 0) {
      e.fieldSlow = Math.max(e.fieldSlow, slow);
      e.fieldSlowT = 0.35;
    }
    this.buildCold(e, tick, true);
    // 把目标往后推（目前没有融合用，保留）
    const push = this.mod('pushback', 0);
    if (push > 0) {
      e.kbX += ux * push;
      e.kbY += uy * push;
    }
  }

  // 范围内血量最多、且没被其他光束锁定的敌人（用户：优先打血厚的）；闪电束潮湿的优先（等效血量 ×3）
  pickTarget(range) {
    const { player, enemies } = this.ctx;
    let best = null;
    let bestV = -1;
    const wetFirst = this.fused === 'thunder';
    const r2 = range * range;
    for (const e of enemies.list) {
      if (e.dead || e._laserLock) continue;
      const d0 = (e.x - player.x) ** 2 + (e.y - player.y) ** 2;
      if (d0 > r2) continue;
      const v = wetFirst && e.wet > 0 ? e.hp * 3 : e.hp;
      if (v > bestV) {
        bestV = v;
        best = e;
      }
    }
    return best;
  }

  // 疾风射线（光 + 风）：每隔 gustEvery 秒，光束上被击中的敌人被卷起击飞（落地受伤）并顺着光束往外吹
  gust(b, hits, dmg, ux, uy, tick) {
    const every = this.mod('gustEvery', 0);
    if (every <= 0) return;
    b.gustT = (b.gustT ?? 0) - tick;
    if (b.gustT > 0) return;
    b.gustT = every;
    const c = this.ctx.combat;
    const push = this.mod('gustPush', 200);
    const pal = this.palette;
    for (const e of hits) {
      if (e.dead) continue;
      c.status.knockup(e, this.mod('gustAir', 0.5), dmg * this.mod('gustLand', 2));
      e.kbX += ux * push * (1 - (e.kbResist || 0));
      e.kbY += uy * push * (1 - (e.kbResist || 0));
      c.burst(e.x, e.y + e.radius * 0.4, pal.core, 4, 'spark', { speed: 160, life: 260, scale: 0.6 });
    }
    const t = hits[0];
    if (t) c.streak(this.ctx.player.x, this.ctx.player.y, t.x, t.y, pal.color);
  }

  lock(b, t) {
    if (b.target) b.target._laserLock = false;
    if (b.target !== t) b.focusT = 0; // 换目标：专注清零
    b.target = t;
    if (t) t._laserLock = true;
  }

  hide(b) {
    this.lock(b, null);
    b.bloom.setVisible(false);
    b.outer.setVisible(false);
    b.inner.setVisible(false);
    b.impact.setVisible(false);
    b.hot.setVisible(false);
  }
}
