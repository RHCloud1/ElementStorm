// 另外五个首领的新打法（V3.1 第 11 章「七张地图、敌人与首领」；试验玩法 golem，数在 config/bosses.js MOVES）。石巨人、水母各有自己的文件。
//   熔岩魔：追着砸三下，砸完停；血少了改成两道地缝，先后喷，喷到的怪也受伤
//   霜冠女巫：先放两只冰狼从旁边冲，下一拍往主角刚走过的地方排冰枪 —— 往前走或急转都行，别回头
//   雷霆君主：一圈雷柱挨个亮、挨个劈，总留一面没有柱子；最后劈主角开始时站的地方；劈到的怪也受伤
//   腐沼毒母：先撒一圈孢子，下一拍叫一群蛛；踩到、火点到就炸（炸到的怪也受伤），风吹得走
//   虚空之眼：先瞬移，落地以后才放会拐弯的弹，拐弯的路先画出来；瞬移前用光照住它，这一招就作废
// 都是一次只做一件事，做完必停一下（破绽）；出招时别的技能先等着。
/**
 * @module M05
 * @feature ES-MOVES-01
 * @owner Claude（主要开发者，直接推 main；规则 Codex 第 11 章）
 * @status REVIEW
 * @contract 每个危险圈 / 带子先画出来再生效，画出来以后不挪；每一套都留得下走的地方；一套之后停 rest 秒；死亡、读档收干净；没打开试验时首领照旧
 * @depends config/bosses.js MOVES, M05/bosses（driver、timers、launch、startBlink）, M05/enemy-manager（e.lure）, M13/events hit
 * @verify tools/test/check-moves.mjs
 * @evidence pending
 * @completed pending
 */
import { MOVES } from '../config/bosses.js';
import { enemyHpMul, enemyDmgMul } from '../config/enemies.js';
import { DEPTH } from '../config/game.js';
import { rand } from '../core/rng.js';

const TAU = Math.PI * 2;

class Moves {
  constructor(dir, e, id) {
    this.dir = dir;
    this.e = e;
    this.M = MOVES[id];
    this.color = dir.color;
    this.g = dir.ctx.scene.add.graphics().setDepth(DEPTH.shadow);
    this.up = dir.ctx.scene.add.graphics().setDepth(DEPTH.player - 1);
    this.marks = [];     // 地上的危险：圆 { x, y, r } 或带子 { x, y, ux, uy, len, half }，都有 t 还剩几秒、warn、hit 怎么伤人
    this.steps = null;   // 正在出的这一套：[[隔几秒, 做什么], …]
    this.state = 'walk';
    this.t = this.M.gap;
    this.clock = 0;
    this.stats = { sets: 0, booms: 0, foes: 0, cuts: 0 };
    this.off = this.onHit ? dir.ctx.combat.bus.on('hit', (ev) => this.onHit(ev, (el) => (ev.weapon && ev.weapon.hasElement ? ev.weapon.hasElement(el) : ev.element === el))) : null;
  }

  end() {
    this.g.destroy();
    this.up.destroy();
    if (this.off) this.off();
    this.marks = [];
    if (this.e.lure && this.e.lure.golem) this.e.lure = null;
  }

  get low() { return this.e.hp <= this.e.maxHp * this.M.low; }
  get p() { return this.dir.ctx.player; }
  hold() { this.e.lure = { x: this.e.x, y: this.e.y, s: 0, golem: true }; }

  update(dt) {
    const { e, p, M } = this, cc = e.frozen > 0 || e.stun > 0 || e.airborne > 0;
    this.clock += dt;
    this.g.clear();
    this.up.clear();
    if (this.watch) this.watch(dt);
    this.burn(dt);
    if (this.state !== 'walk') for (const k in this.dir.timers) this.dir.timers[k] = Math.max(this.dir.timers[k], 0.8);
    if (this.state === 'walk') {
      if (e.lure && !e.lure.golem) return; // 正在抢风眼（噩梦 2）
      this.t -= cc ? 0 : dt;
      if (this.t > 0 || Math.hypot(p.x - e.x, p.y - e.y) > M.reach) return;
      this.stats.sets++;
      this.hold();
      this.steps = this.start();
      this.state = 'act';
      this.t = this.steps[0][0];
      return;
    }
    if (!cc) this.t -= dt;
    while (this.t <= 0 && this.state === 'act') {
      const [, fn] = this.steps.shift();
      fn();
      if (this.state !== 'act') return;
      if (this.steps.length) this.t += this.steps[0][0]; else this.rest();
    }
    if (this.state === 'rest' && this.t <= 0) {
      if (e.lure && e.lure.golem) e.lure = null;
      this.state = 'walk';
      this.t = M.gap;
    }
  }

