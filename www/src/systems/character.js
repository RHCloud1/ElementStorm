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
import { DEPTH, PLAYER_BASE } from '../config/game.js';
import { Settings } from './settings.js';
import { Sound } from './sound.js';
import { HEX } from '../config/palette.js';
import { ELEMENTS } from '../config/elements.js';
import { rand } from '../core/rng.js';

// 弧线弯曲方向：只影响画面，按位置取一个固定的 0～1，不用逻辑随机数
const rand0 = (v) => { const s = Math.sin(v * 12.9898) * 43758.5453; return s - Math.floor(s); };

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
    this.stats = { overloads: 0, bolts: 0, blocks: 0, gained: 0, peak: 0, pulses: 0, gems: 0, coins: 0 };
    this.offs = [];
    const p = gs.player;
    this.lastX = p.x;
    this.lastY = p.y;
    gs.upgrades.charMods = () => this.mods();
    if (this.def.full) { // 磁环：全图经验和金币自动飞来（金币系统在角色之后建，GameScene 里接上）
      gs.xp.auto = this.def.fly;
      gs.xp.onEat = () => this.eat();
    }
    if (this.id === 'magnetar') this.fx = gs.add.graphics().setDepth(DEPTH.player + 1).setBlendMode(Phaser.BlendModes.ADD);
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
    if (this.id === 'magnetar') return [(s) => { if (!d.full) s.pickupRadius *= d.pickup / PLAYER_BASE.pickupRadius; if (this.overT > 0) s.moveSpeed *= d.overSpeed; }];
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
    } else if (this.id === 'magnetar') {
      this.updateMagnet(dt);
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

  // ---- 拾荒者·磁环（T-087；12-24 起全图自动吸，characters.js full）----
  get charge() {
    return Math.min(1, this.res / (this.def.full ? this.def.need : this.def.every)); // 旧快照的磁能按走路算，数字大很多
  }

  get pulseRadius() {
    const d = this.def;
    return Math.min(d.pulseMax, d.pulseR + Math.floor(this.gs.run.level / 5) * d.pulseStep);
  }

  updateMagnet(dt) {
    const gs = this.gs;
    const p = gs.player;
    const d = this.def;
    if (this.overT > 0) {
      this.overT -= dt;
      if (this.overT <= 0) { this.overT = 0; gs.upgrades.recalcPlayer(); }
    }
    const moved = Math.hypot(p.x - this.lastX, p.y - this.lastY);
    if (!d.full && p.alive && moved > 0 && moved < 200) { // 瞬移 / 复活不算；站着不涨
      this.res += moved;
      if (this.res >= d.every) { this.res -= d.every; this.pulse(); }
    }
    this.drawMagnet(dt);
  }

  // 全图自动吸：吃到一枚经验晶体攒一点磁能，攒满过载；过载期间不攒
  eat() {
    const d = this.def;
    this.stats.gems++;
    if (this.hold) { if (this.overT <= 0 && this.res < d.need && ++this.res >= d.need) this.ring = { t: 0, r: 90 }; return; } // 存劲（ES-CHAR-03）：满了先留着
    if (this.overT > 0 || ++this.res < d.need) return;
    this.boost(d.overTime);
  }

  // 存劲：按了主角按钮，存满的才放得出来
  release() {
    if (this.hold && this.res >= this.def.need && this.overT <= 0) this.boost(this.def.overTime * this.hold);
  }

  boost(time) {
    this.res = 0;
    this.overT = time;
    this.stats.overloads++;
    this.ring = { t: 0, r: 150 };
    this.gs.upgrades.recalcPlayer();
    Sound.play('whoosh');
  }

  // 脉冲：只吸经验和金币；一次新吸够 overAt 枚经验晶体才过载（重复触发只刷新时间，不叠加）
  pulse() {
    const gs = this.gs;
    const p = gs.player;
    const d = this.def;
    const r = this.pulseRadius;
    const gems = gs.xp.pullNear(p.x, p.y, r);
    const coins = gs.coins.pullNear(p.x, p.y, r);
    this.stats.pulses++;
    this.stats.gems += gems.length;
    this.stats.coins += coins.length;
    this.ring = { t: 0, r };
    const max = Settings.fxMul > 0.5 ? 14 : 6;
    this.arcs = gems.slice(0, max).map((g) => ({ x: g.x, y: g.y, t: 0, bend: (rand0(g.x + g.y) - 0.5) * 90 }));
    if (gems.length + coins.length > 0) Sound.play('whoosh');
    if (gems.length >= d.overAt) {
      const fresh = this.overT <= 0;
      this.overT = d.overTime;
      this.stats.overloads++;
      if (fresh) gs.upgrades.recalcPlayer();
    }
  }

  // 悬浮磁芯（越满越亮）、蓝紫脉冲圈、晶体飞来的弧线
  drawMagnet(dt) {
    const g = this.fx;
    const p = this.gs.player;
    const d = this.def;
    g.clear();
    if (!p.alive) return;
    const k = this.charge;
    const a = this.time * (1.6 + 2.4 * k);
    for (const s of [0, Math.PI]) {
      const x = p.x + Math.cos(a + s) * 34, y = p.y - 26 + Math.sin(a + s) * 11;
      const z = 5 + 2 * k;
      g.fillStyle(s ? 0x6fa8ff : 0xb08bff, 0.55 + 0.4 * k).fillTriangle(x, y - z * 1.5, x - z, y, x + z, y).fillTriangle(x, y + z * 1.5, x - z, y, x + z, y);
    }
    if (this.overT > 0) g.lineStyle(3, 0xb08bff, 0.5).strokeCircle(p.x, p.y, 34 + Math.sin(this.time * 14) * 3);
    if (this.ring) {
      this.ring.t += dt;
      const u = this.ring.t / 0.42;
      if (u >= 1) this.ring = null;
      else {
        const r = this.ring.r * (1 - (1 - u) ** 3);
        g.lineStyle(10 * (1 - u) + 2, 0x6f7bff, 0.28 * (1 - u)).strokeCircle(p.x, p.y, r);
        g.lineStyle(2, 0xc9b6ff, 0.8 * (1 - u)).strokeCircle(p.x, p.y, r);
      }
    }
    if (this.arcs && this.arcs.length) {
      for (const c of this.arcs) {
        c.t += dt;
        const u = c.t / 0.3;
        if (u >= 1) continue;
        const dx = p.x - c.x, dy = p.y - c.y, L = Math.hypot(dx, dy) || 1;
        g.lineStyle(2, 0x9fb4ff, 0.7 * (1 - u)).beginPath().moveTo(c.x, c.y);
        for (let i = 1; i <= 8; i++) {
          const v = i / 8, b = Math.sin(v * Math.PI) * c.bend;
          g.lineTo(c.x + dx * v - (dy / L) * b, c.y + dy * v + (dx / L) * b);
        }
        g.strokePath();
      }
      this.arcs = this.arcs.filter((c) => c.t < 0.3);
    }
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
    if (this.id === 'thunderwalker') return this.overT > 0 ? `${d.name} · 超载 ${Math.ceil(this.overT)} 秒` : `${d.name} · 电能 ${Math.floor(this.res)}%`;
    if (this.id === 'frostknight') return `${d.name} · 霜甲 ${this.res}/${d.resource.max}`;
    if (this.id === 'magnetar') return this.overT > 0 ? `${d.name} · 过载 ${Math.ceil(this.overT)} 秒` : this.hold && this.charge >= 1 ? `${d.name} · 存满了，按主角按钮放` : `${d.name} · 磁能 ${Math.floor(this.charge * 100)}%`;
    if (this.id === 'abyssal') return `${d.name} · 深渊 +${Math.round(this.res * 100)}%`;
    return '';
  }

  summary() {
    const s = this.stats;
    const d = this.def;
    let text = '';
    if (this.id === 'thunderwalker') text = `超载 ${s.overloads} 次，闪电 ${s.bolts} 道`;
    else if (this.id === 'frostknight') text = `霜甲获得 ${s.gained} 层，抵挡 ${s.blocks} 次`;
    else if (this.id === 'magnetar') text = `${d.full ? '' : `磁脉冲 ${s.pulses} 次，`}吸来经验 ${s.gems} 枚、金币 ${s.coins} 枚，过载 ${s.overloads} 次`;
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
    if (this.fx) { this.fx.destroy(); this.fx = null; }
    if (this.gs.player.charAbsorb) this.gs.player.charAbsorb = null;
  }
}
