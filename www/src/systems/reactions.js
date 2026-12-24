// 元素反应：敌人身上带状态时，被另一种元素命中触发。由 combat.damage() 在扣血前调用。
//
//   融化 火 ↔ 冰(寒冷/冻结)  本次伤害 ×2，清除双方状态
//   蒸发 火 ↔ 水(潮湿)       本次伤害 ×1.5，清除状态
//   冻结 冰 → 潮湿            直接冻结 2 秒
//   传导 电 → 潮湿            目标电伤害 ×1.6，并电到附近所有潮湿的敌人（潮湿不消耗）
//   毒爆 火 ↔ 毒(中毒)        引爆毒素，范围伤害（层数越多越痛）
//   碎裂 土 → 冻结            本次伤害 ×2.5，敲碎冰雕
//   超载 火 ↔ 电(感电)        以目标为中心小范围爆炸 + 小击退
//   （毒爆 / 超载的爆心在怪身上：不往主角那边推，几个一起炸也不叠加，见 enemy-manager.blastReact）
//   扩散 风 → 任意状态        把目标身上的状态扩散给周围敌人（甩出对应颜色的风卷），并造成少量伤害
//   （"传染"是毒的特性：中毒的敌人死亡时毒传给周围，见 status.contagion）
//
// 反应造成的额外伤害不带元素，不会再触发新的反应（避免连锁失控）。
import { REACTIONS, ELEMENTS, FIRE_POISON } from '../config/elements.js';
import { HEX } from '../config/palette.js';

// 风能扩散的状态：灼烧、中毒（低伤害持续效果）+ 潮湿（主要用来增强闪电）；冻结/寒冷只有暴雪旋风能扩散
export const SPREADABLE = new Set(['burn', 'poison', 'wet']);

// 状态 → 扩散风卷的颜色
const STATUS_COLOR = { burn: HEX.fire, wet: HEX.water, chill: HEX.ice, shock: HEX.thunder, poison: HEX.poison };

// 反应触发预算（设计指导 v2 §15，ES-PERF-02）：范围型反应（超载、毒爆、传导扩散、扩散）每秒最多 AREA_PER_SEC 次，
// 同一区域（AREA_CELL 像素见方）每秒最多 CELL_PER_SEC 次；按这一帧的时长折算成本帧的额度（Codex 评审：按帧计数会让结果随帧率变，
// 改成按时间后 30 / 60 帧每秒的额度一样）。超出的只结算对目标本身的部分（倍率、状态），跳过范围伤害和特效，计入 skipped。
// 正常战斗基本碰不到上限，满屏潮湿 + 雷暴这类极端情况才会截断，防止一帧里几百次范围查询卡住。
const AREA_PER_SEC = 1200;  // 30 帧时每帧 40
const CELL_PER_SEC = 180;   // 30 帧时每帧 6
const AREA_CELL = 240;

export class Reactions {
  constructor(combat) {
    this.areaCells = new Map();
    this.areaTotal = 0;
    this.budgetFrame = -1;
    this.skipped = 0;   // 预算截掉的范围反应次数（性能面板 / 测试读取）
    this.combat = combat;
    this.status = combat.status;
    this.grid = combat.enemies.grid;
    this._near = [];      // 自己的查询缓冲区，不能和调用方共用
    this._kinds = [];
  }

  // 返回结算反应后的伤害值
  resolve(e, amount, element, opts) {
    const st = this.status;
    switch (element) {
      case 'fire':
        if (e.chill > 0 || e.frozen > 0) {
          st.clearChill(e);
          return this.mul(e, amount, 'melt');
        }
        if (e.wet > 0) {
          e.wet = 0;
          return this.mul(e, amount, 'vaporize');
        }
        if (e.poison > 0) {
          if (!this.catalyze(e, e.burnTime > 0)) this.toxic(e, amount);
          return amount;
        }
        if (e.shock > 0) {
          e.shock = 0;
          this.overload(e, amount);
        }
        return amount;

      case 'poison':
        if (e.burnTime > 0 && !this.catalyze(e, e.poison > 0)) {
          st.clearBurn(e);
          this.toxic(e, amount);
        }
        return amount;

      case 'earth':
        if (e.frozen > 0) {
          st.clearChill(e);
          return this.mul(e, amount, 'shatter');
        }
        return amount;

      case 'water':
        if (e.burnTime > 0) {
          st.clearBurn(e);
          return this.mul(e, amount, 'vaporize');
        }
        return amount;

      case 'ice':
        if (e.burnTime > 0) {
          st.clearBurn(e);
          return this.mul(e, amount, 'melt');
        }
        if (e.wet > 0) {
          e.wet = 0;
          st.freeze(e, REACTIONS.freeze.time);
          this.combat.showReaction(e, REACTIONS.freeze);
          this.combat.flash(e.x, e.y, e.radius * 3, HEX.ice, 0.6, 240);
        }
        return amount;

      case 'thunder':
        if (e.burnTime > 0) {
          st.clearBurn(e);
          this.overload(e, amount);
          return amount;
        }
        if (e.wet > 0) {
          this.conduct(e, amount, opts); // 电到附近所有潮湿的敌人
          return this.mul(e, amount, 'conduct'); // 水给电增伤，潮湿保留（连锁闪电每一跳都吃加成）
        }
        return amount;

      case 'wind':
        if (this.spreadable(e, opts).length > 0) this.swirl(e, amount, opts);
        return amount;

      default:
        return amount;
    }
  }

