// 敌人管理：对象池、追踪玩家、互相推开、接触伤害、远处回收、受击闪白。
// 伤害结算与死亡不在这里，见 systems/combat.js。
import { Pool } from '../core/pool.js';
import { ENEMIES, stageMods, SPAWN } from '../config/enemies.js';
import { TENACITY } from '../config/bosses.js';
import { BODY } from '../config/pull.js';
import { DEPTH, LIMITS } from '../config/game.js';
import { HEX } from '../config/palette.js';
import { STATUS } from '../config/elements.js';
import { rand, fxRand } from '../core/rng.js';
import { artFor } from '../config/world-art.js';
import { HALF_W, HALF_H } from '../core/view.js';

const KNOCKBACK_DECAY = 8;    // 击退速度衰减速度
const SEPARATION = 0.5;       // 推开力度（0~1）
/**
 * 击退推多远按时间算，和帧率无关：以前每帧先走「速度 × 帧长」再衰减，帧越长走得越多（30 帧多推 7%，120 帧少推 3%）。
 * @module M05
 * @feature ES-KNOCK-01
 * @owner Claude（任务 T-187）
 * @status REVIEW
 * @contract 60 帧时和以前一样远；只管推开的距离，击退的力气、衰减快慢、抗性都不动
 * @depends M05/enemy-manager.update
 * @verify tools/test/check-knock-same.mjs
 * @evidence pending
 * @completed pending
 */
const KB_STEP = 1 / 60 / (1 - Math.exp(-KNOCKBACK_DECAY / 60)); // 乘上它，60 帧时和以前一样
const ADD = Phaser.BlendModes.ADD;
// 待机动画：squash 软泥上下伸缩，flap 扇翅（横向缩放）
const ANIM = {
  squash: { speed: 6, amount: 0.07 },
  flap: { speed: 18, amount: 0.22 },
};

const GROWN = 1 + BODY.rest / BODY.back; // room 到这个数 = 身子早就长好了，不用再管

const OFFSCREEN_MARGIN = 100; // 镜头外多少像素以外算「屏幕外」（ES-PERF-04）

const RUST_TINT = 0xc98a5a; // 金属锈蚀的色调（ES-ACID-01，正式表现交给 Codex）

export class EnemyManager {
  constructor(scene, player, grid) {
    this.scene = scene;
    this.player = player;
    this.grid = grid;
    this.slip = 0;          // 绝寒：地面结霜时转弯多快（1/秒），0 = 没有霜
    this.slipId = 0;
    this.pool = new Pool(() => {
      const e = scene.add.image(0, 0, 'slime').setDepth(DEPTH.enemy);
      // 状态背光（status.js 控制显示与颜色），放在本体后面形成彩色轮廓光
      e.aura = scene.add.image(0, 0, 'glow').setDepth(DEPTH.enemy - 1).setBlendMode(ADD).setVisible(false);
      // 冻结冰壳（status.js 控制显示）
      e.ice = scene.add.image(0, 0, 'iceblock').setDepth(DEPTH.enemy + 1).setTint(HEX.ice).setVisible(false);
      // 精英金色描边（背后一圈金光）
      e.rim = scene.add.image(0, 0, 'glow').setDepth(DEPTH.enemy - 1).setBlendMode(ADD).setTint(HEX.gold).setVisible(false);
      return e;
    }, LIMITS.maxEnemies);
    this.pool.name = 'enemies';
    this._near = [];
    this._soft = [];
    // 血条：只给受过伤、在屏幕内的敌人画；所有血条用同一个 Graphics 每帧重画（约百来个小矩形，开销很小）
    this.bars = scene.add.graphics().setDepth(DEPTH.hpBar);
    this.showBars = true; // 以后设置里可关闭（低端机）
    this.shade = scene.add.graphics().setDepth(DEPTH.shadow); // 飞行怪的影子
    this.onRecycle = null;   // (enemy) => void，由 spawner 设置，把敌人挪到玩家前方的屏幕边
    this.behaviors = null;   // systems/behaviors.js（GameScene 设置）：远程 / 自爆 / 冲刺 / 瞬移
    this.dashGuard = null;   // (e, x0, y0) 冲刺怪每帧移动后调用（土专精「磐心」截停，weapons/guard.js 设置）
    this.buildup = null;     // systems/buildup.js（元素累积，Combat 创建后由 GameScene 设置）
  }

