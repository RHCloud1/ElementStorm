// 风土合成技能 · 沙尘暴（用户：风土给沙尘暴，效果要有新意、别和已有的趋同）：
// 每隔一段时间，从主角脚下朝两个相反方向（敌人最多的方向 + 它的反方向）各推出一堵横贯屏幕的沙墙，一直扫到屏幕外（全屏）。
// 沙墙扫到的敌人（每次每只一次）：砂石伤害 + 致盲（status.blind：看不见主角、朝远离主角的方向乱走、不造成碰撞伤害、受到伤害 +15%）。
// 用户第二次（旋风能把怪推开，沙尘暴不够有"增益感"）：沙墙把扫到的敌人往外卷走一段（carryMax，精英减半，Boss 不卷），
// 两堵墙都是从主角往外推，所以永远是把怪推离主角。精英致盲时长减半，Boss 免疫。
// 外观：沙墙由一排翻滚的沙团组成（普通混合的深沙色压暗 + ADD 暖沙色亮面），前沿一条亮边，
// 墙里不断飞出沙粒和碎石，整体随推进起伏；开始和结束时淡入淡出。
import { Pool } from '../core/pool.js';
import { DEPTH } from '../config/game.js';
import { ELEMENTS } from '../config/elements.js';
import { WeaponBase } from './weapon-base.js';
import { fxRand } from '../core/rng.js';
import { inView, HALF_W, HALF_H } from '../core/view.js';

const ADD = Phaser.BlendModes.ADD;
const SEGS = 16;
const SAND_DARK = 0x6e5230;
const SAND = 0xe0bf86;

export class Sandstorm extends WeaponBase {
  constructor(ctx) {
    super(ctx, 'sandstorm');
    this.timer = 0.8;
    const scene = ctx.scene;
    this.walls = new Pool(() => {
      const w = { segs: [], hit: new Set(), carried: new Map() };
      for (let i = 0; i < SEGS; i++) {
        const dust = scene.add.image(0, 0, 'glow').setDepth(DEPTH.enemy + 2).setTint(SAND_DARK).setVisible(false);
        const lit = scene.add.image(0, 0, 'glow').setDepth(DEPTH.enemy + 3).setBlendMode(ADD).setTint(SAND).setVisible(false);
        const edge = scene.add.image(0, 0, 'glow').setDepth(DEPTH.enemy + 3).setBlendMode(ADD).setTint(0xfff0cc).setVisible(false);
        w.segs.push({ dust, lit, edge, spin: (fxRand() - 0.5) * 3 });
      }
      return w;
    }, 3);
    this.grains = ctx.combat.emitter('ember', SAND, { speed: 160, life: 500, scale: 0.6 });
    this.rocks = ctx.combat.emitter('shard', ELEMENTS.earth.color, { speed: 200, life: 450, scale: 0.2 });
    this._near = [];
    this.sweeps = 0;   // 测试脚本读取
  }

  update(dt) {
    const { player } = this.ctx;
    this.timer -= dt;
    if (this.timer <= 0 && player.alive) {
      this.timer = this.stats.cooldown * player.stats.cooldownMul;
      this.launch();
    }
    this.updateWalls(dt);
  }

  // 朝敌人最多的方向：附近敌人按方向分 8 份，挑最多的那份
  bestAngle() {
    const { player, enemies } = this.ctx;
    const bins = new Array(8).fill(0);
    for (const e of enemies.list) {
      if (e.dead || !inView(player, e)) continue;
      const dx = e.x - player.x;
      const dy = e.y - player.y;
      if (dx * dx + dy * dy > 600 * 600) continue;
      const a = Math.atan2(dy, dx);
      bins[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8] += e.blindT > 0 ? 0.3 : 1; // 已经致盲的少算
    }
    let best = 0;
    for (let i = 1; i < 8; i++) if (bins[i] > bins[best]) best = i;
    return best * (Math.PI / 4);
  }

  launch() {
    const a = this.bestAngle();
    this.launchWall(a);
    this.launchWall(a + Math.PI);
    this.sweeps++;
  }

  launchWall(angle) {
    const w = this.walls.obtain();
    if (!w) return;
    const { player } = this.ctx;
    w.angle = angle;
    w.ux = Math.cos(w.angle);
    w.uy = Math.sin(w.angle);
    w.ox = player.x;
    w.oy = player.y;
    w.dist = 0;
    w.t = 0;
    w.hit.clear();
    w.carried.clear();
    for (const s of w.segs) {
      s.dust.setVisible(true).setAlpha(0);
      s.lit.setVisible(true).setAlpha(0);
      s.edge.setVisible(true).setAlpha(0);
    }
  }

