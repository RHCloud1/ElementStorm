// 土电合成技能 · 雷岩柱（用户：土电的融合好奇怪 → 原"磁岩链"（每跳眩晕击退）换成新形态）：
// 每隔 every 秒，在附近敌人最密集的地方破土升起一根岩柱（最多 maxPillars 根，持续 life 秒）：
//   升起：半径 raiseRadius 内的敌人受伤 + 眩晕（土）；
//   引雷：岩柱是避雷针，每 zapEvery 秒从柱顶劈向周围 zapRange 内最多 zapTargets 个敌人（潮湿的优先，按普通闪电判定，潮湿可触发传导）。
// 外观：岩石尖柱（spike 贴图放大、土色）+ 柱顶一团跳动的电光 + 偶尔沿柱身爬下的小电弧；升起时冲击环 + 尘土，结束时下沉淡出。
import { Pool } from '../core/pool.js';
import { DEPTH } from '../config/game.js';
import { ELEMENTS, WET_PRIORITY } from '../config/elements.js';
import { WeaponBase } from './weapon-base.js';
import { rand, fxRand } from '../core/rng.js';
import { inView } from '../core/view.js';

const ADD = Phaser.BlendModes.ADD;
const PILLAR_H = 64 * 2.6; // spike 贴图高 64，放大 2.6 倍

