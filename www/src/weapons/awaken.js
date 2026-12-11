// 觉醒效果：技能 Lv5 + 配对被动后解锁，在原技能之外追加。每个类接口同技能：constructor(ctx)、update(dt)。
// 数值在 config/elements.js 的 AWAKENINGS。由 weapon-manager.js 的 awaken(id) 创建。
import { AWAKENINGS, ELEMENTS } from '../config/elements.js';
import { DEPTH, GAME_WIDTH, GAME_HEIGHT } from '../config/game.js';
import { HEX } from '../config/palette.js';

const ADD = Phaser.BlendModes.ADD;

// 屏幕内随机挑一个敌人（最多试 12 次），没有返回 null
function randomOnScreen(ctx) {
  const list = ctx.enemies.list;
  if (list.length === 0) return null;
  const view = ctx.scene.cameras.main.worldView;
  for (let i = 0; i < 12; i++) {
    const e = list[Math.floor(Math.random() * list.length)];
    if (!e.dead && view.contains(e.x, e.y)) return e;
  }
  return null;
}

// 火 · 陨火雨：预警圈 → 陨石下落 → 大范围爆炸 + 灼烧
export class MeteorRain {
  constructor(ctx) {
    this.ctx = ctx;
    this.def = AWAKENINGS.fireball;
    this.timer = 1;
    this.el = ELEMENTS.fire;
    this.meteors = [];
    this._near = [];
    const scene = ctx.scene;
    for (let i = 0; i < 8; i++) {
      const warn = scene.add.image(0, 0, 'ring').setDepth(DEPTH.shadow).setBlendMode(ADD).setTint(this.el.color).setVisible(false);
      const rock = scene.add.image(0, 0, 'orb').setDepth(DEPTH.effect + 1).setBlendMode(ADD).setTint(this.el.core).setVisible(false);
      rock.halo = scene.add.image(0, 0, 'glow').setDepth(DEPTH.effect).setBlendMode(ADD).setTint(this.el.color).setVisible(false);
      this.meteors.push({ warn, rock, t: -1, x: 0, y: 0 });
    }
    this.trail = ctx.combat.emitter('ember', this.el.color, { speed: 60, life: 380, scale: 0.9 });
  }

  update(dt) {
    const d = this.def;
    this.timer -= dt;
    if (this.timer <= 0 && this.ctx.player.alive) {
      this.timer = d.interval * this.ctx.player.stats.cooldownMul;
      for (let i = 0; i < d.count; i++) this.launch();
    }
    const total = d.warnTime + d.fallTime;
    for (const m of this.meteors) {
      if (m.t < 0) continue;
      m.t += dt;
      const pulse = 0.5 + 0.3 * Math.sin(m.t * 30);
      m.warn.setAlpha(pulse);
      if (m.t >= d.warnTime) {
        const k = Math.min(1, (m.t - d.warnTime) / d.fallTime);
        const y = m.y - (1 - k) * 520;
        const x = m.x + (1 - k) * 160;
        m.rock.setVisible(true).setPosition(x, y).setScale(1.4);
        m.rock.halo.setVisible(true).setPosition(x, y).setScale(1.1);
        this.trail.emitParticleAt(x, y, 2);
      }
      if (m.t >= total) this.impact(m);
    }
  }

  launch() {
    const m = this.meteors.find((o) => o.t < 0);
    if (!m) return;
    const { player } = this.ctx;
    const target = randomOnScreen(this.ctx);
    m.x = target ? target.x : player.x + (Math.random() - 0.5) * 500;
    m.y = target ? target.y : player.y + (Math.random() - 0.5) * 700;
    m.r = this.def.radius * player.stats.areaMul;
    m.t = Math.random() * -0.3; // 稍微错开
    m.warn.setVisible(true).setPosition(m.x, m.y).setScale((m.r * 2) / 108).setAlpha(0);
  }

  impact(m) {
    const { player, grid, combat, scene } = this.ctx;
    const d = this.def;
    m.t = -1;
    m.warn.setVisible(false);
    m.rock.setVisible(false);
    m.rock.halo.setVisible(false);
    const dmg = d.damage * player.stats.damageMul;
    for (const e of grid.queryCircle(m.x, m.y, m.r, this._near)) {
      if (e.dead) continue;
      combat.damage(e, dmg, { element: 'fire', fromX: m.x, fromY: m.y, knockback: 220, color: '#ffd27a' });
      if (!e.dead) combat.status.burn(e, d.burnDps * player.stats.damageMul, d.burnTime);
    }
    combat.explosion(m.x, m.y, m.r, 'fire');
    combat.burst(m.x, m.y, this.el.color, 10, 'ember', { speed: 240, life: 600, scale: 1.1 });
    scene.cameras.main.shake(90, 0.004);
  }
}

