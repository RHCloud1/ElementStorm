// 怪物行为（P3.3，用户：小怪种类加一加）：敌人配置里 behavior.type 决定行为，没有 = 直接追击。
//   ranged   保持 keep 距离（太近后退、太远靠近、合适时横移），每 every 秒朝主角射 count 发弹（spread 扇形）
//   exploder 冲到 trigger 距离内停下点引信（闪烁 + 预警圈），fuse 秒后爆炸：radius 内的主角受伤，自己死亡（算击杀）。
//            引信期间被冻结 / 眩晕 / 击飞会打断，重新冲过来
//   charger  每 every 秒，在 range 内时停下蓄力 windup 秒（地上画出冲刺路线），然后锁定方向以 dashSpeed 冲刺 dashTime 秒。
//            T-082：蓄力时可冻结，控制期间蓄力暂停；冲刺中（e.dashing）免疫被动冻结 / 寒冷 / 减速 / 普通推拉（enemy-manager、status 处理），
//            只有主动冰 / 主动风 / 土（地刺打断、磐心截停）能用 endDash() 终止，终止后不续跑
//   blink    每 every 秒，离主角超过 minDist 时瞬移到主角身边 near 距离（落地 0.35 秒不造成碰撞伤害，给反应时间）
//            光克制它（LIGHT_HOLD，config/enemies.js）：带着光系技能时提前 warn 秒亮出落点（地点定死，走开就躲得掉），
//            落地后光束优先照它；被光照到 hold 秒内不能瞬移，选好的落点作废。土打中会重新计时
// 控制（冻结 / 眩晕 / 浮空）期间行为计时暂停；致盲时由 enemy-manager 接管乱走。
// enemy-manager 每帧对有 behavior 的敌人调用 steer() 得到移动方向和速度倍数；update() 处理敌方子弹和预警画面。
import { DEPTH } from '../config/game.js';
import { HEX } from '../config/palette.js';
import { LIGHT_HOLD } from '../config/enemies.js';
import { rand, fxRand } from '../core/rng.js';
import { FOE_MOVES, foeInit, drawLanding, drawAim } from './foes.js';

const ADD = Phaser.BlendModes.ADD;
const MAX_SHOTS = 64;
const SHOT_LIFE = 4;

export class Behaviors {
  constructor(scene, player, combat) {
    this.scene = scene;
    this.player = player;
    this.combat = combat;
    this.mv = { x: 0, y: 0, s: 1 };
    this.shots = [];
    this.hush = 0; // 复活后全场先别开火几秒（ES-FALL-01，systems/fall.js 管）
    this.shotMul = 1;   // 敌方子弹走多快（绝寒 T-113 改它；射程不变，只是慢）
    for (let i = 0; i < MAX_SHOTS; i++) {
      // T-023：敌方子弹画在技能特效之上（effect 50 → 51 / 52，仍在伤害数字 60 之下），满屏特效时也看得见
      const glow = scene.add.image(0, 0, 'glow').setDepth(DEPTH.effect + 1).setBlendMode(ADD).setVisible(false);
      const core = scene.add.image(0, 0, 'glow').setDepth(DEPTH.effect + 2).setBlendMode(ADD).setVisible(false);
      this.shots.push({ glow, core, life: 0 });
    }
    this.tele = scene.add.graphics().setDepth(DEPTH.shadow);
    this._tele = [];
    this.lit = false;   // 主角带着光系技能（含融合）：会瞬移的怪提前亮出落点
    this.litCheck = 0;
    this.blinkName = null; // 这局第一次瞬移到身边的怪叫什么（首局提示用）
    this.stats = { shots: 0, explosions: 0, dashes: 0, blinks: 0, aimed: 0, exposed: 0 }; // 测试脚本读取
  }

