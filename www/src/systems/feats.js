// 角色履历（V3.1 第 09 章，数在 config/feats.js）：通关过哪些图、拿手的事练到多少；练成了开局有一段出场动作，磁环还能换成「存劲」。
/**
 * @module M11
 * @feature ES-CHAR-03
 * @owner Claude（主要开发者，直接推 main；规则 Codex 第 09 章）
 * @status REVIEW
 * @contract 只记真的打过的局（训练场、试炼不算），一局结束时一次记进存档；局内攒的跟着快照走；出场动作只是画面、不用逻辑随机；
 *           「存劲」开局时定下，续局不变；没打开试验时不记、不画、磁环照旧
 * @depends config/feats.js, M11/character（overT、stats、hold）, M05/behaviors + bosses（shots）, M04/ledger.byEl, M08/Save.data.feats
 * @verify tools/test/check-feats.mjs
 * @evidence pending
 * @completed pending
 */
import { FEATS } from '../config/feats.js';
import { CHARACTERS } from '../config/characters.js';
import { THEMES } from '../config/stages.js';
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { DEPTH } from '../config/game.js';
import { Save } from './save.js';
import { Trials } from './trials.js';
import { Sound } from './sound.js';

const TAU = Math.PI * 2;

export const Feats = {
  on: () => Trials.picked().includes('feats'),
  of(id) {
    const d = Save.data.feats || (Save.data.feats = {});
    return d[id] || (d[id] = { n: 0, runs: 0, wins: 0, maps: {}, deep: 0, solo: 0, entry: true, side: false });
  },
  done(id) { return !!FEATS[id] && this.of(id).n >= FEATS[id].need; },
  // 开关：出场动作 / 侧向变化（练成了才有）
  flip(id, key) {
    if (!this.done(id) || (key === 'side' && !FEATS[id].side)) return false;
    const d = this.of(id);
    d[key] = !d[key];
    Save.markDirty();
    return d[key];
  },
};

export class FeatRun {
  constructor(gs) {
    this.gs = gs;
    this.on = Trials.on(gs.run, 'feats') && !gs.trial;
    this.id = gs.character.id;
    this.def = FEATS[this.id];
    this.n = 0;            // 这一局做成几次
    this.near = new Map(); // 磁环：正在擦过的子弹 → 当时挨过几下
    this.broke = -99;
    this.settled = false;
    if (!this.on || !this.def) { this.on = false; return; }
    const st = gs.character.stats;
    this.blocks = st.blocks;
    this.gained = st.gained;
    this.uses = null;      // 主角按钮按过几次（续局时快照里已经有数，第一帧再记）
    this.setSide(!gs.resumeSnap && !!this.def.side && Feats.done(this.id) && Feats.of(this.id).side);
    if (this.id === 'thunderwalker' || this.id === 'abyssal') gs.combat.onKill((e) => this.kill(e));
    if (!gs.resumeSnap && Feats.done(this.id) && Feats.of(this.id).entry) this.show = 0; // 出场动作放到第几秒了
  }

  setSide(on) { this.side = on; if (on) this.gs.character.hold = this.def.side.mul; }

  add(k = 1) {
    const was = Feats.of(this.id).n + this.n, need = this.def.need;
    this.n += k;
    if (was < need && was + k >= need) this.gs.onDiscover(`专长「${this.def.name}」练成了，下一局有出场动作`);
  }

  kill(e) {
    if (!e.elite && !e.boss) return;
    const c = this.gs.character, p = this.gs.player;
    if (this.id === 'thunderwalker' ? c.overT > 0 : p.hp < p.stats.maxHp * this.def.below) this.add();
  }

  update(dt) {
    if (!this.on) return;
    const { gs } = this, c = gs.character;
    if (this.show !== undefined) this.entry(dt);
    if (this.id === 'frostknight') {
      const st = c.stats, t = gs.run.time;
      if (st.blocks > this.blocks && c.res < 1) this.broke = t;
      if (st.gained > this.gained && t - this.broke <= this.def.within) { this.add(); this.broke = -99; }
      this.blocks = st.blocks;
      this.gained = st.gained;
    } else if (this.id === 'magnetar') {
      const k = gs.actives.stats.uses; // 存劲：按了主角按钮就放出来
      if (this.side && this.uses !== null && k > this.uses) c.release();
      this.uses = k;
      this.brush(c.overT > 0);
    }
  }

  // 加速时子弹进到身边、又离开，期间没挨打
  brush(fast) {
    const { gs, near } = this, p = gs.player, hits = (p.taken && p.taken.hits) || 0;
    for (const [s, h] of near) {
      const gone = s.life <= 0 || Math.hypot(s.x - p.x, s.y - p.y) > this.def.gone;
      if (!gone) continue;
      near.delete(s);
      if (h === hits && s.life > 0) this.add();
    }
    if (!fast) return;
    for (const list of [gs.behaviors.shots, gs.bosses.shots]) for (const s of list) if (s.life > 0 && !near.has(s) && Math.hypot(s.x - p.x, s.y - p.y) <= this.def.near) near.set(s, hits);
  }

