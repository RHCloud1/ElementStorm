// 土 · 裂地：朝最近的敌人方向（多条时扇形），岩刺从玩家脚下开始沿直线依次破土而出，
// 每根岩刺刺中范围内的敌人：伤害 + 眩晕（土的特性）+ 小击退。
// 外观：岩刺贴图(spike) 琥珀褐色，冒出时从地面快速伸长（缩放 + 轻微过冲），停留后下沉淡出；
// 破土瞬间扬起尘土（土色粒子）+ 地面一圈暗色裂痕光。
import { Pool } from '../core/pool.js';
import { DEPTH } from '../config/game.js';
import { WeaponBase } from './weapon-base.js';
import { fxRand } from '../core/rng.js';

export class Fissure extends WeaponBase {
  constructor(ctx) {
    super(ctx, 'fissure');
    this.timer = 0.6;
    const scene = ctx.scene;
    this.spikes = new Pool(() => {
      const k = scene.add.image(0, 0, 'spike').setOrigin(0.5, 0.95).setDepth(DEPTH.enemy + 1);
      k.crack = scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow); // 普通混合：暗色压暗地面，像裂开的坑
      return k;
    }, 48);
    this.queue = [];   // 等待冒出的岩刺 { x, y, at, r, dmg }
    this.time = 0;
    this._near = [];
  }

  update(dt) {
    const { player } = this.ctx;
    this.time += dt;
    this.timer -= dt;
    if (this.timer <= 0 && player.alive) {
      if (this.cast()) this.timer = this.stats.cooldown * player.stats.cooldownMul;
      else this.timer = 0.15;
    }
    // 按时间依次冒出
    for (let i = this.queue.length - 1; i >= 0; i--) {
      const q = this.queue[i];
      if (this.time >= q.at) {
        this.erupt(q);
        this.queue.splice(i, 1);
      }
    }
    this.updateSpikes(dt);
  }

  cast() {
    const { player, enemies } = this.ctx;
    const d = this.def;
    let target = null;
    let bestD = d.range * d.range;
    for (const e of enemies.list) {
      if (e.dead || e.high) continue;
      const dd = (e.x - player.x) ** 2 + (e.y - player.y) ** 2;
      if (dd < bestD) {
        bestD = dd;
        target = e;
      }
    }
    if (!target) return false;
    const s = this.stats;
    const lines = s.lines + Math.min(1, player.stats.projectileBonus);
    const base = Math.atan2(target.y - player.y, target.x - player.x);
    const r = s.radius * player.stats.areaMul;
    const dmg = s.damage * player.stats.damageMul;
    for (let l = 0; l < lines; l++) {
      const a = base + (l - (lines - 1) / 2) * d.fan;
      for (let k = 1; k <= s.spikes; k++) {
        this.queue.push({
          x: player.x + Math.cos(a) * d.spacing * k,
          y: player.y + Math.sin(a) * d.spacing * k + 16,
          at: this.time + k * d.stepTime,
          r, dmg,
        });
      }
    }
    return true;
  }

  erupt(q) {
    const { grid, combat } = this.ctx;
    const pal = this.palette;
    const k = this.spikes.obtain();
    if (k) {
      k.t = 0;
      k.life = this.def.spikeLife;
      k.base = (q.r / 30) * (0.85 + fxRand() * 0.3);
      k.setPosition(q.x, q.y).setTint(pal.color).setScale(k.base, 0.05).setAlpha(1).setFlipX(fxRand() < 0.5);
      k.crack.setVisible(true).setPosition(q.x, q.y).setTint(pal.dark ?? pal.color).setScale((q.r * 2.2) / 128, (q.r * 1.0) / 128).setAlpha(0.8);
    }
    combat.burst(q.x, q.y, pal.core, 4, 'ember', { speed: 150, life: 380, scale: 0.8 });
    for (const e of grid.queryCircle(q.x, q.y, q.r, this._near)) {
      if (!e.dead && !e.high && e._fissureAt !== q.at) {
        e._fissureAt = q.at; // 同一根岩刺只打一次
        this.hit(e, q.dmg, q.x, q.y + 30, 90, { blast: true });
      }
    }
  }

  updateSpikes(dt) {
    this.spikes.forEachActive((k) => {
      k.t += dt;
      // 0~0.08 秒快速伸出（过冲到 1.15），然后回弹到 1；最后 0.2 秒下沉淡出
      let sy;
      if (k.t < 0.08) sy = (k.t / 0.08) * 1.15;
      else if (k.t < 0.14) sy = 1.15 - ((k.t - 0.08) / 0.06) * 0.15;
      else sy = 1;
      const out = Math.max(0, k.t - (k.life - 0.2)) / 0.2;
      k.setScale(k.base, k.base * sy * (1 - out * 0.7)).setAlpha(1 - out);
      k.crack.setAlpha(0.8 * (1 - k.t / k.life));
      if (k.t >= k.life) {
        k.crack.setVisible(false);
        this.spikes.release(k);
      }
    });
  }

  destroy() {
    this.queue.length = 0;
    this.spikes.forEachActive((k) => {
      k.crack.setVisible(false);
      this.spikes.release(k);
    });
  }
}
