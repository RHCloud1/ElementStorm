// 另外五张图地上的机关（V3.1 第 11 章；试验玩法 land）：地缝、冰面、雷柱、孢子、引力井。数在 config/land.js，什么时候放在哪由 systems/land.js 管。
// 每块的时间都记在自己的 state / left 里（和草、水同一套字段），存档不用另写。
/**
 * @module M05
 * @feature ES-LAND-03
 * @owner Claude（主要开发者，直接推 main；规则 Codex 第 11 章）
 * @status REVIEW
 * @contract 先亮出来再发作；屏幕外的那块不伤怪、不伤人；不用逻辑随机；对首领只有零头；引力乘韧性、拉不动首领；伤害不带元素（不触发反应、不点别的）
 * @depends M05/terrain, config/land.js, M05/behaviors.shots bosses.shots, M05/enemy-manager.iceT
 * @verify tools/test/check-land-more.mjs
 * @evidence pending
 * @completed pending
 */
import { enemyDmgMul } from '../config/enemies.js';
import { Terrain } from './terrain.js';

const TAU = Math.PI * 2;
const NAME = { vent: '地缝', pillar: '雷柱', spore: '孢子' };

export class Ground extends Terrain {
  constructor(gs, tiles, rules) {
    super(gs, tiles, rules);
    this.used = false; // 有怪碰过：不再往前挪
    this.time = 0;
    this.tiles.forEach((t, i) => { t.left = this.offset(i); });
    this.draw();
  }

  // 一开始隔多久轮到第 i 块：地缝分两组，雷柱一根根来，引力井错开
  offset(i) {
    const c = this.rules.cycle, k = this.rules.kind;
    if (k === 'vent') return c.idle * 0.6 + (i % c.groups) * ((c.idle + c.warn + c.hot) / c.groups);
    if (k === 'pillar') return 1 + i * c.step;
    if (k === 'well') return 0.6 + i * 1.6;
    return 0;
  }

  // 一轮里歇多久
  gap() { const c = this.rules.cycle; return this.rules.kind === 'pillar' ? c.step * this.tiles.length - c.warn - c.hot : c.idle; }

  get fresh() { return !this.used; }

  onScreen(t) { const p = this.gs.player; return Math.abs(t.x - p.x) < 360 + t.r * 0.5 && Math.abs(t.y - p.y) < 640 + t.r * 0.5; }

  // 马上要伤主角的地方（测试用的机器人也看这个）
  risky(x, y, pad = 0) {
    const k = this.rules.kind;
    return this.tiles.some((t) => (k === 'spore' ? t.state === 'warn' || t.state === 'idle' : t.state === 'warn' || t.state === 'hot') && k !== 'well' && k !== 'rime' && (x - t.x) ** 2 + (y - t.y) ** 2 < ((k === 'spore' && t.state === 'idle' ? this.rules.near : t.r) + pad) ** 2);
  }

  onHit(x, y, e, element, second) {
    if (e.def.flying) return;
    const has = (el) => element === el || second === el, k = this.rules.kind;
    for (const t of this.tiles) {
      const d = Math.hypot(x - t.x, y - t.y);
      if (k === 'rime' && d <= t.r && t.state === 'idle' && has('fire')) { this.used = true; this.note('melts'); this.set(t, 'pool', this.rules.thaw); }
      else if (k === 'pillar' && d <= t.r && t.state === 'idle' && has('thunder') && !this.tiles.some((o) => o.state === 'warn')) { this.note('calls'); this.set(t, 'warn', this.rules.cycle.warn); }
      else if (k === 'spore' && d <= this.rules.touch && t.state === 'idle') {
        if (has('wind')) { this.used = true; this.note('blown'); this.set(t, 'burnt', 0); this.gs.combat.shockwave(t.x, t.y, 60, 0xd8ffe0); } else if (has('fire')) this.light(t);
      }
    }
  }

  note(k, n = 1) { this.stats[k] = (this.stats[k] || 0) + n; }
  light(t) { this.used = true; this.note('ignites'); this.set(t, 'warn', this.rules.fuse); }

  update(dt) {
    const { gs, rules } = this, k = rules.kind, p = gs.player;
    this.time += dt;
    for (const t of this.tiles) {
      if (k === 'rime') { this.rime(t, dt); continue; }
      if (k === 'spore') {
        if (t.state === 'idle' && p.alive && Math.hypot(p.x - t.x, p.y - t.y) < rules.near) this.light(t);
        if (t.state !== 'warn') continue;
        t.left -= dt;
        if (t.left <= 1e-9) { this.blow(t); this.set(t, 'burnt', 0); }
        continue;
      }
      t.left -= dt;
      if (k === 'well' && t.state === 'hot') this.suck(t, dt);
      if (t.left > 1e-9) continue;
      const c = rules.cycle;
      if (t.state === 'idle') this.set(t, 'warn', c.warn);
      else if (t.state === 'warn') { if (k !== 'well') this.blow(t); this.set(t, 'hot', c.hot); } else this.set(t, 'idle', this.gap());
    }
    this.draw();
  }

