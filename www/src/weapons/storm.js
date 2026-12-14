// 水电合成技能 · 雷霆风暴（参考"围绕自身的雷暴"这种机制，用户提到凯南大招；只借鉴机制，不照搬名字/外观）：
// 自身周围形成风暴，范围内敌人每 wetTick 秒挂一次潮湿（用户要求；可被风扩散出去），每隔 interval 秒向范围内的随机敌人劈下闪电（伤害 + 感电 + 潮湿 → 可触发传导）；
// 每次最多劈 targets 个敌人（按普通闪电判定，潮湿 → 传导覆盖整个风暴）；雷暴圈边缘碰到就受伤（edgeMul）。
// 同一敌人 markTime 秒内被劈满 marks 次 → 眩晕。由 PAIRS 的 result 生成（连锁闪电 + 潮汐环 被吸收、照常生效）。
// 外观：暗色云底 + 淡淡的水 / 电色风暴环（底色）+ **风暴边缘的动态闪电**（沿圆周噼啪跳动的弧形电光，
// 每 0.06 秒重画一次、整体旋转，偶尔向内分叉；用户要求参考凯南大招那种外围电光）+ 从高处劈下的闪电 + 命中闪光。
import { DEPTH } from '../config/game.js';
import { ELEMENTS } from '../config/elements.js';
import { WeaponBase } from './weapon-base.js';

const ADD = Phaser.BlendModes.ADD;
const WAVE_TEX_RADIUS = 118;

