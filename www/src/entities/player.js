// 玩家：精灵 + 属性 + 受伤/无敌/回血。
// 属性 = 基础属性(PLAYER_BASE) 经过若干修正函数后的结果，见 recalc()。
import { PLAYER_BASE, DEPTH, ATMOSPHERE } from '../config/game.js';
import { Sound } from '../systems/sound.js';
import { HEX } from '../config/palette.js';
import { LIGHT } from '../config/elements.js';
import { num } from '../core/num.js';
import { artFor, PLAYER_CORE_OFFSET } from '../config/world-art.js';

const ADD = Phaser.BlendModes.ADD;
// 胸口核心相对精灵中心的位置（T-034 新图落在菱形扣上：+14；旧图 +8）
let CORE_OFFSET_Y = 8;
const SHADOW_OFFSET_Y = 34;

export class Player {
  constructor(scene, x, y) {
    this.scene = scene;
    // 周围柔光（照亮地面）→ 阴影 → 本体 → 胸口元素核心
    this.light = scene.add.image(x, y, 'light').setDepth(DEPTH.light).setBlendMode(ADD)
      .setScale((ATMOSPHERE.lightRadius * 2) / 256).setAlpha(ATMOSPHERE.lightAlpha);
    this.shadow = scene.add.image(x, y + SHADOW_OFFSET_Y, 'shadow').setDepth(DEPTH.shadow).setAlpha(0.9);
    // T-034：新主角贴图（Codex world-01，显示高 86，贴图 2 倍分辨率）；没加载到就用旧图
    const art = artFor(scene, 'player', 'player');
    this.sprite = scene.add.image(x, y, art.key).setDepth(DEPTH.player).setScale(art.scale);
    CORE_OFFSET_Y = art.art ? PLAYER_CORE_OFFSET : 8;
    this.core = scene.add.image(x, y + CORE_OFFSET_Y, 'player_core').setDepth(DEPTH.player + 1).setBlendMode(ADD);
    this.setPalette(LIGHT);
    this.time = 0;
    this.stats = { ...PLAYER_BASE };
    this.hp = this.stats.maxHp;
    this.invuln = 0;
    this.hurtLog = []; // 最近挨的几下 { t, n, kind, from }（结算说明用）
    this.contactDR = 0;  // 碰撞（接触）伤害减免比例，由 土 · 岩盾 设置（0～1）
    this.ward = null;    // 元素护体 { dr, regen }（ES-WARD-01，systems/ward.js）：站着不动、身上元素多时少受伤、慢慢回血
    this.alive = true;
    this.radius = PLAYER_BASE.radius;
    this.runX = 0;      // 最近半秒多往哪边跑（长度 0~1，站着或来回转接近 0）：刷怪避开这一边（systems/spawner.js）
    this.runY = 0;
    this.facingX = 1;   // 最近一次移动方向（风刃等技能会用）
    this.facingY = 0;
  }

  get x() { return this.sprite.x; }
  get y() { return this.sprite.y; }

  // 胸口核心与柔光的颜色（P4 按所选角色的起始元素设置）。pal: { color, core }
  setPalette(pal) {
    this.core.setTint(pal.color);
    this.light.setTint(pal.core);
  }

  syncVisuals() {
    const { x, y } = this.sprite;
    this.light.setPosition(x, y);
    this.shadow.setPosition(x, y + SHADOW_OFFSET_Y);
    const pulse = 1 + Math.sin(this.time * 4) * 0.12;
    this.core.setPosition(x, y + CORE_OFFSET_Y).setScale(pulse);
  }

  // modifiers：[(stats) => void, ...]，按顺序修改属性
  recalc(modifiers) {
    const oldMax = this.stats.maxHp;
    const s = { ...PLAYER_BASE };
    for (const fn of modifiers) fn(s);
    this.stats = s;
    if (s.maxHp > oldMax) this.hp += s.maxHp - oldMax; // 加上限时顺便补上差值
    this.hp = Math.min(this.hp, s.maxHp);
  }

