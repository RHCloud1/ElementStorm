// 土 · 岩盾（防御向，用户 2026-12-12 改版）：
//   被动：减少受到的碰撞伤害（stats.dr → player.contactDR，enemy-manager 的接触伤害读取）。
//   主动：每 pulse 秒震地，waves 段（Lv1 一段 → Lv3 两段 → 满级三段），每段间隔 waveGap 秒、半径一段比一段大，
//         每段范围内的敌人受伤 + 眩晕 + 强击退（土的特性）。机制参考"三段向外扩的震荡"，外观是自己的岩刺。
//   被融合消耗时碰撞减伤保留（材料的防御并入，融合不变弱）。
// 外观：身边环绕的圆润石块（数量 = 减伤档位）；震地 = 一圈岩刺破土伸出又下沉 + 冲击环 + 尘土 + 脚下暗色裂痕 + 震屏。
// 融合 mods：quakeRadiusMul pulseMul frostAura frostSlow quakeChill（冻土）。
// 12-14（用户）：击退做成反比例函数（core/math.js inverseFalloff），贴身的怪直接震到第二环外，越远越不明显、只有个小眩晕；
// 震地 / 冰震各自的音效（systems/sound.js quake / icequake）；冻土参考"玄冰阵"：脚下常驻旋转的冰阵法阵，冰震时法阵亮起、外缘冒出冰晶柱。
import { Pool } from '../core/pool.js';
import { DEPTH } from '../config/game.js';
import { WeaponBase } from './weapon-base.js';
import { ELEMENTS } from '../config/elements.js';
import { blockCircle } from '../systems/shotblock.js';
import { inverseFalloff, KB_PER_PX } from '../core/math.js';
import { Sound } from '../systems/sound.js';

const ADD = Phaser.BlendModes.ADD;
const MAX_STONES = 4;
const STONES_BY_LEVEL = [2, 2, 3, 3, 4];
const SPIKE_LIFE = 0.5;

