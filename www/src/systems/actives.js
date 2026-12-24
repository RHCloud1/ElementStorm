// 主动专精（Codex 第四轮评审 docs/art/element-review-04.md ES-ACT-01）：风守「破阵风暴」、冰守「寒潮封界」。
// 配置在 config/specs.js ACTIVE_SPECS（首测值）。学会方式：普通专精入口里和该元素的自动专精二选一，每局最多一个。
// 这里管：冷却 / 持续计时（随 GameScene.step 走 → 暂停时自然冻结）、施放效果、使用统计、快照。
// HUD（scenes/HudScene.js）画按钮并调用 trigger()；首次学会的教学由 GameScene.openActiveTip 负责。
import { HEX } from '../config/palette.js';
import { DEPTH, GAME_WIDTH, GAME_HEIGHT } from '../config/game.js';
import { Sound } from './sound.js';
import { fxRand } from '../core/rng.js';

const ADD = Phaser.BlendModes.ADD;
const HURT_WINDOW = 3; // 统计「施放后 3 秒内受伤」

/**
 * @module M06
 * @feature ES-ACT-01
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 每局最多一个主动；按下即进入冷却，冷却中按无效（长按 / 连点不会重复施放）；计时只随游戏时间走（暂停冻结），续局保留剩余冷却和风暴剩余时间；
 *           破阵风暴：刮着的时候，圈里的怪每 act.every 秒推一次，直到出圈（负责人 12-24「应该能短时间内重复触发击退」，原来每次施放每只只推一次）；
 *           每次把击退初速设成同一个值、不叠加；移动时往两侧分流，精英 ×eliteMul，韧性越高每下推得越短，首领不推；
 *           寒潮封界：按下瞬间结算一次——全场已生成的普通怪冻 freeze 秒、精英 eliteFreeze 秒（绕过冻结条）、首领只减速，之后出生的不补冻
 * @depends M02/upgrades.specChoices（主动卡）, M07/HudScene 按钮, M08/run-save active 字段
 * @verify tools/test/check-active.mjs
 * @evidence pending
 * @completed pending
 */
export class ActiveSkills {
  constructor(gs) {
    this.gs = gs;
    this.cd = 0;          // 剩余冷却
    this.galeT = 0;       // 破阵风暴剩余时间
    this.galeAge = 0;     // 这次风暴刮了多久
    this.galeNext = new Map(); // 怪的 serial → 刮到第几秒可以再推它
    this.stats = { uses: 0, pushed: 0, frozen: 0, slowed: 0, hurtAfter: 0 };
    this.watch = [];      // 施放后受伤统计 { t, base }
    this.lastX = null;
    this.lastY = null;
    this.mvX = 0;
    this.mvY = 0;
  }

  // 当前的主动专精配置（没有返回 null）
  get cfg() {
    for (const inst of this.gs.weapons.owned.values()) {
      if (inst.spec && inst.spec.active) return inst.spec;
      if (inst.activeCfg) return inst.activeCfg; // D25：起始技能觉醒给的主动
    }
    return null;
  }

  get ready() {
    return !!this.cfg && this.cd <= 0 && this.gs.player.alive && !this.gs.run.over;
  }

  // HUD 按钮：按下即施放并进入冷却；冷却中 / 没有主动返回 false
  trigger() {
    const c = this.cfg;
    if (!c || !this.ready) return false;
    this.cd = c.act.cd;
    this.stats.uses++;
    this.watch.push({ t: HURT_WINDOW, base: this.hurtTotal() });
    if (c.active === 'gale') this.startGale(c);
    else if (c.active === 'frost') this.castFrost(c);
    return true;
  }

  hurtTotal() {
    const t = this.gs.player.taken;
    return t ? t.contact + t.shot + t.skill + t.other : 0;
  }

  update(dt) {
    const p = this.gs.player;
    // 移动方向（按位置变化算，平滑一点）：破阵风暴移动时往两侧分流
    if (this.lastX !== null && dt > 0) {
      const k = Math.min(1, dt * 12);
      this.mvX += ((p.x - this.lastX) / dt - this.mvX) * k;
      this.mvY += ((p.y - this.lastY) / dt - this.mvY) * k;
    }
    this.lastX = p.x;
    this.lastY = p.y;
    if (this.cd > 0) this.cd = Math.max(0, this.cd - dt);
    if (this.galeT > 0) this.updateGale(dt);
    for (let i = this.watch.length - 1; i >= 0; i--) {
      const w = this.watch[i];
      w.t -= dt;
      if (w.t > 0) continue;
      if (this.hurtTotal() > w.base + 1e-6) this.stats.hurtAfter++;
      this.watch.splice(i, 1);
    }
  }

  // ---- 风守 · 破阵风暴 ----
  startGale(c) {
    this.galeT = c.act.dur;
    this.galeAge = 0;
    this.galeNext.clear();
    Sound.play('whoosh');
    const scene = this.gs;
    if (!this.leaves) {
      this.leaves = scene.combat.emitter('spark', HEX.wind, { speed: 140, life: 380, scale: 0.7 });
    }
  }

