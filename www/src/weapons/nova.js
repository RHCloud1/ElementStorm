// 水 · 潮汐环：周期性以自身为中心扩散水波，扫过的敌人受到伤害、被向外推开并潮湿（范围）。
// 外观：水波环贴图(wave) ADD 叠加，扩散时边缘甩出水珠；融合后换成融合元素色。
// 沸腾潮汐（水火，mod boilFx；用户：火直接没了）：水环内侧再叠一圈火环（火色、稍小、稍慢），环上不断冒火苗和白色蒸汽。
import { Pool } from '../core/pool.js';
import { DEPTH } from '../config/game.js';
import { WeaponBase } from './weapon-base.js';
import { ELEMENTS } from '../config/elements.js';
import { fxRand } from '../core/rng.js';

const ADD = Phaser.BlendModes.ADD;
const WAVE_TEX_RADIUS = 118; // wave 贴图里亮边的半径（256 贴图）
const DROPS_PER_FRAME = 3;
// 水毒 · 蚀潮（T-010）：节奏和范围是 Codex 首测值；mul 是浪 / 潭 / 毒浪对基础伤害的倍数（Claude 先定，等 Codex 调；融合 dmgMul 另乘）
const TIDE = { every: 2.25, expand: 1.55, r0: 24, r1: 248, band: 23, push: 290, poolMax: 4, poolMinR: 65, poolGap: 94, poolLife: 3.85,
  jetTime: 0.98, jetLen: 205, jetW0: 28, jetW1: 95, gap: 0.5, mul: { wave: 1, pool: 0.5, jet: 0.8 } };

export class Nova extends WeaponBase {
  constructor(ctx) {
    super(ctx, 'nova');
    this.timer = 0.6;
    this.queue = 0;      // 本轮还要发出的水波数
    this.gapTimer = 0;
    this.nextId = 1;
    const scene = ctx.scene;
    this.pool = new Pool(() => {
      const w = scene.add.image(0, 0, 'wave').setDepth(DEPTH.effect - 1).setBlendMode(ADD);
      w.fire = scene.add.image(0, 0, 'wave').setDepth(DEPTH.effect - 2).setBlendMode(ADD).setVisible(false); // 沸腾潮汐的火环
      return w;
    }, 8);
    this._near = [];
  }

