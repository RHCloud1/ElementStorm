// 石巨人的新打法（V3.1 第 11 章「以石巨人为第一份制作规格」；试验玩法 golem）：一次只做一件事，做完必停一下给人打。
//   血多时：单拳 —— 地上裂纹从它脚下爬到落点，落点按出手那一刻的位置定死；落拳后停一会儿
//   掉到 first 以下：打两拳冲一次 —— 冲之前先亮出整条路，方向定死，往两边走开就行；冲的时候被土打中会当场停住、晃一下
//   掉到 last 以下：一拳接一冲 —— 拳落地以后才开始亮冲的路，两样不会同时压过来
//   数在 config/bosses.js GOLEM。召小怪照旧由 systems/bosses.js 管。
/**
 * @module M05
 * @feature ES-GOLEM-01
 * @owner Claude（主要开发者，直接推 main；规则 Codex 第 11 章）
 * @status REVIEW
 * @contract 拳和冲不会同时有预警；方向、落点亮出来以后不再变；每一套后面都有一段站着不动；亮冲锋路线时被定住就暂停、不重置，冲的时候被定住就停下；没打开试验时石巨人和原来一样
 * @depends config/bosses.js GOLEM, M05/bosses（telegraph、driver）, M05/enemy-manager（e.lure）, M13/events hit
 * @verify tools/test/check-golem.mjs
 * @evidence pending
 * @completed pending
 */
import { GOLEM } from '../config/bosses.js';
import { DEPTH } from '../config/game.js';
import { prand } from './fx-pen.js';

const ROCK = 0xffb070, LANE = 0xff5a4a;

export class Golem {
  constructor(dir, e) {
    this.dir = dir;
    this.e = e;
    this.g = dir.ctx.scene.add.graphics().setDepth(DEPTH.shadow);
    this.state = 'walk';
    this.t = GOLEM.gap;
    this.n = 0;          // 出过几招（第二段：两拳一冲）
    this.stats = { fists: 0, charges: 0, cuts: 0 };
    this.off = dir.ctx.combat.bus.on('hit', (ev) => { if (ev.e === e && this.state === 'rush' && (ev.weapon && ev.weapon.hasElement ? ev.weapon.hasElement('earth') : ev.element === 'earth')) this.cut(); });
  }

  end() {
    this.g.destroy();
    if (this.off) this.off();
    if (this.e.lure && this.e.lure.golem) this.e.lure = null;
  }

  get phase() { const k = this.e.hp / this.e.maxHp; return k <= GOLEM.last ? 2 : k <= GOLEM.first ? 1 : 0; }

  // 站住不动
  hold() { this.e.lure = { x: this.e.x, y: this.e.y, s: 0, golem: true }; }
  go(state, t) { this.state = state; this.t = this.all = t; }

  update(dt) {
    const { e } = this, { player } = this.dir.ctx, cc = e.frozen > 0 || e.stun > 0 || e.airborne > 0;
    this.g.clear();
    if (this.state === 'walk') {
      if (e.lure && !e.lure.golem) return; // 正在抢风眼（噩梦 2）：先不出招
      this.t -= cc ? 0 : dt;
      if (this.t > 0) return;
      if (Math.hypot(player.x - e.x, player.y - e.y) > GOLEM.reach) return; // 太远：再走近点
      this.n++;
      if (this.phase === 1 && this.n % 3 === 0) this.aim(); else this.fist();
      return;
    }
    if (cc && this.state === 'rush') { this.rest(GOLEM.rest.rush); return; }
    if (!cc) this.t -= dt;
    if (this.state === 'fist') {
      this.crack(1 - Math.max(0, this.t) / this.all);
      if (this.t <= 0) { if (this.phase === 2) this.go('link', GOLEM.link); else this.rest(GOLEM.rest.fist); }
    } else if (this.state === 'link') {
      if (this.t <= 0) this.aim();
    } else if (this.state === 'aim') {
      this.lane(1 - Math.max(0, this.t) / this.all);
      if (this.t <= 0) this.rush();
    } else if (this.state === 'rush') {
      if (this.t <= 0) { this.dir.ctx.combat.shockwave(e.x, e.y, e.radius * 2, this.dir.color); this.rest(GOLEM.rest.rush); }
    } else if (this.state === 'rest' && this.t <= 0) {
      if (e.lure && e.lure.golem) e.lure = null;
      this.go('walk', GOLEM.gap);
    }
  }

