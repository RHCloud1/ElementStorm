// 激光（主武器，光·黄色）：持续照射近处最近的敌人（单体为主），每 tick 秒结算一次；目标死了或跑出范围立刻转向下一个。
// 纯激光不穿透（光束末端停在怪身上）；融合带穿透时射穿目标、命中延长线上最近的 pierce 个敌人，光束射到屏幕边。多重施法对激光无效。
// 负责人 12-24：满级后攻击距离过远、能直接打出屏幕 → 只照屏幕里的怪，穿透也到屏幕边为止；射程吃一半的范围加成（weapon-base.js reach）。
// 和元素融合后以强化激光为主（config/fusions.js 的 PAIRS），读取的 mods：
//   rangeMul 射程倍数 / beamsAdd 光束数 / pierceAdd 穿透数 / widthMul 粗细 / slowTarget 被照射目标减速比例
//   noTrait 不施加元素特性 / pushback 每次结算把目标往后推 / frozenBonus 打冻结目标的伤害倍数
//   splashRadius/splashMul/splashSlow/freezeAfter/freezeTime/freezeOnHit/frostRate 冷冻光束：被照的小怪直接冻住；精英 / Boss 累计冻结条（见 buildCold）；
//   目标周围溅射（低伤害 + 减速 + 累计寒意）
//   glide 会转的射线（疾风射线、真空射线）：见 glides
//   pullToBeam/pullWidth 光束两侧的敌人往中线吸（负责人 12-29：还给疾风射线）
//   gustEvery/gustAir/gustPush/gustLand 定期击飞并吹远（试过一版疾风射线，用户觉得击退减速是水的，现不用，保留）/ burnBonus 打灼烧目标增伤
//   fireCone/coneLength/coneHalf/coneMul/coneBurn/coneBurnTime 灼热射线：火从目标身上穿透出去，目标身后一片扇形火焰（同烈焰喷射），
//     扇形内敌人受伤并短暂持续灼烧
//   infuseEvery 疾风射线：每隔一段时间把"本局学过的所有元素"的效果挂到被击中的目标上（见 infuse）
// 目标选择（用户最终版）：离玩家最近的，但精英 / Boss 优先——范围内有精英或 Boss 就打最近的那只，正在打小怪时精英 / Boss 进入范围会立刻转过去；融合光束射程至少 ×1.3
// 外观：beam 贴图横向拉伸，三层——超宽泛光(主色，淡) + 外层光(主色) + 白热细芯(白)，
// 命中点大光斑 + 白色小光核 + 火花，枪口光晕，光束上偶尔飘出光点，全部 ADD 叠加（发光感来自白芯 + 泛光）。
import { VacuumArt } from '../systems/vacuum-art.js';
import { Trials } from '../systems/trials.js';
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
import { inView, edgeDist } from '../core/view.js';

const ADD = Phaser.BlendModes.ADD;
const MAX_BEAMS = 4;
const MAX_PIERCE = 6;
const BEAM_TEX_W = 64;
const MUZZLE_Y = -14;      // 光束从玩家胸口发出
const FUSED_RANGE_MIN = 1.3; // 融合光束的最低射程倍数
const VIEW_KEEP = 40;        // 已经锁定的目标走出屏幕这么远才放弃（新目标必须在屏幕里）

