// 电 · 连锁闪电：击中最近的敌人，然后在附近敌人之间弹跳，每跳伤害衰减；命中的敌人感电。
// 闪电是瞬发的，没有飞行物；外观用 combat.bolt() 画折线（外层宽光 + 白热细芯）。
// 弹跳本身就是电的"连锁"特性，所以未融合时命中不再额外放电弧（noTrait），只挂感电；
// 融合后（炎链/冰链/水雷链/风雷链）每跳附带融合元素的特性。
import { WeaponBase } from './weapon-base.js';
import { blockSegment } from '../systems/shotblock.js';
import { ELEMENTS } from '../config/elements.js';
import { WET_PRIORITY } from '../config/elements.js';
import { DEPTH } from '../config/game.js';
import { rand, fxRand } from '../core/rng.js';
import { inView } from '../core/view.js';
import { SEALS } from '../config/seals.js';

export class ChainLightning extends WeaponBase {
  constructor(ctx) {
    super(ctx, 'chain');
    this.timer = 0.5;
    this._near = [];
    this._hit = new Set();
  }

  update(dt) {
    const { player } = this.ctx;
    this.time = (this.time || 0) + dt; // 实验 expChargeStun 的冷却计时
    this.timer -= dt;
    if (this.timer <= 0 && player.alive) {
      if (this.fire()) {
        this.timer = this.stats.cooldown * player.stats.cooldownMul;
        this.queueSky();
      } else this.timer = 0.1;
    }
    this.skyStrikes(dt);
    if (this.mod('chargeStore', 0) > 0) this.updateCharge(dt);
  }

