// 金币掉落：怪死亡掉落的金币，进入拾取范围后被吸向玩家，碰到加金币（直接进存档 Save）。
// 外观：金色小圆片 + 光晕，落地时弹一下，上下轻浮。
import { Pool } from '../core/pool.js';
import { Sound } from './sound.js';
import { DEPTH } from '../config/game.js';
import { HEX } from '../config/palette.js';
import { Save } from './save.js';
import { rand, fxRand } from '../core/rng.js';
import { pullLook } from '../core/pull-look.js';

const ADD = Phaser.BlendModes.ADD;
const COLLECT_R = 34;
const PULL = { start: 200, accel: 1500, max: 1100 };

export class CoinSystem {
  constructor(scene, player, run) {
    this.scene = scene;
    this.player = player;
    this.run = run;
    run.gold = 0; // 本局捡到的金币
    this.pool = new Pool(() => {
      const c = scene.add.image(0, 0, 'coin').setDepth(DEPTH.gem + 1);
      c.glow = scene.add.image(0, 0, 'glow').setDepth(DEPTH.gem).setBlendMode(ADD).setTint(HEX.gold);
      return c;
    }, 80);
    this.pool.name = 'coins';
    this.auto = null; // 磁环：同 xp.auto，金币一掉出来就往主角飞
    this.onEat = null;
    this.time = 0;
  }

  drop(x, y, value = 1, count = 1) {
    for (let i = 0; i < count; i++) {
      const c = this.pool.obtain();
      if (!c) return;
      const a = rand() * Math.PI * 2;
      const d = count > 1 ? 20 + rand() * 60 : 0;
      c.bx = x + Math.cos(a) * d;
      c.by = y + Math.sin(a) * d;
      c.value = value;
      c.t = 0;
      c.pullT = 0;
      c.speed = this.auto ? this.auto.start : 0;
      c.seed = fxRand() * 6;
      c.glow.setVisible(true);
      c.setPosition(c.bx, c.by).setScale((c.size = count > 3 ? 1.1 : 0.9));
    }
  }

  update(dt) {
    this.time += dt;
    const p = this.player;
    const pr = p.stats.pickupRadius;
    const { start, accel, max } = this.auto || PULL;
    this.pool.forEachActive((c) => {
      c.t += dt;
      const dx = p.x - c.bx;
      const dy = p.y - c.by;
      const d = Math.hypot(dx, dy) || 1;
      if (p.alive && (c.speed > 0 || d < pr)) {
        c.speed = Math.min(max, (c.speed || start) + accel * dt);
        const step = Math.min(d, c.speed * dt);
        c.bx += (dx / d) * step;
        c.by += (dy / d) * step;
      }
      let up = 0, k = 1; // 被吸住以后的样子（ES-PULL-02）
      if (c.speed > 0) ({ up, k } = pullLook((c.pullT += dt), d));
      const hop = up + (c.t < 0.35 ? Math.sin((c.t / 0.35) * Math.PI) * 18 : Math.sin(this.time * 4 + c.seed) * 3);
      c.setPosition(c.bx, c.by - hop).setScale(c.size * k);
      c.glow.setPosition(c.bx, c.by - hop).setScale(0.32 * k).setAlpha(0.55);
      if (p.alive && d < COLLECT_R) {
        this.run.gold += c.value;
        Sound.play('coin');
        if (!this.run.trial) Save.addGold(c.value); // 训练场不产资源（D17）
        c.glow.setVisible(false);
        this.pool.release(c);
        if (this.onEat) this.onEat();
      }
    });
  }

  // 磁脉冲（T-087）：同 xp.pullNear
  pullNear(x, y, r) {
    const got = [];
    this.pool.forEachActive((c) => {
      if (c.speed > 0 || (c.bx - x) ** 2 + (c.by - y) ** 2 > r * r) return;
      c.speed = PULL.start;
      got.push(c);
    });
    return got;
  }

  releaseAll() {
    this.pool.forEachActive((c) => { c.glow.setVisible(false); this.pool.release(c); });
  }
}
