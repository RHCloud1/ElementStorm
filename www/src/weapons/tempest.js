// 风水合成技能 · 暴风雨（用户 12-14：风水做成暴风雨，直接全图挂潮湿；龙卷风变成范围内随机刷；潮湿用雨的形式表现）。
// 由 PAIRS 的 result 生成（旋风 + 潮汐环被消耗）。
//   全图下雨：整张地图的敌人每 wetTick 秒挂一次潮湿（配合电的传导、冰的冻结、风的扩散）；
//   龙卷风：以主角为中心 range 范围内（离主角至少 minDist）每 interval 秒随机刮起一个，朝随机方向慢慢游走，
//           命中 / 击飞 / 吹开的逻辑完全复用旋风（weapons/tornado.js）。
// 外观：屏幕上斜着落下的雨丝（粒子，跟着镜头）+ 地面随机溅起的水花和涟漪 + 整体压暗一点的蓝灰色调；龙卷风带水的蓝色。
// 音效：雨声 + 忽高忽低的风的呼啸（Sound.hold 持续音）+ 每刮起一个龙卷风一声呼啸。
import { Pool } from '../core/pool.js';
import { DEPTH } from '../config/game.js';
import { ELEMENTS } from '../config/elements.js';
import { Tornado } from './tornado.js';
import { Sound } from '../systems/sound.js';
import { rand, fxRand } from '../core/rng.js';
import { HALF_W } from '../core/view.js';

const ADD = Phaser.BlendModes.ADD;
const RAIN_SLANT = -240;   // 雨丝的水平速度（往左斜）
const RAIN_FALL = 1050;    // 下落速度
const RAIN_RATE = 150;     // 每秒雨丝数（同时在屏幕上约 130 根）
const BODY_TINT = 0x9fc4e6; // 龙卷风漏斗的蓝灰色

export class Tempest extends Tornado {
  constructor(ctx) {
    super(ctx, 'tempest');
    this.timer = 0.3;
    this.wetT = 0;
    const scene = ctx.scene;
    const angle = (Math.atan2(-RAIN_SLANT, RAIN_FALL) * 180) / Math.PI;
    // 发射器放在 (0, 0)，每帧手动在屏幕上方一条随机位置 emitParticleAt（和 combat.emitter 一样用世界坐标）
    this.rainAcc = 0;
    this.rain = scene.add.particles(0, 0, 'rain', {
      speedX: { min: RAIN_SLANT * 1.1, max: RAIN_SLANT * 0.9 },
      speedY: { min: RAIN_FALL * 0.9, max: RAIN_FALL * 1.1 },
      lifespan: { min: 450, max: 1300 },   // 有的半路就"落地"了（俯视角下看起来落在不同的地方）
      rotate: angle,
      scaleY: { min: 0.8, max: 1.4 },
      alpha: { start: 0.6, end: 0.25 },
      tint: 0xb4dcff,
      blendMode: 'ADD',
      emitting: false,
    }).setDepth(DEPTH.effect - 2);
    this.splash = ctx.combat.emitter('ember', 0xcfe8ff, { speed: 45, life: 260, scale: 0.35 });
    this.ripples = new Pool(() => scene.add.image(0, 0, 'ring').setDepth(DEPTH.shadow - 1).setBlendMode(ADD).setTint(0x9fd0ff), 16);
    this.rippleT = 0;
    const cam = scene.cameras.main;
    this.tint = scene.add.rectangle(0, 0, cam.width * 2, cam.height * 2, 0x0a1a33, 0.2).setScrollFactor(0).setDepth(DEPTH.effect - 3).setVisible(false);
  }

  update(dt) {
    const { player, enemies, combat } = this.ctx;
    const d = this.def;
    const s = this.stats;
    this.time += dt;
    const on = player.alive;
    this.updateRain(dt, on);
    if (on) {
      Sound.hold('rain', 1);
      Sound.hold('howl', 0.55);
      // 全图潮湿
      this.wetT -= dt;
      if (this.wetT <= 0) {
        this.wetT = d.wetTick;
        for (const e of enemies.list) if (!e.dead) combat.status.wet(e);
      }
      // 范围内随机刮起龙卷风
      this.timer -= dt;
      if (this.timer <= 0) {
        this.timer = s.interval * player.stats.cooldownMul;
        if (this.pool.size < d.maxAlive) this.spawnRandom();
      }
    }
    this.updateTornados(dt);
  }

  spawnRandom() {
    const { player } = this.ctx;
    const d = this.def;
    const t = this.spawn(0, 1);
    if (!t) return;
    const R = d.range * this.reach;
    const a = rand() * Math.PI * 2;
    const dist = d.minDist + Math.sqrt(rand()) * Math.max(0, R - d.minDist);
    const w = HALF_W - 40; // 左右不刷到屏幕外
    t.cx = t.x = player.x + Math.max(-w, Math.min(w, Math.cos(a) * dist));
    t.cy = t.y = player.y + Math.sin(a) * dist;
    t.heading = rand() * Math.PI * 2;
    t.speed = d.wander;
    t.body.setTint(BODY_TINT);
    t.body2.setTint(BODY_TINT);
    t.base.setTint(ELEMENTS.water.color);
    t.halo.setTint(ELEMENTS.water.core);
    t.dust = this.ctx.combat.emitter('spark', ELEMENTS.water.core, { speed: 80, life: 420, scale: 0.75 });
    this.ctx.combat.flash(t.x, t.y, t.radius * 2.4, ELEMENTS.water.color, 0.35, 200);
    Sound.play('whoosh');
    this.spawned = (this.spawned || 0) + 1; // 测试脚本读取
  }

  // 雨：发射区跟着镜头（屏幕上方一条，往右多出雨丝斜飘的距离）+ 地面水花 / 涟漪 + 屏幕压暗
  updateRain(dt, on) {
    const cam = this.ctx.scene.cameras.main;
    const v = cam.worldView;
    this.tint.setVisible(on);
    if (!on) return;
    this.tint.setPosition(cam.width / 2, cam.height / 2);
    // 雨丝：每秒 RAIN_RATE 根，从屏幕上方（往右多出斜飘的距离）随机位置落下
    const w = v.width + -RAIN_SLANT * 1.2 + 40;
    this.rainAcc += dt * RAIN_RATE;
    for (; this.rainAcc >= 1; this.rainAcc--) this.rain.emitParticleAt(v.x - 20 + fxRand() * w, v.y - 60 - fxRand() * 120, 1);
    // 水花：每秒约 30 个随机落点
    if (fxRand() < dt * 30) this.splash.emitParticleAt(v.x + fxRand() * v.width, v.y + fxRand() * v.height, 2);
    this.rippleT -= dt;
    if (this.rippleT <= 0) {
      this.rippleT = 0.12;
      const r = this.ripples.obtain();
      if (r) {
        r.setPosition(v.x + fxRand() * v.width, v.y + fxRand() * v.height).setScale(0.04, 0.025).setAlpha(0.7);
        r.t = 0;
      }
    }
    this.ripples.forEachActive((r) => {
      r.t += dt;
      const k = r.t / 0.5;
      r.setScale(0.04 + k * 0.22, 0.025 + k * 0.13).setAlpha(0.7 * (1 - k));
      if (k >= 1) this.ripples.release(r);
    });
  }

  destroy() {
    super.destroy();
    this.tint.setVisible(false);
    this.ripples.releaseAll();
  }
}