// 从角度 a 转到 b 最近要转多少（-π ~ π）
const turnTo = (a, b) => { const d = (b - a) % (Math.PI * 2); return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d; };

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
      // 冷冻光束：目标周围的寒冰圈（旋转冰环 + 冷光）
      const frost = scene.add.image(0, 0, 'ring').setDepth(DEPTH.shadow + 1).setBlendMode(ADD).setVisible(false);
      const frostGlow = scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow).setBlendMode(ADD).setVisible(false);
      this.beams.push({ bloom, outer, inner, impact, hot, cone, ring1, ring2, vacuumArt: null, frost, frostGlow, target: null, tickT: 0, hits: [] });
    }
    this.time = 0;
    this.seekers = [];
    this.seekAt = 0;
    this.seekT = 0;
    this.firePuffs = new FirePuffs(scene, 60, DEPTH.projectile);
    this.muzzle = scene.add.image(0, 0, 'glow').setDepth(DEPTH.projectile + 2).setBlendMode(ADD).setVisible(false);
    this._near = [];
  }

  get range() {
    // 融合后的光束不管是什么元素至少 +30% 射程（用户）；闪电束自己 ×1.6
    // 未融合时也读 rangeMul（光的觉醒"余辉"射程 +20%）；所有光束射程都不超过闪电束（用户：其他射线攻击距离不能比电远）
    const rm = this.fused ? Math.max(FUSED_RANGE_MIN, this.mod('rangeMul', 1)) : this.mod('rangeMul', 1);
    return (this.stats.range ?? this.def.range) * rm * this.reach;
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
    this.muzzle.setTint(vac ? 0xffe9b8 : pal.color);
    this.sparks = this.ctx.combat.emitter('spark', vac ? 0xfff0c0 : pal.core, { speed: 260, life: 220, scale: 0.7 });
    this.motes = this.ctx.combat.emitter('ember', vac ? 0xffe2a0 : pal.color, { speed: 30, life: 350, scale: 0.6 });
  }

  update(dt) {
    this.applyTint();
    const { player } = this.ctx;
    const s = this.stats;
    const ps = player.stats;
    const count = Math.min(MAX_BEAMS, 1 + this.mod('beamsAdd', 0));
    const pierce = this.mod('pierceAll', false) ? Infinity : Math.min(MAX_PIERCE, s.pierce + this.mod('pierceAdd', 0));
    /**
     * 冷却缩短 = 照得更勤，每一下不变轻，和别的元素一样赚（负责人 2027-01-02 同意；以前每下跟着变轻，冷却对光没用）。
     * 按固定时间触发的效果（吹飞落地、裂地、毒液、岩刺）次数不变、每次也不变。
     * @module M03
     * @feature ES-HASTE-01
     * @owner Claude
     * @status REVIEW
     * @contract 没有冷却加成时伤害和原来一样；光（含各种射线融合）、毒沼都按 1 ÷ 冷却倍数变勤；每一下的伤害不变
     * @depends M02（咏唱加速）, weapons/trail.js, systems/skill-numbers.js
     * @verify tools/test/check-haste-card.mjs
     * @evidence pending
     * @completed pending
     */
    const tick = this.dv('tick') * ps.cooldownMul; // T-083：纯光 0.1
    const dmg = s.dps * this.dv('tick') * ps.damageMul;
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
      if (!t || t.dead || (t.x - px) ** 2 + (t.y - py) ** 2 > keep2 || !inView(player, t, VIEW_KEEP)) {
        this.lock(b, null);
        t = this.pickTarget(range, false, b);
        this.lock(b, t);
      } else if (!t.elite && !t.boss) {
        // 正在打小怪：精英 / Boss 进入范围就转过去（每 0.25 秒看一次）
        b.vipT = (b.vipT || 0) - dt;
        if (b.vipT <= 0) {
          b.vipT = 0.25;
          const vip = this.pickTarget(range, true, b);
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
      let ux = dx / dist;
      let uy = dy / dist;
      const st = this.steer(b, t, ux, uy, dt);
      if (st) { ux = st.x; uy = st.y; }
      // 光束末端停在目标身上；融合带穿透时射穿目标一直射到屏幕边
      const len = pierce > 0 ? Math.max(dist, edgeDist(ux, uy, 20)) : dist;

      // 满级专注：对同一目标照射越久伤害越高（光束也越粗越亮）
      b.focusT = (b.focusT || 0) + (st && st.off ? 0 : dt); // 真空射线还在转过去：没照到，不算
      const rampMax = this.def.rampMax * this.mod('rampMaxMul', 1);
      const rate = this.def.rampRate * this.mod('rampRateMul', 1);
      // T-083 灼星：到顶（rampMax）之后每秒再 +rampTail 倍、不封顶；画面亮度 / 粗细按 rampMax 封顶（vramp）
      const tail = this.mod('rampTail', 0);
      const knee = (rampMax - 1) / rate;
      const ramp = !s.ramp ? 1 : tail > 0 && b.focusT > knee ? rampMax + tail * (b.focusT - knee) : Math.min(rampMax, 1 + rate * b.focusT);
      const vramp = Math.min(ramp, rampMax);
      b.ramp = ramp; // 测试读取
      // 旧灼星的满专注直伤 ×focusFullMul（T-083 取消，mod 不再给；留着兼容别的来源）
      const fullMul = s.ramp && ramp >= rampMax - 1e-6 ? this.mod('focusFullMul', 1) : 1;

      // 结算伤害：目标 + 光束上穿透的敌人（光束不击退，数字用小号避免刷屏）
      b.tickT -= dt;
      if (b.tickT <= 0) {
        b.tickT = Math.max(0, b.tickT + tick);
        const hits = this.interceptHold > 0 && i === 0 ? [] : this.collectHits(b, t, px, py, ux, uy, len, pierce, w); // 截光占用主光束这一下
        const gm = b.guarding ? this.mod('guardMul', 1) : 1; // 折返：转火打近敌加伤
        const vip = i === 0 && this.id === 'laser' ? this.ctx.combat.traits.lumenMul : 1; // 光研修特性（T-046）：第一道主光束直击精英 / 首领
        const take = this.gulpOn && i === 0 ? this.swallow(dmg * ramp * fullMul, tick, hits.length > 0) : 1; // 吞光：每一下先少打一点，攒着
        for (const e of hits) this.strike(e, dmg * take * gm * (e === t ? ramp * fullMul * (e.elite || e.boss ? vip : 1) : 1), px, py, ux, uy, tick);
        if (fullMul > 1 && hits.length) this.focusFullHits = (this.focusFullHits || 0) + 1; // 测试脚本读取
        this.gust(b, hits, dmg, ux, uy, tick);
        this.infuse(b, hits, dmg, tick);
        this.bladeRing(b, t, dmg, tick);
        this.faultLine(b, dmg, px, py, ux, uy, Math.min(len, dist + 60), tick);
        this.toxDrop(b, t, dmg, tick);
        this.rockBurst(b, t, dmg, tick, px, py);
        this.splash(t, dmg, px, py, tick);
        if (fireCone) this.coneHit(t, dmg, ux, uy, tick);
        if (this.mod('pathSpread', false) && !this.gulpOn) this.spreadAlongPath(hits, px, py, ux, uy, len);
        if (this.gulpOn && i === 0 && this.gulpT >= this.def.gulp.every) this.spit(t, px, py, ux, uy, len);
      }
      this.pullToBeam(px, py, ux, uy, len, dt);
      if (t.dead) {
        if (st) this.lock(b, null); // 真空射线：这一帧先亮着，不闪一下
        else this.hide(b);
        continue; // 下一帧转向新目标
      }

      // 画光束
      const ang = Math.atan2(uy, ux);
      const flicker = 0.88 + fxRand() * 0.24;
      const sx = len / BEAM_TEX_W;
      const rw = w * (1 + (vramp - 1) * 0.18); // 专注越久光束越粗（到顶封顶）
      // 起手强化仅用于纯光显示，专注升高后收敛。rw 仍按原值参与挡弹。
      const shine = this.id === 'laser' && !this.fused && !this.fusion ? Math.max(0, 1 - (vramp - 1) / 3) : 0;
      b.bloom.setVisible(true).setPosition(px, py).setRotation(ang).setScale(sx, rw * 2.4 * flicker).setAlpha(Math.min(0.55, 0.3 + .08 * shine + (vramp - 1) * 0.08));
      // 第六轮评审：纯光白芯 2.3 → 3.25、金色中层 4.4 → 6（×1.41 / ×1.36），融合光束不变
      const pure = this.id === 'laser' && !this.fused && !this.fusion;
      b.outer.setVisible(true).setPosition(px, py).setRotation(ang).setScale(sx, rw * 1.4 * flicker * (1 + .15 * shine) * (pure ? 1.36 : 1)).setAlpha(0.95);
      b.inner.setVisible(true).setPosition(px, py).setRotation(ang).setScale(sx, rw * 0.5 * (1 + .25 * shine) * (pure ? 1.41 : 1)).setAlpha(1);
      if (this.hasElement('ice')) blockSegment(this.ctx.scene, px, py, px + ux * len, py + uy * len, this.def.beamHalfWidth * rw + 6); // 冰：光束挡子弹
      const ix = st ? px + ux * st.d : t.x, iy = st ? py + uy * st.d : t.y; // 会转的射线：光斑跟着光束走
      b.impact.setVisible(true).setPosition(ix, iy).setScale((78 * rw * flicker) / 128).setAlpha(0.85);
      b.hot.setVisible(true).setPosition(ix, iy).setScale((26 * rw * flicker) / 128).setAlpha(this.id === 'vacuum' ? 0 : 0.95);
      if (this.id === 'vacuum') {
        const art = b.vacuumArt || (b.vacuumArt = new VacuumArt(this.ctx.scene));
        const g = this.gulpOn ? this.def.gulp : null, since = this.time - (this.spitAt ?? -9);
        art.draw(b, px, py, ang, len, st ? st.d : dist, rw, this.time, this.mod('pullWidth', 120) * ps.areaMul, this.mod('pullCalm', 0) ? 150 : 0, g ? Math.min(1, this.gulpT / g.every) : 0, g && since < g.show ? since / g.show : -1, this.flowDir(since));
      }
      if (fxRand() < 0.5 && !(st && st.off)) this.sparks.emitParticleAt(t.x, t.y, 1);
      if (i === 0 && this.spec && s.ramp) this.drawFocusGems(px, py, ux, uy, dist, (vramp - 1) / Math.max(0.001, rampMax - 1), ramp >= rampMax - 1e-6);
      if (fireCone) this.drawFire(b, t, ang);
      if (this.mod('bladeRing', 0) > 0) this.drawRing(b, t, dt);
      if (this.mod('frostRing', false)) this.drawFrost(b, t, dt);
      if (!b.vacuumArt && fxRand() < 0.35) {
        const k = fxRand() * Math.min(len, dist);
        this.motes.emitParticleAt(px + ux * k, py + uy * k, 1);
      }
    }

    if (this.glides) this.seek(dt);
    this.muzzle.setVisible(any);
    if (any) this.muzzle.setPosition(px, py).setScale((58 + fxRand() * 10) / 128).setAlpha(0.9);
  }

  // 本次结算要打的敌人：锁定目标 + 光束延长线上最近的 pierce 个
  collectHits(b, t, px, py, ux, uy, len, pierce, w) {
    const hits = b.hits;
    hits.length = 0;
    if (!(b.steer && b.steer.off)) hits.push(t); // 还没转到：锁定的那只先不挨，线上的照打
    if (pierce <= 0) return hits;
    const half = this.def.beamHalfWidth * w;
    if (pierce === Infinity) { // 整条线都打（真空射线，负责人 12-29：「远处好像只有吸力没有伤害」）
      for (const e of this.ctx.grid.queryCircle(px + ux * len * 0.5, py + uy * len * 0.5, len * 0.5 + 40, this._near)) {
        const ex = e.x - px, ey = e.y - py, along = ex * ux + ey * uy;
        if (!e.dead && e !== t && along > 0 && along < len && Math.abs(ex * uy - ey * ux) <= half + e.radius) hits.push(e);
      }
      return hits;
    }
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
    const calm = this.mod('pullCalm', 0) ? 150 : 0; // 贴着主角的不吸，不然光束一扫就把旁边的怪拽到身上（真空射线自带）
    const mx = px + ux * len * 0.5;
    const my = py + uy * len * 0.5;
    for (const e of this.ctx.grid.queryCircle(mx, my, len * 0.5 + width, this._near)) {
      if (e.dead) continue;
      const ex = e.x - px;
      const ey = e.y - py;
      const along = ex * ux + ey * uy;
      if (along < calm || along > len) continue;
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

  // 会吸怪的射线（疾风射线、真空射线）：打近的、少转的优先，转向限速，小激光锁瞬移怪
  get glides() { return !!this.mod('glide', false); }

  /**
   * 瞄准（负责人 2026-12-29 第二次）：「手感特别奇怪 …怪本身就会趋于直线 …有时候还会瞬间改变角度 可以限制一下他的转向速度
   *   依然是原来打近的 但是会倾向于优先打需要转向幅度小的 增加一个权重 …两者综合来看」。
   *   挑谁：距离 + 要转的角度折成的距离（转半圈算 turnCost），小的先打。盯上了就打到死 / 跑出范围；精英、首领仍然优先，几只里也这样挑。
   *   怎么转：光束有自己的朝向，换目标也从现在的朝向转过去，每秒最多 turn 度，起步、收住都是渐变的，不会跳。
   *   转的路上照到谁打谁；锁定的那只真照到了才掉血、才开始专注。断开超过 hold 秒重新亮起来，直接指着新目标。
   *   会瞬移的怪不抢主光束（除非只剩它），交给小激光（seek）：每 tick 秒照一下，「照住」它。
   * @module M03
   * @feature ES-AIM-02
   * @owner Claude（主要开发者，直接推 main）
   * @status REVIEW
   * @contract 只有带 glide 的射线这样挑（疾风射线、真空射线）；亮着的时候每秒最多转 turn 度；小激光只照会瞬移的小怪和精英，不照首领、不叠元素效果、不带百分比生命
   * @depends config/weapons.js（vacuum.aim / seeker）, systems/behaviors.js（expose）
   * @verify tools/test/check-vacuum.mjs
   * @evidence docs/art/vacuum-v4.md
   * @completed pending
   */
  pickNear(range, vipOnly, b) {
    const { player, enemies } = this.ctx, r2 = range * range, s = this.lit(b) ? b.steer : null, a = this.def.aim, px = player.x, py = player.y + MUZZLE_Y;
    let best = null, cost = Infinity, rank = 0; // rank：3 精英 / 首领，2 普通，1 会瞬移的
    for (const e of enemies.list) {
      if (e.dead || e._laserLock || !inView(player, e)) continue;
      const vip = e.elite || e.boss;
      if (vipOnly && !vip) continue;
      const k = vip ? 3 : e.def.behavior && e.def.behavior.type === 'blink' ? 1 : 2;
      if (k < rank) continue;
      const dx = e.x - px, dy = e.y - py, d2 = dx * dx + dy * dy;
      if (d2 > r2) continue;
      const v = Math.sqrt(d2) + (s ? (Math.abs(turnTo(s.a, Math.atan2(dy, dx))) / Math.PI) * a.turnCost : 0);
      if (k > rank || v < cost) { rank = k; cost = v; best = e; }
    }
    return best;
  }

  // 这道光束刚才还亮着
  lit(b) { return !!b.steer && this.time - b.steer.at <= this.def.aim.hold; }

  // 光束的朝向：从现在的角度转过去。照着的那只不和别的怪互相挤（照样走、照样咬人），免得被吸过来的挤歪
  steer(b, t, ux, uy, dt) {
    if (!this.glides) return null; // 别的光束一直正对目标
    if (!t.boss) t.roomTo = 0;
    const a = this.def.aim, want = Math.atan2(uy, ux), px = this.ctx.player.x, py = this.ctx.player.y + MUZZLE_Y, dist = Math.hypot(t.x - px, t.y - py);
    let s = b.steer;
    if (!this.lit(b)) s = b.steer = { a: want, w: 0, d: dist, x: ux, y: uy, at: 0, off: false };
    else {
      const gap = turnTo(s.a, want), top = (a.turn * Math.PI) / 180, go = Math.max(-top, Math.min(top, gap / a.ease)), push = ((a.accel * Math.PI) / 180) * dt;
      s.w += Math.max(-push, Math.min(push, go - s.w));
      if (gap * s.w > 0 && Math.abs(s.w * dt) > Math.abs(gap)) s.w = gap / dt; // 不转过头
      s.a = turnTo(0, s.a + s.w * dt);
      s.d += (dist - s.d) * (1 - Math.exp(-dt / a.ease)); // 亮星沿着光束滑过去
    }
    s.at = this.time;
    s.x = Math.cos(s.a);
    s.y = Math.sin(s.a);
    const ex = t.x - px, ey = t.y - py;
    s.off = ex * s.x + ey * s.y <= 0 || Math.abs(ex * s.y - ey * s.x) > this.def.beamHalfWidth * this.stats.width * this.mod('widthMul', 1) + t.radius;
    return s;
  }

  seek(dt) {
    const s = this.def.seeker, { player, enemies } = this.ctx, main = this.beams[0].target, R2 = (s.range * this.area) ** 2, px = player.x, py = player.y + MUZZLE_Y;
    const fits = (e) => !e.dead && e !== main && !e.boss && e.def.behavior && e.def.behavior.type === 'blink' && inView(player, e) && (e.x - px) ** 2 + (e.y - py) ** 2 <= R2;
    while (this.seekers.length < s.count) this.seekers.push({ e: null, serial: 0, parts: null });
    for (const k of this.seekers) if (k.e && (k.e.serial !== k.serial || !player.alive || !fits(k.e))) this.dropSeeker(k);
    this.seekAt -= dt;
    if (this.seekAt <= 0 && player.alive) {
      this.seekAt = 0.1;
      for (const k of this.seekers) {
        if (k.e) continue;
        let best = null, bestD = Infinity; // 刚落地的先照，其次最近的
        for (const e of enemies.list) {
          if (!fits(e) || this.seekers.some((q) => q.e === e)) continue;
          const d = (e.x - px) ** 2 + (e.y - py) ** 2 - (e.spotT > 0 ? 1e7 : 0);
          if (d < bestD) { bestD = d; best = e; }
        }
        if (!best) break;
        k.e = best;
        k.serial = best.serial;
        this.seeks = (this.seeks || 0) + 1; // 测试脚本读取
      }
    }
    this.seekT -= dt;
    const beat = this.seekT <= 0;
    if (beat) this.seekT = s.tick * player.stats.cooldownMul;
    for (const k of this.seekers) {
      if (!k.e) continue;
      if (beat) this.hit(k.e, this.stats.dps * s.mul * s.tick * player.stats.damageMul, px, py, 0, { small: true, noTrait: true, pctHp: 0 });
      if (k.e.dead) { this.dropSeeker(k); continue; }
      if (!k.parts) {
        const add = (key, depth, tint) => this.ctx.scene.add.image(0, 0, key).setDepth(depth).setBlendMode(ADD).setTint(tint);
        k.parts = [add('beam', DEPTH.projectile + 1.2, this.id === 'vacuum' ? 0xffd23f : this.palette.color).setOrigin(0, 0.5), add('beam', DEPTH.projectile + 1.3, 0xffffff).setOrigin(0, 0.5), add('glow', DEPTH.effect, 0xffe9a8)];
      }
      const dx = k.e.x - px, dy = k.e.y - py, d = Math.hypot(dx, dy) || 1, a = Math.atan2(dy, dx), w = 0.55 + 0.08 * Math.sin(this.time * 40), [glow, core, spot] = k.parts;
      glow.setVisible(true).setPosition(px, py).setRotation(a).setScale(d / BEAM_TEX_W, w).setAlpha(0.9);
      core.setVisible(true).setPosition(px, py).setRotation(a).setScale(d / BEAM_TEX_W, w * 0.35).setAlpha(1);
      spot.setVisible(true).setPosition(k.e.x, k.e.y).setScale(0.42).setAlpha(0.9);
    }
  }

  dropSeeker(k) {
    k.e = null;
    if (k.parts) for (const o of k.parts) o.setVisible(false);
  }

  // 离玩家最近、且没被其他光束锁定的敌人；精英 / Boss 优先（范围内有就挑最近的精英 / Boss），刚在亮出来的落点落地的瞬移怪一样优先（spotT，behaviors.js）。
  // 闪电束：潮湿的敌人优先（距离按 WET_PRIORITY 缩短）。vipOnly：只找精英 / Boss
  pickTarget(range, vipOnly = false, beam = this.beams[0]) {
    if (this.glides) return this.pickNear(range, vipOnly, beam);
    const { player, enemies } = this.ctx;
    let best = null;
    let bestD = Infinity;
    let bestVip = null;
    let bestVipD = Infinity;
    const wetFirst = this.fused === 'thunder';
    const r2 = range * range;
    for (const e of enemies.list) {
      if (e.dead || e._laserLock || !inView(player, e)) continue;
      const d0 = (e.x - player.x) ** 2 + (e.y - player.y) ** 2;
      if (d0 > r2) continue;
      const d = wetFirst && e.wet > 0 ? d0 * WET_PRIORITY * WET_PRIORITY : d0;
      if (e.elite || e.boss || e.spotT > 0) {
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
    // ES-VFX-TRIO-C · 只在真实附着节拍上采样颜色，副本不影响武器状态。
    if (this.fused === 'wind' && hits.length) {
      b.flowTints = els.slice();
      b.tintAt = this.ctx.scene.run.time;
    }
    const c = this.ctx.combat;
    const tr = c.traits;
    const amount = dmg * (every / tick) * 0.5; // 状态强度按这段时间伤害的一半算（灼烧 / 中毒每层 dps 由此折算）
    // 整条线都打的射线：元素只挂给锁定的那只和最近的几只，不然一线的怪全带满
    const most = this.mod('infuseMax', 0), { x: ox, y: oy } = this.ctx.player, on = most && hits.length > most ? [hits[0], ...hits.slice(1).sort((p, q) => (p.x - ox) ** 2 + (p.y - oy) ** 2 - (q.x - ox) ** 2 - (q.y - oy) ** 2)].slice(0, most) : hits;
    this.infused = on.length; // 测试脚本读取
    for (const e of on) {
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
      const savedOk = saved && !saved.dead && saved.serial === b.savedSerial && (saved.x - px) ** 2 + (saved.y - py) ** 2 <= (range * 1.15) ** 2
        && inView(player, saved, VIEW_KEEP);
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
    if (b.target !== t) {
      const had = b.focusT || 0;
      b.focusT = had * this.mod('focusKeep', 0); // 换目标：专注清零（觉醒"余辉"保留一部分）
      // 闪电束成长（ES-GROW-01）：主光束换到谁都留一些；分出去的只在转向精英 / 首领时留。丢了目标 1 秒内接上也算
      if (b.target) { b.lastFocus = had; b.lastAt = this.time; }
      const keep = !t ? 0 : b === this.beams[0] ? this.mod('mainKeep', 0) : t.elite || t.boss ? this.mod('sideKeep', 0) : 0;
      if (keep > 0 && b.lastFocus > 0 && this.time - b.lastAt < 1) b.focusT = Math.max(b.focusT, b.lastFocus * keep);
      // 灼星深化「守焦」：断开的那一只几秒内又照上，专注接着算；换别的怪不算
      const wait = this.mod('relock', 0);
      if (wait > 0) {
        if (b.target && had > 0 && !(b.gone && this.time - b.gone.at <= wait && b.gone.focus > had)) b.gone = { e: b.target, serial: b.target.serial, focus: had, at: this.time };
        if (t && b.gone && b.gone.e === t && b.gone.serial === t.serial && this.time - b.gone.at <= wait) { b.focusT = Math.max(b.focusT, b.gone.focus); this.relocks = (this.relocks || 0) + 1; }
      }
    }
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
    if (b.vacuumArt) b.vacuumArt.hide();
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
      this.hit(e, dmg * this.mod('faultMul', 1), e.x - uy * sgn * 10, e.y + ux * sgn * 10, 0, { small: true, noTrait: true, ground: true });
      if (e.dead || combat.aloft(e)) continue;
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
    if (b.rockT > 1e-6) return;
    b.rockT += every; // 零头留到下一次（同 toxDrop）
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
    this.hit(t, dmg * this.mod('rockMul', 1.5), px, py, 0, { noTrait: true, ground: true });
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
    b.toxT = (b.toxT ?? tick) - tick;
    if (b.toxT > 1e-6) return;
    b.toxT += every; // 零头留到下一滩：光束一下一下结算，冷却缩短后除不尽，每滩都要多等一下，反而滴得少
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
    for (const b of this.beams) { this.hide(b); b.steer = null; }
    for (const k of this.seekers) this.dropSeeker(k);
    if (this.spikes) this.spikes.releaseAll();
    if (this.pools) this.pools.forEachActive((p) => { p.lit.setVisible(false); this.pools.release(p); });
    this.muzzle.setVisible(false);
  }
}

// 光暗合成技能 · 真空射线（用户：真空射线给光暗融合）：激光和虚空都被消耗，变成紫色的强化光束（数值在 config/weapons.js vacuum）。
// 效果来自融合 mods：光束两侧的敌人被吸到光束上（暗 = 吸）、穿透、路径扩散、最大生命百分比伤害。
/**
 * 试验「吞光吐光」（gulp，默认关；负责人 2026-12-28：「效果是不是有必要重新设计 …一开始是把光风的给拿过来了」）：
 *   吞：照着怪的时候每一下少打 keep 那么多，攒起来，两侧的怪照旧被吸到线上；每 every 秒吐一次：
 *   吐：整条光束上的怪一起挨攒下的伤害（锁定的那只全额，其余 × side），不限只数。换目标、短暂没目标都不丢。
 *   打开后去掉「路径上的状态扩散」——那是疾风射线（光 + 风）的本事。
 * @module M03
 * @feature ES-GULP-01
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 试验没打开时数值和原来一样；对锁定的那只总伤害不变（攒多少吐多少）；吐光不推、不眩晕、不加百分比生命伤害
 * @depends config/weapons.js（vacuum.gulp）, systems/trials.js（gulp）, systems/vacuum-art.js
 * @verify tools/test/check-gulp.mjs
 * @evidence docs/art/vacuum-v4.md
 * @completed pending
 */
export class Vacuum extends Laser {
  constructor(ctx) {
    super(ctx, 'vacuum');
    this.gulpT = 0;   // 吞了多久
    this.gulpDmg = 0; // 攒了多少
  }

  // 光往哪流：平时往外射；试验 backflow 往回收；吞吐的时候，吞是往回、吐是往外
  flowDir(since) {
    if (this.gulpOn) return since < this.def.gulp.show ? 1 : -1;
    return Trials.on(this.ctx.scene.run, 'backflow') ? -1 : 1;
  }

  get gulpOn() { return Trials.on(this.ctx.scene.run, 'gulp'); }

  // 返回这一下还打几成
  swallow(full, tick, hit) {
    if (!hit) return 1;
    const g = this.def.gulp;
    this.gulpT += tick;
    this.gulpDmg += full * g.keep;
    return 1 - g.keep;
  }

  spit(t, px, py, ux, uy, len) {
    if (this.beams[0].steer && this.beams[0].steer.off) return; // 还在转：转到了再吐
    const g = this.def.gulp, amount = this.gulpDmg, half = g.half * this.area, mx = px + ux * len * 0.5, my = py + uy * len * 0.5, line = [];
    this.gulpT = 0;
    this.gulpDmg = 0;
    this.spitAt = this.time;
    for (const e of this.ctx.grid.queryCircle(mx, my, len * 0.5 + half + 40, this._near)) {
      const ex = e.x - px, ey = e.y - py, along = ex * ux + ey * uy;
      if (!e.dead && along > -10 && along < len && Math.abs(ex * uy - ey * ux) <= half + e.radius) line.push(e);
    }
    if (!t.dead && !line.includes(t)) line.push(t);
    for (const e of line) this.hit(e, amount * (e === t ? 1 : g.side), px, py, 0, { pctHp: 0 });
    this.spits = (this.spits || 0) + 1; // 测试脚本读取
    this.lastSpit = { amount, n: line.length };
    Sound.play('hole');
  }
}
