// 精英怪与 Boss：按时间刷出精英（普通怪的强化版，必掉宝箱）；每 5 分钟一个 Boss（石巨人 → 潮渊水母 → 熔岩魔 循环），负责 Boss 的技能循环。
// 数值在 config/bosses.js；Boss 本体是 config/enemies.js 里带 boss: true 的敌人（元素属性 / 抗性 / 弱点也在那里），
// 移动/碰撞/受伤仍走 enemy-manager。精英和 Boss 的韧性（控制减免、冻结条）见 config/bosses.js TENACITY。
// 技能：slam 预警圈砸地 / summon 召唤 / volley 扇形弹幕 / pools 熔岩池（持续伤害地面），按 BOSS_SKILLS 里有哪些键执行。
// HUD 读取 this.boss（血条）、this.warnT 和 this.nextBossId（"BOSS 来袭"预告）。
import { ELITE, BOSS, BOSS_SKILLS, TENACITY } from '../config/bosses.js';
import { ENEMIES, enemyHpMul, enemyDmgMul } from '../config/enemies.js';
import { DEPTH } from '../config/game.js';
import { HEX } from '../config/palette.js';
import { randRange } from '../core/math.js';

const ADD = Phaser.BlendModes.ADD;
const MAX_SHOTS = 32;
const MAX_POOLS = 6;
const POOL_TICK = 0.6;

export class BossDirector {
  constructor(ctx) {
    this.ctx = ctx; // { scene, enemies, spawner, combat, player, run, xp, pickups }
    this.eliteT = ELITE.firstAt;
    this.bossIndex = 0;
    this.boss = null;
    this.schedule = null;     // 关卡制：[{ at, id, final }]（GameScene 设置）；null = 每 BOSS.every 秒按 BOSS.order 循环
    this.bossFinal = false;   // 当前 Boss 是不是关底 Boss（击败 = 通关）
    this.warnT = 0;
    this.slams = [];
    this.shots = [];
    this.pools = [];
    const scene = ctx.scene;
    const img = (tex, depth) => scene.add.image(0, 0, tex).setDepth(depth).setBlendMode(ADD).setVisible(false);
    for (let i = 0; i < 6; i++) {
      this.slams.push({ fill: img('glow', DEPTH.shadow).setTint(HEX.hp), ring: img('ring', DEPTH.shadow).setTint(HEX.hp), t: -1 });
    }
    for (let i = 0; i < MAX_SHOTS; i++) {
      this.shots.push({ glow: img('glow', DEPTH.projectile), core: img('glow', DEPTH.projectile + 1).setTint(0xffffff), life: 0 });
    }
    for (let i = 0; i < MAX_POOLS; i++) {
      this.pools.push({ fill: img('glow', DEPTH.shadow), ring: img('ring', DEPTH.shadow), life: 0 });
    }
  }

  get nextBossAt() {
    if (this.schedule) return this.schedule[this.bossIndex]?.at ?? Infinity;
    return BOSS.every * (this.bossIndex + 1);
  }

  get nextBossId() {
    if (this.schedule) return this.schedule[this.bossIndex]?.id ?? null;
    return BOSS.order[this.bossIndex % BOSS.order.length];
  }

  get nextBossFinal() {
    return !!(this.schedule && this.schedule[this.bossIndex]?.final);
  }

  update(dt) {
    const { run } = this.ctx;
    const t = run.time;

    // 精英
    if (t >= ELITE.firstAt) {
      this.eliteT -= dt;
      if (this.eliteT <= 0) {
        this.eliteT = randRange(ELITE.interval[0], ELITE.interval[1]);
        this.spawnElite();
      }
    }

    // Boss：提前 warnTime 秒预告
    if (!this.boss) {
      const left = this.nextBossAt - t;
      this.warnT = left > 0 && left <= BOSS.warnTime ? left : 0;
      if (left <= 0) this.spawnBoss();
    } else {
      this.warnT = 0;
      this.bossAI(dt);
    }
    this.updateSlams(dt);
    this.updateShots(dt);
    this.updatePools(dt);
  }

  spawnElite() {
    const { spawner, enemies, run } = this.ctx;
    const { seg } = spawner.segmentAt(run.time);
    const type = spawner.pickType(seg);
    const p = spawner.ringPoint();
    const e = enemies.spawn(type, p.x, p.y, enemyHpMul(run.time) * ELITE.hpMul, enemyDmgMul(run.time) * ELITE.dmgMul);
    if (!e) return;
    e.elite = true;
    e.sizeMul = ELITE.sizeMul;
    e.radius *= ELITE.sizeMul;
    e.kbResist = Math.max(e.kbResist, ELITE.knockbackResist);
    e.xpValue *= ELITE.xpMul;
    const ten = TENACITY.elite;
    e.ccMul = ten.ccMul;
    e.slowResist = ten.slowResist;
    e.frostMax = ten.frostMax;
    e.frostFreeze = ten.frostFreeze;
    e.rim.setVisible(true);
  }