  // 喷、劈、炸：圈里的怪按最大血量掉一截，主角挨一下
  blow(t) {
    const { gs, rules } = this, c = gs.combat, k = rules.kind, p = gs.player, src = `${NAME[k]}（地块）`, tint = { vent: 0xff8a3a, pillar: 0xc9a2ff, spore: 0xa6e34a }[k];
    if (!this.onScreen(t)) return;
    this.note('blows');
    this.each(t, (e) => {
      const n = e.maxHp * (e.boss ? rules.foe.boss : e.elite ? rules.foe.elite : rules.foe.normal);
      this.used = true;
      if (k === 'pillar') { const prev = c.hitSrc; c.hitSrc = src; c.status.shock(e); c.hitSrc = prev; }
      if (e.dead) return;
      c.damage(e, n, { color: '#ffd0a0', small: true, src });
      this.note('burnHits');
      this.note('burnDamage', n);
    });
    if (k === 'pillar') c.bolt(t.x, t.y - 520, t.x, t.y, 0xb98cff, 0xffffff, 1.5, 'zap');
    c.shockwave(t.x, t.y, t.r, tint);
    c.flash(t.x, t.y, t.r * 2, tint, 0.6, 220);
    if (p.alive && this.inside(t, p.x, p.y) && p.takeDamage(rules.me * enemyDmgMul(gs.run.time), 'skill', NAME[k], { x: t.x, y: t.y, r: t.r })) this.note('me');
  }

  // 冰面：踩着的怪转弯慢；化了的那块把怪打湿，时间到再冻上
  rime(t, dt) {
    const r = this.rules;
    if (t.state === 'idle') {
      this.each(t, (e) => { if (!(e.iceT > 0)) this.note('slips'); e.iceT = 0.12; e.iceSlip = r.slip; this.used = true; });
      return;
    }
    t.left -= dt;
    this.each(t, (e) => { e.wet = Math.max(e.wet || 0, r.wet); });
    if (t.left <= 1e-9) this.set(t, 'idle', 0);
  }

  // 引力井：越近越用力，乘韧性；首领和冲刺中的拉不动。敌弹往中间拐，掉进去就没了
  suck(t, dt) {
    const { gs, rules } = this;
    if (!this.onScreen(t)) return;
    for (const e of gs.grid.queryCircle(t.x, t.y, t.r, this._near).slice()) {
      if (e.dead || e.boss || e.dashing || e.airborne > 0) continue;
      const dx = t.x - e.x, dy = t.y - e.y, d = Math.hypot(dx, dy) || 1, v = rules.pull * (0.5 + 0.5 * (1 - d / t.r)) * (e.ccMul ?? 1), s = Math.min(v * dt, Math.max(0, d - 18));
      e.x += (dx / d) * s;
      e.y += (dy / d) * s;
      this.used = true;
    }
    for (const s of [...gs.behaviors.shots, ...gs.bosses.shots]) {
      if (s.life <= 0) continue;
      const dx = t.x - s.x, dy = t.y - s.y, d = Math.hypot(dx, dy) || 1;
      if (d > t.r) continue;
      if (d < rules.core) { s.life = 0; s.glow.setVisible(false); s.core.setVisible(false); this.note('eaten'); continue; }
      const v = Math.hypot(s.vx, s.vy); // 只拐弯、不加速
      s.vx += (dx / d) * rules.bend * dt;
      s.vy += (dy / d) * rules.bend * dt;
      const n = v / (Math.hypot(s.vx, s.vy) || 1);
      s.vx *= n;
      s.vy *= n;
      if (!s.bent) this.note('bends');
      s.bent = true;
    }
  }