  // 生成时初始化（enemy-manager.spawn 调用）
  init(e) {
    const b = e.def.behavior;
    e.bState = 0;
    e.coolT = 0;
    e.bT = b ? (b.every ?? 1) * (0.4 + rand() * 0.6) : 0;
    e.bSide = rand() < 0.5 ? -1 : 1;
    e.bX = 0;
    e.bY = 0;
    e.dashing = false;  // T-082：正在冲刺（免疫被动控制）
    e.dashCut = false;  // 这次冲刺已被截停过（磐心每次冲刺只截一次）
    e.dashPX = null;    // 冲刺中上一帧移动后的位置（外力位移还原用）
    e.litT = 0;         // >0：刚被光照到，不能瞬移
    e.spotT = 0;        // >0：刚在亮出来的落点落地，光束优先照它（laser.pickTarget）
    foeInit(e);         // 九系猎场（ES-FOE-01）
    if (b && b.pose && this.onFoe) this.onFoe();
  }

  // 返回本帧的移动 { x, y（单位方向）, s（速度倍数）}
  steer(e, dt, dx, dy, d) {
    const b = e.def.behavior;
    const mv = this.mv;
    mv.x = dx / d;
    mv.y = dy / d;
    mv.s = 1;
    const cc = e.frozen > 0 || e.stun > 0 || e.airborne > 0;
    if (e.coolT > 0) e.coolT -= dt; // 熄火（元素生态 ES-KIN-01）：吐不出火球、点不着引信
    switch (b.type) {
      case 'ranged': {
        if (d > b.keep + 40) mv.s = 1;
        else if (d < b.keep - 40) mv.s = -0.8;
        else {
          mv.x = (-dy / d) * e.bSide;
          mv.y = (dx / d) * e.bSide;
          mv.s = 0.45;
        }
        if (cc || e.coolT > 0 || this.hush > 0) break;
        e.bT -= dt;
        if (e.bT <= 0 && d < b.keep + 170) {
          e.bT = b.every * (0.85 + rand() * 0.3);
          this.shoot(e, b, dx / d, dy / d);
          if (rand() < 0.3) e.bSide = -e.bSide;
        }
        break;
      }
      case 'exploder': {
        if (e.bState === 1) {
          if (cc) { e.bState = 0; e.clearTint(); break; } // 被控制打断引信
          mv.s = 0;
          e.bT -= dt;
          if (Math.floor(e.bT * 14) % 2 === 0) e.setTint(0xff7a3a); else e.clearTint();
          this._tele.push(e);
          if (e.bT <= 0) this.explode(e, b);
        } else if (!cc && d < b.trigger && !(e.coolT > 0) && !(this.hush > 0)) {
          e.bState = 1;
          e.bT = b.fuse;
        }
        break;
      }
      case 'charger': {
        if (e.bState === 1) {                       // 蓄力
          mv.s = 0;
          this._tele.push(e);
          if (cc) break;                            // T-082：冻结 / 眩晕期间蓄力暂停（不重置，解除后接着蓄）
          e.bT -= dt;
          if (b.lock && e.bT > b.lock) { e.bX = dx / d; e.bY = dy / d; } // 角锤犀：最后 lock 秒才把方向定死
          if (e.bT <= 0) { e.bState = 2; e.bT = b.dashTime; e.dashing = true; e.dashCut = false; e.dashPX = null; this.stats.dashes++; }
        } else if (e.bState === 2) {                // 冲刺
          if (cc) { this.endDash(e); break; }       // 只剩眩晕能走到这里（冻结 / 浮空在冲刺中被挡掉）
          mv.x = e.bX;
          mv.y = e.bY;
          mv.s = b.dashSpeed / e.speed;
          e.bT -= dt;
          if (fxRand() < 0.5) this.combat.burst(e.x, e.y, b.dust ?? HEX.ice, 1, 'ember', { speed: 40, life: 300, scale: 0.6 });
          if (e.bT <= 0) { e.bState = b.pant ? 3 : 0; e.bT = b.pant || b.every * (0.85 + rand() * 0.3); e.dashing = false; e.dashPX = null; }
        } else if (e.bState >= 3) {                 // 角锤犀：3 冲过头、滑一段喘气；4 角卡在土里。到点才能动，别的控制不延长也不打断
          e.bT -= dt;
          mv.x = e.bX;
          mv.y = e.bY;
          mv.s = e.bState === 3 && !cc ? 2.4 * Math.max(0, e.bT / b.pant - 0.6) : 0;
          if (e.bState === 4) { e.kbX = 0; e.kbY = 0; }
          if (e.bT <= 0) { e.bState = 0; e.bT = b.every * (0.85 + rand() * 0.3); }
        } else if (!cc) {
          e.bT -= dt;
          if (e.bT <= 0 && d < b.range) {
            e.bState = 1;
            e.bT = b.windup;
            e.bX = dx / d;
            e.bY = dy / d;
          }
        }
        break;
      }
      case 'blink': {
        if (e.litT > 0) e.litT -= dt;
        if (e.spotT > 0) e.spotT -= dt;
        if (!cc) {
          e.bT -= dt;
          if (this.lit && e.bState === 0 && e.bT <= LIGHT_HOLD.warn && d > b.minDist) this.aimBlink(e, b);
          if (e.bT <= 0 && (e.bState === 1 || d > b.minDist)) {
            e.bT = b.every * (0.85 + rand() * 0.3);
            this.blink(e, b);
          }
        }
        if (e.bState === 1 || e.litT > 0) this._tele.push(e);
        break;
      }
      default:
        if (FOE_MOVES[b.type]) FOE_MOVES[b.type](this, e, b, dt, dx, dy, d, cc, mv);
        break;
    }
    return mv;
  }

