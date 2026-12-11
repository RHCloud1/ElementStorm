// 元素击杀特效：按敌人最后一次受到的元素伤害（e.lastElement）播放不同的死亡表现。
//   电 电焦：尸体白 / 蓝紫交替闪烁几下 → 变成焦黑剪影淡出，冒电火花和小电弧
//   火 烧焦：尸体变焦黑，身下橙红余烬光，火星上飘，往下烧矮、淡出
//   冰 碎裂：瞬间冻成冰雕，碎成冰晶飞散
//   水 化水：压扁成一滩水淡出，水珠溅开 + 小水圈
//   风 吹飞：被吹向远离攻击者的方向，边转边飞边淡出，带绿色风痕
//   光 消散：变成白黄色剪影，缩小消散成光点
//   其他：眼睛颜色的碎光（原来的效果）
// 尸体是独立的图片池（敌人对象立刻回收，不影响刷怪上限）；池满了就只放粒子。
import { Pool } from '../core/pool.js';
import { DEPTH } from '../config/game.js';
import { HEX } from '../config/palette.js';
import { ELEMENTS, LIGHT } from '../config/elements.js';

const ADD = Phaser.BlendModes.ADD;
const DURATION = { thunder: 0.5, fire: 0.75, ice: 0.12, water: 0.32, wind: 0.5, light: 0.32 };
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
  }

  play(e) {
    const c = this.combat;
    const kind = e.lastElement;
    const k = DURATION[kind] ? this.corpse(e, kind) : null;
    switch (kind) {
      case 'thunder': {
        const el = ELEMENTS.thunder;
        c.burst(e.x, e.y, el.core, 6, 'spark', { speed: 240, life: 260, scale: 0.7 });
        const a = Math.random() * Math.PI * 2;
        c.bolt(e.x, e.y, e.x + Math.cos(a) * 46, e.y + Math.sin(a) * 46, el.color, el.core, 0.45);
        break;
      }
      case 'fire':
        c.burst(e.x, e.y, ELEMENTS.fire.color, 6, 'ember', { speed: 120, life: 520, scale: 1 });
        break;
      case 'ice':
        c.burst(e.x, e.y, ELEMENTS.ice.color, 9, 'shard', { speed: 280, life: 480, scale: 0.32 });
        c.burst(e.x, e.y, HEX.iceCore, 6, 'spark', { speed: 200, life: 300, scale: 0.6 });
        c.flash(e.x, e.y, e.radius * 3, HEX.ice, 0.6, 200);
        break;
      case 'water':
        c.burst(e.x, e.y, ELEMENTS.water.core, 10, 'ember', { speed: 210, life: 380, scale: 0.7 });
        c.shockwave(e.x, e.y + e.radius * 0.4, e.radius * 1.6, ELEMENTS.water.color);
        break;
      case 'wind':
        c.burst(e.x, e.y, ELEMENTS.wind.color, 5, 'spark', { speed: 260, life: 300, scale: 0.7 });
        break;
      case 'light':
        c.burst(e.x, e.y, LIGHT.core, 8, 'ember', { speed: 90, life: 520, scale: 0.7 });
        c.flash(e.x, e.y, e.radius * 2.4, LIGHT.color, 0.5, 200);
        break;
      default:
        c.burst(e.x, e.y, e.def.eye, 7, 'ember', { speed: 160, life: 420, scale: 0.9 });
        c.flash(e.x, e.y, e.radius * 2.2, e.def.eye, 0.35, 180);
        return;
    }
    if (!k && kind !== 'ice') c.flash(e.x, e.y, e.radius * 2.2, e.def.eye, 0.35, 180); // 池满时的兜底
  }

  // 复制敌人当前外观做一具尸体
  corpse(e, kind) {
    const k = this.pool.obtain();
    if (!k) return null;
    k.setTexture(e.def.texture).setPosition(e.x, e.y).setOrigin(e.originX, e.originY)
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
      k.spin = (Math.random() < 0.5 ? -1 : 1) * 14;
    }
    if (kind === 'fire') {
      k.setTint(CHAR);
      k.glow.setVisible(true).setTint(ELEMENTS.fire.color).setPosition(e.x, e.y + e.radius * 0.3)
        .setScale((e.radius * 3) / 128).setAlpha(0.7);
    }
    if (kind === 'ice') k.setTintFill(HEX.frozen);
    if (kind === 'water') k.setTintFill(ELEMENTS.water.color);
    if (kind === 'light') k.setTintFill(LIGHT.core);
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
            if (Math.random() < 0.3) c.burst(k.x, k.y, ELEMENTS.thunder.core, 1, 'spark', { speed: 120, life: 200, scale: 0.5 });
          }
          break;
        case 'fire':
          k.setScale(k.sx * (1 + u * 0.1), k.sy * (1 - u * 0.55)).setAlpha(u < 0.5 ? 1 : 1 - (u - 0.5) * 2);
          k.glow.setAlpha(0.7 * (1 - u));
          if (Math.random() < 0.55) {
            c.emitter('ember', ELEMENTS.fire.color, { speed: 70, life: 600, scale: 0.8 })
              .emitParticleAt(k.x + (Math.random() - 0.5) * k.r * 1.6, k.y - Math.random() * k.r, 1);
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
          if (Math.random() < 0.5) {
            c.emitter('spark', ELEMENTS.wind.color, { speed: 40, life: 260, scale: 0.6 }).emitParticleAt(k.x, k.y, 1);
          }
          break;
        case 'light':
          k.setScale(k.sx * (1 - u * 0.8), k.sy * (1 - u * 0.8)).setAlpha(1 - u);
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
