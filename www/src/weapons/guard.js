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
import { fxRand } from '../core/rng.js';

const ADD = Phaser.BlendModes.ADD;
const MAX_STONES = 4;
const STONES_BY_LEVEL = [2, 2, 3, 3, 4];
// 第四轮评审（docs/art/element-review-04.md ES-VFX-04）：土普通 / 专精都删除常驻绕身小球及光晕；代码保留，改 true 恢复
const ORBIT_STONES = false;
const PLATES = 6; // 专精「磐心」受击显形的岩甲片数（每层 2 片）
const PLATE_SPRITES = false; // 岩甲改由 systems/fx-ports.js 按 Codex 试映绘制；贴图版保留不显示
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
      if (w.ridge) this.ridge();
      else if (w.seg !== undefined) this.ridgeSeg(w);
      else this.wave(w.i);
    }

    // 环绕的石块（数量表示减伤档位）
    const n = player.alive && ORBIT_STONES ? STONES_BY_LEVEL[Math.min(STONES_BY_LEVEL.length, this.level) - 1] : 0;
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

    this.updateFrostAura(dt);
    this.updateSpikes(dt);
    if (this.mod('plateMax', 0) > 0) this.updatePlates(dt);
    // 磐心截停（T-082）：挂到敌人移动上（冲刺怪每帧移动后、接触扣血前调用）
    const em = this.ctx.enemies;
    if (em) {
      const on = this.mod('dashGuard', 0) > 0 && player.alive;
      if (on) em.dashGuard = this._dashGuard || (this._dashGuard = (e, x0, y0) => this.interceptDash(e, x0, y0));
      else if (em.dashGuard === this._dashGuard) em.dashGuard = null;
    }
  }

  /**
   * 土专精「磐心」截停（T-082，Codex 战斗指导 12-21）：只拦冲向玩家的冲刺，每次冲刺一次；按上一帧 → 这一帧的路径查
   * （低帧率一步跨过圈也拦得住），在接触扣血之前处理。截停：停在半径边上、终止冲刺、短晕、向外击退，触发方向冒一小排地刺。
   * 多只同时到达分别截停，没有全局冷却；不叠岩甲；首领不拦；普通走路、飞行道具照常通过。
   */
  interceptDash(e, x0, y0) {
    const { player, combat } = this.ctx;
    if (e.boss || e.dashCut || !player.alive || combat.aloft(e)) return false;
    const R = this.mod('dashGuard', 110);
    const px = player.x, py = player.y;
    if (e.bX * (px - x0) + e.bY * (py - y0) <= 0) return false; // 背着玩家冲：不拦
    // 线段 (x0,y0)→(e.x,e.y) 到玩家的最近距离
    const sx = e.x - x0, sy = e.y - y0;
    const L2 = sx * sx + sy * sy;
    let t = L2 > 0 ? ((px - x0) * sx + (py - y0) * sy) / L2 : 1;
    t = Math.max(0, Math.min(1, t));
    const cx = x0 + sx * t, cy = y0 + sy * t;
    if ((cx - px) ** 2 + (cy - py) ** 2 > R * R) return false;
    // 停在进圈的那一点（起点已经在圈里就停在起点）
    let ex = x0, ey = y0;
    if ((x0 - px) ** 2 + (y0 - py) ** 2 > R * R && L2 > 0) {
      const fx = x0 - px, fy = y0 - py;
      const b = fx * sx + fy * sy, c = fx * fx + fy * fy - R * R;
      const disc = b * b - L2 * c;
      const k = disc > 0 ? Math.max(0, Math.min(1, (-b - Math.sqrt(disc)) / L2)) : t;
      ex = x0 + sx * k;
      ey = y0 + sy * k;
    }
    e.x = ex;
    e.y = ey;
    combat.enemies.behaviors.endDash(e, 'guard');
    e.dashCut = true;
    combat.status.stun(e, this.mod('dashGuardStun', 0.6));
    const d = Math.hypot(ex - px, ey - py) || 1;
    const kb = this.mod('dashGuardKb', 520) * (1 - (e.kbResist || 0)) * Math.min(1, e.ccMul ?? 1);
    e.kbX = ((ex - px) / d) * kb;
    e.kbY = ((ey - py) / d) * kb;
    // 只在触发方向冒一小排地刺（三根，沿冲刺来向排开）
    const ux = (ex - px) / d, uy = (ey - py) / d;
    for (let i = 0; i < 3; i++) this.spawnSpike(px + ux * (R * 0.72 + i * 16) - uy * (i - 1) * 14, py + uy * (R * 0.72 + i * 16) + ux * (i - 1) * 14, i * 0.03);
    combat.burst(ex, ey, this.mainColor, 6, 'ember', { speed: 160, life: 320, scale: 0.7 });
    this.dashStops = (this.dashStops || 0) + 1; // 测试 / 战报读取
    return true;
  }

  /**
   * 土专精「磐心」（ES-SPEC-01）：每次被撞（碰撞伤害结算之后）叠一层岩甲，最多 plateMax 层；
   * 每层让之后的碰撞伤害在原减伤基础上再 ×plateMul（满 3 层剩约 77.9%）；plateHold 秒没被撞后每 plateDecay 秒掉一层。
   * 只管碰撞，不挡远程弹。player.contactMul 由 enemy-manager 的接触伤害读取。
   * 表现：受击时六片岩甲显形（每层两片），约 1 秒淡出；第三层闭合时亮一道金光。
   */
  updatePlates(dt) {
    const { player, scene, combat } = this.ctx;
    if (!this.plates) {
      this.plates = Array.from({ length: PLATES }, () => scene.add.image(0, 0, 'boulder').setDepth(DEPTH.player + 1).setVisible(false));
      this.plateN = this.plateN || 0;
      this.plateIdle = 0;
      this.plateShow = 0;
      this.lastContact = player.taken ? player.taken.contact : 0;
    }
    const max = this.mod('plateMax', 3);
    const took = player.taken ? player.taken.contact : 0;
    if (took > this.lastContact + 1e-9) {
      this.plateIdle = 0;
      this.plateShow = 1;
      // 深化「重铸」（ES-GROW-01）：刚掉下去的层数，几秒内再挨一下一次补齐
      const back = this.plateWas > this.plateN && this.plateLostT <= this.mod('plateBack', 0) ? this.plateWas : 0;
      this.plateWas = 0;
      if (this.plateN < max) {
        this.plateN = Math.min(max, Math.max(this.plateN + 1, back));
        this.plateGained = (this.plateGained || 0) + 1; // 测试脚本读取
        if (this.plateN === max) combat.flash(player.x, player.y, 60, 0xffd166, 0.55, 160);
      }
    } else if (this.plateN > 0) {
      this.plateIdle += dt;
      const hold = this.mod('plateHold', 3);
      if (this.plateIdle >= hold + this.mod('plateDecay', 1)) {
        this.plateIdle = hold;
        this.plateWas = Math.max(this.plateWas || 0, this.plateN);
        this.plateLostT = 0;
        this.plateN--;
        this.plateShow = Math.max(this.plateShow, 0.6); // 甲层消退：短暂显形
      }
    }
    if (this.plateWas) this.plateLostT += dt;
    this.lastContact = took;
    player.contactMul = this.mod('plateMul', 0.92) ** this.plateN;
    this.plateShow = Math.max(0, this.plateShow - dt);
    const on = player.alive && this.plateShow > 0;
    const color = this.mainColor;
    for (let i = 0; i < PLATES; i++) {
      const p = this.plates[i];
      const vis = PLATE_SPRITES && on && i < this.plateN * 2;
      p.setVisible(vis);
      if (!vis) continue;
      const a = -Math.PI / 2 + (i - (PLATES - 1) / 2) * 0.75 + Math.PI; // 贴身短弧，让出角色正面
      p.setPosition(player.x + Math.cos(a) * 24, player.y + 4 + Math.sin(a) * 15).setRotation(a + Math.PI / 2)
        .setScale(0.42).setTint(color).setAlpha(Math.min(1, this.plateShow) * 0.85);
    }
  }

  // 冻土（冰土融合）：身边一圈冻土，范围内敌人持续减速
  updateFrostAura(dt) {
    const R0 = this.mod('frostAura', 0);
    if (R0 <= 0) return;
    const { player, grid, scene } = this.ctx;
    const R = R0 * this.area;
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
        const a = fxRand() * Math.PI * 2;
        const d = (0.25 + Math.sqrt(fxRand()) * 0.75) * R;
        k.ox = Math.cos(a) * d;
        k.oy = Math.sin(a) * d * 0.85;
        k.t = 0;
        k.life = 0.7 + fxRand() * 0.5;
        k.base = 0.35 + fxRand() * 0.3;
        k.setTint(fxRand() < 0.5 ? ELEMENTS.ice.color : 0x9fd6ff).setFlipX(fxRand() < 0.5).setAlpha(0.9);
      }
      if (fxRand() < 0.3) {
        const a = fxRand() * Math.PI * 2;
        const d = Math.sqrt(fxRand()) * R;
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
    this.newCast();
    this.quakeTag = {}; // 标记"这次震地已经击退过"（每次震地一个新对象，多个岩盾实例互不影响）
    const n = this.stats.waves;
    this.wave(0);
    const ridge = this.mod('ridgeSegs', 0) > 0; // 土攻：第三震换成岩脊
    for (let i = 1; i < n; i++) this.waves.push({ t: this.def.waveGap * i, i, ridge: ridge && i === 2 });
  }

  radiusOf(i) {
    const { player } = this.ctx;
    return this.stats.radius * this.area * this.mod('quakeRadiusMul', 1) * (1 + this.def.waveGrow * i);
  }

  // 第 i 段震地：范围伤害（土的特性：眩晕 + 强击退）+ 一圈岩刺
  wave(i) {
    const { player, grid, combat, scene } = this.ctx;
    if (!player.alive) return;
    const s = this.stats;
    const pal = this.palette;
    const r = this.radiusOf(i);
    const dmg = s.damage * player.stats.damageMul;
    const reach = this.radiusOf(1) + this.def.reachPad; // 贴身的怪被推开这么远 = 第二环外（满级 117 + 14）
    this.waveHits = (this.waveHits || 0);
    for (const e of grid.queryCircle(player.x, player.y, r, this._near)) {
      if (e.dead || e.high) continue; // 高飞的（ES-FOE-01）贴地震不到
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
      this.hit(e, dmg, player.x, player.y, kb, { rawKnock: true, stunMul: 0.25 + 0.75 * f, ground: true });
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
      const a = (k / n) * Math.PI * 2 + fxRand() * 0.25;
      const d = r * (0.72 + fxRand() * 0.2);
      this.spawnSpike(player.x + Math.cos(a) * d, player.y + Math.sin(a) * d * 0.8 + 14, k * 0.012);
    }
    if (this.fused === 'void' || this.fused === 'poison') scene.elementArt.trio.add({ acid: this.fused === 'poison', x: player.x, y: player.y, r, i });
    else combat.shockwave(player.x, player.y, r, this.mainColor);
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

  /**
   * 土攻（觉醒路线 earth.offense）：断层 → 地脊。
   * 一觉：前两震照旧（整圈，保留近身击退 / 打断），第三震锁定屏幕内敌人最密的方向（同分取最近威胁），
   *       从脚下沿这个方向依次抬起 ridgeSegs 段岩脊（每段间隔 ridgeGap 秒）；没有目标就照常震第三圈。
   * 二觉：岩脊末端隆起岩峰重击（单体也吃满）；已被岩脊打过的目标只补差额。
   * 每个目标每轮最多吃一次脊伤（按 e.serial 记）。控制照旧走韧性和击退阻力（hitReact）。
   * @module M03
   * @feature ES-EARTH-01.a
   * @owner Claude（主要开发者，直接推 main）
   * @status REVIEW
   * @contract 一次施放只选一次方向；每个目标每轮最多一次脊伤，末峰只补差额；没有目标时退回基础第三震
   * @depends M01/earth.offense, M04/hit
   * @verify tools/test/check-forms.mjs（earthOffense）
   * @evidence pending
   * @completed pending
   */
  ridge() {
    const { player, enemies, scene } = this.ctx;
    if (!player.alive) return;
    const view = scene.cameras.main.worldView;
    const list = enemies.list.filter((e) => !e.dead && view.contains(e.x, e.y));
    if (!list.length) {
      this.wave(2);
      return;
    }
    let best = 0;
    let bestN = -1;
    let bestNear = Infinity;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      let n = 0;
      let near = Infinity;
      for (const e of list) {
        let d = Math.atan2(e.y - player.y, e.x - player.x) - a;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        if (Math.abs(d) > 0.4) continue;
        n++;
        near = Math.min(near, Math.hypot(e.x - player.x, e.y - player.y));
      }
      if (n > bestN || (n === bestN && near < bestNear)) {
        bestN = n;
        bestNear = near;
        best = a;
      }
    }
    // 实验（第三轮对照，默认关）：expRidgeLock 时屏幕内有精英 / Boss 就朝最近的那只推，并把段距压缩到岩峰正好落在它身上
    let lockStep = null;
    if (this.mod('expRidgeLock', 0)) {
      let tgt = null;
      let td = Infinity;
      for (const e of list) {
        if (!(e.elite || e.boss)) continue;
        const d = Math.hypot(e.x - player.x, e.y - player.y);
        if (d < td) { td = d; tgt = e; }
      }
      if (tgt) {
        best = Math.atan2(tgt.y - player.y, tgt.x - player.x);
        const segsN = this.mod('ridgeSegs', 3);
        const base = this.mod('ridgeStep', 70) * this.area;
        lockStep = Math.max(base * 0.4, Math.min(base * 1.5, td / (segsN + 1.2)));
        this.ridgeLocks = (this.ridgeLocks || 0) + 1;
      }
    }
    this.ridgeCount = (this.ridgeCount || 0) + 1; // 测试脚本读取
    this.ridgeDir = best;
    this.ridgeHit = new Map(); // serial -> 这一轮已经吃到的脊伤
    const segs = this.mod('ridgeSegs', 3);
    const gap = this.mod('ridgeGap', 0.09);
    const o = { ox: player.x, oy: player.y, dir: best, step: lockStep };
    this.ridgeSeg({ ...o, seg: 0 });
    for (let s = 1; s < segs; s++) this.waves.push({ ...o, seg: s, t: gap * s });
    if (this.mod('ridgePeak', 0) > 0) this.waves.push({ ...o, seg: segs, peak: true, t: gap * segs + 0.05 });
  }

  ridgeSeg(w) {
    const { player, grid, combat, scene } = this.ctx;
    if (!player.alive) return;
    const area = this.area;
    const step = w.step || this.mod('ridgeStep', 70) * area;
    const cos = Math.cos(w.dir);
    const sin = Math.sin(w.dir);
    const dist = step * (w.seg + 1) + (w.peak ? step * 0.2 : 0);
    const x = w.ox + cos * dist;
    const y = w.oy + sin * dist;
    const R = (w.peak ? this.mod('ridgePeakR', 70) : this.mod('ridgeR', 55)) * area;
    const base = this.stats.damage * player.stats.damageMul;
    const dmg = base * (w.peak ? this.mod('ridgePeak', 4) : this.mod('ridgeMul', 1.6));
    const kb = this.mod('ridgeKnock', 170) * (w.peak ? 1.3 : 1);
    for (const e of grid.queryCircle(x, y, R, this._near)) {
      if (e.dead || e.high) continue;
      const prior = this.ridgeHit.get(e.serial) || 0;
      const amount = w.peak ? dmg - prior : (prior ? 0 : dmg);
      if (amount <= 0) continue;
      this.ridgeHit.set(e.serial, prior + amount);
      if (w.peak) this.peakHits = (this.peakHits || 0) + 1;
      else this.ridgeHits = (this.ridgeHits || 0) + 1;
      // 沿岩脊方向往前推
      const elite = e.elite || e.boss;
      this.hit(e, amount, e.x - cos * 30, e.y - sin * 30, kb, { rawKnock: true, stunMul: 0.6, ground: true });
      if (w.peak && elite && e.dead) this.peakEliteKills = (this.peakEliteKills || 0) + 1; // 图鉴形态印记：末峰击杀精英
    }
    // 外观（先做功能）：岩刺沿这一段冒出 + 冲击环；末峰更大、震屏
    const n = w.peak ? 7 : 4;
    for (let k = 0; k < n; k++) {
      const a = fxRand() * Math.PI * 2;
      const d = fxRand() * R * 0.7;
      this.spawnSpike(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8 + 10, k * 0.015);
    }
    combat.shockwave(x, y, R, this.mainColor);
    if (w.peak) scene.cameras.main.shake(120, 0.006);
  }

  formStats() {
    if (this.mod('dashGuard', 0) > 0) return `磐心截停 ${this.dashStops || 0} 次`;
    if (!(this.mod('ridgeSegs', 0) > 0)) return null;
    const s = `断层岩脊 ${this.ridgeCount || 0} 次，命中 ${this.ridgeHits || 0} 次`;
    return this.mod('ridgePeak', 0) > 0 ? `${s}，岩峰重击 ${this.peakHits || 0} 次` : s;
  }

  saveState() {
    return { pulseT: this.pulseT, plateN: this.plateN || undefined }; // plateN：专精「磐心」岩甲层数
  }

  loadState(st) {
    if (st && st.pulseT !== undefined) this.pulseT = st.pulseT;
    if (st && st.plateN) this.plateN = st.plateN;
  }

  spawnSpike(x, y, delay) {
    const k = this.spikes.obtain();
    if (!k) return;
    k.t = -delay;
    // 冻土：冰晶柱（shard 贴图，细高、带一点发光）；其它：岩刺
    const ice = this.fused === 'ice';
    k.setTexture(ice ? 'shard' : 'spike');
    k.base = (ice ? 0.7 + fxRand() * 0.5 : 0.75 + fxRand() * 0.35) * this.def.spikeScale;
    k.setPosition(x, y).setTint(ice ? (fxRand() < 0.5 ? ELEMENTS.ice.color : 0xd8f4ff) : this.mainColor)
      .setScale(k.base, 0.01).setAlpha(1).setFlipX(fxRand() < 0.5);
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
    if (this.ctx.enemies && this.ctx.enemies.dashGuard === this._dashGuard) this.ctx.enemies.dashGuard = null;
    this.waves.length = 0;
    for (const p of this.stones) {
      p.setVisible(false);
      p.glow.setVisible(false);
    }
    this.spikes.forEachActive((k) => this.spikes.release(k));
    this.crack.setVisible(false);
    if (this.plates) for (const p of this.plates) p.setVisible(false);
    if (this.iceSpikes) this.iceSpikes.releaseAll();
    if (this.array) {
      this.array.setVisible(false);
      this.array2.setVisible(false);
    }
  }
}
