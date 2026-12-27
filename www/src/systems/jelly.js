// 潮渊水母的新打法（V3.1 第 11 章「触须先封一侧，下一拍召小水母。先打湿后传导，或沿干岸绕出夹角」；试验玩法 golem）。
//   血多时：主角一侧立起一排触须，下一拍小水母从另一侧来 —— 沿着触须往两头走就出去了
//   掉到 first 以下：两侧各一排，小水母从背后来 —— 顺着中间这条道走
//   掉到 last 以下：再往中间砸一下 —— 砸的圈比道窄，往前往后挪开就行
//   触须立着的时候，用电或冰打中水母，触须提前缩回去；电打在小水母身上会传一片。数在 config/bosses.js JELLY。
/**
 * @module M05
 * @feature ES-JELLY-01
 * @owner Claude（主要开发者，直接推 main；规则 Codex 第 11 章）
 * @status REVIEW
 * @contract 触须先亮地上的带子再立起来，亮出来以后不再挪；两排中间的道一直走得通；一套出完必停一下；触须立着时不放弹幕；换段、死亡、读档都收干净
 * @depends config/bosses.js JELLY, M05/bosses（telegraph、driver、timers）, M05/enemy-manager（e.lure）, M13/events hit
 * @verify tools/test/check-jelly.mjs
 * @evidence pending
 * @completed pending
 */
import { JELLY } from '../config/bosses.js';
import { enemyHpMul, enemyDmgMul } from '../config/enemies.js';
import { DEPTH } from '../config/game.js';

const WET = 0x3fb8d8, DARK = 0x0a2a3a, TIP = 0xbff4ff;

export class Jelly {
  constructor(dir, e) {
    this.dir = dir;
    this.e = e;
    this.g = dir.ctx.scene.add.graphics().setDepth(DEPTH.shadow);
    this.up = dir.ctx.scene.add.graphics().setDepth(DEPTH.player - 1);
    this.walls = [];   // { x, y, ux, uy, k 立起来几成, left 还站几秒 }
    this.state = 'walk';
    this.t = JELLY.gap;
    this.side = 1;
    this.tick = 0;
    this.clock = 0;
    this.stats = { sets: 0, walls: 0, packs: 0, slams: 0, cuts: 0, hurts: 0 };
    this.off = dir.ctx.combat.bus.on('hit', (ev) => {
      if (ev.e !== e || !this.walls.some((w) => w.k >= 1)) return;
      const w = ev.weapon, has = (el) => (w && w.hasElement ? w.hasElement(el) : ev.element === el);
      if (JELLY.cut.some(has)) this.cut();
    });
  }

  end() {
    this.g.destroy();
    this.up.destroy();
    if (this.off) this.off();
    this.walls = [];
    if (this.e.lure && this.e.lure.golem) this.e.lure = null;
  }

  get phase() { const k = this.e.hp / this.e.maxHp; return k <= JELLY.last ? 2 : k <= JELLY.first ? 1 : 0; }
  hold() { this.e.lure = { x: this.e.x, y: this.e.y, s: 0, golem: true }; }
  go(state, t) { this.state = state; this.t = this.all = t; }

  update(dt) {
    const { e } = this, { player } = this.dir.ctx, cc = e.frozen > 0 || e.stun > 0 || e.airborne > 0;
    this.clock += dt;
    this.stand(dt);
    if (this.state !== 'walk' && this.dir.timers.volley !== undefined) this.dir.timers.volley = Math.max(this.dir.timers.volley, 0.8); // 一次只做一件事
    if (this.state === 'walk') {
      if (e.lure && !e.lure.golem) return; // 正在抢风眼（噩梦 2）
      this.t -= cc ? 0 : dt;
      if (this.t <= 0 && Math.hypot(player.x - e.x, player.y - e.y) <= JELLY.reach) this.raise();
      return;
    }
    if (!cc) this.t -= dt;
    if (this.t > 0) return;
    if (this.state === 'warn') { for (const w of this.walls) { w.k = 1; w.left = JELLY.wall.life; } this.go('beat', JELLY.beat); } else if (this.state === 'beat') {
      this.pack();
      if (this.phase === 2) { this.slam(); this.go('slam', JELLY.slam.warn + 0.2); } else this.rest();
    } else if (this.state === 'slam') this.rest();
    else if (this.state === 'rest') { if (e.lure && e.lure.golem) e.lure = null; this.go('walk', JELLY.gap); }
  }

