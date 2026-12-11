// 刷怪：按 SPAWN_TABLE 在屏幕外的圆环上生成敌人；把跑太远的敌人挪到玩家前方。
import { SPAWN_TABLE, ENEMIES, enemyHpMul, enemyDmgMul, SPAWN_MARGIN, RECYCLE_FACTOR } from '../config/enemies.js';
import { GAME_WIDTH, GAME_HEIGHT } from '../config/game.js';
import { randRange } from '../core/math.js';

export class Spawner {
  constructor(scene, enemies, player) {
    this.scene = scene;
    this.enemies = enemies;
    this.player = player;
    this.acc = 0;
    this.ringRadius = Math.hypot(GAME_WIDTH / 2, GAME_HEIGHT / 2) + SPAWN_MARGIN;
    enemies.recycleDist = this.ringRadius * RECYCLE_FACTOR;
    enemies.onRecycle = (e) => this.recycle(e);
  }

  segmentAt(t) {
    let seg = SPAWN_TABLE[0];
    let next = null;
    for (let i = 0; i < SPAWN_TABLE.length; i++) {
      if (SPAWN_TABLE[i].time <= t) {
        seg = SPAWN_TABLE[i];
        next = SPAWN_TABLE[i + 1] || null;
      }
    }
    return { seg, next };
  }

  update(dt, t) {
    const { seg, next } = this.segmentAt(t);
    const span = next ? next.time - seg.time : 300;
    const k = Math.min(1, (t - seg.time) / span);
    const rate = seg.rate + (seg.rateEnd - seg.rate) * k;

    this.acc += rate * dt;
    const hpMul = enemyHpMul(t);
    this.dmgMul = enemyDmgMul(t);
    while (this.acc >= 1) {
      this.acc -= 1;
      this.spawnFrom(seg, hpMul);
    }
  }

  pickType(seg) {
    let total = 0;
    for (const [, w] of seg.types) total += w;
    let r = Math.random() * total;
    for (const [id, w] of seg.types) {
      r -= w;
      if (r <= 0) return id;
    }
    return seg.types[0][0];
  }

  // 圆环上的随机点；biasX/biasY 不为 0 时偏向该方向（玩家前方）
  ringPoint(biasX = 0, biasY = 0) {
    let angle = Math.random() * Math.PI * 2;
    if (biasX !== 0 || biasY !== 0) {
      angle = Math.atan2(biasY, biasX) + randRange(-0.9, 0.9);
    }
    return {
      x: this.player.x + Math.cos(angle) * this.ringRadius,
      y: this.player.y + Math.sin(angle) * this.ringRadius,
    };
  }

  spawnFrom(seg, hpMul) {
    const typeId = this.pickType(seg);
    const def = ENEMIES[typeId];
    const pt = this.ringPoint();
    const n = def.group || 1;
    for (let i = 0; i < n; i++) {
      if (this.enemies.count >= this.enemies.pool.max) return;
      const ox = n > 1 ? randRange(-40, 40) : 0;
      const oy = n > 1 ? randRange(-40, 40) : 0;
      this.enemies.spawn(typeId, pt.x + ox, pt.y + oy, hpMul, this.dmgMul || 1);
    }
  }

  // 直接生成（Boss/特殊波次用，P3）
  spawnAt(typeId, x, y, hpMul = 1) {
    return this.enemies.spawn(typeId, x, y, hpMul);
  }

  recycle(e) {
    const p = this.player;
    const pt = this.ringPoint(p.facingX, p.facingY);
    e.x = pt.x;
    e.y = pt.y;
    e.kbX = 0;
    e.kbY = 0;
  }
}
