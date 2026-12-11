// 敌人管理：对象池、追踪玩家、互相推开、接触伤害、远处回收、受击闪白。
// 伤害结算与死亡不在这里，见 systems/combat.js。
import { Pool } from '../core/pool.js';
import { ENEMIES } from '../config/enemies.js';
import { DEPTH, LIMITS } from '../config/game.js';

const KNOCKBACK_DECAY = 8;    // 击退速度衰减速度
const SEPARATION = 0.5;       // 推开力度（0~1）

export class EnemyManager {
  constructor(scene, player, grid) {
    this.scene = scene;
    this.player = player;
    this.grid = grid;
    this.pool = new Pool(() => scene.add.image(0, 0, 'slime').setDepth(DEPTH.enemy), LIMITS.maxEnemies);
    this._near = [];
    this.recycleDist = 1000; // 由 spawner 设置
    this.onRecycle = null;   // (enemy) => void，由 spawner 设置，把敌人挪到玩家前方
  }

  get count() {
    return this.pool.size;
  }

  get list() {
    return this.pool.active;
  }

  spawn(typeId, x, y, hpMul = 1) {
    const def = ENEMIES[typeId];
    const e = this.pool.obtain();
    if (!e) return null;
    e.setTexture(def.texture).setPosition(x, y).setAlpha(1).setScale(1).clearTint().setFlipX(false);
    e.typeId = typeId;
    e.def = def;
    e.maxHp = def.hp * hpMul;
    e.hp = e.maxHp;
    e.speed = def.speed;
    e.damage = def.damage;
    e.radius = def.radius;
    e.xpValue = def.xp;
    e.kbX = 0;
    e.kbY = 0;
    e.flash = 0;
    // 状态（combat.js 使用；P2 扩展更多元素状态）
    e.burnTime = 0;
    e.burnDps = 0;
    e.burnTick = 0;
    e.slowMul = 1;
    e.dead = false;
    return e;
  }

  release(e) {
    e.dead = true;
    this.pool.release(e);
  }

  // 受击：闪白 + 击退
  hitReact(e, fromX, fromY, force) {
    e.flash = 0.08;
    e.setTintFill(0xffffff);
    if (force > 0) {
      const resist = e.def.knockbackResist || 0;
      const dx = e.x - fromX;
      const dy = e.y - fromY;
      const len = Math.hypot(dx, dy) || 1;
      e.kbX += (dx / len) * force * (1 - resist);
      e.kbY += (dy / len) * force * (1 - resist);
    }
  }

  refreshTint(e) {
    if (e.flash > 0) return;
    if (e.burnTime > 0) e.setTint(0xffb080);
    else e.clearTint();
  }

  update(dt) {
    const px = this.player.x;
    const py = this.player.y;
    const grid = this.grid;
    grid.clear();
    grid.prune();

    const list = this.pool.active;
    const decay = Math.exp(-KNOCKBACK_DECAY * dt);

    // 1) 移动 + 建网格
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i];
      const dx = px - e.x;
      const dy = py - e.y;
      const d = Math.hypot(dx, dy) || 1;

      if (d > this.recycleDist && this.onRecycle) {
        this.onRecycle(e);
      } else {
        const sp = e.speed * e.slowMul;
        e.x += (dx / d) * sp * dt + e.kbX * dt;
        e.y += (dy / d) * sp * dt + e.kbY * dt;
        e.kbX *= decay;
        e.kbY *= decay;
        if (Math.abs(dx) > 4) e.setFlipX(dx < 0);
      }

      if (e.flash > 0) {
        e.flash -= dt;
        if (e.flash <= 0) {
          e.clearTint();
          this.refreshTint(e);
        }
      }
      grid.insert(e);
    }

    // 2) 互相推开（只看附近格子，避免叠成一坨）
    const near = this._near;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      grid.queryRadius(e.x, e.y, e.radius, near);
      let checked = 0;
      for (let j = 0; j < near.length && checked < 8; j++) {
        const o = near[j];
        if (o === e) continue;
        checked++;
        const dx = e.x - o.x;
        const dy = e.y - o.y;
        const min = e.radius + o.radius;
        const d2 = dx * dx + dy * dy;
        if (d2 >= min * min || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const push = ((min - d) / d) * SEPARATION * 0.5;
        e.x += dx * push;
        e.y += dy * push;
        o.x -= dx * push;
        o.y -= dy * push;
      }
    }

    // 3) 接触伤害
    const p = this.player;
    if (p.alive && p.invuln <= 0) {
      grid.queryCircle(px, py, p.radius, near);
      let maxDmg = 0;
      for (const e of near) if (e.damage > maxDmg) maxDmg = e.damage;
      if (maxDmg > 0) p.takeDamage(maxDmg);
    }
  }

  releaseAll() {
    this.pool.releaseAll();
  }
}
