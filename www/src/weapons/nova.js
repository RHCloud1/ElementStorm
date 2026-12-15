// 水 · 潮汐环：周期性以自身为中心扩散水波，扫过的敌人受到伤害、被向外推开并潮湿（范围）。
// 外观：水波环贴图(wave) ADD 叠加，扩散时边缘甩出水珠；融合后换成融合元素色。
// 沸腾潮汐（水火，mod boilFx；用户：火直接没了）：水环内侧再叠一圈火环（火色、稍小、稍慢），环上不断冒火苗和白色蒸汽。
import { Pool } from '../core/pool.js';
import { DEPTH } from '../config/game.js';
import { WeaponBase } from './weapon-base.js';
import { ELEMENTS } from '../config/elements.js';
import { fxRand } from '../core/rng.js';

const ADD = Phaser.BlendModes.ADD;
const WAVE_TEX_RADIUS = 118; // wave 贴图里亮边的半径（256 贴图）
const DROPS_PER_FRAME = 3;

export class Nova extends WeaponBase {
  constructor(ctx) {
    super(ctx, 'nova');
    this.timer = 0.6;
    this.queue = 0;      // 本轮还要发出的水波数
    this.gapTimer = 0;
    this.nextId = 1;
    const scene = ctx.scene;
    this.pool = new Pool(() => {
      const w = scene.add.image(0, 0, 'wave').setDepth(DEPTH.effect - 1).setBlendMode(ADD);
      w.fire = scene.add.image(0, 0, 'wave').setDepth(DEPTH.effect - 2).setBlendMode(ADD).setVisible(false); // 沸腾潮汐的火环
      return w;
    }, 8);
    this._near = [];
  }

