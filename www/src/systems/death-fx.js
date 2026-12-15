// 元素击杀特效：按敌人最后一次受到的元素伤害（e.lastElement）播放不同的死亡表现。
//   电 电焦：尸体白 / 蓝紫交替闪烁几下 → 变成焦黑剪影淡出，冒电火花和小电弧
//   火 烧焦：尸体变焦黑，身下橙红余烬光，火星上飘，往下烧矮、淡出
//   冰 碎裂：瞬间冻成冰雕，碎成冰晶飞散
//   水 化水：压扁成一滩水淡出，水珠溅开 + 小水圈
//   风 吹飞：被吹向远离攻击者的方向，边转边飞边淡出，带绿色风痕
//   光 消散：变成白黄色剪影，缩小消散成光点
//   毒 腐化：变成黑绿色，慢慢瘫软化成一滩，冒毒泡
//   暗 湮灭：变成黑紫剪影，边旋转边缩成一点，紫色闪光
//   土 石化碎裂：变成岩石色，抖动后碎成石块往下掉
//   其他：眼睛颜色的碎光（原来的效果）
// 尸体是独立的图片池（敌人对象立刻回收，不影响刷怪上限）；池满了就只放粒子。
import { Pool } from '../core/pool.js';
import { DEPTH } from '../config/game.js';
import { HEX } from '../config/palette.js';
import { ELEMENTS, LIGHT, VOID } from '../config/elements.js';
import { fxRand } from '../core/rng.js';

const ADD = Phaser.BlendModes.ADD;
const DURATION = { thunder: 0.5, fire: 0.75, ice: 0.12, water: 0.32, wind: 0.5, light: 0.32, poison: 0.6, earth: 0.45, void: 0.55 };
const CHAR = 0x2a1a14;      // 烧焦色
const SHOCKED = 0x1c1c2e;   // 电焦色

export class DeathFx {
  constructor(combat) {
    this.combat = combat;
    const scene = combat.scene;
    this.pool = new Pool(() => {
      const k = scene.add.image(0, 0, 'slime').setDepth(DEPTH.enemy);
      k.glow = scene.add.image(0, 0, 'glow').setDepth(DEPTH.enemy - 1).setBlendMode(ADD).setVisible(false);
      return k;
    }, 48);
    this.pool.name = 'deathFx';
  }

  // 主元素：尸体动画 + 粒子；融合技能击杀时还有第二元素（e.lastElement2）的粒子效果，两种同时出现
  play(e) {
    const kind = e.lastElement;
    const k = DURATION[kind] ? this.corpse(e, kind) : null;
    const shown = this.particles(kind, e);
    if (!shown || (!k && kind !== 'ice')) {
      this.combat.flash(e.x, e.y, e.radius * 2.2, e.def.eye, 0.35, 180); // 默认 / 池满兜底
    }
    const k2 = e.lastElement2;
    if (k2 && k2 !== kind) this.particles(k2, e, true);
  }