  /**
   * @module M09
   * @feature ES-PERF-02
   * @owner Claude（主要开发者，直接推 main）
   * @status REVIEW
   * @contract 范围型反应每秒总数 / 每区域数有上限（按帧时长折算）；超出时目标本身照常结算，只跳过范围部分；结果可复现
   * @depends M04/combat.frame
   * @verify tools/test/check-perf.mjs（budget）
   * @evidence pending
   * @completed pending
   */
  areaOk(e) {
    const f = this.combat.frame;
    if (f !== this.budgetFrame) {
      this.budgetFrame = f;
      this.areaTotal = 0;
      this.areaCells.clear();
      const dt = this.combat.frameDt || 1 / 30; // 上一帧的时长（帧间差别很小）
      this.areaMax = Math.max(4, Math.round(AREA_PER_SEC * dt));
      this.cellMax = Math.max(2, Math.round(CELL_PER_SEC * dt));
    }
    const key = Math.floor(e.x / AREA_CELL) * 100003 + Math.floor(e.y / AREA_CELL);
    const n = this.areaCells.get(key) || 0;
    if (this.areaTotal >= this.areaMax || n >= this.cellMax) {
      this.skipped++;
      return false;
    }
    this.areaCells.set(key, n + 1);
    this.areaTotal++;
    return true;
  }

  mul(e, amount, id) {
    const r = REACTIONS[id];
    this.combat.showReaction(e, r);
    return amount * r.mul;
  }

  // 超载：目标周围爆炸（不含目标本身，目标吃本次命中）
  overload(e, amount) {
    const r = REACTIONS.overload;
    const c = this.combat;
    c.showReaction(e, r);
    // 目标本身也被炸开：往离主角远的方向（以前固定往右，主角在右边时正好炸到脸上）
    c.enemies.hitReact(e, c.player.x, c.player.y, r.knockback);
    if (!this.areaOk(e)) return; // 预算用完：只炸开目标本身
    c.flash(e.x, e.y, r.radius * 2.6, 0xff8a2a, 0.7, 260); // 超载 = 火 + 电的爆炸：橙色闪光（原来电的靛紫和火红叠在一起偏粉）
    c.shockwave(e.x, e.y, r.radius, 0xffa040);
    c.burst(e.x, e.y, ELEMENTS.thunder.core, 8, 'spark', { speed: 340, life: 280, scale: 0.9 });
    const near = this.grid.queryCircle(e.x, e.y, r.radius, this._near);
    for (const o of near) {
      if (o === e || o.dead) continue;
      c.damage(o, amount * r.mul, { fromX: e.x, fromY: e.y, knockback: r.knockback, blast: true, color: '#ffb36b', fx: 'fire' });
    }
  }

  /**
   * 催化（试，config/elements.js FIRE_POISON）：火和毒同时在身上，毒发作更快、叠层更快（status.js），谁也不清掉谁、也不炸。
   * 规则是毒爆时返回 false。already：两种都已经在身上了（只在刚凑齐时冒一次字）
   * @module M04
   * @feature ES-CATA-01
   * @owner Claude（主要开发者，直接推 main）
   * @status REVIEW
   * @contract 不产生范围伤害；伤害只随这只怪自己的毒层数变，怪再多也不会互相叠
   * @depends M04/status（催化中的毒跳得快、叠得快）
   * @verify tools/test/check-blast.mjs（催化）
   * @evidence docs/balance-fire-poison.md
   * @completed pending
   */
  catalyze(e, already) {
    if (FIRE_POISON.rule !== 'cata') return false;
    if (!already) this.combat.showReaction(e, FIRE_POISON);
    return true;
  }