  // T-082：终止冲刺（主动冰 / 主动风 / 磐心截停 / 眩晕）。回到待机、重新计间隔，清掉冲刺惯性；不续跑、不补伤害。返回是否真的终止了
  endDash(e, why) {
    if (!e.dashing) return false;
    const b = e.def.behavior;
    const jam = b && b.stuck && (why === 'earth' || why === 'guard'); // 角锤犀撞上土：角卡住，不走韧性
    e.bState = jam ? 4 : 0;
    e.bT = jam ? b.stuck : b ? b.every : 1;
    if (jam) { this.stats.jams = (this.stats.jams || 0) + 1; this.dust(e, 10); this.combat.showReaction(e, { name: '卡角', css: '#f0d29a' }); }
    e.dashing = false;
    e.dashPX = null;
    e.kbX = 0;
    e.kbY = 0;
    this.stats.dashCut = (this.stats.dashCut || 0) + 1;
    if (why) this.stats['cut_' + why] = (this.stats['cut_' + why] || 0) + 1;
    return true;
  }

  // 被土系技能打中：打断突进（用户 12-12：土的特殊效果给打断突进）
  interrupt(e) {
    const b = e.def.behavior;
    let did = false;
    if (b.stuck && e.bState >= 2) { if (e.bState === 2) this.endDash(e, 'earth'); } // 角锤犀：冲着的时候打中 = 卡角；喘气、卡着时不重来
    else if (b.type === 'charger' && e.bState !== 0) { this.endDash(e, 'earth'); e.bState = 0; e.bT = b.every; did = true; }
    else if (b.type === 'exploder' && e.bState === 1) { e.bState = 0; e.clearTint(); e.kbX *= 0.3; did = true; }
    else if (b.type === 'blink' && (e.bState === 1 || e.bT < b.every * 0.5)) { e.bState = 0; e.bT = b.every; did = true; }
    if (did) {
      this.stats.interrupts = (this.stats.interrupts || 0) + 1;
      this.combat.showReaction(e, { name: '打断', css: '#f0d29a' });
    }
  }

  /**
   * 光克制瞬移（负责人 12-24）：被光系技能打中的雷灵 / 暗影 hold 秒内不能瞬移，已经亮出来的落点作废；光一直照着就一直不能瞬移。
   * @module M04
   * @feature ES-COUNTER-01
   * @owner Claude（主要开发者，直接推 main）
   * @status REVIEW
   * @contract 只管 behavior.type === 'blink' 的小怪 / 精英；首领的瞬移（systems/bosses.js）不受影响；没带光系技能时和原来完全一样（随机数次序也一样）
   * @depends M03/combat.hit, M03/laser.pickTarget, M05/LIGHT_HOLD
   * @verify tools/test/check-light-counter.mjs
   * @evidence pending
   * @completed pending
   */
  expose(e) {
    const b = e.def.behavior;
    if (!b || b.type !== 'blink') return;
    const first = !(e.litT > 0);
    e.litT = LIGHT_HOLD.hold;
    e.bState = 0;
    if (e.bT < LIGHT_HOLD.hold) e.bT = LIGHT_HOLD.hold;
    if (first) {
      this.stats.exposed++;
      this.combat.showReaction(e, { name: '照住', css: '#ffe89a' });
    }
  }