  // 各元素击杀时的粒子；secondary = 第二元素（只放粒子、稍微收敛一点）。返回是否是已知元素
  particles(kind, e, secondary = false) {
    const c = this.combat;
    const n = secondary ? 0.7 : 1;
    switch (kind) {
      case 'thunder': {
        const el = ELEMENTS.thunder;
        c.burst(e.x, e.y, el.core, Math.round(6 * n), 'spark', { speed: 240, life: 260, scale: 0.7 });
        const a = fxRand() * Math.PI * 2;
        c.bolt(e.x, e.y, e.x + Math.cos(a) * 46, e.y + Math.sin(a) * 46, el.color, el.core, 0.45);
        if (secondary) c.flash(e.x, e.y, e.radius * 2.4, el.color, 0.6, 160);
        return true;
      }
      case 'fire':
        c.burst(e.x, e.y, ELEMENTS.fire.color, Math.round(8 * n), 'ember', { speed: 90, life: 650, scale: 1.1, gravityY: -220 });
        if (secondary) c.flash(e.x, e.y, e.radius * 2.6, ELEMENTS.fire.color, 0.6, 220);
        return true;
      case 'ice':
        c.burst(e.x, e.y, ELEMENTS.ice.color, Math.round(9 * n), 'shard', { speed: 280, life: 480, scale: 0.32 });
        c.burst(e.x, e.y, HEX.iceCore, Math.round(6 * n), 'spark', { speed: 200, life: 300, scale: 0.6 });
        c.flash(e.x, e.y, e.radius * 3, HEX.ice, 0.6, 200);
        return true;
      case 'water':
        c.burst(e.x, e.y, ELEMENTS.water.core, Math.round(10 * n), 'ember', { speed: 210, life: 380, scale: 0.7 });
        c.shockwave(e.x, e.y + e.radius * 0.4, e.radius * 1.6, ELEMENTS.water.color);
        return true;
      case 'wind':
        c.burst(e.x, e.y, ELEMENTS.wind.color, Math.round(6 * n), 'spark', { speed: 260, life: 300, scale: 0.7 });
        if (secondary) c.shockwave(e.x, e.y, e.radius * 1.8, ELEMENTS.wind.color);
        return true;
      case 'poison':
        c.burst(e.x, e.y, ELEMENTS.poison.core, Math.round(7 * n), 'ember', { speed: 60, life: 700, scale: 0.7, gravityY: -60 });
        if (secondary) c.flash(e.x, e.y, e.radius * 2.4, ELEMENTS.poison.color, 0.6, 240);
        return true;
      case 'earth':
        if (secondary) c.burst(e.x, e.y, ELEMENTS.earth.color, 6, 'shard', { speed: 200, life: 420, scale: 0.26 });
        return true; // 主元素时碎石在尸体动画末尾放
      case 'void': {
        // 湮灭（用户 12-12：透明度有点高 → 更实）：亮紫闪光 + 碎光，尸体由亮紫变黑、旋转缩成一点，最后一个白色小爆闪
        c.burst(e.x, e.y, 0xffe2a0, Math.round(6 * n), 'spark', { speed: 160, life: 300, scale: 0.6 });
        c.flash(e.x, e.y, e.radius * 3, 0x7a3cff, 0.85, 260);
        const x = e.x;
        const y = e.y;
        const r = e.radius;
        c.scene.time.delayedCall(DURATION.void * 900, () => c.flash(x, y, r * 1.6, 0xffffff, 0.95, 160));
        return true;
      }
      case 'light':
        c.burst(e.x, e.y, LIGHT.core, Math.round(8 * n), 'ember', { speed: 90, life: 520, scale: 0.7 });
        c.flash(e.x, e.y, e.radius * 2.4, LIGHT.color, 0.5, 200);
        return true;
      default:
        if (secondary) return false;
        c.burst(e.x, e.y, e.def.eye, 7, 'ember', { speed: 160, life: 420, scale: 0.9 });
        return false;
    }
  }

  // 复制敌人当前外观做一具尸体
  corpse(e, kind) {
    const k = this.pool.obtain();
    if (!k) return null;
    // 用敌人当前显示的贴图（T-034 新图键 w-*），缩放里已含 texScale 和朝向（负 scaleX），直接复制
    k.setTexture(e.texture.key, e.frame.name).setPosition(e.x, e.y).setOrigin(e.originX, e.originY)
      .setScale(e.scaleX, e.scaleY).setRotation(e.rotation).setAlpha(1).clearTint();
    k.kind = kind;
    k.t = 0;
    k.dur = DURATION[kind];
    k.sx = e.scaleX;
    k.sy = e.scaleY;
    k.r = e.radius;
    k.glow.setVisible(false);
    if (kind === 'wind') {
      // 往远离攻击者的方向飞
      const dx = e.x - (e.lastFromX ?? e.x - 1);
      const dy = e.y - (e.lastFromY ?? e.y);
      const l = Math.hypot(dx, dy) || 1;
      k.vx = (dx / l) * 460;
      k.vy = (dy / l) * 460 - 120;
      k.spin = (fxRand() < 0.5 ? -1 : 1) * 14;
    }
    if (kind === 'fire') {
      k.setTint(CHAR);
      k.glow.setVisible(true).setTint(ELEMENTS.fire.color).setPosition(e.x, e.y + e.radius * 0.3)
        .setScale((e.radius * 3) / 128).setAlpha(0.7);
    }
    if (kind === 'ice') k.setTintFill(HEX.frozen);
    if (kind === 'water') k.setTintFill(ELEMENTS.water.color);
    if (kind === 'light') k.setTintFill(LIGHT.core);
    if (kind === 'void') k.setTintFill(VOID.dark);
    if (kind === 'poison') k.setTint(ELEMENTS.poison.dark);
    if (kind === 'earth') k.setTintFill(ELEMENTS.earth.color);
    return k;
  }

