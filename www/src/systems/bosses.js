// 精英怪与 Boss：按时间刷出精英（普通怪的强化版，必掉宝箱）；每 5 分钟一个 Boss（先石巨人），负责 Boss 的技能循环。
// 数值在 config/bosses.js；Boss 本体是 config/enemies.js 里带 boss: true 的敌人，移动/碰撞/受伤仍走 enemy-manager。
// HUD 读取 this.boss（血条）和 this.warnT（"BOSS 来袭"提示）。
import { ELITE, BOSS, BOSS_SKILLS } from '../config/bosses.js';
import { ENEMIES, enemyHpMul, enemyDmgMul } from '../config/enemies.js';
import { DEPTH } from '../config/game.js';
import { HEX } from '../config/palette.js';
import { randRange } from '../core/math.js';

const ADD = Phaser.BlendModes.ADD;

export class BossDirector {
  constructor(ctx) {
    this.ctx = ctx; // { scene, enemies, spawner, combat, player, run, xp, pickups }
    this.eliteT = ELITE.firstAt;
    this.bossIndex = 0;
    this.boss = null;
    this.warnT = 0;
    this.slams = [];
    const scene = ctx.scene;
    for (let i = 0; i < 3; i++) {
      const fill = scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow).setTint(HEX.hp).setBlendMode(ADD).setVisible(false);
      const ring = scene.add.image(0, 0, 'ring').setDepth(DEPTH.shadow).setTint(HEX.hp).setBlendMode(ADD).setVisible(false);
      this.slams.push({ fill, ring, t: -1 });
    }
  }

  get nextBossAt() {
    return BOSS.every * (this.bossIndex + 1);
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
    e.rim.setVisible(true);
  }

  spawnBoss() {
    const { spawner, enemies, run, combat, scene } = this.ctx;
    const id = BOSS.order[this.bossIndex % BOSS.order.length];
    this.bossIndex++;
    const p = spawner.ringPoint();
    const e = enemies.spawn(id, p.x, p.y, enemyHpMul(run.time), enemyDmgMul(run.time));
    if (!e) return;
    this.boss = e;
    this.bossId = id;
    this.skills = BOSS_SKILLS[id];
    this.slamT = 2.5;
    this.summonT = this.skills.summon.every * 0.6;
    combat.flash(e.x, e.y, 300, HEX.eyeEmber, 0.8, 400);
    scene.cameras.main.shake(300, 0.006);
  }

  bossAI(dt) {
    const e = this.boss;
    if (e.dead) return; // 死亡由 onKill 处理
    const { player, enemies, run } = this.ctx;
    const sk = this.skills;
    // 砸地：在玩家脚下画预警圈，warn 秒后落下
    this.slamT -= dt;
    if (this.slamT <= 0) {
      this.slamT = sk.slam.every;
      this.telegraph(player.x, player.y, sk.slam);
    }
    // 召唤一圈小怪
    this.summonT -= dt;
    if (this.summonT <= 0) {
      this.summonT = sk.summon.every;
      const s = sk.summon;
      for (let i = 0; i < s.count; i++) {
        const a = (i / s.count) * Math.PI * 2;
        enemies.spawn(s.type, e.x + Math.cos(a) * s.radius, e.y + Math.sin(a) * s.radius, enemyHpMul(run.time), enemyDmgMul(run.time));
      }
      this.ctx.combat.shockwave(e.x, e.y, s.radius * 1.4, HEX.eyeEmber);
    }
  }

  telegraph(x, y, slam) {
    const s = this.slams.find((o) => o.t < 0);
    if (!s) return;
    s.t = 0;
    s.x = x;
    s.y = y;
    s.slam = slam;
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
      if (s.t >= s.slam.warn) {
        s.t = -1;
        s.fill.setVisible(false);
        s.ring.setVisible(false);
        // 落地：圈内的玩家受伤
        if ((player.x - s.x) ** 2 + (player.y - s.y) ** 2 < s.slam.radius ** 2) {
          player.takeDamage(s.slam.damage * (this.boss ? this.boss.damage / this.boss.def.damage : 1));
        }
        combat.shockwave(s.x, s.y, s.slam.radius, HEX.eyeEmber);
        combat.flash(s.x, s.y, s.slam.radius * 2.2, HEX.eyeEmber, 0.6, 260);
        combat.burst(s.x, s.y, 0x8b7a6a, 12, 'shard', { speed: 260, life: 450, scale: 0.3 });
        scene.cameras.main.shake(140, 0.007);
      }
    }
  }

  // 由 GameScene 的 onKill 调用：精英 / Boss 死亡掉落
  onKill(e) {
    const { pickups, xp, combat, scene } = this.ctx;
    if (e.elite) pickups.dropChest(e.x, e.y);
    if (e === this.boss) {
      this.boss = null;
      for (const s of this.slams) {
        s.t = -1;
        s.fill.setVisible(false);
        s.ring.setVisible(false);
      }
      for (let i = 0; i < BOSS.gemCount; i++) {
        const a = Math.random() * Math.PI * 2;
        const d = 30 + Math.random() * 110;
        xp.drop(e.x + Math.cos(a) * d, e.y + Math.sin(a) * d, BOSS.gemValue);
      }
      pickups.dropChest(e.x, e.y);
      combat.flash(e.x, e.y, 500, HEX.eyeEmber, 0.9, 600);
      combat.shockwave(e.x, e.y, 320, HEX.gold);
      combat.burst(e.x, e.y, HEX.eyeEmber, 20, 'spark', { speed: 400, life: 500, scale: 1.1 });
      scene.cameras.main.shake(400, 0.01);
    }
  }

  get bossName() {
    return this.boss ? ENEMIES[this.bossId].name : '';
  }
}