  rest(t = this.M.rest) {
    this.steps = null;
    this.hold();
    this.dir.ctx.combat.showReaction(this.e, { name: '破绽', css: '#ffe066' });
    this.state = 'rest';
    this.t = t;
  }

  mark(o) { const m = { t: o.warn, ...o }; this.marks.push(m); return m; }
  inside(m, x, y, pad = 0) {
    if (m.r) return Math.hypot(x - m.x, y - m.y) <= m.r + pad;
    const dx = x - m.x, dy = y - m.y;
    return Math.abs(dx * m.ux + dy * m.uy) <= m.len / 2 + pad && Math.abs(dy * m.ux - dx * m.uy) <= m.half + pad;
  }

  // 预警走完就生效
  burn(dt) {
    for (const m of this.marks) { m.t -= dt; if (m.t <= 0) this.boom(m); }
    this.marks = this.marks.filter((m) => m.t > 0);
    for (const m of this.marks) this.paint(m, 1 - m.t / m.warn);
  }

  boom(m) {
    const { p } = this, { combat, enemies } = this.dir.ctx;
    this.stats.booms++;
    if (p.alive && this.inside(m, p.x, p.y, p.radius * 0.4)) {
      p.takeDamage(m.damage * (this.e.damage / this.e.def.damage), 'skill', this.e.def.name, m);
      if (m.chill) p.chill(m.chill, 0.4);
    }
    if (m.foe) {
      const R = m.r || Math.hypot(m.len / 2, m.half);
      for (const o of enemies.grid.queryCircle(m.x, m.y, R, []).slice()) {
        if (o.dead || o.boss || !this.inside(m, o.x, o.y)) continue;
        this.stats.foes++;
        combat.damage(o, o.maxHp * m.foe * (o.elite ? 0.3 : 1), { color: '#ffd29a', small: true, src: '首领误伤' }); // 不带 element：不触发反应
      }
    }
    const n = m.r ? 1 : Math.round(m.len / 130);
    for (let i = 0; i < n; i++) { const u = m.r ? 0 : ((i + 0.5) / n - 0.5) * m.len, x = m.x + (m.ux || 0) * u, y = m.y + (m.uy || 0) * u; combat.flash(x, y, (m.r || m.half) * 2.4, m.color || this.color, 0.75, 260); if (m.r) combat.shockwave(x, y, m.r, m.color || this.color); }
    if (m.after) m.after(m);
  }

  paint(m, k) {
    const { g } = this, c = m.color || this.color;
    if (m.r) {
      g.fillStyle(c, 0.08 + 0.2 * k).fillCircle(m.x, m.y, m.r);
      g.fillStyle(c, 0.16).fillCircle(m.x, m.y, m.r * k);
      g.lineStyle(3, c, 0.9).strokeCircle(m.x, m.y, m.r);
      return;
    }
    const q = (u, v) => ({ x: m.x + m.ux * u - m.uy * v, y: m.y + m.uy * u + m.ux * v }), L = m.len / 2;
    g.fillStyle(c, 0.08 + 0.2 * k).fillPoints([q(-L, -m.half), q(L, -m.half), q(L, m.half), q(-L, m.half)], true);
    g.fillStyle(c, 0.18).fillPoints([q(-L, -m.half * k), q(L, -m.half * k), q(L, m.half * k), q(-L, m.half * k)], true);
    g.lineStyle(3, c, 0.9);
    for (const v of [-m.half, m.half]) { const a = q(-L, v), b = q(L, v); g.lineBetween(a.x, a.y, b.x, b.y); }
  }

  // 从 a 方向 far 远处来一排 n 只
  pack(type, n, a, far, gap = 50) {
    const { enemies, run } = this.dir.ctx, { x, y } = this.p, dx = Math.cos(a), dy = Math.sin(a);
    for (let i = 0; i < n; i++) { const o = (i - (n - 1) / 2) * gap; enemies.spawn(type, x + dx * far - dy * o, y + dy * far + dx * o, enemyHpMul(run.time), enemyDmgMul(run.time)); }
  }
}

