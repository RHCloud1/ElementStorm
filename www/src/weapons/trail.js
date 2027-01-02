// 路径类技能（当前用于 毒 · 毒沼路径）：玩家每移动 step 像素在脚下留下一团，持续 duration 秒；每团每 tick 秒伤害范围内的敌人并附带元素。
// 站着不动不会产生新的——要走位，不能完全挂机。元素换成火时就是燃烧路径（曾经用过）。
// 外观：暗色底（毒 = 黑绿沼底 / 火 = 烧焦地面，普通混合）+ 元素色微光（ADD，亮度 def.glow）+ 气泡或火苗，画在怪物下面。
import { Pool } from '../core/pool.js';
import { DEPTH } from '../config/game.js';
import { WeaponBase } from './weapon-base.js';
import { fxRand } from '../core/rng.js';
import { TRAITS } from '../config/elements.js';
import { partCd } from '../config/weapons.js';

const ADD = Phaser.BlendModes.ADD;
const MAX_PATCHES = 160;
const JUMP = 6; // 一帧挪了这么多个 step 以上：不是走过去的（传送、读档），路上不铺

export class Trail extends WeaponBase {
  constructor(ctx) {
    super(ctx, 'trail');
    const scene = ctx.scene;
    this.pool = new Pool(() => {
      const f = scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow - 1).setBlendMode(ADD);
      f.base = scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow - 2); // 沼底：普通混合的暗色
      f.core = scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow - 1).setBlendMode(ADD);
      return f;
    }, MAX_PATCHES);
    this.lastX = ctx.player.x;
    this.lastY = ctx.player.y;
    this.moved = 0;
    this._near = [];
  }

  update(dt) {
    const { player } = this.ctx;
    this.walk(player);
    this.updatePatches(dt);
    if (this.mod('mireSlow', 0) > 0) this.updateMire(dt);
  }

  /**
   * 沿着走过的路每 step 像素铺一滩：多走的零头留到下一滩，一帧跨过几段就补几滩，落点按走的路线排。
   * 以前跨过 step 就清零，零头白丢，帧率越低丢得越多（30 帧每 8 像素一跳，26 像素要走满 31 像素才铺）。
   * @module M03
   * @feature ES-TRAIL-01
   * @owner Claude（任务 T-185）
   * @status REVIEW
   * @contract 同一条路线 30 / 60 / 120 帧铺的滩数差不超过 1；站着不铺；倒下时、传送和读档挪的那一下不铺；每滩伤害和结算间隔不变
   * @depends config/weapons.js trail.step
   * @verify tools/test/check-trail-step.mjs
   * @evidence pending
   * @completed pending
   */
  walk(player) {
    const { step } = this.def, x0 = this.lastX, y0 = this.lastY, dx = player.x - x0, dy = player.y - y0, d = Math.hypot(dx, dy);
    this.lastX = player.x;
    this.lastY = player.y;
    if (!player.alive || d > step * JUMP || d === 0) return;
    let at = step - this.moved; // 这一帧走到多远该铺下一滩
    for (; at <= d; at += step) this.drop(x0 + (dx * at) / d, y0 + (dy * at) / d + 18); // 脚下
    this.moved = Math.max(0, step - (at - d));
  }

  /**
   * 毒守（觉醒路线 poison.defense）：蚀足 → 迟滞带（设计指导 §2，框架版，正式版暂不发卡）。
   * 敌人在毒沼里连续待够 mireDelay 秒后被黏住减速 mireSlow；离开毒沼后黏着值很快回落（3 倍速），减速随之消失。
   * 依赖走位铺路：站桩时毒沼只在脚下，收益低。控制乘韧性（ccMul）。
   * @module M03
   * @feature ES-POISON-01.a
   * @owner Claude（主要开发者，直接推 main）
   * @status IN_PROGRESS
   * @contract 只减速、不定身；离开毒沼后迅速恢复；韧性越高减速越弱
   * @depends M01/poison.defense
   * @verify tools/test/check-frame.mjs（poison）
   * @evidence pending
   * @completed pending
   */
  updateMire(dt) {
    const { enemies } = this.ctx;
    const inside = new Set();
    this.pool.forEachActive((f) => {
      for (const e of this.ctx.grid.queryCircle(f.x, f.y, f.r, this._near)) if (!e.dead && !e.high) inside.add(e);
    });
    const delay = this.mod('mireDelay', 0.8);
    const slow = this.mod('mireSlow', 0.35);
    for (const e of enemies.list) {
      if (e.dead) continue;
      if (inside.has(e)) e.mireT = (e.mireT || 0) + dt;
      else if (e.mireT) e.mireT = Math.max(0, e.mireT - dt * 3);
      if ((e.mireT || 0) >= delay) {
        if (!e.mired) { e.mired = true; this.mires = (this.mires || 0) + 1; }
        e.fieldSlow = Math.max(e.fieldSlow || 0, slow); // 韧性在 status.update 里统一打折
        e.fieldSlowT = Math.max(e.fieldSlowT || 0, 0.15);
      } else e.mired = false;
    }
  }

  formStats() {
    if (!(this.mod('mireSlow', 0) > 0)) return null;
    return `蚀足黏住敌人 ${this.mires || 0} 次`;
  }

  drop(x, y) {
    const f = this.pool.obtain();
    if (!f) return;
    const { player } = this.ctx;
    const s = this.stats;
    const pal = this.palette;
    f.r = s.radius * player.stats.areaMul * this.mod('radiusMul', 1);
    f.life = s.duration * this.mod('lifeMul', 1);
    f.maxLife = f.life;
    f.tickT = 0;
    f.fresh = true;
    f.dmg = s.damage * player.stats.damageMul;
    f.seed = fxRand() * 10;
    f.uid = this.patchSeq = (this.patchSeq || 0) + 1; // 毒专精「深蚀」：区分新毒斑
    f.setPosition(x, y).setTint(pal.color).setScale((f.r * 2.4) / 128);
    f.base.setPosition(x, y).setTint(pal.dark ?? pal.scorch ?? 0x000000).setScale((f.r * 2.6) / 128, (f.r * 2.0) / 128).setVisible(true);
    f.core.setPosition(x, y).setTint(pal.core).setScale((f.r * 0.9) / 128).setVisible(true);
    if (!this.flames || this.flamesFor !== pal) {
      this.flamesFor = pal;
      this.flames = pal.dark !== undefined
        ? this.ctx.combat.emitter('ember', pal.core, { speed: 22, life: 850, scale: 0.6, gravityY: -25 })  // 毒：慢慢冒的气泡
        : this.ctx.combat.emitter('ember', pal.color, { speed: 30, life: 620, scale: 0.95, gravityY: -200 }); // 火：往上飘的火苗
    }
  }

  release(f) {
    f.core.setVisible(false);
    f.base.setVisible(false);
    this.pool.release(f);
  }

  updatePatches(dt) {
    const near = this._near;
    const tick = this.def.tick * partCd(this.ctx.player.stats.cooldownMul, this.dv('hasteGain') ?? 1); // 纯毒只吃一半（ES-HASTE-03）。 冷却缩短 = 毒得更勤，每一下不变（ES-HASTE-01，说明在 laser.js）；铺多密、留多久不变
    const deep = this.mod('patchStack', 0) > 0;
    const one = this.dv('stack') === 'one'; // 纯毒 / 融合各用各的
    this.time = (this.time || 0) + dt;
    this.pool.forEachActive((f) => {
      f.life -= dt;
      f.tickT -= dt;
      const fade = Math.min(1, f.life / 0.6) * Math.min(1, (f.maxLife - f.life) / 0.15);
      const flick = 0.8 + Math.sin(f.life * 18 + f.seed) * 0.12 + fxRand() * 0.08;
      const glow = this.def.glow ?? 0.3;
      f.setAlpha(glow * fade * flick);
      f.base.setAlpha(0.7 * fade);
      f.core.setAlpha(glow * 0.7 * fade * flick);
      if (fxRand() < 0.16) this.flames.emitParticleAt(f.x + (fxRand() - 0.5) * f.r * 1.4, f.y + (fxRand() - 0.5) * f.r * 0.8, 1);
      if (f.tickT <= 0) {
        // 每滩毒的结算时刻错开（ES-HASTE-03）：走路每 7 帧铺一滩，间隔正好是 7 的倍数时（28 帧）几十滩会挤在四个时刻一起结算，
        // 怪穿过去容易漏吃，拿了冷却反而杀得慢。铺下那一下马上打，之后按各自的时刻走；融合每滩各打各的，不用错
        // 纯毒的下一次从原定的时刻算，不从这一帧算。融合照旧从这一帧算：改了会平白强 7%（T-185）
        if (!one) f.tickT = tick;
        else if (f.fresh) { const d = ((((f.uid * 0.618034) % 1) * tick - this.time) % tick + tick) % tick; f.tickT = d > 1e-3 ? d : tick; }
        else { f.tickT += tick; if (f.tickT <= 0) f.tickT = tick; }
        f.fresh = false;
        for (const e of this.ctx.grid.queryCircle(f.x, f.y, f.r, near)) {
          if (e.dead || e.high) continue;
          if (!one || this.oneDue(e, tick)) this.hit(e, f.dmg, f.x, f.y, 0, { small: true });
          if (!e.dead && deep) this.deepen(e, f);
        }
      }
      if (f.life <= 0) this.release(f);
    });
  }

  // stack = 'one'：几团叠在一起，同一只怪每 tick 秒只吃一团（怪会回收再用，按编号认）
  oneDue(e, tick) {
    const m = this.nextHit || (this.nextHit = new Map());
    const k = m.get(e);
    if (k && k.serial === e.serial && this.time < k.at) return false;
    const on = k && k.serial === e.serial && this.time - k.at < tick; // 一直踩着：接着原来的时刻排（T-185）
    m.set(e, { serial: e.serial, at: on ? k.at + tick : this.time + tick - 0.02 });
    return true;
  }

  /**
   * 毒专精「深蚀」（ES-SPEC-01）：敌人被一团新的毒沼结算时额外叠 patchStack 层中毒（单敌间隔 ≥ patchGap 秒），
   * 中毒持续时间 +patchLinger 秒（离开毒沼后多留一会儿）。按毒沼结算间隔触发，不会每帧刷新；上限沿用 10 层。
   * 表现：叠层时脚底一圈亮绿酸纹。
   */
  deepen(e, f) {
    if (e.deepSer !== e.serial) { e.deepSer = e.serial; e.deepPatch = 0; e.deepNext = 0; }
    if (e.deepPatch === f.uid || this.time < e.deepNext) return;
    e.deepPatch = f.uid;
    e.deepNext = this.time + this.mod('patchGap', 0.5);
    const t = TRAITS.poison;
    const combat = this.ctx.combat;
    const status = combat.status;
    const per = e.poisonPer || f.dmg * t.ratio;
    for (let k = 0; k < this.mod('patchStack', 1); k++) status.poisonStack(e, per, t.time * status.poisonMul + this.mod('patchLinger', 1), t.maxStacks); // 研修只放大基础段（T-045）
    this.deepStacks = (this.deepStacks || 0) + 1; // 测试脚本读取
    combat.burst(e.x, e.y + (e.radius || 10) * 0.6, 0xb8ff5a, 2, 'spark', { speed: 70, life: 240, scale: 0.5, gravityY: -80 });
  }

  // 被融合消耗时清理画面上的火焰
  destroy() {
    this.pool.forEachActive((f) => this.release(f));
  }
}