  update(dt) {
    const { player } = this.ctx;
    if (player.alive) {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.timer = this.stats.cooldown * player.stats.cooldownMul;
        this.queue = this.stats.waves + player.stats.projectileBonus + this.mod('wavesAdd', 0);
        this.gapTimer = 0;
        this.castFirst = true; // 水攻：每轮第一道照常整圈
      }
      if (this.queue > 0) {
        this.gapTimer -= dt;
        if (this.gapTimer <= 0) {
          this.emit();
          this.queue--;
          this.gapTimer = this.def.waveGap;
          // 水专精「叠浪」（ES-SPEC-01）：这一轮最后一道波发出后 echoDelay 秒追加一道近浪（近浪本身不再触发补浪）
          if (this.queue === 0 && this.mod('echoDelay', 0) > 0) this.echoT = this.mod('echoDelay', 0.45);
        }
      }
      if (this.echoT > 0) {
        this.echoT -= dt;
        if (this.echoT <= 0) this.emit(true);
      }
    }
    this.updateWaves(dt);
  }

  emit(echo = false) {
    const w = this.pool.obtain();
    if (!w) return;
    const { player } = this.ctx;
    const s = this.stats;
    w.id = this.nextId++;
    w.t = 0;
    w.maxR = s.radius * player.stats.areaMul * this.mod('radiusMul', 1);
    w.dmg = s.damage * player.stats.damageMul;
    w.kb = s.knockback * this.mod('knockMul', 1);
    w.drops = this.ctx.combat.emitter('ember', this.palette.accent, { speed: 90, life: 360, scale: 0.6 });
    w.echo = echo;
    if (echo) { // 近浪：更紧、更亮，半径 / 伤害打折，击退不减
      w.maxR *= this.mod('echoRadius', 0.65);
      w.dmg *= this.mod('echoMul', 0.5);
      this.echoes = (this.echoes || 0) + 1; // 测试脚本读取
    }
    // 水攻（聚流）：除了每轮第一道，水波收成扇形，冲向潮湿敌人最多的方向，更远更痛
    w.cone = null;
    if (this.mod('surgeHalf', 0) > 0 && !this.castFirst && !echo) {
      w.cone = { a: this.surgeDir(w.maxR * this.mod('surgeRange', 1.35)), half: this.mod('surgeHalf', 0.6) };
      w.maxR *= this.mod('surgeRange', 1.35);
      w.dmg *= this.mod('surgeMul', 1.6);
      this.surges = (this.surges || 0) + 1;
    }
    this.castFirst = false;
    w.setPosition(player.x, player.y).setScale(0.05).setAlpha(1).setTint(echo ? this.palette.core : this.palette.color);
    if (this.mod('boilFx', false)) {
      const { combat } = this.ctx;
      if (!this.flames) {
        this.flames = combat.emitter('ember', ELEMENTS.fire.color, { speed: 40, life: 520, scale: 1.0, gravityY: -220 });
        this.flameCores = combat.emitter('ember', ELEMENTS.fire.core, { speed: 30, life: 320, scale: 0.6, gravityY: -240 });
        this.steam = combat.emitter('glow', 0x6f7c88, { speed: 30, life: 700, scale: 0.3, gravityY: -70 }); // 蒸汽（ADD 叠加，用偏暗的灰才不会太亮）
      }
      w.fire.setVisible(true).setTint(ELEMENTS.fire.color).setScale(0.05).setAlpha(1);
    }
  }

  updateWaves(dt) {
    const { player, grid } = this.ctx;
    const near = this._near;
    const T = this.def.expandTime;
    if (this.surgeG) this.surgeG.clear();
    this.pool.forEachActive((w) => {
      w.t += dt;
      const k = Math.min(1, w.t / T);
      const ease = 1 - (1 - k) * (1 - k); // 先快后慢
      const r = w.maxR * ease;
      const px = player.x;
      const py = player.y;
      w.setPosition(px, py).setScale(r / WAVE_TEX_RADIUS).setAlpha(w.cone ? 0 : k < 0.6 ? 0.95 : 0.95 * (1 - (k - 0.6) / 0.4));
      if (w.cone) this.drawSurge(w, px, py, r, k);

      // 边缘甩水珠
      for (let i = 0; i < DROPS_PER_FRAME; i++) {
        const a = fxRand() * Math.PI * 2;
        w.drops.emitParticleAt(px + Math.cos(a) * r, py + Math.sin(a) * r, 1);
      }
      // 沸腾潮汐：内侧火环 + 火苗 + 蒸汽
      if (w.fire.visible) {
        const rf = r * 0.86;
        w.fire.setPosition(px, py).setScale(rf / WAVE_TEX_RADIUS).setAlpha((k < 0.5 ? 1 : 1 - (k - 0.5) / 0.5) * 0.95);
        for (let i = 0; i < 4; i++) {
          const a = fxRand() * Math.PI * 2;
          const rr = rf * (0.9 + fxRand() * 0.15);
          const roll = fxRand();
          const em = roll < 0.5 ? this.flames : roll < 0.75 ? this.flameCores : this.steam;
          em.emitParticleAt(px + Math.cos(a) * rr, py + Math.sin(a) * rr, 1);
        }
      }

      // 冲击波扫到的敌人（每道波对每个敌人只命中一次）
      grid.queryCircle(px, py, r, near);
      for (const e of near) {
        if (e.dead || e.novaHit === w.id) continue;
        if (w.cone) {
          let d = Math.atan2(e.y - py, e.x - px) - w.cone.a;
          while (d > Math.PI) d -= Math.PI * 2;
          while (d < -Math.PI) d += Math.PI * 2;
          if (Math.abs(d) > w.cone.half + Math.atan2(e.radius, Math.max(r, 1))) continue;
        }
        e.novaHit = w.id;
        this.hit(e, w.dmg, px, py, w.kb);
        // 深渊潮汐（暗水）：被冲到的敌人陷入深渊减速
        const ns = this.mod('novaSlow', 0);
        if (ns > 0 && !e.dead) {
          e.fieldSlow = Math.max(e.fieldSlow, ns);
          e.fieldSlowT = Math.max(e.fieldSlowT, this.mod('novaSlowTime', 2));
        }
      }

      if (k >= 1) {
        if (w.cone && this.mod('crestBurst', 0) > 0) this.crest(w, px, py);
        w.fire.setVisible(false);
        this.pool.release(w);
      }
    });
  }

  /**
   * 水攻（觉醒路线 water.offense）：聚流 → 破浪（设计指导 §2，框架版，正式版暂不发卡）。
   * 每轮第一道水波照常整圈（保留首波挂湿）；之后的水波收成扇形（半角 surgeHalf），朝潮湿敌人最多的方向（没有潮湿的就朝最密），
   * 射程 × surgeRange、伤害 × surgeMul。二觉：扇形水波到头时在波峰三处炸开水压爆裂（crestBurst × 基础伤害）。
   * 代价：背面只有第一道水波覆盖。外观是占位（扇形描边），演出交给 M06。
   * @module M03
   * @feature ES-WATER-01.a
   * @owner Claude（主要开发者，直接推 main）
   * @status IN_PROGRESS
   * @contract 首波一定整圈；扇形波只打扇形里的敌人、每道波每个敌人一次；波峰爆裂每道波最多一次
   * @depends M01/water.offense, M04/hit
   * @verify tools/test/check-frame.mjs（water）
   * @evidence pending
   * @completed pending
   */
  surgeDir(R) {
    const { player, grid } = this.ctx;
    const near = grid.queryCircle(player.x, player.y, R, this._near2 || (this._near2 = []));
    let best = Math.atan2(player.facingY || 0, player.facingX || 1);
    let bestN = 0;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      let n = 0;
      for (const e of near) {
        if (e.dead) continue;
        let d = Math.atan2(e.y - player.y, e.x - player.x) - a;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        if (Math.abs(d) <= 0.5) n += e.wet > 0 ? 3 : 1;
      }
      if (n > bestN) { bestN = n; best = a; }
    }
    return best;
  }

  drawSurge(w, px, py, r, k) {
    if (!this.surgeG) this.surgeG = this.ctx.scene.add.graphics().setDepth(DEPTH.effect - 1).setBlendMode(ADD);
    const g = this.surgeG;
    g.lineStyle(8, this.palette.color, 0.85 * (1 - k * 0.6));
    g.beginPath();
    g.arc(px, py, r, w.cone.a - w.cone.half, w.cone.a + w.cone.half);
    g.strokePath();
  }

  // 破浪：扇形水波到头，在波峰三处炸开
  crest(w, px, py) {
    const { grid, combat, player } = this.ctx;
    const R = this.mod('crestR', 60) * player.stats.areaMul;
    const dmg = this.stats.damage * player.stats.damageMul * this.mod('crestBurst', 2.5);
    const done = new Set();
    for (const off of [-0.6, 0, 0.6]) {
      const a = w.cone.a + off * w.cone.half;
      const x = px + Math.cos(a) * w.maxR;
      const y = py + Math.sin(a) * w.maxR;
      combat.flash(x, y, R * 2.2, this.palette.core, 0.7, 220);
      combat.shockwave(x, y, R, this.palette.color);
      for (const e of grid.queryCircle(x, y, R, this._near)) {
        if (e.dead || done.has(e.serial)) continue;
        done.add(e.serial);
        this.hit(e, dmg, x, y, 120);
      }
    }
    this.crests = (this.crests || 0) + 1;
  }

  formStats() {
    if (!(this.mod('surgeHalf', 0) > 0)) return null;
    return `聚流扇形水波 ${this.surges || 0} 道${this.mod('crestBurst', 0) > 0 ? `，波峰爆裂 ${this.crests || 0} 次` : ''}`;
  }

  // 被融合消耗时清理画面上的残留对象
  destroy() {
    if (this.surgeG) this.surgeG.clear();
    this.pool.forEachActive((w) => w.fire.setVisible(false));
    this.pool.releaseAll();
  }
}