  dust(e, n) { this.combat.burst(e.x, e.y + e.radius * 0.6, e.def.behavior.dust ?? 0xa9b6c4, n, 'ember', { speed: 130, life: 420, scale: 0.8 }); }

  // 选好落点并亮出来：地点这时候就定死，warn 秒后落在那里
  aimBlink(e, b) {
    const a = rand() * Math.PI * 2;
    const r = b.near[0] + rand() * (b.near[1] - b.near[0]);
    e.bX = this.player.x + Math.cos(a) * r;
    e.bY = this.player.y + Math.sin(a) * r;
    e.bState = 1;
    e.bT = LIGHT_HOLD.warn;
    this.stats.aimed++;
  }

  shoot(e, b, ux, uy) {
    const n = b.count || 1;
    const base = Math.atan2(uy, ux);
    const scale = e.damage / e.def.damage; // 随时间 / 关卡变强
    for (let k = 0; k < n; k++) {
      const s = this.shots.find((q) => q.life <= 0);
      if (!s) { this.stats.shotsDropped = (this.stats.shotsDropped || 0) + 1; return; } // T-023：敌方子弹满 64 发没打出去（测试读取）
      const a = base + (n > 1 ? (k / (n - 1) - 0.5) * (b.spread || 0.4) : 0);
      s.x = e.x;
      s.y = e.y;
      s.vx = Math.cos(a) * b.speed;
      s.vy = Math.sin(a) * b.speed;
      s.life = SHOT_LIFE;
      s.damage = b.damage * scale;
      s.from = e.def.name;
      s.radius = b.radius;
      s.glow.setVisible(true).setTint(b.color).setScale((b.radius * 4) / 128).setAlpha(0.85);
      s.core.setVisible(true).setTint(b.core).setScale(((b.radius * 1.6) / 128) * (b.needle ? 3.4 : 1), (b.radius * 1.6) / 128).setRotation(b.needle ? a : 0).setAlpha(1);
      this.stats.shots++;
    }
  }

  explode(e, b) {
    const p = this.player;
    const scale = e.damage / e.def.damage;
    const c = this.combat;
    if (p.alive && (p.x - e.x) ** 2 + (p.y - e.y) ** 2 < (b.radius + p.radius) ** 2) p.takeDamage(b.damage * scale, 'shot', `${e.def.name}自爆`, { x: e.x, y: e.y, r: b.radius });
    c.flash(e.x, e.y, b.radius * 2.4, HEX.eyeMagma, 0.9, 300);
    c.shockwave(e.x, e.y, b.radius, HEX.fire);
    c.burst(e.x, e.y, HEX.fireCore, 12, 'ember', { speed: 260, life: 420, scale: 1 });
    this.stats.explosions++;
    e.clearTint();
    e.lastElement = 'fire';
    c.kill(e);
  }

  blink(e, b) {
    const p = this.player;
    const c = this.combat;
    c.burst(e.x, e.y, HEX.thunder, 8, 'spark', { speed: 200, life: 260, scale: 0.6 });
    const ox = e.x;
    const oy = e.y;
    if (e.bState === 1) { // 落点已经亮出来了：就落在那里，光束优先照它
      e.x = e.bX;
      e.y = e.bY;
      e.bState = 0;
      e.spotT = LIGHT_HOLD.spot;
    } else {
      const a = rand() * Math.PI * 2;
      const r = b.near[0] + rand() * (b.near[1] - b.near[0]);
      e.x = p.x + Math.cos(a) * r;
      e.y = p.y + Math.sin(a) * r;
    }
    e.kbX = 0;
    e.kbY = 0;
    e.harmlessT = Math.max(e.harmlessT, 0.35);
    if ((ox - e.x) ** 2 + (oy - e.y) ** 2 < 380 * 380) c.bolt(ox, oy, e.x, e.y, HEX.thunder, HEX.thunderCore, 0.35); // 从屏幕外瞬移过来的不画电弧（满屏都是线）
    c.burst(e.x, e.y, HEX.thunderCore, 8, 'spark', { speed: 200, life: 260, scale: 0.6 });
    this.stats.blinks++;
    if (!this.blinkName) this.blinkName = e.def.name;
  }