  fist() {
    const { player } = this.dir.ctx;
    this.stats.fists++;
    this.hold();
    this.at = { x: player.x, y: player.y };
    this.dir.telegraph(player.x, player.y, GOLEM.fist, false);
    this.go('fist', GOLEM.fist.warn);
  }

  aim() {
    const { e } = this, { player } = this.dir.ctx, d = Math.hypot(player.x - e.x, player.y - e.y) || 1;
    this.hold();
    this.ux = (player.x - e.x) / d;
    this.uy = (player.y - e.y) / d;
    this.go('aim', GOLEM.charge.warn);
  }

  rush() {
    const { e } = this, c = GOLEM.charge;
    this.stats.charges++;
    e.lure = { x: e.x + this.ux * 5000, y: e.y + this.uy * 5000, s: c.speed / e.speed, golem: true };
    this.go('rush', c.len / c.speed);
  }

  // 冲的时候被土打中
  cut() {
    const { e } = this, { combat, scene } = this.dir.ctx;
    this.stats.cuts++;
    if (scene.behaviors) scene.behaviors.stats.dashCut = (scene.behaviors.stats.dashCut || 0) + 1; // 结算和元素试验都数这个
    combat.showReaction(e, { name: '截停', css: '#ffd29a' });
    e.stun = Math.max(e.stun || 0, GOLEM.stagger);
    this.rest(GOLEM.stagger + GOLEM.rest.rush);
  }

  // 站着喘气：这时候最好打
  rest(t) {
    this.hold();
    this.dir.ctx.combat.showReaction(this.e, { name: '破绽', css: '#ffe066' });
    this.go('rest', t);
  }

  // 裂纹从脚下爬到落点
  crack(k) {
    const { g, e, at } = this, x0 = e.x, y0 = e.y + e.radius * 0.4, dx = at.x - x0, dy = at.y - y0, d = Math.hypot(dx, dy) || 1, n = Math.max(3, Math.round(d / 34)), m = Math.max(1, Math.round(n * Math.min(1, k * 1.25)));
    for (const [w, c, a] of [[9, 0x2a1408, 0.75], [4, ROCK, 0.95]]) {
      g.lineStyle(w, c, a).beginPath().moveTo(x0, y0);
      for (let i = 1; i <= m; i++) { const o = i === n ? 0 : (prand(i + this.stats.fists * 7) - 0.5) * 34; g.lineTo(x0 + (dx * i) / n - (dy / d) * o, y0 + (dy * i) / n + (dx / d) * o); }
      g.strokePath();
    }
  }

  // 冲的整条路：两条边 + 往前走的箭头
  lane(k) {
    const { g, e, ux, uy } = this, L = GOLEM.charge.len + e.radius, w = e.radius + 14, p = (u, v) => ({ x: e.x + ux * u - uy * v, y: e.y + uy * u + ux * v });
    g.fillStyle(LANE, 0.1 + 0.16 * k).fillPoints([p(0, -w), p(L, -w), p(L, w), p(0, w)], true);
    g.lineStyle(3, LANE, 0.85);
    for (const v of [-w, w]) { const a = p(0, v), b = p(L, v); g.lineBetween(a.x, a.y, b.x, b.y); }
    for (let i = 0; i < 5; i++) {
      const u = ((i + (k * 3) % 1) / 5) * L, a = p(u, -w * 0.45), b = p(u + 26, 0), c = p(u, w * 0.45);
      g.lineStyle(5, LANE, 0.35 + 0.6 * k).beginPath().moveTo(a.x, a.y).lineTo(b.x, b.y).lineTo(c.x, c.y).strokePath();
    }
  }
}
