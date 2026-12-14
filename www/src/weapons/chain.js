// 电 · 连锁闪电：击中最近的敌人，然后在附近敌人之间弹跳，每跳伤害衰减；命中的敌人感电。
// 闪电是瞬发的，没有飞行物；外观用 combat.bolt() 画折线（外层宽光 + 白热细芯）。
// 弹跳本身就是电的"连锁"特性，所以未融合时命中不再额外放电弧（noTrait），只挂感电；
// 融合后（炎链/冰链/水雷链/风雷链）每跳附带融合元素的特性。
import { WeaponBase } from './weapon-base.js';
import { blockSegment } from '../systems/shotblock.js';
import { ELEMENTS } from '../config/elements.js';
import { WET_PRIORITY } from '../config/elements.js';

export class ChainLightning extends WeaponBase {
  constructor(ctx) {
    super(ctx, 'chain');
    this.timer = 0.5;
    this._near = [];
    this._hit = new Set();
  }

  update(dt) {
    const { player } = this.ctx;
    if (this.mod('reserve', false)) this.updateCharge(dt);
    this.timer -= dt;
    if (this.timer <= 0 && player.alive) {
      if (this.fire()) {
        this.timer = this.stats.cooldown * player.stats.cooldownMul;
        this.queueSky();
      } else this.timer = 0.1;
    }
    this.skyStrikes(dt);
  }

  /** @module M03 @feature ES-CHAIN-01 @owner Codex @status REVIEW @verify check-forms
   * 单格储能，拦截不调用 strike，不能自行充能。
   */
  updateCharge(dt) {
    const { player, scene, enemies, combat } = this.ctx;
    if (!this.charge || !player.alive) { this.cell?.setVisible(false); return; }
    this.cell ??= scene.add.image(0, 0, 'orb').setTint(this.palette.color).setDisplaySize(21, 21);
    this.cell.setVisible(true).setPosition(player.x + 38, player.y - 26);
    this.charge = Math.max(0, this.charge - dt);
    let target, best = this.charge ? 140 : Infinity;
    for (const e of enemies.list) {
      if (e.dead || !scene.cameras.main.worldView.contains(e.x, e.y)) continue;
      const d = Math.hypot(player.x - e.x, player.y - e.y);
      if (d < best) { best = d; target = e; }
    }
    if (!target && this.charge) return;
    this.charge = 0;
    this.cell.setVisible(false);
    let x = this.cell.x, y = this.cell.y;
    this._hit.clear();
    const count = this.mod('relay', false) ? 2 : 1;
    for (let i = 0; i < count && target; i++) {
      this._hit.add(target);
      const tx = target.x, ty = target.y;
      combat.bolt(x, y, tx, ty, this.palette.color, this.palette.core, 1.5);
      this.hit(target, this.stats.damage * player.stats.damageMul * 1.6, x, y, 100, { noTrait: true });
      if (!target.dead) combat.status.shock(target);
      x = tx; y = ty;
      if (i + 1 < count) target = this.nextTarget(x, y);
    }
  }

  destroy() { this.cell?.destroy(); }

  // 天雷（电的第二档觉醒）：
  //   12-12 用户：电的大招没看出效果 → 全图随机召唤闪电劈向地面
  //   12-13 用户：终极形态应该保留普通闪电，并随即召唤天雷 → 普通连锁闪电照常打；每放一次连锁闪电，
  //   紧接着从天上劈下 skyPerCast 道天雷（间隔 0.09 秒），各自劈向屏幕内随机一个敌人；
  //   另外每 skyStrike 秒还有一道背景天雷（没在放闪电时也有雷）。每道：半径 skyRadius 范围伤害 + 感电
  queueSky() {
    const n = this.mod('skyPerCast', 0);
    if (n <= 0) return;
    const q = this.skyQueue || (this.skyQueue = []);
    for (let i = 0; i < n; i++) q.push(0.06 + i * 0.09);
  }

  skyStrikes(dt) {
    const every = this.mod('skyStrike', 0);
    if (every <= 0 || !this.ctx.player.alive) return;
    const q = this.skyQueue;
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
    if (inView.length) {
      const e = inView[(Math.random() * inView.length) | 0];
      x = e.x;
      y = e.y;
    } else {
      x = view.x + Math.random() * view.width;
      y = view.y + Math.random() * view.height;
    }
    const pal = this.palette;
    combat.bolt(x + (Math.random() - 0.5) * 60, y - 420, x, y, pal.color, pal.core, 1.4);
    combat.flash(x, y, 150, pal.color, 0.9, 200);
    combat.shockwave(x, y, this.mod('skyRadius', 70) * player.stats.areaMul, pal.core);
    combat.burst(x, y, pal.core, 8, 'spark', { speed: 280, life: 260, scale: 0.8 });
    const R = this.mod('skyRadius', 70) * player.stats.areaMul;
    const dmg = this.stats.damage * player.stats.damageMul * this.mod('skyMul', 1);
    for (const e of grid.queryCircle(x, y, R, this._near2 || (this._near2 = []))) {
      if (e.dead) continue;
      this.hit(e, dmg, x, y, 0, { small: true, noTrait: true });
      if (!e.dead) combat.status.shock(e);
    }
    this.skyCount = (this.skyCount || 0) + 1; // 测试脚本读取
  }

  // 离玩家最近且还没被这一轮闪电打过的敌人
  firstTarget() {
    const { player, enemies } = this.ctx;
    let best = null;
    const range = this.def.range * player.stats.areaMul; // 范围加成对所有技能生效
    let bestD = range * range;
    for (const e of enemies.list) {
      if (e.dead || this._hit.has(e)) continue;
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
    const near = this.ctx.grid.queryCircle(x, y, this.def.bounceRange * this.ctx.player.stats.areaMul, this._near);
    let best = null;
    let bestD = Infinity;
    for (const e of near) {
      if (e.dead || this._hit.has(e)) continue;
      const d0 = (e.x - x) ** 2 + (e.y - y) ** 2;
      const d = e.wet > 0 ? d0 * WET_PRIORITY * WET_PRIORITY : d0; // 优先潮湿的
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
    this._hit.clear();
    let fired = false;
    for (let c = 0; c < chains; c++) {
      const first = this.firstTarget();
      if (!first) break;
      fired = true;
      this.strike(player.x, player.y - 10, first);
    }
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
    let targets = this.stats.targets + this.mod('targetsAdd', 0);
    if (this.mod('reserve', false) && !this.charge && targets > 1) {
      targets--;
      this.charge = 2;
    }
    let dmg = this.stats.damage * player.stats.damageMul;
    let fromX = x;
    let fromY = y;
    let t = target;
    for (let i = 0; i < targets && t; i++) {
      this._hit.add(t);
      // 炎链（用户：电火的闪电改成橙色）：mods boltColor / boltCore 覆盖闪电颜色
      const bc = this.mod('boltColor', pal.color);
      combat.bolt(fromX, fromY, t.x, t.y, bc, this.mod('boltCore', pal.core), i === 0 ? 1.25 : 1.0);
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
  }
}