export class Guard extends WeaponBase {
  constructor(ctx) {
    super(ctx, 'guard');
    const scene = ctx.scene;
    this.pulseT = 1.5; // 拿到后很快震第一次
    this.angle = 0;
    this.tintedAs = null;
    this.waves = [];   // 待触发的震地段 { t, i, x, y }
    this.stones = [];
    for (let i = 0; i < MAX_STONES; i++) {
      const p = scene.add.image(0, 0, 'boulder').setDepth(DEPTH.player + 1).setVisible(false);
      p.glow = scene.add.image(0, 0, 'glow').setDepth(DEPTH.player - 1).setBlendMode(ADD).setVisible(false);
      this.stones.push(p);
    }
    this.spikes = new Pool(() => scene.add.image(0, 0, 'spike').setOrigin(0.5, 0.95).setDepth(DEPTH.enemy + 1), 72);
    this.crack = scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow).setVisible(false);
    this.flareT = 0; // 冻土法阵震地时的闪亮
    this._near = [];
  }

  // 冻土（用户 12-12：保留土元素的外观，改成冰元素的颜色）：石块 / 岩刺 / 冲击环都用冰色
  get mainColor() {
    return this.fused === 'ice' ? ELEMENTS.ice.color : this.palette.color;
  }

  applyTint() {
    const pal = this.palette;
    if (this.tintedAs === pal) return;
    this.tintedAs = pal;
    for (const p of this.stones) {
      p.setTint(this.mainColor);
      p.glow.setTint(pal.accent);
    }
    this.crack.setTint(this.fused === 'ice' ? 0x1a3a5a : (pal.dark ?? 0x000000));
  }

  update(dt) {
    const { player } = this.ctx;
    const s = this.stats;
    this.applyTint();
    player.contactDR = Math.max(player.contactDR || 0, s.dr + this.mod('drAdd', 0));

    // 定期震地
    this.pulseT -= dt;
    if (this.pulseT <= 0 && player.alive) {
      this.pulseT = s.pulse * player.stats.cooldownMul * this.mod('pulseMul', 1);
      this.quake();
    }
    // 多段震地：按时间依次触发（每段都以开始震地时的位置为中心，跟着玩家走也行，这里跟随玩家）
    for (let k = this.waves.length - 1; k >= 0; k--) {
      const w = this.waves[k];
      w.t -= dt;
      if (w.t > 0) continue;
      this.waves.splice(k, 1);
      this.wave(w.i);
    }

    // 环绕的石块（数量表示减伤档位）
    const n = player.alive ? STONES_BY_LEVEL[Math.min(STONES_BY_LEVEL.length, this.level) - 1] : 0;
    this.angle += 1.8 * dt;
    for (let i = 0; i < MAX_STONES; i++) {
      const p = this.stones[i];
      const on = i < n;
      p.setVisible(on);
      p.glow.setVisible(on);
      if (!on) continue;
      const a = this.angle + (i / n) * Math.PI * 2;
      const x = player.x + Math.cos(a) * this.def.orbit;
      const y = player.y + Math.sin(a) * this.def.orbit * 0.6 + 6;
      p.setPosition(x, y + Math.sin(this.angle * 2 + i) * 3).setScale(0.8).setRotation(Math.sin(this.angle + i) * 0.3)
        .setDepth(Math.sin(a) > 0 ? DEPTH.player + 1 : DEPTH.player - 1);
      p.glow.setPosition(x, y).setScale(0.32).setAlpha(0.28);
    }

    if (this.ridge) this.updateRidge(dt);
    this.updateFrostAura(dt);
    this.updateSpikes(dt);
  }

  // 冻土（冰土融合）：身边一圈冻土，范围内敌人持续减速
  updateFrostAura(dt) {
    const R0 = this.mod('frostAura', 0);
    if (R0 <= 0) return;
    const { player, grid, scene } = this.ctx;
    const R = R0 * player.stats.areaMul;
    // 玄冰阵（用户：那圈冰环不要了，改成地面上的冰刺）：范围内不断有小冰刺从地面冒出、停一会儿、缩回去（跟着主角）
    if (!this.iceSpikes) {
      this.iceSpikes = new Pool(() => scene.add.image(0, 0, 'spike').setOrigin(0.5, 0.95).setDepth(DEPTH.enemy - 1).setBlendMode(ADD), 40);
      this.frostDust = this.ctx.combat.emitter('shard', ELEMENTS.ice.core, { speed: 30, life: 600, scale: 0.16 });
      this.iceT = 0;
    }
    const on = player.alive;
    this.updateArray(dt, R, on);
    if (on) {
      this.iceT -= dt;
      while (this.iceT <= 0) {
        this.iceT += 0.05;
        const k = this.iceSpikes.obtain();
        if (!k) break;
        const a = Math.random() * Math.PI * 2;
        const d = (0.25 + Math.sqrt(Math.random()) * 0.75) * R;
        k.ox = Math.cos(a) * d;
        k.oy = Math.sin(a) * d * 0.85;
        k.t = 0;
        k.life = 0.7 + Math.random() * 0.5;
        k.base = 0.35 + Math.random() * 0.3;
        k.setTint(Math.random() < 0.5 ? ELEMENTS.ice.color : 0x9fd6ff).setFlipX(Math.random() < 0.5).setAlpha(0.9);
      }
      if (Math.random() < 0.3) {
        const a = Math.random() * Math.PI * 2;
        const d = Math.sqrt(Math.random()) * R;
        this.frostDust.emitParticleAt(player.x + Math.cos(a) * d, player.y + Math.sin(a) * d, 1);
      }
    }
    this.iceSpikes.forEachActive((k) => {
      k.t += dt;
      const up = Math.min(1, k.t / 0.1);
      const down = Math.max(0, (k.t - (k.life - 0.2)) / 0.2);
      k.setPosition(player.x + k.ox, player.y + k.oy + 10).setScale(k.base, k.base * up * (1 - down * 0.8)).setAlpha(0.9 * (1 - down));
      if (k.t >= k.life || !on) this.iceSpikes.release(k);
    });
    if (!on) return;
    blockCircle(this.ctx.scene, player.x, player.y, R); // 冰（冻土）：冻土范围挡子弹
    const slow = this.mod('frostSlow', 0.3);
    for (const e of grid.queryCircle(player.x, player.y, R, this._near)) {
      if (e.dead) continue;
      e.fieldSlow = Math.max(e.fieldSlow, slow);
      e.fieldSlowT = 0.3;
    }
  }

  // 玄冰阵法阵：脚下两层冰阵（外层慢转、内层反转），平时淡淡发光，冰震时闪亮（flareT）
  updateArray(dt, R, on) {
    const { player, scene } = this.ctx;
    if (!this.array) {
      this.array = scene.add.image(0, 0, 'icearray').setDepth(DEPTH.shadow).setBlendMode(ADD).setTint(ELEMENTS.ice.color);
      this.array2 = scene.add.image(0, 0, 'icearray').setDepth(DEPTH.shadow).setBlendMode(ADD).setTint(0xd8f4ff);
      this.arrayT = 0;
    }
    this.array.setVisible(on);
    this.array2.setVisible(on);
    if (!on) return;
    this.arrayT += dt;
    this.flareT = Math.max(0, this.flareT - dt);
    const flare = this.flareT / 0.45;
    const sc = (R * 2) / 240;
    const breathe = 0.3 + Math.sin(this.arrayT * 2.2) * 0.06;
    this.array.setPosition(player.x, player.y + 10).setScale(sc * (1 + flare * 0.06)).setRotation(this.arrayT * 0.35)
      .setAlpha(Math.min(1, breathe + flare * 0.7));
    this.array2.setPosition(player.x, player.y + 10).setScale(sc * 0.5).setRotation(-this.arrayT * 0.8)
      .setAlpha(Math.min(1, breathe * 0.8 + flare * 0.6));
  }

  // 开始一次震地：第一段立刻，后面的段每隔 waveGap 秒
  quake() {
    this.quakeCount = (this.quakeCount || 0) + 1; // 测试脚本读取
    this.quakeTag = {}; // 标记"这次震地已经击退过"（每次震地一个新对象，多个岩盾实例互不影响）
    const n = this.stats.waves;
    this.wave(0);
    for (let i = 1; i < n; i++) this.waves.push({ t: this.def.waveGap * i, i });
  }

  radiusOf(i) {
    const { player } = this.ctx;
    return this.stats.radius * player.stats.areaMul * this.mod('quakeRadiusMul', 1) * (1 + this.def.waveGrow * i);
  }

  // 第 i 段震地：范围伤害（土的特性：眩晕 + 强击退）+ 一圈岩刺
  wave(i) {
    const { player, grid, combat, scene } = this.ctx;
    if (!player.alive) return;
    const s = this.stats;
    const pal = this.palette;
    if (i === 2 && this.mod('ridge', false) && this.startRidge()) return;
    const r = this.radiusOf(i);
    const dmg = s.damage * player.stats.damageMul;
    const reach = this.radiusOf(1) + this.def.reachPad; // 贴身的怪被推开这么远 = 第二环外（满级 117 + 14）
    this.waveHits = (this.waveHits || 0);
    for (const e of grid.queryCircle(player.x, player.y, r, this._near)) {
      if (e.dead) continue;
      this.waveHits++;
      // 一次震地（多段）每只怪只被击退一次（第一段打到它的那段）；
      // 推开距离 = (reach - 距离) × (1 - t)/(1 + 2t)，t 从"贴身"（主角半径 + 怪的半径）0 → 这段半径 1：
      // 贴身的怪正好被推到第二环外，往外迅速变弱，边缘 ≈ 0；
      // 眩晕同样按距离：贴身完整眩晕，边缘只有 1/4（冻土的融合同样适用，仍然是土的形态）
      const dist = Math.hypot(e.x - player.x, e.y - player.y);
      const f = inverseFalloff(dist, r, player.radius + e.radius, 2);
      let kb = 0;
      if (e.quakeMark !== this.quakeTag) {
        e.quakeMark = this.quakeTag;
        kb = Math.max(0, reach - dist) * f * KB_PER_PX;
      }
      this.hit(e, dmg, player.x, player.y, kb, { rawKnock: true, stunMul: 0.25 + 0.75 * f });
      // 重力震地（暗土）：被震到的敌人被重力压住减速
      const gs = this.mod('gravSlow', 0);
      if (gs > 0 && !e.dead) {
        e.fieldSlow = Math.max(e.fieldSlow, gs);
        e.fieldSlowT = Math.max(e.fieldSlowT, this.mod('gravTime', 1.5));
      }
      if (!e.dead && this.mod('quakeChill', 0)) combat.status.chill(e, this.mod('quakeChill', 0)); // 冻土：额外叠寒冷
    }
    // 岩刺：沿这一段的外缘一圈（越外圈越多）
    const n = Math.round(this.def.ringSpikes * (1 + i * 0.6));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + Math.random() * 0.25;
      const d = r * (0.72 + Math.random() * 0.2);
      this.spawnSpike(player.x + Math.cos(a) * d, player.y + Math.sin(a) * d * 0.8 + 14, k * 0.012);
    }
    combat.shockwave(player.x, player.y, r, this.mainColor);
    if (this.fused === 'ice') {
      // 玄冰阵：法阵亮起、冰屑向上溅、一圈寒雾
      Sound.play('icequake', i);
      this.flareT = 0.45;
      combat.flash(player.x, player.y, r * 2.2, ELEMENTS.ice.color, 0.55, 260);
      combat.burst(player.x, player.y, 0xe6f7ff, 10 + i * 4, 'shard', { speed: 240 + i * 70, life: 520, scale: 0.28 });
      combat.burst(player.x, player.y, ELEMENTS.ice.color, 6 + i * 3, 'glow', { speed: 120 + i * 50, life: 600, scale: 0.35 });
    } else {
      Sound.play('quake', i);
      combat.burst(player.x, player.y, pal.core, 8 + i * 4, 'ember', { speed: 200 + i * 80, life: 450, scale: 0.9 });
    }
    this.crack.setVisible(true).setPosition(player.x, player.y + 12).setScale((r * 2) / 128, r / 128).setAlpha(0.8);
    this.crackT = 0.6;
    scene.cameras.main.shake(80 + i * 30, 0.003 + i * 0.0015);
  }

  /** @module M03 @feature ES-EARTH-01 @owner Codex @status REVIEW @verify check-forms
   * 按方向统计密度，锁定施放原点。三段共用命中表，末峰仅补伤害差。
   */
  startRidge() {
    const { enemies, player, scene } = this.ctx;
    const bins = new Map();
    const step = 2 * Math.PI / 16;
    const gap = this.radiusOf(2) * 0.72;
    let best;
    for (const e of enemies.list) {
      if (e.dead || !scene.cameras.main.worldView.contains(e.x, e.y)) continue;
      const x = e.x - player.x, y = e.y - player.y;
      const d = Math.hypot(x, y);
      if (d > gap * 3.9) continue;
      const key = (Math.round(Math.atan2(y, x) / step) + 16) % 16;
      const bin = bins.get(key) || { n: 0, d: Infinity, angle: key * step };
      bins.set(key, bin);
      bin.n++;
      bin.d = Math.min(bin.d, d);
      if (!best || bin.n > best.n || (bin.n === best.n && bin.d < best.d)) best = bin;
    }
    if (!best) return false;
    this.ridge = { x: player.x, y: player.y, gap, angle: best.angle, i: 0, t: 0, hits: new Map() };
    return true;
  }

  updateRidge(dt) {
    const r = this.ridge;
    r.t -= dt;
    if (r.t > 0) return;
    const { player, grid, combat } = this.ctx;
    if (!player.alive) { this.ridge = null; return; }
    r.t += 0.14;
    const d = ++r.i * r.gap;
    const x = r.x + Math.cos(r.angle) * d, y = r.y + Math.sin(r.angle) * d;
    const peak = r.i === 3 && this.mod('peak', false);
    const radius = r.gap * (peak ? 1.12 : 0.9);
    for (let k = -2; k <= 2; k++) {
      const offset = radius * k / 3;
      this.spawnSpike(x - Math.sin(r.angle) * offset, y + Math.cos(r.angle) * offset, 0);
    }
    combat.shockwave(x, y, radius, this.mainColor);
    if (peak) {
      Sound.play('quake', 2);
      combat.flash(x, y, radius * 2, this.mainColor, 0.8, 180);
    }
    for (const e of grid.queryCircle(x, y, radius, this._near)) {
      if (e.dead) continue;
      const seen = r.hits.has(e) && r.hits.get(e) === e.spawnSerial;
      if (seen && !peak) continue;
      r.hits.set(e, e.spawnSerial);
      const factor = peak ? (seen ? 1.5 : 3) : 1.5;
      this.hit(e, this.stats.damage * player.stats.damageMul * factor, r.x, r.y, 0, { rawKnock: true });
    }
    if (r.i === 3) this.ridge = null;
  }

  spawnSpike(x, y, delay) {
    const k = this.spikes.obtain();
    if (!k) return;
    k.t = -delay;
    // 冻土：冰晶柱（shard 贴图，细高、带一点发光）；其它：岩刺
    const ice = this.fused === 'ice';
    k.setTexture(ice ? 'shard' : 'spike');
    k.base = ice ? 0.7 + Math.random() * 0.5 : 0.75 + Math.random() * 0.35;
    k.setPosition(x, y).setTint(ice ? (Math.random() < 0.5 ? ELEMENTS.ice.color : 0xd8f4ff) : this.mainColor)
      .setScale(k.base, 0.01).setAlpha(1).setFlipX(Math.random() < 0.5);
  }

  updateSpikes(dt) {
    this.spikes.forEachActive((k) => {
      k.t += dt;
      if (k.t < 0) return;
      let sy;
      if (k.t < 0.07) sy = (k.t / 0.07) * 1.15;
      else if (k.t < 0.13) sy = 1.15 - ((k.t - 0.07) / 0.06) * 0.15;
      else sy = 1;
      const out = Math.max(0, k.t - (SPIKE_LIFE - 0.18)) / 0.18;
      k.setScale(k.base, k.base * sy * (1 - out * 0.7)).setAlpha(1 - out);
      if (k.t >= SPIKE_LIFE) this.spikes.release(k);
    });
    if (this.crackT > 0) {
      this.crackT -= dt;
      this.crack.setAlpha(0.8 * Math.max(0, this.crackT / 0.6));
      if (this.crackT <= 0) this.crack.setVisible(false);
    }
  }

  // 被融合消耗：清理画面；碰撞减伤保留（player.contactDR 不清零）
  destroy() {
    this.waves.length = 0;
    for (const p of this.stones) {
      p.setVisible(false);
      p.glow.setVisible(false);
    }
    this.spikes.forEachActive((k) => this.spikes.release(k));
    this.crack.setVisible(false);
    if (this.iceSpikes) this.iceSpikes.releaseAll();
    if (this.array) {
      this.array.setVisible(false);
      this.array2.setVisible(false);
    }
  }
}
