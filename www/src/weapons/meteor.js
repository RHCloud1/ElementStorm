// 火 · 陨火：每隔一段时间向屏幕内敌人最密集的地方砸下陨石——预警圈 → 陨石斜着落下 → 爆炸（伤害 + 灼烧叠层 + 击退）
// → 落点留下一片燃烧的地面持续灼烧。既有爆发又是"范围持续灼烧"（火的特色）。
// 外观：脉动预警环；白热陨石 + 红橙光晕 + 火星拖尾；爆炸闪光 + 冲击环 + 火花 + 轻微震屏；燃烧地面 = 闪烁的红橙光团 + 上飘火星。
import { Sound } from '../systems/sound.js';
import { knockFalloff } from '../core/math.js';
import { Pool } from '../core/pool.js';
import { DEPTH } from '../config/game.js';
import { WeaponBase } from './weapon-base.js';
import { rand, fxRand } from '../core/rng.js';

const ADD = Phaser.BlendModes.ADD;
const MAX_METEORS = 8;
const FALL_FROM = { x: 170, y: -560 }; // 陨石从目标点的右上方落下

export class Meteor extends WeaponBase {
  constructor(ctx) {
    super(ctx, 'meteor');
    this.timer = 0.8;
    const scene = ctx.scene;
    this.meteors = [];
    for (let i = 0; i < MAX_METEORS; i++) {
      const warn = scene.add.image(0, 0, 'ring').setDepth(DEPTH.shadow).setBlendMode(ADD).setVisible(false);
      const rock = scene.add.image(0, 0, 'orb').setDepth(DEPTH.effect + 1).setBlendMode(ADD).setVisible(false);
      const halo = scene.add.image(0, 0, 'glow').setDepth(DEPTH.effect).setBlendMode(ADD).setVisible(false);
      this.meteors.push({ warn, rock, halo, t: -1, x: 0, y: 0, r: 0 });
    }
    this.grounds = new Pool(() => {
      const g = scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow - 1).setBlendMode(ADD);
      g.core = scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow - 1).setBlendMode(ADD);
      return g;
    }, 12);
    this._near = [];
    this._cand = [];
  }

  update(dt) {
    const { player } = this.ctx;
    const d = this.def;
    const s = this.stats;
    this.timer -= dt;
    if (this.timer <= 0 && player.alive) {
      const cycle = s.cooldown * player.stats.cooldownMul * this.mod('cooldownMul', 1);
      const rain = this.mod('rain', 0);
      if (rain > 0) {
        // 连续落下（用户：不要有间断）：一轮的时间里均匀落 rain 颗（多重施法再多 1 颗）
        const n = rain + Math.min(1, player.stats.projectileBonus);
        this.timer = cycle / n;
        this.launch(0);
      } else {
        this.timer = cycle;
        const base = this.mod('countOverride', 0) || (s.count + Math.min(1, player.stats.projectileBonus));
        const count = Math.min(d.maxPerCast, base);
        for (let i = 0; i < count; i++) this.launch(i);
      }
    }
    const total = d.warnTime + d.fallTime;
    for (const m of this.meteors) {
      if (m.t <= -1) continue; // 空闲
      m.t += dt;
      if (m.t < 0) continue;   // 多颗时错开出手
      m.warn.setVisible(true).setAlpha(0.45 + 0.35 * Math.sin(m.t * 26));
      if (m.t >= d.warnTime) {
        const k = Math.min(1, (m.t - d.warnTime) / d.fallTime);
        const x = m.x + (1 - k) * FALL_FROM.x;
        const y = m.y + (1 - k) * FALL_FROM.y;
        m.rock.setVisible(true).setPosition(x, y).setScale(1.5);
        m.halo.setVisible(true).setPosition(x, y).setScale(1.2);
        this.trail.emitParticleAt(x, y, 2);
      }
      if (m.t >= total) this.impact(m);
    }
    this.updateGrounds(dt);
  }

  // 在屏幕内随机抽几个敌人，挑周围敌人最多的那个当落点（第 i 颗尽量避开前面选过的）
  pickTarget(i) {
    const { enemies, grid, scene, player } = this.ctx;
    const view = scene.cameras.main.worldView;
    const list = enemies.list;
    let best = null;
    let bestN = -1;
    // 用户 12-12：固定时间砸一个，选当前怪密度最高的地方 → 抽 24 只（原 10 只）看谁周围怪最多
    for (let k = 0; k < 24 && list.length; k++) {
      const e = list[Math.floor(rand() * list.length)];
      if (e.dead || !view.contains(e.x, e.y)) continue;
      if (this.meteors.some((m) => m.t > -1 && m !== this.meteors[i] && (m.x - e.x) ** 2 + (m.y - e.y) ** 2 < 120 * 120)) continue;
      const n = grid.queryCircle(e.x, e.y, 110, this._cand).length;
      if (n > bestN) {
        bestN = n;
        best = e;
      }
    }
    if (best) return { x: best.x, y: best.y };
    const a = rand() * Math.PI * 2;
    return { x: player.x + Math.cos(a) * 220, y: player.y + Math.sin(a) * 300 };
  }

  launch(i) {
    const m = this.meteors.find((o) => o.t <= -1);
    if (!m) return;
    const { player } = this.ctx;
    const pal = this.palette;
    const p = this.pickTarget(i);
    m.x = p.x;
    m.y = p.y;
    m.r = this.stats.radius * player.stats.areaMul * this.mod('radiusMul', 1);
    m.t = -i * 0.18; // 多颗时依次落下
    m.warn.setTint(pal.color).setPosition(m.x, m.y).setScale((m.r * 2) / 108).setVisible(false);
    m.rock.setTint(pal.core);
    m.halo.setTint(pal.color);
    this.trail = this.ctx.combat.emitter('ember', pal.color, { speed: 60, life: 400, scale: 1 });
  }

  impact(m) {
    const { player, grid, combat, scene } = this.ctx;
    const s = this.stats;
    m.t = -1;
    m.warn.setVisible(false);
    m.rock.setVisible(false);
    m.halo.setVisible(false);
    const dmg = s.damage * player.stats.damageMul * this.mod('damageMul', 1);
    const kb = this.mod('knockback', 200);
    for (const e of grid.queryCircle(m.x, m.y, m.r, this._near)) {
      if (e.dead) continue;
      this.hit(e, dmg, m.x, m.y, kb * knockFalloff(Math.hypot(e.x - m.x, e.y - m.y), m.r), { blast: true }); // 土：越靠近落点震得越远；不往主角那边震（ES-BLAST-01）
      if (!e.dead && this.mod('stun', 0) > 0) this.ctx.combat.status.stun(e, this.mod('stun', 0));
    }
    const pal = this.palette;
    Sound.play('rock');
    combat.flash(m.x, m.y, m.r * 2.6, pal.color, 0.9, 280);
    combat.shockwave(m.x, m.y, m.r, pal.color);
    combat.burst(m.x, m.y, pal.core, 10, 'spark', { speed: 340, life: 320, scale: 1 });
    combat.burst(m.x, m.y, pal.color, 10, 'ember', { speed: 220, life: 650, scale: 1.1 });
    if (this.fusion) combat.burst(m.x, m.y, 0xc98a3d, 9, 'shard', { speed: 260, life: 480, scale: 0.28 }); // 土：碎石
    scene.cameras.main.shake(80, 0.0035);
    this.dropGround(m.x, m.y, m.r * 0.85, dmg * this.def.groundMul, s.ground);
  }

  // ---- 燃烧地面 ----
  dropGround(x, y, r, dmg, time) {
    const g = this.grounds.obtain();
    if (!g) return;
    const pal = this.palette;
    g.r = r;
    g.dmg = dmg;
    g.life = time;
    g.maxLife = time;
    g.tickT = 0.25;
    g.seed = fxRand() * 10;
    g.setPosition(x, y).setTint(pal.color).setScale((r * 2.5) / 128);
    g.core.setPosition(x, y).setTint(pal.core).setScale((r * 1.1) / 128).setVisible(true);
    g.flames = this.ctx.combat.emitter('ember', pal.color, { speed: 60, life: 700, scale: 0.9 });
  }

  updateGrounds(dt) {
    const near = this._near;
    this.grounds.forEachActive((g) => {
      g.life -= dt;
      g.tickT -= dt;
      const fade = Math.min(1, g.life / 0.6) * Math.min(1, (g.maxLife - g.life) / 0.2);
      const flick = 0.82 + Math.sin(g.life * 16 + g.seed) * 0.1 + fxRand() * 0.08;
      g.setAlpha(0.55 * fade * flick);
      g.core.setAlpha(0.35 * fade * flick);
      if (fxRand() < 0.35) {
        const a = fxRand() * Math.PI * 2;
        const d = Math.sqrt(fxRand()) * g.r;
        g.flames.emitParticleAt(g.x + Math.cos(a) * d, g.y + Math.sin(a) * d * 0.7, 1);
      }
      if (g.tickT <= 0) {
        g.tickT = this.def.groundTick;
        for (const e of this.ctx.grid.queryCircle(g.x, g.y, g.r, near)) {
          if (!e.dead && !e.high) this.hit(e, g.dmg, g.x, g.y, 0, { small: true });
        }
      }
      if (g.life <= 0) {
        g.core.setVisible(false);
        this.grounds.release(g);
      }
    });
  }

  destroy() {
    for (const m of this.meteors) {
      m.t = -1;
      m.warn.setVisible(false);
      m.rock.setVisible(false);
      m.halo.setVisible(false);
    }
    this.grounds.forEachActive((g) => {
      g.core.setVisible(false);
      this.grounds.release(g);
    });
  }
}
