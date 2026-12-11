// 战斗结算：所有伤害都走 damage()；负责伤害飘字、灼烧持续伤害、爆炸/粒子特效、死亡与掉落回调。
// 特效统一用白色贴图 + 运行时着色 + ADD 叠加（暗黑霓虹风的发光感来自这里）。
// P2 在这里加入元素状态（潮湿/寒冷/感电）和元素反应。
import { Pool } from '../core/pool.js';
import { DEPTH, LIMITS, FONT } from '../config/game.js';
import { BURN_TICK, ELEMENTS } from '../config/elements.js';

const ADD = Phaser.BlendModes.ADD;

export class Combat {
  constructor(scene, enemies, run) {
    this.scene = scene;
    this.enemies = enemies;
    this.run = run;
    this.killListeners = []; // (enemy) => void，例如掉经验球

    this.texts = new Pool(() => scene.add.text(0, 0, '', {
      fontFamily: FONT, fontSize: '26px', fontStyle: 'bold',
      color: '#ffffff', stroke: '#0a0814', strokeThickness: 5,
    }).setOrigin(0.5).setDepth(DEPTH.damageText), LIMITS.maxDamageTexts);

    this.flashes = new Pool(() => scene.add.image(0, 0, 'glow').setDepth(DEPTH.effect).setBlendMode(ADD), 40);
    this.rings = new Pool(() => scene.add.image(0, 0, 'ring').setDepth(DEPTH.effect).setBlendMode(ADD), 30);
    this.emitters = new Map(); // `${texture}:${color}` -> 粒子发射器
  }

  onKill(fn) {
    this.killListeners.push(fn);
  }

  // opts: { fromX, fromY, knockback, color, small }
  damage(e, amount, opts = {}) {
    if (e.dead || amount <= 0) return;
    e.hp -= amount;
    if (!opts.small) this.enemies.hitReact(e, opts.fromX ?? e.x, opts.fromY ?? e.y, opts.knockback || 0);
    this.showNumber(e.x, e.y - e.radius, amount, opts.color, opts.small);
    if (e.hp <= 0) this.kill(e);
  }

  applyBurn(e, dps, time) {
    if (e.dead) return;
    e.burnDps = Math.max(e.burnDps, dps);
    e.burnTime = Math.max(e.burnTime, time);
  }

  kill(e) {
    if (e.dead) return;
    this.run.kills++;
    // 死亡：眼睛颜色的碎光 + 一点暗紫烟
    this.burst(e.x, e.y, e.def.eye, 7, 'ember', { speed: 160, life: 420, scale: 0.9 });
    this.flash(e.x, e.y, e.radius * 2.2, e.def.eye, 0.35, 180);
    for (const fn of this.killListeners) fn(e);
    this.enemies.release(e);
  }

  showNumber(x, y, amount, color = '#ffffff', small = false) {
    const t = this.texts.obtain();
    if (!t) return;
    t.setText(String(Math.max(1, Math.round(amount))))
      .setPosition(x + (Math.random() - 0.5) * 20, y)
      .setColor(color)
      .setFontSize(small ? 20 : 28)
      .setScale(small ? 1 : 1.25)
      .setAlpha(1);
    t.life = 0.65;
    t.small = small;
  }

  // 一次性光斑（爆炸闪光、死亡闪光）
  flash(x, y, size, color, alpha = 0.9, duration = 220) {
    const f = this.flashes.obtain();
    if (!f) return;
    const s = size / 128;
    f.setPosition(x, y).setTint(color).setScale(s * 0.7).setAlpha(alpha);
    this.scene.tweens.add({
      targets: f, scale: s, alpha: 0, duration, ease: 'Quad.easeOut',
      onComplete: () => this.flashes.release(f),
    });
  }

  // 冲击波环
  shockwave(x, y, radius, color) {
    const r = this.rings.obtain();
    if (!r) return;
    const s = (radius * 2) / 108; // ring 贴图里环的直径约 108px
    r.setPosition(x, y).setTint(color).setScale(s * 0.35).setAlpha(1);
    this.scene.tweens.add({
      targets: r, scale: s, alpha: 0, duration: 300, ease: 'Cubic.easeOut',
      onComplete: () => this.rings.release(r),
    });
  }

  // 元素爆炸 = 闪光 + 冲击波 + 火花
  explosion(x, y, radius, element) {
    const el = ELEMENTS[element];
    this.flash(x, y, radius * 2.4, el.color, 0.85, 260);
    this.shockwave(x, y, radius, el.color);
    this.burst(x, y, el.core, 9, 'spark', { speed: 320, life: 300, scale: 0.9 });
  }

  emitter(texture, color, cfg = {}) {
    const key = `${texture}:${color}:${cfg.speed || 0}:${cfg.life || 0}`;
    let em = this.emitters.get(key);
    if (!em) {
      const sp = cfg.speed || 200;
      em = this.scene.add.particles(0, 0, texture, {
        speed: { min: sp * 0.35, max: sp },
        lifespan: { min: (cfg.life || 380) * 0.6, max: cfg.life || 380 },
        scale: { start: cfg.scale || 0.8, end: 0 },
        alpha: { start: 1, end: 0 },
        rotate: texture === 'spark' ? { min: 0, max: 360 } : 0,
        tint: color,
        blendMode: 'ADD',
        emitting: false,
      }).setDepth(DEPTH.effect);
      this.emitters.set(key, em);
    }
    return em;
  }

  burst(x, y, color, count, texture = 'ember', cfg) {
    this.emitter(texture, color, cfg).explode(count, x, y);
  }

  update(dt) {
    // 灼烧：每次结算冒两粒火星
    const fire = ELEMENTS.fire;
    const list = this.enemies.list;
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i];
      if (e.burnTime <= 0) continue;
      e.burnTime -= dt;
      e.burnTick += dt;
      if (e.burnTick >= BURN_TICK) {
        e.burnTick -= BURN_TICK;
        this.burst(e.x, e.y - e.radius * 0.3, fire.color, 2, 'ember', { speed: 70, life: 500, scale: 0.7 });
        this.damage(e, e.burnDps * BURN_TICK, { color: '#ffb070', small: true });
        if (e.dead) continue;
      }
      if (e.burnTime <= 0) {
        e.burnDps = 0;
        e.burnTick = 0;
      }
    }

    // 飘字：弹出后上浮淡出
    this.texts.forEachActive((t) => {
      t.life -= dt;
      t.y -= 70 * dt;
      if (!t.small && t.scale > 1) t.setScale(Math.max(1, t.scale - dt * 3));
      t.setAlpha(Math.min(1, t.life / 0.3));
      if (t.life <= 0) this.texts.release(t);
    });
  }
}
