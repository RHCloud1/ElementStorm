// 电毒合成技能 · 毒雷网（用户：电和毒太弱，形态上可以调）：
// 原"雷毒沼"（带电的毒沼路径）替换成全新形态——把中毒的敌人用电连成一张网。
//   播种：每 seedEvery 秒向范围内 seeds 个敌人射出毒电针（优先还没中毒的）：伤害 + 叠 seedStacks 层中毒 + 感电。
//   结网：每 pulse 秒，范围内每个中毒的敌人和身边最近的 links 个中毒敌人（linkDist 内）连上电弧；
//         每条电弧给两端造成伤害（每层中毒 +stackBonus），并把毒从层数高的一端传一层给低的一端（网会自己蔓延）。
//   系绳：主角和最近的中毒敌人之间也连一条（伤害 ×tetherMul），单个目标 / Boss 也打得到。
// 怪越密网越大——和别的技能形态都不一样（不是圈、不是路径、不是弹跳）。
// 外观：一张不停抖动的电网（外层毒绿柔光 + 中层电紫 + 白芯），结网瞬间整网闪亮后回落；节点上一点绿光。
import { DEPTH } from '../config/game.js';
import { ELEMENTS, TRAITS } from '../config/elements.js';
import { WeaponBase } from './weapon-base.js';
import { rand, fxRand } from '../core/rng.js';
import { inView } from '../core/view.js';

const ADD = Phaser.BlendModes.ADD;
const MAX_NODES = 60;
const MAX_LINKS = 70;
const JITTER_EVERY = 0.06;

export class Toxnet extends WeaponBase {
  constructor(ctx) {
    super(ctx, 'toxnet');
    const scene = ctx.scene;
    this.seedT = 0.3;
    this.pulseT = 0.5;
    this.jitterT = 0;
    this.flashK = 0;
    this.links = [];      // [a, b]（a 可以是主角）
    this.paths = [];      // 每条电弧的折线点（抖动时重算）
    this.g = scene.add.graphics().setDepth(DEPTH.effect).setBlendMode(ADD);
    this.sparks = ctx.combat.emitter('spark', ELEMENTS.poison.core, { speed: 140, life: 240, scale: 0.6 });
    this._near = [];
    this._nodes = [];
    this.pulses = 0;      // 测试脚本读取
    this.linkHits = 0;
  }

  update(dt) {
    const { player } = this.ctx;
    if (!player.alive) {
      this.g.clear();
      return;
    }
    const d = this.def;
    this.seedT -= dt;
    if (this.seedT <= 0) {
      this.seedT = d.seedEvery * player.stats.cooldownMul;
      this.seed();
    }
    this.pulseT -= dt;
    if (this.pulseT <= 0) {
      this.pulseT = d.pulse * player.stats.cooldownMul;
      this.weave();
    }
    this.flashK = Math.max(0, this.flashK - dt * 4);
    this.draw(dt);
  }

  // 毒电针：范围内（只挑屏幕里的）挑 seeds 个（没中毒的优先，其次层数少的）
  seed() {
    const { player, grid, combat } = this.ctx;
    const d = this.def;
    const R = d.range * this.reach;
    const cand = grid.queryCircle(player.x, player.y, R, this._near).filter((e) => !e.dead && inView(player, e));
    if (cand.length === 0) return;
    cand.sort((a, b) => (a.poison || 0) - (b.poison || 0) || rand() - 0.5);
    const dmg = this.stats.seedDamage * player.stats.damageMul;
    const pc = ELEMENTS.poison;
    for (let k = 0; k < Math.min(d.seeds, cand.length); k++) {
      const e = cand[k];
      combat.bolt(player.x, player.y - 10, e.x, e.y, pc.color, ELEMENTS.thunder.core, 0.6);
      this.zap(e, dmg, player.x, player.y);
      if (e.dead) continue;
      for (let s = 0; s < d.seedStacks; s++) combat.traits.poison(e, dmg, 5);
    }
  }

  zap(e, dmg, fx, fy) {
    this.hit(e, dmg * (1 + (e.poison || 0) * this.def.stackBonus), fx, fy, 0, { small: true, noTrait: true });
    if (!e.dead) this.ctx.combat.status.shock(e);
  }

