// 精英怪与 Boss：按时间刷出精英（普通怪的强化版，必掉宝箱）；每 5 分钟一个 Boss（石巨人 → 潮渊水母 → 熔岩魔 循环），负责 Boss 的技能循环。
// 数值在 config/bosses.js；Boss 本体是 config/enemies.js 里带 boss: true 的敌人（元素属性 / 抗性 / 弱点也在那里），
// 移动/碰撞/受伤仍走 enemy-manager。精英和 Boss 的韧性（控制减免、冻结条）见 config/bosses.js TENACITY。
// 技能：slam 预警圈砸地 / summon 召唤 / volley 扇形弹幕 / pools 熔岩池（持续伤害地面），按 BOSS_SKILLS 里有哪些键执行。
// 12-13 新 Boss 的技能：ring 环形 / 螺旋弹幕、bolts 天雷预警圈、blink 瞬移、pull 引力、chill 弹幕减速、enrage 狂暴（多阶段）。
// HUD 读取 this.boss（血条）、this.warnT 和 this.nextBossId（"BOSS 来袭"预告）。
import { ELITE, BOSS, BOSS_SKILLS, TENACITY, eliteTenacity } from '../config/bosses.js';
import { ENEMIES, enemyHpMul, enemyDmgMul, SPAWN } from '../config/enemies.js';
import { DEPTH } from '../config/game.js';
import { HEX } from '../config/palette.js';
import { randRange } from '../core/math.js';
import { rand, fxRand } from '../core/rng.js';
import { METAL } from '../config/elements.js';
import { Trials } from './trials.js';
import { Golem } from './golem.js';
import { Jelly } from './jelly.js';
import { movesFor } from './boss-moves.js';

const ADD = Phaser.BlendModes.ADD;
const MAX_SHOTS = 64; // 12-13：螺旋弹幕一次最多 36 发
const MAX_POOLS = 6;
const POOL_TICK = 0.6;