  get count() {
    return this.pool.size;
  }

  get list() {
    return this.pool.active;
  }

  spawn(typeId, x, y, hpMul = 1, dmgMul = 1) {
    const def = ENEMIES[typeId];
    const e = this.pool.obtain();
    if (!e) return null;
    // T-034：有新贴图（config/world-art.js）的怪用新图 + 基础缩放；texScale 和呼吸 / 朝向 / 精英倍数相乘，不累积
    const art = artFor(this.scene, def.art || def.texture, def.texture);
    e.texScale = art.scale;
    e.setTexture(art.key).setPosition(x, y).setAlpha(1).setScale(art.scale).clearTint();
    if (def.tint && !art.art) e.setTint(def.tint); // 借用贴图的怪（金属）用色调区分（新图到位后不再 tint）
    e.typeId = typeId;
    e.def = def;
    this.serialSeq = (this.serialSeq || 0) + 1;
    e.serial = this.serialSeq; // 每次生成唯一（对象池会复用对象，去重 / 命中记录用它，不用对象引用）
    e.maxHp = def.hp * hpMul;
    e.hp = e.maxHp;
    e.speed = def.speed * stageMods.speed; // 灾变「疾行」
    e.damage = def.damage * dmgMul;
    e.radius = def.radius;
    e.xpValue = def.xp;
    e.kbX = 0;
    e.kbY = 0;
    e.flash = 0;
    // 元素状态（status.js 使用）
    e.burnTime = 0;
    e.burnDps = 0;
    e.burnTick = 0;
    e.burnPer = 0;
    e.burnStacks = 0;
    e.wet = 0;
    e.shock = 0;
    e.chill = 0;
    e.chillTime = 0;
    e.frozen = 0;
    e.spreadMask = 0;  // 哪些状态是传播来的（T-086，status.js SPREAD_BIT）
    e.windChillT = 0;  // 风携带的寒意：只减速、不叠冻
    e.thawAt = null;   // 上次解冻的状态时钟（T-082 再冻间隔）
    e.airborne = 0;
    e.poison = 0;
    e.poisonTime = 0;
    e.poisonPer = 0;
    e.poisonTick = 0;
    e.stun = 0;
    e.lure = null;
    e.fieldSlow = 0;
    e.fieldSlowT = 0;
    e.setOrigin(0.5, 0.5).setRotation(0);
    e.slowMul = 1;
    e.auraKind = null;
    e.aura.setVisible(false);
    e.ice.setVisible(false);
    e.rim.setVisible(false);
    e.elite = false;
    e.extra = false;        // 猎王徽记多带出来的精英：不给额外奖励
    e.fears = null;     // 敌情：怕哪几种元素（config/intel.js INTEL 的 fit / weak）
    e.affixes = null;   // 精英词缀（systems/affixes.js），对象池复用要清掉
    e.wardEl = null;
    e.frenzied = false;
    e.rustT = 0;        // 锈蚀（金属 × 酸，ES-ACID-01）
    e.boss = !!def.boss;
    e.sizeMul = 1;
    e.kbResist = def.knockbackResist || 0;
    // 韧性（def.tenacity；精英在 bosses.js 里设置，Boss 用 TENACITY.boss）和冻结条
    const ten = def.boss ? TENACITY.boss : null;
    this.setTenacity(e, ten ? ten.tenacity : def.tenacity || 0);
    e.frostMax = ten ? ten.frostMax : 0;   // 0 = 普通怪，冻结效果直接冻住
    e.frostFreeze = ten ? ten.frostFreeze : 0;
    e.frost = 0;
    e.frostIdle = 0;
    e.harmlessT = 0;        // >0 时不造成碰撞伤害（被漩涡吸住 / 抛飞中 / 刚瞬移落地）
    // 被黑洞拉着（weapons/black-hole.js 每帧写 roomTo / pin / covered，update 里用完清掉）
    e.room = GROWN;         // 身子占多大地方（别叫 body：Phaser 的精灵自己有 body，销毁时会去调它）：0 不占（别的怪能穿过去），1 以上 = 原来的大小
    e.roomTo = GROWN;
    e.pin = false;          // 被黑洞抓住了，走不动
    e.slipId = 0;           // 绝寒：在哪一场霜里开始打滑的
    e.iceT = 0;             // 冰面（ES-LAND-03）：还算踩着冰几秒
    e.iceSlip = 0;
    e.iceOn = false;
    e.covered = false;      // 被画出来的黑球盖住了，或者刚放出来还叠在一起（血条不画）
    e.blindT = 0;          // >0 时致盲（沙尘暴）：朝 blindA 乱走
    e.blindA = 0;
    // 技能的命中记录（同一敌人的命中间隔），复用对象时清零
    e.novaHit = 0;
    e.orbitNext = e.orbitLast = e.orbitOwe = 0;
    e._laserLock = false;
    e.lastElement = null;   // 击杀特效用
    e.lastElement2 = null;  // 融合技能的第二元素
    e.lastFromX = undefined;
    e.lastFromY = undefined;
    e.tornadoNext = 0;
    e.galeNext = 0;
    e.coldT = 0;            // 冷冻光束累计的寒意
    e.conductAt = 0;        // 上次吃传导电击的时间
    e.stormMarks = 0;       // 雷霆风暴印记
    e.stormMarkAt = 0;
    e.dead = false;
    e.phase = fxRand() * Math.PI * 2;
    e.facing = 1;
    if (this.behaviors) this.behaviors.init(e);
    if (this.buildup) this.buildup.init(e);
    return e;
  }

