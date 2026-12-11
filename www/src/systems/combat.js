// 战斗结算：武器命中走 hit()（决定附带哪个元素 → 暴击 → 反应 → 扣血 → 元素特性），
// 其他伤害（灼烧跳伤、反应连带、电弧）直接走 damage()。还负责飘字、爆炸/闪电/粒子特效、死亡与掉落回调。
// 元素状态在 status.js，元素反应在 reactions.js，元素特性在 traits.js。
// 特效统一用白色贴图 + 运行时着色 + ADD 叠加（暗黑霓虹风的发光感来自这里）。
import { Pool } from '../core/pool.js';
import { DEPTH, LIMITS, FONT } from '../config/game.js';
import { ELEMENTS, CORE_CHANCE, CORE_MAX_LEVEL } from '../config/elements.js';
import { StatusSystem } from './status.js';
import { Reactions } from './reactions.js';
import { ElementTraits } from './traits.js';

const ADD = Phaser.BlendModes.ADD;
const CRIT_COLOR = '#fff3a0';

export class Combat {
  constructor(scene, enemies, run, player) {
    this.scene = scene;
    this.enemies = enemies;
    this.run = run;
    this.player = player;
    this.killListeners = []; // (enemy) => void，例如掉经验球

    this.texts = new Pool(() => scene.add.text(0, 0, '', {
      fontFamily: FONT, fontSize: '26px', fontStyle: 'bold',
      color: '#ffffff', stroke: '#0a0814', strokeThickness: 5,
    }).setOrigin(0.5).setDepth(DEPTH.damageText), LIMITS.maxDamageTexts);

    this.flashes = new Pool(() => scene.add.image(0, 0, 'glow').setDepth(DEPTH.effect).setBlendMode(ADD), 40);
    this.rings = new Pool(() => scene.add.image(0, 0, 'ring').setDepth(DEPTH.effect).setBlendMode(ADD), 30);
    this.bolts = new Pool(() => scene.add.graphics().setDepth(DEPTH.effect).setBlendMode(ADD), 40);
    this.reactionTexts = new Pool(() => scene.add.text(0, 0, '', {
      fontFamily: FONT, fontSize: '30px', fontStyle: 'bold', color: '#ffffff',
      stroke: '#0a0814', strokeThickness: 5,
    }).setOrigin(0.5).setPadding(12).setDepth(DEPTH.damageText + 1), 12);
    this.emitters = new Map(); // `${texture}:${color}` -> 粒子发射器

    this.status = new StatusSystem(this);
    this.reactions = new Reactions(this);
    this.traits = new ElementTraits(this);
    this.cores = new Map(); // 元素 -> 核心等级（由 GameScene 指向 upgrades.cores）
    this.hitSeq = 0;        // 每次 hit() 自增，电弧用来避免重复选中
    this._procs = [];
    this._opts = {};
  }

  // 本次命中附带哪个元素：融合武器必定是融合元素；否则每个元素核心按几率判定，多个触发时随机取一个
  rollElement(weapon, procCoef) {
    if (weapon && weapon.fused) {
      this._lv = CORE_MAX_LEVEL;
      return weapon.fused;
    }
    const procs = this._procs;
    procs.length = 0;
    for (const [el, lv] of this.cores) {
      if (Math.random() < CORE_CHANCE[lv - 1] * procCoef) procs.push(el);
    }
    if (procs.length === 0) return null;
    const el = procs[Math.floor(Math.random() * procs.length)];
    this._lv = this.cores.get(el);
    return el;
  }

  // 武器命中。opts: { weapon, fromX, fromY, knockback, color, small, procCoef }
  // procCoef：持续/高频命中的武器（领域、激光）用小于 1 的系数降低元素触发几率
  hit(e, amount, opts) {
    if (e.dead || amount <= 0) return;
    this.hitSeq++;
    const element = this.rollElement(opts.weapon, opts.procCoef ?? 1);
    const lv = this._lv;
    const o = this._opts;
    o.element = element;
    o.direct = true;
    o.fromX = opts.fromX;
    o.fromY = opts.fromY;
    o.knockback = (opts.knockback || 0) * (element ? this.traits.knockbackMul(element) : 1);
    o.color = element ? ELEMENTS[element].text : opts.color;
    o.small = opts.small || false;
    const x = e.x;
    const y = e.y;
    this.damage(e, amount, o);
    if (element) this.traits.apply(e, element, amount, lv, x, y);
  }