export class BossDirector {
  constructor(ctx) {
    this.ctx = ctx; // { scene, enemies, spawner, combat, player, run, xp, pickups }
    this.eliteT = ELITE.firstAt;
    this.eliteFrom = ELITE.firstAt; // 从第几秒开始刷精英（独立无尽由 endless-pressure 推到 5 分钟）
    this.elitePair = false;         // 无尽 15 分钟起精英成对、词缀轮换
    this.press = null;              // 无尽压力分段（独立无尽早期首领血量校准）
    this.bossIndex = 0;
    this.boss = null;
    this.schedule = null;     // 关卡制：[{ at, id, final }]（GameScene 设置）；null = 每 BOSS.every 秒按 BOSS.order 循环
    this.bossFinal = false;   // 当前 Boss 是不是关底 Boss（击败 = 进入清场阶段，剩下的怪打完通关）
    this.warnT = 0;
    this.slams = [];
    this.shots = [];
    this.shotMul = 1;  // 子弹走多快（绝寒 T-113）
    this.pools = [];
    this.later = [];   // 延时执行的动作 { t, fn }（螺旋弹幕的后几波）
    this.pullT = 0;    // 引力剩余时间
    this.blinkT = -1;  // 瞬移预警剩余时间（-1 = 没有）
    this.stats = { rings: 0, bolts: 0, blinks: 0, pulls: 0, chills: 0, enrages: 0 }; // 测试脚本读取
    const scene = ctx.scene;
    const img = (tex, depth) => scene.add.image(0, 0, tex).setDepth(depth).setBlendMode(ADD).setVisible(false);
    for (let i = 0; i < 12; i++) {
      this.slams.push({ fill: img('glow', DEPTH.shadow).setTint(HEX.hp), ring: img('ring', DEPTH.shadow).setTint(HEX.hp), t: -1 });
    }
    for (let i = 0; i < MAX_SHOTS; i++) {
      this.shots.push({ glow: img('glow', DEPTH.projectile), core: img('glow', DEPTH.projectile + 1).setTint(0xffffff), life: 0 });
    }
    for (let i = 0; i < MAX_POOLS; i++) {
      this.pools.push({ fill: img('glow', DEPTH.shadow), ring: img('ring', DEPTH.shadow), life: 0 });
    }
    // 瞬移落点预警 / 引力的内缩光环
    this.blinkMark = { fill: img('glow', DEPTH.shadow), ring: img('ring', DEPTH.shadow) };
    this.pullRings = [0, 1, 2].map(() => img('ring', DEPTH.effect));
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
    if (this.driver && (this.boss !== this.driver.e || this.boss.dead)) { this.driver.end(); this.driver = null; }

    // 精英（清场阶段不再刷新的）
    if (t >= this.eliteFrom && !run.sweep) {
      this.eliteT -= dt;
      if (this.eliteT <= 0) {
        this.eliteT = randRange(ELITE.interval[0], ELITE.interval[1]) * (this.eliteMul || 1); // 灾变「精英频出」
        if (this.elitePair) {
          const ids = this.affixes ? this.affixes.rotate(2) : [];
          this.spawnElite(ids[0]);
          this.spawnElite(ids[1]);
          if (this.press) this.press.stats.pairs++;
        } else this.spawnElite();
        if (this.moreElites && (this.eliteN = (this.eliteN || 0) + 1) % this.moreElites === 0) { const x = this.spawnElite(); if (x) { x.extra = true; this.extraN = (this.extraN || 0) + 1; } } // 猎王徽记（ES-RELIC-02）：多带一只，不给额外奖励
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
    this.updateLater(dt);
    this.updatePull(dt);
    this.updateBlink(dt);
  }

  // affixIds：指定词缀（成对精英轮换用）；不给 = 按关卡随机
  spawnElite(affixIds) {
    const { spawner, run } = this.ctx;
    const { seg } = spawner.segmentAt(run.time);
    let type = spawner.draw(seg, true);
    // 金属重装精英（ES-ACID-01）：开了金属混入的关卡里，精英有 METAL.eliteChance 换成铁甲重卫
    if (spawner.metalShare > 0 && rand() < METAL.eliteChance) type = METAL.elite;
    const p = spawner.ringPoint(SPAWN.elite);
    return this.makeElite(type, p, this.heir ? this.heir(affixIds) : affixIds); // heir：噩梦 3「精英传承」
  }

  // 在 p 处放一只精英（刷新用；清场阶段读档时也用它把剩下的精英放回来）
  makeElite(type, p, affixIds) {
    const { enemies, run } = this.ctx;
    const e = enemies.spawn(type, p.x, p.y, enemyHpMul(run.time) * ELITE.hpMul, enemyDmgMul(run.time) * ELITE.dmgMul);
    if (!e) return null;
    e.elite = true;
    e.sizeMul = ELITE.sizeMul;
    e.radius *= ELITE.sizeMul;
    e.kbResist = Math.max(e.kbResist, ELITE.knockbackResist);
    e.xpValue *= ELITE.xpMul;
    const ten = TENACITY.elite;
    enemies.setTenacity(e, eliteTenacity(e.def));
    e.frostMax = ten.frostMax;
    e.frostFreeze = ten.frostFreeze;
    e.rim.setVisible(true);
    if (this.affixes) this.affixes.apply(e, affixIds); // 精英词缀（ES-ELITE-01）
    return e;
  }

  spawnBoss(id = this.nextBossId) {
    const { spawner, enemies, run, combat, scene } = this.ctx;
    if (!id) return;
    this.bossFinal = this.nextBossFinal;
    this.bossIndex++;
    const p = spawner.ringPoint(SPAWN.boss);
    const hpMul = enemyHpMul(run.time) * (this.press ? this.press.bossHpMul(this.bossIndex - 1) : 1) * (this.bossHp || 1); // bossHp：秘境的首领另外乘（ES-REALM-01）
    const e = enemies.spawn(id, p.x, p.y, hpMul, enemyDmgMul(run.time));
    if (!e) return;
    this.boss = e;
    this.bossId = id;
    this.color = e.def.color ?? HEX.eyeEmber;
    this.skills = { ...BOSS_SKILLS[id] };
    this.enrage = this.skills.enrage || null; // 狂暴不是技能，单独处理
    delete this.skills.enrage;
    this.enraged = false;
    // 各技能独立计时，开场错开
    this.timers = {};
    for (const k in this.skills) this.timers[k] = this.skills[k].every * (k === 'summon' ? 0.6 : 0.45);
    if (id === 'golem' && Trials.on(run, 'golem')) { delete this.skills.slam; delete this.timers.slam; this.driver = new Golem(this, e); } // 新打法（ES-GOLEM-01 试验）
    if (id === 'tidejelly' && Trials.on(run, 'golem')) { for (const k of ['slam', 'summon']) { delete this.skills[k]; delete this.timers[k]; } this.driver = new Jelly(this, e); } // ES-JELLY-01 试验
    else if (id !== 'golem' && Trials.on(run, 'golem')) this.driver = movesFor(this, e, id); // 另外五个（ES-MOVES-01 试验）
    combat.flash(e.x, e.y, 300, this.color, 0.8, 400);
    scene.cameras.main.shake(300, 0.006);
  }

  bossAI(dt) {
    const e = this.boss;
    if (e.dead) return; // 死亡由 onKill 处理
    const { player, enemies, run, combat } = this.ctx;
    if (e.def.alwaysWet || enemies.allWet) e.wet = Math.max(e.wet, 1); // 水 Boss 一直潮湿
    // 狂暴（多阶段）：血量低于 at → 技能计时加快，加入新技能
    const en = this.enrage;
    if (en && !this.enraged && e.hp <= e.maxHp * en.at) {
      this.enraged = true;
      this.stats.enrages++;
      for (const k in en.add || {}) {
        this.skills[k] = en.add[k];
        this.timers[k] = en.add[k].every * 0.3;
      }
      combat.flash(e.x, e.y, 420, this.color, 0.9, 500);
      combat.shockwave(e.x, e.y, 260, this.color);
      combat.showReaction(e, { name: '狂暴', css: '#ff3b5c' });
      this.ctx.scene.cameras.main.shake(350, 0.008);
    }
    if (this.driver) this.driver.update(dt);
    const sdt = this.enraged ? dt * en.speed : dt;
    for (const k in this.skills) {
      this.timers[k] -= sdt;
      if (this.timers[k] > 0) continue;
      const sk = this.skills[k];
      this.timers[k] = sk.every;
      if (k === 'slam') this.telegraph(player.x, player.y, sk, false);
      else if (k === 'ring') this.ring(e, sk);
      else if (k === 'bolts') {
        this.stats.bolts++;
        for (let i = 0; i < sk.count; i++) {
          const a = rand() * Math.PI * 2;
          const d = i === 0 ? 0 : 60 + rand() * sk.scatter; // 第一个一定在玩家脚下
          this.telegraph(player.x + Math.cos(a) * d, player.y + Math.sin(a) * d, sk, false, true);
        }
      } else if (k === 'blink') this.startBlink(sk);
      else if (k === 'pull') this.startPull(e, sk);
      else if (k === 'summon') {
        for (let i = 0; i < sk.count; i++) {
          const a = (i / sk.count) * Math.PI * 2;
          enemies.spawn(sk.type, e.x + Math.cos(a) * sk.radius, e.y + Math.sin(a) * sk.radius, enemyHpMul(run.time), enemyDmgMul(run.time));
        }
        combat.shockwave(e.x, e.y, sk.radius * 1.4, this.color);
      } else if (k === 'volley') this.volley(e, sk);
      else if (k === 'pools') {
        for (let i = 0; i < sk.count; i++) {
          const a = rand() * Math.PI * 2;
          const d = i === 0 ? 0 : Math.sqrt(rand()) * sk.scatter; // 第一个一定在玩家脚下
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
      this.launch(s, e, a, sk, dmgMul);
    }
    combat.flash(e.x, e.y, e.radius * 2.4, this.color, 0.5, 200);
  }

  launch(s, e, a, sk, dmgMul) {
    s.x = e.x + Math.cos(a) * e.radius * 0.6;
    s.y = e.y + Math.sin(a) * e.radius * 0.6;
    s.vx = Math.cos(a) * sk.speed;
    s.vy = Math.sin(a) * sk.speed;
    s.life = sk.life;
    s.turn = 0;
    s.r = sk.radius;
    s.damage = sk.damage * dmgMul;
    s.chill = sk.chill || 0;
    s.glow.setVisible(true).setTint(this.color).setScale((sk.radius * 4) / 128).setAlpha(0.9);
    s.core.setVisible(true).setScale((sk.radius * 1.3) / 128).setAlpha(1);
  }

  // 环形 / 螺旋弹幕：以 Boss 为中心一圈 count 发；waves 波，每波转 twist 弧度
  ring(e, sk) {
    this.stats.rings++;
    const waves = sk.waves || 1;
    const base = rand() * Math.PI * 2;
    for (let w = 0; w < waves; w++) {
      const fire = () => {
        if (this.boss !== e || e.dead) return;
        const dmgMul = e.damage / e.def.damage;
        for (let i = 0; i < sk.count; i++) {
          const s = this.shots.find((o) => o.life <= 0);
          if (!s) break;
          this.launch(s, e, base + w * (sk.twist || 0) + (i / sk.count) * Math.PI * 2, sk, dmgMul);
        }
        this.ctx.combat.flash(e.x, e.y, e.radius * 2.8, this.color, 0.6, 220);
        this.ctx.combat.shockwave(e.x, e.y, e.radius * 1.6, this.color);
      };
      if (w === 0) fire();
      else this.later.push({ t: w * (sk.waveGap || 0.3), fn: fire });
    }
  }

  updateLater(dt) {
    for (let i = this.later.length - 1; i >= 0; i--) {
      const l = this.later[i];
      l.t -= dt;
      if (l.t > 0) continue;
      this.later.splice(i, 1);
      l.fn();
    }
  }

  // 瞬移：先在玩家附近显示落点（Boss 颜色的圈），warn 秒后 Boss 闪到那里
  startBlink(sk) {
    const { player } = this.ctx;
    const a = rand() * Math.PI * 2;
    const d = randRange(sk.near[0], sk.near[1]);
    this.blinkX = player.x + Math.cos(a) * d;
    this.blinkY = player.y + Math.sin(a) * d;
    this.blinkT = sk.warn;
    this.blinkWarn = sk.warn;
    const m = this.blinkMark;
    const r = (this.boss ? this.boss.radius : 60) * 1.2;
    m.fill.setVisible(true).setPosition(this.blinkX, this.blinkY).setTint(this.color).setScale((r * 2.4) / 128).setAlpha(0.15);
    m.ring.setVisible(true).setPosition(this.blinkX, this.blinkY).setTint(this.color).setScale((r * 2) / 108).setAlpha(0.8);
  }

  updateBlink(dt) {
    if (this.blinkT < 0) return;
    const m = this.blinkMark;
    const e = this.boss;
    this.blinkT -= dt;
    const k = 1 - Math.max(0, this.blinkT) / this.blinkWarn;
    m.fill.setAlpha(0.15 + 0.35 * k);
    m.ring.setAlpha(0.5 + 0.5 * Math.abs(Math.sin(this.blinkT * 16)));
    if (this.blinkT > 0) return;
    this.blinkT = -1;
    m.fill.setVisible(false);
    m.ring.setVisible(false);
    if (!e || e.dead) return;
    const { combat } = this.ctx;
    combat.flash(e.x, e.y, e.radius * 3, this.color, 0.8, 260);
    combat.bolt(e.x, e.y - e.radius, this.blinkX, this.blinkY - e.radius, this.color, 0xffffff, 1.6);
    e.x = this.blinkX;
    e.y = this.blinkY;
    e.kbX = 0;
    e.kbY = 0;
    combat.flash(e.x, e.y, e.radius * 3.4, this.color, 0.9, 320);
    combat.shockwave(e.x, e.y, e.radius * 2, this.color);
    this.stats.blinks++;
  }

  // 引力：time 秒内把玩家往 Boss 拉（玩家走路能顶住，但很吃力）；离 Boss 140 以内不再拉，免得直接撞上去
  startPull(e, sk) {
    this.pullT = sk.time;
    this.pullForce = sk.force;
    this.stats.pulls++;
    this.ctx.combat.flash(e.x, e.y, 360, this.color, 0.7, 400);
    this.ctx.scene.cameras.main.shake(200, 0.004);
    this.pullRings.forEach((r, i) => { r.ph = i / 3; r.setVisible(true).setTint(this.color); });
  }

  updatePull(dt) {
    const e = this.boss;
    if (this.pullT <= 0 || !e || e.dead) {
      if (this.pullRings[0].visible) for (const r of this.pullRings) r.setVisible(false);
      this.pullT = 0;
      return;
    }
    this.pullT -= dt;
    const { player, combat } = this.ctx;
    const dx = e.x - player.x;
    const dy = e.y - player.y;
    const d = Math.hypot(dx, dy) || 1;
    if (d > 140) player.shove((dx / d) * this.pullForce * dt, (dy / d) * this.pullForce * dt);
    // 外观：三圈光环从远处往 Boss 收缩 + 吸入的光点
    for (const r of this.pullRings) {
      r.ph = (r.ph + dt * 1.2) % 1;
      const rad = 420 * (1 - r.ph) + e.radius;
      r.setPosition(e.x, e.y).setScale((rad * 2) / 108).setAlpha(0.55 * r.ph);
    }
    if (fxRand() < 0.6) {
      const a = fxRand() * Math.PI * 2;
      const rr = 160 + fxRand() * 240;
      combat.burst(e.x + Math.cos(a) * rr, e.y + Math.sin(a) * rr, this.color, 1, 'ember', { speed: 20, life: 400, scale: 0.8 });
    }
  }

  updateShots(dt) {
    const { player, combat } = this.ctx;
    const st = dt * this.shotMul;
    for (const s of this.shots) {
      if (s.life <= 0) continue;
      s.life -= st;
      if (s.turn) { const c = Math.cos(s.turn * st), q = Math.sin(s.turn * st), vx = s.vx * c - s.vy * q; s.vy = s.vx * q + s.vy * c; s.vx = vx; } // 会拐弯的弹（ES-MOVES-01）
      s.x += s.vx * st;
      s.y += s.vy * st;
      const pulse = 1 + Math.sin(s.life * 20) * 0.08;
      s.glow.setPosition(s.x, s.y).setScale((s.r * 4 * pulse) / 128);
      s.core.setPosition(s.x, s.y);
      const hit = player.alive && (player.x - s.x) ** 2 + (player.y - s.y) ** 2 < (s.r + player.radius) ** 2;
      if (hit) {
        player.takeDamage(s.damage, 'shot', this.boss ? this.boss.def.name : '首领', s);
        if (s.chill > 0) { player.chill(s.chill, 0.4); this.stats.chills++; } // 霜冠女巫：寒冰弹减速
        combat.burst(s.x, s.y, this.color, 6, 'spark', { speed: 180, life: 260, scale: 0.6 });
      }
      if (hit || s.life <= 0) {
        s.life = 0;
        s.glow.setVisible(false);
        s.core.setVisible(false);
      }
    }
  }

  telegraph(x, y, slam, pool, bolt = false) {
    const s = this.slams.find((o) => o.t < 0);
    if (!s) return;
    s.t = 0;
    s.x = x;
    s.y = y;
    s.slam = slam;
    s.pool = pool;
    s.bolt = bolt;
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
      if ((player.x - s.x) ** 2 + (player.y - s.y) ** 2 < s.slam.radius ** 2) player.takeDamage(s.slam.damage * dmgMul, 'skill', this.boss ? this.boss.def.name : '首领', s);
      if (s.bolt) {
        // 天雷（雷霆君主）：从天上劈下来
        combat.bolt(s.x + (fxRand() - 0.5) * 70, s.y - 460, s.x, s.y, this.color, 0xffffff, 1.6);
        combat.flash(s.x, s.y, s.slam.radius * 2.6, this.color, 0.9, 220);
        combat.shockwave(s.x, s.y, s.slam.radius, this.color);
        continue;
      }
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
    combat.burst(x, y, sk.core ?? HEX.fireCore, 8, 'ember', { speed: 200, life: 420, scale: 0.9 });
    if (!p) return;
    p.color = sk.color ?? HEX.fire; // 毒母的毒池是毒绿，熔岩魔是火
    p.x = x;
    p.y = y;
    p.r = sk.radius;
    p.life = sk.life;
    p.maxLife = sk.life;
    p.damage = sk.damage * dmgMul;
    p.tick = 0;
    p.fill.setVisible(true).setPosition(x, y).setTint(this.color).setScale((sk.radius * 2.3) / 128);
    p.ring.setVisible(true).setPosition(x, y).setTint(p.color).setScale((sk.radius * 2) / 108);
  }

  updatePools(dt) {
    const { player, combat } = this.ctx;
    for (const p of this.pools) {
      if (p.life <= 0) continue;
      p.life -= dt;
      const fade = Math.min(1, p.life / 0.5, (p.maxLife - p.life) / 0.2);
      p.fill.setAlpha((0.42 + Math.sin(p.life * 9) * 0.06) * fade);
      p.ring.setAlpha(0.7 * fade);
      if (fxRand() < 0.35) {
        const a = fxRand() * Math.PI * 2;
        const r = Math.sqrt(fxRand()) * p.r;
        combat.burst(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, p.color, 1, 'ember', { speed: 30, life: 500, scale: 0.8 });
      }
      p.tick -= dt;
      if (p.tick <= 0 && player.alive && (player.x - p.x) ** 2 + (player.y - p.y) ** 2 < p.r ** 2) {
        p.tick = POOL_TICK;
        player.takeDamage(p.damage, 'skill', this.boss ? this.boss.def.name : '首领', p);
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
    this.later.length = 0;
    this.pullT = 0;
    this.blinkT = -1;
    this.blinkMark.fill.setVisible(false);
    this.blinkMark.ring.setVisible(false);
    for (const r of this.pullRings) r.setVisible(false);
  }

  // 由 GameScene 的 onKill 调用：精英 / Boss 死亡掉落
  onKill(e) {
    const { pickups, xp, combat, scene } = this.ctx;
    if (e.elite && !e.extra) pickups.dropChest(e.x, e.y, true); // 精英宝箱 = 遗物三选一
    if (e.elite && this.affixes) this.affixes.onKill(e); // 分裂词缀
    if (e === this.boss) {
      this.boss = null;
      if (this.bossFinal) this.ctx.run.sweep = true; // 关底首领被击败 → 清场阶段：不再出新怪，剩下的全打完才通关（systems/sweep.js）
      this.clearAttacks();
      for (let i = 0; i < BOSS.gemCount; i++) {
        const a = rand() * Math.PI * 2;
        const d = 30 + rand() * 110;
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
