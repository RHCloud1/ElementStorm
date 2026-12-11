// 战斗结算：所有伤害都走 damage()；负责伤害飘字、灼烧持续伤害、爆炸/粒子特效、死亡与掉落回调。
// P2 在这里加入元素状态（潮湿/寒冷/感电）和元素反应。
import { Pool } from '../core/pool.js';
import { DEPTH, LIMITS } from '../config/game.js';
import { BURN_TICK } from '../config/elements.js';

export class Combat {
  constructor(scene, enemies, run) {
    this.scene = scene;
    this.enemies = enemies;
    this.run = run;
    this.killListeners = []; // (enemy) => void，例如掉经验球

    this.texts = new Pool(() => scene.add.text(0, 0, '', {
      fontFamily: 'sans-serif', fontSize: '26px', fontStyle: 'bold',
      color: '#ffffff', stroke: '#000000', strokeThickness: 4,
    }).setOrigin(0.5).setDepth(DEPTH.damageText), LIMITS.maxDamageTexts);

    this.blasts = new Pool(() => scene.add.image(0, 0, 'blast').setDepth(DEPTH.effect), 40);
    this.emitters = new Map(); // 颜色 -> 粒子发射器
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
    this.enemies.refreshTint(e);
  }

  kill(e) {
    if (e.dead) return;
    this.run.kills++;
    this.burst(e.x, e.y, 0xffffff, 8);
    for (const fn of this.killListeners) fn(e);
    this.enemies.release(e);
  }

  showNumber(x, y, amount, color = '#ffffff', small = false) {
    const t = this.texts.obtain();
    if (!t) return;
    t.setText(String(Math.max(1, Math.round(amount))))
      .setPosition(x + (Math.random() - 0.5) * 20, y)
      .setColor(color)
      .setFontSize(small ? 20 : 26)
      .setAlpha(1);
    t.life = 0.6;
  }

  // 圆形爆炸特效
  blast(x, y, radius, color) {
    const b = this.blasts.obtain();
    if (!b) return;
    const s = radius / 64;
    b.setPosition(x, y).setTint(color).setScale(s * 0.6).setAlpha(0.75);
    this.scene.tweens.add({
      targets: b, scale: s * 1.1, alpha: 0, duration: 260, ease: 'Quad.easeOut',
      onComplete: () => this.blasts.release(b),
    });
  }

  burst(x, y, color, count) {
    let em = this.emitters.get(color);
    if (!em) {
      em = this.scene.add.particles(0, 0, 'px', {
        speed: { min: 60, max: 220 },
        lifespan: 380,
        scale: { start: 0.9, end: 0 },
        tint: color,
        emitting: false,
      }).setDepth(DEPTH.effect);
      this.emitters.set(color, em);
    }
    em.explode(count, x, y);
  }

  update(dt) {
    // 灼烧
    const list = this.enemies.list;
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i];
      if (e.burnTime <= 0) continue;
      e.burnTime -= dt;
      e.burnTick += dt;
      if (e.burnTick >= BURN_TICK) {
        e.burnTick -= BURN_TICK;
        this.damage(e, e.burnDps * BURN_TICK, { color: '#ffb070', small: true });
        if (e.dead) continue;
      }
      if (e.burnTime <= 0) {
        e.burnDps = 0;
        e.burnTick = 0;
        this.enemies.refreshTint(e);
      }
    }

    // 飘字上浮淡出
    this.texts.forEachActive((t) => {
      t.life -= dt;
      t.y -= 60 * dt;
      t.setAlpha(Math.min(1, t.life / 0.3));
      if (t.life <= 0) this.texts.release(t);
    });
  }
}
