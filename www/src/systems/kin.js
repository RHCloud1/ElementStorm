// 元素生态（V3.1 第 11 章，数在 config/kin.js）：三种怪碰到克它的元素，改掉一个行为。
/**
 * @module M05
 * @feature ES-KIN-01
 * @owner Claude（主要开发者，直接推 main；规则 Codex 第 11 章）
 * @status REVIEW
 * @contract 每条只改一个行为，不加伤害倍率；首领不受影响，精英减半；一滩融水对同一只怪只湿一次；不用逻辑随机；没打开时不建、不听
 * @depends config/kin.js, M13/events hit, M05/behaviors（e.coolT）, M04/status（wet、stun）
 * @verify tools/test/check-kin.mjs
 * @evidence pending
 * @completed pending
 */
import { KIN, KIN_ELITE } from '../config/kin.js';
import { ELEMENTS } from '../config/elements.js';
import { DEPTH } from '../config/game.js';
import { HEX } from '../config/palette.js';
import { Trials } from './trials.js';

const RULE = {};
for (const [id, k] of Object.entries(KIN)) for (const type of k.on) RULE[type] = { id, ...k };

export class Kin {
  constructor(gs) {
    this.gs = gs;
    this.on = Trials.on(gs.run, 'kin');
    this.pools = [];      // 融水 { x, y, t, met:Set }
    this.told = new Set(); // 这一局说过的提示
    this.stats = { douse: 0, thaw: 0, short: 0, wet: 0 };
    if (!this.on) return;
    this.g = gs.add.graphics().setDepth(DEPTH.shadow - 1);
    this._near = [];
    gs.combat.bus.on('hit', (ev) => this.hit(ev));
  }

  hit({ e, element, weapon: w }) {
    const r = RULE[e.typeId];
    if (!r || e.boss || e.dead || !(w && w.hasElement ? w.hasElement(r.by) : element === r.by)) return; // 融合技能带着那个元素也算
    const t = this.gs.run.time;
    if (e.kinSerial === e.serial && t - e.kinAt < r.again) return;
    e.kinSerial = e.serial; // 对象池会重复用：换了一只就重新算
    e.kinAt = t;
    this[r.id](e, r);
    this.stats[r.id]++;
    this.gs.combat.showReaction(e, r);
    if (!this.told.has(r.id)) { this.told.add(r.id); this.gs.onDiscover(r.tip); }
  }

  // 水 → 火焰小鬼、爆裂虫：一阵子吐不出火、点不着
  douse(e, r) {
    e.coolT = r.hold * (e.elite ? KIN_ELITE : 1);
    if (e.def.behavior.type === 'exploder' && e.bState === 1) { e.bState = 0; e.clearTint(); }
    this.gs.combat.burst(e.x, e.y - 8, 0xd8f0ff, 5, 'ember', { speed: 60, life: 520, scale: 0.9 });
  }

  // 火 → 冰狼、冰晶怪：脚下留一滩水
  thaw(e, r) {
    if (this.pools.length >= r.most) this.pools.shift();
    this.pools.push({ x: e.x, y: e.y + e.radius * 0.4, t: r.life, met: new Set() });
  }

  // 电 → 水蛭：传给挨着的同类，一起停一下
  short(e, r) {
    const { combat, enemies } = this.gs, stop = (o) => combat.status.stun(o, r.stun * (o.elite ? KIN_ELITE : 1));
    stop(e);
    let n = 0;
    for (const o of enemies.grid.queryCircle(e.x, e.y, r.reach, this._near)) {
      if (o === e || o.dead || o.boss || o.typeId !== e.typeId) continue;
      o.kinSerial = o.serial;
      o.kinAt = this.gs.run.time;
      combat.bolt(e.x, e.y, o.x, o.y, HEX.thunder, ELEMENTS.thunder.core, 0.5);
      stop(o);
      if (++n >= r.most) break;
    }
  }

  update(dt) {
    if (!this.on || !this.pools.length) return;
    const { gs, g } = this, r = KIN.thaw;
    this.pools = this.pools.filter((p) => (p.t -= dt) > 0);
    g.clear();
    for (const p of this.pools) {
      for (const e of gs.enemies.grid.queryCircle(p.x, p.y, r.radius, this._near)) {
        if (e.dead || p.met.has(e.serial)) continue;
        p.met.add(e.serial);
        gs.combat.status.wet(e, r.wet);
        this.stats.wet++;
      }
      const k = Math.min(1, p.t / 0.6) * Math.min(1, (r.life - p.t) / 0.25), w = r.radius * 2, h = w * 0.74;
      g.fillStyle(0x3f9fd8, 0.2 * k).fillEllipse(p.x, p.y, w, h).lineStyle(3, 0xa8e4ff, 0.6 * k).strokeEllipse(p.x, p.y, w, h);
      g.lineStyle(2, 0xe8f8ff, 0.4 * k).strokeEllipse(p.x - w * 0.12, p.y - h * 0.1, w * 0.42, h * 0.3);
    }
  }
}