  release(e) {
    e.dead = true;
    e.ice.setVisible(false);
    e.rim.setVisible(false);
    e.aura.setVisible(false);
    e.auraKind = null;
    this.pool.release(e);
  }

  /**
   * 韧性（负责人 12-24：「给怪加上韧性机制 韧性越强抵抗控制的能力越强」）：n = 0～100，每 1 点让所有控制少 1%。
   *   ccMul：吸力、冻结 / 眩晕 / 浮空 / 致盲的时间、击退乘它；slowResist：减速少这么多（status.update）。只管控制，不管伤害。
   * @module M05
   * @feature ES-TOUGH-01
   * @owner Claude（主要开发者，直接推 main）
   * @status REVIEW
   * @contract 一只怪只有一个韧性数，所有控制都乘它；改韧性只走这里
   * @depends M01/config.enemies tenacity, M01/config.bosses TENACITY
   * @verify tools/test/check-tenacity.mjs
   * @evidence pending
   * @completed pending
   */
  setTenacity(e, n) {
    e.tenacity = n;
    e.ccMul = 1 - n / 100;
    e.slowResist = n / 100;
  }

  hitFlash(e) {
    e.flash = 0.08;
    e.setTintFill(0xffffff);
  }

  /**
   * 以怪为中心的爆炸推人（毒爆 / 超载 / 崩裂 / 陨火 / 回燃 / 破浪 / 地刺）。负责人 12-24：推得太远，爆心在怪身上，有时把怪炸到脸上来。
   *   往爆心外面推，但朝主角的那部分去掉（夹在爆心和主角之间的怪原地不动，旁边的只往两边让）；
   *   好几个爆炸同时炸到同一只不叠加：这个方向上已经有的速度够了就不再加。
   * @module M05
   * @feature ES-BLAST-01
   * @owner Claude（主要开发者，直接推 main）
   * @status REVIEW
   * @contract 只改推人的方向和叠加，不改伤害；照样 × 击退抗性 / 韧性；以主角为中心的击退（水波、岩盾、炸弹）不走这里
   * @depends M04/combat.damage opts.blast
   * @verify tools/test/check-blast.mjs
   * @evidence pending
   * @completed pending
   */
  blastReact(e, x, y, force) {
    this.hitFlash(e);
    if (!(force > 0)) return;
    let ux = e.x - x, uy = e.y - y;
    const len = Math.hypot(ux, uy) || 1;
    ux /= len;
    uy /= len;
    const px = this.player.x - e.x, py = this.player.y - e.y, pd = Math.hypot(px, py) || 1;
    const toward = (ux * px + uy * py) / pd;
    if (toward > 0) { ux -= (px / pd) * toward; uy -= (py / pd) * toward; }
    const n = Math.hypot(ux, uy);
    if (n < 0.05) return;
    ux /= n;
    uy /= n;
    const want = force * n * (1 - (e.kbResist ?? (e.def.knockbackResist || 0))) * Math.min(1, e.ccMul ?? 1);
    const add = want - (e.kbX * ux + e.kbY * uy);
    if (add <= 0) return;
    // 几个爆炸从不同方向来，合起来也不超过最大的那一下
    const cap = Math.max(want, Math.hypot(e.kbX, e.kbY));
    e.kbX += ux * add;
    e.kbY += uy * add;
    const k = cap / Math.hypot(e.kbX, e.kbY);
    if (k < 1) { e.kbX *= k; e.kbY *= k; }
  }

