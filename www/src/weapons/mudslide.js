// 水土合成技能 · 泥石流：每隔一段时间朝敌人最多的方向推出一道扇形泥浪（从脚下往外推进），
// 前沿扫到的敌人：伤害 + 眩晕/强击退（土的特性）+ 潮湿 + 泥浆减速；之后被泥浪推着继续往外走（远离主角）。
// 外观：前沿一排泥团（普通混合的深褐色压暗地面 + 水色反光 ADD）+ 飞溅的泥点和水珠，越往外越宽、末端淡出。
import { Pool } from '../core/pool.js';
import { DEPTH } from '../config/game.js';
import { ELEMENTS } from '../config/elements.js';
import { WeaponBase } from './weapon-base.js';
import { fxRand } from '../core/rng.js';
import { inView } from '../core/view.js';

const ADD = Phaser.BlendModes.ADD;
const BLOBS = 13;
const MUD = 0x7a4a22; // 泥浆褐（要比地面亮，才看得出泥浪）

export class Mudslide extends WeaponBase {
  constructor(ctx) {
    super(ctx, 'mudslide');
    this.timer = 0.6;
    const scene = ctx.scene;
    this.waves = new Pool(() => {
      const w = { blobs: [], hit: new Set() };
      for (let i = 0; i < BLOBS; i++) {
        const mud = scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow).setTint(MUD).setVisible(false);
        const glow = scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow + 1).setBlendMode(ADD).setTint(ELEMENTS.earth.color).setVisible(false);
        const shine = scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow + 1).setBlendMode(ADD).setTint(ELEMENTS.water.color).setVisible(false);
        w.blobs.push({ mud, glow, shine });
      }
      return w;
    }, 4);
    this.dirt = ctx.combat.emitter('ember', ELEMENTS.earth.color, { speed: 120, life: 420, scale: 0.8 });
    this.rocks = ctx.combat.emitter('shard', ELEMENTS.earth.color, { speed: 170, life: 450, scale: 0.22 });
    this.drops = ctx.combat.emitter('ember', ELEMENTS.water.core, { speed: 140, life: 360, scale: 0.55 });
    this._near = [];
  }

  update(dt) {
    const { player } = this.ctx;
    this.timer -= dt;
    if (this.timer <= 0 && player.alive) {
      this.timer = this.stats.cooldown * player.stats.cooldownMul;
      this.launch();
    }
    this.updateWaves(dt);
  }

  // 朝敌人最多的方向：把附近敌人按方向分 8 份，挑最多的那份
  bestAngle() {
    const { player, enemies } = this.ctx;
    const bins = new Array(8).fill(0);
    for (const e of enemies.list) {
      if (e.dead || !inView(player, e)) continue;
      const dx = e.x - player.x;
      const dy = e.y - player.y;
      if (dx * dx + dy * dy > 500 * 500) continue;
      const a = Math.atan2(dy, dx);
      bins[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8]++;
    }
    let best = 0;
    for (let i = 1; i < 8; i++) if (bins[i] > bins[best]) best = i;
    return best * (Math.PI / 4);
  }

  launch() {
    const w = this.waves.obtain();
    if (!w) return;
    const { player } = this.ctx;
    w.ox = player.x;
    w.oy = player.y;
    w.angle = this.bestAngle();
    w.dist = 20;
    w.hit.clear();
    for (const b of w.blobs) {
      b.mud.setVisible(true);
      b.glow.setVisible(true);
      b.shine.setVisible(true);
    }
  }

  release(w) {
    for (const b of w.blobs) {
      b.mud.setVisible(false);
      b.glow.setVisible(false);
      b.shine.setVisible(false);
    }
    this.waves.release(w);
  }

  updateWaves(dt) {
    const { player, grid, combat } = this.ctx;
    const d = this.def;
    const area = player.stats.areaMul;
    const travel = d.travel * this.reach;
    const dmg = this.stats.damage * player.stats.damageMul;
    this.waves.forEachActive((w) => {
      w.dist += d.speed * dt;
      const k = w.dist / travel;
      const fade = Math.min(1, (1 - k) / 0.2);
      const half = d.halfAngle;
      // 前沿泥团
      for (let i = 0; i < BLOBS; i++) {
        const a = w.angle - half + (2 * half * i) / (BLOBS - 1);
        const wob = Math.sin(w.dist * 0.05 + i * 1.7) * 8;
        const x = w.ox + Math.cos(a) * (w.dist + wob);
        const y = w.oy + Math.sin(a) * (w.dist + wob);
        const size = (40 + w.dist * 0.07) * area;
        const b = w.blobs[i];
        b.mud.setPosition(x, y).setScale((size * 2.4) / 128, (size * 1.9) / 128).setAlpha(0.9 * fade);
        b.glow.setPosition(x, y).setScale((size * 2.2) / 128).setAlpha(0.35 * fade);
        b.shine.setPosition(x, y - size * 0.25).setScale((size * 1.1) / 128).setAlpha(0.45 * fade);
        const r = fxRand();
        if (r < 0.3) this.dirt.emitParticleAt(x, y, 1);
        else if (r < 0.45) this.rocks.emitParticleAt(x, y, 1);
        else if (r < 0.6) this.drops.emitParticleAt(x, y, 1);
      }
      // 前沿扫到的敌人：命中一次（伤害 + 土的眩晕/击退 + 潮湿 + 减速），之后跟着泥浪往外推
      const ux = Math.cos(w.angle);
      const uy = Math.sin(w.angle);
      for (const e of grid.queryCircle(w.ox, w.oy, w.dist + d.band, this._near)) {
        if (e.dead) continue;
        const dx = e.x - w.ox;
        const dy = e.y - w.oy;
        const r = Math.hypot(dx, dy);
        if (r < w.dist - d.band) continue;
        let da = Math.atan2(dy, dx) - w.angle;
        da = Math.atan2(Math.sin(da), Math.cos(da));
        if (Math.abs(da) > half) continue;
        if (!w.hit.has(e)) {
          w.hit.add(e);
          this.hit(e, dmg, w.ox, w.oy, 120);
          if (e.dead) continue;
          combat.status.wet(e);
          e.fieldSlow = Math.max(e.fieldSlow, d.slow);
          e.fieldSlowT = d.slowTime;
        }
        // 往外推
        const rx = dx / (r || 1);
        const ry = dy / (r || 1);
        e.x += rx * d.speed * d.carry * e.ccMul * dt; // × 韧性
        e.y += ry * d.speed * d.carry * e.ccMul * dt;
      }
      if (w.dist >= travel) this.release(w);
    });
  }

  destroy() {
    this.waves.forEachActive((w) => this.release(w));
  }
}
