// 地图道具：定时在玩家附近刷出（磁铁 / 护盾 / 回复 / 炸弹），碰到生效。数值在 config/pickups.js。
// 外观：外圈光晕 + 光环 + 图标，上下浮动、呼吸；快消失时闪烁；拾取时闪光 + 飘字。
import { Pool } from '../core/pool.js';
import { DEPTH, FONT } from '../config/game.js';
import { PICKUPS, PICKUP_SPAWN } from '../config/pickups.js';
import { enemyHpMul } from '../config/enemies.js';
import { weightedSample, randRange } from '../core/math.js';
import { rand, fxRand } from '../core/rng.js';

const ADD = Phaser.BlendModes.ADD;

export class PickupSystem {
  constructor(scene, player, combat, xp, run) {
    this.scene = scene;
    this.player = player;
    this.combat = combat;
    this.xp = xp;
    this.run = run;
    this.timer = PICKUP_SPAWN.first;
    this.pool = new Pool(() => {
      const it = scene.add.image(0, 0, 'item_magnet').setDepth(DEPTH.gem + 2);
      it.glow = scene.add.image(0, 0, 'glow').setDepth(DEPTH.gem + 1).setBlendMode(ADD);
      it.ring = scene.add.image(0, 0, 'ring').setDepth(DEPTH.gem + 1).setBlendMode(ADD);
      return it;
    }, 10);
    this.pool.name = 'pickups';
    this.list = Object.entries(PICKUPS).filter(([id, def]) => def.weight > 0 && !(id === 'magnet' && xp.auto)).map(([id, def]) => ({ id, def, weight: def.weight }));
    this.label = scene.add.text(0, 0, '', {
      fontFamily: FONT, fontSize: '30px', fontStyle: 'bold', color: '#ffffff', stroke: '#0a0814', strokeThickness: 5,
    }).setOrigin(0.5).setDepth(DEPTH.damageText + 2).setVisible(false).setPadding(12);
    this.time = 0;
  }

  update(dt) {
    this.time += dt;
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = randRange(PICKUP_SPAWN.interval[0], PICKUP_SPAWN.interval[1]);
      if (this.pool.active.filter((it) => it.kind !== 'chest').length < PICKUP_SPAWN.maxOnMap) this.spawn();
    }

    const p = this.player;
    const r2 = PICKUP_SPAWN.collectRadius ** 2;
    this.pool.forEachActive((it) => {
      it.life -= dt;
      const bob = Math.sin(this.time * 3 + it.seed) * 6;
      const pulse = 1 + Math.sin(this.time * 5 + it.seed) * 0.08;
      const blink = it.life < 5 && Math.floor(it.life * 6) % 2 === 0 ? 0.25 : 1;
      it.setPosition(it.bx, it.by + bob).setAlpha(blink);
      it.glow.setPosition(it.bx, it.by + bob).setScale(1.1 * pulse).setAlpha(0.5 * blink);
      it.ring.setPosition(it.bx, it.by + bob).setScale(0.62 * pulse).setAlpha(0.7 * blink);
      if (p.alive && (p.x - it.bx) ** 2 + (p.y - it.by) ** 2 < r2) {
        this.apply(it.kind, it.def, it);
        this.combat.flash(it.bx, it.by, 160, it.def.color, 0.9, 260);
        this.release(it);
      } else if (it.life <= 0) {
        this.release(it);
      }
    });