  // 触须立在哪：和「水母 → 主角」平行，离主角 off 远；一侧还是两侧看血
  raise() {
    const { e } = this, { player: p } = this.dir.ctx, d = Math.hypot(p.x - e.x, p.y - e.y) || 1, W = JELLY.wall;
    this.ux = (p.x - e.x) / d;
    this.uy = (p.y - e.y) / d;
    this.cx = p.x;
    this.cy = p.y;
    this.side = -this.side;
    this.both = this.phase > 0;
    this.stats.sets++;
    this.hold();
    this.walls = (this.both ? [1, -1] : [this.side]).map((s) => ({ x: p.x - this.uy * W.off * s, y: p.y + this.ux * W.off * s, k: 0, left: 1e9 }));
    this.stats.walls += this.walls.length;
    this.go('warn', W.warn);
  }

  // 小水母：一排触须时从对面来，两排时从背后来
  pack() {
    const { enemies, run, combat } = this.dir.ctx, P = JELLY.pack, { ux, uy } = this, far = P.far;
    const [dx, dy] = this.both ? [ux, uy] : [this.uy * this.side, -this.ux * this.side], x = this.cx + dx * far, y = this.cy + dy * far;
    this.stats.packs++;
    for (let i = 0; i < P.n; i++) { const o = (i - (P.n - 1) / 2) * P.gap; enemies.spawn(P.type, x - dy * o, y + dx * o, enemyHpMul(run.time), enemyDmgMul(run.time)); }
    combat.shockwave(x, y, 150, WET);
  }

  slam() {
    const { player } = this.dir.ctx;
    this.stats.slams++;
    this.dir.telegraph(player.x, player.y, JELLY.slam, false);
  }

  rest() {
    this.hold();
    this.dir.ctx.combat.showReaction(this.e, { name: '破绽', css: '#ffe066' });
    this.go('rest', JELLY.rest);
  }

  // 电或冰打中水母：触须缩回去
  cut() {
    this.stats.cuts++;
    for (const w of this.walls) w.left = Math.min(w.left, 0.25);
    this.dir.ctx.combat.showReaction(this.e, { name: '触须缩回', css: '#bff4ff' });
    this.e.wet = Math.max(this.e.wet || 0, 2);
  }

  // 主角离这一排触须的带子还有多远（≤ 0 = 踩在里面）
  gapTo(w, p) {
    const W = JELLY.wall, dx = p.x - w.x, dy = p.y - w.y, along = Math.abs(dx * this.ux + dy * this.uy) - W.len / 2, side = Math.abs(dy * this.ux - dx * this.uy) - W.half;
    return Math.max(along, side);
  }

  // 触须站着：碰着就疼；到时间缩回去
  stand(dt) {
    const { player: p } = this.dir.ctx, W = JELLY.wall;
    this.tick -= dt;
    for (const w of this.walls) if (w.k >= 1) w.left -= dt;
    this.walls = this.walls.filter((w) => w.left > 0);
    if (this.tick <= 0 && p.alive && this.walls.some((w) => w.k >= 1 && this.gapTo(w, p) <= p.radius * 0.5)) {
      this.tick = W.tick;
      this.stats.hurts++;
      p.takeDamage(W.damage * (this.e.damage / this.e.def.damage), 'skill', this.e.def.name);
    }
    this.draw();
  }

  draw() {
    const { g, up, ux, uy } = this, W = JELLY.wall, warn = this.state === 'warn' ? 1 - Math.max(0, this.t) / this.all : 1;
    g.clear();
    up.clear();
    for (const w of this.walls) {
      const p = (u, v) => ({ x: w.x + ux * u - uy * v, y: w.y + uy * u + ux * v }), L = W.len / 2, live = w.k >= 1, fade = Math.min(1, w.left / 0.25);
      g.fillStyle(live ? DARK : WET, (live ? 0.5 : 0.1 + 0.2 * warn) * fade).fillPoints([p(-L, -W.half), p(L, -W.half), p(L, W.half), p(-L, W.half)], true);
      g.lineStyle(3, WET, 0.9 * fade).strokePoints([p(-L, -W.half), p(L, -W.half), p(L, W.half), p(-L, W.half)], true, true);
      const n = 11, tall = live ? 74 * fade * Math.min(1, (W.life - w.left) / 0.18 + 0.2) : 12 * warn;
      for (let i = 0; i < n; i++) {
        const b = p(((i + 0.5) / n - 0.5) * W.len, i % 2 ? 9 : -9), a = this.clock * 3 + i * 1.7;
        for (const [lw, c, al] of [[13, DARK, 0.95], [8, WET, 0.95], [3, TIP, 0.8]]) {
          up.lineStyle(lw, c, al * fade).beginPath().moveTo(b.x, b.y);
          for (let j = 1; j <= 5; j++) { const v = j / 5; up.lineTo(b.x + Math.sin(a + v * 2.6) * 13 * v, b.y - tall * v); }
          up.strokePath();
        }
      }
    }
  }
}
