// 冰 · 霜棱环：冰锥持续环绕玩家旋转（没有冷却），接触伤害并叠寒冷，叠满冻结（近身）。
// 用户 12-12：冰有点弱 → 冰锥能挡住飞行道具（远程怪的弹、Boss 的弹幕碰到冰锥就碎掉），伤害 +15%。
// 咏唱加速（冷却缩减）让冰锥转得更快、对同一只怪多补几下伤害（ES-HASTE-02）；法术范围放大环绕半径和冰锥；多重施法加冰锥数量。
// 外观：冰锥贴图(shard) 沿切线方向 + 光晕 + 偶尔掉落的冰晶，ADD 叠加；融合后换成融合元素色。
// 毒冰棱（冰毒，mod toxMist；用户：毒直接没了，视觉很重要）：每根冰锥裹着黑绿毒雾（普通混合压暗 + 毒绿光），
// 身后拖着毒雾尾巴、不断往上冒毒泡；冰锥扫过的一圈每 0.5 秒给圈上的敌人叠中毒。
import { DEPTH } from '../config/game.js';
import { WeaponBase } from './weapon-base.js';
import { ELEMENTS } from '../config/elements.js';
import { blockCircle } from '../systems/shotblock.js';
import { fxRand } from '../core/rng.js';

const ADD = Phaser.BlendModes.ADD;
const MAX_SHARDS = 10;
/**
 * 冷却缩短时同一只怪也多挨几下（负责人 2027-01-02 同意；以前转得再快，同一只怪 0.45 秒也最多挨一下，满级站着打没有用）。
 * 完整的那一下照旧：0.45 秒一次，推、寒冷、冻结都不变。冷却缩短多少就按比例「欠」多少下，欠满一下，下一枚冰锥擦过时补上：
 * 只有伤害，不推、不冻、不叠寒冷、不触发反应、不加元素累积。满级打中会把怪冻在圈外一点点，所以补的这一下多够 ICE_EXTRA.reach。
 * @module M03
 * @feature ES-HASTE-02
 * @owner Claude
 * @status REVIEW
 * @contract 没有冷却加成时和原来完全一样；推、寒冷、冻结每只怪还是最多 0.45 秒一次；补的下数 = 完整的下数 ×（1/冷却 − 1）；冰的融合一起吃到
 * @depends M02（咏唱加速）, systems/skill-numbers.js, systems/combat.js opts.bare
 * @verify tools/test/check-haste-card.mjs
 * @evidence pending
 * @completed pending
 */
const ONLY_DMG = { noTrait: true, noReact: true, bare: true };
export const ICE_EXTRA = { reach: 34 }; // 补的那一下比平常多够多远（冻结那一推大约就是这么远）；对照时改这里（T-190）
const EXTRA_WITHIN = 1.2; // 完整的一下过后多少秒内可以补，走远了就不算
const EXTRA_MAX = 2;      // 最多欠几下

export class Orbit extends WeaponBase {
  // 技能词缀「复制」（ES-AFFIX-01）：冰棱还没到上限，数量 +1 才有用
  countRoom() {
    return this.stats.count + this.ctx.player.stats.projectileBonus + this.mod('countAdd', 0) < MAX_SHARDS;
  }

  constructor(ctx) {
    super(ctx, 'orbit');
    this.angle = 0;
    this.time = 0;
    this.tintedAs = null;
    const scene = ctx.scene;
    this.shards = [];
    for (let i = 0; i < MAX_SHARDS; i++) {
      const s = scene.add.image(0, 0, 'shard').setDepth(DEPTH.projectile + 1).setBlendMode(ADD).setVisible(false);
      s.halo = scene.add.image(0, 0, 'glow').setDepth(DEPTH.projectile).setBlendMode(ADD)
        .setAlpha(0.35).setVisible(false);
      // 毒冰棱：黑绿毒雾（普通混合，压暗）+ 毒绿光 + 尾巴
      s.mist = scene.add.image(0, 0, 'glow').setDepth(DEPTH.projectile - 1).setBlendMode(ADD).setVisible(false);
      s.tox = scene.add.image(0, 0, 'glow').setDepth(DEPTH.projectile).setBlendMode(ADD).setVisible(false);
      s.tail = scene.add.image(0, 0, 'glow').setDepth(DEPTH.projectile - 1).setVisible(false);
      this.shards.push(s);
    }
    this._near = [];
  }