  updateGale(dt) {
    const gs = this.gs;
    const c = this.cfg;
    const p = gs.player;
    if (!c || c.active !== 'gale' || !p.alive) {
      this.endGale();
      return;
    }
    this.galeT = Math.max(0, this.galeT - dt);
    this.galeAge += dt;
    const a = c.act;
    const R = a.radius * p.stats.areaMul;
    const sp = Math.hypot(this.mvX, this.mvY);
    const moving = sp > 40;
    const fx = moving ? this.mvX / sp : 0;
    const fy = moving ? this.mvY / sp : 0;
    for (const e of gs.enemies.grid.queryCircle(p.x, p.y, R, this._near || (this._near = []))) {
      if (e.dead || e.boss || this.galeAge < (this.galeNext.get(e.serial) || 0)) continue;
      this.galeNext.set(e.serial, this.galeAge + a.every);
      if (gs.enemies.behaviors && gs.enemies.behaviors.endDash(e, 'gale')) this.stats.dashCut = (this.stats.dashCut || 0) + 1; // T-082：主动风终止冲刺，再按移动方向推开
      let dx = e.x - p.x;
      let dy = e.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      dx /= d;
      dy /= d;
      let vx;
      let vy;
      if (moving) {
        // 往移动方向的两侧分开：取和移动方向垂直、朝敌人那一侧的方向
        let nx = -fy;
        let ny = fx;
        if (nx * dx + ny * dy < 0) { nx = -nx; ny = -ny; }
        vx = nx * a.side;
        vy = ny * a.side;
      } else {
        vx = dx * a.push;
        vy = dy * a.push;
      }
      const m = e.elite ? a.eliteMul : e.ccMul; // 精英的单独给，普通怪 × 韧性
      e.kbX = vx * m;
      e.kbY = vy * m;
      e.harmlessT = Math.max(e.harmlessT || 0, 0.2); // 这一下推开的怪本帧不撞人
      this.stats.pushed++;
    }
    // ES-VFX-23 · 旋风丝带由 ElementArt 按 galeT 绘制。
    for (let i = 0; i < 3; i++) {
      const ang = fxRand() * Math.PI * 2;
      this.leaves.emitParticleAt(p.x + Math.cos(ang) * R * 0.9, p.y + Math.sin(ang) * R * 0.9, 1);
    }
    if (this.galeT <= 0) this.endGale();
  }

  endGale() {
    this.galeT = 0;
  }

  // ---- 冰守 · 寒潮封界 ----
  castFrost(c) {
    const gs = this.gs;
    const a = c.act;
    const status = gs.combat.status;
    const view = gs.cameras.main.worldView;
    for (const e of gs.enemies.list) {
      if (e.dead) continue;
      if (e.boss) {
        e.fieldSlow = Math.max(e.fieldSlow || 0, a.bossSlow);
        e.fieldSlowT = Math.max(e.fieldSlowT || 0, a.bossSlowT);
        this.stats.slowed++;
        continue;
      }
      const time = e.elite ? a.eliteFreeze : a.freeze * e.ccMul; // 精英的时长单独给，普通怪 × 韧性
      if (gs.enemies.behaviors && gs.enemies.behaviors.endDash(e, 'frost')) this.stats.dashCut = (this.stats.dashCut || 0) + 1; // T-082：主动冰立即终止冲刺并冻结
      // T-082：施放后 passT 秒内可以穿过这次冻住的怪、不吃它们的接触伤害（冻结提前被打碎也一样）；其他怪 / 子弹照常
      e.harmlessT = Math.max(e.harmlessT || 0, a.passT ?? 0.8);
      if (view.contains(e.x, e.y)) status.applyFreeze(e, time, true); // 屏内：带冻结特效；force = 绕过再冻间隔
      else { // 屏外：只设状态，不放特效
        e.frozen = Math.max(e.frozen || 0, time);
        e.chill = 0;
        e.chillTime = 0;
        gs.enemies.refreshTint(e);
      }
      this.stats.frozen++;
    }
    Sound.play('icequake');
    // 表现：一层寒雾从左往右快速扫过屏幕（不整屏白闪）
    if (!this.sweep) this.sweep = gs.add.image(0, 0, 'glow').setScrollFactor(0).setDepth(DEPTH.effect + 5).setBlendMode(ADD).setVisible(false);
    const s = this.sweep;
    s.setVisible(true).setTint(HEX.ice).setAlpha(0.35).setScale(4, GAME_HEIGHT / 100).setPosition(-200, GAME_HEIGHT / 2);
    gs.tweens.add({ targets: s, x: GAME_WIDTH + 200, duration: 380, ease: 'Sine.easeInOut', onComplete: () => s.setVisible(false) });
  }

  formStats() {
    const c = this.cfg;
    if (!c) return null;
    const s = this.stats;
    const what = c.active === 'gale' ? `推开 ${s.pushed} 次` : `冻住 ${s.frozen} 只、首领减速 ${s.slowed} 次`;
    return `${c.name} 施放 ${s.uses} 次，${what}，施放后 3 秒内受伤 ${s.hurtAfter} 次`;
  }

  saveState() {
    if (!this.cfg) return undefined;
    return { cd: this.cd, galeT: this.galeT, uses: this.stats.uses };
  }

  loadState(st) {
    if (!st) return;
    this.cd = Math.max(0, st.cd || 0);
    this.stats.uses = st.uses || 0;
    if (st.galeT > 0 && this.cfg && this.cfg.active === 'gale') {
      this.startGale(this.cfg);
      this.galeT = st.galeT;
    }
  }
}