export class Storm extends WeaponBase {
  constructor(ctx) {
    super(ctx, 'storm');
    this.timer = 0;
    this.time = 0;
    const scene = ctx.scene;
    this.cloud = scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow - 2).setTint(0x0a1030);
    this.ringA = scene.add.image(0, 0, 'wave').setDepth(DEPTH.shadow - 1).setBlendMode(ADD).setTint(ELEMENTS.thunder.color);
    this.ringB = scene.add.image(0, 0, 'wave').setDepth(DEPTH.shadow - 1).setBlendMode(ADD).setTint(ELEMENTS.water.color);
    this.sparks = ctx.combat.emitter('spark', ELEMENTS.thunder.core, { speed: 60, life: 260, scale: 0.6 });
    this.edge = scene.add.graphics().setDepth(DEPTH.effect - 1).setBlendMode(ADD); // 边缘动态闪电
    this.edgeT = 0;
    this._near = [];
  }

  update(dt) {
    const { player, grid, combat } = this.ctx;
    const d = this.def;
    const s = this.stats;
    this.time += dt;
    const R = s.radius * player.stats.areaMul;
    const on = player.alive;
    for (const o of [this.cloud, this.ringA, this.ringB, this.edge]) o.setVisible(on);
    if (!on) return;
    const breathe = 1 + Math.sin(this.time * 2.4) * 0.04;
    this.cloud.setPosition(player.x, player.y).setScale((R * 2.4) / 128, (R * 2.1) / 128).setAlpha(0.6);
    this.ringA.setPosition(player.x, player.y).setScale((R * breathe) / WAVE_TEX_RADIUS).setRotation(this.time * 1.5).setAlpha(0.16);
    this.ringB.setPosition(player.x, player.y).setScale((R * 0.8) / WAVE_TEX_RADIUS, (R * 0.72) / WAVE_TEX_RADIUS)
      .setRotation(-this.time * 2.2).setAlpha(0.14);
    // 边缘动态闪电：快速重画（闪烁感），跟随玩家
    this.edgeT -= dt;
    if (this.edgeT <= 0) {
      this.edgeT = 0.06;
      this.drawEdge(R);
    }
    this.edge.setPosition(player.x, player.y);
    if (Math.random() < 0.4) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * R;
      this.sparks.emitParticleAt(player.x + Math.cos(a) * r, player.y + Math.sin(a) * r, 1);
    }

    // 风暴区域挂潮湿：范围内所有敌人（潮湿可被旋风的扩散带到风暴外面）
    this.wetT = (this.wetT || 0) - dt;
    if (this.wetT <= 0) {
      this.wetT = d.wetTick;
      for (const e of grid.queryCircle(player.x, player.y, R, this._near)) if (!e.dead) combat.status.wet(e);
    }

    // 雷暴圈：边缘电光碰到的敌人受伤（同一只每 edgeGap 秒一次，按普通闪电判定）
    this.edgeHitT = (this.edgeHitT || 0) - dt;
    if (this.edgeHitT <= 0) {
      this.edgeHitT = 0.1;
      const band = d.edgeBand;
      for (const e of grid.queryCircle(player.x, player.y, R + band, this._near)) {
        if (e.dead || (e.stormEdgeAt && this.time - e.stormEdgeAt < d.edgeGap)) continue;
        const dist = Math.hypot(e.x - player.x, e.y - player.y);
        if (Math.abs(dist - R) > band + e.radius * 0.5) continue;
        e.stormEdgeAt = this.time;
        this.hit(e, s.damage * d.edgeMul * player.stats.damageMul, player.x, player.y, 60);
        combat.burst(e.x, e.y, ELEMENTS.thunder.core, 2, 'spark', { speed: 140, life: 200, scale: 0.5 });
      }
    }

    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = s.interval * player.stats.cooldownMul;
    const all = grid.queryCircle(player.x, player.y, R, this._near).filter((e) => !e.dead);
    if (all.length === 0) return;
    // 每次最多劈 targets 个不同的敌人（用户：区域内最多三个目标被雷击），优先潮湿的；
    // 被劈的按普通闪电判定（电元素：感电，潮湿 → 传导，传导的电弧覆盖整个风暴里潮湿的敌人）
    const wet = all.filter((e) => e.wet > 0);
    const pool = wet.length >= d.targets ? wet : all;
    const n = Math.min(d.targets, pool.length);
    for (let k = 0; k < n; k++) {
      const j = k + Math.floor(Math.random() * (pool.length - k));
      const t = pool[j];
      pool[j] = pool[k];
      pool[k] = t;
      this.strike(t);
    }
  }

  strike(t) {
    const { player, combat } = this.ctx;
    const d = this.def;
    const el = ELEMENTS.thunder;
    combat.bolt(t.x + (Math.random() - 0.5) * 60, t.y - 260, t.x, t.y, el.color, el.core, 1.0, 'thunder');
    combat.flash(t.x, t.y, 70, ELEMENTS.water.color, 0.6, 160);
    const x = t.x;
    const y = t.y;
    this.hit(t, this.stats.damage * player.stats.damageMul, x, y - 40, 40);
    if (t.dead) return;
    combat.status.wet(t);
    // 风暴印记：markTime 内被劈满 marks 次 → 眩晕
    const now = this.time;
    if (!t.stormMarkAt || now - t.stormMarkAt > d.markTime) t.stormMarks = 0;
    t.stormMarkAt = now;
    t.stormMarks = (t.stormMarks || 0) + 1;
    if (t.stormMarks >= d.marks) {
      t.stormMarks = 0;
      combat.status.stun(t, d.stunTime);
      combat.burst(x, y, el.core, 6, 'spark', { speed: 200, life: 260, scale: 0.7 });
    }
  }

  // 在半径 R 的圆周上画 arcs 段弧形电光（每段由抖动的点组成），再随机加 1～2 道向内的分叉；坐标相对玩家
  drawEdge(R) {
    const g = this.edge;
    const c = this.ctx.combat;
    const el = ELEMENTS.thunder;
    const water = ELEMENTS.water;
    g.clear();
    const arcs = 7;
    for (let k = 0; k < arcs; k++) {
      if (Math.random() < 0.15) continue; // 偶尔缺一段，更像在噼啪跳
      const start = this.time * 1.3 + (k / arcs) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const span = 0.45 + Math.random() * 0.35;
      const pts = [];
      const n = 9;
      for (let i = 0; i <= n; i++) {
        const a = start + (span * i) / n;
        const r = R * (1 + (Math.random() - 0.5) * 0.09);
        pts.push(Math.cos(a) * r, Math.sin(a) * r);
      }
      c.ribbon(g, pts, 26, k % 2 ? water.color : el.color, 0.2);
      c.ribbon(g, pts, 9, el.color, 0.8);
      c.ribbon(g, pts, 3, 0xffffff, 1);
    }
    // 向内的分叉
    const forks = 1 + (Math.random() < 0.5 ? 1 : 0);
    for (let f = 0; f < forks; f++) {
      const a = Math.random() * Math.PI * 2;
      const pts = c.boltPath(Math.cos(a) * R, Math.sin(a) * R, Math.cos(a + 0.3) * R * 0.62, Math.sin(a + 0.3) * R * 0.62);
      c.ribbon(g, pts, 7, el.color, 0.45);
      c.ribbon(g, pts, 2, 0xffffff, 0.85);
    }
  }

  destroy() {
    for (const o of [this.cloud, this.ringA, this.ringB, this.edge]) o.setVisible(false);
  }
}