class Magma extends Moves {
  start() {
    const { M, p } = this, F = M.fist, slam = () => this.mark({ x: p.x, y: p.y, r: F.radius, warn: F.warn, damage: F.damage });
    if (!this.low) return [...Array.from({ length: F.n }, (_, i) => [i ? F.every : 0, slam]), [F.warn, () => {}]];
    const V = M.vent, d = Math.hypot(p.x - this.e.x, p.y - this.e.y) || 1, ux = -(p.y - this.e.y) / d, uy = (p.x - this.e.x) / d, s = rand() < 0.5 ? 1 : -1, x = p.x, y = p.y;
    const crack = (off, warn) => this.mark({ x: x - uy * off, y: y + ux * off, ux, uy, len: V.len, half: V.half, warn, damage: V.damage, foe: V.foe }); // 两道和「首领 → 主角」垂直，隔 off
    return [[0, () => { crack(0, V.warn); crack(V.off * s, V.warn + V.later); }], [V.warn + V.later, () => {}]];
  }
}

class Witch extends Moves {
  // 记下主角最近走过的地方
  watch(dt) {
    const T = this.trail || (this.trail = []);
    this.trailT = (this.trailT || 0) - dt;
    if (this.trailT > 0) return;
    this.trailT = this.M.spear.keep / this.M.spear.n;
    T.push({ x: this.p.x, y: this.p.y });
    if (T.length > this.M.spear.n) T.shift();
  }
  start() {
    const { M, p, e } = this, S = M.spear, W = M.wolves, a = Math.atan2(p.y - e.y, p.x - e.x) + (rand() < 0.5 ? 1 : -1) * Math.PI * 0.5;
    const rain = () => { this.trail.forEach((q, i) => this.mark({ x: q.x, y: q.y, r: S.radius, warn: S.warn + i * S.every, damage: S.damage, chill: S.chill, color: 0x9fe8ff })); };
    const span = S.warn + S.every * S.n, steps = [[0, () => this.pack(W.type, W.n, a, W.far, 90)], [M.beat, rain], [span, () => {}]];
    return this.low ? [...steps, [0, rain], [span, () => {}]] : steps;
  }
}

class Storm extends Moves {
  ring(open) {
    const { M, p } = this, P = M.pillar, n = P.n[this.low ? 1 : 0], arc = TAU - P.open;
    for (let i = 0; i < n; i++) { const a = open + P.open / 2 + (arc * i) / (n - 1); this.mark({ x: p.x + Math.cos(a) * P.r, y: p.y + Math.sin(a) * P.r, r: P.radius, warn: P.warn + i * P.every, damage: P.damage, foe: P.foe }); }
    return P.warn + n * P.every;
  }
  start() {
    const { M, p } = this, B = M.bolt, open = rand() * TAU, at = { x: p.x, y: p.y }, n = M.pillar.n[this.low ? 1 : 0], span = M.pillar.warn + n * M.pillar.every;
    this.open = open;
    const old = () => this.mark({ ...at, r: B.radius, warn: B.warn, damage: B.damage, foe: M.pillar.foe }), steps = [[0, () => this.ring(open)], [0.4, old], [span - 0.4, () => {}]];
    return this.low ? [...steps, [0.2, () => { at.x = p.x; at.y = p.y; this.open = open + Math.PI; this.ring(open + Math.PI); }], [0.4, old], [span - 0.4, () => {}]] : steps;
  }
}