  update(dt) {
    const { player } = this.ctx;
    this.time = (this.time || 0) + dt;
    if (this.surgeFx) this.surgeFx = this.surgeFx.filter((h) => this.time - h.at < 0.72);
    if (this.mod('tide', false)) { this.updateTide(dt); return; } // 水毒 · 蚀潮：独立的一套水波
    if (player.alive) {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.timer = this.stats.cooldown * player.stats.cooldownMul;
        this.queue = this.stats.waves + player.stats.projectileBonus + this.mod('wavesAdd', 0);
        this.gapTimer = 0;
        this.castFirst = true; // 水攻：每轮第一道照常整圈
        this.round = (this.round || 0) + 1; // 叠浪（T-008）：轮次 / 本轮第几道 / 本轮总道数
        this.seq = 0;
        this.roundWaves = this.queue;
        this.tideHits = this.mod('ebb', null) ? new Map() : null; // 退潮：本轮被浪打中的怪（serial → 敌人）
      }
      if (this.queue > 0) {
        this.gapTimer -= dt;
        if (this.gapTimer <= 0) {
          this.emit();
          this.queue--;
          this.gapTimer = this.def.waveGap;
          // 水专精「叠浪」（ES-SPEC-01）：这一轮最后一道波发出后 echoDelay 秒追加一道近浪（近浪本身不再触发补浪）
          if (this.queue === 0 && this.mod('echoDelay', 0) > 0) this.echoT = this.mod('echoDelay', 0.45);
        }
      }
      if (this.echoT > 0) {
        this.echoT -= dt;
        if (this.echoT <= 0) this.emit(true);
      }
    }
    this.updateWaves(dt);
    if (this.ebbs) this.updateEbb(dt);
  }

  emit(echo = false) {
    const w = this.pool.obtain();
    if (!w) return;
    const { player } = this.ctx;
    const s = this.stats;
    w.id = this.nextId++;
    w.t = 0;
    w.maxR = s.radius * this.area * this.mod('radiusMul', 1);
    w.dmg = s.damage * player.stats.damageMul;
    w.kb = s.knockback * this.mod('knockMul', 1);
    w.drops = this.ctx.combat.emitter('ember', this.palette.accent, { speed: 90, life: 360, scale: 0.6 });
    w.echo = echo;
    w.round = this.round || 0;
    w.seq = echo ? 4 : (this.seq = (this.seq || 0) + 1);
    w.total = this.roundWaves || 1;
    w.tideHits = this.tideHits;
    (w.seen || (w.seen = new Set())).clear(); // T-007：每道浪自己记已经结算过的敌人（按 serial，对象池复用也不串）
    if (echo) { // 近浪：更紧、更亮，半径 / 伤害打折，击退不减
      w.maxR *= this.mod('echoRadius', 0.65);
      w.dmg *= this.mod('echoMul', 0.5);
      this.echoes = (this.echoes || 0) + 1; // 测试脚本读取
    }
    // 水攻（聚流）：除了每轮第一道，水波收成扇形，冲向潮湿敌人最多的方向，更远更痛
    w.cone = null;
    if (this.mod('surgeHalf', 0) > 0 && !this.castFirst && !echo) {
      w.cone = { a: this.surgeDir(w.maxR * this.mod('surgeRange', 1.35)), half: this.mod('surgeHalf', 0.6) };
      w.maxR *= this.mod('surgeRange', 1.35);
      w.dmg *= this.mod('surgeMul', 1.6);
      this.surges = (this.surges || 0) + 1;
    }
    this.castFirst = false;
    w.setPosition(player.x, player.y).setScale(0.05).setAlpha(1).setVisible(true).setTint(echo ? this.palette.core : this.palette.color);
    if (this.mod('boilFx', false)) {
      const { combat } = this.ctx;
      if (!this.flames) {
        this.flames = combat.emitter('ember', ELEMENTS.fire.color, { speed: 40, life: 520, scale: 1.0, gravityY: -220 });
        this.flameCores = combat.emitter('ember', ELEMENTS.fire.core, { speed: 30, life: 320, scale: 0.6, gravityY: -240 });
        this.steam = combat.emitter('glow', 0x6f7c88, { speed: 30, life: 700, scale: 0.3, gravityY: -70 }); // 蒸汽（ADD 叠加，用偏暗的灰才不会太亮）
      }
      w.fire.setVisible(true).setTint(ELEMENTS.fire.color).setScale(0.05).setAlpha(1);
    }
  }

  updateWaves(dt) {
    const { player, grid } = this.ctx;
    const near = this._near;
    const T = this.def.expandTime;
    if (this.surgeG) this.surgeG.clear();
    this.pool.forEachActive((w) => {
      w.t += dt;
      const k = Math.min(1, w.t / T);
      const ease = 1 - (1 - k) * (1 - k); // 先快后慢
      const r = w.maxR * ease;
      const px = player.x;
      const py = player.y;
      w.setPosition(px, py).setScale(r / WAVE_TEX_RADIUS).setAlpha(w.cone ? 0 : k < 0.6 ? 0.95 : 0.95 * (1 - (k - 0.6) / 0.4));
      if (w.cone) this.drawSurge(w, px, py, r, k);

      // 边缘甩水珠
      for (let i = 0; i < DROPS_PER_FRAME; i++) {
        const a = fxRand() * Math.PI * 2;
        w.drops.emitParticleAt(px + Math.cos(a) * r, py + Math.sin(a) * r, 1);
      }
      // 沸腾潮汐：内侧火环 + 火苗 + 蒸汽
      if (w.fire.visible) {
        const rf = r * 0.86;
        w.fire.setPosition(px, py).setScale(rf / WAVE_TEX_RADIUS).setAlpha((k < 0.5 ? 1 : 1 - (k - 0.5) / 0.5) * 0.95);
        for (let i = 0; i < 4; i++) {
          const a = fxRand() * Math.PI * 2;
          const rr = rf * (0.9 + fxRand() * 0.15);
          const roll = fxRand();
          const em = roll < 0.5 ? this.flames : roll < 0.75 ? this.flameCores : this.steam;
          em.emitParticleAt(px + Math.cos(a) * rr, py + Math.sin(a) * rr, 1);
        }
      }

      // 冲击波扫到的敌人（每道波对每个敌人只命中一次）
      grid.queryCircle(px, py, r, near);
      for (const e of near) {
        if (e.dead || w.seen.has(e.serial)) continue;
        if (w.cone) {
          let d = Math.atan2(e.y - py, e.x - px) - w.cone.a;
          while (d > Math.PI) d -= Math.PI * 2;
          while (d < -Math.PI) d += Math.PI * 2;
          if (Math.abs(d) > w.cone.half + Math.atan2(e.radius, Math.max(r, 1))) continue;
        }
        w.seen.add(e.serial);
        this.surgeHit(w, e, px, py);
        if (w.tideHits && !e.dead) w.tideHits.set(e.serial, e);
        // 深渊潮汐（暗水）：被冲到的敌人陷入深渊减速
        const ns = this.mod('novaSlow', 0);
        if (ns > 0 && !e.dead) {
          e.fieldSlow = Math.max(e.fieldSlow, ns);
          e.fieldSlowT = Math.max(e.fieldSlowT, this.mod('novaSlowTime', 2));
        }
      }

      if (k >= 1) {
        if (w.cone && this.mod('crestBurst', 0) > 0) this.crest(w, px, py);
        w.fire.setVisible(false);
        if (w.tideHits && !w.echo && w.seq >= w.total && w.tideHits.size) this.startEbb(w);
        w.tideHits = null;
        this.pool.release(w);
      }
    });
  }

  /**
   * 暗水 · 深渊潮汐的退潮（负责人 12-23 选定；数值在 config/fusions.js void+water 的 mods.ebb，REVIEW）：
   * 每轮最后一道浪到头 delay 秒后，本轮被浪打中的怪在 time 秒内被拽向主角，停在 ring（× 范围）那一圈；圈内的不动。
   * @module M03
   * @feature ES-FUSE-11
   * @owner Claude（主要开发者，直接推 main）
   * @status REVIEW
   * @contract 每轮最多一次；每只最多拽 maxMove（精英一半，首领和冲刺中的不动）；绝不拽进圈内；退潮不产生新浪、不触发叠浪；百分比伤害只在停住时结算一次
   * @depends M04/hit（opts.pctHp）
   * @verify tools/test/check-ebb.mjs
   * @evidence pending
   * @completed pending
   */
  startEbb(w) {
    const C = this.mod('ebb', null);
    (this.ebbs || (this.ebbs = [])).push({ t: -C.delay, hits: w.tideHits, r0: w.maxR, dmg: w.dmg * C.mul, C });
  }

  updateEbb(dt) {
    const { player, combat } = this.ctx;
    const g = this.ebbG || (this.ebbG = this.ctx.scene.add.graphics().setDepth(DEPTH.effect - 1).setBlendMode(ADD));
    g.clear();
    for (let i = this.ebbs.length - 1; i >= 0; i--) {
      const b = this.ebbs[i], C = b.C;
      const was = Math.max(0, b.t);
      b.t += dt;
      if (b.t <= 0) continue;
      const step = Math.min(b.t, C.time) - was;
      const ring = C.ring * this.area;
      const live = (e, serial) => !e.dead && e.serial === serial;
      for (const [serial, e] of b.hits) {
        if (!live(e, serial) || e.boss || e.dashing) continue;
        const dx = player.x - e.x, dy = player.y - e.y, d = Math.hypot(dx, dy);
        if (d <= ring) continue;
        const v = Math.min(d - ring, (C.maxMove * e.ccMul * step) / C.time); // × 韧性（精英一半或更少）
        e.kbX = e.kbY = 0; // 浪的击退余势到此为止，不然和退潮互相抵消
        e.x += (dx / d) * v;
        e.y += (dy / d) * v;
      }
      const k = Math.min(1, b.t / C.time);
      const r = Math.max(ring, b.r0 + (ring - b.r0) * k * k);
      const f = Math.min(1, k * 4);
      g.lineStyle(22, this.palette.accent, 0.22 * f).strokeCircle(player.x, player.y, r);
      g.lineStyle(7, this.palette.color, 0.7 * f).strokeCircle(player.x, player.y, r);
      g.lineStyle(2, this.palette.core, 0.9 * f).strokeCircle(player.x, player.y, r - 5);
      if (k < 1) continue;
      this.ebbs.splice(i, 1);
      this.ebbCount = (this.ebbCount || 0) + 1; // 测试脚本读取
      combat.shockwave(player.x, player.y, ring, this.palette.core);
      this.newCast();
      for (const [serial, e] of b.hits) if (live(e, serial)) this.hit(e, b.dmg, player.x, player.y, 0, { small: true, pctHp: C.pct });
    }
    if (!this.ebbs.length) g.clear();
  }

  /**
   * 水毒 · 蚀潮（Codex 首批融合试映 docs/art/fusion-review-01.md T-010，节奏 / 范围是 Codex 首测值，伤害倍数 TIDE.mul 是 Claude 先定的）：
   *   水波每 2.25 秒一轮（× 冷却），约 1.55 秒从 24 扩到 248（× 范围），浪头 ±23 像素内的敌人受伤、潮湿、中毒（融合双元素），每道浪第一次碰到时轻推 290；
   *   浪头碰到的敌人处留下毒潭（浪半径 > 65 时，和未用过的毒潭间距 ≥ 94，每轮最多 4 处，半径 34–50，留存 3.85 秒），潭里的敌人持续受伤；
   *   后面的浪扫过更早的毒潭时把它炸开（消耗一次），向外卷成扇形毒浪（0.98 秒推进 205，半宽 28 → 95），毒浪不再生成毒潭；
   *   浪 / 潭 / 毒浪对同一个目标共用 0.5 秒间隔。
   * 表现数据：tideWaves / tidePools / tideJets（ElementArt → fx-ports tide 绘制）。
   * @module M03
   * @feature ES-FUSE-10
   * @owner Claude（主要开发者，直接推 main；设计 Codex）
   * @status REVIEW
   * @contract 每轮最多 4 个毒潭；每个毒潭最多炸一次；毒浪不生成毒潭；同一目标 0.5 秒内最多受一次蚀潮伤害；原地不动也能生成毒潭
   * @depends M04/hit（融合双元素：潮湿 + 中毒）
   * @verify tools/test/check-water.mjs（tide）
   * @evidence pending
   * @completed pending
   */
  updateTide(dt) {
    const { player, grid, enemies } = this.ctx;
    const C = TIDE;
    const t = this.time;
    const area = this.area;
    const waves = this.tideWaves || (this.tideWaves = []);
    let pools = this.tidePools || (this.tidePools = []);
    let jets = this.tideJets || (this.tideJets = []);
    if (player.alive) {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.timer = C.every * player.stats.cooldownMul;
        this.tideSeq = (this.tideSeq || 0) + 1;
        waves.push({ x: player.x, y: player.y, start: t, laid: 0, pushed: new Set(), id: this.tideSeq, u: 0, r: C.r0 * area });
        this.newCast();
      }
    }
    const poolLife = (this.tidePoolLife = C.poolLife + this.mod('poolLifeAdd', 0)), far = 1 + this.mod('jetFar', 0), jetTime = C.jetTime * far; // 蚀潮成长（ES-GROW-01）：潭留多久、毒浪冲多远（快慢不变）
    pools = this.tidePools = pools.filter((p) => t - p.start < poolLife && (!p.spent || t - p.spent < 0.28));
    for (let i = waves.length - 1; i >= 0; i--) if (t - waves[i].start >= C.expand) waves.splice(i, 1);
    jets = this.tideJets = jets.filter((j) => t - j.start < jetTime);
    const base = this.stats.damage * player.stats.damageMul;
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    for (const w of waves) {
      w.u = (t - w.start) / C.expand;
      w.r = (C.r0 + (C.r1 - C.r0) * (1 - (1 - w.u) ** 1.6)) * area;
      for (const e of grid.queryCircle(w.x, w.y, w.r + C.band, this._near)) {
        if (e.dead || Math.abs(dist(e, w) - w.r) >= C.band) continue;
        this.tideHit(e, base * C.mul.wave, w.x, w.y);
        if (e.dead || w.pushed.has(e.serial)) continue;
        w.pushed.add(e.serial);
        if (w.laid < C.poolMax && w.r > C.poolMinR * area && !pools.some((p) => !p.spent && dist(p, e) < C.poolGap)) {
          const a = Math.atan2(e.y - w.y, e.x - w.x);
          pools.push({ x: e.x, y: e.y, a, start: t, id: w.id, r: (34 + 16 * (0.5 + 0.5 * Math.sin(a * 7 + w.id))) * Math.sqrt(area), spent: 0 });
          w.laid++;
          this.tidePoolCount = (this.tidePoolCount || 0) + 1; // 测试脚本读取
        }
        if (!e.boss) {
          const d = dist(e, w) || 1, k = C.push * (e.elite ? 0.5 : 1);
          e.kbX = (k * (e.x - w.x)) / d;
          e.kbY = (k * (e.y - w.y)) / d;
        }
      }
      for (const p of pools) {
        if (p.id >= w.id || p.spent || Math.abs(dist(p, w) - w.r) >= C.band + 2) continue;
        p.spent = t;
        jets.push({ ox: p.x, oy: p.y, a: Math.atan2(p.y - w.y, p.x - w.x), start: t, u: 0, x: p.x, y: p.y, width: C.jetW0 });
        this.tideJetCount = (this.tideJetCount || 0) + 1;
      }
    }
    for (const j of jets) {
      j.u = (t - j.start) / jetTime;
      const v = Math.max(0, (j.u - 0.12) / 0.88), d = C.jetLen * far * area * (1 - (1 - v) ** 1.45);
      j.x = j.ox + Math.cos(j.a) * d;
      j.y = j.oy + Math.sin(j.a) * d;
      j.width = (C.jetW0 + v * (C.jetW1 - C.jetW0)) * area;
      const ca = Math.cos(j.a), sa = Math.sin(j.a);
      for (const e of grid.queryCircle(j.x, j.y, j.width + 40, this._near)) {
        if (e.dead) continue;
        const x = e.x - j.x, y = e.y - j.y, side = y * ca - x * sa, along = x * ca + y * sa;
        if (Math.abs(side) < j.width && Math.abs(along + side * side * 0.005) < 33) this.tideHit(e, base * C.mul.jet, j.ox, j.oy);
      }
    }
    for (const p of pools) {
      if (p.spent) continue;
      for (const e of grid.queryCircle(p.x, p.y, p.r, this._near)) if (!e.dead) this.tideHit(e, base * C.mul.pool, p.x, p.y);
    }
  }

  // 蚀潮伤害：同一目标 0.5 秒一次（按 serial 区分新一代敌人）
  tideHit(e, dmg, x, y) {
    if (e.tideSer !== e.serial) { e.tideSer = e.serial; e.tideNext = 0; }
    if (this.time < e.tideNext) return;
    e.tideNext = this.time + TIDE.gap;
    this.hit(e, dmg, x, y, 0, { small: true });
  }

  /**
   * 潮汐环叠浪（Codex 首批试映 docs/art/fusion-review-01.md T-007 / T-008）：
   *   T-007：每道浪对每只敌人只结算一次（以前用敌人身上单个 novaHit 记最近浪号，相邻浪交替覆盖，30 帧下一轮能打 19 次）。
   *   T-008（只对未融合的潮汐环；融合配方单独调平）：按敌人独立计数，和潮湿分开存
   *     单浪（本轮只发 1 道）：首中 100%（击退 55%、头顶留水滴），紧接下一轮再中 130%（完整击退、破滴），随后清空；漏一轮重来
   *     多浪：同轮第 1 / 2 / 3+ 道 100% / 130% / 170%，非末浪击退 22%，末浪完整击退
   *     专精近浪：同轮已中三道主浪的敌人，近浪由 50% 提到 100%（引爆水滴），完整击退
   * 表现数据：w.seq（第几道，近浪 = 4）、e.surgeMark（水滴留到什么时候）、this.surgeFx（命中水花事件）由 ElementArt 画。
   * @module M03
   * @feature ES-WATER-02
   * @owner Claude（主要开发者，直接推 main）
   * @status REVIEW
   * @contract 每道浪每只敌人最多一次；叠浪计数按 serial 区分新一代敌人；融合后的潮汐环不吃叠浪倍率；近浪不再触发近浪
   * @depends M04/hit, M06/ElementArt.wave
   * @verify tools/test/check-water.mjs
   * @evidence pending
   * @completed pending
   */
  surgeHit(w, e, px, py) {
    const time = this.time || 0;
    let mul = 1;
    let k = 1;
    let n = 1;
    if (!this.fused && !this.fusion) {
      if (e.surgeSer !== e.serial) { e.surgeSer = e.serial; e.surgeN = 0; e.surgeRound = -9; e.surgeMark = 0; e.pushN = 0; e.pushAt = -9; }
      const single = w.total === 1;
      if (w.echo) {
        n = e.surgeRound === w.round && e.surgeN >= 3 ? 4 : 0;
        mul = n === 4 ? 2 : 1; // × echoMul 0.5 → 100%
        k = this.mod('echoPush', 1);
        e.surgeMark = 0;
      } else {
        if (single) n = e.surgeN === 1 && e.surgeRound === w.round - 1 ? 2 : 1;
        else n = e.surgeRound === w.round ? Math.min(3, e.surgeN + 1) : 1;
        e.surgeN = single && n === 2 ? 0 : n; // 单浪破滴后清空
        e.surgeRound = w.round;
        mul = [0, 1, 1.3, 1.7][n];
        k = single ? (n === 1 ? 0.55 : 1) : (w.seq >= w.total ? 1 : 0.22);
        const R = this.stats.radius * this.area;
        e.surgeMark = single && n === 1 ? time + this.stats.cooldown + 0.45
          : !single && (w.seq < w.total || (this.spec && n === 3 && Math.hypot(e.x - px, e.y - py) <= R * this.mod('echoRadius', 0.65))) ? time + 0.65 : 0;
      }
      if (k >= 0.5) { // 真往外推的那一下（轮里最后一道 / 回浪）：同一只怪接连被推，越推越近（ES-MAIN-01）
        const T = this.def.tire;
        if (time - e.pushAt > T.rest) e.pushN = 0;
        k *= Math.max(T.min, T.mul ** e.pushN);
        e.pushN++;
        e.pushAt = time;
      }
      const fx = this.surgeFx || (this.surgeFx = []);
      if (n >= 2 && fx.length < 24) fx.push({ x: e.x, y: e.y, at: time, n, boom: n === 4 || (single && n === 2 && !w.echo) });
    }
    this.surgeStats = this.surgeStats || { hits: 0 };
    this.surgeStats.hits++;
    this.hit(e, w.dmg * mul, px, py, w.kb * k);
  }

  /**
   * 水攻（觉醒路线 water.offense）：聚流 → 破浪（设计指导 §2，框架版，正式版暂不发卡）。
   * 每轮第一道水波照常整圈（保留首波挂湿）；之后的水波收成扇形（半角 surgeHalf），朝潮湿敌人最多的方向（没有潮湿的就朝最密），
   * 射程 × surgeRange、伤害 × surgeMul。二觉：扇形水波到头时在波峰三处炸开水压爆裂（crestBurst × 基础伤害）。
   * 代价：背面只有第一道水波覆盖。外观是占位（扇形描边），演出交给 M06。
   * @module M03
   * @feature ES-WATER-01.a
   * @owner Claude（主要开发者，直接推 main）
   * @status IN_PROGRESS
   * @contract 首波一定整圈；扇形波只打扇形里的敌人、每道波每个敌人一次；波峰爆裂每道波最多一次
   * @depends M01/water.offense, M04/hit
   * @verify tools/test/check-frame.mjs（water）
   * @evidence pending
   * @completed pending
   */
  surgeDir(R) {
    const { player, grid } = this.ctx;
    const near = grid.queryCircle(player.x, player.y, R, this._near2 || (this._near2 = []));
    let best = Math.atan2(player.facingY || 0, player.facingX || 1);
    let bestN = 0;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      let n = 0;
      for (const e of near) {
        if (e.dead) continue;
        let d = Math.atan2(e.y - player.y, e.x - player.x) - a;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        if (Math.abs(d) <= 0.5) n += e.wet > 0 ? 3 : 1;
      }
      if (n > bestN) { bestN = n; best = a; }
    }
    return best;
  }

  drawSurge(w, px, py, r, k) {
    if (!this.surgeG) this.surgeG = this.ctx.scene.add.graphics().setDepth(DEPTH.effect - 1).setBlendMode(ADD);
    const g = this.surgeG;
    g.lineStyle(8, this.palette.color, 0.85 * (1 - k * 0.6));
    g.beginPath();
    g.arc(px, py, r, w.cone.a - w.cone.half, w.cone.a + w.cone.half);
    g.strokePath();
  }

  // 破浪：扇形水波到头，在波峰三处炸开
  crest(w, px, py) {
    const { grid, combat, player } = this.ctx;
    const R = this.mod('crestR', 60) * this.area;
    const dmg = this.stats.damage * player.stats.damageMul * this.mod('crestBurst', 2.5);
    const done = new Set();
    for (const off of [-0.6, 0, 0.6]) {
      const a = w.cone.a + off * w.cone.half;
      const x = px + Math.cos(a) * w.maxR;
      const y = py + Math.sin(a) * w.maxR;
      combat.flash(x, y, R * 2.2, this.palette.core, 0.7, 220);
      combat.shockwave(x, y, R, this.palette.color);
      for (const e of grid.queryCircle(x, y, R, this._near)) {
        if (e.dead || done.has(e.serial)) continue;
        done.add(e.serial);
        this.hit(e, dmg, x, y, 120, { blast: true });
      }
    }
    this.crests = (this.crests || 0) + 1;
  }

  formStats() {
    if (!(this.mod('surgeHalf', 0) > 0)) return null;
    return `聚流扇形水波 ${this.surges || 0} 道${this.mod('crestBurst', 0) > 0 ? `，波峰爆裂 ${this.crests || 0} 次` : ''}`;
  }

  // 被融合消耗时清理画面上的残留对象
  destroy() {
    if (this.surgeG) this.surgeG.clear();
    if (this.ebbG) this.ebbG.clear();
    this.ebbs = null;
    this.tideWaves = [];
    this.tidePools = [];
    this.tideJets = [];
    this.pool.forEachActive((w) => w.fire.setVisible(false));
    this.pool.releaseAll();
  }
}