  spawnBoss(id = this.nextBossId) {
    const { spawner, enemies, run, combat, scene } = this.ctx;
    if (!id) return;
    this.bossFinal = this.nextBossFinal;
    this.bossIndex++;
    const p = spawner.ringPoint();
    const e = enemies.spawn(id, p.x, p.y, enemyHpMul(run.time), enemyDmgMul(run.time));
    if (!e) return;
    this.boss = e;
    this.bossId = id;
    this.color = e.def.color ?? HEX.eyeEmber;
    this.skills = BOSS_SKILLS[id];
    // 各技能独立计时，开场错开
    this.timers = {};
    for (const k in this.skills) this.timers[k] = this.skills[k].every * (k === 'summon' ? 0.6 : 0.45);
    combat.flash(e.x, e.y, 300, this.color, 0.8, 400);
    scene.cameras.main.shake(300, 0.006);
  }

  bossAI(dt) {
    const e = this.boss;
    if (e.dead) return; // 死亡由 onKill 处理
    const { player, enemies, run, combat } = this.ctx;
    if (e.def.alwaysWet) e.wet = Math.max(e.wet, 1); // 水 Boss 一直潮湿
    for (const k in this.skills) {
      this.timers[k] -= dt;
      if (this.timers[k] > 0) continue;
      const sk = this.skills[k];
      this.timers[k] = sk.every;
      if (k === 'slam') this.telegraph(player.x, player.y, sk, false);
      else if (k === 'summon') {
        for (let i = 0; i < sk.count; i++) {
          const a = (i / sk.count) * Math.PI * 2;
          enemies.spawn(sk.type, e.x + Math.cos(a) * sk.radius, e.y + Math.sin(a) * sk.radius, enemyHpMul(run.time), enemyDmgMul(run.time));
        }
        combat.shockwave(e.x, e.y, sk.radius * 1.4, this.color);
      } else if (k === 'volley') this.volley(e, sk);
      else if (k === 'pools') {
        for (let i = 0; i < sk.count; i++) {
          const a = Math.random() * Math.PI * 2;
          const d = i === 0 ? 0 : Math.sqrt(Math.random()) * sk.scatter; // 第一个一定在玩家脚下
          this.telegraph(player.x + Math.cos(a) * d, player.y + Math.sin(a) * d, sk, true);
        }
      }
    }
  }

  // 扇形弹幕：朝玩家方向
  volley(e, sk) {
    const { player, combat } = this.ctx;
    const base = Math.atan2(player.y - e.y, player.x - e.x);
    const dmgMul = e.damage / e.def.damage;
    for (let i = 0; i < sk.count; i++) {
      const s = this.shots.find((o) => o.life <= 0);
      if (!s) break;
      const a = base + (sk.count > 1 ? (i / (sk.count - 1) - 0.5) * sk.spread : 0);
      s.x = e.x + Math.cos(a) * e.radius * 0.6;
      s.y = e.y + Math.sin(a) * e.radius * 0.6;
      s.vx = Math.cos(a) * sk.speed;
      s.vy = Math.sin(a) * sk.speed;
      s.life = sk.life;
      s.r = sk.radius;
      s.damage = sk.damage * dmgMul;
      s.glow.setVisible(true).setTint(this.color).setScale((sk.radius * 4) / 128).setAlpha(0.9);
      s.core.setVisible(true).setScale((sk.radius * 1.3) / 128).setAlpha(1);
    }
    combat.flash(e.x, e.y, e.radius * 2.4, this.color, 0.5, 200);
  }

  updateShots(dt) {
    const { player, combat } = this.ctx;
    for (const s of this.shots) {
      if (s.life <= 0) continue;
      s.life -= dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      const pulse = 1 + Math.sin(s.life * 20) * 0.08;
      s.glow.setPosition(s.x, s.y).setScale((s.r * 4 * pulse) / 128);
      s.core.setPosition(s.x, s.y);
      const hit = player.alive && (player.x - s.x) ** 2 + (player.y - s.y) ** 2 < (s.r + player.radius) ** 2;
      if (hit) {
        player.takeDamage(s.damage);
        combat.burst(s.x, s.y, this.color, 6, 'spark', { speed: 180, life: 260, scale: 0.6 });
      }
      if (hit || s.life <= 0) {
        s.life = 0;
        s.glow.setVisible(false);
        s.core.setVisible(false);
      }
    }
  }

  telegraph(x, y, slam, pool) {
    const s = this.slams.find((o) => o.t < 0);
    if (!s) return;
    s.t = 0;
    s.x = x;
    s.y = y;
    s.slam = slam;
    s.pool = pool;
    s.fill.setVisible(true).setPosition(x, y).setScale((slam.radius * 2.2) / 128).setAlpha(0.1);
    s.ring.setVisible(true).setPosition(x, y).setScale((slam.radius * 2) / 108).setAlpha(0.8);
  }