  // dir: {x, y}，长度 0~1
  update(dt, dir) {
    this.time += dt;
    this.syncVisuals();
    if (!this.alive) return;
    // 减速（12-13 霜冠女巫的寒冰弹）：slowT 秒内移速 × (1 - slowMul)
    if (this.slowT > 0) this.slowT -= dt;
    const speed = this.stats.moveSpeed * (this.slowT > 0 ? 1 - (this.slowMul || 0) : 1);
    const turn = Math.min(1, dt / 0.6);
    this.runX += (dir.x - this.runX) * turn;
    this.runY += (dir.y - this.runY) * turn;
    if (dir.x !== 0 || dir.y !== 0) {
      this.sprite.x += dir.x * speed * dt;
      this.sprite.y += dir.y * speed * dt;
      const len = Math.hypot(dir.x, dir.y);
      this.facingX = dir.x / len;
      this.facingY = dir.y / len;
      if (dir.x !== 0) this.sprite.setFlipX(dir.x < 0);
      // 走动时轻微摇摆
      this.sprite.setRotation(Math.sin(this.time * 14) * 0.05 * len);
    } else {
      this.sprite.setRotation(0);
    }
    this.syncVisuals();

    const regen = this.stats.regen + (this.ward ? this.stats.maxHp * this.ward.regen : 0);
    if (regen > 0) this.heal(regen * dt);
    this.updateShield(dt);

    if (this.invuln > 0) {
      this.invuln -= dt;
      // 无敌期间闪烁
      this.sprite.setAlpha(Math.floor(this.invuln * 20) % 2 === 0 ? 0.4 : 1);
      if (this.invuln <= 0) {
        this.sprite.setAlpha(1);
        this.sprite.clearTint();
      }
    }
    // 被减速时身体染冰蓝（受伤的红色闪过之后）
    if (this.invuln <= 0) {
      if (this.slowT > 0) this.sprite.setTint(0x9fd6ff);
      else if (this.wasSlow) this.sprite.clearTint();
      this.wasSlow = this.slowT > 0;
    }
  }

  // 护盾（地图道具）：持续期间免疫伤害，身上一圈光罩
  addShield(seconds) {
    this.shieldT = Math.max(this.shieldT || 0, seconds);
    if (!this.bubble) {
      this.bubble = this.scene.add.image(this.x, this.y, 'ring').setDepth(DEPTH.player + 2).setBlendMode(ADD).setTint(HEX.water);
      this.bubbleGlow = this.scene.add.image(this.x, this.y, 'glow').setDepth(DEPTH.player - 1).setBlendMode(ADD).setTint(HEX.water);
    }
    this.bubble.setVisible(true);
    this.bubbleGlow.setVisible(true);
  }

  updateShield(dt) {
    if (!(this.shieldT > 0)) return;
    this.shieldT -= dt;
    const pulse = 1 + Math.sin(this.time * 6) * 0.05;
    const blink = this.shieldT < 1.5 && Math.floor(this.shieldT * 8) % 2 === 0 ? 0.3 : 1;
    this.bubble.setPosition(this.x, this.y).setScale(0.95 * pulse).setAlpha(0.8 * blink);
    this.bubbleGlow.setPosition(this.x, this.y).setScale(1.3 * pulse).setAlpha(0.3 * blink);
    if (this.shieldT <= 0) {
      this.bubble.setVisible(false);
      this.bubbleGlow.setVisible(false);
    }
  }

  // 被减速（取更长的时间）；外观：冰蓝色调，减速结束恢复
  chill(time, mul = 0.4) {
    if (!this.alive) return;
    this.slowT = Math.max(this.slowT || 0, time);
    this.slowMul = mul;
  }

  // 被外力移动（虚空之眼的引力）
  shove(dx, dy) {
    if (!this.alive) return;
    this.sprite.x += dx;
    this.sprite.y += dy;
  }