// 水 · 漩涡：在随机敌人处生成，持续把范围内敌人吸向中心，周期伤害 + 潮湿
export class Vortex {
  constructor(ctx) {
    this.ctx = ctx;
    this.def = AWAKENINGS.tide;
    this.timer = 1;
    this.el = ELEMENTS.water;
    this.v = null;
    const scene = ctx.scene;
    this.img = scene.add.image(0, 0, 'blade').setDepth(DEPTH.shadow).setBlendMode(ADD).setTint(this.el.color).setVisible(false);
    this.core = scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow).setBlendMode(ADD).setTint(this.el.core).setVisible(false);
    this.rim = scene.add.image(0, 0, 'wave').setDepth(DEPTH.shadow).setBlendMode(ADD).setTint(this.el.color).setVisible(false);
    this._near = [];
  }

  update(dt) {
    const { player, grid, combat } = this.ctx;
    const d = this.def;
    this.timer -= dt;
    if (this.timer <= 0 && player.alive && !this.v) {
      this.timer = d.interval * player.stats.cooldownMul;
      const t = randomOnScreen(this.ctx);
      if (t) {
        this.v = { x: t.x, y: t.y, life: d.duration, tick: 0, r: d.radius * player.stats.areaMul };
        for (const o of [this.img, this.core, this.rim]) o.setVisible(true).setPosition(t.x, t.y).setAlpha(0);
      }
    }
    const v = this.v;
    if (!v) return;
    v.life -= dt;
    v.tick -= dt;
    const fadeIn = Math.min(1, (d.duration - v.life) / 0.3);
    const fade = Math.min(fadeIn, v.life / 0.4);
    this.img.rotation -= 6 * dt;
    this.img.setScale((v.r * 1.1) / 40).setAlpha(0.7 * fade);
    this.core.setScale((v.r * 1.2) / 128).setAlpha(0.5 * fade);
    this.rim.setScale(v.r / 118).setAlpha(0.35 * fade);

    const hitNow = v.tick <= 0;
    if (hitNow) v.tick = d.tick;
    const dmg = d.damage * player.stats.damageMul;
    for (const e of grid.queryCircle(v.x, v.y, v.r, this._near)) {
      if (e.dead) continue;
      const dx = v.x - e.x;
      const dy = v.y - e.y;
      const dist = Math.hypot(dx, dy) || 1;
      const step = Math.min(dist, d.pull * dt);
      e.x += (dx / dist) * step;
      e.y += (dy / dist) * step;
      if (hitNow) {
        combat.damage(e, dmg, { element: 'water', color: '#bfe6ff', small: true });
        if (!e.dead) combat.status.wet(e);
      }
    }
    if (v.life <= 0) {
      this.v = null;
      for (const o of [this.img, this.core, this.rim]) o.setVisible(false);
    }
  }
}

// 风 · 风暴领域：3 个大龙卷风环绕玩家
export class StormField {
  constructor(ctx) {
    this.ctx = ctx;
    this.def = AWAKENINGS.windblade;
    this.angle = 0;
    this.time = 0;
    this.el = ELEMENTS.wind;
    const scene = ctx.scene;
    this.tornados = [];
    for (let i = 0; i < this.def.count; i++) {
      const t = scene.add.image(0, 0, 'blade').setDepth(DEPTH.projectile + 1).setBlendMode(ADD).setTint(this.el.color);
      t.halo = scene.add.image(0, 0, 'glow').setDepth(DEPTH.projectile).setBlendMode(ADD).setTint(this.el.color).setAlpha(0.4);
      this.tornados.push(t);
    }
    this.dust = ctx.combat.emitter('spark', this.el.core, { speed: 60, life: 300, scale: 0.7 });
    this._near = [];
  }