  // 受击：闪白 + 击退
  hitReact(e, fromX, fromY, force) {
    this.hitFlash(e);
    if (force > 0) {
      const resist = e.kbResist ?? (e.def.knockbackResist || 0);
      const dx = e.x - fromX;
      const dy = e.y - fromY;
      const len = Math.hypot(dx, dy) || 1;
      const k = force * (1 - resist) * Math.min(1, e.ccMul ?? 1); // 击退也受韧性影响
      e.kbX += (dx / len) * k;
      e.kbY += (dy / len) * k;
    }
  }

  // 受击闪白结束 / 冻结开始或结束时调用：冻结 = 整体填充冰色（冰雕），否则恢复原色
  refreshTint(e) {
    if (e.flash > 0) return;
    if (e.frozen > 0) e.setTintFill(HEX.frozen);
    else if (e.rustT > 0) e.setTint(RUST_TINT); // 锈蚀：铜褐色
    else if (e.def && e.def.tint && e.texScale === 1) e.setTint(e.def.tint); // 借用贴图的怪（金属）用色调区分
    else e.clearTint();
  }

  /**
   * @module M09
   * @feature ES-PERF-04
   * @owner Claude（主要开发者，直接推 main）
   * @status REVIEW
   * @contract 镜头外的怪隐藏、不算待机动画、推挤隔帧；回到镜头内立刻显示；移动 / 行为 / 伤害不降频
   * @depends core/spatial-grid
   * @verify tools/test/check-perf.mjs（offscreen）
   * @evidence pending
   * @completed pending
   */
  update(dt) {
    const px = this.player.x;
    const py = this.player.y;
    const grid = this.grid;
    grid.clear();
    grid.prune();

    const list = this.pool.active;
    const decay = Math.exp(-KNOCKBACK_DECAY * dt);
    const slide = (1 - decay) * KB_STEP; // 这一帧被推开多远：按时间算，不然 30 帧推得远、120 帧推得近（T-187）
    // 屏幕外降频（设计指导 v2 §15，ES-PERF-04）：镜头外（留 OFFSCREEN_MARGIN）的怪不绘制、不算待机动画，
    // 互相推开隔帧算一次。移动、行为、伤害照常每帧算（结果不变，只省绘制和推挤）。
    this.frameNo = (this.frameNo || 0) + 1;
    const view = this.scene.cameras.main.worldView;
    const vx0 = view.x - OFFSCREEN_MARGIN, vx1 = view.right + OFFSCREEN_MARGIN;
    const vy0 = view.y - OFFSCREEN_MARGIN, vy1 = view.bottom + OFFSCREEN_MARGIN;
    const farX = HALF_W + SPAWN.recycle, farY = HALF_H + SPAWN.recycle; // 甩到这个范围外的怪拉回屏幕边
    let off = 0;
    this.time = (this.time || 0) + dt;
    const t = this.time;
    const soft = this._soft; // 身子还没长好的怪（被黑洞拉着，或者黑洞刚没）
    soft.length = 0;

    // 1) 移动 + 建网格
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i];
      const dx = px - e.x;
      const dy = py - e.y;
      const d = Math.hypot(dx, dy) || 1;