  // 颜色随融合元素变化：变了才重新着色
  applyTint() {
    const pal = this.palette;
    if (this.tintedAs === pal) return;
    this.tintedAs = pal;
    for (const s of this.shards) {
      if (this.fused || this.fusion) s.setTexture('shard').setBlendMode(ADD).setTint(pal.color);
      else s.setTexture('ice-prism').setBlendMode(Phaser.BlendModes.NORMAL).clearTint();
      s.halo.setTint(pal.accent);
    }
    this.dust = this.ctx.combat.emitter('ember', pal.core, { speed: 25, life: 420, scale: 0.5 });
  }

  // 冰潮环：寒潮——一圈快速扩散的冰波，范围内敌人先潮湿、再吃冰元素命中 → 冻结反应
  frostNova(player) {
    const { grid, combat, scene } = this.ctx;
    const R = this.mod('novaRadius', 220) * this.area;
    const dmg = this.stats.damage * player.stats.damageMul * 0.6;
    for (const e of grid.queryCircle(player.x, player.y, R, this._near)) {
      if (e.dead) continue;
      combat.status.wet(e);
      this.hit(e, dmg, player.x, player.y, 80, { small: true });
    }
    if (!this.novaImg) this.novaImg = scene.add.image(0, 0, 'wave').setDepth(DEPTH.effect - 1).setBlendMode(Phaser.BlendModes.ADD);
    const img = this.novaImg.setVisible(true).setPosition(player.x, player.y).setTint(this.palette.accent).setScale(0.1).setAlpha(1);
    scene.tweens.add({ targets: img, scale: R / 118, alpha: 0, duration: 380, ease: 'Quad.easeOut', onComplete: () => img.setVisible(false) });
    combat.burst(player.x, player.y, 0xffffff, 10, 'shard', { speed: 320, life: 420, scale: 0.28 });
  }