  update(dt) {
    const { player, grid, combat } = this.ctx;
    const d = this.def;
    const ps = player.stats;
    this.time += dt;
    this.angle += (d.spin / ps.cooldownMul) * dt;
    const orbit = d.orbit * ps.areaMul;
    const r = d.radius * ps.areaMul;
    const dmg = d.damage * ps.damageMul;
    this.tornados.forEach((t, i) => {
      t.setVisible(player.alive);
      t.halo.setVisible(player.alive);
      if (!player.alive) return;
      const a = this.angle + (i / d.count) * Math.PI * 2;
      const x = player.x + Math.cos(a) * orbit;
      const y = player.y + Math.sin(a) * orbit;
      t.setPosition(x, y).setScale(r / 40).setRotation(this.time * 16);
      t.halo.setPosition(x, y).setScale((r * 2.8) / 128);
      if (Math.random() < 0.5) this.dust.emitParticleAt(x + (Math.random() - 0.5) * r, y + (Math.random() - 0.5) * r, 1);
      for (const e of grid.queryCircle(x, y, r, this._near)) {
        if (e.dead || this.time < e.stormNext) continue;
        e.stormNext = this.time + d.hitInterval;
        combat.damage(e, dmg, { element: 'wind', fromX: x, fromY: y, knockback: d.knockback, color: '#c8ffe8' });
      }
    });
  }
}

// 电 · 雷暴：天降落雷劈向屏幕内随机敌人，小范围伤害 + 感电
export class Thunderstorm {
  constructor(ctx) {
    this.ctx = ctx;
    this.def = AWAKENINGS.chain;
    this.timer = 0.5;
    this.el = ELEMENTS.thunder;
    this._near = [];
  }

  update(dt) {
    const { player, grid, combat } = this.ctx;
    const d = this.def;
    this.timer -= dt;
    if (this.timer > 0 || !player.alive) return;
    this.timer = d.interval * player.stats.cooldownMul;
    const t = randomOnScreen(this.ctx);
    if (!t) return;
    const x = t.x;
    const y = t.y;
    const r = d.radius * player.stats.areaMul;
    combat.bolt(x + (Math.random() - 0.5) * 120, y - 700, x, y, this.el.color, this.el.core, 1.4);
    combat.flash(x, y, r * 3, this.el.color, 0.9, 220);
    combat.burst(x, y, this.el.core, 6, 'spark', { speed: 300, life: 260, scale: 0.9 });
    const dmg = d.damage * player.stats.damageMul;
    for (const e of grid.queryCircle(x, y, r, this._near)) {
      if (e.dead) continue;
      combat.damage(e, dmg, { element: 'thunder', fromX: x, fromY: y, knockback: 80, color: '#e6ccff' });
      if (!e.dead) combat.status.shock(e);
    }
  }
}

// 冰 · 冰封领域：每隔一段时间冻结屏幕内所有敌人，屏幕泛起冰光
export class FrozenDomain {
  constructor(ctx) {
    this.ctx = ctx;
    this.def = AWAKENINGS.frost;
    this.timer = 2;
    this.overlay = ctx.scene.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, HEX.ice, 1)
      .setOrigin(0, 0).setScrollFactor(0).setDepth(DEPTH.effect + 5).setBlendMode(ADD).setAlpha(0);
  }

  update(dt) {
    const { player, enemies, combat, scene } = this.ctx;
    const d = this.def;
    this.timer -= dt;
    if (this.timer > 0 || !player.alive) return;
    this.timer = d.interval * player.stats.cooldownMul;
    const view = scene.cameras.main.worldView;
    const dmg = d.damage * player.stats.damageMul;
    // 先复制一份：伤害和反应可能打死敌人，对象池会交换删除改变原数组
    for (const e of enemies.list.slice()) {
      if (e.dead || !view.contains(e.x, e.y)) continue;
      combat.damage(e, dmg, { element: 'ice', color: '#d8f6ff', small: true });
      if (!e.dead) combat.status.freeze(e, d.freezeTime);
    }
    this.overlay.setAlpha(0.28);
    scene.tweens.add({ targets: this.overlay, alpha: 0, duration: 600, ease: 'Quad.easeOut' });
    combat.shockwave(player.x, player.y, 420, HEX.ice);
  }
}

export const AWAKEN_REGISTRY = {
  fireball: MeteorRain,
  tide: Vortex,
  windblade: StormField,
  chain: Thunderstorm,
  frost: FrozenDomain,
};
