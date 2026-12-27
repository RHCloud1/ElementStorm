// 刷怪：按刷怪表（关卡的 spawn，默认 SPAWN_TABLE）贴着屏幕边外面一圈生成敌人；把跑太远的敌人拉回它那一侧的屏幕边。主角跑的方向上少刷，留出走位的空间。
import { SPAWN_TABLE, ENEMIES, enemyHpMul, enemyDmgMul, SPAWN } from '../config/enemies.js';
import { HALF_W, HALF_H, edgeDist } from '../core/view.js';
import { randRange } from '../core/math.js';
import { rand } from '../core/rng.js';
import { METAL } from '../config/elements.js';
import { CROWD, DASH, OPEN, THICK_SIZE, isDasher } from '../config/intel.js';

export class Spawner {
  constructor(scene, enemies, player) {
    this.scene = scene;
    this.enemies = enemies;
    this.player = player;
    this.acc = 0;
    this.table = SPAWN_TABLE; // 关卡制：GameScene 换成 stage.spawn
    this.rateMul = 1;         // 关卡刷怪倍率
    this.waveMul = 1;         // 无尽高压波 / 喘息期（systems/endless-pressure.js）
    this.force = null;        // 无尽轮换（ES-SHIFT-01）：这一考的刷怪段，有就不看刷怪表
    this.press = null;        // 无尽压力分段：按份额把普通刷怪换成远程 / 金属 / 突进怪
    this.t = 0;               // 这一局过了几秒（突进怪上限看它）
    this.dashNext = 0;        // 开局：到第几秒才能再来一只突进怪
    this.seg = null;          // 上一帧在哪一段
    enemies.onRecycle = (e) => this.recycle(e);
  }

  segmentAt(t) {
    const T = this.table;
    let seg = T[0];
    let next = null;
    for (let i = 0; i < T.length; i++) {
      if (T[i].time <= t) {
        seg = T[i];
        next = T[i + 1] || null;
      }
    }
    return { seg, next };
  }

  update(dt, t) {
    const { seg, next } = this.force ? { seg: this.force, next: null } : this.segmentAt(t);
    this.t = t;
    if (seg !== this.seg) {
      this.seg = seg;
      if (seg.intel) this.acc = Math.max(this.acc, 0.6); // 一次出一队，间隔长：换段时先攒大半，别空等
      if (seg.wave && this.onWave) this.onWave(seg.wave);
    }
    const span = seg.span || (next ? next.time - seg.time : 300);
    const k = Math.min(1, (t - seg.time) / span);
    const rate = (seg.rate + (seg.rateEnd - seg.rate) * k) * this.rateMul * this.waveMul;

    this.acc += rate * dt;
    const hpMul = enemyHpMul(t);
    this.dmgMul = enemyDmgMul(t);
    while (this.acc >= 1) {
      this.acc -= 1;
      if (seg.fears && t < OPEN && this.enemies.count >= (seg.fears.crowd || CROWD)) continue; // 敌情的开局：场上够多了先不来
      if (seg.crowd && this.enemies.count >= seg.crowd) continue; // 怪潮（ES-WAVE-01）
      this.spawnFrom(seg, hpMul);
    }
  }

  pickType(seg) {
    let total = 0;
    for (const [, w] of seg.types) total += w;
    let r = rand() * total;
    for (const [id, w] of seg.types) {
      r -= w;
      if (r <= 0) return id;
    }
    return seg.types[0][0];
  }

  // 现在还能再出几只会突进的怪（负责人 12-24：开局带突进的怪不能大量刷，config/intel.js DASH）；开局以后不限
  dashRoom() {
    if (this.t >= OPEN) return Infinity;
    if (this.t < DASH.from || this.t < this.dashNext) return 0;
    let n = 0;
    for (const e of this.enemies.list) if (!e.dead && isDasher(e.typeId)) n++;
    return Math.max(0, DASH.max - n);
  }

  // 抽一种怪；突进怪不能再出了就在这一段的其他怪里重抽。elite：精英用，开局一律不用突进怪
  draw(seg, elite = false) {
    const id = this.pickType(seg);
    if (!isDasher(id)) return id;
    const room = this.dashRoom();
    if (elite ? room === Infinity : room > 0) return id;
    const calm = seg.types.filter(([k]) => !isDasher(k));
    return calm.length ? this.pickType({ types: calm }) : id;
  }

  /**
   * 屏幕边外面 margin 像素那一圈上的随机点。主角在跑时，正前方那条路上只留 SPAWN.ahead 成，其余换到别的方向
   * （负责人 12-24：「不能在主角逃跑的方向上大量刷怪 要给一点操作空间 要能稍微拉怪」）。
   * @module M05
   * @feature ES-SPAWN-02
   * @owner Claude（主要开发者，直接推 main；数值 Codex）
   * @status REVIEW
   * @contract 站着不动时和原来一样四周均匀；跑动时正前方明显比别处少；总数不变，只换位置
   * @depends config/enemies SPAWN, entities/player.runX
   * @verify tools/test/check-kite.mjs
   * @evidence docs/design-spawn-kite.md
   * @completed pending
   */
  ringPoint(margin = SPAWN.margin) {
    let pt = this.anyPoint(margin);
    if (this.ahead(pt) && rand() >= SPAWN.ahead) for (let i = 0; i < 8 && this.ahead(pt); i++) pt = this.anyPoint(margin);
    return pt;
  }