  onKill(fn) {
    this.killListeners.push(fn);
  }

  // opts: { element, direct, fromX, fromY, knockback, color, small }
  // direct（武器直接命中）时判定暴击；带 element 时结算元素反应（可能改变伤害、触发额外效果）。
  // 持续伤害、反应连带伤害、电弧都不带 element，不会再触发反应。
  damage(e, amount, opts = {}) {
    if (e.dead || amount <= 0) return;
    let crit = false;
    if (opts.direct) {
      const ps = this.player.stats;
      if (ps.critChance > 0 && Math.random() < ps.critChance) {
        crit = true;
        amount *= ps.critMul;
      }
    }
    if (opts.element) {
      amount = this.reactions.resolve(e, amount, opts.element, opts);
      if (e.dead) return; // 反应的连带伤害可能已经把它打死
    }
    e.hp -= amount;
    if (!opts.small) this.enemies.hitReact(e, opts.fromX ?? e.x, opts.fromY ?? e.y, opts.knockback || 0);
    this.showNumber(e.x, e.y - e.radius, amount, crit ? CRIT_COLOR : opts.color, opts.small, crit);
    if (e.hp <= 0) this.kill(e);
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

  showNumber(x, y, amount, color = '#ffffff', small = false, crit = false) {
    const t = this.texts.obtain();
    if (!t) return;
    t.setText(String(Math.max(1, Math.round(amount))) + (crit ? '!' : ''))
      .setPosition(x + (Math.random() - 0.5) * 20, y)
      .setColor(color)
      .setFontSize(small ? 20 : crit ? 36 : 28)
      .setScale(small ? 1 : crit ? 1.5 : 1.25)
      .setAlpha(1);
    t.life = 0.65;
    t.small = small;
  }

  // 反应名飘字：比伤害数字大、带同色发光，同一敌人短时间内只显示一次
  showReaction(e, reaction) {
    this.reactionCount = (this.reactionCount || 0) + 1; // 测试脚本读取
    if (e.reactionTextAt === this.scene.time.now) return;
    e.reactionTextAt = this.scene.time.now;
    const t = this.reactionTexts.obtain();
    if (!t) return;
    t.setText(reaction.name).setPosition(e.x, e.y - e.radius - 26)
      .setColor(reaction.css).setShadow(0, 0, reaction.css, 10, false, true)
      .setScale(1.5).setAlpha(1);
    t.life = 0.8;
  }

  // 闪电折线：外层宽光 + 中层 + 白热细芯，180ms 淡出。width 为粗细倍数
  bolt(x1, y1, x2, y2, color, core, width = 1) {
    const g = this.bolts.obtain();
    if (!g) return;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const segs = Math.max(3, Math.round(len / 28));
    const jitter = Math.min(18, len * 0.09);
    const pts = [x1, y1];
    for (let i = 1; i < segs; i++) {
      const t = i / segs;
      const o = (Math.random() - 0.5) * 2 * jitter;
      pts.push(x1 + dx * t + nx * o, y1 + dy * t + ny * o);
    }
    pts.push(x2, y2);
    g.clear();
    const stroke = (w, c, a) => {
      g.lineStyle(w * width, c, a);
      g.beginPath();
      g.moveTo(pts[0], pts[1]);
      for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
      g.strokePath();
    };
    stroke(12, color, 0.22);
    stroke(5, color, 0.8);
    stroke(2, core, 1);
    g.setAlpha(1);
    this.scene.tweens.add({
      targets: g, alpha: 0, duration: 180, ease: 'Quad.easeIn',
      onComplete: () => this.bolts.release(g),
    });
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
    this.status.update(dt);

    // 飘字：弹出后上浮淡出
    this.texts.forEachActive((t) => {
      t.life -= dt;
      t.y -= 70 * dt;
      if (!t.small && t.scale > 1) t.setScale(Math.max(1, t.scale - dt * 3));
      t.setAlpha(Math.min(1, t.life / 0.3));
      if (t.life <= 0) this.texts.release(t);
    });
    this.reactionTexts.forEachActive((t) => {
      t.life -= dt;
      t.y -= 40 * dt;
      if (t.scale > 1) t.setScale(Math.max(1, t.scale - dt * 4));
      t.setAlpha(Math.min(1, t.life / 0.25));
      if (t.life <= 0) this.reactionTexts.release(t);
    });
  }
}
