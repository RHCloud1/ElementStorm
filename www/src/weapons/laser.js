// 激光（主武器，光·黄色）：持续照射近处最近的敌人（单体为主），每 tick 秒结算一次；目标死了或跑出范围立刻转向下一个。
// 纯激光不穿透（光束末端停在怪身上）；融合带穿透时射穿目标、命中延长线上最近的 pierce 个敌人，光束射到屏幕外。多重施法对激光无效。
// 和元素融合后以强化激光为主（config/fusions.js 的 PAIRS），读取的 mods：
//   rangeMul 射程倍数 / beamsAdd 光束数 / pierceAdd 穿透数 / widthMul 粗细 / slowTarget 被照射目标减速比例
//   noTrait 不施加元素特性 / pushback 每次结算把目标往后推 / frozenBonus 打冻结目标的伤害倍数
//   splashRadius/splashMul/splashSlow/freezeAfter/freezeTime/freezeOnHit/frostRate 冷冻光束：被照的小怪直接冻住；精英 / Boss 累计冻结条（见 buildCold）；
//   目标周围溅射（低伤害 + 减速 + 累计寒意）
//   pullToBeam/pullWidth 光束两侧的敌人往中线吸（旧真空射线，用户觉得像光暗组合，现已不用，保留）
//   gustEvery/gustAir/gustPush/gustLand 定期击飞并吹远（试过一版疾风射线，用户觉得击退减速是水的，现不用，保留）/ burnBonus 打灼烧目标增伤
//   fireCone/coneLength/coneHalf/coneMul/coneBurn/coneBurnTime 灼热射线：火从目标身上穿透出去，目标身后一片扇形火焰（同烈焰喷射），
//     扇形内敌人受伤并短暂持续灼烧
//   infuseEvery 疾风射线：每隔一段时间把"本局学过的所有元素"的效果挂到被击中的目标上（见 infuse）
// 目标选择（用户最终版）：离玩家最近的，但精英 / Boss 优先——范围内有精英或 Boss 就打最近的那只，正在打小怪时精英 / Boss 进入范围会立刻转过去；融合光束射程至少 ×1.3
// 外观：beam 贴图横向拉伸，三层——超宽泛光(主色，淡) + 外层光(主色) + 白热细芯(白)，
// 命中点大光斑 + 白色小光核 + 火花，枪口光晕，光束上偶尔飘出光点，全部 ADD 叠加（发光感来自白芯 + 泛光）。
import { Sound } from '../systems/sound.js';
import { knockFalloff, timeToContact } from '../core/math.js';
import { DEPTH } from '../config/game.js';
import { Pool } from '../core/pool.js';
import { skillLabel } from '../systems/ledger.js';
import { WeaponBase } from './weapon-base.js';
import { blockSegment, soonestThreat, shatterLight } from '../systems/shotblock.js';
import { drawFireCone, FirePuffs } from './flame.js';
import { TRAITS, ELEMENTS } from '../config/elements.js';
import { SPREADABLE } from '../systems/reactions.js';
import { WET_PRIORITY } from '../config/elements.js';
import { fxRand } from '../core/rng.js';

const ADD = Phaser.BlendModes.ADD;
const MAX_BEAMS = 4;
const MAX_PIERCE = 6;
const BEAM_TEX_W = 64;
const MUZZLE_Y = -14;      // 光束从玩家胸口发出
const FUSED_RANGE_MIN = 1.3; // 融合光束的最低射程倍数