class Brood extends Moves {
  onHit(ev, has) {
    if (!this.pods || !this.pods.length) return;
    const R = this.M.pod.radius, fire = has('fire'), wind = !fire && has('wind');
    if (!fire && !wind) return;
    for (const q of this.pods) {
      if (q.lit || Math.hypot(ev.e.x - q.x, ev.e.y - q.y) > R) continue;
      if (fire) this.light(q); else { q.life = 0; this.stats.blown = (this.stats.blown || 0) + 1; }
    }
  }
  light(q) { const P = this.M.pod; q.lit = true; this.stats.cuts++; this.mark({ x: q.x, y: q.y, r: P.radius, warn: P.fuse, damage: P.damage, foe: P.foe, after: () => { q.life = 0; } }); }
  watch(dt) {
    const { p } = this, P = this.M.pod;
    this.pods = (this.pods || []).filter((q) => q.life > 0);
    for (const q of this.pods) {
      q.life -= dt;
      if (!q.lit && p.alive && Math.hypot(p.x - q.x, p.y - q.y) <= P.near) this.light(q);
      const s = 13 + Math.sin(this.clock * 5 + q.x) * 2, a = Math.min(1, q.life);
      this.up.fillStyle(0x24400c, 0.9 * a).fillCircle(q.x, q.y, s + 5).fillStyle(0x9ad23a, 0.95 * a).fillCircle(q.x, q.y - 2, s).fillStyle(0xf0ffb0, 0.9 * a).fillCircle(q.x - 4, q.y - 6, 4);
    }
  }
  start() {
    const { M, p } = this, P = M.pod, n = P.n[this.low ? 1 : 0], open = rand() * TAU, arc = TAU - P.open;
    this.open = open;
    const sow = () => { for (let i = 0; i < n; i++) { const a = open + P.open / 2 + (arc * (i + 0.5)) / n, r = P.r[0] + rand() * (P.r[1] - P.r[0]); this.pods.push({ x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r, life: P.life }); } };
    return [[0.2, sow], [M.beat, () => this.pack(M.pack.type, M.pack.n, open + Math.PI, M.pack.far, 44)], [0.3, () => {}]];
  }
}

class Eye extends Moves {
  onHit(ev, has) { // 瞬移以前被光打中：这一招作废
    if (ev.e !== this.e || this.state !== 'act' || this.dir.blinkT < 0 || !has('light')) return;
    this.stats.cuts++;
    this.dir.blinkT = -1;
    for (const k of ['fill', 'ring']) this.dir.blinkMark[k].setVisible(false);
    this.dir.ctx.combat.showReaction(this.e, { name: '照住了', css: '#fff3b0' });
    this.rest(this.M.rest + this.M.caught);
  }
  // 会拐弯的弹：往外放一圈，留一个缺口；turn 每秒拐多少弧度
  fan() {
    const { M, e, p } = this, C = M.curve, n = C.n[this.low ? 1 : 0], base = Math.atan2(p.y - e.y, p.x - e.x), turn = C.turn * (rand() < 0.5 ? 1 : -1);
    this.curves = Array.from({ length: n }, (_, i) => ({ a: base + ((i + 0.5) / n - 0.5) * C.spread, turn }));
    this.showT = C.show;
  }
  watch(dt) {
    if (!this.curves) return;
    const C = this.M.curve, { e, up } = this, k = 1 - Math.max(0, (this.showT -= dt)) / C.show;
    for (const c of this.curves) {
      let x = e.x + Math.cos(c.a) * e.radius * 0.6, y = e.y + Math.sin(c.a) * e.radius * 0.6, a = c.a;
      for (let i = 0; i < 26; i++) { const s = 0.09; a += c.turn * s; x += Math.cos(a) * C.speed * s; y += Math.sin(a) * C.speed * s; if (i / 26 <= k + 0.1) up.fillStyle(this.color, 0.75 * (1 - i / 34)).fillCircle(x, y, 4.5); }
    }
  }
  shoot() {
    const { dir, e } = this, C = this.M.curve, mul = e.damage / e.def.damage;
    for (const c of this.curves) { const s = dir.shots.find((o) => o.life <= 0); if (!s) break; dir.launch(s, e, c.a, C, mul); s.turn = c.turn; }
    this.curves = null;
    dir.ctx.combat.flash(e.x, e.y, e.radius * 2.6, this.color, 0.6, 240);
  }
  rest(t) { this.curves = null; super.rest(t); }
  start() {
    const { M } = this, B = M.blink, C = M.curve, volley = [[0.35, () => this.fan()], [C.show, () => this.shoot()], [0.5, () => {}]];
    return [[0, () => this.dir.startBlink(B)], [B.warn + 0.1, () => this.hold()], ...volley, ...(this.low ? volley : [])];
  }
}

const KIND = { magmafiend: Magma, frostwitch: Witch, stormlord: Storm, broodmother: Brood, voideye: Eye };
// 这个首领有没有新打法；有就把被换掉的技能拿走
export function movesFor(dir, e, id) {
  const K = KIND[id];
  if (!K) return null;
  for (const k of MOVES[id].drop) { delete dir.skills[k]; delete dir.timers[k]; }
  dir.enrage = null; // 分段改由血量管，不再另外狂暴
  return new K(dir, e, id);
}