export class Rodpillar extends WeaponBase {
  constructor(ctx) {
    super(ctx, 'rodpillar');
    const scene = ctx.scene;
    this.timer = 0.6;
    this.pillars = new Pool(() => {
      const p = scene.add.image(0, 0, 'spike').setOrigin(0.5, 0.95).setDepth(DEPTH.enemy + 2);
      p.base = scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow).setTint(ELEMENTS.earth.dark ?? 0x2a1a0c);
      p.orb = scene.add.image(0, 0, 'glow').setDepth(DEPTH.effect).setBlendMode(ADD).setTint(ELEMENTS.thunder.color);
      p.hot = scene.add.image(0, 0, 'glow').setDepth(DEPTH.effect + 1).setBlendMode(ADD).setTint(0xffffff);
      return p;
    }, 4);
    this.dust = ctx.combat.emitter('ember', ELEMENTS.earth.color, { speed: 160, life: 450, scale: 0.9 });
    this.sparks = ctx.combat.emitter('spark', ELEMENTS.thunder.core, { speed: 160, life: 240, scale: 0.6 });
    this._near = [];
    this.raised = 0;   // 测试脚本读取
    this.zaps = 0;
  }

  update(dt) {
    const { player } = this.ctx;
    const d = this.def;
    this.timer -= dt;
    if (this.timer <= 0 && player.alive) {
      this.timer = d.every * player.stats.cooldownMul;
      if (this.pillars.size < d.maxPillars) this.raise();
    }
    this.pillars.forEachActive((p) => this.updatePillar(p, dt));
  }

  // 附近敌人最密集的位置：随机抽 12 只，看谁周围 120 内的敌人最多
  bestSpot() {
    const { player, grid } = this.ctx;
    const cand = grid.queryCircle(player.x, player.y, this.def.range * this.reach, this._near).filter((e) => !e.dead && !e.high && inView(player, e));
    if (cand.length === 0) return null;
    let best = cand[0];
    let bestN = -1;
    const tmp = [];
    for (let k = 0; k < Math.min(12, cand.length); k++) {
      const e = cand[(rand() * cand.length) | 0];
      const n = grid.queryCircle(e.x, e.y, 120, tmp).length;
      if (n > bestN) { bestN = n; best = e; }
    }
    return { x: best.x, y: best.y };
  }

  raise() {
    const spot = this.bestSpot();
    if (!spot) return;
    const p = this.pillars.obtain();
    if (!p) return;
    const { player, grid, combat, scene } = this.ctx;
    const d = this.def;
    p.x = spot.x;
    p.y = spot.y + 10;
    p.t = 0;
    p.life = d.life;
    p.zapT = 0.25;
    p.setPosition(p.x, p.y).setTint(ELEMENTS.earth.core).setScale(2.0, 0.01).setAlpha(1);
    p.base.setVisible(true).setPosition(p.x, p.y).setScale(1.2, 0.5).setAlpha(0.8);
    p.orb.setVisible(true).setAlpha(0);
    p.hot.setVisible(true).setAlpha(0);
    // 升起：周围敌人受伤 + 眩晕
    const R = d.raiseRadius * player.stats.areaMul;
    const dmg = this.stats.raiseDamage * player.stats.damageMul;
    for (const e of grid.queryCircle(p.x, p.y, R, this._near)) {
      if (e.dead || e.high) continue;
      this.hit(e, dmg, p.x, p.y, 0, { noTrait: true, ground: true });
      if (!e.dead && !combat.aloft(e)) combat.status.stun(e, d.stun);
    }
    combat.shockwave(p.x, p.y, R, ELEMENTS.earth.color);
    combat.burst(p.x, p.y, ELEMENTS.earth.core, 14, 'ember', { speed: 260, life: 450, scale: 0.9 });
    scene.cameras.main.shake(70, 0.003);
    this.raised++;
  }

  updatePillar(p, dt) {
    const { player, grid, combat } = this.ctx;
    const d = this.def;
    p.t += dt;
    p.life -= dt;
    // 升起（0.12 秒冲出地面、略微回弹）/ 结束前 0.3 秒下沉淡出
    let sy = p.t < 0.12 ? (p.t / 0.12) * 2.8 : p.t < 0.2 ? 2.8 - ((p.t - 0.12) / 0.08) * 0.2 : 2.6;
    const out = Math.max(0, 0.3 - p.life) / 0.3;
    sy *= 1 - out * 0.8;
    p.setScale(2.0, sy).setAlpha(1 - out);
    const topY = p.y - PILLAR_H * (sy / 2.6) * 0.9;
    const pulse = 0.8 + Math.sin(p.t * 18) * 0.2 * fxRand();
    p.orb.setPosition(p.x, topY).setScale(0.55 * pulse).setAlpha((p.t > 0.15 ? 0.75 : 0) * (1 - out));
    p.hot.setPosition(p.x, topY).setScale(0.16 * pulse).setAlpha((p.t > 0.15 ? 0.95 : 0) * (1 - out));
    p.base.setAlpha(0.8 * (1 - out));
    if (fxRand() < 0.15) this.sparks.emitParticleAt(p.x, topY, 1);
    if (fxRand() < 0.04) combat.bolt(p.x, topY, p.x + (fxRand() - 0.5) * 20, p.y - 6, ELEMENTS.thunder.color, ELEMENTS.thunder.core, 0.3);
    // 引雷：劈向周围最多 zapTargets 个敌人（潮湿的优先）
    p.zapT -= dt;
    if (p.zapT <= 0 && p.t > 0.15 && out === 0) {
      p.zapT = d.zapEvery * player.stats.cooldownMul;
      const R = d.zapRange * this.reach;
      const cand = grid.queryCircle(p.x, p.y, R, this._near).filter((e) => !e.dead && inView(player, e));
      cand.sort((a, b) => {
        const da = (a.x - p.x) ** 2 + (a.y - p.y) ** 2;
        const db = (b.x - p.x) ** 2 + (b.y - p.y) ** 2;
        return (a.wet > 0 ? da / (WET_PRIORITY * WET_PRIORITY) : da) - (b.wet > 0 ? db / (WET_PRIORITY * WET_PRIORITY) : db);
      });
      const dmg = this.stats.zapDamage * player.stats.damageMul;
      for (let k = 0; k < Math.min(d.zapTargets, cand.length); k++) {
        const e = cand[k];
        combat.bolt(p.x, topY, e.x, e.y, ELEMENTS.thunder.color, ELEMENTS.thunder.core, 0.8);
        this.hit(e, dmg, p.x, p.y, 0, { small: true, noTrait: true });
        if (!e.dead) combat.status.shock(e);
        this.zaps++;
      }
    }
    if (p.life <= 0) {
      p.base.setVisible(false);
      p.orb.setVisible(false);
      p.hot.setVisible(false);
      this.pillars.release(p);
    }
  }

  destroy() {
    this.pillars.forEachActive((p) => {
      p.base.setVisible(false);
      p.orb.setVisible(false);
      p.hot.setVisible(false);
      this.pillars.release(p);
    });
  }
}