  /**
   * 电守（觉醒路线 thunder.defense）：蓄电 → 回路。
   * 一觉：电荷格空着时，一次释放的最后一跳（有下一个目标可跳时）不打出去，存成 1 格电荷（上限 1）；
   *       有敌人进入 chargeGuard 范围就立刻从主角身边劈向最近的那只；chargeHold 秒没用就劈屏幕内随机一只普通敌人。
   * 二觉：放电命中后沿附近感电的敌人折返一次（只一次）。放电本身不会重新充能（只有普通连锁的最后一跳能充）。
   * 外观（先做功能）：有电荷时主角身边一粒紫白电光，放掉后熄灭。
   * @module M03
   * @feature ES-BAL-01.a
   * @owner Claude（主要开发者，直接推 main）
   * @status REVIEW
   * @contract 电荷最多 1 格；放电不充能；回路每次放电最多折返一次；读档保留电荷和计时（防读档套利）
   * @depends M01/thunder.defense, M04/hit
   * @verify tools/test/check-forms.mjs（thunderDefense）
   * @evidence pending
   * @completed pending
   */
  updateCharge(dt) {
    const { player, scene, enemies, grid, combat } = this.ctx;
    if (!this.chargeOrb) {
      this.chargeOrb = scene.add.image(0, 0, 'glow').setDepth(DEPTH.player + 2).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
      this.charge = this.charge || 0;
      this.chargeStored = this.chargeStored || 0;
      this.chargeUsed = this.chargeUsed || 0;
      this.chargeLoops = this.chargeLoops || 0;
    }
    const on = this.charge > 0 && player.alive;
    this.chargeOrb.setVisible(on);
    if (!on) return;
    const t = scene.time.now / 1000;
    this.chargeOrb.setPosition(player.x + Math.cos(t * 4) * 30, player.y - 14 + Math.sin(t * 4) * 12)
      .setTint(0xe8dcff).setScale(0.22 + Math.sin(t * 20) * 0.03).setAlpha(0.9);
    this.chargeT -= dt;
    const guardR = this.mod('chargeGuard', 160) * player.stats.areaMul;
    let target = null;
    let bestD = guardR;
    for (const e of grid.queryCircle(player.x, player.y, guardR, this._near)) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - player.x, e.y - player.y);
      if (d < bestD) {
        bestD = d;
        target = e;
      }
    }
    if (!target && this.chargeT <= 0) {
      const view = scene.cameras.main.worldView;
      const pool = enemies.list.filter((e) => !e.dead && !e.boss && view.contains(e.x, e.y));
      if (pool.length) target = pool[(rand() * pool.length) | 0];
      else this.chargeT = 0.3;
    }
    if (target) this.discharge(target, !!bestD && bestD < guardR);
  }

  discharge(target, guard) {
    const { player, combat, grid } = this.ctx;
    const pal = this.palette;
    this.charge = 0;
    this.chargeUsed++;
    if (guard) this.chargeGuardHits = (this.chargeGuardHits || 0) + 1;
    const dmg = this.stats.damage * player.stats.damageMul * this.mod('chargeMul', 1.6);
    combat.bolt(player.x, player.y - 10, target.x, target.y, 0xe8dcff, pal.core, 1.2);
    const tx = target.x;
    const ty = target.y;
    const serial = target.serial;
    this.hit(target, dmg, player.x, player.y, 80, { noTrait: !this.fused });
    if (!target.dead) combat.status.shock(target);
    // 实验（第三轮对照，默认关）：expChargeStun 秒——被近敌触发的放电打断第一只普通怪，同一只 1.5 秒内只打断一次；超时放电不打断
    const stun = this.mod('expChargeStun', 0);
    if (stun > 0 && guard && !target.dead && !target.elite && !target.boss) {
      const now = this.time || 0;
      if (!(now - (target.chargeStunAt ?? -1e9) < 1.5)) {
        target.chargeStunAt = now;
        combat.status.stun(target, stun);
        this.chargeStuns = (this.chargeStuns || 0) + 1;
      }
    }
    if (this.mod('chargeLoop', 0) <= 0) return;
    // 回路：沿附近感电的敌人折返一次
    let next = null;
    let bestD = this.mod('chargeLoopRange', 220) * player.stats.areaMul;
    for (const e of grid.queryCircle(tx, ty, bestD, this._near)) {
      if (e.dead || e.serial === serial || !(e.shock > 0)) continue;
      const d = Math.hypot(e.x - tx, e.y - ty);
      if (d < bestD) {
        bestD = d;
        next = e;
      }
    }
    if (!next) return;
    this.chargeLoops++;
    combat.bolt(tx, ty, next.x, next.y, 0xe8dcff, pal.core, 1.0);
    this.hit(next, dmg * 0.8, tx, ty, 40, { noTrait: !this.fused });
    if (!next.dead) combat.status.shock(next);
  }

  formStats() {
    if (!(this.mod('chargeStore', 0) > 0)) return null;
    const s = `蓄电 ${this.chargeStored || 0} 次，放电 ${this.chargeUsed || 0} 次（先手击中近敌 ${this.chargeGuardHits || 0} 次）`;
    return this.mod('chargeLoop', 0) > 0 ? `${s}，回路折返 ${this.chargeLoops || 0} 次` : s;
  }

  destroy() {
    if (this.chargeOrb) this.chargeOrb.setVisible(false);
    this.charge = 0;
  }

  saveState() {
    return this.mod('chargeStore', 0) > 0 ? { charge: this.charge || 0, chargeT: this.chargeT || 0 } : undefined;
  }

  loadState(st) {
    if (!st) return;
    this.charge = Math.min(1, st.charge || 0);
    this.chargeT = st.chargeT || 0;
  }

  // 天雷（电的第二档觉醒）：
  //   12-12 用户：电的大招没看出效果 → 全图随机召唤闪电劈向地面
  //   12-13 用户：终极形态应该保留普通闪电，并随即召唤天雷 → 普通连锁闪电照常打；每放一次连锁闪电，
  //   紧接着从天上劈下 skyPerCast 道天雷（间隔 0.09 秒），各自重新选目标（屏幕内首领优先，其次精英，再随机普通怪，见 skyBolt）；
  //   另外每 skyStrike 秒还有一道背景天雷（没在放闪电时也有雷）。每道：半径 skyRadius 范围伤害 + 感电
  queueSky() {
    const n = this.mod('skyPerCast', 0);
    if (n <= 0) return;
    const q = this.skyQueue || (this.skyQueue = []);
    for (let i = 0; i < n; i++) q.push(0.06 + i * 0.09);
  }

  skyStrikes(dt) {
    const every = this.mod('skyStrike', 0);
    const q = this.skyQueue;
    // 只配了 skyPerCast（没有背景天雷，例如第三轮对照的「一觉每次施法 1 道预雷」）：队列照样处理
    if (every <= 0 && q && q.length && this.ctx.player.alive) {
      for (let i = q.length - 1; i >= 0; i--) {
        q[i] -= dt;
        if (q[i] <= 0) { q.splice(i, 1); this.skyBolt(); }
      }
      return;
    }
    if (every <= 0 || !this.ctx.player.alive) return;
    if (q) {
      for (let i = q.length - 1; i >= 0; i--) {
        q[i] -= dt;
        if (q[i] <= 0) {
          q.splice(i, 1);
          this.skyBolt();
        }
      }
    }
    this.skyT = (this.skyT ?? every) - dt;
    if (this.skyT > 0) return;
    this.skyT = every * this.ctx.player.stats.cooldownMul;
    this.skyBolt();
  }

  skyBolt() {
    const { scene, enemies, grid, combat, player } = this.ctx;
    const view = scene.cameras.main.worldView;
    const inView = enemies.list.filter((e) => !e.dead && view.contains(e.x, e.y));
    let x;
    let y;
    // 第四轮评审（docs/art/element-review-04.md ES-VFX-04）：每道天雷重新选目标，Boss 优先，其次精英，再随机普通怪；
    // 落点主目标吃 skyMainMul（首测 1.65），周边仍是 skyMul，主目标只算一次——补单体、不全屏增伤
    let tgt = null;
    if (inView.length) {
      const bosses = inView.filter((e) => e.boss);
      const elites = bosses.length ? bosses : inView.filter((e) => e.elite);
      const pool = elites.length ? elites : inView;
      tgt = pool[(rand() * pool.length) | 0];
      x = tgt.x;
      y = tgt.y;
    } else {
      x = view.x + rand() * view.width;
      y = view.y + rand() * view.height;
    }
    // ES-VFX-23 · 天雷独立紫色，地面连锁与炎链沿用原色。
    const pal = { color: 0x950aff, core: 0xd27aff };
    combat.bolt(x + (fxRand() - 0.5) * 60, y - 420, x, y, pal.color, pal.core, 1.4);
    combat.flash(x, y, 150, pal.color, 0.9, 200);
    combat.shockwave(x, y, this.mod('skyRadius', 70) * player.stats.areaMul, pal.core);
    combat.burst(x, y, pal.core, 8, 'spark', { speed: 280, life: 260, scale: 0.8 });
    const R = this.mod('skyRadius', 70) * player.stats.areaMul;
    const base = this.stats.damage * player.stats.damageMul;
    const dmg = base * this.mod('skyMul', 1);
    if (tgt && !tgt.dead) {
      this.hit(tgt, base * this.mod('skyMainMul', 1.65), x, y, 0, { noTrait: true });
      if (!tgt.dead) combat.status.shock(tgt);
      this.skyMainHits = (this.skyMainHits || 0) + 1;
    }
    for (const e of grid.queryCircle(x, y, R, this._near2 || (this._near2 = []))) {
      if (e.dead || e === tgt) continue;
      this.hit(e, dmg, x, y, 0, { small: true, noTrait: true });
      if (!e.dead) combat.status.shock(e);
    }
    this.skyCount = (this.skyCount || 0) + 1; // 测试脚本读取
  }

  // 离玩家最近且还没被这一轮闪电打过的敌人。只打屏幕里的（负责人 12-24：还没看到怪就已经死了）
  firstTarget() {
    const { player, enemies } = this.ctx;
    let best = null;
    const range = this.dv('range') * this.reach;
    let bestD = Infinity;
    for (const e of enemies.list) {
      if (e.dead || this._hit.has(e) || !inView(player, e)) continue;
      const d0 = (e.x - player.x) ** 2 + (e.y - player.y) ** 2;
      if (d0 > range * range) continue;
      const d = e.wet > 0 ? d0 * WET_PRIORITY * WET_PRIORITY : d0; // 优先潮湿的
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  nextTarget(x, y) {
    const { player, grid, combat, scene } = this.ctx, act = scene.actives, rods = act && act.rods && act.rods.size ? act : null; // 引雷针（T-127）：天雷麻住的优先
    const near = grid.queryCircle(x, y, this.dv('bounceRange') * this.reach * combat.traits.arcMul, this._near); // arcMul：电研修特性（T-044）
    let best = null;
    let bestD = Infinity;
    for (const e of near) {
      if (e.dead || this._hit.has(e) || !inView(player, e)) continue;
      const d0 = (e.x - x) ** 2 + (e.y - y) ** 2;
      let d = e.wet > 0 ? d0 * WET_PRIORITY * WET_PRIORITY : d0; // 优先潮湿的
      if (rods && rods.isRod(e)) d *= 1e-4;
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  fire() {
    const { player, combat } = this.ctx;
    const chains = this.stats.chains + player.stats.projectileBonus + this.mod('chainsAdd', 0);
    this.newCast();
    this._hit.clear();
    let fired = false;
    // 电守：电荷格空着时，这次释放的最后一道闪电的最后一跳存成电荷
    this.withhold = this.mod('chargeStore', 0) > 0 && !(this.charge > 0);
    for (let c = 0; c < chains; c++) {
      const first = this.firstTarget();
      if (!first) break;
      fired = true;
      this.lastChain = c === chains - 1;
      this.strike(player.x, player.y - 10, first);
    }
    this.withhold = false;
    if (fired) combat.flash(player.x, player.y - 10, 60, this.mod('boltColor', this.palette.color), 0.7, 140);
    return fired;
  }

  fireBurst(x, y, dmg, r) {
    const { grid, combat, player } = this.ctx;
    const R = r * player.stats.areaMul;
    // 用户 12-12：火的主要效果就是爆炸（范围伤害），电火电到的就会爆炸 → 每个被电到的敌人都炸开
    combat.explosion(x, y, R, 'fire');
    combat.shockwave(x, y, R, ELEMENTS.fire.color);
    combat.burst(x, y, ELEMENTS.fire.core, 10, 'ember', { speed: 220, life: 420, scale: 1, gravityY: -120 });
    for (const e of grid.queryCircle(x, y, R, this._near2 || (this._near2 = []))) {
      if (!e.dead) this.hit(e, dmg, x, y, 60, { small: true });
    }
  }

  // 从 (x, y) 打到 target，然后继续弹跳
  strike(x, y, target) {
    const { player, combat } = this.ctx;
    const pal = this.palette;
    const targets = this.stats.targets + this.mod('targetsAdd', 0);
    let dmg = this.stats.damage * player.stats.damageMul;
    let fromX = x;
    let fromY = y;
    let t = target;
    let free = 0; // 引雷针（T-127）：跳到中继不占跳数，一道最多 SEALS.thunder.free 次
    const act = this.ctx.scene.actives, rods = act && act.rods && act.rods.size ? act : null;
    for (let i = 0; i < targets && t; i++) {
      if (rods && i > 0 && free < SEALS.thunder.free && rods.isRod(t)) { free++; i--; this.rodHops = (this.rodHops || 0) + 1; }
      if (this.withhold && this.lastChain && i === targets - 1 && i > 0) {
        // 最后一跳有目标可跳 → 不打出去，存成 1 格电荷
        this.charge = 1;
        this.chargeT = this.mod('chargeHold', 2);
        this.chargeStored = (this.chargeStored || 0) + 1;
        break;
      }
      this._hit.add(t);
      // 炎链（用户：电火的闪电改成橙色）：mods boltColor / boltCore 覆盖闪电颜色
      const bc = this.mod('boltColor', pal.color);
      if (this.fused === 'ice' || this.fused === 'void') this.ctx.scene.elementArt.trio.add({ rift: this.fused === 'void', x0: fromX, y0: fromY, x: t.x, y: t.y });
      else combat.bolt(fromX, fromY, t.x, t.y, bc, this.mod('boltCore', pal.core), i === 0 ? 1.25 : 1.0, undefined, this.mod('boltEdge', 0));
      combat.flash(t.x, t.y, 70, bc, 0.8, 160);
      combat.burst(t.x, t.y, pal.core, 3, 'spark', { speed: 260, life: 220, scale: 0.7 });
      // 先记下位置：这一击可能打死它（对象会被回收）
      const tx = t.x;
      const ty = t.y;
      this.hit(t, dmg, fromX, fromY, 40, { noTrait: !this.fused });
      if (!t.dead && !this.fused) combat.status.shock(t);
      // 冰链：每跳必定短暂冻结
      if (!t.dead && this.mod('bounceFreeze', 0) > 0) combat.status.freeze(t, this.mod('bounceFreeze', 0));
      // 炎链：每跳在目标处炸开一团火（伤害 + 点燃周围）
      const burst = this.mod('bounceBurst', 0);
      if (burst > 0) this.fireBurst(tx, ty, dmg * this.mod('burstMul', 0.4), burst);
      if (this.hasElement('ice')) blockSegment(this.ctx.scene, fromX, fromY, tx, ty, 26); // 冰：闪电路径挡子弹
      fromX = tx;
      fromY = ty;
      dmg *= this.def.falloff;
      t = this.nextTarget(tx, ty);
    }
    // 电专精「余震」（ES-SPEC-01）：主链末端分成 Y 形双叉，各打一个这一轮没被打过的目标（forkMul），不递归、不再分叉
    const forks = this.mod('forkCount', 0);
    if (forks > 0 && fromX !== x) this.fork(fromX, fromY, dmg / this.def.falloff, forks);
  }

  fork(x, y, dmg, n) {
    const { combat } = this.ctx;
    const pal = this.palette;
    const bc = this.mod('boltColor', pal.color);
    for (let k = 0; k < n; k++) {
      const t = this.nextTarget(x, y);
      if (!t) break;
      this._hit.add(t);
      combat.bolt(x, y, t.x, t.y, bc, this.mod('boltCore', pal.core), 0.7, undefined, this.mod('boltEdge', 0)); // 分支更细
      combat.burst(t.x, t.y, pal.core, 2, 'spark', { speed: 240, life: 180, scale: 0.55 });
      this.hit(t, dmg * this.mod('forkMul', 0.6), x, y, 20, { small: true, noTrait: !this.fused });
      if (!t.dead && !this.fused) combat.status.shock(t);
      this.forkHits = (this.forkHits || 0) + 1; // 测试脚本读取
    }
  }
}
