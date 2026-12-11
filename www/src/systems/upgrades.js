// 升级：生成三选一选项、应用玩家的选择、根据被动道具重新计算玩家属性。
// 选项种类：元素技能（新/升级，5 选 4）、激光升级、属性被动（新/升级）、融合、全满时的回血药水。
import { PASSIVES, PASSIVE_MAX_LEVEL, CHOICE_WEIGHTS, HEAL_FALLBACK } from '../config/upgrades.js';
import { WEAPONS } from '../config/weapons.js';
import { fusionOf, FUSION_WEIGHT } from '../config/fusions.js';
import { ELEMENTS, REACTIONS, reactionsBetween } from '../config/elements.js';
import { LIMITS } from '../config/game.js';
import { HEX } from '../config/palette.js';
import { weightedSample } from '../core/math.js';

export class UpgradeSystem {
  constructor(player, weapons) {
    this.player = player;
    this.weapons = weapons;
    this.passives = new Map(); // 被动 id -> 等级
  }

  // 新元素技能能和已有技能触发哪些反应，例如 "可触发 融化 · 蒸发"；没有返回 null
  reactionHint(id) {
    const el = WEAPONS[id].element;
    if (!el) return null;
    const names = new Set();
    for (const owned of this.weapons.owned.values()) {
      const other = owned.fused || owned.def.element;
      if (other) for (const r of reactionsBetween(el, other)) names.add(REACTIONS[r].name);
    }
    return names.size ? `可触发 ${[...names].join(' · ')}` : null;
  }

  // 融合候选：主体满级且未融合 × 另一个满级元素技能（元素 ≠ 主体自身元素）；每个主体随机挑一个
  fusionChoices(out) {
    const w = this.weapons;
    const maxed = [...w.owned.values()].filter((x) => x.level >= w.maxLevel(x.id));
    for (const host of maxed) {
      if (host.fused) continue;
      const els = maxed.map((x) => x.def.element).filter((el) => el && el !== host.def.element && fusionOf(host.id, el));
      if (els.length === 0) continue;
      const el = els[Math.floor(Math.random() * els.length)];
      const f = fusionOf(host.id, el);
      out.push({
        kind: 'fusion', id: host.id, element: el, level: 0, isNew: false,
        name: f.name, desc: f.desc, color: ELEMENTS[el].color, icon: ELEMENTS[el].name,
        hint: `${host.def.name} + ${ELEMENTS[el].name}`, weight: FUSION_WEIGHT,
      });
    }
  }

  // 选项结构：{ kind: 'weapon'|'passive'|'fusion'|'heal', id, element?, level, isNew, name, desc, color, icon, weight, hint? }
  choices(n = 3) {
    const out = [];
    const w = this.weapons;
    this.fusionChoices(out);

    for (const id of w.availableIds()) {
      const def = WEAPONS[id];
      const lv = w.levelOf(id);
      if (lv === 0 && (def.main || w.skillCount() >= LIMITS.weaponSlots)) continue; // 选满 4 个元素技能后第 5 个不再出现
      if (lv >= w.maxLevel(id)) continue;
      out.push({
        kind: 'weapon', id, level: lv + 1, isNew: lv === 0,
        name: def.name, desc: lv === 0 ? def.desc : def.levels[lv].desc,
        color: def.element ? ELEMENTS[def.element].color : HEX.arcane, icon: def.icon,
        hint: lv === 0 ? this.reactionHint(id) : null,
        weight: lv === 0 ? CHOICE_WEIGHTS.weaponNew : CHOICE_WEIGHTS.weaponUpgrade,
      });
    }

    for (const [id, def] of Object.entries(PASSIVES)) {
      const lv = this.passives.get(id) || 0;
      if (lv === 0 && this.passives.size >= LIMITS.passiveSlots) continue;
      if (lv >= PASSIVE_MAX_LEVEL) continue;
      out.push({
        kind: 'passive', id, level: lv + 1, isNew: lv === 0,
        name: def.name, desc: def.levelDesc(lv + 1),
        color: def.color, icon: def.name[0],
        weight: lv === 0 ? CHOICE_WEIGHTS.passiveNew : CHOICE_WEIGHTS.passiveUpgrade,
      });
    }

    const picked = weightedSample(out, n);
    if (picked.length === 0) {
      picked.push({
        kind: 'heal', id: 'heal', level: 0, isNew: false,
        name: '生命药水', desc: `回复 ${HEAL_FALLBACK * 100}% 生命`,
        color: HEX.hp, icon: '药',
      });
    }
    return picked;
  }

  apply(choice) {
    if (choice.kind === 'weapon') {
      this.weapons.add(choice.id);
    } else if (choice.kind === 'fusion') {
      this.weapons.fuse(choice.id, choice.element);
    } else if (choice.kind === 'passive') {
      this.passives.set(choice.id, (this.passives.get(choice.id) || 0) + 1);
      this.recalcPlayer();
    } else if (choice.kind === 'heal') {
      this.player.heal(this.player.stats.maxHp * HEAL_FALLBACK);
    }
  }

  recalcPlayer() {
    const mods = [];
    for (const [id, lv] of this.passives) {
      const def = PASSIVES[id];
      mods.push((s) => def.apply(s, lv));
    }
    this.player.recalc(mods);
  }
}