  updateSlams(dt) {
    const { player, combat, scene } = this.ctx;
    for (const s of this.slams) {
      if (s.t < 0) continue;
      s.t += dt;
      const k = Math.min(1, s.t / s.slam.warn);
      s.fill.setAlpha(0.1 + 0.35 * k);
      s.ring.setAlpha(0.5 + 0.5 * Math.abs(Math.sin(s.t * 14)));
      if (s.t < s.slam.warn) continue;
      s.t = -1;
      s.fill.setVisible(false);
      s.ring.setVisible(false);
      const dmgMul = this.boss ? this.boss.damage / this.boss.def.damage : 1;
      if (s.pool) {
        this.spawnPool(s.x, s.y, s.slam, dmgMul);
        continue;
      }
      // 落地：圈内的玩家受伤
      if ((player.x - s.x) ** 2 + (player.y - s.y) ** 2 < s.slam.radius ** 2) player.takeDamage(s.slam.damage * dmgMul);
      combat.shockwave(s.x, s.y, s.slam.radius, this.color);
      combat.flash(s.x, s.y, s.slam.radius * 2.2, this.color, 0.6, 260);
      combat.burst(s.x, s.y, this.bossId === 'tidejelly' ? HEX.waterCore : 0x8b7a6a, 12, 'shard', { speed: 260, life: 450, scale: 0.3 });
      scene.cameras.main.shake(140, 0.007);
    }
  }

  // 熔岩池：预警结束后变成持续伤害地面
  spawnPool(x, y, sk, dmgMul) {
    const { combat } = this.ctx;
    const p = this.pools.find((o) => o.life <= 0);
    combat.flash(x, y, sk.radius * 2.2, this.color, 0.7, 260);
    combat.burst(x, y, HEX.fireCore, 8, 'ember', { speed: 200, life: 420, scale: 0.9 });
    if (!p) return;
    p.x = x;
    p.y = y;
    p.r = sk.radius;
    p.life = sk.life;
    p.maxLife = sk.life;
    p.damage = sk.damage * dmgMul;
    p.tick = 0;
    p.fill.setVisible(true).setPosition(x, y).setTint(this.color).setScale((sk.radius * 2.3) / 128);
    p.ring.setVisible(true).setPosition(x, y).setTint(HEX.fire).setScale((sk.radius * 2) / 108);
  }

  updatePools(dt) {
    const { player, combat } = this.ctx;
    for (const p of this.pools) {
      if (p.life <= 0) continue;
      p.life -= dt;
      const fade = Math.min(1, p.life / 0.5, (p.maxLife - p.life) / 0.2);
      p.fill.setAlpha((0.42 + Math.sin(p.life * 9) * 0.06) * fade);
      p.ring.setAlpha(0.7 * fade);
      if (Math.random() < 0.35) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * p.r;
        combat.burst(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, HEX.fire, 1, 'ember', { speed: 30, life: 500, scale: 0.8 });
      }
      p.tick -= dt;
      if (p.tick <= 0 && player.alive && (player.x - p.x) ** 2 + (player.y - p.y) ** 2 < p.r ** 2) {
        p.tick = POOL_TICK;
        player.takeDamage(p.damage);
      }
      if (p.life <= 0) {
        p.fill.setVisible(false);
        p.ring.setVisible(false);
      }
    }
  }

  clearAttacks() {
    for (const s of this.slams) {
      s.t = -1;
      s.fill.setVisible(false);
      s.ring.setVisible(false);
    }
    for (const s of this.shots) {
      s.life = 0;
      s.glow.setVisible(false);
      s.core.setVisible(false);
    }
    for (const p of this.pools) {
      p.life = 0;
      p.fill.setVisible(false);
      p.ring.setVisible(false);
    }
  }

  // 由 GameScene 的 onKill 调用：精英 / Boss 死亡掉落
  onKill(e) {
    const { pickups, xp, combat, scene } = this.ctx;
    if (e.elite) pickups.dropChest(e.x, e.y);
    if (e === this.boss) {
      this.boss = null;
      if (this.bossFinal) this.ctx.run.victory = true; // 关底 Boss 被击败 → 通关（GameScene 结算）
      this.clearAttacks();
      for (let i = 0; i < BOSS.gemCount; i++) {
        const a = Math.random() * Math.PI * 2;
        const d = 30 + Math.random() * 110;
        xp.drop(e.x + Math.cos(a) * d, e.y + Math.sin(a) * d, BOSS.gemValue);
      }
      pickups.dropChest(e.x, e.y);
      combat.flash(e.x, e.y, 500, this.color, 0.9, 600);
      combat.shockwave(e.x, e.y, 320, HEX.gold);
      combat.burst(e.x, e.y, this.color, 20, 'spark', { speed: 400, life: 500, scale: 1.1 });
      scene.cameras.main.shake(400, 0.01);
    }
  }

  get bossName() {
    return this.boss ? ENEMIES[this.bossId].name : '';
  }
}
