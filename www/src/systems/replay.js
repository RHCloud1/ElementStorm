// 复盘（ES-REPLAY-01，V3.1 第 14 章「点开复盘」；试验玩法 replay）：每半分钟记一段，结算页拖时间线看那时候带着什么、谁打了多少、挨了几下。
// 只读别处已经数好的（记账、挨打、拦弹、构筑路径），按段求差；不影响战斗。画面在 scenes/replay-view.js。
/**
 * @module M07
 * @feature ES-REPLAY-01
 * @owner Claude（主要开发者，直接推 main；设计 Codex 第 14 章）
 * @status REVIEW
 * @contract 没打开试验时什么都不记；各段之和 = 记账的合计；build() 不改自己的记录（复活以后接着记）；续局接着记，不重复算
 * @depends M04/Ledger, M06/player.taken, M02/UpgradeSystem.history, systems/shotblock, M05/behaviors.stats, M04/ES-STORM-01, M05/bosses
 * @verify tools/test/check-replay.mjs
 * @evidence pending
 * @completed pending
 */
import { Trials } from './trials.js';

export const REPLAY = { step: 30, skills: 6, reacts: 4 }; // 几秒一段；一段里最多记几个技能、几种反应

// 构筑路径里值得标在时间线上的 → 哪一行
const LANE = { weapon: 'learn', fusion: 'form', spec: 'form', awaken: 'form', grow: 'form', triad: 'form', relic: 'relic', event: 'relic' };

const diff = (now, old) => { const o = {}; for (const k in now) { const d = now[k] - (old[k] || 0); if (d > 0) o[k] = d; } return o; };
const top = (o, n) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => [k, Math.round(v)]);

export class Replay {
  constructor(gs) {
    this.gs = gs;
    this.on = Trials.on(gs.run, 'replay');
    this.segs = [];
    this.marks = []; // 构筑路径以外的事：{ t, lane: storm / boss / hurt, text }
    this.at = 0;     // 这一段从第几秒开始
    this.last = null;
    this.boss = null;
  }

  mark(lane, text) { if (this.on) this.marks.push({ t: Math.round(this.gs.run.time), lane, text }); }

  update() {
    if (!this.on) return;
    const { run, bosses } = this.gs;
    if (!this.last) { this.last = this.count(); this.seen = { bossKills: run.bossKills, revives: run.revives }; this.at = this.segs.length ? this.at : 0; }
    const b = bosses.boss && !bosses.boss.dead ? bosses.boss : null;
    if (b && b !== this.boss) this.mark('boss', `${b.def.name} 出场`);
    this.boss = b;
    if (run.bossKills > this.seen.bossKills) { this.seen.bossKills = run.bossKills; this.mark('boss', '首领倒下'); }
    if (run.revives > this.seen.revives) { this.seen.revives = run.revives; this.mark('hurt', '倒下，复活'); }
    if (run.time - this.at >= REPLAY.step) { this.segs.push(this.close()); this.at = run.time; this.last = this.count(); }
  }

  // 到现在为止的合计
  count() {
    const { gs } = this, L = gs.combat.ledger, t = gs.player.taken || {}, dmg = {}, kill = {};
    for (const [k, s] of L.src) { dmg[k] = s.eff; kill[k] = s.kills; }
    return { dmg, react: { ...L.reactions }, kills: L.kills, hits: t.hits || 0, hurt: { contact: t.contact || 0, shot: t.shot || 0, skill: t.skill || 0, other: t.other || 0 }, shots: gs.shotsBlocked || 0, cuts: (gs.behaviors.stats && gs.behaviors.stats.dashCut) || 0 };
  }

  // 从 at 到现在这一段
  close() {
    const { gs } = this, n = this.count(), o = this.last || { dmg: {}, react: {}, hurt: {}, kills: 0, hits: 0, shots: 0, cuts: 0 }, d = diff(n.dmg, o.dmg);
    const inst = [...gs.weapons.owned.values()], kept = gs.weapons.kept;
    return {
      a: Math.round(this.at), b: Math.round(gs.run.time), lv: gs.run.level, hp: Math.round((gs.player.hp / gs.player.stats.maxHp) * 100),
      total: Math.round(Object.values(d).reduce((x, y) => x + y, 0)), dmg: top(d, REPLAY.skills), react: top(diff(n.react, o.react), REPLAY.reacts),
      kills: n.kills - o.kills, hits: n.hits - o.hits, hurt: top(diff(n.hurt, o.hurt), 4), shots: n.shots - o.shots, cuts: n.cuts - o.cuts,
      set: [...inst, ...(kept ? [kept] : [])].map((w) => (w.fusion ? { id: w.id, fu: w.fusion.key, els: w.fusion.els } : { id: w.id, lv: w.level, sp: w.spec ? 1 : undefined, kept: w === kept ? 1 : undefined })),
    };
  }

  // 给结算页：还没记满的那一段也算上
  build() {
    if (!this.on || !this.last) return null;
    const segs = this.segs.slice();
    if (this.gs.run.time - this.at >= 1) segs.push(this.close());
    if (!segs.length) return null;
    const marks = [...this.gs.upgrades.history.filter((h) => LANE[h.kind]).map((h) => ({ t: h.t, lane: LANE[h.kind], text: h.name })), ...this.marks].sort((a, b) => a.t - b.t);
    return { segs, marks, end: Math.round(this.gs.run.time) };
  }

  saveState() { return this.on && this.last ? { segs: [...this.segs, ...(this.gs.run.time - this.at >= 1 ? [this.close()] : [])], marks: this.marks.slice(-60) } : undefined; }
  // 续局：记账从零开始数，前面的各段照旧；从续局那一刻另起一段
  loadState(s) {
    if (!this.on || !s) return;
    this.segs = Array.isArray(s.segs) ? s.segs.slice() : [];
    this.marks = Array.isArray(s.marks) ? s.marks.slice() : [];
    this.at = this.segs.length ? this.segs[this.segs.length - 1].b : 0;
  }
}