  // 灰盒画面（正式的等 Codex）：危险的圈 = 判定范围，亮起来的过程 = 还剩多久
  draw() {
    const { g, rules } = this, k = rules.kind;
    if (!k || this.time === undefined) return; // 父类构造时先调一次，这时还没准备好
    g.clear();
    for (const t of this.tiles) {
      const h = (n) => { const v = Math.sin(n * 127.1 + t.id * 311.7) * 43758.5453; return v - Math.floor(v); }, c = rules.cycle, w = t.state === 'warn' ? 1 - t.left / (k === 'spore' ? rules.fuse : c.warn) : 0;
      if (k === 'vent') {
        const col = t.state === 'hot' ? 0xffd27a : t.state === 'warn' ? 0xff7a2e : 0x7a2c14;
        if (w) g.fillStyle(0xff5a1e, 0.1 + 0.22 * w).fillCircle(t.x, t.y, t.r * (0.35 + 0.65 * w)).lineStyle(3, 0xff8a3a, 0.9).strokeCircle(t.x, t.y, t.r);
        if (t.state === 'hot') g.fillStyle(0xff8a3a, 0.42).fillCircle(t.x, t.y, t.r);
        for (let i = 0; i < 4; i++) { // 地上的裂口
          const a = h(i) * TAU, r = t.r * 0.82;
          g.lineStyle(t.state === 'idle' ? 4 : 7, col, 0.9).beginPath().moveTo(t.x, t.y).lineTo(t.x + Math.cos(a + 0.25) * r * 0.5, t.y + Math.sin(a + 0.25) * r * 0.5).lineTo(t.x + Math.cos(a) * r, t.y + Math.sin(a) * r).strokePath();
        }
      } else if (k === 'rime') {
        const ice = t.state === 'idle';
        g.fillStyle(ice ? 0xbfe9ff : 0x2f7fb8, ice ? 0.2 : 0.3).fillCircle(t.x, t.y, t.r).fillStyle(ice ? 0xe8f8ff : 0x7fc8ff, 0.12).fillCircle(t.x, t.y, t.r * 0.7);
        g.lineStyle(2, ice ? 0xffffff : 0x9fd8ff, 0.5);
        for (let i = 0; i < 4; i++) { const x = t.x + (h(i) - 0.5) * t.r * 1.1, y = t.y + (h(i + 9) - 0.5) * t.r * 1.1, m = 18 + 22 * h(i + 20); if (ice) g.lineBetween(x - m, y + m * 0.35, x + m, y - m * 0.35); else g.beginPath().arc(x, y, m * 0.7, 0.15 * Math.PI, 0.85 * Math.PI).strokePath(); }
      } else if (k === 'pillar') {
        if (w) g.fillStyle(0x9a6cff, 0.08 + 0.2 * w).fillCircle(t.x, t.y, t.r * (0.3 + 0.7 * w)).lineStyle(3, 0xc9a2ff, 0.9).strokeCircle(t.x, t.y, t.r);
        const lit = t.state === 'warn' || t.state === 'hot';
        g.fillStyle(0x000000, 0.3).fillEllipse(t.x, t.y + 6, 54, 20).fillStyle(0x4a4468, 1).fillRect(t.x - 15, t.y - 62, 30, 66).fillStyle(0x6d6494, 1).fillRect(t.x - 15, t.y - 62, 10, 66);
        g.fillStyle(lit ? 0xf0e2ff : 0x7f6bb8, 1).fillTriangle(t.x - 17, t.y - 60, t.x + 17, t.y - 60, t.x, t.y - 92);
        if (lit) g.lineStyle(3, 0xf0e2ff, 0.5 + 0.5 * w).strokeCircle(t.x, t.y - 74, 20 + 8 * w);
      } else if (k === 'spore') {
        if (t.state === 'burnt') continue;
        if (w) g.fillStyle(0xa6e34a, 0.1 + 0.22 * w).fillCircle(t.x, t.y, t.r * (0.35 + 0.65 * w)).lineStyle(3, 0xc8ff7a, 0.9).strokeCircle(t.x, t.y, t.r);
        const b = 1 + 0.06 * Math.sin(this.time * 3 + t.id) + w * 0.35;
        for (let i = 0; i < 5; i++) { const a = h(i) * TAU, r = 10 + 17 * h(i + 5); g.fillStyle(w ? 0xe4ff9a : 0x7fae3a, 0.95).fillCircle(t.x + Math.cos(a) * r, t.y + Math.sin(a) * r, (8 + 7 * h(i + 11)) * b); }
        g.fillStyle(0xd6f58a, 0.9).fillCircle(t.x - 3, t.y - 4, 7 * b);
      } else {
        const on = t.state === 'hot', a = on ? 0.85 : t.state === 'warn' ? 0.3 + 0.5 * w : 0.25;
        g.fillStyle(0x1a0a30, on ? 0.5 : 0.25).fillCircle(t.x, t.y, on ? 40 : 26);
        for (let i = 0; i < 3; i++) { const r = t.r * (1 - ((i / 3 + (on ? this.time * 0.35 : 0)) % 1) * 0.8); g.lineStyle(3, 0x9b6bff, a * (r / t.r)).beginPath().arc(t.x, t.y, r, this.time * (on ? 1.6 : 0.3) + i * 2, this.time * (on ? 1.6 : 0.3) + i * 2 + 4.2).strokePath(); }
      }
    }
  }
}
