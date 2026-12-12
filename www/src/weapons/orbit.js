// 冰 · 霜棱环：冰锥持续环绕玩家旋转（没有冷却），接触伤害并叠寒冷，叠满冻结（近身）。
// 用户 12-12：冰有点弱 → 冰锥能挡住飞行道具（远程怪的弹、Boss 的弹幕碰到冰锥就碎掉），伤害 +15%。
// 咏唱加速（冷却缩减）让冰锥转得更快；法术范围放大环绕半径和冰锥；多重施法加冰锥数量。
// 外观：冰锥贴图(shard) 沿切线方向 + 光晕 + 偶尔掉落的冰晶，ADD 叠加；融合后换成融合元素色。
// 毒冰棱（冰毒，mod toxMist；用户：毒直接没了，视觉很重要）：每根冰锥裹着黑绿毒雾（普通混合压暗 + 毒绿光），
// 身后拖着毒雾尾巴、不断往上冒毒泡；冰锥扫过的一圈每 0.5 秒给圈上的敌人叠中毒。
import { DEPTH } from '../config/game.js';
import { WeaponBase } from './weapon-base.js';
import { ELEMENTS } from '../config/elements.js';

const ADD = Phaser.BlendModes.ADD;
const MAX_SHARDS = 10;

export class Orbit extends WeaponBase {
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
      s.setTint(pal.color);
      s.halo.setTint(pal.accent);
    }
    this.dust = this.ctx.combat.emitter('ember', pal.core, { speed: 25, life: 420, scale: 0.5 });
  }

  // 冰潮环：寒潮——一圈快速扩散的冰波，范围内敌人先潮湿、再吃冰元素命中 → 冻结反应
  frostNova(player) {
    const { grid, combat, scene } = this.ctx;
    const R = this.mod('novaRadius', 220) * player.stats.areaMul;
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
    const orbit = st.orbit * ps.areaMul * this.mod('orbitMul', 1);
    const scale = 1.15 * Math.sqrt(ps.areaMul) * this.mod('sizeMul', 1);
    const hitR = this.def.shardRadius * scale;
    const dmg = st.damage * ps.damageMul;
    this.time += dt;
    this.angle += (st.spin / ps.cooldownMul) * dt;

    this.toxBand(dt, orbit, hitR, dmg * (this.fusion?.dmgMul ?? 1));
    const near = this._near;
    for (let i = 0; i < MAX_SHARDS; i++) {
      const s = this.shards[i];
      const on = i < count && player.alive;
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
      // 棱晶尖端指向旋转方向（贴图尖端朝上，所以 +π）
      s.setPosition(x, y).setRotation(a + Math.PI).setScale(scale);
      s.halo.setPosition(x, y).setScale((hitR * 3) / 128);
      if (Math.random() < 0.15) this.dust.emitParticleAt(x, y, 1);
      if (tox) this.drawTox(s, x, y, a, orbit, hitR);
      this.blockShots(x, y, hitR);

      grid.queryCircle(x, y, hitR, near);
      for (const e of near) {
        if (e.dead || this.time < e.orbitNext) continue;
        e.orbitNext = this.time + this.def.hitInterval;
        this.hit(e, dmg, player.x, player.y, this.mod('knockback', 60));
        // 满级：被冰锥打中短暂冻结（带冻结特效）
        if (!e.dead && this.level >= this.def.levels.length) this.ctx.combat.status.freeze(e, this.def.maxFreeze);
      }
    }
  }

  // 挡飞行道具：碰到冰锥的敌方子弹（远程怪 systems/behaviors.js、Boss 弹幕 systems/bosses.js）直接碎掉
  blockShots(x, y, hitR) {
    const scene = this.ctx.scene;
    const lists = [scene.behaviors?.shots, scene.bosses?.shots];
    for (const list of lists) {
      if (!list) continue;
      for (const s of list) {
        if (!(s.life > 0)) continue;
        const r = (s.radius ?? s.r ?? 10) + hitR;
        if ((s.x - x) ** 2 + (s.y - y) ** 2 > r * r) continue;
        s.life = 0;
        s.glow.setVisible(false);
        s.core.setVisible(false);
        this.ctx.combat.burst(s.x, s.y, this.palette.core, 6, 'shard', { speed: 160, life: 300, scale: 0.18 });
        this.blocked = (this.blocked || 0) + 1; // 测试脚本读取
      }
    }
  }

  // 毒冰棱：冰锥外面裹一团黑绿毒雾 + 毒绿光，身后拖一段毒雾尾巴，不断冒毒泡
  drawTox(s, x, y, a, orbit, hitR) {
    const P = ELEMENTS.poison;
    if (!this.bubbles) {
      this.bubbles = this.ctx.combat.emitter('ember', P.core, { speed: 22, life: 700, scale: 0.6, gravityY: -40 });
      this.drips = this.ctx.combat.emitter('ember', P.color, { speed: 15, life: 500, scale: 0.5, gravityY: 90 });
    }
    const pulse = 1 + Math.sin(this.time * 6 + a * 3) * 0.08;
    s.setTint(0xc8f27a); // 冰锥本身染成淡毒绿（毒冰）
    s.halo.setTint(P.color);
    s.mist.setPosition(x, y).setTint(P.color).setScale((hitR * 4.4 * pulse) / 128).setAlpha(0.42); // 发光毒雾团
    s.tox.setPosition(x, y).setTint(P.color).setScale((hitR * 2.8 * pulse) / 128).setAlpha(0.8);
    const ta = a - 0.32; // 尾巴落后一点（顺着旋转方向的反方向）
    s.tail.setPosition(this.ctx.player.x + Math.cos(ta) * orbit, this.ctx.player.y + Math.sin(ta) * orbit)
      .setTint(0x3d7a1c).setScale((hitR * 2.8) / 128, (hitR * 1.9) / 128).setRotation(ta).setAlpha(0.55);
    if (Math.random() < 0.35) this.bubbles.emitParticleAt(x + (Math.random() - 0.5) * hitR, y + (Math.random() - 0.5) * hitR, 1);
    if (Math.random() < 0.15) this.drips.emitParticleAt(x, y, 1);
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
  destroy() {
    for (const s of this.shards) {
      s.setVisible(false);
      s.halo.setVisible(false);
      s.mist.setVisible(false);
      s.tox.setVisible(false);
      s.tail.setVisible(false);
    }
  }
}