  // 这个点是不是在主角正在跑的路上
  ahead(pt) {
    const p = this.player, run = Math.hypot(p.runX, p.runY);
    if (run < 0.25) return false;
    const dx = pt.x - p.x, dy = pt.y - p.y;
    return dx * p.runX + dy * p.runY > Math.cos(SPAWN.lane) * Math.hypot(dx, dy) * run;
  }

  anyPoint(margin) {
    const p = this.player;
    const w = HALF_W + margin, h = HALF_H + margin;
    const ends = rand() < SPAWN.ends;            // 上下两边 / 左右两边
    const side = rand() < 0.5 ? -1 : 1;
    const k = rand() * 2 - 1;                    // 沿着这条边的位置
    return ends ? { x: p.x + k * w, y: p.y + side * h } : { x: p.x + side * w, y: p.y + k * h };
  }

  // 从主角朝 angle 方向看过去，屏幕边外面 margin 像素处的点
  edgePoint(angle, margin = SPAWN.margin) {
    const ux = Math.cos(angle), uy = Math.sin(angle);
    const d = edgeDist(ux, uy, margin);
    return { x: this.player.x + ux * d, y: this.player.y + uy * d };
  }

  spawnFrom(seg, hpMul) {
    let typeId = this.draw(seg);
    // 金属怪混入（ES-ACID-01，config/elements.js METAL）：GameScene 按关卡设 metalShare（第 1 关为 0，不额外消耗随机数）；敌情那几段自己定怪种，不混
    if (!seg.intel && !seg.crowd && this.metalShare > 0 && rand() < this.metalShare) { typeId = METAL.unit; this.metalSpawned = (this.metalSpawned || 0) + 1; }
    else if (this.press && !seg.shift) typeId = this.press.pick(typeId); // 只有无尽进到有份额的段才消耗随机数
    const squad = seg.types.find(([id]) => id === typeId)?.[2]; // 敌情：一队几只
    let n = squad || ENEMIES[typeId].group || 1;
    if (isDasher(typeId) && this.t < OPEN) {
      n = 1;
      this.dashNext = this.t + DASH.gap;
    }
    const wide = squad > 1 ? Math.round(26 * Math.sqrt(n)) : 40; // 一队散开多宽
    const line = n > 1 && seg.spread;                            // 重甲：沿屏幕边一字排开，隔 spread 像素一只
    const pt = this.ringPoint(SPAWN.margin + (n > 1 && !line ? Math.max(SPAWN.groupPad, wide - 10) : 0));
    const flat = Math.abs(pt.y - this.player.y) >= HALF_H;       // 从上下两边来
    for (let i = 0; i < n; i++) {
      if (this.enemies.count >= this.enemies.pool.max) return;
      const k = line ? (i - (n - 1) / 2) * line : 0;
      const ox = line ? (flat ? k : 0) : n > 1 ? randRange(-wide, wide) : 0;
      const oy = line ? (flat ? 0 : k) : n > 1 ? randRange(-wide, wide) : 0;
      const e = this.enemies.spawn(typeId, pt.x + ox, pt.y + oy, hpMul * (seg.thick || 1), this.dmgMul || 1);
      if (!e) continue;
      if (seg.fears) e.fears = seg.fears;    // 敌情：怕哪几种元素（combat.damage × weak）
      if (seg.xpMul) e.xpValue *= seg.xpMul; // 换了怪，给的总经验不变
      if (seg.thick > 1) { e.sizeMul = THICK_SIZE; e.radius *= THICK_SIZE; }
    }
  }

  // 直接生成（Boss/特殊波次用，P3）
  spawnAt(typeId, x, y, hpMul = 1) {
    return this.enemies.spawn(typeId, x, y, hpMul);
  }

  // 被甩掉的怪：还从它那一侧的屏幕边追上来，小怪有 SPAWN.flank 成绕到斜前方两侧（开局 OPEN 秒不绕，技能还没成型）。以前全挪到主角前进方向，往哪跑哪里就堵上（负责人 12-24）
  recycle(e) {
    const p = this.player;
    let a = Math.atan2(e.y - p.y, e.x - p.x) + randRange(-0.35, 0.35);
    if (!e.boss && !e.elite && (this.t >= OPEN || SPAWN.flankOpen) && Math.hypot(p.runX, p.runY) >= 0.25 && rand() < SPAWN.flank) {
      const [near, far] = SPAWN.shoulder;
      a = Math.atan2(p.runY, p.runX) + randRange(near, far) * (rand() < 0.5 ? -1 : 1);
    }
    const pt = this.edgePoint(a, e.boss ? SPAWN.boss : e.elite ? SPAWN.elite : SPAWN.margin);
    e.x = pt.x;
    e.y = pt.y;
    e.kbX = 0;
    e.kbY = 0;
  }
}