export class Laser extends WeaponBase {
  constructor(ctx, id = 'laser') {
    super(ctx, id);
    this.tintedAs = null;
    const scene = ctx.scene;
    this.beams = [];
    for (let i = 0; i < MAX_BEAMS; i++) {
      const bloom = scene.add.image(0, 0, 'bloom').setOrigin(0, 0.5).setDepth(DEPTH.projectile).setBlendMode(ADD).setVisible(false);
      const outer = scene.add.image(0, 0, 'beam').setOrigin(0, 0.5).setDepth(DEPTH.projectile).setBlendMode(ADD).setVisible(false);
      const inner = scene.add.image(0, 0, 'beam').setOrigin(0, 0.5).setDepth(DEPTH.projectile + 1).setBlendMode(ADD).setVisible(false);
      const impact = scene.add.image(0, 0, 'glow').setDepth(DEPTH.effect).setBlendMode(ADD).setVisible(false);
      const hot = scene.add.image(0, 0, 'glow').setDepth(DEPTH.effect + 1).setBlendMode(ADD).setVisible(false).setTint(0xffffff);
      const cone = scene.add.graphics().setDepth(DEPTH.projectile - 1).setBlendMode(ADD).setVisible(false); // 灼热射线的火焰扇形
      // 极光旋刃（光风）：目标脚下两层反向旋转的风刃
      const ring1 = scene.add.image(0, 0, 'blade').setDepth(DEPTH.effect - 1).setBlendMode(ADD).setVisible(false);
      const ring2 = scene.add.image(0, 0, 'blade').setDepth(DEPTH.effect - 1).setBlendMode(ADD).setVisible(false).setFlipX(true);
      // 真空射线（黑洞配色，用户：更像黑洞，只是长条形）：光束中间一条普通混合的黑芯 + 命中点黑色球心
      const dark = id === 'vacuum' ? scene.add.image(0, 0, 'beam').setOrigin(0, 0.5).setDepth(DEPTH.projectile + 2).setTint(0x05000a).setVisible(false) : null;
      const darkHit = id === 'vacuum' ? scene.add.image(0, 0, 'glow').setDepth(DEPTH.effect + 2).setTint(0x000000).setVisible(false) : null;
      // 吸积盘感（用户：光暗的线太细，要黑洞发光的感觉——中间黑芯、贴着白黄高光、离中线远了一点黑紫）：
      // haze = 外层压暗的黑紫雾（普通混合），disk = 命中点一圈压扁旋转的白黄光盘
      const haze = id === 'vacuum' ? scene.add.image(0, 0, 'bloom').setOrigin(0, 0.5).setDepth(DEPTH.projectile - 1).setTint(0x0a0a2a).setVisible(false) : null;
      const halo = id === 'vacuum' ? scene.add.image(0, 0, 'bloom').setOrigin(0, 0.5).setDepth(DEPTH.projectile - 1).setBlendMode(ADD).setTint(0x2c2a9c).setVisible(false) : null; // 深蓝紫
      const disk = id === 'vacuum' ? scene.add.image(0, 0, 'ring').setDepth(DEPTH.effect + 1).setBlendMode(ADD).setTint(0xffe2a0).setVisible(false) : null;
      const disk2 = id === 'vacuum' ? scene.add.image(0, 0, 'ring').setDepth(DEPTH.effect + 1).setBlendMode(ADD).setTint(0xffffff).setVisible(false) : null;
      // 冷冻光束：目标周围的寒冰圈（旋转冰环 + 冷光）
      const frost = scene.add.image(0, 0, 'ring').setDepth(DEPTH.shadow + 1).setBlendMode(ADD).setVisible(false);
      const frostGlow = scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow).setBlendMode(ADD).setVisible(false);
      this.beams.push({ bloom, outer, inner, impact, hot, cone, ring1, ring2, dark, darkHit, haze, halo, disk, disk2, frost, frostGlow, target: null, tickT: 0, hits: [] });
    }
    this.time = 0;
    this.firePuffs = new FirePuffs(scene, 60, DEPTH.projectile);
    this.muzzle = scene.add.image(0, 0, 'glow').setDepth(DEPTH.projectile + 2).setBlendMode(ADD).setVisible(false);
    this._near = [];
  }

  get range() {
    // 融合后的光束不管是什么元素至少 +30% 射程（用户）；闪电束自己 ×2.2
    // 未融合时也读 rangeMul（光的觉醒"余辉"射程 +20%）；所有光束射程都不超过闪电束（用户：其他射线攻击距离不能比电远）
    const rm = this.fused ? Math.max(FUSED_RANGE_MIN, this.mod('rangeMul', 1)) : this.mod('rangeMul', 1);
    return (this.stats.range ?? this.def.range) * rm * this.ctx.player.stats.areaMul; // 范围加成对所有技能生效
  }

  // 颜色随融合元素变化：变了才重新着色
  applyTint() {
    const pal = this.palette;
    if (this.tintedAs === pal) return;
    this.tintedAs = pal;
    for (const b of this.beams) {
      const vac = this.id === 'vacuum';
      // 真空射线：暖色泛光 + 白黄外层 + 白芯（上面再盖黑芯）→ 吸积盘的发光感；外面一层黑紫雾
      // 用户 12-12 第二次：紫偏红 → 更蓝更深；白光偏多 → 保留光元素的黄；中间黑芯再粗一点；命中点不要黑洞效果（本身就是长条黑洞）
      b.bloom.setTint(vac ? 0xffd23f : pal.color);   // 光元素的黄
      b.outer.setTint(vac ? 0xffe68a : pal.color);
      b.inner.setTint(vac ? 0xfff6cf : 0xffffff);    // 白热芯（真空：偏黄的亮芯）
      b.impact.setTint(vac ? 0x2a2aa0 : pal.color);
    }
    const vac = this.id === 'vacuum';
    this.muzzle.setTint(vac ? 0xffd890 : pal.color);
    this.sparks = this.ctx.combat.emitter('spark', vac ? 0xfff0c0 : pal.core, { speed: 260, life: 220, scale: 0.7 });
    this.motes = this.ctx.combat.emitter('ember', vac ? 0xffe2a0 : pal.color, { speed: 30, life: 350, scale: 0.6 });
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
    this.time += dt;
    const fireCone = this.mod('fireCone', false);
    this.firePuffs.update(dt, this.palette);
    this.updateSpikes(dt);
    this.updatePools(dt);
    this.updateIntercept(dt);
    if (this.focusGems) for (const g of this.focusGems) g.setVisible(false);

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
      } else if (!t.elite && !t.boss) {
        // 正在打小怪：精英 / Boss 进入范围就转过去（每 0.25 秒看一次）
        b.vipT = (b.vipT || 0) - dt;
        if (b.vipT <= 0) {
          b.vipT = 0.25;
          const vip = this.pickTarget(range, true);
          if (vip) {
            this.lock(b, vip);
            t = vip;
          }
        }
      }
      if (i === 0 && this.mod('guardRange', 0) > 0) t = this.guardSwitch(b, t, dt, px, py, range);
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
      const rampMax = this.def.rampMax * this.mod('rampMaxMul', 1);
      const ramp = s.ramp ? Math.min(rampMax, 1 + this.def.rampRate * this.mod('rampRateMul', 1) * b.focusT) : 1;
      // 光专精「灼星」（ES-SPEC-01）：满专注后这一束直伤 ×focusFullMul
      const fullMul = s.ramp && ramp >= rampMax - 1e-6 ? this.mod('focusFullMul', 1) : 1;

      // 结算伤害：目标 + 光束上穿透的敌人（光束不击退，数字用小号避免刷屏）
      b.tickT -= dt;
      if (b.tickT <= 0) {
        b.tickT = Math.max(0, b.tickT + tick);
        const hits = this.interceptHold > 0 && i === 0 ? [] : this.collectHits(b, t, px, py, ux, uy, len, pierce, w); // 截光占用主光束这一下
        const gm = b.guarding ? this.mod('guardMul', 1) : 1; // 折返：转火打近敌加伤
        const vip = i === 0 && this.id === 'laser' ? this.ctx.combat.traits.lumenMul : 1; // 光研修特性（T-046）：第一道主光束直击精英 / 首领
        for (const e of hits) this.strike(e, dmg * gm * (e === t ? ramp * fullMul * (e.elite || e.boss ? vip : 1) : 1), px, py, ux, uy, tick);
        if (fullMul > 1 && hits.length) this.focusFullHits = (this.focusFullHits || 0) + 1; // 测试脚本读取
        this.gust(b, hits, dmg, ux, uy, tick);
        this.infuse(b, hits, dmg, tick);
        this.bladeRing(b, t, dmg, tick);
        this.faultLine(b, dmg, px, py, ux, uy, Math.min(len, dist + 60), tick);
        this.toxDrop(b, t, dmg, tick);
        this.rockBurst(b, t, dmg, tick, px, py);
        this.splash(t, dmg, px, py, tick);
        if (fireCone) this.coneHit(t, dmg, ux, uy, tick);
        if (this.mod('pathSpread', false)) this.spreadAlongPath(hits, px, py, ux, uy, len);
      }
      this.pullToBeam(px, py, ux, uy, len, dt);
      if (t.dead) {
        this.hide(b);
        continue; // 下一帧转向新目标
      }

      // 画光束
      const ang = Math.atan2(uy, ux);
      const flicker = 0.88 + fxRand() * 0.24;
      const sx = len / BEAM_TEX_W;
      const rw = w * (1 + (ramp - 1) * 0.18); // 专注越久光束越粗
      // 起手强化仅用于纯光显示，专注升高后收敛。rw 仍按原值参与挡弹。
      const shine = this.id === 'laser' && !this.fused && !this.fusion ? Math.max(0, 1 - (ramp - 1) / 3) : 0;
      b.bloom.setVisible(true).setPosition(px, py).setRotation(ang).setScale(sx, rw * 2.4 * flicker).setAlpha(Math.min(0.55, 0.3 + .08 * shine + (ramp - 1) * 0.08));
      // 第六轮评审：纯光白芯 2.3 → 3.25、金色中层 4.4 → 6（×1.41 / ×1.36），融合光束不变
      const pure = this.id === 'laser' && !this.fused && !this.fusion;
      b.outer.setVisible(true).setPosition(px, py).setRotation(ang).setScale(sx, rw * 1.4 * flicker * (1 + .15 * shine) * (pure ? 1.36 : 1)).setAlpha(0.95);
      b.inner.setVisible(true).setPosition(px, py).setRotation(ang).setScale(sx, rw * 0.5 * (1 + .25 * shine) * (pure ? 1.41 : 1)).setAlpha(1);
      if (this.hasElement('ice')) blockSegment(this.ctx.scene, px, py, px + ux * len, py + uy * len, this.def.beamHalfWidth * rw + 6); // 冰：光束挡子弹
      b.impact.setVisible(true).setPosition(t.x, t.y).setScale((78 * rw * flicker) / 128).setAlpha(0.85);
      b.hot.setVisible(true).setPosition(t.x, t.y).setScale((26 * rw * flicker) / 128).setAlpha(this.id === 'vacuum' ? 0 : 0.95);
      if (b.dark) {
        // 真空射线：外层黑紫雾（宽）→ 暖色泛光 → 白黄外层 → 白芯 → 正中黑芯；命中点 黑球 + 压扁旋转的白黄光盘 + 紫色外晕
        b.haze.setVisible(true).setPosition(px, py).setRotation(ang).setScale(sx, rw * 4.6).setAlpha(0.75);
        b.halo.setVisible(true).setPosition(px, py).setRotation(ang).setScale(sx, rw * 5.6).setAlpha(0.45); // 最外圈深蓝紫光
        b.bloom.setScale(sx, rw * 2.4 * flicker).setAlpha(0.42);
        b.outer.setScale(sx, rw * 1.45 * flicker).setAlpha(0.85);
        b.inner.setScale(sx, rw * 1.0).setAlpha(0.9);
        b.dark.setVisible(true).setPosition(px, py).setRotation(ang).setScale(sx, rw * 0.75).setAlpha(1); // 黑芯再粗一点
        // 命中点不做黑洞（用户：普通的暗才是黑洞，这个是长条黑洞），只留一团深蓝紫光
        b.disk.setVisible(false);
        b.disk2.setVisible(false);
        b.darkHit.setVisible(false);
        b.impact.setScale((70 * rw * flicker) / 128).setAlpha(0.6);
        // 光束边缘往命中点流的白黄光点（吸积流）
        if (fxRand() < 0.7) {
          const k = fxRand() * Math.min(len, dist);
          const side = (fxRand() < 0.5 ? -1 : 1) * this.def.beamHalfWidth * rw * (0.8 + fxRand() * 0.6);
          this.motes.emitParticleAt(px + ux * k - uy * side, py + uy * k + ux * side, 1);
        }
      }
      if (fxRand() < 0.5) this.sparks.emitParticleAt(t.x, t.y, 1);
      if (i === 0 && this.spec && s.ramp) this.drawFocusGems(px, py, ux, uy, dist, (ramp - 1) / Math.max(0.001, rampMax - 1), fullMul > 1);
      if (fireCone) this.drawFire(b, t, ang);
      if (this.mod('bladeRing', 0) > 0) this.drawRing(b, t, dt);
      if (this.mod('frostRing', false)) this.drawFrost(b, t, dt);
      if (fxRand() < 0.35) {
        const k = fxRand() * Math.min(len, dist);
        this.motes.emitParticleAt(px + ux * k, py + uy * k, 1);
      }
    }

    this.muzzle.setVisible(any);
    if (any) this.muzzle.setPosition(px, py).setScale((58 + fxRand() * 10) / 128).setAlpha(0.9);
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
    if (fxRand() < 0.5) this.ctx.combat.burst(t.x + (fxRand() - 0.5) * R, t.y + (fxRand() - 0.5) * R, this.palette.core, 1, 'shard', { speed: 60, life: 400, scale: 0.2 });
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
      const step = Math.min(off, pull * (e.ccMul ?? 1) * dt); // × 韧性
      e.x -= (qx / off) * step;
      e.y -= (qy / off) * step;
    }
  }

  strike(e, dmg, px, py, ux, uy, tick) {
    if (e.dead) return;
    let bonus = e.frozen > 0 ? this.mod('frozenBonus', 1) : 1;
    if (e.poison > 0) bonus *= 1 + e.poison * this.mod('toxPerStack', 0); // 蚀骨射线：每层中毒额外增伤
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

  // 离玩家最近、且没被其他光束锁定的敌人；精英 / Boss 优先（范围内有就挑最近的精英 / Boss）。
  // 闪电束：潮湿的敌人优先（距离按 WET_PRIORITY 缩短）。vipOnly：只找精英 / Boss
  pickTarget(range, vipOnly = false) {
    const { player, enemies } = this.ctx;
    let best = null;
    let bestD = Infinity;
    let bestVip = null;
    let bestVipD = Infinity;
    const wetFirst = this.fused === 'thunder';
    const r2 = range * range;
    for (const e of enemies.list) {
      if (e.dead || e._laserLock) continue;
      const d0 = (e.x - player.x) ** 2 + (e.y - player.y) ** 2;
      if (d0 > r2) continue;
      const d = wetFirst && e.wet > 0 ? d0 * WET_PRIORITY * WET_PRIORITY : d0;
      if (e.elite || e.boss) {
        if (d < bestVipD) { bestVipD = d; bestVip = e; }
      } else if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return bestVip || (vipOnly ? null : best);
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
      c.status.knockup(e, this.mod('gustAir', 0.5), dmg * this.mod('gustLand', 2), skillLabel(this));
      e.kbX += ux * push * (1 - (e.kbResist || 0));
      e.kbY += uy * push * (1 - (e.kbResist || 0));
      c.burst(e.x, e.y + e.radius * 0.4, pal.core, 4, 'spark', { speed: 160, life: 260, scale: 0.6 });
    }
    const t = hits[0];
    if (t) c.streak(this.ctx.player.x, this.ctx.player.y, t.x, t.y, pal.color);
  }

  // 灼热射线：火焰从目标身上穿透出去，目标身后一片扇形（起点在目标前一点，让目标自己也在火里）
  coneGeom(t, ang) {
    const L = this.mod('coneLength', 170) * this.ctx.player.stats.areaMul;
    const back = Math.min(30, t.radius + 8);
    return { ox: t.x - Math.cos(ang) * back, oy: t.y - Math.sin(ang) * back, L, half: this.mod('coneHalf', 0.45) };
  }

  coneHit(t, dmg, ux, uy, tick) {
    const ang = Math.atan2(uy, ux);
    const { ox, oy, L, half } = this.coneGeom(t, ang);
    const st = this.ctx.combat.status;
    const d = dmg * this.mod('coneMul', 0.4);
    // 只要被火烧到就短暂持续灼烧：每秒 = 扇形伤害的 coneBurn 倍（按每秒折算），持续 coneBurnTime 秒
    const burnDps = (d / Math.max(tick, 0.05)) * this.mod('coneBurn', 0.3);
    const burnT = this.mod('coneBurnTime', 1.5);
    for (const e of this.ctx.grid.queryCircle(ox, oy, L + 30, this._near)) {
      if (e.dead) continue;
      const dist = Math.hypot(e.x - ox, e.y - oy);
      if (dist > L + e.radius * 0.5) continue;
      const slack = Math.atan2(e.radius, Math.max(dist, 1));
      let da = Math.atan2(e.y - oy, e.x - ox) - ang;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      if (Math.abs(da) > half + slack) continue;
      if (e !== t) this.hit(e, d, ox, oy, 0, { small: true, noTrait: true });
      if (!e.dead) st.burn(e, burnDps, burnT);
    }
    this.coneHits = (this.coneHits || 0) + 1; // 测试脚本读取
  }

  drawFire(b, t, ang) {
    const { ox, oy, L, half } = this.coneGeom(t, ang);
    b.cone.setVisible(true).clear();
    drawFireCone(b.cone, ox, oy, ang, L, half, this.time + b.bloom.x * 0.01, this.palette, 1.6);
    for (let k = 0; k < 3; k++) this.firePuffs.spawn(t.x, t.y, ang, L, half, 1);
    if (fxRand() < 0.4) {
      const a = ang + (fxRand() * 2 - 1) * half;
      const r = (0.3 + fxRand() * 0.7) * L;
      this.motes.emitParticleAt(ox + Math.cos(a) * r, oy + Math.sin(a) * r, 1);
    }
  }

  // 疾风射线（光风，用户：效果就是附带攻击特效）：本局学过的所有元素（持有的技能、融合用掉的、融合进来的）的效果都挂给被击中的目标。
  // 光束每 0.2 秒一跳，每跳都挂会太强（寒冷 0.6 秒就冻住、土一直眩晕），所以每 infuseEvery 秒挂一次：
  //   火 灼烧叠层 / 水 潮湿 / 冰 寒冷 1 层 / 毒 中毒叠层 —— 同各元素的普通特性
  //   电 感电 + 从目标放出电弧跳到附近 2 个敌人（按普通闪电判定，可触发传导等）
  //   土 岩石伤害（infuseRock × 伤害）+ 打断突进；火 小爆炸（周围受伤）+ 灼烧
  //   风 自己（吸到光束上 + 路径扩散）
  infuse(b, hits, dmg, tick) {
    const every = this.mod('infuseEvery', 0);
    if (every <= 0) return;
    b.infuseT = (b.infuseT ?? 0) - tick;
    if (b.infuseT > 0) return;
    b.infuseT = every;
    const els = this.learnedElements();
    if (els.length === 0) return;
    const c = this.ctx.combat;
    const tr = c.traits;
    const amount = dmg * (every / tick) * 0.5; // 状态强度按这段时间伤害的一半算（灼烧 / 中毒每层 dps 由此折算）
    for (const e of hits) {
      if (e.dead) continue;
      for (const el of els) {
        if (e.dead) break;
        if (el === 'thunder') {
          c.status.shock(e);
          tr.arc(e, amount, e.x, e.y, TRAITS.thunder);
        } else if (el === 'earth') {
          // 土：岩石伤害 + 打断突进（土的特殊效果；不再眩晕，用户觉得眩晕和冻结太像）
          c.damage(e, amount * this.mod('infuseRock', 0.5), { fromX: e.x, fromY: e.y, small: true, fx: 'earth', color: '#f0d29a' });
          if (!e.dead && e.def.behavior && this.ctx.scene.behaviors) this.ctx.scene.behaviors.interrupt(e);
          c.burst(e.x, e.y, 0xc9a26b, 3, 'ember', { speed: 120, life: 300, scale: 0.6 });
        } else if (el === 'fire') {
          // 火：小爆炸（火的主要效果）——目标周围 60 内的敌人受伤 + 目标叠灼烧
          tr.applyStatus(e, 'fire', amount * 0.4, 5);
          c.explosion(e.x, e.y, 60, 'fire');
          for (const o of this.ctx.grid.queryCircle(e.x, e.y, 60, this._near2 || (this._near2 = []))) {
            if (o !== e && !o.dead) c.damage(o, amount * 0.35, { fromX: e.x, fromY: e.y, small: true, fx: 'fire', color: '#ffb38a' });
          }
        } else {
          tr.applyStatus(e, el, amount * 0.4, 5);
        }
      }
    }
    this.infuseCount = (this.infuseCount || 0) + 1; // 测试脚本读取
  }

  // 本局学过的元素：持有的技能自身元素 + 融合进来的元素 + 被融合消耗的元素（风是疾风射线自己，不重复挂）
  learnedElements() {
    const wm = this.ctx.scene.weapons;
    const set = this._learned || (this._learned = new Set());
    set.clear();
    for (const w of wm.owned.values()) {
      if (w.def.element) set.add(w.def.element);
      if (w.fused) set.add(w.fused);
    }
    for (const el of wm.consumed) set.add(el);
    set.delete('wind');
    set.delete('light');
    set.delete('void');
    const out = this._learnedArr || (this._learnedArr = []);
    out.length = 0;
    for (const el of set) out.push(el);
    return out;
  }

  /**
   * 光守（觉醒路线 light.defense）：警戒 → 折返（设计指导 §2 光的守势；§8 ES-PILOT-01 优先补光的分支）。
   * 一觉：普通敌人进入 guardRange 时，光束短暂转火打它（最多 guardTime 秒或打死为止，每 guardEvery 秒最多一次），
   *       原目标脚下留一个小光印，打完锁回原目标，专注保留 guardKeep（一半）。仍然只有一束光、不穿透。
   * 二觉：转火这段伤害 × guardMul，锁回时专注全部保留。
   * 代价：转火期间原目标没有持续照射（专注不增长）。
   * @module M03
   * @feature ES-PILOT-01.a
   * @owner Claude（主要开发者，直接推 main）
   * @status REVIEW
   * @contract 只有第一束光转火；Boss / 精英不当作"近敌"转火对象；转火结束一定尝试锁回原目标（原目标没了就正常选目标）
   * @depends M01/light.defense
   * @verify tools/test/check-ledger.mjs（lightDefense）
   * @evidence pending
   * @completed pending
   */
  guardSwitch(b, t, dt, px, py, range) {
    const { player, grid, scene } = this.ctx;
    if (!this.guardMark) this.guardMark = scene.add.image(0, 0, 'glow').setDepth(DEPTH.effect).setBlendMode(Phaser.BlendModes.ADD).setTint(0xfff2a8).setVisible(false);
    b.guardCd = (b.guardCd || 0) - dt;
    if (b.guarding) {
      b.guardT -= dt;
      const saved = b.saved;
      const savedOk = saved && !saved.dead && saved.serial === b.savedSerial && (saved.x - px) ** 2 + (saved.y - py) ** 2 <= (range * 1.15) ** 2;
      if (savedOk) this.guardMark.setVisible(true).setPosition(saved.x, saved.y + saved.radius * 0.6).setScale(0.18).setAlpha(0.8);
      if (b.guardT > 0 && t && t === b.guardTarget && !t.dead && t.serial === b.guardSerial) return t;
      // 锁回原目标
      b.guarding = false;
      this.guardMark.setVisible(false);
      if (savedOk) {
        this.lock(b, saved);
        b.focusT = b.savedFocus * this.mod('guardKeep', 0.5);
        this.guardReturns = (this.guardReturns || 0) + 1;
        return saved;
      }
      return t && !t.dead ? t : null;
    }
    if (!t || b.guardCd > 0) return t;
    const R = this.mod('guardRange', 150) * player.stats.areaMul;
    let near = null;
    let bestD = this.mod('expGuardTTC', 0) ? Infinity : R * R;
    for (const e of grid.queryCircle(player.x, player.y, R, this._guardNear || (this._guardNear = []))) {
      if (e.dead || e === t || e.boss || e.elite) continue;
      // 实验（第三轮对照，默认关）：expGuardTTC 时按「预计多久撞上来」挑，而不是按距离
      const d = this.mod('expGuardTTC', 0) ? (timeToContact(e, player) * 1e4) ** 2 : (e.x - player.x) ** 2 + (e.y - player.y) ** 2;
      if (d < bestD) {
        bestD = d;
        near = e;
      }
    }
    if (!near) return t;
    b.saved = t;
    b.savedSerial = t.serial;
    b.savedFocus = b.focusT || 0;
    b.guarding = true;
    b.guardT = this.mod('guardTime', 0.6);
    b.guardCd = this.mod('guardEvery', 1.2) * player.stats.cooldownMul;
    this.lock(b, near);
    b.guardTarget = near;
    b.guardSerial = near.serial;
    this.guardSwitches = (this.guardSwitches || 0) + 1;
    return near;
  }

  /**
   * 光守「截光」（第六轮评审 docs/art/element-review-06.md）：每 interceptEvery 秒（首测 0.22，不随咏唱加速）自动打掉预计最早命中你的
   * 敌方子弹（任意方向，远离 / 擦身而过的不算）。每次拦截占用主光束 interceptHold 秒、这段时间主光束不结算对敌伤害，之后照常打原目标。
   * 射线、地面技能、预警圈不是子弹，拦不了。
   * @module M03
   * @feature ES-LIGHT-02
   * @owner Claude（主要开发者，直接推 main）
   * @status REVIEW
   * @contract 只拦预计命中的子弹、最早命中的优先；间隔固定；拦截期间主光束不伤敌；数值为首测值
   * @depends systems/shotblock.soonestThreat
   * @verify tools/test/check-ban.mjs（intercept）
   * @evidence pending
   * @completed pending
   */
  updateIntercept(dt) {
    const every = this.mod('interceptEvery', 0);
    if (!(every > 0)) return;
    if (this.interceptHold > 0) this.interceptHold -= dt;
    this.interceptT = (this.interceptT ?? 0) - dt;
    if (this.interceptT > 0) return;
    const { scene, player, combat } = this.ctx;
    if (!player.alive) return;
    const th = soonestThreat(scene, player, 1.5);
    if (!th) { this.interceptT = 0.05; return; }
    this.interceptT = every;
    this.interceptHold = this.mod('interceptHold', 0.08);
    const pal = this.palette;
    combat.bolt(player.x, player.y + MUZZLE_Y, th.shot.x, th.shot.y, pal.color, 0xffffff, 0.5, 'arc');
    shatterLight(scene, th.shot, pal.core);
    this.intercepts = (this.intercepts || 0) + 1;
  }

  formStats() {
    if (this.mod('interceptEvery', 0) > 0) return `截光 ${this.intercepts || 0} 发，警戒转火 ${this.guardSwitches || 0} 次`;
    if (!(this.mod('guardRange', 0) > 0)) return null;
    return `警戒转火打近敌 ${this.guardSwitches || 0} 次，锁回原目标 ${this.guardReturns || 0} 次`;
  }

  lock(b, t) {
    if (b.target) b.target._laserLock = false;
    if (b.target !== t) b.focusT = (b.focusT || 0) * this.mod('focusKeep', 0); // 换目标：专注清零（觉醒"余辉"保留一部分）
    b.target = t;
    if (t) t._laserLock = true;
  }

  /**
   * 光专精「灼星」的三枚金菱（Codex 单系进化第一稿 01）：沿光柱依次对焦，专注约 30% / 60% / 满值各点亮一枚；
   * 满值时贴住白芯脉冲。距离短时收在出射口，不盖住敌人。只是表现，不影响判定。
   */
  drawFocusGems(px, py, ux, uy, dist, frac, full) {
    if (!this.focusGems) {
      this.focusGems = [0, 1, 2].map(() => this.ctx.scene.add.image(0, 0, 'gem').setDepth(DEPTH.effect + 1).setBlendMode(Phaser.BlendModes.ADD).setTint(0xffd166).setVisible(false));
    }
    const room = Math.max(0, dist - 34);
    const t = this.time || 0;
    [0.3, 0.6, 1].forEach((need, k) => {
      const g = this.focusGems[k];
      if (frac < need - 1e-6) return;
      const d = room > 120 ? room * (0.25 + 0.25 * k) : 14 + k * 10; // 短距离：三片收在出射口
      const pulse = full ? 1 + 0.18 * Math.sin(t * 14 + k) : 1;
      g.setVisible(true).setPosition(px + ux * d, py + uy * d).setRotation(Math.atan2(uy, ux) + Math.PI / 2)
        .setScale((full ? 0.44 : 0.32) * pulse).setAlpha(full ? 1 : 0.75);
    });
  }

  hide(b) {
    this.lock(b, null);
    b.bloom.setVisible(false);
    b.outer.setVisible(false);
    b.inner.setVisible(false);
    b.impact.setVisible(false);
    b.hot.setVisible(false);
    b.cone.clear().setVisible(false);
    b.ring1.setVisible(false);
    b.ring2.setVisible(false);
    b.frost.setVisible(false);
    b.frostGlow.setVisible(false);
    if (b.dark) {
      b.dark.setVisible(false);
      b.darkHit.setVisible(false);
      b.haze.setVisible(false);
      b.halo.setVisible(false);
      b.disk.setVisible(false);
      b.disk2.setVisible(false);
    }
  }

  // 裂地光束（光 + 土，用户 12-12：光土的不好）：光束在地上烧出一道裂缝，每 faultEvery 秒整条裂缝爆出一排岩刺：
  // 线上（faultWidth 内）的敌人受 faultMul 倍伤害、短暂眩晕（土），并被往光束两侧推开
  faultLine(b, dmg, px, py, ux, uy, len, tick) {
    const every = this.mod('faultEvery', 0);
    if (every <= 0) return;
    b.faultT = (b.faultT ?? every * 0.5) - tick;
    if (b.faultT > 0) return;
    b.faultT = every;
    const { scene, grid, combat } = this.ctx;
    if (!this.spikes) {
      this.spikes = new Pool(() => scene.add.image(0, 0, 'spike').setOrigin(0.5, 0.95).setDepth(DEPTH.enemy + 1), 60);
      this.spikeDust = combat.emitter('ember', ELEMENTS.earth.color, { speed: 120, life: 400, scale: 0.8 });
    }
    const W = this.mod('faultWidth', 50) * this.ctx.player.stats.areaMul;
    const step = 36;
    const n = Math.min(24, Math.floor(len / step));
    for (let k = 1; k <= n; k++) {
      const s = this.spikes.obtain();
      if (!s) break;
      const side = (k % 2 ? 1 : -1) * (6 + fxRand() * 8);
      const x = px + ux * k * step - uy * side;
      const y = py + 16 + uy * k * step + ux * side;
      s.t = -k * 0.012; // 从近到远依次冒出
      s.base = 0.95 + fxRand() * 0.45;
      s.setPosition(x, y).setTint(ELEMENTS.earth.core).setScale(s.base, 0.01).setAlpha(1).setFlipX(fxRand() < 0.5);
      if (k % 3 === 0) this.spikeDust.emitParticleAt(x, y, 2);
    }
    const mx = px + ux * len * 0.5;
    const my = py + uy * len * 0.5;
    const st = combat.status;
    for (const e of grid.queryCircle(mx, my, len * 0.5 + W, this._near)) {
      if (e.dead) continue;
      const ex = e.x - px;
      const ey = e.y - py;
      const along = ex * ux + ey * uy;
      if (along < 0 || along > len) continue;
      const off = ex * uy - ey * ux; // 带符号：在光束哪一侧
      if (Math.abs(off) > W + e.radius) continue;
      const sgn = off >= 0 ? 1 : -1;
      this.hit(e, dmg * this.mod('faultMul', 1), e.x - uy * sgn * 10, e.y + ux * sgn * 10, 0, { small: true, noTrait: true });
      if (e.dead) continue;
      st.stun(e, this.mod('faultStun', 0.3));
      const push = this.mod('faultPush', 260) * (1 - (e.kbResist || 0));
      e.kbX += uy * sgn * push;
      e.kbY += -ux * sgn * push;
    }
    this.ctx.scene.cameras.main.shake(60, 0.002);
    this.faults = (this.faults || 0) + 1; // 测试脚本读取
  }

  // 磐石射线（光 + 土，用户 12-12：光土怪怪的；光不给穿透）：每 rockEvery 秒目标脚下爆出一圈岩刺：
  // 目标受 rockMul 倍伤害，rockRadius 内的敌人被往远离主角的方向震开（土系命中自带打断突进）
  rockBurst(b, t, dmg, tick, px, py) {
    const every = this.mod('rockEvery', 0);
    if (every <= 0 || !t || t.dead) return;
    b.rockT = (b.rockT ?? every * 0.5) - tick;
    if (b.rockT > 0) return;
    b.rockT = every;
    const { scene, grid, combat, player } = this.ctx;
    if (!this.spikes) {
      this.spikes = new Pool(() => scene.add.image(0, 0, 'spike').setOrigin(0.5, 0.95).setDepth(DEPTH.enemy + 1), 60);
      this.spikeDust = combat.emitter('ember', ELEMENTS.earth.color, { speed: 120, life: 400, scale: 0.8 });
    }
    const R = this.mod('rockRadius', 90) * player.stats.areaMul;
    const x = t.x;
    const y = t.y;
    for (let k = 0; k < 9; k++) {
      const s = this.spikes.obtain();
      if (!s) break;
      const a = (k / 9) * Math.PI * 2 + fxRand() * 0.3;
      const d = k === 0 ? 0 : R * (0.45 + fxRand() * 0.35);
      s.t = -k * 0.01;
      s.base = k === 0 ? 1.5 : 0.9 + fxRand() * 0.4;
      s.setPosition(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8 + 14).setTint(ELEMENTS.earth.core).setScale(s.base, 0.01).setAlpha(1).setFlipX(fxRand() < 0.5);
    }
    this.spikeDust.emitParticleAt(x, y, 6);
    Sound.play('rock');
    combat.shockwave(x, y, R, ELEMENTS.earth.color);
    this.hit(t, dmg * this.mod('rockMul', 1.5), px, py, 0, { noTrait: true });
    const push = this.mod('rockPush', 260);
    for (const e of grid.queryCircle(x, y, R, this._near)) {
      if (e.dead) continue;
      const dx = e.x - player.x;
      const dy = e.y - player.y;
      const dd = Math.hypot(dx, dy) || 1;
      // 用户 12-13：土的击退跟距离成反比（离岩刺中心越近震得越远）
      const k = push * knockFalloff(Math.hypot(e.x - x, e.y - y), R) * (1 - (e.kbResist || 0)) * Math.min(1, e.ccMul ?? 1);
      e.kbX += (dx / dd) * k;
      e.kbY += (dy / dd) * k;
    }
    this.rocks = (this.rocks || 0) + 1; // 测试脚本读取
  }

  updateSpikes(dt) {
    if (!this.spikes) return;
    this.spikes.forEachActive((s) => {
      s.t += dt;
      if (s.t < 0) return;
      const sy = s.t < 0.06 ? (s.t / 0.06) * 1.2 : s.t < 0.12 ? 1.2 - ((s.t - 0.06) / 0.06) * 0.2 : 1;
      const out = Math.max(0, s.t - 0.3) / 0.15;
      s.setScale(s.base, s.base * sy * (1 - out * 0.7)).setAlpha(1 - out);
      if (s.t >= 0.45) this.spikes.release(s);
    });
  }

  // 蚀骨射线（光 + 毒，用户 12-12：光毒没试过，看看能不能改）：目标脚下每 toxEvery 秒滴下一滩毒液（持续 toxLife 秒，
  // 范围内的敌人每 0.5 秒叠中毒 + 少量伤害）；光束对中毒的敌人每层中毒额外 +toxPerStack 伤害（strike 里）
  toxDrop(b, t, dmg, tick) {
    const every = this.mod('toxEvery', 0);
    if (every <= 0 || !t) return;
    b.toxT = (b.toxT ?? 0) - tick;
    if (b.toxT > 0) return;
    b.toxT = every;
    const { scene, combat } = this.ctx;
    if (!this.pools) {
      this.pools = new Pool(() => {
        const p = scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow - 3);
        p.lit = scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow - 2).setBlendMode(ADD);
        return p;
      }, 12);
      this.poolBubbles = combat.emitter('ember', ELEMENTS.poison.core, { speed: 18, life: 800, scale: 0.6, gravityY: -30 });
    }
    const p = this.pools.obtain();
    if (!p) return;
    p.r = this.mod('toxRadius', 75) * this.ctx.player.stats.areaMul;
    p.life = p.maxLife = this.mod('toxLife', 3);
    p.tickT = 0;
    p.dmg = dmg * this.mod('toxMul', 0.4);
    p.setPosition(t.x, t.y + 6).setTint(0x3d7a1c).setScale((p.r * 2.4) / 128, (p.r * 1.7) / 128).setAlpha(0);
    p.lit.setPosition(t.x, t.y + 6).setTint(ELEMENTS.poison.color).setScale((p.r * 2) / 128, (p.r * 1.4) / 128).setVisible(true).setAlpha(0);
  }

  updatePools(dt) {
    if (!this.pools) return;
    const { grid, combat } = this.ctx;
    this.pools.forEachActive((p) => {
      p.life -= dt;
      p.tickT -= dt;
      const fade = Math.min(1, p.life / 0.6) * Math.min(1, (p.maxLife - p.life) / 0.2);
      p.setAlpha(0.8 * fade);
      p.lit.setAlpha(0.45 * fade * (0.85 + fxRand() * 0.15));
      if (fxRand() < 0.3) {
        const a = fxRand() * Math.PI * 2;
        const d = Math.sqrt(fxRand()) * p.r;
        this.poolBubbles.emitParticleAt(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d * 0.7, 1);
      }
      if (p.tickT <= 0) {
        p.tickT = 0.5;
        for (const e of grid.queryCircle(p.x, p.y, p.r, this._near)) {
          if (e.dead) continue;
          this.hit(e, p.dmg, p.x, p.y, 0, { small: true });
        }
      }
      if (p.life <= 0) {
        p.lit.setVisible(false);
        this.pools.release(p);
      }
    });
  }

  // 极光旋刃（光 + 风，用户：光风自己设计、不能太弱）：光束打中的目标脚下展开一圈高速旋转的风刃（半径 bladeRing），
  // 每次结算圈内其他敌人受到 ringMul 倍伤害；每 ringLift 秒把圈内的敌人卷起（浮空）并往外吹开，
  // 同时把目标身上的灼烧 / 中毒 / 潮湿 / 寒冷 / 感电扩散给圈内的敌人（风的扩散）。
  bladeRing(b, t, dmg, tick) {
    const R0 = this.mod('bladeRing', 0);
    if (R0 <= 0 || !t) return;
    const R = R0 * this.ctx.player.stats.areaMul;
    const c = this.ctx.combat;
    const st = c.status;
    b.liftT = (b.liftT ?? 0) - tick;
    const lift = b.liftT <= 0;
    if (lift) b.liftT = this.mod('ringLift', 1);
    const kinds = lift && !t.dead ? st.list(t, this._kinds || (this._kinds = [])) : null;
    const x = t.x;
    const y = t.y;
    for (const e of this.ctx.grid.queryCircle(x, y, R, this._near)) {
      if (e.dead || e === t) continue;
      this.hit(e, dmg * this.mod('ringMul', 0.5), x, y, lift ? 160 : 0, { small: true });
      if (e.dead || !lift) continue;
      st.knockup(e, 0.45, 0);
      if (kinds) for (const k of kinds) if (SPREADABLE.has(k) || k === 'chill' || k === 'shock') st.copy(t, e, k);
    }
    if (lift) c.shockwave(x, y, R, this.palette.color);
    this.ringCount = (this.ringCount || 0) + 1; // 测试脚本读取
  }

  // 冷冻光束的寒冰圈：半径 = splashRadius，冰环慢慢转、冷光呼吸、圈里冒冰晶
  drawFrost(b, t, dt) {
    const R = this.mod('splashRadius', 100) * this.ctx.player.stats.areaMul;
    b.frostA = (b.frostA || 0) + dt * 1.5;
    const pulse = 1 + Math.sin(b.frostA * 3) * 0.04;
    b.frost.setVisible(true).setPosition(t.x, t.y).setRotation(b.frostA).setScale((R * 2 * pulse) / 108).setTint(ELEMENTS.ice.color).setAlpha(0.75);
    b.frostGlow.setVisible(true).setPosition(t.x, t.y).setScale((R * 2.3) / 128).setTint(ELEMENTS.ice.color).setAlpha(0.22);
    if (!this.frostDust) this.frostDust = this.ctx.combat.emitter('shard', ELEMENTS.ice.core, { speed: 40, life: 500, scale: 0.18 });
    if (fxRand() < 0.6) {
      const a = fxRand() * Math.PI * 2;
      const d = Math.sqrt(fxRand()) * R;
      this.frostDust.emitParticleAt(t.x + Math.cos(a) * d, t.y + Math.sin(a) * d, 1);
    }
  }

  drawRing(b, t, dt) {
    const R = this.mod('bladeRing', 0) * this.ctx.player.stats.areaMul;
    b.ringA = (b.ringA || 0) + dt * 9;
    const sc = R / 40; // blade 贴图风臂半径 40
    b.ring1.setVisible(true).setPosition(t.x, t.y).setRotation(b.ringA).setScale(sc).setTint(this.palette.color).setAlpha(0.75);
    b.ring2.setVisible(true).setPosition(t.x, t.y).setRotation(-b.ringA * 0.7).setScale(sc * 0.7).setTint(this.palette.core).setAlpha(0.6);
    if (fxRand() < 0.5) {
      const a = fxRand() * Math.PI * 2;
      this.motes.emitParticleAt(t.x + Math.cos(a) * R * 0.9, t.y + Math.sin(a) * R * 0.9, 1);
    }
  }

  destroy() {
    if (this.guardMark) this.guardMark.setVisible(false);
    this.firePuffs.clear();
    for (const b of this.beams) this.hide(b);
    if (this.spikes) this.spikes.releaseAll();
    if (this.pools) this.pools.forEachActive((p) => { p.lit.setVisible(false); this.pools.release(p); });
    this.muzzle.setVisible(false);
  }
}

// 光暗合成技能 · 真空射线（用户：真空射线给光暗融合）：激光和虚空都被消耗，变成紫色的强化光束（数值在 config/weapons.js vacuum）。
// 效果来自融合 mods：光束两侧的敌人被吸到光束上（暗 = 吸）、穿透、路径扩散、最大生命百分比伤害。
export class Vacuum extends Laser {
  constructor(ctx) {
    super(ctx, 'vacuum');
  }
}
