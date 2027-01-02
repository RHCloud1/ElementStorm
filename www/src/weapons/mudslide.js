// 水土合成技能 · 泥石流：每隔一段时间朝敌人最多的方向推出一道扇形泥浪（从脚下往外推进），
// 前沿扫到的敌人：伤害 + 眩晕/强击退（土的特性）+ 潮湿 + 泥浆减速；之后被泥浪推着继续往外走（远离主角）。
// 试验「泥石流留泥」（T-153，config/trials.js mud，默认关；弱在贴身没人管、单次伤害低）：
//   推过的扇形留一条泥带，踩进去减速并持续受伤（不眩晕、不打断、不触发反应）；每浪出手时脚边溅一圈泥，贴身的怪先被推开、陷住一下。
/**
 * @module M03
 * @feature ES-MUD-01
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 试验没打开时一步不多走（不抽随机数、不建图片）；几条泥带叠在一起同一只怪每 tick 只吃一次；推力和减速都 × 韧性
 * @depends config/weapons.js（mudslide.mud）, systems/trials.js（mud）
 * @verify tools/test/check-mud.mjs；tools/test/fusion-weak.mjs（water+earth）
 * @evidence docs/design-v3/weak-fusions.md
 * @completed pending
 */
// 外观：前沿一排泥团（普通混合的深褐色压暗地面 + 水色反光 ADD）+ 飞溅的泥点和水珠，越往外越宽、末端淡出。
import { Pool } from '../core/pool.js';
import { DEPTH } from '../config/game.js';
import { ELEMENTS, GROUND_ON_AIR } from '../config/elements.js';
import { WeaponBase } from './weapon-base.js';
import { fxRand } from '../core/rng.js';
import { inView } from '../core/view.js';
import { Trials } from '../systems/trials.js';
import { skillLabel } from '../systems/ledger.js';

const ADD = Phaser.BlendModes.ADD;
const BLOBS = 13;
const MUD = 0x7a4a22; // 泥浆褐（要比地面亮，才看得出泥浪）

