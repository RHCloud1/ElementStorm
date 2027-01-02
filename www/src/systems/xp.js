// 经验：经验球掉落、磁吸、拾取、升级计数。升级界面由 GameScene 根据 pending 打开。
import { Pool } from '../core/pool.js';
import { Sound } from './sound.js';
import { DEPTH, LIMITS, xpToNext, PACE, CHAIN } from '../config/game.js';
import { HEX } from '../config/palette.js';
import { rand } from '../core/rng.js';
import { Trials } from './trials.js';
import { pullLook } from '../core/pull-look.js';

const PULL = { start: 180, accel: 1400, max: 1100 }; // 被吸住后的起步速度 / 加速度 / 最高速度

export class XpSystem {
  constructor(scene, player, run) {
    this.scene = scene;
    this.player = player;
    this.run = run;
    this.pending = 0; // 还没选择的升级次数
    this.auto = null;  // 磁环（characters.js fly）：经验一掉出来就往主角飞，不看距离；值 = 飞行参数
    this.onEat = null; // 磁环：吃到一枚时调
    this.pool = new Pool(() => scene.add.image(0, 0, 'gem').setDepth(DEPTH.gem), LIMITS.maxGems);
    this.pool.name = 'gems';
    this.pace = Trials.on(run, 'pace'); // T-104 开场节奏试验
    this.chain = !!(scene.realm && Trials.on(run, 'chain')); // T-173 秘境连着选卡试验：只攒着选，不改经验
    this.since = 0;                     // 上一次停下来选（升级 / 遗物 / 事件）到现在多久
    this.held = 0;                      // 最早一次没选的升级等了多久（T-182）
    run.xpNext = xpToNext(run.level, this.pace);
  }

  drop(x, y, value) {
    const g = this.pool.obtain();
    if (!g) {
      // 经验球太多：把经验加到一个已有的球上
      const list = this.pool.active;
      if (list.length > 0) this.setValue(list[Math.floor(rand() * list.length)], null, value);
      return;
    }
    g.setPosition(x, y);
    g.magnet = !!this.auto;
    g.pullT = 0;
    g.setOrigin(0.5, 0.5);
    g.speed = this.auto ? this.auto.start : 0;
    this.setValue(g, value, 0);
  }

  setValue(g, value, add) {
    g.value = value !== null ? value : g.value + add;
    // 经验越多水晶越大，大额变金色
    if (g.value >= 10) g.setTint(HEX.gold).setScale(1.25);
    else if (g.value >= 4) g.clearTint().setScale(1.05);
    else g.clearTint().setScale(0.8);
    g.size = g.scaleX;
  }

  // 把所有经验球吸过来（P3 宝箱/道具用）
  magnetAll() {
    this.pool.forEachActive((g) => {
      if (!g.magnet) {
        g.magnet = true;
        g.speed = PULL.start;
      }
    });
  }

  // 磁脉冲（T-087）：吸住半径内还没被吸的经验球，返回新吸到的（道具磁铁 / 基础拾取已经吸住的不算）
  pullNear(x, y, r) {
    const got = [];
    this.pool.forEachActive((g) => {
      if (g.magnet || (g.x - x) ** 2 + (g.y - y) ** 2 > r * r) return;
      g.magnet = true;
      g.speed = PULL.start;
      got.push(g);
    });
    return got;
  }

  // 攒着的几次一起选（两个试验任一个打开）
  get batch() { return this.pace || this.chain; }

  // 现在能不能停下来选（没打开试验 = 升级就停）
  get due() {
    const C = this.pace ? PACE : CHAIN;
    if (!this.batch || this.run.level - this.pending < C.keep) return true;
    if (this.chain && this.held >= C.gap + C.wait) return true; // 遗物、领域、事件、暂停都会让 since 从头数：一个接一个时升级会一直等不到（T-182）
    if (this.since < C.gap) return false;
    if (this.since >= C.gap + C.wait) return true;
    const p = this.player, R = C.near;
    return !this.scene.grid.queryCircle(p.x, p.y, R, this._near || (this._near = [])).some((e) => !e.dead);
  }

  update(dt) {
    this.since += dt;
    this.held = this.pending > 0 ? this.held + dt : 0;
    const p = this.player;
    const pickR = p.stats.pickupRadius;
    const pickR2 = pickR * pickR;
    const collectR = p.radius + 8;
    const { accel, max } = this.auto || PULL;
    this.pool.forEachActive((g) => {
      const dx = p.x - g.x;
      const dy = p.y - g.y;
      const d2 = dx * dx + dy * dy;
      if (!g.magnet && d2 < pickR2) {
        g.magnet = true;
        g.speed = PULL.start;
      }
      if (!g.magnet) return;
      const d = Math.sqrt(d2) || 1;
      if (d < collectR) {
        Sound.play('gem');
        this.add(g.value * this.player.stats.xpMul);
        this.pool.release(g);
        if (this.onEat) this.onEat();
        return;
      }
      g.speed = Math.min(max, g.speed + accel * dt);
      const step = Math.min(d, g.speed * dt);
      g.x += (dx / d) * step;
      g.y += (dy / d) * step;
      const look = pullLook((g.pullT += dt), d - step); // 只改样子
      g.setScale(g.size * look.k).setOrigin(0.5, 0.5 + look.up / g.displayHeight);
    });
  }

  add(value) {
    const run = this.run;
    run.xp += value;
    while (run.xp >= run.xpNext) {
      run.xp -= run.xpNext;
      run.level++;
      Sound.play('levelup');
      run.xpNext = xpToNext(run.level, this.pace);
      this.pending++;
      // 每次升级回血（用户：20%）
      const p = this.player;
      if (p.alive && p.stats.levelUpHeal > 0) p.heal(p.stats.maxHp * p.stats.levelUpHeal);
    }
  }
}
