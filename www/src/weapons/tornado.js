// 风 · 旋风：朝最近的敌人方向直线推进龙卷风（多个时扇形散开，前进时轻微摆动），卷到的敌人受伤、被击飞并被往周围吹开。
// 用户 12-12：吸怪是暗（黑洞）的，龙卷风改成往周围推 / 击飞，扩散效果保留 → 不再带着怪走、不再吸怪（只有漩涡 mod pull 还吸）。
// Lv5：龙卷风变大，吹得更远。
// 外观（参考亚索的龙卷风）：灰白色漏斗 tornado 贴图两层（一层水平翻转，交替淡入淡出模拟旋转）+ 左右摆动，
// 脚下绿色风旋(blade) + 绿色风痕粒子；融合后漏斗带上材料元素色，粒子/光晕用材料色。
import { Sound } from '../systems/sound.js';
import { Pool } from '../core/pool.js';
import { DEPTH, UNDER_FOES, GAME_WIDTH, GAME_HEIGHT } from '../config/game.js';
import { HEX } from '../config/palette.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { skillLabel } from '../systems/ledger.js';
import { WeaponBase } from './weapon-base.js';
import { blockCircle } from '../systems/shotblock.js';
import { rand, fxRand } from '../core/rng.js';
import { inView, HALF_W, HALF_H } from '../core/view.js';
import { BlackHole } from './black-hole.js';

const CARRY_COLOR = { burn: HEX.fire, poison: HEX.poison, wet: HEX.water, chill: HEX.ice };

const ADD = Phaser.BlendModes.ADD;
const BLADE_TEX_RADIUS = 40;   // blade 贴图（96）里风臂的半径
const FUNNEL_TOP_W = 96;       // tornado 贴图（112×144）漏斗顶部宽度
const FUNNEL_ORIGIN_Y = 0.93;  // 漏斗底部在贴图中的位置

