// 角色系统（ES-CHAR-01）：开局按选择的角色装上专属被动和特殊资源。
//   属性类：mods() 进 UpgradeSystem.charMods（排在天赋后、被动前）；
//   机制类：监听事件总线（寒霜骑士的 freeze / hit）、每帧 update（雷行者的移动电能、深渊使徒的生命比例）、
//          player.charAbsorb（寒霜骑士的霜甲挡伤）。
// HUD 读 hudText()，战报读 summary()；资源状态进快照（saveState / loadState）。
/**
 * @module M11
 * @feature ES-CHAR-01
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 三个角色按说明生效；漫游者无效果；资源 HUD 可见；快照恢复资源；数值为试验值
 * @depends M13/events（freeze / hit）, M02/UpgradeSystem.charMods, entities/player.charAbsorb, M04/combat.damage
 * @verify tools/test/check-chars.mjs
 * @evidence pending
 * @completed pending
 */
import { CHARACTERS } from '../config/characters.js';
import { HEX } from '../config/palette.js';
import { ELEMENTS } from '../config/elements.js';
import { rand } from '../core/rng.js';

export class CharacterSystem {
  constructor(gs, id) {
    this.gs = gs;
    this.id = CHARACTERS[id] ? id : 'wanderer';
    this.def = CHARACTERS[this.id];
    this.res = 0;            // 资源值（电能 / 霜甲层数 / 深渊加成）
    this.overT = 0;          // 雷行者：超载剩余时间
    this.boltT = 0;
    this.gainAt = -1e9;      // 寒霜骑士：上次得到霜甲的时间
    this.time = 0;
    this.stats = { overloads: 0, bolts: 0, blocks: 0, gained: 0, peak: 0 };
    this.offs = [];
    const p = gs.player;
    this.lastX = p.x;
    this.lastY = p.y;
    gs.upgrades.charMods = () => this.mods();
    if (this.id === 'frostknight') {
      const d = this.def;
      const bus = gs.bus;
      this.offs.push(bus.on('freeze', () => {
        if (this.res >= d.resource.max || this.time - this.gainAt < d.gap) return;
        this.res++;
        this.gainAt = this.time;
        this.stats.gained++;
      }));
      this.offs.push(bus.on('hit', (ev) => {
        if (!ev.e.dead && rand() < d.chillChance) gs.combat.status.chill(ev.e, 1);
      }));
      p.charAbsorb = () => {
        if (this.res < 1) return false;
        this.res--;
        this.stats.blocks++;
        this.nova();
        return true;
      };
    }
  }

  mods() {
    const d = this.def;
    if (this.id === 'thunderwalker') {
      return [(s) => { s.moveSpeed *= d.speedMul; if (this.overT > 0) s.cooldownMul *= d.cdMul; }];
    }
    if (this.id === 'frostknight') return [(s) => { s.maxHp += d.hpAdd; }];
    if (this.id === 'abyssal') return [(s) => { s.maxHp *= d.hpMul; s.damageMul += this.res; }];
    return [];
  }

  update(dt) {
    this.time += dt;
    const gs = this.gs;
    const p = gs.player;
    const d = this.def;
    if (this.id === 'thunderwalker') {
      const moved = Math.hypot(p.x - this.lastX, p.y - this.lastY);
      if (this.overT > 0) {
        this.overT -= dt;
        this.boltT -= dt;
        if (this.boltT <= 0) { this.boltT = d.boltEvery; this.bolt(); }
        if (this.overT <= 0) { this.overT = 0; gs.upgrades.recalcPlayer(); }
      } else if (moved > 0 && moved < 200) { // 瞬移 / 复活不算
        this.res = Math.min(d.resource.max, this.res + moved * d.perPx);
        if (this.res >= d.resource.max) {
          this.res = 0;
          this.overT = d.overload;
          this.boltT = 0;
          this.stats.overloads++;
          gs.upgrades.recalcPlayer();
          gs.combat.flash(p.x, p.y, 220, HEX.thunder, 0.8, 300);
        }
      }
    } else if (this.id === 'abyssal') {
      const missing = Math.max(0, 1 - p.hp / p.stats.maxHp);
      const bonus = Math.round(Math.min(d.perMissing, missing * d.perMissing) / d.step) * d.step; // 按 step 分档（就近），档位变了才重算属性
      if (Math.abs(bonus - this.res) > 1e-6) {
        this.res = bonus;
        gs.upgrades.recalcPlayer();
        if (bonus > this.stats.peak) this.stats.peak = +bonus.toFixed(2);
      }
    }
    this.lastX = p.x;
    this.lastY = p.y;
  }

  // 雷行者超载：劈最近的敌人
  bolt() {
    const gs = this.gs;
    const p = gs.player;
    const d = this.def;
    let best = null;
    let bd = d.boltRange * d.boltRange;
    for (const e of gs.grid.queryCircle(p.x, p.y, d.boltRange, this._near || (this._near = []))) {
      if (e.dead) continue;
      const dd = (e.x - p.x) ** 2 + (e.y - p.y) ** 2;
      if (dd < bd) { bd = dd; best = e; }
    }
    if (!best) return;
    const dmg = d.boltDmg * (1 + d.boltPerLevel * (gs.run.level - 1)) * p.stats.damageMul;
    gs.combat.bolt(p.x, p.y - 20, best.x, best.y, ELEMENTS.thunder.color, ELEMENTS.thunder.core, 0.8, 'zap');
    gs.combat.damage(best, dmg, { element: 'thunder', direct: true, fromX: p.x, fromY: p.y, color: ELEMENTS.thunder.text, src: `${d.name}·超载` });
    this.stats.bolts++;
  }

  // 寒霜骑士：霜甲挡伤时震出寒潮
  nova() {
    const gs = this.gs;
    const p = gs.player;
    const d = this.def;
    for (const e of gs.grid.queryCircle(p.x, p.y, d.novaR, this._near || (this._near = []))) {
      if (!e.dead) gs.combat.status.chill(e, d.novaChill);
    }
    gs.combat.shockwave(p.x, p.y, d.novaR, HEX.ice);
  }

  hudText() {
    const d = this.def;
    if (!d.resource) return '';
    if (this.id === 'thunderwalker') return this.overT > 0 ? `${d.name} · 超载 ${this.overT.toFixed(1)}s` : `${d.name} · 电能 ${Math.floor(this.res)}%`;
    if (this.id === 'frostknight') return `${d.name} · 霜甲 ${this.res}/${d.resource.max}`;
    if (this.id === 'abyssal') return `${d.name} · 深渊 +${Math.round(this.res * 100)}%`;
    return '';
  }

  summary() {
    const s = this.stats;
    const d = this.def;
    let text = '';
    if (this.id === 'thunderwalker') text = `超载 ${s.overloads} 次，闪电 ${s.bolts} 道`;
    else if (this.id === 'frostknight') text = `霜甲获得 ${s.gained} 层，抵挡 ${s.blocks} 次`;
    else if (this.id === 'abyssal') text = `最高深渊加成 +${Math.round(s.peak * 100)}%`;
    return { id: this.id, name: d.name, text };
  }

  saveState() {
    return { res: this.res, overT: this.overT, stats: { ...this.stats } };
  }

  loadState(st) {
    if (!st) return;
    this.res = st.res || 0;
    this.overT = st.overT || 0;
    Object.assign(this.stats, st.stats || {});
  }

  destroy() {
    for (const off of this.offs) off();
    this.offs = [];
    if (this.gs.player.charAbsorb) this.gs.player.charAbsorb = null;
  }
}