  update(dt) {
    const p = this.player;
    this.litCheck -= dt;
    if (this.litCheck <= 0) {
      this.litCheck = 0.3;
      this.lit = false;
      const owned = this.scene.weapons && this.scene.weapons.owned;
      if (owned) for (const w of owned.values()) if (w.hasElement && w.hasElement('light')) { this.lit = true; break; }
    }
    const st = dt * this.shotMul;
    for (const s of this.shots) {
      if (s.life <= 0) continue;
      s.life -= st;
      s.x += s.vx * st;
      s.y += s.vy * st;
      s.glow.setPosition(s.x, s.y);
      s.core.setPosition(s.x, s.y);
      let done = s.life <= 0;
      if (!done && p.alive && (p.x - s.x) ** 2 + (p.y - s.y) ** 2 < (s.radius + p.radius) ** 2) {
        p.takeDamage(s.damage, 'shot', s.from, s);
        done = true;
      }
      if (done) {
        s.life = 0;
        s.glow.setVisible(false);
        s.core.setVisible(false);
      }
    }
    // 预警：冰狼的冲刺路线、爆裂虫的爆炸范围
    const g = this.tele;
    g.clear();
    for (const e of this._tele) {
      const b = e.def.behavior;
      // 同一帧里死了又被对象池复用成别的怪（例如爆炸连带打死精英、分裂出的小怪接手这个对象）：没有行为就不画
      if (e.dead || !b) continue;
      if (b.type === 'charger') {
        const L = b.dashSpeed * b.dashTime;
        const k = 1 - e.bT / b.windup;
        g.lineStyle(e.radius * 1.6, HEX.hp, 0.12 + 0.18 * k);
        g.lineBetween(e.x, e.y, e.x + e.bX * L, e.y + e.bY * L);
        g.lineStyle(2, HEX.hp, 0.5 + 0.4 * k);
        g.lineBetween(e.x, e.y, e.x + e.bX * L * k, e.y + e.bY * L * k);
      } else if (b.type === 'exploder') {
        const k = 1 - e.bT / b.fuse;
        g.fillStyle(HEX.hp, 0.08 + 0.12 * k);
        g.fillCircle(e.x, e.y, b.radius);
        g.lineStyle(2, HEX.hp, 0.5 + 0.4 * k);
        g.strokeCircle(e.x, e.y, b.radius * k);
      } else if (b.type === 'swooper') drawLanding(g, e, b);
      else if (b.type === 'stove' || b.type === 'needler' || b.type === 'priest' || b.type === 'stalker') drawAim(g, e, b);
      else if (b.type === 'blink') {
        if (e.bState === 1) { // 要落在哪：一圈光，外圈越收越紧，合上的时候怪就到了
          const k = 1 - Math.max(0, e.bT) / LIGHT_HOLD.warn;
          const r = e.radius * 1.5;
          g.fillStyle(HEX.light, 0.1 + 0.2 * k);
          g.fillCircle(e.bX, e.bY, r);
          g.lineStyle(3, HEX.light, 0.55 + 0.4 * k);
          g.strokeCircle(e.bX, e.bY, r);
          g.lineStyle(2, HEX.lightCore, 0.35 + 0.5 * k);
          g.strokeCircle(e.bX, e.bY, r * (2.4 - 1.4 * k));
        }
        if (e.litT > 0) { // 被光照住：脚下一圈光，快到时间时变淡
          g.lineStyle(2, HEX.light, 0.3 + 0.5 * Math.min(1, e.litT));
          g.strokeCircle(e.x, e.y, e.radius * 1.35);
        }
      }
    }
    this._tele.length = 0;
  }

  clear() {
    for (const s of this.shots) {
      s.life = 0;
      s.glow.setVisible(false);
      s.core.setVisible(false);
    }
    this.tele.clear();
  }
}