// 两个 0xRRGGBB 颜色按 t 混合
function mixHex(a, b, t) {
  const r = ((a >> 16) & 255) * (1 - t) + ((b >> 16) & 255) * t;
  const g = ((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t;
  const bl = (a & 255) * (1 - t) + (b & 255) * t;
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(bl);
}
// 火焰旋风留下的火焰地面
// 虚空龙卷吸怪的范围 = 半径 × 这个数；龙卷风里面最强，出了龙卷风越远越弱，和黑洞同一个类（weapons/black-hole.js，龙卷风里面 = 黑球）
// （用户 12-12 从 2.6 收到 1.9；负责人 12-24 一度改成碰到才吸，试完又说范围改回原来的、改弱远处的吸力）
const PULL_RANGE = 1.9;
const FLING = 1100;   // 抛出的初速度（击退速度按每秒 ×e^-8 衰减，约抛出 140 像素，别抛出屏幕）
const TRAIL = { interval: 0.25, life: 2.2, radius: 38, tick: 0.5, dmgMul: 0.35 };

export class Tornado extends WeaponBase {
  // 技能词缀「复制」（ES-AFFIX-01）：每次施放还没到 maxPerCast，数量 +1 才有用
  countRoom() {
    const d = this.def;
    return this.stats.count + Math.min(d.bonusCap, this.ctx.player.stats.projectileBonus) + this.mod('countAdd', 0) < d.maxPerCast;
  }

  constructor(ctx, id = 'tornado') {
    super(ctx, id); // 暴风雨（weapons/tempest.js）复用龙卷风的全部逻辑
    this.timer = 0.5;
    this.nextKey = 'tornadoNext'; // 敌人身上记「下次能被命中的时间」的字段；融合后保留的纯旋风用另一个（weapon-manager.js keepGale）
    this.time = 0;
    const scene = ctx.scene;
    // 池里是普通对象（逻辑位置 x/y + 几个显示对象），显示对象的可见性自己管
    this.pool = new Pool(() => {
      const add = (key, depth) => scene.add.image(0, 0, key).setDepth(depth).setBlendMode(ADD).setVisible(false);
      const t = {
        // 漏斗画在怪的下面（负责人 12-24：旋风多了看不见底下的怪）；怪上面只留 ElementArt.wind 的前半圈风线
        body: add('tornado', UNDER_FOES).setOrigin(0.5, FUNNEL_ORIGIN_Y),
        body2: add('tornado', UNDER_FOES).setOrigin(0.5, FUNNEL_ORIGIN_Y).setFlipX(true),
        base: add('blade', DEPTH.shadow),
        halo: add('glow', DEPTH.shadow),
      };
      t.parts = [t.body, t.body2, t.base, t.halo];
      return t;
    }, 12);
    this._near = [];
    this.hole = new BlackHole(this, { core: 1 / PULL_RANGE, calm: 0.25 }); // 只有虚空龙卷用
    this.dim = 1; // 旋风盖住屏幕太多时整体调淡（crowdDim）
  }

  // 场上所有旋风（融合旋风和保留的普通旋风一起算）大约盖住屏幕多少 → 越多越淡，最淡剩一半：底下的怪和别的特效要看得见
  crowdDim() {
    const host = this.avoidOf || this;
    let area = 0;
    // 风土 / 风光融合后主体是沙尘暴 / 激光，不是旋风：只算旋风类的
    for (const w of [host, host.gale]) if (w instanceof Tornado) w.pool.forEachActive((t) => { area += t.radius * t.radius * 4.4; }); // 漏斗宽 2r、高约 2.2r
    return Math.max(0.5, Math.min(1, 1.1 - area / (GAME_WIDTH * GAME_HEIGHT)));
  }

  update(dt) {
    const { player } = this.ctx;
    this.time += dt;
    this.timer -= dt;
    if (player.alive && (this.timer <= 0 || this.owed > 0)) {
      // 数量有上限：每次最多 maxPerCast 个，场上最多 maxAlive 个（多重施法最多 +bonusCap）
      const d = this.def, due = this.timer <= 0;
      const want = Math.min(d.maxPerCast, this.stats.count + Math.min(d.bonusCap, player.stats.projectileBonus) + this.mod('countAdd', 0));
      const room = (this.avoidOf ? d.galeAlive : d.maxAlive) - this.pool.size; // avoidOf：融合后保留的那份普通旋风
      const count = Math.max(0, Math.min(due ? want : this.owed, room));
      if (due) this.timer = this.stats.cooldown * player.stats.cooldownMul;
      // 场上满了放不下的先欠着，空出位置就补，最多补到 owe 个、不往下一次攒。不然冷却缩短反而放得更少，30 帧的手机也比 60 帧少。
      // 融合后保留的那份不欠：它一直是丢掉的，补了所有风融合都会变强
      this.owed = this.avoidOf ? 0 : Math.max(0, (due ? Math.min(want, d.owe || 0) : this.owed) - count);
      for (let i = 0; i < count; i++) this.spawn(i, count);
      if (count > 0) Sound.play('whoosh'); // 12-14 用户：风用呼啸声
    }
    this.updateTornados(dt);
    if (this.mod('sideEvery', 0) > 0) this.updateSideWind(dt);
  }

  /**
   * 风守（觉醒路线 wind.defense）：侧风 → 开路（设计指导 §2，框架版，正式版暂不发卡）。
   * 每 sideEvery 秒沿最近的移动方向两侧各刮一道侧风：移动轴两侧 sideReach 以内、沿轴前后 sideLen 以内的敌人被垂直往外吹（sidePush）并受少量伤害。
   * 静止时沿最近一次移动方向；正后方、正前方不在侧风里（护不到）。不吸怪。
   * 二觉：侧风后 0.25 秒在前方缺口两边（前方 ±45° 扇形）再推一次，把挡路的怪往两侧推出路线。
   * @module M03
   * @feature ES-WIND-01.a
   * @owner Claude（主要开发者，直接推 main）
   * @status IN_PROGRESS
   * @contract 只往外推、不吸；每道侧风每个敌人最多一次；控制照旧乘韧性（hitReact）
   * @depends M01/wind.defense, M04/hit
   * @verify tools/test/check-frame.mjs（wind）
   * @evidence pending
   * @completed pending
   */
  updateSideWind(dt) {
    const { player, grid } = this.ctx;
    this.sideT = (this.sideT ?? 0.5) - dt;
    if (this.openT !== undefined && this.openT !== null) {
      this.openT -= dt;
      if (this.openT <= 0) { this.openT = null; this.openPath(); }
    }
    if (this.sideT > 0 || !player.alive) return;
    this.sideT = this.mod('sideEvery', 1.2) * player.stats.cooldownMul;
    const fx = player.facingX || 1;
    const fy = player.facingY || 0;
    const reach = this.mod('sideReach', 200) * player.stats.areaMul;
    const len = this.mod('sideLen', 130) * player.stats.areaMul;
    const push = this.mod('sidePush', 260);
    const dmg = this.stats.damage * player.stats.damageMul * this.mod('sideMul', 0.8);
    let n = 0;
    for (const e of grid.queryCircle(player.x, player.y, Math.hypot(reach, len), this._near || (this._near = []))) {
      if (e.dead) continue;
      const rx = e.x - player.x;
      const ry = e.y - player.y;
      const along = rx * fx + ry * fy;          // 沿移动方向
      const side = rx * -fy + ry * fx;          // 垂直方向（正 = 左侧）
      if (Math.abs(along) > len || Math.abs(side) > reach || Math.abs(side) < 12) continue;
      const s = Math.sign(side);
      this.hit(e, dmg, e.x + fy * s * 40, e.y - fx * s * 40, push); // 从内侧往外吹
      n++;
    }
    // ES-VFX-23 · 旧觉醒侧风保留原判定，改用短弧分流。
    this.sideFx = { x: player.x, y: player.y, t: this.time, angle: Math.atan2(fy, fx), reach, len };
    this.sideGusts = (this.sideGusts || 0) + 1;
    this.sideHits = (this.sideHits || 0) + n;
    if (this.mod('openPath', 0)) this.openT = 0.25;
  }

  // 开路：前方 ±45° 扇形里的敌人往两侧推出路线
  openPath() {
    const { player, grid } = this.ctx;
    const fx = player.facingX || 1;
    const fy = player.facingY || 0;
    const R = this.mod('sideReach', 200) * player.stats.areaMul * 1.2;
    const push = this.mod('openPush', 240);
    for (const e of grid.queryCircle(player.x, player.y, R, this._near)) {
      if (e.dead) continue;
      const rx = e.x - player.x;
      const ry = e.y - player.y;
      const along = rx * fx + ry * fy;
      const side = rx * -fy + ry * fx;
      if (along <= 0 || Math.abs(side) > along) continue; // 前方 ±45°
      const s = Math.sign(side) || 1;
      this.hit(e, 1, e.x + fy * s * 40, e.y - fx * s * 40, push, { small: true });
      this.openHits = (this.openHits || 0) + 1;
    }
  }

  // 朝最近的敌人方向放出（屏幕里的优先；多个时散开），没有敌人就随机方向
  spawn(i, count) {
    const t = this.pool.obtain();
    if (!t) return;
    const { player, enemies } = this.ctx;
    let base = rand() * Math.PI * 2;
    let bestD = Infinity;
    for (const e of enemies.list) {
      const d = (e.x - player.x) ** 2 + (e.y - player.y) ** 2 + (inView(player, e) ? 0 : 1e12);
      if (d < bestD) {
        bestD = d;
        base = Math.atan2(e.y - player.y, e.x - player.x);
      }
    }
    // 融合后保留的纯旋风：优先朝融合旋风没去的方向（夹角 ≥ 60°）最近的敌人放，两种颜色不叠在一起；那边没怪就照旧
    if (this.avoidOf && this.avoidOf.lastBase !== undefined) {
      let far = Infinity;
      for (const e of enemies.list) {
        const a = Math.atan2(e.y - player.y, e.x - player.x), d = (e.x - player.x) ** 2 + (e.y - player.y) ** 2;
        if (d < far && Math.cos(a - this.avoidOf.lastBase) < 0.5) { far = d; base = a; }
      }
    }
    this.lastBase = base;
    const s = this.stats;
    const pal = this.palette;
    t.heading = base + (i - (count - 1) / 2) * this.def.spread;
    t.seed = rand() * 10;
    t.sparkAt = null;
    t.studyR = this.ctx.combat.traits.galeMul; // 风研修特性（T-044）：主旋风半径，画面和判定都用 t.radius
    t.radius = s.radius * player.stats.areaMul * this.mod('radiusMul', 1) * t.studyR;
    t.dmg = s.damage * player.stats.damageMul;
    t.pull = Math.max(s.pull, this.mod('pull', 0));
    t.speed = this.def.speed * this.mod('speedMul', 1);
    t.trailT = 0;
    t.life = s.life * this.mod('lifeMul', 1);
    t.maxLife = t.life;
    t.baseR = t.radius;            // 风专精「长风」：按卷入的新敌人逐渐变大
    t.extended = 0;
    t.caught = t.caught || new Set();
    t.caught.clear();
    t.steerT = undefined; // T-084 路径：对象池复用要清
    t.aimX = undefined;
    t.aimY = undefined;
    this.resetCarry(t);
    // 漩涡（spawnAhead）：生成在前方一段距离，吸力中心不要在玩家身上（用户：吸过来的怪让角色扣血，负收益）
    const ahead = this.mod('spawnAhead', 0);
    t.cx = player.x + Math.cos(t.heading) * ahead;   // 直线前进的中心线位置（实际位置 = 中心线 + 左右摆动）
    t.cy = player.y + Math.sin(t.heading) * ahead;
    t.x = t.cx;
    t.y = t.cy;
    const bodyColor = this.fused ? mixHex(HEX.gale, (ELEMENTS[this.fused] || MAIN_ELEMENTS[this.fused]).color, 0.6) : HEX.gale;
    t.body.setTint(bodyColor);
    t.body2.setTint(bodyColor);
    t.base.setTint(this.fused && this.mod('trailFire', 0) ? ELEMENTS.fire.color : pal.color); // 风的绿色；火焰旋风用火色
    t.halo.setTint(pal.accent);
    for (const o of t.parts) o.setVisible(true);
    t.dust = this.ctx.combat.emitter('spark', this.fused ? pal.accent : pal.color, { speed: 80, life: 420, scale: 0.75 });
    return t;
  }

  // ---- T-086 携带状态（只有纯风）----
  resetCarry(t) {
    t.carry = null;
    (t.given || (t.given = new Set())).clear();     // 这股风用携带给过状态的敌人（serial）
    (t.swirled || (t.swirled = new Set())).clear(); // 这股风用扩散给过状态的敌人
  }

  /**
   * 命中前调用：e 身上有技能直接打上的状态 → 带走一种（没带东西时才换；同类只刷新时间），传播来的状态不算来源（不递归）。
   * 两股风同时在场时优先带不一样的。返回 true = e 就是来源，不再挂给它
   */
  carryTake(t, e, cfg) {
    const st = this.ctx.combat.status;
    const kinds = st.nativeKinds(e, this._kinds || (this._kinds = []));
    let kind = t.carry && t.carry.kind;
    if (!kinds.length || (kind && !kinds.includes(kind))) return false;
    if (!kind) {
      const others = [];
      this.pool.forEachActive((o) => { if (o !== t && o.carry) others.push(o.carry.kind); });
      kind = kinds.find((k) => !others.includes(k)) || kinds[0];
      this.carryPicks = (this.carryPicks || 0) + 1; // 测试读取
    }
    const time = (left) => Math.max(cfg.keep, left);
    t.carry = kind === 'burn' ? { kind, per: e.burnPer, layers: Math.min(cfg.burnMax, e.burnStacks), time: time(e.burnTime), src: e.burnSrc }
      : kind === 'poison' ? { kind, per: e.poisonPer, layers: 1, time: time(e.poisonTime), src: e.poisonSrc }
        : { kind, per: 0, layers: 1, time: time(kind === 'wet' ? e.wet : 0), src: null };
    t.carry.t = cfg.time;
    return true;
  }

  // 命中后调用（先挂会让这一击自己把它扩散出去）：带着的状态挂给没给过的敌人，每只一次
  carryGive(t, e) {
    const c = t.carry;
    if (!c || e.dead || t.given.has(e.serial) || t.swirled.has(e.serial)) return;
    t.given.add(e.serial);
    this.ctx.combat.status.carryTo(e, c);
    this.carryGives = (this.carryGives || 0) + 1; // 测试读取
  }

  /**
   * T-084 纯风路径（试验）：每股风每 st.every 秒重新找一次目标（不是每帧全场扫描：只查前方一块邻域，候选最多 maxCand 个），
   * 有限转向；优先带状态的密集敌群；两股风的目标点太近时后一股打折，自然分路；前方没怪就保持原方向。
   * 转向只改 heading：前进中心线 (cx, cy) 从当前点换方向接着走，不会瞬移。统计：steerTurns / steerIdle（测试读取）
   */
  steerAll(dt, st) {
    const { grid, player } = this.ctx;
    const aims = [];
    this.pool.forEachActive((t) => {
      t.steerT = (t.steerT ?? st.every * 0.5) - dt;
      if (t.aimX !== undefined && t.life > 0) aims.push(t);
      if (t.steerT > 0) return;
      t.steerT = st.every;
      const hx = Math.cos(t.heading), hy = Math.sin(t.heading);
      const ax = t.x + hx * st.ahead, ay = t.y + hy * st.ahead;
      const cand = grid.queryCircle(ax, ay, st.look, this._steer || (this._steer = []));
      let best = null, bestS = 0;
      const n = Math.min(cand.length, st.maxCand);
      for (let i = 0; i < n; i++) {
        const e = cand[i];
        if (e.dead || !inView(player, e)) continue;
        let s = 1;
        for (let j = 0; j < n; j++) {
          const o = cand[j];
          if (o !== e && !o.dead && (o.x - e.x) ** 2 + (o.y - e.y) ** 2 < st.near * st.near) s++;
        }
        if (e.burnTime > 0 || e.poison > 0 || e.wet > 0 || e.chill > 0 || e.shock > 0) s += st.statusW;
        for (const o of aims) if (o !== t && (o.aimX - e.x) ** 2 + (o.aimY - e.y) ** 2 < st.split * st.split) s = 0; // 分路：别的风已经瞄着这一团就不选（没有别的目标时保持原来散开的方向）
        const dx = e.x - t.x, dy = e.y - t.y;
        if (dx * hx + dy * hy < -20) s *= 0.3; // 身后的怪：不太值得掉头
        if (s > bestS) { bestS = s; best = e; }
      }
      if (!best) { this.steerIdle = (this.steerIdle || 0) + 1; return; } // 空场：保持原方向
      t.aimX = best.x;
      t.aimY = best.y;
      if (!aims.includes(t)) aims.push(t);
      const want = Math.atan2(best.y - t.y, best.x - t.x);
      let dA = want - t.heading;
      dA = Math.atan2(Math.sin(dA), Math.cos(dA));
      const turn = Math.max(-st.turn, Math.min(st.turn, dA));
      if (Math.abs(turn) > 0.01) {
        t.heading += turn; // 中心线 (cx, cy) 不动，从这里换方向接着走
        this.steerTurns = (this.steerTurns || 0) + 1;
      }
    });
  }

  // 走到屏幕边：不再往外跑（负责人 12-24：技能打太远，屏幕外的怪还没看到就死了），改成贴着屏幕边走；
  // 不掉头往回，免得把怪往主角身上吹。带着怪走的（吸力）停在边上，到时间照常抛出去
  hugEdge(t) {
    const { player } = this.ctx;
    const dx = t.cx - player.x, dy = t.cy - player.y;
    let hx = Math.cos(t.heading), hy = Math.sin(t.heading);
    const outX = Math.abs(dx) > HALF_W - 10 && dx * hx > 0;
    const outY = Math.abs(dy) > HALF_H - 10 && dy * hy > 0;
    if (!outX && !outY) return;
    if (t.pull > 0) {
      if (outX) t.cx = player.x + Math.sign(dx) * (HALF_W - 10);
      if (outY) t.cy = player.y + Math.sign(dy) * (HALF_H - 10);
      return;
    }
    if (outX && outY) { hx = Math.abs(hx) > Math.abs(hy) ? 0 : -Math.sign(dx); hy = hx === 0 ? -Math.sign(dy) : 0; } // 到了角上：沿另一条边往回走
    else if (outX) { hx = 0; hy = Math.abs(hy) > 0.05 ? Math.sign(hy) : (Math.sin(t.seed) < 0 ? -1 : 1); }
    else { hy = 0; hx = Math.abs(hx) > 0.05 ? Math.sign(hx) : (Math.sin(t.seed) < 0 ? -1 : 1); }
    t.heading = Math.atan2(hy, hx);
  }

  // 吸怪的龙卷风（漩涡 / Lv5）结束时：把吸住的怪往远离玩家的方向抛出去（用户），抛飞期间也不造成碰撞伤害
  fling(t) {
    const { player, grid, combat } = this.ctx;
    const power = this.mod('fling', FLING);
    for (const e of grid.queryCircle(t.x, t.y, t.radius, this._near)) { // 只抛卷在里面的
      if (e.dead || e.boss) continue;
      let dx = e.x - player.x;
      let dy = e.y - player.y;
      const d = Math.hypot(dx, dy) || 1;
      dx /= d;
      dy /= d;
      const k = (1 - (e.kbResist || 0)) * e.ccMul; // × 韧性
      e.kbX += dx * power * k;
      e.kbY += dy * power * k;
      e.harmlessT = Math.max(e.harmlessT || 0, 0.8);
      combat.status.knockup(e, 0.5, 0);
    }
    combat.shockwave(t.x, t.y, t.radius * 2.2, this.palette.accent);
  }

  spawnChild(p, side) {
    const t = this.pool.obtain();
    if (!t) return;
    const pal = this.palette;
    t.heading = p.heading + side * 0.9;
    t.seed = rand() * 10;
    t.radius = (p.radius / (p.studyR || 1)) * 0.6; // 子旋风不吃研修半径
    t.studyR = 1;
    t.dmg = p.dmg * 0.6;
    t.pull = 0;
    t.speed = p.speed * 1.2;
    t.trailT = 0;
    t.life = t.maxLife = 1.4;
    t.child = true;
    this.resetCarry(t);
    t.cx = p.x;
    t.cy = p.y;
    t.x = p.x;
    t.y = p.y;
    t.body.setTint(HEX.gale);
    t.body2.setTint(HEX.gale);
    t.base.setTint(pal.color);
    t.halo.setTint(pal.accent);
    for (const o of t.parts) o.setVisible(true);
    t.dust = p.dust;
  }

  release(t) {
    t.child = false;
    for (const o of t.parts) o.setVisible(false);
    this.pool.release(t);
  }

  updateTornados(dt) {
    const { player, grid, combat } = this.ctx;
    const d = this.def;
    const s = this.stats;
    const near = this._near;
    const steer = this.dv('steer');
    if (steer) this.steerAll(dt, steer);
    const carry = this.dv('carryStatus'); // T-086（def.carry 是漩涡的拖拽比例，别混）
    this.dim += (this.crowdDim() - this.dim) * Math.min(1, dt * 4);
    this.pool.forEachActive((t) => {
      t.life -= dt;
      // 直线推进 + 垂直方向轻微摆动
      const hx = Math.cos(t.heading);
      const hy = Math.sin(t.heading);
      const vx = hx * t.speed;
      const vy = hy * t.speed;
      t.cx += vx * dt;
      t.cy += vy * dt;
      this.hugEdge(t);
      const side = Math.sin((t.maxLife - t.life) * 5 + t.seed) * d.sway;
      t.x = t.cx - hy * side;
      t.y = t.cy + hx * side;

      // 火焰旋风：沿途留下火焰地面
      if (this.mod('trailFire', 0)) {
        t.trailT -= dt;
        if (t.trailT <= 0) {
          t.trailT = TRAIL.interval;
          this.dropFire(t.x, t.y, t.dmg * this.mod('trailMul', TRAIL.dmgMul));
        }
      }

      // 出现时长大、消失前缩小淡出
      const age = t.maxLife - t.life;
      const k = Math.min(1, age / 0.25) * Math.min(1, t.life / 0.35);
      const grow = 0.4 + 0.6 * k;
      const fsc = ((t.radius * 1.75) / FUNNEL_TOP_W) * grow;           // 漏斗缩放（顶部宽 ≈ 半径 × 1.75）
      const sway = Math.sin(this.time * 5 + t.seed) * 4;                // 左右摆动
      const swap = 0.5 + 0.5 * Math.sin(this.time * 16 + t.seed);       // 两层交替 → 旋转感
      const squeeze = 1 + Math.sin(this.time * 9 + t.seed) * 0.05;
      const by = t.y + t.radius * 0.35;
      t.dim = this.dim; // ElementArt.wind 也用
      const opacity = (this.fused && !this.mod('trailFire', 0) ? k : k * .54) * this.dim; // 为纯风 / 火焰旋风的上升螺带留出暗部
      t.body.setPosition(t.x + sway, by).setScale(fsc * squeeze, fsc).setAlpha(opacity * (0.45 + 0.5 * swap));
      t.body2.setPosition(t.x + sway, by).setScale(fsc / squeeze, fsc).setAlpha(opacity * (0.45 + 0.5 * (1 - swap)));
      t.base.setPosition(t.x, by).setScale(((t.radius / BLADE_TEX_RADIUS) * 0.7 * grow), ((t.radius / BLADE_TEX_RADIUS) * 0.3 * grow))
        .setAlpha(0.7 * k * this.dim);
      t.base.setFlipX(Math.sin(this.time * 20 + t.seed) > 0);
      t.halo.setPosition(t.x, by - t.radius * 0.5).setScale((t.radius * 2.2) / 128).setAlpha(0.22 * k * this.dim);
      // 风痕：在漏斗高度范围内随机冒出，往上飘
      if (fxRand() < 0.7 * this.dim) {
        const h = fxRand();
        const halfW = (t.radius * 0.9) * (0.25 + 0.75 * h) * grow;
        t.dust.emitParticleAt(t.x + sway + (fxRand() - 0.5) * 2 * halfW, by - h * 144 * fsc * 0.85, 1);
      }

      if (t.carry) {
        t.carry.t -= dt;
        if (t.carry.t <= 0) t.carry = null;
        else if (fxRand() < 0.35) { // 少量对应颜色的粒子提示带着什么
          const a = fxRand() * Math.PI * 2;
          combat.emitter('ember', CARRY_COLOR[t.carry.kind], { speed: 60, life: 420, scale: 0.8 })
            .emitParticleAt(t.x + Math.cos(a) * t.radius * 0.7, by - fxRand() * t.radius, 1);
        }
      }

      if (this.hasElement('ice')) blockCircle(this.ctx.scene, t.x, t.y, t.radius); // 冰：龙卷风挡子弹
      // 漩涡（mod carry）：卷在里面的敌人跟着漩涡走、不造成碰撞伤害
      if (this.mod('carry', 0) > 0) {
        for (const e of grid.queryCircle(t.x, t.y, t.radius * 1.15, near)) {
          if (e.dead || e.boss) continue;
          e.x += vx * d.carry * e.ccMul * dt; // × 韧性：韧性高的跟不上，会掉队
          e.y += vy * d.carry * e.ccMul * dt;
          e.harmlessT = Math.max(e.harmlessT || 0, 0.25);
        }
      }

      // 吸引（只有虚空龙卷，Boss 不被吸）：两侧的敌人往中心拉，越近越狠；吸住的不咬人、不占地方（ES-HOLE-01），卷进来的一起被带走
      if (t.pull > 0) this.hole.at(t.x, t.y, t.radius * PULL_RANGE).suck(dt, t.pull);

      // 命中：伤害 + 击飞 + 往周围吹开（从龙卷风中心往外；风的击退倍率 ×1.5）。漩涡不吹（要把怪聚在一起）
      const push = t.pull > 0 ? 0 : (s.push ?? d.push) * this.mod('pushMul', 1);
      for (const e of grid.queryCircle(t.x, t.y, t.radius, near)) {
        if (e.dead || this.time < e[this.nextKey]) continue;
        e[this.nextKey] = this.time + d.hitInterval;
        this.gust(t, e);
        const isSource = carry ? this.carryTake(t, e, carry) : false;
        this.carrying = carry ? t : null; // 扩散反应用它和这股风的携带去重
        // ES-VFX-TRIO-D · 本次旋风命中的位置，仅供放电表现。
        if (this.fused === 'thunder') {
          t.sparkAt = this.ctx.scene.run.time;
          t.sparkX = e.x; t.sparkY = e.y;
        }
        this.hit(e, t.dmg, t.x, t.y, push);
        this.carrying = null;
        if (carry && !isSource) this.carryGive(t, e);
        if (!e.dead) combat.status.knockup(e, d.airTime * this.mod('airTimeMul', 1), t.dmg * d.landMul, skillLabel(this));
      }

      if (t.life <= 0) {
        if (t.pull > 0) this.fling(t);
        // 风暴眼（风的第二档觉醒）：结束时分裂成两个小龙卷风，朝两侧继续推进
        if (this.mod('split', false) && !t.child) for (const k of [-1, 1]) if (this.pool.size <= d.maxTotal) this.spawnChild(t, k); // 自己这一个马上收走，所以是 <=
        this.release(t);
      }
    });
    if (this.fires) this.updateFires(dt);
  }

  // 风专精「长风」（ES-SPEC-01）：每卷入一个新敌人延时 gustExtend 秒（合计最多 gustExtendMax），半径按延时比例最多 +gustGrowMax；
  // 同一敌人不重复续时，不重置控制抗性。life / maxLife 同时加，出场 / 消散动画不受影响。
  gust(t, e) {
    const ext = this.mod('gustExtend', 0);
    if (ext <= 0 || t.child || t.caught === undefined) return;
    if (t.caught.has(e.serial)) return;
    t.caught.add(e.serial);
    const max = this.mod('gustExtendMax', 1);
    if (t.extended >= max - 1e-6) return;
    const add = Math.min(ext, max - t.extended);
    t.extended += add;
    t.life += add;
    t.maxLife += add;
    t.radius = t.baseR * (1 + this.mod('gustGrowMax', 0.25) * (t.extended / max));
    this.gustTime = (this.gustTime || 0) + add; // 测试脚本读取
  }

  // ---- 火焰地面（火焰旋风专属） ----
  dropFire(x, y, dmg) {
    if (!this.fires) {
      const scene = this.ctx.scene;
      this.fires = new Pool(() => scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow - 1).setBlendMode(ADD), 40);
      this.flames = this.ctx.combat.emitter('ember', ELEMENTS.fire.color, { speed: 50, life: 600, scale: 0.8 });
    }
    this.fires.max = 40 + 17 * this.mod('trailLifeAdd', 0); // 烧得久就要多留几处
    const f = this.fires.obtain();
    if (!f) return;
    f.setPosition(x, y).setTint(ELEMENTS.fire.color).setScale((TRAIL.radius * 2.6) / 128).setAlpha(0.55);
    f.life = TRAIL.life + this.mod('trailLifeAdd', 0);
    f.tickT = 0;
    f.dmg = dmg;
  }

  updateFires(dt) {
    const near = this._near;
    this.fires.forEachActive((f) => {
      f.life -= dt;
      f.tickT -= dt;
      f.setAlpha(0.55 * Math.min(1, f.life / 0.5) * (0.85 + fxRand() * 0.15));
      if (fxRand() < 0.25) this.flames.emitParticleAt(f.x + (fxRand() - 0.5) * TRAIL.radius, f.y, 1);
      if (f.tickT <= 0) {
        f.tickT = TRAIL.tick;
        for (const e of this.ctx.grid.queryCircle(f.x, f.y, TRAIL.radius, near)) {
          if (!e.dead && !e.high) this.hit(e, f.dmg, f.x, f.y, 0, { small: true });
        }
      }
      if (f.life <= 0) this.fires.release(f);
    });
  }

  // 被融合消耗时清理画面上的残留对象
  formStats() {
    if (!(this.mod('sideEvery', 0) > 0)) return null;
    return `侧风 ${this.sideGusts || 0} 次，吹开 ${this.sideHits || 0} 次${this.mod('openPath', 0) ? `，开路推开 ${this.openHits || 0} 次` : ''}`;
  }

  destroy() {
    this.pool.forEachActive((t) => this.release(t));
    if (this.fires) this.fires.releaseAll();
  }
}
