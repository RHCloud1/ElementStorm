// 水 · 潮汐环：周期性以自身为中心扩散水波，水波扫过的敌人受到伤害、被向外推开并潮湿。
// 外观：水波环贴图(wave) ADD 叠加，扩散时边缘甩出水珠。
import { Pool } from '../core/pool.js';
import { WEAPONS, ELEMENTS } from '../config/elements.js';
import { DEPTH } from '../config/game.js';

const ADD = Phaser.BlendModes.ADD;
const WAVE_TEX_RADIUS = 118; // wave 贴图里亮边的半径（256 贴图）
const DROPS_PER_FRAME = 3;

export class Tide {
  constructor(ctx) {
    this.ctx = ctx; // { scene, player, enemies, grid, combat }
    this.def = WEAPONS.tide;
    this.level = 1;
    this.timer = 0.6;
    this.queue = 0;      // 本轮还要发出的水波数
    this.gapTimer = 0;
    this.nextId = 1;
    this.el = ELEMENTS[this.def.element];
    const scene = ctx.scene;
    this.pool = new Pool(() => scene.add.image(0, 0, 'wave').setDepth(DEPTH.effect - 1).setBlendMode(ADD)
      .setTint(this.el.color), 8);
    this.drops = ctx.combat.emitter('ember', this.el.core, { speed: 90, life: 360, scale: 0.6 });
    this._near = [];
  }

  get stats() {
    return this.def.levels[this.level - 1];
  }

  update(dt) {
    const { player } = this.ctx;
    if (player.alive) {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.timer = this.stats.cooldown * player.stats.cooldownMul;
        this.queue = this.stats.waves + player.stats.projectileBonus;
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
    w.maxR = s.radius * player.stats.areaMul;
    w.dmg = s.damage * player.stats.damageMul;
    w.kb = s.knockback;
    w.setPosition(player.x, player.y).setScale(0.05).setAlpha(1);
  }

  updateWaves(dt) {
    const { player, grid, combat } = this.ctx;
    const near = this._near;
    const status = combat.status;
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
        this.drops.emitParticleAt(px + Math.cos(a) * r, py + Math.sin(a) * r, 1);
      }

      // 水波扫到的敌人（每道水波对每个敌人只命中一次）
      grid.queryCircle(px, py, r, near);
      for (const e of near) {
        if (e.dead || e.tideHit === w.id) continue;
        e.tideHit = w.id;
        combat.damage(e, w.dmg, { element: 'water', fromX: px, fromY: py, knockback: w.kb, color: '#bfe6ff' });
        if (!e.dead) status.wet(e);
      }

      if (k >= 1) this.pool.release(w);
    });
  }
}