    if (this.labelT > 0) {
      this.labelT -= dt;
      this.label.setPosition(p.x, p.y - 80 - (1.2 - this.labelT) * 30).setAlpha(Math.min(1, this.labelT / 0.3));
      if (this.labelT <= 0) this.label.setVisible(false);
    }
  }

  spawn() {
    const pick = weightedSample(this.list, 1)[0];
    const a = rand() * Math.PI * 2;
    const d = randRange(PICKUP_SPAWN.distance[0], PICKUP_SPAWN.distance[1]);
    this.place(pick.id, pick.def, this.player.x + Math.cos(a) * d, this.player.y + Math.sin(a) * d * 1.2, PICKUP_SPAWN.life);
  }

  // 精英 / Boss 掉落宝箱，60 秒不消失。relic：精英宝箱（拾取 = 遗物三选一）；否则拾取 = 一次免费升级
  dropChest(x, y, relic = false) {
    const it = this.place('chest', PICKUPS.chest, x, y, 60);
    if (it) it.relic = relic;
    this.chestEvent = true;
  }

  // T-040 场上还没捡的宝箱（继续游戏用）：相对主角的位置、剩余寿命、遗物标记。其他道具不存
  saveChests() {
    const p = this.player;
    const out = [];
    this.pool.forEachActive((it) => {
      if (it.kind === 'chest' && it.life > 0) out.push({ dx: Math.round(it.bx - p.x), dy: Math.round(it.by - p.y), life: Math.round(it.life * 100) / 100, relic: !!it.relic });
    });
    return out;
  }

  // 按快照放回（旧快照没有这个字段 = 不放，不猜数量）；剩余寿命照存档，不重置
  loadChests(list) {
    if (!Array.isArray(list)) return;
    const p = this.player;
    for (const c of list) {
      if (!(c.life > 0)) continue;
      const it = this.place('chest', PICKUPS.chest, p.x + (c.dx || 0), p.y + (c.dy || 0), c.life);
      if (it) it.relic = !!c.relic;
    }
    this.chestEvent = false;
  }

  place(kind, def, x, y, life) {
    const it = this.pool.obtain();
    if (!it) return null;
    it.relic = false;
    const pick = { id: kind, def };
    it.kind = pick.id;
    it.def = pick.def;
    it.bx = x;
    it.by = y;
    it.life = life;
    it.seed = fxRand() * 10;
    it.setTexture(pick.def.icon).setTint(0xffffff);
    it.glow.setTint(pick.def.color).setVisible(true);
    it.ring.setTint(pick.def.color).setVisible(true);
    return it;
  }

  release(it) {
    it.glow.setVisible(false);
    it.ring.setVisible(false);
    this.pool.release(it);
  }

  apply(kind, def, it) {
    const p = this.player;
    if (kind === 'magnet') {
      this.xp.magnetAll();
    } else if (kind === 'shield') {
      p.addShield(def.time);
    } else if (kind === 'heal') {
      p.heal(p.stats.maxHp * def.ratio);
    } else if (kind === 'chest') {
      // 精英宝箱：遗物三选一（ES-RELIC-01，GameScene 下一帧打开；遗物满了改成免费升级）；Boss 宝箱：一次免费升级
      this.chestEvent = true; // T-040：GameScene 这一帧立刻拍快照（捡过的箱子不会在续局时重生）
      if (it && it.relic && this.scene.relics && !this.scene.relics.full) this.scene.relicPending = (this.scene.relicPending || 0) + 1;
      else this.xp.pending++;
    } else if (kind === 'bomb') {
      const dmg = def.damage * enemyHpMul(this.run.time);
      const view = this.scene.cameras.main.worldView;
      for (const e of this.combat.enemies.list.slice()) {
        if (e.dead || !view.contains(e.x, e.y)) continue;
        this.combat.damage(e, dmg, { fromX: p.x, fromY: p.y, knockback: def.knockback, color: '#ffd27a', fx: 'fire', src: '炸弹（道具）' });
      }
      this.combat.flash(p.x, p.y, 900, def.color, 0.55, 420);
      this.combat.shockwave(p.x, p.y, 520, def.color);
      this.scene.cameras.main.shake(160, 0.008);
    }
    this.label.setText(def.name).setColor('#' + def.color.toString(16).padStart(6, '0')).setVisible(true);
    this.labelT = 1.2;
  }
}