  update(dt) {
    const { player, grid } = this.ctx;
    this.applyTint();
    const novaGap = this.mod('frostNova', 0);
    if (novaGap > 0 && player.alive) {
      this.novaT = (this.novaT ?? novaGap) - dt;
      if (this.novaT <= 0) {
        this.novaT = novaGap * player.stats.cooldownMul;
        this.frostNova(player);
      }
    }
    const st = this.stats;
    const ps = player.stats;
    const count = Math.min(MAX_SHARDS, st.count + ps.projectileBonus + this.mod('countAdd', 0));
    const orbit = st.orbit * this.area * this.mod('orbitMul', 1);
    const scale = this.def.shardScale * Math.sqrt(this.area) * this.mod('sizeMul', 1);
    const hitR = this.def.shardRadius * scale;
    const dmg = st.damage * ps.damageMul;
    this.time += dt;
    this.angle += (st.spin / ps.cooldownMul) * dt;

    this.toxBand(dt, orbit, hitR, dmg * (this.fusion?.dmgMul ?? 1));
    if (this.mod('lanceEvery', 0) > 0) this.updateLance(dt, count, orbit, scale);
    const near = this._near;
    for (let i = 0; i < MAX_SHARDS; i++) {
      const s = this.shards[i];
      const lanced = this.lance && i === count - 1; // 射出去的那枚：环上留下真实缺口（不显示、不伤害、不挡弹）
      const on = i < count && player.alive && !lanced;
      s.setVisible(on);
      s.halo.setVisible(on);
      const tox = on && this.mod('toxMist', false);
      s.mist.setVisible(tox);
      s.tox.setVisible(tox);
      s.tail.setVisible(tox);
      if (!on) continue;

      const a = this.angle + (i / count) * Math.PI * 2;
      const x = player.x + Math.cos(a) * orbit;
      const y = player.y + Math.sin(a) * orbit;
      // 纯冰竖立绕行，折射面随自转收放。融合沿用切向冰锥。中心严格贴合碰撞点。
      s.setPosition(x, y);
      if (this.fused || this.fusion) s.setRotation(a + Math.PI).setScale(scale);
      else s.setRotation(.17 * Math.sin(a * 2)).setScale(scale * (.31 + .045 * Math.cos(a * 3)), scale * .285);
      s.halo.setPosition(x, y).setScale((hitR * 3) / 128);
      if (fxRand() < 0.15) this.dust.emitParticleAt(x, y, 1);
      if (tox) this.drawTox(s, x, y, a, orbit, hitR);
      this.blockShots(x, y, hitR);

      const owe = 1 / ps.cooldownMul - 1; // 每挨一下完整的，欠几下（见 ONLY_DMG）
      if (owe > 0) for (const e of grid.queryCircle(x, y, hitR + ICE_EXTRA.reach, near)) {
        if (e.dead || !(e.orbitOwe >= 0.999) || this.time - e.orbitLast < this.def.hitInterval * ps.cooldownMul || this.time - e.orbitNext > EXTRA_WITHIN - this.def.hitInterval) continue;
        e.orbitOwe -= 1;
        e.orbitLast = this.time;
        this.hit(e, dmg, player.x, player.y, 0, ONLY_DMG);
      }
      grid.queryCircle(x, y, hitR, near);
      for (const e of near) {
        if (e.dead || this.time < e.orbitNext) continue;
        e.orbitNext = this.time + this.def.hitInterval;
        e.orbitLast = this.time;
        if (owe > 0) e.orbitOwe = Math.min(EXTRA_MAX, (e.orbitOwe || 0) + owe);
        if (this.time - (this.lastImpact ?? -9) > 1.6) this.lastImpact = this.time; // 冰阵命中短亮（第六轮：每 1.6 秒最多亮一次）
        this.hit(e, dmg, player.x, player.y, this.mod('knockback', 60));
        // 满级：被冰锥打中短暂冻结（带冻结特效）
        if (!e.dead && this.level >= this.def.levels.length) this.ctx.combat.status.freeze(e, this.def.maxFreeze);
        if (!e.dead && this.mod('frostEvery', 0) > 0) this.frostBranch(e);
      }
    }
  }

  // 冰专精「凝霜」（ES-SPEC-01）：同一敌人每被冰锥命中 frostEvery 次额外叠 1 层寒冷，单敌冷却 frostGap 秒；
  // 生效时敌人身上一枝霜枝折亮（短促冰晶）。计数按敌人对象记，回收重生时用 serial 判断重置。
  frostBranch(e) {
    if (e.frostSer !== e.serial) { e.frostSer = e.serial; e.frostHits = 0; e.frostNext = 0; }
    e.frostHits++;
    if (e.frostHits < this.mod('frostEvery', 3) || this.time < e.frostNext) return;
    e.frostHits = 0;
    e.frostNext = this.time + this.mod('frostGap', 1);
    this.ctx.combat.status.chill(e, 1);
    this.frostExtra = (this.frostExtra || 0) + 1; // 测试脚本读取
    this.ctx.combat.burst(e.x, e.y - 6, ELEMENTS.ice.core, 3, 'shard', { speed: 120, life: 260, scale: 0.22 });
  }

  // 挡飞行道具（冰的特殊效果，systems/shotblock.js）：碰到冰锥的敌方子弹直接碎掉
  blockShots(x, y, hitR) {
    this.blocked = (this.blocked || 0) + blockCircle(this.ctx.scene, x, y, hitR);
  }