export class Mudslide extends WeaponBase {
  constructor(ctx) {
    super(ctx, 'mudslide');
    this.timer = 0.6;
    const scene = ctx.scene;
    this.waves = new Pool(() => {
      const w = { blobs: [], hit: new Set() };
      for (let i = 0; i < BLOBS; i++) {
        const mud = scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow).setTint(MUD).setVisible(false);
        const glow = scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow + 1).setBlendMode(ADD).setTint(ELEMENTS.earth.color).setVisible(false);
        const shine = scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow + 1).setBlendMode(ADD).setTint(ELEMENTS.water.color).setVisible(false);
        w.blobs.push({ mud, glow, shine });
      }
      return w;
    }, 4);
    this.dirt = ctx.combat.emitter('ember', ELEMENTS.earth.color, { speed: 120, life: 420, scale: 0.8 });
    this.rocks = ctx.combat.emitter('shard', ELEMENTS.earth.color, { speed: 170, life: 450, scale: 0.22 });
    this.drops = ctx.combat.emitter('ember', ELEMENTS.water.core, { speed: 140, life: 360, scale: 0.55 });
    this._near = [];
    this.beds = []; // 泥带（试验 mud）
    this.bedT = 0;
    this.lastMud = new WeakMap();
  }

  get mudOn() { return Trials.on(this.ctx.scene.run, 'mud'); }

  update(dt) {
    const { player } = this.ctx;
    this.timer -= dt;
    if (this.timer <= 0 && player.alive) {
      this.timer = this.stats.cooldown * player.stats.cooldownMul;
      this.launch();
    }
    this.updateWaves(dt);
    if (this.beds.length) this.updateBeds(dt);
  }

  // 朝敌人最多的方向：把附近敌人按方向分 8 份，挑最多的那份
  bestAngle() {
    const { player, enemies } = this.ctx;
    const bins = new Array(8).fill(0);
    for (const e of enemies.list) {
      if (e.dead || !inView(player, e)) continue;
      const dx = e.x - player.x;
      const dy = e.y - player.y;
      if (dx * dx + dy * dy > 500 * 500) continue;
      const a = Math.atan2(dy, dx);
      bins[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8]++;
    }
    let best = 0;
    for (let i = 1; i < 8; i++) if (bins[i] > bins[best]) best = i;
    return best * (Math.PI / 4);
  }

  launch() {
    const w = this.waves.obtain();
    if (!w) return;
    const { player } = this.ctx;
    w.ox = player.x;
    w.oy = player.y;
    w.angle = this.bestAngle();
    w.dist = 20;
    w.hit.clear();
    w.bed = null;
    if (this.mudOn) {
      const m = this.def.mud, bed = (o) => { const b = { ox: w.ox, oy: w.oy, angle: w.angle, half: this.def.halfAngle, dist: w.dist, life: m.life, tickT: 0, laid: 0, spots: [], ...o }; this.beds.push(b); return b; };
      this.brace();
      w.bed = bed();
      if (m.ringR > 0) this.splash(bed({ half: Math.PI, dist: m.ringR * this.area, done: true }));
    }
    for (const b of w.blobs) {
      b.mud.setVisible(true);
      b.glow.setVisible(true);
      b.shine.setVisible(true);
    }
  }

  release(w) {
    for (const b of w.blobs) {
      b.mud.setVisible(false);
      b.glow.setVisible(false);
      b.shine.setVisible(false);
    }
    this.waves.release(w);
  }

  updateWaves(dt) {
    const { player, grid, combat } = this.ctx;
    const d = this.def;
    const area = player.stats.areaMul;
    const travel = d.travel * this.reach;
    const dmg = this.stats.damage * player.stats.damageMul;
    this.waves.forEachActive((w) => {
      w.dist += d.speed * dt;
      if (w.bed) this.lay(w.bed, Math.min(w.dist, travel), area);
      const k = w.dist / travel;
      const fade = Math.min(1, (1 - k) / 0.2);
      const half = d.halfAngle;
      // 前沿泥团
      for (let i = 0; i < BLOBS; i++) {
        const a = w.angle - half + (2 * half * i) / (BLOBS - 1);
        const wob = Math.sin(w.dist * 0.05 + i * 1.7) * 8;
        const x = w.ox + Math.cos(a) * (w.dist + wob);
        const y = w.oy + Math.sin(a) * (w.dist + wob);
        const size = (40 + w.dist * 0.07) * area;
        const b = w.blobs[i];
        b.mud.setPosition(x, y).setScale((size * 2.4) / 128, (size * 1.9) / 128).setAlpha(0.9 * fade);
        b.glow.setPosition(x, y).setScale((size * 2.2) / 128).setAlpha(0.35 * fade);
        b.shine.setPosition(x, y - size * 0.25).setScale((size * 1.1) / 128).setAlpha(0.45 * fade);
        const r = fxRand();
        if (r < 0.3) this.dirt.emitParticleAt(x, y, 1);
        else if (r < 0.45) this.rocks.emitParticleAt(x, y, 1);
        else if (r < 0.6) this.drops.emitParticleAt(x, y, 1);
      }
      // 前沿扫到的敌人：命中一次（伤害 + 土的眩晕/击退 + 潮湿 + 减速），之后跟着泥浪往外推
      const ux = Math.cos(w.angle);
      const uy = Math.sin(w.angle);
      for (const e of grid.queryCircle(w.ox, w.oy, w.dist + d.band, this._near)) {
        if (e.dead || e.high) continue;
        const dx = e.x - w.ox;
        const dy = e.y - w.oy;
        const r = Math.hypot(dx, dy);
        if (r < w.dist - d.band) continue;
        let da = Math.atan2(dy, dx) - w.angle;
        da = Math.atan2(Math.sin(da), Math.cos(da));
        if (Math.abs(da) > half) continue;
        if (!w.hit.has(e)) {
          w.hit.add(e);
          this.hit(e, dmg, w.ox, w.oy, 120, { ground: true });
          if (e.dead) continue;
          combat.status.wet(e);
          e.fieldSlow = Math.max(e.fieldSlow, d.slow);
          e.fieldSlowT = d.slowTime;
        }
        // 往外推
        const rx = dx / (r || 1);
        const ry = dy / (r || 1);
        e.x += rx * d.speed * d.carry * e.ccMul * dt; // × 韧性
        e.y += ry * d.speed * d.carry * e.ccMul * dt;
      }
      if (w.dist >= travel) { if (w.bed) w.bed.done = true; this.release(w); }
    });
  }

  // 出手前把贴身的怪往外推一把；冲刺中的推不动（T-082），首领按韧性打折
  brace() {
    const { player, grid, enemies, combat } = this.ctx, m = this.def.mud;
    for (const e of grid.queryCircle(player.x, player.y, m.braceR * this.area, this._near)) {
      if (e.dead || e.dashing) continue;
      enemies.hitReact(e, player.x, player.y, m.brace);
      if (m.stuck > 0) combat.status.stun(e, m.stuck);
    }
  }

  // 脚边溅开的一圈泥：一次铺好
  splash(bed) {
    this.spots ||= this.newSpots();
    for (const [r, n] of [[0, 1], [0.42, 6], [0.8, 12]]) for (let i = 0; i < n; i++) {
      const s = this.spots.obtain();
      if (!s) return;
      const a = ((i + r) * Math.PI * 2) / n, d = bed.dist * r * (0.95 + fxRand() * 0.1), size = bed.dist * (1.02 + fxRand() * 0.16);
      bed.spots.push(this.spot(s, bed.ox + Math.cos(a) * d, bed.oy + Math.sin(a) * d, size, MUD, 0.62, false));
    }
  }

  newSpots() { return new Pool(() => this.ctx.scene.add.image(0, 0, 'glow').setDepth(DEPTH.shadow - 1), 260); }

  // 泥浪走到哪，泥就铺到哪：每 56 像素一排
  lay(bed, dist, area) {
    bed.dist = dist;
    if (dist - bed.laid < 56) return;
    bed.laid = dist;
    this.spots ||= this.newSpots();
    bed.rows = (bed.rows || 0) + 1;
    const half = this.def.halfAngle, n = Math.max(1, Math.round((2 * half * dist) / 74));
    for (let i = 0; i < n; i++) {
      const s = this.spots.obtain();
      if (!s) return;
      const a = bed.angle - half + (2 * half * (i + 0.5)) / n, r = dist - 14 + fxRand() * 20, size = (180 + fxRand() * 40) * area;
      const x = bed.ox + Math.cos(a) * r, y = bed.oy + Math.sin(a) * r;
      bed.spots.push(this.spot(s, x, y, size, MUD, 0.7, false));
      const g = this.spots.obtain(), blue = (i + bed.rows) % 3 === 0; // 上面一层反光：土黄为主，隔两团一点水光
      if (g) bed.spots.push(this.spot(g, x + (fxRand() - 0.5) * 30, y - 6, size * (blue ? 0.32 : 0.5), blue ? ELEMENTS.water.color : ELEMENTS.earth.color, blue ? 0.34 : 0.3, true));
    }
  }

  spot(s, x, y, size, tint, alpha, add) {
    s.a0 = alpha;
    return s.setPosition(x, y).setScale(size / 128, (size * 0.72) / 128).setTint(tint).setBlendMode(add ? ADD : Phaser.BlendModes.NORMAL).setAlpha(alpha);
  }

  updateBeds(dt) {
    const { grid, combat } = this.ctx, m = this.def.mud;
    this.bedT += dt;
    for (let i = this.beds.length - 1; i >= 0; i--) {
      const b = this.beds[i];
      if (b.done) b.life -= dt; // 泥浪推完才开始数
      const fade = Math.min(1, Math.max(0, b.life / 0.6));
      if (fade < 1) for (const s of b.spots) s.setAlpha(s.a0 * fade);
      b.tickT -= dt;
      if (b.tickT <= 0 && b.life > 0) {
        b.tickT += m.tick;
        const dmg = m.damage * this.dmgNow, src = combat.hitSrc;
        combat.hitSrc = skillLabel(this);
        for (const e of grid.queryCircle(b.ox, b.oy, b.dist, this._near)) {
          if (e.dead) continue;
          let da = Math.atan2(e.y - b.oy, e.x - b.ox) - b.angle;
          da = Math.atan2(Math.sin(da), Math.cos(da));
          if (Math.abs(da) > b.half) continue;
          const last = this.lastMud.get(e); // 怪会回收再用，按编号认
          if (last && last.serial === e.serial && this.bedT < last.at) continue;
          this.lastMud.set(e, { serial: e.serial, at: this.bedT + m.tick - 0.02 });
          e.fieldSlow = Math.max(e.fieldSlow, m.slow);
          e.fieldSlowT = Math.max(e.fieldSlowT, m.tick + 0.1);
          combat.damage(e, combat.aloft(e) ? dmg * GROUND_ON_AIR : dmg, { fx: 'earth', small: true, weapon: this, color: ELEMENTS.earth.text });
        }
        combat.hitSrc = src;
      }
      if (b.life <= 0) { for (const s of b.spots) this.spots.release(s); this.beds.splice(i, 1); }
    }
  }

  destroy() {
    this.waves.forEachActive((w) => this.release(w));
    for (const b of this.beds) for (const s of b.spots) this.spots.release(s);
    this.beds.length = 0;
  }
}