  update(dt) {
    const c = this.combat;
    this.pool.forEachActive((k) => {
      k.t += dt;
      const u = Math.min(1, k.t / k.dur);
      switch (k.kind) {
        case 'thunder':
          if (k.t < 0.3) k.setTintFill(Math.floor(k.t * 26) % 2 === 0 ? 0xffffff : HEX.thunder);
          else {
            k.setTint(SHOCKED).setAlpha(1 - (k.t - 0.3) / (k.dur - 0.3));
            if (fxRand() < 0.3) c.burst(k.x, k.y, ELEMENTS.thunder.core, 1, 'spark', { speed: 120, life: 200, scale: 0.5 });
          }
          break;
        case 'fire':
          k.setScale(k.sx * (1 + u * 0.1), k.sy * (1 - u * 0.55)).setAlpha(u < 0.5 ? 1 : 1 - (u - 0.5) * 2);
          k.glow.setAlpha(0.7 * (1 - u));
          if (fxRand() < 0.55) {
            c.emitter('ember', ELEMENTS.fire.color, { speed: 70, life: 600, scale: 0.8 })
              .emitParticleAt(k.x + (fxRand() - 0.5) * k.r * 1.6, k.y - fxRand() * k.r, 1);
          }
          break;
        case 'ice':
          k.setAlpha(1 - u);
          break;
        case 'water':
          k.setScale(k.sx * (1 + u * 0.6), k.sy * (1 - u * 0.8)).setAlpha(0.75 * (1 - u));
          break;
        case 'wind':
          k.x += k.vx * dt;
          k.y += k.vy * dt;
          k.rotation += k.spin * dt;
          k.setAlpha(1 - u).setScale(k.sx * (1 - u * 0.3), k.sy * (1 - u * 0.3));
          if (fxRand() < 0.5) {
            c.emitter('spark', ELEMENTS.wind.color, { speed: 40, life: 260, scale: 0.6 }).emitParticleAt(k.x, k.y, 1);
          }
          break;
        case 'light':
          k.setScale(k.sx * (1 - u * 0.8), k.sy * (1 - u * 0.8)).setAlpha(1 - u);
          break;
        case 'void': {
          k.rotation += 12 * dt;
          const s = 1 - u ** 1.4;
          k.setScale(k.sx * s, k.sy * s).setAlpha(1);
          // 由亮紫渐变成纯黑（被吸进去）
          const t = Math.min(1, u * 1.7);
          const col = ((Math.round(0xc8 * (1 - t)) << 16) | (Math.round(0x90 * (1 - t)) << 8) | Math.round(0xff * (1 - t) + 0x0a * t));
          k.setTintFill(col);
          break;
        }
        case 'poison':
          k.setScale(k.sx * (1 + u * 0.4), k.sy * (1 - u * 0.7)).setAlpha(1 - u * u);
          if (fxRand() < 0.4) {
            c.emitter('ember', ELEMENTS.poison.core, { speed: 25, life: 700, scale: 0.6 })
              .emitParticleAt(k.x + (fxRand() - 0.5) * k.r * 1.4, k.y + k.r * 0.3, 1);
          }
          break;
        case 'earth':
          // 先抖动（石化），最后碎成石块
          k.x += (fxRand() - 0.5) * 3;
          if (u >= 1) {
            c.burst(k.x, k.y, ELEMENTS.earth.color, 8, 'shard', { speed: 220, life: 450, scale: 0.28 });
            c.burst(k.x, k.y, ELEMENTS.earth.core, 6, 'ember', { speed: 110, life: 500, scale: 0.8 });
          }
          break;
        default:
          break;
      }
      if (u >= 1) {
        k.glow.setVisible(false);
        k.setRotation(0);
        this.pool.release(k);
      }
    });
  }
}