  // 毒冰棱：冰锥外面裹一团黑绿毒雾 + 毒绿光，身后拖一段毒雾尾巴，不断冒毒泡
  drawTox(s, x, y, a, orbit, hitR) {
    const P = ELEMENTS.poison;
    if (!this.bubbles) {
      this.bubbles = this.ctx.combat.emitter('ember', P.core, { speed: 22, life: 700, scale: 0.6, gravityY: -40 });
      this.drips = this.ctx.combat.emitter('ember', P.color, { speed: 15, life: 500, scale: 0.5, gravityY: 90 });
    }
    const pulse = 1 + Math.sin(this.time * 6 + a * 3) * 0.08;
    s.setTint(0xa9e4ff); // 冰锥保留冰蓝，毒绿在外面的雾和光里（负责人 12-24：两种颜色都留）
    s.halo.setTint(P.color);
    s.mist.setPosition(x, y).setTint(P.color).setScale((hitR * 4.4 * pulse) / 128).setAlpha(0.42); // 发光毒雾团
    s.tox.setPosition(x, y).setTint(P.color).setScale((hitR * 2.8 * pulse) / 128).setAlpha(0.8);
    const ta = a - 0.32; // 尾巴落后一点（顺着旋转方向的反方向）
    s.tail.setPosition(this.ctx.player.x + Math.cos(ta) * orbit, this.ctx.player.y + Math.sin(ta) * orbit)
      .setTint(0x3d7a1c).setScale((hitR * 2.8) / 128, (hitR * 1.9) / 128).setRotation(ta).setAlpha(0.55);
    if (fxRand() < 0.35) this.bubbles.emitParticleAt(x + (fxRand() - 0.5) * hitR, y + (fxRand() - 0.5) * hitR, 1);
    if (fxRand() < 0.15) this.drips.emitParticleAt(x, y, 1);
  }