  // ---- 出场动作：一秒左右，各角色一种，只是画面 ----
  entry(dt) {
    const { gs } = this, p = gs.player, D = 1.1, was = this.show, t = (this.show += dt), k = t / D;
    if (!this.g) { this.g = gs.add.graphics().setDepth(DEPTH.player + 1).setBlendMode(Phaser.BlendModes.ADD); Sound.play('whoosh'); }
    const g = this.g.clear(), col = CHARACTERS[this.id].color, x = p.x, y = p.y, fade = 1 - Math.max(0, (k - 0.6) / 0.4);
    if (k >= 1) { this.g.destroy(); this.g = undefined; this.show = undefined; return; }
    if (this.id === 'thunderwalker') { // 三道雷落在周围
      for (let i = 0; i < 3; i++) { const at = 0.12 + i * 0.22, a = -Math.PI / 2 + i * (TAU / 3); if (was < at && t >= at) { const bx = x + Math.cos(a) * 92, by = y + Math.sin(a) * 70; gs.combat.bolt(bx + 24, by - 420, bx, by, ELEMENTS.thunder.color, ELEMENTS.thunder.core, 1.1); gs.combat.flash(bx, by, 120, ELEMENTS.thunder.color, 0.7, 240); } }
    } else if (this.id === 'frostknight') { // 冰片从外圈合到身上
      const r = 130 * (1 - Math.min(1, k / 0.6) ** 2) + 34;
      for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + k * 1.6, cx = x + Math.cos(a) * r, cy = y + Math.sin(a) * r * 0.8; g.fillStyle(col, 0.75 * fade).fillTriangle(cx + Math.cos(a) * 16, cy + Math.sin(a) * 16, cx - Math.sin(a) * 7, cy + Math.cos(a) * 7, cx + Math.sin(a) * 7, cy - Math.cos(a) * 7); }
      if (was < 0.66 && t >= 0.66) gs.combat.shockwave(x, y, 110, col);
    } else if (this.id === 'abyssal') { // 暗红的线一圈圈收进身体
      for (let i = 0; i < 5; i++) { const u = (k * 1.4 + i / 5) % 1, r = 150 * (1 - u), a = i * 1.3 + u * 4; g.lineStyle(5 * (1 - u) + 1, i % 2 ? 0xc02848 : col, 0.7 * u * fade).beginPath().arc(x, y, r, a, a + 2.2).strokePath(); }
    } else if (this.id === 'magnetar') { // 两圈晶体绕着转开
      for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU + k * 5 * (i % 2 ? 1 : -1), r = 30 + 95 * Math.sin(Math.min(1, k * 1.2) * Math.PI), cx = x + Math.cos(a) * r, cy = y + Math.sin(a) * r * 0.55; g.fillStyle(i % 2 ? 0x6fa8ff : col, 0.85 * fade).fillTriangle(cx, cy - 11, cx - 7, cy, cx + 7, cy).fillTriangle(cx, cy + 11, cx - 7, cy, cx + 7, cy); }
    } else { // 漫游者：九种颜色的光点聚到身上
      const els = { ...ELEMENTS, ...MAIN_ELEMENTS }, ids = Object.keys(els), u = Math.min(1, k / 0.7);
      ids.forEach((el, i) => { const a = (i / ids.length) * TAU + u * 2, r = 140 * (1 - u * u); g.fillStyle(els[el].color, 0.85 * fade).fillCircle(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.8, 9 - 3 * u); });
      if (was < 0.77 && t >= 0.77) gs.combat.shockwave(x, y, 100, col);
    }
  }

  // 一局结束：记进履历（只记一次；复活后再结束只补差额）
  settle() {
    if (!this.on) return;
    const { gs, def } = this, { run } = gs, d = Feats.of(this.id);
    if (this.id === 'wanderer' && run.victory && !this.settled) { const n = Object.entries(gs.combat.ledger.byEl).filter(([, v]) => v > 0).length; if (n >= def.els) this.add(); }
    d.n += this.n;
    this.n = 0;
    if (!this.settled) { this.settled = true; d.runs++; }
    if (run.victory && !this.won) {
      this.won = true;
      d.wins++;
      if (!gs.solo) { const key = gs.stage.key; d.maps[key] = (d.maps[key] || 0) + 1; d.deep = Math.max(d.deep, Math.floor((gs.stageN - 1) / THEMES.length)); }
    }
    if (gs.solo) d.solo = Math.max(d.solo, Math.floor(run.time));
    Save.markDirty();
  }

  saveState() { return this.on ? { n: this.n, side: this.side } : undefined; }
  loadState(s) { if (this.on && s) { this.n = s.n || 0; if (s.side && this.def.side) this.setSide(true); } }
}