  // 结网 + 结算
  weave() {
    const { player, grid, combat } = this.ctx;
    const d = this.def;
    const R = d.range * this.reach;
    const LD = d.linkDist * this.reach;
    const nodes = this._nodes;
    nodes.length = 0;
    for (const e of grid.queryCircle(player.x, player.y, R, this._near)) {
      if (!e.dead && e.poison > 0 && inView(player, e)) nodes.push(e);
      if (nodes.length >= MAX_NODES) break;
    }
    const links = this.links;
    links.length = 0;
    // 系绳：主角 ↔ 最近的中毒敌人
    let near = null;
    let nd = (d.tether * this.reach) ** 2;
    for (const e of nodes) {
      const q = (e.x - player.x) ** 2 + (e.y - player.y) ** 2;
      if (q < nd) { nd = q; near = e; }
    }
    if (near) links.push([player, near]);
    // 每个节点连最近的 links 个（已经连过的不重复连）
    const LD2 = LD * LD;
    for (let i = 0; i < nodes.length && links.length < MAX_LINKS; i++) {
      const a = nodes[i];
      for (let k = 0; k < d.links; k++) {
        let best = null;
        let bd = LD2;
        for (const b of nodes) {
          if (b === a || a._netLinked?.includes(b)) continue;
          const q = (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
          if (q < bd) { bd = q; best = b; }
        }
        if (!best) break;
        (a._netLinked || (a._netLinked = [])).push(best);
        (best._netLinked || (best._netLinked = [])).push(a);
        links.push([a, best]);
        if (links.length >= MAX_LINKS) break;
      }
    }
    for (const e of nodes) e._netLinked && (e._netLinked.length = 0);
    // 结算：每条电弧两端受伤 + 毒从高层传一层给低层
    const dmg = this.stats.linkDamage * player.stats.damageMul;
    const tp = TRAITS.poison;
    for (const [a, b] of links) {
      if (a === player) {
        if (!b.dead) this.zap(b, dmg * d.tetherMul, player.x, player.y);
        this.linkHits++;
        continue;
      }
      if (!a.dead) this.zap(a, dmg, b.x, b.y);
      if (!b.dead) this.zap(b, dmg, a.x, a.y);
      this.linkHits += 2;
      const hi = (a.poison || 0) >= (b.poison || 0) ? a : b;
      const lo = hi === a ? b : a;
      if (!lo.dead && hi.poison > (lo.poison || 0) + 1) {
        combat.status.poisonStack(lo, hi.poisonPer || dmg * tp.ratio, tp.time * combat.status.poisonMul, (lo.poison || 0) + 1);
      }
    }
    this.pulses++;
    this.flashK = 1;
    this.jitterT = 0; // 立刻重算电网形状
  }

  // 抖动的电网
  draw(dt) {
    const g = this.g;
    const links = this.links;
    // 已经死掉的端点从网上拿掉
    for (let i = links.length - 1; i >= 0; i--) if (links[i][0].dead || links[i][1].dead) links.splice(i, 1);
    this.jitterT -= dt;
    if (this.jitterT <= 0) {
      this.jitterT = JITTER_EVERY;
      this.paths.length = 0;
      for (const [a, b] of links) {
        const ay = a === this.ctx.player ? a.y - 10 : a.y;
        this.paths.push(this.jag(a.x, ay, b.x, b.y));
      }
      if (fxRand() < 0.5 && links.length) {
        const [a, b] = links[(fxRand() * links.length) | 0];
        const t = fxRand();
        this.sparks.emitParticleAt(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, 1);
      }
    }
    g.clear();
    if (this.paths.length === 0) return;
    const k = 0.5 + 0.5 * this.flashK;
    const layers = [
      [10, ELEMENTS.poison.color, 0.16 * k],
      [4, ELEMENTS.thunder.color, 0.55 * k],
      [1.6, 0xffffff, 0.85 * k],
    ];
    for (const [w, color, alpha] of layers) {
      g.lineStyle(w, color, alpha);
      for (const pts of this.paths) {
        g.beginPath();
        g.moveTo(pts[0], pts[1]);
        for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
        g.strokePath();
      }
    }
    // 节点上一点绿光
    g.fillStyle(ELEMENTS.poison.core, 0.5 * k);
    for (const [a, b] of links) {
      if (a !== this.ctx.player) g.fillCircle(a.x, a.y, 4);
      g.fillCircle(b.x, b.y, 4);
    }
  }

  // 折线：4 段，中间点沿法线随机偏移
  jag(x1, y1, x2, y2) {
    const pts = [x1, y1];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const amp = Math.min(14, len * 0.12);
    for (let i = 1; i < 4; i++) {
      const t = i / 4;
      const o = (fxRand() - 0.5) * 2 * amp;
      pts.push(x1 + dx * t + nx * o, y1 + dy * t + ny * o);
    }
    pts.push(x2, y2);
    return pts;
  }

  destroy() {
    this.g.clear();
    this.links.length = 0;
  }
}
