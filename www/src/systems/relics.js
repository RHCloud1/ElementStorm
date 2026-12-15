// 遗物系统（设计指导 v2 §7.3）：持有列表、上限、三选一、效果。
// 效果分两类：
//   属性类（玻璃之心、狂奔者之靴、孤独王冠、静止之眼）：mods() 给 UpgradeSystem.recalcPlayer 追加属性修正（排在被动后面）；
//   规则类（永动核心、元素棱镜）：监听战斗事件总线（ES-CORE-02）。
// 每件遗物记触发次数 / 加成（summary()，结算战报的「遗物贡献」读取）。
// 遗物不改结算以外的东西；随机都用逻辑随机 rand()。
/**
 * @module M12
 * @feature ES-RELIC-01
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 最多 RELIC_SLOTS 件、不重复；精英宝箱三选一（附「改为免费升级」，满了直接给升级）；
 *           6 个遗物按说明生效；进快照、继续游戏恢复；数值为试验值
 * @depends M13/events（reaction / hit）, M02/UpgradeSystem.recalcPlayer extraMods, M03/WeaponBase.haste
 * @verify tools/test/check-build.mjs（relics / chest）
 * @evidence pending
 * @completed pending
 */
import { RELICS, RELIC_SLOTS } from '../config/relics.js';
import { PLAYER_BASE } from '../config/game.js';
import { ELEMENTS } from '../config/elements.js';
import { MAX_SKILLS } from '../config/mains.js';
import { rand } from '../core/rng.js';

const PRISM_ELEMENTS = Object.keys(ELEMENTS);

export class RelicSystem {
  constructor({ player, weapons, upgrades, combat }) {
    this.player = player;
    this.weapons = weapons;
    this.upgrades = upgrades;
    this.combat = combat;
    this.bus = combat.bus;
    this.owned = [];
    this.stats = {};          // id -> { triggers, ... }
    this.offs = [];
    this.time = 0;
    this.stillT = 0;
    this.stillBonus = 0;
    this.lastX = player.x;
    this.lastY = player.y;
    this.perpetualAt = -1e9;
    this.prismEl = null;
    this.prismCycle = -1;
    upgrades.extraMods = () => this.mods();
  }

  has(id) {
    return this.owned.includes(id);
  }

  get full() {
    return this.owned.length >= RELIC_SLOTS;
  }

  // 三选一的卡（没拿过的里抽；满了 / 没得抽返回空）
  offer(n = 3) {
    if (this.full) return [];
    const pool = Object.keys(RELICS).filter((id) => !this.has(id));
    const out = [];
    while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
    return out.map((id) => {
      const d = RELICS[id];
      return { kind: 'relic', id, level: 0, isNew: true, name: d.name, desc: d.desc, color: d.color, icon: d.name[0] };
    });
  }

  add(id) {
    if (!RELICS[id] || this.has(id) || this.full) return false;
    this.owned.push(id);
    if (!this.restoring) this.upgrades.note('relic', RELICS[id].name);
    this.stats[id] = this.stats[id] || { triggers: 0 };
    const d = RELICS[id];
    if (id === 'perpetual') {
      this.offs.push(this.bus.on('reaction', () => {
        if (this.time - this.perpetualAt < d.gap) return;
        const list = [...this.weapons.owned.values()].filter((w) => w.haste && w.canHaste());
        if (!list.length) return;
        this.perpetualAt = this.time;
        list[Math.floor(rand() * list.length)].haste(d.haste);
        this.stats.perpetual.triggers++;
      }));
    } else if (id === 'prism') {
      this.offs.push(this.bus.on('hit', (ev) => {
        if (!this.prismEl || ev.element === this.prismEl || ev.e.dead) return;
        this.combat.traits.applyStatus(ev.e, this.prismEl, ev.amount, 3);
        this.stats.prism.triggers++;
      }));
    }
    this.upgrades.recalcPlayer();
    return true;
  }

  // 属性修正（UpgradeSystem.recalcPlayer 在被动之后调用）
  mods() {
    const out = [];
    for (const id of this.owned) {
      const d = RELICS[id];
      if (id === 'glass') out.push((s) => { s.maxHp *= d.hpMul; s.damageMul += d.dmgAdd; });
      else if (id === 'runner') {
        out.push((s) => {
          const bonus = Math.min(d.cap, Math.max(0, s.moveSpeed / PLAYER_BASE.moveSpeed - 1) * d.ratio);
          s.cooldownMul *= 1 - bonus;
          this.stats.runner.bonus = +bonus.toFixed(3);
        });
      } else if (id === 'crown') {
        out.push((s) => {
          const empty = Math.max(0, (this.upgrades.caps ? this.upgrades.caps().elements : MAX_SKILLS) - this.upgrades.usedSlots());
          s.damageMul += d.per * empty;
          this.stats.crown.bonus = +(d.per * empty).toFixed(3);
        });
      } else if (id === 'still') out.push((s) => { s.areaMul += this.stillBonus; });
    }
    return out;
  }

  update(dt) {
    this.time += dt;
    if (!this.owned.length) return;
    const p = this.player;
    if (this.has('still')) {
      const d = RELICS.still;
      const moved = Math.abs(p.x - this.lastX) + Math.abs(p.y - this.lastY) > 0.5;
      this.stillT = moved ? 0 : this.stillT + dt;
      // 按 step 分档，档位变了才重算属性
      const bonus = Math.floor(Math.min(d.max, (d.max * this.stillT) / d.ramp) / d.step + 1e-6) * d.step;
      if (Math.abs(bonus - this.stillBonus) > 1e-6) {
        this.stillBonus = bonus;
        this.upgrades.recalcPlayer();
        if (bonus > 0) this.stats.still.triggers++;
      }
      this.stats.still.bonus = +bonus.toFixed(2);
    }
    if (this.has('prism')) {
      const d = RELICS.prism;
      const cycle = Math.floor(this.time / d.period);
      const on = this.time - cycle * d.period < d.on;
      if (on && cycle !== this.prismCycle) {
        this.prismCycle = cycle;
        this.prismEl = PRISM_ELEMENTS[Math.floor(rand() * PRISM_ELEMENTS.length)];
      }
      if (!on) this.prismEl = null;
      this.stats.prism.element = this.prismEl;
    }
    this.lastX = p.x;
    this.lastY = p.y;
  }

  // 结算战报（遗物贡献）/ 测试
  summary() {
    return this.owned.map((id) => ({ id, name: RELICS[id].name, ...this.stats[id] }));
  }

  destroy() {
    for (const off of this.offs) off();
    this.offs = [];
  }
}