  // 毒爆：引爆目标身上的毒素，周围爆出毒雾，伤害随毒层数增加；清除毒层
  toxic(e, amount) {
    const r = REACTIONS.toxic;
    const c = this.combat;
    const stacks = Math.max(1, e.poison);
    this.status.clearPoison(e);
    c.showReaction(e, r);
    if (!this.areaOk(e)) return; // 预算用完：毒照样清掉，不爆周围
    c.flash(e.x, e.y, r.radius * 2.4, HEX.poison, 0.75, 300);
    c.shockwave(e.x, e.y, r.radius, HEX.poisonCore);
    c.burst(e.x, e.y, HEX.poisonCore, 12, 'ember', { speed: 220, life: 560, scale: 1 });
    const dmg = amount * (r.mul + r.perStack * stacks);
    const near = this.grid.queryCircle(e.x, e.y, r.radius, this._near);
    for (const o of near) {
      if (o === e || o.dead) continue;
      c.damage(o, dmg, { fromX: e.x, fromY: e.y, knockback: r.knockback, blast: true, color: '#c8ec78', fx: 'poison' });
    }
  }

  // 传导：电弧跳到附近所有潮湿的敌人（最多 max 个），同一只敌人 gap 秒内只吃一次，避免连锁闪电每跳都刷屏
  // 技能可以覆盖数量 / 比例（雷霆风暴：def.conductMax / conductSpread，电到整个风暴里潮湿的敌人）
  conduct(e, amount, opts) {
    const r = REACTIONS.conduct;
    const wd = opts && opts.weapon && opts.weapon.def;
    const max = (wd && wd.conductMax) || r.max;
    const spread = (wd && wd.conductSpread) || r.spread;
    const radius = (wd && wd.conductRadius) || r.radius;
    const gap = wd && wd.conductGap !== undefined ? wd.conductGap : r.gap; // 雷霆风暴：0 = 每道雷都传导
    const c = this.combat;
    if (!this.areaOk(e)) return; // 预算用完：目标本身的增伤照常（mul），不往外传
    const now = c.scene.time.now / 1000;
    const near = this.grid.queryCircle(e.x, e.y, radius, this._near);
    let n = 0;
    for (const o of near) {
      if (o === e || o.dead || o.wet <= 0 || (o.conductAt && now - o.conductAt < gap)) continue;
      o.conductAt = now;
      if (n < 12) c.bolt(e.x, e.y, o.x, o.y, HEX.thunder, ELEMENTS.thunder.core, 0.6); // 电弧画面最多 12 道，其余只结算伤害
      c.damage(o, amount * spread * r.mul, { fromX: e.x, fromY: e.y, color: '#d6d0ff', small: true, fx: 'thunder' });
      if (++n >= max) break;
    }
  }

  // 扩散：状态传给周围敌人 + 少量伤害；从中心往每个被传染的敌人甩出状态颜色的风卷，看得出状态被传出去
  // 能被风扩散的状态：只有灼烧、中毒这类低伤害持续效果（用户）；冻结/寒冷只有暴雪旋风（mod spreadFreeze）能扩散
  spreadable(e, opts) {
    const all = this.status.list(e, this._all || (this._all = []));
    const out = this._kinds;
    out.length = 0;
    const freeze = !!(opts && opts.weapon && opts.weapon.mod && opts.weapon.mod('spreadFreeze', false));
    for (const k of all) if (!this.status.isCarried(e, k) && (SPREADABLE.has(k) || (freeze && k === 'chill'))) out.push(k); // 风携带来的状态不再扩散（T-086）
    return out;
  }

  swirl(e, amount, opts) {
    const r = REACTIONS.swirl;
    const c = this.combat;
    const kinds = this._kinds; // spreadable() 里已经填好
    const color = STATUS_COLOR[kinds[0]] || HEX.wind;
    c.showReaction(e, r);
    if (!this.areaOk(e)) return; // 预算用完：不往外扩散
    const near = this.grid.queryCircle(e.x, e.y, r.radius, this._near);
    let n = 0;
    for (const o of near) {
      if (o === e || o.dead) continue;
      // T-086：这股风已经用携带给过状态的目标，扩散不再重复给（伤害照旧）；扩散给过的记下来，携带也不再给
      const wind = opts.weapon && opts.weapon.carrying;
      if (!wind || !wind.given.has(o.serial)) for (const k of kinds) this.status.copy(e, o, k);
      if (wind) wind.swirled.add(o.serial);
      c.spreadFx.emit(e, o, color);
      c.damage(o, amount * r.mul, { fromX: e.x, fromY: e.y, knockback: opts.knockback || 0, color: '#c8ffe8', small: true, fx: 'wind' });
      if (++n >= r.max) break;
    }
  }
}
