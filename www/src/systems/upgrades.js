// 升级：生成三选一选项、应用玩家的选择、根据被动道具重新计算玩家属性。
// 选项种类：武器（新/升级）、元素核心（新/升级）、属性被动（新/升级）、融合、全满时的回血药水。
import { PASSIVES, PASSIVE_MAX_LEVEL, CHOICE_WEIGHTS, HEAL_FALLBACK } from '../config/upgrades.js';
import { WEAPONS } from '../config/weapons.js';
import { fusionOf, FUSION_WEIGHT } from '../config/fusions.js';
import { ELEMENTS, REACTIONS, TRAITS, CORE_MAX_LEVEL, coreDesc, reactionsBetween } from '../config/elements.js';
import { LIMITS } from '../config/game.js';
import { HEX } from '../config/palette.js';
import { weightedSample } from '../core/math.js';

export class UpgradeSystem {
  constructor(player, weapons) {
    this.player = player;
    this.weapons = weapons;
    this.passives = new Map(); // 被动 id -> 等级
    this.cores = new Map();    // 元素 id -> 核心等级（combat 直接读取这张表）
  }

  // 新元素核心能和已有核心触发哪些反应，例如 "可触发 融化 · 蒸发"；没有返回 null
  reactionHint(element) {
    const names = new Set();
    for (const owned of this.cores.keys()) {
      for (const r of reactionsBetween(element, owned)) names.add(REACTIONS[r].name);
    }
    return names.size ? `可触发 ${[...names].join(' · ')}` : null;
  }

  // 选项结构：{ kind: 'weapon'|'core'|'passive'|'fusion'|'heal', id, element?, level, isNew, name, desc, color, icon, weight, hint? }
  choices(n = 3) {
    const out = [];
    const w = this.weapons;

    // 融合：武器满级且未融合 × 满级元素核心（每把武器只能融合一种，所以每把最多随机挑一个元素放进候选）
    for (const [id, inst] of w.owned) {
      if (inst.fused || inst.level < w.maxLevel(id)) continue;
      const ready = [...this.cores].filter(([, lv]) => lv >= CORE_MAX_LEVEL).map(([el]) => el);
      if (ready.length === 0) continue;
      const el = ready[Math.floor(Math.random() * ready.length)];
      const f = fusionOf(id, el);
      if (!f) continue;
      out.push({
        kind: 'fusion', id, element: el, level: 0, isNew: false,
        name: f.name, desc: f.desc, color: ELEMENTS[el].color, icon: ELEMENTS[el].name,
        hint: `${WEAPONS[id].name} + ${ELEMENTS[el].name}之核`, weight: FUSION_WEIGHT,
      });
    }

    for (const id of w.availableIds()) {
      const def = WEAPONS[id];
      const lv = w.levelOf(id);
      if (lv === 0 && w.owned.size >= LIMITS.weaponSlots) continue;
      if (lv >= w.maxLevel(id)) continue;
      out.push({
        kind: 'weapon', id, level: lv + 1, isNew: lv === 0,
        name: def.name, desc: lv === 0 ? def.desc : def.levels[lv].desc,
        color: HEX.arcane, icon: def.icon,
        weight: lv === 0 ? CHOICE_WEIGHTS.weaponNew : CHOICE_WEIGHTS.weaponUpgrade,
      });
    }

    for (const [id, el] of Object.entries(ELEMENTS)) {
      const lv = this.cores.get(id) || 0;
      if (lv === 0 && this.cores.size >= LIMITS.coreSlots) continue;
      if (lv >= CORE_MAX_LEVEL) continue;
      out.push({
        kind: 'core', id, level: lv + 1, isNew: lv === 0,
        name: `${el.name}之核 · ${TRAITS[id].name}`, desc: coreDesc(id, lv + 1),
        color: el.color, icon: el.name,
        hint: lv === 0 ? this.reactionHint(id) : null,
        weight: lv === 0 ? CHOICE_WEIGHTS.coreNew : CHOICE_WEIGHTS.coreUpgrade,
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
    } else if (choice.kind === 'core') {
      this.cores.set(choice.id, (this.cores.get(choice.id) || 0) + 1);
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
