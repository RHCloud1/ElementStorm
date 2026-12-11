// 水电合成技能 · 雷霆风暴（参考"围绕自身的雷暴"这种机制，用户提到凯南大招；只借鉴机制，不照搬名字/外观）：
// 自身周围形成风暴，每隔 interval 秒向范围内的随机敌人劈下闪电（伤害 + 感电 + 潮湿 → 可触发传导）；
// 同一敌人 markTime 秒内被劈满 marks 次 → 眩晕。由 PAIRS 的 result 生成（连锁闪电 + 潮汐环 被吸收、照常生效）。
// 外观：脚下两层反向旋转的水 / 电色风暴环 + 暗色云底 + 从高处劈下的闪电 + 命中闪光。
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
    this._near = [];
  }

  update(dt) {
    const { player, grid, combat } = this.ctx;
    const d = this.def;
    const s = this.stats;
    this.time += dt;
    const R = s.radius * player.stats.areaMul;
    const on = player.alive;
    for (const o of [this.cloud, this.ringA, this.ringB]) o.setVisible(on);
    if (!on) return;
    const breathe = 1 + Math.sin(this.time * 2.4) * 0.04;
    this.cloud.setPosition(player.x, player.y).setScale((R * 2.4) / 128, (R * 2.1) / 128).setAlpha(0.6);
    this.ringA.setPosition(player.x, player.y).setScale((R * breathe) / WAVE_TEX_RADIUS).setRotation(this.time * 1.5).setAlpha(0.35);
    this.ringB.setPosition(player.x, player.y).setScale((R * 0.8) / WAVE_TEX_RADIUS, (R * 0.72) / WAVE_TEX_RADIUS)
      .setRotation(-this.time * 2.2).setAlpha(0.3);
    if (Math.random() < 0.4) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * R;
      this.sparks.emitParticleAt(player.x + Math.cos(a) * r, player.y + Math.sin(a) * r, 1);
    }

    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = s.interval * player.stats.cooldownMul;
    const list = grid.queryCircle(player.x, player.y, R, this._near).filter((e) => !e.dead);
    if (list.length === 0) return;
    // 优先劈没被劈过 / 层数少的
    const t = list[Math.floor(Math.random() * list.length)];
    const el = ELEMENTS.thunder;
    combat.bolt(t.x + (Math.random() - 0.5) * 60, t.y - 260, t.x, t.y, el.color, el.core, 1.0);
    combat.flash(t.x, t.y, 70, ELEMENTS.water.color, 0.6, 160);
    const x = t.x;
    const y = t.y;
    this.hit(t, s.damage * player.stats.damageMul, x, y - 40, 40);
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

  destroy() {
    for (const o of [this.cloud, this.ringA, this.ringB]) o.setVisible(false);
  }
}