  // 返回是否真的受到了伤害。kind：contact 碰撞 / shot 弹幕 / skill Boss 技能（砸地、毒池）/ other——
  // 分开记进 this.taken（设计指导 §6：分开统计弹伤与碰撞伤，避免误判岩盾）
  // at = 打人的东西（子弹 { x, y, vx, vy, turn }、怪、圈 { x, y, r }、带子）：只在倒下那一下记住，给定格画来路用（ES-FALL-01）
  takeDamage(amount, kind = 'other', from = null, at = null) {
    if (!this.alive || this.invuln > 0 || this.shieldT > 0) return false;
    amount *= this.stats.takenMul * (this.ward ? 1 - this.ward.dr : 1);
    if (this.actGuard && (amount = this.actGuard(amount, kind)) <= 0) return false; // 主角按钮：火甲挡碰撞、反震减伤（systems/main-actives.js）
    // 角色能力（寒霜骑士的霜甲，systems/character.js）：抵挡这次伤害
    if (this.charAbsorb && this.charAbsorb(amount, kind)) {
      this.invuln = this.stats.invulnTime;
      return false;
    }
    // 技能护甲（岩盾）：抵挡这次伤害
    if (this.absorbHit && this.absorbHit(amount)) {
      this.invuln = this.stats.invulnTime;
      return false;
    }
    if (this.immortal) return false; // 训练场（systems/training.js）
    const t = this.taken || (this.taken = { contact: 0, shot: 0, skill: 0, other: 0, hits: 0 });
    t[kind] = (t[kind] || 0) + Math.min(amount, Math.max(0, this.hp));
    t.hits++;
    this.hurtLog.push({ t: this.scene.run ? this.scene.run.time : 0, n: Math.min(amount, Math.max(0, this.hp)), kind, from }); // 最近挨的几下（T-129 结算说明，只记不改）
    if (this.hurtLog.length > 40) this.hurtLog.shift();
    this.hp -= amount;
    const bus = this.scene.bus;
    if (bus && bus.has('hurt')) bus.emit('hurt', { amount, kind, hp: Math.max(0, this.hp) });
    if (this.scene.combat) this.scene.combat.showHurt(this.x, this.y - 44, num(amount)); // 挨了多少（ES-NUM-02）
    Sound.play('hurt');
    this.invuln = this.stats.invulnTime;
    this.sprite.setTint(0xff6666);
    this.scene.cameras.main.shake(80, 0.004);
    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
      this.fatal = { kind, from, at: at && { x: at.x, y: at.y, vx: at.vx, vy: at.vy, turn: at.turn, r: at.r && at.vx === undefined ? at.r : at.slam ? at.slam.radius : undefined, ux: at.ux, uy: at.uy, len: at.len, half: at.half, size: at.radius || 30 } };
    }
    return true;
  }

  heal(amount) {
    if (!this.alive || this.noHeal) return; // 灾变「断愈」（ES-DIFF-01）
    this.hp = Math.min(this.stats.maxHp, this.hp + amount * (this.healMul ?? 1)); // healMul：噩梦 3「药石稀缺」
  }

  // 一点点流血（噩梦 3 安全区外）：不算挨了一下 —— 不给受伤后的无敌、不掉护甲、不震屏
  bleed(amount, from) {
    if (!this.alive || this.immortal || this.shieldT > 0) return;
    const t = this.taken || (this.taken = { contact: 0, shot: 0, skill: 0, other: 0, hits: 0 }), n = Math.min(amount, Math.max(0, this.hp));
    t.other += n;
    const run = this.scene.run, last = this.hurtLog[this.hurtLog.length - 1], at = run ? run.time : 0;
    if (last && last.from === from && at - last.t < 1) last.n += n; else this.hurtLog.push({ t: at, n, kind: 'other', from }); // 一秒并成一条，别把别的来源挤掉
    if (this.hurtLog.length > 40) this.hurtLog.shift();
    this.hp -= n;
    if (this.hp <= 0) { this.hp = 0; this.alive = false; this.fatal = { kind: 'other', from, at: null }; }
  }

  // 复活（P4 复活币用）
  revive(invulnSeconds) {
    this.alive = true;
    this.hp = this.stats.maxHp;
    this.invuln = invulnSeconds;
  }
}