      if (this.onRecycle && (e.boss ? d > SPAWN.bossRecycle : Math.abs(dx) > farX || Math.abs(dy) > farY)) {
        this.onRecycle(e);
      } else {
        let mx = dx / d;
        let my = dy / d;
        let sp = e.pin ? 0 : e.speed * e.slowMul;
        // T-082：冲刺中免疫普通推拉 / 减速：把上一帧移动后到现在被外力挪动的位移还原（暗吸、风推、击退、推挤都走这里），惯性清零
        if (e.dashing) {
          if (e.dashPX !== null) { e.x = e.dashPX; e.y = e.dashPY; }
          e.kbX = 0;
          e.kbY = 0;
          sp = e.speed;
        }
        const x0 = e.x, y0 = e.y;
        if (e.blindT > 0 && !e.dashing) {
          // 致盲：看不见主角，朝随机方向晃晃悠悠地乱走
          e.blindA += (rand() - 0.5) * 6 * dt;
          mx = Math.cos(e.blindA);
          my = Math.sin(e.blindA);
          sp *= STATUS.blindSpeed;
        } else if (e.def.behavior && this.behaviors) {
          // 远程 / 自爆 / 冲刺 / 瞬移（systems/behaviors.js）；自爆可能让它当场死亡
          const mv = this.behaviors.steer(e, dt, dx, dy, d);
          if (e.dead) continue;
          mx = mv.x;
          my = mv.y;
          sp *= mv.s;
        }
        if (e.lure && !e.dashing) { // 首领去抢风眼（systems/storm-rival.js）：往那儿走，不追主角
          const lx = e.lure.x - e.x, ly = e.lure.y - e.y, ld = Math.hypot(lx, ly) || 1;
          mx = lx / ld;
          my = ly / ld;
          sp = (e.pin ? 0 : e.speed * e.slowMul) * e.lure.s;
        }
        if (e.iceT > 0) e.iceT -= dt; else e.iceOn = false;
        const slip = this.slip > 0 ? this.slip : e.iceT > 0 ? e.iceSlip * (2 - (e.ccMul ?? 1)) : 0, slipId = this.slip > 0 ? this.slipId : -1; // 冰面（ES-LAND-03）：只在踩着的时候滑，韧性高的滑得少
        if (slip > 0 && !e.dashing) {
          // 绝寒（T-113，systems/storm-fields.js）：地面结霜，转弯要慢慢转过来；首领只受一半。冲刺照旧直着冲。霜一没有立刻按原来的走法走
          if (e.slipId !== slipId || (slipId < 0 && !e.iceOn)) { e.slipId = slipId; e.iceOn = true; e.slipX = mx; e.slipY = my; } else {
            const k = Math.min(1, slip * (e.boss ? 2 : 1) * dt);
            e.slipX += (mx - e.slipX) * k;
            e.slipY += (my - e.slipY) * k;
          }
          mx = e.slipX;
          my = e.slipY;
        }
        if (e.def.alwaysWet || this.allWet) e.wet = Math.max(e.wet, 1); // 水蛭等：一直潮湿；allWet = 每周风暴「全城大雨」
        e.x += mx * sp * dt + e.kbX * slide;
        e.y += my * sp * dt + e.kbY * slide;
        e.kbX *= decay;
        e.kbY *= decay;
        if (Math.abs(mx) > 0.05) e.facing = mx < 0 ? -1 : 1;
        if (e.dashing) {
          // 磐心截停（T-082）：按上一帧 → 这一帧的路径查，在接触扣血之前处理
          if (this.dashGuard && !e.dashCut) this.dashGuard(e, x0, y0);
          if (e.dashing) { e.dashPX = e.x; e.dashPY = e.y; }
        }
      }

      const vis = e.x > vx0 && e.x < vx1 && e.y > vy0 && e.y < vy1;
      if (e.visible !== vis) e.setVisible(vis);
      if (!vis) off++;
      // 待机动画（缩放），flipX 用负缩放实现，避免与动画缩放冲突
      const anim = ANIM[e.def.anim];
      if (!vis) {
        // 镜头外：不算动画
      } else if (e.frozen > 0 || e.airborne > 0 || e.stun > 0) {
        // 冻结 / 浮空：保持当前姿势
      } else if (anim) {
        const w = Math.sin(t * anim.speed + e.phase) * anim.amount;
        const m = e.sizeMul * (e.texScale || 1);
        if (e.def.anim === 'flap') e.setScale((1 - Math.abs(w)) * e.facing * m, (1 + w * 0.15) * m);
        else e.setScale((1 - w * 0.6) * e.facing * m, (1 + w) * m);
      } else {
        // 没有待机动画（Boss）：轻微呼吸
        const br = 1 + Math.sin(t * 2 + e.phase) * 0.02;
        const m = e.sizeMul * (e.texScale || 1);
        e.setScale(e.facing * m, br * m);
      }

