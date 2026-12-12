// 水 · 潮汐环：周期性以自身为中心扩散水波，扫过的敌人受到伤害、被向外推开并潮湿（范围）。
// 外观：水波环贴图(wave) ADD 叠加，扩散时边缘甩出水珠；融合后换成融合元素色。
// 沸腾潮汐（水火，mod boilFx；用户：火直接没了）：水环内侧再叠一圈火环（火色、稍小、稍慢），环上不断冒火苗和白色蒸汽。
import { Pool } from '../core/pool.js';
import { DEPTH } from '../config/game.js';
import { WeaponBase } from './weapon-base.js';
import { ELEMENTS } from '../config/elements.js';

const ADD = Phaser.BlendModes.ADD;
const WAVE_TEX_RADIUS = 118; // wave 贴图里亮边的半径（256 贴图）
const DROPS_PER_FRAME = 3;

export class Nova extends WeaponBase {
  constructor(ctx) {
    super(ctx, 'nova');
    this.timer = 0.6;
    this.queue = 0;      // 本轮还要发出的水波数
    this.gapTimer = 0;
    this.nextId = 1;
    const scene = ctx.scene;
    this.pool = new Pool(() => {
      const w = scene.add.image(0, 0, 'wave').setDepth(DEPTH.effect - 1).setBlendMode(ADD);
      w.fire = scene.add.image(0, 0, 'wave').setDepth(DEPTH.effect - 2).setBlendMode(ADD).setVisible(false); // 沸腾潮汐的火环
      return w;
    }, 8);
    this._near = [];
  }

  update(dt) {
    const { player } = this.ctx;
    if (player.alive) {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.timer = this.stats.cooldown * player.stats.cooldownMul;
        this.queue = this.stats.waves + player.stats.projectileBonus + this.mod('wavesAdd', 0);
        this.gapTimer = 0;
      }
      if (this.queue > 0) {
        this.gapTimer -= dt;
        if (this.gapTimer <= 0) {
          this.emit();
          this.queue--;
          this.gapTimer = this.def.waveGap;
        }
      }
    }
    this.updateWaves(dt);
  }

  emit() {
    const w = this.pool.obtain();
    if (!w) return;
    const { player } = this.ctx;
    const s = this.stats;
    w.id = this.nextId++;
    w.t = 0;
    w.maxR = s.radius * player.stats.areaMul * this.mod('radiusMul', 1);
    w.dmg = s.damage * player.stats.damageMul;
    w.kb = s.knockback * this.mod('knockMul', 1);
    w.drops = this.ctx.combat.emitter('ember', this.palette.accent, { speed: 90, life: 360, scale: 0.6 });
    w.setPosition(player.x, player.y).setScale(0.05).setAlpha(1).setTint(this.palette.color);
    if (this.mod('boilFx', false)) {
      const { combat } = this.ctx;
      if (!this.flames) {
        this.flames = combat.emitter('ember', ELEMENTS.fire.color, { speed: 40, life: 520, scale: 1.0, gravityY: -220 });
        this.flameCores = combat.emitter('ember', ELEMENTS.fire.core, { speed: 30, life: 320, scale: 0.6, gravityY: -240 });
        this.steam = combat.emitter('glow', 0x6f7c88, { speed: 30, life: 700, scale: 0.3, gravityY: -70 }); // 蒸汽（ADD 叠加，用偏暗的灰才不会太亮）
      }
      w.fire.setVisible(true).setTint(ELEMENTS.fire.color).setScale(0.05).setAlpha(1);
    }
  }

  updateWaves(dt) {
    const { player, grid } = this.ctx;
    const near = this._near;
    const T = this.def.expandTime;
    this.pool.forEachActive((w) => {
      w.t += dt;
      const k = Math.min(1, w.t / T);
      const ease = 1 - (1 - k) * (1 - k); // 先快后慢
      const r = w.maxR * ease;
      const px = player.x;
      const py = player.y;
      w.setPosition(px, py).setScale(r / WAVE_TEX_RADIUS).setAlpha(k < 0.6 ? 0.95 : 0.95 * (1 - (k - 0.6) / 0.4));

      // 边缘甩水珠
      for (let i = 0; i < DROPS_PER_FRAME; i++) {
        const a = Math.random() * Math.PI * 2;
        w.drops.emitParticleAt(px + Math.cos(a) * r, py + Math.sin(a) * r, 1);
      }
      // 沸腾潮汐：内侧火环 + 火苗 + 蒸汽
      if (w.fire.visible) {
        const rf = r * 0.86;
        w.fire.setPosition(px, py).setScale(rf / WAVE_TEX_RADIUS).setAlpha((k < 0.5 ? 1 : 1 - (k - 0.5) / 0.5) * 0.95);
        for (let i = 0; i < 4; i++) {
          const a = Math.random() * Math.PI * 2;
          const rr = rf * (0.9 + Math.random() * 0.15);
          const roll = Math.random();
          const em = roll < 0.5 ? this.flames : roll < 0.75 ? this.flameCores : this.steam;
          em.emitParticleAt(px + Math.cos(a) * rr, py + Math.sin(a) * rr, 1);
        }
      }

      // 冲击波扫到的敌人（每道波对每个敌人只命中一次）
      grid.queryCircle(px, py, r, near);
      for (const e of near) {
        if (e.dead || e.novaHit === w.id) continue;
        e.novaHit = w.id;
        this.hit(e, w.dmg, px, py, w.kb);
        // 深渊潮汐（暗水）：被冲到的敌人陷入深渊减速
        const ns = this.mod('novaSlow', 0);
        if (ns > 0 && !e.dead) {
          e.fieldSlow = Math.max(e.fieldSlow, ns);
          e.fieldSlowT = Math.max(e.fieldSlowT, this.mod('novaSlowTime', 2));
        }
      }

      if (k >= 1) {
        w.fire.setVisible(false);
        this.pool.release(w);
      }
    });
  }

  // 被融合消耗时清理画面上的残留对象
  destroy() {
    this.pool.forEachActive((w) => w.fire.setVisible(false));
    this.pool.releaseAll();
  }
}