  release(w) {
    for (const s of w.segs) {
      s.dust.setVisible(false);
      s.lit.setVisible(false);
      s.edge.setVisible(false);
    }
    this.walls.release(w);
  }

  updateWalls(dt) {
    const { player, grid, combat } = this.ctx;
    const d = this.def;
    const area = player.stats.areaMul;
    const L = d.length * area;
    const band = d.band * area;
    const dmg = this.stats.damage * player.stats.damageMul;
    this.walls.forEachActive((w) => {
      w.t += dt;
      w.dist += d.speed * dt;
      // 整面墙扫出屏幕就散（以前会再往外跑几百像素，把还没露面的怪也扫了）
      const travel = Math.min(d.travel * area, Math.abs(w.ux) * HALF_W + Math.abs(w.uy) * HALF_H + band);
      const k = w.dist / travel;
      const fade = Math.min(1, w.t / 0.25, (1 - k) / 0.15);
      // 沙墙中心线：起点 + 推进距离；沿墙方向 = 推进方向转 90°
      const cx = w.ox + w.ux * w.dist;
      const cy = w.oy + w.uy * w.dist;
      const vx = -w.uy;
      const vy = w.ux;
      for (let i = 0; i < SEGS; i++) {
        const s = w.segs[i];
        const along = (i / (SEGS - 1) - 0.5) * L;
        const wob = Math.sin(w.t * 3 + i * 1.3) * 14 + Math.sin(w.t * 5.3 + i * 0.7) * 8; // 墙面前后起伏
        const x = cx + vx * along + w.ux * wob;
        const y = cy + vy * along + w.uy * wob;
        const size = band * (1.25 + 0.2 * Math.sin(w.t * 4 + i * 2.1));
        const endFade = Math.min(1, (0.5 - Math.abs(i / (SEGS - 1) - 0.5)) / 0.12 + 0.25); // 两端稀一点
        s.dust.setPosition(x, y).setScale((size * 2.6) / 128).setRotation(w.t * s.spin).setAlpha(0.6 * fade * endFade);
        s.lit.setPosition(x - w.ux * size * 0.2, y - w.uy * size * 0.2).setScale((size * 2.1) / 128).setAlpha(0.42 * fade * endFade);
        s.edge.setPosition(x + w.ux * size * 0.55, y + w.uy * size * 0.55).setScale((size * 0.9) / 128, (size * 1.6) / 128)
          .setRotation(w.angle).setAlpha(0.5 * fade * endFade);
        const r = fxRand();
        if (r < 0.55) this.grains.emitParticleAt(x + (fxRand() - 0.5) * size, y + (fxRand() - 0.5) * size, 1);
        else if (r < 0.68) this.rocks.emitParticleAt(x, y, 1);
      }
      // 扫到的敌人：每次每只一次，砂石伤害 + 致盲（不击退）
      const carryMax = d.carryMax * area;
      for (const e of grid.queryCircle(cx, cy, L * 0.5 + band, this._near)) {
        if (e.dead) continue;
        const ex = e.x - cx;
        const ey = e.y - cy;
        const off = ex * w.ux + ey * w.uy;            // 离墙中心线的前后距离
        if (Math.abs(off) > band + e.radius) continue;
        if (Math.abs(ex * vx + ey * vy) > L * 0.5) continue;
        // 卷走：被墙扫到的敌人跟着墙往外走，累计最多 carryMax（精英一半，Boss 不卷）
        if (!e.boss) {
          const got = w.carried.get(e) || 0;
          const lim = carryMax * (e.elite ? 0.5 : 1);
          if (got < lim) {
            const step = Math.min(lim - got, d.speed * d.carry * (e.ccMul ?? 1) * dt); // × 韧性
            e.x += w.ux * step;
            e.y += w.uy * step;
            w.carried.set(e, got + step);
          }
        }
        if (w.hit.has(e)) continue;
        w.hit.add(e);
        this.hit(e, dmg, e.x - w.ux * 20, e.y - w.uy * 20, 0, { noTrait: true });
        if (e.dead) continue;
        combat.status.blind(e, d.blind);
        combat.burst(e.x, e.y, SAND, 3, 'ember', { speed: 140, life: 300, scale: 0.6 });
      }
      if (w.dist >= travel) this.release(w);
    });
  }

  destroy() {
    this.walls.forEachActive((w) => this.release(w));
  }
}
