// 主动专精（Codex 第四轮评审 docs/art/element-review-04.md ES-ACT-01）：风守「破阵风暴」、冰守「寒潮封界」。
// 配置在 config/specs.js ACTIVE_SPECS（首测值）。学会方式：普通专精入口里和该元素的自动专精二选一，每局最多一个。
// 这里管：冷却 / 持续计时（随 GameScene.step 走 → 暂停时自然冻结）、施放效果、使用统计、快照。
// HUD（scenes/HudScene.js）画按钮并调用 trigger()；首次学会的教学由 GameScene.openActiveTip 负责。
// 新规则（ES-MAIN-01，12-24）：主角元素开局就有一个按钮（config/actives.js，效果在 systems/main-actives.js），不用学；
// 上面的「主动专精」只在 12-24 以前开的局里还有。
import { HEX } from '../config/palette.js';
import { DEPTH, GAME_WIDTH, GAME_HEIGHT } from '../config/game.js';
import { Sound } from './sound.js';
import { fxRand } from '../core/rng.js';
import { MAIN_ACTIVES, ACTIVE_POWER } from '../config/actives.js';
import { RELICS } from '../config/relics.js';
import { num } from '../core/num.js';
import { TRAITS } from '../config/elements.js';
import { WeaponBase } from '../weapons/weapon-base.js';
import { EFFECTS, DRAW_DEPTH } from './main-actives.js';
import { Settings } from './settings.js';
import { WEAPONS } from '../config/weapons.js';
import { elementOfSkill } from '../config/fusions.js';
import { Runes } from './runes.js';
import { Regalia } from './regalia.js';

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
    this.main = null;     // 主角按钮的配置（新规则；没有 = 老规则或没带主角技能）
    this.fx = null;       // 正在放的：{ def, s }
    this.count = 0;       // 按钮碰到过多少只（结算页）
    this.buf = [];
    this.buf2 = [];
    gs.player.actGuard = (amount, kind) => {
      const f = this.fx;
      return f && f.def.guard ? f.def.guard(this, f.s, amount, kind) : amount;
    };
  }

  /**
   * 主角按钮（ES-MAIN-01，负责人 12-24）：开局就有、跟着主角技能变强；主角技能觉醒、融合以后照样能用。
   * @module M06
   * @feature ES-MAIN-01.a
   * @owner Claude（主要开发者，直接推 main）
   * @status REVIEW
   * @contract 每局最多一个按钮；威力只看主角技能的等级和有没有觉醒 / 融合；放到一半读档不续（冷却照算）；老规则的局不受影响
   * @depends M01/config.actives, M06/main-actives, M03/WeaponManager.mainInst, M08/run-save
   * @verify tools/test/check-main-actives.mjs
   * @evidence pending
   * @completed pending
   */
  setMain(skillId) {
    this.fx = null;
    this.galeT = 0;
    this.src = null;
    this.main = (skillId && MAIN_ACTIVES[skillId]) || null;
  }

  get act() { return this.main.act; }
  get q() { return Settings.fxMul; }

  // 主角技能现在几级、长成了没有（觉醒 / 融合 / 被融合用掉后留在场上的）
  /**
   * 这个元素的刻印在不在（T-127）：带着的核心上有，或者训练场里借来试的
   * @module M06
   * @feature ES-SEAL-02
   * @owner Claude（设计 Codex 第 12 章）
   * @status REVIEW
   * @contract 只在按钮是这个元素的时候问；引雷针的中继、踏霜撞碎、归寂提前坍缩都不多给一个按钮，也不额外刷新冷却
   * @depends config/seals.js, M08/Runes.sealed, M06/main-actives, M03/chain
   * @verify tools/test/check-seals.mjs
   * @evidence pending
   * @completed pending
   */
  sealed(el) { return Runes.sealed(el) || !!(this.gs.training && this.gs.training.seals.has(el)); }

  // 引雷针：天雷麻住的怪记成中继（serial → 到几秒）
  mark(e, time) { (this.rods || (this.rods = new Map())).set(e.serial, this.clock + time); }
  isRod(e) { return !!this.rods && (this.rods.get(e.serial) || 0) > this.clock; }
  // 正开着的按钮能不能再按一次（归寂），HUD 用
  get again() { const f = this.fx; return !!(f && f.def.again && f.def.can(this, f.s)); }

  growth() {
    const w = this.gs.weapons, m = w.mainInst || w.owned.get(this.main.skill); // 后一个：训练场里没有「主角技能」，看身上有没有这个技能
    if (m) return { lv: m.level, grown: !!(m.spec || m.fusion || m === w.kept) };
    return { lv: 5, grown: false }; // 训练场：只带按钮、没带主角技能
  }

  power() {
    const g = this.growth();
    return ACTIVE_POWER.lv[Math.min(5, Math.max(1, g.lv)) - 1] * (g.grown ? ACTIVE_POWER.grown : 1);
  }

  // 按钮的伤害算在这个技能头上：主角元素、主角等级，不带融合 / 觉醒的加成（那份在 power 里）
  source() {
    if (!this.src) {
      this.src = new WeaponBase(this.gs.weapons.ctx, this.main.skill);
      this.src.actName = `主动 · ${this.main.short}`;
    }
    this.src.level = Math.min(5, this.growth().lv);
    return this.src;
  }

  hit(e, base, fromX, fromY, knock, extra) {
    this.source().hit(e, base * this.power() * this.gs.player.stats.damageMul, fromX, fromY, knock, extra);
  }

  poisonTrait() { return { time: TRAITS.poison.time, maxStacks: TRAITS.poison.maxStacks }; }

  startMain() {
    const def = EFFECTS[this.main.active], s = { t: 0 };
    this.fx = { def, s };
    this.source();
    if (def.start(this, s) === false) { this.fx = null; return false; }
    return true;
  }

  // 画正在放的按钮（ElementArt.update 里调）
  draw(ports) {
    if (this.q <= 0) return;
    for (const A of [this.ghost, this]) if (A && A.fx && A.fx.def.draw) A.fx.def.draw(ports.pen.begin(DRAW_DEPTH), A, A.fx.s, ports);
  }

  // 当前的主动专精配置（没有返回 null）
  get cfg() {
    if (this.main) return this.main;
    for (const inst of this.gs.weapons.owned.values()) {
      if (inst.spec && inst.spec.active) return inst.spec;
      if (inst.activeCfg) return inst.activeCfg; // D25：起始技能觉醒给的主动
    }
    return null;
  }

  // 按一次要转多久：主角按钮吃元素核心的「按钮冷却」（ES-RUNE-01）
  get cdMax() {
    const c = this.cfg;
    if (!c || !this.main) return c ? c.act.cd : 0;
    const el = this.gs.run.regalia; // 带着圣器（ES-REGALIA-01）：核心的「按钮冷却」跟着圣器那一系；起手和圣器同系再短一点
    return c.act.cd * Runes.main(el || elementOfSkill(WEAPONS[this.gs.mainWeapon])) * Regalia.cd(el, this.gs.mainWeapon);
  }

  get ready() {
    return !!this.cfg && this.cd <= 0 && this.gs.player.alive && !this.gs.run.over;
  }

  // 血契（ES-RELIC-02）：冷却时付生命再放一次。按钮还开着、生命不够、刚按过都不行
  get canPay() {
    const { relics, player: p, run } = this.gs, d = RELICS.blood;
    return !!relics && relics.has('blood') && !!this.main && this.cd > 0 && !this.fx && !(this.galeT > 0) && p.alive && !run.over
      && p.hp > p.stats.maxHp * d.floor && this.clock - (this.usedAt ?? -9) >= d.lock;
  }

  pay() {
    if (!this.canPay) return false;
    const p = this.gs.player, n = p.stats.maxHp * RELICS.blood.cost, cd = this.cd;
    this.cd = 0;
    if (!this.trigger()) { this.cd = cd; return false; }
    p.hp -= n;
    this.gs.combat.showHurt(p.x, p.y - 44, num(n));
    this.gs.relics.stats.blood.triggers++;
    return true;
  }

  // 残响（ES-RELIC-02）：借一份自己的影子重放一次，配置打三折（config/relics.js echo.cut）。影子不带刻印、不护身，也不会再引出残响
  startEcho() {
    const c = this.main, d = RELICS.echo;
    if (!c || !this.gs.player.alive) return;
    const act = { ...c.act };
    for (const k of d.cut[c.active] || ['damage']) act[k] *= d.power;
    const B = Object.create(this), src = new WeaponBase(this.gs.weapons.ctx, c.skill);
    src.actName = `遗物 · ${d.name}`;
    Object.assign(B, { main: { ...c, act }, sealed: () => false, src, fx: null, count: 0, galeT: 0, galeNext: new Map() });
    if (!B.startMain()) return;
    this.ghost = B;
    this.gs.relics.stats.echo.triggers++;
  }

  runEcho(dt) {
    if (this.echoT > 0 && (this.echoT -= dt) <= 0) this.startEcho();
    const B = this.ghost;
    if (!B) return;
    if (!this.gs.player.alive) { this.ghost = null; return; }
    if (B.galeT > 0) B.updateGale(dt);
    B.fx.s.t += dt;
    if (B.fx.def.run(B, B.fx.s, dt)) this.ghost = null;
  }

  // HUD 按钮：按下即施放并进入冷却；冷却中 / 没有主动返回 false
  trigger() {
    if (this.again) { this.fx.def.again(this, this.fx.s); this.stats.again = (this.stats.again || 0) + 1; return true; } // 归寂：再按一次
    const c = this.cfg;
    if (!c || !this.ready) return this.pay();
    if (this.main && !this.startMain()) return false;
    this.cd = this.cdMax;
    this.usedAt = this.clock;
    if (this.main && this.gs.relics && this.gs.relics.has('echo')) this.echoT = RELICS.echo.wait;
    this.stats.uses++;
    this.watch.push({ t: HURT_WINDOW, base: this.hurtTotal() });
    if (this.main) return true;
    if (c.active === 'gale') this.startGale(c);
    else if (c.active === 'frost') this.castFrost(c);
    return true;
  }

  hurtTotal() {
    const t = this.gs.player.taken;
    return t ? t.contact + t.shot + t.skill + t.other : 0;
  }

  clock = 0; // 自己的秒表（中继到期用）
  update(dt) {
    this.clock += dt;
    if (this.rods && this.rods.size > 60) for (const [k, t] of this.rods) if (t <= this.clock) this.rods.delete(k);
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
    if (this.fx) {
      const f = this.fx;
      if (!p.alive) this.fx = null;
      else {
        f.s.t += dt;
        if (f.def.run(this, f.s, dt)) this.fx = null;
      }
    }
    if (this.echoT > 0 || this.ghost) this.runEcho(dt);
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
      if (this.fx && this.fx.def.pushed) this.fx.def.pushed(this, this.fx.s, e);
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

  // ---- 冰守 · 寒潮封界 ---- 返回这次冻住的怪
  castFrost(c) {
    const got = [];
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
      got.push(e);
    }
    Sound.play('icequake');
    // 表现：一层寒雾从左往右快速扫过屏幕（不整屏白闪）
    if (!this.sweep) this.sweep = gs.add.image(0, 0, 'glow').setScrollFactor(0).setDepth(DEPTH.effect + 5).setBlendMode(ADD).setVisible(false);
    const s = this.sweep;
    s.setVisible(true).setTint(HEX.ice).setAlpha(0.35).setScale(4, GAME_HEIGHT / 100).setPosition(-200, GAME_HEIGHT / 2);
    gs.tweens.add({ targets: s, x: GAME_WIDTH + 200, duration: 380, ease: 'Sine.easeInOut', onComplete: () => s.setVisible(false) });
    return got;
  }

  formStats() {
    const c = this.cfg;
    if (!c) return null;
    const s = this.stats;
    if (this.main) return s.uses ? `主动 · ${c.name} 按了 ${s.uses} 次，碰到 ${this.count} 只怪` : `主动 · ${c.name} 这局一次都没按`;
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
    if (st.galeT > 0 && !this.main && this.cfg && this.cfg.active === 'gale') {
      this.startGale(this.cfg);
      this.galeT = st.galeT;
    }
  }
}