      // 被黑洞拉着的怪身子马上变小，没人拉了慢慢长回来（ES-HOLE-01）
      e.room = e.roomTo < e.room ? e.roomTo : Math.min(e.roomTo, e.room + dt / BODY.back);
      e.roomTo = GROWN;
      e.pin = false;
      if (e.room >= 1) e.covered = false; // 黑洞没了以后散开之前也先不画血条，几十条叠在一起是一坨红
      if (e.room < GROWN) { e.roomX = e.x; e.roomY = e.y; soft.push(e); }

      if (e.harmlessT > 0) e.harmlessT -= dt;
      if (e.flash > 0) {
        e.flash -= dt;
        if (e.flash <= 0) this.refreshTint(e);
      }
      grid.insert(e);
    }

    // 2) 互相推开（只看附近格子，避免叠成一坨）
    const near = this._near;
    this.offscreen = off; // 性能面板读取
    const odd = this.frameNo & 1;
    const apart = (1 - (1 - SEPARATION) ** (dt * 60)) * 0.5; // 按时间算，不按帧算：60 帧时就是 SEPARATION（T-187）
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (odd && !e.visible) continue; // 镜头外隔帧推挤
      if (e.room <= 0) continue; // 被黑洞抓住的：不挤别人，也不被挤
      grid.queryRadius(e.x, e.y, e.radius, near);
      const most = e.room < GROWN ? 24 : 8; // 刚从黑洞里放出来的一堆叠得很密，多看几只才散得开
      let checked = 0;
      for (let j = 0; j < near.length && checked < most; j++) {
        const o = near[j];
        if (o === e || o.room <= 0) continue;
        checked++;
        const dx = e.x - o.x;
        const dy = e.y - o.y;
        const min = (e.radius + o.radius) * Math.min(1, e.room, o.room); // 两只里身子小的那只说了算
        const d2 = dx * dx + dy * dy;
        if (d2 >= min * min || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const push = ((min - d) / d) * apart;
        e.x += dx * push;
        e.y += dy * push;
        o.x -= dx * push;
        o.y -= dy * push;
      }
    }

    // 一堆叠着的怪身子长回来时慢慢散开，不许一下子弹开
    const far = BODY.spread * dt;
    for (const e of soft) {
      const dx = e.x - e.roomX;
      const dy = e.y - e.roomY;
      const d = Math.hypot(dx, dy);
      if (d <= far) continue;
      e.x = e.roomX + (dx / d) * far;
      e.y = e.roomY + (dy / d) * far;
    }

    // 3) 接触伤害
    const p = this.player;
    if (p.alive && p.invuln <= 0) {
      grid.queryCircle(px, py, p.radius, near);
      let maxDmg = 0, who = null;
      for (const e of near) {
        if (e.frozen > 0 || e.airborne > 0 || e.stun > 0 || (e.harmlessT > 0 && !e.dashing)) continue; // 冻结、浮空、眩晕、被漩涡吸住的怪不造成伤害（冲刺中不吃「被吸住」的免伤）
        if (e.damage > maxDmg) { maxDmg = e.damage; who = e; }
      }
      if (maxDmg > 0) p.takeDamage(maxDmg * (1 - (p.contactDR || 0)) * (p.contactMul ?? 1), 'contact', who.def.name, who); // 岩盾：碰撞伤害减免；contactMul：土专精「磐心」岩甲层
    }
  }

  drawBars() {
    // 精英描边跟随
    for (const e of this.pool.active) {
      if (e.elite) e.rim.setPosition(e.x, e.y).setScale((e.radius * 3.8) / 128).setAlpha(0.8 + Math.sin(this.time * 4 + e.phase) * 0.15);
    }
    this.drawCrowns();
    this.drawShade();
    const g = this.bars;
    g.clear();
    if (!this.showBars) return;
    const view = this.scene.cameras.main.worldView;
    const list = this.pool.active;
    // 掉进黑洞的小怪被黑球盖住了，血条也不画（几十条叠在一起会把黑球糊住）；精英照画
    const hide = (e) => e.boss || (e.covered && !e.elite) || !view.contains(e.x, e.y);
    // 韧性高的血条带银边（ES-TOUGH-01）：一眼看出谁不好控
    g.fillStyle(0xb9c7dc, 0.9);
    for (const e of list) {
      if (e.tenacity < 40 || e.hp >= e.maxHp || hide(e)) continue;
      const w = e.radius * 1.7;
      g.fillRect(e.x - w / 2 - 2, e.y - e.radius - 12, w + 4, 8);
    }
    // 先画底，再画血（两次批量填充，减少状态切换）
    g.fillStyle(0x12060c, 0.75);
    for (const e of list) {
      if (e.hp >= e.maxHp || hide(e)) continue;
      const w = e.radius * 1.7;
      g.fillRect(e.x - w / 2 - 1, e.y - e.radius - 11, w + 2, 6);
    }
    g.fillStyle(HEX.hp, 1);
    for (const e of list) {
      if (e.hp >= e.maxHp || hide(e)) continue;
      const w = e.radius * 1.7;
      g.fillRect(e.x - w / 2, e.y - e.radius - 10, w * Math.max(0, e.hp / e.maxHp), 4);
    }
    // 精英的冻结条（血条下方的冰蓝细条；Boss 的显示在 HUD 血条下面）
    for (const e of list) {
      if (!(e.frost > 0) || hide(e)) continue;
      const w = e.radius * 1.7;
      g.fillStyle(0x0a1428, 0.8);
      g.fillRect(e.x - w / 2 - 1, e.y - e.radius - 5, w + 2, 5);
      g.fillStyle(HEX.ice, 1);
      g.fillRect(e.x - w / 2, e.y - e.radius - 4, w * Math.min(1, e.frost / e.frostMax), 3);
    }
  }

  /**
   * 飞行怪的影子落在脚下的地面上，和身子隔开一截：一眼看出它在飞，地形和地面机关管不着它。剪翼鳐自己会画，不重复。
   * @module M05
   * @feature ES-FLYER-01
   * @owner Claude（设计 Codex 第 11 章「影子与地面分离」；外观 Codex）
   * @status REVIEW
   * @contract 只画，不改判定；哪些怪在飞只看 config/enemies.js flying；屏幕外、被黑洞吞着的不画；共用一个 Graphics
   * @depends config/enemies.js flying
   * @verify tools/test/check-flyer-shadow.mjs
   * @evidence pending
   * @completed pending
   */
  drawShade() {
    const g = this.shade.clear().fillStyle(0x02040a, 0.5), view = this.scene.cameras.main.worldView;
    this.shades = 0; // 测试读
    for (const e of this.pool.active) {
      if (!e.def.flying || e.typeId === 'skate' || e.covered || e.visible === false || !view.contains(e.x, e.y)) continue;
      const k = e.room < 1 ? Math.max(0, e.room) : 1, w = e.radius * 1.5 * k;
      const low = Math.max(e.radius + 16, e.height * (e.texScale || 1) * e.sizeMul * 0.5 + 18); // 在尾巴、触手下面再隔一截
      g.fillEllipse(e.x, e.y + low + 3 * Math.sin(this.time * 3 + e.phase), w, w * 0.38, 14);
      this.shades++;
    }
  }

  // T-034 精英皇冠：一小池图片每帧分给屏内精英（Boss 不戴），不给普通怪常驻对象；离屏 / 死亡 / 回收自然不再分到。
  // 中心 (x − 0.85r − 20, y − r − 6)，约 33×22，贴血条左端，不随翻转 / 呼吸；跟 e.elite 走，不看词缀、血条开关和材质
  drawCrowns() {
    const sc = this.scene;
    if (!this.crowns) {
      this.crowns = [];
      this.crownArt = artFor(sc, 'crown', null);
      this.crownSerial = []; // 测试读取：每顶皇冠这一帧戴在哪只怪（serial）
    }
    if (!this.crownArt.art) return;
    const view = sc.cameras.main.worldView;
    let n = 0;
    for (const e of this.pool.active) {
      if (!e.elite || e.boss || !e.visible || !view.contains(e.x, e.y)) continue;
      let c = this.crowns[n];
      if (!c) {
        c = sc.add.image(0, 0, this.crownArt.key).setScale(this.crownArt.scale).setDepth(DEPTH.hpBar + 1);
        this.crowns.push(c);
      }
      c.setPosition(e.x - 0.85 * e.radius - 20, e.y - e.radius - 6).setVisible(true);
      this.crownSerial[n] = e.serial;
      n++;
    }
    for (let i = n; i < this.crowns.length; i++) this.crowns[i].setVisible(false);
    this.crownSerial.length = n;
  }

  releaseAll() {
    this.pool.forEachActive((e) => this.release(e)); // 一只只收：冰壳、光环、描边要一起藏掉
  }
}