  // 毒冰棱：冰锥扫过的那一圈（环带）每 0.5 秒给圈上的敌人叠一层中毒
  toxBand(dt, orbit, hitR, dmg) {
    if (!this.mod('toxMist', false)) return;
    this.bandT = (this.bandT ?? 0) - dt;
    if (this.bandT > 0) return;
    this.bandT = 0.5;
    const { player, grid, combat } = this.ctx;
    const inner = Math.max(0, orbit - hitR - 14);
    const outer = orbit + hitR + 14;
    for (const e of grid.queryCircle(player.x, player.y, outer, this._near)) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - player.x, e.y - player.y);
      if (d < inner) continue;
      combat.traits.poison(e, dmg * this.mod('bandMul', 0.6), 5);
    }
  }

  // 被融合消耗时清理画面上的残留对象
  /**
   * 冰攻（觉醒路线 ice.offense）：裂晶 → 棱枪（设计指导 §2，框架版，正式版暂不发卡）。
   * 每 lanceEvery 秒，如果 lanceRange 内有冻住的敌人，就把环上最后一枚冰锥射过去（飞行期间环上缺一枚：不伤害、不挡弹）；
   * 命中后碎裂，从命中点朝飞行方向扇射 fanCount 道碎晶（每道打第一个碰到的敌人）。二觉：冰锥穿透路上的敌人，碎晶更多更远。
   * 没有冻结目标时冰锥留在环上。外观是占位（沿用冰锥贴图 + combat.streak），演出交给 M06。
   * @module M03
   * @feature ES-ICE-01.a
   * @owner Claude（主要开发者，直接推 main）
   * @status IN_PROGRESS
   * @contract 只射向冻结目标；飞行期间环上真的少一枚；每道碎晶最多打一个敌人；冰锥飞完一定回到环上
   * @depends M01/ice.offense, M04/hit
   * @verify tools/test/check-frame.mjs（ice）
   * @evidence pending
   * @completed pending
   */
  updateLance(dt, count, orbit, scale) {
    const { player, grid, enemies, scene, combat } = this.ctx;
    if (!this.lanceImg) {
      this.lanceImg = scene.add.image(0, 0, 'shard').setDepth(DEPTH.projectile).setVisible(false);
      this.lanceT = this.lanceT ?? 1;
      this.lances = this.lances || 0;
      this.fanHits = this.fanHits || 0;
    }
    const L = this.lance;
    if (L) {
      const step = 720 * dt;
      const dx = L.tx - L.x;
      const dy = L.ty - L.y;
      const dd = Math.hypot(dx, dy) || 1;
      const ux = dx / dd;
      const uy = dy / dd;
      const nx = L.x + ux * Math.min(step, dd);
      const ny = L.y + uy * Math.min(step, dd);
      const dmg = this.stats.damage * player.stats.damageMul;
      // 棱枪：沿途穿透
      if (this.mod('lancePierce', 0)) {
        for (const e of grid.queryCircle(nx, ny, 30, this._near)) {
          if (e.dead || L.hit.has(e.serial)) continue;
          L.hit.add(e.serial);
          this.hit(e, dmg * this.mod('lanceMul', 2.5) * 0.5, L.x, L.y, 40);
        }
      }
      L.x = nx;
      L.y = ny;
      this.lanceImg.setVisible(true).setPosition(nx, ny).setRotation(Math.atan2(uy, ux) + Math.PI / 2).setScale(scale * 1.2).setTint(this.palette.core);
      const t = L.target;
      const arrived = dd <= step || (t && !t.dead && t.serial === L.serial && Math.hypot(t.x - nx, t.y - ny) < t.radius + 10);
      if (arrived) {
        if (t && !t.dead && t.serial === L.serial && !L.hit.has(t.serial)) this.hit(t, dmg * this.mod('lanceMul', 2.5), L.x - ux * 10, L.y - uy * 10, 80);
        this.shatter(nx, ny, Math.atan2(uy, ux), dmg);
        this.lance = null;
        this.lanceImg.setVisible(false);
      }
      return;
    }
    this.lanceT -= dt;
    if (this.lanceT > 0 || !player.alive || count < 2) return;
    const R = this.mod('lanceRange', 320) * this.area;
    let best = null;
    let bestD = R;
    for (const e of grid.queryCircle(player.x, player.y, R, this._near)) {
      if (e.dead || !(e.frozen > 0)) continue;
      const d = Math.hypot(e.x - player.x, e.y - player.y);
      if (d < bestD) { bestD = d; best = e; }
    }
    if (!best) { this.lanceT = 0.25; return; }
    this.lanceT = this.mod('lanceEvery', 2) * player.stats.cooldownMul;
    const a = this.angle + ((count - 1) / count) * Math.PI * 2;
    this.lance = { x: player.x + Math.cos(a) * orbit, y: player.y + Math.sin(a) * orbit, tx: best.x, ty: best.y, target: best, serial: best.serial, hit: new Set() };
    this.lances++;
  }

  // 碎裂：朝飞行方向扇射碎晶（每道打第一个碰到的敌人）
  shatter(x, y, ang, dmg) {
    const { grid, combat } = this.ctx;
    const n = this.mod('fanCount', 5);
    const len = this.mod('fanLen', 170) * this.area;
    const spread = 0.9;
    const cand = grid.queryCircle(x, y, len + 20, this._near).filter((e) => !e.dead);
    const used = new Set();
    for (let k = 0; k < n; k++) {
      const a = ang + (n === 1 ? 0 : (k / (n - 1) - 0.5) * spread);
      const ux = Math.cos(a);
      const uy = Math.sin(a);
      let hitE = null;
      let hitT = len;
      for (const e of cand) {
        if (used.has(e.serial)) continue;
        const t = (e.x - x) * ux + (e.y - y) * uy;
        if (t < 0 || t > hitT) continue;
        const px = x + ux * t - e.x;
        const py = y + uy * t - e.y;
        if (px * px + py * py > (e.radius + 8) ** 2) continue;
        hitT = t;
        hitE = e;
      }
      combat.streak(x, y, x + ux * hitT, y + uy * hitT, this.palette.core);
      if (hitE) {
        used.add(hitE.serial);
        this.fanHits++;
        if (!hitE.dead) this.hit(hitE, dmg * this.mod('fanMul', 0.8), x, y, 50);
      }
    }
    combat.burst(x, y, this.palette.core, 10, 'shard', { speed: 260, life: 380, scale: 0.25 });
  }

  formStats() {
    if (!(this.mod('lanceEvery', 0) > 0)) return null;
    return `裂晶射出 ${this.lances || 0} 次，碎晶命中 ${this.fanHits || 0} 次`;
  }

  destroy() {
    if (this.lanceImg) this.lanceImg.setVisible(false);
    this.lance = null;
    for (const s of this.shards) {
      s.setVisible(false);
      s.halo.setVisible(false);
      s.mist.setVisible(false);
      s.tox.setVisible(false);
      s.tail.setVisible(false);
    }
  }
}
