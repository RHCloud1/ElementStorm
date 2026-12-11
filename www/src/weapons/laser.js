// 激光：锁定最近的敌人发射持续光束（单体高伤），照射期间每 tick 秒结算一次；目标死了就转向下一个最近的。
// 外观：beam 贴图横向拉伸到目标距离——外层宽柔光(主色) + 内层细芯(核心色)，命中点光斑 + 火花，ADD 叠加。
import { DEPTH } from '../config/game.js';
import { WeaponBase } from './weapon-base.js';

const ADD = Phaser.BlendModes.ADD;
const MAX_BEAMS = 5;
const BEAM_TEX_W = 64;
const MUZZLE_Y = -14;   // 光束从玩家胸口发出

export class Laser extends WeaponBase {
  constructor(ctx) {
    super(ctx, 'laser');
    this.timer = 0.4;
    const scene = ctx.scene;
    this.beams = [];
    for (let i = 0; i < MAX_BEAMS; i++) {
      const outer = scene.add.image(0, 0, 'beam').setOrigin(0, 0.5).setDepth(DEPTH.projectile).setBlendMode(ADD).setVisible(false);
      const inner = scene.add.image(0, 0, 'beam').setOrigin(0, 0.5).setDepth(DEPTH.projectile + 1).setBlendMode(ADD).setVisible(false);
      const impact = scene.add.image(0, 0, 'glow').setDepth(DEPTH.effect).setBlendMode(ADD).setVisible(false);
      this.beams.push({ outer, inner, impact, target: null, life: 0, tickT: 0 });
    }
    this.muzzle = scene.add.image(0, 0, 'glow').setDepth(DEPTH.projectile + 2).setBlendMode(ADD).setVisible(false);
  }

  update(dt) {
    const { player } = this.ctx;
    this.timer -= dt;
    if (this.timer <= 0 && player.alive) {
      if (this.fire()) this.timer = this.stats.cooldown * player.stats.cooldownMul;
      else this.timer = 0.1;
    }
    this.updateBeams(dt);
  }

  // 离玩家最近、且没被其他光束锁定的敌人
  nearestFree() {
    const { player, enemies } = this.ctx;
    let best = null;
    let bestD = this.def.range * this.def.range;
    for (const e of enemies.list) {
      if (e.dead || e._laserLock) continue;
      const d = (e.x - player.x) ** 2 + (e.y - player.y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  fire() {
    const count = Math.min(MAX_BEAMS, this.stats.beams + this.ctx.player.stats.projectileBonus + this.mod('beamsAdd', 0));
    const pal = this.palette;
    let fired = 0;
    for (const b of this.beams) {
      if (fired >= count) break;
      if (b.life > 0) continue;
      const t = this.nearestFree();
      if (!t) break;
      this.lock(b, t);
      b.life = this.stats.duration;
      b.tickT = 0;
      b.outer.setTint(pal.color).setVisible(true);
      b.inner.setTint(pal.core).setVisible(true);
      b.impact.setTint(pal.color).setVisible(true);
      b.sparks = this.ctx.combat.emitter('spark', pal.core, { speed: 260, life: 220, scale: 0.7 });
      fired++;
    }
    if (fired) this.muzzle.setTint(pal.color).setVisible(true);
    return fired > 0;
  }

  lock(b, t) {
    if (b.target) b.target._laserLock = false;
    b.target = t;
    if (!t) return;
    t._laserLock = true;
    // 冷冻光束：锁定的瞬间冻结目标
    const freeze = this.mod('freezeOnHit', 0);
    if (freeze > 0) this.ctx.combat.status.freeze(t, freeze);
  }

  end(b) {
    this.lock(b, null);
    b.life = 0;
    b.outer.setVisible(false);
    b.inner.setVisible(false);
    b.impact.setVisible(false);
  }

  updateBeams(dt) {
    const { player } = this.ctx;
    const s = this.stats;
    const dmg = s.damage * player.stats.damageMul;
    const range2 = (this.def.range * 1.15) ** 2;
    const px = player.x;
    const py = player.y + MUZZLE_Y;
    let any = false;

    for (const b of this.beams) {
      if (b.life <= 0) continue;
      b.life -= dt;
      let t = b.target;
      if (!t || t.dead || (t.x - px) ** 2 + (t.y - py) ** 2 > range2) {
        this.lock(b, null);
        t = this.nearestFree();
        this.lock(b, t);
      }
      if (!t || b.life <= 0 || !player.alive) {
        this.end(b);
        continue;
      }
      any = true;

      // 结算伤害（光束命中不击退，数字用小号避免刷屏）
      b.tickT -= dt;
      while (b.tickT <= 0 && !t.dead) {
        b.tickT += this.def.tick;
        const bonus = t.frozen > 0 ? this.mod('frozenBonus', 1) : 1;
        this.hit(t, dmg * bonus, px, py, 0, { small: true, procCoef: this.def.procCoef });
      }
      if (t.dead) continue; // 下一帧转向新目标

      // 画光束
      const dx = t.x - px;
      const dy = t.y - py;
      const len = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      const flicker = 0.85 + Math.random() * 0.3;
      const w = s.width * this.mod('widthMul', 1);
      b.outer.setPosition(px, py).setRotation(ang).setScale(len / BEAM_TEX_W, w * 1.3 * flicker).setAlpha(0.9);
      b.inner.setPosition(px, py).setRotation(ang).setScale(len / BEAM_TEX_W, w * 0.4).setAlpha(1);
      b.impact.setPosition(t.x, t.y).setScale((44 * w * flicker) / 128).setAlpha(0.9);
      if (Math.random() < 0.5) b.sparks.emitParticleAt(t.x, t.y, 1);
    }

    this.muzzle.setVisible(any);
    if (any) this.muzzle.setPosition(px, py).setScale((36 + Math.random() * 8) / 128);
  }
}
